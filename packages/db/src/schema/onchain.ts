import { sql } from 'drizzle-orm'
import {
  bigint,
  bigserial,
  char,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from 'drizzle-orm/pg-core'

export type OnchainTxStatus = 'queued' | 'submitted' | 'confirmed' | 'reverted' | 'dropped'

export const onchainTransactions = pgTable(
  'onchain_transactions',
  {
    id: bigserial('id', { mode: 'bigint' }).primaryKey(),
    method: varchar('method', { length: 48 }).notNull(),
    args: jsonb('args').notNull(),
    contractAddress: char('contract_address', { length: 42 }),
    txHash: char('tx_hash', { length: 66 }),
    nonce: bigint('nonce', { mode: 'bigint' }),
    status: varchar('status', { length: 16 }).$type<OnchainTxStatus>().notNull(),
    blockNumber: bigint('block_number', { mode: 'bigint' }),
    gasUsed: bigint('gas_used', { mode: 'bigint' }),
    error: text('error'),
    idempotencyKey: varchar('idempotency_key', { length: 160 }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    submittedAt: timestamp('submitted_at', { withTimezone: true }),
    confirmedAt: timestamp('confirmed_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('idx_onchain_tx_hash').on(table.txHash).where(sql`tx_hash IS NOT NULL`),
    index('idx_onchain_pending')
      .on(table.status, table.submittedAt)
      .where(sql`status IN ('queued','submitted')`),
    index('idx_onchain_method').on(table.method, table.submittedAt.desc()),
  ],
)

export const indexedEvents = pgTable(
  'indexed_events',
  {
    id: bigserial('id', { mode: 'bigint' }).primaryKey(),
    contractAddress: char('contract_address', { length: 42 }).notNull(),
    eventName: varchar('event_name', { length: 48 }).notNull(),
    blockNumber: bigint('block_number', { mode: 'bigint' }).notNull(),
    logIndex: integer('log_index').notNull(),
    txHash: char('tx_hash', { length: 66 }).notNull(),
    payload: jsonb('payload').notNull(),
    processedAt: timestamp('processed_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('idx_events_unique').on(table.txHash, table.logIndex),
    index('idx_events_contract_block').on(table.contractAddress, table.blockNumber.desc()),
    index('idx_events_unprocessed')
      .on(table.eventName, table.blockNumber)
      .where(sql`processed_at IS NULL`),
  ],
)

export const indexerCursors = pgTable('indexer_cursors', {
  stream: varchar('stream', { length: 64 }).primaryKey(),
  lastBlock: bigint('last_block', { mode: 'bigint' }).notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})
