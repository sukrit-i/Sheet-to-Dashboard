import type {
  ColumnStat,
  KpiCard,
  KpiFormat,
  Summary,
  TimeBucket,
  WidgetSpec,
} from '../types'

export type Row = Record<string, unknown>

export interface FilterState {
  dateRange: { start: string; end: string }
  categories: Record<string, string[]>
  numericRange: { column: string; min: number; max: number } | null
  search: string
  crossFilter: { column: string; value: string } | null
}

export interface AggregatedPoint {
  label: string
  value: number
  x?: number
  y?: number
}

export const EMPTY_FILTER_STATE: FilterState = {
  dateRange: { start: '', end: '' },
  categories: {},
  numericRange: null,
  search: '',
  crossFilter: null,
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}/
const ISO_MONTH = /^\d{4}-\d{2}$/

export function isFilterActive(filterState: FilterState): boolean {
  return countActiveFilters(filterState) > 0
}

export function countActiveFilters(filterState: FilterState): number {
  let count = 0
  if (filterState.dateRange.start || filterState.dateRange.end) count += 1
  count += Object.values(filterState.categories).filter((values) => values.length > 0).length
  if (filterState.numericRange) count += 1
  if (filterState.search.trim()) count += 1
  if (filterState.crossFilter) count += 1
  return count
}

export function filterRows(
  rows: Row[],
  filterState: FilterState,
  columnStats: ColumnStat[],
): Row[] {
  const dateColumn = columnStats.find((column) => column.type === 'date')?.name
  const search = filterState.search.trim().toLowerCase()

  return rows.filter((row) => {
    if (dateColumn && (filterState.dateRange.start || filterState.dateRange.end)) {
      const iso = toIsoDate(row[dateColumn])
      if (!iso) return false
      if (filterState.dateRange.start && iso < filterState.dateRange.start) return false
      if (filterState.dateRange.end && iso > filterState.dateRange.end) return false
    }

    for (const [column, selected] of Object.entries(filterState.categories)) {
      if (!selected.length) continue
      const value = cellText(row[column])
      if (!selected.includes(value)) return false
    }

    if (filterState.numericRange) {
      const numeric = toNumber(row[filterState.numericRange.column])
      if (numeric === null) return false
      if (numeric < filterState.numericRange.min || numeric > filterState.numericRange.max) {
        return false
      }
    }

    if (search) {
      const haystack = Object.values(row)
        .map((value) => cellText(value).toLowerCase())
        .join(' ')
      if (!haystack.includes(search)) return false
    }

    if (filterState.crossFilter) {
      if (!matchesCrossFilter(row, filterState.crossFilter.column, filterState.crossFilter.value)) {
        return false
      }
    }

    return true
  })
}

export function bucketDate(isoDate: string, bucket: TimeBucket): string {
  const iso = toIsoDate(isoDate)
  if (!iso) return isoDate
  if (bucket === 'day') return iso
  if (bucket === 'month') return iso.slice(0, 7)
  return isoWeekMonday(iso)
}

export function aggregateWidgetData(rows: Row[], spec: WidgetSpec): AggregatedPoint[] {
  if (!rows.length) return []

  if (spec.chartType === 'scatter') {
    const points: AggregatedPoint[] = []
    for (const row of rows) {
      const x = toNumber(row[spec.xKey])
      const y = toNumber(row[spec.yKey])
      if (x === null || y === null) continue
      points.push({
        label: `${spec.xKey}: ${x}`,
        value: y,
        x,
        y,
      })
      if (points.length >= 500) break
    }
    return points
  }

  const groups = new Map<string, number[]>()
  const dateAxis = rows.some((row) => toIsoDate(row[spec.xKey]) !== null)

  for (const row of rows) {
    const raw = row[spec.xKey]
    if (raw === null || raw === undefined || raw === '') continue
    let label = cellText(raw)
    if (spec.timeBucket && toIsoDate(raw)) {
      label = bucketDate(String(raw), spec.timeBucket)
    }
    const bucket = groups.get(label) ?? []
    if (spec.agg === 'COUNT') {
      bucket.push(1)
    } else {
      const numeric = toNumber(row[spec.yKey])
      if (numeric !== null) bucket.push(numeric)
    }
    groups.set(label, bucket)
  }

  let points: AggregatedPoint[] = Array.from(groups.entries()).map(([label, values]) => ({
    label,
    value: aggregateValues(values, spec.agg),
  }))

  if (dateAxis || spec.timeBucket) {
    points.sort((a, b) => a.label.localeCompare(b.label))
  } else if (spec.chartType === 'bar' || spec.chartType === 'pie') {
    points.sort((a, b) => b.value - a.value)
  }

  if (spec.chartType === 'pie' && points.length > 8) {
    const top = points.slice(0, 8)
    const otherValue = points.slice(8).reduce((sum, point) => sum + point.value, 0)
    points = [...top, { label: 'Other', value: otherValue }]
  }

  return points
}

