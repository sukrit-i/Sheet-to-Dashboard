import type { QualityBreakdown } from '../types'

const BREAKDOWN_BARS: {
  key: keyof QualityBreakdown
  label: string
  max: number
}[] = [
  { key: 'completeness', label: 'Completeness', max: 35 },
  { key: 'uniqueness', label: 'Uniqueness', max: 25 },
  { key: 'consistency', label: 'Consistency', max: 20 },
  { key: 'validity', label: 'Validity', max: 20 },
]

interface QualityRingProps {
  score: number
  breakdown: QualityBreakdown
}

export function QualityRing({ score, breakdown }: QualityRingProps) {
  const clamped = Math.max(0, Math.min(100, score))
  const radius = 42
  const circumference = 2 * Math.PI * radius
  const offset = circumference - (clamped / 100) * circumference

  return (
    <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
      <div className="relative mx-auto h-32 w-32 shrink-0">
        <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
          <circle
            cx="50"
            cy="50"
            r={radius}
            fill="none"
            stroke="#e2e8f0"
            strokeWidth="8"
          />
          <circle
            cx="50"
            cy="50"
            r={radius}
            fill="none"
            stroke="#4f46e5"
            strokeWidth="8"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-2xl font-semibold text-slate-900">{clamped}</span>
          <span className="text-xs text-slate-500">/ 100</span>
        </div>
      </div>

      <div className="min-w-0 flex-1 space-y-3">
        {BREAKDOWN_BARS.map((bar) => {
          const value = breakdown[bar.key]
          const width = Math.max(0, Math.min(100, (value / bar.max) * 100))
          return (
            <div key={bar.key}>
              <div className="mb-1 flex items-center justify-between text-xs text-slate-600">
                <span>
                  {bar.label} /{bar.max}
                </span>
                <span className="font-medium text-slate-900">{value.toFixed(1)}</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-indigo-600"
                  style={{ width: `${width}%` }}
                />
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
