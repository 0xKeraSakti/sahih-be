import { paginate, type Paginated } from '../http/response.js'
import { findIssuerHolders, getIssuerHolderSummary } from '../repositories/index.js'

export interface IssuerHolder {
  holderAddress: string
  balance: string
  firstPurchaseAt: Date | null
  totalReceived: string
  lastSyncedBlock: string | null
}

export interface IssuerHolderSummary {
  holderCount: number
  circulatingSupply: string
  totalDistributed: string
}

export interface IssuerHoldersPage extends Paginated<IssuerHolder> {
  summary: IssuerHolderSummary
}

export async function listIssuerHolders(
  issuerRowId: bigint,
  page: number,
  limit: number,
): Promise<IssuerHoldersPage> {
  const [rows, summary] = await Promise.all([
    findIssuerHolders(issuerRowId, page, limit),
    getIssuerHolderSummary(issuerRowId),
  ])

  const items = rows.map((row) => ({
    holderAddress: row.holderAddress,
    balance: row.balance.toString(),
    firstPurchaseAt: row.firstPurchaseAt,
    totalReceived: row.totalReceived,
    lastSyncedBlock: row.lastSyncedBlock?.toString() ?? null,
  }))

  return { ...paginate(items, page, limit), summary }
}
