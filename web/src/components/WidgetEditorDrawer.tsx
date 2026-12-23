import { X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import type { AggName, ChartType, ColumnStat, TimeBucket, WidgetSpec } from '../types'

const CHART_TYPES: ChartType[] = ['bar', 'line', 'area', 'pie', 'scatter']
const AGGREGATIONS: AggName[] = ['SUM', 'AVG', 'COUNT', 'MEDIAN']
const TIME_BUCKETS: TimeBucket[] = ['day', 'week', 'month']
const NUMERIC_TYPES = new Set(['number', 'currency', 'percent'])

interface WidgetEditorDrawerProps {
  open: boolean
  widget: WidgetSpec | null
  columns: ColumnStat[]
  onClose: () => void
  onSave: (widget: WidgetSpec) => void
  onHide: (id: string) => void
  onDelete: (id: string) => void
}

function defaultDraft(columns: ColumnStat[]): WidgetSpec {
  const xKey = columns[0]?.name ?? ''
  const numeric = columns.find((column) => NUMERIC_TYPES.has(column.type))
  return {
    id: `custom_${Date.now()}`,
    title: 'New widget',
    chartType: 'bar',
    xKey,
    yKey: numeric?.name ?? columns[1]?.name ?? xKey,
    agg: 'SUM',
    timeBucket: columns[0]?.type === 'date' ? 'month' : null,
  }
}

export function WidgetEditorDrawer({
  open,
  widget,
  columns,
  onClose,
  onSave,
  onHide,
  onDelete,
}: WidgetEditorDrawerProps) {
  const isNew = widget === null
  const [draft, setDraft] = useState<WidgetSpec>(() => widget ?? defaultDraft(columns))

  useEffect(() => {
    if (!open) return
    setDraft(widget ?? defaultDraft(columns))
  }, [open, widget, columns])

  useEffect(() => {
    if (!open) return
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  const xColumn = columns.find((column) => column.name === draft.xKey)
  const yOptions = useMemo(() => {
    if (draft.agg === 'COUNT') return columns
    const numeric = columns.filter((column) => NUMERIC_TYPES.has(column.type))
    return numeric.length ? numeric : columns
  }, [columns, draft.agg])

  function update<K extends keyof WidgetSpec>(key: K, value: WidgetSpec[K]) {
    setDraft((current) => {
      const next = { ...current, [key]: value }
      if (key === 'xKey') {
        const column = columns.find((item) => item.name === value)
        next.timeBucket = column?.type === 'date' ? current.timeBucket ?? 'month' : null
      }
      if (key === 'agg' && value !== 'COUNT') {
        const allowed = columns.filter((column) => NUMERIC_TYPES.has(column.type))
        if (allowed.length && !allowed.some((column) => column.name === next.yKey)) {
          next.yKey = allowed[0].name
        }
      }
      return next
    })
  }

  return (
    <div
      className={`no-print fixed inset-0 z-40 transition ${open ? 'pointer-events-auto' : 'pointer-events-none invisible'}`}
      aria-hidden={!open}
      inert={!open}
    >
      <button
        type="button"
        aria-label="Close widget editor"
        onClick={onClose}
        className={`absolute inset-0 bg-slate-900/30 transition-opacity ${open ? 'opacity-100' : 'opacity-0'}`}
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="widget-editor-title"
        className={`absolute right-0 top-0 flex h-full w-full max-w-md flex-col bg-white shadow-xl transition-transform duration-300 ${
          open ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <h2 id="widget-editor-title" className="text-lg font-semibold text-slate-900">
            {isNew ? 'Add widget' : 'Edit widget'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close widget editor"
            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-600"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-slate-700">Title</span>
            <input
              value={draft.title}
              onChange={(event) => update('title', event.target.value)}
              className="w-full rounded-md border border-slate-200 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-600"
            />
          </label>

          <label className="block text-sm">
            <span className="mb-1 block font-medium text-slate-700">Chart type</span>
            <select
              value={draft.chartType}
              onChange={(event) => update('chartType', event.target.value as ChartType)}
              className="w-full rounded-md border border-slate-200 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-600"
            >
              {CHART_TYPES.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>
          </label>

          <label className="block text-sm">
            <span className="mb-1 block font-medium text-slate-700">X-axis</span>
            <select
              value={draft.xKey}
              onChange={(event) => update('xKey', event.target.value)}
              className="w-full rounded-md border border-slate-200 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-600"
            >
              {columns.map((column) => (
                <option key={column.name} value={column.name}>
                  {column.name}
                </option>
              ))}
            </select>
          </label>

          <label className="block text-sm">
            <span className="mb-1 block font-medium text-slate-700">Y-axis</span>
            <select
              value={draft.yKey}
              onChange={(event) => update('yKey', event.target.value)}
              className="w-full rounded-md border border-slate-200 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-600"
            >
              {yOptions.map((column) => (
                <option key={column.name} value={column.name}>
                  {column.name}
                </option>
              ))}
            </select>
          </label>

          <label className="block text-sm">
            <span className="mb-1 block font-medium text-slate-700">Aggregation</span>
            <select
              value={draft.agg}
              onChange={(event) => update('agg', event.target.value as AggName)}
              className="w-full rounded-md border border-slate-200 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-600"
            >
              {AGGREGATIONS.map((agg) => (
                <option key={agg} value={agg}>
                  {agg}
                </option>
              ))}
            </select>
          </label>

          {xColumn?.type === 'date' ? (
            <label className="block text-sm">
              <span className="mb-1 block font-medium text-slate-700">Time bucket</span>
              <select
                value={draft.timeBucket ?? 'month'}
                onChange={(event) => update('timeBucket', event.target.value as TimeBucket)}
                className="w-full rounded-md border border-slate-200 px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-600"
              >
                {TIME_BUCKETS.map((bucket) => (
                  <option key={bucket} value={bucket}>
                    {bucket}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
        </div>

        <div className="flex flex-wrap gap-2 border-t border-slate-200 px-5 py-4">
          <button
            type="button"
            onClick={() => onSave(draft)}
            className="rounded-md bg-indigo-600 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-600"
          >
            {isNew ? 'Add' : 'Save'}
          </button>
          {!isNew ? (
            <>
              <button
                type="button"
                onClick={() => onHide(draft.id)}
                className="rounded-md border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Hide
              </button>
              <button
                type="button"
                onClick={() => onDelete(draft.id)}
                className="rounded-md border border-rose-200 px-3 py-2 text-sm font-medium text-rose-700 hover:bg-rose-50"
              >
                Delete
              </button>
            </>
          ) : null}
          <button
            type="button"
            onClick={onClose}
            className="rounded-md px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
          >
            Cancel
          </button>
        </div>
      </aside>
    </div>
  )
}
