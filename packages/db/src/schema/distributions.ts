import { sql } from 'drizzle-orm'
import {
  bigint,
  bigserial,
  boolean,
  char,
  index,
  integer,
  pgTable,
  timestamp,
  uniqueIndex,
  varchar,
} from 'drizzle-orm/pg-core'

import { accounts, issuers, periods } from './core.js'
import { onchainTransactions } from './onchain.js'
import { calculationArtifacts } from './reports.js'

export type DistributionStatus = 'pending' | 'funded' | 'distributing' | 'completed' | 'failed'
export type BatchStatus = 'pending' | 'submitted' | 'recorded' | 'failed'

export const distributions = pgTable(
  'distributions',
  {
    id: bigserial('id', { mode: 'bigint' }).primaryKey(),
    issuerId: bigint('issuer_id', { mode: 'bigint' })
      .notNull()
      .references(() => issuers.id, { onDelete: 'restrict' }),
    periodId: bigint('period_id', { mode: 'bigint' })
      .notNull()
      .references(() => periods.id, { onDelete: 'restrict' }),
    totalAmount: bigint('total_amount', { mode: 'bigint' }).notNull(),
    calculationRefHash: char('calculation_ref_hash', { length: 66 }).notNull(),
    artifactId: bigint('artifact_id', { mode: 'bigint' }).references(
      () => calculationArtifacts.id,
      { onDelete: 'set null' },
    ),
    status: varchar('status', { length: 16 }).$type<DistributionStatus>().notNull(),
    snapshotBlock: bigint('snapshot_block', { mode: 'bigint' }),
    distributedAt: timestamp('distributed_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('idx_distributions_issuer_period').on(table.issuerId, table.periodId),
    index('idx_distributions_status').on(table.status).where(sql`status <> 'completed'`),
  ],
)

export const distributionBatches = pgTable(
  'distribution_batches',
  {
    id: bigserial('id', { mode: 'bigint' }).primaryKey(),
    distributionId: bigint('distribution_id', { mode: 'bigint' })
      .notNull()
      .references(() => distributions.id, { onDelete: 'cascade' }),
    batchIndex: integer('batch_index').notNull(),
    batchTotal: bigint('batch_total', { mode: 'bigint' }).notNull(),
    txId: bigint('tx_id', { mode: 'bigint' }).references(() => onchainTransactions.id, {
      onDelete: 'set null',
    }),
    status: varchar('status', { length: 16 }).$type<BatchStatus>().notNull(),
  },
  (table) => [uniqueIndex('idx_batches_dist_index').on(table.distributionId, table.batchIndex)],
)

export const distributionPayouts = pgTable(
  'distribution_payouts',
  {
    id: bigserial('id', { mode: 'bigint' }).primaryKey(),
    batchId: bigint('batch_id', { mode: 'bigint' })
      .notNull()
      .references(() => distributionBatches.id, { onDelete: 'cascade' }),
    accountId: bigint('account_id', { mode: 'bigint' }).references(() => accounts.id, {
      onDelete: 'restrict',
    }),
    holderAddress: char('holder_address', { length: 42 }).notNull(),
    amount: bigint('amount', { mode: 'bigint' }).notNull(),
    isRemainderApplied: boolean('is_remainder_applied').notNull().default(false),
  },
  (table) => [
    index('idx_payouts_account').on(table.accountId, table.id.desc()),
    index('idx_payouts_address').on(table.holderAddress),
    index('idx_payouts_batch').on(table.batchId),
  ],
)
