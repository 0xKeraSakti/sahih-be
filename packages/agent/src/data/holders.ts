import { and, asc, eq, gt, inArray } from 'drizzle-orm'

import {
  accounts,
  financialReports,
  getDb,
  holdings,
  issuers,
  periods,
} from '@sahih/db'

export interface DistributionContext {
  issuer: {
    id: bigint
    issuerId: string
    businessName: string
    contractAddress: `0x${string}`
  }
  period: {
    id: bigint
    code: string
  }
  report: {
    id: bigint
    totalRevenue: bigint
  }
  holders: { address: `0x${string}`; accountId: bigint | null }[]
}

export async function loadDistributionContext(
  issuerIdString: string,
  periodCode: string,
): Promise<DistributionContext> {
  const database = getDb()

  const issuerRows = await database
    .select({
      id: issuers.id,
      issuerId: issuers.issuerId,
      businessName: issuers.businessName,
      contractAddress: issuers.contractAddress,
    })
    .from(issuers)
    .where(eq(issuers.issuerId, issuerIdString))
    .limit(1)

  const issuer = issuerRows[0]
  if (issuer === undefined) throw new Error(`issuer_not_found:${issuerIdString}`)
  if (issuer.contractAddress === null) throw new Error(`issuer_token_not_deployed:${issuerIdString}`)

  const periodRows = await database
    .select({ id: periods.id, code: periods.code })
    .from(periods)
    .where(eq(periods.code, periodCode))
    .limit(1)

  const period = periodRows[0]
  if (period === undefined) throw new Error(`period_not_found:${periodCode}`)

  const reportRows = await database
    .select({ id: financialReports.id, totalRevenue: financialReports.totalRevenue })
    .from(financialReports)
    .where(
      and(
        eq(financialReports.issuerId, issuer.id),
        eq(financialReports.periodId, period.id),
        inArray(financialReports.status, ['approved', 'attested']),
      ),
    )
    .limit(1)

  const report = reportRows[0]
  if (report === undefined) {
    throw new Error(`no_approved_report:${issuerIdString}:${periodCode}`)
  }

  const holderRows = await database
    .select({
      holderAddress: holdings.holderAddress,
      accountId: holdings.accountId,
    })
    .from(holdings)
    .innerJoin(accounts, eq(accounts.id, holdings.accountId))
    .where(and(eq(holdings.issuerId, issuer.id), gt(holdings.balance, 0n)))
    .orderBy(asc(holdings.holderAddress))

  return {
    issuer: {
      id: issuer.id,
      issuerId: issuer.issuerId,
      businessName: issuer.businessName,
      contractAddress: issuer.contractAddress as `0x${string}`,
    },
    period,
    report,
    holders: holderRows.map((entry) => ({
      address: entry.holderAddress.toLowerCase() as `0x${string}`,
      accountId: entry.accountId,
    })),
  }
}
