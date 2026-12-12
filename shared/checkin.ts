// Daily check-in rules. Each prayer is recorded when it is prayed, any time in the day. The check-in
// XP comes once, when all five prayers are in, and only then is the check-in done. From that point
// the five stay recorded, so the XP cannot be earned twice by removing and adding a prayer.

export const PRAYERS = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'] as const
export type Prayer = (typeof PRAYERS)[number]

export function isPrayer(id: string): id is Prayer {
  return (PRAYERS as readonly string[]).includes(id)
}

/** Recorded prayers, in the order of the day. */
export function recordedPrayers(habits: readonly string[]): Prayer[] {
  return PRAYERS.filter((p) => habits.includes(p))
}

export function checkinComplete(habits: readonly string[]): boolean {
  return recordedPrayers(habits).length === PRAYERS.length
}

/** The first prayer of the day not yet recorded, or null when all five are in. */
export function nextPrayer(habits: readonly string[]): Prayer | null {
  return PRAYERS.find((p) => !habits.includes(p)) ?? null
}

/** Reads a stored check-in (a JSON array of habit ids); anything else reads as empty. */
export function parseCheckin(raw: string | null | undefined): string[] {
  if (!raw) return []
  try {
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.map(String) : []
  } catch {
    return []
  }
}

/**
 * The list to store after a save. Once complete, the five prayers stay in.
 * `completedNow` is true only on the save that brings in the fifth prayer: the one that earns the XP.
 */
export function mergeCheckin(
  previous: readonly string[],
  sent: readonly string[],
): { habits: string[]; completedNow: boolean } {
  const wasComplete = checkinComplete(previous)
  const kept = wasComplete ? [...PRAYERS] : []
  const habits = [...new Set([...kept, ...sent])]
  return { habits, completedNow: !wasComplete && checkinComplete(habits) }
}
