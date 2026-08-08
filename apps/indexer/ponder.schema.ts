import { index, onchainTable, primaryKey } from 'ponder'

export const issuerToken = onchainTable(
  'issuer_token',
  (t) => ({
    contractAddress: t.hex().primaryKey(),
    issuerId: t.text().notNull(),
    deployedAt: t.bigint().notNull(),
    blockNumber: t.bigint().notNull(),
    txHash: t.hex().notNull(),
  }),
  (table) => ({
    issuerIdIdx: index().on(table.issuerId),
  }),
)

export const holderBalance = onchainTable(
  'holder_balance',
  (t) => ({
    contractAddress: t.hex().notNull(),
    holderAddress: t.hex().notNull(),
    balance: t.bigint().notNull(),
    lastBlock: t.bigint().notNull(),
  }),
  (table) => ({
    pk: primaryKey({ columns: [table.contractAddress, table.holderAddress] }),
    contractIdx: index().on(table.contractAddress),
    holderIdx: index().on(table.holderAddress),
    lastBlockIdx: index().on(table.lastBlock),
  }),
)

export const transferEvent = onchainTable(
  'transfer_event',
  (t) => ({
    id: t.text().primaryKey(),
    contractAddress: t.hex().notNull(),
    fromAddress: t.hex().notNull(),
    toAddress: t.hex().notNull(),
    value: t.bigint().notNull(),
    blockNumber: t.bigint().notNull(),
    logIndex: t.integer().notNull(),
    txHash: t.hex().notNull(),
    blockTimestamp: t.bigint().notNull(),
  }),
  (table) => ({
    contractIdx: index().on(table.contractAddress, table.blockNumber),
    blockIdx: index().on(table.blockNumber),
  }),
)

export const purchaseEvent = onchainTable(
  'purchase_event',
  (t) => ({
    id: t.text().primaryKey(),
    contractAddress: t.hex().notNull(),
    investorAddress: t.hex().notNull(),
    amount: t.bigint().notNull(),
    paymentSource: t.text().notNull(),
    blockNumber: t.bigint().notNull(),
    logIndex: t.integer().notNull(),
    txHash: t.hex().notNull(),
    blockTimestamp: t.bigint().notNull(),
  }),
  (table) => ({
    contractIdx: index().on(table.contractAddress, table.blockNumber),
    investorIdx: index().on(table.investorAddress),
    paymentSourceIdx: index().on(table.paymentSource),
    blockIdx: index().on(table.blockNumber),
  }),
)

export const distributedEvent = onchainTable(
  'distributed_event',
  (t) => ({
    id: t.text().primaryKey(),
    contractAddress: t.hex().notNull(),
    period: t.text().notNull(),
    totalAmount: t.bigint().notNull(),
    batchIndex: t.bigint().notNull(),
    blockNumber: t.bigint().notNull(),
    logIndex: t.integer().notNull(),
    txHash: t.hex().notNull(),
    blockTimestamp: t.bigint().notNull(),
  }),
  (table) => ({
    contractPeriodIdx: index().on(table.contractAddress, table.period),
    blockIdx: index().on(table.blockNumber),
  }),
)

export const attestationEvent = onchainTable(
  'attestation_event',
  (t) => ({
    id: t.text().primaryKey(),
    kind: t.text().notNull(),
    contractAddress: t.hex().notNull(),
    issuerId: t.text().notNull(),
    period: t.text().notNull(),
    attestationUid: t.hex().notNull(),
    blockNumber: t.bigint().notNull(),
    logIndex: t.integer().notNull(),
    txHash: t.hex().notNull(),
    blockTimestamp: t.bigint().notNull(),
  }),
  (table) => ({
    lookupIdx: index().on(table.issuerId, table.period, table.kind),
    uidIdx: index().on(table.attestationUid),
    blockIdx: index().on(table.blockNumber),
  }),
)
