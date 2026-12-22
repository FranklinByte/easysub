// 接口客户端：自动带上登录令牌，access token 过期时用 refresh token 换新再重试一次。
// 登录、注册这类接口的 401 是业务结果（密码错、需要两步验证码），原样交给页面处理。

const ACCESS = 'access_token'
const REFRESH = 'refresh_token'
const AUTH_FLOW = /\/api\/auth\/(login|register|refresh|forgot|reset|verify|resend)/

export class ApiError extends Error {
  status: number
  code?: string
  detail: unknown
  headers?: Headers
  constructor(status: number, message: string, detail: unknown, code?: string, headers?: Headers) {
    super(message)
    this.status = status
    this.detail = detail
    this.code = code
    this.headers = headers
  }
  /** 登录时账号开了两步验证、需要再输验证码 */
  get needsOtp() {
    return this.status === 401 && (this.headers?.get('X-2FA-Required') === '1' || this.code === 'OTP_REQUIRED')
  }
}

export const tokens = {
  get access() { return localStorage.getItem(ACCESS) },
  get refresh() { return localStorage.getItem(REFRESH) },
  set(access: string, refresh: string) {
    localStorage.setItem(ACCESS, access)
    localStorage.setItem(REFRESH, refresh)
  },
  clear() {
    localStorage.removeItem(ACCESS)
    localStorage.removeItem(REFRESH)
  },
}

/** 把 FastAPI 的各种错误格式整理成一句人能看懂的话 */
export function errorMessage(detail: unknown, fallback = '请求失败'): string {
  if (!detail) return fallback
  if (typeof detail === 'string') return detail
  if (Array.isArray(detail)) {
    const first = detail[0] as { msg?: string; loc?: unknown[] } | undefined
    if (first?.msg) {
      const field = Array.isArray(first.loc) ? first.loc.filter((x) => x !== 'body').join('.') : ''
      return field ? `${field}：${first.msg}` : first.msg
    }
    return fallback
  }
  if (typeof detail === 'object') {
    const d = detail as { message?: string; detail?: unknown }
    if (d.message) return d.message
    if (d.detail) return errorMessage(d.detail, fallback)
  }
  return fallback
}

type Refreshed = 'ok' | 'expired' | 'unavailable'
let refreshing: Promise<Refreshed> | null = null

/** 换新令牌。expired = 服务器明确说登录失效；unavailable = 断网、502、限流，登录还在，稍后再试 */
async function refreshTokens(): Promise<Refreshed> {
  const rt = tokens.refresh
  if (!rt) return 'expired'
  if (!refreshing) {
    refreshing = fetch('/api/auth/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: rt }),
    })
      .then(async (r): Promise<Refreshed> => {
        if (!r.ok) return r.status === 401 || r.status === 403 || r.status === 422 ? 'expired' : 'unavailable'
        const data = await r.json()
        tokens.set(data.access_token, data.refresh_token)
        return 'ok'
      })
      .catch((): Refreshed => 'unavailable')
      .finally(() => { setTimeout(() => { refreshing = null }, 0) })
  }
  return refreshing
}

export type Query = Record<string, string | number | boolean | null | undefined>

export interface RequestOptions {
  method?: string
  query?: Query
  body?: unknown
  /** 以 application/x-www-form-urlencoded 发送（登录接口用） */
  form?: Record<string, string>
  formData?: FormData
  /** 返回原始 Response（下载文件用） */
  raw?: boolean
  signal?: AbortSignal
}

function buildUrl(path: string, query?: Query) {
  if (!query) return path
  const qs = new URLSearchParams()
  for (const [k, v] of Object.entries(query)) {
    if (v !== undefined && v !== null && v !== '') qs.append(k, String(v))
  }
  const s = qs.toString()
  return s ? `${path}${path.includes('?') ? '&' : '?'}${s}` : path
}

async function send(path: string, opts: RequestOptions, retried = false): Promise<Response> {
  const headers: Record<string, string> = { Accept: 'application/json' }
  const at = tokens.access
  if (at) headers.Authorization = `Bearer ${at}`
  let body: BodyInit | undefined
  if (opts.formData) body = opts.formData
  else if (opts.form) {
    headers['Content-Type'] = 'application/x-www-form-urlencoded'
    body = new URLSearchParams(opts.form).toString()
  } else if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json'
    body = JSON.stringify(opts.body)
  }
  const res = await fetch(buildUrl(path, opts.query), {
    method: opts.method || (body ? 'POST' : 'GET'),
    headers,
    body,
    signal: opts.signal,
  })
  if (res.status === 401 && !retried && !AUTH_FLOW.test(path)) {
    const state = await refreshTokens()
    if (state === 'ok') return send(path, opts, true)
    if (state === 'unavailable') throw new ApiError(503, '服务器暂时连不上，稍后再试', null)
    tokens.clear()
    if (!location.pathname.startsWith('/login')) {
      location.assign(`/login?next=${encodeURIComponent(location.pathname + location.search)}`)
    }
  }
  return res
}

export async function request<T = unknown>(path: string, opts: RequestOptions = {}): Promise<T> {
  const res = await send(path, opts)
  if (opts.raw) {
    if (!res.ok) throw new ApiError(res.status, `下载失败（${res.status}）`, null)
    return res as unknown as T
  }
  const text = await res.text()
  let data: unknown = null
  if (text) {
    try { data = JSON.parse(text) } catch { data = text }
  }
  if (!res.ok) {
    const detail = (data as { detail?: unknown } | null)?.detail ?? data
    const code = typeof detail === 'object' && detail ? (detail as { code?: string }).code : undefined
    throw new ApiError(res.status, errorMessage(detail, `请求失败（${res.status}）`), detail, code, res.headers)
  }
  return data as T
}

export const api = {
  get: <T>(path: string, query?: Query) => request<T>(path, { query }),
  post: <T>(path: string, body?: unknown) => request<T>(path, { method: 'POST', body: body ?? {} }),
  put: <T>(path: string, body?: unknown) => request<T>(path, { method: 'PUT', body: body ?? {} }),
  patch: <T>(path: string, body?: unknown) => request<T>(path, { method: 'PATCH', body: body ?? {} }),
  /** 部分删除接口需要请求体（例如删订阅要带 { password }） */
  del: <T>(path: string, body?: unknown) => request<T>(path, { method: 'DELETE', body }),
}

/** 带登录令牌下载文件（CSV、备份等） */
export async function download(path: string, fallbackName: string, query?: Query) {
  const res = await request<Response>(path, { raw: true, query })
  const blob = await res.blob()
  const cd = res.headers.get('Content-Disposition') || ''
  const m = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(cd)
  const name = m ? decodeURIComponent(m[1]) : fallbackName
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
