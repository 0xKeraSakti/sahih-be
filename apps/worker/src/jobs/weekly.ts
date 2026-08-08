import { and, desc, eq, inArray, lte } from 'drizzle-orm'

import { financialReports, getDb, issuers, periods } from '@sahih/db'

import { JOB_REVIEW_REPORT, JOB_RUN_DISTRIBUTION } from '../config.js'
import { agentQueue } from '../queues.js'

const MS_PER_DAY = 86_400_000
const ISO_DATE_LENGTH = 10

export interface EnqueueResult {
  periodCode: string | null
  enqueued: number
}

function isoDate(date: Date): string {
  return date.toISOString().slice(0, ISO_DATE_LENGTH)
}

async function lastCompletedPeriod(): Promise<{ id: bigint; code: string } | null> {
  const yesterday = isoDate(new Date(Date.now() - MS_PER_DAY))
  const rows = await getDb()
    .select({ id: periods.id, code: periods.code })
    .from(periods)
    .where(lte(periods.endDate, yesterday))
    .orderBy(desc(periods.endDate))
    .limit(1)
  return rows[0] ?? null
}

export async function enqueueWeeklyVerification(): Promise<EnqueueResult> {
  const period = await lastCompletedPeriod()
  if (period === null) return { periodCode: null, enqueued: 0 }

  const reports = await getDb()
    .select({ id: financialReports.id })
    .from(financialReports)
    .where(
      and(
        eq(financialReports.periodId, period.id),
        inArray(financialReports.status, ['submitted', 'under_review']),
      ),
    )

  const queue = agentQueue()
  for (const report of reports) {
    await queue.add(
      JOB_REVIEW_REPORT,
      { reportId: report.id.toString() },
      { jobId: `review:${report.id.toString()}` },
    )
  }

  return { periodCode: period.code, enqueued: reports.length }
}

export async function enqueueWeeklyDistribution(): Promise<EnqueueResult> {
  const period = await lastCompletedPeriod()
  if (period === null) return { periodCode: null, enqueued: 0 }

  const rows = await getDb()
    .select({ issuerId: issuers.issuerId })
    .from(financialReports)
    .innerJoin(issuers, eq(issuers.id, financialReports.issuerId))
    .where(
      and(
        eq(financialReports.periodId, period.id),
        inArray(financialReports.status, ['approved', 'attested']),
      ),
    )

  const queue = agentQueue()
  for (const row of rows) {
    await queue.add(
      JOB_RUN_DISTRIBUTION,
      { issuerId: row.issuerId, periodCode: period.code },
      { jobId: `distribute:${row.issuerId}:${period.code}` },
    )
  }

  return { periodCode: period.code, enqueued: rows.length }
}
