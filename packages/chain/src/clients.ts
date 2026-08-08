import {
  createPublicClient,
  createWalletClient,
  http,
  type HttpTransport,
  type PublicClient,
  type WalletClient,
} from 'viem'
import { privateKeyToAccount, type PrivateKeyAccount } from 'viem/accounts'
import { base, baseSepolia } from 'viem/chains'

import { chainConfig } from './env.js'

const BASE_MAINNET_ID = 8453

function activeChain() {
  return chainConfig().chainId === BASE_MAINNET_ID ? base : baseSepolia
}

type ActiveChain = typeof base | typeof baseSepolia

export type SahihPublicClient = PublicClient<HttpTransport, ActiveChain>
export type SahihWalletClient = WalletClient<HttpTransport, ActiveChain, PrivateKeyAccount>

function buildPublicClient(): SahihPublicClient {
  return createPublicClient({
    chain: activeChain(),
    transport: http(chainConfig().rpcUrl),
  })
}

function buildWalletClient(): SahihWalletClient {
  return createWalletClient({
    account: privateKeyToAccount(chainConfig().operatorPrivateKey),
    chain: activeChain(),
    transport: http(chainConfig().rpcUrl),
  })
}

let publicSingleton: SahihPublicClient | null = null
let walletSingleton: SahihWalletClient | null = null

export function publicClient(): SahihPublicClient {
  publicSingleton ??= buildPublicClient()
  return publicSingleton
}

export function walletClient(): SahihWalletClient {
  walletSingleton ??= buildWalletClient()
  return walletSingleton
}

export function operatorAccount() {
  return privateKeyToAccount(chainConfig().operatorPrivateKey)
}

export function operatorAddress(): `0x${string}` {
  return operatorAccount().address
}
