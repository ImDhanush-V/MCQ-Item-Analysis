// Lightweight SQLite persistence for faculty-approved MCQs intended for model training.
// Uses Node 24+ built-in `node:sqlite` dynamically so serverless Node 20 bundles stay cleanly compatible.

import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

export interface ApprovedTrainingEntry {
  id: number
  topic: string
  competencyCode: string
  competency: string
  scenarioCount: number
  qualityScore: number
  criticalGatesPassed: number
  iterationsRun: number
  model: string
  reviewerNotes: string
  promptText: string
  responseJson: string
  createdAt: string
}

let dbPromise: Promise<any | null> | null = null

async function getDb() {
  if (dbPromise) return dbPromise
  dbPromise = (async () => {
    try {
      const sqliteId = 'node:sqlite'
      const mod: any = await import(/* @vite-ignore */ sqliteId)
      const DatabaseSync = mod?.DatabaseSync
      if (!DatabaseSync) return null
      const dbPath = resolve(process.cwd(), 'data', 'medqgen.db')
      mkdirSync(dirname(dbPath), { recursive: true })
      const db = new DatabaseSync(dbPath)
      db.exec(`
        PRAGMA journal_mode = WAL;
        PRAGMA synchronous = NORMAL;
        CREATE TABLE IF NOT EXISTS approved_training_items (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          topic TEXT NOT NULL,
          competency_code TEXT NOT NULL,
          competency TEXT NOT NULL,
          scenario_count INTEGER NOT NULL,
          quality_score REAL NOT NULL,
          critical_gates_passed INTEGER NOT NULL,
          iterations_run INTEGER NOT NULL,
          model TEXT NOT NULL,
          reviewer_notes TEXT DEFAULT '',
          prompt_text TEXT NOT NULL,
          response_json TEXT NOT NULL,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        CREATE INDEX IF NOT EXISTS ix_ati_comp_created ON approved_training_items(competency_code, created_at);
      `)
      return db
    } catch {
      return null
    }
  })()
  return dbPromise
}

function buildJsonlLine(params: {
  topic: string
  competencyCode: string
  competency: string
  qualityScore: number
  criticalGatesPassed: number
  iterationsRun: number
  model: string
  reviewerNotes: string
  promptText: string
  responseJson: string
}): string {
  return JSON.stringify({
    messages: [
      { role: 'user', content: params.promptText },
      { role: 'assistant', content: params.responseJson },
    ],
    metadata: {
      competency_code: params.competencyCode,
      topic: params.topic,
      competency: params.competency,
      quality_score: params.qualityScore,
      critical_gates_passed: params.criticalGatesPassed,
      iterations_run: params.iterationsRun,
      model: params.model,
      reviewer_notes: params.reviewerNotes,
      faculty_approved: true,
    },
  })
}

