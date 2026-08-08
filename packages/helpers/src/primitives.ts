import { z } from 'zod'

export const BASIS_POINTS_DENOMINATOR = 10_000n
export const PERCENT_DENOMINATOR = 100n
export const VOLATILITY_MIN = 0n
export const VOLATILITY_MAX = 100n
export const SCORE_MIN = 0n
export const SCORE_MAX = 100n
export const SECONDS_PER_DAY = 86_400

export const BASIS_POINTS_MIN = 1
export const BASIS_POINTS_MAX = 10_000
export const PERCENT_MIN = 0
export const PERCENT_MAX = 100

const TWO = 2n

const SIGNED_DIGITS_ONLY = /^-?\d+$/
const EVM_ADDRESS_PATTERN = /^0x[a-fA-F0-9]{40}$/

function toBigInt(input: unknown): unknown {
  if (typeof input === 'bigint') return input
  if (typeof input === 'number') return Number.isInteger(input) ? BigInt(input) : input
  if (typeof input === 'string' && SIGNED_DIGITS_ONLY.test(input.trim())) {
    return BigInt(input.trim())
  }
  return input
}

export const Money = z.preprocess(toBigInt, z.bigint().nonnegative())
export const SignedMoney = z.preprocess(toBigInt, z.bigint())
export const BasisPoints = z.number().int().min(BASIS_POINTS_MIN).max(BASIS_POINTS_MAX)
export const Percent = z.number().int().min(PERCENT_MIN).max(PERCENT_MAX)
export const EvmAddress = z
  .string()
  .regex(EVM_ADDRESS_PATTERN)
  .transform((value) => value.toLowerCase() as `0x${string}`)
export const PeriodCode = z.string().regex(/^\d{4}-W\d{2}$/)

export function clampBigInt(value: bigint, lower: bigint, upper: bigint): bigint {
  if (value < lower) return lower
  if (value > upper) return upper
  return value
}

export function absBigInt(value: bigint): bigint {
  return value < 0n ? -value : value
}

export function sumBigInt(values: readonly bigint[]): bigint {
  return values.reduce((total, value) => total + value, 0n)
}

export function integerSqrt(value: bigint): bigint {
  if (value < 0n) throw new RangeError('integerSqrt requires a non-negative value')
  if (value < TWO) return value
  let guess = value
  let next = (guess + 1n) / TWO
  while (next < guess) {
    guess = next
    next = (guess + value / guess) / TWO
  }
  return guess
}

export function serializeBigInt(value: unknown): unknown {
  if (typeof value === 'bigint') return value.toString()
  if (value instanceof Date) return value.toISOString()
  if (Array.isArray(value)) return value.map(serializeBigInt)
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, entry]) => [
        key,
        serializeBigInt(entry),
      ]),
    )
  }
  return value
}
