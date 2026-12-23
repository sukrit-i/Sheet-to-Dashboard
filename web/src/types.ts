/** Exact TypeScript mirror of backend/app/schemas.py camelCase JSON fields. */

export type ColumnType =
  | 'date'
  | 'number'
  | 'currency'
  | 'percent'
  | 'category'
  | 'text'
  | 'boolean'

export type FileType = 'csv' | 'xlsx' | 'pdf'

export type IssueId =
  | 'drop_empty_rows'
  | 'drop_duplicates'
  | 'trim_case_text'
  | 'parse_currency_percent'
  | 'standardize_dates'
  | 'fill_missing_numerics'

export type KpiFormat = 'currency' | 'percent' | 'number' | 'integer'
export type ChartType = 'bar' | 'line' | 'area' | 'pie' | 'scatter'
export type AggName = 'SUM' | 'AVG' | 'COUNT' | 'MEDIAN'
export type TimeBucket = 'day' | 'week' | 'month'

export interface ColumnMeta {
  name: string
  type: ColumnType
  nullCount: number
  uniqueCount: number
  sampleValues: string[]
}

export interface IssueItem {
  id: IssueId
  label: string
  description: string
  affectedCount: number
  defaultEnabled: boolean
  columns: string[]
}

export interface QualityBreakdown {
  completeness: number
  uniqueness: number
  consistency: number
  validity: number
}

export interface InspectResponse {
  fileName: string
  fileType: FileType
  sheets: string[]
  selectedSheet: string | null
  rowCount: number
  columnCount: number
  qualityScore: number
  qualityBreakdown: QualityBreakdown
  columns: ColumnMeta[]
  issues: IssueItem[]
  previewRows: Record<string, unknown>[]
}

export interface ProcessOptions {
  selectedSheet?: string | null
  enabledIssues?: string[] | null
  dropEmptyRows?: boolean
}

export interface CleaningLogEntry {
  action: string
  column: string | null
  affected: number
}

export interface ColumnStat {
  name: string
  type: ColumnType
  nullCount: number
  uniqueCount: number
  uniqueValues: string[]
  min: number | null
  max: number | null
  mean: number | null
}

export interface Summary {
  rawRows: number
  cleanedRows: number
  rawQualityScore: number
  cleanedQualityScore: number
  rawBreakdown: QualityBreakdown
  cleanedBreakdown: QualityBreakdown
  columns: ColumnStat[]
}

export interface KpiCard {
  id: string
  label: string
  value: number | string
  format: KpiFormat
  deltaPct?: number | null
  sublabel?: string | null
}

export interface WidgetSpec {
  id: string
  title: string
  chartType: ChartType
  xKey: string
  yKey: string
  agg: AggName
  timeBucket: TimeBucket | null
}

export interface ProcessResponse {
  fileName: string
  fileType: FileType
  sheets: string[]
  selectedSheet: string | null
  summary: Summary
  cleaningLog: CleaningLogEntry[]
  kpis: KpiCard[]
  widgets: WidgetSpec[]
  insights: string[]
  rows: Record<string, unknown>[]
}

export interface HealthResponse {
  status: string
}
