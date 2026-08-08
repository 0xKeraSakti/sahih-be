import { and, asc, desc, eq, gt, gte, isNull, lte, sql, type SQL } from 'drizzle-orm'

import {
  attestations,
  distributions,
  financialReports,
  getDb,
  holdings,
  issuerScores,
  issuers,
  periods,
} from '@sahih/db'

import { pageBounds } from '../http/validate.js'

export type IssuerRow = typeof issuers.$inferSelect

export interface PublicIssuerFilter {
  page: number
  limit: number
  status?: 'active' | 'inactive'
  category?: string
}

export interface AdminIssuerFilter {
  page: number
  limit: number
  deployed?: boolean
  active?: boolean
}

export interface IssuerProfileUpdate {
  businessName?: string
  category?: string | null
  province?: string | null
  city?: string | null
  description?: string | null
}

export async function findIssuerByPublicId(issuerIdString: string): Promise<IssuerRow | null> {
  const rows = await getDb()
    .select()
    .from(issuers)
    .where(and(eq(issuers.issuerId, issuerIdString), isNull(issuers.deletedAt)))
    .limit(1)

  return rows[0] ?? null
}

export async function findIssuerById(issuerRowId: bigint): Promise<IssuerRow | null> {
  const rows = await getDb().select().from(issuers).where(eq(issuers.id, issuerRowId)).limit(1)
  return rows[0] ?? null
}

export async function updateIssuerProfileById(
  issuerRowId: bigint,
  update: IssuerProfileUpdate,
) {
  const [row] = await getDb()
    .update(issuers)
    .set(update)
    .where(eq(issuers.id, issuerRowId))
    .returning({
      issuerId: issuers.issuerId,
      businessName: issuers.businessName,
      category: issuers.category,
      province: issuers.province,
      city: issuers.city,
      description: issuers.description,
    })

  return row ?? null
}

export async function findPublicIssuers(filter: PublicIssuerFilter) {
  const { offset, fetchLimit } = pageBounds(filter.page, filter.limit)
  const conditions: SQL[] = [isNull(issuers.deletedAt)]
  if (filter.status !== undefined) conditions.push(eq(issuers.isActive, filter.status === 'active'))
  if (filter.category !== undefined) conditions.push(eq(issuers.category, filter.category))

  return getDb()
    .select({
      issuerId: issuers.issuerId,
      businessName: issuers.businessName,
      category: issuers.category,
      city: issuers.city,
      province: issuers.province,
      contractAddress: issuers.contractAddress,
      pricePerUnit: issuers.pricePerUnit,
      maxSupply: issuers.maxSupply,
      profitSharingRatio: issuers.profitSharingRatio,
      isActive: issuers.isActive,
      // Outer references stay literal (`issuers.id`), never `${issuers.id}` — drizzle renders an
      // interpolated column unqualified, and `issuer_scores` also has an `id`, so the correlation
      // would collapse into `s.issuer_id = s.id` and never match.
      latestScore: sql<number | null>`(
        select s.score from issuer_scores s
        where s.issuer_id = issuers.id
        order by s.period_id desc limit 1
      )`,
      circulatingSupply: sql<string>`(
        select coalesce(sum(h.balance), 0)::text from holdings h
        where h.issuer_id = issuers.id
      )`,
    })
    .from(issuers)
    .where(and(...conditions))
    .orderBy(asc(issuers.businessName))
    .limit(fetchLimit)
    .offset(offset)
}

export async function findIssuersForAdmin(filter: AdminIssuerFilter) {
  const { offset, fetchLimit } = pageBounds(filter.page, filter.limit)
  const conditions: SQL[] = [isNull(issuers.deletedAt)]
  if (filter.deployed === true) conditions.push(sql`${issuers.contractAddress} is not null`)
  if (filter.deployed === false) conditions.push(isNull(issuers.contractAddress))
  if (filter.active !== undefined) conditions.push(eq(issuers.isActive, filter.active))

  return getDb()
    .select({
      issuerId: issuers.issuerId,
      businessName: issuers.businessName,
      accountId: issuers.accountId,
      issuerWallet: issuers.issuerWallet,
      contractAddress: issuers.contractAddress,
      profitSharingRatio: issuers.profitSharingRatio,
      pricePerUnit: issuers.pricePerUnit,
      maxSupply: issuers.maxSupply,
      isActive: issuers.isActive,
      deployedAt: issuers.deployedAt,
      circulatingSupply: sql<string>`(
        select coalesce(sum(h.balance), 0)::text from holdings h
        where h.issuer_id = issuers.id
      )`,
      holderCount: sql<string>`(
        select count(*)::text from holdings h
        where h.issuer_id = issuers.id and h.balance > 0
      )`,
      latestScore: sql<number | null>`(
        select s.score from issuer_scores s
        where s.issuer_id = issuers.id
        order by s.period_id desc limit 1
      )`,
      pendingReportCount: sql<string>`(
        select count(*)::text from financial_reports fr
        where fr.issuer_id = issuers.id
          and fr.status in ('submitted','under_review')
      )`,
    })
    .from(issuers)
    .where(and(...conditions))
    .orderBy(asc(issuers.businessName))
    .limit(fetchLimit)
    .offset(offset)
}

