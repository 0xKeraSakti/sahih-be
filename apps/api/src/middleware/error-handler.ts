import type { ErrorHandler } from 'hono'

import type { ApiEnv } from './context.js'

import { ApiError, STATUS_SERVER_ERROR } from '../http/errors.js'
import { jsonResponse } from '../http/response.js'

const DOMAIN_ERROR_MAP: Record<string, { status: number; code: string }> = {
  issuer_not_found: { status: 404, code: 'issuer_not_found' },
  period_not_found: { status: 404, code: 'period_not_found' },
  report_not_found: { status: 404, code: 'report_not_found' },
  purchase_not_found: { status: 404, code: 'purchase_not_found' },
  attachment_not_found: { status: 404, code: 'attachment_not_found' },
  issuer_token_not_deployed: { status: 409, code: 'issuer_token_not_deployed' },
  no_approved_report: { status: 409, code: 'no_approved_report' },
}

function mapDomainError(message: string): { status: number; code: string } | null {
  const key = message.split(':')[0] ?? ''
  return DOMAIN_ERROR_MAP[key] ?? null
}

export const errorHandler = (): ErrorHandler<ApiEnv> => (error, context) => {
  const requestId = context.get('requestId')

  if (error instanceof ApiError) {
    return jsonResponse(
      { error: error.code, message: error.message, details: error.details, requestId },
      error.status,
    )
  }

  const message = error instanceof Error ? error.message : String(error)
  const mapped = mapDomainError(message)

  if (mapped !== null) {
    return jsonResponse({ error: mapped.code, message, requestId }, mapped.status)
  }

  process.stderr.write(`${JSON.stringify({ requestId, error: message })}\n`)
  return jsonResponse(
    { error: 'internal_error', message: 'Terjadi kesalahan di server.', requestId },
    STATUS_SERVER_ERROR,
  )
}
