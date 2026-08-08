import { Annotation, StateGraph } from '@langchain/langgraph'
import { and, eq } from 'drizzle-orm'

import {
  fundDistribution,
  readHolderSnapshot,
  readIssuerTerms,
  readMaxHoldersPerDistribution,
} from '@sahih/chain'
import {
  distributionBatches,
  distributionPayouts,
  distributions,
  getDb,
  attestations,
} from '@sahih/db'
import {
  calculateDistributionPool,
  calculateHolderSplit,
  FORMULA_VERSION_DISTRIBUTION,
  MAX_HOLDERS_PER_DISTRIBUTION,
  planDistributionBatches,
  serializeBigInt,
  type BatchPlan,
  type HolderSplit,
  type Pool,
} from '@sahih/helpers'

import { persistArtifact } from '../artifact.js'
import { ToolCallLogger } from '../audit/index.js'
import { agentConfig } from '../config.js'
import { loadDistributionContext, type DistributionContext } from '../data/holders.js'
import { GateError } from '../gate/index.js'
import { gatedSubmit, type GatedSubmitResult } from '../tools/index.js'

const UNIX_DIVISOR = 1_000

export interface DistributionPlan {
  pool: Pool
  split: HolderSplit
  batchPlan: BatchPlan
  snapshotBlock: bigint
  circulatingSupply: bigint
  profitSharingRatio: number
}

const DistributionState = Annotation.Root({
  issuerIdString: Annotation<string>(),
  periodCode: Annotation<string>(),
  runId: Annotation<bigint>(),
  context: Annotation<DistributionContext | null>({
    reducer: (_current, update) => update,
    default: () => null,
  }),
  plan: Annotation<DistributionPlan | null>({
    reducer: (_current, update) => update,
    default: () => null,
  }),
  refHash: Annotation<`0x${string}` | null>({
    reducer: (_current, update) => update,
    default: () => null,
  }),
  artifactId: Annotation<bigint | null>({
    reducer: (_current, update) => update,
    default: () => null,
  }),
  distributionId: Annotation<bigint | null>({
    reducer: (_current, update) => update,
    default: () => null,
  }),
  submissions: Annotation<GatedSubmitResult[]>({
    reducer: (current, update) => [...current, ...update],
    default: () => [],
  }),
  gateRejections: Annotation<string[]>({
    reducer: (current, update) => [...current, ...update],
    default: () => [],
  }),
})

type DistributionStateType = typeof DistributionState.State

function requireContext(state: DistributionStateType): DistributionContext {
  if (state.context === null) throw new Error('distribution_context_not_loaded')
  return state.context
}

function requirePlan(state: DistributionStateType): DistributionPlan {
  if (state.plan === null) throw new Error('distribution_plan_missing')
  return state.plan
}

function nowUnix(): number {
  return Math.floor(Date.now() / UNIX_DIVISOR)
}

async function loadContextNode(
  state: DistributionStateType,
): Promise<Partial<DistributionStateType>> {
  const context = await loadDistributionContext(state.issuerIdString, state.periodCode)
  return { context }
}

async function pauseSalesNode(
  state: DistributionStateType,
): Promise<Partial<DistributionStateType>> {
  const context = requireContext(state)
  const logger = new ToolCallLogger(state.runId)
  const request = {
    method: 'setPurchasePaused' as const,
    issuerContract: context.issuer.contractAddress,
    paused: true,
  }
  const result = await gatedSubmit(request)
  await logger.logDeterministicStep(
    'submitTransaction:setPurchasePaused(true)',
    request,
    result,
    result.gateVerdict,
  )
  return { submissions: [result] }
}

