import { sql } from 'drizzle-orm'
import {
  bigint,
  bigserial,
  boolean,
  char,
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

import { issuers, periods } from './core.js'
import { onchainTransactions } from './onchain.js'

export type ReportStatus =
  | 'draft'
  | 'submitted'
  | 'under_review'
  | 'approved'
  | 'rejected'
  | 'attested'

export type ArtifactKind = 'verification' | 'distribution'
export type AttestationKind = 'verification' | 'score' | 'distribution'

export const calculationArtifacts = pgTable(
  'calculation_artifacts',
  {
    id: bigserial('id', { mode: 'bigint' }).primaryKey(),
    kind: varchar('kind', { length: 16 }).$type<ArtifactKind>().notNull(),
    issuerId: bigint('issuer_id', { mode: 'bigint' })
      .notNull()
      .references(() => issuers.id, { onDelete: 'restrict' }),
    periodId: bigint('period_id', { mode: 'bigint' })
      .notNull()
      .references(() => periods.id, { onDelete: 'restrict' }),
    refHash: char('ref_hash', { length: 66 }).notNull(),
    payload: jsonb('payload').notNull(),
    versions: jsonb('versions').notNull(),
    snapshotBlock: bigint('snapshot_block', { mode: 'bigint' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('idx_artifacts_ref_hash').on(table.refHash),
    index('idx_artifacts_issuer_period').on(table.issuerId, table.periodId, table.kind),
  ],
)

export const financialReports = pgTable(
  'financial_reports',
  {
    id: bigserial('id', { mode: 'bigint' }).primaryKey(),
    issuerId: bigint('issuer_id', { mode: 'bigint' })
      .notNull()
      .references(() => issuers.id, { onDelete: 'restrict' }),
    periodId: bigint('period_id', { mode: 'bigint' })
      .notNull()
      .references(() => periods.id, { onDelete: 'restrict' }),
    totalRevenue: bigint('total_revenue', { mode: 'bigint' }).notNull(),
    cashRevenue: bigint('cash_revenue', { mode: 'bigint' }).notNull(),
    digitalRevenue: bigint('digital_revenue', { mode: 'bigint' }).notNull(),
    notes: text('notes'),
    status: varchar('status', { length: 16 }).$type<ReportStatus>().notNull(),
    qrisRevenue: bigint('qris_revenue', { mode: 'bigint' }),
    deviation: bigint('deviation', { mode: 'bigint' }),
    consistencyScore: smallint('consistency_score'),
    flagged: boolean('flagged').notNull().default(false),
    artifactId: bigint('artifact_id', { mode: 'bigint' }).references(
      () => calculationArtifacts.id,
      { onDelete: 'set null' },
    ),
    submittedAt: timestamp('submitted_at', { withTimezone: true }),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('idx_reports_issuer_period_active')
      .on(table.issuerId, table.periodId)
      .where(sql`status <> 'rejected'`),
    index('idx_reports_status_flagged')
      .on(table.status, table.flagged)
      .where(sql`status IN ('submitted','under_review')`),
    index('idx_reports_issuer_period').on(table.issuerId, table.periodId.desc()),
  ],
)

export const reportAttachments = pgTable(
  'report_attachments',
  {
    id: bigserial('id', { mode: 'bigint' }).primaryKey(),
    issuerId: bigint('issuer_id', { mode: 'bigint' })
      .notNull()
      .references(() => issuers.id, { onDelete: 'restrict' }),
    reportId: bigint('report_id', { mode: 'bigint' }).references(() => financialReports.id, {
      onDelete: 'set null',
    }),
    filename: varchar('filename', { length: 256 }).notNull(),
    contentType: varchar('content_type', { length: 64 }).notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    sha256: char('sha256', { length: 64 }).notNull(),
    storageKey: varchar('storage_key', { length: 256 }).notNull(),
    uploadedAt: timestamp('uploaded_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_attachments_report').on(table.reportId),
    index('idx_attachments_sha').on(table.sha256),
    index('idx_attachments_unattached')
      .on(table.issuerId, table.uploadedAt)
      .where(sql`report_id IS NULL`),
  ],
)

export const attestations = pgTable(
  'attestations',
  {
    id: bigserial('id', { mode: 'bigint' }).primaryKey(),
    issuerId: bigint('issuer_id', { mode: 'bigint' })
      .notNull()
      .references(() => issuers.id, { onDelete: 'restrict' }),
    periodId: bigint('period_id', { mode: 'bigint' })
      .notNull()
      .references(() => periods.id, { onDelete: 'restrict' }),
    kind: varchar('kind', { length: 16 }).$type<AttestationKind>().notNull(),
    attestationUid: char('attestation_uid', { length: 66 }).notNull(),
    artifactId: bigint('artifact_id', { mode: 'bigint' }).references(
      () => calculationArtifacts.id,
      { onDelete: 'set null' },
    ),
    txId: bigint('tx_id', { mode: 'bigint' }).references(() => onchainTransactions.id, {
      onDelete: 'set null',
    }),
    attestedAt: timestamp('attested_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('idx_attestations_uid').on(table.attestationUid),
    index('idx_attestations_lookup').on(
      table.issuerId,
      table.periodId,
      table.kind,
      table.attestedAt.desc(),
    ),
  ],
)

export const issuerScores = pgTable(
  'issuer_scores',
  {
    id: bigserial('id', { mode: 'bigint' }).primaryKey(),
    issuerId: bigint('issuer_id', { mode: 'bigint' })
      .notNull()
      .references(() => issuers.id, { onDelete: 'restrict' }),
    periodId: bigint('period_id', { mode: 'bigint' })
      .notNull()
      .references(() => periods.id, { onDelete: 'restrict' }),
    score: integer('score').notNull(),
    avgRevenue: bigint('avg_revenue', { mode: 'bigint' }).notNull(),
    volatilityIndex: smallint('volatility_index').notNull(),
    consistencyScore: smallint('consistency_score').notNull(),
    deviation: bigint('deviation', { mode: 'bigint' }).notNull(),
    scoringMethodVersion: varchar('scoring_method_version', { length: 16 }).notNull(),
    attestationId: bigint('attestation_id', { mode: 'bigint' }).references(() => attestations.id, {
      onDelete: 'set null',
    }),
  },
  (table) => [
    uniqueIndex('idx_scores_issuer_period').on(table.issuerId, table.periodId),
    index('idx_scores_period').on(table.periodId),
  ],
)
