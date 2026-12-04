import { useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  AlertTriangle,
  BookOpenCheck,
  Bot,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Download,
  Eye,
  GitCompareArrows,
  History,
  Loader2,
  Printer,
  RotateCcw,
  Scale,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  Strikethrough,
  XCircle,
} from 'lucide-react'
import cmData from '@/data/community_medicine_competencies.json'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { DnaHelixLoader } from '@/components/medqgen/DnaHelixLoader'
import { LiveConnectionBar } from '@/components/medqgen/LiveConnectionBar'
import { SilkySelect, type SilkyOption } from '@/components/medqgen/SilkySelect'
import {
  coupledOutputToExcelSheets,
  formatCoupledOutputTemplate,
  generateCoupledCommunityMedicineMcqs,
  type CmCompetency,
  type CmTopic,
  type CoupledMcqOutput,
} from '@/lib/coupledMcq'
import { cn } from '@/lib/utils'

const TOPICS = cmData.topics as CmTopic[]
const COMPETENCIES = cmData.competencies as CmCompetency[]

const MEDICAL_PIPELINE_STEPS = [
  {
    title: 'Curriculum & Competency Alignment',
    detail: 'Mapping the selected NMC CBME Community Medicine competency with textbook passages and national programme standards.',
  },
  {
    title: 'Clinical Vignette & Two-Part Stem Drafting',
    detail: 'Primary medical author composing an authentic applied vignette with linked Part i) and Part ii) single-best-answer questions.',
  },
  {
    title: 'Adversarial Peer Review & Distractor Challenge',
    detail: 'Peer medical model challenging stem neutrality, option length symmetry, and differential misconception plausibility.',
  },
  {
    title: 'Editorial Balancing & Consensus Refinement',
    detail: 'Consensus arbiter harmonizing distractors so all 4 options look equally plausible with zero test-wiseness cues.',
  },
  {
    title: '15-Point Assessment Quality Gate',
    detail: 'Verifying 9/9 critical psychometric criteria and >= 27/30 aggregate score prior to faculty sign-off.',
  },
] as const

type RunState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'done'; output: CoupledMcqOutput }
  | { kind: 'error'; message: string }

