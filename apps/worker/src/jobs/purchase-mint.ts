import { eq } from 'drizzle-orm'

import { submitTransaction } from '@sahih/chain'
import { getDb, issuers, purchases, type PurchaseStatus } from '@sahih/db'

const MAX_ERROR_LENGTH = 500

export interface MintResult {
  purchaseId: string
  status: PurchaseStatus
  txHash: string | null
  units: string
}

export async function mintPurchase(purchaseId: bigint): Promise<MintResult> {
  const database = getDb()

  const rows = await database
    .select({
      id: purchases.id,
      status: purchases.status,
      units: purchases.units,
      holderAddress: purchases.holderAddress,
      paymentSource: purchases.paymentSource,
      contractAddress: issuers.contractAddress,
    })
    .from(purchases)
    .innerJoin(issuers, eq(issuers.id, purchases.issuerId))
    .where(eq(purchases.id, purchaseId))
    .limit(1)

  const purchase = rows[0]
  if (purchase === undefined) throw new Error(`purchase_not_found:${purchaseId.toString()}`)
  if (purchase.contractAddress === null) {
    throw new Error(`issuer_token_not_deployed:${purchaseId.toString()}`)
  }

  if (purchase.status === 'completed') {
    return {
      purchaseId: purchaseId.toString(),
      status: 'completed',
      txHash: null,
      units: purchase.units.toString(),
    }
  }

  if (purchase.status !== 'paid' && purchase.status !== 'minting') {
    throw new Error(`purchase_not_payable:${purchase.status}`)
  }

  await database
    .update(purchases)
    .set({ status: 'minting' })
    .where(eq(purchases.id, purchaseId))

  try {
    const result = await submitTransaction({
      method: 'purchaseTokens',
      issuerContract: purchase.contractAddress,
      investorAddress: purchase.holderAddress,
      amount: purchase.units,
      paymentSource: purchase.paymentSource,
    })

    const status: PurchaseStatus = result.status === 'confirmed' ? 'completed' : 'failed'
    await database
      .update(purchases)
      .set({
        status,
        txId: result.txId,
        completedAt: status === 'completed' ? new Date() : null,
        error: status === 'failed' ? 'transaction reverted on chain' : null,
      })
      .where(eq(purchases.id, purchaseId))

    return {
      purchaseId: purchaseId.toString(),
      status,
      txHash: result.txHash,
      units: purchase.units.toString(),
    }
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause)
    await database
      .update(purchases)
      .set({ status: 'failed', error: message.slice(0, MAX_ERROR_LENGTH) })
      .where(eq(purchases.id, purchaseId))
    throw cause
  }
}
