import { test } from 'node:test'
import assert from 'node:assert/strict'
import { handleAi } from '../server/ai-core.ts'
import { checkInputs } from '../src/lib/check.ts'
import { analyse } from '../src/lib/stats.ts'
import { extractItemComponent, formatMcqAsText, prefillQuestionText, summarizeExtractedComponent } from '../src/lib/ai.ts'
import { formatCoupledOutputTemplate, normalizeCoupledOutput } from '../src/lib/coupledMcq.ts'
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

  // Private Item Analysis passcode gate
  const getWithPasscode = await handleAi(new Request('http://localhost/api/ai', { method: 'GET' }), {
    ITEM_ANALYSIS_PASSCODE: 'secret-123',
  })
  const jPass: any = await getWithPasscode.json()
  assert.equal(jPass.itemAnalysis.passcodeRequired, true)
  assert.ok(!JSON.stringify(jPass).includes('secret-123'))

  const wrongPass = await handleAi(
    new Request('http://localhost/api/ai', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ task: 'verify_analysis_access', payload: { passcode: 'wrong' } }),
    }),
    { ITEM_ANALYSIS_PASSCODE: 'secret-123' },
  )
  assert.equal(wrongPass.status, 401)

  const rightPass = await handleAi(
    new Request('http://localhost/api/ai', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ task: 'verify_analysis_access', payload: { passcode: 'secret-123' } }),
    }),
    { ITEM_ANALYSIS_PASSCODE: 'secret-123' },
  )
  assert.equal(rightPass.status, 200)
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

  const norm = normalizeCoupledOutput({
    items: [
      {
        vignette: 'Case vignette',
        part_1: { question: 'Lead 1', options: ['Opt A', 'Opt B', 'Opt C', 'Opt D'], answer: 'c' },
        part_2: { lead_in: 'Lead 2' },
      },
    ],
  }, { topic: 'Topic 1', competencyCode: 'CM1.1', competencyDescription: 'Public health' })
  assert.equal(norm.scenarios.length, 1)
  assert.equal(norm.scenarios[0].part1.options.C, 'Opt C')
  assert.equal(norm.scenarios[0].part1.correctOption, 'C')
  assert.equal(norm.scenarios[0].part2.options.A, '')
})

