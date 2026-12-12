import { describe, expect, it } from 'vitest'
import { parseAskPlan } from '@shared/learnAsk'

describe('parseAskPlan', () => {
  it('reads the kind and the Arabic query', () => {
    expect(parseAskPlan('```json\n{"kind":"question","query":"رؤية الهلال"}\n```', 'x')).toEqual({
      kind: 'question',
      query: 'رؤية الهلال',
    })
    expect(parseAskPlan('{"kind":"offtopic"}', 'x').kind).toBe('offtopic')
  })

  it('falls back to a plain search on anything unreadable', () => {
    expect(parseAskPlan('sorry', 'why the moon')).toEqual({
      kind: 'question',
      query: 'why the moon',
    })
  })
})
