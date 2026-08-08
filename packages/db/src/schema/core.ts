import { sql } from 'drizzle-orm'
import {
  bigint,
  bigserial,
  boolean,
  char,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from 'drizzle-orm/pg-core'

export type AccountRole = 'investor' | 'issuer' | 'admin'

export const periods = pgTable(
  'periods',
  {
    id: bigserial('id', { mode: 'bigint' }).primaryKey(),
    code: varchar('code', { length: 12 }).notNull(),
    year: smallint('year').notNull(),
    month: smallint('month').notNull(),
    week: smallint('week').notNull(),
    startDate: date('start_date').notNull(),
    endDate: date('end_date').notNull(),
  },
  (table) => [
    uniqueIndex('idx_periods_code').on(table.code),
    index('idx_periods_year_month').on(table.year, table.month),
    index('idx_periods_start_date').on(table.startDate),
  ],
)

export const accounts = pgTable(
  'accounts',
  {
    id: bigserial('id', { mode: 'bigint' }).primaryKey(),
    walletAddress: char('wallet_address', { length: 42 }).notNull(),
    role: varchar('role', { length: 16 }).$type<AccountRole>().notNull(),
    walletVerifiedAt: timestamp('wallet_verified_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('idx_accounts_wallet').on(table.walletAddress),
    index('idx_accounts_role').on(table.role).where(sql`deleted_at IS NULL`),
  ],
)

export const issuers = pgTable(
  'issuers',
  {
    id: bigserial('id', { mode: 'bigint' }).primaryKey(),
    issuerId: varchar('issuer_id', { length: 64 }).notNull(),
    accountId: bigint('account_id', { mode: 'bigint' })
      .notNull()
      .references(() => accounts.id, { onDelete: 'restrict' }),
    contractAddress: char('contract_address', { length: 42 }),
    issuerWallet: char('issuer_wallet', { length: 42 }).notNull(),
    businessName: varchar('business_name', { length: 128 }).notNull(),
    category: varchar('category', { length: 48 }),
    province: varchar('province', { length: 64 }),
    city: varchar('city', { length: 64 }),
    description: text('description'),
    legalDocs: jsonb('legal_docs'),
    profitSharingRatio: integer('profit_sharing_ratio').notNull(),
    pricePerUnit: bigint('price_per_unit', { mode: 'bigint' }),
    maxSupply: bigint('max_supply', { mode: 'bigint' }),
    isActive: boolean('is_active').notNull().default(false),
    deployedAt: timestamp('deployed_at', { withTimezone: true }),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('idx_issuers_issuer_id').on(table.issuerId),
    uniqueIndex('idx_issuers_contract')
      .on(table.contractAddress)
      .where(sql`contract_address IS NOT NULL`),
    index('idx_issuers_active')
      .on(table.isActive, table.category)
      .where(sql`deleted_at IS NULL`),
  ],
)

export const qrisTransactions = pgTable(
  'qris_transactions',
  {
    id: bigserial('id', { mode: 'bigint' }).primaryKey(),
    issuerId: bigint('issuer_id', { mode: 'bigint' })
      .notNull()
      .references(() => issuers.id, { onDelete: 'restrict' }),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull(),
    amount: bigint('amount', { mode: 'bigint' }).notNull(),
    externalRef: varchar('external_ref', { length: 128 }).notNull(),
    txnDate: date('txn_date')
      .notNull()
      .generatedAlwaysAs(sql`(occurred_at AT TIME ZONE 'UTC')::date`),
  },
  (table) => [
    uniqueIndex('idx_qris_external_ref').on(table.externalRef),
    index('idx_qris_issuer_time').on(table.issuerId, table.occurredAt.desc()),
    index('idx_qris_issuer_date').on(table.issuerId, table.txnDate),
  ],
)

export const holdings = pgTable(
  'holdings',
  {
    accountId: bigint('account_id', { mode: 'bigint' })
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    issuerId: bigint('issuer_id', { mode: 'bigint' })
      .notNull()
      .references(() => issuers.id, { onDelete: 'restrict' }),
    holderAddress: char('holder_address', { length: 42 }).notNull(),
    balance: bigint('balance', { mode: 'bigint' })
      .notNull()
      .default(sql`0`),
    lastSyncedBlock: bigint('last_synced_block', { mode: 'bigint' }),
  },
  (table) => [
    uniqueIndex('idx_holdings_pk').on(table.accountId, table.issuerId),
    index('idx_holdings_issuer').on(table.issuerId).where(sql`balance > 0`),
    index('idx_holdings_address').on(table.holderAddress),
  ],
)
