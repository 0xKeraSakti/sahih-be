import { Hono, type Context } from 'hono'
import { z } from 'zod'

import { unauthorized } from '../http/errors.js'
import { jsonResponse, paginate } from '../http/response.js'
import { MAX_DISPLAY_NAME_LENGTH, PaginationQuery } from '../http/schemas.js'
import { parseBody, parseQuery } from '../http/validate.js'
import { requireAuth, requireVerifiedWallet, type ApiEnv } from '../middleware/index.js'
import {
  getDistributionsReceived,
  getHoldings,
  getPortfolioSummary,
  listPurchases,
  updateInvestorProfile,
} from '../services/index.js'

const ProfileBody = z.object({
  displayName: z.string().min(1).max(MAX_DISPLAY_NAME_LENGTH).nullable(),
})

export const meController = new Hono<ApiEnv>()

meController.use('*', requireAuth(), requireVerifiedWallet())

function accountId(context: Context<ApiEnv>): bigint {
  const session = context.get('session')
  if (session === null) throw unauthorized()
  return session.accountId
}

function pagination(context: Context<ApiEnv>) {
  return parseQuery(PaginationQuery, {
    page: context.req.query('page'),
    limit: context.req.query('limit'),
  })
}

meController.put('/profile', async (context) => {
  const body = parseBody(ProfileBody, await context.req.json())
  return jsonResponse(await updateInvestorProfile(accountId(context), body.displayName))
})

meController.get('/portfolio', async (context) =>
  jsonResponse(await getPortfolioSummary(accountId(context))),
)

meController.get('/holdings', async (context) =>
  jsonResponse({ holdings: await getHoldings(accountId(context)) }),
)

meController.get('/distributions', async (context) => {
  const query = pagination(context)
  const rows = await getDistributionsReceived(accountId(context), query.page, query.limit)
  return jsonResponse(paginate(rows, query.page, query.limit))
})

meController.get('/purchases', async (context) => {
  const query = pagination(context)
  const rows = await listPurchases(accountId(context), query.page, query.limit)
  return jsonResponse(paginate(rows, query.page, query.limit))
})
