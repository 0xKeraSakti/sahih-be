import { z } from 'zod'

import {
  clampBigInt,
  Money,
  PERCENT_DENOMINATOR,
  PERCENT_MAX,
  PERCENT_MIN,
  Percent,
  SCORE_MAX,
  SCORE_MIN,
  SignedMoney,
} from './primitives.js'
import { SCORING_METHOD_VERSION } from './versions.js'

export const WEIGHT_CONSISTENCY = 50n
export const WEIGHT_VOLATILITY = 20n
export const WEIGHT_REVENUE = 20n
export const WEIGHT_TREND = 10n

export const REVENUE_BAND_HIGH = 10_000_000n
export const REVENUE_BAND_MID = 3_000_000n
export const REVENUE_BAND_LOW = 1_000_000n
export const REVENUE_RATING_HIGH = 100n
export const REVENUE_RATING_MID = 75n
export const REVENUE_RATING_LOW = 50n
export const REVENUE_RATING_FLOOR = 25n

export const TREND_RATING_NEUTRAL = 70n
export const TREND_RATING_IMPROVING = 100n
export const TREND_RATING_DECLINING = 40n

export const ScoreHistoryEntry = z.object({
  period: z.string().min(1),
  avgRevenue: Money,
  volatilityIndex: Percent,
  score: z.number().int().min(PERCENT_MIN).max(PERCENT_MAX),
})

export const ScoreInput = z.object({
  avgRevenue: Money,
  volatilityIndex: Percent,
  consistencyScore: Percent,
  deviation: SignedMoney,
  history: z.array(ScoreHistoryEntry).default([]),
})

export const ScoreOutput = z.object({
  score: z.number().int().min(PERCENT_MIN).max(PERCENT_MAX),
  breakdown: z.object({
    consistencyPart: z.number().int().min(0),
    volatilityPart: z.number().int().min(0),
    revenuePart: z.number().int().min(0),
    trendPart: z.number().int().min(0),
  }),
  scoringMethodVersion: z.literal(SCORING_METHOD_VERSION),
})

export type ScoreInputRaw = z.input<typeof ScoreInput>
export type Score = z.infer<typeof ScoreOutput>

function revenueRating(avgRevenue: bigint): bigint {
  if (avgRevenue >= REVENUE_BAND_HIGH) return REVENUE_RATING_HIGH
  if (avgRevenue >= REVENUE_BAND_MID) return REVENUE_RATING_MID
  if (avgRevenue >= REVENUE_BAND_LOW) return REVENUE_RATING_LOW
  return REVENUE_RATING_FLOOR
}

function trendRating(history: readonly { score: number }[]): bigint {
  if (history.length === 0) return TREND_RATING_NEUTRAL
  const scores = history.map((entry) => BigInt(entry.score))
  const total = scores.reduce((sum, score) => sum + score, 0n)
  const average = total / BigInt(scores.length)
  const latest = scores[scores.length - 1] ?? average
  if (latest > average) return TREND_RATING_IMPROVING
  if (latest < average) return TREND_RATING_DECLINING
  return TREND_RATING_NEUTRAL
}

function weighted(rating: bigint, weight: bigint): bigint {
  return (rating * weight) / PERCENT_DENOMINATOR
}

export function calculateScore(raw: ScoreInputRaw): Score {
  const input = ScoreInput.parse(raw)
  const consistencyPart = weighted(BigInt(input.consistencyScore), WEIGHT_CONSISTENCY)
  const volatilityPart = weighted(
    PERCENT_DENOMINATOR - BigInt(input.volatilityIndex),
    WEIGHT_VOLATILITY,
  )
  const revenuePart = weighted(revenueRating(input.avgRevenue), WEIGHT_REVENUE)
  const trendPart = weighted(trendRating(input.history), WEIGHT_TREND)
  const score = clampBigInt(
    consistencyPart + volatilityPart + revenuePart + trendPart,
    SCORE_MIN,
    SCORE_MAX,
  )

  return ScoreOutput.parse({
    score: Number(score),
    breakdown: {
      consistencyPart: Number(consistencyPart),
      volatilityPart: Number(volatilityPart),
      revenuePart: Number(revenuePart),
      trendPart: Number(trendPart),
    },
    scoringMethodVersion: SCORING_METHOD_VERSION,
  })
}
