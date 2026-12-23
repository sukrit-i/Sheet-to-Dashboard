import { LoaderCircle } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useDataset } from '../context/DatasetContext'
import { fetchSampleData } from '../lib/api'
import type { ColumnStat } from '../types'

const PAGE_SIZE = 25
const NUMERIC_TYPES = new Set(['number', 'currency', 'percent'])

export function DataPage() {
  const {
    processData,
    loading,
    setLoading,
    setError,
    applyProcessResponse,
  } = useDataset()
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)

  async function handleSample() {
    setLoading(true)
    setError(null)
    try {
      const result = await fetchSampleData()
      applyProcessResponse(result)
      setSearch('')
      setPage(1)
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not load sample data.')
    } finally {
      setLoading(false)
    }
  }

  const columns = processData?.summary.columns ?? []
  const matchingRows = useMemo(() => {
    if (!processData) return []
    const query = search.trim().toLowerCase()
    if (!query) return processData.rows
    return processData.rows.filter((row) =>
      Object.values(row).some((value) => String(value ?? '').toLowerCase().includes(query)),
    )
  }, [processData, search])

  const pageCount = Math.max(1, Math.ceil(matchingRows.length / PAGE_SIZE))
  const currentPage = Math.min(page, pageCount)
  const pageRows = matchingRows.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)

  if (!processData) {
    return (
      <section className="rounded-xl border border-slate-200 bg-white p-8 text-center">
        <h1 className="text-2xl font-semibold text-slate-900">Data Log</h1>
        <p className="mt-2 text-slate-600">
          Process a file to review the cleaning audit trail and cleaned rows.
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
  const rowsRemoved = summary.rawRows - summary.cleanedRows
  const qualityDelta = summary.cleanedQualityScore - summary.rawQualityScore

  return (
    <div className="space-y-5">
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <h1 className="text-2xl font-semibold text-slate-900">Data & Cleaning Log</h1>
        <p className="mt-1 text-sm text-slate-600">{processData.fileName}</p>
        <dl className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <SummaryStat label="Raw rows" value={summary.rawRows.toLocaleString()} />
          <SummaryStat label="Cleaned rows" value={summary.cleanedRows.toLocaleString()} />
          <SummaryStat label="Rows removed" value={rowsRemoved.toLocaleString()} />
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            <dt className="text-xs text-slate-500">Quality jump</dt>
            <dd className="mt-1 flex items-center gap-2 text-lg font-semibold text-slate-900">
              {summary.rawQualityScore} → {summary.cleanedQualityScore}
              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">
                {qualityDelta >= 0 ? '+' : ''}
                {qualityDelta}
              </span>
            </dd>
          </div>
        </dl>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="text-sm font-semibold text-slate-900">Cleaning audit trail</h2>
        {processData.cleaningLog.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">
            No cleaning changes were needed for this file.
          </p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-3 py-2 font-medium">Action</th>
                  <th className="px-3 py-2 font-medium">Column</th>
                  <th className="px-3 py-2 font-medium">Affected</th>
                </tr>
              </thead>
              <tbody>
                {processData.cleaningLog.map((entry, index) => (
                  <tr key={`${entry.action}-${entry.column}-${index}`} className="border-b border-slate-100">
                    <td className="px-3 py-2 text-slate-800">{friendlyAction(entry.action)}</td>
                    <td className="px-3 py-2 text-slate-600">{entry.column || 'All columns'}</td>
                    <td className="px-3 py-2 font-mono text-slate-800">{entry.affected}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Cleaned data preview</h2>
            <p className="text-xs text-slate-500">
              Showing {matchingRows.length.toLocaleString()} matching rows
            </p>
          </div>
          <input
            type="search"
            aria-label="Search cleaned rows"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value)
              setPage(1)
            }}
            placeholder="Search cleaned rows"
            className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm sm:w-64"
          />
        </div>

        <div className="mt-4 max-h-[520px] overflow-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="sticky top-0 bg-white">
              <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                {columns.map((column) => (
                  <th
                    key={column.name}
                    className={`whitespace-nowrap px-3 py-2 font-medium ${
                      NUMERIC_TYPES.has(column.type) ? 'text-right' : ''
                    }`}
                  >
                    {column.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {pageRows.map((row, rowIndex) => (
                <tr key={`${currentPage}-${rowIndex}`} className="border-b border-slate-100">
                  {columns.map((column) => (
                    <td
                      key={column.name}
                      className={`whitespace-nowrap px-3 py-2 text-slate-700 ${cellClass(column)}`}
                    >
                      {formatCell(row[column.name])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="mt-4 flex items-center justify-between text-sm text-slate-600">
          <button
            type="button"
            onClick={() => setPage((value) => Math.max(1, value - 1))}
            disabled={currentPage <= 1}
            className="rounded-md border border-slate-200 px-3 py-1.5 disabled:opacity-40"
          >
            Prev
          </button>
          <span>
            Page {currentPage} of {pageCount}
          </span>
          <button
            type="button"
            onClick={() => setPage((value) => Math.min(pageCount, value + 1))}
            disabled={currentPage >= pageCount}
            className="rounded-md border border-slate-200 px-3 py-1.5 disabled:opacity-40"
          >
            Next
          </button>
        </div>
      </section>
    </div>
  )
}

function SummaryStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className="mt-1 text-lg font-semibold text-slate-900">{value}</dd>
    </div>
  )
}

function friendlyAction(action: string): string {
  return action.replace(/_/g, ' ')
}

function cellClass(column: ColumnStat): string {
  return NUMERIC_TYPES.has(column.type) ? 'text-right font-mono' : ''
}

function formatCell(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—'
  return String(value)
}
