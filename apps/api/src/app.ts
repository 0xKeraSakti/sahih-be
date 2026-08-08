import { swaggerUI } from '@hono/swagger-ui'
import { OpenAPIHono } from '@hono/zod-openapi'

import {
  adminController,
  adminListingController,
  authController,
  issuerPortalController,
  issuersController,
  meController,
  purchasesController,
  statsController,
  webhooksController,
} from './controllers/index.js'
import { STATUS_NOT_FOUND } from './http/errors.js'
import { jsonResponse } from './http/response.js'
import {
  attachSession,
  corsMiddleware,
  errorHandler,
  rateLimit,
  requestId,
  requestLogger,
  type ApiEnv,
} from './middleware/index.js'
import { OPENAPI_CONFIG, OPENAPI_DOC_PATH, OPENAPI_UI_PATH } from './openapi/document.js'
import { registerOpenApiPaths } from './openapi/register.js'
import { API_VERSION } from './version.js'

const BROWSER_ROUTE_PREFIXES = [
  '/health',
  '/auth/*',
  '/issuers/*',
  '/me/*',
  '/purchases/*',
  '/issuer/*',
  '/stats/*',
  '/internal/*',
] as const

export function createApp(): OpenAPIHono<ApiEnv> {
  const app = new OpenAPIHono<ApiEnv>()

  app.use('*', requestId())
  app.use('*', requestLogger())

  for (const prefix of BROWSER_ROUTE_PREFIXES) {
    app.use(prefix, corsMiddleware())
    app.use(prefix, attachSession())
    app.use(prefix, rateLimit())
  }

  app.onError(errorHandler())
  app.notFound(() =>
    jsonResponse({ error: 'not_found', message: 'Endpoint tidak ada.' }, STATUS_NOT_FOUND),
  )

  app.get('/health', () => jsonResponse({ ok: true, apiVersion: API_VERSION }))

  app.route('/auth', authController)
  app.route('/issuers', issuersController)
  app.route('/me', meController)
  app.route('/purchases', purchasesController)
  app.route('/issuer/me', issuerPortalController)
  app.route('/stats', statsController)
  app.route('/internal', adminController)
  app.route('/internal', adminListingController)
  app.route('/webhooks', webhooksController)

  registerOpenApiPaths(app)
  app.doc(OPENAPI_DOC_PATH, OPENAPI_CONFIG)
  app.get(OPENAPI_UI_PATH, swaggerUI({ url: OPENAPI_DOC_PATH }))

  return app
}
