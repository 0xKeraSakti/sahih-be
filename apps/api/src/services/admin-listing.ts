import { z } from 'zod'

import { type AgentGraphName, type AgentRunStatus, type PurchaseStatus, type ReportStatus } from '@sahih/db'

import { notFound } from '../http/errors.js'
import { paginate, type Paginated } from '../http/response.js'
import {
  countToolCallsForRuns,
  findAgentRunById,
  findAgentRuns,
  findGateVerdictsForRuns,
  findIssuersForAdmin,
  findPurchasesForAdmin,
  findReportsForAdmin,
  findToolCallsByRun,
} from '../repositories/index.js'

export interface AdminListQuery {
  page: number
  limit: number
}

export interface GateSummary {
  passed: number
  failed: number
  deferred: number
}

const GateVerdictShape = z.object({
  checks: z
    .array(z.object({ status: z.enum(['passed', 'failed', 'deferred']) }))
    .default([]),
})

function emptyGateSummary(): GateSummary {
  return { passed: 0, failed: 0, deferred: 0 }
}

function accumulateGateVerdict(summary: GateSummary, verdict: unknown): void {
  const parsed = GateVerdictShape.safeParse(verdict)
  if (!parsed.success) return
  for (const check of parsed.data.checks) summary[check.status] += 1
}

export async function listReports(
  query: AdminListQuery & { status?: ReportStatus; issuerId?: string },
) {
  const rows = await findReportsForAdmin(
    { status: query.status, issuerId: query.issuerId },
    query.page,
    query.limit,
  )

  const items = rows.map((row) => ({
    reportId: row.reportId.toString(),
    issuerId: row.issuerId,
    businessName: row.businessName,
    period: row.period,
    status: row.status,
    totalRevenue: row.totalRevenue.toString(),
    qrisRevenue: row.qrisRevenue?.toString() ?? null,
    deviation: row.deviation?.toString() ?? null,
    consistencyScore: row.consistencyScore,
    flagged: row.flagged,
    submittedAt: row.submittedAt,
    reviewedAt: row.reviewedAt,
    hasAgentRun: row.hasAgentRun,
  }))

  return paginate(items, query.page, query.limit)
}

export async function listPurchases(
  query: AdminListQuery & { status?: PurchaseStatus; issuerId?: string },
) {
  const rows = await findPurchasesForAdmin(
    { status: query.status, issuerId: query.issuerId },
    query.page,
    query.limit,
  )

  const items = rows.map((row) => ({
    purchaseId: row.purchaseId.toString(),
    issuerId: row.issuerId,
    holderAddress: row.holderAddress,
    paidAmount: row.paidAmount.toString(),
    pricePerUnit: row.pricePerUnit.toString(),
    units: row.units.toString(),
    changeAmount: row.changeAmount.toString(),
    status: row.status,
    paymentSource: row.paymentSource,
    txHash: row.txHash,
    error: row.error,
    createdAt: row.createdAt,
    paidAt: row.paidAt,
    completedAt: row.completedAt,
  }))

  return paginate(items, query.page, query.limit)
}

export async function listIssuers(
  query: AdminListQuery & { deployed?: boolean; active?: boolean },
) {
  const rows = await findIssuersForAdmin({
    page: query.page,
    limit: query.limit,
    deployed: query.deployed,
    active: query.active,
  })

  const items = rows.map((row) => ({
    issuerId: row.issuerId,
    businessName: row.businessName,
    accountId: row.accountId.toString(),
    issuerWallet: row.issuerWallet,
    contractAddress: row.contractAddress,
    profitSharingRatio: row.profitSharingRatio,
    pricePerUnit: row.pricePerUnit?.toString() ?? null,
    maxSupply: row.maxSupply?.toString() ?? null,
    isActive: row.isActive,
    deployedAt: row.deployedAt,
    circulatingSupply: row.circulatingSupply,
    holderCount: Number(row.holderCount),
    latestScore: row.latestScore,
    pendingReportCount: Number(row.pendingReportCount),
  }))

  return paginate(items, query.page, query.limit)
}

export interface AgentRunListItem {
  runId: string
  graphName: AgentGraphName
  issuerId: string | null
  period: string | null
  status: AgentRunStatus
  model: string
  promptVersion: string
  dryRun: boolean
  startedAt: Date
  endedAt: Date | null
  error: string | null
  decision: string | null
  toolCallCount: number
  gateSummary: GateSummary
}

export async function listAgentRuns(
  query: AdminListQuery & {
    graphName?: AgentGraphName
    status?: AgentRunStatus
    issuerId?: string
  },
): Promise<Paginated<AgentRunListItem>> {
  const rows = await findAgentRuns(
    { graphName: query.graphName, status: query.status, issuerId: query.issuerId },
    query.page,
    query.limit,
  )

  const runIds = rows.map((row) => row.runId)
  const [verdictRows, countRows] = await Promise.all([
    findGateVerdictsForRuns(runIds),
    countToolCallsForRuns(runIds),
  ])

  const summaryByRun = new Map<string, GateSummary>()
  for (const row of verdictRows) {
    const key = row.runId.toString()
    const summary = summaryByRun.get(key) ?? emptyGateSummary()
    accumulateGateVerdict(summary, row.gateVerdict)
    summaryByRun.set(key, summary)
  }

  const countByRun = new Map(countRows.map((row) => [row.runId.toString(), Number(row.total)]))

  const items = rows.map((row) => ({
    runId: row.runId.toString(),
    graphName: row.graphName,
    issuerId: row.issuerId,
    period: row.period,
    status: row.status,
    model: row.model,
    promptVersion: row.promptVersion,
    dryRun: row.dryRun,
    startedAt: row.startedAt,
    endedAt: row.endedAt,
    error: row.error,
    decision: row.decision,
    toolCallCount: countByRun.get(row.runId.toString()) ?? 0,
    gateSummary: summaryByRun.get(row.runId.toString()) ?? emptyGateSummary(),
  }))

  return paginate(items, query.page, query.limit)
}

export async function getAgentRunDetail(runId: bigint) {
  const run = await findAgentRunById(runId)
  if (run === null) {
    throw notFound('agent_run_not_found', `Run ${runId.toString()} tidak ditemukan.`)
  }

  const toolCalls = await findToolCallsByRun(runId)

  return {
    runId: run.runId.toString(),
    graphName: run.graphName,
    issuerId: run.issuerId,
    period: run.period,
    status: run.status,
    model: run.model,
    promptVersion: run.promptVersion,
    helperVersions: run.helperVersions,
    dryRun: run.dryRun,
    input: run.input,
    output: run.output,
    startedAt: run.startedAt,
    endedAt: run.endedAt,
    error: run.error,
    decision:
      run.decision === null || run.decisionCreatedAt === null
        ? null
        : {
            decision: run.decision,
            reasoning: run.decisionReasoning,
            concerns: run.decisionConcerns ?? [],
            createdAt: run.decisionCreatedAt,
          },
    toolCalls: toolCalls.map((call) => ({
      seq: call.seq,
      toolName: call.toolName,
      args: call.args,
      result: call.result,
      gateVerdict: call.gateVerdict,
      durationMs: call.durationMs,
      createdAt: call.createdAt,
    })),
  }
}
