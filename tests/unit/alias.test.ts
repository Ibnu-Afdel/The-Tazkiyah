import { describe, expect, it } from 'vitest'
import { generateAlias, isValidNickname, normalizeNickname } from '@shared/alias'

describe('shared/alias', () => {
  it('generates deterministic aliases per user id and language', () => {
    const en1 = generateAlias(42, 'en')
    const en2 = generateAlias(42, 'en')
    const am = generateAlias(42, 'am')
    const ar = generateAlias(42, 'ar')

    expect(en1).toBe(en2)
    expect(en1).toMatch(/^[A-Za-z ]+ \d{2}$/)
    expect(am).toMatch(/\d{2}$/)
    expect(ar).toMatch(/\d{2}$/)
    expect(generateAlias(1, 'en')).not.toBe(generateAlias(2, 'en'))
  })

  it('validates nicknames against length, digits, and blocklist', () => {
    expect(normalizeNickname('  Abebe   B  ')).toBe('Abebe B')
    expect(isValidNickname('Abebe')).toBe(true)
    expect(isValidNickname('Ab')).toBe(false)
    expect(isValidNickname('A'.repeat(21))).toBe(false)
    expect(isValidNickname('Admin User')).toBe(false)
    expect(isValidNickname('Call 1234')).toBe(false)
    expect(isValidNickname('user@example')).toBe(false)
  })
})
