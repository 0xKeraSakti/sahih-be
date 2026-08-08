import { z } from 'zod'

import { Money, sumBigInt } from './primitives.js'
import { AGGREGATE_VERSION } from './versions.js'

export const PlatformStatsInput = z.object({
  issuers: z.array(
    z.object({
      issuerId: z.string().min(1),
      isActive: z.boolean(),
      circulatingSupply: Money,
      totalDistributed: Money,
    }),
  ),
  investorCount: z.number().int().nonnegative(),
  purchaseTotal: Money,
})

export const PlatformStatsOutput = z.object({
  activeIssuerCount: z.number().int().nonnegative(),
  issuerCount: z.number().int().nonnegative(),
  totalCirculatingSupply: z.bigint().nonnegative(),
  totalDistributed: z.bigint().nonnegative(),
  totalInvested: z.bigint().nonnegative(),
  investorCount: z.number().int().nonnegative(),
  aggregateVersion: z.literal(AGGREGATE_VERSION),
})

export type PlatformStatsInputRaw = z.input<typeof PlatformStatsInput>
export type PlatformStats = z.infer<typeof PlatformStatsOutput>

export function aggregatePlatformStats(raw: PlatformStatsInputRaw): PlatformStats {
  const input = PlatformStatsInput.parse(raw)
  return PlatformStatsOutput.parse({
    activeIssuerCount: input.issuers.filter((issuer) => issuer.isActive).length,
    issuerCount: input.issuers.length,
    totalCirculatingSupply: sumBigInt(input.issuers.map((issuer) => issuer.circulatingSupply)),
    totalDistributed: sumBigInt(input.issuers.map((issuer) => issuer.totalDistributed)),
    totalInvested: input.purchaseTotal,
    investorCount: input.investorCount,
    aggregateVersion: AGGREGATE_VERSION,
  })
}
