import { site } from '../config.ts'
import { AiError } from './ai.ts'
import {
  getEffectiveAiEndpoint,
  getSessionGeminiKey,
  runBrowserCoupledMcq,
  shouldAvoidRelativeProbe,
} from './liveConnection.ts'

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
  authorPosition?: string
  peerChallenge?: string
  distractorAuditNote?: string
  consensusDecision?: string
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
    modelsUsed?: { drafter: string; challenger: string; arbiter?: string }
    geminiQuotaExhausted?: boolean
    notice?: string
    scenarios: ScenarioAuditSummary[]
    iterationHistory?: IterationHistoryEntry[]
  }
}

const COUPLED_RESPONSE_CACHE = new Map<string, { data: CoupledMcqOutput; model?: string; ts: number }>()
const CACHE_TTL_MS = 5 * 60_000

export async function generateCoupledCommunityMedicineMcqs(params: {
  topic: string
  competencyCode: string
  competencyDescription: string
  domain: string
  level: string
  count: number
}): Promise<{ data: CoupledMcqOutput; model?: string }> {
  const effectiveEndpoint = getEffectiveAiEndpoint() || site.aiEndpoint
  const sessionKey = getSessionGeminiKey()
  const cacheKey = JSON.stringify([effectiveEndpoint, Boolean(sessionKey), params.topic, params.competencyCode, params.count])
  const cached = COUPLED_RESPONSE_CACHE.get(cacheKey)
  if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
    return { data: cached.data, model: cached.model }
  }

  if (shouldAvoidRelativeProbe(effectiveEndpoint)) {
    if (!sessionKey) {
      throw new AiError(
        'This live site is hosted on static GitHub Pages without a connected AI backend URL yet. Use the "Connect Live AI" box on the left to enter a session Gemini API key or your deployed backend URL.',
      )
    }
    const browserRes = await runBrowserCoupledMcq(sessionKey, params)
    COUPLED_RESPONSE_CACHE.set(cacheKey, { ...browserRes, ts: Date.now() })
    return browserRes
  }

  let r: Response
  try {
    r = await fetch(effectiveEndpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ task: 'coupled_cm_mcq', payload: params }),
      signal: AbortSignal.timeout(120_000),
    })
  } catch (err) {
    if (err instanceof Error && err.name === 'TimeoutError') {
      throw new AiError('Generation took longer than expected. Please try again or pick 1–2 questions.')
    }
    throw new AiError('Could not reach /api/ai. Make sure npm run dev (or npm run preview) is running.')
  }
  let j: any = null
  try {
    j = await r.json()
  } catch {
    /* handled below */
  }
  if (!r.ok || !j?.data) {
    if (sessionKey && (r.status === 503 || r.status === 404)) {
      const browserRes = await runBrowserCoupledMcq(sessionKey, params)
      COUPLED_RESPONSE_CACHE.set(cacheKey, { ...browserRes, ts: Date.now() })
      return browserRes
    }
    if (r.status === 404 && !j?.error) {
      const isGhPages = typeof window !== 'undefined' && window.location.hostname.endsWith('github.io')
      throw new AiError(
        isGhPages
          ? 'GitHub Pages hosts static files only (no /api/ai server, HTTP 404). Enter a session Gemini API key in "Connect Live AI" or set VITE_AI_ENDPOINT.'
          : 'AI API endpoint (/api/ai) returned HTTP 404. Connect a session key or custom backend URL in "Connect Live AI".',
      )
    }
    throw new AiError(j?.error || `Generation failed (HTTP ${r.status}).`)
  }
  const result = { data: j.data as CoupledMcqOutput, model: typeof j.model === 'string' ? j.model : undefined }
  COUPLED_RESPONSE_CACHE.set(cacheKey, { ...result, ts: Date.now() })
  return result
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
