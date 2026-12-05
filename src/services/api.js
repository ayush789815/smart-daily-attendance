function normalizeApiBaseUrl(value) {
  if (typeof value !== 'string') return ''
  const url = value.trim()
  return url && !url.includes('${') ? url.replace(/\/+$/, '') : ''
}

const API_BASE_URL =
  normalizeApiBaseUrl(window.__APP_CONFIG__?.apiBaseUrl) ||
  normalizeApiBaseUrl(import.meta.env.VITE_API_BASE_URL) ||
  (import.meta.env.DEV ? 'https://smart-daily-attendance-production.up.railway.app/api' : '')

function apiUrl(path) {
  if (!API_BASE_URL) {
    throw new Error('API URL is not configured. Set API_BASE_URL to the backend URL ending in /api.')
  }
  return `${API_BASE_URL}${path}`
}

async function getCsrfToken() {
  let response
  const url = apiUrl('/auth/csrf')
  try {
    response = await fetch(url, {
      credentials: 'include',
    })
  } catch {
    throw new Error('Cannot reach the server. Check that the Flask API is running.')
  }
  const payload = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw new Error(payload.error || 'Could not initialize a secure session')
  }
  return payload.csrf_token
}

async function request(path, options = {}) {
  const method = options.method || 'GET'
  const headers = new Headers(options.headers || {})

  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
    headers.set('X-CSRF-Token', await getCsrfToken())
  }
  if (options.body !== undefined) {
    headers.set('Content-Type', 'application/json')
  }

  let response
  const url = apiUrl(path)
  try {
    response = await fetch(url, {
      ...options,
      method,
      headers,
      credentials: 'include',
    })
  } catch {
    throw new Error('Cannot reach the server. Check that the Flask API is running.')
  }

  if (response.status === 204) {
    return null
  }

  const payload = await response.json().catch(() => ({}))
  if (!response.ok) {
    if (response.status === 401 && !path.endsWith('/auth/login')) {
      window.dispatchEvent(new Event('attendance-session-expired'))
    }
    const error = new Error(payload.error || 'The request could not be completed')
    error.status = response.status
    throw error
  }
  return payload
}

function queryString(params = {}) {
  const query = new URLSearchParams()
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      query.set(key, String(value))
    }
  })
  const encoded = query.toString()
  return encoded ? `?${encoded}` : ''
}

export const api = {
  get: (path, params) => request(`${path}${queryString(params)}`),
  post: (path, body) => request(path, { method: 'POST', body: JSON.stringify(body) }),
  put: (path, body) => request(path, { method: 'PUT', body: JSON.stringify(body) }),
  patch: (path, body) => request(path, { method: 'PATCH', body: JSON.stringify(body) }),
  delete: (path) => request(path, { method: 'DELETE' }),
}

export { API_BASE_URL }
