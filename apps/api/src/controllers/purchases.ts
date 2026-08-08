import { Hono } from 'hono'
import { z } from 'zod'

import { badRequest, STATUS_CREATED, unauthorized } from '../http/errors.js'
import { jsonResponse } from '../http/response.js'
import { MAX_ISSUER_ID_LENGTH, MoneyInput, toBigIntMoney } from '../http/schemas.js'
import { parseBody } from '../http/validate.js'
import {
  rateLimit,
  requireAuth,
  requireVerifiedWallet,
  type ApiEnv,
} from '../middleware/index.js'
import { createPurchase, getPurchase, quotePurchase } from '../services/index.js'

const PURCHASE_RATE_LIMIT = 10

const QuoteBody = z.object({
  issuerId: z.string().min(1).max(MAX_ISSUER_ID_LENGTH),
  paidAmount: MoneyInput,
})

const CreateBody = QuoteBody

export const purchasesController = new Hono<ApiEnv>()

purchasesController.use('*', requireAuth(), requireVerifiedWallet())

purchasesController.post('/quote', async (context) => {
  const body = parseBody(QuoteBody, await context.req.json())
  return jsonResponse(await quotePurchase(body.issuerId, toBigIntMoney(body.paidAmount)))
})

purchasesController.post('/', rateLimit(PURCHASE_RATE_LIMIT), async (context) => {
  const session = context.get('session')
  if (session === null) throw unauthorized()

  const body = parseBody(CreateBody, await context.req.json())
  const result = await createPurchase(
    session.accountId,
    session.address,
    body.issuerId,
    toBigIntMoney(body.paidAmount),
  )

  return jsonResponse(result, STATUS_CREATED)
})

purchasesController.get('/:purchaseId', async (context) => {
  const session = context.get('session')
  if (session === null) throw unauthorized()

  const raw = context.req.param('purchaseId')
  if (!/^\d+$/.test(raw)) throw badRequest('invalid_purchase_id', 'purchaseId harus angka.')

  return jsonResponse(await getPurchase(session.accountId, BigInt(raw)))
})
