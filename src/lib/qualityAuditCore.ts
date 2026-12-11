// Deterministic Automated Red-Flag Lexicon & 15-Criterion Audit Scanner
// Shared by server (Node/Vite/Vercel) and browser-session fallback runtime.

export interface CoupledPartDraft {
  leadIn: string
  options: Record<'A' | 'B' | 'C' | 'D', string>
  correctOption: 'A' | 'B' | 'C' | 'D'
  rationale?: string
}

export interface CoupledScenarioDraft {
  number: number
  scenario: string
  part1: CoupledPartDraft
  part2: CoupledPartDraft
}

export interface CriterionAudit {
  id: string
  name: string
  severity: 'CRIT' | 'HIGH'
  score: 0 | 1 | 2
  note: string
}

export interface ScenarioAuditReport {
  totalScore: number
  maxScore: 30
  criticalGatesPassed: number
  totalCriticalGates: 9
  verdict: 'APPROVED' | 'TARGETED_REVISION' | 'MAJOR_REWRITE' | 'ESCALATE_TO_HUMAN'
  defects: string[]
  criteria: CriterionAudit[]
}

const NEGATIVE_LEAD_RE = /\b(not|except|least\s+likely|incorrect|false|untrue|never|avoid)\b/i
const UNFOCUSED_LEAD_RE = /which\s+of\s+the\s+following\s+(is|are)\s+(true|correct|false|incorrect)/i
const ABSOLUTE_RE = /\b(always|never|exclusively|solely|purely|entirely|totally|every|completely|100%|without\s+exception)\b/i
const VAGUE_RE = /\b(usually|rarely|often|sometimes|frequently|seldom|generally|mostly|commonly)\b/i
const META_OPTION_RE = /\b(all\s+of\s+the\s+above|none\s+of\s+the\s+above|both\s+a\s+and\s+b|any\s+of\s+the\s+above)\b/i
const DOUBLE_JEOPARDY_RE = /\b(chosen\s+above|selected\s+in\s+part\s+1|identified\s+above|answer\s+to\s+(part\s*)?(1|i))\b/i
const COMMON_CM_WORDS = new Set([
  'disease', 'diseases', 'patient', 'patients', 'community', 'control', 'program', 'programs',
  'programme', 'programmes', 'method', 'methods', 'health', 'service', 'services', 'public',
  'social', 'clinical', 'primary', 'medical', 'behavior', 'behaviour', 'behavioral', 'behavioural',
  'national', 'system', 'people', 'family', 'families',
])

function wordCount(s: string): number {
  return (s.trim().match(/\S+/g) ?? []).length
}

