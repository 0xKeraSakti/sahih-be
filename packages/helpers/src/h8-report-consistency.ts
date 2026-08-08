import { z } from 'zod'

import {
  absBigInt,
  BASIS_POINTS_DENOMINATOR,
  clampBigInt,
  Money,
  PERCENT_DENOMINATOR,
  PERCENT_MAX,
  PERCENT_MIN,
} from './primitives.js'
import { CONSISTENCY_VERSION } from './versions.js'

export const UNDER_REPORT_FLAG_THRESHOLD_PCT = 10n
export const RATIO_DRIFT_FLAG_THRESHOLD_PCT = 40n
export const GAP_PENALTY_DIVISOR = 2n
export const MAX_UNDER_REPORT_PENALTY = 50n
export const MAX_DRIFT_PENALTY = 30n
export const CONSISTENCY_MAX = 100n
export const CONSISTENCY_MIN = 0n

export const ConsistencyHistoryEntry = z.object({
  period: z.string().min(1),
  reportedRevenue: Money,
  qrisRevenue: Money,
})

export const ReportConsistencyInput = z.object({
  reportedRevenue: Money,
  qrisRevenue: Money,
  history: z.array(ConsistencyHistoryEntry).default([]),
})

export const ReportConsistencyOutput = z.object({
  deviation: z.bigint(),
  deviationPct: z.number().int().min(0),
  consistencyScore: z.number().int().min(PERCENT_MIN).max(PERCENT_MAX),
  ratioBps: z.number().int().min(0),
  ratioDriftPct: z.number().int().min(0),
  flagged: z.boolean(),
  consistencyVersion: z.literal(CONSISTENCY_VERSION),
})

export type ReportConsistencyInputRaw = z.input<typeof ReportConsistencyInput>
export type ReportConsistency = z.infer<typeof ReportConsistencyOutput>

function qrisToReportRatioBps(reportedRevenue: bigint, qrisRevenue: bigint): bigint {
  if (reportedRevenue === 0n) return qrisRevenue === 0n ? BASIS_POINTS_DENOMINATOR : 0n
  return (qrisRevenue * BASIS_POINTS_DENOMINATOR) / reportedRevenue
}

function averageHistoricalRatioBps(
  history: readonly { reportedRevenue: bigint; qrisRevenue: bigint }[],
): bigint | null {
  if (history.length === 0) return null
  const ratios = history.map((entry) => qrisToReportRatioBps(entry.reportedRevenue, entry.qrisRevenue))
  const total = ratios.reduce((sum, ratio) => sum + ratio, 0n)
  return total / BigInt(ratios.length)
}

export function calculateReportConsistency(raw: ReportConsistencyInputRaw): ReportConsistency {
  const input = ReportConsistencyInput.parse(raw)
  const deviation = input.reportedRevenue - input.qrisRevenue
  const denominator =
    input.reportedRevenue > input.qrisRevenue ? input.reportedRevenue : input.qrisRevenue
  const gapPct =
    denominator === 0n ? 0n : (absBigInt(deviation) * PERCENT_DENOMINATOR) / denominator

  const underReportPct = deviation < 0n ? gapPct : 0n
  const underReportPenalty =
    underReportPct > MAX_UNDER_REPORT_PENALTY ? MAX_UNDER_REPORT_PENALTY : underReportPct

  const ratioBps = qrisToReportRatioBps(input.reportedRevenue, input.qrisRevenue)
  const historicalRatioBps = averageHistoricalRatioBps(input.history)
  const ratioDriftPct =
    historicalRatioBps === null || historicalRatioBps === 0n
      ? 0n
      : (absBigInt(ratioBps - historicalRatioBps) * PERCENT_DENOMINATOR) / historicalRatioBps
  const driftPenalty = ratioDriftPct > MAX_DRIFT_PENALTY ? MAX_DRIFT_PENALTY : ratioDriftPct

  const consistencyScore = clampBigInt(
    CONSISTENCY_MAX - gapPct / GAP_PENALTY_DIVISOR - underReportPenalty - driftPenalty,
    CONSISTENCY_MIN,
    CONSISTENCY_MAX,
  )

  const flagged =
    underReportPct >= UNDER_REPORT_FLAG_THRESHOLD_PCT ||
    ratioDriftPct >= RATIO_DRIFT_FLAG_THRESHOLD_PCT

  return ReportConsistencyOutput.parse({
    deviation,
    deviationPct: Number(gapPct),
    consistencyScore: Number(consistencyScore),
    ratioBps: Number(ratioBps),
    ratioDriftPct: Number(ratioDriftPct),
    flagged,
    consistencyVersion: CONSISTENCY_VERSION,
  })
}
