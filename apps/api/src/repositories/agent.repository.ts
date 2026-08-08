import { and, asc, desc, eq, sql, type SQL } from 'drizzle-orm'

import {
  agentDecisions,
  agentRuns,
  agentToolCalls,
  getDb,
  issuers,
  periods,
  type AgentGraphName,
  type AgentRunStatus,
} from '@sahih/db'

import { pageBounds } from '../http/validate.js'

export interface AgentReviewRow {
  decision: string
  reasoning: string | null
  concerns: string[] | null
  createdAt: Date
  dryRun: boolean
}

export interface AgentRunListRow {
  runId: bigint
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
}

export interface AgentRunDetailRow extends AgentRunListRow {
  helperVersions: unknown
  input: unknown
  output: unknown
  decisionReasoning: string | null
  decisionConcerns: string[] | null
  decisionCreatedAt: Date | null
}

export interface AgentToolCallRow {
  seq: number
  toolName: string
  args: unknown
  result: unknown
  gateVerdict: unknown
  durationMs: number | null
  createdAt: Date
}

export interface AgentRunFilter {
  graphName?: AgentGraphName
  status?: AgentRunStatus
  issuerId?: string
}

export async function findLatestReviewForPeriod(
  issuerRowId: bigint,
  periodId: bigint,
): Promise<AgentReviewRow | null> {
  const rows = await getDb()
    .select({
      decision: agentDecisions.decision,
      reasoning: agentDecisions.reasoning,
      concerns: agentDecisions.concerns,
      createdAt: agentDecisions.createdAt,
      dryRun: agentRuns.dryRun,
    })
    .from(agentDecisions)
    .innerJoin(agentRuns, eq(agentRuns.id, agentDecisions.runId))
    .where(
      and(
        eq(agentRuns.issuerId, issuerRowId),
        eq(agentRuns.periodId, periodId),
        eq(agentRuns.graphName, 'report_review'),
      ),
    )
    .orderBy(desc(agentRuns.startedAt))
    .limit(1)

  return rows[0] ?? null
}

function agentRunConditions(filter: AgentRunFilter): SQL[] {
  const conditions: SQL[] = []
  if (filter.graphName !== undefined) conditions.push(eq(agentRuns.graphName, filter.graphName))
  if (filter.status !== undefined) conditions.push(eq(agentRuns.status, filter.status))
  if (filter.issuerId !== undefined) conditions.push(eq(issuers.issuerId, filter.issuerId))
  return conditions
}

export async function findAgentRuns(
  filter: AgentRunFilter,
  page: number,
  limit: number,
): Promise<AgentRunListRow[]> {
  const { offset, fetchLimit } = pageBounds(page, limit)
  const conditions = agentRunConditions(filter)

  return getDb()
    .select({
      runId: agentRuns.id,
      graphName: agentRuns.graphName,
      issuerId: issuers.issuerId,
      period: periods.code,
      status: agentRuns.status,
      model: agentRuns.model,
      promptVersion: agentRuns.promptVersion,
      dryRun: agentRuns.dryRun,
      startedAt: agentRuns.startedAt,
      endedAt: agentRuns.endedAt,
      error: agentRuns.error,
      decision: agentDecisions.decision,
    })
    .from(agentRuns)
    .leftJoin(issuers, eq(issuers.id, agentRuns.issuerId))
    .leftJoin(periods, eq(periods.id, agentRuns.periodId))
    .leftJoin(agentDecisions, eq(agentDecisions.runId, agentRuns.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(agentRuns.startedAt))
    .limit(fetchLimit)
    .offset(offset)
}

export async function findAgentRunById(runId: bigint): Promise<AgentRunDetailRow | null> {
  const rows = await getDb()
    .select({
      runId: agentRuns.id,
      graphName: agentRuns.graphName,
      issuerId: issuers.issuerId,
      period: periods.code,
      status: agentRuns.status,
      model: agentRuns.model,
      promptVersion: agentRuns.promptVersion,
      dryRun: agentRuns.dryRun,
      startedAt: agentRuns.startedAt,
      endedAt: agentRuns.endedAt,
      error: agentRuns.error,
      helperVersions: agentRuns.helperVersions,
      input: agentRuns.input,
      output: agentRuns.output,
      decision: agentDecisions.decision,
      decisionReasoning: agentDecisions.reasoning,
      decisionConcerns: agentDecisions.concerns,
      decisionCreatedAt: agentDecisions.createdAt,
    })
    .from(agentRuns)
    .leftJoin(issuers, eq(issuers.id, agentRuns.issuerId))
    .leftJoin(periods, eq(periods.id, agentRuns.periodId))
    .leftJoin(agentDecisions, eq(agentDecisions.runId, agentRuns.id))
    .where(eq(agentRuns.id, runId))
    .limit(1)

  return rows[0] ?? null
}

export async function findToolCallsByRun(runId: bigint): Promise<AgentToolCallRow[]> {
  return getDb()
    .select({
      seq: agentToolCalls.seq,
      toolName: agentToolCalls.toolName,
      args: agentToolCalls.args,
      result: agentToolCalls.result,
      gateVerdict: agentToolCalls.gateVerdict,
      durationMs: agentToolCalls.durationMs,
      createdAt: agentToolCalls.createdAt,
    })
    .from(agentToolCalls)
    .where(eq(agentToolCalls.runId, runId))
    .orderBy(asc(agentToolCalls.seq))
}

export async function findGateVerdictsForRuns(
  runIds: readonly bigint[],
): Promise<{ runId: bigint; gateVerdict: unknown }[]> {
  if (runIds.length === 0) return []

  return getDb()
    .select({ runId: agentToolCalls.runId, gateVerdict: agentToolCalls.gateVerdict })
    .from(agentToolCalls)
    .where(
      and(
        sql`${agentToolCalls.runId} in ${runIds}`,
        sql`${agentToolCalls.gateVerdict} is not null`,
      ),
    )
}

export async function countToolCallsForRuns(
  runIds: readonly bigint[],
): Promise<{ runId: bigint; total: string }[]> {
  if (runIds.length === 0) return []

  return getDb()
    .select({ runId: agentToolCalls.runId, total: sql<string>`count(*)::text` })
    .from(agentToolCalls)
    .where(sql`${agentToolCalls.runId} in ${runIds}`)
    .groupBy(agentToolCalls.runId)
}
