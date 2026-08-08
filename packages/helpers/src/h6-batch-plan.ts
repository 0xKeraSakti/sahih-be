import { z } from 'zod'

import { EvmAddress, Money, sumBigInt } from './primitives.js'
import { BATCH_VERSION } from './versions.js'

export const MAX_HOLDERS_PER_DISTRIBUTION = 100

export const BatchPlanInput = z.object({
  distributions: z.array(
    z.object({
      holderAddress: EvmAddress,
      amount: Money,
    }),
  ),
  maxPerBatch: z.number().int().positive().max(MAX_HOLDERS_PER_DISTRIBUTION),
})

export const BatchPlanOutput = z.object({
  batches: z.array(
    z.object({
      batchIndex: z.number().int().nonnegative(),
      distributions: z.array(
        z.object({
          holderAddress: z.string(),
          amount: z.bigint().nonnegative(),
        }),
      ),
      batchTotal: z.bigint().nonnegative(),
    }),
  ),
  batchCount: z.number().int().nonnegative(),
  grandTotal: z.bigint().nonnegative(),
  batchVersion: z.literal(BATCH_VERSION),
})

export type BatchPlanInputRaw = z.input<typeof BatchPlanInput>
export type BatchPlan = z.infer<typeof BatchPlanOutput>

export function planDistributionBatches(raw: BatchPlanInputRaw): BatchPlan {
  const input = BatchPlanInput.parse(raw)
  const ordered = [...input.distributions].sort((left, right) =>
    left.holderAddress < right.holderAddress ? -1 : 1,
  )

  if (ordered.length === 0) {
    return BatchPlanOutput.parse({
      batches: [{ batchIndex: 0, distributions: [], batchTotal: 0n }],
      batchCount: 1,
      grandTotal: 0n,
      batchVersion: BATCH_VERSION,
    })
  }

  const batches = []
  for (let offset = 0; offset < ordered.length; offset += input.maxPerBatch) {
    const slice = ordered.slice(offset, offset + input.maxPerBatch)
    batches.push({
      batchIndex: batches.length,
      distributions: slice,
      batchTotal: sumBigInt(slice.map((entry) => entry.amount)),
    })
  }

  return BatchPlanOutput.parse({
    batches,
    batchCount: batches.length,
    grandTotal: sumBigInt(ordered.map((entry) => entry.amount)),
    batchVersion: BATCH_VERSION,
  })
}
