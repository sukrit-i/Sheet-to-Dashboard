import { Link } from 'react-router-dom'
import { useDataset } from '../context/DatasetContext'

export function DataPage() {
  const { processData } = useDataset()

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-8">
      <p className="text-sm font-medium text-indigo-600">Phase 4 placeholder</p>
      <h1 className="mt-1 text-2xl font-semibold text-slate-900">Data Log</h1>
      <p className="mt-2 text-slate-600">
        {processData
          ? `${processData.cleaningLog.length} cleaning actions recorded for ${processData.fileName}.`
          : 'Process a file to see the cleaning log and full table here.'}
      </p>
      <Link to="/" className="mt-5 inline-flex text-sm font-medium text-indigo-600 hover:underline">
        Back to Upload
      </Link>
    </section>
  )
}
