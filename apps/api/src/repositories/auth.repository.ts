import { and, eq, gt, isNull, lt } from 'drizzle-orm'

import {
  accounts,
  getDb,
  investorProfiles,
  sessions,
  siweNonces,
  type AccountRole,
  type KycStatus,
} from '@sahih/db'

export interface SessionRow {
  sessionId: bigint
  accountId: bigint
  address: string
  role: AccountRole
  walletVerifiedAt: Date | null
  tokenHash: string
  kycStatus: KycStatus | null
}

export interface AccountUpsertRow {
  id: bigint
  role: AccountRole
}

export async function insertNonce(
  nonce: string,
  address: `0x${string}`,
  expiresAt: Date,
): Promise<void> {
  await getDb().insert(siweNonces).values({ nonce, address, expiresAt })
}

export async function consumeNonce(nonce: string, address: `0x${string}`): Promise<boolean> {
  const updated = await getDb()
    .update(siweNonces)
    .set({ usedAt: new Date() })
    .where(
      and(
        eq(siweNonces.nonce, nonce),
        eq(siweNonces.address, address),
        isNull(siweNonces.usedAt),
        gt(siweNonces.expiresAt, new Date()),
      ),
    )
    .returning({ nonce: siweNonces.nonce })

  return updated.length > 0
}

export async function insertAccountIfAbsent(
  address: `0x${string}`,
  role: AccountRole,
): Promise<AccountUpsertRow | null> {
  const [row] = await getDb()
    .insert(accounts)
    .values({ walletAddress: address, role, walletVerifiedAt: new Date() })
    .onConflictDoNothing({ target: accounts.walletAddress })
    .returning({ id: accounts.id, role: accounts.role })

  return row ?? null
}

export async function ensureInvestorProfile(accountId: bigint): Promise<void> {
  await getDb()
    .insert(investorProfiles)
    .values({ accountId, kycStatus: 'unverified' })
    .onConflictDoNothing()
}

export async function touchAccountVerified(
  address: `0x${string}`,
): Promise<AccountUpsertRow | null> {
  const [row] = await getDb()
    .update(accounts)
    .set({ walletVerifiedAt: new Date(), updatedAt: new Date() })
    .where(eq(accounts.walletAddress, address))
    .returning({ id: accounts.id, role: accounts.role })

  return row ?? null
}

export async function insertSession(
  accountId: bigint,
  tokenHash: string,
  expiresAt: Date,
): Promise<void> {
  await getDb().insert(sessions).values({ accountId, tokenHash, expiresAt })
}

export async function findActiveSession(tokenHash: string): Promise<SessionRow | null> {
  const rows = await getDb()
    .select({
      sessionId: sessions.id,
      accountId: accounts.id,
      address: accounts.walletAddress,
      role: accounts.role,
      walletVerifiedAt: accounts.walletVerifiedAt,
      tokenHash: sessions.tokenHash,
      kycStatus: investorProfiles.kycStatus,
    })
    .from(sessions)
    .innerJoin(accounts, eq(accounts.id, sessions.accountId))
    .leftJoin(investorProfiles, eq(investorProfiles.accountId, accounts.id))
    .where(
      and(
        eq(sessions.tokenHash, tokenHash),
        isNull(sessions.revokedAt),
        gt(sessions.expiresAt, new Date()),
      ),
    )
    .limit(1)

  return rows[0] ?? null
}

export async function revokeSessionById(sessionId: bigint): Promise<void> {
  await getDb().update(sessions).set({ revokedAt: new Date() }).where(eq(sessions.id, sessionId))
}

export async function deleteExpired(now: Date): Promise<void> {
  const database = getDb()
  await database.delete(siweNonces).where(lt(siweNonces.expiresAt, now))
  await database.delete(sessions).where(lt(sessions.expiresAt, now))
}
