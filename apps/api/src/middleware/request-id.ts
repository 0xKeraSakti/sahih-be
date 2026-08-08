import type { MiddlewareHandler } from 'hono'

import { randomUUID } from 'node:crypto'

import type { ApiEnv } from './context.js'

const HEADER = 'x-request-id'

export const requestId = (): MiddlewareHandler<ApiEnv> => async (context, next) => {
  const incoming = context.req.header(HEADER)
  const id = incoming !== undefined && incoming.length > 0 ? incoming : randomUUID()
  context.set('requestId', id)
  await next()
  context.res.headers.set(HEADER, id)
}
