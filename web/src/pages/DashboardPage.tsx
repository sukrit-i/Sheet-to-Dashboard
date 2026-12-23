import { Link } from 'react-router-dom'
import { useDataset } from '../context/DatasetContext'

export function DashboardPage() {
  const { processData } = useDataset()

  if (!processData) {
    return (
      <section className="rounded-xl border border-slate-200 bg-white p-8 text-center">
        <h1 className="text-2xl font-semibold text-slate-900">Dashboard</h1>
        <p className="mt-2 text-slate-600">
          No processed dataset yet. Upload a file or try the sample sales data first.
        </p>
        <Link
          to="/"
          className="mt-5 inline-flex rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
        >
          Back to Upload
        </Link>
      </section>
    )
  }

  const { summary } = processData

  return (
    <section className="space-y-4">
      <div className="rounded-xl border border-slate-200 bg-white p-6">
        <p className="text-sm font-medium text-indigo-600">Phase 3 placeholder</p>
        <h1 className="mt-1 text-2xl font-semibold text-slate-900">{processData.fileName}</h1>
        <p className="mt-2 text-slate-600">
          Cleaned {summary.cleanedRows} of {summary.rawRows} rows. Quality score{' '}
          {summary.rawQualityScore} → {summary.cleanedQualityScore}.
        </p>
        <dl className="mt-4 grid gap-3 sm:grid-cols-3">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            <dt className="text-xs text-slate-500">KPIs</dt>
            <dd className="text-lg font-semibold">{processData.kpis.length}</dd>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            <dt className="text-xs text-slate-500">Widgets</dt>
            <dd className="text-lg font-semibold">{processData.widgets.length}</dd>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            <dt className="text-xs text-slate-500">Insights</dt>
            <dd className="text-lg font-semibold">{processData.insights.length}</dd>
          </div>
        </dl>
        <Link to="/" className="mt-5 inline-flex text-sm font-medium text-indigo-600 hover:underline">
          Back to Upload
        </Link>
      </div>
    </section>
  )
}
