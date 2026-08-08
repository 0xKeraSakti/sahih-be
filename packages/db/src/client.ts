import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'

import * as schema from './schema/index.js'

const DEFAULT_MAX_CONNECTIONS = 10

export type Database = PostgresJsDatabase<typeof schema>

let connection: postgres.Sql | null = null
let instance: Database | null = null

function databaseUrl(): string {
  const url = process.env.DATABASE_URL
  if (!url) throw new Error('DATABASE_URL is required')
  return url
}

export function getDb(): Database {
  if (instance === null) {
    connection = postgres(databaseUrl(), { max: DEFAULT_MAX_CONNECTIONS })
    instance = drizzle(connection, { schema })
  }
  return instance
}

export async function closeDb(): Promise<void> {
  if (connection !== null) {
    await connection.end({ timeout: 5 })
    connection = null
    instance = null
  }
}

export { schema }
