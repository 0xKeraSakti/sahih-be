// Dev-only: drives a freshly seeded database through the real jobs until every issuer has a
// complete relational chain — deployed token, minted holders, reviewed report with a score and
// attestations, and a recorded distribution with batches, payouts and its own attestation.
//
//   pnpm db:seed && pnpm db:seed:demo && pnpm demo:pipeline
//
// Nothing here writes chain-derived rows by hand. It calls the same worker jobs and agent graphs
// the API queues in production, so the database can never end up describing a chain state that
// does not exist. Run it with the worker, indexer and anvil already up.
//
// Flags:
//   --skip-review   leave reports at 'submitted' (skips the only step that needs an LLM)
import { eq, inArray, sql } from 'drizzle-orm'

import { runDistribution, runReportReview } from '@sahih/agent'
import {
  closeDb,
  distributions,
  financialReports,
  getDb,
  holdings,
  indexerCursors,
  issuers,
  periods,
  purchases,
} from '@sahih/db'

import { deployIssuerToken, setPurchasePaused } from '../jobs/issuer-ops.js'
import { mintPurchase } from '../jobs/purchase-mint.js'
import { SYNC_CURSOR_STREAM, syncOnchainData } from '../jobs/sync-onchain.js'
import { closeQueues } from '../queues.js'

// The whole point of this script is to produce real chain state, so dry-run is forced off. Safe
// to set here: agentConfig() reads process.env lazily on its first call, which happens once a
// graph runs — long after this module body has executed.
process.env.AGENT_DRY_RUN = 'false'

const SYNC_ATTEMPTS = 30
const SYNC_WAIT_MS = 4_000
const TOKEN_SYMBOL_LENGTH = 3
const JSON_INDENT = 2

