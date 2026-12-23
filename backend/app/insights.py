"""Deterministic KPI cards, chart widget specs, and plain-English insights."""

from __future__ import annotations

from collections import defaultdict
from datetime import datetime
from typing import Any

import pandas as pd

from app.cleaner import is_placeholder_null, parse_date, parse_number


NUMERIC_TYPES = {"number", "currency", "percent"}


def build_kpis(
    dataframe: pd.DataFrame,
    col_types: dict[str, str],
) -> list[dict[str, Any]]:
    """Build up to four KPI cards from the cleaned table."""
    if dataframe.empty:
        return []

    numeric_cols = [column for column, col_type in col_types.items() if col_type in NUMERIC_TYPES]
    category_cols = [column for column, col_type in col_types.items() if col_type == "category"]
    date_cols = [column for column, col_type in col_types.items() if col_type == "date"]
    primary = _primary_metric(numeric_cols, col_types)
    cards: list[dict[str, Any]] = []

    if primary:
        total = _sum_column(dataframe, primary)
        delta = _half_period_delta(dataframe, primary, date_cols[0] if date_cols else None)
        cards.append(
            {
                "id": "primary_total",
                "label": f"Total {primary}",
                "value": _round_number(total),
                "format": "currency" if col_types.get(primary) == "currency" else "number",
                "delta_pct": delta,
                "sublabel": "vs first half of the period" if delta is not None else None,
            }
        )
        cards.append(
            {
                "id": "primary_average",
                "label": f"Average {primary}",
                "value": _round_number(_mean_column(dataframe, primary)),
                "format": "currency" if col_types.get(primary) == "currency" else "number",
            }
        )

    cards.append(
        {
            "id": "record_count",
            "label": "Records",
            "value": int(len(dataframe)),
            "format": "integer",
        }
    )

    if category_cols and primary:
        category = category_cols[0]
        share, top_value = _top_category_share(dataframe, category, primary)
        cards.append(
            {
                "id": "top_category_share",
                "label": f"Top {category} share",
                "value": _round_number(share),
                "format": "percent",
                "sublabel": str(top_value) if top_value is not None else None,
            }
        )
    elif len(numeric_cols) >= 2:
        secondary = numeric_cols[1] if numeric_cols[0] == primary else numeric_cols[0]
        cards.append(
            {
                "id": "secondary_total",
                "label": f"Total {secondary}",
                "value": _round_number(_sum_column(dataframe, secondary)),
                "format": "currency" if col_types.get(secondary) == "currency" else "number",
            }
        )

    return cards[:4]


def build_widgets(
    dataframe: pd.DataFrame,
    col_types: dict[str, str],
) -> list[dict[str, Any]]:
    """Return 2-4 declarative chart specs when the columns support them."""
    numeric_cols = [column for column, col_type in col_types.items() if col_type in NUMERIC_TYPES]
    category_cols = [column for column, col_type in col_types.items() if col_type == "category"]
    date_cols = [column for column, col_type in col_types.items() if col_type == "date"]
    primary = _primary_metric(numeric_cols, col_types)
    widgets: list[dict[str, Any]] = []

    if date_cols and primary:
        widgets.append(
            {
                "id": "trend_primary",
                "title": f"{primary} over time",
                "chart_type": "line",
                "x_key": date_cols[0],
                "y_key": primary,
                "agg": "SUM",
                "time_bucket": _choose_time_bucket(dataframe, date_cols[0]),
            }
        )

    if category_cols and primary:
        widgets.append(
            {
                "id": "category_primary",
                "title": f"{primary} by {category_cols[0]}",
                "chart_type": "bar",
                "x_key": category_cols[0],
                "y_key": primary,
                "agg": "SUM",
                "time_bucket": None,
            }
        )

    if len(category_cols) >= 2 and primary:
        second = category_cols[1]
        unique_count = _unique_count(dataframe, second)
        widgets.append(
            {
                "id": "category_secondary",
                "title": f"{primary} by {second}",
                "chart_type": "pie" if unique_count <= 6 else "bar",
                "x_key": second,
                "y_key": primary,
                "agg": "SUM",
                "time_bucket": None,
            }
        )

    if len(numeric_cols) >= 2:
        widgets.append(
            {
                "id": "numeric_scatter",
                "title": f"{numeric_cols[0]} vs {numeric_cols[1]}",
                "chart_type": "scatter",
                "x_key": numeric_cols[0],
                "y_key": numeric_cols[1],
                "agg": "SUM",
                "time_bucket": None,
            }
        )

    # Keep the contract of 2-4 widgets when the data can support it.
    if len(widgets) > 4:
        widgets = widgets[:4]
    return widgets


