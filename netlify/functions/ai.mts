import { handleAi } from '../../server/ai-core.ts'

export default async (req: Request): Promise<Response> => {
  return handleAi(req, {
    AI_API_KEY: process.env.AI_API_KEY,
    ITEM_ANALYSIS_AI_API_KEY: process.env.ITEM_ANALYSIS_AI_API_KEY,
    ITEM_ANALYSIS_AI_MODEL: process.env.ITEM_ANALYSIS_AI_MODEL,
    MCQ_AI_API_KEY: process.env.MCQ_AI_API_KEY,
    MCQ_AI_MODEL: process.env.MCQ_AI_MODEL,
    MODEL_PROVIDER: process.env.MODEL_PROVIDER,
    MODEL_ID: process.env.MODEL_ID,
    MODEL_BASE_URL: process.env.MODEL_BASE_URL,
    MODEL_API_KEY: process.env.MODEL_API_KEY,
    COUNCIL_BASE_URL: process.env.COUNCIL_BASE_URL,
    COUNCIL_MODEL_ID: process.env.COUNCIL_MODEL_ID,
    COUNCIL_API_KEY: process.env.COUNCIL_API_KEY,
    AI_BASE_URL: process.env.AI_BASE_URL,
    AI_MODEL: process.env.AI_MODEL,
    ALLOWED_ORIGIN: process.env.ALLOWED_ORIGIN || '*',
  })
}

export const config = {
  path: '/api/ai',
}
