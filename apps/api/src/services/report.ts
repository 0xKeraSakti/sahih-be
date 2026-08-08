import { type ReportStatus } from '@sahih/db'
import {
  calculateReportConsistency,
  calculateRevenueMetrics,
  type ReportConsistency,
  type RevenueMetrics,
} from '@sahih/helpers'

import { conflict, notFound, unprocessable } from '../http/errors.js'
import {
  deleteReportById,
  findActiveReportForPeriod,
  findLatestReviewForPeriod,
  findOwnedReport,
  findPeriodByCode,
  findQrisTransactionsInRange,
  findReportHistoryUpTo,
  findReportsByIssuer,
  insertReport,
  promoteReportToSubmitted,
  updateReportById,
  type OwnedReportRow,
  type PeriodRow,
} from '../repositories/index.js'
import { claimAttachments, listAttachments, releaseAttachments } from './attachment.js'

const MS_PER_SECOND = 1_000
const END_OF_DAY_OFFSET_SECONDS = 86_399
const EDITABLE_STATUSES: ReportStatus[] = ['draft', 'rejected']
const LOCKED_STATUSES: ReportStatus[] = ['approved', 'attested']

export interface ReportInput {
  periodCode: string
  totalRevenue: bigint
  cashRevenue: bigint
  digitalRevenue: bigint
  notes: string | null
  attachmentIds: bigint[]
  asDraft: boolean
}

export interface QrisComparison {
  qrisRevenue: string
  deviation: string
  consistencyScore: number
  flagged: boolean
}

export interface ReportReview {
  decision: string
  reasoning: string | null
  concerns: string[]
  decidedAt: Date
  dryRun: boolean
}

function dateToUnix(value: string, offsetSeconds = 0): number {
  return Math.floor(new Date(`${value}T00:00:00Z`).getTime() / MS_PER_SECOND) + offsetSeconds
}

function assertBreakdownMatches(input: ReportInput): void {
  const sum = input.cashRevenue + input.digitalRevenue
  if (sum !== input.totalRevenue) {
    throw unprocessable(
      'revenue_breakdown_mismatch',
      `cashRevenue + digitalRevenue (${sum.toString()}) tidak sama dengan totalRevenue (${input.totalRevenue.toString()})`,
      { expected: input.totalRevenue.toString(), actual: sum.toString() },
    )
  }
}

async function resolvePeriod(periodCode: string): Promise<PeriodRow> {
  const period = await findPeriodByCode(periodCode)
  if (period === null) {
    throw notFound('period_not_found', `Periode ${periodCode} tidak ada di tabel periods.`)
  }
  return period
}

function assertPeriodFinished(period: { code: string; endDate: string }): void {
  const endedAt = dateToUnix(period.endDate, END_OF_DAY_OFFSET_SECONDS)
  const now = Math.floor(Date.now() / MS_PER_SECOND)
  if (endedAt >= now) {
    throw unprocessable(
      'period_not_finished',
      `Periode ${period.code} belum selesai, laporannya belum bisa disubmit.`,
      { periodEndsAt: endedAt },
    )
  }
}

async function assertNoLockedReport(
  issuerRowId: bigint,
  periodId: bigint,
  excludeReportId?: bigint,
): Promise<void> {
  const existing = await findActiveReportForPeriod(issuerRowId, periodId, excludeReportId)
  if (existing !== null) {
    throw conflict(
      'report_already_active',
      `Sudah ada laporan aktif untuk periode ini dengan status ${existing.status}.`,
      { reportId: existing.id.toString(), status: existing.status },
    )
  }
}

async function computeQrisComparison(
  issuerRowId: bigint,
  period: { startDate: string; endDate: string },
  totalRevenue: bigint,
): Promise<{ metrics: RevenueMetrics; consistency: ReportConsistency }> {
  const transactions = await findQrisTransactionsInRange(
    issuerRowId,
    period.startDate,
    period.endDate,
  )
  const history = await findReportHistoryUpTo(issuerRowId, period.startDate)

  const metrics = calculateRevenueMetrics({
    report: { totalRevenue },
    transactions: transactions.map((entry) => ({
      timestamp: Math.floor(entry.occurredAt.getTime() / MS_PER_SECOND),
      amount: entry.amount,
    })),
    periodStart: dateToUnix(period.startDate),
    periodEnd: dateToUnix(period.endDate, END_OF_DAY_OFFSET_SECONDS),
  })

  const consistency = calculateReportConsistency({
    reportedRevenue: totalRevenue,
    qrisRevenue: metrics.qrisRevenue,
    history: history.map((entry) => ({
      period: entry.period,
      reportedRevenue: entry.reportedRevenue,
      qrisRevenue: entry.qrisRevenue ?? 0n,
    })),
  })

  return { metrics, consistency }
}

function toQrisComparison(consistency: ReportConsistency, metrics: RevenueMetrics): QrisComparison {
  return {
    qrisRevenue: metrics.qrisRevenue.toString(),
    deviation: consistency.deviation.toString(),
    consistencyScore: consistency.consistencyScore,
    flagged: consistency.flagged,
  }
}

async function requireOwnedReport(issuerRowId: bigint, reportId: bigint): Promise<OwnedReportRow> {
  const report = await findOwnedReport(issuerRowId, reportId)
  if (report === null) {
    throw notFound('report_not_found', `Laporan ${reportId.toString()} tidak ditemukan.`)
  }
  return report
}

