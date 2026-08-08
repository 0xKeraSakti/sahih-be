import { Hono } from 'hono'

import type { ApiEnv } from '../middleware/index.js'

import { jsonResponse } from '../http/response.js'
import { getPlatformStats } from '../services/index.js'

export const statsController = new Hono<ApiEnv>()

statsController.get('/', async () => jsonResponse(await getPlatformStats()))
