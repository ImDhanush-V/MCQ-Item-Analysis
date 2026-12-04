import textbookIndexData from '../backend/app/data/textbook_rag_index.json' with { type: 'json' }

export interface RagPassage {
  chunk_index: number
  book_title: string
  chapter: string
  page_number: number
  content: string
  score: number
}

interface IndexedData {
  books: Array<{ book_title: string; status: string; page_count: number; chunk_count?: number }>
  chunks: Array<{ chunk_index: number; book_title: string; chapter: string; page_number: number; content: string }>
}

const REMOTE_RAG_URL =
  'https://raw.githubusercontent.com/ImDhanush-V/MCQ-Item-Analysis/main/backend/app/data/textbook_rag_index.json'

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'are', 'was', 'were',
  'has', 'have', 'had', 'into', 'which', 'such', 'may', 'can', 'also', 'not',
  'describe', 'discuss', 'define', 'enumerate', 'explain', 'demonstrate', 'concept',
])

let ACTIVE_INDEX: IndexedData = (textbookIndexData as IndexedData) ?? { books: [], chunks: [] }
let remoteFetchPromise: Promise<void> | null = null

/** Lazily loads the textbook RAG index in lightweight Worker deployments where the JSON asset is externalized. */
export async function ensureRemoteRagLoaded(): Promise<void> {
  if (ACTIVE_INDEX?.chunks?.length > 0) return
  if (!remoteFetchPromise) {
    remoteFetchPromise = (async () => {
      try {
        const res = await fetch(REMOTE_RAG_URL, { signal: AbortSignal.timeout(8000) })
        if (res.ok) {
          const parsed = (await res.json()) as IndexedData
          if (parsed?.chunks?.length) ACTIVE_INDEX = parsed
        }
      } catch {
        /* fallback gracefully if offline */
      } finally {
        remoteFetchPromise = null
      }
    })()
  }
  await remoteFetchPromise
}

function tokenize(text: string): string[] {
  return (text.toLowerCase().match(/[a-z0-9]{3,}/g) ?? []).filter((w) => !STOPWORDS.has(w))
}

export function getIndexedTextbookSummary() {
  return ACTIVE_INDEX?.books ?? []
}

/** Retrieve top-k Community Medicine textbook passages matching topic + competency. */
export function retrieveTextbookPassages(topic: string, competencyDescription: string, topK = 4): RagPassage[] {
  if (!ACTIVE_INDEX || !ACTIVE_INDEX.chunks.length) return []

  const topicTokens = new Set(tokenize(topic))
  const descTokens = new Set(tokenize(competencyDescription))
  const queryTerms = new Set([...topicTokens, ...descTokens])
  if (queryTerms.size === 0) return []

  const scored: RagPassage[] = []
  for (const ch of ACTIVE_INDEX.chunks) {
    const lower = ch.content.toLowerCase()
    const chLower = ch.chapter.toLowerCase()
    let hits = 0
    for (const term of queryTerms) {
      if (lower.includes(term)) hits += descTokens.has(term) ? 2 : 1
      if (chLower.includes(term)) hits += 2.5
    }
    if (hits > 0) {
      const densityBonus = Math.min(1.5, ch.content.length / 800)
      scored.push({
        ...ch,
        score: Number((hits + densityBonus).toFixed(2)),
      })
    }
  }

  scored.sort((a, b) => b.score - a.score)
  return scored.slice(0, topK)
}
