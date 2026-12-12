import { Hono } from 'hono'
import * as v from 'valibot'
import {
  CIRCLE_DAILY_ENCOURAGE_CAP,
  CIRCLE_MAX_MEMBERS,
  CIRCLE_MAX_PER_USER,
  CIRCLE_NAME_MAX,
  CIRCLE_NAME_MIN,
  CIRCLE_NEARBY_RADIUS_KM,
  CIRCLE_REPORTS_TO_HIDE,
  ENCOURAGEMENT_PHRASES,
} from '@shared/circles'
import { approximateKm, haversineKm, roundAreaCoord } from '@shared/iftar'
import type { CircleInvitePreview, CircleNearbyItem, CirclePurpose, Lang } from '@shared/types'
import { requireAuth } from '../auth/middleware'
import {
  addMemberAtomic,
  type CircleRow,
  generateInviteCode,
  listMyCircles,
  loadCircleBoard,
} from '../db/circles'
import { getUserBundle } from '../db/users'
import { resolveUserDates } from '../db/xp'
import type { WorkerEnv } from '../env'
import { AppError } from '../lib/errors'
import { rateLimitMiddleware } from '../lib/rateLimit'
import { parseJsonBody } from '../lib/validate'

const CreateCircleSchema = v.object({
  name: v.pipe(v.string(), v.trim(), v.minLength(CIRCLE_NAME_MIN), v.maxLength(CIRCLE_NAME_MAX)),
  purpose: v.picklist(['friends', 'family', 'class']),
})

const JoinCircleSchema = v.object({
  code: v.pipe(v.string(), v.trim(), v.minLength(4), v.maxLength(24)),
})

const UpdateCircleSchema = v.object({
  name: v.optional(
    v.pipe(v.string(), v.trim(), v.minLength(CIRCLE_NAME_MIN), v.maxLength(CIRCLE_NAME_MAX)),
  ),
  purpose: v.optional(v.picklist(['friends', 'family', 'class'])),
})

const NearbySettingSchema = v.object({
  on: v.boolean(),
  location: v.optional(
    v.object({
      lat: v.pipe(v.number(), v.minValue(-90), v.maxValue(90)),
      lon: v.pipe(v.number(), v.minValue(-180), v.maxValue(180)),
    }),
  ),
})

const EncourageSchema = v.object({
  recipientId: v.pipe(v.number(), v.integer(), v.minValue(1)),
  phraseId: v.picklist(ENCOURAGEMENT_PHRASES),
})

export const circleRoutes = new Hono<WorkerEnv>()

const authGuard = requireAuth()
const defaultRateLimit = rateLimitMiddleware({
  bucket: 'api_default',
  limit: 60,
  windowSeconds: 60,
})

circleRoutes.use('/circles', authGuard, defaultRateLimit)
circleRoutes.use('/circles/*', authGuard, defaultRateLimit)

function parseCircleId(raw: string): number {
  const n = Number(raw)
  if (!Number.isInteger(n) || n < 1) {
    throw new AppError(400, 'validation_error', 'Invalid circle id')
  }
  return n
}

async function requireMember(db: D1Database, circleId: number, userId: number): Promise<CircleRow> {
  const [circle, member] = await Promise.all([
    db.prepare('SELECT * FROM circles WHERE id = ?1').bind(circleId).first<CircleRow>(),
    db
      .prepare('SELECT 1 AS ok FROM circle_members WHERE circle_id = ?1 AND user_id = ?2')
      .bind(circleId, userId)
      .first<{ ok: number }>(),
  ])
  if (!circle || !member) {
    throw new AppError(404, 'circle_not_found', 'Circle not found.')
  }
  return circle
}

circleRoutes.get('/circles', async (c) => {
  const authUser = c.get('user')!
  const bundle = await getUserBundle(c.env.DB, authUser.id)
  if (!bundle) {
    throw new AppError(404, 'user_not_found', 'Account not found.')
  }
  const { dates } = resolveUserDates(c.env, bundle.user.tz, bundle.settings)
  const circles = await listMyCircles(c.env.DB, authUser.id, dates.localDate)
  return c.json({ circles })
})

