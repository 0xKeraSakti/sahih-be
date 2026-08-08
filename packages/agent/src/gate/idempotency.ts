import { eq } from 'drizzle-orm'

import {
  readAttestationUid,
  readDistributionRecord,
  readIsBatchRecorded,
  type TxRequest,
} from '@sahih/chain'
import { financialReports, getDb } from '@sahih/db'

import type { GateCheckResult } from './errors.js'

const ZERO_UID = '0x0000000000000000000000000000000000000000000000000000000000000000'

export interface IdempotencyContext {
  reportId?: bigint
  allowAttestationOverwrite?: boolean
}

function passed(detail: string): GateCheckResult {
  return { check: 'idempotency', scope: 'hackathon', status: 'passed', detail }
}

function failed(detail: string): GateCheckResult {
  return { check: 'idempotency', scope: 'hackathon', status: 'failed', detail }
}

async function reportNotYetAttested(reportId: bigint): Promise<GateCheckResult | null> {
  const rows = await getDb()
    .select({ status: financialReports.status })
    .from(financialReports)
    .where(eq(financialReports.id, reportId))
    .limit(1)

  const status = rows[0]?.status
  if (status === 'attested') {
    return failed(`report ${reportId.toString()} is already attested in the database`)
  }
  return null
}

async function checkAttestation(
  kind: 'verification' | 'score' | 'distribution',
  issuerId: string,
  period: string,
  context: IdempotencyContext,
): Promise<GateCheckResult> {
  const existing = await readAttestationUid(kind, issuerId, period)
  if (existing !== ZERO_UID && context.allowAttestationOverwrite !== true) {
    return failed(`${kind} attestation for ${issuerId} ${period} already exists at ${existing}`)
  }
  return passed(`no ${kind} attestation recorded yet for ${issuerId} ${period}`)
}

export async function checkIdempotency(
  request: TxRequest,
  context: IdempotencyContext = {},
): Promise<GateCheckResult> {
  if (context.reportId !== undefined) {
    const reportVerdict = await reportNotYetAttested(context.reportId)
    if (reportVerdict !== null) return reportVerdict
  }

  switch (request.method) {
    case 'attestVerification':
      return checkAttestation('verification', request.issuerId, request.period, context)
    case 'attestScore':
      return checkAttestation('score', request.issuerId, request.period, context)
    case 'attestDistribution':
      return checkAttestation('distribution', request.issuerId, request.period, context)
    case 'recordDistribution': {
      const recorded = await readIsBatchRecorded(request.issuerContract, request.period, 0n)
      return recorded
        ? failed(`batch 0 for ${request.issuerContract} ${request.period} is already recorded`)
        : passed(`batch 0 for ${request.issuerContract} ${request.period} is unrecorded`)
    }
    case 'recordDistributionBatch': {
      const batchIndex = BigInt(request.batchIndex)
      const recorded = await readIsBatchRecorded(
        request.issuerContract,
        request.period,
        batchIndex,
      )
      if (recorded) {
        return failed(
          `batch ${request.batchIndex} for ${request.issuerContract} ${request.period} is already recorded`,
        )
      }
      const record = await readDistributionRecord(request.issuerContract, request.period)
      return passed(
        `batch ${request.batchIndex} unrecorded, period accumulated ${record.totalAmount.toString()} so far`,
      )
    }
    case 'createIssuerToken':
      return passed('factory reverts IssuerAlreadyRegistered on a duplicate issuerId')
    case 'purchaseTokens':
      return passed(`paymentSource ${request.paymentSource} must be unique in the purchases table`)
    case 'setPurchasePaused':
      return passed('pause state is idempotent by nature')
    default:
      return failed('unknown method')
  }
}
