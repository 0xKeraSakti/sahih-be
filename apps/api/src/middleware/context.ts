import type { AccountRole } from '@sahih/db'

import type { SessionIdentity } from '../services/auth.js'

export interface ApiVariables {
  requestId: string
  session: SessionIdentity | null
  issuerRowId: bigint | null
  issuerIdString: string | null
}

export interface ApiEnv { Variables: ApiVariables }

export const ROLE_INVESTOR: AccountRole = 'investor'
export const ROLE_ISSUER: AccountRole = 'issuer'
export const ROLE_ADMIN: AccountRole = 'admin'
