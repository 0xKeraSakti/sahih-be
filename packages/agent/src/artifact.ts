import { keccak256, stringToHex } from 'viem'

import { calculationArtifacts, getDb, type ArtifactKind } from '@sahih/db'
import { serializeBigInt } from '@sahih/helpers'

export interface ArtifactRecord {
  artifactId: bigint
  refHash: `0x${string}`
  payload: Record<string, unknown>
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize)
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([, entry]) => entry !== undefined)
        .sort(([left], [right]) => (left < right ? -1 : 1))
        .map(([key, entry]) => [key, canonicalize(entry)]),
    )
  }
  return value
}

export function canonicalJson(payload: unknown): string {
  return JSON.stringify(canonicalize(serializeBigInt(payload)))
}

export function hashArtifact(payload: unknown): `0x${string}` {
  return keccak256(stringToHex(canonicalJson(payload)))
}

export interface PersistArtifactInput {
  kind: ArtifactKind
  issuerId: bigint
  periodId: bigint
  payload: unknown
  versions: Record<string, string>
  snapshotBlock?: bigint | null
}

export async function persistArtifact(input: PersistArtifactInput): Promise<ArtifactRecord> {
  const payload = serializeBigInt(input.payload) as Record<string, unknown>
  const refHash = hashArtifact(input.payload)
  const database = getDb()

  const [row] = await database
    .insert(calculationArtifacts)
    .values({
      kind: input.kind,
      issuerId: input.issuerId,
      periodId: input.periodId,
      refHash,
      payload,
      versions: input.versions,
      snapshotBlock: input.snapshotBlock ?? null,
    })
    .onConflictDoUpdate({
      target: calculationArtifacts.refHash,
      set: { payload, versions: input.versions },
    })
    .returning({ id: calculationArtifacts.id })

  if (row === undefined) throw new Error('failed_to_persist_artifact')
  return { artifactId: row.id, refHash, payload }
}
