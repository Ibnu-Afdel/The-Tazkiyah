import {
  CIRCLE_DAILY_ENCOURAGE_CAP,
  CIRCLE_MAX_MEMBERS,
  CIRCLE_MAX_PER_USER,
  computeCircleWeeklyGoal,
  type EncouragementPhrase,
  getWeekBounds,
} from '@shared/circles'
import type {
  CircleDetailResponse,
  CircleMemberItem,
  CirclePurpose,
  CircleSummary,
  Lang,
  NameMode,
} from '@shared/types'
import { resolveBoardName } from './users'
import { AppError } from '../lib/errors'

const INVITE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

export function generateInviteCode(length = 8): string {
  const bytes = new Uint8Array(length)
  crypto.getRandomValues(bytes)
  let out = ''
  for (let i = 0; i < length; i++) {
    out += INVITE_ALPHABET[bytes[i]! % INVITE_ALPHABET.length]!
  }
  return out
}

export interface CircleRow {
  id: number
  name: string
  purpose: CirclePurpose
  owner_id: number
  invite_code: string
  member_count: number
  discoverable: number
  lat: number | null
  lon: number | null
  created_at: string
}

export async function addMemberAtomic(
  db: D1Database,
  circleId: number,
  userId: number,
  nowIso: string,
): Promise<void> {
  const results = await db.batch([
    db
      .prepare(
        `INSERT INTO circle_members (circle_id, user_id, joined_at)
         SELECT ?1, ?2, ?3
         WHERE NOT EXISTS (
           SELECT 1 FROM circle_members WHERE circle_id = ?1 AND user_id = ?2
         )
         AND (SELECT COUNT(*) FROM circle_members WHERE user_id = ?2) < ?4
         AND (SELECT member_count FROM circles WHERE id = ?1) < ?5`,
      )
      .bind(circleId, userId, nowIso, CIRCLE_MAX_PER_USER, CIRCLE_MAX_MEMBERS),
    db
      .prepare(
        `UPDATE circles
         SET member_count = (SELECT COUNT(*) FROM circle_members WHERE circle_id = ?1)
         WHERE id = ?1`,
      )
      .bind(circleId),
  ])

  const insertedChanges = results[0]?.meta.changes ?? 0
  if (insertedChanges === 1) {
    return
  }

  const [existing, countRow, circleRow] = await Promise.all([
    db
      .prepare('SELECT 1 AS ok FROM circle_members WHERE circle_id = ?1 AND user_id = ?2')
      .bind(circleId, userId)
      .first<{ ok: number }>(),
    db
      .prepare('SELECT COUNT(*) AS cnt FROM circle_members WHERE user_id = ?1')
      .bind(userId)
      .first<{ cnt: number }>(),
    db
      .prepare('SELECT member_count FROM circles WHERE id = ?1')
      .bind(circleId)
      .first<{ member_count: number }>(),
  ])

  if (existing) {
    throw new AppError(409, 'already_member', 'You are already in this circle.')
  }
  if (!circleRow) {
    throw new AppError(404, 'circle_not_found', 'Circle not found.')
  }
  if (circleRow.member_count >= CIRCLE_MAX_MEMBERS) {
    throw new AppError(409, 'circle_full', 'This circle is full.')
  }
  if ((countRow?.cnt ?? 0) >= CIRCLE_MAX_PER_USER) {
    throw new AppError(409, 'too_many_circles', 'You can be in at most 5 circles.')
  }
  throw new AppError(409, 'join_failed', 'Could not join circle.')
}

