export const factoryAbi = [
  {
    type: 'function',
    name: 'createIssuerToken',
    stateMutability: 'nonpayable',
    inputs: [
      {
        name: 'params',
        type: 'tuple',
        components: [
          { name: 'issuerId', type: 'string' },
          { name: 'tokenName', type: 'string' },
          { name: 'tokenSymbol', type: 'string' },
          { name: 'totalSupply', type: 'uint256' },
          { name: 'pricePerUnit', type: 'uint256' },
          { name: 'profitSharingRatio', type: 'uint256' },
          { name: 'distributionPeriod', type: 'string' },
          { name: 'transferRestricted', type: 'bool' },
          { name: 'issuerWallet', type: 'address' },
        ],
      },
    ],
    outputs: [
      { name: 'contractAddress', type: 'address' },
      { name: 'deployedAt', type: 'uint256' },
    ],
  },
  {
    type: 'function',
    name: 'issuerContracts',
    stateMutability: 'view',
    inputs: [{ name: 'issuerId', type: 'string' }],
    outputs: [{ name: '', type: 'address' }],
  },
  {
    type: 'function',
    name: 'getIssuerContract',
    stateMutability: 'view',
    inputs: [{ name: 'issuerId', type: 'string' }],
    outputs: [
      { name: 'contractAddress', type: 'address' },
      { name: 'deployedAt', type: 'uint256' },
      { name: 'active', type: 'bool' },
    ],
  },
  {
    type: 'function',
    name: 'getIssuerMeta',
    stateMutability: 'view',
    inputs: [{ name: 'contractAddress', type: 'address' }],
    outputs: [
      {
        name: '',
        type: 'tuple',
        components: [
          { name: 'issuerId', type: 'string' },
          { name: 'deployedAt', type: 'uint256' },
          { name: 'active', type: 'bool' },
        ],
      },
    ],
  },
  {
    type: 'function',
    name: 'totalIssuers',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'listAllIssuers',
    stateMutability: 'view',
    inputs: [
      { name: 'page', type: 'uint256' },
      { name: 'limit', type: 'uint256' },
    ],
    outputs: [
      {
        name: 'issuers',
        type: 'tuple[]',
        components: [
          { name: 'issuerId', type: 'string' },
          { name: 'contractAddress', type: 'address' },
        ],
      },
      { name: 'totalCount', type: 'uint256' },
    ],
  },
  {
    type: 'event',
    name: 'IssuerTokenCreated',
    inputs: [
      { name: 'issuerIdHash', type: 'bytes32', indexed: true },
      { name: 'contractAddress', type: 'address', indexed: true },
      { name: 'issuerId', type: 'string', indexed: false },
      { name: 'timestamp', type: 'uint256', indexed: false },
    ],
  },
] as const
