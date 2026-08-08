import { idempotencyKeyOf, TxRequestSchema, type TxRequest, type TxRequestInput } from '@sahih/chain'

import { agentConfig } from '../config.js'
import { deferredResults } from './deferred.js'
import {
  GateError,
  GateVerdictSchema,
  type GateCheckResult,
  type GateVerdict,
} from './errors.js'
import { checkIdempotency, type IdempotencyContext } from './idempotency.js'
import { checkWhitelist } from './whitelist.js'

export interface GateOutcome {
  request: TxRequest
  verdict: GateVerdict
}

function buildVerdict(
  method: string,
  idempotencyKey: string,
  checks: GateCheckResult[],
): GateVerdict {
  return GateVerdictSchema.parse({
    method,
    idempotencyKey,
    allowed: checks.every((entry) => entry.status !== 'failed'),
    dryRun: agentConfig().dryRun,
    checks,
    evaluatedAt: new Date().toISOString(),
  })
}

export async function runGate(
  raw: TxRequestInput,
  context: IdempotencyContext = {},
): Promise<GateOutcome> {
  const rawMethod = (raw as { method?: unknown }).method
  const whitelist = checkWhitelist(rawMethod)

  if (whitelist.status === 'failed') {
    const verdict = buildVerdict(String(rawMethod), 'n/a', [whitelist, ...deferredResults()])
    throw new GateError('whitelist', whitelist.detail, verdict)
  }

  const parsed = TxRequestSchema.safeParse(raw)
  if (!parsed.success) {
    const structural: GateCheckResult = {
      check: 'argumentStructure',
      scope: 'hackathon',
      status: 'failed',
      detail: parsed.error.issues
        .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
        .join('; '),
    }
    const verdict = buildVerdict(String(rawMethod), 'n/a', [whitelist, structural])
    throw new GateError('argumentStructure', structural.detail, verdict)
  }

  const request = parsed.data
  const idempotencyKey = idempotencyKeyOf(request)
  const idempotency = await checkIdempotency(request, context)
  const checks: GateCheckResult[] = [whitelist, idempotency, ...deferredResults()]
  const verdict = buildVerdict(request.method, idempotencyKey, checks)

  if (idempotency.status === 'failed') {
    throw new GateError('idempotency', idempotency.detail, verdict)
  }

  return { request, verdict }
}

export { GateError } from './errors.js'
export type { GateCheck, GateCheckResult, GateVerdict } from './errors.js'
export type { IdempotencyContext } from './idempotency.js'
