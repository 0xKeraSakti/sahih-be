import { z } from 'zod'

import { DEFAULT_LIMIT, DEFAULT_PAGE, MAX_LIMIT } from './validate.js'

// Batas panjang field yang dipakai bersama beberapa controller.
export const MAX_ISSUER_ID_LENGTH = 64
export const MAX_BUSINESS_NAME_LENGTH = 128
export const MAX_CATEGORY_LENGTH = 48
export const MAX_REGION_LENGTH = 64
export const MAX_DESCRIPTION_LENGTH = 4_000
export const MAX_DISPLAY_NAME_LENGTH = 128
export const MAX_TOKEN_NAME_LENGTH = 64
export const MAX_TOKEN_SYMBOL_LENGTH = 16
export const MAX_SIWE_MESSAGE_LENGTH = 4_000
export const MAX_REPORT_NOTES_LENGTH = 2_000
export const MAX_ATTACHMENTS_PER_SUBMISSION = 20

export const MoneyString = z
  .string()
  .regex(/^\d+$/, 'Nominal harus bilangan bulat rupiah tanpa titik atau desimal.')

export const MoneyInput = z.union([MoneyString, z.number().int().nonnegative()])

export const EvmAddressInput = z
  .string()
  .regex(/^0x[a-fA-F0-9]{40}$/, 'Alamat EVM tidak valid.')
  .transform((value) => value.toLowerCase())

export const PeriodCodeInput = z
  .string()
  .regex(/^\d{4}-W\d{2}$/, 'Format periode harus YYYY-Www zero-padded, contoh 2026-W05.')

export const PaginationQuery = z.object({
  page: z.coerce.number().int().positive().default(DEFAULT_PAGE),
  limit: z.coerce.number().int().positive().max(MAX_LIMIT).default(DEFAULT_LIMIT),
})

export const DateRangeQuery = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
})

export function toBigIntMoney(value: string | number): bigint {
  return BigInt(value)
}
