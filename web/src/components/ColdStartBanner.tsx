import { LoaderCircle } from 'lucide-react'
import { useDataset } from '../context/DatasetContext'

export function ColdStartBanner() {
  const { waking } = useDataset()
  if (!waking) return null

  return (
    <div className="no-print border-b border-indigo-100 bg-indigo-50 px-4 py-2 text-sm text-indigo-800">
      <div className="mx-auto flex max-w-6xl items-center gap-2">
        <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
        <p>Waking up Python analyzer... Render free tier may take ~30–60s on first load.</p>
      </div>
    </div>
  )
}