export async function loadCircleBoard(
  db: D1Database,
  circle: CircleRow,
  viewerId: number,
  viewerLang: Lang,
  todayLocalDate: string,
): Promise<CircleDetailResponse> {
  const { weekStart, weekEnd } = getWeekBounds(todayLocalDate)

  const [membersRes, reqsRes, encRes] = await Promise.all([
    db
      .prepare(
        `SELECT m.user_id, m.joined_at,
                u.name_mode, u.nickname, u.alias,
                q.display_name AS quran_name,
                COALESCE(st.daily_goal, 30) AS daily_goal,
                COALESCE(SUM(CASE WHEN d.local_date BETWEEN ?2 AND ?3 THEN d.xp ELSE 0 END), 0) AS weekly_xp,
                COALESCE(MAX(CASE WHEN d.local_date = ?4 AND d.status = 'met' THEN 1 ELSE 0 END), 0) AS done_today
         FROM circle_members m
         JOIN users u ON u.id = m.user_id
         LEFT JOIN settings st ON st.user_id = m.user_id
         LEFT JOIN identities q ON q.user_id = m.user_id AND q.provider = 'quran'
         LEFT JOIN day_log d ON d.user_id = m.user_id AND d.local_date BETWEEN ?2 AND ?3
         WHERE m.circle_id = ?1
         GROUP BY m.user_id
         ORDER BY weekly_xp DESC, m.joined_at ASC, m.user_id ASC`,
      )
      .bind(circle.id, weekStart, weekEnd, todayLocalDate)
      .all<{
        user_id: number
        joined_at: string
        name_mode: NameMode
        nickname: string | null
        alias: string
        quran_name: string | null
        daily_goal: number
        weekly_xp: number
        done_today: number
      }>(),
    circle.owner_id === viewerId
      ? db
          .prepare(
            `SELECT r.user_id, r.requested_at,
                    u.name_mode, u.nickname, u.alias,
                    q.display_name AS quran_name
             FROM circle_requests r
             JOIN users u ON u.id = r.user_id
             LEFT JOIN identities q ON q.user_id = r.user_id AND q.provider = 'quran'
             WHERE r.circle_id = ?1
             ORDER BY r.requested_at ASC`,
          )
          .bind(circle.id)
          .all<{
            user_id: number
            requested_at: string
            name_mode: NameMode
            nickname: string | null
            alias: string
            quran_name: string | null
          }>()
      : Promise.resolve({ results: [] }),
    db
      .prepare(
        `SELECT e.recipient_id, e.sender_id, e.phrase_id
         FROM encouragements e
         JOIN circle_members m ON m.circle_id = ?1 AND m.user_id = e.recipient_id
         WHERE e.local_date = ?2
         ORDER BY e.sent_at ASC`,
      )
      .bind(circle.id, todayLocalDate)
      .all<{ recipient_id: number; sender_id: number; phrase_id: EncouragementPhrase }>(),
  ])

  const received = new Map<number, number>()
  const sentByViewer = new Set<number>()
  for (const e of encRes.results) {
    received.set(e.recipient_id, (received.get(e.recipient_id) ?? 0) + 1)
    if (e.sender_id === viewerId) sentByViewer.add(e.recipient_id)
  }

  const members: CircleMemberItem[] = membersRes.results.map((r, idx) => ({
    userId: r.user_id,
    name: resolveBoardName(
      { id: r.user_id, name_mode: r.name_mode, nickname: r.nickname, alias: r.alias },
      viewerLang,
      r.quran_name,
    ),
    rank: idx + 1,
    weeklyXp: r.weekly_xp,
    doneToday: r.done_today === 1,
    dailyGoal: r.daily_goal,
    isMe: r.user_id === viewerId,
    isOwner: r.user_id === circle.owner_id,
    encouragedToday: sentByViewer.has(r.user_id),
    inboxFull: (received.get(r.user_id) ?? 0) >= CIRCLE_DAILY_ENCOURAGE_CAP,
  }))
  const nameById = new Map(members.map((m) => [m.userId, m.name]))

  const weeklyGoal = computeCircleWeeklyGoal(members.map((m) => m.dailyGoal))
  const weeklyXp = members.reduce((sum, m) => sum + m.weeklyXp, 0)

  return {
    id: circle.id,
    name: circle.name,
    purpose: circle.purpose,
    memberCount: members.length,
    isOwner: circle.owner_id === viewerId,
    inviteCode: circle.owner_id === viewerId ? circle.invite_code : null,
    discoverable: circle.discoverable === 1,
    weeklyGoal,
    weeklyXp,
    members,
    encouragements: encRes.results
      .filter((e) => e.recipient_id === viewerId)
      .map((e) => ({ phraseId: e.phrase_id, fromName: nameById.get(e.sender_id) ?? '' })),
    pendingRequests: reqsRes.results.map((r) => ({
      userId: r.user_id,
      name: resolveBoardName(
        { id: r.user_id, name_mode: r.name_mode, nickname: r.nickname, alias: r.alias },
        viewerLang,
        r.quran_name,
      ),
      requestedAt: r.requested_at,
    })),
  }
}

