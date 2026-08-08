import { z } from 'zod'

export const GATE_CHECKS = [
  'whitelist',
  'idempotency',
  'recompute',
  'amountLimit',
  'deviationLimit',
  'ordering',
  'argumentStructure',
] as const

export type GateCheck = (typeof GATE_CHECKS)[number]

export const GateCheckResultSchema = z.object({
  check: z.enum(GATE_CHECKS),
  scope: z.enum(['hackathon', 'production']),
  status: z.enum(['passed', 'failed', 'deferred', 'skipped']),
  detail: z.string(),
})

export const GateVerdictSchema = z.object({
  method: z.string(),
  idempotencyKey: z.string(),
  allowed: z.boolean(),
  dryRun: z.boolean(),
  checks: z.array(GateCheckResultSchema),
  evaluatedAt: z.string(),
})

export type GateCheckResult = z.infer<typeof GateCheckResultSchema>
export type GateVerdict = z.infer<typeof GateVerdictSchema>

export class GateError extends Error {
  public readonly check: GateCheck
  public readonly verdict: GateVerdict

  constructor(check: GateCheck, detail: string, verdict: GateVerdict) {
    super(`gate_rejected:${check}: ${detail}`)
    this.name = 'GateError'
    this.check = check
    this.verdict = verdict
  }
}
