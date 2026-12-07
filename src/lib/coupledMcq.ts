import { site } from '../config.ts'
import { AiError } from './ai.ts'

export interface CmTopic {
  code: string
  number: number
  name: string
  label: string
}

export interface CmCompetency {
  code: string
  topic_code: string
  topic_name: string
  description: string
  domain: string
  level: string
  core: string
  teaching_methods: string
  assessment_methods: string
  mcq_suitable: boolean
}

export interface CoupledPart {
  leadIn: string
  options: Record<'A' | 'B' | 'C' | 'D', string>
  correctOption: 'A' | 'B' | 'C' | 'D'
  rationale?: string
}

export interface CoupledScenario {
  number: number
  scenario: string
  textbookCitation?: string
  part1: CoupledPart
  part2: CoupledPart
}

export interface ScenarioAuditSummary {
  totalScore: number
  maxScore: number
  criticalGatesPassed: number
  totalCriticalGates: number
  verdict: string
  defects: string[]
  criteria: Array<{ id: string; name: string; severity: 'CRIT' | 'HIGH'; score: number; note: string }>
}

export interface IterationHistoryEntry {
  iteration: number
  stage: string
  generatorModel: string
  challengerModel: string
  challengerSummary: string
  challengerDefects: string[]
  scenarios: ScenarioAuditSummary[]
}

export interface CoupledMcqOutput {
  topic: string
  competency: string
  specificLearningObjectives: string[]
  cognitiveLevel: string
  referenceTextbook: string
  scenarios: CoupledScenario[]
  retrievedPassages?: Array<{
    bookTitle: string
    chapter: string
    pageNumber: number
    excerpt: string
  }>
  qualityAudit?: {
    iterationsRun: number
    maxIterations: number
    modelsUsed?: { drafter: string; challenger?: string; arbiter?: string }
    notice?: string
    scenarios: ScenarioAuditSummary[]
    iterationHistory?: IterationHistoryEntry[]
  }
}

function normalizePart(raw: any): CoupledPart {
  const optsRaw = raw?.options
  const options: Record<'A' | 'B' | 'C' | 'D', string> = { A: '', B: '', C: '', D: '' }
  if (Array.isArray(optsRaw)) {
    ;(['A', 'B', 'C', 'D'] as const).forEach((l, i) => {
      options[l] = String(optsRaw[i] ?? '').trim()
    })
  } else if (optsRaw && typeof optsRaw === 'object') {
    ;(['A', 'B', 'C', 'D'] as const).forEach((l) => {
      options[l] = String(optsRaw[l] ?? optsRaw[l.toLowerCase()] ?? '').trim()
    })
  }
  const key = String(raw?.correctOption ?? raw?.correct_option ?? raw?.answer ?? 'A')
    .trim()
    .toUpperCase()
    .slice(0, 1)
  const correctOption: 'A' | 'B' | 'C' | 'D' =
    key === 'A' || key === 'B' || key === 'C' || key === 'D' ? key : 'A'

  return {
    leadIn: String(raw?.leadIn ?? raw?.lead_in ?? raw?.question ?? '').trim(),
    options,
    correctOption,
    rationale: raw?.rationale ? String(raw.rationale).trim() : undefined,
  }
}

