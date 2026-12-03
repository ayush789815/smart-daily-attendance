import { useEffect, useMemo, useState } from 'react'

import { api } from '../services/api'
import { AuthContext } from './context'

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    api.get('/auth/me')
      .then(({ user: currentUser }) => {
        if (active) setUser(currentUser)
      })
      .catch((requestError) => {
        if (active && requestError.status !== 401) {
          setError(requestError.message)
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    const expireSession = () => setUser(null)
    window.addEventListener('attendance-session-expired', expireSession)
    return () => {
      active = false
      window.removeEventListener('attendance-session-expired', expireSession)
    }
  }, [])

  const value = useMemo(() => ({
    user,
    loading,
    error,
    async login(credentials) {
      setError('')
      const response = await api.post('/auth/login', credentials)
      setUser(response.user)
      return response.user
    },
    async logout() {
      await api.post('/auth/logout', {})
      setUser(null)
    },
  }), [error, loading, user])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
