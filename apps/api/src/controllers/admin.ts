import { Hono } from 'hono'
import { z } from 'zod'

import { BASIS_POINTS_MAX, BASIS_POINTS_MIN } from '@sahih/helpers'

import { badRequest, STATUS_ACCEPTED, STATUS_CREATED } from '../http/errors.js'
import { jsonResponse } from '../http/response.js'
import {
  EvmAddressInput,
  MAX_BUSINESS_NAME_LENGTH,
  MAX_CATEGORY_LENGTH,
  MAX_DESCRIPTION_LENGTH,
  MAX_ISSUER_ID_LENGTH,
  MAX_REGION_LENGTH,
  MAX_TOKEN_NAME_LENGTH,
  MAX_TOKEN_SYMBOL_LENGTH,
  MoneyInput,
  PeriodCodeInput,
  toBigIntMoney,
} from '../http/schemas.js'
import { parseBody } from '../http/validate.js'
import { requireAuth, requireRole, ROLE_ADMIN, type ApiEnv } from '../middleware/index.js'
import { enqueueDistribution, enqueueReportReview } from '../queue.js'
import {
  confirmPayment,
  createIssuer,
  requestIssuerDeploy,
  requestPurchasePause,
  setAccountRole,
  setIssuerActive,
  setKycStatus,
} from '../services/index.js'

const DistributeBody = z.object({
  issuerId: z.string().min(1).max(MAX_ISSUER_ID_LENGTH),
  periodCode: PeriodCodeInput,
})

const CreateIssuerBody = z.object({
  issuerId: z.string().min(1).max(MAX_ISSUER_ID_LENGTH),
  walletAddress: EvmAddressInput,
  businessName: z.string().min(1).max(MAX_BUSINESS_NAME_LENGTH),
  category: z.string().max(MAX_CATEGORY_LENGTH).nullable().optional(),
  province: z.string().max(MAX_REGION_LENGTH).nullable().optional(),
  city: z.string().max(MAX_REGION_LENGTH).nullable().optional(),
  description: z.string().max(MAX_DESCRIPTION_LENGTH).nullable().optional(),
  profitSharingRatio: z.number().int().min(BASIS_POINTS_MIN).max(BASIS_POINTS_MAX),
  pricePerUnit: MoneyInput,
  maxSupply: MoneyInput,
})

const DeployBody = z.object({
  tokenName: z.string().min(1).max(MAX_TOKEN_NAME_LENGTH),
  tokenSymbol: z.string().min(1).max(MAX_TOKEN_SYMBOL_LENGTH),
})

const PauseBody = z.object({ paused: z.boolean() })
const ActiveBody = z.object({ isActive: z.boolean() })
const RoleBody = z.object({ role: z.enum(['investor', 'issuer', 'admin']) })
const KycBody = z.object({ kycStatus: z.enum(['unverified', 'pending', 'verified', 'rejected']) })

export const adminController = new Hono<ApiEnv>()

adminController.use('*', requireAuth(), requireRole(ROLE_ADMIN))

function numericParam(raw: string, code: string): bigint {
  if (!/^\d+$/.test(raw)) throw badRequest(code, 'Parameter harus angka.')
  return BigInt(raw)
}

adminController.post('/agent/review/:reportId', async (context) => {
  const reportId = numericParam(context.req.param('reportId'), 'invalid_report_id')
  const jobId = await enqueueReportReview(reportId)
  return jsonResponse({ enqueued: true, jobId }, STATUS_ACCEPTED)
})

adminController.post('/agent/distribute', async (context) => {
  const body = parseBody(DistributeBody, await context.req.json())
  const jobId = await enqueueDistribution(body.issuerId, body.periodCode)
  return jsonResponse({ enqueued: true, jobId }, STATUS_ACCEPTED)
})

adminController.post('/purchases/:purchaseId/confirm-payment', async (context) => {
  const purchaseId = numericParam(context.req.param('purchaseId'), 'invalid_purchase_id')
  const result = await confirmPayment(purchaseId)
  return jsonResponse({ purchaseId: purchaseId.toString(), ...result }, STATUS_ACCEPTED)
})

adminController.post('/issuers', async (context) => {
  const body = parseBody(CreateIssuerBody, await context.req.json())
  const result = await createIssuer({
    issuerId: body.issuerId,
    walletAddress: body.walletAddress as `0x${string}`,
    businessName: body.businessName,
    category: body.category ?? null,
    province: body.province ?? null,
    city: body.city ?? null,
    description: body.description ?? null,
    profitSharingRatio: body.profitSharingRatio,
    pricePerUnit: toBigIntMoney(body.pricePerUnit),
    maxSupply: toBigIntMoney(body.maxSupply),
  })
  return jsonResponse(result, STATUS_CREATED)
})

adminController.post('/issuers/:issuerId/deploy', async (context) => {
  const body = parseBody(DeployBody, await context.req.json())
  const result = await requestIssuerDeploy(
    context.req.param('issuerId'),
    body.tokenName,
    body.tokenSymbol,
  )
  return jsonResponse(result, STATUS_ACCEPTED)
})

adminController.post('/issuers/:issuerId/purchase-paused', async (context) => {
  const body = parseBody(PauseBody, await context.req.json())
  const result = await requestPurchasePause(context.req.param('issuerId'), body.paused)
  return jsonResponse(result, STATUS_ACCEPTED)
})

adminController.post('/issuers/:issuerId/active', async (context) => {
  const body = parseBody(ActiveBody, await context.req.json())
  return jsonResponse(await setIssuerActive(context.req.param('issuerId'), body.isActive))
})

adminController.post('/accounts/:accountId/role', async (context) => {
  const accountId = numericParam(context.req.param('accountId'), 'invalid_account_id')
  const body = parseBody(RoleBody, await context.req.json())
  return jsonResponse(await setAccountRole(accountId, body.role))
})

adminController.post('/accounts/:accountId/kyc', async (context) => {
  const accountId = numericParam(context.req.param('accountId'), 'invalid_account_id')
  const body = parseBody(KycBody, await context.req.json())
  return jsonResponse(await setKycStatus(accountId, body.kycStatus))
})
