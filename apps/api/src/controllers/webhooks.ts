import { Hono } from 'hono'

import type { ApiEnv } from '../middleware/index.js'

import { badRequest } from '../http/errors.js'
import { jsonResponse } from '../http/response.js'
import { parseBody } from '../http/validate.js'
import { handlePaymentEvent, PaymentWebhookBody, verifySignature } from '../services/index.js'

const MAX_PROVIDER_LENGTH = 32
const PROVIDER_PATTERN = /^[a-z0-9-]+$/

const SIGNATURE_HEADER = 'x-signature'
const TIMESTAMP_HEADER = 'x-timestamp'

export const webhooksController = new Hono<ApiEnv>()

webhooksController.post('/payments/:provider', async (context) => {
  const provider = context.req.param('provider')
  if (!PROVIDER_PATTERN.test(provider) || provider.length > MAX_PROVIDER_LENGTH) {
    throw badRequest('invalid_provider', 'Nama provider tidak valid.')
  }

  const rawBody = await context.req.text()
  verifySignature(rawBody, {
    signature: context.req.header(SIGNATURE_HEADER),
    timestamp: context.req.header(TIMESTAMP_HEADER),
  })

  let payload: unknown
  try {
    payload = JSON.parse(rawBody)
  } catch {
    throw badRequest('invalid_json', 'Body webhook bukan JSON yang valid.')
  }

  const event = parseBody(PaymentWebhookBody, payload)
  return jsonResponse(await handlePaymentEvent(provider, event))
})
