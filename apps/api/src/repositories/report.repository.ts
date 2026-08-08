import { and, asc, desc, eq, gte, lte, ne, sql, type SQL } from 'drizzle-orm'

import {
  financialReports,
  getDb,
  issuers,
  periods,
  qrisTransactions,
  type ReportStatus,
} from '@sahih/db'

import { pageBounds } from '../http/validate.js'

export interface PeriodRow {
  id: bigint
  code: string
  startDate: string
  endDate: string
}

export interface OwnedReportRow {
  id: bigint
  status: ReportStatus
  periodId: bigint
  period: string
  periodStart: string
  periodEnd: string
  totalRevenue: bigint
  cashRevenue: bigint
  digitalRevenue: bigint
  notes: string | null
  qrisRevenue: bigint | null
  deviation: bigint | null
  consistencyScore: number | null
  flagged: boolean
  submittedAt: Date | null
  reviewedAt: Date | null
}

export interface ReportWriteValues {
  totalRevenue: bigint
  cashRevenue: bigint
  digitalRevenue: bigint
  notes: string | null
  status: ReportStatus
  qrisRevenue: bigint
  deviation: bigint
  consistencyScore: number
  flagged: boolean
  submittedAt: Date | null
}

export interface AdminReportFilter {
  status?: ReportStatus
  issuerId?: string
}

export async function findPeriodByCode(periodCode: string): Promise<PeriodRow | null> {
  const rows = await getDb()
    .select({
      id: periods.id,
      code: periods.code,
      startDate: periods.startDate,
      endDate: periods.endDate,
    })
    .from(periods)
    .where(eq(periods.code, periodCode))
    .limit(1)

  return rows[0] ?? null
}

export async function findActiveReportForPeriod(
  issuerRowId: bigint,
  periodId: bigint,
  excludeReportId?: bigint,
): Promise<{ id: bigint; status: ReportStatus } | null> {
  const conditions: SQL[] = [
    eq(financialReports.issuerId, issuerRowId),
    eq(financialReports.periodId, periodId),
    sql`${financialReports.status} in ('approved','attested','submitted','under_review')`,
  ]
  if (excludeReportId !== undefined) conditions.push(ne(financialReports.id, excludeReportId))

  const rows = await getDb()
    .select({ id: financialReports.id, status: financialReports.status })
    .from(financialReports)
    .where(and(...conditions))
    .limit(1)

  return rows[0] ?? null
}

export async function findQrisTransactionsInRange(
  issuerRowId: bigint,
  startDate: string,
  endDate: string,
): Promise<{ occurredAt: Date; amount: bigint }[]> {
  return getDb()
    .select({ occurredAt: qrisTransactions.occurredAt, amount: qrisTransactions.amount })
    .from(qrisTransactions)
    .where(
      and(
        eq(qrisTransactions.issuerId, issuerRowId),
        gte(qrisTransactions.txnDate, startDate),
        lte(qrisTransactions.txnDate, endDate),
      ),
    )
}

export async function findReportHistoryUpTo(
  issuerRowId: bigint,
  startDate: string,
): Promise<{ period: string; reportedRevenue: bigint; qrisRevenue: bigint | null }[]> {
  return getDb()
    .select({
      period: periods.code,
      reportedRevenue: financialReports.totalRevenue,
      qrisRevenue: financialReports.qrisRevenue,
    })
    .from(financialReports)
    .innerJoin(periods, eq(periods.id, financialReports.periodId))
    .where(
      and(
        eq(financialReports.issuerId, issuerRowId),
        ne(financialReports.status, 'rejected'),
        lte(periods.startDate, startDate),
      ),
    )
    .orderBy(asc(periods.startDate))
}

export async function insertReport(
  issuerRowId: bigint,
  periodId: bigint,
  values: ReportWriteValues,
): Promise<{ id: bigint; submittedAt: Date | null } | null> {
  const [row] = await getDb()
    .insert(financialReports)
    .values({ issuerId: issuerRowId, periodId, ...values })
    .returning({ id: financialReports.id, submittedAt: financialReports.submittedAt })

  return row ?? null
}

export async function updateReportById(
  reportId: bigint,
  periodId: bigint,
  values: ReportWriteValues,
): Promise<void> {
  await getDb()
    .update(financialReports)
    .set({ periodId, ...values, reviewedAt: null })
    .where(eq(financialReports.id, reportId))
}

