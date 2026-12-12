// Nearby places from Makan, Isnaad's places data (Worker `makan-api`), over the MAKAN_API
// service binding. Searches send only rounded coordinates, never a user id. Details, photos and
// reports are in details.ts.
import type { HalalLevel } from '@shared/placeDetail'
import type { NearbyPlace, NearbyPlaceKind } from '@shared/types'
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
