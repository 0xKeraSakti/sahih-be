import { z } from 'zod'

import {
  BASIS_POINTS_MAX,
  BASIS_POINTS_MIN,
  EvmAddress,
  Money,
  PERCENT_MAX,
  PERCENT_MIN,
  PeriodCode,
} from '@sahih/helpers'

export const ALLOWED_METHODS = [
  'attestVerification',
  'attestScore',
  'attestDistribution',
  'recordDistribution',
  'recordDistributionBatch',
  'createIssuerToken',
  'purchaseTokens',
  'setPurchasePaused',
] as const

export type AllowedMethod = (typeof ALLOWED_METHODS)[number]

export function isAllowedMethod(candidate: string): candidate is AllowedMethod {
  return (ALLOWED_METHODS as readonly string[]).includes(candidate)
}

const MAX_ISSUER_ID_LENGTH = 64
const MAX_METHOD_VERSION_LENGTH = 32
const MAX_PAYMENT_SOURCE_LENGTH = 128
const MAX_DISTRIBUTIONS_PER_CALL = 100

const Bytes32 = z.string().regex(/^0x[a-fA-F0-9]{64}$/)
const UnixSeconds = z.number().int().nonnegative()
const VolatilityIndex = z.number().int().min(PERCENT_MIN).max(PERCENT_MAX)
const IssuerIdString = z.string().min(1).max(MAX_ISSUER_ID_LENGTH)

export const HolderAmountSchema = z.object({
  holderAddress: EvmAddress,
  amount: Money,
})

export const AttestVerificationRequest = z.object({
  method: z.literal('attestVerification'),
  issuerId: IssuerIdString,
  period: PeriodCode,
  avgRevenue: Money,
  volatilityIndex: VolatilityIndex,
  dataRefHash: Bytes32,
  timestamp: UnixSeconds,
})

export const AttestScoreRequest = z.object({
  method: z.literal('attestScore'),
  issuerId: IssuerIdString,
  score: z.number().int().nonnegative(),
  scoringMethodVersion: z.string().min(1).max(MAX_METHOD_VERSION_LENGTH),
  period: PeriodCode,
  timestamp: UnixSeconds,
})

export const AttestDistributionRequest = z.object({
  method: z.literal('attestDistribution'),
  issuerId: IssuerIdString,
  period: PeriodCode,
  totalAmount: Money,
  calculationRefHash: Bytes32,
  timestamp: UnixSeconds,
})

export const RecordDistributionRequest = z.object({
  method: z.literal('recordDistribution'),
  issuerContract: EvmAddress,
  period: PeriodCode,
  distributions: z.array(HolderAmountSchema).max(MAX_DISTRIBUTIONS_PER_CALL),
  totalAmount: Money,
  calculationRefHash: Bytes32,
})

export const RecordDistributionBatchRequest = z.object({
  method: z.literal('recordDistributionBatch'),
  issuerContract: EvmAddress,
  period: PeriodCode,
  distributions: z.array(HolderAmountSchema).max(MAX_DISTRIBUTIONS_PER_CALL),
  totalAmount: Money,
  calculationRefHash: Bytes32,
  batchIndex: z.number().int().nonnegative(),
})

export const CreateIssuerTokenRequest = z.object({
  method: z.literal('createIssuerToken'),
  issuerId: IssuerIdString,
  tokenName: z.string().min(1),
  tokenSymbol: z.string().min(1),
  totalSupply: Money,
  pricePerUnit: Money,
  profitSharingRatio: z.number().int().min(BASIS_POINTS_MIN).max(BASIS_POINTS_MAX),
  distributionPeriod: z.string().min(1),
  transferRestricted: z.boolean(),
  issuerWallet: EvmAddress,
})

export const PurchaseTokensRequest = z.object({
  method: z.literal('purchaseTokens'),
  issuerContract: EvmAddress,
  investorAddress: EvmAddress,
  amount: Money,
  paymentSource: z.string().min(1).max(MAX_PAYMENT_SOURCE_LENGTH),
})

export const SetPurchasePausedRequest = z.object({
  method: z.literal('setPurchasePaused'),
  issuerContract: EvmAddress,
  paused: z.boolean(),
})

export const TxRequestSchema = z.discriminatedUnion('method', [
  AttestVerificationRequest,
  AttestScoreRequest,
  AttestDistributionRequest,
  RecordDistributionRequest,
  RecordDistributionBatchRequest,
  CreateIssuerTokenRequest,
  PurchaseTokensRequest,
  SetPurchasePausedRequest,
])

export type TxRequest = z.infer<typeof TxRequestSchema>
export type TxRequestInput = z.input<typeof TxRequestSchema>

export function idempotencyKeyOf(request: TxRequest): string {
  switch (request.method) {
    case 'attestVerification':
    case 'attestScore':
      return `${request.method}:${request.issuerId}:${request.period}`
    case 'attestDistribution':
      return `${request.method}:${request.issuerId}:${request.period}`
    case 'recordDistribution':
      return `${request.method}:${request.issuerContract}:${request.period}:0`
    case 'recordDistributionBatch':
      return `recordDistribution:${request.issuerContract}:${request.period}:${request.batchIndex}`
    case 'createIssuerToken':
      return `${request.method}:${request.issuerId}`
    case 'purchaseTokens':
      return `${request.method}:${request.issuerContract}:${request.paymentSource}`
    case 'setPurchasePaused':
      return `${request.method}:${request.issuerContract}:${String(request.paused)}`
    default:
      return 'unknown'
  }
}
