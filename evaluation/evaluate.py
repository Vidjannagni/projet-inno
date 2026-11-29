from __future__ import annotations

import json
import os
import sys
from pathlib import Path
from types import SimpleNamespace

os.environ.setdefault("LLM_PROVIDER", "mock")
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "ai-service"))

from app.anonymization import anonymize_text
from app.llm import complete_json
from app.pipeline import (
    StructureOutput,
    build_structure_prompt,
    detect_adverse_event,
    match_product,
)


PRODUCT_NAMES = ("Cardioval", "Respira", "Dermalia", "Gastrovia")
PRODUCTS = [
    SimpleNamespace(id=name, name=name)
    for name in PRODUCT_NAMES
]


def main() -> int:
    examples = [
        json.loads(line)
        for line in (Path(__file__).with_name("feedbacks.jsonl")).read_text().splitlines()
        if line.strip()
    ]
    if len(examples) != 40:
        raise ValueError(f"Le jeu d’évaluation doit contenir 40 cas, reçu : {len(examples)}.")

    category_matches = 0
    field_matches = {"product": 0, "competitor_mentioned": 0, "sentiment": 0}
    adverse_events = 0
    detected_adverse_events = 0

    for example in examples:
        expected = example["expected"]
        anonymized_text = anonymize_text(
            example["text"],
            allow_list=list(PRODUCT_NAMES),
        )
        extracted = StructureOutput.model_validate(
            complete_json(
                build_structure_prompt(anonymized_text, list(PRODUCT_NAMES)),
                StructureOutput.model_json_schema(),
            )
        )
        matched_product = match_product(extracted.product, PRODUCTS)
        actual_product = matched_product.name if matched_product else None
        actual_adverse_event = extracted.adverse_event or detect_adverse_event(anonymized_text)

        category_matches += set(extracted.categories) == set(expected["categories"])
        field_matches["product"] += actual_product == expected["product"]
        field_matches["competitor_mentioned"] += (
            extracted.competitor_mentioned == expected["competitor_mentioned"]
        )
        field_matches["sentiment"] += extracted.sentiment == expected["sentiment"]
        if expected["adverse_event"]:
            adverse_events += 1
            detected_adverse_events += actual_adverse_event

    total = len(examples)
    category_accuracy = category_matches / total
    print(f"Précision catégories (correspondance exacte) : {category_accuracy:.1%}")
    for field, matches in field_matches.items():
        print(f"Extraction {field} : {matches / total:.1%}")
    field_accuracy = sum(field_matches.values()) / (total * len(field_matches))
    print(f"Précision moyenne des champs : {field_accuracy:.1%}")
    adverse_recall = detected_adverse_events / adverse_events if adverse_events else 1.0
    print(f"Rappel des événements indésirables : {adverse_recall:.1%}")
    print(f"Exemples évalués : {total} (dont {adverse_events} événements indésirables)")
    return 0 if adverse_recall == 1 else 1


if __name__ == "__main__":
    raise SystemExit(main())