export function normalizeCoupledOutput(
  raw: any,
  fallback?: { topic?: string; competencyCode?: string; competencyDescription?: string },
): CoupledMcqOutput {
  const rawScenarios = Array.isArray(raw?.scenarios)
    ? raw.scenarios
    : Array.isArray(raw?.items)
      ? raw.items
      : []

  const scenarios: CoupledScenario[] = rawScenarios.map((sc: any, idx: number) => ({
    number: Number(sc?.number ?? idx + 1) || idx + 1,
    scenario: String(sc?.scenario ?? sc?.vignette ?? sc?.stem ?? '').trim(),
    textbookCitation: sc?.textbookCitation ? String(sc.textbookCitation).trim() : undefined,
    part1: normalizePart(sc?.part1 ?? sc?.part_1 ?? sc?.i),
    part2: normalizePart(sc?.part2 ?? sc?.part_2 ?? sc?.ii),
  }))

  const slos = Array.isArray(raw?.specificLearningObjectives)
    ? raw.specificLearningObjectives.map((s: unknown) => String(s ?? '').trim()).filter(Boolean)
    : []

  return {
    topic: String(raw?.topic || fallback?.topic || 'Community Medicine'),
    competency: String(
      raw?.competency ||
        (fallback?.competencyCode ? `${fallback.competencyCode} — ${fallback.competencyDescription ?? ''}` : ''),
    ),
    specificLearningObjectives: slos,
    cognitiveLevel: String(raw?.cognitiveLevel || 'Interpretation and Problem-solving'),
    referenceTextbook: String(raw?.referenceTextbook || 'Sunder Lal, Adarsh, Pankaj 8e (2023)'),
    scenarios,
    retrievedPassages: Array.isArray(raw?.retrievedPassages) ? raw.retrievedPassages : undefined,
    qualityAudit: raw?.qualityAudit,
  }
}

export async function generateCoupledCommunityMedicineMcqs(params: {
  topic: string
  competencyCode: string
  competencyDescription: string
  domain: string
  level: string
  count: number
}): Promise<{ data: CoupledMcqOutput; model?: string }> {
  let lastErr = 'Could not generate MCQs right now.'
  for (let attempt = 0; attempt < 2; attempt++) {
    let r: Response
    try {
      r = await fetch(site.aiEndpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ task: 'coupled_cm_mcq', payload: params }),
        signal: AbortSignal.timeout(90_000),
      })
    } catch (err) {
      if (err instanceof Error && err.name === 'TimeoutError') {
        throw new AiError('Generation took longer than expected. Please try again or pick 1–2 scenarios.')
      }
      if (attempt === 0) {
        await new Promise((res) => setTimeout(res, 450))
        continue
      }
      throw new AiError('Could not reach /api/ai. Make sure npm run dev (or your live host) is running.')
    }

    let j: any = null
    try {
      j = await r.json()
    } catch {
      /* handled below */
    }
    if (r.ok && j?.data) {
      const normalized = normalizeCoupledOutput(j.data, params)
      if (normalized.scenarios.length === 0) {
        throw new AiError('The AI returned an empty question list. Please click Generate MCQs again.')
      }
      return { data: normalized, model: typeof j.model === 'string' ? j.model : undefined }
    }

    if ([502, 503, 504].includes(r.status) && attempt === 0) {
      lastErr = j?.error || `Generation failed (HTTP ${r.status}).`
      await new Promise((res) => setTimeout(res, 450))
      continue
    }
    if (r.status === 404 && !j?.error) {
      throw new AiError(
        'AI API endpoint (/api/ai) returned HTTP 404. Ensure Netlify Functions or `npm run dev` is active.',
      )
    }
    throw new AiError(j?.error || `Generation failed (HTTP ${r.status}).`)
  }
  throw new AiError(lastErr)
}

export async function regenerateSingleCoupledMcq(params: {
  topic: string
  competencyCode: string
  competencyDescription: string
  currentScenario: CoupledScenario
  userFeedback: string
}): Promise<{
  scenario: CoupledScenario
  audit?: ScenarioAuditSummary
  model?: string
  retrievedPassages?: CoupledMcqOutput['retrievedPassages']
}> {
  const r = await fetch(site.aiEndpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ task: 'regenerate_single_mcq', payload: params }),
    signal: AbortSignal.timeout(60_000),
  })
  const j = await r.json().catch(() => null)
  if (!r.ok || !j?.data?.scenario) {
    throw new AiError(j?.error || `Could not regenerate MCQ (HTTP ${r.status}).`)
  }
  const normalized = normalizeCoupledOutput({ scenarios: [j.data.scenario] })
  return {
    scenario: normalized.scenarios[0],
    audit: j.data.audit as ScenarioAuditSummary | undefined,
    model: typeof j.model === 'string' ? j.model : undefined,
    retrievedPassages: j.data.retrievedPassages,
  }
}

