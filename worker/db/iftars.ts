import {
  DEMO_AUTO_ACCEPT_MS,
  approximateKm,
  canJoinAudience,
  computePlaceIftarTimes,
  generateDemoIftars,
  haversineKm,
  parseDemoIftarId,
} from '@shared/iftar'
import type {
  IftarAudience,
  IftarDetailResponse,
  IftarHostRequestItem,
  IftarPlaceKind,
  IftarPublicSummary,
  IftarRequestStatus,
  IftarStatus,
  SeekerKind,
} from '@shared/types'

export interface IftarRow {
  id: number
  host_id: number
  host_name: string
  date: string
  hijri_day: number
  meet_time: string
  tz: string
  lat: number
  lon: number
  area_lat: number
  area_lon: number
  area_name: string
  address_details: string | null
  place_kind: IftarPlaceKind
  audience: IftarAudience
  seats: number
  seats_taken: number
  notes: string | null
  status: IftarStatus
  report_count: number
  created_at: string
}

export interface IftarRequestRow {
  id: number
  iftar_id: number
  guest_id: number
  guest_name?: string
  attended_count?: number
  people: number
  note: string | null
  status: IftarRequestStatus
  created_at: string
  updated_at: string
  seen_by_host: number
  seen_by_guest: number
}

export interface DemoRequestRecord {
  id: string
  demoId: string
  people: number
  note: string | null
  status: 'pending' | 'accepted' | 'withdrawn'
  createdAt: string
  acceptAtMs: number
  seen: boolean
}

const DEMO_REQUEST_TTL_SECONDS = 86_400

export const HOST_DISPLAY_NAME_SQL =
  "CASE WHEN u.name_mode = 'nickname' AND u.nickname IS NOT NULL AND u.nickname != '' THEN u.nickname ELSE u.alias END"

