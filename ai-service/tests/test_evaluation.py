import json
from pathlib import Path

from app.pipeline import detect_adverse_event


def test_evaluation_set_has_40_fictional_examples_and_full_adverse_event_recall() -> None:
    dataset = (
        Path(__file__).resolve().parents[2] / "evaluation" / "feedbacks.jsonl"
    )
    examples = [json.loads(line) for line in dataset.read_text().splitlines() if line]

    assert len(examples) == 40
    expected_adverse_events = [
        example for example in examples if example["expected"]["adverse_event"]
    ]
    assert expected_adverse_events
    assert all(detect_adverse_event(example["text"]) for example in expected_adverse_events)
