const textEncoder = new TextEncoder()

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

async function importVapidPrivateKey(
  publicKeyB64Url: string,
  privateKeyRawOrPem: string,
): Promise<CryptoKey> {
  if (privateKeyRawOrPem.includes('BEGIN PRIVATE KEY')) {
    const pemBody = privateKeyRawOrPem
      .replace(/-----BEGIN PRIVATE KEY-----/g, '')
      .replace(/-----END PRIVATE KEY-----/g, '')
      .replace(/\s+/g, '')
    const derStr = atob(pemBody)
    const der = new Uint8Array(derStr.length)
    for (let i = 0; i < derStr.length; i++) der[i] = derStr.charCodeAt(i)
    return crypto.subtle.importKey('pkcs8', der, { name: 'ECDSA', namedCurve: 'P-256' }, false, [
      'sign',
    ])
  }

  // Raw base64url VAPID keypair (65-byte uncompressed public key 0x04||X||Y, 32-byte private d)
  const pubBytes = fromBase64Url(publicKeyB64Url.trim())
  if (pubBytes.length !== 65 || pubBytes[0] !== 0x04) {
    throw new Error('Invalid VAPID public key format')
  }
  const x = toBase64Url(pubBytes.slice(1, 33))
  const y = toBase64Url(pubBytes.slice(33, 65))
  const d = privateKeyRawOrPem.trim().replace(/=+$/g, '')

  return crypto.subtle.importKey(
    'jwk',
    { kty: 'EC', crv: 'P-256', x, y, d, ext: true },
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  )
}

export async function createVapidAuthHeader(
  endpoint: string,
  publicKey: string,
  privateKey: string,
  subject = 'mailto:hello@tazkiyah.app',
): Promise<string> {
  const origin = new URL(endpoint).origin
  const exp = Math.floor(Date.now() / 1000) + 12 * 3600

  const headerPart = toBase64Url(textEncoder.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })))
  const payloadPart = toBase64Url(
    textEncoder.encode(JSON.stringify({ aud: origin, exp, sub: subject })),
  )
  const unsigned = `${headerPart}.${payloadPart}`

  const cryptoKey = await importVapidPrivateKey(publicKey, privateKey)
  const sigBuffer = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    cryptoKey,
    textEncoder.encode(unsigned),
  )
  const sigPart = toBase64Url(new Uint8Array(sigBuffer))
  return `vapid t=${unsigned}.${sigPart}, k=${publicKey.trim()}`
}

/**
 * Sends a payload-less Web Push request authenticated with VAPID (RFC 8292).
 */
export async function sendPayloadlessPush(
  endpoint: string,
  publicKey: string,
  privateKey: string,
): Promise<{ ok: boolean; status: number; gone: boolean }> {
  const authorization = await createVapidAuthHeader(endpoint, publicKey, privateKey)
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: authorization,
      TTL: '3600',
      'Content-Length': '0',
    },
  })
  return {
    ok: res.ok,
    status: res.status,
    gone: res.status === 404 || res.status === 410,
  }
}
