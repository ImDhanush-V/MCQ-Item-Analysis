import type { Analysis, ItemStat } from './stats.ts'
import type { Level } from './types.ts'
import { fmt, roundHalfUp, signed } from './format.ts'
import {
  getEffectiveAiEndpoint,
  getSessionGeminiKey,
  runBrowserItemRevise,
  shouldAvoidRelativeProbe,
} from './liveConnection.ts'
export { plainSummary } from './summary.ts'

export class AiError extends Error {}

export interface ModuleAiStatus {
  configured: boolean
  model?: string
  provider?: string
}

export interface AiStatus {
  ok: boolean
  configured: boolean
  model?: string
  provider?: string
  itemAnalysis?: ModuleAiStatus
  mcqGeneration?: ModuleAiStatus
  textbooks?: Array<{ book_title: string; status: string; page_count: number; chunk_count?: number }>
}

export interface ExtractedItemComponent {
  index: number
  label: string
  heading: string
  key: string
  difR: number
  difRating: string
  responded: number
  blank: number
  n: number
  diR: number
  diRating: string
  nfdWhole: string[]
  deWholeR: number
  deWholeRating: string
  action: string
  actionLevel: Level
  nOpt: number
  optionPct: Record<string, number>
  optionText?: string[]
}

export interface RevisionResult {
  diagnosis: string
  issues: string[]
  recommendations: string[]
  revisedDraft: string
}

export type BloomLevel = 'Remember' | 'Understand' | 'Apply' | 'Analyze'
export type TargetDifficulty = 'Ideal (50-60%)' | 'Acceptable (30-70%)' | 'Easy (>70%)' | 'Difficult (<30%)'

export interface GeneratedMcq {
  competency: string
  bloomLevel: string
  targetDifficulty: string
  replacesItem?: string
  stem: string
  options: Record<string, string>
  correctOption: string
  explanation: string
  distractorRationale: Record<string, string>
}

export interface McqGenerationResult {
  extractedSummary: string
  mcqs: GeneratedMcq[]
}

export async function fetchAiStatus(endpoint: string): Promise<AiStatus> {
  const effective = getEffectiveAiEndpoint() || endpoint
  if (shouldAvoidRelativeProbe(effective)) {
    const hasSessionKey = Boolean(getSessionGeminiKey())
    return {
      ok: hasSessionKey,
      configured: hasSessionKey,
      model: hasSessionKey ? 'gemini-3.5-flash-lite (browser session)' : undefined,
      provider: hasSessionKey ? 'gemini-direct' : 'static-no-backend',
      itemAnalysis: {
        configured: hasSessionKey,
        model: hasSessionKey ? 'gemini-3.5-flash-lite (browser session)' : undefined,
        provider: hasSessionKey ? 'gemini-direct' : 'static-no-backend',
      },
      mcqGeneration: {
        configured: hasSessionKey,
        model: hasSessionKey ? 'gemini-3.5-flash-lite (browser session)' : undefined,
        provider: hasSessionKey ? 'gemini-direct' : 'static-no-backend',
      },
    }
  }
  try {
    const r = await fetch(effective, { method: 'GET', signal: AbortSignal.timeout(5000) })
    const ctype = r.headers.get('content-type') || ''
    if (!r.ok || !ctype.includes('application/json')) return { ok: false, configured: false }
    const j = await r.json()
    const serverConfigured = Boolean(j?.configured)
    const sessionFallback = Boolean(getSessionGeminiKey())
    return {
      ok: Boolean(j?.ok),
      configured: serverConfigured || sessionFallback,
      model: typeof j?.model === 'string' ? j.model : undefined,
      provider: typeof j?.provider === 'string' ? j.provider : undefined,
      itemAnalysis: {
        configured: Boolean(j?.itemAnalysis?.configured) || sessionFallback,
        model: j?.itemAnalysis?.model,
        provider: j?.itemAnalysis?.provider,
      },
      mcqGeneration: {
        configured: Boolean(j?.mcqGeneration?.configured) || sessionFallback,
        model: j?.mcqGeneration?.model,
        provider: j?.mcqGeneration?.provider,
      },
      textbooks: Array.isArray(j?.textbooks) ? j.textbooks : undefined,
    }
  } catch {
    const sessionFallback = Boolean(getSessionGeminiKey())
    return {
      ok: sessionFallback,
      configured: sessionFallback,
      itemAnalysis: { configured: sessionFallback },
      mcqGeneration: { configured: sessionFallback },
    }
  }
}

