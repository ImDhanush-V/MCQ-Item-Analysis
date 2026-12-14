import { useRef } from 'react'
import { BarChart3, EyeOff, HeartPulse, Mail, Sparkles, Stethoscope } from 'lucide-react'
import { site } from '@/config'
import { cn } from '@/lib/utils'

export function Header({
  activeTool = 'mcq',
  analysisUnlocked = false,
  onSelectTool,
  onHideAnalysis,
  onRequestPrivateAccess,
}: {
  activeTool?: 'mcq' | 'analysis'
  analysisUnlocked?: boolean
  onSelectTool?: (tool: 'mcq' | 'analysis') => void
  onHideAnalysis?: () => void
  onRequestPrivateAccess?: () => void
}) {
  const clicksRef = useRef<{ count: number; ts: number }>({ count: 0, ts: 0 })

  const handleBrandClick = () => {
    const now = Date.now()
    if (now - clicksRef.current.ts > 900) {
      clicksRef.current = { count: 1, ts: now }
    } else {
      clicksRef.current.count += 1
      clicksRef.current.ts = now
    }
    if (clicksRef.current.count >= 3) {
      clicksRef.current = { count: 0, ts: 0 }
      onRequestPrivateAccess?.()
    }
  }

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/90 backdrop-blur-md print:hidden">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={handleBrandClick}
            title="Coupled MCQ Studio"
            className="flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-gradient-to-br from-primary to-teal-600 text-white shadow-xs transition-transform active:scale-95"
          >
            <Stethoscope className="size-4" aria-hidden="true" />
          </button>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="bg-gradient-to-r from-slate-900 via-primary to-teal-700 bg-clip-text text-base font-extrabold tracking-tight text-transparent sm:text-lg">
                {activeTool === 'analysis' ? 'MCQ Item Analysis (Private)' : 'Generate Coupled MCQs'}
              </h1>
              <span className="inline-flex items-center gap-1 rounded-full border border-teal-200/80 bg-teal-50/90 px-2.5 py-0.5 text-[10.5px] font-bold text-teal-800">
                <HeartPulse className="size-3 text-teal-600" aria-hidden="true" />
                NMC CBME Studio · Community Medicine
              </span>
            </div>
            <p className="truncate text-[11.5px] text-slate-500">
              {activeTool === 'analysis'
                ? 'Private psychometric exam evaluator (hidden from public navigation).'
                : "Grounded strictly in K. Park 27e (Primary) & Sunder Lal 8e (Reference), verified across 15 assessment rules."}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {analysisUnlocked && (
            <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 p-1">
              <button
                type="button"
                onClick={() => onSelectTool?.('mcq')}
                className={cn(
                  'inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition-colors',
                  activeTool === 'mcq'
                    ? 'bg-primary text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900',
                )}
              >
                <Sparkles className="size-3.5" aria-hidden="true" />
                MCQ Generator
              </button>
              <button
                type="button"
                onClick={() => onSelectTool?.('analysis')}
                className={cn(
                  'inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition-colors',
                  activeTool === 'analysis'
                    ? 'bg-primary text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900',
                )}
              >
                <BarChart3 className="size-3.5" aria-hidden="true" />
                Item Analysis
              </button>
              <button
                type="button"
                onClick={() => onHideAnalysis?.()}
                title="Hide Item Analysis from view"
                className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                <EyeOff className="size-3.5" aria-hidden="true" />
                Hide
              </button>
            </div>
          )}

          <a
            href={`mailto:${site.contactEmail}`}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200/80 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900"
          >
            <Mail className="size-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Contact</span>
          </a>
        </div>
      </div>
    </header>
  )
}

export function Footer() {
  return (
    <footer className="border-t border-slate-200/70 bg-white/70 py-2.5 print:hidden">
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-1 px-4 text-[11px] text-slate-500 sm:flex-row sm:px-6">
        <span>Community Medicine Assessment · Primary: K. Park 27e · Reference: Sunder Lal 8e</span>
        <a
          className="font-medium text-slate-600 underline-offset-4 hover:text-slate-900 hover:underline"
          href={`mailto:${site.contactEmail}`}
        >
          {site.contactName} ({site.contactEmail})
        </a>
      </div>
    </footer>
  )
}
