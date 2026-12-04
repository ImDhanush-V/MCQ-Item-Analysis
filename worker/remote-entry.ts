import { handleAi, type Env as AiEnv } from '../server/ai-core.ts'
import { ensureRemoteRagLoaded } from '../server/rag.ts'

export default {
  async fetch(request: Request, env: AiEnv): Promise<Response> {
    const url = new URL(request.url)

    if (url.pathname === '/health') {
      return new Response(JSON.stringify({ ok: true, runtime: 'cloudflare-worker', backend: 'medqgen-ai' }), {
        status: 200,
        headers: { 'content-type': 'application/json; charset=utf-8' },
      })
    }

    if (url.pathname === '/api/ai' || url.pathname.endsWith('/api/ai')) {
      await ensureRemoteRagLoaded()
      return handleAi(request, {
        ...env,
        ALLOWED_ORIGIN: env.ALLOWED_ORIGIN || '*',
      })
    }

    return new Response(JSON.stringify({ error: 'Not found' }), {
      status: 404,
      headers: { 'content-type': 'application/json; charset=utf-8' },
    })
  },
}
