"""Type inference, data-quality scoring, issue detection, and cleaning."""

from __future__ import annotations

import math
import re
from datetime import datetime
from typing import Any

import pandas as pd

from app.schemas import ProcessOptions


PLACEHOLDER_NULLS = {"", "na", "n/a", "null", "none", "nan", "tbd", "-", "--", "nil"}

ISSUE_CATALOG: dict[str, dict[str, Any]] = {
    "drop_empty_rows": {
        "label": "Drop empty rows",
        "description": "Remove rows where every cell is blank or a placeholder null.",
        "default_enabled": True,
    },
    "drop_duplicates": {
        "label": "Drop duplicate rows",
        "description": "Remove repeated rows after trimming and ignoring letter case.",
        "default_enabled": True,
    },
    "trim_case_text": {
        "label": "Trim and normalize text",
        "description": "Strip extra spaces and align category casing to the majority form.",
        "default_enabled": True,
    },
    "parse_currency_percent": {
        "label": "Parse currency and percents",
        "description": "Convert currency and percent strings into plain numbers.",
        "default_enabled": True,
    },
    "standardize_dates": {
        "label": "Standardize dates",
        "description": "Rewrite date values as ISO YYYY-MM-DD.",
        "default_enabled": True,
    },
    "fill_missing_numerics": {
        "label": "Fill missing numerics",
        "description": "Fill blank numeric cells with the column median, rounded to 4 decimals.",
        "default_enabled": True,
    },
}

CLEANING_ORDER = [
    "drop_empty_rows",
    "trim_case_text",
    "drop_duplicates",
    "parse_currency_percent",
    "standardize_dates",
    "fill_missing_numerics",
]

DATE_FORMATS = (
    "%Y-%m-%d",
    "%Y/%m/%d",
    "%m/%d/%Y",
    "%d/%m/%Y",
    "%m-%d-%Y",
    "%d-%m-%Y",
    "%d.%m.%Y",
    "%m.%d.%Y",
    "%b %d, %Y",
    "%B %d, %Y",
    "%d %b %Y",
    "%d %B %Y",
    "%b %d %Y",
    "%Y-%m-%d %H:%M:%S",
    "%m/%d/%Y %H:%M:%S",
)

BOOLEAN_TRUE = {"true", "yes", "y", "t", "1"}
BOOLEAN_FALSE = {"false", "no", "n", "f", "0"}
BOOLEAN_VALUES = BOOLEAN_TRUE | BOOLEAN_FALSE

CURRENCY_HINTS = ("revenue", "price", "amount", "cost", "sales", "income", "profit", "fee")
PERCENT_HINTS = ("%", "percent", "pct", "discount", "rate")

_CURRENCY_TOKEN = re.compile(r"[\$€£¥₹]|usd|eur|gbp|inr", re.IGNORECASE)
_NUMBER_STRIP = re.compile(r"[\$€£¥₹,\s]")
_MULTI_SPACE = re.compile(r"\s+")


def is_placeholder_null(value: Any) -> bool:
    if value is None:
        return True
    if isinstance(value, float) and (math.isnan(value) or not math.isfinite(value)):
        return True
    try:
        if pd.isna(value):
            return True
    except (TypeError, ValueError):
        pass
    text = str(value).strip().lower()
    return text in PLACEHOLDER_NULLS


def _as_text(value: Any) -> str:
    if is_placeholder_null(value):
        return ""
    return str(value)


def infer_column_types(dataframe: pd.DataFrame) -> dict[str, str]:
    """Infer a ColumnType for every column from non-null sample values."""
    types: dict[str, str] = {}
    for column in dataframe.columns:
        types[str(column)] = _infer_one_column(str(column), dataframe[column])
    return types


