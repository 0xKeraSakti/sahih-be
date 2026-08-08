import type { StructuredToolInterface } from '@langchain/core/tools'

import type { ReviewContext } from '../data/report.js'
import type { IdempotencyContext } from '../gate/index.js'

import { agentConfig } from '../config.js'
import { createComputeTools, newComputeCache, type ComputeCache } from './compute.js'
import { createReadTools } from './read.js'
import { createSubmitTransactionTool } from './write.js'

export interface ReviewToolset {
  tools: StructuredToolInterface[]
  cache: ComputeCache
}

export function createReviewToolset(
  context: ReviewContext,
  gateContext: IdempotencyContext,
): ReviewToolset {
  const cache = newComputeCache()
  const tools: StructuredToolInterface[] = [
    ...createReadTools(context),
    ...createComputeTools(context, cache),
  ]

  if (agentConfig().exposeWriteTool) {
    tools.push(createSubmitTransactionTool(gateContext))
  }

  return { tools, cache }
}

export {
  computeReportConsistency,
  computeRevenueMetrics,
  computeScore,
  createDistributionComputeTools,
  newComputeCache,
} from './compute.js'
export type { ComputeCache } from './compute.js'
export { createReadTools } from './read.js'
export { createSubmitTransactionTool, gatedSubmit } from './write.js'
export type { GatedSubmitResult } from './write.js'