/** Run automated deterministic lexical, length-ratio, and structural checks across a two-part coupled MCQ. */
export function auditCoupledScenarioDeterministic(
  sc: CoupledScenarioDraft,
  aiScores?: Record<string, number>,
): ScenarioAuditReport {
  const defects: string[] = []
  const stemWords = wordCount(sc.scenario)

  const p1Lead = sc.part1?.leadIn ?? ''
  const p2Lead = sc.part2?.leadIn ?? ''
  const p1Opts = Object.values(sc.part1?.options ?? {})
  const p2Opts = Object.values(sc.part2?.options ?? {})
  const allOpts = [...p1Opts, ...p2Opts]

  const ai = (id: string, fallback: 0 | 1 | 2): 0 | 1 | 2 => {
    const v = aiScores?.[id]
    if (v === 0 || v === 1 || v === 2) return v
    return fallback
  }

  const s1Score: 0 | 1 | 2 = stemWords >= 18 ? ai('S1', 2) : 0
  if (s1Score < 2) defects.push('S1: Case scenario lacks sufficient realistic MBBS clinical/epidemiological detail.')

  const s2Score: 0 | 1 | 2 = stemWords >= 28 && stemWords <= 125 ? ai('S2', 2) : stemWords > 155 || stemWords < 15 ? 0 : 1
  if (s2Score < 2) defects.push(`S2: Scenario word count (${stemWords} words) outside concise 35–115 word target.`)

  const s3Score: 0 | 1 | 2 = ai('S3', 2)
  const c1Score: 0 | 1 | 2 = ai('C1', 2)

  const c2Fail = DOUBLE_JEOPARDY_RE.test(p2Lead)
  const c2Score: 0 | 1 | 2 = c2Fail ? 0 : ai('C2', 2)
  if (c2Score < 2) defects.push('C2: Part ii) appears dependent on Part i) (risk of double jeopardy).')

  const p1KeyText = (sc.part1?.options?.[sc.part1.correctOption] ?? '').toLowerCase()
  const p1KeyWords = (p1KeyText.match(/[a-z]{6,}/g) ?? []).filter((w) => !COMMON_CM_WORDS.has(w))
  const p2Blob = `${p2Lead} ${p2Opts.join(' ')}`.toLowerCase()
  const leakedWord = p1KeyWords.find((w) => p2Blob.includes(w))
  const c3Score: 0 | 1 | 2 = leakedWord ? (Math.min(ai('C3', 1), 1) as 0 | 1 | 2) : ai('C3', 2)
  if (c3Score < 2) defects.push(`C3: Potential forward-feeding term "${leakedWord ?? ''}" shared between Part i) key and Part ii).`)

  const l1Fail = UNFOCUSED_LEAD_RE.test(p1Lead) || UNFOCUSED_LEAD_RE.test(p2Lead) || !p1Lead.trim() || !p2Lead.trim()
  const l1Score: 0 | 1 | 2 = l1Fail ? 0 : ai('L1', 2)
  if (l1Score < 2) defects.push('L1: Unfocused lead-in ("Which of the following is true/correct?") fails Cover Test.')

  const l2Fail = NEGATIVE_LEAD_RE.test(p1Lead) || NEGATIVE_LEAD_RE.test(p2Lead)
  const l2Score: 0 | 1 | 2 = l2Fail ? 0 : 2
  if (l2Score < 2) defects.push('L2: Negative lead-in phrasing (NOT / EXCEPT / LEAST likely / INCORRECT) detected.')

  const l3Score: 0 | 1 | 2 = ai('L3', 2)

  const o1Score: 0 | 1 | 2 = p1Opts.length === 4 && p2Opts.length === 4 ? ai('O1', 2) : 0
  if (o1Score < 2) defects.push('O1: Both parts must have 4 homogeneous options.')

  const o2Score: 0 | 1 | 2 = ai('O2', 2)

  const checkBalance = (opts: Record<'A' | 'B' | 'C' | 'D', string>, key: 'A' | 'B' | 'C' | 'D') => {
    const counts = Object.values(opts).map((o) => Math.max(1, wordCount(o)))
    const minC = Math.min(...counts)
    const maxC = Math.max(...counts)
    const keyC = Math.max(1, wordCount(opts[key] ?? ''))
    return { ratio: maxC / minC, keyLongest: keyC === maxC && keyC > minC * 1.5 }
  }
  const b1 = checkBalance(sc.part1.options, sc.part1.correctOption)
  const b2 = checkBalance(sc.part2.options, sc.part2.correctOption)
  const maxRatio = Math.max(b1.ratio, b2.ratio)
  const o3Score: 0 | 1 | 2 = b1.keyLongest || b2.keyLongest || maxRatio > 2.2 ? 0 : maxRatio > 1.7 ? 1 : ai('O3', 2)
  if (o3Score < 2) defects.push(`O3: Option length imbalance detected (max/min word ratio ${maxRatio.toFixed(1)}x).`)

  const findBannedTerm = (): string | null => {
    for (const txt of [...allOpts, p1Lead, p2Lead]) {
      const m = ABSOLUTE_RE.exec(txt) || VAGUE_RE.exec(txt)
      if (m) return m[0]
    }
    return null
  }
  const bannedFound = findBannedTerm()
  const o4Score: 0 | 1 | 2 = bannedFound ? 0 : 2
  if (o4Score < 2) {
    defects.push(`O4: Extreme/absolute or vague term ("${bannedFound}") found — replace with neutral realistic phrasing.`)
  }

  const o5Fail = allOpts.some((o) => META_OPTION_RE.test(o))
  const o5Score: 0 | 1 | 2 = o5Fail ? 0 : 2
  if (o5Score < 2) defects.push('O5: Prohibited meta-option ("All/None of the above") detected.')

  const o6Score: 0 | 1 | 2 = ai('O6', 2)

  const criteria: CriterionAudit[] = [
    { id: 'S1', name: 'Authenticity & MBBS Relevance', severity: 'CRIT', score: s1Score, note: 'Realistic Community Medicine / public health scenario' },
    { id: 'S2', name: 'Focus & Density', severity: 'HIGH', score: s2Score, note: `${stemWords} words` },
    { id: 'S3', name: 'Self-Contained Stem', severity: 'HIGH', score: s3Score, note: 'All shared facts placed in stem' },
    { id: 'C1', name: 'Logical Reasoning Pathway', severity: 'HIGH', score: c1Score, note: 'Part i) diagnosis/data → Part ii) intervention' },
    { id: 'C2', name: 'Local Independence', severity: 'CRIT', score: c2Score, note: c2Score === 2 ? 'No double jeopardy across parts' : 'Part ii references Part i choice' },
    { id: 'C3', name: 'No Forward-Feeding / Cueing', severity: 'CRIT', score: c3Score, note: leakedWord ? `Shared term "${leakedWord}" across parts` : 'Zero cross-part cueing' },
    { id: 'L1', name: 'Cover Test / Hand Test', severity: 'CRIT', score: l1Score, note: l1Score === 2 ? 'Focused lead-ins answerable without options' : 'Unfocused lead-in phrasing' },
    { id: 'L2', name: 'Positive Phrasing', severity: 'CRIT', score: l2Score, note: l2Score === 2 ? 'Zero negative NOT/EXCEPT phrasing' : 'Negative stem word detected' },
    { id: 'L3', name: 'Single Construct', severity: 'HIGH', score: l3Score, note: 'One clear construct per part' },
    { id: 'O1', name: 'Option Homogeneity', severity: 'CRIT', score: o1Score, note: o1Score === 2 ? 'All 4 options share one category' : 'Needs 4 uniform options' },
    { id: 'O2', name: 'Distractor Plausibility', severity: 'CRIT', score: o2Score, note: 'Clinical misconceptions, zero throwaways' },
    { id: 'O3', name: 'Parallel & Balanced Length', severity: 'HIGH', score: o3Score, note: `Word ratio ${maxRatio.toFixed(1)}x` },
    { id: 'O4', name: 'No Absolutes / Vague Terms', severity: 'CRIT', score: o4Score, note: bannedFound ? `Banned term: "${bannedFound}"` : 'Banned-token scan passed' },
    { id: 'O5', name: 'No All / None of Above', severity: 'CRIT', score: o5Score, note: o5Score === 2 ? 'Standalone homogeneous options only' : 'Prohibited meta-option found' },
    { id: 'O6', name: 'No Trigger Buzzwords', severity: 'HIGH', score: o6Score, note: 'Clinical data over rote buzzwords' },
  ]

  const totalScore = criteria.reduce((s, c) => s + c.score, 0)
  const critList = criteria.filter((c) => c.severity === 'CRIT')
  const criticalGatesPassed = critList.filter((c) => c.score === 2).length
  const anyZero = criteria.some((c) => c.score === 0)

  let verdict: ScenarioAuditReport['verdict']
  if (totalScore >= 27 && criticalGatesPassed === 9 && !anyZero) {
    verdict = 'APPROVED'
  } else if (totalScore < 22 || c2Score === 0 || c3Score === 0 || l1Score === 0 || o1Score === 0) {
    verdict = 'MAJOR_REWRITE'
  } else {
    verdict = 'TARGETED_REVISION'
  }

  return {
    totalScore,
    maxScore: 30,
    criticalGatesPassed,
    totalCriticalGates: 9,
    verdict,
    defects,
    criteria,
  }
}
