import { createServer } from 'node:http'
import { gzipSync } from 'node:zlib'
import { handleAi } from './ai-core.ts'

const port = Number(process.env.PORT || 8787)

createServer(async (req, res) => {
  const rawUrl = req.url || '/'
  const path = rawUrl.split('?')[0]
  if (path !== '/api/ai' && !path.endsWith('/api/ai')) {
    res.statusCode = path === '/health' ? 200 : 404
    res.setHeader('content-type', 'application/json')
    res.end(JSON.stringify(path === '/health' ? { ok: true } : { error: 'Not found' }))
    return
  }

  const chunks: Buffer[] = []
  if (req.method === 'POST') {
    for await (const c of req) chunks.push(typeof c === 'string' ? Buffer.from(c) : c)
  }

  const webReq = new Request(`http://${req.headers.host || 'localhost'}${rawUrl}`, {
    method: req.method,
    headers: req.headers as Record<string, string>,
    body: req.method === 'POST' ? Buffer.concat(chunks).toString('utf8') : undefined,
  })

  const webRes = await handleAi(webReq, {
    ...(process.env as Record<string, string | undefined>),
    ALLOWED_ORIGIN: process.env.ALLOWED_ORIGIN || '*',
  })

  res.statusCode = webRes.status
  webRes.headers.forEach((v, k) => res.setHeader(k, v))
  const text = await webRes.text()
  if (String(req.headers['accept-encoding'] ?? '').includes('gzip') && Buffer.byteLength(text) >= 512) {
    res.setHeader('Content-Encoding', 'gzip')
    res.end(gzipSync(Buffer.from(text, 'utf8')))
  } else {
    res.end(text)
  }
}).listen(port, () => {
  console.log(`Standalone AI server listening on :${port}/api/ai`)
})
