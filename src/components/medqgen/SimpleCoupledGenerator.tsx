import { useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Copy,
  Cpu,
  Eye,
  EyeOff,
  FileSpreadsheet,
  History,
  Layers,
  MessageSquarePlus,
  Printer,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  Strikethrough,
  Target,
  XCircle,
} from 'lucide-react'
import cmData from '@/data/community_medicine_competencies.json'
import { site } from '@/config'
import { AiError, fetchAiStatus } from '@/lib/ai'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { DnaHelixLoader } from '@/components/medqgen/DnaHelixLoader'
import { SilkySelect, type SilkyOption } from '@/components/medqgen/SilkySelect'
import {
  coupledOutputToExcelSheets,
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
  'Matching syllabus across K. Park 27e (Primary) & Sunder Lal 8e (Ref)…',
  'Drafting fresh clinical scenarios & rationales…',
  'Running 15-rule psychometric quality check & refinement…',
] as const

type RunState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'done'; output: CoupledMcqOutput; model?: string }
  | { kind: 'error'; message: string; quotaExhausted?: boolean; retryAfterSeconds?: number }

function cleanNote(raw: string): string {
  return raw.replace(/^[A-Z]\d+\s*:\s*/i, '').trim()
}

function formatCountdown(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))
  const m = Math.floor(s / 60)
  const rem = s % 60
  return `${m}:${String(rem).padStart(2, '0')}`
}

