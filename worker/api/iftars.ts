import { Hono } from 'hono'
import * as v from 'valibot'
import {
  addDaysToGregorian,
  diffLocalDays,
  formatLocalDate,
  parseLocalDate,
} from '@shared/calendar'
import {
  DEMO_AUTO_ACCEPT_MS,
  IFTAR_AUDIENCES,
  IFTAR_GUEST_NOTES,
  IFTAR_HOST_NOTES,
  IFTAR_PLACE_KINDS,
  IFTAR_REPORT_REASONS,
  MAX_IFTAR_SEATS,
  MAX_PENDING_IFTAR_REQUESTS,
  MAX_PEOPLE_PER_REQUEST,
  MAX_UPCOMING_IFTAR_HOSTED,
  NEARBY_RADIUS_KM,
  canJoinAudience,
  computePlaceIftarTimes,
  generateDemoIftars,
  hasEnoughSeats,
  haversineKm,
  isValidAreaName,
  normalizeAreaName,
  roundAreaCoord,
} from '@shared/iftar'
import type {
  IftarDetailResponse,
  IftarHostRequestItem,
  IftarPublicSummary,
  IftarUpdatesResponse,
} from '@shared/types'
import { requireAuth } from '../auth/middleware'
import {
  HOST_DISPLAY_NAME_SQL,
  type IftarRequestRow,
  type IftarRow,
  buildDetailResponse,
  buildPublicSummary,
  countUnseenIftarUpdates,
  demoReqKey,
  fetchIftarRowById,
  getAndAdvanceDemoRequest,
  isBlockedBetween,
  listUserDemoRequests,
  reconstructDemoIftar,
  saveDemoRequest,
  toDemoSummary,
} from '../db/iftars'
import { getUserBundle } from '../db/users'
import { resolveUserDates } from '../db/xp'
import type { AppContext, WorkerEnv } from '../env'
import { AppError } from '../lib/errors'
import { rateLimitMiddleware } from '../lib/rateLimit'
import { parseJsonBody } from '../lib/validate'

const CreateIftarSchema = v.object({
  hijriDay: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(30)),
  lat: v.pipe(v.number(), v.minValue(-90), v.maxValue(90)),
  lon: v.pipe(v.number(), v.minValue(-180), v.maxValue(180)),
  areaName: v.pipe(v.string(), v.minLength(1), v.maxLength(80)),
  addressDetails: v.optional(v.nullable(v.pipe(v.string(), v.maxLength(140)))),
  placeKind: v.picklist([...IFTAR_PLACE_KINDS]),
  audience: v.picklist([...IFTAR_AUDIENCES]),
  seats: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(MAX_IFTAR_SEATS)),
  meetTime: v.optional(v.pipe(v.string(), v.regex(/^\d{2}:\d{2}$/))),
  notes: v.optional(v.pipe(v.array(v.picklist([...IFTAR_HOST_NOTES])), v.maxLength(3)), []),
})

const PatchIftarSchema = v.object({
  hijriDay: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(30))),
  lat: v.optional(v.pipe(v.number(), v.minValue(-90), v.maxValue(90))),
  lon: v.optional(v.pipe(v.number(), v.minValue(-180), v.maxValue(180))),
  areaName: v.optional(v.pipe(v.string(), v.minLength(1), v.maxLength(80))),
  addressDetails: v.optional(v.nullable(v.pipe(v.string(), v.maxLength(140)))),
  placeKind: v.optional(v.picklist([...IFTAR_PLACE_KINDS])),
  audience: v.optional(v.picklist([...IFTAR_AUDIENCES])),
  seats: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(MAX_IFTAR_SEATS))),
  meetTime: v.optional(v.pipe(v.string(), v.regex(/^\d{2}:\d{2}$/))),
  notes: v.optional(v.pipe(v.array(v.picklist([...IFTAR_HOST_NOTES])), v.maxLength(3))),
})

const RequestJoinSchema = v.object({
  people: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(MAX_PEOPLE_PER_REQUEST)),
  note: v.optional(v.nullable(v.picklist([...IFTAR_GUEST_NOTES]))),
})

const ReportIftarSchema = v.object({
  reason: v.picklist([...IFTAR_REPORT_REASONS]),
  guestId: v.optional(v.nullable(v.pipe(v.number(), v.integer(), v.minValue(1)))),
})

export const iftarRoutes = new Hono<WorkerEnv>()

const authGuard = requireAuth()
const defaultRateLimit = rateLimitMiddleware({
  bucket: 'api_default',
  limit: 60,
  windowSeconds: 60,
})
const createIftarRateLimit = rateLimitMiddleware({
  bucket: 'iftar_create',
  limit: 3,
  windowSeconds: 86_400,
})
const requestIftarRateLimit = rateLimitMiddleware({
  bucket: 'iftar_req',
  limit: 10,
  windowSeconds: 86_400,
})
const reportIftarRateLimit = rateLimitMiddleware({
  bucket: 'iftar_rep',
  limit: 10,
  windowSeconds: 86_400,
})

iftarRoutes.use('/iftars', authGuard, defaultRateLimit)
iftarRoutes.use('/iftars/*', authGuard, defaultRateLimit)
iftarRoutes.use('/iftar-requests/*', authGuard, defaultRateLimit)
iftarRoutes.use('/users/*/block', authGuard, defaultRateLimit)

function requireAdmin(c: AppContext): void {
  const expected = c.env.ADMIN_TOKEN?.trim()
  const provided = c.req.header('X-Admin-Token')?.trim()
  if (!expected || !provided || expected !== provided) {
    throw new AppError(401, 'unauthorized', 'Admin token invalid')
  }
}

function parseNumericId(raw: string): number {
  const n = Number(raw)
  if (!Number.isInteger(n) || n <= 0) {
    throw new AppError(404, 'not_found', 'Not found')
  }
  return n
}