export async function promoteReportToSubmitted(
  reportId: bigint,
  values: Omit<ReportWriteValues, 'totalRevenue' | 'cashRevenue' | 'digitalRevenue' | 'notes'>,
): Promise<void> {
  await getDb()
    .update(financialReports)
    .set({ ...values, reviewedAt: null })
    .where(eq(financialReports.id, reportId))
}

export async function deleteReportById(reportId: bigint): Promise<void> {
  await getDb().delete(financialReports).where(eq(financialReports.id, reportId))
}

export async function findOwnedReport(
  issuerRowId: bigint,
  reportId: bigint,
): Promise<OwnedReportRow | null> {
  const rows = await getDb()
    .select({
      id: financialReports.id,
      status: financialReports.status,
      periodId: financialReports.periodId,
      period: periods.code,
      periodStart: periods.startDate,
      periodEnd: periods.endDate,
      totalRevenue: financialReports.totalRevenue,
      cashRevenue: financialReports.cashRevenue,
      digitalRevenue: financialReports.digitalRevenue,
      notes: financialReports.notes,
      qrisRevenue: financialReports.qrisRevenue,
      deviation: financialReports.deviation,
      consistencyScore: financialReports.consistencyScore,
      flagged: financialReports.flagged,
      submittedAt: financialReports.submittedAt,
      reviewedAt: financialReports.reviewedAt,
    })
    .from(financialReports)
    .innerJoin(periods, eq(periods.id, financialReports.periodId))
    .where(and(eq(financialReports.id, reportId), eq(financialReports.issuerId, issuerRowId)))
    .limit(1)

  return rows[0] ?? null
}

export async function findReportsByIssuer(issuerRowId: bigint, page: number, limit: number) {
  const { offset, fetchLimit } = pageBounds(page, limit)
  return getDb()
    .select({
      reportId: financialReports.id,
      period: periods.code,
      status: financialReports.status,
      totalRevenue: financialReports.totalRevenue,
      qrisRevenue: financialReports.qrisRevenue,
      deviation: financialReports.deviation,
      consistencyScore: financialReports.consistencyScore,
      flagged: financialReports.flagged,
      submittedAt: financialReports.submittedAt,
      reviewedAt: financialReports.reviewedAt,
    })
    .from(financialReports)
    .innerJoin(periods, eq(periods.id, financialReports.periodId))
    .where(eq(financialReports.issuerId, issuerRowId))
    .orderBy(desc(periods.startDate))
    .limit(fetchLimit)
    .offset(offset)
}

export async function findReportsForAdmin(
  filter: AdminReportFilter,
  page: number,
  limit: number,
) {
  const { offset, fetchLimit } = pageBounds(page, limit)
  const conditions: SQL[] = []
  if (filter.status !== undefined) conditions.push(eq(financialReports.status, filter.status))
  if (filter.issuerId !== undefined) conditions.push(eq(issuers.issuerId, filter.issuerId))

  return getDb()
    .select({
      reportId: financialReports.id,
      issuerId: issuers.issuerId,
      businessName: issuers.businessName,
      period: periods.code,
      status: financialReports.status,
      totalRevenue: financialReports.totalRevenue,
      qrisRevenue: financialReports.qrisRevenue,
      deviation: financialReports.deviation,
      consistencyScore: financialReports.consistencyScore,
      flagged: financialReports.flagged,
      submittedAt: financialReports.submittedAt,
      reviewedAt: financialReports.reviewedAt,
      // Literal `financial_reports.x`, not `${financialReports.x}` — an interpolated column is
      // rendered unqualified and would bind to `agent_runs`, making the predicate `ar.issuer_id =
      // ar.issuer_id` and the exists() true for every report as soon as any run exists.
      hasAgentRun: sql<boolean>`exists (
        select 1 from agent_runs ar
        where ar.issuer_id = financial_reports.issuer_id
          and ar.period_id = financial_reports.period_id
          and ar.graph_name = 'report_review'
      )`,
    })
    .from(financialReports)
    .innerJoin(periods, eq(periods.id, financialReports.periodId))
    .innerJoin(issuers, eq(issuers.id, financialReports.issuerId))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(financialReports.id))
    .limit(fetchLimit)
    .offset(offset)
}
