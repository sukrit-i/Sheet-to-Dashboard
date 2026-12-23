import { LayoutDashboard, ScrollText, Table2, Upload } from 'lucide-react'
import { NavLink } from 'react-router-dom'
import { useDataset } from '../context/DatasetContext'

const links = [
  { to: '/', label: 'Upload', icon: Upload },
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/data', label: 'Data Log', icon: ScrollText },
]

export function Navbar() {
  const { waking } = useDataset()

  return (
    <header className="no-print border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
        <NavLink to="/" className="flex items-center gap-2 text-slate-900">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white">
            <Table2 className="h-4 w-4" aria-hidden="true" />
          </span>
          <span className="text-base font-semibold">Sheet-to-Dashboard</span>
        </NavLink>

        <nav className="flex items-center gap-1 overflow-x-auto">
          {links.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                `inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium ${
                  isActive
                    ? 'bg-indigo-50 text-indigo-600'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`
              }
            >
              <Icon className="hidden h-4 w-4 sm:block" aria-hidden="true" />
              {label}
            </NavLink>
          ))}
        </nav>

        {waking ? (
          <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-600">
            Waking analyzer…
          </span>
        ) : (
          <span className="hidden text-xs text-slate-400 sm:inline">In-memory analysis</span>
        )}
      </div>
    </header>
  )
}
