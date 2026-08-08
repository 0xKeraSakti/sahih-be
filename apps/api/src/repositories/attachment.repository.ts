import { and, eq, isNull } from 'drizzle-orm'

import { getDb, reportAttachments } from '@sahih/db'

export interface AttachmentSummaryRow {
  attachmentId: bigint
  filename: string
  contentType: string
  sizeBytes: number
  sha256: string
  uploadedAt: Date
}

export interface StoredAttachmentRow {
  id: bigint
  uploadedAt: Date
}

export interface AttachmentFileRow {
  filename: string
  contentType: string
  sizeBytes: number
  storageKey: string
}

export interface InsertAttachmentInput {
  issuerRowId: bigint
  filename: string
  contentType: string
  sizeBytes: number
  sha256: string
  storageKey: string
}

export async function insertAttachment(
  input: InsertAttachmentInput,
): Promise<StoredAttachmentRow | null> {
  const [row] = await getDb()
    .insert(reportAttachments)
    .values({
      issuerId: input.issuerRowId,
      reportId: null,
      filename: input.filename,
      contentType: input.contentType,
      sizeBytes: input.sizeBytes,
      sha256: input.sha256,
      storageKey: input.storageKey,
    })
    .returning({ id: reportAttachments.id, uploadedAt: reportAttachments.uploadedAt })

  return row ?? null
}

export async function claimAttachment(
  issuerRowId: bigint,
  reportId: bigint,
  attachmentId: bigint,
): Promise<boolean> {
  const updated = await getDb()
    .update(reportAttachments)
    .set({ reportId })
    .where(
      and(
        eq(reportAttachments.id, attachmentId),
        eq(reportAttachments.issuerId, issuerRowId),
        isNull(reportAttachments.reportId),
      ),
    )
    .returning({ id: reportAttachments.id })

  return updated.length > 0
}

export async function releaseAttachmentsByReport(reportId: bigint): Promise<void> {
  await getDb()
    .update(reportAttachments)
    .set({ reportId: null })
    .where(eq(reportAttachments.reportId, reportId))
}

export async function findAttachmentsByReport(reportId: bigint): Promise<AttachmentSummaryRow[]> {
  return getDb()
    .select({
      attachmentId: reportAttachments.id,
      filename: reportAttachments.filename,
      contentType: reportAttachments.contentType,
      sizeBytes: reportAttachments.sizeBytes,
      sha256: reportAttachments.sha256,
      uploadedAt: reportAttachments.uploadedAt,
    })
    .from(reportAttachments)
    .where(eq(reportAttachments.reportId, reportId))
}

export async function findUnattachedAttachment(
  issuerRowId: bigint,
  attachmentId: bigint,
): Promise<{ storageKey: string } | null> {
  const rows = await getDb()
    .select({ storageKey: reportAttachments.storageKey })
    .from(reportAttachments)
    .where(
      and(
        eq(reportAttachments.id, attachmentId),
        eq(reportAttachments.issuerId, issuerRowId),
        isNull(reportAttachments.reportId),
      ),
    )
    .limit(1)

  return rows[0] ?? null
}

export async function findOwnedAttachmentFile(
  issuerRowId: bigint,
  attachmentId: bigint,
): Promise<AttachmentFileRow | null> {
  const rows = await getDb()
    .select({
      filename: reportAttachments.filename,
      contentType: reportAttachments.contentType,
      sizeBytes: reportAttachments.sizeBytes,
      storageKey: reportAttachments.storageKey,
    })
    .from(reportAttachments)
    .where(
      and(eq(reportAttachments.id, attachmentId), eq(reportAttachments.issuerId, issuerRowId)),
    )
    .limit(1)

  return rows[0] ?? null
}

export async function deleteAttachmentById(attachmentId: bigint): Promise<void> {
  await getDb().delete(reportAttachments).where(eq(reportAttachments.id, attachmentId))
}