circleRoutes.post('/circles', async (c) => {
  const authUser = c.get('user')!
  const body = await parseJsonBody(c, CreateCircleSchema)

  const countRow = await c.env.DB.prepare(
    'SELECT COUNT(*) AS cnt FROM circle_members WHERE user_id = ?1',
  )
    .bind(authUser.id)
    .first<{ cnt: number }>()
  if ((countRow?.cnt ?? 0) >= CIRCLE_MAX_PER_USER) {
    throw new AppError(409, 'too_many_circles', 'You can be in at most 5 circles.')
  }

  const nowIso = new Date().toISOString()
  let createdId: number | null = null

  for (let attempt = 0; attempt < 3; attempt++) {
    const inviteCode = generateInviteCode()
    try {
      const inserted = await c.env.DB.prepare(
        `INSERT INTO circles (name, purpose, owner_id, invite_code, member_count, discoverable, created_at)
         SELECT ?1, ?2, ?3, ?4, 1, 0, ?5
         WHERE (SELECT COUNT(*) FROM circle_members WHERE user_id = ?3) < ?6`,
      )
        .bind(body.name, body.purpose, authUser.id, inviteCode, nowIso, CIRCLE_MAX_PER_USER)
        .run()

      if ((inserted.meta.changes ?? 0) === 0) {
        throw new AppError(409, 'too_many_circles', 'You can be in at most 5 circles.')
      }

      createdId = Number(inserted.meta.last_row_id)
      await c.env.DB.prepare(
        'INSERT INTO circle_members (circle_id, user_id, joined_at) VALUES (?1, ?2, ?3)',
      )
        .bind(createdId, authUser.id, nowIso)
        .run()
      break
    } catch (err) {
      if (err instanceof AppError) throw err
      if (attempt === 2) throw err
    }
  }

  const bundle = await getUserBundle(c.env.DB, authUser.id)
  const circle = await c.env.DB.prepare('SELECT * FROM circles WHERE id = ?1')
    .bind(createdId!)
    .first<CircleRow>()
  const { dates } = resolveUserDates(c.env, bundle!.user.tz, bundle!.settings)
  const board = await loadCircleBoard(
    c.env.DB,
    circle!,
    authUser.id,
    bundle!.user.lang as Lang,
    dates.localDate,
  )
  return c.json({ circle: board }, 201)
})

circleRoutes.get('/circles/invite/:code', async (c) => {
  const authUser = c.get('user')!
  const code = c.req.param('code').trim().toUpperCase()
  const circle = await c.env.DB.prepare(
    'SELECT id, name, purpose, member_count FROM circles WHERE UPPER(invite_code) = ?1',
  )
    .bind(code)
    .first<{ id: number; name: string; purpose: CirclePurpose; member_count: number }>()

  if (!circle) {
    throw new AppError(404, 'circle_not_found', 'Invite link is invalid or expired.')
  }

  const member = await c.env.DB.prepare(
    'SELECT 1 AS ok FROM circle_members WHERE circle_id = ?1 AND user_id = ?2',
  )
    .bind(circle.id, authUser.id)
    .first<{ ok: number }>()

  const preview: CircleInvitePreview = {
    id: circle.id,
    name: circle.name,
    purpose: circle.purpose,
    memberCount: circle.member_count,
    full: circle.member_count >= CIRCLE_MAX_MEMBERS,
    alreadyMember: Boolean(member),
  }
  return c.json(preview)
})

circleRoutes.post('/circles/join', async (c) => {
  const authUser = c.get('user')!
  const body = await parseJsonBody(c, JoinCircleSchema)
  const code = body.code.toUpperCase()

  const circle = await c.env.DB.prepare('SELECT * FROM circles WHERE UPPER(invite_code) = ?1')
    .bind(code)
    .first<CircleRow>()
  if (!circle) {
    throw new AppError(404, 'circle_not_found', 'Invite link is invalid or expired.')
  }

  const nowIso = new Date().toISOString()
  await addMemberAtomic(c.env.DB, circle.id, authUser.id, nowIso)

  const bundle = await getUserBundle(c.env.DB, authUser.id)
  const { dates } = resolveUserDates(c.env, bundle!.user.tz, bundle!.settings)
  const board = await loadCircleBoard(
    c.env.DB,
    circle,
    authUser.id,
    bundle!.user.lang as Lang,
    dates.localDate,
  )
  return c.json({ circle: board })
})

