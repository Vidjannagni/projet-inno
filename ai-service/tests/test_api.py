from __future__ import annotations

import tempfile
from pathlib import Path

from fastapi.testclient import TestClient

from app import main
from app.main import app

client = TestClient(app)


def test_process_anonymizes_before_llm_and_flags_adverse_event(
    monkeypatch,
) -> None:
    observed_prompts: list[str] = []
    monkeypatch.setenv("LLM_PROVIDER", "mock")
    def fake_anonymize(text: str, allow_list: list[str] | None = None) -> str:
        assert allow_list == ["Cardioval"]
        return text.replace("alice@example.fr", "[EMAIL]")

    monkeypatch.setattr(main, "anonymize_text", fake_anonymize)
    original_complete_json = main.complete_json

    def inspect_prompt(prompt: str, schema: dict, **kwargs):
        observed_prompts.append(prompt)
        return original_complete_json(prompt, schema, **kwargs)

    monkeypatch.setattr(main, "complete_json", inspect_prompt)
    response = client.post(
        "/process",
        data={
            "msr_id": "10000000-0000-4000-8000-000000000001",
            "region": "Île-de-France",
            "text": "Cardioval : alice@example.fr signale des nausées.",
            "products": (
                '[{"id":"20000000-0000-4000-8000-000000000001",'
                '"name":"Cardioval"}]'
            ),
        },
    )

    assert response.status_code == 200
    payload = response.json()
    assert payload["source"] == "text"
    assert payload["raw_text_anonymized"].endswith("[EMAIL] signale des nausées.")
    assert payload["product_id"] == "20000000-0000-4000-8000-000000000001"
    assert payload["adverse_event"] is True
    assert payload["needs_review"] is False
    assert "[EMAIL]" in observed_prompts[0]
    assert "alice@example.fr" not in observed_prompts[0]


def test_process_rejects_missing_or_ambiguous_input() -> None:
    response = client.post(
        "/process",
        data={
            "msr_id": "10000000-0000-4000-8000-000000000001",
            "region": "Île-de-France",
        },
    )

    assert response.status_code == 422


def test_audio_is_deleted_after_transcription(monkeypatch, tmp_path) -> None:
    monkeypatch.setenv("LLM_PROVIDER", "mock")
    monkeypatch.setattr(tempfile, "tempdir", str(tmp_path))
    monkeypatch.setattr(
        main,
        "anonymize_text",
        lambda text, allow_list=None: text,
    )
    transcribed_paths: list[str] = []

    def fake_transcription(path: str) -> tuple[str, float]:
        transcribed_paths.append(path)
        assert Path(path).read_bytes() == b"audio bytes"
        return "Cardioval : efficacité appréciée.", 3.25

    monkeypatch.setattr(main, "transcribe_audio", fake_transcription)
    response = client.post(
        "/process",
        data={
            "msr_id": "10000000-0000-4000-8000-000000000001",
            "region": "Île-de-France",
            "products": (
                '[{"id":"20000000-0000-4000-8000-000000000001",'
                '"name":"Cardioval"}]'
            ),
        },
        files={"audio": ("note.webm", b"audio bytes", "audio/webm")},
    )

    assert response.status_code == 200
    assert response.json()["transcript_duration_s"] == 3.25
    assert len(transcribed_paths) == 1
    assert not Path(transcribed_paths[0]).exists()


def test_insights_anonymizes_rows_before_calling_provider(monkeypatch) -> None:
    observed_prompts: list[str] = []

    def fake_anonymize(text: str, allow_list: list[str] | None = None) -> str:
        assert allow_list == ["Respira"]
        return text.replace("patient@example.fr", "[EMAIL]")

    monkeypatch.setattr(main, "anonymize_text", fake_anonymize)

    def fake_complete_json(prompt: str, schema: dict, *, purpose: str):
        observed_prompts.append(prompt)
        assert purpose == "insights"
        return {
            "summary": "Les retours citent le prix.",
            "top_objections": ["Prix"],
            "needs": [],
            "competitors_cited": [],
            "sentiment_trend": "Stable",
        }

    monkeypatch.setattr(main, "complete_json", fake_complete_json)
    response = client.post(
        "/insights",
        json={
            "period_start": "2026-01-01",
            "period_end": "2026-01-31",
            "feedbacks": [
                {
                    "text": "Le patient@example.fr trouve le prix élevé.",
                    "product": "Respira",
                    "sentiment": "négatif",
                }
            ],
        },
    )

    assert response.status_code == 200
    assert response.json()["summary"] == "Les retours citent le prix."
    assert "[EMAIL]" in observed_prompts[0]
    assert "patient@example.fr" not in observed_prompts[0]
