import { rm } from 'node:fs/promises'
import path from 'node:path'

import { and, eq, inArray, sql } from 'drizzle-orm'

import { closeDb, getDb } from './client.js'
import { agentRuns } from './schema/agent.js'
import { issuers, periods } from './schema/core.js'
import { distributions } from './schema/distributions.js'
import {
  attestations,
  calculationArtifacts,
  financialReports,
  issuerScores,
  reportAttachments,
} from './schema/reports.js'

const JSON_INDENT = 2
const ARGV_OFFSET = 2
const USAGE = 'usage: reset-period <ISSUER_ID> <PERIOD_CODE>   contoh: reset-period UMKM-002 2026-W30'

function uploadDir(): string {
  const configured = process.env.UPLOAD_DIR
  if (configured === undefined || configured === '') {
    throw new Error('UPLOAD_DIR belum diisi')
  }
  return path.resolve(configured)
}

async function removeFiles(storageKeys: string[]): Promise<number> {
  const dir = uploadDir()
  let removed = 0

  for (const key of storageKeys) {
    const target = path.resolve(dir, path.basename(key))
    if (!target.startsWith(dir)) continue
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- basename dipaksa lalu diverifikasi berada di dalam uploadDir.
    await rm(target, { force: true })
    removed += 1
  }

  return removed
}

async function main(): Promise<void> {
  const [issuerIdString, periodCode] = process.argv.slice(ARGV_OFFSET)
  if (issuerIdString === undefined || periodCode === undefined) throw new Error(USAGE)

  const database = getDb()

  const [issuer] = await database
    .select({ id: issuers.id, businessName: issuers.businessName })
    .from(issuers)
    .where(eq(issuers.issuerId, issuerIdString))
    .limit(1)
  if (issuer === undefined) throw new Error(`issuer_not_found:${issuerIdString}`)

  const [period] = await database
    .select({ id: periods.id })
    .from(periods)
    .where(eq(periods.code, periodCode))
    .limit(1)
  if (period === undefined) throw new Error(`period_not_found:${periodCode}`)

  const scope = { issuerId: issuer.id, periodId: period.id }

  const attested = await database
    .select({ uid: attestations.attestationUid, kind: attestations.kind })
    .from(attestations)
    .where(and(eq(attestations.issuerId, scope.issuerId), eq(attestations.periodId, scope.periodId)))

  const reports = await database
    .select({ id: financialReports.id })
    .from(financialReports)
    .where(
      and(
        eq(financialReports.issuerId, scope.issuerId),
        eq(financialReports.periodId, scope.periodId),
      ),
    )

  const reportIds = reports.map((row) => row.id)

  const attachments =
    reportIds.length === 0
      ? []
      : await database
          .select({ id: reportAttachments.id, storageKey: reportAttachments.storageKey })
          .from(reportAttachments)
          .where(inArray(reportAttachments.reportId, reportIds))

  const filesRemoved = await removeFiles(attachments.map((row) => row.storageKey))

  const result = await database.transaction(async (tx) => {
    if (attachments.length > 0) {
      await tx.delete(reportAttachments).where(
        inArray(
          reportAttachments.id,
          attachments.map((row) => row.id),
        ),
      )
    }

    const runs = await tx
      .delete(agentRuns)
      .where(and(eq(agentRuns.issuerId, scope.issuerId), eq(agentRuns.periodId, scope.periodId)))
      .returning({ id: agentRuns.id })

    const atts = await tx
      .delete(attestations)
      .where(
        and(eq(attestations.issuerId, scope.issuerId), eq(attestations.periodId, scope.periodId)),
      )
      .returning({ id: attestations.id })

    const dists = await tx
      .delete(distributions)
      .where(
        and(eq(distributions.issuerId, scope.issuerId), eq(distributions.periodId, scope.periodId)),
      )
      .returning({ id: distributions.id })

    const scores = await tx
      .delete(issuerScores)
      .where(
        and(eq(issuerScores.issuerId, scope.issuerId), eq(issuerScores.periodId, scope.periodId)),
      )
      .returning({ id: issuerScores.id })

    const deletedReports = await tx
      .delete(financialReports)
      .where(
        and(
          eq(financialReports.issuerId, scope.issuerId),
          eq(financialReports.periodId, scope.periodId),
        ),
      )
      .returning({ id: financialReports.id })

    const artifacts = await tx
      .delete(calculationArtifacts)
      .where(
        and(
          eq(calculationArtifacts.issuerId, scope.issuerId),
          eq(calculationArtifacts.periodId, scope.periodId),
        ),
      )
      .returning({ id: calculationArtifacts.id })

    const qris = await tx
      .select({ count: sql<string>`count(*)::text` })
      .from(periods)
      .where(eq(periods.id, scope.periodId))

    return {
      issuer: `${issuerIdString} (${issuer.businessName})`,
      period: periodCode,
      agentRuns: runs.length,
      attestations: atts.length,
      distributions: dists.length,
      issuerScores: scores.length,
      reports: deletedReports.length,
      artifacts: artifacts.length,
      attachments: attachments.length,
      filesRemoved,
      qrisKept: qris.length > 0,
    }
  })

  process.stdout.write(`${JSON.stringify(result, null, JSON_INDENT)}\n`)

  if (attested.length > 0) {
    process.stdout.write(
      `\nPERINGATAN: ${String(attested.length)} attestation sudah ada di chain untuk periode ini ` +
        `(${attested.map((row) => row.kind).join(', ')}). Barisnya terhapus dari database, tapi ` +
        `chain tidak bisa dibatalkan — gerbang idempotensi akan menolak attestation ulang.\n`,
    )
  }
}

try {
  await main()
} catch (cause) {
  process.stderr.write(`${cause instanceof Error ? cause.message : String(cause)}\n`)
  process.exitCode = 1
} finally {
  await closeDb()
}
