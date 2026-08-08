import { z } from '@hono/zod-openapi'

import {
  ACCOUNT_ROLES,
  AGENT_GRAPH_NAMES,
  AGENT_RUN_STATUSES,
  ATTESTATION_KINDS,
  BigIntString,
  CONTENT_TYPES,
  DECISIONS,
  DISTRIBUTION_STATUSES,
  EvmAddress,
  Hash32,
  IsoDate,
  IsoTimestamp,
  KYC_STATUSES,
  MoneyString,
  paginatedOf,
  PeriodCode,
  PURCHASE_STATUSES,
  REPORT_STATUSES,
  UnixSeconds,
} from './primitives.js'

export const HealthResponse = z
  .object({
    ok: z.literal(true),
    apiVersion: z.string().openapi({
      description: 'Versi kontrak API. FE memakainya untuk mendeteksi spec yang sudah basi.',
      example: '0.1.0',
    }),
  })
  .openapi('HealthResponse')

export const NonceResponse = z
  .object({
    nonce: z.string(),
    expiresAt: UnixSeconds,
    message: z.string().openapi({ description: 'Pesan SIWE siap tanda tangan.' }),
  })
  .openapi('NonceResponse')

export const VerifyResponse = z
  .object({
    token: z.string().openapi({ description: 'Token sesi, juga diset sebagai cookie httpOnly.' }),
    address: EvmAddress,
    expiresAt: UnixSeconds,
    isNewAccount: z.boolean(),
    role: z.enum(ACCOUNT_ROLES),
  })
  .openapi('VerifyResponse')

export const SessionResponse = z
  .object({
    address: EvmAddress,
    role: z.enum(ACCOUNT_ROLES),
    kycStatus: z.enum(KYC_STATUSES),
    walletVerifiedAt: IsoTimestamp.nullable(),
  })
  .openapi('SessionResponse')

export const LogoutResponse = z.object({ loggedOut: z.literal(true) }).openapi('LogoutResponse')

export const PlatformStats = z
  .object({
    activeIssuerCount: z.number().int(),
    issuerCount: z.number().int(),
    totalCirculatingSupply: MoneyString,
    totalDistributed: MoneyString,
    totalInvested: MoneyString,
    investorCount: z.number().int(),
    aggregateVersion: z.string(),
  })
  .openapi('PlatformStats')

export const PublicIssuerItem = z
  .object({
    issuerId: z.string(),
    businessName: z.string(),
    category: z.string().nullable(),
    city: z.string().nullable(),
    province: z.string().nullable(),
    contractAddress: EvmAddress.nullable(),
    pricePerUnit: MoneyString.nullable(),
    maxSupply: MoneyString.nullable(),
    profitSharingRatio: z.number().int(),
    isActive: z.boolean(),
    latestScore: z.number().int().nullable(),
    circulatingSupply: MoneyString,
  })
  .openapi('PublicIssuerItem')

export const IssuerScoreSnapshot = z
  .object({
    period: PeriodCode,
    score: z.number().int(),
    avgRevenue: MoneyString,
    volatilityIndex: z.number().int(),
    consistencyScore: z.number().int(),
    scoringMethodVersion: z.string(),
  })
  .openapi('IssuerScoreSnapshot')

export const OnChainTerms = z
  .object({
    profitSharingRatio: z.string(),
    maxSupply: MoneyString,
    circulatingSupply: MoneyString,
    pricePerUnit: MoneyString,
    distributionPeriod: z.string(),
    transferRestricted: z.boolean(),
    active: z.boolean(),
  })
  .openapi('OnChainTerms')

export const IssuerProfile = z
  .object({
    issuerId: z.string(),
    businessName: z.string(),
    category: z.string().nullable(),
    city: z.string().nullable(),
    province: z.string().nullable(),
    description: z.string().nullable(),
    contractAddress: EvmAddress.nullable(),
    pricePerUnit: MoneyString.nullable(),
    maxSupply: MoneyString.nullable(),
    profitSharingRatio: z.number().int(),
    isActive: z.boolean(),
    deployedAt: IsoTimestamp.nullable(),
    latestScore: IssuerScoreSnapshot.nullable(),
    indexedSupply: z
      .object({ circulatingSupply: MoneyString, holderCount: z.string() })
      .nullable(),
    onChainTerms: OnChainTerms.nullable().openapi({
      description: 'null kalau kontrak belum di-deploy atau RPC tidak bisa dihubungi.',
    }),
    remainingSupply: MoneyString.nullable(),
  })
  .openapi('IssuerProfile')