function resolveDateForRamadanDay(
  dates: { localDate: string; hijri: { month: number; day: number } },
  targetHijriDay: number,
): string {
  if (dates.hijri.month !== 9 || targetHijriDay < dates.hijri.day || targetHijriDay > 30) {
    throw new AppError(
      400,
      'not_ramadan_day',
      'Iftar date must be between today and day 30 of Ramadan',
    )
  }
  const offset = targetHijriDay - dates.hijri.day
  return formatLocalDate(addDaysToGregorian(parseLocalDate(dates.localDate), offset))
}

async function fetchHostRequests(db: D1Database, iftarId: number): Promise<IftarHostRequestItem[]> {
  const rows = await db
    .prepare(
      `SELECT r.*, ${HOST_DISPLAY_NAME_SQL} AS guest_name,
         (SELECT COUNT(*) FROM iftar_requests r2 WHERE r2.guest_id = r.guest_id AND r2.status = 'accepted') AS attended_count
       FROM iftar_requests r
       JOIN users u ON u.id = r.guest_id
       WHERE r.iftar_id = ?1
       ORDER BY
         CASE r.status WHEN 'accepted' THEN 0 WHEN 'pending' THEN 1 ELSE 2 END,
         r.created_at ASC`,
    )
    .bind(iftarId)
    .all<IftarRequestRow>()

  return rows.results.map((r) => ({
    id: String(r.id),
    guestId: r.guest_id,
    guestName: r.guest_name ?? 'Guest',
    people: r.people,
    note: r.note,
    status: r.status,
    attendedCount: r.attended_count ?? 0,
    seenByHost: r.seen_by_host === 1,
    createdAt: r.created_at,
  }))
}

iftarRoutes.post('/iftars', createIftarRateLimit, async (c) => {
  const authUser = c.get('user')!
  const body = await parseJsonBody(c, CreateIftarSchema)

  const bundle = await getUserBundle(c.env.DB, authUser.id)
  if (!bundle) {
    throw new AppError(401, 'unauthorized', 'Account not found')
  }
  if (!bundle.user.seeker_kind) {
    throw new AppError(409, 'needs_seeker_kind', 'Choose brother or sister before hosting')
  }
  if (
    (body.audience === 'sisters' && bundle.user.seeker_kind === 'brother') ||
    (body.audience === 'brothers' && bundle.user.seeker_kind === 'sister')
  ) {
    throw new AppError(409, 'audience_mismatch', 'Audience conflicts with your selection')
  }
  if (!isValidAreaName(body.areaName)) {
    throw new AppError(400, 'area_name_invalid', 'Area name contains disallowed text or numbers')
  }

  const { dates, settings } = resolveUserDates(c.env, bundle.user.tz, bundle.settings)
  const localDate = resolveDateForRamadanDay(dates, body.hijriDay)

  const existingOpen = await c.env.DB.prepare(
    `SELECT id, date FROM iftars
     WHERE host_id = ?1 AND status = 'open' AND date >= ?2`,
  )
    .bind(authUser.id, dates.localDate)
    .all<{ id: number; date: string }>()

  if (existingOpen.results.some((r) => r.date === localDate)) {
    throw new AppError(409, 'already_hosting_day', 'You already have an open iftar on this day')
  }
  if (existingOpen.results.length >= MAX_UPCOMING_IFTAR_HOSTED) {
    throw new AppError(409, 'too_many_iftars', 'At most 2 upcoming open iftars allowed')
  }

  const areaLat = roundAreaCoord(body.lat)
  const areaLon = roundAreaCoord(body.lon)
  const areaName = normalizeAreaName(body.areaName)
  const addressDetails = body.addressDetails ? body.addressDetails.trim() || null : null
  const meetTime =
    body.meetTime ??
    computePlaceIftarTimes({
      lat: body.lat,
      lon: body.lon,
      localDate,
      tz: bundle.user.tz,
      method: settings.prayerMethod,
      asrMethod: settings.asrMethod,
    }).meetTime

  const nowIso = new Date().toISOString()
  const inserted = await c.env.DB.prepare(
    `INSERT INTO iftars (
       host_id, date, hijri_day, meet_time, tz, lat, lon, area_lat, area_lon,
       area_name, address_details, place_kind, audience, seats, seats_taken, notes, status, report_count, created_at
     ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, 0, ?15, 'open', 0, ?16)`,
  )
    .bind(
      authUser.id,
      localDate,
      body.hijriDay,
      meetTime,
      bundle.user.tz,
      body.lat,
      body.lon,
      areaLat,
      areaLon,
      areaName,
      addressDetails,
      body.placeKind,
      body.audience,
      body.seats,
      JSON.stringify(body.notes),
      nowIso,
    )
    .run()

  const newId = Number(inserted.meta.last_row_id)
  const row = await fetchIftarRowById(c.env.DB, newId)
  return c.json(
    {
      iftar: buildDetailResponse(row!, {
        viewerId: authUser.id,
        viewerSeekerKind: bundle.user.seeker_kind,
        requests: [],
      }),
    },
    201,
  )
})

