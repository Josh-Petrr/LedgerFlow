import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import useAuth from '../context/useAuth'

const links = [
  ['/', 'Overview', '◫'],
  ['/uploads', 'Data uploads', '⇧'],
  ['/exceptions', 'Exceptions', '⚑'],
  ['/company', 'Company settings', '⚙'],
]

export default function AppLayout() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const companyName = user?.company?.name || 'Your company'

  function signOut() {
    logout()
    navigate('/login', { replace: true })
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-64 flex-col border-r border-slate-200 bg-white lg:flex">
        <div className="flex h-20 items-center gap-3 border-b border-slate-100 px-6">
          <div className="grid size-10 place-items-center rounded-xl bg-indigo-600 text-lg font-bold text-white">L</div>
          <div><p className="font-bold tracking-tight">LedgerFlow</p><p className="text-xs text-slate-500">Finance operations</p></div>
        </div>
        <div className="px-4 py-6">
          <p className="mb-3 px-3 text-[11px] font-semibold uppercase tracking-widest text-slate-400">Workspace</p>
          <nav className="space-y-1">
            {links.map(([to, label, icon]) => (
              <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${isActive ? 'bg-indigo-50 text-indigo-700' : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'}`}>
                <span className="w-5 text-center text-base">{icon}</span>{label}
              </NavLink>
            ))}
          </nav>
        </div>
        <div className="mt-auto border-t border-slate-100 p-4">
          <div className="flex items-center gap-3 px-2 py-2">
            <div className="grid size-9 place-items-center rounded-full bg-indigo-100 text-sm font-semibold text-indigo-700">{user?.name?.slice(0, 1).toUpperCase()}</div>
            <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{user?.name}</p><p className="truncate text-xs text-slate-500">{user?.role}</p></div>
            <button type="button" onClick={signOut} className="text-xs text-slate-500 hover:text-slate-900" title="Sign out">↗</button>
          </div>
        </div>
      </aside>
      <div className="lg:pl-64">
        <header className="sticky top-0 z-10 flex min-h-16 items-center justify-between border-b border-slate-200 bg-white/95 px-4 backdrop-blur sm:px-8">
          <div className="flex items-center gap-3">
            <div className="grid size-9 place-items-center rounded-lg bg-indigo-600 font-bold text-white lg:hidden">L</div>
            <div><p className="text-sm font-semibold">{companyName}</p><p className="text-xs text-slate-500">Reconciliation workspace</p></div>
          </div>
          <div className="flex items-center gap-3">
            <nav className="flex gap-1 lg:hidden">{links.map(([to, label]) => <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => `rounded-md px-2 py-1.5 text-xs ${isActive ? 'bg-indigo-50 text-indigo-700' : 'text-slate-600'}`}>{label}</NavLink>)}</nav>
            <button type="button" onClick={signOut} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 lg:hidden">Sign out</button>
            <span className="hidden size-2 rounded-full bg-emerald-500 sm:block" />
            <span className="hidden text-xs text-slate-500 sm:block">Workspace active</span>
          </div>
        </header>
        <main className="mx-auto max-w-7xl p-4 sm:p-8"><div className="mb-7"><p className="text-xs font-semibold uppercase tracking-[0.18em] text-indigo-600">{companyName}</p></div><Outlet /></main>
      </div>
    </div>
  )
}
