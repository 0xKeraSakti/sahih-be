import { z } from 'zod'

import { BASIS_POINTS_DENOMINATOR, BasisPoints, Money } from './primitives.js'
import { POOL_VERSION } from './versions.js'

export const PoolInput = z.object({
  omzetRiilPeriode: Money,
  profitSharingRatio: BasisPoints,
})

export const PoolOutput = z.object({
  totalAmount: z.bigint().nonnegative(),
  poolVersion: z.literal(POOL_VERSION),
})

export type PoolInputRaw = z.input<typeof PoolInput>
export type Pool = z.infer<typeof PoolOutput>

export function calculateDistributionPool(raw: PoolInputRaw): Pool {
  const { omzetRiilPeriode, profitSharingRatio } = PoolInput.parse(raw)
  return PoolOutput.parse({
    totalAmount: (omzetRiilPeriode * BigInt(profitSharingRatio)) / BASIS_POINTS_DENOMINATOR,
    poolVersion: POOL_VERSION,
  })
}
