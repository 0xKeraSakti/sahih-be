import { z } from 'zod'

import {
  clampBigInt,
  integerSqrt,
  Money,
  PERCENT_DENOMINATOR,
  PERCENT_MAX,
  PERCENT_MIN,
  SECONDS_PER_DAY,
  sumBigInt,
  VOLATILITY_MAX,
  VOLATILITY_MIN,
} from './primitives.js'
import { REVENUE_VERSION } from './versions.js'

export const QrisTransaction = z.object({
  timestamp: z.number().int().nonnegative(),
  amount: Money,
})

export const RevenueMetricsInput = z.object({
  report: z.object({
    totalRevenue: Money,
    cashRevenue: Money.optional(),
    digitalRevenue: Money.optional(),
  }),
  transactions: z.array(QrisTransaction),
  periodStart: z.number().int().nonnegative(),
  periodEnd: z.number().int().nonnegative(),
})

export const RevenueMetricsOutput = z.object({
  omzetRiilPeriode: z.bigint().nonnegative(),
  avgRevenue: z.bigint().nonnegative(),
  volatilityIndex: z.number().int().min(PERCENT_MIN).max(PERCENT_MAX),
  qrisRevenue: z.bigint().nonnegative(),
  dayCount: z.number().int().positive(),
  revenueVersion: z.literal(REVENUE_VERSION),
})

export type RevenueMetricsInputRaw = z.input<typeof RevenueMetricsInput>
export type RevenueMetrics = z.infer<typeof RevenueMetricsOutput>

function countDays(periodStart: number, periodEnd: number): number {
  const span = periodEnd - periodStart
  if (span <= 0) return 1
  return Math.max(1, Math.ceil(span / SECONDS_PER_DAY))
}

function dailyTotals(
  transactions: readonly { timestamp: number; amount: bigint }[],
  periodStart: number,
  dayCount: number,
): bigint[] {
  const buckets = new Array<bigint>(dayCount).fill(0n)
  for (const transaction of transactions) {
    const offset = Math.floor((transaction.timestamp - periodStart) / SECONDS_PER_DAY)
    const index = Math.min(Math.max(offset, 0), dayCount - 1)
    buckets[index] = (buckets[index] ?? 0n) + transaction.amount
  }
  return buckets
}

function coefficientOfVariation(buckets: readonly bigint[], mean: bigint): bigint {
  if (mean === 0n) return 0n
  const squaredDeviations = buckets.map((value) => (value - mean) * (value - mean))
  const variance = sumBigInt(squaredDeviations) / BigInt(buckets.length)
  const standardDeviation = integerSqrt(variance)
  return (standardDeviation * PERCENT_DENOMINATOR) / mean
}

export function calculateRevenueMetrics(raw: RevenueMetricsInputRaw): RevenueMetrics {
  const input = RevenueMetricsInput.parse(raw)
  const dayCount = countDays(input.periodStart, input.periodEnd)
  const buckets = dailyTotals(input.transactions, input.periodStart, dayCount)
  const qrisRevenue = sumBigInt(buckets)
  const avgRevenue = qrisRevenue / BigInt(dayCount)
  const volatility = clampBigInt(
    coefficientOfVariation(buckets, avgRevenue),
    VOLATILITY_MIN,
    VOLATILITY_MAX,
  )

  return RevenueMetricsOutput.parse({
    omzetRiilPeriode: input.report.totalRevenue,
    avgRevenue,
    volatilityIndex: Number(volatility),
    qrisRevenue,
    dayCount,
    revenueVersion: REVENUE_VERSION,
  })
}