iftarRoutes.get('/iftars/nearby', async (c) => {
  const authUser = c.get('user')!
  const latRaw = Number(c.req.query('lat'))
  const lonRaw = Number(c.req.query('lon'))
  if (
    !Number.isFinite(latRaw) ||
    !Number.isFinite(lonRaw) ||
    latRaw < -90 ||
    latRaw > 90 ||
    lonRaw < -180 ||
    lonRaw > 180
  ) {
    throw new AppError(400, 'validation_error', 'Valid lat and lon are required')
  }

  const audienceFilter = c.req.query('audience')
  const bundle = await getUserBundle(c.env.DB, authUser.id)
  if (!bundle) {
    throw new AppError(401, 'unauthorized', 'Account not found')
  }

  const { dates, settings } = resolveUserDates(c.env, bundle.user.tz, bundle.settings)
  const queryDate = c.req.query('date')
  const targetDate =
    queryDate && /^\d{4}-\d{2}-\d{2}$/.test(queryDate) ? queryDate : dates.localDate

  const rows = await c.env.DB.prepare(
    `SELECT i.*, ${HOST_DISPLAY_NAME_SQL} AS host_name
     FROM iftars i
     JOIN users u ON u.id = i.host_id
     WHERE i.status = 'open'
       AND i.date = ?1
       AND i.area_lat BETWEEN ?2 AND ?3
       AND i.host_id NOT IN (SELECT blocked_id FROM user_blocks WHERE user_id = ?4)
       AND i.host_id NOT IN (SELECT user_id FROM user_blocks WHERE blocked_id = ?4)
     LIMIT 120`,
  )
    .bind(targetDate, latRaw - 0.1, latRaw + 0.1, authUser.id)
    .all<IftarRow>()

  const withinRange = rows.results.filter(
    (r) => haversineKm(latRaw, lonRaw, r.area_lat, r.area_lon) <= NEARBY_RADIUS_KM,
  )

  const myReqs =
    withinRange.length > 0
      ? await c.env.DB.prepare(
          `SELECT * FROM iftar_requests WHERE guest_id = ?1 AND iftar_id IN (${withinRange.map((_, idx) => `?${idx + 2}`).join(',')})`,
        )
          .bind(authUser.id, ...withinRange.map((r) => r.id))
          .all<IftarRequestRow>()
      : { results: [] as IftarRequestRow[] }

  const myReqByIftar = new Map(myReqs.results.map((r) => [r.iftar_id, r]))

  let items: IftarPublicSummary[] = withinRange.map((row) =>
    buildPublicSummary(row, {
      viewerId: authUser.id,
      viewerSeekerKind: bundle.user.seeker_kind,
      viewerLat: latRaw,
      viewerLon: lonRaw,
      myRequest: myReqByIftar.get(row.id) ?? null,
    }),
  )

  const demoEnabled = c.env.DEMO_MODE === '1' && settings.ramadanPreviewDay !== null
  if (demoEnabled && dates.hijri.month === 9) {
    const dayOffset = diffLocalDays(targetDate, dates.localDate)
    const targetHijriDay = dates.hijri.day + dayOffset
    if (targetHijriDay >= 1 && targetHijriDay <= 30) {
      const demos = generateDemoIftars({
        lat: latRaw,
        lon: lonRaw,
        date: targetDate,
        hijriDay: targetHijriDay,
        tz: bundle.user.tz,
      })
      const demoReqs = await Promise.all(
        demos.map((d) => getAndAdvanceDemoRequest(c.env.KV, authUser.id, d.id)),
      )
      for (let i = 0; i < demos.length; i++) {
        items.push(
          toDemoSummary(demos[i]!, {
            viewerSeekerKind: bundle.user.seeker_kind,
            viewerLat: latRaw,
            viewerLon: lonRaw,
            demoRequest: demoReqs[i] ?? null,
          }),
        )
      }
    }
  }

  if (audienceFilter && IFTAR_AUDIENCES.includes(audienceFilter as never)) {
    items = items.filter((item) => item.audience === audienceFilter)
  }

  items.sort((a, b) => (a.distanceKm ?? 99) - (b.distanceKm ?? 99))
  return c.json({ date: targetDate, iftars: items.slice(0, 50) })
})

iftarRoutes.get('/iftars/mine', async (c) => {
  const authUser = c.get('user')!
  const bundle = await getUserBundle(c.env.DB, authUser.id)
  if (!bundle) {
    throw new AppError(401, 'unauthorized', 'Account not found')
  }
  const { dates, settings } = resolveUserDates(c.env, bundle.user.tz, bundle.settings)
  const sevenDaysAgo = formatLocalDate(addDaysToGregorian(parseLocalDate(dates.localDate), -7))

  const [hostedRows, guestRows] = await Promise.all([
    c.env.DB.prepare(
      `SELECT i.*, ${HOST_DISPLAY_NAME_SQL} AS host_name
       FROM iftars i
       JOIN users u ON u.id = i.host_id
       WHERE i.host_id = ?1 AND i.date >= ?2
       ORDER BY i.date ASC, i.id DESC`,
    )
      .bind(authUser.id, sevenDaysAgo)
      .all<IftarRow>(),
    c.env.DB.prepare(
      `SELECT i.*, ${HOST_DISPLAY_NAME_SQL} AS host_name,
              r.id AS req_id, r.people AS req_people, r.note AS req_note, r.status AS req_status
       FROM iftar_requests r
       JOIN iftars i ON i.id = r.iftar_id
       JOIN users u ON u.id = i.host_id
       WHERE r.guest_id = ?1 AND i.date >= ?2 AND r.status != 'withdrawn'
       ORDER BY i.date ASC, r.updated_at DESC`,
    )
      .bind(authUser.id, sevenDaysAgo)
      .all<
        IftarRow & {
          req_id: number
          req_people: number
          req_note: string | null
          req_status: IftarRequestRow['status']
        }
      >(),
  ])

  const hosting: IftarDetailResponse[] = []
  const past: IftarDetailResponse[] = []
  const requested: IftarDetailResponse[] = []

  for (const row of hostedRows.results) {
    const reqs = await fetchHostRequests(c.env.DB, row.id)
    const detail = buildDetailResponse(row, {
      viewerId: authUser.id,
      viewerSeekerKind: bundle.user.seeker_kind,
      requests: reqs,
    })
    if (row.date >= dates.localDate) {
      hosting.push(detail)
    } else {
      past.push(detail)
    }
  }

  for (const row of guestRows.results) {
    const myReq: IftarRequestRow = {
      id: row.req_id,
      iftar_id: row.id,
      guest_id: authUser.id,
      people: row.req_people,
      note: row.req_note,
      status: row.req_status,
      created_at: row.created_at,
      updated_at: row.created_at,
      seen_by_host: 1,
      seen_by_guest: 1,
    }
    const detail = buildDetailResponse(row, {
      viewerId: authUser.id,
      viewerSeekerKind: bundle.user.seeker_kind,
      myRequest: myReq,
    })
    if (row.date >= dates.localDate) {
      requested.push(detail)
    } else if (myReq.status === 'accepted') {
      past.push(detail)
    }
  }

  if (c.env.DEMO_MODE === '1' && settings.ramadanPreviewDay !== null) {
    const demoReqs = await listUserDemoRequests(c.env.KV, authUser.id)
    for (const req of demoReqs) {
      const demo = reconstructDemoIftar(req.demoId, bundle.user.tz)
      if (!demo) continue
      const summary = toDemoSummary(demo, {
        viewerSeekerKind: bundle.user.seeker_kind,
        demoRequest: req,
      })
      const detail: IftarDetailResponse = {
        ...summary,
        isHost: false,
      }
      if (req.status === 'accepted') {
        detail.lat = demo.lat
        detail.lon = demo.lon
        detail.addressDetails = demo.addressDetails
      }
      requested.push(detail)
    }
  }

  return c.json({ hosting, requested, past })
})