export async function saveApprovedTrainingBatch(input: {
  topic: string
  competencyCode: string
  competency: string
  output: any
  scenarioIndex?: number
  model: string
  reviewerNotes?: string
}): Promise<{ savedToDb: boolean; id?: number; totalSaved: number; savedCount: number; jsonlLine: string; message?: string }> {
  const allScenarios = Array.isArray(input.output?.scenarios) ? input.output.scenarios : []
  const allAudits = Array.isArray(input.output?.qualityAudit?.scenarios) ? input.output.qualityAudit.scenarios : []
  const iterationsRun = Number(input.output?.qualityAudit?.iterationsRun ?? 1)
  const reviewerNotes = (input.reviewerNotes ?? '').trim()

  const indices =
    typeof input.scenarioIndex === 'number' && input.scenarioIndex >= 0 && input.scenarioIndex < allScenarios.length
      ? [input.scenarioIndex]
      : allScenarios.map((_: unknown, idx: number) => idx)

  const records = indices.map((idx: number) => {
    const sc = allScenarios[idx]
    const audit = allAudits[idx]
    const qualityScore = Number(audit?.totalScore ?? 0)
    const criticalGatesPassed = Number(audit?.criticalGatesPassed ?? 0)

    const promptText = [
      'Generate 1 NMC CBME Community Medicine coupled MCQ scenario strictly grounded in the referenced textbook.',
      `Topic: ${input.topic}`,
      `Competency: ${input.competency}`,
    ].join('\n')

    const cleanResponse = {
      topic: input.topic,
      competency: input.competency,
      specificLearningObjectives: input.output?.specificLearningObjectives ?? [],
      cognitiveLevel: input.output?.cognitiveLevel ?? 'Interpretation and Problem-solving',
      referenceTextbook: sc?.textbookCitation || input.output?.referenceTextbook || '',
      scenarios: [{ ...sc, number: 1 }],
    }
    const responseJson = JSON.stringify(cleanResponse)
    return {
      qualityScore,
      criticalGatesPassed,
      promptText,
      responseJson,
      jsonl: buildJsonlLine({
        topic: input.topic,
        competencyCode: input.competencyCode,
        competency: input.competency,
        qualityScore,
        criticalGatesPassed,
        iterationsRun,
        model: input.model,
        reviewerNotes,
        promptText,
        responseJson,
      }),
    }
  })

  const jsonlLine = records.map((r) => r.jsonl).join('\n')
  const db = await getDb()
  if (!db) {
    return {
      savedToDb: false,
      totalSaved: 0,
      savedCount: records.length,
      jsonlLine,
      message: 'SQLite database unavailable in this serverless environment; use Download Training JSONL to save locally.',
    }
  }

  const checkDup = db.prepare(
    'SELECT id FROM approved_training_items WHERE competency_code = ? AND response_json = ? LIMIT 1',
  )
  const insertStmt = db.prepare(`
    INSERT INTO approved_training_items
      (topic, competency_code, competency, scenario_count, quality_score, critical_gates_passed, iterations_run, model, reviewer_notes, prompt_text, response_json)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)

  let lastId = 0
  let savedCount = 0
  for (const rec of records) {
    const existing = checkDup.get(input.competencyCode, rec.responseJson)
    if (existing?.id) {
      lastId = Number(existing.id)
      continue
    }
    const info = insertStmt.run(
      input.topic,
      input.competencyCode,
      input.competency,
      1,
      rec.qualityScore,
      rec.criticalGatesPassed,
      iterationsRun,
      input.model,
      reviewerNotes,
      rec.promptText,
      rec.responseJson,
    )
    lastId = Number(info?.lastInsertRowid ?? 0)
    savedCount++
  }

  const countRow = db.prepare('SELECT COUNT(*) AS cnt FROM approved_training_items').get()
  return {
    savedToDb: true,
    id: lastId,
    totalSaved: Number(countRow?.cnt ?? 0),
    savedCount,
    jsonlLine,
  }
}

export async function listApprovedTrainingEntries(limit = 30): Promise<{
  available: boolean
  total: number
  items: ApprovedTrainingEntry[]
  fullJsonl: string
}> {
  const db = await getDb()
  if (!db) return { available: false, total: 0, items: [], fullJsonl: '' }

  const totalRow = db.prepare('SELECT COUNT(*) AS cnt FROM approved_training_items').get()
  const rows = db
    .prepare(
      `SELECT id, topic, competency_code AS competencyCode, competency, scenario_count AS scenarioCount,
              quality_score AS qualityScore, critical_gates_passed AS criticalGatesPassed,
              iterations_run AS iterationsRun, model, reviewer_notes AS reviewerNotes,
              prompt_text AS promptText, response_json AS responseJson, created_at AS createdAt
       FROM approved_training_items
       ORDER BY id DESC
       LIMIT ?`,
    )
    .all(Math.max(1, Math.min(limit, 500))) as ApprovedTrainingEntry[]

  const fullJsonl = rows
    .map((r) =>
      buildJsonlLine({
        topic: r.topic,
        competencyCode: r.competencyCode,
        competency: r.competency,
        qualityScore: r.qualityScore,
        criticalGatesPassed: r.criticalGatesPassed,
        iterationsRun: r.iterationsRun,
        model: r.model,
        reviewerNotes: r.reviewerNotes,
        promptText: r.promptText,
        responseJson: r.responseJson,
      }),
    )
    .join('\n')

  return {
    available: true,
    total: Number(totalRow?.cnt ?? 0),
    items: rows,
    fullJsonl,
  }
}