def _infer_one_column(name: str, series: pd.Series) -> str:
    values = [_as_text(value) for value in series.tolist() if not is_placeholder_null(value)]
    if not values:
        return "text"

    header = name.lower()
    total = len(values)
    currency_hits = sum(1 for value in values if _looks_like_currency(value))
    percent_hits = sum(1 for value in values if _looks_like_percent(value))
    number_hits = sum(1 for value in values if parse_number(value) is not None)
    date_hits = sum(1 for value in values if parse_date(value) is not None)
    boolean_hits = sum(1 for value in values if value.strip().lower() in BOOLEAN_VALUES)
    header_currency = any(hint in header for hint in CURRENCY_HINTS)
    header_percent = any(hint in header for hint in PERCENT_HINTS)

    if currency_hits / total >= 0.5 or (header_currency and number_hits / total >= 0.8):
        return "currency"
    if percent_hits / total >= 0.5 or (header_percent and number_hits / total >= 0.8):
        return "percent"
    # Dates before numbers so YYYY-MM-DD is not treated as a numeric id.
    if date_hits / total >= 0.7:
        return "date"
    if boolean_hits / total >= 0.9 and not header_currency:
        unique_bools = {value.strip().lower() for value in values}
        if unique_bools <= BOOLEAN_VALUES and not unique_bools <= {"0", "1"}:
            return "boolean"
        if unique_bools <= {"0", "1"} and any(token in header for token in ("flag", "bool", "active", "is_")):
            return "boolean"
    if number_hits / total >= 0.8:
        return "number"

    distinct = len({value.strip().lower() for value in values})
    threshold = min(30, max(12, int(round(0.3 * total))))
    if distinct <= threshold:
        return "category"
    return "text"


def _looks_like_currency(value: str) -> bool:
    text = value.strip()
    if _CURRENCY_TOKEN.search(text):
        return parse_number(text) is not None
    if text.startswith("(") and text.endswith(")") and parse_number(text) is not None:
        return True
    return False


def _looks_like_percent(value: str) -> bool:
    return "%" in value and parse_number(value) is not None


def parse_number(value: Any) -> float | None:
    """Coerce currency/percent/plain numeric strings to a finite float."""
    if isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        number = float(value)
        return number if math.isfinite(number) else None
    if is_placeholder_null(value):
        return None

    text = str(value).strip()
    negative = False
    if text.startswith("(") and text.endswith(")"):
        negative = True
        text = text[1:-1].strip()
    if text.endswith("%"):
        text = text[:-1].strip()
    text = _CURRENCY_TOKEN.sub("", text)
    text = _NUMBER_STRIP.sub("", text)
    if text in {"", "+", "-", ".", "+.", "-."}:
        return None
    try:
        number = float(text)
    except ValueError:
        return None
    if not math.isfinite(number):
        return None
    return -number if negative else number


def parse_date(value: Any) -> datetime | None:
    if isinstance(value, datetime):
        return value
    if is_placeholder_null(value):
        return None
    text = str(value).strip()
    if not text or parse_number(text) is not None and not re.search(r"[-/. ]", text):
        # Bare numbers such as 20260115 or 100 are not treated as dates.
        if parse_number(text) is not None:
            return None
    for fmt in DATE_FORMATS:
        try:
            return datetime.strptime(text, fmt)
        except ValueError:
            continue
    try:
        parsed = pd.to_datetime(text, errors="coerce", utc=False)
    except (ValueError, TypeError, OverflowError):
        return None
    if pd.isna(parsed):
        return None
    if isinstance(parsed, pd.Timestamp):
        return parsed.to_pydatetime().replace(tzinfo=None)
    return None


def date_format_signature(value: str) -> str:
    text = value.strip()
    for fmt in DATE_FORMATS:
        try:
            datetime.strptime(text, fmt)
            return fmt
        except ValueError:
            continue
    return "other"


def currency_format_signature(value: str) -> str:
    text = value.strip()
    flags = []
    if _CURRENCY_TOKEN.search(text):
        flags.append("symbol")
    if "," in text:
        flags.append("comma")
    if "(" in text:
        flags.append("paren")
    if "." in text:
        flags.append("decimal")
    return "|".join(flags) or "plain"