async function postAi<T>(endpoint: string, task: 'revise' | 'generate_mcq', payload: unknown): Promise<{ data: T; model?: string }> {
  const effective = getEffectiveAiEndpoint() || endpoint
  const sessionKey = getSessionGeminiKey()
  if (task === 'revise' && shouldAvoidRelativeProbe(effective)) {
    if (!sessionKey) {
      throw new AiError('Connect your Gemini session API key or backend URL above to suggest new questions on the live site.')
    }
    return runBrowserItemRevise(sessionKey, payload) as Promise<{ data: T; model?: string }>
  }

  let r: Response
  try {
    r = await fetch(effective, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ task, payload }),
      signal: AbortSignal.timeout(45_000),
    })
  } catch {
    if (task === 'revise' && sessionKey) {
      return runBrowserItemRevise(sessionKey, payload) as Promise<{ data: T; model?: string }>
    }
    throw new AiError('Could not reach the AI endpoint (/api/ai). Make sure npm run dev or the backend Worker is running.')
  }
  let j: any = null
  try {
    j = await r.json()
  } catch {
    /* handled below */
  }
  if (!r.ok || !j?.data) {
    if (task === 'revise' && sessionKey && (r.status === 503 || r.status === 404)) {
      return runBrowserItemRevise(sessionKey, payload) as Promise<{ data: T; model?: string }>
    }
    if (r.status === 404 && !j?.error) {
      const isGhPages = typeof window !== 'undefined' && window.location.hostname.endsWith('github.io')
      throw new AiError(
        isGhPages
          ? 'GitHub Pages hosts static files only (no /api/ai server, HTTP 404). Open locally with `npm run dev` at http://localhost:5173/ or set VITE_AI_ENDPOINT to your deployed backend.'
          : 'AI API endpoint (/api/ai) returned HTTP 404. Launch with `npm run dev` (or configure Netlify /api/ai proxy).',
      )
    }
    throw new AiError(j?.error || `AI request failed (${r.status}).`)
  }
  return { data: j.data as T, model: typeof j.model === 'string' ? j.model : undefined }
}

/** Extract the key psychometric and content details of one analysed item component. */
export function extractItemComponent(a: Analysis, item: ItemStat): ExtractedItemComponent {
  return {
    index: item.index,
    label: item.label,
    heading: item.heading,
    key: item.key,
    difR: item.difR,
    difRating: item.difRating.label,
    responded: item.responded,
    blank: item.blank,
    n: a.n,
    diR: item.diR,
    diRating: item.diRating.label,
    nfdWhole: [...item.nfdWhole],
    deWholeR: item.deWholeR,
    deWholeRating: item.deWholeRating.label,
    action: item.action.text,
    actionLevel: item.action.level,
    nOpt: item.nOpt,
    optionPct: Object.fromEntries(
      Object.entries(item.optionPct).map(([k, v]) => [k, roundHalfUp(v, 1)]),
    ),
    optionText: a.dataset.optionText?.[item.index],
  }
}

/** Builds pre-filled question text when the Excel sheet contains headings or word-based options. */
export function prefillQuestionText(item: ExtractedItemComponent): string {
  const lines: string[] = []
  if (item.heading && item.heading !== item.label) lines.push(item.heading)
  if (item.optionText?.some(Boolean)) {
    item.optionText.forEach((opt, idx) => {
      if (opt) lines.push(`${String.fromCharCode(65 + idx)}. ${opt}`)
    })
  }
  return lines.join('\n')
}

export function summarizeExtractedComponent(c: ExtractedItemComponent): string {
  const parts = [
    `P = ${fmt(c.difR, 1)}% (${c.difRating}, ${c.responded}/${c.n} responded)`,
    `DI = ${signed(c.diR)} (${c.diRating})`,
    c.nfdWhole.length > 0 ? `NFDs: ${c.nfdWhole.join(', ')}` : '0 NFDs',
    `DE = ${fmt(c.deWholeR, 0)}%`,
  ]
  return parts.join(' · ')
}

