import { formatMetric } from '../lib/analytics'
import type { KpiCard as KpiCardModel } from '../types'

interface KpiCardProps {
  kpi: KpiCardModel
}

export function KpiCard({ kpi }: KpiCardProps) {
  const delta = kpi.deltaPct
  const deltaPositive = typeof delta === 'number' && delta >= 0

  return (
    <article className="print-card rounded-xl border border-slate-200 bg-white p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{kpi.label}</p>
      <div className="mt-2 flex items-end justify-between gap-2">
        <p className="text-2xl font-semibold text-slate-900">{formatMetric(kpi.value, kpi.format)}</p>
        {typeof delta === 'number' ? (
          <span
            className={`rounded-full px-2 py-0.5 text-xs font-medium ${
              deltaPositive ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
            }`}
          >
            {deltaPositive ? '+' : ''}
            {delta.toFixed(1)}%
          </span>
        ) : null}
      </div>
      {kpi.sublabel ? <p className="mt-2 text-xs text-slate-500">{kpi.sublabel}</p> : null}
    </article>
  )
}
