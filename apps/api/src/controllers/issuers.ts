import { Hono } from 'hono'
import { z } from 'zod'

import type { ApiEnv } from '../middleware/index.js'

import { jsonResponse, paginate } from '../http/response.js'
import { DateRangeQuery, MAX_CATEGORY_LENGTH, PaginationQuery } from '../http/schemas.js'
import { parseQuery } from '../http/validate.js'
import {
  getIssuerAttestations,
  getIssuerPerformance,
  getIssuerProfile,
  listIssuers,
} from '../services/index.js'

const ListQuery = PaginationQuery.extend({
  status: z.enum(['active', 'inactive']).optional(),
  category: z.string().max(MAX_CATEGORY_LENGTH).optional(),
})

export const issuersController = new Hono<ApiEnv>()

issuersController.get('/', async (context) => {
  const query = parseQuery(ListQuery, {
    page: context.req.query('page'),
    limit: context.req.query('limit'),
    status: context.req.query('status'),
    category: context.req.query('category'),
  })

  const rows = await listIssuers(query)
  return jsonResponse(paginate(rows, query.page, query.limit))
})

issuersController.get('/:issuerId', async (context) =>
  jsonResponse(await getIssuerProfile(context.req.param('issuerId'))),
)

issuersController.get('/:issuerId/performance', async (context) => {
  const query = parseQuery(DateRangeQuery, {
    from: context.req.query('from'),
    to: context.req.query('to'),
  })
  return jsonResponse(
    await getIssuerPerformance(context.req.param('issuerId'), query.from, query.to),
  )
})

issuersController.get('/:issuerId/attestations', async (context) =>
  jsonResponse(await getIssuerAttestations(context.req.param('issuerId'))),
)