export async function requestItemRevision(
  endpoint: string,
  params: { item: ExtractedItemComponent; questionText: string; competency: string },
) {
  return postAi<RevisionResult>(endpoint, 'revise', params)
}

export async function requestMcqGeneration(
  endpoint: string,
  params: {
    competency: string
    topic: string
    bloomLevel: BloomLevel
    targetDifficulty: TargetDifficulty
    count: number
    nOptions: number
    sourceContext: string
    extractedItems: ExtractedItemComponent[]
  },
) {
  return postAi<McqGenerationResult>(endpoint, 'generate_mcq', params)
}

export function formatMcqAsText(mcq: GeneratedMcq, index: number): string {
  const opts = Object.entries(mcq.options)
    .map(([k, v]) => `${k}. ${v}`)
    .join('\n')
  const rationales = Object.entries(mcq.distractorRationale ?? {})
    .map(([k, v]) => `  - ${k}: ${v}`)
    .join('\n')
  return [
    `MCQ ${index + 1} [${mcq.competency} | ${mcq.bloomLevel} | Target P: ${mcq.targetDifficulty}]${mcq.replacesItem ? ` (Replaces ${mcq.replacesItem})` : ''}`,
    mcq.stem,
    opts,
    `Correct Answer: ${mcq.correctOption}`,
    `Explanation: ${mcq.explanation}`,
    rationales ? `Distractor Rationale:\n${rationales}` : '',
  ].filter(Boolean).join('\n\n')
}

const RULE_NUMBERS = [0, 5, 30, 50, 60, 70, 100, 0.2, 0.3, 0.35, 0.4, 0.5, 0.7, 0.8]

/** Every number the AI is allowed to quote from an analysis, as plain numbers. */
export function allowedNumbers(a: Analysis, only?: ItemStat): Set<number> {
  const s = new Set<number>(RULE_NUMBERS)
  const add = (x: number | null | undefined) => {
    if (x !== null && x !== undefined && Number.isFinite(x)) {
      s.add(roundHalfUp(x, 0))
      s.add(roundHalfUp(x, 1))
      s.add(roundHalfUp(x, 2))
      s.add(Math.abs(roundHalfUp(x, 2)))
    }
  }
  const level = { good: 0, ok: 0, warn: 0, bad: 0 }
  a.items.forEach((i) => level[i.action.level]++)
  ;[a.n, a.k, a.g, a.nMedium, a.mean, a.sd, a.alpha, a.alphaR, a.min, a.max, a.median, level.good, level.ok, level.warn, level.bad].forEach(add)
  for (const i of only ? [only] : a.items) {
    ;[
      i.hlPercent, i.dif, i.difR, i.di, i.diR, i.de, i.deR, i.deWhole, i.deWholeR,
      i.nfd.length, i.nfdWhole.length, i.correct, i.responded, i.blank, i.invalid,
      i.highCorrect, i.lowCorrect, i.hlDenominator, a.nOptions - 1,
      ...Object.values(i.optionPct), ...Object.values(i.optionPctHL),
    ].forEach(add)
  }
  return s
}

/** Returns any invented question labels or numbers not matching the calculated analysis. */
export function verifyText(text: string, a: Analysis, only?: ItemStat): string[] {
  const problems: string[] = []
  const labels = new Set(a.items.map((i) => i.label.toLowerCase()))
  const rest = text.replace(/\b(Q|Question|Item)\s?(\d+)\b/gi, (m) => {
    if (!labels.has(m.replace(/\s/g, '').toLowerCase()) && !labels.has(m.toLowerCase())) problems.push(`label ${m}`)
    return ' '
  })
  const allowed = allowedNumbers(a, only)
  for (const m of rest.matchAll(/(?<![\w.])-?\d+(?:\.\d+)?/g)) {
    const v = Number(m[0])
    if (![v, Math.abs(v)].some((x) => allowed.has(x) || [...allowed].some((y) => Math.abs(y - x) < 1e-9))) {
      problems.push(`number ${m[0]}`)
    }
  }
  return problems
}