async function computePlanNode(
  state: DistributionStateType,
): Promise<Partial<DistributionStateType>> {
  const context = requireContext(state)
  const logger = new ToolCallLogger(state.runId)

  const terms = await readIssuerTerms(context.issuer.contractAddress)
  const snapshot = await readHolderSnapshot(
    context.issuer.contractAddress,
    context.holders.map((entry) => entry.address),
  )

  const pool = calculateDistributionPool({
    omzetRiilPeriode: context.report.totalRevenue,
    profitSharingRatio: Number(terms.profitSharingRatio),
  })

  const split = calculateHolderSplit({
    totalAmount: pool.totalAmount,
    holders: snapshot.balances.map((entry) => ({
      address: entry.address,
      balance: entry.balance,
    })),
    circulatingSupply: snapshot.circulatingSupply,
    snapshotBlock: snapshot.blockNumber,
  })

  const maxPerBatchOnChain = await readMaxHoldersPerDistribution()
  const maxPerBatch = Math.min(Number(maxPerBatchOnChain), MAX_HOLDERS_PER_DISTRIBUTION)

  const batchPlan = planDistributionBatches({
    distributions: split.distributions.map((entry) => ({
      holderAddress: entry.holderAddress,
      amount: entry.amount,
    })),
    maxPerBatch,
  })

  const plan: DistributionPlan = {
    pool,
    split,
    batchPlan,
    snapshotBlock: snapshot.blockNumber,
    circulatingSupply: snapshot.circulatingSupply,
    profitSharingRatio: Number(terms.profitSharingRatio),
  }

  await logger.logDeterministicStep(
    'computeDistributionPlan',
    {
      omzetRiilPeriode: context.report.totalRevenue,
      profitSharingRatio: terms.profitSharingRatio,
      holderCount: context.holders.length,
    },
    {
      totalAmount: pool.totalAmount,
      batchCount: batchPlan.batchCount,
      snapshotBlock: snapshot.blockNumber,
    },
  )

  return { plan }
}

async function buildArtifactNode(
  state: DistributionStateType,
): Promise<Partial<DistributionStateType>> {
  const context = requireContext(state)
  const plan = requirePlan(state)

  const payload = {
    issuerId: context.issuer.issuerId,
    issuerContract: context.issuer.contractAddress,
    period: context.period.code,
    reportId: context.report.id,
    h3Input: {
      omzetRiilPeriode: context.report.totalRevenue,
      profitSharingRatio: plan.profitSharingRatio,
    },
    h3Output: plan.pool,
    h4Input: {
      totalAmount: plan.pool.totalAmount,
      circulatingSupply: plan.circulatingSupply,
      snapshotBlock: plan.snapshotBlock,
      holders: plan.split.distributions,
    },
    h4Output: plan.split,
    h6Output: plan.batchPlan,
    formulaVersion: FORMULA_VERSION_DISTRIBUTION,
    snapshotBlock: plan.snapshotBlock,
  }

  const artifact = await persistArtifact({
    kind: 'distribution',
    issuerId: context.issuer.id,
    periodId: context.period.id,
    payload,
    versions: FORMULA_VERSION_DISTRIBUTION,
    snapshotBlock: plan.snapshotBlock,
  })

  const database = getDb()
  const [row] = await database
    .insert(distributions)
    .values({
      issuerId: context.issuer.id,
      periodId: context.period.id,
      totalAmount: plan.pool.totalAmount,
      calculationRefHash: artifact.refHash,
      artifactId: artifact.artifactId,
      status: 'pending',
      snapshotBlock: plan.snapshotBlock,
    })
    .onConflictDoUpdate({
      target: [distributions.issuerId, distributions.periodId],
      set: {
        totalAmount: plan.pool.totalAmount,
        calculationRefHash: artifact.refHash,
        artifactId: artifact.artifactId,
        snapshotBlock: plan.snapshotBlock,
      },
    })
    .returning({ id: distributions.id })

  if (row === undefined) throw new Error('failed_to_upsert_distribution')

  return { refHash: artifact.refHash, artifactId: artifact.artifactId, distributionId: row.id }
}

