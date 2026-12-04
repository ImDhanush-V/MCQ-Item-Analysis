import { test } from 'node:test'
import assert from 'node:assert/strict'
import { handleAi } from '../server/ai-core.ts'
import { checkInputs } from '../src/lib/check.ts'
import { analyse } from '../src/lib/stats.ts'
import { extractItemComponent, formatMcqAsText, prefillQuestionText, summarizeExtractedComponent } from '../src/lib/ai.ts'
import { formatCoupledOutputTemplate } from '../src/lib/coupledMcq.ts'
import { auditCoupledScenarioDeterministic } from '../server/quality-audit.ts'
import { retrieveTextbookPassages } from '../server/rag.ts'
import type { Grid } from '../src/lib/text.ts'
import type { WorkbookData } from '../src/lib/types.ts'

const wb = (fileName: string, sheets: Record<string, Grid>): WorkbookData => ({
  fileName,
  sheets: Object.entries(sheets).map(([name, grid]) => ({ name, grid })),
})

test('extractItemComponent pulls respondent-based stats and NFDs cleanly', () => {
  const res = checkInputs(wb('sample.xlsx', {
    Responses: [
      ['ID', 'Q1', 'Q2', 'Q3'],
      ['Key', 'A', 'B', 'C'],
      ['S1', 'A', 'B', 'C'],
      ['S2', 'A', 'A', 'C'],
      ['S3', 'B', 'C', ''],
      ['S4', 'A', 'B', 'A'],
      ['S5', 'C', 'B', 'C'],
      ['S6', 'A', 'D', 'B'],
    ],
  }))
  assert.ok(res.ok && res.dataset)
  const a = analyse(res.dataset)
  const q3 = extractItemComponent(a, a.items[2])
  assert.equal(q3.label, 'Q3')
  assert.equal(q3.responded, 5)
  assert.equal(q3.blank, 1)
  assert.equal(q3.difR, 60)
  assert.deepEqual(q3.nfdWhole, ['D'])
  assert.ok(summarizeExtractedComponent(q3).includes('5/6 responded'))
})

test('prefillQuestionText and formatMcqAsText format clean text', () => {
  const text = prefillQuestionText({
    index: 0,
    label: 'Q1',
    heading: 'Which drug blocks beta-1 receptors?',
    key: 'A',
    difR: 55,
    difRating: 'Ideal',
    responded: 100,
    blank: 0,
    n: 100,
    diR: 0.4,
    diRating: 'Excellent',
    nfdWhole: [],
    deWholeR: 100,
    deWholeRating: 'Excellent',
    action: 'Excellent item: retain',
    actionLevel: 'good',
    nOpt: 4,
    optionPct: { A: 55, B: 15, C: 15, D: 15 },
    optionText: ['Metoprolol', 'Atropine', 'Digoxin', 'Furosemide'],
  })
  assert.ok(text.includes('Which drug blocks beta-1 receptors?'))
  assert.ok(text.includes('A. Metoprolol'))

  const formatted = formatMcqAsText({
    competency: 'PH1.14',
    bloomLevel: 'Apply',
    targetDifficulty: 'Ideal (50-60%)',
    replacesItem: 'Q1',
    stem: 'A 58-year-old man has angina...',
    options: { A: 'Metoprolol', B: 'Atropine', C: 'Nifedipine', D: 'Salbutamol' },
    correctOption: 'A',
    explanation: 'Metoprolol is a cardioselective beta-1 blocker.',
    distractorRationale: { B: 'Muscarinic antagonist' },
  }, 0)
  assert.ok(formatted.includes('PH1.14'))
  assert.ok(formatted.includes('Correct Answer: A'))
})

