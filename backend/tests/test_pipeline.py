"""End-to-end API and pipeline tests for Phase 1."""

from __future__ import annotations

import io
import json
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from openpyxl import Workbook

# Allow `pytest` from backend/ without installing the package.
BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.main import app  # noqa: E402


client = TestClient(app)


def _reject_nonfinite(constant: str) -> None:
    """json.loads parse_constant hook: NaN / Infinity must never appear."""
    raise ValueError(f"Non-finite JSON constant is not allowed: {constant}")


def _loads_strict(payload: str):
    return json.loads(payload, parse_constant=_reject_nonfinite)


def _csv_bytes(text: str) -> bytes:
    return text.encode("utf-8")


def _xlsx_bytes(sheets: dict[str, list[list[object]]]) -> bytes:
    """Build a multi-sheet workbook entirely in memory."""
    workbook = Workbook()
    first = True
    for name, rows in sheets.items():
        worksheet = workbook.active if first else workbook.create_sheet(name)
        if first:
            worksheet.title = name
            first = False
        for row in rows:
            worksheet.append(row)
    buffer = io.BytesIO()
    workbook.save(buffer)
    workbook.close()
    return buffer.getvalue()


def _blank_pdf_bytes() -> bytes:
    """Minimal valid PDF with a blank page and no extractable text/tables."""
    # Offsets are computed for this exact byte layout.
    parts = [
        b"%PDF-1.4\n",
        b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
        b"2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
        b"3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>\nendobj\n",
    ]
    offsets = [0]
    cursor = len(parts[0])
    body = parts[0]
    for part in parts[1:]:
        offsets.append(cursor)
        body += part
        cursor += len(part)
    xref_start = cursor
    xref = [b"xref\n0 4\n", b"0000000000 65535 f \n"]
    for offset in offsets[1:]:
        xref.append(f"{offset:010d} 00000 n \n".encode("ascii"))
    trailer = (
        b"trailer\n<< /Size 4 /Root 1 0 R >>\n"
        b"startxref\n"
        + str(xref_start).encode("ascii")
        + b"\n%%EOF\n"
    )
    return body + b"".join(xref) + trailer


DUPLICATE_CSV = """Order Date,Region,Revenue
2026-01-05,North,100
2026-01-06,South,200
2026-01-05,North,100
2026-01-07,East,150
2026-01-06,South,200
"""


def test_health():
    response = client.get("/api/health")
    assert response.status_code == 200
    payload = _loads_strict(response.text)
    assert payload.get("status") == "ok"


def test_sample_pipeline_is_json_safe_and_improves_score():
    response = client.get("/api/sample")
    assert response.status_code == 200
    payload = _loads_strict(response.text)

    summary = payload["summary"]
    assert summary["cleanedQualityScore"] > summary["rawQualityScore"]
    assert 0 <= summary["rawQualityScore"] <= 100
    assert 0 <= summary["cleanedQualityScore"] <= 100

    assert 1 <= len(payload["kpis"]) <= 4
    assert 2 <= len(payload["widgets"]) <= 4
    assert 3 <= len(payload["insights"]) <= 5
    assert payload["fileType"] == "csv"
    assert payload["rows"]
    assert summary["cleanedRows"] <= summary["rawRows"]