export const IssuerPerformance = z
  .object({
    issuerId: z.string(),
    scoreSeries: z.array(
      z.object({
        period: PeriodCode,
        startDate: IsoDate,
        score: z.number().int(),
        avgRevenue: MoneyString,
        volatilityIndex: z.number().int(),
        consistencyScore: z.number().int(),
      }),
    ),
    revenueSeries: z.array(
      z.object({
        period: PeriodCode,
        startDate: IsoDate,
        totalRevenue: MoneyString,
        qrisRevenue: MoneyString.nullable(),
        status: z.enum(REPORT_STATUSES),
        flagged: z.boolean(),
      }),
    ),
    distributionSeries: z.array(
      z.object({
        period: PeriodCode,
        totalAmount: MoneyString,
        status: z.enum(DISTRIBUTION_STATUSES),
        distributedAt: IsoTimestamp.nullable(),
        calculationRefHash: Hash32,
      }),
    ),
  })
  .openapi('IssuerPerformance')

export const IssuerAttestations = z
  .object({
    issuerId: z.string(),
    attestations: z.array(
      z.object({
        kind: z.enum(ATTESTATION_KINDS),
        period: PeriodCode,
        attestationUid: Hash32,
        attestedAt: IsoTimestamp,
      }),
    ),
  })
  .openapi('IssuerAttestations')

export const HoldingItem = z
  .object({
    issuerId: z.string(),
    businessName: z.string(),
    balance: MoneyString,
    pricePerUnit: MoneyString.nullable(),
    lastSyncedBlock: BigIntString.nullable(),
  })
  .openapi('HoldingItem')

export const HoldingsResponse = z
  .object({ holdings: z.array(HoldingItem) })
  .openapi('HoldingsResponse')

export const InvestorProfile = z
  .object({
    accountId: BigIntString,
    displayName: z.string().nullable(),
    kycStatus: z.enum(KYC_STATUSES),
  })
  .openapi('InvestorProfile')

export const PortfolioSummary = z
  .object({
    totalInvested: MoneyString,
    totalReceived: MoneyString,
    roiBps: z.number().int().openapi({ description: 'ROI dalam basis point.' }),
    issuerCount: z.number().int(),
    totalUnits: MoneyString,
    profile: z
      .object({ kycStatus: z.enum(KYC_STATUSES), displayName: z.string().nullable() })
      .nullable(),
    holdings: z.array(HoldingItem),
  })
  .openapi('PortfolioSummary')

export const DistributionReceivedItem = z
  .object({
    period: PeriodCode,
    issuerId: z.string(),
    businessName: z.string(),
    amount: MoneyString,
    isRemainderApplied: z.boolean(),
    batchIndex: z.number().int(),
    distributedAt: IsoTimestamp.nullable(),
    calculationRefHash: Hash32,
  })
  .openapi('DistributionReceivedItem')

export const PurchaseListItem = z
  .object({
    purchaseId: BigIntString,
    issuerId: z.string(),
    businessName: z.string(),
    paidAmount: MoneyString,
    units: MoneyString,
    status: z.enum(PURCHASE_STATUSES),
    createdAt: IsoTimestamp,
    completedAt: IsoTimestamp.nullable(),
  })
  .openapi('PurchaseListItem')

export const PurchaseDetail = z
  .object({
    purchaseId: BigIntString,
    issuerId: z.string(),
    businessName: z.string(),
    paidAmount: MoneyString,
    pricePerUnit: MoneyString,
    units: MoneyString,
    changeAmount: MoneyString,
    status: z.enum(PURCHASE_STATUSES),
    paymentSource: z.string(),
    error: z.string().nullable(),
    createdAt: IsoTimestamp,
    paidAt: IsoTimestamp.nullable(),
    completedAt: IsoTimestamp.nullable(),
  })
  .openapi('PurchaseDetail')

export const PurchaseQuote = z
  .object({
    issuerId: z.string(),
    paidAmount: MoneyString,
    pricePerUnit: MoneyString,
    units: MoneyString,
    changeAmount: MoneyString,
    totalPrice: MoneyString,
    supplyLimited: z.boolean(),
    remainingSupply: MoneyString,
    priceVersion: z.string(),
  })
  .openapi('PurchaseQuote')

export const PurchaseCreated = z
  .object({
    purchaseId: BigIntString,
    status: z.enum(PURCHASE_STATUSES),
    paymentSource: z.string(),
    units: MoneyString,
    changeAmount: MoneyString,
    totalPrice: MoneyString,
    paymentInstruction: z.object({
      method: z.string().openapi({ example: 'QRIS' }),
      reference: z.string(),
      amount: MoneyString.openapi({
        description: 'Yang harus dibayar adalah units * pricePerUnit, bukan paidAmount.',
      }),
      expiresInSeconds: z.number().int(),
    }),
  })
  .openapi('PurchaseCreated')