test('handleAi GET reports dual-key isolation and POST enforces separate keys', async () => {
  const getUnconf = await handleAi(new Request('http://localhost/api/ai', { method: 'GET' }), {})
  assert.equal(getUnconf.status, 200)
  const j1: any = await getUnconf.json()
  assert.equal(j1.ok, true)
  assert.equal(j1.itemAnalysis.configured, false)
  assert.equal(j1.mcqGeneration.configured, false)

  // Only AI_API_KEY (Item Analysis) configured -> MCQ Generation remains unconfigured
  const getItemOnly = await handleAi(new Request('http://localhost/api/ai', { method: 'GET' }), { AI_API_KEY: 'item-key' })
  const j2: any = await getItemOnly.json()
  assert.equal(j2.itemAnalysis.configured, true)
  assert.equal(j2.mcqGeneration.configured, false)

  // Calling MCQ Generation with only AI_API_KEY fails 503 requiring MCQ_AI_API_KEY
  const postMcqBlocked = await handleAi(new Request('http://localhost/api/ai', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ task: 'generate_mcq', payload: { competency: 'CM1.1' } }),
  }), { AI_API_KEY: 'item-key' })
  assert.equal(postMcqBlocked.status, 503)

  // Both keys configured separately
  const getBoth = await handleAi(new Request('http://localhost/api/ai', { method: 'GET' }), {
    ITEM_ANALYSIS_AI_API_KEY: 'item-key',
    MCQ_AI_API_KEY: 'mcq-key',
  })
  const j3: any = await getBoth.json()
  assert.equal(j3.itemAnalysis.configured, true)
  assert.equal(j3.mcqGeneration.configured, true)

  const postMissingComp = await handleAi(new Request('http://localhost/api/ai', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ task: 'generate_mcq', payload: { competency: '' } }),
  }), { MCQ_AI_API_KEY: 'mcq-key' })
  assert.equal(postMissingComp.status, 400)

  const postCoupledMissingKey = await handleAi(new Request('http://localhost/api/ai', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      task: 'coupled_cm_mcq',
      payload: {
        topic: 'Topic 7: Epidemiology',
        competencyCode: 'CM7.5',
        competencyDescription: 'Describe epidemiological study designs',
        count: 1,
      },
    }),
  }), { AI_API_KEY: 'item-only-key' })
  assert.equal(postCoupledMissingKey.status, 503)
})

test('formatCoupledOutputTemplate matches Output template for MCQs format', () => {
  const txt = formatCoupledOutputTemplate({
    topic: 'Topic 7: Epidemiology',
    competency: 'CM7.5 — Describe epidemiological study designs',
    specificLearningObjectives: ['Select study design', 'Identify bias'],
    cognitiveLevel: 'Interpretation and/or Problem-solving (applied across parts i and ii)',
    referenceTextbook: "Park's Textbook of Preventive and Social Medicine",
    scenarios: [
      {
        number: 1,
        scenario: 'An outbreak of gastroenteritis occurred after a village fair.',
        part1: {
          leadIn: 'Which study design is best?',
          options: { A: 'Case-control', B: 'Cross-sectional', C: 'Cohort', D: 'RCT' },
          correctOption: 'A',
        },
        part2: {
          leadIn: 'Immediate intervention?',
          options: { A: 'Antibiotics', B: 'Superchlorination', C: 'Vaccination', D: 'Quarantine' },
          correctOption: 'B',
        },
      },
    ],
  })
  assert.ok(txt.includes('Topic: Topic 7: Epidemiology'))
  assert.ok(txt.includes('1) An outbreak of gastroenteritis'))
  assert.ok(txt.includes('   i) Which study design is best?'))
  assert.ok(txt.includes('   ii) Immediate intervention?'))
  assert.ok(txt.includes('Answer Key: i) - A, ii) - B'))
})

test('retrieveTextbookPassages retrieves real Sunder Lal 8e passages with page citations', () => {
  const hits = retrieveTextbookPassages('Topic 7: Epidemiology', 'cohort study relative risk odds ratio case control', 3)
  assert.ok(hits.length > 0)
  assert.ok(hits[0].book_title.includes('Sunder Lal'))
  assert.ok(hits[0].page_number > 0)
})

