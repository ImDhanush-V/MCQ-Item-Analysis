import { defineConfig, loadEnv, type Connect, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath, URL } from 'node:url'
import { gzipSync } from 'node:zlib'
import { handleAi } from './server/ai-core'

function localAiMiddleware(env: Record<string, string>): Connect.NextHandleFunction {
  return async (req, res, next) => {
    const rawUrl = req.url ?? ''
    const urlPath = rawUrl.split('?')[0]
    if (urlPath === '/api/ai' || urlPath.endsWith('/api/ai')) {
      try {
        const host = req.headers.host || 'localhost:5173'
        const fullUrl = `http://${host}${rawUrl}`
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
          ITEM_ANALYSIS_PASSCODE: env.ITEM_ANALYSIS_PASSCODE || process.env.ITEM_ANALYSIS_PASSCODE,
          MCQ_AI_API_KEY: env.MCQ_AI_API_KEY || process.env.MCQ_AI_API_KEY,
          MCQ_AI_API_KEYS: env.MCQ_AI_API_KEYS || process.env.MCQ_AI_API_KEYS,
          MCQ_AI_MODEL: env.MCQ_AI_MODEL || process.env.MCQ_AI_MODEL,
          GEMINI_API_KEY: env.GEMINI_API_KEY || process.env.GEMINI_API_KEY,
          GROQ_API_KEY: env.GROQ_API_KEY || process.env.GROQ_API_KEY,
          GROQ_MODEL: env.GROQ_MODEL || process.env.GROQ_MODEL,
          CEREBRAS_API_KEY: env.CEREBRAS_API_KEY || process.env.CEREBRAS_API_KEY,
          CEREBRAS_MODEL: env.CEREBRAS_MODEL || process.env.CEREBRAS_MODEL,
          OPENROUTER_API_KEY: env.OPENROUTER_API_KEY || process.env.OPENROUTER_API_KEY,
          OPENROUTER_MODEL: env.OPENROUTER_MODEL || process.env.OPENROUTER_MODEL,
          BACKUP_AI_BASE_URL: env.BACKUP_AI_BASE_URL || process.env.BACKUP_AI_BASE_URL,
          BACKUP_AI_API_KEY: env.BACKUP_AI_API_KEY || process.env.BACKUP_AI_API_KEY,
          BACKUP_AI_MODEL: env.BACKUP_AI_MODEL || process.env.BACKUP_AI_MODEL,
          MODEL_PROVIDER: env.MODEL_PROVIDER || process.env.MODEL_PROVIDER,
          MODEL_ID: env.MODEL_ID || process.env.MODEL_ID,
          MODEL_BASE_URL: env.MODEL_BASE_URL || process.env.MODEL_BASE_URL,
          MODEL_API_KEY: env.MODEL_API_KEY || process.env.MODEL_API_KEY,
          AI_BASE_URL: env.AI_BASE_URL || process.env.AI_BASE_URL,
          AI_MODEL: env.AI_MODEL || process.env.AI_MODEL,
          ALLOWED_ORIGIN: env.ALLOWED_ORIGIN || process.env.ALLOWED_ORIGIN,
        })
        res.statusCode = webRes.status
        webRes.headers.forEach((val, key) => res.setHeader(key, val))
        const payloadText = await webRes.text()
        const acceptsGzip = String(req.headers['accept-encoding'] ?? '').includes('gzip')
        if (acceptsGzip && Buffer.byteLength(payloadText) >= 512) {
          const zipped = gzipSync(Buffer.from(payloadText, 'utf8'))
          res.setHeader('Content-Encoding', 'gzip')
          res.setHeader('Vary', 'Accept-Encoding, Origin')
          res.end(zipped)
        } else {
          res.end(payloadText)
        }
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

// base './' (or VITE_CDN_URL when serving assets from a CDN) lets the built site run cleanly anywhere.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return {
    base: env.VITE_CDN_URL?.trim() || './',
    plugins: [react(), localAiPlugin(env)],
    build: {
      minify: 'esbuild',
      cssMinify: true,
      target: 'es2020',
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules')) {
              if (id.includes('xlsx')) return 'xlsx-vendor'
              if (id.includes('motion') || id.includes('framer-motion')) return 'motion-vendor'
              if (id.includes('@radix-ui') || id.includes('lucide-react')) return 'ui-vendor'
              if (id.includes('react')) return 'react-vendor'
            }
            if (id.includes('community_medicine_competencies.json')) return 'competency-data'
          },
        },
      },
    },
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