def calculate_quality_score(
    dataframe: pd.DataFrame, col_types: dict[str, str]
) -> tuple[int, dict[str, float]]:
    """Return a 0-100 score plus the four transparent component scores."""
    empty = {"completeness": 0.0, "uniqueness": 0.0, "consistency": 0.0, "validity": 0.0}
    if dataframe is None or dataframe.empty or len(dataframe.columns) == 0:
        return 0, empty

    total_rows = len(dataframe)
    total_cells = total_rows * len(dataframe.columns)
    if total_cells == 0:
        return 0, empty

    missing_cells = 0
    non_empty_cells = 0
    format_issues = 0
    invalid_cells = 0
    format_rules = _precompute_format_rules(dataframe, col_types)

    normalized_rows: list[tuple[str, ...]] = []
    for _, row in dataframe.iterrows():
        normalized = []
        for column in dataframe.columns:
            raw = row[column]
            text = "" if raw is None else str(raw)
            name = str(column)
            if is_placeholder_null(raw):
                missing_cells += 1
                normalized.append("")
                continue
            non_empty_cells += 1
            normalized.append(text.strip().lower())
            if _has_format_issue(text, name, col_types.get(name, "text"), format_rules):
                format_issues += 1
            if _is_invalid_cell(raw, col_types.get(name, "text")):
                invalid_cells += 1
        normalized_rows.append(tuple(normalized))

    unique_rows = len(set(normalized_rows))
    duplicate_rows = total_rows - unique_rows

    completeness = 35.0 * (1.0 - (missing_cells / total_cells))
    uniqueness = 25.0 * (1.0 - (duplicate_rows / total_rows))
    if non_empty_cells == 0:
        consistency = 0.0
        validity = 0.0
    else:
        consistency = 20.0 * (1.0 - (format_issues / non_empty_cells))
        validity = 20.0 * (1.0 - (invalid_cells / non_empty_cells))

    breakdown = {
        "completeness": round(max(0.0, completeness), 2),
        "uniqueness": round(max(0.0, uniqueness), 2),
        "consistency": round(max(0.0, consistency), 2),
        "validity": round(max(0.0, validity), 2),
    }
    score = int(round(sum(breakdown.values())))
    score = max(0, min(100, score))
    return score, breakdown


def _precompute_format_rules(
    dataframe: pd.DataFrame, col_types: dict[str, str]
) -> dict[str, dict[str, str]]:
    """Cache majority casing / date / currency signatures so scoring stays linear."""
    rules: dict[str, dict[str, str]] = {}
    for column in dataframe.columns:
        name = str(column)
        col_type = col_types.get(name, "text")
        if col_type == "category":
            counts: dict[str, dict[str, int]] = {}
            for value in dataframe[column].tolist():
                if is_placeholder_null(value):
                    continue
                stripped = str(value).strip()
                key = stripped.lower()
                counts.setdefault(key, {})
                counts[key][stripped] = counts[key].get(stripped, 0) + 1
            rules[name] = {
                key: max(forms.items(), key=lambda item: (item[1], item[0]))[0]
                for key, forms in counts.items()
            }
        elif col_type in {"date", "currency", "percent"}:
            signature_fn = date_format_signature if col_type == "date" else currency_format_signature
            signatures: dict[str, int] = {}
            for value in dataframe[column].tolist():
                if is_placeholder_null(value):
                    continue
                signature = signature_fn(str(value))
                signatures[signature] = signatures.get(signature, 0) + 1
            majority = (
                max(signatures.items(), key=lambda item: (item[1], item[0]))[0]
                if signatures
                else ""
            )
            rules[name] = {"__majority__": majority, "__mixed__": "1" if len(signatures) > 1 else "0"}
    return rules


def _has_format_issue(
    text: str, column: str, col_type: str, format_rules: dict[str, dict[str, str]]
) -> bool:
    if text != text.strip() or "  " in text or "\t" in text:
        return True
    rules = format_rules.get(column, {})
    if col_type == "category":
        majority = rules.get(text.strip().lower())
        return majority is not None and text.strip() != majority
    if col_type == "date":
        if rules.get("__mixed__") != "1":
            return False
        return date_format_signature(text) != rules.get("__majority__")
    if col_type in {"currency", "percent"}:
        if rules.get("__mixed__") != "1":
            return False
        return currency_format_signature(text) != rules.get("__majority__")
    return False


