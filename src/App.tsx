import { lazy, Suspense } from 'react'
import { ClickSpark } from '@/components/bits/ClickSpark'
import { Footer, Header } from '@/components/site/Chrome'
import { Skeleton } from '@/components/ui/skeleton'

const SimpleCoupledGenerator = lazy(() =>
  import('@/components/medqgen/SimpleCoupledGenerator').then((m) => ({ default: m.SimpleCoupledGenerator })),
)

function ModuleSkeleton() {
  return (
    <div className="mx-auto max-w-2xl px-4 py-12" aria-busy="true" aria-label="Loading MCQ Generator">
      <div className="flex flex-col gap-5 rounded-3xl border border-slate-200 bg-white p-8 shadow-sm">
        <Skeleton className="h-7 w-56" />
        <Skeleton className="h-14 rounded-2xl" />
        <Skeleton className="h-14 rounded-2xl" />
        <Skeleton className="h-12 rounded-2xl" />
      </div>
    </div>
  )
}

export default function App() {
  return (
    <div className="flex min-h-screen flex-col bg-slate-50/70">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[80] focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-primary-foreground"
      >
        Skip to content
      </a>
      <Header />
      <main id="main-content" className="flex-1">
        <Suspense fallback={<ModuleSkeleton />}>
          <SimpleCoupledGenerator />
        </Suspense>
      </main>
      <Footer />
      <ClickSpark />
    </div>
  )
}
