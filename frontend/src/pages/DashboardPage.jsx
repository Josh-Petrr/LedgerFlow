import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts'
import { toast } from 'react-hot-toast'
import api, { getErrorMessage } from '../services/api'
import useAuth from '../context/useAuth'

const colors = { matched: '#4f46e5', manually_matched: '#8b5cf6', unmatched: '#f59e0b', ignored: '#94a3b8' }

function localDateInput(date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function initialPeriod() {
  const today = new Date()
  return {
    startDate: localDateInput(new Date(today.getFullYear(), today.getMonth(), 1)),
    endDate: localDateInput(today),
  }
}

function formatAmount(amount, currency) {
  return Number(amount).toLocaleString(undefined, {
    style: 'currency',
    currency: currency || 'USD',
    maximumFractionDigits: 2,
  })
}

export default function DashboardPage() {
  const { user } = useAuth()
  const [stats, setStats] = useState(null)
  const [activity, setActivity] = useState([])
  const [loading, setLoading] = useState(true)
  const [exporting, setExporting] = useState(false)
  const [periodDraft, setPeriodDraft] = useState(initialPeriod)
  const [period, setPeriod] = useState(initialPeriod)

  useEffect(() => {
    let active = true
    api.get('/dashboard/stats', { params: period })
      .then(({ data }) => { if (active) setStats(data) })
      .catch((error) => toast.error(getErrorMessage(error)))
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [period])

  useEffect(() => {
    let active = true
    api.get('/dashboard/activity')
      .then(({ data }) => { if (active) setActivity(data.activity) })
      .catch((error) => toast.error(getErrorMessage(error)))
    return () => { active = false }
  }, [])

  async function exportCsv() {
    setExporting(true)
    try {
      const { data } = await api.get('/match/export', { responseType: 'blob' })
      const url = URL.createObjectURL(data)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = 'ledgerflow-reconciled.csv'
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      toast.success('Reconciled CSV downloaded')
    } catch (error) { toast.error(getErrorMessage(error)) } finally { setExporting(false) }
  }

  function applyPeriod(event) {
    event.preventDefault()
    if (periodDraft.startDate && periodDraft.endDate && periodDraft.startDate > periodDraft.endDate) {
      toast.error('The start date must be before or equal to the end date')
      return
    }
    if (periodDraft.startDate !== period.startDate || periodDraft.endDate !== period.endDate) {
      setLoading(true)
      setPeriod(periodDraft)
    }
  }

  if (loading && !stats) return <LoadingState />
  if (!stats) return <ErrorState />
  const chartData = Object.entries(stats.statusBreakdown).map(([name, value]) => ({ name: name.replaceAll('_', ' '), value, key: name })).filter((item) => item.value > 0)
  const cards = [
    ['Transactions processed', stats.totalTransactions.toLocaleString(), 'All bank statement entries', '▤'],
    ['Auto-match rate', `${stats.autoMatchRate.toFixed(1)}%`, 'Automatically reconciled', '↔'],
    ['Open exceptions', stats.openExceptions.toLocaleString(), 'Awaiting your review', '⚑'],
  ]
  const periodTotals = stats.periodTotals
  const currency = user?.company?.currency || 'USD'

  return <div className="space-y-7">
    <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
      <div><h1 className="text-2xl font-semibold tracking-tight">Good to see you</h1><p className="mt-1 text-sm text-slate-500">Here’s your reconciliation overview.</p></div>
      <div className="flex gap-2"><button type="button" onClick={exportCsv} disabled={exporting} className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60">{exporting ? 'Exporting…' : '↓ Export CSV'}</button><Link to="/uploads" className="inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700">＋ Upload data</Link></div>
    </div>

    <section className="grid gap-4 md:grid-cols-3">{cards.map(([label, value, note, icon]) => <article key={label} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"><div className="flex items-center justify-between"><p className="text-sm font-medium text-slate-500">{label}</p><span className="grid size-9 place-items-center rounded-lg bg-indigo-50 text-lg text-indigo-600">{icon}</span></div><p className="mt-5 text-3xl font-semibold tracking-tight">{value}</p><p className="mt-1 text-xs text-slate-500">{note}</p></article>)}</section>

    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div><h2 className="font-semibold">Period reconciliation</h2><p className="mt-1 text-sm text-slate-500">Transaction totals for the selected statement period.</p></div>
        <form onSubmit={applyPeriod} className="flex flex-wrap items-end gap-2">
          <label className="text-xs font-semibold text-slate-600">From<input type="date" value={periodDraft.startDate} onChange={(event) => setPeriodDraft((value) => ({ ...value, startDate: event.target.value }))} className="mt-1 block rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal" /></label>
          <label className="text-xs font-semibold text-slate-600">To<input type="date" value={periodDraft.endDate} onChange={(event) => setPeriodDraft((value) => ({ ...value, endDate: event.target.value }))} className="mt-1 block rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal" /></label>
          <button type="submit" className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700">Apply period</button>
        </form>
      </div>
      <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <AmountCard label="Credits" amount={periodTotals.creditAmount} currency={currency} />
        <AmountCard label="Debits" amount={periodTotals.debitAmount} currency={currency} />
        <AmountCard label="Matched transaction value" amount={periodTotals.matchedAmount} currency={currency} />
        <AmountCard label="Open unmatched value" amount={periodTotals.unmatchedAmount} currency={currency} />
      </div>
      <div className={`mt-4 rounded-lg p-3 text-sm ${stats.reconciliationStatus === 'open_items' ? 'bg-amber-50 text-amber-900' : 'bg-emerald-50 text-emerald-800'}`}>
        {stats.reconciliationStatus === 'open_items'
          ? `${periodTotals.unmatchedCount} unmatched transaction${periodTotals.unmatchedCount === 1 ? '' : 's'} remain for review in this period.`
          : 'No unmatched transactions remain for this period.'}
        <p className="mt-1 text-xs opacity-80">Open unmatched transaction value is not the bank account balance; an opening or statement balance would be needed to calculate that.</p>
      </div>
      {loading && <p className="mt-2 text-xs text-slate-500">Updating selected period…</p>}
    </section>

    <section className="grid gap-5 lg:grid-cols-[0.85fr_1.15fr]">
      <article className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"><h2 className="font-semibold">Match status</h2><p className="mt-1 text-sm text-slate-500">Transaction breakdown by current status</p>{chartData.length ? <div className="mt-3 h-64"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={chartData} dataKey="value" nameKey="name" innerRadius={65} outerRadius={95} paddingAngle={3}>{chartData.map((item) => <Cell key={item.key} fill={colors[item.key]} />)}</Pie><Tooltip /></PieChart></ResponsiveContainer></div> : <div className="grid h-64 place-items-center text-sm text-slate-400">No transactions to chart yet</div>}<div className="flex flex-wrap gap-x-4 gap-y-2">{Object.entries(stats.statusBreakdown).map(([key, value]) => <div key={key} className="flex items-center gap-2 text-xs capitalize text-slate-600"><span className="size-2 rounded-full" style={{ backgroundColor: colors[key] }} />{key.replaceAll('_', ' ')} <span className="font-semibold text-slate-900">{value}</span></div>)}</div></article>
      <article className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"><div className="flex items-start justify-between"><div><h2 className="font-semibold">Recent activity</h2><p className="mt-1 text-sm text-slate-500">Latest updates in your workspace</p></div><Link to="/exceptions" className="text-xs font-semibold text-indigo-600 hover:text-indigo-700">Review exceptions →</Link></div>{activity.length ? <ul className="mt-5 divide-y divide-slate-100">{activity.slice(0, 7).map((item) => <li key={item._id} className="flex gap-3 py-3"><span className="mt-1 size-2 shrink-0 rounded-full bg-indigo-400" /><div className="min-w-0 flex-1"><p className="text-sm text-slate-700">{item.details || item.action.replaceAll('_', ' ')}</p><p className="mt-1 text-xs text-slate-400">{item.user?.name || 'Team member'} · {new Date(item.createdAt).toLocaleString()}</p></div></li>)}</ul> : <EmptyState title="Nothing here yet" text="Upload your first bank statement or invoice file to get started." />}</article>
    </section>
  </div>
}

function AmountCard({ label, amount, currency }) {
  return <article className="rounded-lg border border-slate-100 bg-slate-50 p-4"><p className="text-xs font-medium text-slate-500">{label}</p><p className="mt-2 text-xl font-semibold tabular-nums text-slate-900">{formatAmount(amount, currency)}</p></article>
}

function LoadingState() { return <div className="grid min-h-64 place-items-center text-sm text-slate-500">Loading dashboard…</div> }
function ErrorState() { return <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-700">Dashboard data couldn’t be loaded. Please refresh to try again.</div> }
function EmptyState({ title, text }) { return <div className="grid min-h-48 place-items-center text-center"><div><p className="font-medium text-slate-700">{title}</p><p className="mt-1 text-sm text-slate-500">{text}</p></div></div> }
