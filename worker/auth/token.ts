export const SESSION_TTL_DAYS = 180
export const SESSION_RENEW_THRESHOLD_DAYS = 150
const MS_PER_DAY = 86_400_000

export function generateSessionToken(): string {
  const bytes = new Uint8Array(32)
  crypto.getRandomValues(bytes)
  let binary = ''
  for (const byte of bytes) {
    binary += String.fromCharCode(byte)
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export async function sha256Hex(input: string): Promise<string> {
  const encoded = new TextEncoder().encode(input)
  const digest = await crypto.subtle.digest('SHA-256', encoded)
  const view = new Uint8Array(digest)
  let hex = ''
  for (const b of view) {
    hex += b.toString(16).padStart(2, '0')
  }
  return hex
}

export function sessionExpiryIso(fromMs = Date.now()): string {
  return new Date(fromMs + SESSION_TTL_DAYS * MS_PER_DAY).toISOString()
}

export function shouldRenewSession(expiresAtIso: string, nowMs = Date.now()): boolean {
  const expiresMs = Date.parse(expiresAtIso)
  if (Number.isNaN(expiresMs)) {
    return true
  }
  return expiresMs - nowMs < SESSION_RENEW_THRESHOLD_DAYS * MS_PER_DAY
}
