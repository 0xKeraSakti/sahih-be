import type { MiddlewareHandler } from 'hono'

import type { ApiEnv } from './context.js'

import { apiConfig } from '../config.js'
import { tooManyRequests } from '../http/errors.js'

interface Bucket { count: number; resetAt: number }

const buckets = new Map<string, Bucket>()
const CLEANUP_EVERY = 500
let writes = 0

function cleanup(now: number): void {
  writes += 1
  if (writes % CLEANUP_EVERY !== 0) return
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key)
  }
}

function clientKey(context: Parameters<MiddlewareHandler<ApiEnv>>[0]): string {
  const session = context.get('session')
  if (session !== null) return `account:${session.accountId.toString()}`
  const forwarded = context.req.header('x-forwarded-for')
  const clientIp = forwarded?.split(',')[0]?.trim() ?? 'unknown'
  return `ip:${clientIp}`
}

export const rateLimit =
  (limit?: number): MiddlewareHandler<ApiEnv> =>
  async (context, next) => {
    const config = apiConfig()
    const max = limit ?? config.rateLimitMax
    const now = Date.now()
    const key = `${clientKey(context)}:${context.req.path}`
    const bucket = buckets.get(key)

    if (bucket === undefined || bucket.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + config.rateLimitWindowMs })
      cleanup(now)
      await next()
      return
    }

    if (bucket.count >= max) throw tooManyRequests()
    bucket.count += 1
    await next()
  }
