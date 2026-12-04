import { useCallback, useEffect, useState } from 'react'
import {
  AlertTriangle,
  BookOpen,
  Calculator,
  CheckCircle2,
  Cpu,
  Download,
  FileText,
  History,
  Lock,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Upload,
  XCircle,
} from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  medqgenApi,
  type AuthUser,
  type CentralDocument,
  type CompetencyItem,
  type DashboardStats,
  type IterationRecord,
  type QualityPolicy,
  type QuestionRecord,
  type TopicCategory,
} from '@/lib/medqgen'

const COGNITIVE_LEVELS = ['Recall', 'Understanding', 'Application', 'Analysis', 'Data interpretation']
const DIFFICULTIES = ['Easy', 'Moderate', 'Hard']
const QUESTION_FORMATS = [
  'Definition and concept-based',
  'Epidemiological application',
  'Calculation-based',
  'Data interpretation',
  'Clinical and public-health scenario',
  'Screening and diagnostic test',
  'National health programme',
  'Biostatistics',
  'Demography',
  'Case-based public health',
]

export function MedQGenModule() {
  const [backendOnline, setBackendOnline] = useState<boolean | null>(null)
  const [user, setUser] = useState<AuthUser | null>(null)
  const [token, setToken] = useState('')
  const [authError, setAuthError] = useState('')

  const [dash, setDash] = useState<DashboardStats | null>(null)
  const [modelMeta, setModelMeta] = useState<any>(null)
  const [topics, setTopics] = useState<TopicCategory[]>([])
  const [competencies, setCompetencies] = useState<CompetencyItem[]>([])
  const [documents, setDocuments] = useState<CentralDocument[]>([])
  const [questions, setQuestions] = useState<QuestionRecord[]>([])
  const [policies, setPolicies] = useState<QualityPolicy[]>([])
  const [rules, setRules] = useState<any[]>([])
  const [iterSettings, setIterSettings] = useState({ max_iterations: 3, critic_provider: '', critic_model_id: '' })
  const [benchmarks, setBenchmarks] = useState<any[]>([])

  // Faculty Simple Generation Workbench State (predefined dropdowns only)
  const [selectedTopic, setSelectedTopic] = useState('')
  const [selectedCompId, setSelectedCompId] = useState<number | ''>('')
  const [nQuestions, setNQuestions] = useState(1)
  const [difficulty, setDifficulty] = useState('Moderate')
  const [cognitiveLevel, setCognitiveLevel] = useState('Application')
  const [questionFormat, setQuestionFormat] = useState('Epidemiological application')
  const [providerChoice, setProviderChoice] = useState<'default' | 'mock' | 'gemini' | 'openai_compatible'>('default')
  const [useCalc, setUseCalc] = useState(false)
  const [calcType, setCalcType] = useState<'screening_2x2' | 'cohort' | 'demography' | 'biostatistics_ci'>('screening_2x2')
  const [calcInputs, setCalcInputs] = useState({ tp: 80, fp: 20, fn: 20, tn: 180, a: 40, b: 160, c: 10, d: 190, numerator: 32, denominator: 1000, mean: 120, sd: 15, n: 100 })
  const [calcOutput, setCalcOutput] = useState<any>(null)
  const [genBusy, setGenBusy] = useState(false)
  const [genFeedback, setGenFeedback] = useState<{ ok: boolean; msg: string; summaries?: any[] } | null>(null)

  // Review & Bank state
  const [bankFilter, setBankFilter] = useState('')
  const [bankSearch, setBankSearch] = useState('')
  const [openHistoryId, setOpenHistoryId] = useState<number | null>(null)
  const [historyMap, setHistoryMap] = useState<Record<number, IterationRecord[]>>({})
  const [editingId, setEditingId] = useState<number | null>(null)
  const [editDraft, setEditDraft] = useState<{ stem: string; key: string; explanation: string; options: Array<{ option_id: string; text: string }> } | null>(null)

  // Admin Upload State
  const [uploadTitle, setUploadTitle] = useState('')
  const [uploadAuthority, setUploadAuthority] = useState('MoHFW / NMC India')
  const [uploadSourceType, setUploadSourceType] = useState('govt_programme')
  const [uploadTopic, setUploadTopic] = useState('Epidemiology')
  const [uploadFile, setUploadFile] = useState<File | null>(null)
  const [adminMsg, setAdminMsg] = useState('')

  const loadAll = useCallback(async () => {
    try {
      const [d, m, t, c, docs, qs, pol, rls, iset, bm] = await Promise.all([
        medqgenApi.dashboard(),
        medqgenApi.modelStatus(),
        medqgenApi.topics(),
        medqgenApi.competencies(),
        medqgenApi.documents(),
        medqgenApi.questions(),
        medqgenApi.qualityPolicies(),
        medqgenApi.rules(),
        medqgenApi.iterationSettings(),
        medqgenApi.benchmarks(),
      ])
      setBackendOnline(true)
      setDash(d)
      setModelMeta(m)
      setTopics(t.topics)
      setCompetencies(c.competencies)
      setDocuments(docs.documents)
      setQuestions(qs.questions)
      setPolicies(pol.policies)
      setRules(rls.rules)
      setIterSettings(iset)
      setBenchmarks(bm.datasets)
    } catch {
      setBackendOnline(false)
    }
  }, [])

  useEffect(() => {
    void loadAll()
  }, [loadAll])

  const quickLogin = async (email: string, password: string) => {
    setAuthError('')
    try {
      const res = await medqgenApi.login(email, password)
      setUser(res.user)
      setToken(res.access_token)
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Login failed')
    }
  }

  // Strictly verified + active + MCQ-assessable competencies filtered by selected topic
  const verifiedMcqCompetencies = competencies.filter(
    (c) =>
      c.verification_status === 'VERIFIED' &&
      c.mcq_assessable &&
      (!selectedTopic || c.topic === selectedTopic),
  )

  useEffect(() => {
    if (verifiedMcqCompetencies.length > 0 && !verifiedMcqCompetencies.some((c) => c.id === selectedCompId)) {
      setSelectedCompId(verifiedMcqCompetencies[0].id)
    } else if (verifiedMcqCompetencies.length === 0) {
      setSelectedCompId('')
    }
  }, [selectedTopic, competencies]) // eslint-disable-line react-hooks/exhaustive-deps

  const runCalc = async () => {
    try {
      const params =
        calcType === 'screening_2x2'
          ? { tp: calcInputs.tp, fp: calcInputs.fp, fn: calcInputs.fn, tn: calcInputs.tn }
          : calcType === 'cohort'
            ? { a: calcInputs.a, b: calcInputs.b, c: calcInputs.c, d: calcInputs.d, period: '1 year' }
            : calcType === 'demography'
              ? { numerator: calcInputs.numerator, denominator: calcInputs.denominator, indicator: 'IMR' }
              : { mean: calcInputs.mean, sd: calcInputs.sd, n: calcInputs.n }
      const res = await medqgenApi.calculate(calcType, params)
      setCalcOutput(res)
    } catch (err) {
      setGenFeedback({ ok: false, msg: err instanceof Error ? err.message : 'Calculation failed' })
    }
  }

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedCompId) return
    setGenBusy(true)
    setGenFeedback(null)
    try {
      const res = await medqgenApi.generate({
        subject_code: 'COMM',
        competency_id: Number(selectedCompId),
        cognitive_level: cognitiveLevel,
        difficulty,
        question_type: questionFormat,
        n_questions: nQuestions,
        n_options: 4,
        calculation_result: useCalc ? calcOutput : null,
        provider_override: providerChoice === 'default' ? null : providerChoice,
      })
      if (res.insufficient_evidence) {
        setGenFeedback({ ok: false, msg: res.reason })
      } else {
        setGenFeedback({
          ok: true,
          msg: `Generated ${res.question_ids.length} Community Medicine MCQ(s) through the autonomous iterative quality loop (${res.provider.status_label}). Questions entered the Faculty Review Queue.`,
          summaries: res.iteration_summaries,
        })
      }
      await loadAll()
    } catch (err) {
      setGenFeedback({ ok: false, msg: err instanceof Error ? err.message : 'Generation failed' })
    } finally {
      setGenBusy(false)
    }
  }

  const toggleHistory = async (qid: number) => {
    if (openHistoryId === qid) {
      setOpenHistoryId(null)
      return
    }
    if (!historyMap[qid]) {
      const res = await medqgenApi.iterations(qid)
      setHistoryMap((prev) => ({ ...prev, [qid]: res.iterations }))
    }
    setOpenHistoryId(qid)
  }

  const startEdit = (q: QuestionRecord) => {
    setEditingId(q.id)
    setEditDraft({
      stem: q.question_stem,
      key: q.correct_option_id,
      explanation: q.explanation,
      options: q.options.map((o) => ({ ...o })),
    })
  }

  const saveEdit = async (qid: number) => {
    if (!editDraft) return
    await medqgenApi.editQuestion(qid, {
      question_stem: editDraft.stem,
      options: editDraft.options,
      correct_option_id: editDraft.key,
      explanation: editDraft.explanation,
      change_summary: 'Faculty review edit',
    })
    setEditingId(null)
    setEditDraft(null)
    await loadAll()
  }

  const handleReview = async (qid: number, decision: string) => {
    await medqgenApi.reviewQuestion(qid, decision, `Reviewed via MedQGen Faculty Workbench (${decision})`)
    await loadAll()
  }

  const handleCentralUpload = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!uploadFile || !token) return
    setAdminMsg('')
    try {
      const fd = new FormData()
      fd.append('file', uploadFile)
      fd.append('subject_code', 'COMM')
      fd.append('source_type', uploadSourceType)
      fd.append('book_title', uploadTitle || uploadFile.name)
      fd.append('issuing_authority', uploadAuthority)
      fd.append('topic', uploadTopic)
      await medqgenApi.uploadCentralDocument(fd, token)
      setAdminMsg('Central document uploaded and indexed into Knowledge Repository.')
      setUploadFile(null)
      setUploadTitle('')
      await loadAll()
    } catch (err) {
      setAdminMsg(err instanceof Error ? err.message : 'Upload failed')
    }
  }

  const visibleQuestions = questions.filter((q) => {
    if (bankFilter && q.status !== bankFilter) return false
    if (bankSearch.trim()) {
      const needle = bankSearch.toLowerCase()
      return q.question_stem.toLowerCase().includes(needle) || q.competency_code.toLowerCase().includes(needle) || q.topic.toLowerCase().includes(needle)
    }
    return true
  })

  const activePolicy = policies.find((p) => p.status === 'ACTIVE') ?? policies[0]

  return (
    <section className="py-10 md:py-14">
      <div className="container flex flex-col gap-8">
        {/* Header & Auth / Dual-Key Status */}
        <div className="flex flex-col gap-5 rounded-2xl border bg-card p-6 shadow-sm lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="default">Community Medicine · NMC CBME 2024</Badge>
              {dash?.model_status.is_demo && <Badge variant="warning">DEMO MODE</Badge>}
              {activePolicy && (
                <Badge variant={activePolicy.status === 'ACTIVE' ? 'success' : 'warning'}>
                  Quality Policy: {activePolicy.status}
                </Badge>
              )}
            </div>
            <h1 className="mt-2 text-2xl font-bold md:text-3xl">MedQGen AI — Competency MCQ Platform</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Central RAG knowledge repository, autonomous Generator → Critic → Reviser → Validator loop, and mandatory faculty approval.
            </p>
          </div>

          <div className="flex flex-col gap-2.5 lg:items-end">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Badge variant={modelMeta?.dual_api_keys?.mcq_generation_key_configured ? 'ok' : 'warning'}>
                MCQ AI Key: {modelMeta?.dual_api_keys?.mcq_generation_key_configured ? 'Configured' : 'Not set (DEMO/Local)'}
              </Badge>
              <Badge variant={modelMeta?.dual_api_keys?.item_analysis_key_configured ? 'ok' : 'outline'}>
                Item Analysis Key: {modelMeta?.dual_api_keys?.item_analysis_key_configured ? 'Configured (Isolated)' : 'Separate'}
              </Badge>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {user ? (
                <>
                  <Badge variant="secondary" className="px-3 py-1">
                    Signed in: {user.full_name} ({user.role.toUpperCase()})
                  </Badge>
                  <Button type="button" variant="outline" size="sm" onClick={() => { setUser(null); setToken('') }}>
                    Sign out
                  </Button>
                </>
              ) : (
                <>
                  <Button type="button" variant="outline" size="sm" onClick={() => quickLogin('faculty@medqgen.local', 'medqgen123')}>
                    Sign in as Faculty
                  </Button>
                  <Button type="button" variant="default" size="sm" onClick={() => quickLogin('admin@medqgen.local', 'admin123')}>
                    Sign in as Admin
                  </Button>
                </>
              )}
              <Button type="button" variant="ghost" size="sm" onClick={loadAll} aria-label="Refresh MedQGen data">
                <RefreshCw className="size-4" />
              </Button>
            </div>
            {authError && <p className="text-xs text-destructive">{authError}</p>}
          </div>
        </div>

        {backendOnline === false && (
          <Alert variant="warning">
            <AlertTriangle aria-hidden="true" />
            <AlertTitle>MedQGen FastAPI backend is not running yet</AlertTitle>
            <AlertDescription>
              Start the backend server in a terminal to enable the full RAG repository, iterative loop, quality policy, and question bank:{' '}
              <code className="rounded bg-muted px-1.5 py-0.5 text-xs">
                uvicorn app.main:app --app-dir backend --port 8001 --reload
              </code>
            </AlertDescription>
          </Alert>
        )}

        <Tabs defaultValue="generate">
          <TabsList className="flex h-auto flex-wrap gap-1 bg-muted/60 p-1.5">
            <TabsTrigger value="dashboard">Dashboard</TabsTrigger>
            <TabsTrigger value="generate">Generate MCQs (Faculty)</TabsTrigger>
            <TabsTrigger value="bank">Review &amp; Bank ({questions.length})</TabsTrigger>
            <TabsTrigger value="knowledge">Knowledge &amp; Competencies</TabsTrigger>
            <TabsTrigger value="quality">Quality &amp; Rules</TabsTrigger>
            <TabsTrigger value="models">Models &amp; Benchmarks</TabsTrigger>
          </TabsList>

          {/* 1. DASHBOARD */}
          <TabsContent value="dashboard" className="mt-6 flex flex-col gap-6">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[
                ['Central Books', dash?.uploaded_books ?? 0, `${dash?.indexed_documents ?? 0} indexed`],
                ['Verified Competencies', dash?.verified_competencies ?? 0, `of ${dash?.total_competencies ?? 0} total`],
                ['Generated MCQs', dash?.generated_mcqs ?? 0, `${dash?.pending_review ?? 0} pending review`],
                ['Approved Bank', dash?.approved_questions ?? 0, `${dash?.rejected_questions ?? 0} rejected`],
              ].map(([label, val, sub]) => (
                <Card key={String(label)}>
                  <CardContent className="p-5">
                    <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{label}</p>
                    <p className="mt-1 text-3xl font-bold">{val}</p>
                    <p className="mt-1 text-xs text-muted-foreground">{sub}</p>
                  </CardContent>
                </Card>
              ))}
            </div>

            {dash && dash.indexed_documents === 0 && (
              <Alert>
                <BookOpen aria-hidden="true" />
                <AlertTitle>Load pilot Community Medicine central notes</AlertTitle>
                <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
                  <span>Index the built-in Community Medicine pilot reference (Epidemiology, 2x2 Screening, Biostatistics, NTEP/UIP) to test RAG generation immediately.</span>
                  <Button type="button" size="sm" onClick={async () => { await medqgenApi.loadSampleDocs(); await loadAll() }}>
                    Load &amp; Index Sample Notes
                  </Button>
                </AlertDescription>
              </Alert>
            )}
          </TabsContent>

          {/* 2. FACULTY SIMPLE GENERATION WORKBENCH */}
          <TabsContent value="generate" className="mt-6 flex flex-col gap-6">
            {activePolicy?.status === 'DRAFT' && (
              <Alert variant="warning">
                <AlertTriangle aria-hidden="true" />
                <AlertTitle>Experimental Validation Mode (DRAFT Quality Policy)</AlertTitle>
                <AlertDescription>
                  No finalized quality policy is active yet. Generated MCQs undergo experimental critic/deterministic validation and enter Faculty Review, but are not marked as final production benchmark passes.
                </AlertDescription>
              </Alert>
            )}

            <Card className="rounded-2xl">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Sparkles className="size-5 text-primary" aria-hidden="true" />
                  Faculty MCQ Generation Workbench
                </CardTitle>
                <CardDescription>
                  Select an approved Community Medicine topic and verified competency. Central textbook retrieval, rule enforcement, autonomous criticism, revision, and deterministic validation run automatically.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleGenerate} className="flex flex-col gap-5">
                  <div className="grid gap-4 md:grid-cols-2">
                    <div className="flex flex-col gap-1.5">
                      <label className="text-sm font-semibold">1. Subject</label>
                      <select disabled className="h-10 rounded-md border bg-muted/50 px-3 text-sm font-medium">
                        <option>Community Medicine (Indian MBBS — NMC CBME 2024)</option>
                      </select>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="cm-topic" className="text-sm font-semibold">2. Verified Topic (20 Official Topics)</label>
                      <select
                        id="cm-topic"
                        value={selectedTopic}
                        onChange={(e) => setSelectedTopic(e.target.value)}
                        className="h-10 rounded-md border border-input bg-background px-3 text-sm"
                      >
                        <option value="">All Topics with Verified Competencies</option>
                        {topics.map((t) => (
                          <option key={t.id} value={t.name}>
                            {t.code} — {t.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="cm-comp" className="text-sm font-semibold">
                      3. Approved MCQ-Assessable Competency ({verifiedMcqCompetencies.length} available)
                    </label>
                    <select
                      id="cm-comp"
                      value={selectedCompId}
                      onChange={(e) => setSelectedCompId(e.target.value ? Number(e.target.value) : '')}
                      className="h-11 rounded-md border border-input bg-background px-3 text-sm"
                    >
                      {verifiedMcqCompetencies.length === 0 ? (
                        <option value="">No verified MCQ-assessable competencies for this topic (Admin must verify)</option>
                      ) : (
                        verifiedMcqCompetencies.map((c) => (
                          <option key={c.id} value={c.id}>
                            [{c.official_code}] ({c.domain} · {c.nmc_level}) {c.description.slice(0, 140)}
                          </option>
                        ))
                      )}
                    </select>
                    <p className="text-xs text-muted-foreground">
                      Practical/communication competencies (Shows How / Performs) are excluded automatically.
                    </p>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="cm-count" className="text-sm font-semibold">4. Number of MCQs</label>
                      <select id="cm-count" value={nQuestions} onChange={(e) => setNQuestions(Number(e.target.value))} className="h-10 rounded-md border border-input bg-background px-3 text-sm">
                        {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
                      </select>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="cm-diff" className="text-sm font-semibold">5. Difficulty</label>
                      <select id="cm-diff" value={difficulty} onChange={(e) => setDifficulty(e.target.value)} className="h-10 rounded-md border border-input bg-background px-3 text-sm">
                        {DIFFICULTIES.map((d) => <option key={d} value={d}>{d}</option>)}
                      </select>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="cm-cog" className="text-sm font-semibold">6. Cognitive Level (Non-NMC)</label>
                      <select id="cm-cog" value={cognitiveLevel} onChange={(e) => setCognitiveLevel(e.target.value)} className="h-10 rounded-md border border-input bg-background px-3 text-sm">
                        {COGNITIVE_LEVELS.map((l) => <option key={l} value={l}>{l}</option>)}
                      </select>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <label htmlFor="cm-fmt" className="text-sm font-semibold">7. Question Format</label>
                      <select id="cm-fmt" value={questionFormat} onChange={(e) => setQuestionFormat(e.target.value)} className="h-10 rounded-md border border-input bg-background px-3 text-sm">
                        {QUESTION_FORMATS.map((f) => <option key={f} value={f}>{f}</option>)}
                      </select>
                    </div>
                  </div>

                  {/* Deterministic Calculation Helper */}
                  <div className="rounded-xl border bg-muted/30 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold">
                        <input type="checkbox" checked={useCalc} onChange={(e) => setUseCalc(e.target.checked)} className="size-4 accent-[hsl(var(--primary))]" />
                        <Calculator className="size-4 text-primary" aria-hidden="true" />
                        Attach Python-verified Epidemiology / Screening / Biostatistics calculation
                      </label>
                      {useCalc && (
                        <Button type="button" size="sm" variant="outline" onClick={runCalc}>
                          Verify Math in Python
                        </Button>
                      )}
                    </div>

                    {useCalc && (
                      <div className="mt-3 flex flex-col gap-3">
                        <div className="flex flex-wrap gap-3">
                          <select value={calcType} onChange={(e) => setCalcType(e.target.value as any)} className="h-9 rounded-md border bg-background px-3 text-sm">
                            <option value="screening_2x2">Screening 2×2 (Sensitivity, Specificity, PPV, NPV)</option>
                            <option value="cohort">Cohort Study (Relative Risk, AR%)</option>
                            <option value="demography">Demography (IMR per 1,000 live births)</option>
                            <option value="biostatistics_ci">Biostatistics (SE &amp; 95% CI)</option>
                          </select>
                          {calcType === 'screening_2x2' && (
                            <div className="flex flex-wrap gap-2 text-xs">
                              {(['tp', 'fp', 'fn', 'tn'] as const).map((k) => (
                                <label key={k} className="flex items-center gap-1">
                                  <span className="uppercase font-semibold">{k}:</span>
                                  <input type="number" value={calcInputs[k]} onChange={(e) => setCalcInputs({ ...calcInputs, [k]: Number(e.target.value) })} className="h-8 w-16 rounded border bg-background px-2" />
                                </label>
                              ))}
                            </div>
                          )}
                        </div>
                        {calcOutput && (
                          <p className="rounded-md border bg-background px-3 py-2 text-xs font-medium">
                            Verified: {calcOutput.working}
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-4 border-t pt-4">
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <span>Execution model:</span>
                      <select value={providerChoice} onChange={(e) => setProviderChoice(e.target.value as any)} className="h-8 rounded border bg-background px-2 text-xs">
                        <option value="default">Server Default ({dash?.model_status.provider ?? 'mock'})</option>
                        <option value="mock">DEMO MODE (Offline Grounded Test)</option>
                        <option value="gemini">Google Gemini (MCQ_AI_API_KEY)</option>
                        <option value="openai_compatible">MedGemma 27B vLLM Endpoint</option>
                      </select>
                    </div>

                    <Button type="submit" size="lg" loading={genBusy} disabled={!selectedCompId || backendOnline === false}>
                      {!genBusy && <Sparkles />}
                      {genBusy ? 'Running Iterative Quality Loop' : '8. Generate MCQs'}
                    </Button>
                  </div>
                </form>

                {genFeedback && (
                  <Alert variant={genFeedback.ok ? 'success' : 'destructive'} className="mt-5">
                    {genFeedback.ok ? <CheckCircle2 aria-hidden="true" /> : <XCircle aria-hidden="true" />}
                    <AlertTitle>{genFeedback.ok ? 'Generation Complete' : 'Generation Halted'}</AlertTitle>
                    <AlertDescription>{genFeedback.msg}</AlertDescription>
                  </Alert>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* 3. FACULTY REVIEW, ITERATION HISTORY & EXPORT BANK */}
          <TabsContent value="bank" className="mt-6 flex flex-col gap-5">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4">
              <div className="flex flex-wrap items-center gap-2">
                <select value={bankFilter} onChange={(e) => setBankFilter(e.target.value)} className="h-9 rounded-md border bg-background px-3 text-sm">
                  <option value="">All Statuses</option>
                  <option value="PENDING_FACULTY_REVIEW">Pending Faculty Review</option>
                  <option value="FACULTY_APPROVED">Faculty Approved</option>
                  <option value="REJECTED">Rejected</option>
                </select>
                <input
                  type="search"
                  value={bankSearch}
                  onChange={(e) => setBankSearch(e.target.value)}
                  placeholder="Search stem, competency, topic..."
                  className="h-9 w-64 rounded-md border bg-background px-3 text-sm"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {(['xlsx', 'docx', 'json'] as const).map((fmt) => (
                  <Button key={fmt} asChild variant="outline" size="sm">
                    <a href={`/api/v1/exports/${fmt}${bankFilter ? `?status=${bankFilter}` : ''}`} download>
                      <Download className="size-3.5" />
                      Export .{fmt}
                    </a>
                  </Button>
                ))}
              </div>
            </div>

            {visibleQuestions.length === 0 ? (
              <Card><CardContent className="p-8 text-center text-sm text-muted-foreground">No questions match this filter yet. Generate MCQs in the Faculty Workbench first.</CardContent></Card>
            ) : (
              visibleQuestions.map((q) => (
                <Card key={q.id} className="rounded-2xl">
                  <CardContent className="flex flex-col gap-4 p-6">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="outline">#{q.id} · {q.competency_code}</Badge>
                        <Badge variant="secondary">{q.cognitive_level} · {q.difficulty}</Badge>
                        {q.is_demo_generated && <Badge variant="warning">DEMO MODE</Badge>}
                        <Badge variant={q.status === 'FACULTY_APPROVED' ? 'success' : q.status === 'REJECTED' ? 'destructive' : 'warning'}>
                          {q.status}
                        </Badge>
                        <Badge variant={q.validation_status === 'PASSED_AUTOMATED_CHECKS' ? 'ok' : 'destructive'}>
                          {q.validation_status}
                        </Badge>
                      </div>
                      <Button type="button" variant="outline" size="sm" onClick={() => toggleHistory(q.id)}>
                        <History className="size-3.5" />
                        Iteration History ({q.versions.length})
                      </Button>
                    </div>

                    {editingId === q.id && editDraft ? (
                      <div className="flex flex-col gap-3 rounded-xl border bg-muted/20 p-4">
                        <textarea value={editDraft.stem} onChange={(e) => setEditDraft({ ...editDraft, stem: e.target.value })} rows={3} className="w-full rounded border bg-background p-2.5 text-sm" />
                        {editDraft.options.map((o, idx) => (
                          <div key={o.option_id} className="flex items-center gap-2">
                            <span className="w-6 font-bold">{o.option_id}.</span>
                            <input
                              value={o.text}
                              onChange={(e) => {
                                const next = [...editDraft.options]
                                next[idx] = { ...next[idx], text: e.target.value }
                                setEditDraft({ ...editDraft, options: next })
                              }}
                              className="h-9 flex-1 rounded border bg-background px-2.5 text-sm"
                            />
                          </div>
                        ))}
                        <div className="flex items-center gap-3">
                          <label className="text-xs font-semibold">Correct key:</label>
                          <select value={editDraft.key} onChange={(e) => setEditDraft({ ...editDraft, key: e.target.value })} className="h-8 rounded border bg-background px-2 text-sm">
                            {editDraft.options.map((o) => <option key={o.option_id} value={o.option_id}>{o.option_id}</option>)}
                          </select>
                        </div>
                        <textarea value={editDraft.explanation} onChange={(e) => setEditDraft({ ...editDraft, explanation: e.target.value })} rows={2} className="w-full rounded border bg-background p-2.5 text-sm" />
                        <div className="flex gap-2">
                          <Button type="button" size="sm" onClick={() => saveEdit(q.id)}>Save New Version</Button>
                          <Button type="button" size="sm" variant="ghost" onClick={() => setEditingId(null)}>Cancel</Button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <p className="text-base font-medium leading-relaxed">{q.question_stem}</p>
                        <ul className="grid gap-1.5 text-sm">
                          {q.options.map((o) => (
                            <li key={o.option_id} className={`rounded-md border px-3 py-2 ${o.option_id === q.correct_option_id ? 'border-success/40 bg-success-soft font-semibold' : 'bg-background'}`}>
                              <span className="mr-2 font-bold">{o.option_id}.</span>{o.text}
                            </li>
                          ))}
                        </ul>
                        <p className="text-sm text-muted-foreground"><strong>Explanation:</strong> {q.explanation}</p>
                      </>
                    )}

                    {q.sources.length > 0 && (
                      <div className="rounded-lg border bg-muted/30 p-3 text-xs">
                        <p className="font-bold uppercase tracking-wider text-muted-foreground">Retrieved Supporting Source(s)</p>
                        {q.sources.map((s, idx) => (
                          <p key={idx} className="mt-1"><strong>{s.book_title}</strong> ({s.chapter}, p. {s.page_number}): &ldquo;{s.excerpt}&rdquo;</p>
                        ))}
                      </div>
                    )}

                    {openHistoryId === q.id && historyMap[q.id] && (
                      <div className="rounded-xl border bg-muted/20 p-4 text-xs">
                        <p className="mb-2 font-bold uppercase tracking-wider text-muted-foreground">Autonomous Iteration &amp; Critic Trace</p>
                        <div className="flex flex-col gap-3">
                          {historyMap[q.id].map((it) => (
                            <div key={it.iteration_number} className="rounded-lg border bg-background p-3">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-bold">Iteration {it.iteration_number} — Decision: {it.gate_decision}</span>
                                <span className="text-muted-foreground">
                                  Gen: {it.generator_model} · Critic: {it.critic_model} ({it.critic_independent ? 'Independent' : 'Same-Model / Demo'}) · Policy: {it.policy_status}
                                </span>
                              </div>
                              {it.weaknesses.length > 0 && <p className="mt-1 text-destructive">Weaknesses: {it.weaknesses.join('; ')}</p>}
                              {it.revision_instructions.length > 0 && <p className="mt-0.5 text-muted-foreground">Revision instructions: {it.revision_instructions.join('; ')}</p>}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3">
                      <span className="text-xs text-muted-foreground">Ruleset {q.ruleset_version} · {q.model_provider}:{q.model_id}</span>
                      <div className="flex flex-wrap gap-2">
                        <Button type="button" size="sm" variant="outline" onClick={() => startEdit(q)}>Edit</Button>
                        <Button type="button" size="sm" variant="default" onClick={() => handleReview(q.id, 'FACULTY_APPROVED')}>Approve to Bank</Button>
                        <Button type="button" size="sm" variant="outline" onClick={() => handleReview(q.id, 'NEEDS_REVISION')}>Request Revision</Button>
                        <Button type="button" size="sm" variant="outline" onClick={() => handleReview(q.id, 'REJECTED')}>Reject</Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))
            )}
          </TabsContent>

          {/* 4. CENTRAL KNOWLEDGE & COMPETENCIES */}
          <TabsContent value="knowledge" className="mt-6 flex flex-col gap-6">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2"><FileText className="size-5 text-primary" />Central Knowledge Repository (Admin Managed)</CardTitle>
                <CardDescription>Faculty select automatically from indexed central sources; only Administrators upload, supersede, or resolve guideline conflicts.</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-4">
                {user?.role === 'admin' ? (
                  <form onSubmit={handleCentralUpload} className="grid gap-3 rounded-xl border bg-muted/30 p-4 md:grid-cols-3">
                    <input value={uploadTitle} onChange={(e) => setUploadTitle(e.target.value)} placeholder="Source title (e.g. Park Textbook / NTEP 2024)" className="h-9 rounded border bg-background px-3 text-sm" />
                    <input value={uploadAuthority} onChange={(e) => setUploadAuthority(e.target.value)} placeholder="Issuing authority" className="h-9 rounded border bg-background px-3 text-sm" />
                    <select value={uploadSourceType} onChange={(e) => setUploadSourceType(e.target.value)} className="h-9 rounded border bg-background px-3 text-sm">
                      <option value="textbook">Community Medicine Textbook</option>
                      <option value="govt_programme">Govt Health Programme Doc</option>
                      <option value="indian_guideline">Indian Public-Health Guideline</option>
                      <option value="icmr">ICMR Publication</option>
                      <option value="who">WHO Reference</option>
                    </select>
                    <select value={uploadTopic} onChange={(e) => setUploadTopic(e.target.value)} className="h-9 rounded border bg-background px-3 text-sm">
                      {topics.map((t) => <option key={t.id} value={t.name}>{t.name}</option>)}
                    </select>
                    <input type="file" accept=".pdf,.docx,.txt,.md" onChange={(e) => setUploadFile(e.target.files?.[0] ?? null)} className="text-sm" />
                    <Button type="submit" size="sm" disabled={!uploadFile}><Upload className="size-3.5" />Upload &amp; Index</Button>
                    {adminMsg && <p className="col-span-full text-xs font-medium text-primary">{adminMsg}</p>}
                  </form>
                ) : (
                  <p className="flex items-center gap-2 text-xs text-muted-foreground"><Lock className="size-3.5" />Sign in as Admin above to upload, supersede, or flag conflicting central sources.</p>
                )}

                <div className="grid gap-3 md:grid-cols-2">
                  {documents.map((d) => (
                    <div key={d.id} className="rounded-lg border p-3 text-sm">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold">{d.book_title}</span>
                        <Badge variant={d.source_status === 'ACTIVE' ? 'success' : 'warning'} size="sm">{d.source_status}</Badge>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">{d.source_type} · {d.issuing_authority} · {d.chunk_count} chunks ({d.status})</p>
                      {user?.role === 'admin' && d.source_status === 'ACTIVE' && (
                        <div className="mt-2 flex gap-2">
                          <Button type="button" size="sm" variant="outline" onClick={async () => { await medqgenApi.supersedeDoc(d.id, token); await loadAll() }}>Mark Superseded</Button>
                          <Button type="button" size="sm" variant="outline" onClick={async () => { await medqgenApi.flagConflict(d.id, 'Flagged for guideline review', token); await loadAll() }}>Flag Conflict</Button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Community Medicine Competencies (20 Official Topics)</CardTitle>
                <CardDescription>NMC domain and learning level (Knows / Knows How / Shows How / Performs) are preserved strictly separately from cognitive levels.</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                {competencies.map((c) => (
                  <div key={c.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 text-sm">
                    <div className="max-w-3xl">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="outline" size="sm">{c.official_code}</Badge>
                        <Badge variant="secondary" size="sm">{c.domain} · {c.nmc_level}</Badge>
                        <Badge variant={c.mcq_assessable ? 'ok' : 'destructive'} size="sm">{c.mcq_assessable ? 'MCQ-Assessable' : 'Non-MCQ Practical'}</Badge>
                        <Badge variant={c.verification_status === 'VERIFIED' ? 'success' : 'warning'} size="sm">{c.verification_status}</Badge>
                      </div>
                      <p className="mt-1">{c.description}</p>
                    </div>
                    {c.verification_status !== 'VERIFIED' && (
                      <Button type="button" size="sm" variant="outline" onClick={async () => { await medqgenApi.verifyCompetency(c.id); await loadAll() }}>
                        Verify
                      </Button>
                    )}
                  </div>
                ))}
              </CardContent>
            </Card>
          </TabsContent>

          {/* 5. QUALITY POLICY & RULES */}
          <TabsContent value="quality" className="mt-6 flex flex-col gap-6">
            {activePolicy && (
              <Card>
                <CardHeader>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <CardTitle className="flex items-center gap-2"><ShieldCheck className="size-5 text-primary" />{activePolicy.name}</CardTitle>
                      <CardDescription>{activePolicy.notes}</CardDescription>
                    </div>
                    {user?.role === 'admin' && activePolicy.status === 'DRAFT' && (
                      <Button type="button" size="sm" onClick={async () => { await medqgenApi.activatePolicy(activePolicy.id, token); await loadAll() }}>
                        Activate Quality Policy
                      </Button>
                    )}
                  </div>
                </CardHeader>
                <CardContent className="flex flex-col gap-3">
                  <div className="flex flex-wrap items-center gap-4 rounded-lg border bg-muted/30 p-3 text-sm">
                    <span><strong>Max Revision Iterations:</strong> {iterSettings.max_iterations}</span>
                    {user?.role === 'admin' && (
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min={1}
                          max={10}
                          value={iterSettings.max_iterations}
                          onChange={(e) => setIterSettings({ ...iterSettings, max_iterations: Number(e.target.value) })}
                          className="h-8 w-16 rounded border bg-background px-2"
                        />
                        <Button type="button" size="sm" variant="outline" onClick={async () => { await medqgenApi.updateIterationSettings(iterSettings, token); await loadAll() }}>
                          Save Iteration Cap
                        </Button>
                      </div>
                    )}
                  </div>

                  <div className="grid gap-2 md:grid-cols-2">
                    {activePolicy.criteria.map((cr) => (
                      <div key={cr.id} className="rounded-lg border p-3 text-sm">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold">{cr.criterion_id}: {cr.name}</span>
                          <Badge variant={cr.failure_type === 'HARD_FAIL' ? 'destructive' : 'warning'} size="sm">{cr.failure_type}</Badge>
                        </div>
                        <p className="mt-1 text-xs text-muted-foreground">{cr.description}</p>
                        <p className="mt-1 text-xs">Weight: {cr.weightage} · Min Threshold: {cr.min_threshold ?? 'Unset (DRAFT)'}</p>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            )}

            <Card>
              <CardHeader><CardTitle>Assessment Rules Hierarchy</CardTitle></CardHeader>
              <CardContent className="grid gap-2 md:grid-cols-2">
                {rules.map((r) => (
                  <div key={r.rule_id} className="rounded-lg border p-3 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold">{r.rule_id} — {r.name}</span>
                      <Badge variant={r.mandatory ? 'default' : 'outline'} size="sm">{r.tier}</Badge>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">{r.description}</p>
                  </div>
                ))}
              </CardContent>
            </Card>
          </TabsContent>

          {/* 6. MODELS & BENCHMARKS */}
          <TabsContent value="models" className="mt-6 flex flex-col gap-6">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2"><Cpu className="size-5 text-primary" />Model Configuration &amp; Health</CardTitle>
                <CardDescription>Supports local vLLM (`google/medgemma-27b-text-it`), Google Gemini (`MCQ_AI_API_KEY`), and offline DEMO MODE.</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-3 md:grid-cols-3">
                {(modelMeta?.available_providers ?? []).map((p: any) => (
                  <div key={p.provider} className="rounded-xl border p-4 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold">{p.provider}</span>
                      <Badge variant={p.connected ? 'success' : 'warning'} size="sm">{p.connected ? 'Ready' : 'Offline'}</Badge>
                    </div>
                    <p className="mt-1 text-xs font-medium">{p.model_id}</p>
                    <p className="mt-1 text-xs text-muted-foreground">{p.hardware_note}</p>
                    {p.config_errors?.length > 0 && <p className="mt-1 text-xs text-destructive">{p.config_errors[0]}</p>}
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Gold-Standard Model Benchmarking</CardTitle>
                <CardDescription>Locked faculty-approved evaluation datasets comparing real observed model pass rates and revision counts without fabrication.</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                {user?.role === 'admin' && (
                  <div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={async () => {
                        const approvedIds = questions.filter((q) => q.status === 'FACULTY_APPROVED').map((q) => q.id)
                        await medqgenApi.createBenchmark({ name: `CM Gold Set ${benchmarks.length + 1}`, question_ids: approvedIds, lock_immediately: true }, token)
                        await loadAll()
                      }}
                    >
                      Create Locked Benchmark from Approved Questions
                    </Button>
                  </div>
                )}
                {benchmarks.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No locked benchmark datasets created yet.</p>
                ) : (
                  benchmarks.map((b) => (
                    <div key={b.id} className="rounded-lg border p-4 text-sm">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold">{b.name} ({b.item_count} gold items)</span>
                        {user?.role === 'admin' && (
                          <Button type="button" size="sm" variant="outline" onClick={async () => { await medqgenApi.runBenchmark(b.id, 'mock', token); await loadAll() }}>
                            Evaluate Active Model
                          </Button>
                        )}
                      </div>
                      {b.runs?.map((r: any) => (
                        <p key={r.id} className="mt-2 text-xs text-muted-foreground">
                          Run ({r.provider}:{r.model_id}): {JSON.stringify(r.metrics)}
                        </p>
                      ))}
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>
    </section>
  )
}