circleRoutes.get('/circles/nearby', async (c) => {
  const authUser = c.get('user')!
  const lat = Number(c.req.query('lat'))
  const lon = Number(c.req.query('lon'))
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lon) ||
    lat < -90 ||
    lat > 90 ||
    lon < -180 ||
    lon > 180
  ) {
    throw new AppError(400, 'validation_error', 'Valid lat and lon are required.')
  }

  const latDelta = CIRCLE_NEARBY_RADIUS_KM / 111
  const cosLat = Math.max(0.2, Math.cos((lat * Math.PI) / 180))
  const lonDelta = CIRCLE_NEARBY_RADIUS_KM / (111 * cosLat)

  const [rowsRes, myMemberships, myRequests] = await Promise.all([
    c.env.DB.prepare(
      `SELECT id, name, purpose, member_count, lat, lon
       FROM circles
       WHERE discoverable = 1
         AND hidden = 0
         AND id NOT IN (SELECT circle_id FROM circle_reports WHERE user_id = ?5)
         AND purpose IN ('friends', 'class')
         AND lat IS NOT NULL AND lon IS NOT NULL
         AND lat BETWEEN ?1 AND ?2
         AND lon BETWEEN ?3 AND ?4
       LIMIT 60`,
    )
      .bind(lat - latDelta, lat + latDelta, lon - lonDelta, lon + lonDelta, authUser.id)
      .all<{
        id: number
        name: string
        purpose: 'friends' | 'class'
        member_count: number
        lat: number
        lon: number
      }>(),
    c.env.DB.prepare('SELECT circle_id FROM circle_members WHERE user_id = ?1')
      .bind(authUser.id)
      .all<{ circle_id: number }>(),
    c.env.DB.prepare('SELECT circle_id FROM circle_requests WHERE user_id = ?1')
      .bind(authUser.id)
      .all<{ circle_id: number }>(),
  ])

  const memberSet = new Set(myMemberships.results.map((r) => r.circle_id))
  const requestSet = new Set(myRequests.results.map((r) => r.circle_id))

  const circles: CircleNearbyItem[] = []
  for (const row of rowsRes.results) {
    const dist = haversineKm(lat, lon, row.lat, row.lon)
    if (dist <= CIRCLE_NEARBY_RADIUS_KM) {
      circles.push({
        id: row.id,
        name: row.name,
        purpose: row.purpose,
        memberCount: row.member_count,
        distanceKm: approximateKm(dist),
        requested: requestSet.has(row.id),
        alreadyMember: memberSet.has(row.id),
      })
    }
  }

  circles.sort((a, b) => a.distanceKm - b.distanceKm)
  return c.json({ circles })
})

circleRoutes.get('/circles/:id', async (c) => {
  const authUser = c.get('user')!
  const circleId = parseCircleId(c.req.param('id'))
  const circle = await requireMember(c.env.DB, circleId, authUser.id)
  const bundle = await getUserBundle(c.env.DB, authUser.id)
  const { dates } = resolveUserDates(c.env, bundle!.user.tz, bundle!.settings)
  const board = await loadCircleBoard(
    c.env.DB,
    circle,
    authUser.id,
    bundle!.user.lang as Lang,
    dates.localDate,
  )
  return c.json({ circle: board })
})

