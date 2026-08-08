import { z } from 'zod'

import { Money } from './primitives.js'
import { PRICE_VERSION } from './versions.js'

export const PurchaseUnitsInput = z.object({
  pricePerUnit: Money.refine((value) => value > 0n, { message: 'pricePerUnit must be positive' }),
  paidAmount: Money,
  remainingSupply: Money,
})

export const PurchaseUnitsOutput = z.object({
  units: z.bigint().nonnegative(),
  changeAmount: z.bigint().nonnegative(),
  supplyLimited: z.boolean(),
  priceVersion: z.literal(PRICE_VERSION),
})

export type PurchaseUnitsInputRaw = z.input<typeof PurchaseUnitsInput>
export type PurchaseUnits = z.infer<typeof PurchaseUnitsOutput>

export function calculatePurchaseUnits(raw: PurchaseUnitsInputRaw): PurchaseUnits {
  const input = PurchaseUnitsInput.parse(raw)
  const affordable = input.paidAmount / input.pricePerUnit
  const supplyLimited = affordable > input.remainingSupply
  const units = supplyLimited ? input.remainingSupply : affordable

  return PurchaseUnitsOutput.parse({
    units,
    changeAmount: input.paidAmount - units * input.pricePerUnit,
    supplyLimited,
    priceVersion: PRICE_VERSION,
  })
}
