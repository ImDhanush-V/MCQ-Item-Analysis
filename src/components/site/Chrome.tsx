import { HeartPulse, Mail, Stethoscope } from 'lucide-react'
import { site } from '@/config'

export function Header() {
  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/90 backdrop-blur-md print:hidden">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-2.5 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-primary to-teal-600 text-white shadow-xs">
            <Stethoscope className="size-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="bg-gradient-to-r from-slate-900 via-primary to-teal-700 bg-clip-text text-base font-extrabold tracking-tight text-transparent sm:text-lg">
                Generate Coupled MCQs
              </h1>
              <span className="inline-flex items-center gap-1 rounded-full border border-teal-200/80 bg-teal-50/90 px-2.5 py-0.5 text-[10.5px] font-bold text-teal-800">
                <HeartPulse className="size-3 text-teal-600" aria-hidden="true" />
                NMC CBME Studio · Community Medicine
              </span>
            </div>
            <p className="truncate text-[11.5px] text-slate-500">
              Grounded strictly in Sunder Lal 8e textbook excerpts, verified across 15 assessment rules.
            </p>
          </div>
        </div>

        <a
          href={`mailto:${site.contactEmail}`}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200/80 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900"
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
    <footer className="border-t border-slate-200/70 bg-white/70 py-2.5 print:hidden">
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-1 px-4 text-[11px] text-slate-500 sm:flex-row sm:px-6">
        <span>Community Medicine Assessment · Grounded in Sunder Lal 8e</span>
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
