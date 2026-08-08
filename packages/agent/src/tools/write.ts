import { tool } from '@langchain/core/tools'
import { z } from 'zod'

import { submitTransaction, type TxRequestInput, type TxResult } from '@sahih/chain'
import { ALLOWED_METHODS } from '@sahih/chain'
import { serializeBigInt } from '@sahih/helpers'

import { agentConfig } from '../config.js'
import { GateError, runGate, type GateVerdict, type IdempotencyContext } from '../gate/index.js'

export const SubmitTransactionToolSchema = z.object({
  method: z.enum(ALLOWED_METHODS),
  args: z.record(z.unknown()),
})

export interface GatedSubmitResult {
  submitted: boolean
  dryRun: boolean
  gateVerdict: GateVerdict
  method: string
  request: Record<string, unknown>
  transaction: Record<string, unknown> | null
}

export async function gatedSubmit(
  raw: TxRequestInput,
  context: IdempotencyContext = {},
): Promise<GatedSubmitResult> {
  const { request, verdict } = await runGate(raw, context)
  const serializedRequest = serializeBigInt(request) as Record<string, unknown>

  if (agentConfig().dryRun) {
    return {
      submitted: false,
      dryRun: true,
      gateVerdict: verdict,
      method: request.method,
      request: serializedRequest,
      transaction: null,
    }
  }

  const result: TxResult = await submitTransaction(request)

  return {
    submitted: true,
    dryRun: false,
    gateVerdict: verdict,
    method: request.method,
    request: serializedRequest,
    transaction: serializeBigInt(result) as Record<string, unknown>,
  }
}

export function createSubmitTransactionTool(context: IdempotencyContext = {}) {
  return tool(
    async (input: z.infer<typeof SubmitTransactionToolSchema>) => {
      try {
        const result = await gatedSubmit(
          { method: input.method, ...input.args } as TxRequestInput,
          context,
        )
        return JSON.stringify(result)
      } catch (cause) {
        if (cause instanceof GateError) {
          return JSON.stringify({
            submitted: false,
            rejectedBy: cause.check,
            message: cause.message,
            gateVerdict: cause.verdict,
          })
        }
        throw cause
      }
    },
    {
      name: 'submitTransaction',
      description: [
        'H9. Satu-satunya tool yang punya efek samping. Mengirim transaksi on-chain',
        'lewat gerbang: whitelist method dan idempotency dicek dulu, dan transaksi',
        'ditolak kalau salah satu gagal. Nominal dikirim sebagai string angka bulat.',
      ].join(' '),
      schema: SubmitTransactionToolSchema,
    },
  )
}
