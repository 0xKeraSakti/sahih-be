import { Queue } from 'bullmq'
import { Redis } from 'ioredis'

import { QUEUE_AGENT, QUEUE_SCHEDULE, QUEUE_SYNC, workerConfig } from './config.js'

const KEEP_COMPLETED = 100
const KEEP_FAILED = 500
const BACKOFF_DELAY_MS = 30_000
const MAX_ATTEMPTS = 3

let connection: Redis | null = null

export function redisConnection(): Redis {
  connection ??= new Redis(workerConfig().redisUrl, { maxRetriesPerRequest: null })
  return connection
}

export const defaultJobOptions = {
  removeOnComplete: KEEP_COMPLETED,
  removeOnFail: KEEP_FAILED,
  attempts: MAX_ATTEMPTS,
  backoff: { type: 'exponential' as const, delay: BACKOFF_DELAY_MS },
}

const queues = new Map<string, Queue>()

function getQueue(name: string): Queue {
  let queue = queues.get(name)
  if (queue === undefined) {
    queue = new Queue(name, { connection: redisConnection(), defaultJobOptions })
    queues.set(name, queue)
  }
  return queue
}

export function agentQueue(): Queue {
  return getQueue(QUEUE_AGENT)
}

export function syncQueue(): Queue {
  return getQueue(QUEUE_SYNC)
}

export function scheduleQueue(): Queue {
  return getQueue(QUEUE_SCHEDULE)
}

export async function closeQueues(): Promise<void> {
  await Promise.all([...queues.values()].map((queue) => queue.close()))
  queues.clear()
  if (connection !== null) {
    await connection.quit()
    connection = null
  }
}
