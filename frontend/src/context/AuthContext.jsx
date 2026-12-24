import { useCallback, useEffect, useMemo, useState } from 'react'
import AuthContext from './auth-context'
import api from '../services/api'

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(() => Boolean(sessionStorage.getItem('ledgerflow-token')))

  const logout = useCallback(() => {
    sessionStorage.removeItem('ledgerflow-token')
    setUser(null)
  }, [])

  useEffect(() => {
    const token = sessionStorage.getItem('ledgerflow-token')
    if (!token) return

    api.get('/auth/me')
      .then(({ data }) => setUser(data.user))
      .catch(() => logout())
      .finally(() => setLoading(false))
  }, [logout])

  const authenticate = useCallback(async (endpoint, credentials) => {
    const { data } = await api.post(`/auth/${endpoint}`, credentials)
    sessionStorage.setItem('ledgerflow-token', data.token)
    setUser(data.user)
    return data.user
  }, [])

  const updateCompany = useCallback((company) => {
    setUser((current) => current ? { ...current, company } : current)
  }, [])

  const value = useMemo(() => ({ user, loading, login: (data) => authenticate('login', data), register: (data) => authenticate('register', data), logout, updateCompany }), [user, loading, authenticate, logout, updateCompany])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
