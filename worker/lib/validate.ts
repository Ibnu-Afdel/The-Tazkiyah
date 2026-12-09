import { safeParse, type BaseIssue, type BaseSchema } from 'valibot'
import type { AppContext } from '../env'
import { AppError } from './errors'

export async function parseJsonBody<T>(
  c: AppContext,
  schema: BaseSchema<unknown, T, BaseIssue<unknown>>,
): Promise<T> {
  let raw: unknown
  try {
    raw = await c.req.json()
  } catch {
    throw new AppError(400, 'invalid_json', 'Request body must be valid JSON')
  }

  const parsed = safeParse(schema, raw)
  if (!parsed.success) {
    const firstIssue = parsed.issues[0]?.message ?? 'Invalid request body'
    throw new AppError(400, 'validation_error', firstIssue)
  }
  return parsed.output
}