def test_csv_inspect_and_process_drop_duplicates_toggle():
    csv_bytes = _csv_bytes(DUPLICATE_CSV)

    inspect = client.post(
        "/api/inspect",
        files={"file": ("orders.csv", csv_bytes, "text/csv")},
    )
    assert inspect.status_code == 200
    inspect_payload = _loads_strict(inspect.text)
    assert inspect_payload["fileType"] == "csv"
    assert inspect_payload["rowCount"] == 5
    issue_ids = {issue["id"] for issue in inspect_payload["issues"]}
    assert "drop_duplicates" in issue_ids

    without_dedup = client.post(
        "/api/process",
        files={"file": ("orders.csv", csv_bytes, "text/csv")},
        data={
            "options": json.dumps(
                {
                    "enabledIssues": [
                        "drop_empty_rows",
                        "trim_case_text",
                        "parse_currency_percent",
                        "standardize_dates",
                        "fill_missing_numerics",
                    ],
                    "dropEmptyRows": True,
                }
            )
        },
    )
    assert without_dedup.status_code == 200
    kept = _loads_strict(without_dedup.text)
    assert kept["summary"]["cleanedRows"] == 5

    with_dedup = client.post(
        "/api/process",
        files={"file": ("orders.csv", csv_bytes, "text/csv")},
        data={
            "options": json.dumps(
                {
                    "enabledIssues": [
                        "drop_empty_rows",
                        "drop_duplicates",
                        "trim_case_text",
                        "parse_currency_percent",
                        "standardize_dates",
                        "fill_missing_numerics",
                    ],
                    "dropEmptyRows": True,
                }
            )
        },
    )
    assert with_dedup.status_code == 200
    dropped = _loads_strict(with_dedup.text)
    assert dropped["summary"]["cleanedRows"] == 3
    assert dropped["summary"]["cleanedRows"] < kept["summary"]["cleanedRows"]


def test_xlsx_multi_sheet_selection():
    workbook = _xlsx_bytes(
        {
            "Ignore": [["Skip", "Me"], ["a", "1"]],
            "Sales": [
                ["Region", "Revenue"],
                ["North", "100"],
                ["South", "200"],
                ["East", "150"],
            ],
        }
    )

    inspect = client.post(
        "/api/inspect",
        files={
            "file": (
                "book.xlsx",
                workbook,
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            )
        },
        data={"sheet": "Sales"},
    )
    assert inspect.status_code == 200
    payload = _loads_strict(inspect.text)
    assert payload["fileType"] == "xlsx"
    assert payload["sheets"] == ["Ignore", "Sales"]
    assert payload["selectedSheet"] == "Sales"
    assert payload["rowCount"] == 3
    assert payload["columnCount"] == 2
    names = [column["name"] for column in payload["columns"]]
    assert names == ["Region", "Revenue"]

    processed = client.post(
        "/api/process",
        files={
            "file": (
                "book.xlsx",
                workbook,
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            )
        },
        data={"options": json.dumps({"selectedSheet": "Sales"})},
    )
    assert processed.status_code == 200
    processed_payload = _loads_strict(processed.text)
    assert processed_payload["selectedSheet"] == "Sales"
    assert processed_payload["summary"]["rawRows"] == 3


def test_blank_pdf_returns_422():
    response = client.post(
        "/api/inspect",
        files={"file": ("scan.pdf", _blank_pdf_bytes(), "application/pdf")},
    )
    assert response.status_code == 422
    payload = _loads_strict(response.text)
    assert "detail" in payload
    detail = payload["detail"].lower()
    assert "pdf" in detail
    assert "csv" in detail or "xlsx" in detail


def test_upload_size_cap_returns_413(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setattr("app.main.MAX_UPLOAD_MB", 1)
    oversized = b"col\n" + (b"x" * (1 * 1024 * 1024 + 50))
    response = client.post(
        "/api/inspect",
        files={"file": ("big.csv", oversized, "text/csv")},
    )
    assert response.status_code == 413
    payload = _loads_strict(response.text)
    assert "detail" in payload


def test_row_cap_returns_413(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setattr("app.main.MAX_ROWS", 5)
    lines = ["Region,Revenue"] + [f"North,{i}" for i in range(6)]
    response = client.post(
        "/api/inspect",
        files={"file": ("many.csv", _csv_bytes("\n".join(lines)), "text/csv")},
    )
    assert response.status_code == 413
    payload = _loads_strict(response.text)
    assert "detail" in payload


def test_malformed_options_json_returns_422():
    csv_bytes = _csv_bytes(DUPLICATE_CSV)
    response = client.post(
        "/api/process",
        files={"file": ("orders.csv", csv_bytes, "text/csv")},
        data={"options": "{not-valid-json"},
    )
    assert response.status_code == 422
    payload = _loads_strict(response.text)
    assert "detail" in payload