export function recomputeKpis(
  originalKpis: KpiCard[],
  filteredRows: Row[],
  allRows: Row[],
  summary: Summary,
): KpiCard[] {
  const unfiltered =
    filteredRows === allRows ||
    (filteredRows.length === allRows.length &&
      filteredRows.every((row, index) => row === allRows[index]))
  if (unfiltered) {
    return originalKpis
  }

  const dateColumn = summary.columns.find((column) => column.type === 'date')?.name
  const categoryColumn = summary.columns.find((column) => column.type === 'category')?.name

  return originalKpis.map((kpi) => {
    if (kpi.id === 'record_count') {
      return { ...kpi, value: filteredRows.length, deltaPct: null }
    }

    if (kpi.id === 'primary_total' || kpi.id === 'secondary_total') {
      const column = metricColumnFromLabel(kpi.label, summary)
      const total = sumColumn(filteredRows, column)
      return {
        ...kpi,
        value: roundNumber(total),
        deltaPct:
          kpi.id === 'primary_total' ? halfPeriodDelta(filteredRows, column, dateColumn) : kpi.deltaPct,
      }
    }

    if (kpi.id === 'primary_average') {
      const column = metricColumnFromLabel(kpi.label, summary)
      return { ...kpi, value: roundNumber(meanColumn(filteredRows, column)) }
    }

    if (kpi.id === 'top_category_share') {
      const metric = primaryMetric(summary)
      const category = categoryColumn ?? ''
      const { share, topValue } = topCategoryShare(filteredRows, category, metric)
      return {
        ...kpi,
        value: roundNumber(share),
        sublabel: topValue,
      }
    }

    return kpi
  })
}

const INTEGER_FORMAT = new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 })
const PERCENT_FORMAT = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 })
const NUMBER_FORMAT = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 })
const CURRENCY_FORMAT = new Intl.NumberFormat(undefined, {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 2,
})
const CURRENCY_COMPACT_FORMAT = new Intl.NumberFormat(undefined, {
  style: 'currency',
  currency: 'USD',
  notation: 'compact',
  maximumFractionDigits: 1,
})

export function formatMetric(value: number | string, format: KpiFormat): string {
  if (typeof value === 'string') return value
  if (!Number.isFinite(value)) return '—'

  if (format === 'integer') {
    return INTEGER_FORMAT.format(value)
  }
  if (format === 'percent') {
    const percentValue = Math.abs(value) <= 1 ? value * 100 : value
    return `${PERCENT_FORMAT.format(percentValue)}%`
  }
  if (format === 'currency') {
    return (Math.abs(value) >= 10000 ? CURRENCY_COMPACT_FORMAT : CURRENCY_FORMAT).format(value)
  }
  return NUMBER_FORMAT.format(value)
}

export const formatValue = formatMetric

function matchesCrossFilter(row: Row, column: string, value: string): boolean {
  const raw = cellText(row[column])
  if (raw === value) return true
  const iso = toIsoDate(row[column])
  if (!iso) return false
  return (
    bucketDate(iso, 'day') === value ||
    bucketDate(iso, 'week') === value ||
    bucketDate(iso, 'month') === value ||
    (ISO_MONTH.test(value) && iso.startsWith(value))
  )
}

function aggregateValues(values: number[], agg: WidgetSpec['agg']): number {
  if (!values.length) return 0
  if (agg === 'COUNT') return values.length
  if (agg === 'SUM') return values.reduce((sum, value) => sum + value, 0)
  if (agg === 'AVG') return values.reduce((sum, value) => sum + value, 0) / values.length
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid]
}

