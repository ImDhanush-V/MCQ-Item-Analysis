import { Component, lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Lock, X } from 'lucide-react'
import { ClickSpark } from '@/components/bits/ClickSpark'
import { Footer, Header } from '@/components/site/Chrome'
import { Skeleton } from '@/components/ui/skeleton'
import { site } from '@/config'
import { fetchAiStatus, verifyAnalysisPasscode } from '@/lib/ai'
import { useWorkspace } from '@/hooks/useWorkspace'

const SimpleCoupledGenerator = lazy(() =>
  import('@/components/medqgen/SimpleCoupledGenerator').then((m) => ({ default: m.SimpleCoupledGenerator })),
)
const Hero = lazy(() => import('@/components/site/Hero').then((m) => ({ default: m.Hero })))
const Prepare = lazy(() => import('@/components/site/Prepare').then((m) => ({ default: m.Prepare })))
const Workspace = lazy(() => import('@/components/site/Workspace').then((m) => ({ default: m.Workspace })))
const Results = lazy(() => import('@/components/site/Results').then((m) => ({ default: m.Results })))
const ResultsSkeleton = lazy(() => import('@/components/site/Results').then((m) => ({ default: m.ResultsSkeleton })))

const SESSION_UNLOCK_KEY = 'medqgen_private_analysis_unlocked'

class ViewErrorBoundary extends Component<{ children: ReactNode }, { errorMessage: string | null }> {
  state = { errorMessage: null as string | null }

  static getDerivedStateFromError(err: Error) {
    return { errorMessage: err?.message || 'Unexpected display error.' }
  }

