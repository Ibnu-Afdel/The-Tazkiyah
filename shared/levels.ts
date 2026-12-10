import { LEVEL_BASE_STEP, LEVEL_INCREMENT_STEP, MAX_LEVEL } from './constants'

export interface LevelProgress {
  level: number
  xpTotal: number
  currentLevelXp: number
  nextLevelXp: number
  xpIntoLevel: number
  xpForNextLevel: number
  progressRatio: number
}

export function xpForLevel(level: number): number {
  const clamped = Math.max(1, Math.min(MAX_LEVEL, Math.trunc(level)))
  if (clamped <= 1) return 0
  const n = clamped - 1
  return LEVEL_BASE_STEP * n + (LEVEL_INCREMENT_STEP * n * (n - 1)) / 2
}

export function levelFromXp(xpTotal: number): LevelProgress {
  const safeXp = Math.max(0, Math.floor(xpTotal))

  let level = 1
  while (level < MAX_LEVEL && safeXp >= xpForLevel(level + 1)) {
    level++
  }

  const currentLevelXp = xpForLevel(level)
  const nextLevelXp = level >= MAX_LEVEL ? currentLevelXp : xpForLevel(level + 1)
  const xpIntoLevel = safeXp - currentLevelXp
  const xpForNextLevel = nextLevelXp - currentLevelXp
  const progressRatio = xpForNextLevel > 0 ? Math.min(1, xpIntoLevel / xpForNextLevel) : 1

  return {
    level,
    xpTotal: safeXp,
    currentLevelXp,
    nextLevelXp,
    xpIntoLevel,
    xpForNextLevel,
    progressRatio,
  }
}