circleRoutes.patch('/circles/:id', async (c) => {
  const authUser = c.get('user')!
  const circleId = parseCircleId(c.req.param('id'))
  const body = await parseJsonBody(c, UpdateCircleSchema)

  const circle = await requireMember(c.env.DB, circleId, authUser.id)
  if (circle.owner_id !== authUser.id) {
    throw new AppError(403, 'forbidden', 'Only the owner can edit this circle.')
  }

  const nextName = body.name ?? circle.name
  const nextPurpose = body.purpose ?? circle.purpose
  const clearDiscoverable = nextPurpose === 'family' ? 0 : circle.discoverable
  const nextLat = nextPurpose === 'family' ? null : circle.lat
  const nextLon = nextPurpose === 'family' ? null : circle.lon

  await c.env.DB.prepare(
    `UPDATE circles
     SET name = ?1, purpose = ?2, discoverable = ?3, lat = ?4, lon = ?5
     WHERE id = ?6`,
  )
    .bind(nextName, nextPurpose, clearDiscoverable, nextLat, nextLon, circleId)
    .run()

  const updated = await c.env.DB.prepare('SELECT * FROM circles WHERE id = ?1')
    .bind(circleId)
    .first<CircleRow>()
  const bundle = await getUserBundle(c.env.DB, authUser.id)
  const { dates } = resolveUserDates(c.env, bundle!.user.tz, bundle!.settings)
  const board = await loadCircleBoard(
    c.env.DB,
    updated!,
    authUser.id,
    bundle!.user.lang as Lang,
    dates.localDate,
  )
  return c.json({ circle: board })
})

circleRoutes.post('/circles/:id/invite', async (c) => {
  const authUser = c.get('user')!
  const circleId = parseCircleId(c.req.param('id'))
  const circle = await requireMember(c.env.DB, circleId, authUser.id)
  if (circle.owner_id !== authUser.id) {
    throw new AppError(403, 'forbidden', 'Only the owner can reset the invite link.')
  }

  const inviteCode = generateInviteCode()
  await c.env.DB.prepare('UPDATE circles SET invite_code = ?1 WHERE id = ?2')
    .bind(inviteCode, circleId)
    .run()

  return c.json({ inviteCode })
})

circleRoutes.delete('/circles/:id/members/:uid', async (c) => {
  const authUser = c.get('user')!
  const circleId = parseCircleId(c.req.param('id'))
  const targetUid = parseCircleId(c.req.param('uid'))

  const circle = await requireMember(c.env.DB, circleId, authUser.id)
  if (circle.owner_id !== authUser.id) {
    throw new AppError(403, 'forbidden', 'Only the owner can remove members.')
  }
  if (targetUid === authUser.id) {
    throw new AppError(400, 'validation_error', 'Use leave to exit the circle.')
  }

  await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM circle_members WHERE circle_id = ?1 AND user_id = ?2').bind(
      circleId,
      targetUid,
    ),
    c.env.DB.prepare(
      'UPDATE circles SET member_count = (SELECT COUNT(*) FROM circle_members WHERE circle_id = ?1) WHERE id = ?1',
    ).bind(circleId),
  ])

  return c.body(null, 204)
})

circleRoutes.post('/circles/:id/leave', async (c) => {
  const authUser = c.get('user')!
  const circleId = parseCircleId(c.req.param('id'))
  const circle = await requireMember(c.env.DB, circleId, authUser.id)

  const nextOwner = await c.env.DB.prepare(
    `SELECT user_id FROM circle_members
     WHERE circle_id = ?1 AND user_id != ?2
     ORDER BY joined_at ASC, user_id ASC
     LIMIT 1`,
  )
    .bind(circleId, authUser.id)
    .first<{ user_id: number }>()

  if (!nextOwner) {
    await c.env.DB.prepare('DELETE FROM circles WHERE id = ?1').bind(circleId).run()
    return c.body(null, 204)
  }

  const stmts: D1PreparedStatement[] = []
  if (circle.owner_id === authUser.id) {
    stmts.push(
      c.env.DB.prepare('UPDATE circles SET owner_id = ?1 WHERE id = ?2').bind(
        nextOwner.user_id,
        circleId,
      ),
    )
  }
  stmts.push(
    c.env.DB.prepare('DELETE FROM circle_members WHERE circle_id = ?1 AND user_id = ?2').bind(
      circleId,
      authUser.id,
    ),
    c.env.DB.prepare(
      'UPDATE circles SET member_count = (SELECT COUNT(*) FROM circle_members WHERE circle_id = ?1) WHERE id = ?1',
    ).bind(circleId),
  )

  await c.env.DB.batch(stmts)
  return c.body(null, 204)
})

