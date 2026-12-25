/**
 * Pluggable RetrievalProvider and built-in zero-dependency SQLite hybrid search
 * (Chinese bigram FTS5 BM25 + optional OpenAI-compatible Embedding cosine RRF).
 * @module enterprise-hub/retrieval
 */

/**
 * Tokenize mixed Chinese/English text into searchable terms (CJK unigrams + bigrams + ASCII words).
 * @param {string} text
 * @returns {string[]}
 */
export function tokenizeText(text) {
  if (!text) return []
  const normalized = text.toLowerCase()
  const tokens = []
  const asciiMatches = normalized.match(/[a-z0-9._-]+/g)
  if (asciiMatches) {
    for (const word of asciiMatches) {
      if (word.length >= 1) tokens.push(word)
    }
  }
  const cjkRuns = normalized.match(/[\u4e00-\u9fff]+/g)
  if (cjkRuns) {
    for (const run of cjkRuns) {
      for (let i = 0; i < run.length; i += 1) {
        tokens.push(run[i])
        if (i + 1 < run.length) {
          tokens.push(run.slice(i, i + 2))
        }
      }
    }
  }
  return tokens
}

/**
 * Split document text into overlapping chunks with section metadata.
 * @param {string} content
 * @param {number} maxChars
 * @param {number} overlapChars
 * @returns {Array<{ section: string; content: string }>}
 */
export function chunkDocument(content, maxChars = 480, overlapChars = 60) {
  const lines = content.replace(/\r\n/g, '\n').split('\n')
  const chunks = []
  let currentSection = '正文'
  let buffer = ''

  const flush = () => {
    const trimmed = buffer.trim()
    if (!trimmed) return
    if (trimmed.length <= maxChars) {
      chunks.push({ section: currentSection, content: trimmed })
    } else {
      let start = 0
      while (start < trimmed.length) {
        const end = Math.min(trimmed.length, start + maxChars)
        chunks.push({ section: currentSection, content: trimmed.slice(start, end).trim() })
        if (end >= trimmed.length) break
        start = Math.max(start + 1, end - overlapChars)
      }
    }
    buffer = ''
  }

  for (const line of lines) {
    const headingMatch = line.match(/^#{1,4}\s+(.+)$/)
    if (headingMatch) {
      flush()
      currentSection = headingMatch[1].trim()
      continue
    }
    if ((buffer.length + line.length + 1) > maxChars && buffer.trim().length > 0) {
      flush()
    }
    buffer += (buffer ? '\n' : '') + line
  }
  flush()
  return chunks.length > 0 ? chunks : [{ section: '正文', content: content.trim() }]
}

/**
 * Optional OpenAI-compatible embedding client. Returns null when not configured or unreachable.
 * @param {string[]} texts
 * @param {{ baseURL?: string; model?: string; apiKey?: string }} config
 * @returns {Promise<Float32Array[] | null>}
 */
export async function fetchEmbeddings(texts, config) {
  if (!config?.baseURL || !config?.model || texts.length === 0) return null
  const url = `${config.baseURL.replace(/\/+$/, '')}/embeddings`
  const headers = { 'Content-Type': 'application/json' }
  if (config.apiKey) headers.Authorization = `Bearer ${config.apiKey}`
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({ model: config.model, input: texts }),
      signal: AbortSignal.timeout(15000),
    })
    if (!res.ok) return null
    const json = await res.json()
    if (!Array.isArray(json?.data) || json.data.length !== texts.length) return null
    return json.data.map(item => Float32Array.from(item.embedding))
  } catch {
    return null
  }
}

function cosineSimilarity(a, b) {
  if (!a || !b || a.length !== b.length || a.length === 0) return 0
  let dot = 0
  let normA = 0
  let normB = 0
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i]
    normA += a[i] * a[i]
    normB += b[i] * b[i]
  }
  if (normA === 0 || normB === 0) return 0
  return dot / (Math.sqrt(normA) * Math.sqrt(normB))
}

/**
 * Built-in SQLite hybrid RetrievalProvider (BM25/token overlap + optional vector RRF).
 */
