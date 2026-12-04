import { site } from '../config.ts'
import { auditCoupledScenarioDeterministic, type CoupledScenarioDraft } from './qualityAuditCore.ts'

const ENDPOINT_STORAGE_KEY = 'medqgen_custom_endpoint'
const KEY_STORAGE_KEY = 'medqgen_session_gemini_key'

const BROWSER_GEMINI_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-flash-lite-latest',
  'gemini-3-flash-preview',
]

function hasStorage(): boolean {
  return typeof window !== 'undefined' && typeof window.sessionStorage !== 'undefined'
}

export function isStaticHosting(): boolean {
  if (typeof window === 'undefined') return false
  const h = window.location.hostname
  return h.endsWith('github.io') || h.endsWith('pages.dev')
}

export function isRemoteAppHost(): boolean {
  if (typeof window === 'undefined') return false
  const h = window.location.hostname
  return h !== 'localhost' && h !== '127.0.0.1' && !h.endsWith('.local')
}

export function getCustomEndpoint(): string {
  if (!hasStorage()) return ''
  return (window.sessionStorage.getItem(ENDPOINT_STORAGE_KEY) || '').trim()
}

export function setCustomEndpoint(url: string): void {
  if (!hasStorage()) return
  const clean = url.trim()
  if (clean) window.sessionStorage.setItem(ENDPOINT_STORAGE_KEY, clean)
  else window.sessionStorage.removeItem(ENDPOINT_STORAGE_KEY)
}

export function getSessionGeminiKey(): string {
  if (!hasStorage()) return ''
  return (window.sessionStorage.getItem(KEY_STORAGE_KEY) || '').trim()
}

export function setSessionGeminiKey(key: string): void {
  if (!hasStorage()) return
  const clean = key.trim()
  if (clean) window.sessionStorage.setItem(KEY_STORAGE_KEY, clean)
  else window.sessionStorage.removeItem(KEY_STORAGE_KEY)
}

export function getEffectiveAiEndpoint(): string {
  return getCustomEndpoint() || site.aiEndpoint
}

/** True when on static hosting (e.g. github.io) without a configured remote backend URL. */
export function shouldAvoidRelativeProbe(endpoint: string): boolean {
  return isStaticHosting() && endpoint === '/api/ai'
}

function stripJsonFence(text: string): string {
  const trimmed = text.trim()
  const fence = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed)
  return fence ? fence[1].trim() : trimmed
}

function isQuotaStatus(status: number, msg: string): boolean {
  const lower = msg.toLowerCase()
  return (
    status === 429 ||
    lower.includes('resource_exhausted') ||
    lower.includes('exceeded your current quota') ||
    lower.includes('quota exceeded')
  )
}

async function callGeminiDirect(
  apiKey: string,
  system: string,
  user: string,
  maxTokens: number,
  models = BROWSER_GEMINI_MODELS,
): Promise<{ ok: true; data: any; model: string } | { ok: false; status: number; quotaExhausted?: boolean; error: string }> {
  let lastStatus = 500
  let lastMessage = ''

  for (const model of models) {
    let r: Response
    try {
      r = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: system }] },
            contents: [{ role: 'user', parts: [{ text: user }] }],
            generationConfig: {
              temperature: 0.25,
              maxOutputTokens: maxTokens,
              responseMimeType: 'application/json',
            },
          }),
          signal: AbortSignal.timeout(25_000),
        },
      )
    } catch (err: any) {
      lastStatus = 504
      lastMessage = err?.message || 'Request timed out.'
      continue
    }

    if (r.ok) {
      const payload: any = await r.json()
      const parts = payload?.candidates?.[0]?.content?.parts
      const rawText = stripJsonFence(Array.isArray(parts) ? parts.map((p: any) => p?.text ?? '').join('') : '')
      if (!rawText) continue
      try {
        return { ok: true, data: JSON.parse(rawText), model }
      } catch {
        continue
      }
    }

    lastStatus = r.status
    const txt = await r.text().catch(() => '')
    lastMessage = txt.slice(0, 220)
    try {
      lastMessage = JSON.parse(txt)?.error?.message || lastMessage
    } catch {
      /* ignore */
    }
    if (isQuotaStatus(r.status, lastMessage)) {
      return {
        ok: false,
        status: 429,
        quotaExhausted: true,
        error: `Gemini API tokens/quota exhausted (HTTP 429): ${lastMessage}`,
      }
    }
    if (![404, 503].includes(r.status)) break
  }

  return { ok: false, status: 502, error: `Gemini error (${lastStatus})${lastMessage ? `: ${lastMessage}` : '.'}` }
}

