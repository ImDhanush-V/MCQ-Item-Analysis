import { handleAi } from './ai-core.ts'

export default async (req: Request): Promise<Response> => {
  return handleAi(req, {
    AI_API_KEY: process.env.AI_API_KEY,
    ITEM_ANALYSIS_AI_API_KEY: process.env.ITEM_ANALYSIS_AI_API_KEY,
    ITEM_ANALYSIS_AI_MODEL: process.env.ITEM_ANALYSIS_AI_MODEL,
    ITEM_ANALYSIS_PASSCODE: process.env.ITEM_ANALYSIS_PASSCODE,
    MCQ_AI_API_KEY: process.env.MCQ_AI_API_KEY,
    MCQ_AI_API_KEYS: process.env.MCQ_AI_API_KEYS,
    MCQ_AI_MODEL: process.env.MCQ_AI_MODEL,
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    GROQ_API_KEY: process.env.GROQ_API_KEY,
    GROQ_MODEL: process.env.GROQ_MODEL,
    CEREBRAS_API_KEY: process.env.CEREBRAS_API_KEY,
    CEREBRAS_MODEL: process.env.CEREBRAS_MODEL,
    OPENROUTER_API_KEY: process.env.OPENROUTER_API_KEY,
    OPENROUTER_MODEL: process.env.OPENROUTER_MODEL,
    BACKUP_AI_BASE_URL: process.env.BACKUP_AI_BASE_URL,
    BACKUP_AI_API_KEY: process.env.BACKUP_AI_API_KEY,
    BACKUP_AI_MODEL: process.env.BACKUP_AI_MODEL,
    MODEL_PROVIDER: process.env.MODEL_PROVIDER,
    MODEL_ID: process.env.MODEL_ID,
    MODEL_BASE_URL: process.env.MODEL_BASE_URL,
    MODEL_API_KEY: process.env.MODEL_API_KEY,
    AI_BASE_URL: process.env.AI_BASE_URL,
    AI_MODEL: process.env.AI_MODEL,
    ALLOWED_ORIGIN: process.env.ALLOWED_ORIGIN || '*',
  })
}

export const config = {
  path: '/api/ai',
}
