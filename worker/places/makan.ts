// Nearby places from Makan, Isnaad's places data (Worker `makan-api`), over the MAKAN_API
// service binding. Searches send only rounded coordinates, never a user id. Reports go to Makan's
// reviewers under a one-way hash of the user, so Makan can spot repeat reporters but not who they are.
import type {
  HalalLevel,
  NearbyPlace,
  NearbyPlaceKind,
  PlaceReportIssue,
  PlaceReportRequest,
} from '@shared/types'
import type { WorkerBindings } from '../env'

const RADIUS_M = 6_000
const LIMIT = 6
const TIMEOUT_MS = 5_000
// A service binding ignores the host; it only has to be a valid URL.
const ORIGIN = 'https://makan-api.internal'
const VERIFIED = new Set(['team-verified', 'certificate-checked'])

/** The fields of Makan's PlaceSummary read here (Makan's apps/api/openapi.json). */
interface MakanPlaceSummary {
  id: string
  name: string
  lat: number
  lon: number
  area: { name: string } | null
  verification: string
  halal_level: HalalLevel | null
  distance_m?: number
}

export function makanConfigured(env: WorkerBindings): boolean {
  return Boolean(env.MAKAN_API && env.MAKAN_API_KEY)
}

function fromMakan(p: MakanPlaceSummary): NearbyPlace {
  return {
    name: p.name,
    lat: p.lat,
    lon: p.lon,
    address: p.area?.name,
    distanceKm: (p.distance_m ?? 0) / 1000,
    source: 'makan',
    verified: VERIFIED.has(p.verification),
    makanId: p.id,
    ...(p.halal_level ? { halalLevel: p.halal_level } : {}),
  }
}

/** Throws on any failure, timeouts included; the caller picks a fallback. */
export async function searchMakan(
  env: WorkerBindings,
  kind: NearbyPlaceKind,
  lat: number,
  lon: number,
): Promise<NearbyPlace[]> {
  if (!env.MAKAN_API || !env.MAKAN_API_KEY) throw new Error('makan_not_configured')
  const q = new URLSearchParams({
    lat: lat.toFixed(3),
    lon: lon.toFixed(3),
    radius_m: String(RADIUS_M),
    limit: String(LIMIT),
    category: kind === 'mosque' ? 'masjids' : 'food',
  })
  const res = await env.MAKAN_API.fetch(
    new Request(`${ORIGIN}/v1/places/nearby?${q}`, {
      headers: { authorization: `Bearer ${env.MAKAN_API_KEY}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }),
  )
  if (!res.ok) throw new Error(`makan_${res.status}`)
  const body = (await res.json()) as { data: MakanPlaceSummary[] }
  return body.data.map(fromMakan)
}

/** Makan's report body: `issues` plus, for a closed place, a status reason. */
const REPORT_ISSUES: Record<PlaceReportIssue, { issues: string[]; status_reason?: string }> = {
  halal: { issues: ['halal'] },
  closed: { issues: ['status'], status_reason: 'closed' },
  location: { issues: ['location'] },
  other: { issues: ['other'] },
}

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** Sends a report to Makan's review queue. A repeat of the same report counts once. */
export async function reportMakanPlace(
  env: WorkerBindings,
  userId: number,
  report: PlaceReportRequest,
): Promise<void> {
  if (!env.MAKAN_API || !env.MAKAN_API_KEY) throw new Error('makan_not_configured')
  const actor = `tazkiyah-web:${(await sha256Hex(`the-tazkiyah:${userId}`)).slice(0, 32)}`
  const idempotencyKey = (await sha256Hex(`${actor}:${report.placeId}:${report.issue}`)).slice(
    0,
    40,
  )
  const res = await env.MAKAN_API.fetch(
    new Request(`${ORIGIN}/v1/reports`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${env.MAKAN_API_KEY}`,
        'content-type': 'application/json',
        'x-makan-actor': actor,
        'idempotency-key': idempotencyKey,
      },
      body: JSON.stringify({
        place: report.placeId,
        ...REPORT_ISSUES[report.issue],
        details: report.details?.trim() || null,
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }),
  )
  // 409: this user already reported this issue with other words; the first report stands.
  if (!res.ok && res.status !== 409) throw new Error(`makan_report_${res.status}`)
}
