import type { z } from 'zod'

import { badRequest, unprocessable } from './errors.js'

export const DEFAULT_PAGE = 1
export const DEFAULT_LIMIT = 20
export const MAX_LIMIT = 100

export function parseBody<TSchema extends z.ZodTypeAny>(
  schema: TSchema,
  payload: unknown,
): z.infer<TSchema> {
  const parsed = schema.safeParse(payload)
  if (!parsed.success) {
    throw unprocessable('invalid_body', 'Body request tidak sesuai skema.', {
      issues: parsed.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      })),
    })
  }
  return parsed.data as z.infer<TSchema>
}

export function parseQuery<TSchema extends z.ZodTypeAny>(
  schema: TSchema,
  payload: unknown,
): z.infer<TSchema> {
  const parsed = schema.safeParse(payload)
  if (!parsed.success) {
    throw badRequest('invalid_query', 'Query parameter tidak valid.', {
      issues: parsed.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      })),
    })
  }
  return parsed.data as z.infer<TSchema>
}

export function pageBounds(page: number, limit: number): { offset: number; fetchLimit: number } {
  return { offset: (page - DEFAULT_PAGE) * limit, fetchLimit: limit + 1 }
}
