import { useEffect, useState } from 'react'
import { Check, KeyRound, Link2 } from 'lucide-react'
import {
  getCustomEndpoint,
  getSessionGeminiKey,
  isRemoteAppHost,
  setCustomEndpoint,
  setSessionGeminiKey,
  shouldAvoidRelativeProbe,
} from '@/lib/liveConnection'
import { site } from '@/config'

export function LiveConnectionBar({ onChanged }: { onChanged?: () => void }) {
  const staticOnly = shouldAvoidRelativeProbe(site.aiEndpoint)
  const remoteHost = isRemoteAppHost()
  const [backendConfigured, setBackendConfigured] = useState<boolean>(!staticOnly)
  const [endpoint, setEndpoint] = useState(() => getCustomEndpoint())
  const [apiKey, setApiKey] = useState(() => getSessionGeminiKey())
  const [open, setOpen] = useState(() => staticOnly && !getCustomEndpoint() && !getSessionGeminiKey())
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    if (staticOnly || !remoteHost) return
    let cancelled = false
    fetch(endpoint || site.aiEndpoint, { method: 'GET' })
      .then(async (r) => {
        const ctype = r.headers.get('content-type') || ''
        if (!r.ok || !ctype.includes('application/json')) return false
        const j = await r.json()
        return Boolean(j?.configured)
      })
      .catch(() => false)
      .then((ok) => {
        if (!cancelled) {
          setBackendConfigured(ok)
          if (!ok && !getSessionGeminiKey() && !getCustomEndpoint()) setOpen(true)
        }
      })
    return () => {
      cancelled = true
    }
  }, [staticOnly, remoteHost, endpoint])

  const connected = Boolean(endpoint || apiKey || backendConfigured)
  if (!remoteHost && backendConfigured && !open) return null
  if (remoteHost && backendConfigured && !open) return null

  const save = (e: React.FormEvent) => {
    e.preventDefault()
    setCustomEndpoint(endpoint)
    setSessionGeminiKey(apiKey)
    setSaved(true)
    setOpen(false)
    onChanged?.()
    setTimeout(() => setSaved(false), 2000)
  }

  return (
    <div className="rounded-2xl border border-primary/25 bg-slate-50 p-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-semibold text-slate-900">
          <KeyRound className="size-4 text-primary" aria-hidden="true" />
          <span>
            {connected
              ? endpoint
                ? 'Connected to custom AI backend'
                : 'Connected with browser-session Gemini key'
              : 'Connect Live AI (Backend Secrets / Session Key)'}
          </span>
        </div>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="cursor-pointer font-semibold text-primary underline-offset-4 hover:underline"
        >
          {open ? 'Hide' : connected ? 'Change' : 'Configure'}
        </button>
      </div>

      {saved && (
        <p className="mt-2 flex items-center gap-1 font-medium text-emerald-700">
          <Check className="size-3.5" /> Connection saved for this browser session.
        </p>
      )}

      {open && (
        <form onSubmit={save} className="mt-3 flex flex-col gap-3">
          <p className="leading-relaxed text-slate-600">
            Add your temporary session Gemini API key below (stays in this browser tab only) or add secrets to the Cloudflare Worker backend so no key is needed:
          </p>
          <div className="flex flex-col gap-1">
            <label htmlFor="live-gemini-key" className="font-semibold text-slate-700">
              Gemini API Key (Session Only)
            </label>
            <input
              id="live-gemini-key"
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="Paste Gemini API key..."
              className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 focus-visible:border-primary focus-visible:outline-none"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="live-backend-url" className="flex items-center gap-1 font-semibold text-slate-700">
              <Link2 className="size-3" /> Or Custom AI Backend URL
            </label>
            <input
              id="live-backend-url"
              type="url"
              value={endpoint}
              onChange={(e) => setEndpoint(e.target.value)}
              placeholder="https://medqgen-ai.skinn.workers.dev/api/ai"
              className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 focus-visible:border-primary focus-visible:outline-none"
            />
          </div>
          <div className="flex gap-2">
            <button
              type="submit"
              className="cursor-pointer rounded-lg bg-primary px-3.5 py-1.5 font-semibold text-white hover:bg-primary/90"
            >
              Save Connection
            </button>
            {(apiKey || endpoint) && (
              <button
                type="button"
                onClick={() => {
                  setApiKey('')
                  setEndpoint('')
                  setCustomEndpoint('')
                  setSessionGeminiKey('')
                  onChanged?.()
                }}
                className="cursor-pointer rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-100"
              >
                Clear
              </button>
            )}
          </div>
        </form>
      )}
    </div>
  )
}