async function fundContractNode(
  state: DistributionStateType,
): Promise<Partial<DistributionStateType>> {
  const plan = requirePlan(state)
  const logger = new ToolCallLogger(state.runId)
  const distributionId = state.distributionId

  if (agentConfig().dryRun) {
    await logger.logDeterministicStep(
      'fundDistribution',
      { requiredAmount: plan.pool.totalAmount },
      { dryRun: true, funded: false },
    )
    return {}
  }

  const funding = await fundDistribution(plan.pool.totalAmount)
  await logger.logDeterministicStep(
    'fundDistribution',
    { requiredAmount: plan.pool.totalAmount },
    funding ?? { alreadyFunded: true },
  )

  if (distributionId !== null) {
    await getDb()
      .update(distributions)
      .set({ status: 'funded' })
      .where(eq(distributions.id, distributionId))
  }

  return {}
}

type BatchOf<T> = T extends { batchPlan: { batches: readonly (infer U)[] } } ? U : never
type DistributionBatch = BatchOf<DistributionPlan>

async function persistBatchPayouts(
  batchRowId: bigint,
  batch: DistributionBatch,
  context: DistributionContext,
  plan: DistributionPlan,
): Promise<void> {
  const database = getDb()
  for (const payout of batch.distributions) {
    const holderAccount = context.holders.find((entry) => entry.address === payout.holderAddress)
    await database
      .insert(distributionPayouts)
      .values({
        batchId: batchRowId,
        accountId: holderAccount?.accountId ?? null,
        holderAddress: payout.holderAddress,
        amount: payout.amount,
        isRemainderApplied: plan.split.remainderApplied?.holderAddress === payout.holderAddress,
      })
      .onConflictDoNothing()
  }
}

async function recordBatchesNode(
  state: DistributionStateType,
): Promise<Partial<DistributionStateType>> {
  const context = requireContext(state)
  const plan = requirePlan(state)
  const refHash = state.refHash
  const distributionId = state.distributionId
  if (refHash === null || distributionId === null) throw new Error('artifact_not_persisted')

  const logger = new ToolCallLogger(state.runId)
  const database = getDb()
  const submissions: GatedSubmitResult[] = []
  const rejections: string[] = []
  const singleBatch = plan.batchPlan.batchCount === 1

  await database
    .update(distributions)
    .set({ status: 'distributing' })
    .where(eq(distributions.id, distributionId))

  for (const batch of plan.batchPlan.batches) {
    const [batchRow] = await database
      .insert(distributionBatches)
      .values({
        distributionId,
        batchIndex: batch.batchIndex,
        batchTotal: batch.batchTotal,
        status: 'pending',
      })
      .onConflictDoUpdate({
        target: [distributionBatches.distributionId, distributionBatches.batchIndex],
        set: { batchTotal: batch.batchTotal },
      })
      .returning({ id: distributionBatches.id })

    if (batchRow === undefined) throw new Error('failed_to_upsert_batch')

    const request = singleBatch
      ? {
          method: 'recordDistribution' as const,
          issuerContract: context.issuer.contractAddress,
          period: context.period.code,
          distributions: batch.distributions,
          totalAmount: batch.batchTotal,
          calculationRefHash: refHash,
        }
      : {
          method: 'recordDistributionBatch' as const,
          issuerContract: context.issuer.contractAddress,
          period: context.period.code,
          distributions: batch.distributions,
          totalAmount: batch.batchTotal,
          calculationRefHash: refHash,
          batchIndex: batch.batchIndex,
        }

    try {
      const result = await gatedSubmit(request)
      submissions.push(result)
      await logger.logDeterministicStep(
        `submitTransaction:${request.method}`,
        serializeBigInt(request),
        result,
        result.gateVerdict,
      )

      const txId = (result.transaction as { txId?: string } | null)?.txId
      await database
        .update(distributionBatches)
        .set({
          status: result.submitted ? 'recorded' : 'pending',
          txId: typeof txId === 'string' ? BigInt(txId) : null,
        })
        .where(eq(distributionBatches.id, batchRow.id))

      await persistBatchPayouts(batchRow.id, batch, context, plan)
    } catch (cause) {
      if (!(cause instanceof GateError)) throw cause
      rejections.push(cause.message)
      await logger.logDeterministicStep(
        `submitTransaction:${request.method}`,
        serializeBigInt(request),
        { rejected: true, message: cause.message },
        cause.verdict,
      )
      await database
        .update(distributionBatches)
        .set({ status: 'failed' })
        .where(eq(distributionBatches.id, batchRow.id))
    }
  }

  return { submissions, gateRejections: rejections }
}

