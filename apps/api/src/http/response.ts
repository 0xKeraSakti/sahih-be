import { serializeBigInt } from '@sahih/helpers'

import { STATUS_NO_CONTENT, STATUS_OK } from './errors.js'

const JSON_HEADERS = { 'content-type': 'application/json; charset=utf-8' }

export function jsonResponse(data: unknown, status: number = STATUS_OK): Response {
  return new Response(JSON.stringify(serializeBigInt(data)), { status, headers: JSON_HEADERS })
}

export function emptyResponse(): Response {
  return new Response(null, { status: STATUS_NO_CONTENT })
}

const ATTACHMENT_CACHE_SECONDS = 300

export interface FileResponseInput {
  bytes: Uint8Array
  filename: string
  contentType: string
  sizeBytes: number
}

export function fileResponse(input: FileResponseInput): Response {
  return new Response(input.bytes, {
    status: STATUS_OK,
    headers: {
      'content-type': input.contentType,
      'content-length': input.sizeBytes.toString(),
      'content-disposition': `inline; filename="${input.filename.replace(/"/g, '')}"`,
      'cache-control': `private, max-age=${ATTACHMENT_CACHE_SECONDS}`,
      'x-content-type-options': 'nosniff',
    },
  })
}

export interface Paginated<T> {
  items: T[]
  page: number
  limit: number
  hasMore: boolean
}

export function paginate<T>(rows: T[], page: number, limit: number): Paginated<T> {
  const hasMore = rows.length > limit
  return {
    items: hasMore ? rows.slice(0, limit) : rows,
    page,
    limit,
    hasMore,
  }
}
