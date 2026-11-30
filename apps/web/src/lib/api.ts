import {
  OrderRating,
  OrderRatingResponse,
  type RatingInput,
  ApiError,
  CreateOrderResponse,
  type FindTableInput,
  FindTableResponse,
  MenuResponse,
  OrderPublic,
  PaymentSettings,
  type ArrivedInput,
  type CreateOrderInput,
} from '@baladna/shared'

/**
 * Typed client for `apps/api`. Every response is validated with the shared zod schema, and every
 * failure becomes an `ApiRequestError` whose `message` is Arabic and safe to show to the customer.
 */
// Without NEXT_PUBLIC_API_URL (local dev), a phone on the Wi-Fi must reach the API on the same host it
// loaded the site from, not its own localhost.
const DEV_API_URL = typeof window === 'undefined' ? 'http://localhost:4000' : `http://${window.location.hostname}:4000`
export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? DEV_API_URL).replace(/\/+$/, '')

const TIMEOUT_MS = 20_000

export const NETWORK_ERROR_AR = 'الإنترنت ضعيف وما قدرنا نوصل للمطعم. تأكد من الاتصال وجرّب كمان مرة.'
const SERVER_ERROR_AR = 'صار خلل عندنا. جرّب كمان شوي، أو اتصل بالمطعم.'

export class ApiRequestError extends Error {
  /** HTTP status; 0 when the request never reached the server (offline, timeout). */
  readonly status: number
  /** Machine code from the API (`invalid_table`, `item_unavailable`…), or `network` / `bad_response`. */
  readonly code: string
  readonly details: unknown

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message)
    this.name = 'ApiRequestError'
    this.status = status
    this.code = code
    this.details = details
  }

  /** Worth retrying automatically: never reached the server, or a 5xx. */
  get retryable() {
    return this.status === 0 || this.status >= 500
  }
}

function errorFromBody(status: number, body: unknown): ApiRequestError {
  const parsed = ApiError.safeParse(body)
  if (parsed.success) return new ApiRequestError(status, parsed.data.error, parsed.data.message, parsed.data.details)
  if (status === 404) return new ApiRequestError(status, 'not_found', 'ما لقينا هالطلب.')
  if (status === 429) return new ApiRequestError(status, 'rate_limited', 'طلبات كثير ورا بعض. استنى دقيقة وجرّب.')
  return new ApiRequestError(status, 'http_error', SERVER_ERROR_AR)
}

type Schema<T> = { parse: (data: unknown) => T }

