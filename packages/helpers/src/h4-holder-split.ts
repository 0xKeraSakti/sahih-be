import { z } from 'zod'

import { EvmAddress, Money, sumBigInt } from './primitives.js'
import { SPLIT_VERSION } from './versions.js'

export const HolderBalance = z.object({
  address: EvmAddress,
  balance: Money,
})

export const HolderSplitInput = z.object({
  totalAmount: Money,
  holders: z.array(HolderBalance),
  circulatingSupply: Money,
  snapshotBlock: Money,
})

export const HolderSplitOutput = z.object({
  distributions: z.array(
    z.object({
      holderAddress: z.string(),
      amount: z.bigint().nonnegative(),
    }),
  ),
  remainderApplied: z
    .object({
      holderAddress: z.string(),
      amount: z.bigint().nonnegative(),
    })
    .nullable(),
  totalAmount: z.bigint().nonnegative(),
  snapshotBlock: z.bigint().nonnegative(),
  splitVersion: z.literal(SPLIT_VERSION),
})

export type HolderSplitInputRaw = z.input<typeof HolderSplitInput>
export type HolderSplit = z.infer<typeof HolderSplitOutput>

interface SplitEntry { holderAddress: `0x${string}`; amount: bigint; balance: bigint }

function sortByAddressAscending(entries: readonly SplitEntry[]): SplitEntry[] {
  return [...entries].sort((left, right) => (left.holderAddress < right.holderAddress ? -1 : 1))
}

function pickRemainderRecipient(entries: readonly SplitEntry[]): SplitEntry | null {
  let winner: SplitEntry | null = null
  for (const entry of entries) {
    if (winner === null) {
      winner = entry
      continue
    }
    const higherBalance = entry.balance > winner.balance
    const tieOnLowerAddress =
      entry.balance === winner.balance && entry.holderAddress < winner.holderAddress
    if (higherBalance || tieOnLowerAddress) winner = entry
  }
  return winner
}

export function calculateHolderSplit(raw: HolderSplitInputRaw): HolderSplit {
  const input = HolderSplitInput.parse(raw)

  const totalBalance = sumBigInt(input.holders.map((holder) => holder.balance))

  if (input.circulatingSupply === 0n || totalBalance === 0n || input.totalAmount === 0n) {
    return HolderSplitOutput.parse({
      distributions: [],
      remainderApplied: null,
      totalAmount: 0n,
      snapshotBlock: input.snapshotBlock,
      splitVersion: SPLIT_VERSION,
    })
  }

  const entries: SplitEntry[] = sortByAddressAscending(
    input.holders.map((holder) => ({
      holderAddress: holder.address,
      balance: holder.balance,
      amount: (input.totalAmount * holder.balance) / input.circulatingSupply,
    })),
  )

  const distributed = sumBigInt(entries.map((entry) => entry.amount))
  const remainder = input.totalAmount - distributed
  const recipient = remainder > 0n ? pickRemainderRecipient(entries) : null

  if (recipient !== null) recipient.amount += remainder

  return HolderSplitOutput.parse({
    distributions: entries.map((entry) => ({
      holderAddress: entry.holderAddress,
      amount: entry.amount,
    })),
    remainderApplied:
      recipient === null ? null : { holderAddress: recipient.holderAddress, amount: remainder },
    totalAmount: sumBigInt(entries.map((entry) => entry.amount)),
    snapshotBlock: input.snapshotBlock,
    splitVersion: SPLIT_VERSION,
  })
}
