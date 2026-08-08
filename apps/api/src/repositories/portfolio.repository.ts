import { and, asc, desc, eq, gt, gte, lte, sql, type SQL } from 'drizzle-orm'

import {
  distributionBatches,
  distributionPayouts,
  distributions,
  getDb,
  holdings,
  investorProfiles,
  issuerScores,
  issuers,
  periods,
  purchases,
  qrisTransactions,
} from '@sahih/db'

import { pageBounds } from '../http/validate.js'

export async function findHoldingsByAccount(accountId: bigint) {
  return getDb()
    .select({
      issuerId: issuers.issuerId,
      businessName: issuers.businessName,
      balance: holdings.balance,
      pricePerUnit: issuers.pricePerUnit,
      lastSyncedBlock: holdings.lastSyncedBlock,
    })
    .from(holdings)
    .innerJoin(issuers, eq(issuers.id, holdings.issuerId))
    .where(and(eq(holdings.accountId, accountId), gt(holdings.balance, 0n)))
    .orderBy(asc(issuers.businessName))
}

export async function findDistributionsReceived(accountId: bigint, page: number, limit: number) {
  const { offset, fetchLimit } = pageBounds(page, limit)
  return getDb()
    .select({
      period: periods.code,
      issuerId: issuers.issuerId,
      businessName: issuers.businessName,
      amount: distributionPayouts.amount,
      isRemainderApplied: distributionPayouts.isRemainderApplied,
      batchIndex: distributionBatches.batchIndex,
      distributedAt: distributions.distributedAt,
      calculationRefHash: distributions.calculationRefHash,
    })
    .from(distributionPayouts)
    .innerJoin(distributionBatches, eq(distributionBatches.id, distributionPayouts.batchId))
    .innerJoin(distributions, eq(distributions.id, distributionBatches.distributionId))
    .innerJoin(periods, eq(periods.id, distributions.periodId))
    .innerJoin(issuers, eq(issuers.id, distributions.issuerId))
    .where(eq(distributionPayouts.accountId, accountId))
    .orderBy(desc(distributionPayouts.id))
    .limit(fetchLimit)
    .offset(offset)
}

export async function sumInvestedByAccount(accountId: bigint): Promise<string> {
  const rows = await getDb()
    .select({
      total: sql<string>`coalesce(sum(${purchases.units} * ${purchases.pricePerUnit}), 0)::text`,
    })
    .from(purchases)
    .where(and(eq(purchases.accountId, accountId), eq(purchases.status, 'completed')))

  return rows[0]?.total ?? '0'
}

export async function sumReceivedByAccount(accountId: bigint): Promise<string> {
  const rows = await getDb()
    .select({ total: sql<string>`coalesce(sum(${distributionPayouts.amount}), 0)::text` })
    .from(distributionPayouts)
    .where(eq(distributionPayouts.accountId, accountId))

  return rows[0]?.total ?? '0'
}

export async function findInvestorProfile(accountId: bigint) {
  const rows = await getDb()
    .select({ kycStatus: investorProfiles.kycStatus, displayName: investorProfiles.displayName })
    .from(investorProfiles)
    .where(eq(investorProfiles.accountId, accountId))
    .limit(1)

  return rows[0] ?? null
}

export async function findIssuerQrisDaily(
  issuerRowId: bigint,
  fromDate?: string,
  toDate?: string,
) {
  const conditions: SQL[] = [eq(qrisTransactions.issuerId, issuerRowId)]
  if (fromDate !== undefined) conditions.push(gte(qrisTransactions.txnDate, fromDate))
  if (toDate !== undefined) conditions.push(lte(qrisTransactions.txnDate, toDate))

  return getDb()
    .select({
      date: qrisTransactions.txnDate,
      amount: sql<string>`sum(${qrisTransactions.amount})::text`,
      transactionCount: sql<string>`count(*)::text`,
    })
    .from(qrisTransactions)
    .where(and(...conditions))
    .groupBy(qrisTransactions.txnDate)
    .orderBy(asc(qrisTransactions.txnDate))
}

export async function findIssuerScoreHistory(
  issuerRowId: bigint,
  fromDate?: string,
  toDate?: string,
) {
  const conditions: SQL[] = [eq(issuerScores.issuerId, issuerRowId)]
  if (fromDate !== undefined) conditions.push(gte(periods.startDate, fromDate))
  if (toDate !== undefined) conditions.push(lte(periods.endDate, toDate))

  return getDb()
    .select({
      period: periods.code,
      score: issuerScores.score,
      avgRevenue: issuerScores.avgRevenue,
      volatilityIndex: issuerScores.volatilityIndex,
      consistencyScore: issuerScores.consistencyScore,
      deviation: issuerScores.deviation,
      scoringMethodVersion: issuerScores.scoringMethodVersion,
    })
    .from(issuerScores)
    .innerJoin(periods, eq(periods.id, issuerScores.periodId))
    .where(and(...conditions))
    .orderBy(asc(periods.startDate))
}

export async function findIssuerDistributions(issuerRowId: bigint, page: number, limit: number) {
  const { offset, fetchLimit } = pageBounds(page, limit)
  return getDb()
    .select({
      period: periods.code,
      totalAmount: distributions.totalAmount,
      status: distributions.status,
      calculationRefHash: distributions.calculationRefHash,
      snapshotBlock: distributions.snapshotBlock,
      distributedAt: distributions.distributedAt,
    })
    .from(distributions)
    .innerJoin(periods, eq(periods.id, distributions.periodId))
    .where(eq(distributions.issuerId, issuerRowId))
    .orderBy(desc(periods.startDate))
    .limit(fetchLimit)
    .offset(offset)
}

export interface PlatformStatsInputs {
  issuers: { id: bigint; issuerId: string; isActive: boolean }[]
  supplyByIssuer: Map<string, string>
  distributedByIssuer: Map<string, string>
  purchaseTotal: string
  investorCount: number
}

export async function findPlatformStatsInputs(): Promise<PlatformStatsInputs> {
  const database = getDb()

  const issuerRows = await database
    .select({ id: issuers.id, issuerId: issuers.issuerId, isActive: issuers.isActive })
    .from(issuers)
    .where(sql`${issuers.deletedAt} is null`)

  const supplyRows = await database
    .select({
      issuerId: holdings.issuerId,
      total: sql<string>`coalesce(sum(${holdings.balance}), 0)::text`,
    })
    .from(holdings)
    .groupBy(holdings.issuerId)

  const distributedRows = await database
    .select({
      issuerId: distributions.issuerId,
      total: sql<string>`coalesce(sum(${distributions.totalAmount}), 0)::text`,
    })
    .from(distributions)
    .where(eq(distributions.status, 'completed'))
    .groupBy(distributions.issuerId)

  const purchaseTotalRows = await database
    .select({
      total: sql<string>`coalesce(sum(${purchases.units} * ${purchases.pricePerUnit}), 0)::text`,
    })
    .from(purchases)
    .where(eq(purchases.status, 'completed'))

  const investorRows = await database
    .selectDistinct({ accountId: holdings.accountId })
    .from(holdings)
    .where(gt(holdings.balance, 0n))

  return {
    issuers: issuerRows,
    supplyByIssuer: new Map(supplyRows.map((row) => [row.issuerId.toString(), row.total])),
    distributedByIssuer: new Map(
      distributedRows.map((row) => [row.issuerId.toString(), row.total]),
    ),
    purchaseTotal: purchaseTotalRows[0]?.total ?? '0',
    investorCount: investorRows.length,
  }
}
