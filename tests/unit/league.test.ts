import { describe, expect, it } from 'vitest'
import { computeCohortRollover, computeCohortZones, getTierSpec } from '@shared/league'

describe('league tier and rollover math', () => {
  it('computes scaled zones for cohort sizes', () => {
    expect(computeCohortZones(1, 2)).toEqual({ promoteCount: 0, demoteCount: 0 })
    expect(computeCohortZones(2, 8)).toEqual({ promoteCount: 1, demoteCount: 0 })
    expect(computeCohortZones(7, 8)).toEqual({ promoteCount: 0, demoteCount: 0 })
    expect(computeCohortZones(1, 30)).toEqual({ promoteCount: 15, demoteCount: 0 })
    expect(computeCohortZones(4, 20)).toEqual({ promoteCount: 5, demoteCount: 3 })
    expect(computeCohortZones(7, 30)).toEqual({ promoteCount: 0, demoteCount: 5 })
  })

  it('breaks ties by reachedAt ASC and keeps users below 20 XP stationary', () => {
    const members = Array.from({ length: 12 }, (_, idx) => ({
      userId: idx + 1,
      tier: 2,
      xp: idx === 0 ? 15 : idx < 6 ? 120 : 10,
      reachedAt: `2026-12-0${(idx % 9) + 1}T10:00:00Z`,
    }))
    // Adjust two users to tie at 120 XP with different reachedAt
    members[1] = { userId: 2, tier: 2, xp: 120, reachedAt: '2026-12-05T10:00:00Z' }
    members[2] = { userId: 3, tier: 2, xp: 120, reachedAt: '2026-12-02T10:00:00Z' }

    const outcomes = computeCohortRollover(2, members)
    // User 3 reached 120 earlier than User 2 -> Rank 1
    expect(outcomes[0]?.userId).toBe(3)
    expect(outcomes[0]?.rank).toBe(1)
    expect(outcomes[0]?.result).toBe('promoted')
    expect(outcomes[0]?.nextTier).toBe(3)
    expect(outcomes[0]?.trophies).toBe(30)
    expect(outcomes[0]?.freezes).toBe(3)

    // Bottom rows with 10 XP (< 20 XP threshold) never demote
    const user12 = outcomes.find((o) => o.userId === 12)
    expect(user12?.result).toBe('stayed')
    expect(user12?.nextTier).toBe(2)
  })

  it('awards podium only for cohorts of >= 10 with >= 20 XP', () => {
    const small = [
      { userId: 1, tier: 1, xp: 100, reachedAt: '2026-12-01T00:00:00Z' },
      { userId: 2, tier: 1, xp: 80, reachedAt: '2026-12-01T00:00:00Z' },
      { userId: 3, tier: 1, xp: 50, reachedAt: '2026-12-01T00:00:00Z' },
    ]
    const smallOut = computeCohortRollover(1, small)
    expect(smallOut[0]?.result).toBe('promoted')
    expect(smallOut[0]?.trophies).toBe(0)
    expect(smallOut[0]?.freezes).toBe(0)
    expect(getTierSpec(7).key).toBe('orchard')
  })
})
