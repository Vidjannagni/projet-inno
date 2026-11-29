from __future__ import annotations

import json

import pytest

from app import llm
from app.pipeline import StructureOutput


def test_mock_provider_returns_schema_valid_json(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("LLM_PROVIDER", "mock")
    schema = StructureOutput.model_json_schema()

    result = llm.complete_json(
        "Cardioval : le médecin signale des nausées et un effet indésirable.",
        schema,
    )

    assert result["product"] == "Cardioval"
    assert result["adverse_event"] is True


def test_invalid_provider_json_is_retried_once(monkeypatch: pytest.MonkeyPatch) -> None:
    responses = iter(("not json", json.dumps({"ok": True})))
    prompts: list[str] = []

    def fake_response(prompt: str, schema: dict, purpose: str) -> str:
        prompts.append(prompt)
        return next(responses)

    monkeypatch.setattr(llm, "_provider_response", fake_response)
    result = llm.complete_json("Prompt", {"type": "object", "required": ["ok"]})

    assert result == {"ok": True}
    assert len(prompts) == 2
    assert "JSON conforme" in prompts[1]


def test_invalid_provider_output_fails_after_one_retry(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(llm, "_provider_response", lambda *_: "not json")

    with pytest.raises(llm.LLMError, match="nouvelle tentative"):
        llm.complete_json("Prompt", {"type": "object"})