async function request<T>(path: string, schema: Schema<T>, init: RequestInit = {}): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${API_URL}${path}`, {
      ...init,
      headers: { Accept: 'application/json', ...init.headers },
      signal: init.signal ?? AbortSignal.timeout(TIMEOUT_MS),
      cache: 'no-store',
    })
  } catch {
    throw new ApiRequestError(0, 'network', NETWORK_ERROR_AR)
  }
  let body: unknown = null
  try {
    body = await res.json()
  } catch {
    // Empty or non-JSON body; handled below.
  }
  if (!res.ok) throw errorFromBody(res.status, body)
  try {
    return schema.parse(body)
  } catch {
    throw new ApiRequestError(res.status, 'bad_response', SERVER_ERROR_AR)
  }
}

const json = (body: unknown): RequestInit => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
})

const tokenHeader = (token: string) => ({ 'x-order-token': token })

export type UploadReceiptInput = {
  code: string
  token: string
  file: Blob
  fileName: string
  paymentSender?: string
  /** Last 4 digits of the transfer, when the customer typed them. */
  paymentRef?: string
  /** 0..1 while the bytes go up. */
  onProgress?: (fraction: number) => void
  signal?: AbortSignal
}

/**
 * A random id this browser keeps, sent with new orders: the API caps unpaid orders per device and
 * lets the cashier block a device that sends fake ones. Not personal data, not a login.
 */
function deviceId(): string {
  const KEY = 'baladna.device.v1'
  try {
    let id = localStorage.getItem(KEY)
    if (!id || !/^[A-Za-z0-9_-]{8,64}$/.test(id)) {
      // getRandomValues works on plain http too (randomUUID needs https).
      id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('')
      localStorage.setItem(KEY, id)
    }
    return id
  } catch {
    return ''
  }
}

export const api = {
  getMenu: () => request('/menu', MenuResponse),

  getPaymentSettings: () => request('/settings/payment', PaymentSettings),

  createOrder: (input: CreateOrderInput) =>
    request('/orders', CreateOrderResponse, {
      ...json(input),
      headers: { 'Content-Type': 'application/json', 'x-device-id': deviceId() },
    }),

  /** Table number + the code printed under its QR → the table's token (as if scanned). */
  findTable: (input: FindTableInput) => request('/tables/find', FindTableResponse, json(input)),

  getOrder: (code: string, token?: string) =>
    request(`/orders/${encodeURIComponent(code)}${token ? `?token=${encodeURIComponent(token)}` : ''}`, OrderPublic),

  markArrived: (code: string, token: string, input: ArrivedInput = {}) =>
    request(`/orders/${encodeURIComponent(code)}/arrived`, OrderPublic, {
      ...json(input),
      headers: { 'Content-Type': 'application/json', ...tokenHeader(token) },
    }),

  /** Paid without a photo: sender name (required) and optionally the transfer's last digits. */
  submitPaymentDetails: (code: string, token: string, input: { paymentSender: string; paymentRef?: string }) => {
    const form = new FormData()
    form.append('paymentSender', input.paymentSender)
    if (input.paymentRef) form.append('paymentRef', input.paymentRef)
    return request(`/orders/${encodeURIComponent(code)}/receipt`, OrderPublic, {
      method: 'POST',
      headers: tokenHeader(token),
      body: form,
    })
  },

  /** Dine-in only: pay after eating; the cashier accepts the order and takes the money later. */
  getRating: (code: string, token: string) =>
    request(`/orders/${encodeURIComponent(code)}/rating`, OrderRatingResponse, { headers: tokenHeader(token) }),

  rateOrder: (code: string, token: string, input: RatingInput) =>
    request(`/orders/${encodeURIComponent(code)}/rating`, OrderRating, {
      ...json(input),
      headers: { 'Content-Type': 'application/json', ...tokenHeader(token) },
    }),

  choosePayLater: (code: string, token: string) =>
    request(`/orders/${encodeURIComponent(code)}/pay-later`, OrderPublic, {
      method: 'POST',
      headers: tokenHeader(token),
    }),

  /** Multipart upload through XHR so the page can show real upload progress on a slow line. */
  uploadReceipt({ code, token, file, fileName, paymentSender, paymentRef, onProgress, signal }: UploadReceiptInput) {
    return new Promise<OrderPublic>((resolve, reject) => {
      const form = new FormData()
      if (paymentSender) form.append('paymentSender', paymentSender)
      if (paymentRef) form.append('paymentRef', paymentRef)
      form.append('receipt', file, fileName)

      const xhr = new XMLHttpRequest()
      xhr.open('POST', `${API_URL}/orders/${encodeURIComponent(code)}/receipt`)
      xhr.setRequestHeader('x-order-token', token)
      xhr.setRequestHeader('Accept', 'application/json')
      xhr.timeout = 120_000
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable) onProgress?.(e.loaded / e.total)
      }
      const fail = () => reject(new ApiRequestError(0, 'network', NETWORK_ERROR_AR))
      xhr.onerror = fail
      xhr.ontimeout = fail
      xhr.onabort = () => reject(new ApiRequestError(0, 'aborted', 'وقّفنا الرفع.'))
      xhr.onload = () => {
        let body: unknown = null
        try {
          body = JSON.parse(xhr.responseText)
        } catch {
          // handled below
        }
        if (xhr.status < 200 || xhr.status >= 300) return reject(errorFromBody(xhr.status, body))
        const parsed = OrderPublic.safeParse(body)
        if (!parsed.success) return reject(new ApiRequestError(xhr.status, 'bad_response', SERVER_ERROR_AR))
        resolve(parsed.data)
      }
      signal?.addEventListener('abort', () => xhr.abort(), { once: true })
      xhr.send(form)
    })
  },
}
