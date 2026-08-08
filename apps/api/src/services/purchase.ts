import { randomUUID } from 'node:crypto'

import { readIssuerTerms, readPurchasePaused, readRemainingSupply } from '@sahih/chain'
import { type PurchaseStatus } from '@sahih/db'
import { calculatePurchaseUnits } from '@sahih/helpers'

import { conflict, notFound, unprocessable } from '../http/errors.js'
import { enqueuePurchaseMint } from '../queue.js'
import {
  findCurrentPeriodCode,
  findPurchaseForAccount,
  findPurchaseStatus,
  findPurchasesByAccount,
  insertPurchase,
  markPurchasePaid,
} from '../repositories/index.js'
import { requireIssuerByPublicId } from './issuer.js'

const ISO_DATE_LENGTH = 10
const PAYMENT_WINDOW_SECONDS = 900

export interface QuoteResult {
  issuerId: string
  paidAmount: string
  pricePerUnit: string
  units: string
  changeAmount: string
  totalPrice: string
  supplyLimited: boolean
  remainingSupply: string
  priceVersion: string
}

async function onChainState(contractAddress: `0x${string}`) {
  const terms = await readIssuerTerms(contractAddress)
  const remainingSupply = await readRemainingSupply(contractAddress)
  const paused = await readPurchasePaused(contractAddress)
  return { terms, remainingSupply, paused }
}

export async function quotePurchase(
  issuerIdString: string,
  paidAmount: bigint,
): Promise<QuoteResult> {
  const issuer = await requireIssuerByPublicId(issuerIdString)
  if (issuer.contractAddress === null) {
    throw conflict('issuer_token_not_deployed', 'Token issuer ini belum di-deploy.')
  }

  const state = await onChainState(issuer.contractAddress as `0x${string}`)

  if (state.terms.pricePerUnit === 0n) {
    throw conflict('price_not_set', 'pricePerUnit on-chain masih nol.')
  }

  const quote = calculatePurchaseUnits({
    pricePerUnit: state.terms.pricePerUnit,
    paidAmount,
    remainingSupply: state.remainingSupply,
  })

  return {
    issuerId: issuer.issuerId,
    paidAmount: paidAmount.toString(),
    pricePerUnit: state.terms.pricePerUnit.toString(),
    units: quote.units.toString(),
    changeAmount: quote.changeAmount.toString(),
    totalPrice: (quote.units * state.terms.pricePerUnit).toString(),
    supplyLimited: quote.supplyLimited,
    remainingSupply: state.remainingSupply.toString(),
    priceVersion: quote.priceVersion,
  }
}

export interface CreatePurchaseResult {
  purchaseId: bigint
  status: PurchaseStatus
  paymentSource: string
  units: string
  changeAmount: string
  totalPrice: string
  paymentInstruction: {
    method: string
    reference: string
    amount: string
    expiresInSeconds: number
  }
}

export async function createPurchase(
  accountId: bigint,
  holderAddress: `0x${string}`,
  issuerIdString: string,
  paidAmount: bigint,
): Promise<CreatePurchaseResult> {
  const issuer = await requireIssuerByPublicId(issuerIdString)
  if (issuer.contractAddress === null) {
    throw conflict('issuer_token_not_deployed', 'Token issuer ini belum di-deploy.')
  }
  if (!issuer.isActive) {
    throw conflict('issuer_inactive', 'Issuer ini sedang tidak aktif menjual token.')
  }

  const state = await onChainState(issuer.contractAddress as `0x${string}`)
  if (state.paused) {
    throw conflict(
      'purchase_paused',
      'Pembelian sedang dijeda, biasanya karena proses distribusi periode ini berjalan.',
    )
  }
  if (!state.terms.active) {
    throw conflict('issuer_inactive_on_chain', 'Kontrak issuer menandai dirinya tidak aktif.')
  }

  const quote = calculatePurchaseUnits({
    pricePerUnit: state.terms.pricePerUnit,
    paidAmount,
    remainingSupply: state.remainingSupply,
  })

  if (quote.units === 0n) {
    throw unprocessable(
      'amount_below_unit_price',
      `Nominal belum cukup untuk satu unit. Harga per unit ${state.terms.pricePerUnit.toString()}.`,
      { pricePerUnit: state.terms.pricePerUnit.toString() },
    )
  }

  const paymentSource = `qris-${randomUUID()}`
  const row = await insertPurchase({
    accountId,
    issuerRowId: issuer.id,
    paymentSource,
    paidAmount,
    pricePerUnit: state.terms.pricePerUnit,
    units: quote.units,
    changeAmount: quote.changeAmount,
    priceVersion: quote.priceVersion,
    holderAddress,
  })

  if (row === null) throw conflict('purchase_insert_failed', 'Gagal membuat order pembelian.')

  const totalPrice = (quote.units * state.terms.pricePerUnit).toString()

  return {
    purchaseId: row.id,
    status: 'pending',
    paymentSource,
    units: quote.units.toString(),
    changeAmount: quote.changeAmount.toString(),
    totalPrice,
    paymentInstruction: {
      method: 'QRIS',
      reference: paymentSource,
      amount: totalPrice,
      expiresInSeconds: PAYMENT_WINDOW_SECONDS,
    },
  }
}

export async function getPurchase(accountId: bigint, purchaseId: bigint) {
  const purchase = await findPurchaseForAccount(accountId, purchaseId)
  if (purchase === null) {
    throw notFound('purchase_not_found', `Order ${purchaseId.toString()} tidak ditemukan.`)
  }
  return purchase
}

export async function listPurchases(accountId: bigint, page: number, limit: number) {
  return findPurchasesByAccount(accountId, page, limit)
}

export async function confirmPayment(purchaseId: bigint): Promise<{ status: PurchaseStatus }> {
  const purchase = await findPurchaseStatus(purchaseId)
  if (purchase === null) {
    throw notFound('purchase_not_found', `Order ${purchaseId.toString()} tidak ditemukan.`)
  }
  if (purchase.status === 'paid') {
    await enqueuePurchaseMint(purchaseId)
    return { status: 'paid' }
  }

  if (purchase.status !== 'pending') {
    throw conflict(
      'purchase_not_pending',
      `Order ini berstatus ${purchase.status}, hanya pending yang bisa dikonfirmasi.`,
      { status: purchase.status },
    )
  }

  await markPurchasePaid(purchaseId, new Date())
  await enqueuePurchaseMint(purchaseId)
  return { status: 'paid' }
}

export async function currentPeriodCode(): Promise<string | null> {
  const today = new Date().toISOString().slice(0, ISO_DATE_LENGTH)
  return findCurrentPeriodCode(today)
}
