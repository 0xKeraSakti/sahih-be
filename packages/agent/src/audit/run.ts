import { eq } from 'drizzle-orm'

import {
  agentRuns,
  getDb,
  type AgentGraphName,
  type AgentRunStatus,
} from '@sahih/db'
import { HELPER_VERSIONS, serializeBigInt } from '@sahih/helpers'

import { agentConfig } from '../config.js'
import { PROMPT_VERSION_BUNDLE } from '../prompts/versions.js'

export interface StartRunInput {
  graphName: AgentGraphName
  issuerId?: bigint | null
  periodId?: bigint | null
  input: unknown
}

export async function startRun(params: StartRunInput): Promise<bigint> {
  const config = agentConfig()
  const [row] = await getDb()
    .insert(agentRuns)
    .values({
      graphName: params.graphName,
      issuerId: params.issuerId ?? null,
      periodId: params.periodId ?? null,
      status: 'running',
      model: config.model,
      promptVersion: PROMPT_VERSION_BUNDLE,
      helperVersions: HELPER_VERSIONS,
      dryRun: config.dryRun,
      input: serializeBigInt(params.input),
    })
    .returning({ id: agentRuns.id })

  if (row === undefined) throw new Error('failed_to_start_agent_run')
  return row.id
}

export async function finishRun(
  runId: bigint,
  status: AgentRunStatus,
  output: unknown,
  error?: string,
): Promise<void> {
  await getDb()
    .update(agentRuns)
    .set({
      status,
      output: serializeBigInt(output),
      error: error ?? null,
      endedAt: new Date(),
    })
    .where(eq(agentRuns.id, runId))
}
