import { handleAi, type Env as AiEnv } from '../server/ai-core.ts'

export interface WorkerEnv extends AiEnv {
  ASSETS?: {
    fetch(request: Request): Promise<Response>
  }
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url)

    if (url.pathname === '/health') {
      return new Response(JSON.stringify({ ok: true, runtime: 'cloudflare-worker' }), {
        status: 200,
        headers: { 'content-type': 'application/json; charset=utf-8' },
      })
    }

    if (url.pathname === '/api/ai' || url.pathname.endsWith('/api/ai')) {
      return handleAi(request, {
        ...env,
        ALLOWED_ORIGIN: env.ALLOWED_ORIGIN || '*',
      })
    }

    if (env.ASSETS) {
      return env.ASSETS.fetch(request)
    }

    return new Response(JSON.stringify({ error: 'Route not found' }), {
      status: 404,
      headers: { 'content-type': 'application/json; charset=utf-8' },
    })
  },
}
