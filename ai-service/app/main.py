from __future__ import annotations

import json
import os
import tempfile
from pathlib import Path
from typing import Annotated
from uuid import UUID

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from pydantic import BaseModel, Field

from app.anonymization import anonymize_text
from app.llm import LLMError, complete_json
from app.pipeline import (
    InsightsInput,
    InsightsOutput,
    ProcessOutput,
    StructureOutput,
    adverse_event_excerpt as find_adverse_event_excerpt,
    detect_adverse_event,
    build_insights_prompt,
    build_structure_prompt,
    match_product,
    needs_review,
    transcribe_audio,
)

app = FastAPI(title="Retours terrain - service IA", version="0.2.0")
MAX_AUDIO_BYTES = 25 * 1024 * 1024


class ProductCatalogItem(BaseModel):
    id: UUID
    name: str


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/process", response_model=ProcessOutput, status_code=200)
async def process_feedback(
    msr_id: Annotated[UUID, Form()],
    region: Annotated[str, Form()],
    text: Annotated[str | None, Form()] = None,
    audio: Annotated[UploadFile | None, File()] = None,
    products: Annotated[str, Form()] = "[]",
) -> ProcessOutput:
    if bool(text and text.strip()) == bool(audio):
        raise HTTPException(
            status_code=422,
            detail="Fournissez un texte ou un fichier audio, mais pas les deux.",
        )

    try:
        catalog = [ProductCatalogItem.model_validate(item) for item in json.loads(products)]
    except (json.JSONDecodeError, TypeError, ValueError) as error:
        raise HTTPException(status_code=422, detail="Catalogue de produits invalide.") from error

    transcript_duration_s: float | None = None
    source = "text"
    if audio is not None:
        source = "voice"
        audio_content = await audio.read(MAX_AUDIO_BYTES + 1)
        if len(audio_content) > MAX_AUDIO_BYTES:
            raise HTTPException(status_code=413, detail="Le fichier audio dépasse 25 Mo.")
        if not audio_content:
            raise HTTPException(status_code=422, detail="Le fichier audio est vide.")

        suffix = Path(audio.filename or "recording.webm").suffix or ".webm"
        temporary_path: str | None = None
        try:
            with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as temporary_file:
                temporary_file.write(audio_content)
                temporary_path = temporary_file.name
            transcript, transcript_duration_s = transcribe_audio(temporary_path)
        finally:
            if temporary_path is not None:
                Path(temporary_path).unlink(missing_ok=True)
            audio_content = b""
        if not transcript.strip():
            raise HTTPException(status_code=422, detail="Aucune parole n’a été détectée.")
    else:
        transcript = text.strip() if text else ""

    try:
        anonymized_text = anonymize_text(
            transcript,
            allow_list=[product.name for product in catalog],
        )
        structured = StructureOutput.model_validate(
            complete_json(
                build_structure_prompt(
                    anonymized_text,
                    [product.name for product in catalog],
                ),
                StructureOutput.model_json_schema(),
            )
        )
    except LLMError as error:
        raise HTTPException(status_code=502, detail="Le service de structuration IA est indisponible.") from error
    except RuntimeError as error:
        raise HTTPException(status_code=503, detail="Le service d’anonymisation est indisponible.") from error

    product = match_product(structured.product, catalog)
    adverse_event = structured.adverse_event or detect_adverse_event(anonymized_text)
    adverse_excerpt = structured.adverse_event_excerpt
    if adverse_event and not adverse_excerpt:
        adverse_excerpt = find_adverse_event_excerpt(anonymized_text)
    review_required = needs_review(
        confidence=structured.confidence,
        product_matched=product is not None,
        category_count=len(structured.categories),
    )
    return ProcessOutput(
        msr_id=msr_id,
        region=region,
        source=source,
        raw_text_anonymized=anonymized_text,
        transcript_duration_s=transcript_duration_s,
        product_id=product.id if product else None,
        product_label_ai=structured.product,
        doctor_specialty=structured.doctor_specialty,
        objection_or_need=structured.objection_or_need,
        competitor_mentioned=structured.competitor_mentioned,
        sentiment=structured.sentiment,
        categories=structured.categories,
        adverse_event=adverse_event,
        adverse_event_excerpt=adverse_excerpt,
        confidence=structured.confidence,
        needs_review=review_required,
    )


@app.post("/insights", response_model=InsightsOutput)
def generate_insights(payload: InsightsInput) -> InsightsOutput:
    try:
        anonymized_rows = [
            row.model_copy(
                update={
                    "text": anonymize_text(
                        row.text,
                        allow_list=[
                            product
                            for product in (row.product or payload.product,)
                            if product
                        ],
                    )
                }
            )
            for row in payload.feedbacks
        ]
        prompt = build_insights_prompt(
            anonymized_rows,
            payload.period_start,
            payload.period_end,
            payload.product,
            payload.region,
        )
        result = complete_json(
            prompt,
            InsightsOutput.model_json_schema(),
            purpose="insights",
        )
        return InsightsOutput.model_validate(result)
    except LLMError as error:
        raise HTTPException(status_code=502, detail="La génération de synthèse IA a échoué.") from error
    except RuntimeError as error:
        raise HTTPException(status_code=503, detail="Le service d’anonymisation est indisponible.") from error
