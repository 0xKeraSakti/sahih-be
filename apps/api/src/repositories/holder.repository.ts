import { and, asc, desc, eq, gt, sql } from 'drizzle-orm'

import { distributions, getDb, holdings } from '@sahih/db'

import { pageBounds } from '../http/validate.js'

export interface IssuerHolderRow {
  holderAddress: string
  balance: bigint
  lastSyncedBlock: bigint | null
  firstPurchaseAt: Date | null
  totalReceived: string
}

export interface IssuerHolderSummaryRow {
  holderCount: number
  circulatingSupply: string
  totalDistributed: string
}

export async function findIssuerHolders(
  issuerRowId: bigint,
  page: number,
  limit: number,
): Promise<IssuerHolderRow[]> {
  const { offset, fetchLimit } = pageBounds(page, limit)

  return getDb()
    .select({
      holderAddress: holdings.holderAddress,
      balance: holdings.balance,
      lastSyncedBlock: holdings.lastSyncedBlock,
      // The outer columns are written as literal `holdings.x`, not `${holdings.x}`: drizzle
      // renders an interpolated column *unqualified*, and an unqualified `account_id` inside
      // these subqueries binds to the inner table instead of the outer one. The predicate then
      // degenerates into `p.account_id = p.account_id` and the subquery silently returns a
      // global aggregate — the same value for every holder.
      firstPurchaseAt: sql<Date | null>`(
        select min(p.completed_at)
        from purchases p
        where p.account_id = holdings.account_id
          and p.issuer_id = holdings.issuer_id
          and p.status = 'completed'
      )`,
      totalReceived: sql<string>`(
        select coalesce(sum(dp.amount), 0)::text
        from distribution_payouts dp
        join distribution_batches db on db.id = dp.batch_id
        join distributions d on d.id = db.distribution_id
        where d.issuer_id = holdings.issuer_id
          and dp.holder_address = holdings.holder_address
      )`,
    })
    .from(holdings)
    .where(and(eq(holdings.issuerId, issuerRowId), gt(holdings.balance, 0n)))
    .orderBy(desc(holdings.balance), asc(holdings.holderAddress))
    .limit(fetchLimit)
    .offset(offset)
}

export async function getIssuerHolderSummary(
  issuerRowId: bigint,
): Promise<IssuerHolderSummaryRow> {
  const database = getDb()

  const holderRows = await database
    .select({
      holderCount: sql<string>`count(*)::text`,
      circulatingSupply: sql<string>`coalesce(sum(${holdings.balance}), 0)::text`,
    })
    .from(holdings)
    .where(and(eq(holdings.issuerId, issuerRowId), gt(holdings.balance, 0n)))

  const distributedRows = await database
    .select({
      totalDistributed: sql<string>`coalesce(sum(${distributions.totalAmount}), 0)::text`,
    })
    .from(distributions)
    .where(and(eq(distributions.issuerId, issuerRowId), eq(distributions.status, 'completed')))

  return {
    holderCount: Number(holderRows[0]?.holderCount ?? '0'),
    circulatingSupply: holderRows[0]?.circulatingSupply ?? '0',
    totalDistributed: distributedRows[0]?.totalDistributed ?? '0',
  }
}
