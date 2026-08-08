import {
  bigint,
  bigserial,
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  varchar,
} from 'drizzle-orm/pg-core'

import { accounts, issuers, periods } from './core.js'

export type AgentGraphName = 'report_review' | 'distribution'
export type AgentRunStatus = 'running' | 'completed' | 'failed' | 'aborted'
export type AgentDecisionValue = 'approved' | 'rejected'

export const agentRuns = pgTable(
  'agent_runs',
  {
    id: bigserial('id', { mode: 'bigint' }).primaryKey(),
    graphName: varchar('graph_name', { length: 48 }).$type<AgentGraphName>().notNull(),
    issuerId: bigint('issuer_id', { mode: 'bigint' }).references(() => issuers.id, {
      onDelete: 'restrict',
    }),
    periodId: bigint('period_id', { mode: 'bigint' }).references(() => periods.id, {
      onDelete: 'restrict',
    }),
    status: varchar('status', { length: 16 }).$type<AgentRunStatus>().notNull(),
    model: varchar('model', { length: 48 }).notNull(),
    promptVersion: varchar('prompt_version', { length: 48 }).notNull(),
    helperVersions: jsonb('helper_versions'),
    dryRun: boolean('dry_run').notNull().default(false),
    input: jsonb('input'),
    output: jsonb('output'),
    error: text('error'),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
    endedAt: timestamp('ended_at', { withTimezone: true }),
  },
  (table) => [
    index('idx_agent_runs_issuer').on(table.issuerId, table.periodId, table.startedAt.desc()),
    index('idx_agent_runs_status').on(table.status, table.startedAt.desc()),
  ],
)

export const agentToolCalls = pgTable(
  'agent_tool_calls',
  {
    id: bigserial('id', { mode: 'bigint' }).primaryKey(),
    runId: bigint('run_id', { mode: 'bigint' })
      .notNull()
      .references(() => agentRuns.id, { onDelete: 'cascade' }),
    seq: integer('seq').notNull(),
    toolName: varchar('tool_name', { length: 48 }).notNull(),
    args: jsonb('args'),
    result: jsonb('result'),
    gateVerdict: jsonb('gate_verdict'),
    durationMs: integer('duration_ms'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_tool_calls_run').on(table.runId, table.seq),
    index('idx_tool_calls_tool').on(table.toolName, table.id.desc()),
  ],
)

export const agentDecisions = pgTable('agent_decisions', {
  id: bigserial('id', { mode: 'bigint' }).primaryKey(),
  runId: bigint('run_id', { mode: 'bigint' })
    .notNull()
    .references(() => agentRuns.id, { onDelete: 'cascade' }),
  decision: varchar('decision', { length: 16 }).$type<AgentDecisionValue>().notNull(),
  reasoning: text('reasoning'),
  concerns: jsonb('concerns').$type<string[]>(),
  reviewedBy: bigint('reviewed_by', { mode: 'bigint' }).references(() => accounts.id, {
    onDelete: 'set null',
  }),
  reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})
