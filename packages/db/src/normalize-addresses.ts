// Repairs address casing across the app tables, and merges the duplicate accounts that
// inconsistent casing produces.
//
//   pnpm db:normalize-addresses
//
// Why this is needed: `accounts.wallet_address` has a plain unique index on the raw string, so
// `0xAbC…` and `0xabc…` are two different accounts for the same wallet. SIWE login lowercases
// before it looks the account up (apps/api/src/services/auth.ts), as does every address the API
// parses (EvmAddressInput), and everything the indexer writes is lowercase too. A row inserted
// with a checksummed address is therefore invisible to login — the user silently gets a second,
// freshly created `investor` account and loses whatever role the original row carried.
//
// The script keeps the lowest id per wallet (the seeded row, which holds the intended role),
// repoints every foreign key at it, drops the duplicates, then lowercases every address column.
// Idempotent: a second run reports zero merges.
import { sql, type SQL } from 'drizzle-orm'

import { closeDb, getDb } from './client.js'

const JSON_INDENT = 2

/** from_id → keep_id for every account that is a duplicate of a lower-cased sibling. */
const MERGE_MAP = sql`
  select a.id as from_id, k.keep_id
  from accounts a
  join (
    select lower(wallet_address) as wallet_key, min(id) as keep_id
    from accounts group by lower(wallet_address)
  ) k on k.wallet_key = lower(a.wallet_address)
  where a.id <> k.keep_id
`

const ACCOUNT_REFERENCES = [
  ['holdings', 'account_id'],
  ['issuers', 'account_id'],
  ['investor_profiles', 'account_id'],
  ['purchases', 'account_id'],
  ['sessions', 'account_id'],
  ['distribution_payouts', 'account_id'],
  ['agent_decisions', 'reviewed_by'],
] as const

const ADDRESS_COLUMNS = [
  ['issuers', 'issuer_wallet'],
  ['purchases', 'holder_address'],
  ['holdings', 'holder_address'],
  ['distribution_payouts', 'holder_address'],
] as const

interface CountRow {
  count: string
}

async function main(): Promise<void> {
  const database = getDb()

  const result = await database.transaction(async (tx) => {
    async function scalar(query: SQL): Promise<number> {
      const rows = (await tx.execute(query)) as unknown as CountRow[]
      return Number(rows[0]?.count ?? 0)
    }

    const duplicateWallets = await scalar(sql`
      select count(*)::text as count from (
        select 1 from accounts group by lower(wallet_address) having count(*) > 1
      ) as dupes
    `)

    // holdings and investor_profiles are keyed by account, so a straight repoint can collide with
    // a row the surviving account already has. Drop the loser's row in that case — the survivor's
    // is the one the rest of the app already references.
    await tx.execute(sql`
      delete from holdings h using (${MERGE_MAP}) m
      where h.account_id = m.from_id
        and exists (
          select 1 from holdings k where k.account_id = m.keep_id and k.issuer_id = h.issuer_id
        )
    `)
    await tx.execute(sql`
      delete from investor_profiles p using (${MERGE_MAP}) m
      where p.account_id = m.from_id
        and exists (select 1 from investor_profiles k where k.account_id = m.keep_id)
    `)

    for (const [table, column] of ACCOUNT_REFERENCES) {
      await tx.execute(sql`
        update ${sql.identifier(table)} t
        set ${sql.identifier(column)} = m.keep_id
        from (${MERGE_MAP}) m
        where t.${sql.identifier(column)} = m.from_id
      `)
    }

    const accountsMerged = await scalar(sql`
      with deleted as (
        delete from accounts a using (${MERGE_MAP}) m where a.id = m.from_id returning 1
      )
      select count(*)::text as count from deleted
    `)

    const accountsLowercased = await scalar(sql`
      with updated as (
        update accounts set wallet_address = lower(wallet_address)
        where wallet_address <> lower(wallet_address) returning 1
      )
      select count(*)::text as count from updated
    `)

    for (const [table, column] of ADDRESS_COLUMNS) {
      await tx.execute(sql`
        update ${sql.identifier(table)}
        set ${sql.identifier(column)} = lower(${sql.identifier(column)})
        where ${sql.identifier(column)} <> lower(${sql.identifier(column)})
      `)
    }

    return { duplicateWallets, accountsMerged, accountsLowercased }
  })

  process.stdout.write(`${JSON.stringify(result, null, JSON_INDENT)}\n`)
}

try {
  await main()
} catch (cause) {
  process.stderr.write(`${cause instanceof Error ? cause.stack ?? cause.message : String(cause)}\n`)
  process.exitCode = 1
} finally {
  await closeDb()
}
