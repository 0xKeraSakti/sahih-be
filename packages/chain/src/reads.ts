import { ATTESTATION_KIND, type AttestationKindName } from './abi/attester.js'
import { attesterAbi } from './abi/attester.js'
import { distributionAbi } from './abi/distribution.js'
import { erc20Abi } from './abi/erc20.js'
import { factoryAbi } from './abi/factory.js'
import { issuerTokenAbi } from './abi/issuer-token.js'
import { publicClient } from './clients.js'
import { chainConfig } from './env.js'

export interface IssuerTerms {
  profitSharingRatio: bigint
  maxSupply: bigint
  circulatingSupply: bigint
  pricePerUnit: bigint
  distributionPeriod: string
  transferRestricted: boolean
  active: boolean
}

export interface HolderSnapshot {
  balances: { address: `0x${string}`; balance: bigint }[]
  circulatingSupply: bigint
  blockNumber: bigint
}

export interface DistributionRecord {
  period: string
  totalAmount: bigint
  distributedAt: bigint
  calculationRefHash: `0x${string}`
  recorded: boolean
}

export async function readIssuerContract(issuerId: string): Promise<`0x${string}`> {
  return publicClient().readContract({
    address: chainConfig().factoryAddress,
    abi: factoryAbi,
    functionName: 'issuerContracts',
    args: [issuerId],
  })
}

export async function readIssuerIdFromContract(
  issuerContract: `0x${string}`,
): Promise<string> {
  const meta = await publicClient().readContract({
    address: chainConfig().factoryAddress,
    abi: factoryAbi,
    functionName: 'getIssuerMeta',
    args: [issuerContract],
  })
  return meta.issuerId
}

export async function readIssuerTerms(issuerContract: `0x${string}`): Promise<IssuerTerms> {
  const terms = await publicClient().readContract({
    address: issuerContract,
    abi: issuerTokenAbi,
    functionName: 'getIssuerTerms',
  })
  return {
    profitSharingRatio: terms.profitSharingRatio,
    maxSupply: terms.maxSupply,
    circulatingSupply: terms.circulatingSupply,
    pricePerUnit: terms.pricePerUnit,
    distributionPeriod: terms.distributionPeriod,
    transferRestricted: terms.transferRestricted,
    active: terms.active,
  }
}

export async function readRemainingSupply(issuerContract: `0x${string}`): Promise<bigint> {
  return publicClient().readContract({
    address: issuerContract,
    abi: issuerTokenAbi,
    functionName: 'remainingSupply',
  })
}

export async function readPurchasePaused(issuerContract: `0x${string}`): Promise<boolean> {
  return publicClient().readContract({
    address: issuerContract,
    abi: issuerTokenAbi,
    functionName: 'purchasePaused',
  })
}

export async function readHolderSnapshot(
  issuerContract: `0x${string}`,
  holders: readonly `0x${string}`[],
): Promise<HolderSnapshot> {
  const client = publicClient()
  const blockNumber = await client.getBlockNumber()
  const [balances, circulatingSupply] = await client.readContract({
    address: issuerContract,
    abi: issuerTokenAbi,
    functionName: 'balancesAt',
    args: [holders],
    blockNumber,
  })

  return {
    balances: holders.map((address, index) => ({
      address,
      balance: balances[index] ?? 0n,
    })),
    circulatingSupply,
    blockNumber,
  }
}

export async function readDistributionRecord(
  issuerContract: `0x${string}`,
  period: string,
): Promise<DistributionRecord> {
  const record = await publicClient().readContract({
    address: chainConfig().distributionProxy,
    abi: distributionAbi,
    functionName: 'getDistributionRecord',
    args: [issuerContract, period],
  })
  return {
    period: record.period,
    totalAmount: record.totalAmount,
    distributedAt: record.distributedAt,
    calculationRefHash: record.calculationRefHash,
    recorded: record.recorded,
  }
}

export async function readIsBatchRecorded(
  issuerContract: `0x${string}`,
  period: string,
  batchIndex: bigint,
): Promise<boolean> {
  return publicClient().readContract({
    address: chainConfig().distributionProxy,
    abi: distributionAbi,
    functionName: 'isBatchRecorded',
    args: [issuerContract, period, batchIndex],
  })
}

export async function readMaxHoldersPerDistribution(): Promise<bigint> {
  return publicClient().readContract({
    address: chainConfig().distributionProxy,
    abi: distributionAbi,
    functionName: 'MAX_HOLDERS_PER_DISTRIBUTION',
  })
}

export async function readAttestationUid(
  kind: AttestationKindName,
  issuerId: string,
  period: string,
): Promise<`0x${string}`> {
  return publicClient().readContract({
    address: chainConfig().attesterProxy,
    abi: attesterAbi,
    functionName: 'getAttestationUID',
    args: [ATTESTATION_KIND[kind], issuerId, period],
  })
}

export async function readPaymentTokenBalance(account: `0x${string}`): Promise<bigint> {
  return publicClient().readContract({
    address: chainConfig().paymentTokenAddress,
    abi: erc20Abi,
    functionName: 'balanceOf',
    args: [account],
  })
}

export async function readDistributionFunding(): Promise<bigint> {
  return readPaymentTokenBalance(chainConfig().distributionProxy)
}
