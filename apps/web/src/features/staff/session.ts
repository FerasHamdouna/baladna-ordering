import { ApiError, StaffLoginResponse, type StaffMe } from '@baladna/shared'
import { useMemo, useSyncExternalStore } from 'react'
import { API_URL, ApiRequestError, NETWORK_ERROR_AR } from '@/lib/api'

/**
 * Staff session on this device. The API sets an httpOnly cookie too, but the web app and the API
 * live on different origins, so the token is kept here and sent as `Authorization: Bearer` (which
 * also skips the API's cookie CSRF check) and as the Socket.IO handshake `auth.token`.
 *
 * `mode: 'mock'` is the demo session: no API at all, the cashier board runs on generated orders.
 */
export type StaffSession = {
  mode: 'api' | 'mock'
  token: string
  staff: StaffMe
  expiresAt: string
}

const KEY = 'baladna.staff.session'

export function readSession(): StaffSession | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const s = JSON.parse(raw) as StaffSession
    if (!s?.token || !s.staff || Date.parse(s.expiresAt) <= Date.now()) {
      localStorage.removeItem(KEY)
      return null
    }
    return s
  } catch {
    return null
  }
}

const noopSubscribe = () => () => {}
/** The stored session string, or null when there is none or it has expired. */
const readRaw = () => {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const v = JSON.parse(raw) as StaffSession
    return v?.token && Date.parse(v.expiresAt) > Date.now() ? raw : null
  } catch {
    return null
  }
}

/** This device's staff session: undefined on the server / first paint, then the session or null. */
export function useStaffSession(): StaffSession | null | undefined {
  const raw = useSyncExternalStore(noopSubscribe, readRaw, () => undefined)
  return useMemo(() => {
    if (raw === undefined) return undefined
    if (!raw) return null
    try {
      return JSON.parse(raw) as StaffSession
    } catch {
      return null
    }
  }, [raw])
}

/**
 * Where a staff member lands after the PIN: kitchen → kitchen, cashier → cashier board, owner →
 * settings. `next` (the page that sent them to log in) is kept only when their role may open it,
 * so a cashier logging in on a phone the owner used never lands on the owner's settings.
 */
export function homeFor(role: StaffMe['role'], next?: string): string {
  if (role === 'kitchen') return '/staff/kitchen'
  if (role === 'cashier') return next?.startsWith('/staff/cashier') ? next : '/staff/cashier'
  return next ?? '/staff/admin'
}

export function saveSession(s: StaffSession) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s))
  } catch {
    // Private mode / storage full: the session lives until the tab closes.
  }
}

export function clearSession() {
  try {
    localStorage.removeItem(KEY)
  } catch {
    // ignore
  }
}

const SERVER_ERROR_AR = 'صار خلل بالسيرفر. جرّب كمان شوي.'

type Schema<T> = { parse: (data: unknown) => T }

/** Authenticated request to the staff API. 401 → `ApiRequestError` with code `staff_auth_required`. */
export async function staffRequest<T>(
  path: string,
  schema: Schema<T>,
  opts: { token: string; method?: 'GET' | 'POST'; body?: unknown; keepalive?: boolean },
): Promise<T> {
  let res: Response
  // FormData (file uploads) goes as multipart; the browser sets its own Content-Type boundary.
  const form = opts.body instanceof FormData ? opts.body : null
  try {
    res = await fetch(`${API_URL}${path}`, {
      method: opts.method ?? 'GET',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${opts.token}`,
        ...(opts.body !== undefined && !form ? { 'Content-Type': 'application/json' } : {}),
      },
      body: form ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
      cache: 'no-store',
      keepalive: opts.keepalive,
      signal: opts.keepalive ? undefined : AbortSignal.timeout(20_000),
    })
  } catch {
    throw new ApiRequestError(0, 'network', NETWORK_ERROR_AR)
  }
  let body: unknown = null
  try {
    body = await res.json()
  } catch {
    // empty body
  }
  if (!res.ok) {
    const e = ApiError.safeParse(body)
    if (e.success) throw new ApiRequestError(res.status, e.data.error, e.data.message, e.data.details)
    throw new ApiRequestError(res.status, res.status === 401 ? 'staff_auth_required' : 'http_error', SERVER_ERROR_AR)
  }
  try {
    return schema.parse(body)
  } catch {
    throw new ApiRequestError(res.status, 'bad_response', SERVER_ERROR_AR)
  }
}

export async function loginWithPin(pin: string): Promise<StaffSession> {
  let res: Response
  try {
    res = await fetch(`${API_URL}/staff/login`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin }),
      cache: 'no-store',
      signal: AbortSignal.timeout(20_000),
    })
  } catch {
    throw new ApiRequestError(0, 'network', NETWORK_ERROR_AR)
  }
  let body: unknown = null
  try {
    body = await res.json()
  } catch {
    // empty body
  }
  if (!res.ok) {
    const e = ApiError.safeParse(body)
    if (e.success) throw new ApiRequestError(res.status, e.data.error, e.data.message, e.data.details)
    throw new ApiRequestError(res.status, 'http_error', SERVER_ERROR_AR)
  }
  const data = StaffLoginResponse.parse(body)
  return { mode: 'api', token: data.token, staff: data.staff, expiresAt: data.expiresAt }
}

/** Demo login: any 4–6 digit PIN, no API involved. */
export function mockSession(): StaffSession {
  return {
    mode: 'mock',
    token: 'demo',
    staff: { id: 'demo', name: 'كاشير تجريبي', role: 'cashier' },
    expiresAt: new Date(Date.now() + 12 * 3600_000).toISOString(),
  }
}

export async function logout(s: StaffSession) {
  clearSession()
  if (s.mode !== 'api') return
  try {
    await fetch(`${API_URL}/staff/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${s.token}` },
      cache: 'no-store',
      keepalive: true,
    })
  } catch {
    // Offline: the token is gone from this device anyway.
  }
}