test('15-criterion Coupled MCQ Quality Audit passes benchmark and rejects red-flag violations', () => {
  const benchmark = auditCoupledScenarioDeterministic({
    number: 1,
    scenario:
      'A medical officer is investigating a sudden increase in cases of acute watery diarrhea in a rural village over the past 48 hours. Preliminary data shows that all affected individuals attended a local village fair and consumed water from a specific open well. There is no prior history of similar outbreaks in this village in the recent past.',
    part1: {
      leadIn: 'Which epidemiological study design rapidly tests the hypothesis linking the well water to the outbreak?',
      options: {
        A: 'Case-control study',
        B: 'Cross-sectional study',
        C: 'Prospective cohort study',
        D: 'Randomized controlled trial',
      },
      correctOption: 'A',
    },
    part2: {
      leadIn: 'What is the most appropriate immediate public health intervention to prevent further transmission?',
      options: {
        A: 'Administer prophylactic antibiotics to villagers',
        B: 'Superchlorinate the implicated open well',
        C: 'Initiate mass rotavirus vaccination drive',
        D: 'Distribute oral salts to unaffected homes',
      },
      correctOption: 'B',
    },
  })
  assert.equal(benchmark.verdict, 'APPROVED')
  assert.equal(benchmark.criticalGatesPassed, 9)
  assert.ok(benchmark.totalScore >= 27)

  const flawed = auditCoupledScenarioDeterministic({
    number: 1,
    scenario: 'A village has an acute watery diarrhea cluster linked to contaminated open well water after a festival.',
    part1: {
      leadIn: 'Which of the following is NOT true about this outbreak?',
      options: {
        A: 'Always treat with antibiotics',
        B: 'Chlorinate water',
        C: 'Check residual chlorine',
        D: 'All of the above',
      },
      correctOption: 'B',
    },
    part2: {
      leadIn: 'What measure is calculated from the design chosen above?',
      options: { A: 'RR', B: 'OR', C: 'AR', D: 'None of the above' },
      correctOption: 'B',
    },
  })
  assert.notEqual(flawed.verdict, 'APPROVED')
  assert.ok(flawed.defects.some((d) => d.startsWith('L2:')))
  assert.ok(flawed.defects.some((d) => d.startsWith('O4:')))
  assert.ok(flawed.defects.some((d) => d.startsWith('O5:')))
  assert.ok(flawed.defects.some((d) => d.startsWith('C2:')))
})