test('retrieveTextbookPassages retrieves K. Park (Primary) & Sunder Lal 8e (Reference) passages with page citations', () => {
  const hits = retrieveTextbookPassages('Topic 7: Epidemiology', 'cohort study relative risk odds ratio case control', 5)
  assert.ok(hits.length > 0)
  assert.ok(hits[0].page_number > 0)
  const hasSunder = hits.some((h) => h.book_title.includes('Sunder Lal'))
  const hasPark = hits.some((h) => h.book_title.includes('Park'))
  assert.ok(hasSunder, 'Expected Sunder Lal reference passages')
  // Once Park OCR index is built, Park passages appear first with role=primary
  if (hasPark) {
    assert.equal(hits[0].role, 'primary')
    assert.ok(hits[0].book_title.includes('Park'))
  }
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

test('coupled_cm_mcq uses single-call Gemini generation, retries transient 502 via fallback model, and halts on 429', async () => {
  const realFetch = globalThis.fetch
  let geminiCalls = 0

  const validScenarioPayload = {
    topic: 'Topic 7: Epidemiology',
    competency: 'CM7.5 — Describe epidemiological study designs',
    specificLearningObjectives: [
      'Select appropriate rapid outbreak investigation design',
      'Recommend immediate primary water-sanitation intervention',
    ],
    cognitiveLevel: 'Interpretation and Problem-solving',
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
    // 1) Gemini returns 429 with retry hint -> halts immediately after 1 Gemini call and returns retryAfterSeconds
    globalThis.fetch = async (url: string | URL | Request) => {
      const target = String(url)
      if (target.includes('generativelanguage.googleapis.com')) {
        geminiCalls++
        return new Response(
          JSON.stringify({ error: { message: 'Quota exceeded. Please retry in 38s.' } }),
          { status: 429 },
        )
      }
      throw new Error(`Unexpected external call: ${target}`)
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
      { MCQ_AI_API_KEY: 'gem-key' },
    )
    assert.equal(rBlocked.status, 429)
    assert.equal(geminiCalls, 1)
    const errBody: any = await rBlocked.json()
    assert.ok(String(errBody.error).toLowerCase().includes('exhausted'))
    assert.equal(errBody.quotaExhausted, true)
    assert.equal(errBody.retryAfterSeconds, 38)

    // 2) First Gemini model returns 502 -> falls back cleanly; Pass 1 has O4 "exclusively" defect -> Iteration 2 auto-fixes it!
    const flawedFirstPayload = {
      ...validScenarioPayload,
      scenarios: [
        {
          ...validScenarioPayload.scenarios[0],
          part1: {
            ...validScenarioPayload.scenarios[0].part1,
            options: {
              ...validScenarioPayload.scenarios[0].part1.options,
              C: 'Prospective cohort study exclusively',
            },
          },
        },
      ],
    }
    assert.equal(auditCoupledScenarioDeterministic(flawedFirstPayload.scenarios[0]).criteria.find((c) => c.id === 'O4')?.note, 'Banned term: "exclusively"')

    geminiCalls = 0
    globalThis.fetch = async (url: string | URL | Request) => {
      const target = String(url)
      if (target.includes('generativelanguage.googleapis.com')) {
        geminiCalls++
        if (geminiCalls === 1) {
          return new Response(JSON.stringify({ error: { message: 'Transient backend 502' } }), { status: 502 })
        }
        if (geminiCalls === 2) {
          return new Response(
            JSON.stringify({
              candidates: [{ content: { parts: [{ text: JSON.stringify(flawedFirstPayload) }] } }],
            }),
            { status: 200 },
          )
        }
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        auditSummary: 'Replaced "exclusively" distractor with balanced phrasing and verified all 15 criteria.',
                        improvementsMade: ['Removed extreme qualifier in Part i) option C'],
                        criterionScores: { S1: 2, S2: 2, S3: 2, C1: 2, C2: 2, C3: 2, L1: 2, L2: 2, L3: 2, O1: 2, O2: 2, O3: 2, O4: 2, O5: 2, O6: 2 },
                        scenarios: validScenarioPayload.scenarios,
                      }),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200 },
        )
      }
      throw new Error(`Unexpected external call: ${target}`)
    }

    const rSuccess = await handleAi(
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
      { MCQ_AI_API_KEY: 'gem-key' },
    )
    assert.equal(rSuccess.status, 200)
    assert.equal(geminiCalls, 3)
    const okBody: any = await rSuccess.json()
    assert.equal(okBody.data.scenarios.length, 1)
    assert.equal(okBody.data.qualityAudit.iterationsRun, 2)
    assert.equal(okBody.data.qualityAudit.iterationHistory.length, 2)
    assert.equal(okBody.data.qualityAudit.scenarios[0].verdict, 'APPROVED')

    // 2b) Multi-key rotation: key1 hits 429 -> seamlessly switches to key2 and returns 200 in 1 clean pass
    geminiCalls = 0
    globalThis.fetch = async (url: string | URL | Request) => {
      const target = String(url)
      geminiCalls++
      if (target.includes('key=key1')) {
        return new Response(JSON.stringify({ error: { message: 'Quota exceeded' } }), { status: 429 })
      }
      if (target.includes('key=key2')) {
        return new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: JSON.stringify(validScenarioPayload) }] } }],
          }),
          { status: 200 },
        )
      }
      throw new Error(`Unexpected key: ${target}`)
    }
    const rRotated = await handleAi(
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
      { MCQ_AI_API_KEYS: 'key1,key2' },
    )
    assert.equal(rRotated.status, 200)
    assert.equal(geminiCalls, 2)
    const rotBody: any = await rRotated.json()
    assert.equal(rotBody.data.qualityAudit.iterationsRun, 1)

    // 2c) Cross-provider backup failover: Gemini 429 -> Groq 429 -> OpenRouter 400(json_object fallback) -> 200
    let callLog: string[] = []
    let openRouterCalls = 0
    globalThis.fetch = async (url: string | URL | Request) => {
      const target = String(url)
      callLog.push(target)
      if (target.includes('generativelanguage.googleapis.com')) {
        return new Response(JSON.stringify({ error: { message: 'Quota exceeded' } }), { status: 429 })
      }
      if (target.includes('api.groq.com')) {
        return new Response(JSON.stringify({ error: { message: 'Groq rate limit' } }), { status: 429 })
      }
      if (target.includes('openrouter.ai')) {
        openRouterCalls++
        if (openRouterCalls === 1) {
          return new Response(JSON.stringify({ error: { message: 'response_format unsupported' } }), { status: 400 })
        }
        return new Response(
          JSON.stringify({ choices: [{ message: { content: JSON.stringify(validScenarioPayload) } }] }),
          { status: 200 },
        )
      }
      throw new Error(`Unexpected backup URL: ${target}`)
    }
    const rBackup = await handleAi(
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
        GROQ_API_KEY: 'groq-key',
        OPENROUTER_API_KEY: 'or-key',
      },
    )
    assert.equal(rBackup.status, 200)
    const backupBody: any = await rBackup.json()
    assert.ok(String(backupBody.model).startsWith('openrouter:'))
    assert.ok(callLog.some((u) => u.includes('generativelanguage.googleapis.com')))
    assert.ok(callLog.some((u) => u.includes('api.groq.com')))
    assert.ok(callLog.some((u) => u.includes('openrouter.ai')))

    // GET reports backupProviders without leaking any keys
    const rGetBackups = await handleAi(new Request('http://localhost/api/ai', { method: 'GET' }), {
      MCQ_AI_API_KEY: 'gem-secret-val',
      GROQ_API_KEY: 'groq-secret-val',
      CEREBRAS_API_KEY: 'cerebras-secret-val',
      OPENROUTER_API_KEY: 'or-secret-val',
    })
    const getBackupJson: any = await rGetBackups.json()
    assert.deepEqual(getBackupJson.mcqGeneration.backupProviders, ['groq', 'cerebras', 'openrouter'])
    assert.ok(!JSON.stringify(getBackupJson).includes('secret-val'))

    // 3) Single-MCQ regeneration applies user feedback + textbook grounding cleanly
    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: JSON.stringify(validScenarioPayload) }] } }],
        }),
        { status: 200 },
      )
    const rRegen = await handleAi(
      new Request('http://localhost/api/ai', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          task: 'regenerate_single_mcq',
          payload: {
            topic: 'Topic 7: Epidemiology',
            competencyCode: 'CM7.5',
            competencyDescription: 'Describe epidemiological study designs',
            currentScenario: validScenarioPayload.scenarios[0],
            userFeedback: 'Focus Part ii on calculating odds ratio in a rural PHC cluster.',
          },
        }),
      }),
      { MCQ_AI_API_KEY: 'gem-key' },
    )
    assert.equal(rRegen.status, 200)
    const regenBody: any = await rRegen.json()
    assert.ok(regenBody.data?.scenario?.scenario)
    assert.ok(Array.isArray(regenBody.data?.retrievedPassages))
    assert.equal(regenBody.data?.audit?.verdict, 'APPROVED')
  } finally {
    globalThis.fetch = realFetch
  }
})