async function attestDistributionNode(
  state: DistributionStateType,
): Promise<Partial<DistributionStateType>> {
  const context = requireContext(state)
  const plan = requirePlan(state)
  const refHash = state.refHash
  const artifactId = state.artifactId
  if (refHash === null || artifactId === null) throw new Error('artifact_not_persisted')

  if (state.gateRejections.length > 0) {
    return {}
  }

  const logger = new ToolCallLogger(state.runId)
  const request = {
    method: 'attestDistribution' as const,
    issuerId: context.issuer.issuerId,
    period: context.period.code,
    totalAmount: plan.pool.totalAmount,
    calculationRefHash: refHash,
    timestamp: nowUnix(),
  }

  try {
    const result = await gatedSubmit(request)
    await logger.logDeterministicStep(
      'submitTransaction:attestDistribution',
      serializeBigInt(request),
      result,
      result.gateVerdict,
    )

    const uid = (result.transaction as { attestationUid?: string } | null)?.attestationUid
    const txId = (result.transaction as { txId?: string } | null)?.txId

    if (result.submitted && typeof uid === 'string') {
      await getDb()
        .insert(attestations)
        .values({
          issuerId: context.issuer.id,
          periodId: context.period.id,
          kind: 'distribution',
          attestationUid: uid,
          artifactId,
          txId: typeof txId === 'string' ? BigInt(txId) : null,
        })
        .onConflictDoNothing()
    }

    return { submissions: [result] }
  } catch (cause) {
    if (!(cause instanceof GateError)) throw cause
    await logger.logDeterministicStep(
      'submitTransaction:attestDistribution',
      serializeBigInt(request),
      { rejected: true, message: cause.message },
      cause.verdict,
    )
    return { gateRejections: [cause.message] }
  }
}

async function resumeSalesNode(
  state: DistributionStateType,
): Promise<Partial<DistributionStateType>> {
  const context = requireContext(state)
  const logger = new ToolCallLogger(state.runId)
  const distributionId = state.distributionId

  const request = {
    method: 'setPurchasePaused' as const,
    issuerContract: context.issuer.contractAddress,
    paused: false,
  }
  const result = await gatedSubmit(request)
  await logger.logDeterministicStep(
    'submitTransaction:setPurchasePaused(false)',
    request,
    result,
    result.gateVerdict,
  )

  if (distributionId !== null) {
    const completed = state.gateRejections.length === 0
    await getDb()
      .update(distributions)
      .set({
        status: completed ? 'completed' : 'failed',
        distributedAt: completed ? new Date() : null,
      })
      .where(and(eq(distributions.id, distributionId)))
  }

  return { submissions: [result] }
}

export const distributionGraph = new StateGraph(DistributionState)
  .addNode('loadContext', loadContextNode)
  .addNode('pauseSales', pauseSalesNode)
  .addNode('computePlan', computePlanNode)
  .addNode('buildArtifact', buildArtifactNode)
  .addNode('fundContract', fundContractNode)
  .addNode('recordBatches', recordBatchesNode)
  .addNode('attestDistribution', attestDistributionNode)
  .addNode('resumeSales', resumeSalesNode)
  .addEdge('__start__', 'loadContext')
  .addEdge('loadContext', 'pauseSales')
  .addEdge('pauseSales', 'computePlan')
  .addEdge('computePlan', 'buildArtifact')
  .addEdge('buildArtifact', 'fundContract')
  .addEdge('fundContract', 'recordBatches')
  .addEdge('recordBatches', 'attestDistribution')
  .addEdge('attestDistribution', 'resumeSales')
  .addEdge('resumeSales', '__end__')
  .compile()

// eslint-disable-next-line sonarjs/redundant-type-aliases -- nama publik yang di-reexport lewat index.ts; menghapusnya mengubah API paket.
export type DistributionGraphResult = DistributionStateType
