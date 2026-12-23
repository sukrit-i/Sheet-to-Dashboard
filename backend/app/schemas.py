"""Pydantic v2 request/response models. JSON uses camelCase field names."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel


ColumnType = Literal["date", "number", "currency", "percent", "category", "text", "boolean"]
FileType = Literal["csv", "xlsx", "pdf"]
IssueId = Literal[
    "drop_empty_rows",
    "drop_duplicates",
    "trim_case_text",
    "parse_currency_percent",
    "standardize_dates",
    "fill_missing_numerics",
]
KpiFormat = Literal["currency", "percent", "number", "integer"]
ChartType = Literal["bar", "line", "area", "pie", "scatter"]
AggName = Literal["SUM", "AVG", "COUNT", "MEDIAN"]
TimeBucket = Literal["day", "week", "month"]


class CamelModel(BaseModel):
    """Serialize as camelCase while still accepting snake_case in Python."""

    model_config = ConfigDict(
        alias_generator=to_camel,
        populate_by_name=True,
        ser_json_inf_nan="null",
    )


class ColumnMeta(CamelModel):
    name: str
    type: ColumnType
    null_count: int
    unique_count: int
    sample_values: list[str] = Field(default_factory=list, max_length=5)


class IssueItem(CamelModel):
    id: IssueId
    label: str
    description: str
    affected_count: int
    default_enabled: bool
    columns: list[str]


class QualityBreakdown(CamelModel):
    completeness: float
    uniqueness: float
    consistency: float
    validity: float


class InspectResponse(CamelModel):
    file_name: str
    file_type: FileType
    sheets: list[str]
    selected_sheet: str | None
    row_count: int
    column_count: int
    quality_score: int
    quality_breakdown: QualityBreakdown
    columns: list[ColumnMeta]
    issues: list[IssueItem]
    preview_rows: list[dict[str, Any]]


class ProcessOptions(CamelModel):
    selected_sheet: str | None = None
    enabled_issues: list[str] | None = None
    drop_empty_rows: bool = True


class CleaningLogEntry(CamelModel):
    action: str
    column: str | None = None
    affected: int


class ColumnStat(CamelModel):
    name: str
    type: ColumnType
    null_count: int
    unique_count: int
    unique_values: list[str] = Field(default_factory=list, max_length=50)
    min: float | None = None
    max: float | None = None
    mean: float | None = None


class Summary(CamelModel):
    raw_rows: int
    cleaned_rows: int
    raw_quality_score: int
    cleaned_quality_score: int
    raw_breakdown: QualityBreakdown
    cleaned_breakdown: QualityBreakdown
    columns: list[ColumnStat]


class KpiCard(CamelModel):
    id: str
    label: str
    value: float | int | str
    format: KpiFormat
    delta_pct: float | None = None
    sublabel: str | None = None


class WidgetSpec(CamelModel):
    id: str
    title: str
    chart_type: ChartType
    x_key: str
    y_key: str
    agg: AggName
    time_bucket: TimeBucket | None = None


class ProcessResponse(CamelModel):
    file_name: str
    file_type: FileType
    sheets: list[str]
    selected_sheet: str | None
    summary: Summary
    cleaning_log: list[CleaningLogEntry]
    kpis: list[KpiCard] = Field(default_factory=list, max_length=4)
    widgets: list[WidgetSpec]
    insights: list[str]
    rows: list[dict[str, Any]]
