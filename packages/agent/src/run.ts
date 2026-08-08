import { finishRun, startRun } from './audit/index.js'
import { agentConfig } from './config.js'
import { loadDistributionContext } from './data/holders.js'
import { loadReviewContext } from './data/report.js'
import { distributionGraph } from './graphs/distribution.js'
import { reportReviewGraph } from './graphs/report-review.js'

export interface ReviewRunSummary {
  runId: bigint
  reportId: bigint
  dryRun: boolean
  decision: string | null
  reasoning: string | null
  dataRefHash: string | null
  score: number | null
  submissions: { method: string; submitted: boolean }[]
  gateRejections: string[]
}

export interface DistributionRunSummary {
  runId: bigint
  issuerId: string
  period: string
  dryRun: boolean
  totalAmount: string | null
  batchCount: number
  calculationRefHash: string | null
  submissions: { method: string; submitted: boolean }[]
  gateRejections: string[]
}

export async function runReportReview(reportId: bigint): Promise<ReviewRunSummary> {
  const context = await loadReviewContext(reportId)
  const runId = await startRun({
    graphName: 'report_review',
    issuerId: context.issuer.id,
    periodId: context.period.id,
    input: { reportId, period: context.period.code, issuerId: context.issuer.issuerId },
  })

  try {
    const state = (await reportReviewGraph.invoke({ reportId, runId }))
    const summary: ReviewRunSummary = {
      runId,
      reportId,
      dryRun: agentConfig().dryRun,
      decision: state.decision?.decision ?? null,
      reasoning: state.decision?.reasoning ?? null,
      dataRefHash: state.artifact?.refHash ?? null,
      score: state.artifact?.score.score ?? null,
      submissions: state.submissions.map((entry) => ({
        method: entry.method,
        submitted: entry.submitted,
      })),
      gateRejections: state.gateRejections,
    }
    await finishRun(runId, 'completed', summary)
    return summary
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause)
    await finishRun(runId, 'failed', { error: message }, message)
    throw cause
  }
}

export async function runDistribution(
  issuerIdString: string,
  periodCode: string,
): Promise<DistributionRunSummary> {
  const context = await loadDistributionContext(issuerIdString, periodCode)
  const runId = await startRun({
    graphName: 'distribution',
    issuerId: context.issuer.id,
    periodId: context.period.id,
    input: { issuerId: issuerIdString, period: periodCode, holderCount: context.holders.length },
  })

  try {
    const state = (await distributionGraph.invoke({
      issuerIdString,
      periodCode,
      runId,
    }))

    const summary: DistributionRunSummary = {
      runId,
      issuerId: issuerIdString,
      period: periodCode,
      dryRun: agentConfig().dryRun,
      totalAmount: state.plan?.pool.totalAmount.toString() ?? null,
      batchCount: state.plan?.batchPlan.batchCount ?? 0,
      calculationRefHash: state.refHash,
      submissions: state.submissions.map((entry) => ({
        method: entry.method,
        submitted: entry.submitted,
      })),
      gateRejections: state.gateRejections,
    }
    await finishRun(runId, 'completed', summary)
    return summary
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause)
    await finishRun(runId, 'failed', { error: message }, message)
    throw cause
  }
}