function compactTextbookTag(citation?: string, fallback?: string): string {
  const src = (citation || fallback || '').trim()
  if (!src) return 'Primary: K. Park 27e · Ref: Sunder Lal 8e'
  if (src.toLowerCase().includes('park') && src.toLowerCase().includes('sunder lal')) {
    return src.length > 68 ? `${src.slice(0, 65)}…` : src
  }
  const pageMatch = /p\.?\s*\d+/i.exec(src)
  const chMatch = /\b\d+\.\s*[^,(|]+/.exec(src)
  const bookTag = src.toLowerCase().includes('park') ? 'K. Park 27e (Primary)' : 'Sunder Lal 8e'
  if (chMatch && pageMatch) {
    return `${bookTag} · ${chMatch[0].trim()} · ${pageMatch[0]}`
  }
  return src.length > 60 ? `${src.slice(0, 57)}…` : src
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
  const [editOpenIdx, setEditOpenIdx] = useState<number | null>(null)
  const [editFeedback, setEditFeedback] = useState<Record<number, string>>({})
  const [regeneratingIdx, setRegeneratingIdx] = useState<number | null>(null)
  const [regenErrors, setRegenErrors] = useState<Record<number, string>>({})
  const [activeModelHint, setActiveModelHint] = useState<string>('')
  const [cooldownSeconds, setCooldownSeconds] = useState<number>(0)
  const [autoRetryOnReset, setAutoRetryOnReset] = useState<boolean>(false)

  useEffect(() => {
    let active = true
    void fetchAiStatus(site.aiEndpoint).then((st) => {
      if (!active) return
      const m = st.mcqGeneration?.model || st.model
      if (m) setActiveModelHint(m)
    })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (run.kind !== 'error' || cooldownSeconds <= 0) return
    const timer = window.setInterval(() => {
      setCooldownSeconds((prev) => (prev <= 1 ? 0 : prev - 1))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [run.kind, cooldownSeconds])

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
    setCooldownSeconds(0)
    setAutoRetryOnReset(false)
    setRun({ kind: 'loading' })
    setQuizAnswers({})
    setStruckOptions({})
    setRevealKeys(false)
    setShowQualityDetails(false)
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
      if (res.model) setActiveModelHint(res.model)
      setRun({ kind: 'done', output: res.data, model: res.model })
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch (err) {
      const aiErr = err instanceof AiError ? err : null
      const retryAfter = aiErr?.retryAfterSeconds
      const isQuota = Boolean(aiErr?.quotaExhausted || aiErr?.status === 429)
      if (isQuota) {
        setCooldownSeconds(retryAfter && retryAfter > 0 ? retryAfter : 60)
      }
      setRun({
        kind: 'error',
        message: err instanceof Error ? err.message : 'Could not generate MCQs right now.',
        quotaExhausted: isQuota,
        retryAfterSeconds: retryAfter,
      })
    }
  }

  useEffect(() => {
    if (run.kind === 'error' && run.quotaExhausted && autoRetryOnReset && cooldownSeconds === 0) {
      setAutoRetryOnReset(false)
      void triggerGenerate()
    }
  }, [run, autoRetryOnReset, cooldownSeconds])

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

  const handleRegenerateScenario = async (idx: number) => {
    if (run.kind !== 'done' || !selectedComp) return
    const feedback = (editFeedback[idx] ?? '').trim()
    if (!feedback) {
      setRegenErrors((prev) => ({ ...prev, [idx]: 'Describe how you would like this MCQ changed.' }))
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
    <section className="relative w-full overflow-x-clip px-4 py-3 sm:px-6 sm:py-5">
      {/* Trending Subtle Mesh Spotlight */}
      <div className="pointer-events-none absolute inset-x-0 -top-28 -z-10 flex justify-center overflow-hidden print:hidden">
        <div className="h-80 w-[56rem] rounded-full bg-gradient-to-r from-primary/15 via-teal-400/15 to-sky-400/15 blur-3xl" />
      </div>

      {/* 1. Zero-Scroll Single-Viewport Gradient-Framed Form */}
      {run.kind !== 'done' && (
        <motion.div
          key="composer"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
          className="mx-auto flex w-full max-w-[660px] flex-col"
        >

          {run.kind === 'loading' ? (
            <motion.div
              key="loading-card"
              initial={{ opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.24 }}
              aria-busy="true"
              aria-live="polite"
              className="rounded-[26px] bg-gradient-to-br from-primary/35 via-teal-400/25 to-sky-400/35 p-[1.5px] shadow-[0_22px_60px_-20px_rgba(17,64,122,0.22)]"
            >
              <div className="flex flex-col items-center justify-center rounded-[24.5px] bg-white px-6 py-10 text-center">
                <DnaHelixLoader />
                <p className="mt-3 text-base font-bold text-slate-900">
                  {LOADING_MESSAGES[loadingIdx]}
                </p>
                <div className="mt-3 flex items-center gap-2">
                  {LOADING_MESSAGES.map((_, idx) => (
                    <span
                      key={idx}
                      className={cn(
                        'h-2 rounded-full transition-all duration-300',
                        idx <= loadingIdx ? 'w-8 bg-gradient-to-r from-primary to-teal-500' : 'w-2.5 bg-slate-200',
                      )}
                    />
                  ))}
                </div>
                <p className="mt-2.5 text-xs font-medium text-slate-500">
                  {selectedComp?.code} · {count} {count === 1 ? 'scenario' : 'scenarios'}
                  {activeModelHint ? ` · Model: ${activeModelHint}` : ''}
                </p>
              </div>
            </motion.div>
          ) : (
            /* Gradient-Ring Framed Composer Card (Compact Single-Page Proportions) */
            <div className="rounded-[26px] bg-gradient-to-br from-primary/35 via-teal-400/25 to-indigo-400/30 p-[1.5px] shadow-[0_22px_65px_-20px_rgba(17,64,122,0.22)]">
              <div className="rounded-[24.5px] bg-white p-5 sm:p-6">
                {/* Interactive 3-Step Visual Bento Track */}
                <div className="mb-4 grid grid-cols-3 gap-2 rounded-2xl border border-slate-100 bg-slate-50/90 p-1.5">
                  {[
                    { num: '01', label: 'Topic', icon: BookOpen },
                    { num: '02', label: 'Competency', icon: Target },
                    { num: '03', label: `${count} ${count === 1 ? 'Case' : 'Cases'}`, icon: Layers },
                  ].map((st) => {
                    const Icon = st.icon
                    return (
                      <div
                        key={st.num}
                        className="flex items-center justify-center gap-2 rounded-xl bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 shadow-2xs"
                      >
                        <span className="flex size-5 shrink-0 items-center justify-center rounded-md bg-teal-500/10 text-teal-700">
                          <Icon className="size-3" aria-hidden="true" />
                        </span>
                        <span className="truncate">{st.label}</span>
                      </div>
                    )
                  })}
                </div>

                <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                  <SilkySelect
                    id="simple-topic"
                    label="1 · Community Medicine Topic (20 Topics)"
                    value={topicCode}
                    options={topicOptions}
                    onChange={setTopicCode}
                    searchPlaceholder="Type to filter topics…"
                  />

                  <div className="flex flex-col gap-2">
                    <SilkySelect
                      id="simple-comp"
                      label={`2 · NMC Competency (${topicCompetencies.length} available)`}
                      value={compCode}
                      options={competencyOptions}
                      onChange={setCompCode}
                      searchPlaceholder="Search CM code or keyword…"
                    />

                    {selectedComp && (
                      <div className="rounded-xl border border-sky-200/80 bg-gradient-to-r from-sky-50/80 via-white to-teal-50/70 px-3.5 py-2.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge variant="default" size="sm">{selectedComp.code}</Badge>
                          <Badge variant="secondary" size="sm">
                            {DOMAIN_LABELS[selectedComp.domain] ?? selectedComp.domain}
                          </Badge>
                          <Badge variant="secondary" size="sm">
                            {LEVEL_LABELS[selectedComp.level] ?? selectedComp.level}
                          </Badge>
                          <span
                            className={cn(
                              'ml-auto inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-semibold',
                              selectedComp.mcq_suitable
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-amber-100 text-amber-800',
                            )}
                          >
                            {selectedComp.mcq_suitable && <Check className="size-3" />}
                            {selectedComp.mcq_suitable ? 'MCQ Ideal' : 'Clinical Focus'}
                          </span>
                        </div>
                        <p className="mt-1.5 line-clamp-2 text-[11.5px] leading-snug text-slate-700">
                          {selectedComp.description}
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Compact Interactive Pill Selector */}
                  <div className="flex flex-col gap-2 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                        <Stethoscope className="size-3.5 text-teal-600" aria-hidden="true" />
                        3 · Scenarios Count
                      </span>
                      <span className="rounded-full bg-primary/10 px-2.5 py-0.5 text-[11px] font-bold text-primary">
                        {count} {count === 1 ? 'case' : 'cases'} · {count * 2} linked MCQs
                      </span>
                    </div>
                    <div
                      role="group"
                      aria-label="Number of scenarios"
                      className="grid grid-cols-5 gap-1.5 rounded-xl border border-slate-200/90 bg-white p-1 shadow-inner"
                    >
                      {[1, 2, 3, 4, 5].map((n) => {
                        const active = count === n
                        return (
                          <button
                            key={n}
                            type="button"
                            onClick={() => setCount(n)}
                            className={cn(
                              'relative h-9 cursor-pointer rounded-lg text-sm font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30',
                              active ? 'text-white' : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900',
                            )}
                          >
                            {active && (
                              <motion.span
                                layoutId="scenario-count-pill"
                                transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                                className="absolute inset-0 rounded-lg bg-gradient-to-r from-primary to-teal-600 shadow-sm"
                              />
                            )}
                            <span className="relative z-10">{n}</span>
                          </button>
                        )
                      })}
                    </div>
                  </div>

                  {run.kind === 'error' && (
                    <Alert
                      variant={run.quotaExhausted ? 'default' : 'destructive'}
                      className={cn(
                        'rounded-2xl',
                        run.quotaExhausted && 'border-amber-300 bg-amber-50/90 text-amber-950',
                      )}
                    >
                      {run.quotaExhausted ? (
                        <Clock className="size-4 text-amber-700" />
                      ) : (
                        <AlertCircle className="size-4" />
                      )}
                      <AlertTitle className="text-sm font-bold">
                        {run.quotaExhausted
                          ? 'AI token limit temporarily reached — retry in a moment'
                          : 'Generation failed'}
                      </AlertTitle>
                      <AlertDescription className="mt-1 flex flex-col gap-2.5 text-xs">
                        <span>{run.message}</span>
                        {run.quotaExhausted && (
                          <div className="flex flex-wrap items-center gap-2 pt-0.5">
                            <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300/80 bg-white px-2.5 py-1 font-bold text-amber-900">
                              <Clock className="size-3.5" aria-hidden="true" />
                              {cooldownSeconds > 0
                                ? `Quota resets in ${formatCountdown(cooldownSeconds)}`
                                : 'Ready to retry now'}
                            </span>
                            {cooldownSeconds > 0 && (
                              <button
                                type="button"
                                onClick={() => setAutoRetryOnReset((v) => !v)}
                                className={cn(
                                  'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors',
                                  autoRetryOnReset
                                    ? 'border-primary bg-primary text-white'
                                    : 'border-amber-300 bg-white text-amber-950 hover:bg-amber-100/70',
                                )}
                              >
                                {autoRetryOnReset
                                  ? `Auto-retrying at 0:00…`
                                  : 'Auto-retry when timer finishes'}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => void triggerGenerate()}
                              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                            >
                              <RefreshCw className="size-3.5" aria-hidden="true" />
                              Retry Now
                            </button>
                          </div>
                        )}
                      </AlertDescription>
                    </Alert>
                  )}

                  <motion.button
                    type="submit"
                    disabled={!selectedComp}
                    whileHover={{ y: -1.5, scale: 1.005 }}
                    whileTap={{ scale: 0.985 }}
                    className="group relative flex h-12 w-full cursor-pointer items-center justify-center gap-2 overflow-hidden rounded-2xl bg-gradient-to-r from-primary via-primary to-teal-600 px-6 text-sm font-bold text-white shadow-[0_14px_30px_-10px_rgba(17,64,122,0.55)] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <span className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/25 to-transparent transition-transform duration-700 group-hover:translate-x-full" />
                    <Sparkles className="size-4" aria-hidden="true" />
                    <span>Generate Coupled MCQs</span>
                  </motion.button>
                </form>
              </div>
            </div>
          )}
        </motion.div>
      )}

      {/* 2. Spacious Highlighted Interactive Clinical Report */}
      {run.kind === 'done' && (
        <motion.div
          key="report"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
          className="mx-auto flex w-full max-w-[880px] flex-col gap-6"
        >
          {/* Top Floating Navigation & Action Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white/90 px-4 py-3 shadow-sm backdrop-blur print:hidden">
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
                className="group inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl bg-gradient-to-r from-slate-900 to-primary px-4 text-xs font-semibold text-white shadow-xs transition-all hover:opacity-95"
              >
                <RefreshCw className="size-3.5 transition-transform duration-300 group-hover:rotate-180" />
                New Set
              </motion.button>
            </div>
          </div>

          {/* Highlighted Competency & Objectives Hero Sheet */}
          <div className="overflow-hidden rounded-3xl border border-slate-200/90 bg-white shadow-[0_14px_45px_-20px_rgba(15,23,42,0.14)]">
            <div className="h-1.5 w-full bg-gradient-to-r from-primary via-teal-500 to-sky-500" />
            <div className="flex flex-col gap-5 p-6 sm:p-8">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <span className="inline-flex rounded-full bg-primary/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-primary">
                    {run.output.topic}
                  </span>
                  <h2 className="mt-3 text-xl font-extrabold leading-snug tracking-tight text-slate-900 sm:text-2xl">
                    {run.output.competency}
                  </h2>
                </div>
                {(run.model || activeModelHint) && (
                  <Badge variant="secondary" size="sm" className="gap-1.5">
                    <Cpu className="size-3 text-primary" aria-hidden="true" />
                    Model used: {run.model || activeModelHint}
                  </Badge>
                )}
              </div>

              {run.output.specificLearningObjectives?.length > 0 && (
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {run.output.specificLearningObjectives.slice(0, 2).map((slo, i) => (
                    <div
                      key={i}
                      className="flex items-start gap-2.5 rounded-2xl border border-slate-200/80 bg-slate-50/80 px-4 py-3 text-xs leading-relaxed text-slate-700"
                    >
                      <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md bg-primary/10 text-[10px] font-bold text-primary">
                        {i + 1}
                      </span>
                      <span>{slo}</span>
                    </div>
                  ))}
                </div>
              )}

              {quizStats.total > 0 && (
                <div className="flex flex-col gap-2 rounded-2xl border border-sky-100 bg-sky-50/60 px-4 py-3.5 print:hidden">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="text-slate-700">
                      Interactive Self-Test Progress ({quizStats.answered}/{quizStats.total} answered)
                    </span>
                    {quizStats.answered > 0 ? (
                      <span className="rounded-full bg-white px-2.5 py-0.5 text-primary shadow-2xs">
                        {quizStats.correct}/{quizStats.answered} correct
                      </span>
                    ) : (
                      <span className="font-medium text-slate-500">Click any option below to test yourself</span>
                    )}
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200/80">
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
          </div>

          {run.output.scenarios.length === 0 && (
            <Alert className="rounded-2xl">
              <AlertTitle>No questions returned</AlertTitle>
              <AlertDescription>Click New Set to generate questions.</AlertDescription>
            </Alert>
          )}

          {/* Generously Spaced Scenario Cards */}
          {run.output.scenarios.map((sc, idx) => (
            <motion.article
              key={idx}
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, delay: idx * 0.06 }}
              className="flex flex-col gap-6 rounded-3xl border border-slate-200/90 bg-white p-6 shadow-[0_14px_45px_-22px_rgba(15,23,42,0.14)] sm:p-8"
            >
              {/* Highlighted Tinted Vignette Box */}
              <div className="rounded-2xl border border-sky-200/80 border-l-4 border-l-primary bg-gradient-to-br from-sky-50/80 via-white to-teal-50/50 p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center rounded-lg bg-primary px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-white">
                    Case Vignette {sc.number ?? idx + 1}
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white/90 px-3 py-1 text-[11px] font-semibold text-slate-600 shadow-2xs">
                    <BookOpen className="size-3 shrink-0 text-primary" aria-hidden="true" />
                    {compactTextbookTag(sc.textbookCitation, run.output.referenceTextbook)}
                  </span>
                </div>
                <p className="mt-4 text-[16px] font-medium leading-[1.7] text-slate-900">
                  {sc.scenario}
                </p>
              </div>

              {/* Generously Spaced Interactive Questions */}
              <div className="flex flex-col gap-5">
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
                      className="flex flex-col gap-4 rounded-2xl border border-slate-200/90 bg-slate-50/60 p-5 sm:p-6"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <p className="text-[15.5px] font-semibold leading-relaxed text-slate-900">
                          <span className="mr-2.5 inline-flex rounded-lg bg-primary/10 px-2.5 py-0.5 text-xs font-bold text-primary">
                            Part {tag}
                          </span>{' '}
                          {part.leadIn}
                        </p>
                        {picked && (
                          <motion.span
                            initial={{ scale: 0.85, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            className={cn(
                              'inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-1 text-xs font-bold',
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

                      <div className="flex flex-col gap-2.5">
                        {(['A', 'B', 'C', 'D'] as const).map((letter) => {
                          const isKey = part.correctOption === letter
                          const isPicked = picked === letter
                          const optKey = `${keyId}-${letter}`
                          const isStruck = Boolean(struckOptions[optKey]) && !isRevealed
                          const showRight = isRevealed && isKey
                          const showWrong = Boolean(picked) && isPicked && !isKey

                          return (
                            <div key={letter} className="group flex items-stretch gap-2.5">
                              <motion.button
                                type="button"
                                whileHover={{ x: 2 }}
                                whileTap={{ scale: 0.992 }}
                                onClick={() => toggleAnswer(keyId, letter)}
                                className={cn(
                                  'flex flex-1 cursor-pointer items-center gap-3.5 rounded-xl border px-4 py-3 text-left text-sm transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30',
                                  showRight
                                    ? 'border-emerald-500 bg-emerald-50 font-semibold text-emerald-950 shadow-xs'
                                    : showWrong
                                      ? 'border-rose-400 bg-rose-50 font-medium text-rose-950'
                                      : isStruck
                                        ? 'border-slate-200 bg-white/60 text-slate-400 line-through opacity-65'
                                        : 'border-slate-200 bg-white text-slate-800 shadow-2xs hover:border-primary/45 hover:shadow-sm',
                                )}
                              >
                                <span
                                  className={cn(
                                    'flex size-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold transition-colors',
                                    showRight
                                      ? 'bg-emerald-600 text-white'
                                      : showWrong
                                        ? 'bg-rose-600 text-white'
                                        : 'bg-slate-100 text-slate-700 group-hover:bg-primary group-hover:text-white',
                                  )}
                                >
                                  {letter}
                                </span>
                                <span className="flex-1 leading-relaxed">{part.options?.[letter] ?? ''}</span>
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
                                  title={isStruck ? 'Restore option' : 'Cross out distractor'}
                                  aria-label={isStruck ? `Restore option ${letter}` : `Cross out option ${letter}`}
                                  className={cn(
                                    'flex w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border transition-colors print:hidden',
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
                            <p className="rounded-xl border border-emerald-200/80 bg-emerald-50/75 px-4 py-3 text-xs leading-relaxed text-slate-800">
                              <strong className="text-emerald-900">Clinical Pearl ({part.correctOption}):</strong>{' '}
                              {part.rationale}
                            </p>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  )
                })}
              </div>

              {/* Clean Suggest Change & Regenerate Bar (zero DB clutter) */}
              <div className="flex flex-col gap-3 border-t border-slate-200/80 pt-4 print:hidden">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    disabled={regeneratingIdx === idx}
                    onClick={() => setEditOpenIdx((curr) => (curr === idx ? null : idx))}
                    className={cn(
                      'inline-flex h-9 cursor-pointer items-center gap-2 rounded-xl border px-3.5 text-xs font-semibold transition-all',
                      editOpenIdx === idx
                        ? 'border-primary bg-primary text-white shadow-xs'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-primary/40 hover:bg-slate-50 hover:text-primary',
                    )}
                  >
                    <MessageSquarePlus className="size-3.5" />
                    {editOpenIdx === idx ? 'Cancel Change Request' : 'Suggest Change & Regenerate'}
                  </button>

                  {run.output.qualityAudit?.scenarios?.[idx] && (
                    <Badge variant={run.output.qualityAudit.scenarios[idx].verdict === 'APPROVED' ? 'success' : 'warning'} size="sm" withIcon>
                      Quality: {run.output.qualityAudit.scenarios[idx].totalScore}/30
                    </Badge>
                  )}
                </div>

                <AnimatePresence initial={false}>
                  {editOpenIdx === idx && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.18 }}
                      className="overflow-hidden"
                    >
                      <div className="flex flex-col gap-2.5 rounded-2xl border border-primary/20 bg-primary/[0.03] p-3.5 sm:flex-row sm:items-center">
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
                          placeholder="Tell Gemini how to change this scenario (e.g., focus Part ii on calculation, change setting to PHC)…"
                          className="h-10 flex-1 rounded-xl border border-slate-200 bg-white px-3.5 text-xs text-slate-900 placeholder:text-slate-400 focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/15"
                        />
                        <button
                          type="button"
                          disabled={regeneratingIdx === idx}
                          onClick={() => void handleRegenerateScenario(idx)}
                          className="inline-flex h-10 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-bold text-white shadow-xs transition-colors hover:bg-primary/90 disabled:opacity-60"
                        >
                          <Send className="size-3.5" />
                          {regeneratingIdx === idx ? 'Regenerating…' : 'Regenerate This MCQ'}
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

          {/* Expandable Quality Check & Iteration Report */}
          <div className="flex flex-col gap-3 rounded-3xl border border-slate-200/90 bg-white p-5 text-xs text-slate-600 shadow-sm sm:p-6 print:hidden">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <Badge variant={qualityNotes.length === 0 ? 'success' : 'warning'} size="sm" withIcon>
                  {qualityNotes.length === 0 ? '15-Rule Check Passed' : 'Faculty Check Suggested'}
                </Badge>
                {run.output.qualityAudit?.scenarios?.[0] && (
                  <span className="font-bold text-slate-800">
                    {run.output.qualityAudit.scenarios[0].totalScore}/{run.output.qualityAudit.scenarios[0].maxScore} ·{' '}
                    {run.output.qualityAudit.scenarios[0].criticalGatesPassed}/9 critical ·{' '}
                    {run.output.qualityAudit.iterationsRun} {run.output.qualityAudit.iterationsRun === 1 ? 'pass' : 'iterations'}
                  </span>
                )}
                <span className="hidden text-slate-300 sm:inline">|</span>
                {(run.model || activeModelHint) && (
                  <>
                    <span className="text-slate-600">
                      <strong>Model used:</strong> {run.model || activeModelHint}
                    </span>
                    <span className="hidden text-slate-300 sm:inline">|</span>
                  </>
                )}
                <span className="text-slate-600">
                  <strong>Textbooks (Park Primary + Sunder Lal Ref):</strong> {run.output.referenceTextbook}
                </span>
              </div>

              <button
                type="button"
                onClick={() => setShowQualityDetails((v) => !v)}
                aria-expanded={showQualityDetails}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 font-semibold text-primary transition-colors hover:bg-primary hover:text-white"
              >
                <ShieldCheck className="size-3.5" aria-hidden="true" />
                {showQualityDetails ? 'Hide Quality & Iterations' : 'Inspect Quality & Iterations'}
                <ChevronDown className={cn('size-3.5 transition-transform', showQualityDetails && 'rotate-180')} />
              </button>
            </div>

            {qualityNotes.length > 0 && !showQualityDetails && (
              <p className="rounded-xl bg-amber-50 px-3.5 py-2 text-amber-900">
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
                  className="flex flex-col gap-5 overflow-hidden border-t border-slate-100 pt-4"
                >
                  {run.output.qualityAudit?.iterationHistory &&
                    run.output.qualityAudit.iterationHistory.length > 0 && (
                      <div className="flex flex-col gap-2.5">
                        <p className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-slate-700">
                          <History className="size-3.5 text-primary" aria-hidden="true" />
                          Gemini Quality Check &amp; Iteration Process
                        </p>
                        <div className="grid gap-3 sm:grid-cols-2">
                          {run.output.qualityAudit.iterationHistory.map((step) => (
                            <div key={step.iteration} className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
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
                              <p className="mt-2 leading-relaxed text-slate-600">{step.challengerSummary}</p>
                              {step.challengerDefects.length > 0 && (
                                <p className="mt-1.5 text-[11px] text-amber-800">
                                  Flagged: {step.challengerDefects.slice(0, 2).join('; ')}
                                </p>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                  {run.output.qualityAudit?.scenarios?.map((scAudit, sIdx) => (
                    <div key={sIdx} className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
                      <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-4 py-2.5 font-bold text-slate-800">
                        <span>Scenario {sIdx + 1} · 15-Criterion Quality Report</span>
                        <span>
                          {scAudit.totalScore}/{scAudit.maxScore} · {scAudit.criticalGatesPassed}/{scAudit.totalCriticalGates} Critical
                        </span>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full border-collapse text-left text-[11.5px]">
                          <thead>
                            <tr className="border-b border-slate-100 text-slate-500">
                              <th className="px-4 py-2">Rule</th>
                              <th className="px-4 py-2">Check</th>
                              <th className="px-4 py-2">Score</th>
                              <th className="px-4 py-2">Verification Note</th>
                            </tr>
                          </thead>
                          <tbody>
                            {scAudit.criteria.map((cr) => (
                              <tr key={cr.id} className="border-b border-slate-100 last:border-b-0">
                                <td className="px-4 py-2 font-bold text-slate-700">{cr.id}</td>
                                <td className="px-4 py-2 font-medium text-slate-800">{cr.name}</td>
                                <td className="px-4 py-2">
                                  <Badge
                                    variant={cr.score === 2 ? 'success' : cr.score === 1 ? 'warning' : 'destructive'}
                                    size="sm"
                                  >
                                    {cr.score}/2
                                  </Badge>
                                </td>
                                <td className="px-4 py-2 text-slate-600">{cr.note}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ))}

                  {run.output.retrievedPassages && run.output.retrievedPassages.length > 0 && (
                    <div className="flex flex-col gap-2.5 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
                      <span className="inline-flex items-center gap-1.5 font-bold text-slate-800">
                        <BookOpen className="size-3.5 text-primary" aria-hidden="true" />
                        Connected Dual-Textbook Excerpts (K. Park 27e Primary · Sunder Lal 8e Reference)
                      </span>
                      {run.output.retrievedPassages.map((p, i) => (
                        <div key={i} className="leading-relaxed">
                          <span
                            className={cn(
                              'mr-1.5 inline-flex rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider',
                              p.role === 'primary' || p.bookTitle.toLowerCase().includes('park')
                                ? 'bg-primary/15 text-primary'
                                : 'bg-slate-200 text-slate-700',
                            )}
                          >
                            {p.role === 'primary' || p.bookTitle.toLowerCase().includes('park') ? 'Primary' : 'Reference'}
                          </span>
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
        </motion.div>
      )}
    </section>
  )
}
