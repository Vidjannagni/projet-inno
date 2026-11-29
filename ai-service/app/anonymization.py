from __future__ import annotations

import re
from functools import lru_cache

EMAIL_PATTERN = re.compile(r"\b[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}\b")
PHONE_PATTERN = re.compile(
    r"(?<!\w)(?:\+33\s?|0)[1-9](?:[\s.-]?\d{2}){4}(?!\w)"
)
ADDRESS_PATTERN = re.compile(
    r"\b\d{1,5}\s+(?:bis\s+|ter\s+)?"
    r"(?:rue|avenue|av\.|boulevard|bd\.|place|chemin|impasse|allée|"
    r"route|passage|quai)\s+[^,.;\n]+",
    re.IGNORECASE,
)
TITLED_PERSON_PATTERN = re.compile(
    r"\b(?:M(?:me|lle|onsieur)|Mme|Mlle|Mr|Monsieur|Madame|Dr|Docteur)"
    r"\.?\s+[A-ZÀ-ÖØ-Þ][\wÀ-ÿ'-]*(?:\s+[A-ZÀ-ÖØ-Þ][\wÀ-ÿ'-]*)?",
)


@lru_cache(maxsize=1)
def _presidio_components():
    from presidio_analyzer import AnalyzerEngine
    from presidio_analyzer.nlp_engine import NlpEngineProvider
    from presidio_anonymizer import AnonymizerEngine
    from presidio_anonymizer.entities import OperatorConfig

    configuration = {
        "nlp_engine_name": "spacy",
        "models": [{"lang_code": "fr", "model_name": "fr_core_news_md"}],
    }
    nlp_engine = NlpEngineProvider(nlp_configuration=configuration).create_engine()
    analyzer = AnalyzerEngine(
        nlp_engine=nlp_engine,
        supported_languages=["fr"],
    )
    return analyzer, AnonymizerEngine(), OperatorConfig


def anonymize_text(text: str, allow_list: list[str] | None = None) -> str:
    """Redact deterministic French PII first, then person entities detected by Presidio."""
    known_terms = allow_list or []
    redacted = EMAIL_PATTERN.sub("[EMAIL]", text)
    redacted = PHONE_PATTERN.sub("[TÉLÉPHONE]", redacted)
    redacted = ADDRESS_PATTERN.sub("[ADRESSE]", redacted)

    def redact_titled_person(match: re.Match[str]) -> str:
        for term in known_terms:
            if re.search(rf"(?<!\w){re.escape(term)}(?!\w)", match.group(), re.IGNORECASE):
                return term
        return "[PERSONNE]"

    redacted = TITLED_PERSON_PATTERN.sub(redact_titled_person, redacted)

    try:
        analyzer, anonymizer, operator_config = _presidio_components()
        findings = analyzer.analyze(
            text=redacted,
            language="fr",
            entities=["PERSON"],
            allow_list=known_terms,
        )
        if findings:
            result = anonymizer.anonymize(
                text=redacted,
                analyzer_results=findings,
                operators={
                    "PERSON": operator_config("replace", {"new_value": "[PERSONNE]"})
                },
            )
            redacted = result.text
    except (ImportError, OSError, RuntimeError, ValueError) as error:
        raise RuntimeError("Presidio et le modèle français sont requis pour anonymiser.") from error
    return redacted