iftarRoutes.get('/iftars/updates', async (c) => {
  const authUser = c.get('user')!
  const ack = c.req.query('ack') === '1'
  const bundle = await getUserBundle(c.env.DB, authUser.id)
  if (!bundle) {
    throw new AppError(401, 'unauthorized', 'Account not found')
  }
  const isDemo = c.env.DEMO_MODE === '1' && bundle.settings.ramadan_preview_day !== null

  const [hostItems, guestItems] = await Promise.all([
    c.env.DB.prepare(
      `SELECT i.id AS iftar_id, i.area_name
       FROM iftar_requests r
       JOIN iftars i ON i.id = r.iftar_id
       WHERE i.host_id = ?1 AND i.status = 'open' AND r.status = 'pending' AND r.seen_by_host = 0`,
    )
      .bind(authUser.id)
      .all<{ iftar_id: number; area_name: string }>(),
    c.env.DB.prepare(
      `SELECT i.id AS iftar_id, i.area_name, r.status
       FROM iftar_requests r
       JOIN iftars i ON i.id = r.iftar_id
       WHERE r.guest_id = ?1 AND r.seen_by_guest = 0`,
    )
      .bind(authUser.id)
      .all<{ iftar_id: number; area_name: string; status: string }>(),
  ])

  const items: IftarUpdatesResponse['items'] = []
  for (const h of hostItems.results) {
    items.push({
      iftarId: String(h.iftar_id),
      areaName: h.area_name,
      kind: 'new_request',
    })
  }
  for (const g of guestItems.results) {
    const kind =
      g.status === 'accepted'
        ? 'request_accepted'
        : g.status === 'cancelled'
          ? 'iftar_cancelled'
          : 'request_declined'
    items.push({
      iftarId: String(g.iftar_id),
      areaName: g.area_name,
      kind,
    })
  }

  if (isDemo) {
    const demoReqs = await listUserDemoRequests(c.env.KV, authUser.id)
    for (const rec of demoReqs) {
      if (rec.status === 'accepted' && !rec.seen) {
        const demo = reconstructDemoIftar(rec.demoId, bundle.user.tz)
        items.push({
          iftarId: rec.demoId,
          areaName: demo?.areaName ?? 'Demo Iftar',
          kind: 'request_accepted',
        })
        if (ack) {
          await c.env.KV.put(
            demoReqKey(authUser.id, rec.demoId),
            JSON.stringify({ ...rec, seen: true }),
            {
              expirationTtl: 86_400,
            },
          )
        }
      }
    }
  }

  if (ack && (hostItems.results.length > 0 || guestItems.results.length > 0)) {
    await c.env.DB.batch([
      c.env.DB.prepare(
        `UPDATE iftar_requests SET seen_by_host = 1
         WHERE seen_by_host = 0 AND iftar_id IN (SELECT id FROM iftars WHERE host_id = ?1)`,
      ).bind(authUser.id),
      c.env.DB.prepare(
        `UPDATE iftar_requests SET seen_by_guest = 1 WHERE guest_id = ?1 AND seen_by_guest = 0`,
      ).bind(authUser.id),
    ])
  }

  const unseenCount = ack
    ? 0
    : await countUnseenIftarUpdates(c.env.DB, c.env.KV, authUser.id, isDemo)

  return c.json({ unseenCount, items } satisfies IftarUpdatesResponse)
})

