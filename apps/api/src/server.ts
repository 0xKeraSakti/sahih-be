import { serve } from '@hono/node-server'

import { closeDb } from '@sahih/db'

import { createApp } from './app.js'
import { apiConfig } from './config.js'
import { closeQueue } from './queue.js'
import { purgeExpired } from './services/index.js'

const PURGE_INTERVAL_MS = 3_600_000

const config = apiConfig()
const app = createApp()
const server = serve({ fetch: app.fetch, port: config.port })

const purgeTimer = setInterval(() => {
  void purgeExpired()
}, PURGE_INTERVAL_MS)

process.stdout.write(`${JSON.stringify({ message: 'api_started', port: config.port })}\n`)

async function shutdown(): Promise<void> {
  clearInterval(purgeTimer)
  server.close()
  await closeQueue()
  await closeDb()
}

process.on('SIGINT', () => {
  void shutdown()
})
process.on('SIGTERM', () => {
  void shutdown()
})

export { app }
