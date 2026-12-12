// Follow-up questions after a quiz answer: answered only from classical passages
// (Qaf), with a short labelled AI summary. Personal rulings and off-topic questions
// are declined without a search.

/** Follow-up questions one user can ask a day. */
export const ASK_DAILY_LIMIT = 3
/** Follow-up questions all users together can ask a day (each is a Qaf search). */
export const ASK_APP_DAILY_LIMIT = 300
export const ASK_MIN_CHARS = 3
export const ASK_MAX_CHARS = 300

export type AskKind = 'question' | 'personal' | 'offtopic'

export interface AskPlan {
  kind: AskKind
  query: string
}

export function askPlanPrompt(): string {
  return [
    'A learner just answered a quiz question about Islam and asks a follow-up. Reply with JSON only:',
    '{"kind": "question" | "personal" | "offtopic", "query": "<Arabic search terms>"}',
    '- "personal": they ask for a ruling on their own situation (my marriage, my money, my case, can I ...).',
    '- "offtopic": not about Islam.',
    '- "question": anything else. "query" is 3 to 8 Arabic words a classical book would use for this topic.',
  ].join('\n')
}

/** Reads the plan from the model's reply; anything unreadable is a plain question searched as asked. */
export function parseAskPlan(reply: string, fallbackQuery: string): AskPlan {
  const json = reply.match(/\{[\s\S]*\}/)?.[0]
  try {
    const parsed = JSON.parse(json ?? '') as { kind?: unknown; query?: unknown }
    const kind: AskKind =
      parsed.kind === 'personal' || parsed.kind === 'offtopic' ? parsed.kind : 'question'
    const query =
      typeof parsed.query === 'string' && parsed.query.trim()
        ? parsed.query.trim().slice(0, 200)
        : fallbackQuery
    return { kind, query }
  } catch {
    return { kind: 'question', query: fallbackQuery }
  }
}
