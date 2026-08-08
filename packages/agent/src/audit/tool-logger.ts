import { BaseCallbackHandler } from '@langchain/core/callbacks/base'

import { agentToolCalls, getDb } from '@sahih/db'
import { serializeBigInt } from '@sahih/helpers'

interface PendingCall {
  seq: number
  toolName: string
  args: unknown
  startedAt: number
}

function safeJson(value: unknown): unknown {
  if (typeof value !== 'string') return serializeBigInt(value)
  const trimmed = value.trim()
  if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) return { raw: trimmed }
  try {
    return JSON.parse(trimmed) as unknown
  } catch {
    return { raw: trimmed }
  }
}

function extractGateVerdict(result: unknown): unknown {
  if (result === null || typeof result !== 'object') return null
  const candidate = (result as { gateVerdict?: unknown }).gateVerdict
  return candidate ?? null
}

function extractToolOutput(output: unknown): unknown {
  if (output !== null && typeof output === 'object' && 'content' in output) {
    return safeJson((output).content)
  }
  return safeJson(output)
}

export class ToolCallLogger extends BaseCallbackHandler {
  public override name = 'sahih_tool_call_logger'

  private readonly runId: bigint
  private readonly pending = new Map<string, PendingCall>()
  private seq = 0

  constructor(runId: bigint) {
    super()
    this.runId = runId
  }

  public override async handleToolStart(
    tool: { name?: string; id?: string[] },
    input: string,
    langchainRunId: string,
  ): Promise<void> {
    this.seq += 1
    this.pending.set(langchainRunId, {
      seq: this.seq,
      toolName: tool.name ?? tool.id?.at(-1) ?? 'unknown_tool',
      args: safeJson(input),
      startedAt: Date.now(),
    })
    return Promise.resolve()
  }

  public override async handleToolEnd(output: unknown, langchainRunId: string): Promise<void> {
    const call = this.pending.get(langchainRunId)
    if (call === undefined) return
    this.pending.delete(langchainRunId)
    const result = extractToolOutput(output)

    await getDb()
      .insert(agentToolCalls)
      .values({
        runId: this.runId,
        seq: call.seq,
        toolName: call.toolName,
        args: call.args,
        result: result,
        gateVerdict: extractGateVerdict(result),
        durationMs: Date.now() - call.startedAt,
      })
  }

  public override async handleToolError(error: unknown, langchainRunId: string): Promise<void> {
    const call = this.pending.get(langchainRunId)
    if (call === undefined) return
    this.pending.delete(langchainRunId)
    const message = error instanceof Error ? error.message : String(error)
    const verdict =
      error !== null && typeof error === 'object' && 'verdict' in error
        ? (error).verdict
        : null

    await getDb()
      .insert(agentToolCalls)
      .values({
        runId: this.runId,
        seq: call.seq,
        toolName: call.toolName,
        args: call.args,
        result: { error: message },
        gateVerdict: serializeBigInt(verdict),
        durationMs: Date.now() - call.startedAt,
      })
  }

  public async logDeterministicStep(
    toolName: string,
    args: unknown,
    result: unknown,
    gateVerdict: unknown = null,
  ): Promise<void> {
    this.seq += 1
    await getDb()
      .insert(agentToolCalls)
      .values({
        runId: this.runId,
        seq: this.seq,
        toolName,
        args: serializeBigInt(args),
        result: serializeBigInt(result),
        gateVerdict: serializeBigInt(gateVerdict),
        durationMs: 0,
      })
  }
}
