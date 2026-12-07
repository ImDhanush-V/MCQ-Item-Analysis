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

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'are', 'was', 'were',
  'has', 'have', 'had', 'into', 'which', 'such', 'may', 'can', 'also', 'not',
  'describe', 'discuss', 'define', 'enumerate', 'explain', 'demonstrate', 'concept',
  'principles', 'methods', 'various', 'application', 'applications', 'impact',
])

const ACTIVE_INDEX: IndexedData = (textbookIndexData as IndexedData) ?? { books: [], chunks: [] }

function tokenize(text: string): string[] {
  return (text.toLowerCase().match(/[a-z0-9]{3,}/g) ?? []).filter((w) => !STOPWORDS.has(w))
}

export function getIndexedTextbookSummary() {
  return ACTIVE_INDEX?.books ?? []
}

/**
 * Retrieve top-k non-overlapping Community Medicine textbook passages strictly matching
 * the topic, competency description, and optional user revision instructions.
 */
export function retrieveTextbookPassages(
  topic: string,
  competencyDescription: string,
  topK = 3,
  extraQuery = '',
): RagPassage[] {
  if (!ACTIVE_INDEX || !ACTIVE_INDEX.chunks.length) return []

  const topicTokens = new Set(tokenize(topic))
  const descTokens = new Set(tokenize(competencyDescription))
  const extraTokens = new Set(tokenize(extraQuery))
  const queryTerms = new Set([...topicTokens, ...descTokens, ...extraTokens])
  if (queryTerms.size === 0) return []

  const scored: RagPassage[] = []
  for (const ch of ACTIVE_INDEX.chunks) {
    const lower = ch.content.toLowerCase()
    const chLower = ch.chapter.toLowerCase()
    let hits = 0
    let distinctMatches = 0

    for (const term of queryTerms) {
      const inContent = lower.includes(term)
      const inChapter = chLower.includes(term)
      if (inContent || inChapter) distinctMatches++
      if (inContent) {
        hits += descTokens.has(term) ? 2.5 : extraTokens.has(term) ? 2.2 : 1.0
      }
      if (inChapter) hits += 2.5
    }

    if (hits > 0) {
      const coverageBonus = distinctMatches * 1.4
      const densityBonus = Math.min(1.2, ch.content.length / 900)
      scored.push({
        ...ch,
        score: Number((hits + coverageBonus + densityBonus).toFixed(2)),
      })
    }
  }

  scored.sort((a, b) => b.score - a.score)

  // Deduplicate adjacent/same-page chunks so Gemini gets diverse, complete textbook coverage
  const picked: RagPassage[] = []
  const usedPages = new Set<number>()
  for (const item of scored) {
    if (picked.length >= topK) break
    if (usedPages.has(item.page_number) && picked.length < Math.min(topK, scored.length) - 1) {
      continue
    }
    usedPages.add(item.page_number)
    picked.push(item)
  }

  // Fill remaining slots if unique pages were fewer than topK
  for (const item of scored) {
    if (picked.length >= topK) break
    if (!picked.some((p) => p.chunk_index === item.chunk_index)) {
      picked.push(item)
    }
  }
  return picked
}