export const PurchaseBody = z
  .object({
    issuerId: z.string().openapi({ example: 'UMKM-001' }),
    paidAmount: z.union([MoneyString, z.number().int().nonnegative()]),
  })
  .openapi('PurchaseBody')

export const IssuerSelf = z
  .object({
    id: BigIntString,
    issuerId: z.string(),
    accountId: BigIntString,
    contractAddress: EvmAddress.nullable(),
    issuerWallet: EvmAddress,
    businessName: z.string(),
    category: z.string().nullable(),
    province: z.string().nullable(),
    city: z.string().nullable(),
    description: z.string().nullable(),
    legalDocs: z.unknown().nullable(),
    profitSharingRatio: z.number().int(),
    pricePerUnit: MoneyString.nullable(),
    maxSupply: MoneyString.nullable(),
    isActive: z.boolean(),
    deployedAt: IsoTimestamp.nullable(),
    deletedAt: IsoTimestamp.nullable(),
  })
  .nullable()
  .openapi('IssuerSelf')

export const IssuerProfileBody = z
  .object({
    businessName: z.string().min(1).optional(),
    category: z.string().nullable().optional(),
    province: z.string().nullable().optional(),
    city: z.string().nullable().optional(),
    description: z.string().nullable().optional(),
  })
  .openapi('IssuerProfileBody')

export const IssuerProfileUpdated = z
  .object({
    issuerId: z.string(),
    businessName: z.string(),
    category: z.string().nullable(),
    province: z.string().nullable(),
    city: z.string().nullable(),
    description: z.string().nullable(),
  })
  .nullable()
  .openapi('IssuerProfileUpdated')

export const QrisDailyResponse = z
  .object({
    daily: z.array(
      z.object({
        date: IsoDate,
        amount: MoneyString,
        transactionCount: z.string().openapi({ example: '12' }),
      }),
    ),
  })
  .openapi('QrisDailyResponse')

export const ScoreHistoryResponse = z
  .object({
    scores: z.array(
      z.object({
        period: PeriodCode,
        score: z.number().int(),
        avgRevenue: MoneyString,
        volatilityIndex: z.number().int(),
        consistencyScore: z.number().int(),
        deviation: MoneyString,
        scoringMethodVersion: z.string(),
      }),
    ),
  })
  .openapi('ScoreHistoryResponse')

export const IssuerDistributionItem = z
  .object({
    period: PeriodCode,
    totalAmount: MoneyString,
    status: z.enum(DISTRIBUTION_STATUSES),
    calculationRefHash: Hash32,
    snapshotBlock: BigIntString.nullable(),
    distributedAt: IsoTimestamp.nullable(),
  })
  .openapi('IssuerDistributionItem')

export const QrisComparison = z
  .object({
    qrisRevenue: MoneyString.nullable(),
    deviation: MoneyString.nullable(),
    consistencyScore: z.number().int().nullable(),
    flagged: z.boolean(),
  })
  .openapi('QrisComparison')

export const ReportListItem = z
  .object({
    reportId: BigIntString,
    period: PeriodCode,
    status: z.enum(REPORT_STATUSES),
    totalRevenue: MoneyString,
    qrisRevenue: MoneyString.nullable(),
    deviation: MoneyString.nullable(),
    consistencyScore: z.number().int().nullable(),
    flagged: z.boolean(),
    submittedAt: IsoTimestamp.nullable(),
    reviewedAt: IsoTimestamp.nullable(),
  })
  .openapi('ReportListItem')

export const ReportBody = z
  .object({
    period: PeriodCode,
    totalRevenue: z.union([MoneyString, z.number().int().nonnegative()]),
    cashRevenue: z.union([MoneyString, z.number().int().nonnegative()]),
    digitalRevenue: z.union([MoneyString, z.number().int().nonnegative()]),
    notes: z.string().nullable().optional(),
    attachmentIds: z.array(z.union([BigIntString, z.number().int().positive()])).optional(),
    asDraft: z.boolean().optional(),
  })
  .openapi('ReportBody')

export const ReportMutationResult = z
  .object({
    reportId: BigIntString,
    period: PeriodCode,
    status: z.enum(REPORT_STATUSES),
    submittedAt: IsoTimestamp.nullable().optional(),
    qrisComparison: QrisComparison,
  })
  .openapi('ReportMutationResult')

