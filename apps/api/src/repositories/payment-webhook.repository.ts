import { getDb, paymentWebhookEvents } from '@sahih/db'

export async function claimWebhookEvent(
  eventId: string,
  provider: string,
  payload: unknown,
): Promise<boolean> {
  const inserted = await getDb()
    .insert(paymentWebhookEvents)
    .values({ eventId, provider, payload })
    .onConflictDoNothing({ target: paymentWebhookEvents.eventId })
    .returning({ eventId: paymentWebhookEvents.eventId })

  return inserted.length > 0
}
