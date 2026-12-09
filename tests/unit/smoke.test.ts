import { describe, expect, it } from 'vitest'

describe('tooling smoke test', () => {
  it('runs unit tests in strict TypeScript', () => {
    expect(1 + 1).toBe(2)
  })
})