export function SimpleCoupledGenerator() {
  const [topicCode, setTopicCode] = useState<string>(TOPICS[6]?.code ?? TOPICS[0]?.code ?? 'CM1')
  const topicCompetencies = useMemo(
    () => COMPETENCIES.filter((c) => c.topic_code === topicCode),
    [topicCode],
  )
  const [compCode, setCompCode] = useState<string>(topicCompetencies[0]?.code ?? '')
  const [count, setCount] = useState<number>(2)
  const [showQualityPanel, setShowQualityPanel] = useState<boolean>(true)
  const [showScorecardTable, setShowScorecardTable] = useState<boolean>(false)
  const [run, setRun] = useState<RunState>({ kind: 'idle' })
  const [pipelineStep, setPipelineStep] = useState<number>(0)
  const [copied, setCopied] = useState(false)
  const [quizAnswers, setQuizAnswers] = useState<Record<string, 'A' | 'B' | 'C' | 'D'>>({})
  const [struckOptions, setStruckOptions] = useState<Record<string, boolean>>({})
  const [revealKeys, setRevealKeys] = useState<boolean>(false)

  useEffect(() => {
    if (topicCompetencies.length > 0 && !topicCompetencies.some((c) => c.code === compCode)) {
      setCompCode(topicCompetencies[0].code)
    }
  }, [topicCompetencies, compCode])

  useEffect(() => {
    if (run.kind !== 'loading') {
      setPipelineStep(0)
      return
    }
    setPipelineStep(0)
    const timer = window.setInterval(() => {
      setPipelineStep((prev) => (prev < MEDICAL_PIPELINE_STEPS.length - 1 ? prev + 1 : prev))
    }, 2200)
    return () => window.clearInterval(timer)
  }, [run.kind])

  const selectedTopic = TOPICS.find((t) => t.code === topicCode) ?? TOPICS[0]
  const selectedComp = topicCompetencies.find((c) => c.code === compCode) ?? topicCompetencies[0]

  const topicOptions: SilkyOption[] = useMemo(
    () =>
      TOPICS.map((t) => ({
        value: t.code,
        badge: `T${t.number}`,
        label: t.name,
        meta: `${COMPETENCIES.filter((c) => c.topic_code === t.code).length} NMC competencies`,
      })),
    [],
  )

  const competencyOptions: SilkyOption[] = useMemo(
    () =>
      topicCompetencies.map((c) => ({
        value: c.code,
        badge: c.code,
        label: c.description,
        meta: `Domain: ${c.domain} · Level: ${c.level} · Core: ${c.core}`,
      })),
    [topicCompetencies],
  )

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedTopic || !selectedComp) return
    setRun({ kind: 'loading' })
    setQuizAnswers({})
    setStruckOptions({})
    setRevealKeys(false)
    try {
      const res = await generateCoupledCommunityMedicineMcqs({
        topic: selectedTopic.label,
        competencyCode: selectedComp.code,
        competencyDescription: selectedComp.description,
        domain: selectedComp.domain,
        level: selectedComp.level,
        count,
      })
      setRun({ kind: 'done', output: res.data })
    } catch (err) {
      setRun({
        kind: 'error',
        message: err instanceof Error ? err.message : 'Could not generate MCQs right now.',
      })
    }
  }

  const toggleAnswer = (qKey: string, letter: 'A' | 'B' | 'C' | 'D') => {
    setQuizAnswers((prev) => ({ ...prev, [qKey]: letter }))
  }

  const toggleStrike = (optKey: string) => {
    setStruckOptions((prev) => ({ ...prev, [optKey]: !prev[optKey] }))
  }

  const resetQuiz = () => {
    setQuizAnswers({})
    setStruckOptions({})
    setRevealKeys(false)
  }

  const copyFormatted = async () => {
    if (run.kind !== 'done') return
    try {
      await navigator.clipboard.writeText(formatCoupledOutputTemplate(run.output))
      setCopied(true)
      setTimeout(() => setCopied(false), 2200)
    } catch {
      /* clipboard blocked */
    }
  }

  const exportExcel = async () => {
    if (run.kind !== 'done') return
    const { downloadXlsx } = await import('@/lib/export')
    await downloadXlsx(
      `Coupled_MCQs_${selectedComp?.code ?? 'CM'}.xlsx`,
      coupledOutputToExcelSheets(run.output),
    )
  }

  return (
    <section className="min-h-[calc(100vh-11rem)] w-full px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
      <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-6">
        {/* Top Editorial Studio Header */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
          className="flex flex-col justify-between gap-4 border-b border-border/70 pb-5 md:flex-row md:items-end print:hidden"
        >
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/5 px-3 py-1 text-xs font-semibold text-primary">
              <Stethoscope className="size-3.5" aria-hidden="true" />
              Community Medicine Clinical Assessment Studio
            </div>
            <h1 className="mt-2.5 text-2xl font-bold tracking-tight sm:text-3xl lg:text-4xl">
              Coupled MCQ Generator
            </h1>
            <p className="mt-1 max-w-2xl text-sm text-muted-foreground sm:text-base">
              Select a topic and NMC competency to compose scenario-linked Part i) &amp; ii) MCQs through multi-model peer scrutiny.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span className="rounded-xl border bg-background/80 px-3 py-1.5 font-medium shadow-sm">
              20 Topics · 136 Competencies
            </span>
            <span className="rounded-xl border bg-background/80 px-3 py-1.5 font-medium shadow-sm">
              15-Point Psychometric Gate
            </span>
          </div>
        </motion.div>

        {/* Full-Screen Two-Column Workstation */}
        <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[440px_1fr] xl:gap-8">
          {/* Left Sticky Clinical Control Panel */}
          <motion.div
            initial={{ opacity: 0, x: -16 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
            className="xl:sticky xl:top-24 print:hidden"
          >
            <Card className="overflow-visible rounded-3xl border border-slate-200 bg-white shadow-lg shadow-slate-900/[0.04]">
              <div className="h-1.5 w-full rounded-t-3xl bg-gradient-to-r from-primary via-teal-600 to-emerald-500" />
              <CardContent className="p-6">
                <form onSubmit={handleGenerate} className="flex flex-col gap-5">
                  <LiveConnectionBar />
                  <SilkySelect
                    id="simple-topic"
                    label="1. Community Medicine Topic"
                    value={topicCode}
                    options={topicOptions}
                    onChange={setTopicCode}
                    searchPlaceholder="Search any of 20 topics..."
                  />

                  <SilkySelect
                    id="simple-comp"
                    label="2. NMC Competency"
                    value={compCode}
                    options={competencyOptions}
                    onChange={setCompCode}
                    searchPlaceholder="Filter by CM code or keyword..."
                  />

                  <AnimatePresence mode="wait">
                    {selectedComp && (
                      <motion.div
                        key={selectedComp.code}
                        initial={{ opacity: 0, y: 8, scale: 0.985 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -6, scale: 0.985 }}
                        transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
                        className="rounded-2xl border border-primary/15 bg-gradient-to-br from-primary/[0.04] via-background to-teal-500/[0.04] p-4 text-xs shadow-sm"
                      >
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge variant="default" size="sm">{selectedComp.code}</Badge>
                          <Badge variant="secondary" size="sm">Domain: {selectedComp.domain}</Badge>
                          <Badge variant="secondary" size="sm">Level: {selectedComp.level}</Badge>
                          <Badge variant="outline" size="sm">Core: {selectedComp.core}</Badge>
                        </div>
                        <p className="mt-2.5 leading-relaxed text-foreground/90">{selectedComp.description}</p>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  <div className="flex flex-col gap-2.5 rounded-2xl border bg-muted/25 p-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                        3. Coupled Scenario Count
                      </span>
                      <span className="text-xs font-semibold text-primary">
                        {count} × 2 items
                      </span>
                    </div>
                    <div
                      className="grid grid-cols-5 gap-1.5 rounded-xl border bg-background p-1 shadow-inner"
                      role="group"
                      aria-label="Number of coupled questions"
                    >
                      {[1, 2, 3, 4, 5].map((n) => {
                        const active = count === n
                        return (
                          <motion.button
                            key={n}
                            type="button"
                            whileTap={{ scale: 0.93 }}
                            onClick={() => setCount(n)}
                            className={cn(
                              'relative flex h-9 cursor-pointer items-center justify-center rounded-lg text-sm font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                              active ? 'text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
                            )}
                          >
                            {active && (
                              <motion.span
                                layoutId="count-pill"
                                transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                                className="absolute inset-0 rounded-lg bg-gradient-to-r from-primary to-teal-600 shadow-sm"
                              />
                            )}
                            <span className="relative z-10">{n}</span>
                          </motion.button>
                        )
                      })}
                    </div>
                    <p className="text-[11px] leading-snug text-muted-foreground">
                      Each set composes one clinical public-health vignette paired with linked Part i) and Part ii) single-best-answer stems.
                    </p>
                  </div>

                  <motion.button
                    type="submit"
                    disabled={!selectedComp || run.kind === 'loading'}
                    whileHover={run.kind === 'loading' ? undefined : { y: -1.5, scale: 1.01 }}
                    whileTap={run.kind === 'loading' ? undefined : { scale: 0.985 }}
                    className={cn(
                      'group relative flex h-12 w-full cursor-pointer items-center justify-center gap-2 overflow-hidden rounded-2xl bg-gradient-to-r from-primary via-primary to-teal-600 px-6 text-sm font-bold text-white shadow-lg shadow-primary/25 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-65',
                    )}
                  >
                    <span className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/20 to-transparent transition-transform duration-700 group-hover:translate-x-full" />
                    {run.kind === 'loading' ? (
                      <>
                        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                        <span>Running Peer-Review Council...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="size-4" aria-hidden="true" />
                        <span>Generate Coupled MCQs</span>
                      </>
                    )}
                  </motion.button>
                </form>
              </CardContent>
            </Card>
          </motion.div>

          {/* Right Full-Height Clinical Output & Debate Canvas */}
          <div className="min-w-0">
            <AnimatePresence mode="wait">
              {run.kind === 'idle' && (
                <motion.div
                  key="idle"
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                >
                  <Card className="clinical-glass flex min-h-[540px] flex-col justify-between rounded-3xl p-6 sm:p-8 lg:p-10">
                    <div>
                      <div className="inline-flex items-center gap-2 rounded-full border border-teal-600/20 bg-teal-500/10 px-3.5 py-1 text-xs font-semibold text-teal-800">
                        <GitCompareArrows className="size-3.5" aria-hidden="true" />
                        Multi-Model Debate &amp; Psychometric Gate Ready
                      </div>
                      <h2 className="mt-4 text-2xl font-bold tracking-tight sm:text-3xl">
                        How your Coupled MCQs are crafted &amp; debated
                      </h2>
                      <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">
                        Every generated question passes through an automated clinical peer-review debate before appearing here, guaranteeing balanced distractors and authentic Community Medicine problem-solving.
                      </p>

                      <div className="mt-8 grid gap-4 sm:grid-cols-3">
                        {[
                          {
                            icon: Bot,
                            title: '1. Clinical Author',
                            body: 'Trained MedGemma or Gemini drafts vignettes grounded in Sunder Lal 8e textbook citations with balanced Answer Keys (A–D).',
                          },
                          {
                            icon: Scale,
                            title: '2. Adversarial Peer',
                            body: 'Peer Reviewer challenges option similarity, spots throwaway distractors, and blocks forward-feeding cues between parts i) & ii).',
                          },
                          {
                            icon: ShieldCheck,
                            title: '3. 15-Point Quality Gate',
                            body: 'Consensus Arbiter resolves disputes until 9/9 Critical Gates pass and the total psychometric score reaches >= 27/30.',
                          },
                        ].map((card, i) => {
                          const Icon = card.icon
                          return (
                            <motion.div
                              key={card.title}
                              initial={{ opacity: 0, y: 12 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={{ delay: 0.08 + i * 0.07, duration: 0.3 }}
                              className="rounded-2xl border bg-background/80 p-5 shadow-sm"
                            >
                              <div className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                                <Icon className="size-5" aria-hidden="true" />
                              </div>
                              <h3 className="mt-3.5 text-sm font-bold">{card.title}</h3>
                              <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{card.body}</p>
                            </motion.div>
                          )
                        })}
                      </div>
                    </div>

                    <div className="mt-8 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-dashed bg-muted/30 px-5 py-4 text-xs text-muted-foreground">
                      <span className="flex items-center gap-2 font-medium text-foreground">
                        <BookOpenCheck className="size-4 text-primary" aria-hidden="true" />
                        Distractor Standard: Similar length (&lt;= 1.5x), identical grammar, zero absolutes or "All of the above".
                      </span>
                      <span>Click Generate Coupled MCQs on the left to start</span>
                    </div>
                  </Card>
                </motion.div>
              )}

              {run.kind === 'loading' && (
                <motion.div
                  key="loading"
                  initial={{ opacity: 0, scale: 0.985, y: 12 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
                >
                  <Card className="clinical-glass overflow-hidden rounded-3xl">
                    <div className="border-b bg-gradient-to-r from-primary/[0.06] via-background to-teal-500/[0.06] px-6 py-4 sm:px-8">
                      <div className="flex items-center gap-2.5 text-sm font-bold text-primary">
                        <span className="relative flex size-2.5">
                          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-teal-500 opacity-75" />
                          <span className="relative inline-flex size-2.5 rounded-full bg-primary" />
                        </span>
                        Clinical Assessment Synthesis &amp; Peer Debate Active
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Composing scenarios, challenging distractors, and running 15-point psychometric verification
                      </p>
                    </div>

                    <CardContent
                      className="grid min-h-[480px] items-center gap-8 p-6 sm:p-8 lg:grid-cols-[240px_1fr] lg:p-10"
                      aria-busy="true"
                      aria-live="polite"
                    >
                      {/* Animated 3D DNA Double Helix */}
                      <div className="flex flex-col items-center justify-center rounded-3xl border border-primary/10 bg-gradient-to-b from-primary/[0.03] to-teal-500/[0.04] py-8">
                        <DnaHelixLoader />
                        <p className="mt-3 text-xs font-bold uppercase tracking-widest text-primary">
                          Synthesizing Items
                        </p>
                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                          Step {pipelineStep + 1} of {MEDICAL_PIPELINE_STEPS.length}
                        </p>
                      </div>

                      {/* Medical Education Pipeline Steps */}
                      <div className="flex flex-col gap-3">
                        {MEDICAL_PIPELINE_STEPS.map((step, sIdx) => {
                          const isDone = sIdx < pipelineStep
                          const isActive = sIdx === pipelineStep
                          return (
                            <motion.div
                              key={step.title}
                              initial={{ opacity: 0.5, x: -6 }}
                              animate={{ opacity: isDone || isActive ? 1 : 0.45, x: 0 }}
                              transition={{ duration: 0.25 }}
                              className={cn(
                                'flex items-start gap-3.5 rounded-2xl border p-4 transition-all duration-300',
                                isActive && 'border-primary/40 bg-primary/[0.05] shadow-sm',
                                isDone && 'border-success/35 bg-success-soft/55',
                                !isActive && !isDone && 'bg-muted/15',
                              )}
                            >
                              <div className="mt-0.5 shrink-0">
                                {isDone ? (
                                  <CheckCircle2 className="size-4 text-success" aria-hidden="true" />
                                ) : isActive ? (
                                  <Loader2 className="size-4 animate-spin text-primary" aria-hidden="true" />
                                ) : (
                                  <span className="flex size-4 items-center justify-center rounded-full border text-[10px] font-bold text-muted-foreground">
                                    {sIdx + 1}
                                  </span>
                                )}
                              </div>
                              <div className="min-w-0">
                                <p className={cn('text-sm font-bold', isActive ? 'text-primary' : 'text-foreground')}>
                                  {step.title}
                                </p>
                                <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{step.detail}</p>
                              </div>
                            </motion.div>
                          )
                        })}
                      </div>
                    </CardContent>
                  </Card>
                </motion.div>
              )}

              {run.kind === 'error' && (
                <motion.div
                  key="error"
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                >
                  <Alert variant="destructive" className="rounded-3xl p-6 shadow-md">
                    <AlertTitle className="text-base font-bold">Could not generate questions</AlertTitle>
                    <AlertDescription className="mt-1 text-sm">{run.message}</AlertDescription>
                  </Alert>
                </motion.div>
              )}

              {run.kind === 'done' && (
                <motion.div
                  key="done"
                  initial={{ opacity: 0, y: 18, scale: 0.99 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                >
                  <Card className="rounded-3xl border border-slate-200 bg-white shadow-lg shadow-slate-900/[0.04]">
                    <div className="flex flex-col gap-4 border-b border-slate-200 p-6 lg:flex-row lg:items-center lg:justify-between">
                      <div>
                        <h2 className="text-xl font-bold text-slate-900 sm:text-2xl">Finalized Coupled MCQs</h2>
                        <p className="text-xs text-slate-500 sm:text-sm">
                          Click any option to test yourself, cross out distractors, or toggle Faculty Answer Key view
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 print:hidden">
                        {/* Interactive Score Summary */}
                        {(() => {
                          const totalParts = run.output.scenarios.length * 2
                          const answeredEntries = Object.entries(quizAnswers)
                          const correctCount = answeredEntries.filter(([key, ans]) => {
                            const [sIdxStr, pKey] = key.split('-')
                            const scItem = run.output.scenarios[Number(sIdxStr)]
                            const targetPart = pKey === 'p1' ? scItem?.part1 : scItem?.part2
                            return targetPart?.correctOption === ans
                          }).length
                          return totalParts > 0 && answeredEntries.length > 0 ? (
                            <span className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-primary/25 bg-primary/5 px-3 text-xs font-bold text-primary">
                              Score: {correctCount}/{answeredEntries.length} ({totalParts} total)
                            </span>
                          ) : null
                        })()}

                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.96 }}
                          onClick={() => setRevealKeys((v) => !v)}
                          className={cn(
                            'inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border px-3.5 text-xs font-semibold shadow-sm transition-colors',
                            revealKeys
                              ? 'border-primary bg-primary text-white'
                              : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50',
                          )}
                        >
                          <Eye className="size-3.5" />
                          {revealKeys ? 'Hide Answer Keys' : 'Reveal All Keys'}
                        </motion.button>

                        {Object.keys(quizAnswers).length > 0 || Object.values(struckOptions).some(Boolean) ? (
                          <motion.button
                            type="button"
                            whileTap={{ scale: 0.96 }}
                            onClick={resetQuiz}
                            className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50"
                          >
                            <RotateCcw className="size-3.5" />
                            Reset
                          </motion.button>
                        ) : null}

                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.96 }}
                          onClick={copyFormatted}
                          className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-800 shadow-sm transition-colors hover:bg-slate-50"
                        >
                          {copied ? <Check className="size-3.5 text-success" /> : <Copy className="size-3.5" />}
                          {copied ? 'Copied' : 'Copy Text'}
                        </motion.button>
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.96 }}
                          onClick={exportExcel}
                          className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-800 shadow-sm transition-colors hover:bg-slate-50"
                        >
                          <Download className="size-3.5" />
                          Excel
                        </motion.button>
                        <motion.button
                          type="button"
                          whileTap={{ scale: 0.96 }}
                          onClick={() => window.print()}
                          className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-800 shadow-sm transition-colors hover:bg-slate-50"
                        >
                          <Printer className="size-3.5" />
                          Print / PDF
                        </motion.button>
                      </div>
                    </div>

                    <CardContent className="flex flex-col gap-6 p-6 md:p-8">
                      {run.output.qualityAudit?.geminiQuotaExhausted && (
                        <Alert className="rounded-2xl border-amber-300 bg-amber-50 text-amber-950">
                          <AlertTriangle className="size-4 text-amber-700" aria-hidden="true" />
                          <AlertTitle>Gemini Token Quota Exhausted — Automatic Non-Gemini Failover Active</AlertTitle>
                          <AlertDescription>
                            {run.output.qualityAudit.notice ??
                              'Gemini API quota ran out; Gemini access was halted immediately and remaining steps continued via MedGemma / Peer Arbiter.'}
                          </AlertDescription>
                        </Alert>
                      )}

                      <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-5 text-sm">
                        <p className="text-slate-900"><strong>Topic:</strong> {run.output.topic}</p>
                        <p className="mt-1.5 text-slate-900"><strong>Competency:</strong> {run.output.competency}</p>
                        <div className="mt-2.5">
                          <strong className="text-slate-900">Specific Learning Objectives:</strong>
                          <ol className="mt-1 list-decimal space-y-1 pl-5 text-slate-700">
                            {run.output.specificLearningObjectives.map((slo, i) => <li key={i}>{slo}</li>)}
                          </ol>
                        </div>
                      </div>

                      {run.output.scenarios.length === 0 && (
                        <Alert className="rounded-2xl">
                          <AlertTitle>No clinical scenarios returned</AlertTitle>
                          <AlertDescription>
                            Please click Generate Coupled MCQs again to compose a complete clinical vignette set.
                          </AlertDescription>
                        </Alert>
                      )}

                      {run.output.scenarios.map((sc, idx) => (
                        <motion.article
                          key={idx}
                          initial={{ opacity: 0, y: 12 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.28, delay: idx * 0.06 }}
                          className="flex flex-col gap-6 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm md:p-7"
                        >
                          {/* Structured Clinical Vignette Case Box */}
                          <div className="rounded-2xl border-l-4 border-primary bg-slate-50 px-5 py-4">
                            <div className="mb-1.5 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-primary">
                              <span>Clinical Vignette {sc.number ?? idx + 1}</span>
                              <span className="text-slate-400">·</span>
                              <span className="font-medium text-slate-600">Read carefully before answering Part i) &amp; Part ii)</span>
                            </div>
                            <p className="text-[15.5px] font-medium leading-relaxed text-slate-900">
                              {sc.scenario}
                            </p>
                          </div>

                          {/* Stacked Single-Column Interactive Question Sequence (never cramped side-by-side) */}
                          <div className="flex flex-col gap-6">
                            {[
                              { tag: 'i)', keyId: `${idx}-p1`, part: sc.part1 },
                              { tag: 'ii)', keyId: `${idx}-p2`, part: sc.part2 },
                            ].map(({ tag, keyId, part }) => {
                              const picked = quizAnswers[keyId]
                              const isRevealed = revealKeys || Boolean(picked)
                              const isUserCorrect = picked === part.correctOption

                              return (
                                <div key={tag} className="flex flex-col gap-3.5 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                                  <div className="flex flex-wrap items-start justify-between gap-2">
                                    <p className="text-base font-semibold leading-snug text-slate-900">
                                      <span className="mr-2 inline-flex rounded-md bg-primary/10 px-2 py-0.5 text-sm font-bold text-primary">
                                        Part {tag}
                                      </span>
                                      {part.leadIn}
                                    </p>
                                    {picked && (
                                      <span
                                        className={cn(
                                          'inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold',
                                          isUserCorrect
                                            ? 'bg-emerald-100 text-emerald-800'
                                            : 'bg-rose-100 text-rose-800',
                                        )}
                                      >
                                        {isUserCorrect ? (
                                          <>
                                            <CheckCircle2 className="size-3.5" />
                                            Correct
                                          </>
                                        ) : (
                                          <>
                                            <XCircle className="size-3.5" />
                                            Selected {picked} (Key: {part.correctOption})
                                          </>
                                        )}
                                      </span>
                                    )}
                                  </div>

                                  <div className="flex flex-col gap-2.5">
                                    {(['A', 'B', 'C', 'D'] as const).map((letter) => {
                                      const isKey = part.correctOption === letter
                                      const isPicked = picked === letter
                                      const optKey = `${keyId}-${letter}`
                                      const isStruck = Boolean(struckOptions[optKey]) && !isRevealed

                                      const highlightCorrect = isRevealed && isKey
                                      const highlightWrong = Boolean(picked) && isPicked && !isKey

                                      return (
                                        <div key={letter} className="group flex items-stretch gap-2">
                                          <motion.button
                                            type="button"
                                            whileHover={{ scale: 1.004 }}
                                            whileTap={{ scale: 0.994 }}
                                            onClick={() => toggleAnswer(keyId, letter)}
                                            className={cn(
                                              'flex flex-1 cursor-pointer items-center gap-3.5 rounded-xl border px-4 py-3 text-left text-sm transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                                              highlightCorrect
                                                ? 'border-emerald-500 bg-emerald-50/90 font-semibold text-emerald-950 shadow-sm'
                                                : highlightWrong
                                                  ? 'border-rose-400 bg-rose-50/90 font-medium text-rose-950'
                                                  : isStruck
                                                    ? 'border-slate-200 bg-slate-50 text-slate-400 line-through opacity-70'
                                                    : 'border-slate-200 bg-white text-slate-800 hover:border-primary/50 hover:bg-slate-50',
                                            )}
                                          >
                                            <span
                                              className={cn(
                                                'flex size-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold transition-colors',
                                                highlightCorrect
                                                  ? 'bg-emerald-600 text-white'
                                                  : highlightWrong
                                                    ? 'bg-rose-600 text-white'
                                                    : 'bg-slate-100 text-slate-700 group-hover:bg-primary group-hover:text-white',
                                              )}
                                            >
                                              {letter}
                                            </span>
                                            <span className="flex-1 leading-relaxed">{part.options?.[letter] ?? ''}</span>
                                            {highlightCorrect && (
                                              <CheckCircle2 className="size-4 shrink-0 text-emerald-600" aria-hidden="true" />
                                            )}
                                            {highlightWrong && (
                                              <XCircle className="size-4 shrink-0 text-rose-600" aria-hidden="true" />
                                            )}
                                          </motion.button>

                                          {!isRevealed && (
                                            <button
                                              type="button"
                                              onClick={() => toggleStrike(optKey)}
                                              title={isStruck ? 'Restore option' : 'Cross out distractor'}
                                              aria-label={isStruck ? `Restore option ${letter}` : `Cross out option ${letter}`}
                                              className={cn(
                                                'flex w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border transition-colors print:hidden',
                                                isStruck
                                                  ? 'border-slate-300 bg-slate-200 text-slate-700'
                                                  : 'border-slate-200 bg-white text-slate-400 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-700',
                                              )}
                                            >
                                              <Strikethrough className="size-3.5" aria-hidden="true" />
                                            </button>
                                          )}
                                        </div>
                                      )
                                    })}
                                  </div>

                                  <AnimatePresence initial={false}>
                                    {isRevealed && part.rationale && (
                                      <motion.div
                                        initial={{ opacity: 0, height: 0 }}
                                        animate={{ opacity: 1, height: 'auto' }}
                                        exit={{ opacity: 0, height: 0 }}
                                        transition={{ duration: 0.22 }}
                                        className="overflow-hidden"
                                      >
                                        <div className="mt-1 rounded-xl border border-emerald-200/80 bg-emerald-50/45 px-4 py-3 text-xs leading-relaxed text-slate-800">
                                          <strong className="text-emerald-900">Clinical Explanation (Answer {part.correctOption}):</strong>{' '}
                                          {part.rationale}
                                        </div>
                                      </motion.div>
                                    )}
                                  </AnimatePresence>
                                </div>
                              )
                            })}
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-700">
                            <span>
                              <strong>Key:</strong>{' '}
                              {revealKeys || (quizAnswers[`${idx}-p1`] && quizAnswers[`${idx}-p2`])
                                ? `i) ${sc.part1.correctOption} · ii) ${sc.part2.correctOption}`
                                : 'Click options above or "Reveal All Keys"'}
                            </span>
                            <span><strong>Cognitive Level:</strong> {run.output.cognitiveLevel}</span>
                            <span><strong>Reference:</strong> {run.output.referenceTextbook}</span>
                          </div>
                        </motion.article>
                      ))}

                      {/* Interactive Multi-Model Debate Arena & 15-Criterion Quality Check */}
                      {run.output.qualityAudit && (
                        <div className="rounded-3xl border border-primary/15 bg-gradient-to-b from-muted/35 to-background p-5 sm:p-6 print:hidden">
                          <button
                            type="button"
                            onClick={() => setShowQualityPanel((v) => !v)}
                            aria-expanded={showQualityPanel}
                            className="flex w-full cursor-pointer items-center justify-between gap-4 text-left"
                          >
                            <div className="flex flex-wrap items-center gap-2.5">
                              <ShieldCheck className="size-5 text-primary" aria-hidden="true" />
                              <span className="text-base font-bold">
                                How the AI Models Debated &amp; Reached Consensus (Quality Check)
                              </span>
                              {run.output.qualityAudit.scenarios.map((s, sIdx) => (
                                <Badge
                                  key={sIdx}
                                  variant={s.verdict === 'APPROVED' ? 'success' : 'warning'}
                                  withIcon
                                >
                                  Scenario {sIdx + 1}: {s.totalScore}/{s.maxScore} · {s.criticalGatesPassed}/{s.totalCriticalGates} Critical · {s.verdict}
                                </Badge>
                              ))}
                              <Badge variant="outline">
                                {run.output.qualityAudit.iterationsRun} of {run.output.qualityAudit.maxIterations} cycle{run.output.qualityAudit.iterationsRun === 1 ? '' : 's'}
                              </Badge>
                            </div>
                            <ChevronDown
                              className={cn(
                                'size-5 shrink-0 text-muted-foreground transition-transform duration-300',
                                showQualityPanel && 'rotate-180',
                              )}
                            />
                          </button>

                          <AnimatePresence initial={false}>
                            {showQualityPanel && (
                              <motion.div
                                initial={{ opacity: 0, height: 0 }}
                                animate={{ opacity: 1, height: 'auto' }}
                                exit={{ opacity: 0, height: 0 }}
                                transition={{ duration: 0.28 }}
                                className="overflow-hidden"
                              >
                                <div className="mt-5 flex flex-col gap-6">
                                  {run.output.qualityAudit.modelsUsed && (
                                    <div className="grid gap-3 rounded-2xl border bg-background p-4 text-xs sm:grid-cols-3">
                                      <div className="rounded-xl bg-primary/[0.04] p-3">
                                        <span className="block text-[11px] font-bold uppercase tracking-wider text-primary">
                                          Primary Medical Author
                                        </span>
                                        <span className="mt-1 block font-semibold text-foreground">
                                          {run.output.qualityAudit.modelsUsed.drafter}
                                        </span>
                                      </div>
                                      <div className="rounded-xl bg-amber-500/[0.06] p-3">
                                        <span className="block text-[11px] font-bold uppercase tracking-wider text-amber-800">
                                          Adversarial Peer Challenger
                                        </span>
                                        <span className="mt-1 block font-semibold text-foreground">
                                          {run.output.qualityAudit.modelsUsed.challenger}
                                        </span>
                                      </div>
                                      <div className="rounded-xl bg-teal-500/[0.06] p-3">
                                        <span className="block text-[11px] font-bold uppercase tracking-wider text-teal-800">
                                          Consensus Arbiter &amp; Gate
                                        </span>
                                        <span className="mt-1 block font-semibold text-foreground">
                                          {run.output.qualityAudit.modelsUsed.arbiter ?? run.output.qualityAudit.modelsUsed.drafter} + 15-Point Audit
                                        </span>
                                      </div>
                                    </div>
                                  )}

                                  {/* Model-vs-Model Debate Transcript */}
                                  {run.output.qualityAudit.iterationHistory &&
                                    run.output.qualityAudit.iterationHistory.length > 0 && (
                                      <div className="flex flex-col gap-3">
                                        <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                                          <History className="size-3.5" aria-hidden="true" />
                                          Peer Debate Log &amp; Distractor Harmony Verification
                                        </p>
                                        <div className="grid gap-4">
                                          {run.output.qualityAudit.iterationHistory.map((step) => (
                                            <div key={step.iteration} className="rounded-2xl border bg-background p-5 text-sm shadow-sm">
                                              <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
                                                <span className="font-bold text-primary">
                                                  Round {step.iteration} — {step.stage}
                                                </span>
                                                <div className="flex flex-wrap gap-1.5">
                                                  {step.scenarios.map((scAudit, idx) => (
                                                    <Badge
                                                      key={idx}
                                                      variant={scAudit.verdict === 'APPROVED' ? 'success' : 'warning'}
                                                      size="sm"
                                                    >
                                                      S{idx + 1}: {scAudit.totalScore}/{scAudit.maxScore} ({scAudit.verdict})
                                                    </Badge>
                                                  ))}
                                                </div>
                                              </div>

                                              <div className="mt-3.5 grid gap-3 md:grid-cols-2">
                                                <div className="rounded-xl border border-primary/15 bg-primary/[0.03] p-3.5 text-xs">
                                                  <p className="font-bold text-primary">
                                                    Author Position ({step.generatorModel})
                                                  </p>
                                                  <p className="mt-1 leading-relaxed text-foreground/90">
                                                    {step.authorPosition ?? 'Drafted scenario-linked items aligned to selected competency.'}
                                                  </p>
                                                </div>

                                                <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 text-xs">
                                                  <p className="font-bold text-amber-900">
                                                    Peer Challenge ({step.challengerModel})
                                                  </p>
                                                  <p className="mt-1 leading-relaxed text-amber-950">
                                                    {step.peerChallenge ?? step.challengerSummary}
                                                  </p>
                                                </div>

                                                <div className="rounded-xl border bg-muted/35 p-3.5 text-xs">
                                                  <p className="font-bold text-foreground">Distractor &amp; Option Similarity Audit</p>
                                                  <p className="mt-1 leading-relaxed text-muted-foreground">
                                                    {step.distractorAuditNote ??
                                                      'Checked all 4 options A–D for category homogeneity, parallel syntax, and plausible differentials.'}
                                                  </p>
                                                </div>

                                                <div className="rounded-xl border border-success/25 bg-success-soft/55 p-3.5 text-xs">
                                                  <p className="font-bold text-success">Consensus &amp; Resolution</p>
                                                  <p className="mt-1 leading-relaxed text-foreground/90">
                                                    {step.consensusDecision ?? step.challengerSummary}
                                                  </p>
                                                </div>
                                              </div>

                                              {step.challengerDefects.length > 0 && (
                                                <ul className="mt-3 list-disc space-y-1 pl-5 text-xs text-amber-800">
                                                  {step.challengerDefects.map((d, dIdx) => <li key={dIdx}>{d}</li>)}
                                                </ul>
                                              )}
                                            </div>
                                          ))}
                                        </div>
                                      </div>
                                    )}

                                  {/* Expandable 15-Criterion Scorecard Table */}
                                  <div className="rounded-2xl border bg-background p-4">
                                    <button
                                      type="button"
                                      onClick={() => setShowScorecardTable((v) => !v)}
                                      className="flex w-full cursor-pointer items-center justify-between text-left text-xs font-bold uppercase tracking-wider text-muted-foreground"
                                    >
                                      <span>15-Point Quality Checklist Scorecard (Click to {showScorecardTable ? 'hide' : 'inspect'})</span>
                                      <ChevronDown
                                        className={cn(
                                          'size-4 transition-transform duration-200',
                                          showScorecardTable && 'rotate-180',
                                        )}
                                      />
                                    </button>

                                    <AnimatePresence initial={false}>
                                      {showScorecardTable && (
                                        <motion.div
                                          initial={{ opacity: 0, height: 0 }}
                                          animate={{ opacity: 1, height: 'auto' }}
                                          exit={{ opacity: 0, height: 0 }}
                                          transition={{ duration: 0.24 }}
                                          className="overflow-hidden"
                                        >
                                          <div className="mt-4 flex flex-col gap-5">
                                            {run.output.qualityAudit.scenarios.map((scAudit, sIdx) => (
                                              <div key={sIdx} className="overflow-x-auto rounded-xl border">
                                                <table className="w-full border-collapse text-xs">
                                                  <thead className="border-b bg-muted/50 text-left text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                                                    <tr>
                                                      <th className="px-3 py-2.5">Scenario {sIdx + 1} · ID</th>
                                                      <th className="px-3 py-2.5">Criterion</th>
                                                      <th className="px-3 py-2.5">Tier</th>
                                                      <th className="px-3 py-2.5">Score</th>
                                                      <th className="px-3 py-2.5">Verification Note</th>
                                                    </tr>
                                                  </thead>
                                                  <tbody>
                                                    {scAudit.criteria.map((cr) => (
                                                      <tr key={cr.id} className="border-b last:border-b-0">
                                                        <td className="px-3 py-2 font-bold">{cr.id}</td>
                                                        <td className="px-3 py-2 font-medium">{cr.name}</td>
                                                        <td className="px-3 py-2">
                                                          <Badge variant={cr.severity === 'CRIT' ? 'default' : 'secondary'} size="sm">
                                                            {cr.severity}
                                                          </Badge>
                                                        </td>
                                                        <td className="px-3 py-2">
                                                          <Badge
                                                            variant={cr.score === 2 ? 'success' : cr.score === 1 ? 'warning' : 'destructive'}
                                                            size="sm"
                                                          >
                                                            {cr.score}/2
                                                          </Badge>
                                                        </td>
                                                        <td className="px-3 py-2 text-muted-foreground">{cr.note}</td>
                                                      </tr>
                                                    ))}
                                                  </tbody>
                                                </table>
                                              </div>
                                            ))}
                                          </div>
                                        </motion.div>
                                      )}
                                    </AnimatePresence>
                                  </div>
                                </div>
                              </motion.div>
                            )}
                          </AnimatePresence>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>
    </section>
  )
}