export async function findLatestScore(issuerRowId: bigint) {
  const rows = await getDb()
    .select({
      period: periods.code,
      score: issuerScores.score,
      avgRevenue: issuerScores.avgRevenue,
      volatilityIndex: issuerScores.volatilityIndex,
      consistencyScore: issuerScores.consistencyScore,
      scoringMethodVersion: issuerScores.scoringMethodVersion,
    })
    .from(issuerScores)
    .innerJoin(periods, eq(periods.id, issuerScores.periodId))
    .where(eq(issuerScores.issuerId, issuerRowId))
    .orderBy(desc(periods.startDate))
    .limit(1)

  return rows[0] ?? null
}

export async function getHoldingSummary(issuerRowId: bigint) {
  const rows = await getDb()
    .select({
      circulatingSupply: sql<string>`coalesce(sum(${holdings.balance}), 0)::text`,
      holderCount: sql<string>`count(*)::text`,
    })
    .from(holdings)
    .where(and(eq(holdings.issuerId, issuerRowId), gt(holdings.balance, 0n)))

  return rows[0] ?? null
}

export async function findScoreSeries(issuerRowId: bigint, fromDate?: string, toDate?: string) {
  const conditions: SQL[] = [eq(issuerScores.issuerId, issuerRowId)]
  if (fromDate !== undefined) conditions.push(gte(periods.startDate, fromDate))
  if (toDate !== undefined) conditions.push(lte(periods.endDate, toDate))

  return getDb()
    .select({
      period: periods.code,
      startDate: periods.startDate,
      score: issuerScores.score,
      avgRevenue: issuerScores.avgRevenue,
      volatilityIndex: issuerScores.volatilityIndex,
      consistencyScore: issuerScores.consistencyScore,
    })
    .from(issuerScores)
    .innerJoin(periods, eq(periods.id, issuerScores.periodId))
    .where(and(...conditions))
    .orderBy(asc(periods.startDate))
}

export async function findRevenueSeries(issuerRowId: bigint, fromDate?: string, toDate?: string) {
  const conditions: SQL[] = [eq(financialReports.issuerId, issuerRowId)]
  if (fromDate !== undefined) conditions.push(gte(periods.startDate, fromDate))
  if (toDate !== undefined) conditions.push(lte(periods.endDate, toDate))

  return getDb()
    .select({
      period: periods.code,
      startDate: periods.startDate,
      totalRevenue: financialReports.totalRevenue,
      qrisRevenue: financialReports.qrisRevenue,
      status: financialReports.status,
      flagged: financialReports.flagged,
    })
    .from(financialReports)
    .innerJoin(periods, eq(periods.id, financialReports.periodId))
    .where(and(...conditions))
    .orderBy(asc(periods.startDate))
}

export async function findDistributionSeries(issuerRowId: bigint) {
  return getDb()
    .select({
      period: periods.code,
      totalAmount: distributions.totalAmount,
      status: distributions.status,
      distributedAt: distributions.distributedAt,
      calculationRefHash: distributions.calculationRefHash,
    })
    .from(distributions)
    .innerJoin(periods, eq(periods.id, distributions.periodId))
    .where(eq(distributions.issuerId, issuerRowId))
    .orderBy(asc(periods.startDate))
}

export async function findAttestationsByIssuer(issuerRowId: bigint) {
  return getDb()
    .select({
      kind: attestations.kind,
      period: periods.code,
      attestationUid: attestations.attestationUid,
      attestedAt: attestations.attestedAt,
    })
    .from(attestations)
    .innerJoin(periods, eq(periods.id, attestations.periodId))
    .where(eq(attestations.issuerId, issuerRowId))
    .orderBy(desc(attestations.attestedAt))
}
