import { AlertCircle, FileSpreadsheet, LoaderCircle, Upload } from 'lucide-react'
import { useMemo, useRef, useState, type DragEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { QualityRing } from '../components/QualityRing'
import { useDataset } from '../context/DatasetContext'
import { fetchSampleData, inspectFile, processFile } from '../lib/api'
import type { ColumnType, InspectResponse, IssueId } from '../types'

const ACCEPTED_EXTENSIONS = ['.csv', '.xlsx', '.pdf']
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024

const TYPE_STYLES: Record<ColumnType, string> = {
  date: 'bg-sky-50 text-sky-700',
  number: 'bg-emerald-50 text-emerald-700',
  currency: 'bg-amber-50 text-amber-700',
  percent: 'bg-violet-50 text-violet-700',
  category: 'bg-indigo-50 text-indigo-700',
  text: 'bg-slate-100 text-slate-700',
  boolean: 'bg-rose-50 text-rose-700',
}

function extensionOf(fileName: string): string {
  const index = fileName.lastIndexOf('.')
  return index >= 0 ? fileName.slice(index).toLowerCase() : ''
}

function validateFile(file: File): string | null {
  const extension = extensionOf(file.name)
  if (extension === '.xls') {
    return 'Legacy .xls files are not supported. Please upload .xlsx, .csv, or .pdf.'
  }
  if (!ACCEPTED_EXTENSIONS.includes(extension)) {
    return 'Unsupported file type. Please upload a .csv, .xlsx, or digital .pdf file.'
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return 'This file exceeds the 10 MB upload limit.'
  }
  return null
}

function defaultEnabledIssues(inspect: InspectResponse): IssueId[] {
  return inspect.issues.filter((issue) => issue.defaultEnabled).map((issue) => issue.id)
}

function cellText(value: unknown): string {
  if (value === null || value === undefined) return '—'
  return String(value)
}

export function UploadPage() {
  const navigate = useNavigate()
  const inputRef = useRef<HTMLInputElement>(null)
  const {
    inspectData,
    currentFile,
    options,
    loading,
    error,
    setInspectData,
    setCurrentFile,
    setOptions,
    setLoading,
    setError,
    applyProcessResponse,
  } = useDataset()

  const [dragActive, setDragActive] = useState(false)
  const enabledIssues = options.enabledIssues ?? []

  const previewColumns = useMemo(() => {
    if (!inspectData?.previewRows.length) {
      return inspectData?.columns.map((column) => column.name) ?? []
    }
    return Object.keys(inspectData.previewRows[0])
  }, [inspectData])

  async function runInspect(file: File, sheet?: string) {
    setLoading(true)
    setError(null)
    try {
      const result = await inspectFile(file, sheet)
      setCurrentFile(file)
      setInspectData(result)
      setOptions({
        selectedSheet: result.selectedSheet,
        enabledIssues: defaultEnabledIssues(result),
        dropEmptyRows: true,
      })
    } catch (err) {
      setInspectData(null)
      setError(err instanceof Error ? err.message : 'Could not inspect this file.')
    } finally {
      setLoading(false)
    }
  }

  async function handleFiles(fileList: FileList | File[] | null) {
    const file = fileList?.[0]
    if (!file) return
    const validationError = validateFile(file)
    if (validationError) {
      setError(validationError)
      return
    }
    await runInspect(file)
  }

  async function handleSample() {
    setLoading(true)
    setError(null)
    try {
      const result = await fetchSampleData()
      setCurrentFile(null)
      setInspectData(null)
      applyProcessResponse(result)
      navigate('/dashboard')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load sample data.')
    } finally {
      setLoading(false)
    }
  }

  async function handleSheetChange(sheet: string) {
    if (!currentFile) return
    await runInspect(currentFile, sheet)
  }

  function toggleIssue(issueId: IssueId, checked: boolean) {
    setOptions((prev) => {
      const current = new Set(prev.enabledIssues ?? [])
      if (checked) current.add(issueId)
      else current.delete(issueId)
      return {
        ...prev,
        enabledIssues: Array.from(current),
        dropEmptyRows: issueId === 'drop_empty_rows' ? checked : prev.dropEmptyRows,
      }
    })
  }

  function toggleDropEmptyRows(checked: boolean) {
    setOptions((prev) => {
      const current = new Set(prev.enabledIssues ?? [])
      if (checked) current.add('drop_empty_rows')
      else current.delete('drop_empty_rows')
      return {
        ...prev,
        dropEmptyRows: checked,
        enabledIssues: Array.from(current),
      }
    })
  }

  async function handleProcess() {
    if (!currentFile || !inspectData) return
    setLoading(true)
    setError(null)
    try {
      const result = await processFile(currentFile, {
        selectedSheet: options.selectedSheet ?? inspectData.selectedSheet,
        enabledIssues: options.enabledIssues ?? defaultEnabledIssues(inspectData),
        dropEmptyRows: options.dropEmptyRows ?? true,
      })
      applyProcessResponse(result)
      navigate('/dashboard')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not process this file.')
    } finally {
      setLoading(false)
    }
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    setDragActive(false)
    void handleFiles(event.dataTransfer.files)
  }

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold text-slate-900">Upload & Preview</h1>
            <p className="mt-1 text-sm text-slate-600">
              Inspect a spreadsheet, review quality issues, then build a dashboard.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleSample()}
            disabled={loading}
            className="inline-flex items-center justify-center rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            Try Sample Sales Data
          </button>
        </div>

        <div
          onDragOver={(event) => {
            event.preventDefault()
            setDragActive(true)
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={onDrop}
          onClick={() => inputRef.current?.click()}
          className={`mt-6 cursor-pointer rounded-xl border-2 border-dashed px-6 py-10 text-center ${
            dragActive ? 'border-indigo-600 bg-indigo-50' : 'border-slate-200 bg-slate-50'
          }`}
        >
          <Upload className="mx-auto h-8 w-8 text-indigo-600" aria-hidden="true" />
          <p className="mt-3 text-sm font-medium text-slate-900">
            Drag and drop a .xlsx, .csv, or .pdf file, or click to browse
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Max 10 MB • 50,000 rows • Processed strictly in memory
          </p>
          <input
            ref={inputRef}
            type="file"
            accept=".csv,.xlsx,.pdf,text/csv,application/pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="hidden"
            onChange={(event) => {
              void handleFiles(event.target.files)
              event.target.value = ''
            }}
          />
        </div>
      </section>

      {error ? (
        <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>{error}</p>
        </div>
      ) : null}

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-slate-600">
          <LoaderCircle className="h-4 w-4 animate-spin text-indigo-600" aria-hidden="true" />
          Working with the analyzer…
        </div>
      ) : null}

      {inspectData ? (
        <>
          <section className="rounded-xl border border-slate-200 bg-white p-6">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <FileSpreadsheet className="h-5 w-5 text-indigo-600" aria-hidden="true" />
                  <h2 className="text-lg font-semibold text-slate-900">{inspectData.fileName}</h2>
                  <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-medium uppercase text-indigo-600">
                    {inspectData.fileType}
                  </span>
                </div>
                <p className="mt-2 text-sm text-slate-600">
                  {inspectData.rowCount.toLocaleString()} rows • {inspectData.columnCount} columns
                </p>
              </div>

              {inspectData.fileType === 'xlsx' && inspectData.sheets.length > 0 ? (
                <label className="text-sm text-slate-600">
                  Sheet
                  <select
                    className="mt-1 block rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900"
                    value={inspectData.selectedSheet ?? inspectData.sheets[0]}
                    onChange={(event) => void handleSheetChange(event.target.value)}
                    disabled={loading}
                  >
                    {inspectData.sheets.map((sheet) => (
                      <option key={sheet} value={sheet}>
                        {sheet}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
            </div>

            <div className="mt-6">
              <h3 className="mb-3 text-sm font-semibold text-slate-900">Raw data quality</h3>
              <QualityRing score={inspectData.qualityScore} breakdown={inspectData.qualityBreakdown} />
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-6">
            <h3 className="text-sm font-semibold text-slate-900">Detected columns</h3>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {inspectData.columns.map((column) => (
                <div key={column.name} className="rounded-lg border border-slate-200 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-sm font-medium text-slate-900">{column.name}</p>
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-medium ${TYPE_STYLES[column.type]}`}
                    >
                      {column.type}
                    </span>
                  </div>
                  <p className="mt-2 text-xs text-slate-500">
                    {column.nullCount} nulls • {column.uniqueCount} unique
                  </p>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-6">
            <h3 className="text-sm font-semibold text-slate-900">Cleaning checklist</h3>
            <label className="mt-4 flex items-start gap-3 rounded-lg border border-slate-200 p-3">
              <input
                type="checkbox"
                className="mt-1"
                checked={options.dropEmptyRows ?? true}
                onChange={(event) => toggleDropEmptyRows(event.target.checked)}
              />
              <span>
                <span className="block text-sm font-medium text-slate-900">
                  Drop completely empty rows
                </span>
                <span className="text-xs text-slate-500">
                  Remove rows where every cell is blank or a placeholder null.
                </span>
              </span>
            </label>

            <div className="mt-3 space-y-2">
              {inspectData.issues.length === 0 ? (
                <p className="text-sm text-slate-500">No cleaning issues were detected.</p>
              ) : (
                inspectData.issues.map((issue) => (
                  <label
                    key={issue.id}
                    className="flex items-start gap-3 rounded-lg border border-slate-200 p-3"
                  >
                    <input
                      type="checkbox"
                      className="mt-1"
                      checked={enabledIssues.includes(issue.id)}
                      onChange={(event) => toggleIssue(issue.id, event.target.checked)}
                    />
                    <span className="min-w-0">
                      <span className="block text-sm font-medium text-slate-900">
                        {issue.label}{' '}
                        <span className="font-normal text-slate-500">
                          ({issue.affectedCount} affected)
                        </span>
                      </span>
                      <span className="block text-xs text-slate-500">{issue.description}</span>
                      {issue.columns.length ? (
                        <span className="mt-1 block text-xs text-slate-400">
                          Columns: {issue.columns.join(', ')}
                        </span>
                      ) : null}
                    </span>
                  </label>
                ))
              )}
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-6">
            <h3 className="text-sm font-semibold text-slate-900">Preview (first 10 rows)</h3>
            <div className="mt-4 overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                    {previewColumns.map((column) => (
                      <th key={column} className="whitespace-nowrap px-3 py-2 font-medium">
                        {column}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {inspectData.previewRows.map((row, rowIndex) => (
                    <tr key={rowIndex} className="border-b border-slate-100">
                      {previewColumns.map((column) => (
                        <td key={column} className="whitespace-nowrap px-3 py-2 text-slate-700">
                          {cellText(row[column])}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => void handleProcess()}
              disabled={loading || !currentFile}
              className="inline-flex items-center rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              Auto-Clean & Build Dashboard
            </button>
          </div>
        </>
      ) : null}
    </div>
  )
}