export async function listMyCircles(
  db: D1Database,
  userId: number,
  todayLocalDate: string,
): Promise<CircleSummary[]> {
  const { weekStart, weekEnd } = getWeekBounds(todayLocalDate)

  const myRes = await db
    .prepare(
      `SELECT c.id, c.name, c.purpose, c.owner_id, c.member_count, c.discoverable
       FROM circle_members cm
       JOIN circles c ON c.id = cm.circle_id
       WHERE cm.user_id = ?1
       ORDER BY c.created_at DESC, c.id DESC`,
    )
    .bind(userId)
    .all<{
      id: number
      name: string
      purpose: CirclePurpose
      owner_id: number
      member_count: number
      discoverable: number
    }>()

  const summaries: CircleSummary[] = []
  for (const c of myRes.results) {
    const membersRes = await db
      .prepare(
        `SELECT m.user_id,
                COALESCE(st.daily_goal, 30) AS daily_goal,
                COALESCE(SUM(CASE WHEN d.local_date BETWEEN ?2 AND ?3 THEN d.xp ELSE 0 END), 0) AS weekly_xp
         FROM circle_members m
         LEFT JOIN settings st ON st.user_id = m.user_id
         LEFT JOIN day_log d ON d.user_id = m.user_id AND d.local_date BETWEEN ?2 AND ?3
         WHERE m.circle_id = ?1
         GROUP BY m.user_id
         ORDER BY weekly_xp DESC, m.joined_at ASC, m.user_id ASC`,
      )
      .bind(c.id, weekStart, weekEnd)
      .all<{ user_id: number; daily_goal: number; weekly_xp: number }>()

    const myIdx = membersRes.results.findIndex((m) => m.user_id === userId)
    summaries.push({
      id: c.id,
      name: c.name,
      purpose: c.purpose,
      memberCount: membersRes.results.length,
      isOwner: c.owner_id === userId,
      myRank: myIdx >= 0 ? myIdx + 1 : 1,
      goal: computeCircleWeeklyGoal(membersRes.results.map((m) => m.daily_goal)),
      weeklyXp: membersRes.results.reduce((s, m) => s + m.weekly_xp, 0),
      discoverable: c.discoverable === 1,
    })
  }

  return summaries
}

/**
 * Prepares D1 statements to hand off ownership (to earliest member) or delete empty circles
 * before deleting a user account, and decrements member_count on circles the user belongs to.
 */
export async function prepareCircleDeleteCleanup(
  db: D1Database,
  userId: number,
): Promise<D1PreparedStatement[]> {
  const [ownedRes, joinedRes] = await Promise.all([
    db.prepare('SELECT id FROM circles WHERE owner_id = ?1').bind(userId).all<{ id: number }>(),
    db
      .prepare('SELECT circle_id FROM circle_members WHERE user_id = ?1')
      .bind(userId)
      .all<{ circle_id: number }>(),
  ])

  const stmts: D1PreparedStatement[] = []
  const deletedCircleIds = new Set<number>()

  for (const row of ownedRes.results) {
    const nextOwner = await db
      .prepare(
        `SELECT user_id FROM circle_members
         WHERE circle_id = ?1 AND user_id != ?2
         ORDER BY joined_at ASC, user_id ASC
         LIMIT 1`,
      )
      .bind(row.id, userId)
      .first<{ user_id: number }>()

    if (nextOwner) {
      stmts.push(
        db
          .prepare('UPDATE circles SET owner_id = ?1 WHERE id = ?2')
          .bind(nextOwner.user_id, row.id),
      )
    } else {
      deletedCircleIds.add(row.id)
      stmts.push(db.prepare('DELETE FROM circles WHERE id = ?1').bind(row.id))
    }
  }

  for (const row of joinedRes.results) {
    if (!deletedCircleIds.has(row.circle_id)) {
      stmts.push(
        db
          .prepare('UPDATE circles SET member_count = MAX(0, member_count - 1) WHERE id = ?1')
          .bind(row.circle_id),
      )
    }
  }

  return stmts
}
