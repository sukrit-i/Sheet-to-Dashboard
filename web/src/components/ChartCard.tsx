import { ChevronDown, ChevronUp, EyeOff, Pencil } from 'lucide-react'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { aggregateWidgetData, formatMetric, type FilterState, type Row } from '../lib/analytics'
import type { ColumnStat, WidgetSpec } from '../types'

const COLORS = ['#4f46e5', '#6366f1', '#818cf8', '#a5b4fc', '#312e81', '#4338ca', '#c7d2fe', '#1e1b4b', '#94a3b8']

interface ChartCardProps {
  widget: WidgetSpec
  rows: Row[]
  columns: ColumnStat[]
  crossFilter: FilterState['crossFilter']
  onCrossFilter: (next: FilterState['crossFilter']) => void
  onEdit: (widget: WidgetSpec) => void
  onHide: (id: string) => void
  onMove: (id: string, direction: -1 | 1) => void
  canMoveUp: boolean
  canMoveDown: boolean
}

export function ChartCard({
  widget,
  rows,
  columns,
  crossFilter,
  onCrossFilter,
  onEdit,
  onHide,
  onMove,
  canMoveUp,
  canMoveDown,
}: ChartCardProps) {
  const data = aggregateWidgetData(rows, widget)
  const yFormat = formatForColumn(widget.yKey, columns)
  const subtitle = [
    `${widget.agg}(${widget.yKey}) by ${widget.xKey}`,
    widget.timeBucket ? widget.timeBucket : null,
  ]
    .filter(Boolean)
    .join(' · ')

  function toggleCrossFilter(label: string) {
    if (!label || label === 'Other') return
    if (crossFilter?.column === widget.xKey && crossFilter.value === label) {
      onCrossFilter(null)
      return
    }
    onCrossFilter({ column: widget.xKey, value: label })
  }

  function opacityFor(label: string): number {
    if (!crossFilter || crossFilter.column !== widget.xKey) return 1
    return crossFilter.value === label ? 1 : 0.35
  }

  return (
    <article className="print-card min-w-0 rounded-xl border border-slate-200 bg-white p-4">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">{widget.title}</h3>
          <p className="text-xs text-slate-500">{subtitle}</p>
        </div>
        <div className="no-print flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => onMove(widget.id, -1)}
            disabled={!canMoveUp}
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-50 hover:text-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600 disabled:opacity-30"
            aria-label={`Move ${widget.title} up`}
          >
            <ChevronUp className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => onMove(widget.id, 1)}
            disabled={!canMoveDown}
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-50 hover:text-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600 disabled:opacity-30"
            aria-label={`Move ${widget.title} down`}
          >
            <ChevronDown className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => onHide(widget.id)}
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-50 hover:text-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600"
            aria-label={`Hide ${widget.title}`}
          >
            <EyeOff className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => onEdit(widget)}
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-50 hover:text-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600"
            aria-label={`Edit ${widget.title}`}
          >
            <Pencil className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="min-w-0">
        {data.length === 0 ? (
          <div className="flex h-[280px] items-center justify-center text-sm text-slate-500">
            No rows match the current filters.
          </div>
        ) : (
          <ResponsiveContainer width="100%" height={280}>
            {renderChart(widget, data, yFormat, toggleCrossFilter, opacityFor)}
          </ResponsiveContainer>
        )}
      </div>
    </article>
  )
}

function renderChart(
  widget: WidgetSpec,
  data: ReturnType<typeof aggregateWidgetData>,
  yFormat: ReturnType<typeof formatForColumn>,
  onSelect: (label: string) => void,
  opacityFor: (label: string) => number,
) {
  const tooltip = (
    <Tooltip
      formatter={(value) => formatMetric(Number(value ?? 0), yFormat)}
      labelFormatter={(label) => String(label)}
    />
  )

  if (widget.chartType === 'bar') {
    return (
      <BarChart data={data}>
        <CartesianGrid stroke="#e2e8f0" vertical={false} />
        <XAxis dataKey="label" tick={{ fontSize: 11 }} interval={0} angle={-20} textAnchor="end" height={50} />
        <YAxis tick={{ fontSize: 11 }} />
        {tooltip}
        <Bar
          dataKey="value"
          radius={[4, 4, 0, 0]}
          cursor="pointer"
          onClick={(item) => onSelect(String(item.payload?.label ?? ''))}
        >
          {data.map((point) => (
            <Cell key={point.label} fill="#4f46e5" fillOpacity={opacityFor(point.label)} />
          ))}
        </Bar>
      </BarChart>
    )
  }

  if (widget.chartType === 'line') {
    return (
      <LineChart data={data}>
        <CartesianGrid stroke="#e2e8f0" vertical={false} />
        <XAxis dataKey="label" tick={{ fontSize: 11 }} />
        <YAxis tick={{ fontSize: 11 }} />
        {tooltip}
        <Line
          type="monotone"
          dataKey="value"
          stroke="#4f46e5"
          strokeWidth={2}
          dot={{ r: 3, cursor: 'pointer' }}
          activeDot={{
            r: 5,
            cursor: 'pointer',
            onClick: (_event, payload) => {
              const point = payload as { payload?: { label?: string } }
              onSelect(String(point.payload?.label ?? ''))
            },
          }}
        />
      </LineChart>
    )
  }

  if (widget.chartType === 'area') {
    return (
      <AreaChart data={data}>
        <CartesianGrid stroke="#e2e8f0" vertical={false} />
        <XAxis dataKey="label" tick={{ fontSize: 11 }} />
        <YAxis tick={{ fontSize: 11 }} />
        {tooltip}
        <Area
          type="monotone"
          dataKey="value"
          stroke="#4f46e5"
          fill="#c7d2fe"
          activeDot={{
            r: 5,
            cursor: 'pointer',
            onClick: (_event, payload) => {
              const point = payload as { payload?: { label?: string } }
              onSelect(String(point.payload?.label ?? ''))
            },
          }}
        />
      </AreaChart>
    )
  }

  if (widget.chartType === 'pie') {
    return (
      <PieChart>
        {tooltip}
        <Pie
          data={data}
          dataKey="value"
          nameKey="label"
          innerRadius={58}
          outerRadius={90}
          paddingAngle={2}
          cursor="pointer"
          onClick={(item) => onSelect(String(item.name ?? item.payload?.label ?? ''))}
        >
          {data.map((point, index) => (
            <Cell
              key={point.label}
              fill={COLORS[index % COLORS.length]}
              fillOpacity={opacityFor(point.label)}
            />
          ))}
        </Pie>
      </PieChart>
    )
  }

  return (
    <ScatterChart>
      <CartesianGrid stroke="#e2e8f0" />
      <XAxis dataKey="x" type="number" name={widget.xKey} tick={{ fontSize: 11 }} />
      <YAxis dataKey="y" type="number" name={widget.yKey} tick={{ fontSize: 11 }} />
      <Tooltip
        cursor={{ strokeDasharray: '3 3' }}
        formatter={(value, name) => [
          formatMetric(Number(value ?? 0), name === 'y' ? yFormat : 'number'),
          String(name),
        ]}
      />
      <Scatter
        data={data}
        fill="#4f46e5"
        cursor="pointer"
        onClick={(item) => onSelect(String(item.payload?.x ?? item.x ?? ''))}
      />
    </ScatterChart>
  )
}

function formatForColumn(columnName: string, columns: ColumnStat[]) {
  const type = columns.find((column) => column.name === columnName)?.type
  if (type === 'currency') return 'currency' as const
  if (type === 'percent') return 'percent' as const
  return 'number' as const
}