  render() {
    if (this.state.errorMessage) {
      return (
        <div className="mx-auto max-w-xl px-4 py-12 text-center">
          <div className="rounded-3xl border border-rose-200 bg-rose-50 p-6 text-rose-950">
            <h2 className="text-base font-bold">Something went wrong displaying the workspace</h2>
            <p className="mt-1 text-xs">{this.state.errorMessage}</p>
            <button
              type="button"
              onClick={() => this.setState({ errorMessage: null })}
              className="mt-4 inline-flex h-9 cursor-pointer items-center rounded-xl bg-white px-4 text-xs font-semibold text-rose-800 shadow-xs hover:bg-rose-100"
            >
              Return to Form
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

function ModuleSkeleton() {
  return (
    <div className="mx-auto max-w-2xl px-4 py-12" aria-busy="true" aria-label="Loading module">
      <div className="flex flex-col gap-5 rounded-3xl border border-slate-200 bg-white p-8 shadow-sm">
        <Skeleton className="h-7 w-56" />
        <Skeleton className="h-14 rounded-2xl" />
        <Skeleton className="h-14 rounded-2xl" />
        <Skeleton className="h-12 rounded-2xl" />
      </div>
    </div>
  )
}

function hasPrivateUrlTrigger(): boolean {
  if (typeof window === 'undefined') return false
  const sp = new URLSearchParams(window.location.search)
  return sp.get('tool') === 'analysis' || window.location.hash === '#item-analysis'
}

function stripPrivateUrlTrigger() {
  if (typeof window === 'undefined') return
  const url = new URL(window.location.href)
  let changed = false
  if (url.searchParams.has('tool')) {
    url.searchParams.delete('tool')
    changed = true
  }
  if (url.hash === '#item-analysis') {
    url.hash = ''
    changed = true
  }
  if (changed) {
    window.history.replaceState({}, '', url.pathname + url.search + url.hash)
  }
}

export default function App() {
  const [analysisUnlocked, setAnalysisUnlocked] = useState<boolean>(() => {
    try {
      return typeof window !== 'undefined' && window.sessionStorage.getItem(SESSION_UNLOCK_KEY) === '1'
    } catch {
      return false
    }
  })
  const [activeTool, setActiveTool] = useState<'mcq' | 'analysis'>(() =>
    analysisUnlocked && hasPrivateUrlTrigger() ? 'analysis' : 'mcq',
  )
  const [passcodeModalOpen, setPasscodeModalOpen] = useState(false)
  const [passcodeInput, setPasscodeInput] = useState('')
  const [passcodeError, setPasscodeError] = useState('')
  const [passcodeBusy, setPasscodeBusy] = useState(false)
  const [serverPasscodeConfigured, setServerPasscodeConfigured] = useState<boolean | null>(null)

  const ws = useWorkspace()
  const seen = useRef(false)

  const openOrPromptPrivateAnalysis = useCallback(async () => {
    if (analysisUnlocked) {
      setActiveTool('analysis')
      return
    }
    const status = await fetchAiStatus(site.aiEndpoint)
    const needsPasscode = Boolean(status.itemAnalysis?.passcodeRequired)
    setServerPasscodeConfigured(needsPasscode)
    if (!needsPasscode) {
      try {
        window.sessionStorage.setItem(SESSION_UNLOCK_KEY, '1')
      } catch {
        /* ignore */
      }
      setAnalysisUnlocked(true)
      setActiveTool('analysis')
      return
    }
    setPasscodeError('')
    setPasscodeInput('')
    setPasscodeModalOpen(true)
  }, [analysisUnlocked])

  const hideAnalysis = useCallback(() => {
    try {
      window.sessionStorage.removeItem(SESSION_UNLOCK_KEY)
    } catch {
      /* ignore */
    }
    stripPrivateUrlTrigger()
    setAnalysisUnlocked(false)
    setActiveTool('mcq')
    setPasscodeModalOpen(false)
  }, [])

  // Support direct private URL (?tool=analysis or #item-analysis) and Alt+Shift+M private toggle
  useEffect(() => {
    if (hasPrivateUrlTrigger()) {
      void openOrPromptPrivateAnalysis()
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && e.shiftKey && e.key.toLowerCase() === 'm') {
        e.preventDefault()
        if (analysisUnlocked) {
          hideAnalysis()
        } else {
          void openOrPromptPrivateAnalysis()
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [analysisUnlocked, hideAnalysis, openOrPromptPrivateAnalysis])

  useEffect(() => {
    if (activeTool === 'analysis' && ws.phase === 'done' && !seen.current) {
      seen.current = true
      setTimeout(() => document.getElementById('results')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 250)
    }
    if (ws.phase !== 'done') seen.current = false
  }, [activeTool, ws.phase])

  const handlePasscodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setPasscodeBusy(true)
    setPasscodeError('')
    const res = await verifyAnalysisPasscode(site.aiEndpoint, passcodeInput)
    setPasscodeBusy(false)
    if (res.unlocked) {
      try {
        window.sessionStorage.setItem(SESSION_UNLOCK_KEY, '1')
      } catch {
        /* ignore */
      }
      setPasscodeModalOpen(false)
      setAnalysisUnlocked(true)
      setActiveTool('analysis')
    } else {
      setPasscodeError(res.error || 'Incorrect passcode.')
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#f4f7fb] bg-[radial-gradient(ellipse_at_top,_rgba(29,78,216,0.08),_transparent_55%),radial-gradient(ellipse_at_bottom_right,_rgba(13,148,136,0.08),_transparent_50%)]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[80] focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-primary-foreground"
      >
        Skip to content
      </a>

      <Header
        activeTool={activeTool}
        analysisUnlocked={analysisUnlocked}
        onSelectTool={(t) => setActiveTool(t)}
        onHideAnalysis={hideAnalysis}
        onRequestPrivateAccess={() => void openOrPromptPrivateAnalysis()}
      />

      {analysisUnlocked && activeTool === 'analysis' && serverPasscodeConfigured === false && (
        <div className="border-b border-amber-200 bg-amber-50/90 px-4 py-2 text-center text-xs text-amber-900 print:hidden">
          <strong>Private Mode:</strong> Item Analysis is hidden from public menus. Add{' '}
          <code>ITEM_ANALYSIS_PASSCODE</code> in <code>.env</code> or host settings to password-lock <code>?tool=analysis</code> as well.
        </div>
      )}

      <main id="main-content" className="flex-1">
        <ViewErrorBoundary>
          <Suspense fallback={<ModuleSkeleton />}>
            {analysisUnlocked && activeTool === 'analysis' ? (
              <>
                <Hero />
                <Prepare />
                <Workspace ws={ws} />
                {ws.phase === 'working' && ws.step >= 2 && <ResultsSkeleton />}
                {ws.phase === 'done' && ws.analysis && <Results a={ws.analysis} hide={ws.hideIds} check={ws.check} />}
              </>
            ) : (
              <SimpleCoupledGenerator />
            )}
          </Suspense>
        </ViewErrorBoundary>
      </main>

      <Footer />
      <ClickSpark />

      {/* Private Passcode Unlock Modal (only shown when ?tool=analysis / Alt+Shift+M is triggered & passcode is configured) */}
      {passcodeModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-slate-900">
                <span className="flex size-8 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <Lock className="size-4" />
                </span>
                <h2 className="text-sm font-bold">Private Item Analysis Access</h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  stripPrivateUrlTrigger()
                  setPasscodeModalOpen(false)
                }}
                aria-label="Close"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="size-4" />
              </button>
            </div>
            <p className="mt-2 text-xs text-slate-500">
              Enter your <code>ITEM_ANALYSIS_PASSCODE</code> to unlock the hidden Item Analysis workspace.
            </p>
            <form onSubmit={handlePasscodeSubmit} className="mt-4 flex flex-col gap-3">
              <input
                type="password"
                autoFocus
                value={passcodeInput}
                onChange={(e) => setPasscodeInput(e.target.value)}
                placeholder="Enter private passcode…"
                className="h-10 rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-900 focus-visible:border-primary focus-visible:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/20"
              />
              {passcodeError && <p className="text-xs font-medium text-rose-600">{passcodeError}</p>}
              <button
                type="submit"
                disabled={passcodeBusy || !passcodeInput.trim()}
                className="h-10 cursor-pointer rounded-xl bg-primary px-4 text-xs font-bold text-white shadow-xs transition-colors hover:bg-primary/95 disabled:opacity-60"
              >
                {passcodeBusy ? 'Verifying…' : 'Unlock Item Analysis'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
