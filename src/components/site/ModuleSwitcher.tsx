import { motion } from 'motion/react'
import { ArrowRight, BarChart3, Sparkles } from 'lucide-react'
import { cn } from '@/lib/utils'

export type ActiveTool = 'mcq' | 'analysis'

const TOOLS: Array<{
  id: ActiveTool
  title: string
  description: string
  hint: string
  icon: typeof Sparkles
}> = [
  {
    id: 'mcq',
    title: 'Coupled MCQ Generator',
    description: 'Create scenario-based two-part questions for Community Medicine aligned to MBBS competencies.',
    hint: 'Pick topic, competency & count',
    icon: Sparkles,
  },
  {
    id: 'analysis',
    title: 'MCQ Item Analysis',
    description: 'Evaluate exam Excel sheets for difficulty, discrimination, distractors, and revision advice.',
    hint: 'Upload Excel & view metrics',
    icon: BarChart3,
  },
]

export function LandingTwoBoxes({ onSelect }: { onSelect: (tool: ActiveTool) => void }) {
  return (
    <section className="flex min-h-[calc(100vh-10rem)] w-full items-center px-4 py-12 sm:px-6 lg:px-10">
      <div className="mx-auto w-full max-w-6xl">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          className="mb-12 text-center"
        >
          <span className="inline-flex items-center rounded-full border border-primary/20 bg-primary/5 px-3.5 py-1 text-xs font-semibold uppercase tracking-widest text-primary">
            Community Medicine Assessment
          </span>
          <h1 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl lg:text-5xl">
            What would you like to work on?
          </h1>
          <p className="mx-auto mt-3 max-w-xl text-base text-muted-foreground sm:text-lg">
            Choose one of the two clinical assessment workspaces below to begin.
          </p>
        </motion.div>

        <div className="grid gap-7 md:grid-cols-2">
          {TOOLS.map((tool, index) => {
            const Icon = tool.icon
            return (
              <motion.button
                key={tool.id}
                type="button"
                onClick={() => onSelect(tool.id)}
                initial={{ opacity: 0, y: 24, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ duration: 0.48, delay: 0.08 + index * 0.09, ease: [0.22, 1, 0.36, 1] }}
                whileHover={{ y: -7, scale: 1.015 }}
                whileTap={{ scale: 0.985 }}
                className="clinical-glass group relative flex min-h-[260px] cursor-pointer flex-col justify-between gap-6 overflow-hidden rounded-3xl p-8 text-left transition-all duration-300 hover:border-primary/45 hover:shadow-2xl hover:shadow-primary/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:p-10"
              >
                <div className="pointer-events-none absolute -right-14 -top-14 size-48 rounded-full bg-gradient-to-br from-primary/10 to-teal-500/10 transition-transform duration-500 group-hover:scale-150" />

                <div className="relative z-10 flex flex-col gap-5">
                  <div className="flex size-14 items-center justify-center rounded-2xl bg-gradient-to-br from-primary/15 to-teal-500/15 text-primary transition-all duration-300 group-hover:from-primary group-hover:to-teal-600 group-hover:text-white group-hover:shadow-md">
                    <Icon className="size-7" aria-hidden="true" />
                  </div>
                  <div>
                    <h2 className="text-2xl font-bold tracking-tight text-foreground">{tool.title}</h2>
                    <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground sm:text-base">{tool.description}</p>
                  </div>
                </div>

                <div className="relative z-10 flex items-center justify-between border-t border-border/70 pt-5 text-sm font-bold text-primary">
                  <span>{tool.hint}</span>
                  <ArrowRight className="size-4 transition-transform duration-300 group-hover:translate-x-2" aria-hidden="true" />
                </div>
              </motion.button>
            )
          })}
        </div>
      </div>
    </section>
  )
}

export function CompactToolBar({
  active,
  onChange,
}: {
  active: ActiveTool
  onChange: (tool: ActiveTool) => void
}) {
  return (
    <div className="border-b bg-background/70 py-3.5 backdrop-blur print:hidden">
      <div className="container flex justify-center">
        <div
          role="tablist"
          aria-label="Workspace Switcher"
          className="inline-flex flex-wrap items-center gap-1.5 rounded-2xl border bg-muted/60 p-1.5 shadow-inner"
        >
          {TOOLS.map((t) => {
            const isSelected = active === t.id
            const Icon = t.icon
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => onChange(t.id)}
                className={cn(
                  'relative flex cursor-pointer items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  isSelected ? 'text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {isSelected && (
                  <motion.span
                    layoutId="compact-tool-pill"
                    transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                    className="absolute inset-0 rounded-xl bg-primary shadow-sm"
                  />
                )}
                <Icon className="relative z-10 size-4" aria-hidden="true" />
                <span className="relative z-10">{t.title}</span>
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}
