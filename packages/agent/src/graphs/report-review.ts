import type { StructuredToolInterface } from '@langchain/core/tools'

import { AIMessage, HumanMessage, SystemMessage, type BaseMessage } from '@langchain/core/messages'
import { Annotation, StateGraph } from '@langchain/langgraph'
import { eq } from 'drizzle-orm'

import {
  attestations,
  financialReports,
  getDb,
  issuerScores,
  type AttestationKind,
} from '@sahih/db'
import {
  FORMULA_VERSION_VERIFICATION,
  serializeBigInt,
  type ReportConsistency,
  type RevenueMetrics,
  type Score,
} from '@sahih/helpers'

import { persistArtifact } from '../artifact.js'
import { recordDecision, ToolCallLogger } from '../audit/index.js'
import { agentConfig } from '../config.js'
import { loadReviewContext, type ReviewContext } from '../data/report.js'
import { GateError } from '../gate/index.js'
import { chatModel } from '../model.js'
import { extractPdfText, isPdf } from '../pdf/extract.js'
import {
  EXTRACT_PDF_SYSTEM_PROMPT,
  extractPdfUserPrompt,
  PdfExtractionSchema,
  type PdfExtraction,
} from '../prompts/extract-pdf.js'
import {
  REVIEW_DECIDE_SYSTEM_PROMPT,
  ReviewDecisionSchema,
  reviewDecideUserPrompt,
  type ReviewDecision,
} from '../prompts/review-decide.js'
import {
  computeReportConsistency,
  computeRevenueMetrics,
  computeScore,
  createReviewToolset,
  gatedSubmit,
  type GatedSubmitResult,
} from '../tools/index.js'