circleRoutes.put('/circles/:id/nearby', async (c) => {
  const authUser = c.get('user')!
  const circleId = parseCircleId(c.req.param('id'))
  const body = await parseJsonBody(c, NearbySettingSchema)

  const circle = await requireMember(c.env.DB, circleId, authUser.id)
  if (circle.owner_id !== authUser.id) {
    throw new AppError(403, 'forbidden', 'Only the owner can change discovery settings.')
  }
  if (body.on && circle.purpose === 'family') {
    throw new AppError(400, 'family_not_discoverable', 'Family circles cannot be listed publicly.')
  }

  if (!body.on) {
    await c.env.DB.prepare(
      'UPDATE circles SET discoverable = 0, lat = NULL, lon = NULL WHERE id = ?1',
    )
      .bind(circleId)
      .run()
    return c.json({ discoverable: false })
  }

  if (!body.location) {
    throw new AppError(
      400,
      'validation_error',
      'Location is required to make a circle discoverable.',
    )
  }

  const areaLat = roundAreaCoord(body.location.lat)
  const areaLon = roundAreaCoord(body.location.lon)
  await c.env.DB.prepare('UPDATE circles SET discoverable = 1, lat = ?1, lon = ?2 WHERE id = ?3')
    .bind(areaLat, areaLon, circleId)
    .run()

  return c.json({ discoverable: true })
})

circleRoutes.post('/circles/:id/request', async (c) => {
  const authUser = c.get('user')!
  const circleId = parseCircleId(c.req.param('id'))

  const circle = await c.env.DB.prepare('SELECT * FROM circles WHERE id = ?1')
    .bind(circleId)
    .first<CircleRow>()
  if (!circle || circle.discoverable !== 1 || circle.purpose === 'family') {
    throw new AppError(404, 'circle_not_found', 'Circle not found.')
  }
  if (circle.member_count >= CIRCLE_MAX_MEMBERS) {
    throw new AppError(409, 'circle_full', 'This circle is full.')
  }

  const [existing, countRow] = await Promise.all([
    c.env.DB.prepare('SELECT 1 AS ok FROM circle_members WHERE circle_id = ?1 AND user_id = ?2')
      .bind(circleId, authUser.id)
      .first<{ ok: number }>(),
    c.env.DB.prepare('SELECT COUNT(*) AS cnt FROM circle_members WHERE user_id = ?1')
      .bind(authUser.id)
      .first<{ cnt: number }>(),
  ])

  if (existing) {
    throw new AppError(409, 'already_member', 'You are already in this circle.')
  }
  if ((countRow?.cnt ?? 0) >= CIRCLE_MAX_PER_USER) {
    throw new AppError(409, 'too_many_circles', 'You can be in at most 5 circles.')
  }

  await c.env.DB.prepare(
    `INSERT OR IGNORE INTO circle_requests (circle_id, user_id, requested_at)
     VALUES (?1, ?2, ?3)`,
  )
    .bind(circleId, authUser.id, new Date().toISOString())
    .run()

  return c.json({ ok: true })
})

circleRoutes.post('/circles/:id/requests/:uid/approve', async (c) => {
  const authUser = c.get('user')!
  const circleId = parseCircleId(c.req.param('id'))
  const targetUid = parseCircleId(c.req.param('uid'))

  const circle = await requireMember(c.env.DB, circleId, authUser.id)
  if (circle.owner_id !== authUser.id) {
    throw new AppError(403, 'forbidden', 'Only the owner can approve requests.')
  }

  const req = await c.env.DB.prepare(
    'SELECT 1 AS ok FROM circle_requests WHERE circle_id = ?1 AND user_id = ?2',
  )
    .bind(circleId, targetUid)
    .first<{ ok: number }>()
  if (!req) {
    throw new AppError(404, 'request_not_found', 'Join request not found.')
  }

  await addMemberAtomic(c.env.DB, circleId, targetUid, new Date().toISOString())
  await c.env.DB.prepare('DELETE FROM circle_requests WHERE circle_id = ?1 AND user_id = ?2')
    .bind(circleId, targetUid)
    .run()

  return c.body(null, 204)
})