iftarRoutes.get('/iftars/:id', async (c) => {
  const authUser = c.get('user')!
  const idParam = c.req.param('id')
  const bundle = await getUserBundle(c.env.DB, authUser.id)
  if (!bundle) {
    throw new AppError(401, 'unauthorized', 'Account not found')
  }

  if (idParam.startsWith('demo_')) {
    if (c.env.DEMO_MODE !== '1' || bundle.settings.ramadan_preview_day === null) {
      throw new AppError(404, 'not_found', 'Iftar not found')
    }
    const demo = reconstructDemoIftar(idParam, bundle.user.tz)
    if (!demo) {
      throw new AppError(404, 'not_found', 'Iftar not found')
    }
    const demoReq = await getAndAdvanceDemoRequest(c.env.KV, authUser.id, idParam)
    const summary = toDemoSummary(demo, {
      viewerSeekerKind: bundle.user.seeker_kind,
      demoRequest: demoReq,
    })
    const detail: IftarDetailResponse = {
      ...summary,
      isHost: false,
    }
    if (demoReq?.status === 'accepted') {
      detail.lat = demo.lat
      detail.lon = demo.lon
      detail.addressDetails = demo.addressDetails
    }
    return c.json({ iftar: detail })
  }

  const iftarId = parseNumericId(idParam)
  const row = await fetchIftarRowById(c.env.DB, iftarId)
  if (!row) {
    throw new AppError(404, 'not_found', 'Iftar not found')
  }

  const isHost = row.host_id === authUser.id
  if (!isHost) {
    if (row.status === 'hidden' || (await isBlockedBetween(c.env.DB, authUser.id, row.host_id))) {
      throw new AppError(404, 'not_found', 'Iftar not found')
    }
  }

  const myRequest = isHost
    ? null
    : await c.env.DB.prepare('SELECT * FROM iftar_requests WHERE iftar_id = ?1 AND guest_id = ?2')
        .bind(iftarId, authUser.id)
        .first<IftarRequestRow>()

  const requests = isHost ? await fetchHostRequests(c.env.DB, iftarId) : undefined

  return c.json({
    iftar: buildDetailResponse(row, {
      viewerId: authUser.id,
      viewerSeekerKind: bundle.user.seeker_kind,
      myRequest,
      requests,
    }),
  })
})

iftarRoutes.patch('/iftars/:id', async (c) => {
  const authUser = c.get('user')!
  const iftarId = parseNumericId(c.req.param('id'))
  const body = await parseJsonBody(c, PatchIftarSchema)

  const bundle = await getUserBundle(c.env.DB, authUser.id)
  if (!bundle) {
    throw new AppError(401, 'unauthorized', 'Account not found')
  }

  const row = await fetchIftarRowById(c.env.DB, iftarId)
  if (!row) {
    throw new AppError(404, 'not_found', 'Iftar not found')
  }
  if (row.host_id !== authUser.id) {
    throw new AppError(403, 'forbidden', 'Only the host can edit this iftar')
  }
  if (row.status !== 'open') {
    throw new AppError(409, 'iftar_closed', 'Closed iftars cannot be edited')
  }

  if (body.seats !== undefined && body.seats < row.seats_taken) {
    throw new AppError(409, 'seats_below_taken', 'Seats cannot be reduced below accepted guests')
  }

  const acceptedRow = await c.env.DB.prepare(
    "SELECT 1 AS yes FROM iftar_requests WHERE iftar_id = ?1 AND status = 'accepted' LIMIT 1",
  )
    .bind(iftarId)
    .first<{ yes: number }>()

  const changingPlaceOrDate =
    body.hijriDay !== undefined || body.lat !== undefined || body.lon !== undefined
  if (acceptedRow && changingPlaceOrDate) {
    throw new AppError(
      409,
      'guests_already_accepted',
      'Date or place cannot change once guests are accepted',
    )
  }

  let nextDate = row.date
  let nextHijriDay = row.hijri_day
  if (body.hijriDay !== undefined) {
    const { dates } = resolveUserDates(c.env, bundle.user.tz, bundle.settings)
    nextDate = resolveDateForRamadanDay(dates, body.hijriDay)
    nextHijriDay = body.hijriDay
  }

  let nextAreaName = row.area_name
  if (body.areaName !== undefined) {
    if (!isValidAreaName(body.areaName)) {
      throw new AppError(400, 'area_name_invalid', 'Area name contains disallowed text or numbers')
    }
    nextAreaName = normalizeAreaName(body.areaName)
  }

  const nextLat = body.lat ?? row.lat
  const nextLon = body.lon ?? row.lon

  await c.env.DB.prepare(
    `UPDATE iftars
     SET date = ?1, hijri_day = ?2, meet_time = ?3, lat = ?4, lon = ?5,
         area_lat = ?6, area_lon = ?7, area_name = ?8, address_details = ?9,
         place_kind = ?10, audience = ?11, seats = ?12, notes = ?13
     WHERE id = ?14`,
  )
    .bind(
      nextDate,
      nextHijriDay,
      body.meetTime ?? row.meet_time,
      nextLat,
      nextLon,
      roundAreaCoord(nextLat),
      roundAreaCoord(nextLon),
      nextAreaName,
      body.addressDetails !== undefined ? body.addressDetails : row.address_details,
      body.placeKind ?? row.place_kind,
      body.audience ?? row.audience,
      body.seats ?? row.seats,
      body.notes !== undefined ? JSON.stringify(body.notes) : row.notes,
      iftarId,
    )
    .run()

  const updated = await fetchIftarRowById(c.env.DB, iftarId)
  const requests = await fetchHostRequests(c.env.DB, iftarId)
  return c.json({
    iftar: buildDetailResponse(updated!, {
      viewerId: authUser.id,
      viewerSeekerKind: bundle.user.seeker_kind,
      requests,
    }),
  })
})

iftarRoutes.post('/iftars/:id/cancel', async (c) => {
  const authUser = c.get('user')!
  const iftarId = parseNumericId(c.req.param('id'))
  const row = await fetchIftarRowById(c.env.DB, iftarId)
  if (!row) {
    throw new AppError(404, 'not_found', 'Iftar not found')
  }
  if (row.host_id !== authUser.id) {
    throw new AppError(403, 'forbidden', 'Only the host can cancel this iftar')
  }
  if (row.status === 'cancelled') {
    return c.json({ ok: true })
  }

  const nowIso = new Date().toISOString()
  await c.env.DB.batch([
    c.env.DB.prepare("UPDATE iftars SET status = 'cancelled' WHERE id = ?1").bind(iftarId),
    c.env.DB.prepare(
      `UPDATE iftar_requests
       SET status = 'cancelled', seen_by_guest = 0, updated_at = ?1
       WHERE iftar_id = ?2 AND status IN ('pending', 'accepted')`,
    ).bind(nowIso, iftarId),
  ])

  return c.json({ ok: true })
})

