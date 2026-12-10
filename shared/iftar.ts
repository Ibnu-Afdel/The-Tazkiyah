import { generateAlias } from './alias'
import { NICKNAME_BLOCKLIST } from './aliasWords'
import { fnv1a32 } from './learnSchedule'
import { computePrayerTimes, formatPrayerClock } from './prayer'
import type {
  AsrMethod,
  IftarAudience,
  IftarPlaceKind,
  IftarPublicSummary,
  PrayerMethod,
  SeekerKind,
} from './types'

export const IFTAR_PLACE_KINDS: readonly IftarPlaceKind[] = [
  'home',
  'mosque',
  'restaurant',
  'other',
]

export const IFTAR_AUDIENCES: readonly IftarAudience[] = [
  'brothers',
  'sisters',
  'families',
  'anyone',
]

export const IFTAR_HOST_NOTES = [
  'vegetarian',
  'children',
  'wheelchair',
  'prayer_after',
  'arabic',
  'english',
  'amharic',
  'bring_nothing',
  'dates_water',
] as const

export const IFTAR_GUEST_NOTES = [
  'new_in_city',
  'travelling',
  'first_ramadan',
  'student',
  'with_family',
] as const

export const IFTAR_REPORT_REASONS = ['unsafe', 'fake', 'inappropriate', 'other'] as const

export const MAX_UPCOMING_IFTAR_HOSTED = 2
export const MAX_PENDING_IFTAR_REQUESTS = 5
export const MAX_IFTAR_SEATS = 20
export const MAX_PEOPLE_PER_REQUEST = 4
export const NEARBY_RADIUS_KM = 10
export const REPORT_HIDE_THRESHOLD = 3
export const DEMO_AUTO_ACCEPT_MS = 5000

const AREA_NAMES_DEMO = [
  'Near Central Mosque',
  'Riverside Garden Quarter',
  'University South Gate',
  'Market Square North',
  'Old Town Courtyard',
  'Station Promenade',
  'Olive Grove Park',
  'Crescent Hill Corner',
]

export interface DemoIftarFull extends IftarPublicSummary {
  lat: number
  lon: number
  addressDetails: string
}

/**
 * Round latitude/longitude to 0.01 degrees (~1.1 km) for public area spots.
 */
export function roundAreaCoord(coord: number): number {
  return Math.round(coord * 100) / 100
}

/**
 * Great-circle Haversine distance in kilometers.
 */
export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const earthRadiusKm = 6371
  const dLat = toRad(lat2 - lat1)
  const dLon = toRad(lon2 - lon1)
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2)
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
  return earthRadiusKm * c
}

export function approximateKm(distanceKm: number): number {
  return Math.max(1, Math.round(distanceKm))
}

export function canJoinAudience(
  audience: IftarAudience,
  seekerKind: SeekerKind | null,
): { allowed: boolean; reason?: 'needs_seeker_kind' | 'audience_mismatch' } {
  if (!seekerKind) {
    return { allowed: false, reason: 'needs_seeker_kind' }
  }
  if (audience === 'anyone' || audience === 'families') {
    return { allowed: true }
  }
  if (audience === 'brothers' && seekerKind === 'brother') {
    return { allowed: true }
  }
  if (audience === 'sisters' && seekerKind === 'sister') {
    return { allowed: true }
  }
  return { allowed: false, reason: 'audience_mismatch' }
}

export function hasEnoughSeats(
  seats: number,
  seatsTaken: number,
  requestedPeople: number,
): boolean {
  if (requestedPeople < 1 || requestedPeople > MAX_PEOPLE_PER_REQUEST) {
    return false
  }
  return seatsTaken + requestedPeople <= seats
}

export function normalizeAreaName(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ')
}

/**
 * Validate public area label (3-40 chars, no URLs/emails/control chars, no numbers > 3 digits, no blocklisted words).
 */
export function isValidAreaName(raw: string): boolean {
  const cleaned = normalizeAreaName(raw)
  if (cleaned.length < 3 || cleaned.length > 40) {
    return false
  }
  if (/[\r\n\t<>@]/.test(cleaned)) {
    return false
  }
  if (/\b(?:https?:\/\/|www\.)/i.test(cleaned)) {
    return false
  }
  if (/\d{4,}/.test(cleaned)) {
    return false
  }
  const lower = cleaned.toLowerCase()
  for (const blocked of NICKNAME_BLOCKLIST) {
    if (lower.includes(blocked)) {
      return false
    }
  }
  return true
}

