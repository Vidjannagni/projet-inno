from __future__ import annotations

import json
import os
import re
from typing import Any

from jsonschema import ValidationError, validate


class LLMError(RuntimeError):
    pass


def _mock_completion(prompt: str, purpose: str) -> dict[str, Any]:
    if purpose == "insights":
        return {
            "summary": "Les retours mettent en avant des attentes d’information et de tolérance.",
            "top_objections": [],
            "needs": [],
            "competitors_cited": [],
            "sentiment_trend": "Tendance à confirmer sur cette période.",
        }

    feedback_match = re.search(r"<retour>\s*(.*?)\s*</retour>", prompt, re.DOTALL)
    feedback_text = feedback_match.group(1) if feedback_match else prompt
    lowered = feedback_text.lower()
    category_keywords = {
        "prix": ("prix", "tarif", "coût", "cher", "coûteux"),
        "efficacite": ("efficacité", "efficace", "amélioration", "résultats", "symptômes"),
        "tolerance_securite": (
            "allerg",
            "nausée",
            "vertige",
            "éruption",
            "hospitalis",
            "intolérance",
            "effet indésirable",
            "démangeaison",
            "vomissement",
            "gêne respiratoire",
            "œdème",
            "oedème",
        ),
        "concurrence": ("concurrent", "comparaison", "alternative", "concurrence", "compare"),
        "demande_information": ("demande", "souhaite", "voudrait", "question", "brochure"),
        "disponibilite_logistique": (
            "stock",
            "disponible",
            "rupture",
            "pharmacie",
            "livraison",
            "commande",
            "grossiste",
        ),
    }
    categories = [
        category
        for category, keywords in category_keywords.items()
        if any(keyword in lowered for keyword in keywords)
    ] or ["autre"]
    adverse = any(
        keyword in lowered
        for keyword in (
            "allerg",
            "nausée",
            "vertige",
            "éruption",
            "hospitalis",
            "intolérance",
            "effet indésirable",
            "démangeaison",
            "vomissement",
            "gêne respiratoire",
            "œdème",
            "oedème",
        )
    )
    negative = any(
        word in lowered
        for word in ("frein", "insuffisant", "rupture", "cher", "élevé", "supérieur", "retard")
    )
    mixed = any(
        word in lowered
        for word in (
            "mais",
            "toutefois",
            "cependant",
            "demande",
            "souhaite",
            "voudrait",
            "compare",
            "comparaison",
            "concurrent",
            "alternative",
            "cite",
            "hésite",
        )
    )
    sentiment = (
        "négatif"
        if adverse or (negative and not mixed)
        else "mitigé"
        if mixed
        else "positif"
    )
    product = next(
        (
            name
            for name in ("Cardioval", "Respira", "Dermalia", "Gastrovia")
            if name.lower() in lowered
        ),
        None,
    )
    competitor = next(
        (
            name
            for name in ("GastroPlus", "AirZen", "Cutisan", "Cardionex", "Tensionor", "Digestol")
            if name.lower() in lowered
        ),
        None,
    )
    return {
        "product": product,
        "doctor_specialty": None,
        "objection_or_need": None,
        "competitor_mentioned": competitor,
        "sentiment": sentiment,
        "categories": categories,
        "adverse_event": adverse,
        "adverse_event_excerpt": None,
        "confidence": 0.85,
    }


def _provider_response(prompt: str, schema: dict[str, Any], purpose: str) -> str:
    provider = os.getenv("LLM_PROVIDER", "mistral").lower()
    if provider == "mock":
        return json.dumps(_mock_completion(prompt, purpose), ensure_ascii=False)
    if provider == "mistral":
        api_key = os.getenv("MISTRAL_API_KEY")
        if not api_key:
            raise LLMError("MISTRAL_API_KEY doit être défini pour LLM_PROVIDER=mistral.")
        from mistralai import Mistral

        model = os.getenv("MISTRAL_MODEL", "mistral-small-latest")
        response = Mistral(api_key=api_key).chat.complete(
            model=model,
            messages=[
                {
                    "role": "user",
                    "content": (
                        f"{prompt}\n\nJSON Schema attendu:\n"
                        f"{json.dumps(schema, ensure_ascii=False)}"
                    ),
                }
            ],
            response_format={"type": "json_object"},
        )
        content = response.choices[0].message.content
        if not isinstance(content, str):
            raise LLMError("Mistral a renvoyé une réponse vide.")
        return content
    if provider == "anthropic":
        api_key = os.getenv("ANTHROPIC_API_KEY")
        if not api_key:
            raise LLMError("ANTHROPIC_API_KEY doit être défini pour LLM_PROVIDER=anthropic.")
        from anthropic import Anthropic

        model = (
            os.getenv("ANTHROPIC_INSIGHTS_MODEL", "claude-sonnet-4-5-20250929")
            if purpose == "insights"
            else os.getenv("ANTHROPIC_STRUCTURING_MODEL", "claude-haiku-4-5-20251001")
        )
        response = Anthropic(api_key=api_key).messages.create(
            model=model,
            max_tokens=2048,
            system=(
                "Tu es un assistant d'analyse. Réponds uniquement en JSON strict "
                "qui respecte le schéma indiqué dans la consigne."
            ),
            messages=[
                {
                    "role": "user",
                    "content": f"{prompt}\n\nJSON Schema attendu:\n{json.dumps(schema, ensure_ascii=False)}",
                }
            ],
        )
        text_blocks = [block.text for block in response.content if block.type == "text"]
        if not text_blocks:
            raise LLMError("Anthropic a renvoyé une réponse vide.")
        return "\n".join(text_blocks)
    raise LLMError(f"Fournisseur LLM inconnu : {provider}.")


def complete_json(
    prompt: str,
    schema: dict[str, Any],
    *,
    purpose: str = "structuring",
) -> dict[str, Any]:
    """Return schema-validated JSON, retrying once when the provider output is invalid."""
    current_prompt = prompt
    last_error: Exception | None = None
    for attempt in range(2):
        response = _provider_response(current_prompt, schema, purpose)
        try:
            result = json.loads(response)
            validate(instance=result, schema=schema)
            return result
        except (json.JSONDecodeError, ValidationError) as error:
            last_error = error
            if attempt == 0:
                current_prompt = (
                    f"{prompt}\n\nTa réponse précédente n’était pas un JSON conforme "
                    f"au schéma. Erreur: {error}. Réponds à nouveau uniquement avec "
                    "un objet JSON valide."
                )
    raise LLMError("Réponse LLM invalide après une nouvelle tentative.") from last_error
