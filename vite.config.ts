import { defineConfig, loadEnv, type Connect, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath, URL } from 'node:url'
import { handleAi } from './server/ai-core'

function localAiMiddleware(env: Record<string, string>): Connect.NextHandleFunction {
  return async (req, res, next) => {
    if (req.url && (req.url === '/api/ai' || req.url.startsWith('/api/ai?') || req.url.startsWith('/api/ai/'))) {
      try {
        const host = req.headers.host || 'localhost:5173'
        const fullUrl = `http://${host}${req.url}`
        let body: string | undefined
        if (req.method === 'POST') {
          const chunks: Buffer[] = []
          for await (const chunk of req) {
            chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk)
          }
          body = Buffer.concat(chunks).toString('utf8')
        }
        const webReq = new Request(fullUrl, {
          method: req.method,
          headers: req.headers as Record<string, string>,
          body,
        })
        const webRes = await handleAi(webReq, {
          AI_API_KEY: env.AI_API_KEY || process.env.AI_API_KEY,
          ITEM_ANALYSIS_AI_API_KEY: env.ITEM_ANALYSIS_AI_API_KEY || process.env.ITEM_ANALYSIS_AI_API_KEY,
          ITEM_ANALYSIS_AI_MODEL: env.ITEM_ANALYSIS_AI_MODEL || process.env.ITEM_ANALYSIS_AI_MODEL,
          MCQ_AI_API_KEY: env.MCQ_AI_API_KEY || process.env.MCQ_AI_API_KEY,
          MCQ_AI_MODEL: env.MCQ_AI_MODEL || process.env.MCQ_AI_MODEL,
          MODEL_PROVIDER: env.MODEL_PROVIDER || process.env.MODEL_PROVIDER,
          MODEL_ID: env.MODEL_ID || process.env.MODEL_ID,
          MODEL_BASE_URL: env.MODEL_BASE_URL || process.env.MODEL_BASE_URL,
          MODEL_API_KEY: env.MODEL_API_KEY || process.env.MODEL_API_KEY,
          COUNCIL_BASE_URL: env.COUNCIL_BASE_URL || process.env.COUNCIL_BASE_URL,
          COUNCIL_MODEL_ID: env.COUNCIL_MODEL_ID || process.env.COUNCIL_MODEL_ID,
          COUNCIL_API_KEY: env.COUNCIL_API_KEY || process.env.COUNCIL_API_KEY,
          AI_BASE_URL: env.AI_BASE_URL || process.env.AI_BASE_URL,
          AI_MODEL: env.AI_MODEL || process.env.AI_MODEL,
          ALLOWED_ORIGIN: env.ALLOWED_ORIGIN || process.env.ALLOWED_ORIGIN,
        })
        res.statusCode = webRes.status
        webRes.headers.forEach((val, key) => res.setHeader(key, val))
        res.end(await webRes.text())
        return
      } catch (err: any) {
        res.statusCode = 500
        res.setHeader('content-type', 'application/json')
        res.end(JSON.stringify({ error: err?.message || 'Local AI middleware error' }))
        return
      }
    }
    next()
  }
}

function localAiPlugin(env: Record<string, string>): Plugin {
  return {
    name: 'local-ai-dev-middleware',
    configureServer(server) {
      server.middlewares.use(localAiMiddleware(env))
    },
    configurePreviewServer(server) {
      server.middlewares.use(localAiMiddleware(env))
    },
  }
}

// base './' lets the built site work from any folder or sub-path (GitHub Pages, a school server, a CDN).
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return {
    base: './',
    plugins: [react(), localAiPlugin(env)],
    server: {
      proxy: {
        '/api/v1': {
          target: 'http://127.0.0.1:8001',
          changeOrigin: true,
        },
      },
    },
    resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  }
})
