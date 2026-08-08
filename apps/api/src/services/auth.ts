import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { createSiweMessage, parseSiweMessage, validateSiweMessage } from 'viem/siwe'

import { publicClient } from '@sahih/chain'
import { type AccountRole, type KycStatus } from '@sahih/db'

import { apiConfig } from '../config.js'
import { badRequest, unauthorized } from '../http/errors.js'
import {
  consumeNonce,
  deleteExpired,
  ensureInvestorProfile,
  findActiveSession,
  insertAccountIfAbsent,
  insertNonce,
  insertSession,
  revokeSessionById,
  touchAccountVerified,
} from '../repositories/index.js'

const NONCE_BYTES = 24
const TOKEN_BYTES = 32
const MS_PER_SECOND = 1_000

export interface SessionIdentity {
  sessionId: bigint
  accountId: bigint
  address: `0x${string}`
  role: AccountRole
  walletVerifiedAt: Date | null
  kycStatus: KycStatus | null
}

export interface NonceResult {
  nonce: string
  expiresAt: number
  message: string
}

export interface VerifyResult {
  token: string
  address: `0x${string}`
  expiresAt: number
  isNewAccount: boolean
  role: AccountRole
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

function secondsFromNow(seconds: number): Date {
  return new Date(Date.now() + seconds * MS_PER_SECOND)
}

function unix(date: Date): number {
  return Math.floor(date.getTime() / MS_PER_SECOND)
}

export async function issueNonce(address: `0x${string}`): Promise<NonceResult> {
  const config = apiConfig()
  const nonce = randomBytes(NONCE_BYTES).toString('hex')
  const expiresAt = secondsFromNow(config.nonceTtlSeconds)

  await insertNonce(nonce, address, expiresAt)

  const message = createSiweMessage({
    address,
    chainId: config.chainId,
    domain: config.siweDomain,
    nonce,
    uri: config.siweUri,
    version: '1',
    statement: config.siweStatement,
    issuedAt: new Date(),
    expirationTime: expiresAt,
  })

  return { nonce, expiresAt: unix(expiresAt), message }
}

async function requireNonceConsumed(nonce: string, address: `0x${string}`): Promise<void> {
  const consumed = await consumeNonce(nonce, address)
  if (!consumed) {
    throw badRequest('invalid_nonce', 'Nonce tidak ditemukan, sudah terpakai, atau kadaluarsa.')
  }
}

async function upsertAccount(
  address: `0x${string}`,
  role: AccountRole,
): Promise<{ accountId: bigint; isNew: boolean; role: AccountRole }> {
  const inserted = await insertAccountIfAbsent(address, role)

  if (inserted !== null) {
    if (inserted.role === 'investor') await ensureInvestorProfile(inserted.id)
    return { accountId: inserted.id, isNew: true, role: inserted.role }
  }

  const existing = await touchAccountVerified(address)
  if (existing === null) throw badRequest('account_upsert_failed', 'Gagal menyiapkan akun.')
  return { accountId: existing.id, isNew: false, role: existing.role }
}

export async function verifySiwe(message: string, signature: `0x${string}`): Promise<VerifyResult> {
  const config = apiConfig()
  const parsed = parseSiweMessage(message)

  if (parsed.address === undefined || parsed.nonce === undefined) {
    throw badRequest('invalid_siwe_message', 'Pesan SIWE tidak memuat address atau nonce.')
  }

  const structurallyValid = validateSiweMessage({
    message: parsed,
    address: parsed.address,
    domain: config.siweDomain,
    nonce: parsed.nonce,
  })

  if (!structurallyValid) {
    throw badRequest(
      'siwe_validation_failed',
      'Domain, nonce, waktu, atau alamat di pesan SIWE tidak sesuai.',
    )
  }

  if (parsed.chainId !== config.chainId) {
    throw badRequest('siwe_chain_mismatch', `Pesan SIWE harus memakai chainId ${config.chainId}.`)
  }

  const signatureValid = await publicClient().verifySiweMessage({
    message,
    signature,
    domain: config.siweDomain,
    nonce: parsed.nonce,
  })

  if (!signatureValid) {
    throw badRequest('invalid_signature', 'Signature tidak sah untuk pesan ini.')
  }

  const address = parsed.address.toLowerCase() as `0x${string}`
  await requireNonceConsumed(parsed.nonce, address)

  const account = await upsertAccount(address, 'investor')
  const token = randomBytes(TOKEN_BYTES).toString('hex')
  const expiresAt = secondsFromNow(config.sessionTtlSeconds)

  await insertSession(account.accountId, hashToken(token), expiresAt)

  return {
    token,
    address,
    expiresAt: unix(expiresAt),
    isNewAccount: account.isNew,
    role: account.role,
  }
}

export async function resolveSession(token: string): Promise<SessionIdentity> {
  const tokenHash = hashToken(token)
  const row = await findActiveSession(tokenHash)
  if (row === null) throw unauthorized()

  const expected = Buffer.from(row.tokenHash, 'utf8')
  const actual = Buffer.from(tokenHash, 'utf8')
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) throw unauthorized()

  return {
    sessionId: row.sessionId,
    accountId: row.accountId,
    address: row.address.toLowerCase() as `0x${string}`,
    role: row.role,
    walletVerifiedAt: row.walletVerifiedAt,
    kycStatus: row.kycStatus,
  }
}

export async function revokeSession(sessionId: bigint): Promise<void> {
  await revokeSessionById(sessionId)
}

export async function purgeExpired(): Promise<void> {
  await deleteExpired(new Date())
}
