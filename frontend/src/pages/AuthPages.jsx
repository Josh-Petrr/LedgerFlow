import { useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { toast } from 'react-hot-toast'
import useAuth from '../context/useAuth'
import { getErrorMessage } from '../services/api'

function AuthFrame({ children, title, subtitle }) {
  return (
    <main className="grid min-h-screen bg-white lg:grid-cols-[1fr_1fr]">
      <section className="hidden flex-col justify-between bg-slate-950 p-12 text-white lg:flex">
        <div className="flex items-center gap-3"><span className="grid size-10 place-items-center rounded-xl bg-indigo-500 font-bold">L</span><span className="font-semibold">LedgerFlow</span></div>
        <div className="max-w-lg"><p className="mb-4 text-sm font-semibold uppercase tracking-[0.2em] text-indigo-300">Close with confidence</p><h1 className="text-5xl font-semibold leading-tight tracking-tight">Reconciliation, without the spreadsheet sprawl.</h1><p className="mt-5 text-lg leading-8 text-slate-300">Bring bank transactions and invoices together in one clear, auditable workflow.</p></div>
        <p className="text-sm text-slate-400">Simple finance operations for growing teams.</p>
      </section>
      <section className="flex items-center justify-center px-5 py-12">
        <div className="w-full max-w-md">
          <div className="mb-10 lg:hidden"><span className="grid size-10 place-items-center rounded-xl bg-indigo-600 font-bold text-white">L</span></div>
          <h2 className="text-3xl font-semibold tracking-tight text-slate-950">{title}</h2><p className="mt-2 text-sm text-slate-500">{subtitle}</p>
          <div className="mt-8">{children}</div>
        </div>
      </section>
    </main>
  )
}

function Field({ label, ...props }) {
  return <label className="block text-sm font-medium text-slate-700">{label}<input {...props} className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-3 text-sm outline-none transition placeholder:text-slate-400 focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100" /></label>
}

export function LoginPage() {
  const { user, loading, login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [form, setForm] = useState({ email: '', password: '' })
  const [busy, setBusy] = useState(false)

  if (!loading && user) return <Navigate to="/" replace />
  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    try {
      await login(form)
      toast.success('Welcome back')
      navigate(location.state?.from?.pathname || '/', { replace: true })
    } catch (error) { toast.error(getErrorMessage(error)) } finally { setBusy(false) }
  }

  return <AuthFrame title="Welcome back" subtitle="Sign in to your reconciliation workspace."><form onSubmit={submit} className="space-y-5"><Field label="Email address" type="email" autoComplete="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="you@company.com" /><Field label="Password" type="password" autoComplete="current-password" required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="Your password" /><button disabled={busy} className="w-full rounded-lg bg-indigo-600 px-4 py-3 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60">{busy ? 'Signing in…' : 'Sign in'}</button></form><p className="mt-6 text-center text-sm text-slate-500">New to LedgerFlow? <Link to="/register" className="font-semibold text-indigo-600 hover:text-indigo-700">Create an account</Link></p></AuthFrame>
}

export function RegisterPage() {
  const { user, loading, register } = useAuth()
  const navigate = useNavigate()
  const [form, setForm] = useState({ name: '', email: '', password: '', companyName: '' })
  const [busy, setBusy] = useState(false)

  if (!loading && user) return <Navigate to="/" replace />
  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    try {
      await register(form)
      toast.success('Your workspace is ready')
      navigate('/', { replace: true })
    } catch (error) { toast.error(getErrorMessage(error)) } finally { setBusy(false) }
  }

  return <AuthFrame title="Create your account" subtitle="Set up your LedgerFlow workspace."><form onSubmit={submit} className="space-y-4"><Field label="Full name" autoComplete="name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Alex Morgan" /><Field label="Company name" autoComplete="organization" required value={form.companyName} onChange={(e) => setForm({ ...form, companyName: e.target.value })} placeholder="Acme Inc." /><Field label="Work email" type="email" autoComplete="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="you@company.com" /><Field label="Password" type="password" autoComplete="new-password" minLength={8} required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="At least 8 characters" /><button disabled={busy} className="mt-2 w-full rounded-lg bg-indigo-600 px-4 py-3 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60">{busy ? 'Creating account…' : 'Create account'}</button></form><p className="mt-6 text-center text-sm text-slate-500">Already have an account? <Link to="/login" className="font-semibold text-indigo-600 hover:text-indigo-700">Sign in</Link></p></AuthFrame>
}
