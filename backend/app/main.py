"""FastAPI entrypoint: inspect, process, sample, and health endpoints."""

from __future__ import annotations

import json
import os

from fastapi import FastAPI, File, Form, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import ValidationError
from starlette.requests import Request

from app.cleaner import (
    calculate_quality_score,
    clean_dataframe,
    column_preview_meta,
    column_stats,
    detect_issues,
    df_to_json_safe_rows,
    infer_column_types,
)
from app.insights import build_insights, build_kpis, build_widgets
from app.parser import (
    ParseValidationError,
    RowLimitExceededError,
    UnsupportedFileTypeError,
    UploadTooLargeError,
    parse_upload,
)
from app.sample_data import generate_sample_csv
from app.schemas import (
    InspectResponse,
    ProcessOptions,
    ProcessResponse,
    QualityBreakdown,
)


def _read_int_env(name: str, default: int) -> int:
    raw = os.getenv(name, str(default)).strip()
    try:
        return int(raw)
    except ValueError:
        return default


def _cors_origins() -> list[str]:
    raw = os.getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173")
    origins = []
    for item in raw.split(","):
        origin = item.strip().rstrip("/")
        if origin:
            origins.append(origin)
    return origins


MAX_UPLOAD_MB = _read_int_env("MAX_UPLOAD_MB", 10)
MAX_ROWS = _read_int_env("MAX_ROWS", 50000)

app = FastAPI(title="Sheet-to-Dashboard API")
app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins(),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _error(status_code: int, detail: str) -> JSONResponse:
    return JSONResponse(status_code=status_code, content={"detail": detail})


@app.exception_handler(UploadTooLargeError)
async def upload_too_large_handler(_: Request, exc: UploadTooLargeError) -> JSONResponse:
    return _error(413, str(exc))


@app.exception_handler(RowLimitExceededError)
async def row_limit_handler(_: Request, exc: RowLimitExceededError) -> JSONResponse:
    return _error(413, str(exc))


@app.exception_handler(UnsupportedFileTypeError)
async def unsupported_type_handler(_: Request, exc: UnsupportedFileTypeError) -> JSONResponse:
    return _error(415, str(exc))


@app.exception_handler(ParseValidationError)
async def parse_validation_handler(_: Request, exc: ParseValidationError) -> JSONResponse:
    return _error(422, str(exc))


@app.exception_handler(RequestValidationError)
async def request_validation_handler(_: Request, exc: RequestValidationError) -> JSONResponse:
    return _error(422, "Invalid request. Check the uploaded file and form fields.")


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/api/sample")
def sample() -> ProcessResponse:
    """Run the built-in sample CSV through the same parse → clean → insights pipeline."""
    content = generate_sample_csv()
    return _process_bytes(content, "sample_b2b_sales.csv", ProcessOptions())


@app.post("/api/inspect")
async def inspect(
    file: UploadFile = File(...),
    sheet: str | None = Form(None),
) -> InspectResponse:
    content = await file.read()
    parsed = parse_upload(
        content,
        file.filename or "upload",
        selected_sheet=sheet,
        max_upload_mb=MAX_UPLOAD_MB,
        max_rows=MAX_ROWS,
    )
    dataframe = parsed.dataframe
    col_types = infer_column_types(dataframe)
    score, breakdown = calculate_quality_score(dataframe, col_types)
    preview = df_to_json_safe_rows(dataframe.head(10), col_types)
    return InspectResponse(
        file_name=parsed.file_name,
        file_type=parsed.file_type,  # type: ignore[arg-type]
        sheets=parsed.sheets,
        selected_sheet=parsed.selected_sheet,
        row_count=int(len(dataframe)),
        column_count=int(len(dataframe.columns)),
        quality_score=score,
        quality_breakdown=QualityBreakdown(**breakdown),
        columns=column_preview_meta(dataframe, col_types),
        issues=detect_issues(dataframe, col_types),
        preview_rows=preview,
    )


@app.post("/api/process")
async def process(
    file: UploadFile = File(...),
    options: str | None = Form(None),
) -> ProcessResponse:
    parsed_options = _parse_options(options)
    content = await file.read()
    return _process_bytes(content, file.filename or "upload", parsed_options)


def _parse_options(raw: str | None) -> ProcessOptions:
    if raw is None or raw.strip() == "":
        return ProcessOptions()
    try:
        payload = json.loads(raw)
    except json.JSONDecodeError as exc:
        raise ParseValidationError("Malformed options JSON.") from exc
    if not isinstance(payload, dict):
        raise ParseValidationError("Options JSON must be an object.")
    try:
        return ProcessOptions.model_validate(payload)
    except ValidationError as exc:
        raise ParseValidationError("Invalid process options.") from exc


def _process_bytes(content: bytes, file_name: str, options: ProcessOptions) -> ProcessResponse:
    parsed = parse_upload(
        content,
        file_name,
        selected_sheet=options.selected_sheet,
        max_upload_mb=MAX_UPLOAD_MB,
        max_rows=MAX_ROWS,
    )
    cleaned, log, col_types, raw_score, cleaned_score = clean_dataframe(
        parsed.dataframe, options
    )
    raw_rows = int(len(parsed.dataframe))
    cleaned_rows = int(len(cleaned))
    kpis = build_kpis(cleaned, col_types)[:4]
    widgets = build_widgets(cleaned, col_types)
    insights = build_insights(
        cleaned,
        col_types,
        raw_score[0],
        cleaned_score[0],
        raw_rows,
        cleaned_rows,
    )
    rows = df_to_json_safe_rows(cleaned, col_types)
    return ProcessResponse(
        file_name=parsed.file_name,
        file_type=parsed.file_type,  # type: ignore[arg-type]
        sheets=parsed.sheets,
        selected_sheet=parsed.selected_sheet,
        summary={
            "raw_rows": raw_rows,
            "cleaned_rows": cleaned_rows,
            "raw_quality_score": raw_score[0],
            "cleaned_quality_score": cleaned_score[0],
            "raw_breakdown": raw_score[1],
            "cleaned_breakdown": cleaned_score[1],
            "columns": column_stats(cleaned, col_types),
        },
        cleaning_log=log,
        kpis=kpis,
        widgets=widgets,
        insights=insights,
        rows=rows,
    )
