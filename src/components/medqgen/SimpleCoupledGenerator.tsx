import { useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Database,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  History,
  MessageSquarePlus,
  Printer,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  Strikethrough,
  XCircle,
} from 'lucide-react'
import cmData from '@/data/community_medicine_competencies.json'
import { site } from '@/config'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { DnaHelixLoader } from '@/components/medqgen/DnaHelixLoader'
import { SilkySelect, type SilkyOption } from '@/components/medqgen/SilkySelect'
import { fetchAiStatus, type AiStatus } from '@/lib/ai'
import {
  approveCoupledMcqsForTraining,
  coupledOutputToExcelSheets,
  fetchApprovedTrainingList,
  formatCoupledOutputTemplate,
  generateCoupledCommunityMedicineMcqs,
  regenerateSingleCoupledMcq,
  type CmCompetency,
  type CmTopic,
  type CoupledMcqOutput,
} from '@/lib/coupledMcq'
import { cn } from '@/lib/utils'

const TOPICS = cmData.topics as CmTopic[]
const COMPETENCIES = cmData.competencies as CmCompetency[]

const DOMAIN_LABELS: Record<string, string> = {
  K: 'Knowledge',
  S: 'Skill',
  A: 'Attitude',
  C: 'Communication',
}

const LEVEL_LABELS: Record<string, string> = {
  K: 'Knows',
  KH: 'Knows How',
  SH: 'Shows How',
  P: 'Performs',
}

const LOADING_MESSAGES = [
  'Matching syllabus & textbook excerpts…',
  'Drafting clinical scenarios with Gemini…',
  'Testing all 15 quality rules & refining…',
] as const

type RunState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'done'; output: CoupledMcqOutput; model?: string }
  | { kind: 'error'; message: string }

function cleanNote(raw: string): string {
  return raw.replace(/^[A-Z]\d+\s*:\s*/i, '').trim()
}

