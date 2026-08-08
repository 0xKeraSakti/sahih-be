import { eq } from 'drizzle-orm'

import {
  accounts,
  getDb,
  investorProfiles,
  issuers,
  type AccountRole,
  type KycStatus,
} from '@sahih/db'

export interface IssuerAdminRow {
  id: bigint
  issuerId: string
  contractAddress: string | null
  issuerWallet: string
  businessName: string
  profitSharingRatio: number
  pricePerUnit: bigint | null
  maxSupply: bigint | null
}

export interface InsertIssuerInput {
  issuerId: string
  accountId: bigint
  issuerWallet: `0x${string}`
  businessName: string
  category: string | null
  province: string | null
  city: string | null
  description: string | null
  profitSharingRatio: number
  pricePerUnit: bigint
  maxSupply: bigint
}

export async function issuerExists(issuerIdString: string): Promise<boolean> {
  const rows = await getDb()
    .select({ id: issuers.id })
    .from(issuers)
    .where(eq(issuers.issuerId, issuerIdString))
    .limit(1)

  return rows.length > 0
}

export async function upsertIssuerAccount(
  walletAddress: `0x${string}`,
): Promise<{ id: bigint } | null> {
  const [row] = await getDb()
    .insert(accounts)
    .values({ walletAddress, role: 'issuer' })
    .onConflictDoUpdate({
      target: accounts.walletAddress,
      set: { role: 'issuer', updatedAt: new Date() },
    })
    .returning({ id: accounts.id })

  return row ?? null
}

export async function insertIssuer(
  input: InsertIssuerInput,
): Promise<{ id: bigint; issuerId: string } | null> {
  const [row] = await getDb()
    .insert(issuers)
    .values({ ...input, isActive: false })
    .returning({ id: issuers.id, issuerId: issuers.issuerId })

  return row ?? null
}

export async function findIssuerAdminRow(issuerIdString: string): Promise<IssuerAdminRow | null> {
  const rows = await getDb()
    .select({
      id: issuers.id,
      issuerId: issuers.issuerId,
      contractAddress: issuers.contractAddress,
      issuerWallet: issuers.issuerWallet,
      businessName: issuers.businessName,
      profitSharingRatio: issuers.profitSharingRatio,
      pricePerUnit: issuers.pricePerUnit,
      maxSupply: issuers.maxSupply,
    })
    .from(issuers)
    .where(eq(issuers.issuerId, issuerIdString))
    .limit(1)

  return rows[0] ?? null
}

export async function setIssuerContract(
  issuerRowId: bigint,
  contractAddress: string,
): Promise<void> {
  await getDb()
    .update(issuers)
    .set({ contractAddress, deployedAt: new Date() })
    .where(eq(issuers.id, issuerRowId))
}

export async function setIssuerActiveFlag(issuerRowId: bigint, isActive: boolean): Promise<void> {
  await getDb().update(issuers).set({ isActive }).where(eq(issuers.id, issuerRowId))
}

export async function updateAccountRole(accountId: bigint, role: AccountRole) {
  const [row] = await getDb()
    .update(accounts)
    .set({ role, updatedAt: new Date() })
    .where(eq(accounts.id, accountId))
    .returning({ id: accounts.id, walletAddress: accounts.walletAddress, role: accounts.role })

  return row ?? null
}

export async function upsertKycStatus(accountId: bigint, kycStatus: KycStatus) {
  const [row] = await getDb()
    .insert(investorProfiles)
    .values({ accountId, kycStatus })
    .onConflictDoUpdate({
      target: investorProfiles.accountId,
      set: { kycStatus, updatedAt: new Date() },
    })
    .returning({ accountId: investorProfiles.accountId, kycStatus: investorProfiles.kycStatus })

  return row ?? null
}

export async function upsertInvestorDisplayName(accountId: bigint, displayName: string | null) {
  const [row] = await getDb()
    .insert(investorProfiles)
    .values({ accountId, displayName })
    .onConflictDoUpdate({
      target: investorProfiles.accountId,
      set: { displayName, updatedAt: new Date() },
    })
    .returning({
      accountId: investorProfiles.accountId,
      displayName: investorProfiles.displayName,
      kycStatus: investorProfiles.kycStatus,
    })

  return row ?? null
}
