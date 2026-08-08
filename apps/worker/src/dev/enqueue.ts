// Dev-only CLI: push a single job onto one of the worker queues and wait for its result.
//
//   pnpm worker:enqueue agent deploy-issuer-token '{"issuerId":"UMKM-001","tokenName":"Warung","tokenSymbol":"WBS"}'
//
// Nothing in the running services depends on this file; it exists so the chain path can be
// exercised without going through the SIWE-authenticated API endpoints.
import { QueueEvents, type Queue } from 'bullmq'

import { QUEUE_AGENT, QUEUE_SCHEDULE, QUEUE_SYNC } from '../config.js'
import { agentQueue, closeQueues, redisConnection, scheduleQueue, syncQueue } from '../queues.js'

const WAIT_TIMEOUT_MS = 120_000
const JSON_INDENT = 2
const ARGV_OFFSET = 2
const SINGLE_ATTEMPT = 1

const QUEUES: Record<string, (() => Queue) | undefined> = {
  [QUEUE_AGENT]: agentQueue,
  [QUEUE_SYNC]: syncQueue,
  [QUEUE_SCHEDULE]: scheduleQueue,
}

async function main(): Promise<void> {
  const [queueName, jobName, rawPayload = '{}'] = process.argv.slice(ARGV_OFFSET)

  if (queueName === undefined || jobName === undefined) {
    throw new Error(`usage: enqueue <${Object.keys(QUEUES).join('|')}> <job-name> [json-payload]`)
  }

  const resolveQueue = QUEUES[queueName]
  if (resolveQueue === undefined) throw new Error(`unknown_queue:${queueName}`)

  const payload: unknown = JSON.parse(rawPayload)
  const queue = resolveQueue()

  // QueueEvents needs a blocking connection of its own, and it does not own — so does not
  // close — a connection handed to it. Keep the handle so the process can actually exit.
  const eventsConnection = redisConnection().duplicate()
  const events = new QueueEvents(queueName, { connection: eventsConnection })

  const job = await queue.add(jobName, payload, { attempts: SINGLE_ATTEMPT })
  process.stdout.write(`enqueued ${queueName}/${jobName} id=${job.id ?? '?'}\n`)

  try {
    const result: unknown = await job.waitUntilFinished(events, WAIT_TIMEOUT_MS)
    process.stdout.write(`${JSON.stringify(result, null, JSON_INDENT)}\n`)
  } finally {
    await events.close()
    eventsConnection.disconnect()
  }
}

try {
  await main()
} catch (cause) {
  process.stderr.write(`${cause instanceof Error ? cause.message : String(cause)}\n`)
  process.exitCode = 1
} finally {
  await closeQueues()
}
