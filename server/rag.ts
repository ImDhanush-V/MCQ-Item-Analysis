import textbookIndexData from '../backend/app/data/textbook_rag_index.json' with { type: 'json' }

export interface RagPassage {
  chunk_index: number
  book_title: string
  role?: 'primary' | 'reference'
  chapter: string
  page_number: number
  content: string
  score: number
}

interface IndexedData {
  books: Array<{ book_title: string; role?: 'primary' | 'reference'; status: string; page_count: number; chunk_count?: number }>
  chunks: Array<{
    chunk_index: number
    book_title: string
    role?: 'primary' | 'reference'
    chapter: string
    page_number: number
    content: string
  }>
}

function inferBookRole(bookTitle: string, explicitRole?: string): 'primary' | 'reference' {
  if (explicitRole === 'primary' || explicitRole === 'reference') return explicitRole
  return bookTitle.toLowerCase().includes('park') ? 'primary' : 'reference'
}

function pickDiversePages(pool: RagPassage[], limit: number): RagPassage[] {
  const picked: RagPassage[] = []
  const usedPages = new Set<number>()
  for (const item of pool) {
    if (picked.length >= limit) break
    if (usedPages.has(item.page_number) && picked.length < Math.min(limit, pool.length) - 1) {
      continue
    }
    usedPages.add(item.page_number)
    picked.push(item)
  }
  for (const item of pool) {
    if (picked.length >= limit) break
    if (!picked.some((p) => p.chunk_index === item.chunk_index)) {
      picked.push(item)
    }
  }
  return picked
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
 * Prioritizes K. Park (27th Ed, 2023) as PRIMARY and Sunder Lal 8e (2023) as REFERENCE,
 * ensuring both textbooks are analyzed together when indexed.
 */
export function retrieveTextbookPassages(
  topic: string,
  competencyDescription: string,
  topK = 4,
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
    const titleLower = ch.book_title.toLowerCase()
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
      const isGuideDoc = titleLower.includes('checklist') || titleLower.includes('output format')
      const bookWeight = isGuideDoc ? 0.45 : 1
      scored.push({
        ...ch,
        role: inferBookRole(ch.book_title, ch.role),
        score: Number(((hits + coverageBonus + densityBonus) * bookWeight).toFixed(2)),
      })
    }
  }

  scored.sort((a, b) => b.score - a.score)

  const primaryPool = scored.filter((p) => p.role === 'primary')
  const referencePool = scored.filter(
    (p) => p.role !== 'primary' && !p.book_title.toLowerCase().includes('checklist') && !p.book_title.toLowerCase().includes('output format'),
  )
  const fallbackRefPool = referencePool.length > 0 ? referencePool : scored.filter((p) => p.role !== 'primary')

  if (primaryPool.length > 0 && fallbackRefPool.length > 0 && topK >= 2) {
    const refTarget = topK >= 4 ? Math.min(2, fallbackRefPool.length) : 1
    const primaryTarget = Math.min(primaryPool.length, Math.max(1, topK - refTarget))
    const primaryPicked = pickDiversePages(primaryPool, primaryTarget)
    const remainingSlots = Math.max(0, topK - primaryPicked.length)
    const refPicked = pickDiversePages(fallbackRefPool, remainingSlots)
    return [...primaryPicked, ...refPicked]
  }

  return pickDiversePages(scored, topK)
}