def _is_invalid_cell(value: Any, col_type: str) -> bool:
    if col_type in {"number", "currency", "percent"}:
        number = parse_number(value)
        return number is None or not math.isfinite(number)
    if col_type == "date":
        return parse_date(value) is None
    if col_type == "boolean":
        return str(value).strip().lower() not in BOOLEAN_VALUES
    return False


def detect_issues(dataframe: pd.DataFrame, col_types: dict[str, str]) -> list[dict[str, Any]]:
    """Return only cleaning issues whose affectedCount is greater than zero."""
    issues: list[dict[str, Any]] = []

    empty_rows = _count_empty_rows(dataframe)
    if empty_rows:
        issues.append(_issue("drop_empty_rows", empty_rows, list(dataframe.columns)))

    duplicate_rows = _count_duplicate_rows(dataframe)
    if duplicate_rows:
        issues.append(_issue("drop_duplicates", duplicate_rows, list(dataframe.columns)))

    trim_columns, trim_count = _trim_case_impact(dataframe, col_types)
    if trim_count:
        issues.append(_issue("trim_case_text", trim_count, trim_columns))

    parse_columns = [
        column
        for column, col_type in col_types.items()
        if col_type in {"currency", "percent"}
    ]
    parse_count = _parse_impact(dataframe, parse_columns)
    if parse_count:
        issues.append(_issue("parse_currency_percent", parse_count, parse_columns))

    date_columns = [column for column, col_type in col_types.items() if col_type == "date"]
    date_count = _date_impact(dataframe, date_columns)
    if date_count:
        issues.append(_issue("standardize_dates", date_count, date_columns))

    numeric_columns = [
        column
        for column, col_type in col_types.items()
        if col_type in {"number", "currency", "percent"}
    ]
    missing_numeric = _missing_numeric_count(dataframe, numeric_columns)
    if missing_numeric:
        issues.append(_issue("fill_missing_numerics", missing_numeric, numeric_columns))

    return issues


def _issue(issue_id: str, affected: int, columns: list[str]) -> dict[str, Any]:
    meta = ISSUE_CATALOG[issue_id]
    return {
        "id": issue_id,
        "label": meta["label"],
        "description": meta["description"],
        "affected_count": affected,
        "default_enabled": meta["default_enabled"],
        "columns": columns,
    }


def _count_empty_rows(dataframe: pd.DataFrame) -> int:
    count = 0
    for _, row in dataframe.iterrows():
        if all(is_placeholder_null(row[column]) for column in dataframe.columns):
            count += 1
    return count


def _row_key(row: pd.Series, columns) -> tuple[str, ...]:
    return tuple(
        "" if is_placeholder_null(row[column]) else str(row[column]).strip().lower()
        for column in columns
    )


def _count_duplicate_rows(dataframe: pd.DataFrame) -> int:
    seen: set[tuple[str, ...]] = set()
    duplicates = 0
    for _, row in dataframe.iterrows():
        key = _row_key(row, dataframe.columns)
        if key in seen:
            duplicates += 1
        else:
            seen.add(key)
    return duplicates


def _trim_case_impact(
    dataframe: pd.DataFrame, col_types: dict[str, str]
) -> tuple[list[str], int]:
    columns: list[str] = []
    affected = 0
    majority_case = _majority_category_forms(dataframe, col_types)
    for column in dataframe.columns:
        column_hits = 0
        col_type = col_types.get(str(column), "text")
        for value in dataframe[column].tolist():
            if is_placeholder_null(value):
                if str(value) != "":
                    column_hits += 1
                continue
            cleaned = _normalize_text_value(str(value), str(column), col_type, majority_case)
            if cleaned != str(value):
                column_hits += 1
        if column_hits:
            columns.append(str(column))
            affected += column_hits
    return columns, affected


