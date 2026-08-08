import { z } from 'zod'

const DEFAULT_MAX_TOOL_ITERATIONS = 8
const DEFAULT_MAX_PDF_CHARS = 20_000
const DEFAULT_MAX_PDF_PAGES = 15

const AgentEnv = z.object({
  DEEPSEEK_API_KEY: z.string().min(1),
  DEEPSEEK_BASE_URL: z.string().url().default('https://api.deepseek.com/v1'),
  DEEPSEEK_MODEL: z.string().min(1).default('deepseek-chat'),
  AGENT_DRY_RUN: z
    .enum(['true', 'false'])
    .default('true')
    .transform((value) => value === 'true'),
  AGENT_MAX_TOOL_ITERATIONS: z.coerce
    .number()
    .int()
    .positive()
    .default(DEFAULT_MAX_TOOL_ITERATIONS),
  AGENT_MAX_PDF_CHARS: z.coerce.number().int().positive().default(DEFAULT_MAX_PDF_CHARS),
  AGENT_MAX_PDF_PAGES: z.coerce.number().int().positive().default(DEFAULT_MAX_PDF_PAGES),
  AGENT_EXPOSE_WRITE_TOOL: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  UPLOAD_DIR: z.string().min(1).default('./storage/uploads'),
})

export interface AgentConfig {
  apiKey: string
  baseUrl: string
  model: string
  dryRun: boolean
  maxToolIterations: number
  maxPdfChars: number
  maxPdfPages: number
  exposeWriteTool: boolean
  uploadDir: string
}

let cached: AgentConfig | null = null

export function agentConfig(): AgentConfig {
  if (cached !== null) return cached
  const parsed = AgentEnv.parse(process.env)
  cached = {
    apiKey: parsed.DEEPSEEK_API_KEY,
    baseUrl: parsed.DEEPSEEK_BASE_URL,
    model: parsed.DEEPSEEK_MODEL,
    dryRun: parsed.AGENT_DRY_RUN,
    maxToolIterations: parsed.AGENT_MAX_TOOL_ITERATIONS,
    maxPdfChars: parsed.AGENT_MAX_PDF_CHARS,
    maxPdfPages: parsed.AGENT_MAX_PDF_PAGES,
    exposeWriteTool: parsed.AGENT_EXPOSE_WRITE_TOOL,
    uploadDir: parsed.UPLOAD_DIR,
  }
  return cached
}