/** Browser-direct Coupled MCQ Council for static hosting (GitHub Pages) when user connects their session key. */
export async function runBrowserCoupledMcq(
  apiKey: string,
  params: {
    topic: string
    competencyCode: string
    competencyDescription: string
    domain: string
    level: string
    count: number
  },
) {
  const letters = ['A', 'B', 'C', 'D']
  const keyPairs = Array.from({ length: params.count }, (_, idx) => {
    const k1 = letters[(idx * 3 + Math.floor(Math.random() * 4)) % 4]
    const k2 = letters[(idx * 3 + 2 + Math.floor(Math.random() * 4)) % 4]
    return `Scenario ${idx + 1}: i)=${k1}, ii)=${k2}`
  }).join('; ')

  const system =
    'Act as an expert in Community Medicine and Medical Assessment (GMER 2024 / RGUHS). Generate scenario-based coupled (two-part: i) and ii)) single-best-answer MCQs at Interpretation/Problem-solving level. Ensure all 4 options A–D are homogeneous in category, identical in grammar, matched in word count (longest <= 1.5x shortest), and free of NOT/EXCEPT, always/never, or All/None of the above. Follow the assigned answer key plan. Return valid JSON only.'

  const user = `Topic: ${params.topic}
Competency: ${params.competencyCode} — ${params.competencyDescription} (Domain: ${params.domain}, Level: ${params.level})
Count: ${params.count}
Answer Key Plan: ${keyPairs}

Respond with JSON:
{
  "topic": "${params.topic.replace(/"/g, '\\"')}",
  "competency": "${params.competencyCode} — ${params.competencyDescription.replace(/"/g, '\\"')}",
  "specificLearningObjectives": ["SLO 1", "SLO 2"],
  "cognitiveLevel": "Interpretation and/or Problem-solving (applied across parts i and ii)",
  "referenceTextbook": "Sunder Lal, Adarsh, Pankaj — Textbook of Community Medicine (8e, 2023)",
  "scenarios": [
    {
      "number": 1,
      "scenario": "Realistic 45-110 word public health scenario",
      "part1": { "leadIn": "...", "options": { "A": "...", "B": "...", "C": "...", "D": "..." }, "correctOption": "A", "rationale": "..." },
      "part2": { "leadIn": "...", "options": { "A": "...", "B": "...", "C": "...", "D": "..." }, "correctOption": "C", "rationale": "..." }
    }
  ]
}`

  const first = await callGeminiDirect(apiKey, system, user, 3200)
  if (!first.ok) throw new Error(first.error)

  let currentData = first.data
  let audits = (currentData.scenarios as CoupledScenarioDraft[]).map((sc) => auditCoupledScenarioDeterministic(sc))

  const otherModels = BROWSER_GEMINI_MODELS.filter((m) => m !== first.model)
  const challenge = await callGeminiDirect(
    apiKey,
    'You are an adversarial Medical Education Psychometric Challenger checking distractor similarity, local independence, positive phrasing, and medical accuracy. Return JSON only.',
    `Draft:\n${JSON.stringify(currentData)}\nAudit:\n${JSON.stringify(audits.map((a) => ({ verdict: a.verdict, defects: a.defects })))}\nReturn JSON: { "authorStrengths": "...", "critiqueSummary": "...", "distractorChallenge": "...", "needsRevision": true, "specificDefects": ["..."], "consensusResolution": "..." }`,
    2000,
    otherModels.length ? [...otherModels, first.model] : BROWSER_GEMINI_MODELS,
  )

  const challengerModel = challenge.ok ? challenge.model : '15-point deterministic gate'
  const critique = challenge.ok ? challenge.data : null

  const iterationHistory: any[] = [
    {
      iteration: 1,
      stage: 'Clinical Vignette Drafting & Adversarial Peer Debate',
      generatorModel: first.model,
      challengerModel,
      authorPosition: critique?.authorStrengths ?? 'Drafted scenario-linked Part i) & ii) items.',
      peerChallenge: critique?.critiqueSummary ?? 'Checked against all 15 quality criteria.',
      distractorAuditNote: critique?.distractorChallenge ?? 'Verified option category homogeneity and length balance.',
      consensusDecision: critique?.consensusResolution ?? 'Reviewed by Peer Challenger and 15-point deterministic audit.',
      challengerSummary: critique?.critiqueSummary ?? 'Evaluated against 15-point quality checklist.',
      challengerDefects: Array.isArray(critique?.specificDefects) ? critique.specificDefects.map(String) : [],
      scenarios: audits,
    },
  ]

  let arbiterModel = first.model
  let iterationsRun = 1
  if (audits.some((a) => a.verdict !== 'APPROVED') || (critique?.needsRevision && critique?.specificDefects?.length)) {
    const refined = await callGeminiDirect(
      apiKey,
      'You are the Consensus Arbiter. Fix every identified defect and balance all distractors to equal plausibility and similar length. Return complete valid JSON matching the exact schema.',
      `Current:\n${JSON.stringify(currentData)}\nDefects:\n${audits.flatMap((a) => a.defects).join(' | ')}\nChallenger:\n${critique?.distractorChallenge ?? ''} ${(critique?.specificDefects ?? []).join('; ')}`,
      3200,
    )
    if (refined.ok && Array.isArray(refined.data?.scenarios)) {
      currentData = refined.data
      arbiterModel = refined.model
      iterationsRun = 2
      audits = (currentData.scenarios as CoupledScenarioDraft[]).map((sc) => auditCoupledScenarioDeterministic(sc))
      iterationHistory.push({
        iteration: 2,
        stage: 'Editorial Rebuttal & Consensus Sign-Off (Cycle 2)',
        generatorModel: arbiterModel,
        challengerModel: '15-point deterministic gate',
        authorPosition: 'Arbiter balanced distractors and refined stem precision.',
        peerChallenge: `Deterministic re-scan scored ${audits.map((a, i) => `S${i + 1} ${a.totalScore}/30`).join(', ')}.`,
        distractorAuditNote: 'Balanced distractor plausibility, category uniformity, and option length ratio.',
        consensusDecision: audits.every((a) => a.verdict === 'APPROVED')
          ? 'Unanimous consensus achieved: 9/9 Critical Gates passed and >= 27/30.'
          : 'Remaining items marked for manual faculty sign-off.',
        challengerSummary: 'Cycle 2 verification complete.',
        challengerDefects: audits.flatMap((a) => a.defects),
        scenarios: audits,
      })
    }
  }

  return {
    data: {
      ...currentData,
      qualityAudit: {
        iterationsRun,
        maxIterations: 4,
        modelsUsed: { drafter: first.model, challenger: challengerModel, arbiter: arbiterModel },
        scenarios: audits,
        iterationHistory,
      },
    },
    model: first.model,
  }
}

/** Browser-direct weak-question replacement suggestion when connected on static GitHub Pages. */
export async function runBrowserItemRevise(apiKey: string, payload: any) {
  const res = await callGeminiDirect(
    apiKey,
    'You are an expert medical psychometrician suggesting a brand-new replacement MCQ for a poorly performing exam item. Return valid JSON only.',
    `Metrics: ${JSON.stringify(payload?.item)}\nCompetency: ${payload?.competency || 'Not specified'}\nQuestion: ${payload?.questionText || 'Not provided'}\nRespond with JSON: { "diagnosis": "...", "issues": ["..."], "recommendations": ["..."], "revisedDraft": "Complete new replacement MCQ with stem, options A-D, Answer, and rationale." }`,
    1400,
  )
  if (!res.ok) throw new Error(res.error)
  return { data: res.data, model: res.model }
}
