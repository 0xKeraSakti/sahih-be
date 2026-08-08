import { Worker } from 'bullmq'

import { runDistribution, runReportReview } from '@sahih/agent'
import { closeDb } from '@sahih/db'

import {
  JOB_DEPLOY_ISSUER_TOKEN,
  JOB_PURCHASE_MINT,
  JOB_RECONCILE,
  JOB_REVIEW_REPORT,
  JOB_RUN_DISTRIBUTION,
  JOB_SET_PURCHASE_PAUSED,
  JOB_SYNC_ONCHAIN,
  JOB_WEEKLY_DISTRIBUTION,
  JOB_WEEKLY_VERIFICATION,
  QUEUE_AGENT,
  QUEUE_SCHEDULE,
  QUEUE_SYNC,
  workerConfig,
} from './config.js'
import { deployIssuerToken, setPurchasePaused } from './jobs/issuer-ops.js'
import { mintPurchase } from './jobs/purchase-mint.js'
import { reconcileTransactions } from './jobs/reconcile.js'
import { syncOnchainData } from './jobs/sync-onchain.js'
import { enqueueWeeklyDistribution, enqueueWeeklyVerification } from './jobs/weekly.js'
import { closeQueues, redisConnection, scheduleQueue, syncQueue } from './queues.js'

// JANGAN dinaikkan. Graph agent memanggil H9 submitTransaction secara inline, dan seluruh
// transaksi berasal dari satu address operator dengan nonce yang harus berurutan
// (BE-BC.md 10.7). Konkurensi 1 di queue ini adalah satu-satunya yang menjaga itu.
const AGENT_CONCURRENCY = 1
const SYNC_CONCURRENCY = 1
const SCHEDULE_CONCURRENCY = 1

function log(message: string, payload: unknown = {}): void {
  process.stdout.write(`${JSON.stringify({ at: new Date().toISOString(), message, ...(payload as object) })}\n`)
}

function agentWorker(): Worker {
  return new Worker(
    QUEUE_AGENT,
    async (job) => {
      if (job.name === JOB_REVIEW_REPORT) {
        const data = job.data as { reportId: string }
        return runReportReview(BigInt(data.reportId))
      }
      if (job.name === JOB_RUN_DISTRIBUTION) {
        const data = job.data as { issuerId: string; periodCode: string }
        return runDistribution(data.issuerId, data.periodCode)
      }
      if (job.name === JOB_PURCHASE_MINT) {
        const data = job.data as { purchaseId: string }
        return mintPurchase(BigInt(data.purchaseId))
      }
      if (job.name === JOB_DEPLOY_ISSUER_TOKEN) {
        const data = job.data as { issuerId: string; tokenName: string; tokenSymbol: string }
        return deployIssuerToken(data.issuerId, data.tokenName, data.tokenSymbol)
      }
      if (job.name === JOB_SET_PURCHASE_PAUSED) {
        const data = job.data as { issuerId: string; paused: boolean }
        return setPurchasePaused(data.issuerId, data.paused)
      }
      throw new Error(`unknown_agent_job:${job.name}`)
    },
    { connection: redisConnection(), concurrency: AGENT_CONCURRENCY },
  )
}

function syncWorker(): Worker {
  return new Worker(
    QUEUE_SYNC,
    async (job) => {
      if (job.name === JOB_SYNC_ONCHAIN) return syncOnchainData()
      if (job.name === JOB_RECONCILE) return reconcileTransactions()
      throw new Error(`unknown_sync_job:${job.name}`)
    },
    { connection: redisConnection(), concurrency: SYNC_CONCURRENCY },
  )
}

function scheduleWorker(): Worker {
  return new Worker(
    QUEUE_SCHEDULE,
    async (job) => {
      if (job.name === JOB_WEEKLY_VERIFICATION) return enqueueWeeklyVerification()
      if (job.name === JOB_WEEKLY_DISTRIBUTION) return enqueueWeeklyDistribution()
      throw new Error(`unknown_schedule_job:${job.name}`)
    },
    { connection: redisConnection(), concurrency: SCHEDULE_CONCURRENCY },
  )
}

async function registerRepeatables(): Promise<void> {
  const config = workerConfig()

  await syncQueue().add(
    JOB_SYNC_ONCHAIN,
    {},
    { repeat: { every: config.syncIntervalMs }, jobId: JOB_SYNC_ONCHAIN },
  )
  await syncQueue().add(
    JOB_RECONCILE,
    {},
    { repeat: { every: config.reconcileIntervalMs }, jobId: JOB_RECONCILE },
  )
  await scheduleQueue().add(
    JOB_WEEKLY_VERIFICATION,
    {},
    { repeat: { pattern: config.weeklyVerificationCron }, jobId: JOB_WEEKLY_VERIFICATION },
  )
  await scheduleQueue().add(
    JOB_WEEKLY_DISTRIBUTION,
    {},
    { repeat: { pattern: config.weeklyDistributionCron }, jobId: JOB_WEEKLY_DISTRIBUTION },
  )
}

const workers = [agentWorker(), syncWorker(), scheduleWorker()]

for (const worker of workers) {
  worker.on('completed', (job, result: unknown) => {
    log('job_completed', { queue: worker.name, job: job.name, result })
  })
  worker.on('failed', (job, error) => {
    log('job_failed', { queue: worker.name, job: job?.name, error: error.message })
  })
}

await registerRepeatables()
log('worker_started', { queues: [QUEUE_AGENT, QUEUE_SYNC, QUEUE_SCHEDULE] })

async function shutdown(): Promise<void> {
  log('worker_stopping')
  await Promise.all(workers.map((worker) => worker.close()))
  await closeQueues()
  await closeDb()
}

process.on('SIGINT', () => {
  void shutdown()
})
process.on('SIGTERM', () => {
  void shutdown()
})
