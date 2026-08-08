import { Hono } from 'hono'
import { z } from 'zod'

import { badRequest } from '../http/errors.js'
import { jsonResponse } from '../http/response.js'
import { MAX_ISSUER_ID_LENGTH, PaginationQuery } from '../http/schemas.js'
import { parseQuery } from '../http/validate.js'
import { requireAuth, requireRole, ROLE_ADMIN, type ApiEnv } from '../middleware/index.js'
import {
  getAgentRunDetail,
  listAgentRuns,
  listIssuersForAdmin,
  listPurchasesForAdmin,
  listReportsForAdmin,
} from '../services/index.js'

const IssuerIdFilter = z.string().min(1).max(MAX_ISSUER_ID_LENGTH).optional()

const ReportQuery = PaginationQuery.extend({
  status: z
    .enum(['draft', 'submitted', 'under_review', 'approved', 'rejected', 'attested'])
    .optional(),
  issuerId: IssuerIdFilter,
})

const PurchaseQuery = PaginationQuery.extend({
  status: z.enum(['pending', 'paid', 'minting', 'completed', 'failed']).optional(),
  issuerId: IssuerIdFilter,
})

const BooleanFlag = z
  .enum(['true', 'false'])
  .transform((value) => value === 'true')
  .optional()

const IssuerQuery = PaginationQuery.extend({
  deployed: BooleanFlag,
  active: BooleanFlag,
})

const AgentRunQuery = PaginationQuery.extend({
  graphName: z.enum(['report_review', 'distribution']).optional(),
  status: z.enum(['running', 'completed', 'failed', 'aborted']).optional(),
  issuerId: IssuerIdFilter,
})

export const adminListingController = new Hono<ApiEnv>()

adminListingController.use('*', requireAuth(), requireRole(ROLE_ADMIN))

function pagination(context: { req: { query: (key: string) => string | undefined } }) {
  return { page: context.req.query('page'), limit: context.req.query('limit') }
}

adminListingController.get('/reports', async (context) => {
  const query = parseQuery(ReportQuery, {
    ...pagination(context),
    status: context.req.query('status'),
    issuerId: context.req.query('issuerId'),
  })
  return jsonResponse(await listReportsForAdmin(query))
})

adminListingController.get('/purchases', async (context) => {
  const query = parseQuery(PurchaseQuery, {
    ...pagination(context),
    status: context.req.query('status'),
    issuerId: context.req.query('issuerId'),
  })
  return jsonResponse(await listPurchasesForAdmin(query))
})

adminListingController.get('/issuers', async (context) => {
  const query = parseQuery(IssuerQuery, {
    ...pagination(context),
    deployed: context.req.query('deployed'),
    active: context.req.query('active'),
  })
  return jsonResponse(await listIssuersForAdmin(query))
})

adminListingController.get('/agent/runs', async (context) => {
  const query = parseQuery(AgentRunQuery, {
    ...pagination(context),
    graphName: context.req.query('graphName'),
    status: context.req.query('status'),
    issuerId: context.req.query('issuerId'),
  })
  return jsonResponse(await listAgentRuns(query))
})

adminListingController.get('/agent/runs/:runId', async (context) => {
  const raw = context.req.param('runId')
  if (!/^\d+$/.test(raw)) throw badRequest('invalid_run_id', 'runId harus angka.')
  return jsonResponse(await getAgentRunDetail(BigInt(raw)))
})
