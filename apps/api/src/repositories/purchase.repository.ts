import { and, desc, eq, type SQL } from 'drizzle-orm'

import {
  getDb,
  issuers,
  onchainTransactions,
  periods,
  purchases,
  type PurchaseStatus,
} from '@sahih/db'

import { pageBounds } from '../http/validate.js'

export interface InsertPurchaseInput {
  accountId: bigint
  issuerRowId: bigint
  paymentSource: string
  paidAmount: bigint
  pricePerUnit: bigint
  units: bigint
  changeAmount: bigint
  priceVersion: string
  holderAddress: `0x${string}`
}

export interface PurchasePaymentRow {
  id: bigint
  status: PurchaseStatus
  units: bigint
  pricePerUnit: bigint
}

export interface AdminPurchaseFilter {
  status?: PurchaseStatus
  issuerId?: string
}

export async function insertPurchase(input: InsertPurchaseInput): Promise<{ id: bigint } | null> {
  const [row] = await getDb()
    .insert(purchases)
    .values({
      accountId: input.accountId,
      issuerId: input.issuerRowId,
      paymentSource: input.paymentSource,
      paidAmount: input.paidAmount,
      pricePerUnit: input.pricePerUnit,
      units: input.units,
      changeAmount: input.changeAmount,
      priceVersion: input.priceVersion,
      holderAddress: input.holderAddress,
      status: 'pending',
    })
    .returning({ id: purchases.id })

  return row ?? null
}

export async function findPurchaseForAccount(accountId: bigint, purchaseId: bigint) {
  const rows = await getDb()
    .select({
      purchaseId: purchases.id,
      issuerId: issuers.issuerId,
      businessName: issuers.businessName,
      paidAmount: purchases.paidAmount,
      pricePerUnit: purchases.pricePerUnit,
      units: purchases.units,
      changeAmount: purchases.changeAmount,
      status: purchases.status,
      paymentSource: purchases.paymentSource,
      error: purchases.error,
      createdAt: purchases.createdAt,
      paidAt: purchases.paidAt,
      completedAt: purchases.completedAt,
    })
    .from(purchases)
    .innerJoin(issuers, eq(issuers.id, purchases.issuerId))
    .where(and(eq(purchases.id, purchaseId), eq(purchases.accountId, accountId)))
    .limit(1)

  return rows[0] ?? null
}

export async function findPurchasesByAccount(accountId: bigint, page: number, limit: number) {
  const { offset, fetchLimit } = pageBounds(page, limit)
  return getDb()
    .select({
      purchaseId: purchases.id,
      issuerId: issuers.issuerId,
      businessName: issuers.businessName,
      paidAmount: purchases.paidAmount,
      units: purchases.units,
      status: purchases.status,
      createdAt: purchases.createdAt,
      completedAt: purchases.completedAt,
    })
    .from(purchases)
    .innerJoin(issuers, eq(issuers.id, purchases.issuerId))
    .where(eq(purchases.accountId, accountId))
    .orderBy(desc(purchases.createdAt))
    .limit(fetchLimit)
    .offset(offset)
}

export async function findPurchaseStatus(
  purchaseId: bigint,
): Promise<{ id: bigint; status: PurchaseStatus } | null> {
  const rows = await getDb()
    .select({ id: purchases.id, status: purchases.status })
    .from(purchases)
    .where(eq(purchases.id, purchaseId))
    .limit(1)

  return rows[0] ?? null
}

export async function findPurchaseByPaymentSource(
  paymentSource: string,
): Promise<PurchasePaymentRow | null> {
  const rows = await getDb()
    .select({
      id: purchases.id,
      status: purchases.status,
      units: purchases.units,
      pricePerUnit: purchases.pricePerUnit,
    })
    .from(purchases)
    .where(eq(purchases.paymentSource, paymentSource))
    .limit(1)

  return rows[0] ?? null
}

export async function markPurchasePaid(purchaseId: bigint, paidAt: Date): Promise<void> {
  await getDb().update(purchases).set({ status: 'paid', paidAt }).where(eq(purchases.id, purchaseId))
}

export async function markPurchaseFailed(purchaseId: bigint, reason: string): Promise<void> {
  await getDb()
    .update(purchases)
    .set({ status: 'failed', error: reason })
    .where(eq(purchases.id, purchaseId))
}

export async function findCurrentPeriodCode(today: string): Promise<string | null> {
  const rows = await getDb()
    .select({ code: periods.code })
    .from(periods)
    .where(eq(periods.startDate, today))
    .limit(1)

  return rows[0]?.code ?? null
}

export async function findPurchasesForAdmin(
  filter: AdminPurchaseFilter,
  page: number,
  limit: number,
) {
  const { offset, fetchLimit } = pageBounds(page, limit)
  const conditions: SQL[] = []
  if (filter.status !== undefined) conditions.push(eq(purchases.status, filter.status))
  if (filter.issuerId !== undefined) conditions.push(eq(issuers.issuerId, filter.issuerId))

  return getDb()
    .select({
      purchaseId: purchases.id,
      issuerId: issuers.issuerId,
      holderAddress: purchases.holderAddress,
      paidAmount: purchases.paidAmount,
      pricePerUnit: purchases.pricePerUnit,
      units: purchases.units,
      changeAmount: purchases.changeAmount,
      status: purchases.status,
      paymentSource: purchases.paymentSource,
      txHash: onchainTransactions.txHash,
      error: purchases.error,
      createdAt: purchases.createdAt,
      paidAt: purchases.paidAt,
      completedAt: purchases.completedAt,
    })
    .from(purchases)
    .innerJoin(issuers, eq(issuers.id, purchases.issuerId))
    .leftJoin(onchainTransactions, eq(onchainTransactions.id, purchases.txId))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(purchases.id))
    .limit(fetchLimit)
    .offset(offset)
}
