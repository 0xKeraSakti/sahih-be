import { agentDecisions, getDb, type AgentDecisionValue } from '@sahih/db'

export async function recordDecision(
  runId: bigint,
  decision: AgentDecisionValue,
  reasoning: string,
  concerns: readonly string[] = [],
): Promise<bigint> {
  const [row] = await getDb()
    .insert(agentDecisions)
    .values({ runId, decision, reasoning, concerns: [...concerns] })
    .returning({ id: agentDecisions.id })

  if (row === undefined) throw new Error('failed_to_record_decision')
  return row.id
}
