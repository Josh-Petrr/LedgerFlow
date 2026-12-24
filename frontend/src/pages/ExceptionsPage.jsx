import { useEffect, useMemo, useState } from 'react'
import { toast } from 'react-hot-toast'
import useAuth from '../context/useAuth'
import api, { getErrorMessage } from '../services/api'
import RunMatchesButton from '../components/RunMatchesButton'

const EMPTY_FILTERS = { status: 'unmatched', startDate: '', endDate: '', minAmount: '', maxAmount: '' }

export default function ExceptionsPage() {
  const { user } = useAuth()
  const [filters, setFilters] = useState(EMPTY_FILTERS)
  const [exceptions, setExceptions] = useState([])
  const [invoices, setInvoices] = useState([])
  const [activity, setActivity] = useState([])
  const [loading, setLoading] = useState(true)
  const [manualSelections, setManualSelections] = useState({})
  const [notes, setNotes] = useState({})
  const [busyId, setBusyId] = useState(null)
  const [refresh, setRefresh] = useState(0)
  const query = useMemo(() => Object.entries(filters).filter(([, value]) => value !== '').map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`).join('&'), [filters])
  function updateFilters(nextFilters) {
    setLoading(true)
    setFilters(nextFilters)
  }

  useEffect(() => {
    let active = true
    Promise.all([api.get(`/exceptions?${query}`), api.get('/dashboard/activity?limit=100')])
      .then(([exceptionResponse, activityResponse]) => {
        if (!active) return
        setExceptions(exceptionResponse.data.exceptions)
        setInvoices(exceptionResponse.data.candidateInvoices)
        setActivity(activityResponse.data.activity)
      })
      .catch((error) => { if (active) toast.error(getErrorMessage(error)) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [query, refresh])

  async function performAction(id, action, body = {}) {
    setBusyId(id)
    try {
      const method = action === 'note' ? 'post' : 'put'
      await api[method](`/exceptions/${id}/${action === 'note' ? 'note' : action}`, body)
      toast.success(action === 'note' ? 'Internal note added' : 'Exception updated')
      if (action !== 'note') setRefresh((value) => value + 1)
      else setActivity((await api.get('/dashboard/activity?limit=100')).data.activity)
      if (action === 'note') setNotes((current) => ({ ...current, [id]: '' }))
    } catch (error) { toast.error(getErrorMessage(error)) } finally { setBusyId(null) }
  }

  async function manualMatch(id) {
    const invoiceId = manualSelections[id]
    if (!invoiceId) { toast.error('Choose an invoice first'); return }
    setBusyId(id)
    try {
      await api.put(`/exceptions/${id}/manual-match`, { invoiceId })
      toast.success('Transaction manually matched')
      setRefresh((value) => value + 1)
    } catch (error) { toast.error(getErrorMessage(error)) } finally { setBusyId(null) }
  }

  return <div className="space-y-6"><div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end"><div><h1 className="text-2xl font-semibold tracking-tight">Exceptions</h1><p className="mt-1 text-sm text-slate-500">Review unmatched transactions and record how you handled them.</p></div><RunMatchesButton onComplete={() => setRefresh((value) => value + 1)} className="rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:cursor-wait disabled:opacity-60" /></div>
    <section className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2 xl:grid-cols-5">
      <label className="text-xs font-semibold text-slate-600">Status<select value={filters.status} onChange={(e) => updateFilters({ ...filters, status: e.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal"><option value="unmatched">Open / unmatched</option><option value="matched">Matched</option><option value="manually_matched">Manually matched</option><option value="ignored">Ignored</option></select></label>
      <label className="text-xs font-semibold text-slate-600">From date<input type="date" value={filters.startDate} onChange={(e) => updateFilters({ ...filters, startDate: e.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal" /></label>
      <label className="text-xs font-semibold text-slate-600">To date<input type="date" value={filters.endDate} onChange={(e) => updateFilters({ ...filters, endDate: e.target.value })} className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal" /></label>
      <label className="text-xs font-semibold text-slate-600">Minimum amount<input type="number" min="0" step="0.01" value={filters.minAmount} onChange={(e) => updateFilters({ ...filters, minAmount: e.target.value })} placeholder="Any" className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal" /></label>
      <label className="text-xs font-semibold text-slate-600">Maximum amount<input type="number" min="0" step="0.01" value={filters.maxAmount} onChange={(e) => updateFilters({ ...filters, maxAmount: e.target.value })} placeholder="Any" className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal" /></label>
      <button type="button" disabled={JSON.stringify(filters) === JSON.stringify(EMPTY_FILTERS)} onClick={() => updateFilters(EMPTY_FILTERS)} className="justify-self-start rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 xl:col-span-5 xl:justify-self-end">Clear filters</button>
    </section>
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm"><div className="flex items-center justify-between border-b border-slate-100 px-5 py-4"><div><h2 className="font-semibold">Transactions to review</h2><p className="mt-1 text-xs text-slate-500">{loading ? 'Loading…' : `${exceptions.length} records`}</p></div><button type="button" disabled={loading} onClick={() => { setLoading(true); setRefresh((value) => value + 1) }} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50">{loading ? 'Refreshing…' : 'Refresh'}</button></div>
      {loading ? <div className="p-10 text-center text-sm text-slate-500">Loading exceptions…</div> : exceptions.length === 0 ? <div className="p-12 text-center"><p className="font-semibold text-slate-700">No exceptions found</p><p className="mt-1 text-sm text-slate-500">Try changing filters or upload data to get started.</p></div> : <div className="divide-y divide-slate-100">{exceptions.map((item) => {
        const itemActivity = activity.filter((entry) => entry.entityId?.toString() === item._id.toString())
        const isOpen = item.status === 'unmatched'
        const suggestions = item.suggestedCandidates || []
        const suggestedIds = new Set(suggestions.map((suggestion) => suggestion.invoiceId.toString()))
        const suggestedInvoices = suggestions
          .map((suggestion) => ({ suggestion, invoice: invoices.find((invoice) => invoice._id.toString() === suggestion.invoiceId.toString()) }))
          .filter(({ invoice }) => invoice)
        const otherInvoices = invoices.filter((invoice) => !suggestedIds.has(invoice._id.toString()))
        return <article key={item._id} className="p-5">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start"><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold">{item.description}</h3><span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold capitalize ${statusStyle(item.status)}`}>{item.status.replaceAll('_', ' ')}</span></div><p className="mt-1 text-xs text-slate-500">{item.reference || 'No reference'} · {new Date(item.date).toLocaleDateString()}</p></div><p className="text-lg font-semibold tabular-nums">{formatAmount(item.amount, user?.company?.currency)}</p></div>
          {isOpen && <div className="mt-4 grid gap-3 rounded-lg bg-slate-50 p-3 lg:grid-cols-[1fr_auto]"><select value={manualSelections[item._id] || ''} onChange={(e) => setManualSelections({ ...manualSelections, [item._id]: e.target.value })} className="min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"><option value="">Select an invoice to match…</option>{suggestedInvoices.map(({ invoice, suggestion }) => <option key={invoice._id} value={invoice._id}>Suggested · {suggestion.confidence} · {invoice.invoiceNumber || invoice.description} · {formatAmount(invoice.amount, user?.company?.currency)}</option>)}{otherInvoices.map((invoice) => <option key={invoice._id} value={invoice._id}>{invoice.invoiceNumber || invoice.description} · {formatAmount(invoice.amount, user?.company?.currency)} · {new Date(invoice.date).toLocaleDateString()}</option>)}</select><div className="flex gap-2"><button type="button" disabled={busyId === item._id || !manualSelections[item._id]} onClick={() => manualMatch(item._id)} className="rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">Manual match</button><button type="button" disabled={busyId === item._id} onClick={() => performAction(item._id, 'ignore')} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-50">Ignore</button></div></div>}
          {isOpen && suggestions.length > 0 && <div className="mt-3 rounded-lg border border-indigo-100 bg-indigo-50/50 p-3"><p className="text-xs font-semibold text-indigo-900">Suggested candidates · manual confirmation required</p><ul className="mt-2 space-y-2">{suggestedInvoices.map(({ invoice, suggestion }) => <li key={invoice._id} className="text-xs text-slate-600"><span className="font-semibold text-indigo-800">{suggestion.confidence} confidence:</span> {invoice.invoiceNumber || invoice.description} — {suggestion.reasons.join('; ')}</li>)}</ul></div>}
          <div className="mt-3 flex flex-col gap-2 sm:flex-row"><input value={notes[item._id] || ''} onChange={(e) => setNotes({ ...notes, [item._id]: e.target.value })} placeholder="Add an internal note…" maxLength={2000} className="min-w-0 flex-1 rounded-lg border border-slate-200 px-3 py-2 text-xs focus:border-indigo-400 focus:outline-none" /><button disabled={busyId === item._id || !notes[item._id]?.trim()} onClick={() => performAction(item._id, 'note', { note: notes[item._id] })} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50">Add note</button></div>
          {itemActivity.length > 0 && <div className="mt-3 border-l-2 border-indigo-100 pl-3"><p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Recent activity</p>{itemActivity.slice(0, 3).map((entry) => <p key={entry._id} className="mt-1 text-xs text-slate-500">{entry.details} · {new Date(entry.createdAt).toLocaleString()}</p>)}</div>}
        </article>
      })}</div>}
    </section>
  </div>
}

function formatAmount(amount, currency) {
  return Number(amount).toLocaleString(undefined, { style: 'currency', currency: currency || 'USD' })
}

function statusStyle(status) {
  if (status === 'ignored') return 'bg-slate-100 text-slate-600'
  if (status.includes('matched') || status === 'matched') return 'bg-indigo-100 text-indigo-700'
  return 'bg-amber-100 text-amber-800'
}
