import type { MiddlewareHandler } from 'hono'

import type { ApiEnv } from './context.js'

export const requestLogger = (): MiddlewareHandler<ApiEnv> => async (context, next) => {
  const startedAt = Date.now()
  await next()
  // Routes outside BROWSER_ROUTE_PREFIXES (/openapi.json, /docs, /webhooks/*) never run
  // attachSession(), so 'session' is undefined there rather than null.
  const session = context.get('session') ?? null
  process.stdout.write(
    `${JSON.stringify({
      at: new Date().toISOString(),
      requestId: context.get('requestId'),
      method: context.req.method,
      path: context.req.path,
      status: context.res.status,
      durationMs: Date.now() - startedAt,
      accountId: session === null ? null : session.accountId.toString(),
    })}\n`,
  )
}
