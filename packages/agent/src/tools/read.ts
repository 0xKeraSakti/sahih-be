import { tool } from '@langchain/core/tools'
import { z } from 'zod'

import { readDistributionRecord, readIssuerTerms } from '@sahih/chain'
import { serializeBigInt, sumBigInt } from '@sahih/helpers'

import type { ReviewContext } from '../data/report.js'

const EmptyInput = z.object({})
const DEFAULT_HISTORY_LIMIT = 8
const MS_PER_SECOND = 1_000
const ISO_DATE_LENGTH = 10
const MAX_HISTORY_LIMIT = 24
const MAX_PERIOD_CODE_LENGTH = 16

function dailyAggregate(context: ReviewContext) {
  const byDay = new Map<string, { amount: bigint; count: number }>()
  for (const entry of context.transactions) {
    const day = new Date(entry.timestamp * MS_PER_SECOND).toISOString().slice(0, ISO_DATE_LENGTH)
    const current = byDay.get(day) ?? { amount: 0n, count: 0 }
    byDay.set(day, { amount: current.amount + entry.amount, count: current.count + 1 })
  }
  return [...byDay.entries()]
    .sort(([left], [right]) => (left < right ? -1 : 1))
    .map(([day, value]) => ({ date: day, amount: value.amount, transactionCount: value.count }))
}

export function createReadTools(context: ReviewContext) {
  const reportTool = tool(
    () =>
      Promise.resolve(
        JSON.stringify(
          serializeBigInt({
            reportId: context.report.id,
            issuerId: context.issuer.issuerId,
            businessName: context.issuer.businessName,
            period: context.period.code,
            periodStart: context.period.startDate,
            periodEnd: context.period.endDate,
            status: context.report.status,
            totalRevenue: context.report.totalRevenue,
            cashRevenue: context.report.cashRevenue,
            digitalRevenue: context.report.digitalRevenue,
            notes: context.report.notes,
            attachmentCount: context.attachments.length,
          }),
        ),
      ),
    {
      name: 'getReport',
      description:
        'Mengambil form laporan keuangan mingguan yang sedang direview beserta identitas issuer dan periodenya.',
      schema: EmptyInput,
    },
  )

  const qrisTool = tool(
    () => {
      const daily = dailyAggregate(context)
      return Promise.resolve(
        JSON.stringify(
          serializeBigInt({
            period: context.period.code,
            transactionCount: context.transactions.length,
            qrisRevenue: sumBigInt(context.transactions.map((entry) => entry.amount)),
            daily,
          }),
        ),
      )
    },
    {
      name: 'getQrisTransactions',
      description:
        'Mengambil rekap transaksi QRIS periode ini per hari, beserta total dan jumlah transaksinya.',
      schema: EmptyInput,
    },
  )

  const historyTool = tool(
    (input: { limit?: number }) => {
      const limit = input.limit ?? DEFAULT_HISTORY_LIMIT
      return Promise.resolve(
        JSON.stringify(
          serializeBigInt({
            reportHistory: context.reportHistory.slice(-limit),
            scoreHistory: context.scoreHistory.slice(-limit),
          }),
        ),
      )
    },
    {
      name: 'getReportHistory',
      description:
        'Mengambil riwayat laporan dan skor issuer pada periode sebelumnya untuk melihat pola rasio QRIS terhadap laporan.',
      schema: z.object({ limit: z.number().int().positive().max(MAX_HISTORY_LIMIT).optional() }),
    },
  )

  const termsTool = tool(
    async () => {
      if (context.issuer.contractAddress === null) {
        return JSON.stringify({ deployed: false })
      }
      const terms = await readIssuerTerms(context.issuer.contractAddress)
      return JSON.stringify(serializeBigInt({ deployed: true, ...terms }))
    },
    {
      name: 'getOnChainTerms',
      description:
        'Membaca terms on-chain IssuerToken: profitSharingRatio, maxSupply, circulatingSupply, pricePerUnit, dan status aktif.',
      schema: EmptyInput,
    },
  )

  const distributionRecordTool = tool(
    async (input: { period?: string }) => {
      if (context.issuer.contractAddress === null) {
        return JSON.stringify({ deployed: false })
      }
      const period = input.period ?? context.period.code
      const record = await readDistributionRecord(context.issuer.contractAddress, period)
      return JSON.stringify(serializeBigInt({ deployed: true, ...record }))
    },
    {
      name: 'getDistributionRecord',
      description:
        'Membaca catatan distribusi on-chain untuk satu periode, termasuk flag recorded dan akumulasi totalAmount.',
      schema: z.object({ period: z.string().max(MAX_PERIOD_CODE_LENGTH).optional() }),
    },
  )

  return [reportTool, qrisTool, historyTool, termsTool, distributionRecordTool]
}
