// Seasonal journeys: short guided programmes tied to the Hijri calendar, one small
// action a day. No XP (the actions are acts of worship, D-003); finishing most days
// earns a badge. Texts are seed content in content/journeys/<lang>.json.

export const JOURNEY_IDS = ['muharram10', 'shaban_prep', 'ramadan30', 'dhulhijjah10'] as const
export type JourneyId = (typeof JOURNEY_IDS)[number]

export interface JourneyDef {
  id: JourneyId
  hijriMonth: number
  startDay: number
  days: number
}

/** Windows never overlap, so at most one journey runs on any day. */
export const JOURNEYS: readonly JourneyDef[] = [
  { id: 'muharram10', hijriMonth: 1, startDay: 1, days: 10 },
  { id: 'shaban_prep', hijriMonth: 8, startDay: 20, days: 10 },
  { id: 'ramadan30', hijriMonth: 9, startDay: 1, days: 30 },
  { id: 'dhulhijjah10', hijriMonth: 12, startDay: 1, days: 10 },
]

/** Share of days that earns the journey badge. */
export const JOURNEY_BADGE_RATIO = 0.8
/** Show an upcoming journey this many days ahead. */
export const JOURNEY_PREVIEW_DAYS = 14

export interface JourneyText {
  title: string
  description: string
  badge: string
  days: string[]
}

export interface JourneysFile {
  _status: string
  _note: string
  journeys: Record<JourneyId, JourneyText>
}

export function isJourneyId(v: string): v is JourneyId {
  return (JOURNEY_IDS as readonly string[]).includes(v)
}

export function journeyById(id: JourneyId): JourneyDef {
  return JOURNEYS.find((j) => j.id === id)!
}

export function daysForBadge(days: number): number {
  return Math.ceil(days * JOURNEY_BADGE_RATIO)
}

/** The journey running on this Hijri date, with its 1-based day number. */
export function activeJourney(hijri: {
  year: number
  month: number
  day: number
}): { def: JourneyDef; hijriYear: number; day: number } | null {
  for (const def of JOURNEYS) {
    if (def.hijriMonth !== hijri.month) continue
    const day = hijri.day - def.startDay + 1
    if (day >= 1 && day <= def.days) return { def, hijriYear: hijri.year, day }
  }
  return null
}

function approxDayIndex(year: number, month: number, day: number): number {
  return Math.round(year * 354.367 + (month - 1) * 29.53 + day)
}

/** The next journey starting within the preview window (approximate days away). */
export function upcomingJourney(hijri: {
  year: number
  month: number
  day: number
}): { def: JourneyDef; startsInDays: number } | null {
  const today = approxDayIndex(hijri.year, hijri.month, hijri.day)
  let best: { def: JourneyDef; startsInDays: number } | null = null
  for (const def of JOURNEYS) {
    for (const year of [hijri.year, hijri.year + 1]) {
      const away = approxDayIndex(year, def.hijriMonth, def.startDay) - today
      if (away < 1 || away > JOURNEY_PREVIEW_DAYS) continue
      if (!best || away < best.startsInDays) best = { def, startsInDays: away }
    }
  }
  return best
}
