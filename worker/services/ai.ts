import type { Lang, LearnMorePassage } from '@shared/types'

const MODEL_ID = '@cf/google/gemma-4-26b-a4b-it' as keyof AiModels

const LANG_NAMES: Record<Lang, string> = {
  en: 'English',
  am: 'Amharic',
  ar: 'Arabic',
}

export async function summarizePassagesWithAi(
  ai: Ai | undefined,
  passages: readonly LearnMorePassage[],
  lang: Lang,
): Promise<string | null> {
  if (!ai || passages.length === 0) {
    return null
  }

  const passageBlock = passages
    .map((p, idx) => `[${idx + 1}] (${p.book} — ${p.author}): ${p.text}`)
    .join('\n\n')

  const systemPrompt = [
    `You are an educational assistant summarizing classical Islamic scholarship passages into ${LANG_NAMES[lang]}.`,
    'Rules:',
    '- Summarize ONLY the given passages below in 2 to 4 concise, clear sentences.',
    '- NEVER quote or translate a Quran verse or hadith in your summary.',
    '- NEVER issue a religious ruling (fatwa) or speak beyond the given passages.',
    '- Note briefly if the passages present a scholarly viewpoint.',
    '- If the passages do not address the point clearly, state that plainly.',
  ].join('\n')

  try {
    const result = (await ai.run(MODEL_ID, {
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: passageBlock },
      ],
      temperature: 0.2,
      max_tokens: 400,
      chat_template_kwargs: { enable_thinking: false },
    } as Record<string, unknown>)) as {
      response?: string
      choices?: Array<{ message?: { content?: string | null } }>
    }

    // This model answers in the chat-completions shape; older models use `response`.
    const raw = result?.choices?.[0]?.message?.content ?? result?.response
    const text = typeof raw === 'string' ? raw.trim() : ''
    if (text.length === 0) {
      console.error('learn_more_ai_empty', JSON.stringify(result).slice(0, 300))
      return null
    }
    return text
  } catch (err) {
    console.error('learn_more_ai_failed', err instanceof Error ? err.message : String(err))
    return null
  }
}

/** One short completion (the follow-up plan); empty string when the model fails. */
export async function completeWithAi(
  ai: Ai | undefined,
  system: string,
  user: string,
  maxTokens = 120,
): Promise<string> {
  if (!ai) return ''
  try {
    const result = (await ai.run(MODEL_ID, {
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      temperature: 0,
      max_tokens: maxTokens,
      chat_template_kwargs: { enable_thinking: false },
    } as Record<string, unknown>)) as {
      response?: string
      choices?: Array<{ message?: { content?: string | null } }>
    }
    const raw = result?.choices?.[0]?.message?.content ?? result?.response
    return typeof raw === 'string' ? raw : ''
  } catch {
    return ''
  }
}
