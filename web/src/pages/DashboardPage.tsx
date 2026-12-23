import { LoaderCircle } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChartCard } from '../components/ChartCard'
import { FilterBar } from '../components/FilterBar'
import { InsightsBanner } from '../components/InsightsBanner'
import { KpiCard } from '../components/KpiCard'
import { WidgetEditorDrawer } from '../components/WidgetEditorDrawer'
import { useDataset } from '../context/DatasetContext'
import {
  EMPTY_FILTER_STATE,
  exportFilteredCsv,
  filterRows,
  isFilterActive,
  recomputeKpis,
  type FilterState,
} from '../lib/analytics'
import { fetchSampleData } from '../lib/api'
import type { WidgetSpec } from '../types'

export function DashboardPage() {
  const {
    processData,
    widgets,
    hiddenWidgetIds,
    loading,
    setLoading,
    setError,
    applyProcessResponse,
    hideWidget,
    showWidget,
    moveWidget,
    saveWidget,
    deleteWidget,
    resetWidgets,
  } = useDataset()
  const [filterState, setFilterState] = useState<FilterState>(EMPTY_FILTER_STATE)
  const [editorOpen, setEditorOpen] = useState(false)
  const [editingWidget, setEditingWidget] = useState<WidgetSpec | null>(null)

  const filteredRows = useMemo(() => {
    if (!processData) return []
    if (!isFilterActive(filterState)) return processData.rows
    return filterRows(processData.rows, filterState, processData.summary.columns)
  }, [processData, filterState])

  const kpis = useMemo(() => {
    if (!processData) return []
    return recomputeKpis(processData.kpis, filteredRows, processData.rows, processData.summary)
  }, [processData, filteredRows])

  const visibleWidgets = widgets.filter((widget) => !hiddenWidgetIds.includes(widget.id))
  const hiddenWidgets = widgets.filter((widget) => hiddenWidgetIds.includes(widget.id))

  async function handleSample() {
    setLoading(true)
    setError(null)
    try {
      const result = await fetchSampleData()
      applyProcessResponse(result)
      setFilterState(EMPTY_FILTER_STATE)
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not load sample data.')
    } finally {
      setLoading(false)
    }
  }

  function openCreateDrawer() {
    setEditingWidget(null)
    setEditorOpen(true)
  }

  function openEditDrawer(widget: WidgetSpec) {
    setEditingWidget(widget)
    setEditorOpen(true)
  }

  function closeDrawer() {
    setEditorOpen(false)
    setEditingWidget(null)
  }

  function handleSaveWidget(widget: WidgetSpec) {
    saveWidget(widget)
    closeDrawer()
  }

  function handleHideFromDrawer(id: string) {
    hideWidget(id)
    closeDrawer()
  }

  function handleDeleteFromDrawer(id: string) {
    deleteWidget(id)
    closeDrawer()
  }

  function handleReset() {
    setFilterState(EMPTY_FILTER_STATE)
    resetWidgets()
    closeDrawer()
  }

  function handleExportCsv() {
    if (!processData) return
    const columns = processData.summary.columns.map((column) => column.name)
    const baseName = processData.fileName.replace(/\.[^.]+$/, '')
    exportFilteredCsv(filteredRows, columns, `${baseName}_cleaned.csv`)
  }

  function handlePrint() {
    window.print()
  }

  if (!processData) {
    return (
      <section className="rounded-xl border border-slate-200 bg-white p-8 text-center">
        <h1 className="text-2xl font-semibold text-slate-900">Dashboard</h1>
        <p className="mt-2 text-slate-600">
          Upload a spreadsheet or try the sample sales data to build an interactive dashboard.
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          <Link
            to="/"
            className="inline-flex rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
          >
            Upload a File
          </Link>
          <button
            type="button"
            onClick={() => void handleSample()}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-md border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            {loading ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
            Try Sample Sales Data
          </button>
        </div>
      </section>
    )
  }

  const { summary } = processData

  return (
    <div className="space-y-5">
      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700">
              {processData.fileName}
            </span>
            <Link to="/" className="no-print text-sm font-medium text-indigo-600 hover:underline">
              Switch File
            </Link>
            <Link
              to="/data"
              className="rounded-full border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Quality {summary.rawQualityScore} → {summary.cleanedQualityScore}
            </Link>
          </div>
          <div className="no-print flex flex-wrap gap-2">
            <button
              type="button"
              onClick={openCreateDrawer}
              className="rounded-md border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-600"
            >
              Add Widget
            </button>
            <button
              type="button"
              onClick={handleReset}
              className="rounded-md border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-600"
            >
              Reset
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="rounded-md border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-600"
            >
              Export Clean CSV
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="rounded-md bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-600"
            >
              Print / Save PDF
            </button>
          </div>
        </div>
      </section>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map((kpi) => (
          <KpiCard key={kpi.id} kpi={kpi} />
        ))}
      </section>

      <InsightsBanner insights={processData.insights} />

      <div className="no-print">
        <FilterBar
          columns={summary.columns}
          filterState={filterState}
          onChange={setFilterState}
        />
      </div>

      <p className="text-sm text-slate-600">
        Showing {filteredRows.length.toLocaleString()} of {processData.rows.length.toLocaleString()}{' '}
        cleaned rows
      </p>

      {hiddenWidgets.length > 0 ? (
        <div className="no-print flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3">
          <span className="text-sm font-medium text-slate-700">
            Hidden Widgets ({hiddenWidgets.length})
          </span>
          {hiddenWidgets.map((widget) => (
            <button
              key={widget.id}
              type="button"
              onClick={() => showWidget(widget.id)}
              className="rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-100"
            >
              Show {widget.title}
            </button>
          ))}
        </div>
      ) : null}

      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {visibleWidgets.map((widget, index) => (
          <ChartCard
            key={widget.id}
            widget={widget}
            rows={filteredRows}
            columns={summary.columns}
            crossFilter={filterState.crossFilter}
            onCrossFilter={(crossFilter) => setFilterState((prev) => ({ ...prev, crossFilter }))}
            onEdit={openEditDrawer}
            onHide={hideWidget}
            onMove={moveWidget}
            canMoveUp={index > 0}
            canMoveDown={index < visibleWidgets.length - 1}
          />
        ))}
      </section>

      <WidgetEditorDrawer
        open={editorOpen}
        widget={editingWidget}
        columns={summary.columns}
        onClose={closeDrawer}
        onSave={handleSaveWidget}
        onHide={handleHideFromDrawer}
        onDelete={handleDeleteFromDrawer}
      />
    </div>
  )
}
