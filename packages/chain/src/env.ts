import { z } from 'zod'

const HexAddress = z.string().regex(/^0x[a-fA-F0-9]{40}$/)
const HexBytes32 = z.string().regex(/^0x[a-fA-F0-9]{64}$/)
const HexPrivateKey = z.string().regex(/^0x[a-fA-F0-9]{64}$/)

const DEFAULT_TX_CONFIRMATIONS = 2

const ChainEnv = z.object({
  BASE_SEPOLIA_RPC_URL: z.string().url(),
  CHAIN_ID: z.coerce.number().int().positive(),
  OPERATOR_PRIVATE_KEY: HexPrivateKey,
  FACTORY_ADDRESS: HexAddress,
  DISTRIBUTION_PROXY: HexAddress,
  ATTESTER_PROXY: HexAddress,
  PAYMENT_TOKEN_ADDRESS: HexAddress,
  TX_CONFIRMATIONS: z.coerce.number().int().positive().default(DEFAULT_TX_CONFIRMATIONS),
})

export interface ChainConfig {
  rpcUrl: string
  chainId: number
  operatorPrivateKey: `0x${string}`
  factoryAddress: `0x${string}`
  distributionProxy: `0x${string}`
  attesterProxy: `0x${string}`
  paymentTokenAddress: `0x${string}`
  confirmations: number
}

let cached: ChainConfig | null = null

export function chainConfig(): ChainConfig {
  if (cached !== null) return cached
  const parsed = ChainEnv.parse(process.env)
  cached = {
    rpcUrl: parsed.BASE_SEPOLIA_RPC_URL,
    chainId: parsed.CHAIN_ID,
    operatorPrivateKey: parsed.OPERATOR_PRIVATE_KEY as `0x${string}`,
    factoryAddress: parsed.FACTORY_ADDRESS as `0x${string}`,
    distributionProxy: parsed.DISTRIBUTION_PROXY as `0x${string}`,
    attesterProxy: parsed.ATTESTER_PROXY as `0x${string}`,
    paymentTokenAddress: parsed.PAYMENT_TOKEN_ADDRESS as `0x${string}`,
    confirmations: parsed.TX_CONFIRMATIONS,
  }
  return cached
}

export const SchemaEnv = z.object({
  VERIFICATION_SCHEMA_UID: HexBytes32,
  SCORE_SCHEMA_UID: HexBytes32,
  DISTRIBUTION_SCHEMA_UID: HexBytes32,
})
