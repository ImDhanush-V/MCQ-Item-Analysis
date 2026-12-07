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

export async function saveApprovedTrainingBatch(input: {
  topic: string
  competencyCode: string
  competency: string
  output: any
  model: string
  reviewerNotes?: string
}): Promise<{ savedToDb: boolean; id?: number; totalSaved: number; jsonlLine: string; message?: string }> {
  const scenarios = Array.isArray(input.output?.scenarios) ? input.output.scenarios : []
  const audits = Array.isArray(input.output?.qualityAudit?.scenarios) ? input.output.qualityAudit.scenarios : []
  const avgScore =
    audits.length > 0
      ? Number((audits.reduce((sum: number, s: any) => sum + Number(s?.totalScore ?? 0), 0) / audits.length).toFixed(1))
      : 0
  const minCritical =
    audits.length > 0
      ? Math.min(...audits.map((s: any) => Number(s?.criticalGatesPassed ?? 0)))
      : 0
  const iterationsRun = Number(input.output?.qualityAudit?.iterationsRun ?? 1)

  const promptText = [
    `Generate ${scenarios.length} NMC CBME Community Medicine coupled MCQ scenario(s).`,
    `Topic: ${input.topic}`,
    `Competency: ${input.competency}`,
  ].join('\n')

  const cleanResponse = {
    topic: input.topic,
    competency: input.competency,
    specificLearningObjectives: input.output?.specificLearningObjectives ?? [],
    cognitiveLevel: input.output?.cognitiveLevel ?? 'Interpretation and Problem-solving',
    referenceTextbook: input.output?.referenceTextbook ?? '',
    scenarios,
  }
  const responseJson = JSON.stringify(cleanResponse)
  const jsonlLine = JSON.stringify({
    messages: [
      { role: 'user', content: promptText },
      { role: 'assistant', content: responseJson },
    ],
    metadata: {
      competency_code: input.competencyCode,
      topic: input.topic,
      quality_score: avgScore,
      critical_gates_passed: minCritical,
      iterations_run: iterationsRun,
      model: input.model,
      reviewer_notes: input.reviewerNotes ?? '',
      faculty_approved: true,
    },
  })

  const db = await getDb()
  if (!db) {
    return {
      savedToDb: false,
      totalSaved: 0,
      jsonlLine,
      message: 'SQLite database unavailable in this serverless environment; use Download Training JSONL to save locally.',
    }
  }

  const stmt = db.prepare(`
    INSERT INTO approved_training_items
      (topic, competency_code, competency, scenario_count, quality_score, critical_gates_passed, iterations_run, model, reviewer_notes, prompt_text, response_json)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)
  const info = stmt.run(
    input.topic,
    input.competencyCode,
    input.competency,
    scenarios.length,
    avgScore,
    minCritical,
    iterationsRun,
    input.model,
    (input.reviewerNotes ?? '').trim(),
    promptText,
    responseJson,
  )
  const countRow = db.prepare('SELECT COUNT(*) AS cnt FROM approved_training_items').get()
  return {
    savedToDb: true,
    id: Number(info?.lastInsertRowid ?? 0),
    totalSaved: Number(countRow?.cnt ?? 1),
    jsonlLine,
  }
}

export async function listApprovedTrainingEntries(limit = 30): Promise<{
  available: boolean
  total: number
  items: ApprovedTrainingEntry[]
}> {
  const db = await getDb()
  if (!db) return { available: false, total: 0, items: [] }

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
    .all(Math.max(1, Math.min(limit, 100)))

  return {
    available: true,
    total: Number(totalRow?.cnt ?? 0),
    items: rows as ApprovedTrainingEntry[],
  }
}
