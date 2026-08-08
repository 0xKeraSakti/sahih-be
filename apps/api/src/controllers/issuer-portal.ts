import { Hono, type Context } from 'hono'
import { z } from 'zod'

import {
  badRequest,
  forbidden,
  STATUS_CREATED,
  unprocessable,
} from '../http/errors.js'
import { emptyResponse, fileResponse, jsonResponse, paginate } from '../http/response.js'
import {
  DateRangeQuery,
  MAX_ATTACHMENTS_PER_SUBMISSION,
  MAX_BUSINESS_NAME_LENGTH,
  MAX_CATEGORY_LENGTH,
  MAX_DESCRIPTION_LENGTH,
  MAX_REGION_LENGTH,
  MAX_REPORT_NOTES_LENGTH,
  MoneyInput,
  PaginationQuery,
  PeriodCodeInput,
  toBigIntMoney,
} from '../http/schemas.js'
import { parseBody, parseQuery } from '../http/validate.js'
import {
  requireAuth,
  requireRole,
  resolveIssuerScope,
  ROLE_ISSUER,
  type ApiEnv,
} from '../middleware/index.js'
import {
  deleteDraftReport,
  deleteUnattachedAttachment,
  promoteDraft,
  getIssuerDistributions,
  getIssuerQrisDaily,
  getIssuerScoreHistory,
  getIssuerSelf,
  getReportDetail,
  listIssuerHolders,
  listReports,
  readOwnedAttachment,
  storeAttachment,
  submitReport,
  updateIssuerProfile,
  updateReport,
} from '../services/index.js'

const ATTACHMENT_FIELD = 'file'

const ProfileBody = z.object({
  businessName: z.string().min(1).max(MAX_BUSINESS_NAME_LENGTH).optional(),
  category: z.string().max(MAX_CATEGORY_LENGTH).nullable().optional(),
  province: z.string().max(MAX_REGION_LENGTH).nullable().optional(),
  city: z.string().max(MAX_REGION_LENGTH).nullable().optional(),
  description: z.string().max(MAX_DESCRIPTION_LENGTH).nullable().optional(),
})

const ReportBody = z.object({
  period: PeriodCodeInput,
  totalRevenue: MoneyInput,
  cashRevenue: MoneyInput,
  digitalRevenue: MoneyInput,
  notes: z.string().max(MAX_REPORT_NOTES_LENGTH).nullable().optional(),
  attachmentIds: z
    .array(z.union([z.string().regex(/^\d+$/), z.number().int().positive()]))
    .max(MAX_ATTACHMENTS_PER_SUBMISSION)
    .optional(),
  asDraft: z.boolean().optional(),
})

export const issuerPortalController = new Hono<ApiEnv>()

issuerPortalController.use('*', requireAuth(), requireRole(ROLE_ISSUER), resolveIssuerScope())

function issuerRowId(context: Context<ApiEnv>): bigint {
  const value = context.get('issuerRowId')
  if (value === null) throw forbidden('Scope issuer tidak terselesaikan.')
  return value
}

function reportIdParam(raw: string): bigint {
  if (!/^\d+$/.test(raw)) throw badRequest('invalid_report_id', 'reportId harus angka.')
  return BigInt(raw)
}

function attachmentIdParam(raw: string): bigint {
  if (!/^\d+$/.test(raw)) throw badRequest('invalid_attachment_id', 'attachmentId harus angka.')
  return BigInt(raw)
}

function toReportInput(body: z.infer<typeof ReportBody>) {
  return {
    periodCode: body.period,
    totalRevenue: toBigIntMoney(body.totalRevenue),
    cashRevenue: toBigIntMoney(body.cashRevenue),
    digitalRevenue: toBigIntMoney(body.digitalRevenue),
    notes: body.notes ?? null,
    attachmentIds: (body.attachmentIds ?? []).map((value) => BigInt(value)),
    asDraft: body.asDraft ?? false,
  }
}

issuerPortalController.get('/', async (context) => {
  const issuer = await getIssuerSelf(issuerRowId(context))
  return jsonResponse(issuer)
})

