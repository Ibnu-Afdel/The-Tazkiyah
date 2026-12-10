import type { LeagueResult, LeagueTierKey } from './types'

export interface LeagueTierSpec {
  tier: number
  key: LeagueTierKey
  promoteBase: number
  demoteBase: number
}

export const LEAGUE_TIERS: readonly LeagueTierSpec[] = [
  { tier: 1, key: 'seed', promoteBase: 15, demoteBase: 0 },
  { tier: 2, key: 'sprout', promoteBase: 12, demoteBase: 5 },
  { tier: 3, key: 'sapling', promoteBase: 10, demoteBase: 5 },
  { tier: 4, key: 'olive', promoteBase: 8, demoteBase: 5 },
  { tier: 5, key: 'palm', promoteBase: 6, demoteBase: 5 },
  { tier: 6, key: 'cedar', promoteBase: 5, demoteBase: 5 },
  { tier: 7, key: 'orchard', promoteBase: 0, demoteBase: 5 },
]

export const LEAGUE_MIN_ACTIVE_XP = 20
export const LEAGUE_COHORT_MAX = 30

export function getTierSpec(tier: number): LeagueTierSpec {
  const clamped = Math.max(1, Math.min(7, Math.floor(tier || 1)))
  return LEAGUE_TIERS[clamped - 1]!
}

export function computeCohortZones(
  tier: number,
  cohortSize: number,
): { promoteCount: number; demoteCount: number } {
  const n = Math.max(0, Math.floor(cohortSize))
  if (n < 3) {
    return { promoteCount: 0, demoteCount: 0 }
  }
  const spec = getTierSpec(tier)
  if (n < 10) {
    return {
      promoteCount: spec.promoteBase > 0 ? 1 : 0,
      demoteCount: 0,
    }
  }
  const promoteCount = Math.round((spec.promoteBase * n) / 30)
  const demoteCount = Math.round((spec.demoteBase * n) / 30)
  return {
    promoteCount: spec.tier < 7 ? promoteCount : 0,
    demoteCount: spec.tier > 1 ? demoteCount : 0,
  }
}

export interface CohortMemberInput {
  userId: number
  tier: number
  xp: number
  reachedAt: string
}

export interface CohortRolloverOutcome {
  userId: number
  rank: number
  result: LeagueResult
  nextTier: number
  trophies: number
  freezes: number
}

export function podiumRewards(
  rank: number,
  cohortSize: number,
  xp: number,
): { trophies: number; freezes: number } {
  if (cohortSize < 10 || xp < LEAGUE_MIN_ACTIVE_XP) {
    return { trophies: 0, freezes: 0 }
  }
  if (rank === 1) return { trophies: 30, freezes: 3 }
  if (rank === 2) return { trophies: 20, freezes: 2 }
  if (rank === 3) return { trophies: 10, freezes: 1 }
  return { trophies: 0, freezes: 0 }
}

export function computeCohortRollover(
  tier: number,
  members: CohortMemberInput[],
): CohortRolloverOutcome[] {
  const sorted = [...members].sort((a, b) => {
    if (b.xp !== a.xp) return b.xp - a.xp
    if (a.reachedAt !== b.reachedAt) return a.reachedAt < b.reachedAt ? -1 : 1
    return a.userId - b.userId
  })

  const n = sorted.length
  const { promoteCount, demoteCount } = computeCohortZones(tier, n)
  const demoteStartRank = n - demoteCount + 1

  return sorted.map((m, idx) => {
    const rank = idx + 1
    let result: LeagueResult = 'stayed'

    if (m.xp >= LEAGUE_MIN_ACTIVE_XP) {
      if (promoteCount > 0 && rank <= promoteCount && tier < 7) {
        result = 'promoted'
      } else if (demoteCount > 0 && rank >= demoteStartRank && rank > promoteCount && tier > 1) {
        result = 'demoted'
      }
    }

    const nextTier =
      result === 'promoted'
        ? Math.min(7, tier + 1)
        : result === 'demoted'
          ? Math.max(1, tier - 1)
          : tier
    const reward = podiumRewards(rank, n, m.xp)

    return {
      userId: m.userId,
      rank,
      result,
      nextTier,
      trophies: reward.trophies,
      freezes: reward.freezes,
    }
  })
}
