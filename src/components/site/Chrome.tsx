import { Mail, Sparkles } from 'lucide-react'
import { site } from '@/config'

export function Header() {
  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/90 backdrop-blur-md print:hidden">
      <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-4 px-4 sm:px-6">
        <div className="flex items-center gap-2.5">
          <div className="flex size-8 items-center justify-center rounded-xl bg-primary text-white shadow-xs">
            <Sparkles className="size-4" aria-hidden="true" />
          </div>
          <span className="text-sm font-bold tracking-tight text-slate-900 sm:text-base">
            Coupled MCQ Generator
          </span>
          <span className="hidden rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600 sm:inline-flex">
            Community Medicine
          </span>
        </div>

        <a
          href={`mailto:${site.contactEmail}`}
          className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
        >
          <Mail className="size-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">Contact</span>
        </a>
      </div>
    </header>
  )
}

export function Footer() {
  return (
    <footer className="border-t border-slate-200/80 bg-white/60 py-5 print:hidden">
      <div className="mx-auto flex max-w-5xl flex-col items-center justify-between gap-2 px-4 text-xs text-slate-500 sm:flex-row sm:px-6">
        <span>Community Medicine Coupled MCQ Generator · Support for faculty review</span>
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
