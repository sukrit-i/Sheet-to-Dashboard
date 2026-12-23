"""In-memory CSV / XLSX / PDF parsers. Never writes uploads to disk."""

from __future__ import annotations

import csv
import io
from dataclasses import dataclass
from datetime import date, datetime, time
from pathlib import Path

import pandas as pd
import pdfplumber
from openpyxl import load_workbook


ALLOWED_EXTENSIONS = {".csv", ".xlsx", ".pdf"}
CSV_DELIMITERS = (",", ";", "\t", "|")
PDF_FRIENDLY_ERROR = (
    "This PDF looks scanned or non-tabular, so tables could not be extracted. "
    "Please export the data as CSV or XLSX and upload that file instead."
)


class UploadTooLargeError(ValueError):
    """Raised when the upload exceeds MAX_UPLOAD_MB."""


class RowLimitExceededError(ValueError):
    """Raised when the parsed table exceeds MAX_ROWS."""


class UnsupportedFileTypeError(ValueError):
    """Raised for .xls and any extension other than csv/xlsx/pdf."""


class ParseValidationError(ValueError):
    """Raised when a file cannot be parsed into a usable table."""


@dataclass
class ParsedTable:
    dataframe: pd.DataFrame
    file_name: str
    file_type: str
    sheets: list[str]
    selected_sheet: str | None


def parse_upload(
    content: bytes,
    file_name: str,
    selected_sheet: str | None = None,
    max_upload_mb: int = 10,
    max_rows: int = 50000,
) -> ParsedTable:
    """Validate size/type, parse bytes in memory, sanitize headers, enforce row cap."""
    max_bytes = max_upload_mb * 1024 * 1024
    if len(content) > max_bytes:
        raise UploadTooLargeError(
            f"File exceeds the {max_upload_mb} MB upload limit."
        )

    extension = Path(file_name or "").suffix.lower()
    if extension == ".xls":
        raise UnsupportedFileTypeError(
            "Legacy .xls files are not supported. Please upload .xlsx, .csv, or .pdf."
        )
    if extension not in ALLOWED_EXTENSIONS:
        raise UnsupportedFileTypeError(
            "Unsupported file type. Please upload a .csv, .xlsx, or digital .pdf file."
        )

    if extension == ".csv":
        dataframe = _parse_csv(content)
        sheets: list[str] = []
        chosen_sheet = None
        file_type = "csv"
    elif extension == ".xlsx":
        dataframe, sheets, chosen_sheet = _parse_xlsx(content, selected_sheet)
        file_type = "xlsx"
    else:
        dataframe = _parse_pdf(content)
        sheets = []
        chosen_sheet = None
        file_type = "pdf"

    dataframe = _sanitize_headers(dataframe)
    if len(dataframe) > max_rows:
        raise RowLimitExceededError(
            f"File has {len(dataframe)} rows, which exceeds the {max_rows} row limit."
        )
    return ParsedTable(
        dataframe=dataframe,
        file_name=Path(file_name).name,
        file_type=file_type,
        sheets=sheets,
        selected_sheet=chosen_sheet,
    )


def _parse_csv(content: bytes) -> pd.DataFrame:
    """Decode CSV bytes and keep every cell as a raw string."""
    text = _decode_csv_bytes(content)
    delimiter = _sniff_delimiter(text)
    try:
        dataframe = pd.read_csv(
            io.BytesIO(text.encode("utf-8")),
            dtype=str,
            keep_default_na=False,
            sep=delimiter,
            engine="python",
        )
    except Exception as exc:  # pandas raises ParserError and friends
        raise ParseValidationError(f"Could not parse CSV: {exc}") from exc
    return dataframe.fillna("")


def _decode_csv_bytes(content: bytes) -> str:
    for encoding in ("utf-8-sig", "latin-1"):
        try:
            return content.decode(encoding)
        except UnicodeDecodeError:
            continue
    return content.decode("latin-1", errors="replace")


def _sniff_delimiter(text: str) -> str:
    sample = "\n".join(text.splitlines()[:20])
    try:
        dialect = csv.Sniffer().sniff(sample, delimiters="".join(CSV_DELIMITERS))
        if dialect.delimiter in CSV_DELIMITERS:
            return dialect.delimiter
    except csv.Error:
        pass

    header = text.splitlines()[0] if text.splitlines() else ""
    counts = {delimiter: header.count(delimiter) for delimiter in CSV_DELIMITERS}
    best = max(CSV_DELIMITERS, key=lambda item: counts[item])
    return best if counts[best] > 0 else ","