test('coupled_cm_mcq halts Gemini on 429 quota exhaustion and fails over to MedGemma + Peer Arbiter', async () => {
  const realFetch = globalThis.fetch
  let geminiCalls = 0
  let medgemmaCalls = 0
  let peerCalls = 0

  const validScenarioPayload = {
    topic: 'Topic 7: Epidemiology',
    competency: 'CM7.5 — Describe epidemiological study designs',
    specificLearningObjectives: [
      'Select appropriate rapid outbreak investigation design',
      'Recommend immediate primary water-sanitation intervention',
    ],
    cognitiveLevel: 'Interpretation and/or Problem-solving (applied across parts i and ii)',
    referenceTextbook: 'Sunder Lal 8e (2023)',
    scenarios: [
      {
        number: 1,
        scenario:
          'A medical officer investigates 34 cases of acute watery diarrhea presenting over 36 hours after a village festival. Food and water exposure histories from affected households and matched unaffected neighbors are collected rapidly.',
        part1: {
          leadIn: 'Which epidemiological study design rapidly tests the hypothesis linking the exposure to the outbreak?',
          options: {
            A: 'Case-control study',
            B: 'Cross-sectional study',
            C: 'Prospective cohort study',
            D: 'Randomized controlled trial',
          },
          correctOption: 'A',
          rationale: 'Case-control rapidly evaluates odds ratios during acute outbreaks.',
        },
        part2: {
          leadIn: 'What is the most appropriate immediate public health control measure?',
          options: {
            A: 'Mass prophylactic antibiotics',
            B: 'Superchlorination of implicated well',
            C: 'Routine typhoid immunization',
            D: 'Strict household quarantine',
          },
          correctOption: 'B',
          rationale: 'Superchlorination immediately renders the implicated water supply safe.',
        },
      },
    ],
  }

  try {
    // 1) Gemini returns 429; MedGemma & Peer Arbiter are both offline -> clean 429 after 1 Gemini call (no retries)
    globalThis.fetch = async (url: string | URL | Request) => {
      const target = String(url)
      if (target.includes('generativelanguage.googleapis.com')) {
        geminiCalls++
        return new Response(JSON.stringify({ error: { message: 'Quota exceeded' } }), { status: 429 })
      }
      throw new Error('ECONNREFUSED')
    }

    const rBlocked = await handleAi(
      new Request('http://localhost/api/ai', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          task: 'coupled_cm_mcq',
          payload: {
            topic: 'Topic 7: Epidemiology',
            competencyCode: 'CM7.5',
            competencyDescription: 'Describe epidemiological study designs',
            count: 1,
          },
        }),
      }),
      {
        MCQ_AI_API_KEY: 'gem-key',
        MODEL_BASE_URL: 'http://127.0.0.1:8000/v1',
        MODEL_ID: 'google/medgemma-27b-text-it',
        COUNCIL_BASE_URL: 'http://127.0.0.1:11434/v1',
        COUNCIL_MODEL_ID: 'biomistral-7b',
      },
    )
    assert.equal(rBlocked.status, 429)
    assert.equal(geminiCalls, 1)
    const errBody: any = await rBlocked.json()
    assert.ok(String(errBody.error).toLowerCase().includes('exhausted'))

    // 2) Gemini returns 429; MedGemma drafts & Peer Arbiter critiques -> completes with 0 further Gemini calls
    geminiCalls = 0
    globalThis.fetch = async (url: string | URL | Request) => {
      const target = String(url)
      if (target.includes('generativelanguage.googleapis.com')) {
        geminiCalls++
        return new Response(JSON.stringify({ error: { message: 'RESOURCE_EXHAUSTED' } }), { status: 429 })
      }
      if (target.includes('127.0.0.1:8000')) {
        medgemmaCalls++
        return new Response(
          JSON.stringify({ choices: [{ message: { content: JSON.stringify(validScenarioPayload) } }] }),
          { status: 200 },
        )
      }
      if (target.includes('127.0.0.1:11434')) {
        peerCalls++
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    needsRevision: false,
                    critiqueSummary: 'All clinical stems and epidemiological options verified.',
                    specificDefects: [],
                  }),
                },
              },
            ],
          }),
          { status: 200 },
        )
      }
      throw new Error(`Unexpected URL: ${target}`)
    }

    const rFailover = await handleAi(
      new Request('http://localhost/api/ai', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          task: 'coupled_cm_mcq',
          payload: {
            topic: 'Topic 7: Epidemiology',
            competencyCode: 'CM7.5',
            competencyDescription: 'Describe epidemiological study designs',
            count: 1,
          },
        }),
      }),
      {
        MCQ_AI_API_KEY: 'gem-key',
        MODEL_PROVIDER: 'gemini',
        MODEL_BASE_URL: 'http://127.0.0.1:8000/v1',
        MODEL_ID: 'google/medgemma-27b-text-it',
        COUNCIL_BASE_URL: 'http://127.0.0.1:11434/v1',
        COUNCIL_MODEL_ID: 'biomistral-7b',
      },
    )
    assert.equal(rFailover.status, 200)
    assert.equal(geminiCalls, 1)
    assert.ok(medgemmaCalls >= 1)
    assert.ok(peerCalls >= 1)
    const okBody: any = await rFailover.json()
    assert.equal(okBody.data.qualityAudit.geminiQuotaExhausted, true)
    assert.equal(okBody.data.qualityAudit.modelsUsed.drafter, 'google/medgemma-27b-text-it')
    assert.equal(okBody.data.qualityAudit.modelsUsed.challenger, 'biomistral-7b')
    assert.ok(String(okBody.data.qualityAudit.notice).includes('MedGemma'))
  } finally {
    globalThis.fetch = realFetch
  }
})
