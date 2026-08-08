import { eq } from 'drizzle-orm'
import { parseEventLogs, type TransactionReceipt } from 'viem'

import { getDb, onchainTransactions, type OnchainTxStatus } from '@sahih/db'
import { serializeBigInt } from '@sahih/helpers'

import { attesterAbi } from './abi/attester.js'
import { distributionAbi } from './abi/distribution.js'
import { factoryAbi } from './abi/factory.js'
import { issuerTokenAbi } from './abi/issuer-token.js'
import { operatorAccount, publicClient, walletClient } from './clients.js'
import { chainConfig } from './env.js'
import {
  idempotencyKeyOf,
  isAllowedMethod,
  TxRequestSchema,
  type TxRequest,
  type TxRequestInput,
} from './methods.js'

export class MethodNotAllowedError extends Error {
  public readonly method: string

  constructor(method: string) {
    super(`method_not_allowed: ${method}`)
    this.name = 'MethodNotAllowedError'
    this.method = method
  }
}

export interface TxResult {
  txId: bigint
  method: string
  txHash: `0x${string}` | null
  status: OnchainTxStatus
  blockNumber: bigint | null
  gasUsed: bigint | null
  attestationUid: `0x${string}` | null
  error: string | null
}

function targetAddress(request: TxRequest): `0x${string}` {
  const config = chainConfig()
  switch (request.method) {
    case 'attestVerification':
    case 'attestScore':
    case 'attestDistribution':
      return config.attesterProxy
    case 'recordDistribution':
    case 'recordDistributionBatch':
      return config.distributionProxy
    case 'createIssuerToken':
      return config.factoryAddress
    case 'purchaseTokens':
    case 'setPurchasePaused':
      return request.issuerContract
    default:
      throw new MethodNotAllowedError('unknown')
  }
}

async function sendCall(request: TxRequest): Promise<`0x${string}`> {
  const wallet = walletClient()
  const account = operatorAccount()
  const chain = wallet.chain

  switch (request.method) {
    case 'attestVerification':
      return wallet.writeContract({
        account,
        chain,
        address: chainConfig().attesterProxy,
        abi: attesterAbi,
        functionName: 'attestVerification',
        args: [
          {
            issuerId: request.issuerId,
            period: request.period,
            avgRevenue: request.avgRevenue,
            volatilityIndex: request.volatilityIndex,
            dataRefHash: request.dataRefHash as `0x${string}`,
            timestamp: BigInt(request.timestamp),
          },
        ],
      })
    case 'attestScore':
      return wallet.writeContract({
        account,
        chain,
        address: chainConfig().attesterProxy,
        abi: attesterAbi,
        functionName: 'attestScore',
        args: [
          {
            issuerId: request.issuerId,
            score: BigInt(request.score),
            scoringMethodVersion: request.scoringMethodVersion,
            period: request.period,
            timestamp: BigInt(request.timestamp),
          },
        ],
      })
    case 'attestDistribution':
      return wallet.writeContract({
        account,
        chain,
        address: chainConfig().attesterProxy,
        abi: attesterAbi,
        functionName: 'attestDistribution',
        args: [
          {
            issuerId: request.issuerId,
            period: request.period,
            totalAmount: request.totalAmount,
            calculationRefHash: request.calculationRefHash as `0x${string}`,
            timestamp: BigInt(request.timestamp),
          },
        ],
      })
    case 'recordDistribution':
      return wallet.writeContract({
        account,
        chain,
        address: chainConfig().distributionProxy,
        abi: distributionAbi,
        functionName: 'recordDistribution',
        args: [
          request.issuerContract,
          request.period,
          request.distributions,
          request.totalAmount,
          request.calculationRefHash as `0x${string}`,
        ],
      })
    case 'recordDistributionBatch':
      return wallet.writeContract({
        account,
        chain,
        address: chainConfig().distributionProxy,
        abi: distributionAbi,
        functionName: 'recordDistributionBatch',
        args: [
          request.issuerContract,
          request.period,
          request.distributions,
          request.totalAmount,
          request.calculationRefHash as `0x${string}`,
          BigInt(request.batchIndex),
        ],
      })
    case 'createIssuerToken':
      return wallet.writeContract({
        account,
        chain,
        address: chainConfig().factoryAddress,
        abi: factoryAbi,
        functionName: 'createIssuerToken',
        args: [
          {
            issuerId: request.issuerId,
            tokenName: request.tokenName,
            tokenSymbol: request.tokenSymbol,
            totalSupply: request.totalSupply,
            pricePerUnit: request.pricePerUnit,
            profitSharingRatio: BigInt(request.profitSharingRatio),
            distributionPeriod: request.distributionPeriod,
            transferRestricted: request.transferRestricted,
            issuerWallet: request.issuerWallet,
          },
        ],
      })
    case 'purchaseTokens':
      return wallet.writeContract({
        account,
        chain,
        address: request.issuerContract,
        abi: issuerTokenAbi,
        functionName: 'purchaseTokens',
        args: [request.investorAddress, request.amount, request.paymentSource],
      })
    case 'setPurchasePaused':
      return wallet.writeContract({
        account,
        chain,
        address: request.issuerContract,
        abi: issuerTokenAbi,
        functionName: 'setPurchasePaused',
        args: [request.paused],
      })
    default:
      throw new MethodNotAllowedError('unknown')
  }
}

function extractAttestationUid(receipt: TransactionReceipt): `0x${string}` | null {
  const [log] = parseEventLogs({ abi: attesterAbi, logs: receipt.logs })
  return log?.args.attestationUID ?? null
}

export async function submitTransaction(raw: TxRequestInput): Promise<TxResult> {
  if (typeof raw.method !== 'string' || !isAllowedMethod(raw.method)) {
    throw new MethodNotAllowedError(String(raw.method))
  }

  const request = TxRequestSchema.parse(raw)
  const database = getDb()

  const [row] = await database
    .insert(onchainTransactions)
    .values({
      method: request.method,
      args: serializeBigInt(request),
      contractAddress: targetAddress(request),
      status: 'queued',
      idempotencyKey: idempotencyKeyOf(request),
    })
    .returning({ id: onchainTransactions.id })

  if (row === undefined) throw new Error('failed_to_log_transaction')
  const txId = row.id

  let hash: `0x${string}`
  try {
    hash = await sendCall(request)
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause)
    await database
      .update(onchainTransactions)
      .set({ status: 'dropped', error: message })
      .where(eq(onchainTransactions.id, txId))
    throw cause
  }

  await database
    .update(onchainTransactions)
    .set({ status: 'submitted', txHash: hash, submittedAt: new Date() })
    .where(eq(onchainTransactions.id, txId))

  const receipt = await publicClient().waitForTransactionReceipt({
    hash,
    confirmations: chainConfig().confirmations,
  })

  const status: OnchainTxStatus = receipt.status === 'success' ? 'confirmed' : 'reverted'
  const attestationUid = status === 'confirmed' ? extractAttestationUid(receipt) : null

  await database
    .update(onchainTransactions)
    .set({
      status,
      blockNumber: receipt.blockNumber,
      gasUsed: receipt.gasUsed,
      confirmedAt: new Date(),
    })
    .where(eq(onchainTransactions.id, txId))

  return {
    txId,
    method: request.method,
    txHash: hash,
    status,
    blockNumber: receipt.blockNumber,
    gasUsed: receipt.gasUsed,
    attestationUid,
    error: null,
  }
}
