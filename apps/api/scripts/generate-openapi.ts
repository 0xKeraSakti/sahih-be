import { OpenAPIHono } from '@hono/zod-openapi'
import { writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { stringify } from 'yaml'

import type { ApiEnv } from '../src/middleware/index.js'

import { OPENAPI_CONFIG } from '../src/openapi/document.js'
import { registerOpenApiPaths } from '../src/openapi/register.js'

const scriptDir = path.dirname(fileURLToPath(import.meta.url))
const outputPath = path.resolve(scriptDir, '..', 'openapi.yml')

const app = new OpenAPIHono<ApiEnv>()
registerOpenApiPaths(app)

const document = app.getOpenAPIDocument(OPENAPI_CONFIG)

 
await writeFile(outputPath, stringify(document, { lineWidth: 100 }), 'utf8')

process.stdout.write(`${outputPath}\n`)
