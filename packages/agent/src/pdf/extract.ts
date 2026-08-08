import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { extractText, getDocumentProxy } from 'unpdf'

import { agentConfig } from '../config.js'

export interface PdfTextResult {
  filename: string
  pageCount: number
  pagesRead: number
  truncated: boolean
  text: string
}

const PDF_CONTENT_TYPE = 'application/pdf'

export function isPdf(contentType: string): boolean {
  return contentType.toLowerCase() === PDF_CONTENT_TYPE
}

function resolveStoragePath(storageKey: string): string {
  const uploadDir = path.resolve(agentConfig().uploadDir)
  const resolved = path.resolve(uploadDir, path.basename(storageKey))
  if (!resolved.startsWith(uploadDir)) throw new Error(`storage_path_outside_upload_dir:${storageKey}`)
  return resolved
}

export async function extractPdfText(
  storageKey: string,
  filename: string,
): Promise<PdfTextResult> {
  const config = agentConfig()
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- resolveStoragePath sudah memaksa basename dan memverifikasi hasilnya berada di dalam uploadDir.
  const buffer = await readFile(resolveStoragePath(storageKey))
  // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment -- unpdf@0.12 mengemas .d.mts dengan import relatif tanpa ekstensi, sehingga PDFDocumentProxy tidak bisa di-resolve di bawah moduleResolution NodeNext.
  const document = await getDocumentProxy(new Uint8Array(buffer))
  const { totalPages, text } = await extractText(document, { mergePages: false })

  const pagesRead = Math.min(totalPages, config.maxPdfPages)
  const joined = text.slice(0, pagesRead).join('\n\n')
  const truncated = joined.length > config.maxPdfChars || pagesRead < totalPages

  return {
    filename,
    pageCount: totalPages,
    pagesRead,
    truncated,
    text: joined.slice(0, config.maxPdfChars),
  }
}
