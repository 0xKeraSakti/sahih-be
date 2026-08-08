import type { MiddlewareHandler } from 'hono'

import { and, eq, isNull } from 'drizzle-orm'
import { getCookie } from 'hono/cookie'

import { getDb, issuers, type AccountRole } from '@sahih/db'

import type { ApiEnv } from './context.js'

import { SESSION_COOKIE_NAME } from '../config.js'
import { forbidden, unauthorized } from '../http/errors.js'
import { resolveSession } from '../services/auth.js'

const BEARER_PREFIX = 'Bearer '

function extractToken(header: string | undefined, cookie: string | undefined): string | null {
  if (header?.startsWith(BEARER_PREFIX) === true) {
    const value = header.slice(BEARER_PREFIX.length).trim()
    if (value.length > 0) return value
  }
  if (cookie !== undefined && cookie.length > 0) return cookie
  return null
}

export const attachSession = (): MiddlewareHandler<ApiEnv> => async (context, next) => {
  context.set('session', null)
  context.set('issuerRowId', null)
  context.set('issuerIdString', null)

  const token = extractToken(
    context.req.header('authorization'),
    getCookie(context, SESSION_COOKIE_NAME),
  )

  // eslint-disable-next-line security/detect-possible-timing-attacks -- ini cek keberadaan token (null check), bukan perbandingan nilai rahasia.
  if (token !== null) {
    try {
      context.set('session', await resolveSession(token))
    } catch {
      context.set('session', null)
    }
  }

  await next()
}

export const requireAuth = (): MiddlewareHandler<ApiEnv> => async (context, next) => {
  if (context.get('session') === null) throw unauthorized()
  await next()
}

export const requireRole =
  (...allowed: AccountRole[]): MiddlewareHandler<ApiEnv> =>
  async (context, next) => {
    const session = context.get('session')
    if (session === null) throw unauthorized()
    if (!allowed.includes(session.role)) {
      throw forbidden(`Endpoint ini hanya untuk role ${allowed.join(' atau ')}.`)
    }
    await next()
  }

export const requireVerifiedWallet = (): MiddlewareHandler<ApiEnv> => async (context, next) => {
  const session = context.get('session')
  if (session === null) throw unauthorized()
  if (session.walletVerifiedAt === null) {
    throw forbidden('Alamat wallet belum terverifikasi lewat SIWE.')
  }
  await next()
}

export const resolveIssuerScope = (): MiddlewareHandler<ApiEnv> => async (context, next) => {
  const session = context.get('session')
  if (session === null) throw unauthorized()

  const rows = await getDb()
    .select({ id: issuers.id, issuerId: issuers.issuerId })
    .from(issuers)
    .where(and(eq(issuers.accountId, session.accountId), isNull(issuers.deletedAt)))
    .limit(1)

  const issuer = rows[0]
  if (issuer === undefined) {
    throw forbidden('Akun ini tidak terhubung ke issuer manapun.')
  }

  context.set('issuerRowId', issuer.id)
  context.set('issuerIdString', issuer.issuerId)
  await next()
}
