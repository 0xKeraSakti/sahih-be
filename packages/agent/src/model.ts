import { ChatOpenAI } from '@langchain/openai'

import { agentConfig } from './config.js'

const DETERMINISTIC_TEMPERATURE = 0

let cached: ChatOpenAI | null = null

export function chatModel(): ChatOpenAI {
  if (cached === null) {
    const config = agentConfig()
    cached = new ChatOpenAI({
      model: config.model,
      apiKey: config.apiKey,
      temperature: DETERMINISTIC_TEMPERATURE,
      configuration: { baseURL: config.baseUrl },
    })
  }
  return cached
}