export function parseNotesJson(raw: string | null): string[] {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

export function buildPublicSummary(
  row: IftarRow,
  options: {
    viewerId: number
    viewerSeekerKind: SeekerKind | null
    viewerLat?: number
    viewerLon?: number
    myRequest?: IftarRequestRow | null
  },
): IftarPublicSummary {
  const { iftarTime } = computePlaceIftarTimes({
    lat: row.area_lat,
    lon: row.area_lon,
    localDate: row.date,
    tz: row.tz,
  })
  const seatsLeft = Math.max(0, row.seats - row.seats_taken)

  let joinAllowed = true
  let joinDisabledReason: string | null = null
  if (row.host_id === options.viewerId) {
    joinAllowed = false
    joinDisabledReason = 'own_iftar'
  } else if (
    options.myRequest &&
    ['pending', 'accepted', 'declined', 'removed'].includes(options.myRequest.status)
  ) {
    joinAllowed = false
    joinDisabledReason = 'already_requested'
  } else if (seatsLeft <= 0) {
    joinAllowed = false
    joinDisabledReason = 'iftar_full'
  } else {
    const aud = canJoinAudience(row.audience, options.viewerSeekerKind)
    if (!aud.allowed) {
      joinAllowed = false
      joinDisabledReason = aud.reason ?? 'audience_mismatch'
    }
  }

  const distanceKm =
    options.viewerLat !== undefined && options.viewerLon !== undefined
      ? approximateKm(haversineKm(options.viewerLat, options.viewerLon, row.area_lat, row.area_lon))
      : undefined

  return {
    id: String(row.id),
    demo: false,
    hostId: row.host_id,
    hostName: row.host_name,
    date: row.date,
    hijriDay: row.hijri_day,
    meetTime: row.meet_time,
    iftarTime,
    tz: row.tz,
    areaLat: row.area_lat,
    areaLon: row.area_lon,
    areaName: row.area_name,
    placeKind: row.place_kind,
    audience: row.audience,
    seats: row.seats,
    seatsTaken: row.seats_taken,
    seatsLeft,
    notes: parseNotesJson(row.notes),
    status: row.status,
    distanceKm,
    joinAllowed,
    joinDisabledReason,
    myRequest: options.myRequest
      ? {
          id: String(options.myRequest.id),
          people: options.myRequest.people,
          note: options.myRequest.note,
          status: options.myRequest.status,
        }
      : null,
  }
}

export function buildDetailResponse(
  row: IftarRow,
  options: {
    viewerId: number
    viewerSeekerKind: SeekerKind | null
    myRequest?: IftarRequestRow | null
    requests?: IftarHostRequestItem[]
  },
): IftarDetailResponse {
  const base = buildPublicSummary(row, options)
  const isHost = row.host_id === options.viewerId
  const canSeeExactPlace = isHost || options.myRequest?.status === 'accepted'

  const detail: IftarDetailResponse = {
    ...base,
    isHost,
  }

  if (canSeeExactPlace) {
    detail.lat = row.lat
    detail.lon = row.lon
    detail.addressDetails = row.address_details
  }
  if (isHost) {
    detail.requests = options.requests ?? []
  }

  return detail
}

export function demoReqKey(userId: number, demoId: string): string {
  return `demo_req:${userId}:${demoId}`
}

export function demoReqIndexKey(userId: number): string {
  return `demo_reqs:${userId}`
}

export async function getAndAdvanceDemoRequest(
  kv: KVNamespace,
  userId: number,
  demoId: string,
): Promise<DemoRequestRecord | null> {
  const key = demoReqKey(userId, demoId)
  const rec = await kv.get<DemoRequestRecord>(key, 'json')
  if (!rec) return null
  if (rec.status === 'pending' && Date.now() >= rec.acceptAtMs) {
    const updated: DemoRequestRecord = { ...rec, status: 'accepted', seen: false }
    await kv.put(key, JSON.stringify(updated), { expirationTtl: DEMO_REQUEST_TTL_SECONDS })
    return updated
  }
  return rec
}

export async function listUserDemoRequests(
  kv: KVNamespace,
  userId: number,
): Promise<DemoRequestRecord[]> {
  const index = (await kv.get<string[]>(demoReqIndexKey(userId), 'json')) ?? []
  if (index.length === 0) return []
  const records = await Promise.all(
    index.map((demoId) => getAndAdvanceDemoRequest(kv, userId, demoId)),
  )
  return records.filter((r): r is DemoRequestRecord => r !== null && r.status !== 'withdrawn')
}

export async function saveDemoRequest(
  kv: KVNamespace,
  userId: number,
  record: DemoRequestRecord,
): Promise<void> {
  await kv.put(demoReqKey(userId, record.demoId), JSON.stringify(record), {
    expirationTtl: DEMO_REQUEST_TTL_SECONDS,
  })
  const idxKey = demoReqIndexKey(userId)
  const index = (await kv.get<string[]>(idxKey, 'json')) ?? []
  if (!index.includes(record.demoId)) {
    index.push(record.demoId)
    await kv.put(idxKey, JSON.stringify(index), { expirationTtl: DEMO_REQUEST_TTL_SECONDS })
  }
}

export function reconstructDemoIftar(demoId: string, tz: string) {
  const parsed = parseDemoIftarId(demoId)
  if (!parsed) return null
  const list = generateDemoIftars({
    lat: parsed.areaLat,
    lon: parsed.areaLon,
    date: parsed.date,
    hijriDay: parsed.hijriDay,
    tz,
  })
  return list[parsed.index] ?? null
}

export function toDemoSummary(
  demo: ReturnType<typeof generateDemoIftars>[number],
  options: {
    viewerSeekerKind: SeekerKind | null
    viewerLat?: number
    viewerLon?: number
    demoRequest?: DemoRequestRecord | null
  },
): IftarPublicSummary {
  const req =
    options.demoRequest && options.demoRequest.status !== 'withdrawn' ? options.demoRequest : null
  let joinAllowed = true
  let joinDisabledReason: string | null = null
  if (req) {
    joinAllowed = false
    joinDisabledReason = 'already_requested'
  } else if (demo.seatsLeft <= 0) {
    joinAllowed = false
    joinDisabledReason = 'iftar_full'
  } else {
    const aud = canJoinAudience(demo.audience, options.viewerSeekerKind)
    if (!aud.allowed) {
      joinAllowed = false
      joinDisabledReason = aud.reason ?? 'audience_mismatch'
    }
  }

  const distanceKm =
    options.viewerLat !== undefined && options.viewerLon !== undefined
      ? approximateKm(haversineKm(options.viewerLat, options.viewerLon, demo.areaLat, demo.areaLon))
      : demo.distanceKm

  return {
    id: demo.id,
    demo: true,
    hostId: demo.hostId,
    hostName: demo.hostName,
    date: demo.date,
    hijriDay: demo.hijriDay,
    meetTime: demo.meetTime,
    iftarTime: demo.iftarTime,
    tz: demo.tz,
    areaLat: demo.areaLat,
    areaLon: demo.areaLon,
    areaName: demo.areaName,
    placeKind: demo.placeKind,
    audience: demo.audience,
    seats: demo.seats,
    seatsTaken: demo.seatsTaken,
    seatsLeft: demo.seatsLeft,
    notes: demo.notes,
    status: demo.status,
    distanceKm,
    joinAllowed,
    joinDisabledReason,
    myRequest: req
      ? {
          id: req.id,
          people: req.people,
          note: req.note,
          status: req.status,
          demoAutoAcceptMs:
            req.status === 'pending' ? Math.max(0, req.acceptAtMs - Date.now()) : undefined,
        }
      : null,
  }
}

export async function countUnseenIftarUpdates(
  db: D1Database,
  kv: KVNamespace,
  userId: number,
  isDemoPreview: boolean,
): Promise<number> {
  const [hostUnseen, guestUnseen] = await Promise.all([
    db
      .prepare(
        `SELECT COUNT(*) AS cnt FROM iftar_requests r
         JOIN iftars i ON i.id = r.iftar_id
         WHERE i.host_id = ?1 AND i.status = 'open' AND r.status = 'pending' AND r.seen_by_host = 0`,
      )
      .bind(userId)
      .first<{ cnt: number }>(),
    db
      .prepare(
        `SELECT COUNT(*) AS cnt FROM iftar_requests
         WHERE guest_id = ?1 AND seen_by_guest = 0`,
      )
      .bind(userId)
      .first<{ cnt: number }>(),
  ])

  let count = (hostUnseen?.cnt ?? 0) + (guestUnseen?.cnt ?? 0)

  if (isDemoPreview) {
    const demoReqs = await listUserDemoRequests(kv, userId)
    count += demoReqs.filter((r) => r.status === 'accepted' && !r.seen).length
  }

  return count
}

export async function fetchIftarRowById(db: D1Database, id: number): Promise<IftarRow | null> {
  return db
    .prepare(
      `SELECT i.*, ${HOST_DISPLAY_NAME_SQL} AS host_name
       FROM iftars i
       JOIN users u ON u.id = i.host_id
       WHERE i.id = ?1`,
    )
    .bind(id)
    .first<IftarRow>()
}

export async function isBlockedBetween(
  db: D1Database,
  userA: number,
  userB: number,
): Promise<boolean> {
  const row = await db
    .prepare(
      `SELECT 1 AS found FROM user_blocks
       WHERE (user_id = ?1 AND blocked_id = ?2) OR (user_id = ?2 AND blocked_id = ?1)
       LIMIT 1`,
    )
    .bind(userA, userB)
    .first<{ found: number }>()
  return Boolean(row)
}

export async function cleanupExpiredIftars(db: D1Database): Promise<void> {
  await db.prepare("DELETE FROM iftars WHERE date < date('now', '-7 days')").run()
}

export { DEMO_AUTO_ACCEPT_MS }
