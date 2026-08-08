import { index, jsonb, pgTable, timestamp, varchar } from 'drizzle-orm/pg-core'

export const paymentWebhookEvents = pgTable(
  'payment_webhook_events',
  {
    eventId: varchar('event_id', { length: 128 }).primaryKey(),
    provider: varchar('provider', { length: 32 }).notNull(),
    payload: jsonb('payload').notNull(),
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_payment_webhook_received').on(table.provider, table.receivedAt.desc())],
)