const UNIX_DIVISOR = 1_000
const JSON_INDENT = 2
const JSON_FENCE_PATTERN = /```(?:json)?/g

export interface ReviewArtifactBundle {
  refHash: `0x${string}`
  artifactId: bigint
  metrics: RevenueMetrics
  consistency: ReportConsistency
  score: Score
}

const ReviewState = Annotation.Root({
  reportId: Annotation<bigint>(),
  runId: Annotation<bigint>(),
  context: Annotation<ReviewContext | null>({
    reducer: (_current, update) => update,
    default: () => null,
  }),
  pdfExtraction: Annotation<PdfExtraction | null>({
    reducer: (_current, update) => update,
    default: () => null,
  }),
  decision: Annotation<ReviewDecision | null>({
    reducer: (_current, update) => update,
    default: () => null,
  }),
  artifact: Annotation<ReviewArtifactBundle | null>({
    reducer: (_current, update) => update,
    default: () => null,
  }),
  submissions: Annotation<GatedSubmitResult[]>({
    reducer: (current, update) => [...current, ...update],
    default: () => [],
  }),
  gateRejections: Annotation<string[]>({
    reducer: (current, update) => [...current, ...update],
    default: () => [],
  }),
})

type ReviewStateType = typeof ReviewState.State

function stripJsonFences(content: string): string {
  return content.replace(JSON_FENCE_PATTERN, '').trim()
}

function messageText(message: BaseMessage): string {
  if (typeof message.content === 'string') return message.content
  return message.content
    .map((part) => (part.type === 'text' && typeof part.text === 'string' ? part.text : ''))
    .filter(Boolean)
    .join('\n')
}

function requireContext(state: ReviewStateType): ReviewContext {
  if (state.context === null) throw new Error('review_context_not_loaded')
  return state.context
}

function nowUnix(): number {
  return Math.floor(Date.now() / UNIX_DIVISOR)
}

async function loadReportNode(state: ReviewStateType): Promise<Partial<ReviewStateType>> {
  const context = await loadReviewContext(state.reportId)
  const database = getDb()

  if (context.report.status === 'submitted') {
    await database
      .update(financialReports)
      .set({ status: 'under_review' })
      .where(eq(financialReports.id, state.reportId))
    context.report.status = 'under_review'
  }

  return { context }
}

async function extractPdfNode(state: ReviewStateType): Promise<Partial<ReviewStateType>> {
  const context = requireContext(state)
  const logger = new ToolCallLogger(state.runId)
  const attachment = context.attachments.find((entry) => isPdf(entry.contentType))

  if (attachment === undefined) {
    await logger.logDeterministicStep('extractFromPdf', { attachment: null }, { skipped: true })
    return { pdfExtraction: null }
  }

  const document = await extractPdfText(attachment.storageKey, attachment.filename)
  const response = await chatModel().invoke(
    [
      new SystemMessage(EXTRACT_PDF_SYSTEM_PROMPT),
      new HumanMessage(extractPdfUserPrompt(document.text)),
    ],
    { callbacks: [logger] },
  )

  const parsed = PdfExtractionSchema.safeParse(
    JSON.parse(stripJsonFences(messageText(response))) as unknown,
  )

  const extraction = parsed.success ? parsed.data : null
  await logger.logDeterministicStep(
    'extractFromPdf',
    { filename: attachment.filename, pages: document.pageCount, truncated: document.truncated },
    parsed.success ? extraction : { schemaError: parsed.error.message },
  )

  return { pdfExtraction: extraction }
}

function reviewContextPayload(state: ReviewStateType): string {
  const context = requireContext(state)
  return JSON.stringify(
    serializeBigInt({
      issuerId: context.issuer.issuerId,
      businessName: context.issuer.businessName,
      period: context.period.code,
      report: context.report,
      qrisTransactionCount: context.transactions.length,
      attachments: context.attachments.map((entry) => ({
        filename: entry.filename,
        sha256: entry.sha256,
      })),
      pdfExtraction: state.pdfExtraction,
      priorPeriods: context.reportHistory.length,
    }),
    null,
    JSON_INDENT,
  )
}

async function reviewAndDecideNode(state: ReviewStateType): Promise<Partial<ReviewStateType>> {
  const context = requireContext(state)
  const config = agentConfig()
  const logger = new ToolCallLogger(state.runId)
  const { tools } = createReviewToolset(context, { reportId: state.reportId })
  const toolsByName = new Map<string, StructuredToolInterface>(
    tools.map((entry) => [entry.name, entry]),
  )
  const bound = chatModel().bindTools(tools)

  const messages: BaseMessage[] = [
    new SystemMessage(REVIEW_DECIDE_SYSTEM_PROMPT),
    new HumanMessage(reviewDecideUserPrompt(reviewContextPayload(state))),
  ]

  let finalText = ''
  for (let iteration = 0; iteration < config.maxToolIterations; iteration += 1) {
    const response = await bound.invoke(messages, { callbacks: [logger] })
    messages.push(response)

    const toolCalls = response instanceof AIMessage ? (response.tool_calls ?? []) : []
    if (toolCalls.length === 0) {
      finalText = messageText(response)
      break
    }

    for (const call of toolCalls) {
      const selected = toolsByName.get(call.name)
      if (selected === undefined) {
        messages.push(
          new HumanMessage(`Tool ${call.name} tidak tersedia. Gunakan hanya tool yang diberikan.`),
        )
        continue
      }
      const observation: unknown = await selected.invoke(call, { callbacks: [logger] })
      messages.push(observation as BaseMessage)
    }
  }

  const parsed = ReviewDecisionSchema.safeParse(
    JSON.parse(stripJsonFences(finalText === '' ? '{}' : finalText)) as unknown,
  )

  const decision: ReviewDecision = parsed.success
    ? parsed.data
    : {
        decision: 'rejected',
        reasoning:
          'Keputusan agent tidak bisa diparse sesuai skema, jadi laporan ditolak dan menunggu review manual.',
        concerns: ['unparseable_decision'],
        toolsUsed: [],
      }

  await logger.logDeterministicStep('reviewAndDecide', { iterations: config.maxToolIterations }, decision)
  return { decision }
}

async function buildArtifactNode(state: ReviewStateType): Promise<Partial<ReviewStateType>> {
  const context = requireContext(state)
  const logger = new ToolCallLogger(state.runId)

  const metrics = computeRevenueMetrics(context)
  const consistency = computeReportConsistency(context, metrics)
  const score = computeScore(context, metrics, consistency)

  const payload = {
    reportId: context.report.id,
    issuerId: context.issuer.issuerId,
    period: context.period.code,
    totalRevenue: context.report.totalRevenue,
    cashRevenue: context.report.cashRevenue,
    digitalRevenue: context.report.digitalRevenue,
    notes: context.report.notes,
    attachments: context.attachments.map((entry) => ({
      filename: entry.filename,
      sha256: entry.sha256,
    })),
    qrisSnapshot: context.transactions,
    h1Output: metrics,
    h8Output: consistency,
    h2Output: score,
    pdfExtraction: state.pdfExtraction,
    decision: state.decision,
    versions: FORMULA_VERSION_VERIFICATION,
  }

  const artifact = await persistArtifact({
    kind: 'verification',
    issuerId: context.issuer.id,
    periodId: context.period.id,
    payload,
    versions: FORMULA_VERSION_VERIFICATION,
  })

  await getDb()
    .update(financialReports)
    .set({
      qrisRevenue: metrics.qrisRevenue,
      deviation: consistency.deviation,
      consistencyScore: consistency.consistencyScore,
      flagged: consistency.flagged,
      artifactId: artifact.artifactId,
      reviewedAt: new Date(),
      status: state.decision?.decision === 'approved' ? 'approved' : 'rejected',
    })
    .where(eq(financialReports.id, context.report.id))

  const bundle: ReviewArtifactBundle = {
    refHash: artifact.refHash,
    artifactId: artifact.artifactId,
    metrics,
    consistency,
    score,
  }

  await logger.logDeterministicStep(
    'buildArtifact',
    { reportId: context.report.id },
    { refHash: artifact.refHash, artifactId: artifact.artifactId },
  )

  return { artifact: bundle }
}

async function persistAttestation(
  kind: AttestationKind,
  context: ReviewContext,
  artifactId: bigint,
  result: GatedSubmitResult,
): Promise<bigint | null> {
  const uid = (result.transaction as { attestationUid?: string } | null)?.attestationUid
  const txId = (result.transaction as { txId?: string } | null)?.txId
  if (typeof uid !== 'string') return null

  const [row] = await getDb()
    .insert(attestations)
    .values({
      issuerId: context.issuer.id,
      periodId: context.period.id,
      kind,
      attestationUid: uid,
      artifactId,
      txId: typeof txId === 'string' ? BigInt(txId) : null,
    })
    .onConflictDoNothing()
    .returning({ id: attestations.id })

  return row?.id ?? null
}

async function submitAttestNode(state: ReviewStateType): Promise<Partial<ReviewStateType>> {
  const context = requireContext(state)
  const artifact = state.artifact
  if (artifact === null) throw new Error('artifact_not_built')

  if (state.decision?.decision !== 'approved') {
    return { submissions: [] }
  }

  const logger = new ToolCallLogger(state.runId)
  const submissions: GatedSubmitResult[] = []
  const rejections: string[] = []

  const verificationRequest = {
    method: 'attestVerification' as const,
    issuerId: context.issuer.issuerId,
    period: context.period.code,
    avgRevenue: artifact.metrics.avgRevenue,
    volatilityIndex: artifact.metrics.volatilityIndex,
    dataRefHash: artifact.refHash,
    timestamp: nowUnix(),
  }

  try {
    const result = await gatedSubmit(verificationRequest, { reportId: state.reportId })
    submissions.push(result)
    await logger.logDeterministicStep(
      'submitTransaction:attestVerification',
      serializeBigInt(verificationRequest),
      result,
      result.gateVerdict,
    )
    if (result.submitted) {
      await persistAttestation('verification', context, artifact.artifactId, result)
    }
  } catch (cause) {
    if (!(cause instanceof GateError)) throw cause
    rejections.push(cause.message)
    await logger.logDeterministicStep(
      'submitTransaction:attestVerification',
      serializeBigInt(verificationRequest),
      { rejected: true, message: cause.message },
      cause.verdict,
    )
    return { submissions, gateRejections: rejections }
  }

  const scoreRequest = {
    method: 'attestScore' as const,
    issuerId: context.issuer.issuerId,
    score: artifact.score.score,
    scoringMethodVersion: artifact.score.scoringMethodVersion,
    period: context.period.code,
    timestamp: nowUnix(),
  }

  try {
    const result = await gatedSubmit(scoreRequest, { reportId: state.reportId })
    submissions.push(result)
    await logger.logDeterministicStep(
      'submitTransaction:attestScore',
      serializeBigInt(scoreRequest),
      result,
      result.gateVerdict,
    )
    const attestationId = result.submitted
      ? await persistAttestation('score', context, artifact.artifactId, result)
      : null

    await getDb()
      .insert(issuerScores)
      .values({
        issuerId: context.issuer.id,
        periodId: context.period.id,
        score: artifact.score.score,
        avgRevenue: artifact.metrics.avgRevenue,
        volatilityIndex: artifact.metrics.volatilityIndex,
        consistencyScore: artifact.consistency.consistencyScore,
        deviation: artifact.consistency.deviation,
        scoringMethodVersion: artifact.score.scoringMethodVersion,
        attestationId,
      })
      .onConflictDoNothing()
  } catch (cause) {
    if (!(cause instanceof GateError)) throw cause
    rejections.push(cause.message)
    await logger.logDeterministicStep(
      'submitTransaction:attestScore',
      serializeBigInt(scoreRequest),
      { rejected: true, message: cause.message },
      cause.verdict,
    )
  }

  return { submissions, gateRejections: rejections }
}

async function logDecisionNode(state: ReviewStateType): Promise<Partial<ReviewStateType>> {
  const context = requireContext(state)
  const decision = state.decision
  if (decision === null) throw new Error('decision_missing')

  await recordDecision(state.runId, decision.decision, decision.reasoning, decision.concerns)

  const attested =
    decision.decision === 'approved' &&
    state.submissions.length > 0 &&
    state.submissions.every((entry) => entry.submitted) &&
    state.gateRejections.length === 0

  if (attested) {
    await getDb()
      .update(financialReports)
      .set({ status: 'attested' })
      .where(eq(financialReports.id, context.report.id))
  }

  return {}
}

export const reportReviewGraph = new StateGraph(ReviewState)
  .addNode('loadReport', loadReportNode)
  .addNode('extractFromPdf', extractPdfNode)
  .addNode('reviewAndDecide', reviewAndDecideNode)
  .addNode('buildArtifact', buildArtifactNode)
  .addNode('submitAttest', submitAttestNode)
  .addNode('logDecision', logDecisionNode)
  .addEdge('__start__', 'loadReport')
  .addEdge('loadReport', 'extractFromPdf')
  .addEdge('extractFromPdf', 'reviewAndDecide')
  .addEdge('reviewAndDecide', 'buildArtifact')
  .addEdge('buildArtifact', 'submitAttest')
  .addEdge('submitAttest', 'logDecision')
  .addEdge('logDecision', '__end__')
  .compile()

// eslint-disable-next-line sonarjs/redundant-type-aliases -- nama publik yang di-reexport lewat index.ts; menghapusnya mengubah API paket.
export type ReviewGraphResult = ReviewStateType
