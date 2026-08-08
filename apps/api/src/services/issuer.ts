import { readIssuerTerms, readRemainingSupply } from '@sahih/chain'

import { notFound } from '../http/errors.js'
import {
  findAttestationsByIssuer,
  findDistributionSeries,
  findIssuerByPublicId,
  findLatestScore,
  findPublicIssuers,
  findRevenueSeries,
  findScoreSeries,
  getHoldingSummary,
  type IssuerRow,
  type PublicIssuerFilter,
} from '../repositories/index.js'

export type IssuerListFilter = PublicIssuerFilter

export async function listIssuers(filter: IssuerListFilter) {
  return findPublicIssuers(filter)
}

async function issuerByPublicId(issuerIdString: string): Promise<IssuerRow> {
  const issuer = await findIssuerByPublicId(issuerIdString)
  if (issuer === null) {
    throw notFound('issuer_not_found', `Issuer ${issuerIdString} tidak ditemukan.`)
  }
  return issuer
}

async function readOnChainState(contractAddress: string | null) {
  if (contractAddress === null) return { onChainTerms: null, remainingSupply: null }

  try {
    const address = contractAddress as `0x${string}`
    const terms = await readIssuerTerms(address)
    const remaining = await readRemainingSupply(address)
    return {
      onChainTerms: {
        profitSharingRatio: terms.profitSharingRatio.toString(),
        maxSupply: terms.maxSupply.toString(),
        circulatingSupply: terms.circulatingSupply.toString(),
        pricePerUnit: terms.pricePerUnit.toString(),
        distributionPeriod: terms.distributionPeriod,
        transferRestricted: terms.transferRestricted,
        active: terms.active,
      } as Record<string, unknown>,
      remainingSupply: remaining.toString(),
    }
  } catch {
    return { onChainTerms: null, remainingSupply: null }
  }
}

export async function getIssuerProfile(issuerIdString: string) {
  const issuer = await issuerByPublicId(issuerIdString)
  const [latestScore, indexedSupply, chainState] = await Promise.all([
    findLatestScore(issuer.id),
    getHoldingSummary(issuer.id),
    readOnChainState(issuer.contractAddress),
  ])

  return {
    issuerId: issuer.issuerId,
    businessName: issuer.businessName,
    category: issuer.category,
    city: issuer.city,
    province: issuer.province,
    description: issuer.description,
    contractAddress: issuer.contractAddress,
    pricePerUnit: issuer.pricePerUnit,
    maxSupply: issuer.maxSupply,
    profitSharingRatio: issuer.profitSharingRatio,
    isActive: issuer.isActive,
    deployedAt: issuer.deployedAt,
    latestScore,
    indexedSupply,
    onChainTerms: chainState.onChainTerms,
    remainingSupply: chainState.remainingSupply,
  }
}

export async function getIssuerPerformance(
  issuerIdString: string,
  fromDate?: string,
  toDate?: string,
) {
  const issuer = await issuerByPublicId(issuerIdString)
  const [scoreSeries, revenueSeries, distributionSeries] = await Promise.all([
    findScoreSeries(issuer.id, fromDate, toDate),
    findRevenueSeries(issuer.id, fromDate, toDate),
    findDistributionSeries(issuer.id),
  ])

  return { issuerId: issuer.issuerId, scoreSeries, revenueSeries, distributionSeries }
}

export async function getIssuerAttestations(issuerIdString: string) {
  const issuer = await issuerByPublicId(issuerIdString)
  const attestations = await findAttestationsByIssuer(issuer.id)
  return { issuerId: issuer.issuerId, attestations }
}

export async function requireIssuerByPublicId(issuerIdString: string): Promise<IssuerRow> {
  return issuerByPublicId(issuerIdString)
}
