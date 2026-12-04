// API client for the MedQGen AI FastAPI backend (/api/v1/*)

export interface AuthUser {
  id: number
  email: string
  full_name: string
  role: 'admin' | 'faculty'
}

export interface TopicCategory {
  id: number
  code: string
  name: string
  display_order: number
}

export interface CompetencyItem {
  id: number
  official_code: string
  description: string
  domain: string
  core_status: string
  organ_system: string
  topic: string
  subtopic: string
  nmc_level: string
  mcq_assessable: boolean
  curriculum_version: string
  is_sample: boolean
  verification_status: string
}

export interface CentralDocument {
  id: number
  filename: string
  file_type: string
  source_type: string
  topic_category: string
  source_status: string
  conflict_note: string
  book_title: string
  author: string
  issuing_authority: string
  edition: string
  effective_date: string
  last_reviewed_date: string
  page_count: number
  ocr_required: boolean
  status: string
  chunk_count: number
}

export interface QuestionRecord {
  id: number
  competency_code: string
  topic: string
  question_stem: string
  options: Array<{ option_id: string; text: string }>
  correct_option_id: string
  explanation: string
  option_rationales: Record<string, string>
  cognitive_level: string
  difficulty: string
  question_type: string
  status: string
  validation_status: string
  ruleset_version: string
  model_provider: string
  model_id: string
  is_demo_generated: boolean
  sources: Array<{ book_title: string; chapter: string; page_number: number; excerpt: string; similarity_score: number }>
  validations: Array<{
    status: string
    checks: Array<{ code: string; name: string; passed: boolean }>
    failed_checks: string[]
    warnings: string[]
    suggested_corrections: string[]
    validator_version: string
  }>
  versions: Array<{ version_number: number; change_summary: string; created_at: string | null }>
}

export interface IterationRecord {
  iteration_number: number
  critic_findings: {
    criterion_scores?: Record<string, number>
    weaknesses?: string[]
    suggested_corrections?: string[]
    source_evidence?: string[]
    critical_medical_ambiguity?: boolean
  }
  weaknesses: string[]
  revision_instructions: string[]
  deterministic_checks: { status?: string; failed_checks?: string[]; warnings?: string[] }
  criterion_scores: Record<string, number>
  gate_decision: 'PASS' | 'REVISE' | 'HUMAN_REVIEW_REQUIRED'
  generator_model: string
  critic_model: string
  critic_independent: boolean
  policy_version: string
  policy_status: string
}

export interface QualityCriterion {
  id: number
  criterion_id: string
  name: string
  description: string
  weightage: number
  min_threshold: number | null
  failure_type: 'HARD_FAIL' | 'SOFT_FAIL'
  validation_method: string
  mandatory: boolean
  version: string
  is_active: boolean
}

export interface QualityPolicy {
  id: number
  name: string
  version: string
  status: 'DRAFT' | 'ACTIVE' | 'ARCHIVED'
  overall_pass_score: number
  notes: string
  criteria: QualityCriterion[]
}

export interface DashboardStats {
  uploaded_books: number
  indexed_documents: number
  total_competencies: number
  verified_competencies: number
  generated_mcqs: number
  pending_review: number
  approved_questions: number
  rejected_questions: number
  active_subjects: string[]
  model_status: {
    provider: string
    model_id: string
    is_demo: boolean
    connected: boolean
    status_label: string
    hardware_note: string
    config_errors: string[]
  }
}

const API_BASE = '/api/v1'

