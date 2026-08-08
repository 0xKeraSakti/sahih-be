import type { MiddlewareHandler } from 'hono'

import { cors } from 'hono/cors'

import type { ApiEnv } from './context.js'

import { apiConfig } from '../config.js'

const MAX_AGE_SECONDS = 600

export const corsMiddleware = (): MiddlewareHandler<ApiEnv> =>
  cors({
    origin: apiConfig().corsOrigins,
    allowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowHeaders: ['content-type', 'authorization', 'x-request-id'],
    credentials: true,
    maxAge: MAX_AGE_SECONDS,
  }) as MiddlewareHandler<ApiEnv>
