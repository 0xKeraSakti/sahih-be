import { and, inArray, isNotNull, lt } from 'drizzle-orm'
import { eq } from 'drizzle-orm'

import { publicClient } from '@sahih/chain'
import { getDb, onchainTransactions } from '@sahih/db'

const STUCK_AFTER_MS = 300_000
const SCAN_LIMIT = 50

export interface ReconcileResult {
  scanned: number
  confirmed: number
  reverted: number
  stillPending: number
  missingHash: number
}

export async function reconcileTransactions(): Promise<ReconcileResult> {
  const database = getDb()
  const threshold = new Date(Date.now() - STUCK_AFTER_MS)

  const pending = await database
    .select({
      id: onchainTransactions.id,
      txHash: onchainTransactions.txHash,
      status: onchainTransactions.status,
    })
    .from(onchainTransactions)
    .where(
      and(
        inArray(onchainTransactions.status, ['queued', 'submitted']),
        lt(onchainTransactions.createdAt, threshold),
      ),
    )
    .limit(SCAN_LIMIT)

  const result: ReconcileResult = {
    scanned: pending.length,
    confirmed: 0,
    reverted: 0,
    stillPending: 0,
    missingHash: 0,
  }

  for (const row of pending) {
    if (row.txHash === null) {
      result.missingHash += 1
      await database
        .update(onchainTransactions)
        .set({ status: 'dropped', error: 'no tx hash recorded, transaction was never submitted' })
        .where(eq(onchainTransactions.id, row.id))
      continue
    }

    try {
      const receipt = await publicClient().getTransactionReceipt({
        hash: row.txHash as `0x${string}`,
      })
      const status = receipt.status === 'success' ? 'confirmed' : 'reverted'
      await database
        .update(onchainTransactions)
        .set({
          status,
          blockNumber: receipt.blockNumber,
          gasUsed: receipt.gasUsed,
          confirmedAt: new Date(),
        })
        .where(eq(onchainTransactions.id, row.id))

      if (status === 'confirmed') result.confirmed += 1
      else result.reverted += 1
    } catch {
      result.stillPending += 1
    }
  }

  return result
}

export async function countUnresolvedTransactions(): Promise<number> {
  const rows = await getDb()
    .select({ id: onchainTransactions.id })
    .from(onchainTransactions)
    .where(
      and(
        inArray(onchainTransactions.status, ['queued', 'submitted']),
        isNotNull(onchainTransactions.createdAt),
      ),
    )
  return rows.length
}
