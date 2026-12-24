import { useEffect, useState } from 'react'
import { toast } from 'react-hot-toast'
import useAuth from '../context/useAuth'
import api, { getErrorMessage } from '../services/api'

export default function CompanyPage() {
  const { user, updateCompany } = useAuth()
  const [form, setForm] = useState({ name: '', currency: 'USD' })
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    api.get('/company')
      .then(({ data }) => setForm({ name: data.company.name || '', currency: data.company.currency || 'USD' }))
      .catch((error) => toast.error(getErrorMessage(error)))
      .finally(() => setLoading(false))
  }, [])

  async function save(event) {
    event.preventDefault()
    setSaving(true)
    try {
      const { data } = await api.put('/company', form)
      setForm({ name: data.company.name, currency: data.company.currency })
      updateCompany(data.company)
      toast.success('Company settings saved')
    } catch (error) { toast.error(getErrorMessage(error)) } finally { setSaving(false) }
  }

  return <div className="space-y-6"><div><h1 className="text-2xl font-semibold tracking-tight">Company settings</h1><p className="mt-1 text-sm text-slate-500">Manage the profile and currency used in your workspace.</p></div><section className="max-w-2xl rounded-xl border border-slate-200 bg-white p-6 shadow-sm"><div className="mb-6 border-b border-slate-100 pb-5"><h2 className="font-semibold">Company profile</h2><p className="mt-1 text-sm text-slate-500">These details apply to your single LedgerFlow company.</p></div>{loading ? <p className="text-sm text-slate-500">Loading company settings…</p> : <form onSubmit={save} className="space-y-5"><label className="block text-sm font-medium text-slate-700">Company name<input required minLength={1} maxLength={120} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="mt-2 w-full rounded-lg border border-slate-300 px-3.5 py-3 text-sm focus:border-indigo-500 focus:outline-none focus:ring-4 focus:ring-indigo-100" /></label><label className="block text-sm font-medium text-slate-700">Currency<select value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })} className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-3 text-sm focus:border-indigo-500 focus:outline-none focus:ring-4 focus:ring-indigo-100">{['USD', 'EUR', 'GBP', 'INR', 'CAD', 'AUD', 'JPY'].map((currency) => <option key={currency}>{currency}</option>)}</select></label><div className="rounded-lg bg-slate-50 p-4 text-sm"><p className="font-medium text-slate-700">Signed-in account</p><p className="mt-1 text-slate-500">{user?.name} · {user?.email} · <span className="capitalize">{user?.role}</span></p></div><button disabled={saving} className="rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60">{saving ? 'Saving…' : 'Save changes'}</button></form>}</section></div>
}
