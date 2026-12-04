import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { ClickSpark } from '@/components/bits/ClickSpark'
import { Breadcrumbs, Footer, Header, TopBar } from '@/components/site/Chrome'
import { CompactToolBar, LandingTwoBoxes, type ActiveTool } from '@/components/site/ModuleSwitcher'
import { Skeleton } from '@/components/ui/skeleton'
import { useWorkspace } from '@/hooks/useWorkspace'

const SimpleCoupledGenerator = lazy(() =>
  import('@/components/medqgen/SimpleCoupledGenerator').then((m) => ({ default: m.SimpleCoupledGenerator })),
)
const Hero = lazy(() => import('@/components/site/Hero').then((m) => ({ default: m.Hero })))
const Prepare = lazy(() => import('@/components/site/Prepare').then((m) => ({ default: m.Prepare })))
const Workspace = lazy(() => import('@/components/site/Workspace').then((m) => ({ default: m.Workspace })))
const Results = lazy(() => import('@/components/site/Results').then((m) => ({ default: m.Results })))
const ResultsSkeleton = lazy(() => import('@/components/site/Results').then((m) => ({ default: m.ResultsSkeleton })))

function ModuleSkeleton() {
  return (
    <div className="container py-12" aria-busy="true" aria-label="Loading module">
      <div className="flex flex-col gap-5 rounded-3xl border bg-white p-8 shadow-sm">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-4 w-96 max-w-full" />
        <div className="grid gap-6 md:grid-cols-2">
          <Skeleton className="h-72 rounded-2xl" />
          <Skeleton className="h-72 rounded-2xl" />
        </div>
      </div>
    </div>
  )
}

export default function App() {
  const [activeTool, setActiveTool] = useState<ActiveTool | null>(null)
  const ws = useWorkspace()
  const seen = useRef(false)

  // When a successful Item Analysis first appears, bring the results into view.
  useEffect(() => {
    if (activeTool === 'analysis' && ws.phase === 'done' && !seen.current) {
      seen.current = true
      setTimeout(() => document.getElementById('results')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 250)
    }
    if (ws.phase !== 'done') seen.current = false
  }, [activeTool, ws.phase])

  return (
    <>
      <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[80] focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-primary-foreground">Skip to content</a>
      <TopBar />
      <Header activeTool={activeTool} hasResults={ws.phase === 'done'} onResetHome={() => setActiveTool(null)} />
      {activeTool !== null && (
        <>
          <Breadcrumbs activeTool={activeTool} hasResults={ws.phase === 'done'} onResetHome={() => setActiveTool(null)} />
          <CompactToolBar active={activeTool} onChange={setActiveTool} />
        </>
      )}
      <main id="main-content">
        <AnimatePresence mode="wait">
          {activeTool === null ? (
            <motion.div
              key="landing"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -14, scale: 0.98 }}
              transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
            >
              <LandingTwoBoxes onSelect={setActiveTool} />
            </motion.div>
          ) : activeTool === 'mcq' ? (
            <motion.div
              key="tool-mcq"
              initial={{ opacity: 0, y: 20, scale: 0.985 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -12, scale: 0.985 }}
              transition={{ duration: 0.36, ease: [0.22, 1, 0.36, 1] }}
            >
              <Suspense fallback={<ModuleSkeleton />}>
                <SimpleCoupledGenerator />
              </Suspense>
            </motion.div>
          ) : (
            <motion.div
              key="tool-analysis"
              initial={{ opacity: 0, y: 20, scale: 0.985 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -12, scale: 0.985 }}
              transition={{ duration: 0.36, ease: [0.22, 1, 0.36, 1] }}
            >
              <Suspense fallback={<ModuleSkeleton />}>
                <Hero />
                <Prepare />
                <Workspace ws={ws} />
                {ws.phase === 'working' && ws.step >= 2 && <ResultsSkeleton />}
                {ws.phase === 'done' && ws.analysis && <Results a={ws.analysis} hide={ws.hideIds} check={ws.check} />}
              </Suspense>
            </motion.div>
          )}
        </AnimatePresence>
      </main>
      <Footer onSelectTool={setActiveTool} />
      <ClickSpark />
    </>
  )
}