function cellText(value: unknown): string {
  if (value === null || value === undefined) return ''
  return String(value)
}

function toNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value.replace(/[$,%\s]/g, ''))
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

function toIsoDate(value: unknown): string | null {
  if (value === null || value === undefined) return null
  const text = String(value).trim()
  if (ISO_DATE.test(text)) return text.slice(0, 10)
  return null
}

function isoWeekMonday(isoDate: string): string {
  const date = new Date(`${isoDate}T00:00:00Z`)
  const day = date.getUTCDay()
  const diff = day === 0 ? -6 : 1 - day
  date.setUTCDate(date.getUTCDate() + diff)
  return date.toISOString().slice(0, 10)
}

function metricColumnFromLabel(label: string, summary: Summary): string {
  const stripped = label.replace(/^(Total|Average)\s+/i, '').replace(/\s+share$/i, '')
  const match = summary.columns.find((column) => column.name === stripped)
  return match?.name ?? primaryMetric(summary)
}

function primaryMetric(summary: Summary): string {
  return (
    summary.columns.find((column) => column.type === 'currency')?.name ??
    summary.columns.find((column) => ['number', 'percent'].includes(column.type))?.name ??
    ''
  )
}

function numericValues(rows: Row[], column: string): number[] {
  return rows
    .map((row) => toNumber(row[column]))
    .filter((value): value is number => value !== null)
}

function sumColumn(rows: Row[], column: string): number {
  return numericValues(rows, column).reduce((sum, value) => sum + value, 0)
}

function meanColumn(rows: Row[], column: string): number {
  const values = numericValues(rows, column)
  if (!values.length) return 0
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

function roundNumber(value: number): number {
  const rounded = Math.round(value * 10000) / 10000
  return Number.isInteger(rounded) ? rounded : rounded
}

function topCategoryShare(
  rows: Row[],
  category: string,
  metric: string,
): { share: number; topValue: string | null } {
  if (!category || !metric) return { share: 0, topValue: null }
  const totals = new Map<string, number>()
  for (const row of rows) {
    const key = cellText(row[category])
    const numeric = toNumber(row[metric])
    if (!key || numeric === null) continue
    totals.set(key, (totals.get(key) ?? 0) + numeric)
  }
  const grand = Array.from(totals.values()).reduce((sum, value) => sum + value, 0)
  if (!grand) return { share: 0, topValue: null }
  const ranked = Array.from(totals.entries()).sort((a, b) => b[1] - a[1])
  return { share: (ranked[0][1] / grand) * 100, topValue: ranked[0][0] }
}

function halfPeriodDelta(
  rows: Row[],
  metric: string,
  dateColumn: string | undefined,
): number | null {
  if (!dateColumn || !metric || rows.length < 2) return null
  const dated = rows
    .map((row) => ({ row, iso: toIsoDate(row[dateColumn]) }))
    .filter((item): item is { row: Row; iso: string } => item.iso !== null)
    .sort((a, b) => a.iso.localeCompare(b.iso))
  const periods = new Set(dated.map((item) => item.iso))
  if (periods.size < 2) return null
  const midpoint = Math.floor(dated.length / 2)
  const first = sumColumn(
    dated.slice(0, midpoint).map((item) => item.row),
    metric,
  )
  const second = sumColumn(
    dated.slice(midpoint).map((item) => item.row),
    metric,
  )
  if (first === 0) return null
  return Math.round(((second - first) / first) * 10000) / 100
}

export function exportFilteredCsv(rows: Row[], columnOrder: string[], fileName: string): void {
  const header = columnOrder.map(csvEscape).join(',')
  const body = rows.map((row) => columnOrder.map((column) => csvEscape(row[column])).join(','))
  const blob = new Blob([[header, ...body].join('\r\n')], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName.endsWith('.csv') ? fileName : `${fileName}.csv`
  link.click()
  URL.revokeObjectURL(url)
}

function csvEscape(value: unknown): string {
  const text = value === null || value === undefined ? '' : String(value)
  if (/[",\r\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`
  return text
}
