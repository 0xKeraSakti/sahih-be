import { Hono } from 'hono'
import { deleteCookie, setCookie } from 'hono/cookie'
import { z } from 'zod'

import { apiConfig, SESSION_COOKIE_NAME } from '../config.js'
import { STATUS_OK, unauthorized } from '../http/errors.js'
import { jsonResponse } from '../http/response.js'
import { EvmAddressInput, MAX_SIWE_MESSAGE_LENGTH } from '../http/schemas.js'
import { parseBody, parseQuery } from '../http/validate.js'
import { rateLimit, requireAuth, type ApiEnv } from '../middleware/index.js'
import { issueNonce, revokeSession, verifySiwe } from '../services/index.js'

const NONCE_RATE_LIMIT = 20
const VERIFY_RATE_LIMIT = 20

const NonceQuery = z.object({ address: EvmAddressInput })
const VerifyBody = z.object({
  message: z.string().min(1).max(MAX_SIWE_MESSAGE_LENGTH),
  signature: z.string().regex(/^0x[a-fA-F0-9]+$/),
})

export const authController = new Hono<ApiEnv>()

authController.get('/nonce', rateLimit(NONCE_RATE_LIMIT), async (context) => {
  const query = parseQuery(NonceQuery, {
    address: context.req.query('address'),
  })
  const result = await issueNonce(query.address as `0x${string}`)
  return jsonResponse(result)
})

authController.post('/verify', rateLimit(VERIFY_RATE_LIMIT), async (context) => {
  const body = parseBody(VerifyBody, await context.req.json())
  const result = await verifySiwe(body.message, body.signature as `0x${string}`)
  const config = apiConfig()

  setCookie(context, SESSION_COOKIE_NAME, result.token, {
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: 'Lax',
    path: '/',
    maxAge: config.sessionTtlSeconds,
  })

  return jsonResponse(result, STATUS_OK)
})

authController.get('/session', requireAuth(), (context) => {
  const session = context.get('session')
  if (session === null) throw unauthorized()

  return jsonResponse({
    address: session.address,
    role: session.role,
    kycStatus: session.kycStatus ?? 'unverified',
    walletVerifiedAt: session.walletVerifiedAt,
  })
})

// Deliberately not behind requireAuth(): logging out is idempotent. The client fires it on a
// button press and React may fire it twice, so the second call must not surface an error —
// "you are signed out" is the outcome either way.
authController.post('/logout', async (context) => {
  const session = context.get('session')
  if (session !== null) await revokeSession(session.sessionId)

  deleteCookie(context, SESSION_COOKIE_NAME, { path: '/' })
  return jsonResponse({ loggedOut: true })
})
