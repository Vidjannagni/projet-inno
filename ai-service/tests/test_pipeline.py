from __future__ import annotations

from uuid import UUID

import pytest
from pydantic import ValidationError

from app import anonymization
from app.pipeline import (
    StructureOutput,
    adverse_event_excerpt,
    detect_adverse_event,
    match_product,
    needs_review,
)


def valid_structure() -> dict[str, object]:
    return {
        "product": "Cardioval",
        "doctor_specialty": "cardiologie",
        "objection_or_need": "Le prix est élevé.",
        "competitor_mentioned": None,
        "sentiment": "négatif",
        "categories": ["prix"],
        "adverse_event": False,
        "adverse_event_excerpt": None,
        "confidence": 0.9,
    }


def test_structure_schema_accepts_valid_output() -> None:
    result = StructureOutput.model_validate(valid_structure())

    assert result.confidence == 0.9
    assert result.categories == ["prix"]


@pytest.mark.parametrize(
    "updates",
    [
        {"sentiment": "neutre"},
        {"categories": ["unknown"]},
        {"confidence": 1.1},
        {"unexpected": True},
    ],
)
def test_structure_schema_rejects_invalid_output(updates: dict[str, object]) -> None:
    with pytest.raises(ValidationError):
        StructureOutput.model_validate({**valid_structure(), **updates})


@pytest.mark.parametrize(
    "text",
    [
        "Le patient signale un effet indésirable.",
        "Une allergie est rapportée après la prise.",
        "La patiente décrit des nausées.",
        "Le médecin signale des vertiges.",
        "Une éruption cutanée est apparue.",
        "Le patient a eu une hospitalisation.",
        "Une intolérance est mentionnée.",
        "Des vomissements sont survenus.",
    ],
)
def test_adverse_event_rules_detect_french_safety_terms(text: str) -> None:
    assert detect_adverse_event(text)


def test_adverse_event_rules_ignore_unrelated_feedback() -> None:
    assert not detect_adverse_event("Le médecin apprécie l’efficacité du traitement.")


def test_adverse_event_excerpt_only_returns_relevant_sentence() -> None:
    assert adverse_event_excerpt(
        "Le médecin apprécie le produit. Une allergie est rapportée."
    ) == "Une allergie est rapportée."


def test_anonymization_redacts_pii_and_preserves_specialty(monkeypatch: pytest.MonkeyPatch) -> None:
    class Analyzer:
        def analyze(
            self,
            *,
            text: str,
            language: str,
            entities: list[str],
            allow_list: list[str],
        ) -> list[object]:
            assert language == "fr"
            assert entities == ["PERSON"]
            assert allow_list == []
            return []

    class Anonymizer:
        def anonymize(self, *, text: str, analyzer_results: list[object], operators: dict):
            raise AssertionError("Aucun nom résiduel n’est attendu.")

    monkeypatch.setattr(
        anonymization,
        "_presidio_components",
        lambda: (Analyzer(), Anonymizer(), object),
    )
    result = anonymization.anonymize_text(
        "Dr Martin, cardiologue, joindre au 06 12 34 56 78 ou alice@example.fr, "
        "12 rue Victor Hugo."
    )

    assert "[PERSONNE]" in result
    assert "cardiologue" in result
    assert "[TÉLÉPHONE]" in result
    assert "[EMAIL]" in result
    assert "[ADRESSE]" in result
    assert "Martin" not in result
    assert "alice@example.fr" not in result


def test_french_presidio_model_redacts_unlabelled_patient_names() -> None:
    result = anonymization.anonymize_text(
        "Le Dr Martin, cardiologue, rapporte que le patient Jean Dupont a eu des nausées avec Dermalia.",
        allow_list=["Dermalia"],
    )

    assert "Martin" not in result
    assert "Jean Dupont" not in result
    assert "cardiologue" in result
    assert "nausées" in result
    assert "Dermalia" in result


@pytest.mark.parametrize(
    ("confidence", "product_matched", "category_count", "expected"),
    [
        (0.7, True, 1, False),
        (0.69, True, 1, True),
        (0.95, False, 1, True),
        (0.95, True, 0, True),
    ],
)
def test_needs_review_threshold_and_missing_classification(
    confidence: float,
    product_matched: bool,
    category_count: int,
    expected: bool,
) -> None:
    assert needs_review(
        confidence=confidence,
        product_matched=product_matched,
        category_count=category_count,
        threshold=0.7,
    ) is expected


def test_product_matching_uses_catalog_name() -> None:
    class Product:
        id = UUID("20000000-0000-4000-8000-000000000001")
        name = "Cardioval"

    assert match_product("Cardioval", [Product()]) is not None
    assert match_product("Produit inconnu", [Product()]) is None