export const ReportAttachment = z
  .object({
    attachmentId: BigIntString,
    filename: z.string(),
    contentType: z.enum(CONTENT_TYPES),
    sizeBytes: z.number().int(),
    sha256: z.string(),
    uploadedAt: IsoTimestamp,
  })
  .openapi('ReportAttachment')

export const ReportReview = z
  .object({
    decision: z.enum(DECISIONS),
    reasoning: z.string().nullable(),
    concerns: z.array(z.string()),
    decidedAt: IsoTimestamp,
    dryRun: z.boolean().openapi({
      description:
        'Kalau true, tidak ada attestation yang benar-benar terkirim meski keputusannya approved.',
    }),
  })
  .openapi('ReportReview')

export const ReportDetail = z
  .object({
    reportId: BigIntString,
    period: PeriodCode,
    status: z.enum(REPORT_STATUSES),
    totalRevenue: MoneyString,
    cashRevenue: MoneyString,
    digitalRevenue: MoneyString,
    notes: z.string().nullable(),
    submittedAt: IsoTimestamp.nullable(),
    reviewedAt: IsoTimestamp.nullable(),
    qrisComparison: QrisComparison,
    attachments: z.array(ReportAttachment),
    review: ReportReview.nullable().openapi({
      description: 'null kalau agent belum pernah menjalankan review laporan itu.',
    }),
  })
  .openapi('ReportDetail')

export const IssuerHolder = z
  .object({
    holderAddress: EvmAddress,
    balance: MoneyString,
    firstPurchaseAt: IsoTimestamp.nullable().openapi({
      description: 'null kalau token masuk lewat transfer, bukan pembelian.',
    }),
    totalReceived: MoneyString,
    lastSyncedBlock: BigIntString.nullable(),
  })
  .openapi('IssuerHolder')

export const IssuerHolderSummary = z
  .object({
    holderCount: z.number().int(),
    circulatingSupply: MoneyString,
    totalDistributed: MoneyString,
  })
  .openapi('IssuerHolderSummary')

export const IssuerHoldersResponse = paginatedOf(IssuerHolder)
  .extend({ summary: IssuerHolderSummary })
  .openapi('IssuerHoldersResponse')

export const AdminReportItem = z
  .object({
    reportId: BigIntString,
    issuerId: z.string(),
    businessName: z.string(),
    period: PeriodCode,
    status: z.enum(REPORT_STATUSES),
    totalRevenue: MoneyString,
    qrisRevenue: MoneyString.nullable(),
    deviation: MoneyString.nullable(),
    consistencyScore: z.number().int().nullable(),
    flagged: z.boolean(),
    submittedAt: IsoTimestamp.nullable(),
    reviewedAt: IsoTimestamp.nullable(),
    hasAgentRun: z.boolean(),
  })
  .openapi('AdminReportItem')

export const AdminPurchaseItem = z
  .object({
    purchaseId: BigIntString,
    issuerId: z.string(),
    holderAddress: EvmAddress,
    paidAmount: MoneyString,
    pricePerUnit: MoneyString,
    units: MoneyString,
    changeAmount: MoneyString,
    status: z.enum(PURCHASE_STATUSES),
    paymentSource: z.string(),
    txHash: Hash32.nullable(),
    error: z.string().nullable(),
    createdAt: IsoTimestamp,
    paidAt: IsoTimestamp.nullable(),
    completedAt: IsoTimestamp.nullable(),
  })
  .openapi('AdminPurchaseItem')

export const AdminIssuerItem = z
  .object({
    issuerId: z.string(),
    businessName: z.string(),
    accountId: BigIntString,
    issuerWallet: EvmAddress,
    contractAddress: EvmAddress.nullable(),
    profitSharingRatio: z.number().int(),
    pricePerUnit: MoneyString.nullable(),
    maxSupply: MoneyString.nullable(),
    isActive: z.boolean(),
    deployedAt: IsoTimestamp.nullable(),
    circulatingSupply: MoneyString,
    holderCount: z.number().int(),
    latestScore: z.number().int().nullable(),
    pendingReportCount: z.number().int(),
  })
  .openapi('AdminIssuerItem')

export const GateSummary = z
  .object({
    passed: z.number().int(),
    failed: z.number().int(),
    deferred: z.number().int(),
  })
  .openapi('GateSummary')

export const AgentRunItem = z
  .object({
    runId: BigIntString,
    graphName: z.enum(AGENT_GRAPH_NAMES),
    issuerId: z.string().nullable(),
    period: PeriodCode.nullable(),
    status: z.enum(AGENT_RUN_STATUSES),
    model: z.string(),
    promptVersion: z.string(),
    dryRun: z.boolean(),
    startedAt: IsoTimestamp,
    endedAt: IsoTimestamp.nullable(),
    error: z.string().nullable(),
    decision: z.enum(DECISIONS).nullable(),
    toolCallCount: z.number().int(),
    gateSummary: GateSummary,
  })
  .openapi('AgentRunItem')

