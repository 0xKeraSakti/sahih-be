import { tool } from '@langchain/core/tools'
import { z } from 'zod'

import {
  BASIS_POINTS_MAX,
  BASIS_POINTS_MIN,
  calculateDistributionPool,
  calculateHolderSplit,
  calculatePurchaseUnits,
  calculateReportConsistency,
  calculateRevenueMetrics,
  calculateScore,
  planDistributionBatches,
  serializeBigInt,
  type Pool,
  type ReportConsistency,
  type RevenueMetrics,
  type Score,
} from '@sahih/helpers'

import type { ReviewContext } from '../data/report.js'

const EmptyInput = z.object({})
const MoneyString = z.string().regex(/^\d+$/)
const MAX_HOLDERS = 500
const MAX_DISTRIBUTIONS = 500
const MAX_PER_BATCH = 100

export interface ComputeCache {
  revenueMetrics: RevenueMetrics | null
  reportConsistency: ReportConsistency | null
  score: Score | null
}

export function newComputeCache(): ComputeCache {
  return { revenueMetrics: null, reportConsistency: null, score: null }
}

export function computeRevenueMetrics(context: ReviewContext): RevenueMetrics {
  return calculateRevenueMetrics({
    report: {
      totalRevenue: context.report.totalRevenue,
      cashRevenue: context.report.cashRevenue,
      digitalRevenue: context.report.digitalRevenue,
    },
    transactions: context.transactions.map((entry) => ({
      timestamp: entry.timestamp,
      amount: entry.amount,
    })),
    periodStart: context.period.startUnix,
    periodEnd: context.period.endUnix,
  })
}

export function computeReportConsistency(
  context: ReviewContext,
  metrics: RevenueMetrics,
): ReportConsistency {
  return calculateReportConsistency({
    reportedRevenue: context.report.totalRevenue,
    qrisRevenue: metrics.qrisRevenue,
    history: context.reportHistory,
  })
}

export function computeScore(
  context: ReviewContext,
  metrics: RevenueMetrics,
  consistency: ReportConsistency,
): Score {
  return calculateScore({
    avgRevenue: metrics.avgRevenue,
    volatilityIndex: metrics.volatilityIndex,
    consistencyScore: consistency.consistencyScore,
    deviation: consistency.deviation,
    history: context.scoreHistory,
  })
}

export function createComputeTools(context: ReviewContext, cache: ComputeCache) {
  const revenueMetricsTool = tool(
    () => {
      cache.revenueMetrics ??= computeRevenueMetrics(context)
      return Promise.resolve(JSON.stringify(serializeBigInt(cache.revenueMetrics)))
    },
    {
      name: 'calculateRevenueMetrics',
      description: [
        'H1. Menghitung omzetRiilPeriode (dari laporan UMKM), avgRevenue, volatilityIndex,',
        'dan total omzet QRIS periode ini. Tanpa argumen, memakai laporan dan transaksi',
        'QRIS periode yang sedang direview.',
      ].join(' '),
      schema: EmptyInput,
    },
  )

  const reportConsistencyTool = tool(
    () => {
      cache.revenueMetrics ??= computeRevenueMetrics(context)
      cache.reportConsistency ??= computeReportConsistency(context, cache.revenueMetrics)
      return Promise.resolve(JSON.stringify(serializeBigInt(cache.reportConsistency)))
    },
    {
      name: 'calculateReportConsistency',
      description: [
        'H8. Membandingkan laporan UMKM dengan omzet QRIS periode yang sama beserta riwayatnya.',
        'Mengembalikan deviation, consistencyScore, ratioBps, ratioDriftPct, dan flagged.',
      ].join(' '),
      schema: EmptyInput,
    },
  )

  const scoreTool = tool(
    () => {
      cache.revenueMetrics ??= computeRevenueMetrics(context)
      cache.reportConsistency ??= computeReportConsistency(context, cache.revenueMetrics)
      cache.score ??= computeScore(context, cache.revenueMetrics, cache.reportConsistency)
      return Promise.resolve(JSON.stringify(serializeBigInt(cache.score)))
    },
    {
      name: 'calculateScore',
      description: [
        'H2. Menghitung skor risiko dari hasil H1 dan H8 beserta riwayat skor issuer.',
        'Mengembalikan score, breakdown bobot, dan scoringMethodVersion.',
      ].join(' '),
      schema: EmptyInput,
    },
  )

  return [revenueMetricsTool, reportConsistencyTool, scoreTool]
}

export const PoolToolSchema = z.object({
  omzetRiilPeriode: MoneyString,
  profitSharingRatio: z.number().int().min(BASIS_POINTS_MIN).max(BASIS_POINTS_MAX),
})

export const HolderSplitToolSchema = z.object({
  totalAmount: MoneyString,
  circulatingSupply: MoneyString,
  snapshotBlock: MoneyString,
  holders: z.array(z.object({ address: z.string(), balance: MoneyString })).max(MAX_HOLDERS),
})

export const BatchPlanToolSchema = z.object({
  distributions: z
    .array(z.object({ holderAddress: z.string(), amount: MoneyString }))
    .max(MAX_DISTRIBUTIONS),
  maxPerBatch: z.number().int().positive().max(MAX_PER_BATCH),
})

export const PurchaseUnitsToolSchema = z.object({
  pricePerUnit: MoneyString,
  paidAmount: MoneyString,
  remainingSupply: MoneyString,
})

export function createDistributionComputeTools() {
  const poolTool = tool(
    (input: z.infer<typeof PoolToolSchema>) => {
      const result: Pool = calculateDistributionPool(input)
      return Promise.resolve(JSON.stringify(serializeBigInt(result)))
    },
    {
      name: 'calculateDistributionPool',
      description:
        'H3. Menghitung totalAmount pool bagi hasil dari omzet riil dan profitSharingRatio basis points.',
      schema: PoolToolSchema,
    },
  )

  const holderSplitTool = tool(
    (input: z.infer<typeof HolderSplitToolSchema>) => {
      const result = calculateHolderSplit(input)
      return Promise.resolve(JSON.stringify(serializeBigInt(result)))
    },
    {
      name: 'calculateHolderSplit',
      description:
        'H4. Memecah totalAmount ke tiap holder secara proporsional, sisa pembulatan ke holder terbesar.',
      schema: HolderSplitToolSchema,
    },
  )

  const batchPlanTool = tool(
    (input: z.infer<typeof BatchPlanToolSchema>) => {
      const result = planDistributionBatches(input)
      return Promise.resolve(JSON.stringify(serializeBigInt(result)))
    },
    {
      name: 'planDistributionBatches',
      description: 'H6. Memecah hasil H4 jadi batch dengan batchIndex deterministik urut alamat.',
      schema: BatchPlanToolSchema,
    },
  )

  const purchaseUnitsTool = tool(
    (input: z.infer<typeof PurchaseUnitsToolSchema>) => {
      const result = calculatePurchaseUnits(input)
      return Promise.resolve(JSON.stringify(serializeBigInt(result)))
    },
    {
      name: 'calculatePurchaseUnits',
      description: 'H5. Mengonversi rupiah yang dibayar menjadi unit token bulat plus changeAmount.',
      schema: PurchaseUnitsToolSchema,
    },
  )

  return [poolTool, holderSplitTool, batchPlanTool, purchaseUnitsTool]
}