iftarRoutes.post('/iftars/:id/requests', requestIftarRateLimit, async (c) => {
  const authUser = c.get('user')!
  const idParam = c.req.param('id')
  const body = await parseJsonBody(c, RequestJoinSchema)

  const bundle = await getUserBundle(c.env.DB, authUser.id)
  if (!bundle) {
    throw new AppError(401, 'unauthorized', 'Account not found')
  }
  if (!bundle.user.seeker_kind) {
    throw new AppError(409, 'needs_seeker_kind', 'Choose brother or sister first')
  }

  if (idParam.startsWith('demo_')) {
    if (c.env.DEMO_MODE !== '1' || bundle.settings.ramadan_preview_day === null) {
      throw new AppError(404, 'not_found', 'Iftar not found')
    }
    const demo = reconstructDemoIftar(idParam, bundle.user.tz)
    if (!demo) {
      throw new AppError(404, 'not_found', 'Iftar not found')
    }
    const aud = canJoinAudience(demo.audience, bundle.user.seeker_kind)
    if (!aud.allowed) {
      throw new AppError(409, 'audience_mismatch', 'Audience does not match')
    }
    if (!hasEnoughSeats(demo.seats, demo.seatsTaken, body.people)) {
      throw new AppError(409, 'iftar_full', 'Not enough seats remaining')
    }
    const existingDemo = await getAndAdvanceDemoRequest(c.env.KV, authUser.id, idParam)
    if (existingDemo && existingDemo.status !== 'withdrawn') {
      throw new AppError(409, 'already_requested', 'You already asked to join this iftar')
    }
    const nowIso = new Date().toISOString()
    const record = {
      id: `demoreq_${idParam}`,
      demoId: idParam,
      people: body.people,
      note: body.note ?? null,
      status: 'pending' as const,
      createdAt: nowIso,
      acceptAtMs: Date.now() + DEMO_AUTO_ACCEPT_MS,
      seen: true,
    }
    await saveDemoRequest(c.env.KV, authUser.id, record)
    return c.json(
      {
        request: {
          id: record.id,
          people: record.people,
          note: record.note,
          status: record.status,
          demoAutoAcceptMs: DEMO_AUTO_ACCEPT_MS,
        },
      },
      201,
    )
  }

  const iftarId = parseNumericId(idParam)
  const row = await fetchIftarRowById(c.env.DB, iftarId)
  if (!row || row.status !== 'open') {
    throw new AppError(404, 'not_found', 'Iftar not found or closed')
  }
  if (row.host_id === authUser.id) {
    throw new AppError(409, 'own_iftar', 'You cannot ask to join your own iftar')
  }
  if (await isBlockedBetween(c.env.DB, authUser.id, row.host_id)) {
    throw new AppError(409, 'blocked', 'Cannot request this iftar')
  }
  const aud = canJoinAudience(row.audience, bundle.user.seeker_kind)
  if (!aud.allowed) {
    throw new AppError(409, 'audience_mismatch', 'This iftar is for a different audience')
  }
  if (!hasEnoughSeats(row.seats, row.seats_taken, body.people)) {
    throw new AppError(409, 'iftar_full', 'Not enough seats left')
  }

  const existingReq = await c.env.DB.prepare(
    'SELECT id, status FROM iftar_requests WHERE iftar_id = ?1 AND guest_id = ?2',
  )
    .bind(iftarId, authUser.id)
    .first<{ id: number; status: IftarRequestRow['status'] }>()

  if (existingReq && existingReq.status !== 'withdrawn') {
    throw new AppError(409, 'already_requested', 'You already requested this iftar')
  }

  const [pendingCount, acceptedSameDay] = await Promise.all([
    c.env.DB.prepare(
      "SELECT COUNT(*) AS cnt FROM iftar_requests WHERE guest_id = ?1 AND status = 'pending'",
    )
      .bind(authUser.id)
      .first<{ cnt: number }>(),
    c.env.DB.prepare(
      `SELECT 1 AS yes FROM iftar_requests r
       JOIN iftars i ON i.id = r.iftar_id
       WHERE r.guest_id = ?1 AND r.status = 'accepted' AND i.date = ?2
       LIMIT 1`,
    )
      .bind(authUser.id, row.date)
      .first<{ yes: number }>(),
  ])

  if ((pendingCount?.cnt ?? 0) >= MAX_PENDING_IFTAR_REQUESTS) {
    throw new AppError(409, 'too_many_requests', 'At most 5 pending requests allowed')
  }
  if (acceptedSameDay) {
    throw new AppError(
      409,
      'already_attending_day',
      'You already have an accepted iftar on this day',
    )
  }

  const nowIso = new Date().toISOString()
  let reqId: number
  if (existingReq && existingReq.status === 'withdrawn') {
    await c.env.DB.prepare(
      `UPDATE iftar_requests
       SET people = ?1, note = ?2, status = 'pending', seen_by_host = 0, seen_by_guest = 1, updated_at = ?3
       WHERE id = ?4`,
    )
      .bind(body.people, body.note ?? null, nowIso, existingReq.id)
      .run()
    reqId = existingReq.id
  } else {
    const ins = await c.env.DB.prepare(
      `INSERT INTO iftar_requests (iftar_id, guest_id, people, note, status, created_at, updated_at, seen_by_host, seen_by_guest)
       VALUES (?1, ?2, ?3, ?4, 'pending', ?5, ?5, 0, 1)`,
    )
      .bind(iftarId, authUser.id, body.people, body.note ?? null, nowIso)
      .run()
    reqId = Number(ins.meta.last_row_id)
  }

  return c.json(
    {
      request: {
        id: String(reqId),
        people: body.people,
        note: body.note ?? null,
        status: 'pending' as const,
      },
    },
    201,
  )
})