export const GateCheck = z
  .object({
    check: z.string(),
    scope: z.string(),
    status: z.enum(['passed', 'failed', 'deferred']),
    detail: z.string(),
  })
  .openapi('GateCheck')

export const GateVerdict = z
  .object({
    method: z.string(),
    idempotencyKey: z.string(),
    allowed: z.boolean(),
    dryRun: z.boolean(),
    checks: z.array(GateCheck),
    evaluatedAt: IsoTimestamp,
  })
  .openapi('GateVerdict')

export const AgentToolCall = z
  .object({
    seq: z.number().int(),
    toolName: z.string(),
    args: z.unknown().openapi({ description: 'jsonb apa adanya, nominal sudah berupa string.' }),
    result: z.unknown(),
    gateVerdict: GateVerdict.nullable(),
    durationMs: z.number().int().nullable(),
    createdAt: IsoTimestamp,
  })
  .openapi('AgentToolCall')

export const AgentRunDetail = z
  .object({
    runId: BigIntString,
    graphName: z.enum(AGENT_GRAPH_NAMES),
    issuerId: z.string().nullable(),
    period: PeriodCode.nullable(),
    status: z.enum(AGENT_RUN_STATUSES),
    model: z.string(),
    promptVersion: z.string(),
    helperVersions: z.record(z.string()).nullable(),
    dryRun: z.boolean(),
    input: z.unknown(),
    output: z.unknown(),
    startedAt: IsoTimestamp,
    endedAt: IsoTimestamp.nullable(),
    error: z.string().nullable(),
    decision: z
      .object({
        decision: z.enum(DECISIONS),
        reasoning: z.string().nullable(),
        concerns: z.array(z.string()),
        createdAt: IsoTimestamp,
      })
      .nullable(),
    toolCalls: z.array(AgentToolCall),
  })
  .openapi('AgentRunDetail')

export const EnqueuedResponse = z
  .object({ enqueued: z.literal(true), jobId: z.string().optional() })
  .openapi('EnqueuedResponse')

export const IssuerEnqueuedResponse = z
  .object({ issuerId: z.string(), enqueued: z.literal(true), jobId: z.string().optional() })
  .openapi('IssuerEnqueuedResponse')

export const PurchasePausedResponse = z
  .object({
    issuerId: z.string(),
    paused: z.boolean(),
    enqueued: z.literal(true),
    jobId: z.string().optional(),
  })
  .openapi('PurchasePausedResponse')

export const IssuerActiveResponse = z
  .object({ issuerId: z.string(), isActive: z.boolean() })
  .openapi('IssuerActiveResponse')

export const ConfirmPaymentResponse = z
  .object({ purchaseId: BigIntString, status: z.enum(PURCHASE_STATUSES) })
  .openapi('ConfirmPaymentResponse')

export const CreateIssuerBody = z
  .object({
    issuerId: z.string().openapi({ example: 'UMKM-001' }),
    walletAddress: EvmAddress,
    businessName: z.string(),
    category: z.string().nullable().optional(),
    province: z.string().nullable().optional(),
    city: z.string().nullable().optional(),
    description: z.string().nullable().optional(),
    profitSharingRatio: z.number().int().openapi({ description: 'Basis point, 1..10000.' }),
    pricePerUnit: z.union([MoneyString, z.number().int().nonnegative()]),
    maxSupply: z.union([MoneyString, z.number().int().nonnegative()]),
  })
  .openapi('CreateIssuerBody')

export const CreateIssuerResponse = z
  .object({ issuerRowId: BigIntString, issuerId: z.string(), accountId: BigIntString })
  .openapi('CreateIssuerResponse')

export const AccountRoleResponse = z
  .object({ id: BigIntString, walletAddress: EvmAddress, role: z.enum(ACCOUNT_ROLES) })
  .openapi('AccountRoleResponse')

export const KycStatusResponse = z
  .object({ accountId: BigIntString, kycStatus: z.enum(KYC_STATUSES) })
  .openapi('KycStatusResponse')

export const PaymentWebhookResponse = z
  .object({
    received: z.literal(true),
    purchaseId: BigIntString.nullable(),
    status: z.string().openapi({
      description:
        'paid, failed, duplicate_ignored, ignored_event_type, unknown_reference, atau status order saat ini.',
      example: 'paid',
    }),
  })
  .openapi('PaymentWebhookResponse')
