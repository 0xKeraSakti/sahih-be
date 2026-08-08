import type { GateCheck, GateCheckResult } from './errors.js'

export const DEFERRED_CHECKS: { check: GateCheck; detail: string }[] = [
  {
    check: 'recompute',
    detail:
      'BE-AI 4.2. Numeric arguments are rebuilt by the deterministic buildArtifact node from source data, so model transcription cannot reach the chain. A second independent recompute inside the gate is still required before real money.',
  },
  {
    check: 'amountLimit',
    detail:
      'BE-AI 4.3. Per-distribution, per-issuer-period, per-platform-day and per-purchase ceilings are unset. Numbers must be decided before mainnet.',
  },
  {
    check: 'deviationLimit',
    detail:
      'BE-AI 4.4. Blocks a transaction when H8 deviation crosses the threshold even if the agent approved. Threshold must equal the FE flagged threshold.',
  },
  {
    check: 'ordering',
    detail:
      'BE-AI 4.6. attestVerification before attestScore, both before createIssuerToken, funding before recordDistribution, recordDistribution before attestDistribution. Contract reverts cover part of this today.',
  },
  {
    check: 'argumentStructure',
    detail:
      'BE-AI 4.7. Period format and byte-length consistency, integer amounts, volatilityIndex range, SIWE-verified holder addresses, sum(distributions) equals totalAmount. Contract reverts cover most of these today.',
  },
]

export function deferredResults(): GateCheckResult[] {
  return DEFERRED_CHECKS.map((entry) => ({
    check: entry.check,
    scope: 'production' as const,
    status: 'deferred' as const,
    detail: entry.detail,
  }))
}