iftarRoutes.post('/iftars/:id/requests/:rid/accept', async (c) => {
  const authUser = c.get('user')!
  const iftarId = parseNumericId(c.req.param('id'))
  const reqId = parseNumericId(c.req.param('rid'))

  const row = await fetchIftarRowById(c.env.DB, iftarId)
  if (!row || row.host_id !== authUser.id) {
    throw new AppError(403, 'forbidden', 'Host access required')
  }
  if (row.status !== 'open') {
    throw new AppError(409, 'iftar_closed', 'Iftar is not open')
  }

  const req = await c.env.DB.prepare('SELECT * FROM iftar_requests WHERE id = ?1 AND iftar_id = ?2')
    .bind(reqId, iftarId)
    .first<IftarRequestRow>()
  if (!req) {
    throw new AppError(404, 'not_found', 'Request not found')
  }
  if (req.status !== 'pending') {
    throw new AppError(409, 'invalid_request_state', 'Request is no longer pending')
  }

  const nowIso = new Date().toISOString()
  // Update request first only if enough seats remain; then increment seats_taken only if that request is now accepted with this updated_at.
  const results = await c.env.DB.batch([
    c.env.DB.prepare(
      `UPDATE iftar_requests
       SET status = 'accepted', seen_by_host = 1, seen_by_guest = 0, updated_at = ?1
       WHERE id = ?2 AND iftar_id = ?3 AND status = 'pending'
         AND (SELECT seats - seats_taken FROM iftars WHERE id = ?3 AND status = 'open') >= people`,
    ).bind(nowIso, reqId, iftarId),
    c.env.DB.prepare(
      `UPDATE iftars
       SET seats_taken = seats_taken + ?1
       WHERE id = ?2 AND status = 'open'
         AND EXISTS (
           SELECT 1 FROM iftar_requests
           WHERE id = ?3 AND iftar_id = ?2 AND status = 'accepted' AND updated_at = ?4
         )`,
    ).bind(req.people, iftarId, reqId, nowIso),
  ])

  const reqChanges = results[0]?.meta?.changes ?? 0
  if (reqChanges === 0) {
    throw new AppError(409, 'iftar_full', 'Not enough seats left to accept this request')
  }

  return c.json({ ok: true, status: 'accepted' })
})

iftarRoutes.post('/iftars/:id/requests/:rid/decline', async (c) => {
  const authUser = c.get('user')!
  const iftarId = parseNumericId(c.req.param('id'))
  const reqId = parseNumericId(c.req.param('rid'))

  const row = await fetchIftarRowById(c.env.DB, iftarId)
  if (!row || row.host_id !== authUser.id) {
    throw new AppError(403, 'forbidden', 'Host access required')
  }

  const nowIso = new Date().toISOString()
  const upd = await c.env.DB.prepare(
    `UPDATE iftar_requests
     SET status = 'declined', seen_by_host = 1, seen_by_guest = 0, updated_at = ?1
     WHERE id = ?2 AND iftar_id = ?3 AND status = 'pending'`,
  )
    .bind(nowIso, reqId, iftarId)
    .run()

  if ((upd.meta?.changes ?? 0) === 0) {
    throw new AppError(409, 'invalid_request_state', 'Request could not be declined')
  }
  return c.json({ ok: true, status: 'declined' })
})

iftarRoutes.post('/iftars/:id/requests/:rid/remove', async (c) => {
  const authUser = c.get('user')!
  const iftarId = parseNumericId(c.req.param('id'))
  const reqId = parseNumericId(c.req.param('rid'))

  const row = await fetchIftarRowById(c.env.DB, iftarId)
  if (!row || row.host_id !== authUser.id) {
    throw new AppError(403, 'forbidden', 'Host access required')
  }

  const req = await c.env.DB.prepare('SELECT * FROM iftar_requests WHERE id = ?1 AND iftar_id = ?2')
    .bind(reqId, iftarId)
    .first<IftarRequestRow>()
  if (!req || req.status !== 'accepted') {
    throw new AppError(409, 'invalid_request_state', 'Guest is not currently accepted')
  }

  const nowIso = new Date().toISOString()
  await c.env.DB.batch([
    c.env.DB.prepare(
      `UPDATE iftar_requests
       SET status = 'removed', seen_by_host = 1, seen_by_guest = 0, updated_at = ?1
       WHERE id = ?2 AND iftar_id = ?3 AND status = 'accepted'`,
    ).bind(nowIso, reqId, iftarId),
    c.env.DB.prepare(`UPDATE iftars SET seats_taken = MAX(0, seats_taken - ?1) WHERE id = ?2`).bind(
      req.people,
      iftarId,
    ),
  ])

  return c.json({ ok: true, status: 'removed' })
})

