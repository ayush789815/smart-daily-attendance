import { useCallback, useEffect, useMemo, useState } from 'react'

import { useAuth } from './auth/useAuth'
import { AttendanceHistoryPage, MarkAttendancePage } from './components/AttendancePages'
import DashboardPage from './components/DashboardPage'
import { AccountsPage, ClassesPage, StudentsPage } from './components/ManagementPages'
import { ProfilePage, ReportsPage, SettingsPage } from './components/ReportsSettingsPages'
import { Button, LoadingState } from './components/Shared'
import { useApiResource } from './hooks/useApiResource'

const navigationByRole = {
  admin: [
    { key: 'dashboard', label: 'Dashboard', icon: '▦' },
    { key: 'classes', label: 'Classes', icon: '▤' },
    { key: 'students', label: 'Students', icon: '♙' },
    { key: 'teachers', label: 'Teachers', icon: '♧' },
    { key: 'attendance', label: 'Attendance', icon: '◷' },
    { key: 'reports', label: 'Reports', icon: '⌁' },
    { key: 'user-management', label: 'User Management', icon: '♧' },
    { key: 'settings', label: 'Settings', icon: '⚙' },
  ],
  teacher: [
    { key: 'dashboard', label: 'Dashboard', icon: '▦' },
    { key: 'my-classes', label: 'My Classes', icon: '▤' },
    { key: 'students', label: 'Students', icon: '♙' },
    { key: 'mark-attendance', label: 'Mark Attendance', icon: '◷' },
    { key: 'attendance-history', label: 'Attendance History', icon: '◴' },
    { key: 'reports', label: 'Reports', icon: '⌁' },
    { key: 'profile', label: 'Profile', icon: '♧' },
  ],
}

function initialPage() {
  return window.location.hash.slice(1) || 'dashboard'
}

function LoginPage({ onLogin, error: serverError }) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  async function submit(event) {
    event.preventDefault()
    setError('')
    setSubmitting(true)
    try {
      await onLogin({ username: username.trim(), password })
    } catch (loginError) {
      setError(loginError.message)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="grid min-h-screen bg-slate-50 lg:grid-cols-[1fr_1fr]">
      <section className="hidden items-center justify-center bg-[#17233c] p-12 text-white lg:flex">
        <div className="max-w-lg">
          <img alt="School logo" className="mb-8 size-14 rounded-2xl bg-white p-1 object-contain" src="/school-logo.jpg" />
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-blue-200">School attendance</p>
          <h1 className="mt-4 text-4xl font-semibold leading-tight">A clearer view of every school day.</h1>
          <p className="mt-5 max-w-md text-sm leading-6 text-slate-300">Sign in with your school administrator or teacher account to manage classes and attendance.</p>
        </div>
      </section>
      <section className="flex items-center justify-center px-5 py-12">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-7 shadow-sm sm:p-9">
          <div className="mb-8 lg:hidden">
            <img alt="School logo" className="mb-4 size-11 rounded-xl bg-white p-1 object-contain" src="/school-logo.jpg" />
            <p className="text-sm text-slate-500">School attendance management</p>
          </div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-blue-600">Welcome back</p>
          <h2 className="mt-2 text-2xl font-semibold tracking-tight text-slate-800">Sign in to your account</h2>
          <p className="mt-2 text-sm text-slate-500">Use your Admin or Teacher credentials.</p>
          {(error || serverError) && <div className="mt-5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-700" role="alert">{error || serverError}</div>}
          <form className="mt-6 grid gap-4" onSubmit={submit}>
            <label className="grid gap-1.5 text-xs font-medium text-slate-700">
              Username
              <input autoComplete="username" autoFocus className="h-11 rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100" onChange={(event) => setUsername(event.target.value)} required value={username} />
            </label>
            <label className="grid gap-1.5 text-xs font-medium text-slate-700">
              Password
              <input autoComplete="current-password" className="h-11 rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100" onChange={(event) => setPassword(event.target.value)} required type="password" value={password} />
            </label>
            <Button className="mt-2 w-full" disabled={submitting}>{submitting ? 'Signing in…' : 'Sign in'}</Button>
          </form>
          <p className="mt-6 text-center text-xs text-slate-500">Student accounts are not supported.</p>
        </div>
      </section>
    </main>
  )
}