def _majority_category_forms(
    dataframe: pd.DataFrame, col_types: dict[str, str]
) -> dict[str, dict[str, str]]:
    mapping: dict[str, dict[str, str]] = {}
    for column, col_type in col_types.items():
        if col_type != "category" or column not in dataframe.columns:
            continue
        counts: dict[str, dict[str, int]] = {}
        for value in dataframe[column].tolist():
            if is_placeholder_null(value):
                continue
            stripped = _MULTI_SPACE.sub(" ", str(value).strip())
            key = stripped.lower()
            counts.setdefault(key, {})
            counts[key][stripped] = counts[key].get(stripped, 0) + 1
        mapping[column] = {
            key: max(forms.items(), key=lambda item: (item[1], item[0]))[0]
            for key, forms in counts.items()
        }
    return mapping


def _normalize_text_value(
    value: str,
    column: str,
    col_type: str,
    majority_case: dict[str, dict[str, str]],
) -> str:
    stripped = _MULTI_SPACE.sub(" ", value.strip())
    if col_type == "category":
        return majority_case.get(column, {}).get(stripped.lower(), stripped)
    return stripped


def _parse_impact(dataframe: pd.DataFrame, columns: list[str]) -> int:
    affected = 0
    for column in columns:
        if column not in dataframe.columns:
            continue
        for value in dataframe[column].tolist():
            if is_placeholder_null(value):
                continue
            number = parse_number(value)
            if number is None:
                continue
            if str(value).strip() != _number_to_clean_string(number):
                affected += 1
    return affected


def _date_impact(dataframe: pd.DataFrame, columns: list[str]) -> int:
    affected = 0
    for column in columns:
        if column not in dataframe.columns:
            continue
        for value in dataframe[column].tolist():
            if is_placeholder_null(value):
                continue
            parsed = parse_date(value)
            if parsed is None:
                continue
            iso = parsed.date().isoformat()
            if str(value).strip() != iso:
                affected += 1
    return affected


def _missing_numeric_count(dataframe: pd.DataFrame, columns: list[str]) -> int:
    affected = 0
    for column in columns:
        if column not in dataframe.columns:
            continue
        for value in dataframe[column].tolist():
            if is_placeholder_null(value):
                affected += 1
    return affected


def _number_to_clean_string(number: float) -> str:
    if float(number).is_integer():
        return str(int(number))
    return str(number)


def enabled_issue_ids(options: ProcessOptions) -> list[str]:
    if options.enabled_issues is None:
        enabled = [issue_id for issue_id, meta in ISSUE_CATALOG.items() if meta["default_enabled"]]
    else:
        enabled = [issue_id for issue_id in options.enabled_issues if issue_id in ISSUE_CATALOG]
    if not options.drop_empty_rows:
        enabled = [issue_id for issue_id in enabled if issue_id != "drop_empty_rows"]
    return [issue_id for issue_id in CLEANING_ORDER if issue_id in enabled]


def clean_dataframe(
    raw_df: pd.DataFrame, options: ProcessOptions
) -> tuple[pd.DataFrame, list[dict[str, Any]], dict[str, str], tuple[int, dict[str, float]], tuple[int, dict[str, float]]]:
    """Apply enabled cleaning steps in the required order and re-score with original types."""
    col_types = infer_column_types(raw_df)
    raw_score = calculate_quality_score(raw_df, col_types)
    dataframe = raw_df.copy()
    log: list[dict[str, Any]] = []
    enabled = enabled_issue_ids(options)

    if "drop_empty_rows" in enabled:
        dataframe, dropped = _drop_empty_rows(dataframe)
        if dropped:
            log.append({"action": "drop_empty_rows", "column": None, "affected": dropped})

    if "trim_case_text" in enabled:
        dataframe, trim_log = _apply_trim_case(dataframe, col_types)
        log.extend(trim_log)

    if "drop_duplicates" in enabled:
        dataframe, dropped = _drop_duplicates(dataframe)
        if dropped:
            log.append({"action": "drop_duplicates", "column": None, "affected": dropped})

    if "parse_currency_percent" in enabled:
        dataframe, parse_log = _apply_parse_currency_percent(dataframe, col_types)
        log.extend(parse_log)

    if "standardize_dates" in enabled:
        dataframe, date_log = _apply_standardize_dates(dataframe, col_types)
        log.extend(date_log)

    if "fill_missing_numerics" in enabled:
        dataframe, fill_log = _apply_fill_missing_numerics(dataframe, col_types)
        log.extend(fill_log)

    cleaned_score = calculate_quality_score(dataframe, col_types)
    return dataframe, log, col_types, raw_score, cleaned_score


