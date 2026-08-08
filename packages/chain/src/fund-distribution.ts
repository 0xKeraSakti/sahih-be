import { eq } from 'drizzle-orm'

import { getDb, onchainTransactions } from '@sahih/db'

import { erc20Abi } from './abi/erc20.js'
import { operatorAccount, publicClient, walletClient } from './clients.js'
import { chainConfig } from './env.js'
import { readDistributionFunding } from './reads.js'

export const FUNDING_METHOD_LABEL = 'paymentToken.transfer'

export interface FundingResult {
  txId: bigint
  txHash: `0x${string}`
  transferred: bigint
  balanceAfter: bigint
}

export async function fundDistribution(requiredAmount: bigint): Promise<FundingResult | null> {
  const config = chainConfig()
  const available = await readDistributionFunding()
  if (available >= requiredAmount) return null

  const shortfall = requiredAmount - available
  const database = getDb()
  const wallet = walletClient()
  const account = operatorAccount()

  const [row] = await database
    .insert(onchainTransactions)
    .values({
      method: FUNDING_METHOD_LABEL,
      args: {
        to: config.distributionProxy,
        amount: shortfall.toString(),
        requiredAmount: requiredAmount.toString(),
      },
      contractAddress: config.paymentTokenAddress,
      status: 'queued',
      idempotencyKey: null,
    })
    .returning({ id: onchainTransactions.id })

  if (row === undefined) throw new Error('failed_to_log_funding')

  const hash = await wallet.writeContract({
    account,
    chain: wallet.chain,
    address: config.paymentTokenAddress,
    abi: erc20Abi,
    functionName: 'transfer',
    args: [config.distributionProxy, shortfall],
  })

  await database
    .update(onchainTransactions)
    .set({ status: 'submitted', txHash: hash, submittedAt: new Date() })
    .where(eq(onchainTransactions.id, row.id))

  const receipt = await publicClient().waitForTransactionReceipt({
    hash,
    confirmations: config.confirmations,
  })

  await database
    .update(onchainTransactions)
    .set({
      status: receipt.status === 'success' ? 'confirmed' : 'reverted',
      blockNumber: receipt.blockNumber,
      gasUsed: receipt.gasUsed,
      confirmedAt: new Date(),
    })
    .where(eq(onchainTransactions.id, row.id))

  return {
    txId: row.id,
    txHash: hash,
    transferred: shortfall,
    balanceAfter: await readDistributionFunding(),
  }
}
