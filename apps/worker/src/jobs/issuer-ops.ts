import { eq } from 'drizzle-orm'

import { readIssuerContract, submitTransaction } from '@sahih/chain'
import { getDb, issuers } from '@sahih/db'

const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000'
const DEFAULT_DISTRIBUTION_PERIOD = 'weekly'
const TRANSFER_RESTRICTED = true

export interface DeployResult {
  issuerId: string
  contractAddress: string | null
  txHash: string | null
  status: string
}

async function issuerRow(issuerIdString: string) {
  const rows = await getDb()
    .select({
      id: issuers.id,
      issuerId: issuers.issuerId,
      issuerWallet: issuers.issuerWallet,
      contractAddress: issuers.contractAddress,
      profitSharingRatio: issuers.profitSharingRatio,
      pricePerUnit: issuers.pricePerUnit,
      maxSupply: issuers.maxSupply,
    })
    .from(issuers)
    .where(eq(issuers.issuerId, issuerIdString))
    .limit(1)

  const issuer = rows[0]
  if (issuer === undefined) throw new Error(`issuer_not_found:${issuerIdString}`)
  return issuer
}

export async function deployIssuerToken(
  issuerIdString: string,
  tokenName: string,
  tokenSymbol: string,
): Promise<DeployResult> {
  const issuer = await issuerRow(issuerIdString)

  if (issuer.contractAddress !== null) {
    return {
      issuerId: issuer.issuerId,
      contractAddress: issuer.contractAddress,
      txHash: null,
      status: 'already_deployed',
    }
  }
  if (issuer.pricePerUnit === null || issuer.maxSupply === null) {
    throw new Error(`issuer_terms_incomplete:${issuerIdString}`)
  }

  const existing = await readIssuerContract(issuerIdString)
  if (existing !== ZERO_ADDRESS) {
    await getDb()
      .update(issuers)
      .set({ contractAddress: existing, deployedAt: new Date() })
      .where(eq(issuers.id, issuer.id))

    return {
      issuerId: issuer.issuerId,
      contractAddress: existing,
      txHash: null,
      status: 'recovered_from_chain',
    }
  }

  const result = await submitTransaction({
    method: 'createIssuerToken',
    issuerId: issuer.issuerId,
    tokenName,
    tokenSymbol,
    totalSupply: issuer.maxSupply,
    pricePerUnit: issuer.pricePerUnit,
    profitSharingRatio: issuer.profitSharingRatio,
    distributionPeriod: DEFAULT_DISTRIBUTION_PERIOD,
    transferRestricted: TRANSFER_RESTRICTED,
    issuerWallet: issuer.issuerWallet,
  })

  if (result.status !== 'confirmed') {
    return {
      issuerId: issuer.issuerId,
      contractAddress: null,
      txHash: result.txHash,
      status: result.status,
    }
  }

  const deployed = await readIssuerContract(issuerIdString)
  if (deployed !== ZERO_ADDRESS) {
    await getDb()
      .update(issuers)
      .set({ contractAddress: deployed, deployedAt: new Date(), isActive: true })
      .where(eq(issuers.id, issuer.id))
  }

  return {
    issuerId: issuer.issuerId,
    contractAddress: deployed === ZERO_ADDRESS ? null : deployed,
    txHash: result.txHash,
    status: 'deployed',
  }
}

export interface PauseResult {
  issuerId: string
  paused: boolean
  txHash: string | null
  status: string
}

export async function setPurchasePaused(
  issuerIdString: string,
  paused: boolean,
): Promise<PauseResult> {
  const issuer = await issuerRow(issuerIdString)
  if (issuer.contractAddress === null) {
    throw new Error(`issuer_token_not_deployed:${issuerIdString}`)
  }

  const result = await submitTransaction({
    method: 'setPurchasePaused',
    issuerContract: issuer.contractAddress,
    paused,
  })

  return {
    issuerId: issuer.issuerId,
    paused,
    txHash: result.txHash,
    status: result.status,
  }
}
