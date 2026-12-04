import { ArrowLeft, ChevronRight, Download, Home, Mail } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { site } from '@/config'
import type { ActiveTool } from './ModuleSwitcher'

const link = 'relative text-sm font-medium text-foreground/80 transition-colors after:absolute after:-bottom-1 after:left-0 after:h-0.5 after:w-full after:origin-left after:scale-x-0 after:bg-primary after:transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 rounded-sm'

export function TopBar() {
  return (
    <div className="bg-primary text-primary-foreground print:hidden">
      <div className="container flex h-9 items-center justify-between gap-4 text-[13px]">
        <span className="hidden sm:inline">Community Medicine Assessment Platform</span>
        <nav aria-label="Utility" className="ml-auto flex items-center gap-5">
          <a className="underline-offset-4 hover:underline" href={`mailto:${site.contactEmail}`}>
            <span className="inline-flex items-center gap-1.5"><Mail className="size-3.5" aria-hidden="true" />Contact</span>
          </a>
        </nav>
      </div>
    </div>
  )
}

export function Header({
  activeTool,
  hasResults,
  onResetHome,
}: {
  activeTool: ActiveTool | null
  hasResults: boolean
  onResetHome: () => void
}) {
  return (
    <header className="sticky top-0 z-40 border-b bg-background/90 backdrop-blur-md print:hidden">
      <div className="container flex h-16 items-center justify-between gap-6">
        <button
          type="button"
          onClick={onResetHome}
          className="flex cursor-pointer flex-col text-left leading-tight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 rounded-sm"
        >
          <span className="text-lg font-bold tracking-tight text-primary">
            {activeTool === 'mcq'
              ? 'Coupled MCQ Generator'
              : activeTool === 'analysis'
                ? site.name
                : 'Community Medicine Studio'}
          </span>
          <span className="hidden text-[12.5px] text-muted-foreground sm:block">
            {activeTool === 'mcq'
              ? 'Scenario-based questions for MBBS assessment'
              : activeTool === 'analysis'
                ? 'Exam psychometrics & question review'
                : 'MCQ generation and item analysis'}
          </span>
        </button>

        {activeTool === 'analysis' ? (
          <nav aria-label="Main" className="flex items-center gap-4 sm:gap-6">
            <a className={link} href="#prepare">Prepare file</a>
            <a className={link} href="#analyse">Analyse</a>
            {hasResults && <a className={link} href="#results">Results</a>}
            <Button asChild variant="outline" size="sm" className="hidden md:inline-flex"><a href={site.templateUrl} download><Download />Template</a></Button>
            <Button type="button" variant="ghost" size="sm" onClick={onResetHome}>
              <ArrowLeft className="size-4" />
              Home
            </Button>
          </nav>
        ) : activeTool === 'mcq' ? (
          <Button type="button" variant="ghost" size="sm" onClick={onResetHome}>
            <ArrowLeft className="size-4" />
            Home
          </Button>
        ) : null}
      </div>
    </header>
  )
}

export function Breadcrumbs({
  activeTool,
  hasResults,
  onResetHome,
}: {
  activeTool: ActiveTool
  hasResults: boolean
  onResetHome: () => void
}) {
  const toolLabel = activeTool === 'mcq' ? 'Coupled MCQ Generator' : 'MCQ Item Analysis'
  return (
    <div className="border-b bg-muted/25 print:hidden">
      <nav aria-label="Breadcrumb" className="container flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs">
        <ol className="flex flex-wrap items-center gap-1.5 text-muted-foreground">
          <li>
            <button
              type="button"
              onClick={onResetHome}
              className="inline-flex cursor-pointer items-center gap-1 font-medium text-foreground/80 transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
            >
              <Home className="size-3.5" aria-hidden="true" />
              Home
            </button>
          </li>
          <li aria-hidden="true"><ChevronRight className="size-3.5 text-muted-foreground/60" /></li>
          <li>
            <span className="font-semibold text-primary" aria-current="page">{toolLabel}</span>
          </li>
        </ol>

        {activeTool === 'analysis' && (
          <div className="hidden items-center gap-3 text-muted-foreground sm:flex">
            <a href="#prepare" className="transition-colors hover:text-foreground">1. Format</a>
            <span aria-hidden="true">·</span>
            <a href="#analyse" className="transition-colors hover:text-foreground">2. Upload &amp; Run</a>
            {hasResults && (
              <>
                <span aria-hidden="true">·</span>
                <a href="#results" className="font-semibold text-primary transition-colors hover:underline">3. Results</a>
              </>
            )}
          </div>
        )}
      </nav>
    </div>
  )
}

export function Footer({ onSelectTool }: { onSelectTool?: (tool: ActiveTool | null) => void }) {
  const col = 'flex flex-col gap-2.5 text-sm'
  const a = 'text-white/75 underline-offset-4 transition-colors hover:text-white'
  const go = (tool: ActiveTool | null) => {
    onSelectTool?.(tool)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  return (
    <footer className="bg-foreground text-white print:hidden">
      <div className="container grid gap-10 py-12 md:grid-cols-[1.4fr_1fr_1fr]">
        <div className="max-w-sm">
          <p className="text-lg font-semibold">Community Medicine Assessment</p>
          <p className="mt-2.5 text-sm leading-relaxed text-white/75">
            {site.privacyLine} Generated questions and exam reports support faculty judgement.
          </p>
        </div>
        <div className={col}>
          <p className="mb-1 text-[13px] font-semibold uppercase tracking-wider text-white/60">Modules</p>
          <button type="button" onClick={() => go(null)} className={`${a} text-left cursor-pointer`}>Home</button>
          <button type="button" onClick={() => go('mcq')} className={`${a} text-left cursor-pointer`}>Coupled MCQ Generator</button>
          <button type="button" onClick={() => go('analysis')} className={`${a} text-left cursor-pointer`}>MCQ Item Analysis</button>
        </div>
        <div className={col}>
          <p className="mb-1 text-[13px] font-semibold uppercase tracking-wider text-white/60">Contact</p>
          <p className="text-white/90">{site.contactName}</p>
          <a className={a} href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a>
        </div>
      </div>
    </footer>
  )
}
