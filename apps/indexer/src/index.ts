import { ponder } from 'ponder:registry'
import {
  attestationEvent,
  distributedEvent,
  holderBalance,
  issuerToken,
  purchaseEvent,
  transferEvent,
} from 'ponder:schema'

const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000'

ponder.on('Factory:IssuerTokenCreated', async ({ event, context }) => {
  await context.db
    .insert(issuerToken)
    .values({
      contractAddress: event.args.contractAddress,
      issuerId: event.args.issuerId,
      deployedAt: event.args.timestamp,
      blockNumber: event.block.number,
      txHash: event.transaction.hash,
    })
    .onConflictDoNothing()
})

ponder.on('IssuerToken:Transfer', async ({ event, context }) => {
  await context.db.insert(transferEvent).values({
    id: event.id,
    contractAddress: event.log.address,
    fromAddress: event.args.from,
    toAddress: event.args.to,
    value: event.args.value,
    blockNumber: event.block.number,
    logIndex: event.log.logIndex,
    txHash: event.transaction.hash,
    blockTimestamp: event.block.timestamp,
  })

  if (event.args.from !== ZERO_ADDRESS) {
    await context.db
      .insert(holderBalance)
      .values({
        contractAddress: event.log.address,
        holderAddress: event.args.from,
        balance: -event.args.value,
        lastBlock: event.block.number,
      })
      .onConflictDoUpdate((row) => ({
        balance: row.balance - event.args.value,
        lastBlock: event.block.number,
      }))
  }

  if (event.args.to !== ZERO_ADDRESS) {
    await context.db
      .insert(holderBalance)
      .values({
        contractAddress: event.log.address,
        holderAddress: event.args.to,
        balance: event.args.value,
        lastBlock: event.block.number,
      })
      .onConflictDoUpdate((row) => ({
        balance: row.balance + event.args.value,
        lastBlock: event.block.number,
      }))
  }
})

ponder.on('IssuerToken:Purchase', async ({ event, context }) => {
  await context.db.insert(purchaseEvent).values({
    id: event.id,
    contractAddress: event.log.address,
    investorAddress: event.args.investor,
    amount: event.args.amount,
    paymentSource: event.args.paymentSource,
    blockNumber: event.block.number,
    logIndex: event.log.logIndex,
    txHash: event.transaction.hash,
    blockTimestamp: event.block.timestamp,
  })
})

ponder.on('Distribution:Distributed', async ({ event, context }) => {
  await context.db.insert(distributedEvent).values({
    id: event.id,
    contractAddress: event.args.issuerContract,
    period: event.args.period,
    totalAmount: event.args.totalAmount,
    batchIndex: event.args.batchIndex,
    blockNumber: event.block.number,
    logIndex: event.log.logIndex,
    txHash: event.transaction.hash,
    blockTimestamp: event.block.timestamp,
  })
})

ponder.on('Attester:VerificationAttested', async ({ event, context }) => {
  await context.db.insert(attestationEvent).values({
    id: event.id,
    kind: 'verification',
    contractAddress: event.log.address,
    issuerId: event.args.issuerId,
    period: event.args.period,
    attestationUid: event.args.attestationUID,
    blockNumber: event.block.number,
    logIndex: event.log.logIndex,
    txHash: event.transaction.hash,
    blockTimestamp: event.block.timestamp,
  })
})

ponder.on('Attester:ScoreAttested', async ({ event, context }) => {
  await context.db.insert(attestationEvent).values({
    id: event.id,
    kind: 'score',
    contractAddress: event.log.address,
    issuerId: event.args.issuerId,
    period: event.args.period,
    attestationUid: event.args.attestationUID,
    blockNumber: event.block.number,
    logIndex: event.log.logIndex,
    txHash: event.transaction.hash,
    blockTimestamp: event.block.timestamp,
  })
})

ponder.on('Attester:DistributionAttested', async ({ event, context }) => {
  await context.db.insert(attestationEvent).values({
    id: event.id,
    kind: 'distribution',
    contractAddress: event.log.address,
    issuerId: event.args.issuerId,
    period: event.args.period,
    attestationUid: event.args.attestationUID,
    blockNumber: event.block.number,
    logIndex: event.log.logIndex,
    txHash: event.transaction.hash,
    blockTimestamp: event.block.timestamp,
  })
})
