import { z } from 'zod'

const DEFAULT_API_PORT = 3000
const MIN_SESSION_SECRET_LENGTH = 32
const DEFAULT_SESSION_TTL_SECONDS = 86_400
const DEFAULT_NONCE_TTL_SECONDS = 600
const DEFAULT_CHAIN_ID = 84_532
const DEFAULT_MAX_UPLOAD_BYTES = 10_485_760
const DEFAULT_MAX_ATTACHMENTS_PER_REPORT = 5
const DEFAULT_RATE_LIMIT_WINDOW_MS = 60_000
const DEFAULT_RATE_LIMIT_MAX = 120
const MIN_WEBHOOK_SECRET_LENGTH = 32
const DEFAULT_WEBHOOK_TOLERANCE_SECONDS = 300

const ApiEnv = z.object({
  API_PORT: z.coerce.number().int().positive().default(DEFAULT_API_PORT),
  SESSION_SECRET: z.string().min(MIN_SESSION_SECRET_LENGTH),
  SESSION_TTL_SECONDS: z.coerce.number().int().positive().default(DEFAULT_SESSION_TTL_SECONDS),
  SIWE_DOMAIN: z.string().min(1),
  SIWE_URI: z.string().url(),
  SIWE_STATEMENT: z.string().min(1).default('Masuk ke Sahih dengan wallet kamu.'),
  NONCE_TTL_SECONDS: z.coerce.number().int().positive().default(DEFAULT_NONCE_TTL_SECONDS),
  CHAIN_ID: z.coerce.number().int().positive().default(DEFAULT_CHAIN_ID),
  UPLOAD_DIR: z.string().min(1).default('./storage/uploads'),
  MAX_UPLOAD_BYTES: z.coerce.number().int().positive().default(DEFAULT_MAX_UPLOAD_BYTES),
  MAX_ATTACHMENTS_PER_REPORT: z.coerce
    .number()
    .int()
    .positive()
    .default(DEFAULT_MAX_ATTACHMENTS_PER_REPORT),
  REDIS_URL: z.string().url(),
  CORS_ORIGINS: z.string().default('http://localhost:5173'),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(DEFAULT_RATE_LIMIT_WINDOW_MS),
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(DEFAULT_RATE_LIMIT_MAX),
  PAYMENT_WEBHOOK_SECRET: z.string().min(MIN_WEBHOOK_SECRET_LENGTH),
  PAYMENT_WEBHOOK_TOLERANCE_SECONDS: z.coerce
    .number()
    .int()
    .positive()
    .default(DEFAULT_WEBHOOK_TOLERANCE_SECONDS),
  COOKIE_SECURE: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
})

export interface ApiConfig {
  port: number
  sessionSecret: string
  sessionTtlSeconds: number
  siweDomain: string
  siweUri: string
  siweStatement: string
  nonceTtlSeconds: number
  chainId: number
  uploadDir: string
  maxUploadBytes: number
  maxAttachmentsPerReport: number
  redisUrl: string
  corsOrigins: string[]
  rateLimitWindowMs: number
  rateLimitMax: number
  cookieSecure: boolean
  paymentWebhookSecret: string
  paymentWebhookToleranceSeconds: number
}

let cached: ApiConfig | null = null

export function apiConfig(): ApiConfig {
  if (cached !== null) return cached
  const parsed = ApiEnv.parse(process.env)
  cached = {
    port: parsed.API_PORT,
    sessionSecret: parsed.SESSION_SECRET,
    sessionTtlSeconds: parsed.SESSION_TTL_SECONDS,
    siweDomain: parsed.SIWE_DOMAIN,
    siweUri: parsed.SIWE_URI,
    siweStatement: parsed.SIWE_STATEMENT,
    nonceTtlSeconds: parsed.NONCE_TTL_SECONDS,
    chainId: parsed.CHAIN_ID,
    uploadDir: parsed.UPLOAD_DIR,
    maxUploadBytes: parsed.MAX_UPLOAD_BYTES,
    maxAttachmentsPerReport: parsed.MAX_ATTACHMENTS_PER_REPORT,
    redisUrl: parsed.REDIS_URL,
    corsOrigins: parsed.CORS_ORIGINS.split(',').map((entry) => entry.trim()),
    rateLimitWindowMs: parsed.RATE_LIMIT_WINDOW_MS,
    rateLimitMax: parsed.RATE_LIMIT_MAX,
    cookieSecure: parsed.COOKIE_SECURE,
    paymentWebhookSecret: parsed.PAYMENT_WEBHOOK_SECRET,
    paymentWebhookToleranceSeconds: parsed.PAYMENT_WEBHOOK_TOLERANCE_SECONDS,
  }
  return cached
}

export const SESSION_COOKIE_NAME = 'sahih_session'
