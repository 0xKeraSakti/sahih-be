export const REVENUE_VERSION = 'revenue-v1.0'
export const CONSISTENCY_VERSION = 'consistency-v1.0'
export const SCORING_METHOD_VERSION = 'score-v1.0'
export const POOL_VERSION = 'pool-v1.0'
export const SPLIT_VERSION = 'split-v1.0'
export const BATCH_VERSION = 'batch-v1.0'
export const PRICE_VERSION = 'price-v1.0'
export const AGGREGATE_VERSION = 'aggregate-v1.0'

export const HELPER_VERSIONS = {
  revenueVersion: REVENUE_VERSION,
  consistencyVersion: CONSISTENCY_VERSION,
  scoringMethodVersion: SCORING_METHOD_VERSION,
  poolVersion: POOL_VERSION,
  splitVersion: SPLIT_VERSION,
  batchVersion: BATCH_VERSION,
  priceVersion: PRICE_VERSION,
} as const

export const FORMULA_VERSION_DISTRIBUTION = {
  poolVersion: POOL_VERSION,
  splitVersion: SPLIT_VERSION,
  batchVersion: BATCH_VERSION,
} as const

export const FORMULA_VERSION_VERIFICATION = {
  revenueVersion: REVENUE_VERSION,
  consistencyVersion: CONSISTENCY_VERSION,
  scoringMethodVersion: SCORING_METHOD_VERSION,
} as const
