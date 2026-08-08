import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { apiConfig } from '../config.js'
import { badRequest, conflict, notFound, payloadTooLarge } from '../http/errors.js'
import {
  claimAttachment,
  deleteAttachmentById,
  findAttachmentsByReport,
  findOwnedAttachmentFile,
  findUnattachedAttachment,
  insertAttachment,
  releaseAttachmentsByReport,
  type AttachmentSummaryRow,
} from '../repositories/index.js'

/* eslint-disable no-magic-numbers -- tabel signature biner: tiap byte diambil apa adanya dari spesifikasi format berkas. */
const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46]
const JPEG_MAGIC = [0xff, 0xd8, 0xff]
const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
/* eslint-enable no-magic-numbers */

const MAX_FILENAME_LENGTH = 128

export const ALLOWED_CONTENT_TYPES = ['application/pdf', 'image/jpeg', 'image/png'] as const
export type AllowedContentType = (typeof ALLOWED_CONTENT_TYPES)[number]

function startsWith(bytes: Uint8Array, magic: number[]): boolean {
  if (bytes.length < magic.length) return false
  return magic.every((value, index) => bytes[index] === value)
}

export function sniffContentType(bytes: Uint8Array): AllowedContentType | null {
  if (startsWith(bytes, PDF_MAGIC)) return 'application/pdf'
  if (startsWith(bytes, JPEG_MAGIC)) return 'image/jpeg'
  if (startsWith(bytes, PNG_MAGIC)) return 'image/png'
  return null
}

function safeFilename(original: string): string {
  const base = path.basename(original).replace(/[^\w.-]/g, '_')
  return base.length > 0 ? base.slice(0, MAX_FILENAME_LENGTH) : 'attachment'
}

function resolveStoragePath(storageKey: string): string {
  const uploadDir = path.resolve(apiConfig().uploadDir)
  const resolved = path.resolve(uploadDir, path.basename(storageKey))
  if (!resolved.startsWith(uploadDir)) {
    throw notFound('attachment_not_found', 'Lampiran tidak ditemukan.')
  }
  return resolved
}

export interface StoredAttachment {
  attachmentId: bigint
  filename: string
  contentType: AllowedContentType
  sizeBytes: number
  sha256: string
  storageKey: string
  uploadedAt: Date
}

export async function storeAttachment(issuerRowId: bigint, file: File): Promise<StoredAttachment> {
  const config = apiConfig()
  const buffer = new Uint8Array(await file.arrayBuffer())

  if (buffer.byteLength === 0) {
    throw badRequest('empty_file', 'File yang diunggah kosong.')
  }

  if (buffer.byteLength > config.maxUploadBytes) {
    throw payloadTooLarge('file_too_large', 'Ukuran file melebihi batas.', {
      maxBytes: config.maxUploadBytes,
      actualBytes: buffer.byteLength,
    })
  }

  const contentType = sniffContentType(buffer)
  if (contentType === null) {
    throw badRequest(
      'unsupported_file_type',
      'Hanya PDF, JPEG, dan PNG yang diterima. Tipe diperiksa dari isi file, bukan nama.',
      { allowed: ALLOWED_CONTENT_TYPES },
    )
  }

  const sha256 = createHash('sha256').update(buffer).digest('hex')
  const filename = safeFilename(file.name)
  const storageKey = `${randomUUID()}-${filename}`
  const uploadDir = path.resolve(config.uploadDir)

  /* eslint-disable security/detect-non-literal-fs-filename -- uploadDir berasal dari konfigurasi (bukan input request) dan storageKey dibentuk dari randomUUID + safeFilename yang sudah disanitasi. */
  await mkdir(uploadDir, { recursive: true })
  await writeFile(path.join(uploadDir, storageKey), buffer)
  /* eslint-enable security/detect-non-literal-fs-filename */

  const row = await insertAttachment({
    issuerRowId,
    filename,
    contentType,
    sizeBytes: buffer.byteLength,
    sha256,
    storageKey,
  })

  if (row === null) throw badRequest('attachment_insert_failed', 'Gagal menyimpan lampiran.')

  return {
    attachmentId: row.id,
    filename,
    contentType,
    sizeBytes: buffer.byteLength,
    sha256,
    storageKey,
    uploadedAt: row.uploadedAt,
  }
}

export async function claimAttachments(
  issuerRowId: bigint,
  reportId: bigint,
  attachmentIds: bigint[],
): Promise<void> {
  if (attachmentIds.length === 0) return
  const config = apiConfig()

  if (attachmentIds.length > config.maxAttachmentsPerReport) {
    throw badRequest('too_many_attachments', 'Jumlah lampiran melebihi batas.', {
      maxAttachments: config.maxAttachmentsPerReport,
      actual: attachmentIds.length,
    })
  }

  for (const attachmentId of attachmentIds) {
    const claimed = await claimAttachment(issuerRowId, reportId, attachmentId)
    if (!claimed) {
      throw conflict(
        'attachment_unavailable',
        `Lampiran ${attachmentId.toString()} tidak ditemukan, bukan milikmu, atau sudah terpakai di laporan lain.`,
      )
    }
  }
}

export async function releaseAttachments(reportId: bigint): Promise<void> {
  await releaseAttachmentsByReport(reportId)
}

export async function listAttachments(reportId: bigint): Promise<AttachmentSummaryRow[]> {
  return findAttachmentsByReport(reportId)
}

export async function deleteUnattachedAttachment(
  issuerRowId: bigint,
  attachmentId: bigint,
): Promise<void> {
  const row = await findUnattachedAttachment(issuerRowId, attachmentId)
  if (row === null) {
    throw notFound(
      'attachment_not_found',
      'Lampiran tidak ditemukan, bukan milikmu, atau sudah terikat ke laporan.',
    )
  }

  await deleteAttachmentById(attachmentId)
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- resolveStoragePath sudah memaksa basename dan memverifikasi hasilnya di dalam uploadDir.
  await unlink(resolveStoragePath(row.storageKey)).catch(() => undefined)
}

export interface AttachmentDownload {
  bytes: Uint8Array
  filename: string
  contentType: string
  sizeBytes: number
}

export async function readOwnedAttachment(
  issuerRowId: bigint,
  attachmentId: bigint,
): Promise<AttachmentDownload> {
  const row = await findOwnedAttachmentFile(issuerRowId, attachmentId)
  if (row === null) {
    throw notFound('attachment_not_found', 'Lampiran tidak ditemukan.')
  }

  // eslint-disable-next-line security/detect-non-literal-fs-filename -- resolveStoragePath sudah memaksa basename dan memverifikasi hasilnya di dalam uploadDir.
  const bytes = await readFile(resolveStoragePath(row.storageKey)).catch(() => null)
  if (bytes === null) {
    throw notFound('attachment_not_found', 'Berkas lampiran tidak ada di penyimpanan.')
  }

  return {
    bytes: new Uint8Array(bytes),
    filename: row.filename,
    contentType: row.contentType,
    sizeBytes: row.sizeBytes,
  }
}