export async function approveCoupledMcqsForTraining(params: {
  topic: string
  competencyCode: string
  competency: string
  output: CoupledMcqOutput
  scenarioIndex?: number
  model?: string
  reviewerNotes?: string
}): Promise<{ savedToDb: boolean; id?: number; totalSaved: number; savedCount: number; jsonlLine: string; message?: string }> {
  const r = await fetch(site.aiEndpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ task: 'approve_mcq', payload: params }),
    signal: AbortSignal.timeout(15_000),
  })
  const j = await r.json().catch(() => null)
  if (!r.ok || !j) {
    throw new AiError(j?.error || `Could not save approval (HTTP ${r.status}).`)
  }
  return j
}

export async function fetchApprovedTrainingList(): Promise<{
  available: boolean
  total: number
  items: Array<{
    id: number
    topic: string
    competencyCode: string
    competency: string
    scenarioCount: number
    qualityScore: number
    criticalGatesPassed: number
    iterationsRun: number
    model: string
    promptText: string
    responseJson: string
    createdAt: string
  }>
}> {
  try {
    const r = await fetch(`${site.aiEndpoint}?view=approved`, { signal: AbortSignal.timeout(6_000) })
    if (!r.ok) return { available: false, total: 0, items: [] }
    return await r.json()
  } catch {
    return { available: false, total: 0, items: [] }
  }
}

/** Formats output strictly following docs/Output template for MCQs'.pdf */
export function formatCoupledOutputTemplate(out: CoupledMcqOutput): string {
  const slos = out.specificLearningObjectives
    .slice(0, 2)
    .map((s, i) => `${i + 1}. ${s}`)
    .join('\n')

  const blocks = out.scenarios.map((sc, idx) => {
    const num = sc.number ?? idx + 1
    const opts1 = (['A', 'B', 'C', 'D'] as const)
      .map((l) => `      ${l}) ${sc.part1.options?.[l] ?? ''}`)
      .join('\n')
    const opts2 = (['A', 'B', 'C', 'D'] as const)
      .map((l) => `      ${l}) ${sc.part2.options?.[l] ?? ''}`)
      .join('\n')

    return [
      `${num}) ${sc.scenario}`,
      '',
      `   i) ${sc.part1.leadIn}`,
      opts1,
      '',
      `   ii) ${sc.part2.leadIn}`,
      opts2,
      '',
      `Answer Key: i) - ${sc.part1.correctOption}, ii) - ${sc.part2.correctOption}`,
      `Cognitive Level: ${out.cognitiveLevel || 'Interpretation and/or Problem-solving (applied across parts i and ii)'}`,
      `Reference Textbook: ${out.referenceTextbook}`,
    ].join('\n')
  })

  return [
    `Topic: ${out.topic}`,
    `Competency: ${out.competency}`,
    'Specific Learning Objectives:',
    slos,
    '',
    ...blocks,
  ].join('\n')
}

export function coupledOutputToExcelSheets(out: CoupledMcqOutput) {
  const header = [
    'Scenario #',
    'Topic',
    'Competency',
    'Specific Learning Objectives',
    'Scenario Stem',
    'Part i) Lead-In',
    'i) A',
    'i) B',
    'i) C',
    'i) D',
    'i) Key',
    'Part ii) Lead-In',
    'ii) A',
    'ii) B',
    'ii) C',
    'ii) D',
    'ii) Key',
    'Cognitive Level',
    'Reference Textbook',
  ]
  const rows = out.scenarios.map((sc, idx) => [
    sc.number ?? idx + 1,
    out.topic,
    out.competency,
    out.specificLearningObjectives.join(' | '),
    sc.scenario,
    sc.part1.leadIn,
    sc.part1.options.A,
    sc.part1.options.B,
    sc.part1.options.C,
    sc.part1.options.D,
    sc.part1.correctOption,
    sc.part2.leadIn,
    sc.part2.options.A,
    sc.part2.options.B,
    sc.part2.options.C,
    sc.part2.options.D,
    sc.part2.correctOption,
    out.cognitiveLevel,
    out.referenceTextbook,
  ])
  return [{ name: 'Coupled_MCQs', rows: [header, ...rows] }]
}