export function SimpleCoupledGenerator() {
  const [topicCode, setTopicCode] = useState<string>(TOPICS[6]?.code ?? TOPICS[0]?.code ?? 'CM1')
  const topicCompetencies = useMemo(
    () => COMPETENCIES.filter((c) => c.topic_code === topicCode),
    [topicCode],
  )
  const [compCode, setCompCode] = useState<string>(topicCompetencies[0]?.code ?? '')
  const [count, setCount] = useState<number>(2)
  const [run, setRun] = useState<RunState>({ kind: 'idle' })
  const [loadingIdx, setLoadingIdx] = useState<number>(0)
  const [copied, setCopied] = useState(false)
  const [quizAnswers, setQuizAnswers] = useState<Record<string, 'A' | 'B' | 'C' | 'D'>>({})
  const [struckOptions, setStruckOptions] = useState<Record<string, boolean>>({})
  const [revealKeys, setRevealKeys] = useState<boolean>(false)
  const [showQualityDetails, setShowQualityDetails] = useState<boolean>(false)
  const [aiStatus, setAiStatus] = useState<AiStatus | null>(null)
  const [reviewerNotes, setReviewerNotes] = useState<string>('')
  const [approvalState, setApprovalState] = useState<
    | { kind: 'idle' }
    | { kind: 'saving' }
    | { kind: 'saved'; savedToDb: boolean; totalSaved: number; jsonlLine: string; message?: string }
    | { kind: 'error'; message: string }
  >({ kind: 'idle' })
  const [dbTotal, setDbTotal] = useState<number>(0)
  const [approvedIndices, setApprovedIndices] = useState<
    Record<number, { saving?: boolean; saved?: boolean; error?: string }>
  >({})
  const [editOpenIdx, setEditOpenIdx] = useState<number | null>(null)
  const [editFeedback, setEditFeedback] = useState<Record<number, string>>({})
  const [regeneratingIdx, setRegeneratingIdx] = useState<number | null>(null)
  const [regenErrors, setRegenErrors] = useState<Record<number, string>>({})

  useEffect(() => {
    let alive = true
    fetchAiStatus(site.aiEndpoint).then((status) => {
      if (alive) setAiStatus(status)
    })
    fetchApprovedTrainingList().then((res) => {
      if (alive && res.available) setDbTotal(res.total)
    })
    return () => {
      alive = false
    }
  }, [])

  useEffect(() => {
    if (topicCompetencies.length > 0 && !topicCompetencies.some((c) => c.code === compCode)) {
      const firstMcq = topicCompetencies.find((c) => c.mcq_suitable) ?? topicCompetencies[0]
      setCompCode(firstMcq.code)
    }
  }, [topicCompetencies, compCode])

  useEffect(() => {
    if (run.kind !== 'loading') {
      setLoadingIdx(0)
      return
    }
    const timer = window.setInterval(() => {
      setLoadingIdx((prev) => (prev < LOADING_MESSAGES.length - 1 ? prev + 1 : prev))
    }, 1450)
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
        meta: `${COMPETENCIES.filter((c) => c.topic_code === t.code).length} competencies`,
      })),
    [],
  )

  const competencyOptions: SilkyOption[] = useMemo(
    () =>
      topicCompetencies.map((c) => ({
        value: c.code,
        badge: c.code,
        label: c.description,
        meta: `${DOMAIN_LABELS[c.domain] ?? c.domain} · ${LEVEL_LABELS[c.level] ?? c.level}${c.mcq_suitable ? '' : ' · Practical focus'}`,
      })),
    [topicCompetencies],
  )

  const triggerGenerate = async () => {
    if (!selectedTopic || !selectedComp) return
    setRun({ kind: 'loading' })
    setQuizAnswers({})
    setStruckOptions({})
    setRevealKeys(false)
    setShowQualityDetails(false)
    setApprovalState({ kind: 'idle' })
    setReviewerNotes('')
    setApprovedIndices({})
    setEditOpenIdx(null)
    setEditFeedback({})
    setRegeneratingIdx(null)
    setRegenErrors({})
    try {
      const res = await generateCoupledCommunityMedicineMcqs({
        topic: selectedTopic.label,
        competencyCode: selectedComp.code,
        competencyDescription: selectedComp.description,
        domain: selectedComp.domain,
        level: selectedComp.level,
        count,
      })
      setRun({ kind: 'done', output: res.data, model: res.model })
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch (err) {
      setRun({
        kind: 'error',
        message: err instanceof Error ? err.message : 'Could not generate MCQs right now.',
      })
    }
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    void triggerGenerate()
  }

  const toggleAnswer = (qKey: string, letter: 'A' | 'B' | 'C' | 'D') => {
    setQuizAnswers((prev) => ({ ...prev, [qKey]: letter }))
  }

  const toggleStrike = (optKey: string) => {
    setStruckOptions((prev) => ({ ...prev, [optKey]: !prev[optKey] }))
  }

  const handleApproveScenario = async (idx: number) => {
    if (run.kind !== 'done' || !selectedComp) return
    setApprovedIndices((prev) => ({ ...prev, [idx]: { saving: true } }))
    try {
      const res = await approveCoupledMcqsForTraining({
        topic: run.output.topic,
        competencyCode: selectedComp.code,
        competency: run.output.competency,
        output: run.output,
        scenarioIndex: idx,
        model: run.model,
        reviewerNotes,
      })
      if (res.savedToDb) setDbTotal(res.totalSaved)
      setApprovedIndices((prev) => ({ ...prev, [idx]: { saved: true } }))
    } catch (err) {
      setApprovedIndices((prev) => ({
        ...prev,
        [idx]: { error: err instanceof Error ? err.message : 'Save failed.' },
      }))
    }
  }

  const handleRegenerateScenario = async (idx: number) => {
    if (run.kind !== 'done' || !selectedComp) return
    const feedback = (editFeedback[idx] ?? '').trim()
    if (!feedback) {
      setRegenErrors((prev) => ({ ...prev, [idx]: 'Please describe what you want changed in this MCQ.' }))
      return
    }
    setRegeneratingIdx(idx)
    setRegenErrors((prev) => ({ ...prev, [idx]: '' }))
    try {
      const res = await regenerateSingleCoupledMcq({
        topic: run.output.topic,
        competencyCode: selectedComp.code,
        competencyDescription: selectedComp.description,
        currentScenario: run.output.scenarios[idx],
        userFeedback: feedback,
      })

      setRun((prev) => {
        if (prev.kind !== 'done') return prev
        const nextScenarios = prev.output.scenarios.map((item, sIdx) =>
          sIdx === idx ? { ...res.scenario, number: idx + 1 } : item,
        )
        const prevAudits = prev.output.qualityAudit?.scenarios ?? []
        const nextAudits =
          res.audit && prevAudits.length > 0
            ? prevAudits.map((a, sIdx) => (sIdx === idx ? res.audit! : a))
            : prevAudits

        return {
          ...prev,
          output: {
            ...prev.output,
            scenarios: nextScenarios,
            retrievedPassages: res.retrievedPassages?.length ? res.retrievedPassages : prev.output.retrievedPassages,
            qualityAudit: prev.output.qualityAudit
              ? {
                  ...prev.output.qualityAudit,
                  scenarios: nextAudits,
                }
              : prev.output.qualityAudit,
          },
          model: res.model ?? prev.model,
        }
      })

      setQuizAnswers((prev) => {
        const next = { ...prev }
        delete next[`${idx}-p1`]
        delete next[`${idx}-p2`]
        return next
      })
      setApprovedIndices((prev) => {
        const next = { ...prev }
        delete next[idx]
        return next
      })
      setEditFeedback((prev) => ({ ...prev, [idx]: '' }))
      setEditOpenIdx(null)
    } catch (err) {
      setRegenErrors((prev) => ({
        ...prev,
        [idx]: err instanceof Error ? err.message : 'Could not regenerate this MCQ.',
      }))
    } finally {
      setRegeneratingIdx(null)
    }
  }

  const copyFormatted = async () => {
    if (run.kind !== 'done') return
    try {
      await navigator.clipboard.writeText(formatCoupledOutputTemplate(run.output))
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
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

  const geminiReady = aiStatus ? Boolean(aiStatus.mcqGeneration?.configured || aiStatus.configured) : null

  const qualityNotes = useMemo(() => {
    if (run.kind !== 'done') return []
    const defects = run.output.qualityAudit?.scenarios?.flatMap((s) => s.defects ?? []) ?? []
    return Array.from(new Set(defects.map(cleanNote))).slice(0, 3)
  }, [run])

  const quizStats = useMemo(() => {
    if (run.kind !== 'done') return { total: 0, answered: 0, correct: 0, pct: 0 }
    const total = run.output.scenarios.length * 2
    const entries = Object.entries(quizAnswers)
    const correct = entries.filter(([k, a]) => {
      const [sIdx, pKey] = k.split('-')
      const scItem = run.output.scenarios[Number(sIdx)]
      const target = pKey === 'p1' ? scItem?.part1 : scItem?.part2
      return target?.correctOption === a
    }).length
    const answered = entries.length
    const pct = total > 0 ? Math.round((answered / total) * 100) : 0
    return { total, answered, correct, pct }
  }, [run, quizAnswers])

  return (
    <section className="relative w-full overflow-x-clip px-4 py-8 sm:px-6 sm:py-12">
      {/* Subtle Ambient Clinical Aurora */}
      <div className="pointer-events-none absolute inset-x-0 -top-24 -z-10 flex justify-center overflow-hidden print:hidden">
        <div className="h-72 w-[48rem] rounded-full bg-gradient-to-r from-primary/10 via-teal-400/10 to-sky-400/10 blur-3xl" />
      </div>

      {/* 1. Centered Single-Column Trending Animated Composer */}
      {run.kind !== 'done' && (
        <motion.div
          key="composer"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
          className="mx-auto flex w-full max-w-[600px] flex-col gap-6"
        >
            {/* Status Pill & Heading */}
            <div className="flex flex-col items-center text-center">
              <motion.div
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ delay: 0.05 }}
                className="mb-3 flex flex-wrap items-center justify-center gap-2"
              >
                <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/20 bg-white px-3 py-1 text-[11px] font-semibold text-primary shadow-2xs">
                  <Stethoscope className="size-3.5" aria-hidden="true" />
                  NMC CBME Studio
                </span>
                {geminiReady !== null && (
                  <span
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold shadow-2xs',
                      geminiReady
                        ? 'border-emerald-200 bg-emerald-50/90 text-emerald-700'
                        : 'border-amber-200 bg-amber-50/90 text-amber-800',
                    )}
                  >
                    <span className="relative flex size-2">
                      {geminiReady && (
                        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                      )}
                      <span
                        className={cn(
                          'relative inline-flex size-2 rounded-full',
                          geminiReady ? 'bg-emerald-500' : 'bg-amber-500',
                        )}
                      />
                    </span>
                    {geminiReady ? 'Gemini API Connected' : 'API Key Needed'}
                  </span>
                )}
              </motion.div>

              <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                Create Coupled MCQs
              </h1>
              <p className="mt-1.5 text-sm text-slate-500">
                Choose a Community Medicine competency and generate interactive two-part scenarios.
              </p>
            </div>

            {run.kind === 'loading' ? (
              <motion.div
                key="loading-card"
                initial={{ opacity: 0, scale: 0.97 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.22 }}
                aria-busy="true"
                aria-live="polite"
                className="flex flex-col items-center justify-center rounded-3xl border border-slate-200/90 bg-white px-6 py-10 text-center shadow-[0_20px_50px_-24px_rgba(15,23,42,0.18)]"
              >
                <DnaHelixLoader />

                <p className="mt-3 text-sm font-bold text-slate-900">
                  {LOADING_MESSAGES[loadingIdx]}
                </p>

                <div className="mt-3 flex items-center gap-1.5">
                  {LOADING_MESSAGES.map((_, idx) => (
                    <span
                      key={idx}
                      className={cn(
                        'h-1.5 rounded-full transition-all duration-300',
                        idx <= loadingIdx ? 'w-6 bg-primary' : 'w-2 bg-slate-200',
                      )}
                    />
                  ))}
                </div>
                <p className="mt-2.5 text-xs text-slate-500">
                  {selectedComp?.code} · {count} {count === 1 ? 'clinical case' : 'clinical cases'}
                </p>
              </motion.div>
            ) : (
              <div className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-[0_20px_55px_-24px_rgba(15,23,42,0.18)] sm:p-8">
                {/* Clean 3-Step Visual Progress Bar */}
                <div className="mb-6 flex items-center justify-between gap-2 rounded-2xl border border-slate-100 bg-slate-50/80 px-4 py-2.5 text-[11.5px] font-semibold text-slate-600">
                  <span className="inline-flex items-center gap-1.5 text-primary">
                    <span className="flex size-4 items-center justify-center rounded-full bg-primary text-[10px] text-white">
                      1
                    </span>
                    Topic
                  </span>
                  <span className="h-px flex-1 bg-slate-200" />
                  <span className="inline-flex items-center gap-1.5 text-primary">
                    <span className="flex size-4 items-center justify-center rounded-full bg-primary text-[10px] text-white">
                      2
                    </span>
                    Competency
                  </span>
                  <span className="h-px flex-1 bg-slate-200" />
                  <span className="inline-flex items-center gap-1.5 text-primary">
                    <span className="flex size-4 items-center justify-center rounded-full bg-primary text-[10px] text-white">
                      3
                    </span>
                    Cases ({count})
                  </span>
                </div>

                <form onSubmit={handleSubmit} className="flex flex-col gap-5">
                  <SilkySelect
                    id="simple-topic"
                    label="Topic"
                    value={topicCode}
                    options={topicOptions}
                    onChange={setTopicCode}
                    searchPlaceholder="Type to filter topics…"
                  />

                  <div className="flex flex-col gap-2">
                    <SilkySelect
                      id="simple-comp"
                      label={`Competency (${topicCompetencies.length} available)`}
                      value={compCode}
                      options={competencyOptions}
                      onChange={setCompCode}
                      searchPlaceholder="Search CM code or keyword…"
                    />

                    {selectedComp && (
                      <div className="flex flex-wrap items-center gap-1.5 rounded-xl bg-slate-50 px-3 py-2 text-[11.5px] text-slate-600">
                        <span className="font-bold text-slate-800">{selectedComp.code}</span>
                        <span>·</span>
                        <span>{DOMAIN_LABELS[selectedComp.domain] ?? selectedComp.domain}</span>
                        <span>·</span>
                        <span>{LEVEL_LABELS[selectedComp.level] ?? selectedComp.level}</span>
                        {selectedComp.mcq_suitable && (
                          <span className="ml-auto inline-flex items-center gap-1 rounded-full bg-emerald-100/80 px-2 py-0.5 text-[10.5px] font-semibold text-emerald-800">
                            <Check className="size-3" />
                            MCQ Ideal
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Pill Selector */}
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-600">Number of Scenarios</span>
                      <span className="text-xs font-medium text-primary">
                        {count} {count === 1 ? 'case' : 'cases'} · {count * 2} linked questions
                      </span>
                    </div>
                    <div
                      role="group"
                      aria-label="Number of scenarios"
                      className="grid grid-cols-5 gap-1.5 rounded-2xl border border-slate-200 bg-slate-50/80 p-1.5"
                    >
                      {[1, 2, 3, 4, 5].map((n) => {
                        const active = count === n
                        return (
                          <button
                            key={n}
                            type="button"
                            onClick={() => setCount(n)}
                            className={cn(
                              'relative h-10 cursor-pointer rounded-xl text-sm font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30',
                              active ? 'text-white' : 'text-slate-600 hover:text-slate-900',
                            )}
                          >
                            {active && (
                              <motion.span
                                layoutId="scenario-count-pill"
                                transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                                className="absolute inset-0 rounded-xl bg-gradient-to-r from-primary to-teal-600 shadow-xs"
                              />
                            )}
                            <span className="relative z-10">{n}</span>
                          </button>
                        )
                      })}
                    </div>
                  </div>

                  {geminiReady === false && (
                    <div className="flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                      <AlertCircle className="mt-0.5 size-4 shrink-0 text-amber-700" aria-hidden="true" />
                      <span>
                        Set <code>MCQ_AI_API_KEY</code> or <code>GEMINI_API_KEY</code> in <code>.env</code> to enable generation.
                      </span>
                    </div>
                  )}

                  {run.kind === 'error' && (
                    <Alert variant="destructive" className="rounded-2xl">
                      <AlertTitle className="text-sm font-bold">Generation failed</AlertTitle>
                      <AlertDescription className="text-xs">{run.message}</AlertDescription>
                    </Alert>
                  )}

                  <motion.button
                    type="submit"
                    disabled={!selectedComp}
                    whileHover={{ y: -1.5, scale: 1.005 }}
                    whileTap={{ scale: 0.985 }}
                    className="group relative mt-1 flex h-12 w-full cursor-pointer items-center justify-center gap-2 overflow-hidden rounded-2xl bg-gradient-to-r from-primary via-primary to-teal-600 px-6 text-sm font-bold text-white shadow-lg shadow-primary/25 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <span className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/20 to-transparent transition-transform duration-700 group-hover:translate-x-full" />
                    <Sparkles className="size-4" aria-hidden="true" />
                    <span>Generate MCQs</span>
                  </motion.button>
                </form>
              </div>
            )}
          </motion.div>
        )}

      {/* 2. Interactive Animated Clinical Report */}
      {run.kind === 'done' && (
        <motion.div
          key="report"
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
          className="mx-auto flex w-full max-w-[840px] flex-col gap-5"
        >
            {/* Top Navigation & Quick Actions */}
            <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
              <motion.button
                type="button"
                whileHover={{ x: -2 }}
                whileTap={{ scale: 0.97 }}
                onClick={() => setRun({ kind: 'idle' })}
                className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 shadow-2xs transition-colors hover:bg-slate-50 hover:text-slate-900"
              >
                <ArrowLeft className="size-3.5" />
                Change Topic / Competency
              </motion.button>

              <div className="flex flex-wrap items-center gap-2">
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.96 }}
                  onClick={() => setRevealKeys((v) => !v)}
                  className={cn(
                    'inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border px-3.5 text-xs font-semibold transition-colors',
                    revealKeys
                      ? 'border-primary bg-primary text-white shadow-xs'
                      : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50',
                  )}
                >
                  {revealKeys ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                  {revealKeys ? 'Hide Keys' : 'Reveal Keys'}
                </motion.button>

                {(quizStats.answered > 0 || Object.values(struckOptions).some(Boolean)) && (
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.96 }}
                    onClick={() => {
                      setQuizAnswers({})
                      setStruckOptions({})
                      setRevealKeys(false)
                    }}
                    className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <RotateCcw className="size-3.5" />
                    Reset
                  </motion.button>
                )}

                <motion.button
                  type="button"
                  whileTap={{ scale: 0.96 }}
                  onClick={copyFormatted}
                  className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                >
                  {copied ? <Check className="size-3.5 text-emerald-600" /> : <Copy className="size-3.5" />}
                  {copied ? 'Copied' : 'Copy'}
                </motion.button>

                <motion.button
                  type="button"
                  whileTap={{ scale: 0.96 }}
                  onClick={exportExcel}
                  className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                >
                  <FileSpreadsheet className="size-3.5" />
                  Excel
                </motion.button>

                <motion.button
                  type="button"
                  whileTap={{ scale: 0.96 }}
                  onClick={() => window.print()}
                  className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                >
                  <Printer className="size-3.5" />
                  Print
                </motion.button>

                <motion.button
                  type="button"
                  whileTap={{ scale: 0.96 }}
                  onClick={() => void triggerGenerate()}
                  className="group inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-primary"
                >
                  <RefreshCw className="size-3.5 transition-transform duration-300 group-hover:rotate-180" />
                  New Set
                </motion.button>
              </div>
            </div>

            {/* Report Sheet */}
            <div className="flex flex-col gap-6 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
              {/* Simple Header & Interactive Progress Bar */}
              <div className="flex flex-col gap-4 border-b border-slate-100 pb-5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <span className="text-xs font-semibold uppercase tracking-wider text-primary">
                      {run.output.topic}
                    </span>
                    <h2 className="mt-1 text-lg font-bold leading-snug text-slate-900 sm:text-xl">
                      {run.output.competency}
                    </h2>
                  </div>
                  {run.model && (
                    <Badge variant="secondary" size="sm">
                      {run.model}
                    </Badge>
                  )}
                </div>

                {run.output.specificLearningObjectives?.length > 0 && (
                  <p className="text-xs leading-relaxed text-slate-600">
                    <strong className="text-slate-800">Objectives:</strong>{' '}
                    {run.output.specificLearningObjectives.join(' · ')}
                  </p>
                )}

                {quizStats.total > 0 && (
                  <div className="flex flex-col gap-1.5 rounded-2xl bg-slate-50/90 px-4 py-3 print:hidden">
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span className="text-slate-600">
                        Interactive Self-Test Progress ({quizStats.answered}/{quizStats.total} answered)
                      </span>
                      {quizStats.answered > 0 ? (
                        <span className="text-primary">
                          {quizStats.correct}/{quizStats.answered} correct
                        </span>
                      ) : (
                        <span className="text-slate-400">Click any option below to test</span>
                      )}
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                      <motion.div
                        initial={{ width: 0 }}
                        animate={{ width: `${quizStats.pct}%` }}
                        transition={{ type: 'spring', stiffness: 260, damping: 26 }}
                        className="h-full rounded-full bg-gradient-to-r from-primary to-teal-500"
                      />
                    </div>
                  </div>
                )}
              </div>

              {run.output.scenarios.length === 0 && (
                <Alert className="rounded-2xl">
                  <AlertTitle>No questions returned</AlertTitle>
                  <AlertDescription>Click New Set to generate questions.</AlertDescription>
                </Alert>
              )}

              {/* Staggered Scenario Cards */}
              {run.output.scenarios.map((sc, idx) => (
                <motion.article
                  key={idx}
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.28, delay: idx * 0.06 }}
                  className="flex flex-col gap-5 rounded-2xl border border-slate-200/90 bg-slate-50/45 p-5 sm:p-6"
                >
                  <div className="rounded-xl border-l-4 border-primary bg-white px-4 py-3.5 shadow-2xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-primary">
                        Case Vignette {sc.number ?? idx + 1}
                      </span>
                      {sc.textbookCitation && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[10.5px] font-medium text-slate-600">
                          <BookOpen className="size-3 text-primary" aria-hidden="true" />
                          {sc.textbookCitation}
                        </span>
                      )}
                    </div>
                    <p className="mt-1.5 text-[15.5px] font-medium leading-relaxed text-slate-900">
                      {sc.scenario}
                    </p>
                  </div>

                  {[
                    { tag: 'i)', keyId: `${idx}-p1`, part: sc.part1 },
                    { tag: 'ii)', keyId: `${idx}-p2`, part: sc.part2 },
                  ].map(({ tag, keyId, part }) => {
                    const picked = quizAnswers[keyId]
                    const isRevealed = revealKeys || Boolean(picked)
                    const isCorrect = picked === part.correctOption

                    return (
                      <div
                        key={tag}
                        className="flex flex-col gap-3 rounded-xl border border-slate-200/80 bg-white p-4 shadow-2xs sm:p-5"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <p className="text-[15px] font-semibold leading-snug text-slate-900">
                            <span className="mr-2 inline-flex rounded-md bg-primary/10 px-2 py-0.5 text-xs font-bold text-primary">
                              Part {tag}
                            </span>
                            {part.leadIn}
                          </p>
                          {picked && (
                            <motion.span
                              initial={{ scale: 0.85, opacity: 0 }}
                              animate={{ scale: 1, opacity: 1 }}
                              className={cn(
                                'inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold',
                                isCorrect ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800',
                              )}
                            >
                              {isCorrect ? (
                                <>
                                  <CheckCircle2 className="size-3.5" />
                                  Correct
                                </>
                              ) : (
                                <>
                                  <XCircle className="size-3.5" />
                                  Key: {part.correctOption}
                                </>
                              )}
                            </motion.span>
                          )}
                        </div>

                        <div className="flex flex-col gap-2">
                          {(['A', 'B', 'C', 'D'] as const).map((letter) => {
                            const isKey = part.correctOption === letter
                            const isPicked = picked === letter
                            const optKey = `${keyId}-${letter}`
                            const isStruck = Boolean(struckOptions[optKey]) && !isRevealed
                            const showRight = isRevealed && isKey
                            const showWrong = Boolean(picked) && isPicked && !isKey

                            return (
                              <div key={letter} className="group flex items-stretch gap-2">
                                <motion.button
                                  type="button"
                                  whileHover={{ x: 2 }}
                                  whileTap={{ scale: 0.992 }}
                                  onClick={() => toggleAnswer(keyId, letter)}
                                  className={cn(
                                    'flex flex-1 cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30',
                                    showRight
                                      ? 'border-emerald-500 bg-emerald-50 font-semibold text-emerald-950 shadow-2xs'
                                      : showWrong
                                        ? 'border-rose-400 bg-rose-50 font-medium text-rose-950'
                                        : isStruck
                                          ? 'border-slate-200 bg-slate-50 text-slate-400 line-through opacity-65'
                                          : 'border-slate-200 bg-white text-slate-800 hover:border-primary/45 hover:bg-slate-50',
                                  )}
                                >
                                  <span
                                    className={cn(
                                      'flex size-6 shrink-0 items-center justify-center rounded-md text-xs font-bold transition-colors',
                                      showRight
                                        ? 'bg-emerald-600 text-white'
                                        : showWrong
                                          ? 'bg-rose-600 text-white'
                                          : 'bg-slate-100 text-slate-700 group-hover:bg-primary group-hover:text-white',
                                    )}
                                  >
                                    {letter}
                                  </span>
                                  <span className="flex-1 leading-snug">{part.options?.[letter] ?? ''}</span>
                                  {showRight && (
                                    <motion.span initial={{ scale: 0.5 }} animate={{ scale: 1 }}>
                                      <CheckCircle2 className="size-4 shrink-0 text-emerald-600" />
                                    </motion.span>
                                  )}
                                  {showWrong && (
                                    <motion.span initial={{ scale: 0.5 }} animate={{ scale: 1 }}>
                                      <XCircle className="size-4 shrink-0 text-rose-600" />
                                    </motion.span>
                                  )}
                                </motion.button>

                                {!isRevealed && (
                                  <button
                                    type="button"
                                    onClick={() => toggleStrike(optKey)}
                                    title={isStruck ? 'Restore option' : 'Cross out option'}
                                    aria-label={isStruck ? `Restore option ${letter}` : `Cross out option ${letter}`}
                                    className={cn(
                                      'flex w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl border transition-colors print:hidden',
                                      isStruck
                                        ? 'border-slate-300 bg-slate-200 text-slate-700'
                                        : 'border-slate-200 bg-white text-slate-400 hover:bg-slate-50 hover:text-slate-700',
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
                              transition={{ duration: 0.2 }}
                              className="overflow-hidden"
                            >
                              <p className="rounded-xl border border-emerald-200/70 bg-emerald-50/70 px-3.5 py-2.5 text-xs leading-relaxed text-slate-700">
                                <strong className="text-emerald-900">Clinical Pearl ({part.correctOption}):</strong>{' '}
                                {part.rationale}
                              </p>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>
                    )
                  })}

                  {/* Per-Scenario Approval & User Change Request Strip */}
                  <div className="flex flex-col gap-2.5 border-t border-slate-200/80 pt-3.5 print:hidden">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        {approvedIndices[idx]?.saved ? (
                          <span className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-emerald-100 px-3 text-xs font-bold text-emerald-800">
                            <CheckCircle2 className="size-3.5" />
                            Approved &amp; Saved to DB
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={Boolean(approvedIndices[idx]?.saving) || regeneratingIdx === idx}
                            onClick={() => void handleApproveScenario(idx)}
                            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 disabled:opacity-60"
                          >
                            <Check className="size-3.5" />
                            {approvedIndices[idx]?.saving ? 'Saving…' : 'Approve & Save This MCQ'}
                          </button>
                        )}

                        <button
                          type="button"
                          disabled={regeneratingIdx === idx}
                          onClick={() => setEditOpenIdx((curr) => (curr === idx ? null : idx))}
                          className={cn(
                            'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors',
                            editOpenIdx === idx
                              ? 'border-primary bg-primary/10 text-primary'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50',
                          )}
                        >
                          <MessageSquarePlus className="size-3.5" />
                          {editOpenIdx === idx ? 'Close Edit' : 'Suggest Change & Regenerate'}
                        </button>
                      </div>

                      {run.output.qualityAudit?.scenarios?.[idx] && (
                        <span className="text-[11px] font-semibold text-slate-500">
                          Quality: {run.output.qualityAudit.scenarios[idx].totalScore}/30
                        </span>
                      )}
                    </div>

                    {approvedIndices[idx]?.error && (
                      <p className="text-xs font-medium text-rose-700">{approvedIndices[idx]?.error}</p>
                    )}

                    <AnimatePresence initial={false}>
                      {editOpenIdx === idx && (
                        <motion.div
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: 'auto' }}
                          exit={{ opacity: 0, height: 0 }}
                          transition={{ duration: 0.18 }}
                          className="overflow-hidden"
                        >
                          <div className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-white p-3 sm:flex-row sm:items-center">
                            <input
                              type="text"
                              value={editFeedback[idx] ?? ''}
                              onChange={(e) => setEditFeedback((prev) => ({ ...prev, [idx]: e.target.value }))}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault()
                                  void handleRegenerateScenario(idx)
                                }
                              }}
                              placeholder="How should we change this MCQ? (e.g., focus Part ii on incidence rate calculation, use urban clinic)"
                              className="h-9 flex-1 rounded-lg border border-slate-200 bg-slate-50/70 px-3 text-xs text-slate-900 placeholder:text-slate-400 focus-visible:border-primary focus-visible:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15"
                            />
                            <button
                              type="button"
                              disabled={regeneratingIdx === idx}
                              onClick={() => void handleRegenerateScenario(idx)}
                              className="inline-flex h-9 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-bold text-white transition-colors hover:bg-primary/90 disabled:opacity-60"
                            >
                              <Send className="size-3.5" />
                              {regeneratingIdx === idx ? 'Regenerating…' : 'Regenerate MCQ'}
                            </button>
                          </div>
                          {regenErrors[idx] && (
                            <p className="mt-1.5 text-xs font-medium text-rose-700">{regenErrors[idx]}</p>
                          )}
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                </motion.article>
              ))}

              {/* Expandable Quality Check & Iteration Report (hidden behind click to keep report simple) */}
              <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-slate-50/75 p-4 text-xs text-slate-600 print:hidden">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={qualityNotes.length === 0 ? 'success' : 'warning'} size="sm" withIcon>
                      {qualityNotes.length === 0 ? '15-Rule Check Passed' : 'Faculty Check Suggested'}
                    </Badge>
                    {run.output.qualityAudit?.scenarios?.[0] && (
                      <span className="font-semibold text-slate-800">
                        {run.output.qualityAudit.scenarios[0].totalScore}/{run.output.qualityAudit.scenarios[0].maxScore} ·{' '}
                        {run.output.qualityAudit.scenarios[0].criticalGatesPassed}/9 critical ·{' '}
                        {run.output.qualityAudit.iterationsRun} {run.output.qualityAudit.iterationsRun === 1 ? 'pass' : 'iterations'}
                      </span>
                    )}
                    <span className="hidden sm:inline text-slate-400">·</span>
                    <span>
                      <strong>Ref:</strong> {run.output.referenceTextbook}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowQualityDetails((v) => !v)}
                    aria-expanded={showQualityDetails}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-semibold text-primary shadow-2xs transition-colors hover:bg-slate-50"
                  >
                    <ShieldCheck className="size-3.5" aria-hidden="true" />
                    {showQualityDetails ? 'Hide Quality & Iterations' : 'Inspect Quality & Iterations'}
                    <ChevronDown className={cn('size-3.5 transition-transform', showQualityDetails && 'rotate-180')} />
                  </button>
                </div>

                {qualityNotes.length > 0 && !showQualityDetails && (
                  <p className="text-amber-900">
                    <strong>Note:</strong> {qualityNotes.join(' · ')}
                  </p>
                )}

                <AnimatePresence initial={false}>
                  {showQualityDetails && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.22 }}
                      className="flex flex-col gap-4 overflow-hidden border-t border-slate-200 pt-3.5"
                    >
                      {/* Iteration Timeline */}
                      {run.output.qualityAudit?.iterationHistory &&
                        run.output.qualityAudit.iterationHistory.length > 0 && (
                          <div className="flex flex-col gap-2">
                            <p className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-slate-700">
                              <History className="size-3.5 text-primary" aria-hidden="true" />
                              Gemini Quality Check &amp; Iteration Process
                            </p>
                            <div className="grid gap-2.5 sm:grid-cols-2">
                              {run.output.qualityAudit.iterationHistory.map((step) => (
                                <div key={step.iteration} className="rounded-xl border border-slate-200 bg-white p-3.5">
                                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                                    <span className="font-bold text-primary">{step.stage}</span>
                                    {step.scenarios[0] && (
                                      <Badge
                                        variant={step.scenarios[0].verdict === 'APPROVED' ? 'success' : 'warning'}
                                        size="sm"
                                      >
                                        {step.scenarios[0].totalScore}/30
                                      </Badge>
                                    )}
                                  </div>
                                  <p className="mt-1.5 leading-relaxed text-slate-600">{step.challengerSummary}</p>
                                  {step.challengerDefects.length > 0 && (
                                    <p className="mt-1 text-[11px] text-amber-800">
                                      Flagged: {step.challengerDefects.slice(0, 2).join('; ')}
                                    </p>
                                  )}
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                      {/* 15-Rule Checklist Scorecard */}
                      {run.output.qualityAudit?.scenarios?.map((scAudit, sIdx) => (
                        <div key={sIdx} className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                          <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-3.5 py-2 font-bold text-slate-800">
                            <span>Scenario {sIdx + 1} · 15-Criterion Quality Report</span>
                            <span>
                              {scAudit.totalScore}/{scAudit.maxScore} · {scAudit.criticalGatesPassed}/{scAudit.totalCriticalGates} Critical
                            </span>
                          </div>
                          <div className="overflow-x-auto">
                            <table className="w-full border-collapse text-left text-[11.5px]">
                              <thead>
                                <tr className="border-b border-slate-100 text-slate-500">
                                  <th className="px-3 py-1.5">Rule</th>
                                  <th className="px-3 py-1.5">Check</th>
                                  <th className="px-3 py-1.5">Score</th>
                                  <th className="px-3 py-1.5">Verification Note</th>
                                </tr>
                              </thead>
                              <tbody>
                                {scAudit.criteria.map((cr) => (
                                  <tr key={cr.id} className="border-b border-slate-100 last:border-b-0">
                                    <td className="px-3 py-1.5 font-bold text-slate-700">{cr.id}</td>
                                    <td className="px-3 py-1.5 font-medium text-slate-800">{cr.name}</td>
                                    <td className="px-3 py-1.5">
                                      <Badge
                                        variant={cr.score === 2 ? 'success' : cr.score === 1 ? 'warning' : 'destructive'}
                                        size="sm"
                                      >
                                        {cr.score}/2
                                      </Badge>
                                    </td>
                                    <td className="px-3 py-1.5 text-slate-600">{cr.note}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      ))}

                      {/* Textbook Excerpts Checked */}
                      {run.output.retrievedPassages && run.output.retrievedPassages.length > 0 && (
                        <div className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-white p-3.5">
                          <span className="inline-flex items-center gap-1.5 font-bold text-slate-800">
                            <BookOpen className="size-3.5 text-primary" aria-hidden="true" />
                            Textbook Excerpts Referenced
                          </span>
                          {run.output.retrievedPassages.map((p, i) => (
                            <div key={i} className="leading-relaxed">
                              <span className="font-semibold text-slate-800">
                                {p.bookTitle} ({p.chapter}, p. {p.pageNumber}):
                              </span>{' '}
                              {p.excerpt}…
                            </div>
                          ))}
                        </div>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Professor Approval & Save to Database for Model Training */}
              <div className="flex flex-col gap-3 rounded-2xl border border-primary/20 bg-primary/[0.03] p-4 sm:p-5 print:hidden">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div className="flex size-8 items-center justify-center rounded-xl bg-primary/10 text-primary">
                      <Database className="size-4" aria-hidden="true" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">
                        Professor Approval &amp; Training Database
                      </h3>
                      <p className="text-xs text-slate-500">
                        Approve verified questions to store them in your database for future model training.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="secondary" size="sm">
                      {dbTotal} saved in Training DB
                    </Badge>
                    {dbTotal > 0 && (
                      <a
                        href={`${site.aiEndpoint}?view=export_jsonl`}
                        download="community_medicine_approved_training.jsonl"
                        className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-primary hover:bg-slate-50"
                      >
                        <Download className="size-3" />
                        Export Full DB (.jsonl)
                      </a>
                    )}
                  </div>
                </div>

                {approvalState.kind === 'saved' ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900">
                    <span className="inline-flex items-center gap-1.5 font-bold">
                      <CheckCircle2 className="size-4 text-emerald-600" aria-hidden="true" />
                      {approvalState.savedToDb
                        ? `Approved & saved to Training Database (Total saved: ${approvalState.totalSaved}).`
                        : approvalState.message || 'Approved! Download the JSONL training record below.'}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const blob = new Blob([`${approvalState.jsonlLine}\n`], {
                          type: 'application/x-ndjson;charset=utf-8',
                        })
                        const url = URL.createObjectURL(blob)
                        const a = document.createElement('a')
                        a.href = url
                        a.download = `training_${selectedComp?.code ?? 'CM'}.jsonl`
                        a.click()
                        URL.revokeObjectURL(url)
                      }}
                      className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3 font-semibold text-emerald-800 hover:bg-emerald-100/60"
                    >
                      <Download className="size-3.5" />
                      Download Training JSONL
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
                    <input
                      type="text"
                      value={reviewerNotes}
                      onChange={(e) => setReviewerNotes(e.target.value)}
                      placeholder="Optional professor note (e.g., Validated for UG CBME training set)…"
                      className="h-10 flex-1 rounded-xl border border-slate-200 bg-white px-3.5 text-xs text-slate-900 placeholder:text-slate-400 focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15"
                    />
                    <motion.button
                      type="button"
                      disabled={approvalState.kind === 'saving'}
                      whileTap={{ scale: 0.98 }}
                      onClick={async () => {
                        if (run.kind !== 'done' || !selectedComp) return
                        setApprovalState({ kind: 'saving' })
                        try {
                          const res = await approveCoupledMcqsForTraining({
                            topic: run.output.topic,
                            competencyCode: selectedComp.code,
                            competency: run.output.competency,
                            output: run.output,
                            model: run.model,
                            reviewerNotes,
                          })
                          if (res.savedToDb) {
                            setDbTotal(res.totalSaved)
                            const markAll: Record<number, { saved: boolean }> = {}
                            run.output.scenarios.forEach((_, idx) => {
                              markAll[idx] = { saved: true }
                            })
                            setApprovedIndices((prev) => ({ ...prev, ...markAll }))
                          }
                          setApprovalState({
                            kind: 'saved',
                            savedToDb: res.savedToDb,
                            totalSaved: res.totalSaved,
                            jsonlLine: res.jsonlLine,
                            message: res.message,
                          })
                        } catch (err) {
                          setApprovalState({
                            kind: 'error',
                            message: err instanceof Error ? err.message : 'Could not save to database.',
                          })
                        }
                      }}
                      className="inline-flex h-10 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-bold text-white shadow-xs transition-colors hover:bg-emerald-700 disabled:opacity-60"
                    >
                      <ShieldCheck className="size-4" aria-hidden="true" />
                      {approvalState.kind === 'saving' ? 'Saving…' : 'Approve & Save to DB'}
                    </motion.button>
                  </div>
                )}

                {approvalState.kind === 'error' && (
                  <p className="text-xs font-medium text-rose-700">{approvalState.message}</p>
                )}
              </div>
            </div>
          </motion.div>
        )}
    </section>
  )
}
