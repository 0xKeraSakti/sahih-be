import { createHmac, timingSafeEqual } from 'node:crypto'
import { z } from 'zod'

import { apiConfig } from '../config.js'
import { unauthorized } from '../http/errors.js'
import { enqueuePurchaseMint } from '../queue.js'
import {
  claimWebhookEvent,
  findPurchaseByPaymentSource,
  markPurchaseFailed,
  markPurchasePaid,
} from '../repositories/index.js'

const MS_PER_SECOND = 1_000
const HEX_PATTERN = /^[0-9a-f]+$/i
const MAX_EVENT_ID_LENGTH = 128
const MAX_EVENT_TYPE_LENGTH = 64
const MAX_REFERENCE_LENGTH = 128

export const PAYMENT_SUCCEEDED_EVENT = 'payment.succeeded'

export const PaymentWebhookBody = z.object({
  eventId: z.string().min(1).max(MAX_EVENT_ID_LENGTH),
  eventType: z.string().min(1).max(MAX_EVENT_TYPE_LENGTH),
  reference: z.string().min(1).max(MAX_REFERENCE_LENGTH),
  amount: z.string().regex(/^\d+$/),
  paidAt: z.string().datetime().optional(),
})

export type PaymentWebhookEvent = z.infer<typeof PaymentWebhookBody>

export interface WebhookHeaders {
  signature: string | undefined
  timestamp: string | undefined
}

export interface WebhookResult {
  received: true
  purchaseId: string | null
  status: string
}

export function verifySignature(rawBody: string, headers: WebhookHeaders): void {
  const config = apiConfig()
  const { signature, timestamp } = headers

  if (signature === undefined || timestamp === undefined) {
    throw unauthorized('Signature atau timestamp webhook tidak ada.')
  }

  const sentAt = Number(timestamp)
  if (!Number.isFinite(sentAt)) {
    throw unauthorized('Timestamp webhook tidak valid.')
  }

  const ageSeconds = Math.abs(Math.floor(Date.now() / MS_PER_SECOND) - sentAt)
  if (ageSeconds > config.paymentWebhookToleranceSeconds) {
    throw unauthorized('Timestamp webhook di luar toleransi.')
  }

  const expected = createHmac('sha256', config.paymentWebhookSecret)
    .update(`${timestamp}.${rawBody}`)
    .digest()

  if (!HEX_PATTERN.test(signature)) {
    throw unauthorized('Signature webhook tidak valid.')
  }

  const received = Buffer.from(signature, 'hex')
  if (received.length !== expected.length || !timingSafeEqual(received, expected)) {
    throw unauthorized('Signature webhook tidak valid.')
  }
}

export async function handlePaymentEvent(
  provider: string,
  event: PaymentWebhookEvent,
): Promise<WebhookResult> {
  const isNew = await claimWebhookEvent(event.eventId, provider, event)
  if (!isNew) {
    return { received: true, purchaseId: null, status: 'duplicate_ignored' }
  }

  if (event.eventType !== PAYMENT_SUCCEEDED_EVENT) {
    return { received: true, purchaseId: null, status: 'ignored_event_type' }
  }

  const purchase = await findPurchaseByPaymentSource(event.reference)
  if (purchase === null) {
    return { received: true, purchaseId: null, status: 'unknown_reference' }
  }

  if (purchase.status !== 'pending') {
    return {
      received: true,
      purchaseId: purchase.id.toString(),
      status: purchase.status,
    }
  }

  const expectedAmount = purchase.units * purchase.pricePerUnit
  const paidAmount = BigInt(event.amount)

  if (paidAmount < expectedAmount) {
    const reason = `underpaid: butuh ${expectedAmount.toString()}, diterima ${paidAmount.toString()}`
    await markPurchaseFailed(purchase.id, reason)
    return { received: true, purchaseId: purchase.id.toString(), status: 'failed' }
  }

  const paidAt = event.paidAt === undefined ? new Date() : new Date(event.paidAt)
  await markPurchasePaid(purchase.id, paidAt)

  await enqueuePurchaseMint(purchase.id)

  return { received: true, purchaseId: purchase.id.toString(), status: 'paid' }
}
