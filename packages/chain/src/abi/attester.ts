export const attesterAbi = [
  {
    type: 'function',
    name: 'attestVerification',
    stateMutability: 'nonpayable',
    inputs: [
      {
        name: 'payload',
        type: 'tuple',
        components: [
          { name: 'issuerId', type: 'string' },
          { name: 'period', type: 'string' },
          { name: 'avgRevenue', type: 'uint256' },
          { name: 'volatilityIndex', type: 'uint8' },
          { name: 'dataRefHash', type: 'bytes32' },
          { name: 'timestamp', type: 'uint256' },
        ],
      },
    ],
    outputs: [{ name: '', type: 'bytes32' }],
  },
  {
    type: 'function',
    name: 'attestScore',
    stateMutability: 'nonpayable',
    inputs: [
      {
        name: 'payload',
        type: 'tuple',
        components: [
          { name: 'issuerId', type: 'string' },
          { name: 'score', type: 'uint256' },
          { name: 'scoringMethodVersion', type: 'string' },
          { name: 'period', type: 'string' },
          { name: 'timestamp', type: 'uint256' },
        ],
      },
    ],
    outputs: [{ name: '', type: 'bytes32' }],
  },
  {
    type: 'function',
    name: 'attestDistribution',
    stateMutability: 'nonpayable',
    inputs: [
      {
        name: 'payload',
        type: 'tuple',
        components: [
          { name: 'issuerId', type: 'string' },
          { name: 'period', type: 'string' },
          { name: 'totalAmount', type: 'uint256' },
          { name: 'calculationRefHash', type: 'bytes32' },
          { name: 'timestamp', type: 'uint256' },
        ],
      },
    ],
    outputs: [{ name: '', type: 'bytes32' }],
  },
  {
    type: 'function',
    name: 'getAttestationUID',
    stateMutability: 'view',
    inputs: [
      { name: 'kind', type: 'uint8' },
      { name: 'issuerId', type: 'string' },
      { name: 'period', type: 'string' },
    ],
    outputs: [{ name: '', type: 'bytes32' }],
  },
  {
    type: 'event',
    name: 'VerificationAttested',
    inputs: [
      { name: 'issuerIdHash', type: 'bytes32', indexed: true },
      { name: 'attestationUID', type: 'bytes32', indexed: true },
      { name: 'issuerId', type: 'string', indexed: false },
      { name: 'period', type: 'string', indexed: false },
    ],
  },
  {
    type: 'event',
    name: 'ScoreAttested',
    inputs: [
      { name: 'issuerIdHash', type: 'bytes32', indexed: true },
      { name: 'attestationUID', type: 'bytes32', indexed: true },
      { name: 'issuerId', type: 'string', indexed: false },
      { name: 'period', type: 'string', indexed: false },
    ],
  },
  {
    type: 'event',
    name: 'DistributionAttested',
    inputs: [
      { name: 'issuerIdHash', type: 'bytes32', indexed: true },
      { name: 'attestationUID', type: 'bytes32', indexed: true },
      { name: 'issuerId', type: 'string', indexed: false },
      { name: 'period', type: 'string', indexed: false },
    ],
  },
] as const

export const ATTESTATION_KIND = {
  verification: 0,
  score: 1,
  distribution: 2,
} as const

export type AttestationKindName = keyof typeof ATTESTATION_KIND
