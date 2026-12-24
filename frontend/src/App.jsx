import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import AppLayout from './components/AppLayout'
import ProtectedRoute from './components/ProtectedRoute'
import { UploadDraftProvider } from './context/UploadDraftContext'
import useAuth from './context/useAuth'

const LoginPage = lazy(() => import('./pages/AuthPages').then((module) => ({ default: module.LoginPage })))
const RegisterPage = lazy(() => import('./pages/AuthPages').then((module) => ({ default: module.RegisterPage })))
const CompanyPage = lazy(() => import('./pages/CompanyPage'))
const DashboardPage = lazy(() => import('./pages/DashboardPage'))
const ExceptionsPage = lazy(() => import('./pages/ExceptionsPage'))
const UploadPage = lazy(() => import('./pages/UploadPage'))

export default function App() {
  const { loading, user } = useAuth()

  if (loading) return <div className="grid min-h-screen place-items-center text-sm text-slate-500">Loading LedgerFlow…</div>

  return <Suspense fallback={<div className="grid min-h-screen place-items-center text-sm text-slate-500">Loading page…</div>}>
    <UploadDraftProvider key={user?.id || 'anonymous'}>
      <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route element={<ProtectedRoute />}>
        <Route element={<AppLayout />}>
          <Route index element={<DashboardPage />} />
          <Route path="/uploads" element={<UploadPage />} />
          <Route path="/exceptions" element={<ExceptionsPage />} />
          <Route path="/company" element={<CompanyPage />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </UploadDraftProvider>
  </Suspense>
}
