from __future__ import annotations

import json
import os
import re
from datetime import date
from functools import lru_cache
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field
from rapidfuzz import fuzz, process

CATEGORY_SLUGS = (
    "prix",
    "efficacite",
    "tolerance_securite",
    "concurrence",
    "demande_information",
    "disponibilite_logistique",
    "autre",
)

Sentiment = Literal["positif", "mitigé", "négatif"]
Category = Literal[
    "prix",
    "efficacite",
    "tolerance_securite",
    "concurrence",
    "demande_information",
    "disponibilite_logistique",
    "autre",
]


class StructureOutput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    product: str | None
    doctor_specialty: str | None
    objection_or_need: str | None
    competitor_mentioned: str | None
    sentiment: Sentiment
    categories: list[Category]
    adverse_event: bool
    adverse_event_excerpt: str | None
    confidence: float = Field(ge=0, le=1)


class ProcessOutput(BaseModel):
    msr_id: UUID
    region: str
    source: Literal["voice", "text"]
    raw_text_anonymized: str
    transcript_duration_s: float | None
    product_id: UUID | None
    product_label_ai: str | None
    doctor_specialty: str | None
    objection_or_need: str | None
    competitor_mentioned: str | None
    sentiment: Sentiment
    categories: list[Category]
    adverse_event: bool
    adverse_event_excerpt: str | None
    confidence: float = Field(ge=0, le=1)
    needs_review: bool


class InsightFeedback(BaseModel):
    text: str
    product: str | None = None
    sentiment: Sentiment | None = None
    competitor_mentioned: str | None = None
    categories: list[Category] = Field(default_factory=list)


class InsightsInput(BaseModel):
    period_start: date
    period_end: date
    product: str | None = None
    region: str | None = None
    feedbacks: list[InsightFeedback]


class InsightsOutput(BaseModel):
    summary: str
    top_objections: list[str]
    needs: list[str]
    competitors_cited: list[str]
    sentiment_trend: str


ADVERSE_EVENT_PATTERNS = tuple(
    re.compile(pattern, re.IGNORECASE)
    for pattern in (
        r"\beffets?\s+indésirables?\b",
        r"\ballerg(?:ie|ique|ies|iques)\b",
        r"\bnaus(?:ée|ées)\b",
        r"\bvomissements?\b",
        r"\bvertiges?\b",
        r"\bétourdissements?\b",
        r"\béruptions?\b",
        r"\b(?:éruption|rash)\s+cutané(?:e|es|s)?\b",
        r"\bhospitalis(?:ation|é|ée|és|ées)\b",
        r"\bintolérances?\b",
        r"\bdémangeaisons?\b",
        r"\bœdèmes?\b|\boedèmes?\b|\bœdème\b|\boedeme\b",
        r"\bdyspnée\b|\bdifficultés?\s+respiratoires?\b|\bgêne\s+respiratoire\b",
        r"\bconvulsions?\b",
        r"\bmalaise\b",
        r"\beffet\s+secondaire\b",
    )
)


@lru_cache(maxsize=1)
def get_whisper_model():
    from faster_whisper import WhisperModel

    return WhisperModel(
        os.getenv("WHISPER_MODEL", "small"),
        device=os.getenv("WHISPER_DEVICE", "cpu"),
        compute_type=os.getenv("WHISPER_COMPUTE_TYPE", "int8"),
    )


def transcribe_audio(path: str) -> tuple[str, float]:
    segments, _ = get_whisper_model().transcribe(path, language="fr")
    transcript_parts: list[str] = []
    duration = 0.0
    for segment in segments:
        transcript_parts.append(segment.text.strip())
        duration = max(duration, float(segment.end))
    return " ".join(part for part in transcript_parts if part), duration


def detect_adverse_event(text: str) -> bool:
    return any(pattern.search(text) for pattern in ADVERSE_EVENT_PATTERNS)


def adverse_event_excerpt(text: str) -> str | None:
    for sentence in re.split(r"(?<=[.!?])\s+|\n+", text):
        if detect_adverse_event(sentence):
            return sentence.strip() or None
    return text.strip() if detect_adverse_event(text) else None


def needs_review(
    *,
    confidence: float,
    product_matched: bool,
    category_count: int,
    threshold: float | None = None,
) -> bool:
    minimum_confidence = (
        threshold
        if threshold is not None
        else float(os.getenv("REVIEW_CONFIDENCE_THRESHOLD", "0.7"))
    )
    return (
        confidence < minimum_confidence
        or not product_matched
        or category_count == 0
    )


def match_product(
    product_name: str | None,
    catalog: list[object],
    threshold: int | None = None,
) -> object | None:
    if not product_name or not catalog:
        return None

    cutoff = threshold if threshold is not None else int(os.getenv("PRODUCT_MATCH_THRESHOLD", "85"))
    names = [str(getattr(product, "name")) for product in catalog]
    match = process.extractOne(product_name, names, scorer=fuzz.WRatio, score_cutoff=cutoff)
    if match is None:
        return None
    return catalog[match[2]]


def build_structure_prompt(text: str, product_names: list[str] | None = None) -> str:
    categories = ", ".join(CATEGORY_SLUGS)
    products = ", ".join(product_names or [])
    return f"""Tu structures un retour de visite médicale rédigé en français.
Le texte a été anonymisé. N’invente aucune information et n’émets aucun conseil médical.
Réponds uniquement en JSON valide conforme au schéma fourni.
Le champ product est le nom du médicament présenté s’il est explicitement identifiable.
Catalogue de produits à utiliser si une correspondance est évidente : {products or "non fourni"}.
doctor_specialty est la spécialité du médecin, pas son nom.
adverse_event_excerpt doit reprendre uniquement le passage utile du texte anonymisé.
confidence est une estimation honnête de la fiabilité globale, entre 0 et 1.
Les catégories autorisées sont : {categories}.

Retour anonymisé :
<retour>
{text}
</retour>"""


def build_insights_prompt(
    feedbacks: list[InsightFeedback],
    period_start: date,
    period_end: date,
    product: str | None,
    region: str | None,
) -> str:
    rows = [feedback.model_dump(mode="json") for feedback in feedbacks]
    return f"""Rédige en français une synthèse concise et factuelle de retours médicaux anonymisés.
N’invente aucune tendance qui ne soit étayée par les retours. N’émets aucun conseil médical.
Période : {period_start.isoformat()} au {period_end.isoformat()}.
Produit : {product or "tous"}.
Région : {region or "toutes"}.
Retours anonymisés : {json.dumps(rows, ensure_ascii=False)}
Réponds en JSON valide selon le schéma fourni avec summary, top_objections, needs,
competitors_cited et sentiment_trend."""
