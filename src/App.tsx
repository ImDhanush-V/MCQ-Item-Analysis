import { Component, lazy, Suspense, type ReactNode } from 'react'
import { ClickSpark } from '@/components/bits/ClickSpark'
import { Footer, Header } from '@/components/site/Chrome'
import { Skeleton } from '@/components/ui/skeleton'

const SimpleCoupledGenerator = lazy(() =>
  import('@/components/medqgen/SimpleCoupledGenerator').then((m) => ({ default: m.SimpleCoupledGenerator })),
)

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
            <h2 className="text-base font-bold">Something went wrong displaying the MCQs</h2>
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
    <div className="flex min-h-screen flex-col bg-[#f4f7fb] bg-[radial-gradient(ellipse_at_top,_rgba(29,78,216,0.08),_transparent_55%),radial-gradient(ellipse_at_bottom_right,_rgba(13,148,136,0.08),_transparent_50%)]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[80] focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-primary-foreground"
      >
        Skip to content
      </a>
      <Header />
      <main id="main-content" className="flex-1">
        <ViewErrorBoundary>
          <Suspense fallback={<ModuleSkeleton />}>
            <SimpleCoupledGenerator />
          </Suspense>
        </ViewErrorBoundary>
      </main>
      <Footer />
      <ClickSpark />
    </div>
  )
}