def build_insights(
    dataframe: pd.DataFrame,
    col_types: dict[str, str],
    raw_score: int,
    cleaned_score: int,
    raw_rows: int,
    cleaned_rows: int,
) -> list[str]:
    """Produce 3-5 deterministic takeaways, including outlier flags and the score jump."""
    insights: list[str] = []
    numeric_cols = [column for column, col_type in col_types.items() if col_type in NUMERIC_TYPES]
    category_cols = [column for column, col_type in col_types.items() if col_type == "category"]
    date_cols = [column for column, col_type in col_types.items() if col_type == "date"]
    primary = _primary_metric(numeric_cols, col_types)

    if category_cols and primary:
        category = category_cols[0]
        shares = _category_shares(dataframe, category, primary)
        if shares:
            top_name, top_share = shares[0]
            bottom_name, bottom_share = shares[-1]
            insights.append(
                f"{top_name} is the top {category}, contributing {top_share:.1f}% of total {primary}."
            )
            if bottom_name != top_name:
                insights.append(
                    f"{bottom_name} is the lowest {category}, contributing {bottom_share:.1f}% of total {primary}."
                )

    if date_cols and primary:
        delta = _half_period_delta(dataframe, primary, date_cols[0])
        if delta is not None:
            direction = "up" if delta >= 0 else "down"
            insights.append(
                f"{primary} is {direction} {abs(delta):.1f}% in the second half of the period versus the first half."
            )

    if primary:
        outlier_count = _iqr_outlier_count(dataframe, primary)
        if outlier_count:
            insights.append(
                f"{outlier_count} high/low {primary} value(s) sit outside 1.5 × IQR; they are flagged for review and were not removed."
            )
        else:
            insights.append(
                f"No {primary} values fall outside the 1.5 × IQR fence, so no outliers were flagged."
            )

    delta_score = cleaned_score - raw_score
    insights.append(
        f"Cleaning moved the data-quality score from {raw_score} to {cleaned_score} "
        f"({delta_score:+d} points) and changed row count from {raw_rows} to {cleaned_rows}."
    )

    # Guarantee 3-5 insights even on sparse tables.
    if len(insights) < 3:
        insights.append(f"The cleaned table contains {cleaned_rows} rows and {len(dataframe.columns)} columns.")
    if len(insights) < 3:
        insights.append("Review column types and remaining blanks before sharing the dashboard.")
    return insights[:5]


def _primary_metric(numeric_cols: list[str], col_types: dict[str, str]) -> str | None:
    for column in numeric_cols:
        if col_types.get(column) == "currency":
            return column
    return numeric_cols[0] if numeric_cols else None


def _numeric_values(dataframe: pd.DataFrame, column: str) -> list[float]:
    values = []
    for value in dataframe[column].tolist():
        number = parse_number(value)
        if number is not None:
            values.append(number)
    return values


def _sum_column(dataframe: pd.DataFrame, column: str) -> float:
    return float(sum(_numeric_values(dataframe, column)))


def _mean_column(dataframe: pd.DataFrame, column: str) -> float:
    values = _numeric_values(dataframe, column)
    return float(sum(values) / len(values)) if values else 0.0


def _round_number(value: float) -> float | int:
    rounded = round(float(value), 4)
    return int(rounded) if float(rounded).is_integer() else rounded


def _sorted_by_date(dataframe: pd.DataFrame, date_column: str) -> pd.DataFrame:
    parsed = []
    for index, value in dataframe[date_column].items():
        stamp = parse_date(value)
        parsed.append((stamp or datetime.min, index))
    parsed.sort(key=lambda item: item[0])
    return dataframe.loc[[index for _, index in parsed]].reset_index(drop=True)


def _half_period_delta(
    dataframe: pd.DataFrame, metric: str, date_column: str | None
) -> float | None:
    if not date_column or date_column not in dataframe.columns:
        return None
    periods = {
        parse_date(value).date()
        for value in dataframe[date_column].tolist()
        if parse_date(value) is not None
    }
    if len(periods) < 2 or len(dataframe) < 2:
        return None
    ordered = _sorted_by_date(dataframe, date_column)
    midpoint = len(ordered) // 2
    first = _sum_column(ordered.iloc[:midpoint], metric)
    second = _sum_column(ordered.iloc[midpoint:], metric)
    if first == 0:
        return None
    return round(((second - first) / first) * 100.0, 2)


def _top_category_share(
    dataframe: pd.DataFrame, category: str, metric: str
) -> tuple[float, str | None]:
    shares = _category_shares(dataframe, category, metric)
    if not shares:
        return 0.0, None
    return shares[0][1], shares[0][0]


def _category_shares(
    dataframe: pd.DataFrame, category: str, metric: str
) -> list[tuple[str, float]]:
    totals: dict[str, float] = defaultdict(float)
    for _, row in dataframe.iterrows():
        if is_placeholder_null(row[category]):
            continue
        number = parse_number(row[metric])
        if number is None:
            continue
        totals[str(row[category])] += number
    grand = sum(totals.values())
    if grand == 0:
        return []
    ranked = sorted(totals.items(), key=lambda item: item[1], reverse=True)
    return [(name, (value / grand) * 100.0) for name, value in ranked]


def _unique_count(dataframe: pd.DataFrame, column: str) -> int:
    values = {
        str(value).strip()
        for value in dataframe[column].tolist()
        if not is_placeholder_null(value)
    }
    return len(values)


def _choose_time_bucket(dataframe: pd.DataFrame, date_column: str) -> str:
    stamps = [parse_date(value) for value in dataframe[date_column].tolist()]
    stamps = [stamp for stamp in stamps if stamp is not None]
    if len(stamps) < 2:
        return "day"
    span_days = (max(stamps) - min(stamps)).days
    if span_days <= 45:
        return "day"
    if span_days <= 180:
        return "week"
    return "month"


def _iqr_outlier_count(dataframe: pd.DataFrame, column: str) -> int:
    values = sorted(_numeric_values(dataframe, column))
    if len(values) < 4:
        return 0
    series = pd.Series(values)
    q1 = float(series.quantile(0.25))
    q3 = float(series.quantile(0.75))
    iqr = q3 - q1
    if iqr == 0:
        return 0
    lower = q1 - 1.5 * iqr
    upper = q3 + 1.5 * iqr
    return sum(1 for value in values if value < lower or value > upper)
