import { ChevronDown, Lightbulb } from 'lucide-react'
import { useState } from 'react'

interface InsightsBannerProps {
  insights: string[]
}

export function InsightsBanner({ insights }: InsightsBannerProps) {
  const [open, setOpen] = useState(true)
  if (!insights.length) return null

  return (
    <section className="rounded-xl border border-slate-200 bg-white">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className="flex w-full items-center justify-between px-4 py-3 text-left"
      >
        <span className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900">
          <Lightbulb className="h-4 w-4 text-indigo-600" aria-hidden="true" />
          Insights
        </span>
        <ChevronDown
          className={`h-4 w-4 text-slate-500 transition ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>
      {open ? (
        <ul className="space-y-2 border-t border-slate-100 px-4 py-3 text-sm text-slate-700">
          {insights.map((insight) => (
            <li key={insight} className="flex gap-2">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-600" />
              <span>{insight}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  )
}
