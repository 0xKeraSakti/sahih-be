import { z } from 'zod'

const DEFAULT_SYNC_INTERVAL_MS = 60_000
const DEFAULT_RECONCILE_INTERVAL_MS = 3_600_000
const DEFAULT_SYNC_BATCH_BLOCKS = 50_000

const WorkerEnv = z.object({
  REDIS_URL: z.string().url(),
  PONDER_READY_URL: z.string().url().default('http://localhost:42069/ready'),
  SYNC_INTERVAL_MS: z.coerce.number().int().positive().default(DEFAULT_SYNC_INTERVAL_MS),
  RECONCILE_INTERVAL_MS: z.coerce.number().int().positive().default(DEFAULT_RECONCILE_INTERVAL_MS),
  WEEKLY_VERIFICATION_CRON: z.string().default('0 2 * * 1'),
  WEEKLY_DISTRIBUTION_CRON: z.string().default('0 4 * * 1'),
  SYNC_BATCH_BLOCKS: z.coerce.number().int().positive().default(DEFAULT_SYNC_BATCH_BLOCKS),
})

export interface WorkerConfig {
  redisUrl: string
  ponderReadyUrl: string
  syncIntervalMs: number
  reconcileIntervalMs: number
  weeklyVerificationCron: string
  weeklyDistributionCron: string
  syncBatchBlocks: number
}

let cached: WorkerConfig | null = null

export function workerConfig(): WorkerConfig {
  if (cached !== null) return cached
  const parsed = WorkerEnv.parse(process.env)
  cached = {
    redisUrl: parsed.REDIS_URL,
    ponderReadyUrl: parsed.PONDER_READY_URL,
    syncIntervalMs: parsed.SYNC_INTERVAL_MS,
    reconcileIntervalMs: parsed.RECONCILE_INTERVAL_MS,
    weeklyVerificationCron: parsed.WEEKLY_VERIFICATION_CRON,
    weeklyDistributionCron: parsed.WEEKLY_DISTRIBUTION_CRON,
    syncBatchBlocks: parsed.SYNC_BATCH_BLOCKS,
  }
  return cached
}

export const QUEUE_AGENT = 'agent'
export const QUEUE_SYNC = 'sync'
export const QUEUE_SCHEDULE = 'schedule'

export const JOB_REVIEW_REPORT = 'review-report'
export const JOB_RUN_DISTRIBUTION = 'run-distribution'
export const JOB_PURCHASE_MINT = 'purchase-mint'
export const JOB_DEPLOY_ISSUER_TOKEN = 'deploy-issuer-token'
export const JOB_SET_PURCHASE_PAUSED = 'set-purchase-paused'
export const JOB_SYNC_ONCHAIN = 'sync-onchain'
export const JOB_RECONCILE = 'reconcile'
export const JOB_WEEKLY_VERIFICATION = 'weekly-verification'
export const JOB_WEEKLY_DISTRIBUTION = 'weekly-distribution'

export interface ReviewReportJob { reportId: string }
export interface RunDistributionJob { issuerId: string; periodCode: string }
export interface PurchaseMintJob { purchaseId: string }
export interface DeployIssuerTokenJob { issuerId: string; tokenName: string; tokenSymbol: string }
export interface SetPurchasePausedJob { issuerId: string; paused: boolean }
export type AgentJobData =
  | ReviewReportJob
  | RunDistributionJob
  | PurchaseMintJob
  | DeployIssuerTokenJob
  | SetPurchasePausedJob
