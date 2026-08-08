import { ALLOWED_METHODS, isAllowedMethod } from '@sahih/chain'

import type { GateCheckResult } from './errors.js'

export const FORBIDDEN_ADMIN_METHODS = [
  'rescueTokens',
  'setPaymentToken',
  'setIssuerStatus',
  'setTokenImplementation',
  'setTokenRoles',
  'setTransferWhitelist',
  'setTransferRestricted',
  'setIssuerWallet',
  'setSchemas',
  'setEAS',
  'setActive',
  'upgradeToAndCall',
  'grantRole',
  'revokeRole',
  'renounceRole',
] as const

export function checkWhitelist(method: unknown): GateCheckResult {
  if (typeof method !== 'string') {
    return {
      check: 'whitelist',
      scope: 'hackathon',
      status: 'failed',
      detail: 'method is not a string',
    }
  }

  if (!isAllowedMethod(method)) {
    return {
      check: 'whitelist',
      scope: 'hackathon',
      status: 'failed',
      detail: `${method} is outside the allowed set [${ALLOWED_METHODS.join(', ')}]`,
    }
  }

  return {
    check: 'whitelist',
    scope: 'hackathon',
    status: 'passed',
    detail: `${method} is whitelisted`,
  }
}