export function computePlaceIftarTimes(options: {
  lat: number
  lon: number
  localDate: string
  tz: string
  method?: PrayerMethod
  asrMethod?: AsrMethod
}): { iftarTime: string; meetTime: string } {
  const times = computePrayerTimes({
    lat: options.lat,
    lon: options.lon,
    localDate: options.localDate,
    method: options.method ?? 'MWL',
    asrMethod: options.asrMethod ?? 'standard',
  })
  const iftarTime = formatPrayerClock(times.maghrib, options.tz, false)
  const meetDate = new Date(times.maghrib.getTime() - 20 * 60_000)
  const meetTime = formatPrayerClock(meetDate, options.tz, false)
  return { iftarTime, meetTime }
}

export function encodeDemoIftarId(params: {
  date: string
  hijriDay: number
  areaLat: number
  areaLon: number
  index: number
}): string {
  const latInt = Math.round(params.areaLat * 100)
  const lonInt = Math.round(params.areaLon * 100)
  return `demo_${params.date}_${params.hijriDay}_${latInt}_${lonInt}_${params.index}`
}

export function parseDemoIftarId(id: string): {
  date: string
  hijriDay: number
  areaLat: number
  areaLon: number
  index: number
} | null {
  const match = /^demo_(\d{4}-\d{2}-\d{2})_(\d{1,2})_(-?\d+)_(-?\d+)_(\d+)$/.exec(id)
  if (!match) return null
  const date = match[1]!
  const hijriDay = Number(match[2])
  const latInt = Number(match[3])
  const lonInt = Number(match[4])
  const index = Number(match[5])
  if (hijriDay < 1 || hijriDay > 30 || index < 0 || index > 7) return null
  return {
    date,
    hijriDay,
    areaLat: latInt / 100,
    areaLon: lonInt / 100,
    index,
  }
}

/**
 * Deterministic generator for 6-8 demo iftars around the rounded location.
 */
export function generateDemoIftars(params: {
  lat: number
  lon: number
  date: string
  hijriDay: number
  tz?: string
}): DemoIftarFull[] {
  const baseLat = roundAreaCoord(params.lat)
  const baseLon = roundAreaCoord(params.lon)
  const seedBase = fnv1a32(`${baseLat.toFixed(2)}:${baseLon.toFixed(2)}:${params.date}`)
  const count = 6 + (seedBase % 3) // 6..8 iftars
  const tz = params.tz ?? 'UTC'
  const { iftarTime, meetTime } = computePlaceIftarTimes({
    lat: baseLat,
    lon: baseLon,
    localDate: params.date,
    tz,
  })

  const results: DemoIftarFull[] = []
  for (let i = 0; i < count; i++) {
    const h = fnv1a32(`${seedBase}:item:${i}`)
    const angle = ((h % 360) * Math.PI) / 180
    const distKm = 1.2 + ((h >>> 4) % 66) / 10 // 1.2..7.7 km
    const dLat = (distKm * Math.cos(angle)) / 111
    const cosLat = Math.max(0.2, Math.cos((baseLat * Math.PI) / 180))
    const dLon = (distKm * Math.sin(angle)) / (111 * cosLat)

    const exactLat = Math.round((baseLat + dLat) * 10000) / 10000
    const exactLon = Math.round((baseLon + dLon) * 10000) / 10000
    const areaLat = roundAreaCoord(exactLat)
    const areaLon = roundAreaCoord(exactLon)

    const placeKind = IFTAR_PLACE_KINDS[i % IFTAR_PLACE_KINDS.length]!
    const audienceCycle: IftarAudience[] = ['anyone', 'brothers', 'sisters', 'families']
    const audience = audienceCycle[i % audienceCycle.length]!
    const seats = 2 + ((h >>> 8) % 6)
    const seatsTaken = i === count - 1 ? seats : (h >>> 11) % Math.max(1, seats - 1)
    const noteA = IFTAR_HOST_NOTES[h % IFTAR_HOST_NOTES.length]!
    const noteB = IFTAR_HOST_NOTES[(h + 3) % IFTAR_HOST_NOTES.length]!
    const notes = noteA === noteB ? [noteA] : [noteA, noteB]

    results.push({
      id: encodeDemoIftarId({
        date: params.date,
        hijriDay: params.hijriDay,
        areaLat: baseLat,
        areaLon: baseLon,
        index: i,
      }),
      demo: true,
      hostId: -1000 - i,
      hostName: generateAlias(9000 + i + (seedBase % 100), 'en'),
      date: params.date,
      hijriDay: params.hijriDay,
      meetTime,
      iftarTime,
      tz,
      areaLat,
      areaLon,
      areaName: AREA_NAMES_DEMO[i % AREA_NAMES_DEMO.length]!,
      placeKind,
      audience,
      seats,
      seatsTaken,
      seatsLeft: Math.max(0, seats - seatsTaken),
      notes,
      status: 'open',
      distanceKm: approximateKm(haversineKm(params.lat, params.lon, exactLat, exactLon)),
      lat: exactLat,
      lon: exactLon,
      addressDetails: 'Demo courtyard entrance near the main fountain (Demo)',
    })
  }

  return results
}