iftarRoutes.post('/iftar-requests/:rid/withdraw', async (c) => {
  const authUser = c.get('user')!
  const ridParam = c.req.param('rid')

  if (ridParam.startsWith('demoreq_')) {
    const demoId = ridParam.slice('demoreq_'.length)
    await c.env.KV.delete(demoReqKey(authUser.id, demoId))
    return c.json({ ok: true, status: 'withdrawn' })
  }

  const reqId = parseNumericId(ridParam)
  const req = await c.env.DB.prepare('SELECT * FROM iftar_requests WHERE id = ?1 AND guest_id = ?2')
    .bind(reqId, authUser.id)
    .first<IftarRequestRow>()
  if (!req) {
    throw new AppError(404, 'not_found', 'Request not found')
  }
  if (req.status !== 'pending' && req.status !== 'accepted') {
    throw new AppError(409, 'invalid_request_state', 'Request already closed')
  }

  const nowIso = new Date().toISOString()
  const stmts = [
    c.env.DB.prepare(
      `UPDATE iftar_requests
       SET status = 'withdrawn', seen_by_guest = 1, seen_by_host = 1, updated_at = ?1
       WHERE id = ?2 AND guest_id = ?3`,
    ).bind(nowIso, reqId, authUser.id),
  ]
  if (req.status === 'accepted') {
    stmts.push(
      c.env.DB.prepare(
        `UPDATE iftars SET seats_taken = MAX(0, seats_taken - ?1) WHERE id = ?2`,
      ).bind(req.people, req.iftar_id),
    )
  }

  await c.env.DB.batch(stmts)
  return c.json({ ok: true, status: 'withdrawn' })
})

iftarRoutes.post('/iftars/:id/report', reportIftarRateLimit, async (c) => {
  const authUser = c.get('user')!
  const iftarId = parseNumericId(c.req.param('id'))
  const body = await parseJsonBody(c, ReportIftarSchema)

  const row = await fetchIftarRowById(c.env.DB, iftarId)
  if (!row) {
    throw new AppError(404, 'not_found', 'Iftar not found')
  }
  if (row.host_id === authUser.id && !body.guestId) {
    throw new AppError(400, 'validation_error', 'Specify a guest to report on your own iftar')
  }

  const nowIso = new Date().toISOString()
  const ins = await c.env.DB.prepare(
    `INSERT OR IGNORE INTO iftar_reports (iftar_id, reporter_id, target_user_id, reason, created_at)
     VALUES (?1, ?2, ?3, ?4, ?5)`,
  )
    .bind(iftarId, authUser.id, body.guestId ?? null, body.reason, nowIso)
    .run()

  if ((ins.meta?.changes ?? 0) === 0) {
    throw new AppError(409, 'already_reported', 'You have already reported this iftar')
  }

  await c.env.DB.prepare(
    `UPDATE iftars
     SET report_count = report_count + 1,
         status = CASE WHEN status = 'open' AND report_count + 1 >= 3 THEN 'hidden' ELSE status END
     WHERE id = ?1`,
  )
    .bind(iftarId)
    .run()

  return c.json({ ok: true })
})

iftarRoutes.post('/users/:id/block', async (c) => {
  const authUser = c.get('user')!
  const blockedId = parseNumericId(c.req.param('id'))
  if (blockedId === authUser.id) {
    throw new AppError(400, 'validation_error', 'Cannot block yourself')
  }

  const nowIso = new Date().toISOString()
  await c.env.DB.batch([
    c.env.DB.prepare(
      `INSERT OR IGNORE INTO user_blocks (user_id, blocked_id, created_at) VALUES (?1, ?2, ?3)`,
    ).bind(authUser.id, blockedId, nowIso),
    c.env.DB.prepare(
      `UPDATE iftar_requests
       SET status = 'declined', updated_at = ?1, seen_by_guest = 1
       WHERE status = 'pending' AND (
         (guest_id = ?2 AND iftar_id IN (SELECT id FROM iftars WHERE host_id = ?3))
         OR (guest_id = ?3 AND iftar_id IN (SELECT id FROM iftars WHERE host_id = ?2))
       )`,
    ).bind(nowIso, authUser.id, blockedId),
  ])

  return c.json({ ok: true })
})

iftarRoutes.delete('/users/:id/block', async (c) => {
  const authUser = c.get('user')!
  const blockedId = parseNumericId(c.req.param('id'))
  await c.env.DB.prepare('DELETE FROM user_blocks WHERE user_id = ?1 AND blocked_id = ?2')
    .bind(authUser.id, blockedId)
    .run()
  return c.json({ ok: true })
})

iftarRoutes.get('/admin/reports', async (c) => {
  requireAdmin(c)
  const rows = await c.env.DB.prepare(
    `SELECT i.id, i.host_id, i.area_name, i.date, i.status, i.report_count,
            ${HOST_DISPLAY_NAME_SQL} AS host_name
     FROM iftars i
     JOIN users u ON u.id = i.host_id
     WHERE i.report_count > 0
     ORDER BY i.report_count DESC, i.created_at DESC
     LIMIT 50`,
  ).all<{
    id: number
    host_id: number
    area_name: string
    date: string
    status: string
    report_count: number
    host_name: string
  }>()

  return c.json({ reports: rows.results })
})

iftarRoutes.post('/admin/iftars/:id/restore', async (c) => {
  requireAdmin(c)
  const iftarId = parseNumericId(c.req.param('id'))
  await c.env.DB.batch([
    c.env.DB.prepare("UPDATE iftars SET status = 'open', report_count = 0 WHERE id = ?1").bind(
      iftarId,
    ),
    c.env.DB.prepare('DELETE FROM iftar_reports WHERE iftar_id = ?1').bind(iftarId),
  ])
  return c.json({ ok: true })
})

iftarRoutes.post('/admin/iftars/:id/remove', async (c) => {
  requireAdmin(c)
  const iftarId = parseNumericId(c.req.param('id'))
  const nowIso = new Date().toISOString()
  await c.env.DB.batch([
    c.env.DB.prepare("UPDATE iftars SET status = 'cancelled' WHERE id = ?1").bind(iftarId),
    c.env.DB.prepare(
      `UPDATE iftar_requests
       SET status = 'cancelled', seen_by_guest = 0, updated_at = ?1
       WHERE iftar_id = ?2 AND status IN ('pending', 'accepted')`,
    ).bind(nowIso, iftarId),
  ])
  return c.json({ ok: true })
})
