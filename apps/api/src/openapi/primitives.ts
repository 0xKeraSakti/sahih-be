import { z } from '@hono/zod-openapi'

import { DEFAULT_LIMIT, DEFAULT_PAGE, MAX_LIMIT } from '../http/validate.js'

export const MoneyString = z
  .string()
  .regex(/^\d+$/)
  .openapi({ description: 'Nominal rupiah, bilangan bulat sebagai string.', example: '12000000' })

export const BigIntString = z
  .string()
  .regex(/^\d+$/)
  .openapi({ description: 'ID bigint sebagai string.', example: '42' })

export const IsoTimestamp = z
  .string()
  .datetime()
  .openapi({ description: 'ISO 8601 UTC.', example: '2026-08-08T02:00:00.000Z' })

export const IsoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .openapi({ example: '2026-08-03' })

export const EvmAddress = z
  .string()
  .regex(/^0x[a-f0-9]{40}$/)
  .openapi({
    description: 'Alamat EVM lowercase.',
    example: '0xab12000000000000000000000000000000000cd3',
  })

export const Hash32 = z
  .string()
  .regex(/^0x[a-fA-F0-9]{64}$/)
  .openapi({ example: '0x9f2c00000000000000000000000000000000000000000000000000000000abcd' })

export const PeriodCode = z
  .string()
  .regex(/^\d{4}-W\d{2}$/)
  .openapi({ description: 'Periode mingguan zero-padded.', example: '2026-W32' })

export const UnixSeconds = z
  .number()
  .int()
  .openapi({ description: 'Detik unix.', example: 1_754_812_800 })

export const ErrorResponse = z
  .object({
    error: z.string().openapi({ example: 'not_found' }),
    message: z.string(),
    details: z.record(z.unknown()).nullable(),
    requestId: z.string(),
  })
  .openapi('ErrorResponse')

export const PaginationQuery = z.object({
  page: z.coerce.number().int().positive().default(DEFAULT_PAGE).openapi({ example: 1 }),
  limit: z.coerce
    .number()
    .int()
    .positive()
    .max(MAX_LIMIT)
    .default(DEFAULT_LIMIT)
    .openapi({ example: 20 }),
})

export const DateRangeQuery = z.object({
  from: IsoDate.optional(),
  to: IsoDate.optional(),
})

export function paginatedOf<TItem extends z.ZodTypeAny>(item: TItem) {
  return z.object({
    items: z.array(item),
    page: z.number().int(),
    limit: z.number().int(),
    hasMore: z.boolean(),
  })
}

export const REPORT_STATUSES = [
  'draft',
  'submitted',
  'under_review',
  'approved',
  'rejected',
  'attested',
] as const

export const PURCHASE_STATUSES = ['pending', 'paid', 'minting', 'completed', 'failed'] as const
export const AGENT_GRAPH_NAMES = ['report_review', 'distribution'] as const
export const AGENT_RUN_STATUSES = ['running', 'completed', 'failed', 'aborted'] as const
export const ACCOUNT_ROLES = ['investor', 'issuer', 'admin'] as const
export const KYC_STATUSES = ['unverified', 'pending', 'verified', 'rejected'] as const
export const DISTRIBUTION_STATUSES = [
  'pending',
  'funded',
  'distributing',
  'completed',
  'failed',
] as const
export const ATTESTATION_KINDS = ['verification', 'score', 'distribution'] as const
export const CONTENT_TYPES = ['application/pdf', 'image/jpeg', 'image/png'] as const
export const DECISIONS = ['approved', 'rejected'] as const
