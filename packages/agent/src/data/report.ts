import { and, asc, desc, eq, gte, lte, ne } from 'drizzle-orm'

import {
  financialReports,
  getDb,
  issuerScores,
  issuers,
  periods,
  qrisTransactions,
  reportAttachments,
  type ReportStatus,
} from '@sahih/db'

const HISTORY_LIMIT = 12
const MS_PER_SECOND = 1_000
const END_OF_DAY_OFFSET_SECONDS = 86_399

export interface ReviewContext {
  report: {
    id: bigint
    status: ReportStatus
    totalRevenue: bigint
    cashRevenue: bigint
    digitalRevenue: bigint
    notes: string | null
  }
  issuer: {
    id: bigint
    issuerId: string
    businessName: string
    contractAddress: `0x${string}` | null
    profitSharingRatio: number
  }
  period: {
    id: bigint
    code: string
    startDate: string
    endDate: string
    startUnix: number
    endUnix: number
  }
  transactions: { timestamp: number; amount: bigint; externalRef: string }[]
  attachments: {
    id: bigint
    filename: string
    contentType: string
    sha256: string
    storageKey: string
  }[]
  reportHistory: { period: string; reportedRevenue: bigint; qrisRevenue: bigint }[]
  scoreHistory: { period: string; avgRevenue: bigint; volatilityIndex: number; score: number }[]
}

function dateToUnix(value: string, offsetSeconds = 0): number {
  return Math.floor(new Date(`${value}T00:00:00Z`).getTime() / MS_PER_SECOND) + offsetSeconds
}

export async function loadReviewContext(reportId: bigint): Promise<ReviewContext> {
  const database = getDb()

  const rows = await database
    .select({
      report: financialReports,
      issuer: issuers,
      period: periods,
    })
    .from(financialReports)
    .innerJoin(issuers, eq(issuers.id, financialReports.issuerId))
    .innerJoin(periods, eq(periods.id, financialReports.periodId))
    .where(eq(financialReports.id, reportId))
    .limit(1)

  const row = rows[0]
  if (row === undefined) throw new Error(`report_not_found:${reportId.toString()}`)

  const startUnix = dateToUnix(row.period.startDate)
  const endUnix = dateToUnix(row.period.endDate, END_OF_DAY_OFFSET_SECONDS)

  const transactions = await database
    .select({
      occurredAt: qrisTransactions.occurredAt,
      amount: qrisTransactions.amount,
      externalRef: qrisTransactions.externalRef,
    })
    .from(qrisTransactions)
    .where(
      and(
        eq(qrisTransactions.issuerId, row.issuer.id),
        gte(qrisTransactions.txnDate, row.period.startDate),
        lte(qrisTransactions.txnDate, row.period.endDate),
      ),
    )
    .orderBy(asc(qrisTransactions.occurredAt))

  const attachments = await database
    .select({
      id: reportAttachments.id,
      filename: reportAttachments.filename,
      contentType: reportAttachments.contentType,
      sha256: reportAttachments.sha256,
      storageKey: reportAttachments.storageKey,
    })
    .from(reportAttachments)
    .where(eq(reportAttachments.reportId, reportId))

  const history = await database
    .select({
      period: periods.code,
      reportedRevenue: financialReports.totalRevenue,
      qrisRevenue: financialReports.qrisRevenue,
    })
    .from(financialReports)
    .innerJoin(periods, eq(periods.id, financialReports.periodId))
    .where(
      and(
        eq(financialReports.issuerId, row.issuer.id),
        ne(financialReports.id, reportId),
        ne(financialReports.status, 'rejected'),
        lte(periods.startDate, row.period.startDate),
      ),
    )
    .orderBy(asc(periods.startDate))
    .limit(HISTORY_LIMIT)

  const scores = await database
    .select({
      period: periods.code,
      avgRevenue: issuerScores.avgRevenue,
      volatilityIndex: issuerScores.volatilityIndex,
      score: issuerScores.score,
    })
    .from(issuerScores)
    .innerJoin(periods, eq(periods.id, issuerScores.periodId))
    .where(eq(issuerScores.issuerId, row.issuer.id))
    .orderBy(desc(periods.startDate))
    .limit(HISTORY_LIMIT)

  return {
    report: {
      id: row.report.id,
      status: row.report.status,
      totalRevenue: row.report.totalRevenue,
      cashRevenue: row.report.cashRevenue,
      digitalRevenue: row.report.digitalRevenue,
      notes: row.report.notes,
    },
    issuer: {
      id: row.issuer.id,
      issuerId: row.issuer.issuerId,
      businessName: row.issuer.businessName,
      contractAddress: (row.issuer.contractAddress as `0x${string}` | null) ?? null,
      profitSharingRatio: row.issuer.profitSharingRatio,
    },
    period: {
      id: row.period.id,
      code: row.period.code,
      startDate: row.period.startDate,
      endDate: row.period.endDate,
      startUnix,
      endUnix,
    },
    transactions: transactions.map((entry) => ({
      timestamp: Math.floor(entry.occurredAt.getTime() / MS_PER_SECOND),
      amount: entry.amount,
      externalRef: entry.externalRef,
    })),
    attachments,
    reportHistory: history.map((entry) => ({
      period: entry.period,
      reportedRevenue: entry.reportedRevenue,
      qrisRevenue: entry.qrisRevenue ?? 0n,
    })),
    scoreHistory: scores.toReversed().map((entry) => ({
      period: entry.period,
      avgRevenue: entry.avgRevenue,
      volatilityIndex: entry.volatilityIndex,
      score: entry.score,
    })),
  }
}
