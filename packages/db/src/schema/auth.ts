import { sql } from 'drizzle-orm'
import {
  bigint,
  bigserial,
  char,
  index,
  jsonb,
  pgTable,
  timestamp,
  uniqueIndex,
  varchar,
} from 'drizzle-orm/pg-core'

import { accounts, issuers } from './core.js'
import { onchainTransactions } from './onchain.js'

export type KycStatus = 'unverified' | 'pending' | 'verified' | 'rejected'
export type PurchaseStatus = 'pending' | 'paid' | 'minting' | 'completed' | 'failed'

export const siweNonces = pgTable(
  'siwe_nonces',
  {
    nonce: varchar('nonce', { length: 64 }).primaryKey(),
    address: char('address', { length: 42 }).notNull(),
    issuedAt: timestamp('issued_at', { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    usedAt: timestamp('used_at', { withTimezone: true }),
  },
  (table) => [
    index('idx_siwe_nonces_address').on(table.address).where(sql`used_at IS NULL`),
    index('idx_siwe_nonces_expiry').on(table.expiresAt),
  ],
)

export const sessions = pgTable(
  'sessions',
  {
    id: bigserial('id', { mode: 'bigint' }).primaryKey(),
    accountId: bigint('account_id', { mode: 'bigint' })
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    tokenHash: char('token_hash', { length: 64 }).notNull(),
    issuedAt: timestamp('issued_at', { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('idx_sessions_token_hash').on(table.tokenHash),
    index('idx_sessions_account').on(table.accountId, table.expiresAt.desc()),
    index('idx_sessions_active')
      .on(table.expiresAt)
      .where(sql`revoked_at IS NULL`),
  ],
)

export const investorProfiles = pgTable('investor_profiles', {
  accountId: bigint('account_id', { mode: 'bigint' })
    .primaryKey()
    .references(() => accounts.id, { onDelete: 'cascade' }),
  displayName: varchar('display_name', { length: 128 }),
  kycStatus: varchar('kyc_status', { length: 16 }).$type<KycStatus>().notNull().default('unverified'),
  kycPayload: jsonb('kyc_payload'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

export const purchases = pgTable(
  'purchases',
  {
    id: bigserial('id', { mode: 'bigint' }).primaryKey(),
    accountId: bigint('account_id', { mode: 'bigint' })
      .notNull()
      .references(() => accounts.id, { onDelete: 'restrict' }),
    issuerId: bigint('issuer_id', { mode: 'bigint' })
      .notNull()
      .references(() => issuers.id, { onDelete: 'restrict' }),
    paymentSource: varchar('payment_source', { length: 128 }).notNull(),
    paidAmount: bigint('paid_amount', { mode: 'bigint' }).notNull(),
    pricePerUnit: bigint('price_per_unit', { mode: 'bigint' }).notNull(),
    units: bigint('units', { mode: 'bigint' }).notNull(),
    changeAmount: bigint('change_amount', { mode: 'bigint' }).notNull(),
    priceVersion: varchar('price_version', { length: 16 }).notNull(),
    holderAddress: char('holder_address', { length: 42 }).notNull(),
    status: varchar('status', { length: 16 }).$type<PurchaseStatus>().notNull(),
    txId: bigint('tx_id', { mode: 'bigint' }).references(() => onchainTransactions.id, {
      onDelete: 'set null',
    }),
    error: varchar('error', { length: 512 }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    paidAt: timestamp('paid_at', { withTimezone: true }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('idx_purchases_payment_source').on(table.paymentSource),
    index('idx_purchases_account').on(table.accountId, table.createdAt.desc()),
    index('idx_purchases_issuer').on(table.issuerId, table.createdAt.desc()),
    index('idx_purchases_open')
      .on(table.status, table.createdAt)
      .where(sql`status IN ('pending','paid','minting')`),
  ],
)