export async function submitReport(issuerRowId: bigint, input: ReportInput) {
  assertBreakdownMatches(input)
  const period = await resolvePeriod(input.periodCode)
  if (!input.asDraft) assertPeriodFinished(period)
  await assertNoLockedReport(issuerRowId, period.id)

  const { metrics, consistency } = await computeQrisComparison(
    issuerRowId,
    period,
    input.totalRevenue,
  )

  const status: ReportStatus = input.asDraft ? 'draft' : 'submitted'
  const row = await insertReport(issuerRowId, period.id, {
    totalRevenue: input.totalRevenue,
    cashRevenue: input.cashRevenue,
    digitalRevenue: input.digitalRevenue,
    notes: input.notes,
    status,
    qrisRevenue: metrics.qrisRevenue,
    deviation: consistency.deviation,
    consistencyScore: consistency.consistencyScore,
    flagged: consistency.flagged,
    submittedAt: input.asDraft ? null : new Date(),
  })

  if (row === null) throw conflict('report_insert_failed', 'Gagal menyimpan laporan.')
  await claimAttachments(issuerRowId, row.id, input.attachmentIds)

  return {
    reportId: row.id,
    period: period.code,
    status,
    submittedAt: row.submittedAt,
    qrisComparison: toQrisComparison(consistency, metrics),
  }
}

export async function listReports(issuerRowId: bigint, page: number, limit: number) {
  return findReportsByIssuer(issuerRowId, page, limit)
}

export async function getReportDetail(issuerRowId: bigint, reportId: bigint) {
  const report = await requireOwnedReport(issuerRowId, reportId)
  const [attachments, review] = await Promise.all([
    listAttachments(reportId),
    findLatestReviewForPeriod(issuerRowId, report.periodId),
  ])

  return {
    reportId: report.id,
    period: report.period,
    status: report.status,
    totalRevenue: report.totalRevenue,
    cashRevenue: report.cashRevenue,
    digitalRevenue: report.digitalRevenue,
    notes: report.notes,
    submittedAt: report.submittedAt,
    reviewedAt: report.reviewedAt,
    qrisComparison: {
      qrisRevenue: report.qrisRevenue?.toString() ?? null,
      deviation: report.deviation?.toString() ?? null,
      consistencyScore: report.consistencyScore,
      flagged: report.flagged,
    },
    attachments,
    review:
      review === null
        ? null
        : {
            decision: review.decision,
            reasoning: review.reasoning,
            concerns: review.concerns ?? [],
            decidedAt: review.createdAt,
            dryRun: review.dryRun,
          },
  }
}

export async function updateReport(issuerRowId: bigint, reportId: bigint, input: ReportInput) {
  const report = await requireOwnedReport(issuerRowId, reportId)

  if (!EDITABLE_STATUSES.includes(report.status)) {
    throw conflict(
      'report_not_editable',
      `Laporan berstatus ${report.status} tidak bisa diubah. Hanya draft dan rejected yang boleh.`,
      { status: report.status },
    )
  }

  assertBreakdownMatches(input)
  const period = await resolvePeriod(input.periodCode)
  if (!input.asDraft) assertPeriodFinished(period)
  await assertNoLockedReport(issuerRowId, period.id, reportId)

  const { metrics, consistency } = await computeQrisComparison(
    issuerRowId,
    period,
    input.totalRevenue,
  )

  const status: ReportStatus = input.asDraft ? 'draft' : 'submitted'
  await updateReportById(reportId, period.id, {
    totalRevenue: input.totalRevenue,
    cashRevenue: input.cashRevenue,
    digitalRevenue: input.digitalRevenue,
    notes: input.notes,
    status,
    qrisRevenue: metrics.qrisRevenue,
    deviation: consistency.deviation,
    consistencyScore: consistency.consistencyScore,
    flagged: consistency.flagged,
    submittedAt: input.asDraft ? null : new Date(),
  })

  await releaseAttachments(reportId)
  await claimAttachments(issuerRowId, reportId, input.attachmentIds)

  return {
    reportId,
    period: period.code,
    status,
    qrisComparison: toQrisComparison(consistency, metrics),
  }
}

export async function promoteDraft(issuerRowId: bigint, reportId: bigint) {
  const report = await requireOwnedReport(issuerRowId, reportId)

  if (report.status !== 'draft') {
    throw conflict(
      'report_not_draft',
      `Hanya draft yang bisa disubmit, laporan ini berstatus ${report.status}.`,
      { status: report.status },
    )
  }

  assertBreakdownMatches({
    periodCode: report.period,
    totalRevenue: report.totalRevenue,
    cashRevenue: report.cashRevenue,
    digitalRevenue: report.digitalRevenue,
    notes: report.notes,
    attachmentIds: [],
    asDraft: false,
  })
  assertPeriodFinished({ code: report.period, endDate: report.periodEnd })
  await assertNoLockedReport(issuerRowId, report.periodId, reportId)

  const { metrics, consistency } = await computeQrisComparison(
    issuerRowId,
    { startDate: report.periodStart, endDate: report.periodEnd },
    report.totalRevenue,
  )

  const status: ReportStatus = 'submitted'
  await promoteReportToSubmitted(reportId, {
    status,
    qrisRevenue: metrics.qrisRevenue,
    deviation: consistency.deviation,
    consistencyScore: consistency.consistencyScore,
    flagged: consistency.flagged,
    submittedAt: new Date(),
  })

  return {
    reportId,
    period: report.period,
    status,
    qrisComparison: toQrisComparison(consistency, metrics),
  }
}

export async function deleteDraftReport(issuerRowId: bigint, reportId: bigint): Promise<void> {
  const report = await requireOwnedReport(issuerRowId, reportId)

  if (report.status !== 'draft') {
    throw conflict(
      'report_not_deletable',
      `Hanya laporan berstatus draft yang bisa dihapus, ini ${report.status}.`,
      { status: report.status },
    )
  }

  await releaseAttachments(reportId)
  await deleteReportById(reportId)
}

export function isLockedStatus(status: ReportStatus): boolean {
  return LOCKED_STATUSES.includes(status)
}
