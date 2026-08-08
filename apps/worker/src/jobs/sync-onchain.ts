import { eq } from 'drizzle-orm'

import { publicClient } from '@sahih/chain'
import {
  accounts,
  fetchEventsForSync,
  fetchHolderBalances,
  getDb,
  holdings,
  indexedEvents,
  indexerCursors,
  issuers,
} from '@sahih/db'

import { workerConfig } from '../config.js'

export const SYNC_CURSOR_STREAM = 'app-sync'

const HTTP_STATUS_OK = 200

export interface SyncResult {
  ready: boolean
  fromBlock: string
  toBlock: string
  holdersUpserted: number
  eventsUpserted: number
  skippedUnknownIssuer: number
}

async function ponderIsReady(): Promise<boolean> {
  try {
    const response = await fetch(workerConfig().ponderReadyUrl)
    return response.status === HTTP_STATUS_OK
  } catch {
    return false
  }
}

async function finalizedBlockNumber(): Promise<bigint> {
  const block = await publicClient().getBlock({ blockTag: 'finalized' })
  return block.number
}

async function readCursor(): Promise<bigint> {
  const rows = await getDb()
    .select({ lastBlock: indexerCursors.lastBlock })
    .from(indexerCursors)
    .where(eq(indexerCursors.stream, SYNC_CURSOR_STREAM))
    .limit(1)
  return rows[0]?.lastBlock ?? 0n
}

async function writeCursor(lastBlock: bigint): Promise<void> {
  await getDb()
    .insert(indexerCursors)
    .values({ stream: SYNC_CURSOR_STREAM, lastBlock })
    .onConflictDoUpdate({
      target: indexerCursors.stream,
      set: { lastBlock, updatedAt: new Date() },
    })
}

async function issuerIdByContract(): Promise<Map<string, bigint>> {
  const rows = await getDb()
    .select({ id: issuers.id, contractAddress: issuers.contractAddress })
    .from(issuers)
  const map = new Map<string, bigint>()
  for (const row of rows) {
    if (row.contractAddress !== null) map.set(row.contractAddress.toLowerCase(), row.id)
  }
  return map
}

async function ensureAccountId(walletAddress: `0x${string}`): Promise<bigint> {
  const database = getDb()
  const [inserted] = await database
    .insert(accounts)
    .values({ walletAddress, role: 'investor' })
    .onConflictDoNothing({ target: accounts.walletAddress })
    .returning({ id: accounts.id })

  if (inserted !== undefined) return inserted.id

  const rows = await database
    .select({ id: accounts.id })
    .from(accounts)
    .where(eq(accounts.walletAddress, walletAddress))
    .limit(1)

  const existing = rows[0]
  if (existing === undefined) throw new Error(`account_upsert_failed:${walletAddress}`)
  return existing.id
}

export async function syncOnchainData(): Promise<SyncResult> {
  if (!(await ponderIsReady())) {
    return {
      ready: false,
      fromBlock: '0',
      toBlock: '0',
      holdersUpserted: 0,
      eventsUpserted: 0,
      skippedUnknownIssuer: 0,
    }
  }

  const config = workerConfig()
  const cursor = await readCursor()
  const finalized = await finalizedBlockNumber()
  const batchCeiling = cursor + BigInt(config.syncBatchBlocks)
  const target = finalized < batchCeiling ? finalized : batchCeiling

  if (target <= cursor) {
    return {
      ready: true,
      fromBlock: cursor.toString(),
      toBlock: cursor.toString(),
      holdersUpserted: 0,
      eventsUpserted: 0,
      skippedUnknownIssuer: 0,
    }
  }

  const database = getDb()
  const contractToIssuer = await issuerIdByContract()
  const balances = await fetchHolderBalances(target, cursor)
  const events = await fetchEventsForSync(target, cursor)

  let holdersUpserted = 0
  let skippedUnknownIssuer = 0

  for (const balance of balances) {
    const issuerRowId = contractToIssuer.get(balance.contractAddress)
    if (issuerRowId === undefined) {
      skippedUnknownIssuer += 1
      continue
    }

    const accountId = await ensureAccountId(balance.holderAddress)
    await database
      .insert(holdings)
      .values({
        accountId,
        issuerId: issuerRowId,
        holderAddress: balance.holderAddress,
        balance: balance.balance,
        lastSyncedBlock: balance.lastBlock,
      })
      .onConflictDoUpdate({
        target: [holdings.accountId, holdings.issuerId],
        set: {
          balance: balance.balance,
          lastSyncedBlock: balance.lastBlock,
        },
      })
    holdersUpserted += 1
  }

  let eventsUpserted = 0
  for (const event of events) {
    await database
      .insert(indexedEvents)
      .values({
        contractAddress: event.contractAddress,
        eventName: event.eventName,
        blockNumber: event.blockNumber,
        logIndex: event.logIndex,
        txHash: event.txHash,
        payload: event.payload,
        processedAt: new Date(),
      })
      .onConflictDoNothing({ target: [indexedEvents.txHash, indexedEvents.logIndex] })
    eventsUpserted += 1
  }

  await writeCursor(target)

  return {
    ready: true,
    fromBlock: cursor.toString(),
    toBlock: target.toString(),
    holdersUpserted,
    eventsUpserted,
    skippedUnknownIssuer,
  }
}