def _drop_empty_rows(dataframe: pd.DataFrame) -> tuple[pd.DataFrame, int]:
    mask = [
        not all(is_placeholder_null(row[column]) for column in dataframe.columns)
        for _, row in dataframe.iterrows()
    ]
    cleaned = dataframe.loc[mask].reset_index(drop=True)
    return cleaned, int(len(dataframe) - len(cleaned))


def _drop_duplicates(dataframe: pd.DataFrame) -> tuple[pd.DataFrame, int]:
    seen: set[tuple[str, ...]] = set()
    keep_indices: list[int] = []
    for index, row in dataframe.iterrows():
        key = _row_key(row, dataframe.columns)
        if key in seen:
            continue
        seen.add(key)
        keep_indices.append(index)
    cleaned = dataframe.loc[keep_indices].reset_index(drop=True)
    return cleaned, int(len(dataframe) - len(cleaned))


def _apply_trim_case(
    dataframe: pd.DataFrame, col_types: dict[str, str]
) -> tuple[pd.DataFrame, list[dict[str, Any]]]:
    majority_case = _majority_category_forms(dataframe, col_types)
    log: list[dict[str, Any]] = []
    for column in dataframe.columns:
        col_type = col_types.get(str(column), "text")
        affected = 0
        new_values = []
        for value in dataframe[column].tolist():
            if is_placeholder_null(value):
                new_values.append("")
                if str(value) != "":
                    affected += 1
                continue
            cleaned = _normalize_text_value(str(value), str(column), col_type, majority_case)
            new_values.append(cleaned)
            if cleaned != str(value):
                affected += 1
        dataframe[column] = new_values
        if affected:
            log.append({"action": "trim_case_text", "column": str(column), "affected": affected})
    return dataframe, log


def _apply_parse_currency_percent(
    dataframe: pd.DataFrame, col_types: dict[str, str]
) -> tuple[pd.DataFrame, list[dict[str, Any]]]:
    log: list[dict[str, Any]] = []
    for column, col_type in col_types.items():
        if col_type not in {"currency", "percent"} or column not in dataframe.columns:
            continue
        affected = 0
        new_values = []
        for value in dataframe[column].tolist():
            if is_placeholder_null(value):
                new_values.append("")
                continue
            number = parse_number(value)
            if number is None:
                new_values.append(value)
                continue
            cleaned = _number_to_clean_string(number)
            new_values.append(cleaned)
            if str(value).strip() != cleaned:
                affected += 1
        dataframe[column] = new_values
        if affected:
            log.append(
                {"action": "parse_currency_percent", "column": column, "affected": affected}
            )
    return dataframe, log


def _apply_standardize_dates(
    dataframe: pd.DataFrame, col_types: dict[str, str]
) -> tuple[pd.DataFrame, list[dict[str, Any]]]:
    log: list[dict[str, Any]] = []
    for column, col_type in col_types.items():
        if col_type != "date" or column not in dataframe.columns:
            continue
        affected = 0
        new_values = []
        for value in dataframe[column].tolist():
            if is_placeholder_null(value):
                new_values.append("")
                continue
            parsed = parse_date(value)
            if parsed is None:
                new_values.append(value)
                continue
            iso = parsed.date().isoformat()
            new_values.append(iso)
            if str(value).strip() != iso:
                affected += 1
        dataframe[column] = new_values
        if affected:
            log.append({"action": "standardize_dates", "column": column, "affected": affected})
    return dataframe, log


