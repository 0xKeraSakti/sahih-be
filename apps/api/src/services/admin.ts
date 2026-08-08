import { readIssuerContract } from '@sahih/chain'
import { type AccountRole, type KycStatus } from '@sahih/db'

import { badRequest, conflict, notFound } from '../http/errors.js'
import { enqueueIssuerDeploy, enqueuePurchasePause } from '../queue.js'
import {
  findIssuerAdminRow,
  insertIssuer,
  issuerExists,
  setIssuerActiveFlag,
  setIssuerContract,
  updateAccountRole,
  upsertInvestorDisplayName,
  upsertIssuerAccount,
  upsertKycStatus,
  type IssuerAdminRow,
} from '../repositories/index.js'

const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000'

export interface CreateIssuerInput {
  issuerId: string
  walletAddress: `0x${string}`
  businessName: string
  category: string | null
  province: string | null
  city: string | null
  description: string | null
  profitSharingRatio: number
  pricePerUnit: bigint
  maxSupply: bigint
}

export async function createIssuer(input: CreateIssuerInput) {
  if (await issuerExists(input.issuerId)) {
    throw conflict('issuer_already_exists', `issuerId ${input.issuerId} sudah terdaftar.`)
  }

  const account = await upsertIssuerAccount(input.walletAddress)
  if (account === null) throw badRequest('account_upsert_failed', 'Gagal menyiapkan akun.')

  const row = await insertIssuer({
    issuerId: input.issuerId,
    accountId: account.id,
    issuerWallet: input.walletAddress,
    businessName: input.businessName,
    category: input.category,
    province: input.province,
    city: input.city,
    description: input.description,
    profitSharingRatio: input.profitSharingRatio,
    pricePerUnit: input.pricePerUnit,
    maxSupply: input.maxSupply,
  })

  if (row === null) throw badRequest('issuer_insert_failed', 'Gagal membuat issuer.')
  return { issuerRowId: row.id, issuerId: row.issuerId, accountId: account.id }
}

async function requireIssuerRow(issuerIdString: string): Promise<IssuerAdminRow> {
  const issuer = await findIssuerAdminRow(issuerIdString)
  if (issuer === null) {
    throw notFound('issuer_not_found', `Issuer ${issuerIdString} tidak ditemukan.`)
  }
  return issuer
}

export async function requestIssuerDeploy(
  issuerIdString: string,
  tokenName: string,
  tokenSymbol: string,
) {
  const issuer = await requireIssuerRow(issuerIdString)

  if (issuer.contractAddress !== null) {
    throw conflict(
      'issuer_token_already_deployed',
      `Token issuer ini sudah ada di ${issuer.contractAddress}.`,
    )
  }
  if (issuer.pricePerUnit === null || issuer.maxSupply === null) {
    throw conflict(
      'issuer_terms_incomplete',
      'pricePerUnit dan maxSupply harus terisi sebelum token bisa di-deploy.',
    )
  }

  const onChain = await readIssuerContract(issuerIdString).catch(() => null)
  if (onChain !== null && onChain !== ZERO_ADDRESS) {
    await setIssuerContract(issuer.id, onChain)
    throw conflict(
      'issuer_token_already_deployed',
      `Factory sudah punya kontrak untuk issuerId ini di ${onChain}. Database sudah disinkronkan.`,
    )
  }

  const jobId = await enqueueIssuerDeploy(issuer.issuerId, tokenName, tokenSymbol)
  return { issuerId: issuer.issuerId, enqueued: true, jobId }
}

export async function requestPurchasePause(issuerIdString: string, paused: boolean) {
  const issuer = await requireIssuerRow(issuerIdString)
  if (issuer.contractAddress === null) {
    throw conflict('issuer_token_not_deployed', 'Token issuer ini belum di-deploy.')
  }

  const jobId = await enqueuePurchasePause(issuer.issuerId, paused)
  return { issuerId: issuer.issuerId, paused, enqueued: true, jobId }
}

export async function setIssuerActive(issuerIdString: string, isActive: boolean) {
  const issuer = await requireIssuerRow(issuerIdString)
  await setIssuerActiveFlag(issuer.id, isActive)
  return { issuerId: issuer.issuerId, isActive }
}

export async function setAccountRole(accountId: bigint, role: AccountRole) {
  const row = await updateAccountRole(accountId, role)
  if (row === null) {
    throw notFound('account_not_found', `Akun ${accountId.toString()} tidak ditemukan.`)
  }
  return row
}

export async function setKycStatus(accountId: bigint, kycStatus: KycStatus) {
  const row = await upsertKycStatus(accountId, kycStatus)
  if (row === null) throw badRequest('kyc_update_failed', 'Gagal memperbarui status KYC.')
  return row
}

export async function updateInvestorProfile(accountId: bigint, displayName: string | null) {
  const row = await upsertInvestorDisplayName(accountId, displayName)
  if (row === null) throw badRequest('profile_update_failed', 'Gagal memperbarui profil.')
  return row
}
