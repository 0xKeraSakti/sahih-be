import { closeDb } from '@sahih/db'
import { serializeBigInt } from '@sahih/helpers'

import { agentConfig } from './config.js'
import { runDistribution, runReportReview } from './run.js'

const USAGE = [
  'Usage:',
  '  tsx src/cli.ts review <reportId>',
  '  tsx src/cli.ts distribute <issuerId> <periodCode>',
].join('\n')

// process.argv[0] adalah runtime dan argv[1] adalah path skrip.
const ARGV_OFFSET = 2
const JSON_INDENT = 2

// Both summaries carry bigint fields (block numbers, amounts), which JSON.stringify throws on.
function writeSummary(summary: unknown, dryRun: boolean): void {
  const payload = serializeBigInt({ ...(summary as object), dryRun })
  process.stdout.write(`${JSON.stringify(payload, null, JSON_INDENT)}\n`)
}

async function main(): Promise<void> {
  const [command, first, second] = process.argv.slice(ARGV_OFFSET)
  const config = agentConfig()

  if (command === 'review' && first !== undefined) {
    const summary = await runReportReview(BigInt(first))
    writeSummary(summary, config.dryRun)
    return
  }

  if (command === 'distribute' && first !== undefined && second !== undefined) {
    const summary = await runDistribution(first, second)
    writeSummary(summary, config.dryRun)
    return
  }

  process.stderr.write(`${USAGE}\n`)
  process.exitCode = 1
}

try {
  await main()
} catch (cause) {
  const message = cause instanceof Error ? cause.stack ?? cause.message : String(cause)
  process.stderr.write(`${message}\n`)
  process.exitCode = 1
} finally {
  await closeDb()
}
