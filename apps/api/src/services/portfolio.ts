import { aggregatePlatformStats, BASIS_POINTS_DENOMINATOR, sumBigInt } from '@sahih/helpers'

import {
  findDistributionsReceived,
  findHoldingsByAccount,
  findInvestorProfile,
  findIssuerById,
  findIssuerDistributions,
  findIssuerQrisDaily,
  findIssuerScoreHistory,
  findPlatformStatsInputs,
  sumInvestedByAccount,
  sumReceivedByAccount,
  updateIssuerProfileById,
  type IssuerProfileUpdate,
} from '../repositories/index.js'

export type { IssuerProfileUpdate }

export async function getHoldings(accountId: bigint) {
  return findHoldingsByAccount(accountId)
}

export async function getDistributionsReceived(accountId: bigint, page: number, limit: number) {
  return findDistributionsReceived(accountId, page, limit)
}

export async function getPortfolioSummary(accountId: bigint) {
  const [investedTotal, receivedTotal, profile, holdingRows] = await Promise.all([
    sumInvestedByAccount(accountId),
    sumReceivedByAccount(accountId),
    findInvestorProfile(accountId),
    findHoldingsByAccount(accountId),
  ])

  const totalInvested = BigInt(investedTotal)
  const totalReceived = BigInt(receivedTotal)
  const roiBps =
    totalInvested === 0n ? 0n : (totalReceived * BASIS_POINTS_DENOMINATOR) / totalInvested

  return {
    totalInvested: totalInvested.toString(),
    totalReceived: totalReceived.toString(),
    roiBps: Number(roiBps),
    issuerCount: holdingRows.length,
    totalUnits: sumBigInt(holdingRows.map((row) => row.balance)).toString(),
    profile,
    holdings: holdingRows,
  }
}

export async function getIssuerSelf(issuerRowId: bigint) {
  return findIssuerById(issuerRowId)
}

export async function updateIssuerProfile(issuerRowId: bigint, update: IssuerProfileUpdate) {
  return updateIssuerProfileById(issuerRowId, update)
}

export async function getIssuerQrisDaily(issuerRowId: bigint, fromDate?: string, toDate?: string) {
  return findIssuerQrisDaily(issuerRowId, fromDate, toDate)
}

export async function getIssuerScoreHistory(
  issuerRowId: bigint,
  fromDate?: string,
  toDate?: string,
) {
  return findIssuerScoreHistory(issuerRowId, fromDate, toDate)
}

export async function getIssuerDistributions(issuerRowId: bigint, page: number, limit: number) {
  return findIssuerDistributions(issuerRowId, page, limit)
}

export async function getPlatformStats() {
  const inputs = await findPlatformStatsInputs()

  return aggregatePlatformStats({
    issuers: inputs.issuers.map((issuer) => ({
      issuerId: issuer.issuerId,
      isActive: issuer.isActive,
      circulatingSupply: inputs.supplyByIssuer.get(issuer.id.toString()) ?? '0',
      totalDistributed: inputs.distributedByIssuer.get(issuer.id.toString()) ?? '0',
    })),
    investorCount: inputs.investorCount,
    purchaseTotal: inputs.purchaseTotal,
  })
}