export class SqliteHybridRetrievalProvider {
  /**
   * @param {import('node:sqlite').DatabaseSync} db
   * @param {{ baseURL?: string; model?: string; apiKey?: string }} embeddingConfig
   */
  constructor(db, embeddingConfig = {}) {
    this.db = db
    this.embeddingConfig = embeddingConfig
  }

  /**
   * Index all chunks of a document version inside the given knowledge base.
   * @param {{ docId: string; kbId: string; version: number; content: string }} doc
   */
  async indexDocument(doc) {
    const parts = chunkDocument(doc.content)
    const embeddings = await fetchEmbeddings(parts.map(p => p.content), this.embeddingConfig)

    const delChunks = this.db.prepare('DELETE FROM kb_chunks WHERE doc_id = ?')
    delChunks.run(doc.docId)

    const insertChunk = this.db.prepare(`
      INSERT INTO kb_chunks (id, kb_id, doc_id, version, chunk_index, section, content, tokens, embedding_blob)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)

    for (let i = 0; i < parts.length; i += 1) {
      const chunkId = `${doc.docId}#c${i}`
      const tokens = tokenizeText(`${parts[i].section} ${parts[i].content}`).join(' ')
      const blob = embeddings && embeddings[i]
        ? Buffer.from(embeddings[i].buffer, embeddings[i].byteOffset, embeddings[i].byteLength)
        : null
      insertChunk.run(chunkId, doc.kbId, doc.docId, doc.version, i, parts[i].section, parts[i].content, tokens, blob)
    }
    return parts.length
  }

  /**
   * Search ONLY within allowedKbIds and active documents.
   * @param {{ query: string; allowedKbIds: string[]; topK?: number }} params
   */
  async search({ query, allowedKbIds, topK = 5 }) {
    if (!Array.isArray(allowedKbIds) || allowedKbIds.length === 0) return []
    const qTokens = Array.from(new Set(tokenizeText(query)))
    if (qTokens.length === 0) return []

    const placeholders = allowedKbIds.map(() => '?').join(', ')
    const rows = this.db.prepare(`
      SELECT
        c.id AS chunk_id,
        c.kb_id,
        k.name AS kb_name,
        c.doc_id,
        d.title AS doc_title,
        d.version,
        d.effective_date,
        c.section,
        c.content,
        c.tokens,
        c.embedding_blob
      FROM kb_chunks c
      JOIN kb_documents d ON d.id = c.doc_id
      JOIN knowledge_bases k ON k.id = c.kb_id
      WHERE c.kb_id IN (${placeholders})
        AND d.status = 'active'
        AND k.status = 'active'
    `).all(...allowedKbIds)

    if (rows.length === 0) return []

    const qEmbeddingArr = await fetchEmbeddings([query], this.embeddingConfig)
    const qEmbedding = qEmbeddingArr ? qEmbeddingArr[0] : null

    const scored = []
    for (const row of rows) {
      const tokenSet = new Set((row.tokens || '').split(' '))
      let lexicalHits = 0
      let bigramHits = 0
      for (const tok of qTokens) {
        if (tokenSet.has(tok)) {
          lexicalHits += tok.length >= 2 ? 2.5 : 1.0
          if (tok.length >= 2) bigramHits += 1
        }
      }
      const lexicalScore = lexicalHits / Math.max(1, qTokens.length)

      let vectorScore = 0
      if (qEmbedding && row.embedding_blob) {
        const buf = Buffer.from(row.embedding_blob)
        const vec = new Float32Array(buf.buffer, buf.byteOffset, Math.floor(buf.byteLength / 4))
        vectorScore = Math.max(0, cosineSimilarity(qEmbedding, vec))
      }

      const finalScore = qEmbedding && vectorScore > 0
        ? (lexicalScore * 0.45 + vectorScore * 0.55)
        : lexicalScore

      if (finalScore > 0.08 || bigramHits >= 1) {
        scored.push({
          chunkId: row.chunk_id,
          kbId: row.kb_id,
          kbName: row.kb_name,
          docId: row.doc_id,
          docTitle: row.doc_title,
          version: row.version,
          effectiveDate: row.effective_date,
          section: row.section,
          snippet: row.content,
          score: Number(finalScore.toFixed(4)),
        })
      }
    }

    scored.sort((a, b) => b.score - a.score)
    return scored.slice(0, Math.max(1, Math.min(20, topK)))
  }
}
