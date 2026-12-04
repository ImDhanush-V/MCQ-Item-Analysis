import { handleAi } from '../server/ai-core.js'

export const config = {
  runtime: 'nodejs',
  maxDuration: 60,
}

export default async function handler(req: any, res: any) {
  const host = req.headers?.host || 'localhost'
  const proto = req.headers?.['x-forwarded-proto'] || 'https'
  const url = `${proto}://${host}${req.url || '/api/ai'}`

  const body =
    req.method === 'POST'
      ? typeof req.body === 'string'
        ? req.body
        : JSON.stringify(req.body ?? {})
      : undefined

  const webReq = new Request(url, {
    method: req.method,
    headers: req.headers || {},
    body,
  })

  const webRes = await handleAi(webReq, {
    ...(process.env as Record<string, string | undefined>),
    ALLOWED_ORIGIN: process.env.ALLOWED_ORIGIN || '*',
  })

  res.statusCode = webRes.status
  webRes.headers.forEach((v, k) => res.setHeader(k, v))
  res.end(await webRes.text())
}