def _parse_xlsx(
    content: bytes, selected_sheet: str | None
) -> tuple[pd.DataFrame, list[str], str]:
    """Load one worksheet with openpyxl in read-only mode, preserving display strings."""
    try:
        workbook = load_workbook(io.BytesIO(content), read_only=True, data_only=True)
    except Exception as exc:
        raise ParseValidationError(f"Could not read Excel workbook: {exc}") from exc

    try:
        sheets = list(workbook.sheetnames)
        if not sheets:
            raise ParseValidationError("The workbook does not contain any sheets.")

        chosen = _choose_sheet(workbook, sheets, selected_sheet)
        worksheet = workbook[chosen]
        raw_rows: list[list[str]] = []
        for row in worksheet.iter_rows(values_only=True):
            raw_rows.append([_cell_to_display(value) for value in row])
    finally:
        workbook.close()

    dataframe = _rows_to_dataframe(raw_rows)
    return dataframe, sheets, chosen


def _choose_sheet(workbook, sheets: list[str], selected_sheet: str | None) -> str:
    if selected_sheet:
        if selected_sheet not in sheets:
            raise ParseValidationError(
                f"Sheet '{selected_sheet}' was not found. Available sheets: {', '.join(sheets)}."
            )
        return selected_sheet

    for name in sheets:
        worksheet = workbook[name]
        for row in worksheet.iter_rows(values_only=True):
            if any(value is not None and str(value).strip() != "" for value in row):
                return name
    return sheets[0]


def _cell_to_display(value: object) -> str:
    """Keep a stable string form of Excel cell values without writing temp files."""
    if value is None:
        return ""
    if isinstance(value, datetime):
        if value.hour == 0 and value.minute == 0 and value.second == 0 and value.microsecond == 0:
            return value.date().isoformat()
        return value.isoformat(sep=" ")
    if isinstance(value, date):
        return value.isoformat()
    if isinstance(value, time):
        return value.isoformat()
    if isinstance(value, bool):
        return "TRUE" if value else "FALSE"
    if isinstance(value, float) and value.is_integer():
        return str(int(value))
    return str(value)


def _parse_pdf(content: bytes) -> pd.DataFrame:
    """Extract tables from a digital PDF. Scanned / text-only PDFs are rejected."""
    try:
        pdf = pdfplumber.open(io.BytesIO(content))
    except Exception as exc:
        raise ParseValidationError(PDF_FRIENDLY_ERROR) from exc

    total_text_parts: list[str] = []
    collected_tables: list[list[list[str | None]]] = []
    try:
        for page in pdf.pages:
            page_text = page.extract_text() or ""
            total_text_parts.append(page_text)
            for table in page.extract_tables() or []:
                if table:
                    collected_tables.append(table)
    finally:
        pdf.close()

    total_text = "".join(total_text_parts).strip()
    usable_tables = [
        table
        for table in collected_tables
        if len(table) >= 2 and max((len(row) for row in table if row), default=0) >= 2
    ]
    if len(total_text) < 20 or not usable_tables:
        raise ParseValidationError(PDF_FRIENDLY_ERROR)

    merged_rows = _merge_pdf_tables(usable_tables)
    return _rows_to_dataframe(merged_rows)


def _merge_pdf_tables(tables: list[list[list[str | None]]]) -> list[list[str]]:
    """Stack tables and drop repeated header rows that reappear on later pages."""
    merged: list[list[str]] = []
    header: list[str] | None = None
    for table in tables:
        normalized = [[("" if cell is None else str(cell)) for cell in (row or [])] for row in table]
        if not normalized:
            continue
        start = 0
        first = [cell.strip() for cell in normalized[0]]
        if header is None:
            header = first
        elif first == header:
            start = 1
        merged.extend(normalized[start:])
    return merged


def _rows_to_dataframe(rows: list[list[str]]) -> pd.DataFrame:
    if not rows:
        raise ParseValidationError("The file does not contain a header row.")

    # Drop fully empty trailing rows that Excel/PDF extractors often emit.
    while rows and all(str(cell).strip() == "" for cell in rows[-1]):
        rows.pop()
    if not rows:
        raise ParseValidationError("The file does not contain a header row.")

    header = rows[0]
    width = max(len(header), max((len(row) for row in rows[1:]), default=0), 1)
    padded_header = list(header) + [""] * (width - len(header))
    data_rows = []
    for row in rows[1:]:
        padded = list(row) + [""] * (width - len(row))
        data_rows.append(padded[:width])
    return pd.DataFrame(data_rows, columns=padded_header, dtype=str).fillna("")


def _sanitize_headers(dataframe: pd.DataFrame) -> pd.DataFrame:
    """Strip names, replace blanks with Column_N, and suffix duplicate headers."""
    seen: dict[str, int] = {}
    cleaned: list[str] = []
    for index, raw in enumerate(dataframe.columns, start=1):
        name = str(raw).strip() if raw is not None else ""
        if name == "" or name.lower().startswith("unnamed"):
            name = f"Column_{index}"
        if name in seen:
            seen[name] += 1
            candidate = f"{name}_{seen[name]}"
            while candidate in seen:
                seen[name] += 1
                candidate = f"{name}_{seen[name]}"
            name = candidate
        seen[name] = 1
        cleaned.append(name)
    dataframe = dataframe.copy()
    dataframe.columns = cleaned
    return dataframe
