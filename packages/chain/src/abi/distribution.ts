export const distributionAbi = [
  {
    type: 'function',
    name: 'recordDistribution',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'issuerContract', type: 'address' },
      { name: 'period', type: 'string' },
      {
        name: 'distributions',
        type: 'tuple[]',
        components: [
          { name: 'holderAddress', type: 'address' },
          { name: 'amount', type: 'uint256' },
        ],
      },
      { name: 'totalAmount', type: 'uint256' },
      { name: 'calculationRefHash', type: 'bytes32' },
    ],
    outputs: [],
  },
  {
    type: 'function',
    name: 'recordDistributionBatch',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'issuerContract', type: 'address' },
      { name: 'period', type: 'string' },
      {
        name: 'distributions',
        type: 'tuple[]',
        components: [
          { name: 'holderAddress', type: 'address' },
          { name: 'amount', type: 'uint256' },
        ],
      },
      { name: 'totalAmount', type: 'uint256' },
      { name: 'calculationRefHash', type: 'bytes32' },
      { name: 'batchIndex', type: 'uint256' },
    ],
    outputs: [],
  },
  {
    type: 'function',
    name: 'paymentToken',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'address' }],
  },
  {
    type: 'function',
    name: 'MAX_HOLDERS_PER_DISTRIBUTION',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'getDistributionRecord',
    stateMutability: 'view',
    inputs: [
      { name: 'issuerContract', type: 'address' },
      { name: 'period', type: 'string' },
    ],
    outputs: [
      {
        name: '',
        type: 'tuple',
        components: [
          { name: 'period', type: 'string' },
          { name: 'totalAmount', type: 'uint256' },
          { name: 'distributedAt', type: 'uint256' },
          { name: 'calculationRefHash', type: 'bytes32' },
          { name: 'recorded', type: 'bool' },
        ],
      },
    ],
  },
  {
    type: 'function',
    name: 'isBatchRecorded',
    stateMutability: 'view',
    inputs: [
      { name: 'issuerContract', type: 'address' },
      { name: 'period', type: 'string' },
      { name: 'batchIndex', type: 'uint256' },
    ],
    outputs: [{ name: '', type: 'bool' }],
  },
  {
    type: 'function',
    name: 'totalDistributedByIssuer',
    stateMutability: 'view',
    inputs: [{ name: 'issuerContract', type: 'address' }],
    outputs: [{ name: '', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'getRecordedPeriodCount',
    stateMutability: 'view',
    inputs: [{ name: 'issuerContract', type: 'address' }],
    outputs: [{ name: '', type: 'uint256' }],
  },
  {
    type: 'event',
    name: 'Distributed',
    inputs: [
      { name: 'issuerContract', type: 'address', indexed: true },
      { name: 'periodHash', type: 'bytes32', indexed: true },
      { name: 'period', type: 'string', indexed: false },
      { name: 'totalAmount', type: 'uint256', indexed: false },
      { name: 'batchIndex', type: 'uint256', indexed: false },
      { name: 'timestamp', type: 'uint256', indexed: false },
    ],
  },
] as const