def _apply_fill_missing_numerics(
    dataframe: pd.DataFrame, col_types: dict[str, str]
) -> tuple[pd.DataFrame, list[dict[str, Any]]]:
    log: list[dict[str, Any]] = []
    for column, col_type in col_types.items():
        if col_type not in {"number", "currency", "percent"} or column not in dataframe.columns:
            continue
        numbers = [
            parse_number(value)
            for value in dataframe[column].tolist()
            if not is_placeholder_null(value) and parse_number(value) is not None
        ]
        if not numbers:
            continue
        median = round(float(pd.Series(numbers).median()), 4)
        fill_value = _number_to_clean_string(median)
        affected = 0
        new_values = []
        for value in dataframe[column].tolist():
            if is_placeholder_null(value):
                new_values.append(fill_value)
                affected += 1
            else:
                new_values.append(value)
        dataframe[column] = new_values
        if affected:
            log.append(
                {"action": "fill_missing_numerics", "column": column, "affected": affected}
            )
    return dataframe, log


def json_safe_value(value: Any, col_type: str | None = None) -> Any:
    """Convert a cell to a JSON-safe Python primitive. Never emit NaN/Inf/NaT."""
    if is_placeholder_null(value):
        return None
    if col_type in {"number", "currency", "percent"}:
        number = parse_number(value)
        if number is None:
            return None
        if float(number).is_integer():
            return int(number)
        return float(number)
    if col_type == "boolean":
        text = str(value).strip().lower()
        if text in BOOLEAN_TRUE:
            return True
        if text in BOOLEAN_FALSE:
            return False
        return str(value)
    if col_type == "date":
        parsed = parse_date(value)
        if parsed is not None:
            return parsed.date().isoformat()
    if isinstance(value, (int, bool)):
        return value
    if isinstance(value, float):
        if not math.isfinite(value):
            return None
        return int(value) if value.is_integer() else value
    return str(value)


def df_to_json_safe_rows(
    dataframe: pd.DataFrame, col_types: dict[str, str]
) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    for _, row in dataframe.iterrows():
        item = {}
        for column in dataframe.columns:
            item[str(column)] = json_safe_value(row[column], col_types.get(str(column)))
        rows.append(item)
    return rows


def column_preview_meta(
    dataframe: pd.DataFrame, col_types: dict[str, str]
) -> list[dict[str, Any]]:
    columns = []
    for column in dataframe.columns:
        name = str(column)
        values = dataframe[column].tolist()
        non_null = [value for value in values if not is_placeholder_null(value)]
        unique = []
        seen = set()
        for value in non_null:
            text = str(value)
            if text not in seen:
                seen.add(text)
                unique.append(text)
        columns.append(
            {
                "name": name,
                "type": col_types.get(name, "text"),
                "null_count": len(values) - len(non_null),
                "unique_count": len({str(value).strip() for value in non_null}),
                "sample_values": unique[:5],
            }
        )
    return columns


def column_stats(dataframe: pd.DataFrame, col_types: dict[str, str]) -> list[dict[str, Any]]:
    stats = []
    for column in dataframe.columns:
        name = str(column)
        col_type = col_types.get(name, "text")
        values = dataframe[column].tolist()
        non_null = [value for value in values if not is_placeholder_null(value)]
        unique_values: list[str] = []
        seen = set()
        for value in non_null:
            text = str(json_safe_value(value, col_type))
            if text not in seen:
                seen.add(text)
                unique_values.append(text)
            if len(unique_values) >= 50:
                break
        minimum = maximum = mean = None
        if col_type in {"number", "currency", "percent"}:
            numbers = [parse_number(value) for value in non_null]
            numbers = [number for number in numbers if number is not None]
            if numbers:
                minimum = float(min(numbers))
                maximum = float(max(numbers))
                mean = float(sum(numbers) / len(numbers))
        stats.append(
            {
                "name": name,
                "type": col_type,
                "null_count": len(values) - len(non_null),
                "unique_count": len({str(value).strip() for value in non_null}),
                "unique_values": unique_values[:50],
                "min": minimum,
                "max": maximum,
                "mean": mean,
            }
        )
    return stats
