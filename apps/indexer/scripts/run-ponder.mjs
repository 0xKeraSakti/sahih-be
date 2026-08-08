// Runs a Ponder command with --schema / --views-schema filled in from the environment.
// The npm scripts used to inline `$DATABASE_SCHEMA`, which only expands on a POSIX shell —
// on Windows npm runs scripts through cmd.exe and the literal string `$DATABASE_SCHEMA`
// reached Ponder as the schema name.
import { spawn } from 'node:child_process'

const schema = process.env.DATABASE_SCHEMA ?? 'ponder_dev'
const viewsSchema = process.env.INDEXER_VIEWS_SCHEMA ?? 'indexer'

const args = [...process.argv.slice(2), '--schema', schema, '--views-schema', viewsSchema]

const child = spawn('ponder', args, { stdio: 'inherit', shell: true })

child.on('exit', (code, signal) => {
  if (signal !== null) {
    process.kill(process.pid, signal)
    return
  }
  process.exit(code ?? 0)
})
