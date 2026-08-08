import { Queue } from 'bullmq'
import { Redis } from 'ioredis'

import { apiConfig } from './config.js'

export const QUEUE_AGENT = 'agent'
export const JOB_REVIEW_REPORT = 'review-report'
export const JOB_RUN_DISTRIBUTION = 'run-distribution'
export const JOB_PURCHASE_MINT = 'purchase-mint'
export const JOB_DEPLOY_ISSUER_TOKEN = 'deploy-issuer-token'
export const JOB_SET_PURCHASE_PAUSED = 'set-purchase-paused'

let connection: Redis | null = null
let queue: Queue | null = null

function agentQueue(): Queue {
  if (queue === null) {
    connection = new Redis(apiConfig().redisUrl, { maxRetriesPerRequest: null })
    queue = new Queue(QUEUE_AGENT, { connection })
  }
  return queue
}

export async function enqueueReportReview(reportId: bigint): Promise<string | undefined> {
  const job = await agentQueue().add(
    JOB_REVIEW_REPORT,
    { reportId: reportId.toString() },
    { jobId: `review.${reportId.toString()}` },
  )
  return job.id
}

export async function enqueueDistribution(
  issuerId: string,
  periodCode: string,
): Promise<string | undefined> {
  const job = await agentQueue().add(
    JOB_RUN_DISTRIBUTION,
    { issuerId, periodCode },
    { jobId: `distribute.${issuerId}.${periodCode}` },
  )
  return job.id
}

export async function enqueuePurchaseMint(purchaseId: bigint): Promise<string | undefined> {
  const job = await agentQueue().add(
    JOB_PURCHASE_MINT,
    { purchaseId: purchaseId.toString() },
    { jobId: `mint.${purchaseId.toString()}` },
  )
  return job.id
}

export async function enqueueIssuerDeploy(
  issuerId: string,
  tokenName: string,
  tokenSymbol: string,
): Promise<string | undefined> {
  const job = await agentQueue().add(
    JOB_DEPLOY_ISSUER_TOKEN,
    { issuerId, tokenName, tokenSymbol },
    { jobId: `deploy.${issuerId}` },
  )
  return job.id
}

export async function enqueuePurchasePause(
  issuerId: string,
  paused: boolean,
): Promise<string | undefined> {
  const job = await agentQueue().add(JOB_SET_PURCHASE_PAUSED, { issuerId, paused })
  return job.id
}

export async function closeQueue(): Promise<void> {
  if (queue !== null) await queue.close()
  if (connection !== null) await connection.quit()
  queue = null
  connection = null
}
