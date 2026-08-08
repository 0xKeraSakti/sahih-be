import { attesterAbi, distributionAbi, factoryAbi, issuerTokenAbi } from '@sahih/chain/abi'
import { createConfig, factory } from 'ponder'
import { getAbiItem } from 'viem'

const CHAIN_ID = Number(process.env.CHAIN_ID ?? 84532)
const FACTORY_START_BLOCK = Number(process.env.FACTORY_START_BLOCK ?? 0)
const DISTRIBUTION_START_BLOCK = Number(process.env.DISTRIBUTION_START_BLOCK ?? FACTORY_START_BLOCK)
const ATTESTER_START_BLOCK = Number(process.env.ATTESTER_START_BLOCK ?? FACTORY_START_BLOCK)

export default createConfig({
  database: {
    kind: 'postgres',
    connectionString: process.env.DATABASE_URL,
  },
  chains: {
    baseSepolia: {
      id: CHAIN_ID,
      rpc: process.env.BASE_SEPOLIA_RPC_URL,
    },
  },
  contracts: {
    Factory: {
      abi: factoryAbi,
      chain: 'baseSepolia',
      address: process.env.FACTORY_ADDRESS as `0x${string}`,
      startBlock: FACTORY_START_BLOCK,
    },
    IssuerToken: {
      abi: issuerTokenAbi,
      chain: 'baseSepolia',
      address: factory({
        address: process.env.FACTORY_ADDRESS as `0x${string}`,
        event: getAbiItem({ abi: factoryAbi, name: 'IssuerTokenCreated' }),
        parameter: 'contractAddress',
      }),
      startBlock: FACTORY_START_BLOCK,
    },
    Distribution: {
      abi: distributionAbi,
      chain: 'baseSepolia',
      address: process.env.DISTRIBUTION_PROXY as `0x${string}`,
      startBlock: DISTRIBUTION_START_BLOCK,
    },
    Attester: {
      abi: attesterAbi,
      chain: 'baseSepolia',
      address: process.env.ATTESTER_PROXY as `0x${string}`,
      startBlock: ATTESTER_START_BLOCK,
    },
  },
})