function AppShell({ user, onLogout, logoutError }) {
  const menu = useMemo(() => navigationByRole[user.role] || [], [user.role])
  const [currentPage, setCurrentPage] = useState(initialPage)
  const [menuOpen, setMenuOpen] = useState(false)
  const [refreshKey, setRefreshKey] = useState(0)
  const [toast, setToast] = useState(null)
  const [todayLabel] = useState(() => new Intl.DateTimeFormat().format(new Date()))
  const { data: settingsData } = useApiResource('/settings', {}, refreshKey)
  const schoolName = settingsData?.settings.school_name

  useEffect(() => {
    const allowed = new Set(menu.map((item) => item.key))
    function syncPage() {
      const requested = window.location.hash.slice(1)
      const page = allowed.has(requested) ? requested : 'dashboard'
      setCurrentPage(page)
      if (requested !== page) window.history.replaceState(null, '', '#dashboard')
    }
    syncPage()
    window.addEventListener('hashchange', syncPage)
    return () => window.removeEventListener('hashchange', syncPage)
  }, [menu])

  useEffect(() => {
    if (!toast) return undefined
    const timeout = window.setTimeout(() => setToast(null), 3500)
    return () => window.clearTimeout(timeout)
  }, [toast])

  const navigateTo = useCallback((page) => {
    if (!menu.some((item) => item.key === page)) return
    setCurrentPage(page)
    setMenuOpen(false)
    if (window.location.hash !== `#${page}`) window.location.hash = page
  }, [menu])

  const pageContent = useMemo(() => {
    const pageProps = {
      user,
      refreshKey,
      onRefresh: () => setRefreshKey((value) => value + 1),
      notify: (message, type = 'success') => setToast({ message, type }),
    }
    switch (currentPage) {
      case 'classes':
      case 'my-classes':
        return <ClassesPage {...pageProps} />
      case 'students':
        return <StudentsPage {...pageProps} />
      case 'teachers':
        return <AccountsPage {...pageProps} filterRole="teacher" />
      case 'user-management':
        return <AccountsPage {...pageProps} />
      case 'attendance':
        return <div className="space-y-5"><MarkAttendancePage {...pageProps} /><AttendanceHistoryPage {...pageProps} /></div>
      case 'mark-attendance':
        return <MarkAttendancePage {...pageProps} />
      case 'attendance-history':
        return <AttendanceHistoryPage {...pageProps} />
      case 'reports':
        return <ReportsPage {...pageProps} />
      case 'settings':
        return <SettingsPage {...pageProps} />
      case 'profile':
        return <ProfilePage {...pageProps} />
      case 'dashboard':
      default:
        return <DashboardPage {...pageProps} onNavigate={navigateTo} />
    }
  }, [currentPage, navigateTo, refreshKey, user])

  return (
    <div className="min-h-screen bg-slate-50 text-slate-700">
      {menuOpen && <button aria-label="Close navigation" className="fixed inset-0 z-40 bg-slate-950/45 md:hidden" onClick={() => setMenuOpen(false)} />}
      <aside className={`fixed inset-y-0 left-0 z-50 flex w-[260px] flex-col bg-[#17233c] px-4 py-6 text-slate-300 transition-transform duration-200 md:w-64 md:translate-x-0 ${menuOpen ? 'translate-x-0' : '-translate-x-full'}`}>
        <a className="flex items-center gap-2.5 px-2 text-[21px] font-bold tracking-tight text-white" href="#dashboard" onClick={() => navigateTo('dashboard')}>
          <img alt="" className="size-9 rounded-xl bg-white p-0.5 object-contain" src="/school-logo.jpg" />
          <span>Attendify</span>
        </a>
        <div className="my-8 flex items-center gap-2.5 rounded-xl border border-slate-700 bg-slate-800/80 p-3">
          <img alt="" className="size-9 shrink-0 rounded-lg bg-white p-0.5 object-contain" src="/school-logo.jpg" />
          <span className="grid min-w-0 gap-0.5">
            <strong className="truncate text-xs font-semibold text-slate-100">{schoolName || 'School name not set'}</strong>
            <small className="text-[10px] capitalize text-slate-400">{user.role} workspace</small>
          </span>
        </div>
        <p className="mb-3 px-2 text-[10px] font-bold tracking-[0.12em] text-slate-500">MENU</p>
        <nav aria-label={`${user.role} navigation`} className="grid gap-1">
          {menu.map((item) => (
            <a
              aria-current={currentPage === item.key ? 'page' : undefined}
              className={`relative flex min-h-11 items-center gap-3 rounded-lg px-3 text-[13px] font-medium transition-colors ${currentPage === item.key ? 'bg-slate-700/80 text-white before:absolute before:-left-4 before:h-6 before:w-[3px] before:rounded-r before:bg-blue-300' : 'text-slate-400 hover:bg-slate-700/60 hover:text-white'}`}
              href={`#${item.key}`}
              key={item.key}
              onClick={() => navigateTo(item.key)}
            >
              <span aria-hidden="true" className="w-5 text-center text-base">{item.icon}</span>
              <span>{item.label}</span>
            </a>
          ))}
        </nav>
        <div className="mt-auto border-t border-slate-700 pt-4">
          <div className="mb-4 flex min-w-0 items-center gap-2.5">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-blue-100 text-[11px] font-bold text-blue-800">{initials(user.full_name)}</span>
            <span className="grid min-w-0 gap-0.5"><strong className="truncate text-xs font-semibold text-slate-100">{user.full_name}</strong><small className="text-[10px] capitalize text-slate-400">{user.role}</small></span>
          </div>
          <Button className="w-full justify-start text-slate-300" onClick={onLogout} variant="quiet">Sign out</Button>
        </div>
      </aside>

      <main className="min-h-screen md:ml-64">
        <header className="sticky top-0 z-30 flex h-[68px] items-center justify-between border-b border-slate-200/80 bg-white/95 px-4 backdrop-blur sm:px-7 lg:px-10">
          <div className="flex items-center gap-3">
            <button aria-label={menuOpen ? 'Close navigation' : 'Open navigation'} className="grid size-9 place-items-center rounded-lg border border-slate-200 text-slate-600 md:hidden" onClick={() => setMenuOpen(!menuOpen)} type="button">
              <span aria-hidden="true">{menuOpen ? '×' : '☰'}</span>
            </button>
            <div className="flex items-center gap-2 text-xs"><span className="text-slate-400">{schoolName || 'School'}</span><span className="text-slate-300">/</span><strong className="font-semibold text-slate-700">{menu.find((item) => item.key === currentPage)?.label || 'Dashboard'}</strong></div>
          </div>
          <span className="hidden text-[11px] text-slate-500 sm:block">{todayLabel}</span>
        </header>
        <div className="mx-auto max-w-[1440px] px-4 py-7 sm:px-7 lg:px-10">{pageContent}</div>
      </main>
      {toast && (
        <div className={`fixed bottom-5 right-5 z-[60] max-w-sm rounded-lg px-4 py-3 text-sm text-white shadow-lg ${toast.type === 'error' ? 'bg-rose-700' : 'bg-slate-800'}`} role="status">
          {toast.message}
        </div>
      )}
      {logoutError && <div className="fixed bottom-5 left-5 z-[60] max-w-sm rounded-lg bg-rose-700 px-4 py-3 text-sm text-white shadow-lg" role="alert">{logoutError}</div>}
    </div>
  )
}

function initials(name) {
  return name.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()
}

export default function App() {
  const { user, loading, error, login, logout } = useAuth()
  const [logoutError, setLogoutError] = useState('')

  if (loading) {
    return <div className="grid min-h-screen place-items-center bg-slate-50"><LoadingState label="Checking your session…" /></div>
  }

  if (!user) {
    return <LoginPage onLogin={login} error={logoutError || error} />
  }

  async function signOut() {
    setLogoutError('')
    try {
      await logout()
    } catch (requestError) {
      setLogoutError(requestError.message)
    }
  }

  return <AppShell key={user.id} logoutError={logoutError} user={user} onLogout={signOut} />
}