issuerPortalController.put('/profile', async (context) => {
  const body = parseBody(ProfileBody, await context.req.json())
  const updated = await updateIssuerProfile(issuerRowId(context), body)
  return jsonResponse(updated)
})

issuerPortalController.get('/transactions', async (context) => {
  const query = parseQuery(DateRangeQuery, {
    from: context.req.query('from'),
    to: context.req.query('to'),
  })
  const rows = await getIssuerQrisDaily(issuerRowId(context), query.from, query.to)
  return jsonResponse({ daily: rows })
})

issuerPortalController.get('/score', async (context) => {
  const query = parseQuery(DateRangeQuery, {
    from: context.req.query('from'),
    to: context.req.query('to'),
  })
  const rows = await getIssuerScoreHistory(issuerRowId(context), query.from, query.to)
  return jsonResponse({ scores: rows })
})

issuerPortalController.get('/distributions', async (context) => {
  const query = parseQuery(PaginationQuery, {
    page: context.req.query('page'),
    limit: context.req.query('limit'),
  })
  const rows = await getIssuerDistributions(issuerRowId(context), query.page, query.limit)
  return jsonResponse(paginate(rows, query.page, query.limit))
})

issuerPortalController.get('/holders', async (context) => {
  const query = parseQuery(PaginationQuery, {
    page: context.req.query('page'),
    limit: context.req.query('limit'),
  })
  return jsonResponse(await listIssuerHolders(issuerRowId(context), query.page, query.limit))
})

issuerPortalController.get('/reports/attachments/:attachmentId/download', async (context) => {
  const download = await readOwnedAttachment(
    issuerRowId(context),
    attachmentIdParam(context.req.param('attachmentId')),
  )
  return fileResponse(download)
})

issuerPortalController.post('/reports/attachments', async (context) => {
  const form = await context.req.parseBody()
  const file = form[ATTACHMENT_FIELD]

  if (!(file instanceof File)) {
    throw unprocessable(
      'missing_file',
      `Kirim file lewat multipart/form-data dengan field "${ATTACHMENT_FIELD}".`,
    )
  }

  const stored = await storeAttachment(issuerRowId(context), file)
  return jsonResponse(
    {
      attachmentId: stored.attachmentId,
      filename: stored.filename,
      contentType: stored.contentType,
      sizeBytes: stored.sizeBytes,
      sha256: stored.sha256,
      uploadedAt: stored.uploadedAt,
    },
    STATUS_CREATED,
  )
})

issuerPortalController.delete('/reports/attachments/:attachmentId', async (context) => {
  await deleteUnattachedAttachment(
    issuerRowId(context),
    attachmentIdParam(context.req.param('attachmentId')),
  )
  return emptyResponse()
})

issuerPortalController.post('/reports', async (context) => {
  const body = parseBody(ReportBody, await context.req.json())
  const result = await submitReport(issuerRowId(context), toReportInput(body))
  return jsonResponse(result, STATUS_CREATED)
})

issuerPortalController.get('/reports', async (context) => {
  const query = parseQuery(PaginationQuery, {
    page: context.req.query('page'),
    limit: context.req.query('limit'),
  })
  const rows = await listReports(issuerRowId(context), query.page, query.limit)
  return jsonResponse(paginate(rows, query.page, query.limit))
})

issuerPortalController.get('/reports/:reportId', async (context) =>
  jsonResponse(
    await getReportDetail(issuerRowId(context), reportIdParam(context.req.param('reportId'))),
  ),
)

issuerPortalController.put('/reports/:reportId', async (context) => {
  const body = parseBody(ReportBody, await context.req.json())
  const result = await updateReport(
    issuerRowId(context),
    reportIdParam(context.req.param('reportId')),
    toReportInput(body),
  )
  return jsonResponse(result)
})

issuerPortalController.post('/reports/:reportId/submit', async (context) =>
  jsonResponse(
    await promoteDraft(issuerRowId(context), reportIdParam(context.req.param('reportId'))),
  ),
)

issuerPortalController.delete('/reports/:reportId', async (context) => {
  await deleteDraftReport(issuerRowId(context), reportIdParam(context.req.param('reportId')))
  return emptyResponse()
})
