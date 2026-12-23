import { ChevronDown, Filter, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import {
  countActiveFilters,
  EMPTY_FILTER_STATE,
  type FilterState,
} from '../lib/analytics'
import type { ColumnStat } from '../types'

const EMPTY_SET = new Set<string>()

interface FilterBarProps {
  columns: ColumnStat[]
  filterState: FilterState
  onChange: (next: FilterState) => void
}

export function FilterBar({ columns, filterState, onChange }: FilterBarProps) {
  const [open, setOpen] = useState(false)
  const activeCount = countActiveFilters(filterState)

  const dateColumn = columns.find((column) => column.type === 'date')
  const categoryColumns = columns
    .filter(
      (column) =>
        column.type === 'category' &&
        column.uniqueValues.length > 0 &&
        column.uniqueValues.length <= 50,
    )
    .slice(0, 3)
  const numericColumns = columns.filter((column) =>
    ['number', 'currency', 'percent'].includes(column.type),
  )

  const chips = useMemo(() => buildChips(filterState), [filterState])
  const selectedCategorySets = useMemo(() => {
    const sets: Record<string, Set<string>> = {}
    for (const [column, values] of Object.entries(filterState.categories)) {
      sets[column] = new Set(values)
    }
    return sets
  }, [filterState.categories])

  function update(partial: Partial<FilterState>) {
    onChange({ ...filterState, ...partial })
  }

  function toggleCategory(column: string, value: string) {
    const current = filterState.categories[column] ?? []
    const next = current.includes(value)
      ? current.filter((item) => item !== value)
      : [...current, value]
    update({
      categories: {
        ...filterState.categories,
        [column]: next,
      },
    })
  }

  function removeChip(chip: FilterChip) {
    if (chip.kind === 'date') update({ dateRange: { start: '', end: '' } })
    if (chip.kind === 'search') update({ search: '' })
    if (chip.kind === 'numeric') update({ numericRange: null })
    if (chip.kind === 'cross') update({ crossFilter: null })
    if (chip.kind === 'category' && chip.column && chip.value) {
      toggleCategory(chip.column, chip.value)
    }
  }

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          className="inline-flex items-center gap-2 rounded-md border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          <Filter className="h-4 w-4 text-indigo-600" aria-hidden="true" />
          Filters
          {activeCount > 0 ? (
            <span className="rounded-full bg-indigo-600 px-1.5 py-0.5 text-xs text-white">
              {activeCount}
            </span>
          ) : null}
          <ChevronDown className={`h-4 w-4 transition ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
        </button>
      </div>

      {chips.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2">
          {chips.map((chip) => (
            <button
              key={chip.id}
              type="button"
              onClick={() => removeChip(chip)}
              className="inline-flex items-center gap-1 rounded-full border border-indigo-100 bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700"
            >
              {chip.label}
              <X className="h-3 w-3" aria-hidden="true" />
            </button>
          ))}
          <button
            type="button"
            onClick={() => onChange(EMPTY_FILTER_STATE)}
            className="text-xs font-medium text-slate-500 hover:text-slate-800"
          >
            Clear All
          </button>
        </div>
      ) : null}

      {open ? (
        <div className="grid gap-4 rounded-xl border border-slate-200 bg-white p-4 md:grid-cols-2">
          {dateColumn ? (
            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                {dateColumn.name}
              </p>
              <div className="flex gap-2">
                <input
                  type="date"
                  aria-label={`${dateColumn.name} start`}
                  value={filterState.dateRange.start}
                  onChange={(event) =>
                    update({
                      dateRange: { ...filterState.dateRange, start: event.target.value },
                    })
                  }
                  className="w-full rounded-md border border-slate-200 px-2 py-1.5 text-sm"
                />
                <input
                  type="date"
                  aria-label={`${dateColumn.name} end`}
                  value={filterState.dateRange.end}
                  onChange={(event) =>
                    update({
                      dateRange: { ...filterState.dateRange, end: event.target.value },
                    })
                  }
                  className="w-full rounded-md border border-slate-200 px-2 py-1.5 text-sm"
                />
              </div>
            </div>
          ) : null}

          <label className="block">
            <span className="mb-2 block text-xs font-semibold uppercase tracking-wide text-slate-500">
              Search
            </span>
            <input
              type="search"
              aria-label="Search any column"
              value={filterState.search}
              onChange={(event) => update({ search: event.target.value })}
              placeholder="Search any column"
              className="w-full rounded-md border border-slate-200 px-3 py-1.5 text-sm"
            />
          </label>

          {categoryColumns.map((column) => (
            <div key={column.name}>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                {column.name}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {column.uniqueValues.map((value) => {
                  const selectedValues = selectedCategorySets[column.name] ?? EMPTY_SET
                  const selected = selectedValues.has(value)
                  return (
                    <button
                      key={value}
                      type="button"
                      onClick={() => toggleCategory(column.name, value)}
                      className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                        selected
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      {value}
                    </button>
                  )
                })}
              </div>
            </div>
          ))}

          {numericColumns.length > 0 ? (
            <NumericRangeFilter
              columns={numericColumns}
              numericRange={filterState.numericRange}
              onChange={(numericRange) => update({ numericRange })}
            />
          ) : null}
        </div>
      ) : null}
    </section>
  )
}

function NumericRangeFilter({
  columns,
  numericRange,
  onChange,
}: {
  columns: ColumnStat[]
  numericRange: FilterState['numericRange']
  onChange: (next: FilterState['numericRange']) => void
}) {
  const selected = columns.find((column) => column.name === numericRange?.column) ?? columns[0]
  const minBound = selected.min ?? 0
  const maxBound = selected.max ?? 0
  const currentMin = numericRange?.min ?? minBound
  const currentMax = numericRange?.max ?? maxBound

  return (
    <div>
      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
        Numeric range
      </p>
      <select
        aria-label="Numeric range column"
        value={numericRange?.column ?? ''}
        onChange={(event) => {
          const column = columns.find((item) => item.name === event.target.value)
          if (!column) {
            onChange(null)
            return
          }
          onChange({
            column: column.name,
            min: column.min ?? 0,
            max: column.max ?? 0,
          })
        }}
        className="mb-2 w-full rounded-md border border-slate-200 px-2 py-1.5 text-sm"
      >
        <option value="">Any numeric column</option>
        {columns.map((column) => (
          <option key={column.name} value={column.name}>
            {column.name}
          </option>
        ))}
      </select>
      {numericRange ? (
        <div className="grid grid-cols-2 gap-2">
          <input
            type="number"
            aria-label={`${numericRange.column} minimum`}
            value={currentMin}
            min={minBound}
            max={currentMax}
            onChange={(event) => {
              const next = Number(event.target.value)
              if (!Number.isFinite(next)) return
              onChange({
                ...numericRange,
                min: next,
              })
            }}
            className="rounded-md border border-slate-200 px-2 py-1.5 text-sm"
          />
          <input
            type="number"
            aria-label={`${numericRange.column} maximum`}
            value={currentMax}
            min={currentMin}
            max={maxBound}
            onChange={(event) => {
              const next = Number(event.target.value)
              if (!Number.isFinite(next)) return
              onChange({
                ...numericRange,
                max: next,
              })
            }}
            className="rounded-md border border-slate-200 px-2 py-1.5 text-sm"
          />
        </div>
      ) : null}
    </div>
  )
}

interface FilterChip {
  id: string
  label: string
  kind: 'date' | 'search' | 'numeric' | 'cross' | 'category'
  column?: string
  value?: string
}

function buildChips(filterState: FilterState): FilterChip[] {
  const chips: FilterChip[] = []
  if (filterState.dateRange.start || filterState.dateRange.end) {
    chips.push({
      id: 'date',
      kind: 'date',
      label: `Date ${filterState.dateRange.start || '…'} → ${filterState.dateRange.end || '…'}`,
    })
  }
  for (const [column, values] of Object.entries(filterState.categories)) {
    for (const value of values) {
      chips.push({
        id: `category-${column}-${value}`,
        kind: 'category',
        column,
        value,
        label: `${column}: ${value}`,
      })
    }
  }
  if (filterState.numericRange) {
    chips.push({
      id: 'numeric',
      kind: 'numeric',
      label: `${filterState.numericRange.column}: ${filterState.numericRange.min}–${filterState.numericRange.max}`,
    })
  }
  if (filterState.search.trim()) {
    chips.push({
      id: 'search',
      kind: 'search',
      label: `Search: ${filterState.search.trim()}`,
    })
  }
  if (filterState.crossFilter) {
    chips.push({
      id: 'cross',
      kind: 'cross',
      label: `Cross-filter ${filterState.crossFilter.column}: ${filterState.crossFilter.value}`,
    })
  }
  return chips
}
