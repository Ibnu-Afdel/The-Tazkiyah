const textEncoder = new TextEncoder()
const textDecoder = new TextDecoder()

export interface QuranOAuthEndpoints {
  authorize: string
  token: string
  revoke: string
  userApiBase: string
}

export function getQuranOAuthEndpoints(qfEnv: string): QuranOAuthEndpoints {
  if (qfEnv === 'production') {
    return {
      authorize: 'https://oauth2.quran.com/oauth2/auth',
      token: 'https://oauth2.quran.foundation/oauth2/token',
      revoke: 'https://oauth2.quran.foundation/oauth2/revoke',
      userApiBase: 'https://apis.quran.foundation/auth',
    }
  }
  return {
    authorize: 'https://prelive-oauth2.quran.com/oauth2/auth',
    token: 'https://prelive-oauth2.quran.foundation/oauth2/token',
    revoke: 'https://prelive-oauth2.quran.foundation/oauth2/revoke',
    userApiBase: 'https://apis-prelive.quran.foundation/auth',
  }
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]!)
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

function fromBase64Url(str: string): Uint8Array {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4)
  const binary = atob(padded)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes
}

export function randomTokenUrlSafe(byteLen = 24): string {
  const bytes = new Uint8Array(byteLen)
  crypto.getRandomValues(bytes)
  return toBase64Url(bytes)
}

export async function pkceChallengeS256(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', textEncoder.encode(verifier))
  return toBase64Url(new Uint8Array(digest))
}

async function deriveTokenSealKey(secret: string): Promise<CryptoKey> {
  const baseKey = await crypto.subtle.importKey('raw', textEncoder.encode(secret), 'HKDF', false, [
    'deriveKey',
  ])
  return crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: textEncoder.encode('tazkiyah-quran-id-v1'),
      info: textEncoder.encode('aes-gcm-token-seal'),
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

export async function sealToken(secret: string, plaintext: string): Promise<string> {
  const key = await deriveTokenSealKey(secret)
  const iv = new Uint8Array(12)
  crypto.getRandomValues(iv)
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    textEncoder.encode(plaintext),
  )
  return `${toBase64Url(iv)}:${toBase64Url(new Uint8Array(encrypted))}`
}

export async function openToken(secret: string, sealed: string): Promise<string> {
  const [ivPart, cipherPart] = sealed.split(':')
  if (!ivPart || !cipherPart) {
    throw new Error('Malformed sealed token')
  }
  const key = await deriveTokenSealKey(secret)
  const iv = new Uint8Array(fromBase64Url(ivPart))
  const cipher = new Uint8Array(fromBase64Url(cipherPart))
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, cipher)
  return textDecoder.decode(plain)
}

export function decodeJwtPayload(jwt: string): { sub?: string; name?: string } | null {
  const parts = jwt.split('.')
  if (parts.length < 2 || !parts[1]) return null
  try {
    const jsonStr = textDecoder.decode(fromBase64Url(parts[1]))
    return JSON.parse(jsonStr) as { sub?: string; name?: string }
  } catch {
    return null
  }
}
