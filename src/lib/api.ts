import type { ApiErrorBody } from '@shared/types'
import { i18n } from '@/i18n'

const TOKEN_KEY = 'tazkiyah_token'

export class ApiClientError extends Error {
  readonly status: number
  readonly code: string

  constructor(status: number, code: string, message: string) {
    super(message)
    this.name = 'ApiClientError'
    this.status = status
    this.code = code
  }
}

let onUnauthorized: (() => void) | null = null

export function setUnauthorizedHandler(handler: () => void): void {
  onUnauthorized = handler
}

export function getStoredToken(): string | null {
  if (typeof localStorage === 'undefined') return null
  return localStorage.getItem(TOKEN_KEY)
}

export function setStoredToken(token: string | null): void {
  if (typeof localStorage === 'undefined') return
  if (token) {
    localStorage.setItem(TOKEN_KEY, token)
  } else {
    localStorage.removeItem(TOKEN_KEY)
  }
}

export function translateErrorCode(code: string): string {
  const key = `errors.${code}`
  if (i18n.global.te(key)) {
    return i18n.global.t(key)
  }
  return i18n.global.t('errors.generic')
}

/** A request body, sent as JSON. Pass the object itself: a string here would be encoded twice. */
export type ApiBody = object

export async function apiRequest<T>(
  path: string,
  options: {
    method?: string
    body?: ApiBody
    auth?: boolean
  } = {},
): Promise<T> {
  const method = options.method ?? 'GET'
  const headers: Record<string, string> = {}

  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json'
  }

  const useAuth = options.auth !== false
  if (useAuth) {
    const token = getStoredToken()
    if (token) {
      headers.Authorization = `Bearer ${token}`
    }
  }

  let response: Response
  try {
    response = await fetch(`/api/v1${path}`, {
      method,
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    })
  } catch {
    throw new ApiClientError(0, 'offline', translateErrorCode('offline'))
  }

  if (response.status === 204) {
    return undefined as T
  }

  let data: unknown = null
  try {
    data = await response.json()
  } catch {
    data = null
  }

  if (!response.ok) {
    const errBody = data as Partial<ApiErrorBody> | null
    const code = errBody?.error?.code ?? 'generic'
    if (response.status === 401 && useAuth) {
      setStoredToken(null)
      onUnauthorized?.()
    }
    throw new ApiClientError(response.status, code, translateErrorCode(code))
  }

  return data as T
}
