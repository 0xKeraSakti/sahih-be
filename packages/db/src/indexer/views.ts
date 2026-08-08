import { sql } from 'drizzle-orm'

import { getDb } from '../client.js'

const DEFAULT_VIEWS_SCHEMA = 'indexer'

function viewsSchema(): string {
  return process.env.INDEXER_VIEWS_SCHEMA ?? DEFAULT_VIEWS_SCHEMA
}

export interface IndexerHolderBalance {
  contractAddress: `0x${string}`
  holderAddress: `0x${string}`
  balance: bigint
  lastBlock: bigint
}

export interface IndexerEventRow {
  eventName: string
  contractAddress: `0x${string}`
  blockNumber: bigint
  logIndex: number
  txHash: `0x${string}`
  payload: Record<string, unknown>
}

type RawCell = string | number | null | undefined
type RawRow = Record<string, RawCell>

function toBigInt(value: RawCell): bigint {
  if (value === null || value === undefined) return 0n
  return BigInt(value)
}

function toAddress(value: RawCell): `0x${string}` {
  return String(value).toLowerCase() as `0x${string}`
}

export async function fetchHolderBalances(
  maxBlock: bigint,
  minBlockExclusive: bigint,
): Promise<IndexerHolderBalance[]> {
  const schemaName = viewsSchema()
  const result = await getDb().execute(sql`
    select
      contract_address as contract_address,
      holder_address   as holder_address,
      balance::text    as balance,
      last_block::text as last_block
    from ${sql.identifier(schemaName)}.holder_balance
    where last_block::numeric <= ${maxBlock.toString()}::numeric
      and last_block::numeric >  ${minBlockExclusive.toString()}::numeric
  `)

  const rows = result as unknown as RawRow[]
  return rows.map((row) => ({
    contractAddress: toAddress(row.contract_address),
    holderAddress: toAddress(row.holder_address),
    balance: toBigInt(row.balance),
    lastBlock: toBigInt(row.last_block),
  }))
}

export async function fetchEventsForSync(
  maxBlock: bigint,
  minBlockExclusive: bigint,
): Promise<IndexerEventRow[]> {
  const schemaName = viewsSchema()
  const result = await getDb().execute(sql`
    select 'Purchase' as event_name, contract_address, block_number::text as block_number,
           log_index, tx_hash,
           json_build_object(
             'investorAddress', investor_address,
             'amount', amount::text,
             'paymentSource', payment_source,
             'blockTimestamp', block_timestamp::text
           ) as payload
    from ${sql.identifier(schemaName)}.purchase_event
    where block_number::numeric <= ${maxBlock.toString()}::numeric
      and block_number::numeric >  ${minBlockExclusive.toString()}::numeric

    union all

    select 'Distributed' as event_name, contract_address, block_number::text as block_number,
           log_index, tx_hash,
           json_build_object(
             'period', period,
             'totalAmount', total_amount::text,
             'batchIndex', batch_index::text,
             'blockTimestamp', block_timestamp::text
           ) as payload
    from ${sql.identifier(schemaName)}.distributed_event
    where block_number::numeric <= ${maxBlock.toString()}::numeric
      and block_number::numeric >  ${minBlockExclusive.toString()}::numeric

    union all

    select 'Attested' as event_name, contract_address,
           block_number::text as block_number, log_index, tx_hash,
           json_build_object(
             'kind', kind,
             'issuerId', issuer_id,
             'period', period,
             'attestationUid', attestation_uid,
             'blockTimestamp', block_timestamp::text
           ) as payload
    from ${sql.identifier(schemaName)}.attestation_event
    where block_number::numeric <= ${maxBlock.toString()}::numeric
      and block_number::numeric >  ${minBlockExclusive.toString()}::numeric

    order by block_number, log_index
  `)

  const rows = result as unknown as (RawRow & { payload: Record<string, unknown> })[]
  return rows.map((row) => ({
    eventName: String(row.event_name),
    contractAddress: toAddress(row.contract_address),
    blockNumber: toBigInt(row.block_number),
    logIndex: Number(row.log_index),
    txHash: String(row.tx_hash) as `0x${string}`,
    payload: row.payload,
  }))
}

export async function fetchIndexedIssuerTokens(): Promise<
  { contractAddress: `0x${string}`; issuerId: string; blockNumber: bigint }[]
> {
  const schemaName = viewsSchema()
  const result = await getDb().execute(sql`
    select contract_address, issuer_id, block_number::text as block_number
    from ${sql.identifier(schemaName)}.issuer_token
  `)

  const rows = result as unknown as RawRow[]
  return rows.map((row) => ({
    contractAddress: toAddress(row.contract_address),
    issuerId: String(row.issuer_id),
    blockNumber: toBigInt(row.block_number),
  }))
}