function log(step: string, detail: unknown = {}): void {
  process.stdout.write(`${JSON.stringify({ step, ...(detail as object) })}\n`)
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/** "Kopi Tepi Sawah" → "KTS"; falls back to the issuer id when the name is a single word. */
function tokenSymbol(businessName: string, issuerId: string): string {
  const initials = businessName
    .split(/\s+/)
    .map((word) => word[0] ?? '')
    .join('')
    .toUpperCase()
  return initials.length >= TOKEN_SYMBOL_LENGTH
    ? initials.slice(0, 4)
    : issuerId.replace(/[^A-Z0-9]/gi, '').slice(-4).toUpperCase()
}

async function deployAll(): Promise<void> {
  const rows = await getDb()
    .select({ issuerId: issuers.issuerId, businessName: issuers.businessName })
    .from(issuers)
    .where(sql`${issuers.contractAddress} is null`)

  for (const row of rows) {
    const result = await deployIssuerToken(
      row.issuerId,
      `${row.businessName} Token`,
      tokenSymbol(row.businessName, row.issuerId),
    )
    log('deploy', result)
  }
}

async function mintAll(): Promise<void> {
  const rows = await getDb()
    .select({ id: purchases.id })
    .from(purchases)
    .where(inArray(purchases.status, ['paid', 'minting']))
    .orderBy(purchases.id)

  for (const row of rows) {
    const result = await mintPurchase(row.id)
    log('mint', result)
  }
}

async function syncUntilHoldings(expected: number): Promise<void> {
  for (let attempt = 0; attempt < SYNC_ATTEMPTS; attempt += 1) {
    await getDb().delete(indexerCursors).where(eq(indexerCursors.stream, SYNC_CURSOR_STREAM))
    const result = await syncOnchainData()
    const [row] = await getDb()
      .select({ count: sql<string>`count(*)::text` })
      .from(holdings)
      .where(sql`${holdings.balance} > 0`)

    const found = Number(row?.count ?? '0')
    log('sync', { ...result, holders: found, expected })
    if (found >= expected) return

    await sleep(SYNC_WAIT_MS)
  }
  log('sync_incomplete', { note: 'holdings still lag the chain; distribution may see fewer holders' })
}

async function reviewLatestReports(): Promise<void> {
  const rows = await getDb()
    .select({ id: financialReports.id, issuerId: issuers.issuerId, period: periods.code })
    .from(financialReports)
    .innerJoin(issuers, eq(issuers.id, financialReports.issuerId))
    .innerJoin(periods, eq(periods.id, financialReports.periodId))
    .where(eq(financialReports.status, 'submitted'))
    .orderBy(financialReports.id)

  for (const row of rows) {
    try {
      const summary = await runReportReview(row.id)
      log('review', {
        issuerId: row.issuerId,
        period: row.period,
        decision: summary.decision,
        score: summary.score,
        submitted: summary.submissions.filter((entry) => entry.submitted).length,
      })
    } catch (cause) {
      log('review_failed', {
        issuerId: row.issuerId,
        period: row.period,
        error: cause instanceof Error ? cause.message : String(cause),
      })
    }
  }
}

/** Newest approved period per issuer — the one the distribution graph should settle. */
async function distributeAll(): Promise<void> {
  const rows = await getDb()
    .select({ issuerId: issuers.issuerId, period: periods.code, startDate: periods.startDate })
    .from(financialReports)
    .innerJoin(issuers, eq(issuers.id, financialReports.issuerId))
    .innerJoin(periods, eq(periods.id, financialReports.periodId))
    .where(inArray(financialReports.status, ['approved', 'attested']))
    .orderBy(periods.startDate)

  const latestByIssuer = new Map<string, string>()
  for (const row of rows) latestByIssuer.set(row.issuerId, row.period)

  const settled = await getDb()
    .select({ issuerId: issuers.issuerId, period: periods.code })
    .from(distributions)
    .innerJoin(issuers, eq(issuers.id, distributions.issuerId))
    .innerJoin(periods, eq(periods.id, distributions.periodId))
    .where(eq(distributions.status, 'completed'))

  const done = new Set(settled.map((row) => `${row.issuerId}:${row.period}`))

  for (const [issuerId, period] of latestByIssuer) {
    if (done.has(`${issuerId}:${period}`)) {
      log('distribute_skipped', { issuerId, period, reason: 'already_completed' })
      continue
    }

    try {
      const summary = await runDistribution(issuerId, period)
      log('distribute', {
        issuerId,
        period,
        totalAmount: summary.totalAmount,
        batchCount: summary.batchCount,
        submitted: summary.submissions.filter((entry) => entry.submitted).length,
        rejections: summary.gateRejections,
      })
    } catch (cause) {
      log('distribute_failed', {
        issuerId,
        period,
        error: cause instanceof Error ? cause.message : String(cause),
      })
    }
  }
}

/** The distribution graph pauses sales; make sure nothing is left paused if a run bailed out. */
async function resumeSales(): Promise<void> {
  const rows = await getDb()
    .select({ issuerId: issuers.issuerId })
    .from(issuers)
    .where(sql`${issuers.contractAddress} is not null`)

  for (const row of rows) {
    try {
      await setPurchasePaused(row.issuerId, false)
    } catch (cause) {
      log('resume_failed', {
        issuerId: row.issuerId,
        error: cause instanceof Error ? cause.message : String(cause),
      })
    }
  }
}

async function summary(): Promise<Record<string, number>> {
  const database = getDb()
  const counts: Record<string, number> = {}

  for (const table of [
    'issuers',
    'holdings',
    'purchases',
    'financial_reports',
    'issuer_scores',
    'distributions',
    'distribution_batches',
    'distribution_payouts',
    'attestations',
    'onchain_transactions',
    'agent_runs',
    'indexed_events',
  ]) {
    const rows = (await database.execute(
      sql`select count(*)::text as count from ${sql.identifier(table)}`,
    )) as unknown as { count: string }[]
    counts[table] = Number(rows[0]?.count ?? '0')
  }

  return counts
}

async function main(): Promise<void> {
  const skipReview = process.argv.includes('--skip-review')

  const [expectedRow] = await getDb()
    .select({ count: sql<string>`count(*)::text` })
    .from(purchases)
    .where(inArray(purchases.status, ['paid', 'minting', 'completed']))
  const expectedHolders = Number(expectedRow?.count ?? '0')

  await deployAll()
  await mintAll()
  await syncUntilHoldings(expectedHolders)

  if (skipReview) log('review_skipped', { reason: '--skip-review' })
  else await reviewLatestReports()

  await distributeAll()
  await resumeSales()
  await syncUntilHoldings(expectedHolders)

  process.stdout.write(`${JSON.stringify(await summary(), null, JSON_INDENT)}\n`)
}

try {
  await main()
} catch (cause) {
  process.stderr.write(`${cause instanceof Error ? cause.stack ?? cause.message : String(cause)}\n`)
  process.exitCode = 1
} finally {
  await closeQueues()
  await closeDb()
}