async function apiFetch<T>(path: string, opts: RequestInit = {}, token?: string): Promise<T> {
  const headers = new Headers(opts.headers || {})
  if (token) headers.set('Authorization', `Bearer ${token}`)
  if (opts.body && !(opts.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }
  const r = await fetch(`${API_BASE}${path}`, { ...opts, headers })
  const text = await r.text()
  let data: any = null
  try {
    data = text ? JSON.parse(text) : {}
  } catch {
    /* non-json error */
  }
  if (!r.ok) {
    throw new Error(data?.detail || data?.error || `Backend HTTP ${r.status}`)
  }
  return data as T
}

export const medqgenApi = {
  dashboard: () => apiFetch<DashboardStats>('/analytics/dashboard'),
  modelStatus: () => apiFetch<any>('/models/status'),
  login: (email: string, password: string) =>
    apiFetch<{ access_token: string; user: AuthUser }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  topics: () => apiFetch<{ topics: TopicCategory[] }>('/competencies/topics?subject_code=COMM'),
  competencies: (params = '') => apiFetch<{ competencies: CompetencyItem[] }>(`/competencies?subject_code=COMM${params}`),
  verifyCompetency: (id: number) => apiFetch(`/competencies/${id}/verify`, { method: 'POST' }),
  importNmc: (file: File) => {
    const fd = new FormData()
    fd.append('file', file)
    return apiFetch<{ imported_count: number }>('/competencies/import-nmc', { method: 'POST', body: fd })
  },
  documents: () => apiFetch<{ documents: CentralDocument[] }>('/documents?subject_code=COMM'),
  loadSampleDocs: () => apiFetch('/documents/load-sample', { method: 'POST' }),
  uploadCentralDocument: (fd: FormData, token: string) =>
    apiFetch('/documents/upload', { method: 'POST', body: fd }, token),
  flagConflict: (docId: number, conflict_note: string, token: string) =>
    apiFetch(`/documents/${docId}/flag-conflict`, { method: 'POST', body: JSON.stringify({ conflict_note }) }, token),
  supersedeDoc: (docId: number, token: string) =>
    apiFetch(`/documents/${docId}/supersede`, { method: 'POST' }, token),
  rules: () => apiFetch<{ rules: any[] }>('/rules?subject_code=COMM'),
  calculate: (calc_type: string, params: Record<string, unknown>) =>
    apiFetch<any>('/generation/calculate', { method: 'POST', body: JSON.stringify({ calc_type, params }) }),
  generate: (payload: Record<string, unknown>) =>
    apiFetch<any>('/generation/run', { method: 'POST', body: JSON.stringify(payload) }),
  questions: (status = '', search = '') =>
    apiFetch<{ questions: QuestionRecord[] }>(
      `/questions?${new URLSearchParams({ ...(status ? { status } : {}), ...(search ? { search } : {}) }).toString()}`,
    ),
  editQuestion: (id: number, payload: Record<string, unknown>) =>
    apiFetch(`/questions/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  reviewQuestion: (id: number, decision: string, comments: string) =>
    apiFetch(`/questions/${id}/review`, { method: 'POST', body: JSON.stringify({ decision, comments }) }),
  iterations: (questionId: number) => apiFetch<{ iterations: IterationRecord[] }>(`/admin/iterations/${questionId}`),
  qualityPolicies: () => apiFetch<{ policies: QualityPolicy[] }>('/admin/quality-policy'),
  updateCriterion: (critPk: number, payload: Record<string, unknown>, token: string) =>
    apiFetch(`/admin/quality-policy/criteria/${critPk}`, { method: 'PUT', body: JSON.stringify(payload) }, token),
  activatePolicy: (policyId: number, token: string) =>
    apiFetch(`/admin/quality-policy/${policyId}/activate`, { method: 'POST' }, token),
  iterationSettings: () => apiFetch<{ max_iterations: number; critic_provider: string; critic_model_id: string }>('/admin/iteration-settings'),
  updateIterationSettings: (payload: Record<string, unknown>, token: string) =>
    apiFetch('/admin/iteration-settings', { method: 'PUT', body: JSON.stringify(payload) }, token),
  benchmarks: () => apiFetch<{ datasets: any[] }>('/benchmarks'),
  createBenchmark: (payload: Record<string, unknown>, token: string) =>
    apiFetch('/benchmarks/datasets', { method: 'POST', body: JSON.stringify(payload) }, token),
  runBenchmark: (datasetId: number, provider: string, token: string) =>
    apiFetch(`/benchmarks/datasets/${datasetId}/evaluate?provider=${encodeURIComponent(provider)}`, { method: 'POST' }, token),
}