circleRoutes.post('/circles/:id/requests/:uid/decline', async (c) => {
  const authUser = c.get('user')!
  const circleId = parseCircleId(c.req.param('id'))
  const targetUid = parseCircleId(c.req.param('uid'))

  const circle = await requireMember(c.env.DB, circleId, authUser.id)
  if (circle.owner_id !== authUser.id) {
    throw new AppError(403, 'forbidden', 'Only the owner can decline requests.')
  }

  await c.env.DB.prepare('DELETE FROM circle_requests WHERE circle_id = ?1 AND user_id = ?2')
    .bind(circleId, targetUid)
    .run()

  return c.body(null, 204)
})

/** A member sends another member one pre-written encouragement a day. */
circleRoutes.post('/circles/:id/encourage', async (c) => {
  const authUser = c.get('user')!
  const circleId = parseCircleId(c.req.param('id'))
  const body = await parseJsonBody(c, EncourageSchema)
  if (body.recipientId === authUser.id) {
    throw new AppError(400, 'cannot_encourage_self', 'Choose another member.')
  }
  await requireMember(c.env.DB, circleId, authUser.id)
  const recipient = await c.env.DB.prepare(
    'SELECT 1 AS ok FROM circle_members WHERE circle_id = ?1 AND user_id = ?2',
  )
    .bind(circleId, body.recipientId)
    .first<{ ok: number }>()
  if (!recipient) throw new AppError(404, 'member_not_found', 'Member not found.')

  const bundle = await getUserBundle(c.env.DB, authUser.id)
  const { localDate } = resolveUserDates(c.env, bundle!.user.tz, bundle!.settings).dates
  const result = await c.env.DB.prepare(
    `INSERT INTO encouragements (recipient_id, local_date, sender_id, phrase_id, sent_at)
     SELECT ?1, ?2, ?3, ?4, ?5
     WHERE (SELECT COUNT(*) FROM encouragements WHERE recipient_id = ?1 AND local_date = ?2) < ?6
     ON CONFLICT DO NOTHING`,
  )
    .bind(
      body.recipientId,
      localDate,
      authUser.id,
      body.phraseId,
      new Date().toISOString(),
      CIRCLE_DAILY_ENCOURAGE_CAP,
    )
    .run()
  if (result.meta.changes === 0) {
    const mine = await c.env.DB.prepare(
      'SELECT 1 AS ok FROM encouragements WHERE recipient_id = ?1 AND local_date = ?2 AND sender_id = ?3',
    )
      .bind(body.recipientId, localDate, authUser.id)
      .first<{ ok: number }>()
    throw mine
      ? new AppError(409, 'already_encouraged', 'You already encouraged this member today.')
      : new AppError(409, 'inbox_full', 'This member has had enough encouragement today.')
  }
  return c.json({ ok: true })
})

/** Anyone but the owner can report a circle listed nearby once; enough reports hide it. */
circleRoutes.post('/circles/:id/report', async (c) => {
  const authUser = c.get('user')!
  const circleId = parseCircleId(c.req.param('id'))
  const circle = await c.env.DB.prepare('SELECT owner_id, discoverable FROM circles WHERE id = ?1')
    .bind(circleId)
    .first<{ owner_id: number; discoverable: number }>()
  if (!circle || circle.discoverable !== 1) {
    throw new AppError(404, 'circle_not_found', 'Circle not found.')
  }
  if (circle.owner_id === authUser.id) {
    throw new AppError(400, 'cannot_report_own', 'You cannot report your own circle.')
  }
  await c.env.DB.batch([
    c.env.DB.prepare(
      'INSERT INTO circle_reports (circle_id, user_id, reported_at) VALUES (?1, ?2, ?3) ON CONFLICT DO NOTHING',
    ).bind(circleId, authUser.id, new Date().toISOString()),
    c.env.DB.prepare(
      `UPDATE circles SET hidden = 1
       WHERE id = ?1 AND (SELECT COUNT(*) FROM circle_reports WHERE circle_id = ?1) >= ?2`,
    ).bind(circleId, CIRCLE_REPORTS_TO_HIDE),
  ])
  return c.json({ reported: true })
})
