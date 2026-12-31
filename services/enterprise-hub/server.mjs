/**
 * Beiliande Enterprise Hub HTTP Server (Auth, RBAC/Department Permissions, Approval, Hybrid RAG, Web Portal).
 * Zero external runtime dependencies; uses Node.js built-in node:http and node:sqlite.
 * @module enterprise-hub/server
 */

import crypto from 'node:crypto'
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { hashPassword, signJwt, verifyJwt, verifyPassword } from './auth.mjs'
import { openHubDatabase, seedDemoDataIfEmpty } from './db.mjs'
import { SqliteHybridRetrievalProvider, tokenizeText } from './retrieval.mjs'
import {
  createAccessRequest,
  decideAccessRequest,
  getUserProfile,
  listUserKnowledgeBases,
  resolveAllowedKbIds,
  revokeGrant,
  setUserStatus,
  transferUserDepartments,
  writeAudit,
} from './permissions.mjs'
import { ADMIN_UI_HTML } from './admin-ui.mjs'
import { parseUploadedDocument } from './doc-parser.mjs'
import { handleLlmGatewayRoutes } from './llm-gateway.mjs'
import { handleAdminAppUpdateRoutes, handlePublicAppUpdateRoutes } from './app-updates.mjs'

function sendJson(res, status, payload) {
  if (res.writableEnded) return
  if (res.headersSent) {
    try { res.end() } catch { /* response already closed */ }
    return
  }
  const body = JSON.stringify(payload)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
  })
  res.end(body)
}

async function readJsonBody(req) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > 50 * 1024 * 1024) throw new Error('Payload too large')
    chunks.push(chunk)
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim()
  if (!raw) return {}
  return JSON.parse(raw)
}

/**
 * Create an Enterprise Hub server instance (reusable for both CLI and automated tests).
 * @param {{ dbPath?: string; jwtSecret?: string; embeddingConfig?: { baseURL?: string; model?: string; apiKey?: string } }} options
 */
export async function createHubServer(options = {}) {
  const dbPath = options.dbPath ?? process.env.HUB_DB_PATH ?? path.join(path.dirname(fileURLToPath(import.meta.url)), 'data', 'enterprise-hub.sqlite')
  const jwtSecret = options.jwtSecret ?? process.env.HUB_JWT_SECRET ?? 'beiliande-enterprise-hub-dev-secret-change-in-prod'
  const embeddingConfig = options.embeddingConfig ?? {
    baseURL: process.env.EMBEDDING_BASE_URL || '',
    model: process.env.EMBEDDING_MODEL || '',
    apiKey: process.env.EMBEDDING_API_KEY || '',
  }

  const db = openHubDatabase(dbPath)
  const retrieval = new SqliteHybridRetrievalProvider(db, embeddingConfig)
  await seedDemoDataIfEmpty(db, retrieval)

  function buildKbSnapshotState(kbId) {
    const kb = db.prepare('SELECT id, name, description, visibility, owner_user_id, status FROM knowledge_bases WHERE id = ?').get(kbId)
    if (!kb) return null
    const docs = db.prepare(`
      SELECT id, title, file_type, version, status, effective_date, content, uploaded_by
      FROM kb_documents WHERE kb_id = ? AND status != 'deleted'
      ORDER BY id ASC
    `).all(kbId)
    const perms = db.prepare(`
      SELECT subject_type, subject_id, effect, action
      FROM kb_permissions WHERE kb_id = ? AND status = 'active' AND source_request_id IS NULL
      ORDER BY subject_type ASC, subject_id ASC, effect ASC
    `).all(kbId)
    const payload = JSON.stringify({ kb, docs, perms })
    const contentHash = crypto.createHash('sha256').update(payload).digest('hex')
    return { kb, docs, perms, payload, contentHash }
  }

  function createKbSnapshot(kbId, actorId, summary, options = {}) {
    const state = buildKbSnapshotState(kbId)
    if (!state) return null
    const latest = db.prepare(`
      SELECT version_num, content_hash, snapshot_json FROM kb_snapshots
      WHERE kb_id = ? ORDER BY version_num DESC LIMIT 1
    `).get(kbId)
    const latestHash = latest
      ? (latest.content_hash || crypto.createHash('sha256').update(latest.snapshot_json || '').digest('hex'))
      : ''
    if (!options.force && latest && latestHash === state.contentHash) {
      return { unchanged: true, latestVersion: latest.version_num }
    }
    const nextVersion = Number(latest?.version_num || 0) + 1
    const snapId = `snap-${crypto.randomUUID().slice(0, 8)}`
    db.prepare(`
      INSERT INTO kb_snapshots (id, kb_id, version_num, summary, doc_count, content_hash, snapshot_json, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(snapId, kbId, nextVersion, summary || `版本 v${nextVersion}`, state.docs.filter(d => d.status === 'active').length, state.contentHash, state.payload, actorId ?? null)
    return { unchanged: false, id: snapId, versionNum: nextVersion }
  }

  function detectDocumentConflicts(kbId, excludeDocId, title, content) {
    const newTokens = new Set(tokenizeText(`${title} ${content.slice(0, 600)}`).filter(t => t.length >= 2))
    if (newTokens.size === 0) return []
    const existingDocs = db.prepare(`
      SELECT id, title, version, effective_date, content
      FROM kb_documents
      WHERE kb_id = ? AND id != ? AND status = 'active'
    `).all(kbId, excludeDocId)
    const conflicts = []
    for (const d of existingDocs) {
      const oldTokens = new Set(tokenizeText(`${d.title} ${d.content.slice(0, 600)}`).filter(t => t.length >= 2))
      if (oldTokens.size === 0) continue
      let overlap = 0
      for (const tok of newTokens) {
        if (oldTokens.has(tok)) overlap += 1
      }
      const jaccard = overlap / Math.max(1, newTokens.size + oldTokens.size - overlap)
      const titleTokensNew = new Set(tokenizeText(title).filter(t => t.length >= 2))
      const titleTokensOld = new Set(tokenizeText(d.title).filter(t => t.length >= 2))
      let titleOverlap = 0
      for (const tok of titleTokensNew) {
        if (titleTokensOld.has(tok)) titleOverlap += 1
      }
      const titleSim = titleTokensNew.size > 0 ? titleOverlap / Math.max(titleTokensNew.size, titleTokensOld.size) : 0
      const score = Number(Math.max(jaccard, titleSim).toFixed(2))
      if (score >= 0.28) {
        conflicts.push({ id: d.id, title: d.title, version: d.version, effectiveDate: d.effective_date, similarity: score })
      }
    }
    conflicts.sort((a, b) => b.similarity - a.similarity)
    return conflicts.slice(0, 5)
  }

  // Ensure every existing KB has at least an initial v1 snapshot
  for (const kbRow of db.prepare('SELECT id, owner_user_id FROM knowledge_bases').all()) {
    const existingSnap = db.prepare('SELECT COUNT(*) AS n FROM kb_snapshots WHERE kb_id = ?').get(kbRow.id).n
    if (existingSnap === 0) {
      createKbSnapshot(kbRow.id, kbRow.owner_user_id, '初始版本快照', { force: true })
    }
  }

  // Backfill vector embeddings for any chunks missing embedding_blob when Embedding service is enabled
  if (embeddingConfig.baseURL && embeddingConfig.model) {
    const missingDocs = db.prepare(`
      SELECT DISTINCT d.id, d.kb_id, d.version, d.content
      FROM kb_documents d
      JOIN kb_chunks c ON c.doc_id = d.id
      WHERE d.status = 'active' AND c.embedding_blob IS NULL
    `).all()
    for (const d of missingDocs) {
      await retrieval.indexDocument({ docId: d.id, kbId: d.kb_id, version: d.version, content: d.content })
    }
  }

  function authenticate(req) {
    const authHeader = req.headers.authorization || ''
    if (!authHeader.startsWith('Bearer ')) return null
    const token = authHeader.slice(7).trim()
    const payload = verifyJwt(token, jwtSecret)
    if (!payload || typeof payload.sub !== 'string') return null
    const profile = getUserProfile(db, payload.sub)
    if (!profile || profile.status !== 'active') return null
    if (profile.tokenVersion !== payload.tv) return null
    return profile
  }

  let activeRequests = 0
  let draining = false
  let drainCheckTimer = null

  const server = http.createServer(async (req, res) => {
    activeRequests += 1
    let counted = true
    const release = () => {
      if (!counted) return
      counted = false
      activeRequests = Math.max(0, activeRequests - 1)
    }
    res.once('finish', release)
    res.once('close', release)
    try {
      if (req.method === 'OPTIONS') {
        res.writeHead(204, {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Headers': 'Content-Type, Authorization',
          'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
        })
        res.end()
        return
      }

      const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`)
      const pathname = url.pathname

      // Health & Web Portal
      if (req.method === 'GET' && (pathname === '/health' || pathname === '/api/health')) {
        return sendJson(res, draining ? 503 : 200, {
          ok: !draining,
          draining,
          pid: process.pid,
          activeRequests: Math.max(0, activeRequests - 1),
          embeddingEnabled: Boolean(embeddingConfig.baseURL && embeddingConfig.model),
        })
      }
      if (handlePublicAppUpdateRoutes(req, res, pathname, dbPath, { sendJson })) {
        return
      }
      if (req.method === 'GET' && (pathname === '/' || pathname === '/admin')) {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
        res.end(ADMIN_UI_HTML)
        return
      }

      // Auth: Login
      if (req.method === 'POST' && pathname === '/api/auth/login') {
        const body = await readJsonBody(req)
        const username = String(body.username || '').trim()
        const password = String(body.password || '')
        const row = db.prepare(`SELECT id, password_hash, status, token_version FROM users WHERE username = ?`).get(username)
        if (!row || !verifyPassword(password, row.password_hash)) {
          writeAudit(db, { actorId: row?.id ?? null, action: 'auth.login', targetType: 'user', targetId: username || 'unknown', result: 'failed' })
          return sendJson(res, 401, { code: 'auth/invalid-credentials', message: '用户名或密码错误' })
        }
        if (row.status !== 'active') {
          writeAudit(db, { actorId: row.id, action: 'auth.login', targetType: 'user', targetId: row.id, result: 'disabled' })
          return sendJson(res, 403, { code: 'auth/account-disabled', message: '该账号已停用，请联系管理员' })
        }
        const profile = getUserProfile(db, row.id)
        const token = signJwt({ sub: profile.id, tv: profile.tokenVersion, role: profile.role }, jwtSecret)
        writeAudit(db, { actorId: profile.id, action: 'auth.login', targetType: 'user', targetId: profile.id, result: 'ok' })
        return sendJson(res, 200, { token, user: profile })
      }

      // All other /api/* routes require valid active Bearer JWT
      const user = authenticate(req)
      if (!user) {
        return sendJson(res, 401, { code: 'auth/unauthorized', message: '未登录或登录凭证已失效，请重新登录' })
      }

      if (req.method === 'GET' && pathname === '/api/auth/me') {
        return sendJson(res, 200, { user })
      }

      if (req.method === 'POST' && pathname === '/api/auth/logout') {
        db.prepare('UPDATE users SET token_version = token_version + 1 WHERE id = ?').run(user.id)
        writeAudit(db, { actorId: user.id, action: 'auth.logout', targetType: 'user', targetId: user.id, result: 'ok' })
        return sendJson(res, 200, { ok: true })
      }

      if (req.method === 'POST' && pathname === '/api/auth/change-password') {
        const body = await readJsonBody(req)
        const oldPassword = String(body.oldPassword || '')
        const newPassword = String(body.newPassword || '')
        if (newPassword.length < 4) {
          return sendJson(res, 400, { code: 'auth/weak-password', message: '新密码长度不能少于 4 位' })
        }
        const row = db.prepare('SELECT password_hash, token_version FROM users WHERE id = ?').get(user.id)
        if (!row || !verifyPassword(oldPassword, row.password_hash)) {
          return sendJson(res, 400, { code: 'auth/invalid-old-password', message: '原密码不正确' })
        }
        const nextTv = Number(row.token_version || 1) + 1
        db.prepare('UPDATE users SET password_hash = ?, token_version = ? WHERE id = ?').run(hashPassword(newPassword), nextTv, user.id)
        const newToken = signJwt({ sub: user.id, tv: nextTv, role: user.role }, jwtSecret)
        writeAudit(db, { actorId: user.id, action: 'auth.change_password', targetType: 'user', targetId: user.id, result: 'ok' })
        return sendJson(res, 200, { ok: true, token: newToken })
      }

      // Employee: List KBs
      if (req.method === 'GET' && pathname === '/api/me/kbs') {
        return sendJson(res, 200, listUserKnowledgeBases(db, user.id))
      }

      // Employee: Authorized RAG Search
      if (req.method === 'POST' && pathname === '/api/rag/search') {
        const body = await readJsonBody(req)
        const query = String(body.query || '').trim()
        const topK = Number(body.topK) || 5
        const requestedKbIds = Array.isArray(body.kbIds) ? body.kbIds.map(String) : null
        if (!query) return sendJson(res, 400, { code: 'rag/empty-query', message: '检索关键词不能为空' })

        const allowedSet = resolveAllowedKbIds(db, user.id)
        let targetKbIds = Array.from(allowedSet)
        const deniedRequestable = []

        if (requestedKbIds && requestedKbIds.length > 0) {
          targetKbIds = requestedKbIds.filter(id => allowedSet.has(id))
          for (const reqId of requestedKbIds) {
            if (!allowedSet.has(reqId)) {
              const kb = db.prepare(`SELECT id, name, visibility, status FROM knowledge_bases WHERE id = ?`).get(reqId)
              if (kb && kb.status === 'active' && kb.visibility === 'discoverable') {
                deniedRequestable.push({ id: kb.id, name: kb.name })
              }
            }
          }
          if (targetKbIds.length === 0) {
            writeAudit(db, { actorId: user.id, action: 'rag.search', targetType: 'knowledge_base', targetId: requestedKbIds.join(','), result: 'denied' })
            return sendJson(res, 403, {
              code: deniedRequestable.length > 0 ? 'rag/access-denied-requestable' : 'rag/kb-not-found',
              message: deniedRequestable.length > 0
                ? `你当前无权访问「${deniedRequestable.map(k => k.name).join('、')}」，请前往左侧「知识库」面板手动提交限时访问申请，由对应库管理员审批`
                : '指定的知识库不存在或无访问权限',
              requestableKbs: deniedRequestable,
            })
          }
        }

        const hits = await retrieval.search({ query, allowedKbIds: targetKbIds, topK })
        writeAudit(db, {
          actorId: user.id,
          action: 'rag.search',
          targetType: 'knowledge_base',
          targetId: targetKbIds.join(','),
          result: 'ok',
          meta: { hitCount: hits.length },
        })
        return sendJson(res, 200, {
          hits,
          searchedKbCount: targetKbIds.length,
          deniedRequestable,
        })
      }

      // Employee: Citation preview with real-time re-check
      const citMatch = pathname.match(/^\/api\/rag\/citations\/([^/]+)$/)
      if (req.method === 'GET' && citMatch) {
        const chunkId = decodeURIComponent(citMatch[1])
        const row = db.prepare(`
          SELECT c.id, c.kb_id, c.section, c.content, d.title, d.version, d.status AS doc_status
          FROM kb_chunks c JOIN kb_documents d ON d.id = c.doc_id
          WHERE c.id = ?
        `).get(chunkId)
        const allowed = resolveAllowedKbIds(db, user.id)
        if (!row || row.doc_status !== 'active' || !allowed.has(row.kb_id)) {
          return sendJson(res, 404, { code: 'rag/citation-unavailable', message: '引用内容不存在或权限已失效' })
        }
        return sendJson(res, 200, { citation: row })
      }

      // Employee: Create access request
      if (req.method === 'POST' && pathname === '/api/access-requests') {
        const body = await readJsonBody(req)
        const resObj = createAccessRequest(db, {
          applicantId: user.id,
          kbId: String(body.kbId || ''),
          reason: String(body.reason || ''),
          durationDays: body.durationDays,
        })
        return sendJson(res, resObj.ok ? 200 : (resObj.status || 400), resObj)
      }

      // Employee: My access requests
      if (req.method === 'GET' && pathname === '/api/me/access-requests') {
        const requests = db.prepare(`
          SELECT r.*, k.name AS kb_name
          FROM access_requests r JOIN knowledge_bases k ON k.id = r.kb_id
          WHERE r.applicant_id = ?
          ORDER BY r.created_at DESC
        `).all(user.id)
        return sendJson(res, 200, { requests })
      }

      // Admin guard
      const isAdmin = user.role === 'super_admin' || user.role === 'kb_admin'

      if (req.method === 'GET' && pathname === '/api/admin/access-requests') {
        if (!isAdmin) return sendJson(res, 403, { code: 'auth/forbidden', message: '需要管理员权限' })
        const requests = user.role === 'super_admin'
          ? db.prepare(`
              SELECT r.*, k.name AS kb_name, u.display_name AS applicant_name
              FROM access_requests r
              JOIN knowledge_bases k ON k.id = r.kb_id
              JOIN users u ON u.id = r.applicant_id
              ORDER BY CASE r.status WHEN 'pending' THEN 0 ELSE 1 END, r.created_at DESC
            `).all()
          : db.prepare(`
              SELECT r.*, k.name AS kb_name, u.display_name AS applicant_name
              FROM access_requests r
              JOIN knowledge_bases k ON k.id = r.kb_id
              JOIN users u ON u.id = r.applicant_id
              WHERE k.owner_user_id = ?
              ORDER BY CASE r.status WHEN 'pending' THEN 0 ELSE 1 END, r.created_at DESC
            `).all(user.id)
        return sendJson(res, 200, { requests })
      }

      const decideMatch = pathname.match(/^\/api\/admin\/access-requests\/([^/]+)\/decision$/)
      if (req.method === 'POST' && decideMatch) {
        if (!isAdmin) return sendJson(res, 403, { code: 'auth/forbidden', message: '需要管理员权限' })
        const body = await readJsonBody(req)
        const decision = body.decision === 'approved' ? 'approved' : body.decision === 'rejected' ? 'rejected' : null
        if (!decision) return sendJson(res, 400, { code: 'request/invalid-decision', message: 'decision 必须为 approved 或 rejected' })
        const out = decideAccessRequest(db, {
          reviewerId: user.id,
          requestId: decodeURIComponent(decideMatch[1]),
          decision,
          durationDays: body.durationDays,
          reviewNote: String(body.reviewNote || ''),
        })
        return sendJson(res, out.ok ? 200 : (out.status || 400), out)
      }

      if (req.method === 'GET' && pathname === '/api/admin/grants') {
        if (!isAdmin) return sendJson(res, 403, { code: 'auth/forbidden', message: '需要管理员权限' })
        const grants = user.role === 'super_admin'
          ? db.prepare(`
              SELECT p.*, k.name AS kb_name, u.display_name AS user_name
              FROM kb_permissions p
              JOIN knowledge_bases k ON k.id = p.kb_id
              JOIN users u ON u.id = p.subject_id
              WHERE p.subject_type = 'user'
              ORDER BY p.created_at DESC
            `).all()
          : db.prepare(`
              SELECT p.*, k.name AS kb_name, u.display_name AS user_name
              FROM kb_permissions p
              JOIN knowledge_bases k ON k.id = p.kb_id
              JOIN users u ON u.id = p.subject_id
              WHERE p.subject_type = 'user' AND k.owner_user_id = ?
              ORDER BY p.created_at DESC
            `).all(user.id)
        return sendJson(res, 200, { grants })
      }

      const revokeMatch = pathname.match(/^\/api\/admin\/grants\/([^/]+)\/revoke$/)
      if (req.method === 'POST' && revokeMatch) {
        if (!isAdmin) return sendJson(res, 403, { code: 'auth/forbidden', message: '需要管理员权限' })
        const out = revokeGrant(db, { actorId: user.id, grantId: decodeURIComponent(revokeMatch[1]) })
        return sendJson(res, out.ok ? 200 : (out.status || 400), out)
      }

      // Admin: List documents of a KB
      const listDocsMatch = pathname.match(/^\/api\/admin\/kbs\/([^/]+)\/documents$/)
      if (req.method === 'GET' && listDocsMatch) {
        if (!isAdmin) return sendJson(res, 403, { code: 'auth/forbidden', message: '需要管理员权限' })
        const kbId = decodeURIComponent(listDocsMatch[1])
        const kb = db.prepare('SELECT id, owner_user_id FROM knowledge_bases WHERE id = ?').get(kbId)
        if (!kb) return sendJson(res, 404, { code: 'kb/not-found', message: '知识库不存在' })
        if (user.role !== 'super_admin' && kb.owner_user_id !== user.id) {
          return sendJson(res, 403, { code: 'auth/forbidden', message: '无权查看该知识库文档' })
        }
        const documents = db.prepare(`
          SELECT d.id, d.kb_id, d.title, d.file_type, d.version, d.status, d.effective_date, d.created_at,
            (SELECT COUNT(*) FROM kb_chunks c WHERE c.doc_id = d.id) AS chunk_count
          FROM kb_documents d
          WHERE d.kb_id = ? AND d.status != 'deleted'
          ORDER BY d.created_at DESC
        `).all(kbId)
        return sendJson(res, 200, { documents })
      }

      // Admin: Upload document (plaintext or base64 .docx/.pptx/.xlsx/.pdf/.md/.txt)
      const uploadMatch = pathname.match(/^\/api\/admin\/kbs\/([^/]+)\/documents$/)
      if (req.method === 'POST' && uploadMatch) {
        if (!isAdmin) return sendJson(res, 403, { code: 'auth/forbidden', message: '需要管理员权限' })
        const kbId = decodeURIComponent(uploadMatch[1])
        const kb = db.prepare('SELECT id, owner_user_id FROM knowledge_bases WHERE id = ?').get(kbId)
        if (!kb) return sendJson(res, 404, { code: 'kb/not-found', message: '知识库不存在' })
        if (user.role !== 'super_admin' && kb.owner_user_id !== user.id) {
          return sendJson(res, 403, { code: 'auth/forbidden', message: '无权维护该知识库文档' })
        }
        const body = await readJsonBody(req)
        let title = String(body.title || '').trim()
        let content = String(body.content || '').trim()
        let fileType = 'md'
        if (body.fileBase64 && body.fileName) {
          const parsed = parseUploadedDocument(String(body.fileName), Buffer.from(String(body.fileBase64), 'base64'))
          fileType = parsed.fileType
          content = parsed.content
          if (!title) title = path.basename(String(body.fileName), path.extname(String(body.fileName)))
        }
        const effectiveDate = String(body.effectiveDate || new Date().toISOString().slice(0, 10))
        if (!title || !content) return sendJson(res, 400, { code: 'doc/invalid', message: '文档标题和解析后正文不能为空' })

        const docId = `doc-${crypto.randomUUID().slice(0, 8)}`
        const conflicts = detectDocumentConflicts(kbId, docId, title, content)
        db.prepare(`
          INSERT INTO kb_documents (id, kb_id, title, file_type, version, status, effective_date, content, uploaded_by)
          VALUES (?, ?, ?, ?, 1, 'active', ?, ?, ?)
        `).run(docId, kbId, title, fileType, effectiveDate, content, user.id)
        const chunkCount = await retrieval.indexDocument({ docId, kbId, version: 1, content })
        createKbSnapshot(kbId, user.id, `新增文档：${title}`, { force: true })
        writeAudit(db, { actorId: user.id, action: 'document.publish', targetType: 'document', targetId: docId, result: 'ok', meta: { kbId, fileType, chunkCount, conflictCount: conflicts.length } })
        return sendJson(res, 200, { ok: true, docId, fileType, chunkCount, conflicts })
      }

      // Admin: Update an existing document to version + 1 and snapshot the KB
      const docUpdateMatch = pathname.match(/^\/api\/admin\/documents\/([^/]+)$/)
      if (req.method === 'PUT' && docUpdateMatch) {
        if (!isAdmin) return sendJson(res, 403, { code: 'auth/forbidden', message: '需要管理员权限' })
        const docId = decodeURIComponent(docUpdateMatch[1])
        const existing = db.prepare('SELECT * FROM kb_documents WHERE id = ?').get(docId)
        if (!existing) return sendJson(res, 404, { code: 'doc/not-found', message: '文档不存在' })
        const kb = db.prepare('SELECT id, owner_user_id FROM knowledge_bases WHERE id = ?').get(existing.kb_id)
        if (!kb || (user.role !== 'super_admin' && kb.owner_user_id !== user.id)) {
          return sendJson(res, 403, { code: 'auth/forbidden', message: '无权更新该文档' })
        }
        const body = await readJsonBody(req)
        const title = String(body.title || existing.title).trim()
        let content = String(body.content || '').trim()
        let fileType = existing.file_type
        if (body.fileBase64 && body.fileName) {
          const parsed = parseUploadedDocument(String(body.fileName), Buffer.from(String(body.fileBase64), 'base64'))
          fileType = parsed.fileType
          content = parsed.content
        }
        if (!content) return sendJson(res, 400, { code: 'doc/invalid', message: '更新后的文档正文不能为空' })
        const nextVersion = Number(existing.version || 1) + 1
        const effectiveDate = String(body.effectiveDate || new Date().toISOString().slice(0, 10))
        db.prepare(`
          UPDATE kb_documents SET title = ?, file_type = ?, version = ?, status = 'active', effective_date = ?, content = ?
          WHERE id = ?
        `).run(title, fileType, nextVersion, effectiveDate, content, docId)
        const chunkCount = await retrieval.indexDocument({ docId, kbId: existing.kb_id, version: nextVersion, content })
        createKbSnapshot(existing.kb_id, user.id, `更新文档：${title} (v${nextVersion})`)
        writeAudit(db, { actorId: user.id, action: 'document.update', targetType: 'document', targetId: docId, result: 'ok', meta: { kbId: existing.kb_id, version: nextVersion, chunkCount } })
        return sendJson(res, 200, { ok: true, version: nextVersion, chunkCount })
      }

      // Admin: Update document status (active / deprecated / deleted)
      const docStatusMatch = pathname.match(/^\/api\/admin\/documents\/([^/]+)\/status$/)
      if (req.method === 'PATCH' && docStatusMatch) {
        if (!isAdmin) return sendJson(res, 403, { code: 'auth/forbidden', message: '需要管理员权限' })
        const docId = decodeURIComponent(docStatusMatch[1])
        const body = await readJsonBody(req)
        const nextStatus = body.status
        if (!['active', 'deprecated', 'deleted'].includes(nextStatus)) {
          return sendJson(res, 400, { code: 'doc/invalid-status', message: '状态必须是 active / deprecated / deleted' })
        }
        db.prepare('UPDATE kb_documents SET status = ? WHERE id = ?').run(nextStatus, docId)
        const docRow = db.prepare('SELECT kb_id, title FROM kb_documents WHERE id = ?').get(docId)
        if (docRow) createKbSnapshot(docRow.kb_id, user.id, `文档状态变更：${docRow.title} → ${nextStatus}`)
        writeAudit(db, { actorId: user.id, action: 'document.status', targetType: 'document', targetId: docId, result: nextStatus })
        return sendJson(res, 200, { ok: true })
      }

      // Super admin: transfer department or disable user
      const transferMatch = pathname.match(/^\/api\/admin\/users\/([^/]+)\/departments$/)
      if (req.method === 'POST' && transferMatch) {
        if (user.role !== 'super_admin') return sendJson(res, 403, { code: 'auth/forbidden', message: '需要超级管理员权限' })
        const body = await readJsonBody(req)
        const departmentIds = Array.isArray(body.departmentIds) ? body.departmentIds.map(String) : []
        transferUserDepartments(db, { actorId: user.id, userId: decodeURIComponent(transferMatch[1]), departmentIds })
        return sendJson(res, 200, { ok: true })
      }

      const userStatusMatch = pathname.match(/^\/api\/admin\/users\/([^/]+)\/status$/)
      if (req.method === 'POST' && userStatusMatch) {
        if (user.role !== 'super_admin') return sendJson(res, 403, { code: 'auth/forbidden', message: '需要超级管理员权限' })
        const body = await readJsonBody(req)
        const status = body.status === 'disabled' ? 'disabled' : 'active'
        setUserStatus(db, { actorId: user.id, userId: decodeURIComponent(userStatusMatch[1]), status })
        return sendJson(res, 200, { ok: true })
      }

      // Admin: delete document
      const docDeleteMatch = pathname.match(/^\/api\/admin\/documents\/([^/]+)$/)
      if (req.method === 'DELETE' && docDeleteMatch) {
        if (!isAdmin) return sendJson(res, 403, { code: 'auth/forbidden', message: '需要管理员权限' })
        const docId = decodeURIComponent(docDeleteMatch[1])
        const docRow = db.prepare('SELECT kb_id, title FROM kb_documents WHERE id = ?').get(docId)
        db.prepare(`UPDATE kb_documents SET status = 'deleted' WHERE id = ?`).run(docId)
        db.prepare('DELETE FROM kb_chunks WHERE doc_id = ?').run(docId)
        if (docRow) createKbSnapshot(docRow.kb_id, user.id, `删除文档：${docRow.title}`)
        writeAudit(db, { actorId: user.id, action: 'document.delete', targetType: 'document', targetId: docId, result: 'deleted' })
        return sendJson(res, 200, { ok: true })
      }

      // Admin: list all KBs with their department & user permission bindings
      if (req.method === 'GET' && pathname === '/api/admin/kbs') {
        if (!isAdmin) return sendJson(res, 403, { code: 'auth/forbidden', message: '需要管理员权限' })
        const kbs = user.role === 'super_admin'
          ? db.prepare(`
              SELECT k.*, u.display_name AS owner_name,
                (SELECT COUNT(*) FROM kb_documents d WHERE d.kb_id = k.id AND d.status = 'active') AS doc_count
              FROM knowledge_bases k JOIN users u ON u.id = k.owner_user_id
              ORDER BY k.created_at ASC, k.id ASC
            `).all()
          : db.prepare(`
              SELECT k.*, u.display_name AS owner_name,
                (SELECT COUNT(*) FROM kb_documents d WHERE d.kb_id = k.id AND d.status = 'active') AS doc_count
              FROM knowledge_bases k JOIN users u ON u.id = k.owner_user_id
              WHERE k.owner_user_id = ?
              ORDER BY k.created_at ASC, k.id ASC
            `).all(user.id)

        const enriched = kbs.map(kb => {
          const deptAllow = db.prepare(`
            SELECT subject_id FROM kb_permissions
            WHERE kb_id = ? AND subject_type = 'department' AND effect = 'allow' AND status = 'active'
          `).all(kb.id).map(r => r.subject_id)
          const userAllow = db.prepare(`
            SELECT subject_id FROM kb_permissions
            WHERE kb_id = ? AND subject_type = 'user' AND effect = 'allow' AND status = 'active' AND source_request_id IS NULL
          `).all(kb.id).map(r => r.subject_id)
          const userDeny = db.prepare(`
            SELECT subject_id FROM kb_permissions
            WHERE kb_id = ? AND subject_type = 'user' AND effect = 'deny' AND status = 'active'
          `).all(kb.id).map(r => r.subject_id)
          return { ...kb, deptAllow, userAllow, userDeny }
        })
        return sendJson(res, 200, { kbs: enriched })
      }

      // Super admin: create knowledge base
      if (req.method === 'POST' && pathname === '/api/admin/kbs') {
        if (user.role !== 'super_admin') return sendJson(res, 403, { code: 'auth/forbidden', message: '需要超级管理员权限' })
        const body = await readJsonBody(req)
        const name = String(body.name || '').trim()
        const description = String(body.description || '').trim()
        const visibility = ['public', 'discoverable', 'hidden'].includes(body.visibility) ? body.visibility : 'discoverable'
        const ownerUserId = String(body.ownerUserId || user.id)
        const deptAllow = Array.isArray(body.deptAllow) ? body.deptAllow.map(String) : []
        if (!name) return sendJson(res, 400, { code: 'kb/invalid', message: '知识库名称不能为空' })
        const kbId = `kb-${crypto.randomUUID().slice(0, 8)}`
        db.exec('BEGIN')
        try {
          db.prepare(`
            INSERT INTO knowledge_bases (id, name, description, visibility, owner_user_id, status)
            VALUES (?, ?, ?, ?, ?, 'active')
          `).run(kbId, name, description, visibility, ownerUserId)
          const insPerm = db.prepare(`
            INSERT INTO kb_permissions (id, kb_id, subject_type, subject_id, effect, action, status, created_by)
            VALUES (?, ?, 'department', ?, 'allow', 'read', 'active', ?)
          `)
          for (const dId of deptAllow) {
            insPerm.run(`perm-${crypto.randomUUID().slice(0, 8)}`, kbId, dId, user.id)
          }
          writeAudit(db, { actorId: user.id, action: 'kb.create', targetType: 'knowledge_base', targetId: kbId, result: 'ok', meta: { name, visibility, deptAllow } })
          db.exec('COMMIT')
        } catch (err) {
          db.exec('ROLLBACK')
          throw err
        }
        return sendJson(res, 200, { ok: true, kbId })
      }

      // Admin: update KB metadata
      const kbPatchMatch = pathname.match(/^\/api\/admin\/kbs\/([^/]+)$/)
      if (req.method === 'PATCH' && kbPatchMatch) {
        if (!isAdmin) return sendJson(res, 403, { code: 'auth/forbidden', message: '需要管理员权限' })
        const kbId = decodeURIComponent(kbPatchMatch[1])
        const kb = db.prepare('SELECT * FROM knowledge_bases WHERE id = ?').get(kbId)
        if (!kb) return sendJson(res, 404, { code: 'kb/not-found', message: '知识库不存在' })
        if (user.role !== 'super_admin' && kb.owner_user_id !== user.id) {
          return sendJson(res, 403, { code: 'auth/forbidden', message: '无权修改该知识库' })
        }
        const body = await readJsonBody(req)
        const name = body.name !== undefined ? String(body.name).trim() : kb.name
        const description = body.description !== undefined ? String(body.description).trim() : kb.description
        const visibility = ['public', 'discoverable', 'hidden'].includes(body.visibility) ? body.visibility : kb.visibility
        const ownerUserId = (user.role === 'super_admin' && body.ownerUserId) ? String(body.ownerUserId) : kb.owner_user_id
        const status = ['active', 'disabled'].includes(body.status) ? body.status : kb.status
        db.prepare(`
          UPDATE knowledge_bases SET name = ?, description = ?, visibility = ?, owner_user_id = ?, status = ?
          WHERE id = ?
        `).run(name, description, visibility, ownerUserId, status, kbId)
        writeAudit(db, { actorId: user.id, action: 'kb.update', targetType: 'knowledge_base', targetId: kbId, result: 'ok', meta: { name, visibility, status } })
        return sendJson(res, 200, { ok: true })
      }

      // Super admin: delete knowledge base permanently
      const kbDeleteMatch = pathname.match(/^\/api\/admin\/kbs\/([^/]+)$/)
      if (req.method === 'DELETE' && kbDeleteMatch) {
        if (user.role !== 'super_admin') return sendJson(res, 403, { code: 'auth/forbidden', message: '需要超级管理员权限' })
        const kbId = decodeURIComponent(kbDeleteMatch[1])
        const kb = db.prepare('SELECT id, name FROM knowledge_bases WHERE id = ?').get(kbId)
        if (!kb) return sendJson(res, 404, { code: 'kb/not-found', message: '知识库不存在' })
        db.exec('BEGIN')
        try {
          db.prepare('DELETE FROM kb_chunks WHERE kb_id = ?').run(kbId)
          db.prepare('DELETE FROM kb_documents WHERE kb_id = ?').run(kbId)
          db.prepare('DELETE FROM kb_permissions WHERE kb_id = ?').run(kbId)
          db.prepare('DELETE FROM access_requests WHERE kb_id = ?').run(kbId)
          db.prepare('DELETE FROM knowledge_bases WHERE id = ?').run(kbId)
          writeAudit(db, { actorId: user.id, action: 'kb.delete', targetType: 'knowledge_base', targetId: kbId, result: 'deleted', meta: { name: kb.name } })
          db.exec('COMMIT')
        } catch (err) {
          db.exec('ROLLBACK')
          throw err
        }
        return sendJson(res, 200, { ok: true })
      }

      // Admin: List KB version snapshots (supports search ?q=... and ?limit=...)
      const snapListMatch = pathname.match(/^\/api\/admin\/kbs\/([^/]+)\/snapshots$/)
      if (req.method === 'GET' && snapListMatch) {
        if (!isAdmin) return sendJson(res, 403, { code: 'auth/forbidden', message: '需要管理员权限' })
        const kbId = decodeURIComponent(snapListMatch[1])
        const kb = db.prepare('SELECT id, owner_user_id FROM knowledge_bases WHERE id = ?').get(kbId)
        if (!kb) return sendJson(res, 404, { code: 'kb/not-found', message: '知识库不存在' })
        if (user.role !== 'super_admin' && kb.owner_user_id !== user.id) {
          return sendJson(res, 403, { code: 'auth/forbidden', message: '无权查看该知识库版本' })
        }
        const searchQ = (url.searchParams.get('q') || '').trim().toLowerCase()
        const limit = Math.max(1, Math.min(100, Number(url.searchParams.get('limit')) || 50))
        const allSnaps = db.prepare(`
          SELECT s.id, s.kb_id, s.version_num, s.summary, s.doc_count, s.created_at,
            COALESCE(u.display_name, s.created_by, '系统') AS created_by_name
          FROM kb_snapshots s
          LEFT JOIN users u ON u.id = s.created_by
          WHERE s.kb_id = ?
          ORDER BY s.version_num DESC
        `).all(kbId)
        const filtered = searchQ
          ? allSnaps.filter(s =>
            `v${s.version_num}`.includes(searchQ)
            || String(s.summary || '').toLowerCase().includes(searchQ)
            || String(s.created_by_name || '').toLowerCase().includes(searchQ)
            || String(s.created_at || '').toLowerCase().includes(searchQ),
          )
          : allSnaps
        return sendJson(res, 200, { snapshots: filtered.slice(0, limit), total: allSnaps.length })
      }

      // Admin: Manually publish a named version snapshot (checks SHA-256 content hash unless force:true)
      if (req.method === 'POST' && snapListMatch) {
        if (!isAdmin) return sendJson(res, 403, { code: 'auth/forbidden', message: '需要管理员权限' })
        const kbId = decodeURIComponent(snapListMatch[1])
        const kb = db.prepare('SELECT id, owner_user_id FROM knowledge_bases WHERE id = ?').get(kbId)
        if (!kb) return sendJson(res, 404, { code: 'kb/not-found', message: '知识库不存在' })
        if (user.role !== 'super_admin' && kb.owner_user_id !== user.id) {
          return sendJson(res, 403, { code: 'auth/forbidden', message: '无权发布该知识库版本' })
        }
        const body = await readJsonBody(req)
        const summary = String(body.summary || '').trim() || '管理员手动保存版本快照'
        const force = Boolean(body.force)
        const snap = createKbSnapshot(kbId, user.id, summary, { force })
        if (snap?.unchanged) {
          return sendJson(res, 200, {
            ok: false,
            unchanged: true,
            latestVersion: snap.latestVersion,
            message: `当前知识库与最新版本 v${snap.latestVersion} 内容完全一致，未检测到任何变更`,
          })
        }
        writeAudit(db, { actorId: user.id, action: 'kb.snapshot.create', targetType: 'knowledge_base', targetId: kbId, result: 'ok', meta: { versionNum: snap?.versionNum, summary, force } })
        return sendJson(res, 200, { ok: true, snapshot: snap })
      }

      // Admin: Rollback KB to a previous snapshot and rebuild retrieval index
      const rollbackMatch = pathname.match(/^\/api\/admin\/kbs\/([^/]+)\/rollback$/)
      if (req.method === 'POST' && rollbackMatch) {
        if (!isAdmin) return sendJson(res, 403, { code: 'auth/forbidden', message: '需要管理员权限' })
        const kbId = decodeURIComponent(rollbackMatch[1])
        const kb = db.prepare('SELECT id, owner_user_id FROM knowledge_bases WHERE id = ?').get(kbId)
        if (!kb) return sendJson(res, 404, { code: 'kb/not-found', message: '知识库不存在' })
        if (user.role !== 'super_admin' && kb.owner_user_id !== user.id) {
          return sendJson(res, 403, { code: 'auth/forbidden', message: '无权回滚该知识库' })
        }
        const body = await readJsonBody(req)
        const snapshotId = String(body.snapshotId || '')
        const snapRow = db.prepare('SELECT * FROM kb_snapshots WHERE id = ? AND kb_id = ?').get(snapshotId, kbId)
        if (!snapRow) return sendJson(res, 404, { code: 'snapshot/not-found', message: '目标版本快照不存在' })
        const parsed = JSON.parse(snapRow.snapshot_json)

        db.exec('BEGIN')
        try {
          if (parsed.kb) {
            db.prepare(`
              UPDATE knowledge_bases SET name = ?, description = ?, visibility = ?, status = ?
              WHERE id = ?
            `).run(parsed.kb.name, parsed.kb.description, parsed.kb.visibility, parsed.kb.status, kbId)
          }
          if (Array.isArray(parsed.perms)) {
            db.prepare(`DELETE FROM kb_permissions WHERE kb_id = ? AND source_request_id IS NULL`).run(kbId)
            const insPerm = db.prepare(`
              INSERT INTO kb_permissions (id, kb_id, subject_type, subject_id, effect, action, status, created_by)
              VALUES (?, ?, ?, ?, ?, ?, 'active', ?)
            `)
            for (const p of parsed.perms) {
              insPerm.run(`perm-${crypto.randomUUID().slice(0, 8)}`, kbId, p.subject_type, p.subject_id, p.effect, p.action || 'read', user.id)
            }
          }
          db.prepare('DELETE FROM kb_chunks WHERE kb_id = ?').run(kbId)
          db.prepare('DELETE FROM kb_documents WHERE kb_id = ?').run(kbId)
          const insDoc = db.prepare(`
            INSERT INTO kb_documents (id, kb_id, title, file_type, version, status, effective_date, content, uploaded_by)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
          `)
          for (const d of (parsed.docs || [])) {
            insDoc.run(d.id, kbId, d.title, d.file_type || 'md', d.version || 1, d.status || 'active', d.effective_date || '2026-01-01', d.content || '', d.uploaded_by || user.id)
          }
          db.exec('COMMIT')
        } catch (err) {
          db.exec('ROLLBACK')
          throw err
        }

        for (const d of (parsed.docs || [])) {
          await retrieval.indexDocument({ docId: d.id, kbId, version: d.version || 1, content: d.content || '' })
        }
        const newSnap = createKbSnapshot(kbId, user.id, `回滚至版本 v${snapRow.version_num}`)
        writeAudit(db, { actorId: user.id, action: 'kb.rollback', targetType: 'knowledge_base', targetId: kbId, result: 'ok', meta: { targetVersion: snapRow.version_num, newVersion: newSnap?.versionNum } })
        return sendJson(res, 200, { ok: true, restoredFrom: snapRow.version_num, newVersion: newSnap?.versionNum })
      }

      // Admin: save KB department & direct user permission matrix
      const kbPermMatch = pathname.match(/^\/api\/admin\/kbs\/([^/]+)\/permissions$/)
      if (req.method === 'PUT' && kbPermMatch) {
        if (!isAdmin) return sendJson(res, 403, { code: 'auth/forbidden', message: '需要管理员权限' })
        const kbId = decodeURIComponent(kbPermMatch[1])
        const kb = db.prepare('SELECT id, owner_user_id FROM knowledge_bases WHERE id = ?').get(kbId)
        if (!kb) return sendJson(res, 404, { code: 'kb/not-found', message: '知识库不存在' })
        if (user.role !== 'super_admin' && kb.owner_user_id !== user.id) {
          return sendJson(res, 403, { code: 'auth/forbidden', message: '无权配置该知识库权限' })
        }
        const body = await readJsonBody(req)
        const deptAllow = Array.isArray(body.deptAllow) ? Array.from(new Set(body.deptAllow.map(String))) : []
        const userAllow = Array.isArray(body.userAllow) ? Array.from(new Set(body.userAllow.map(String))) : []
        const userDeny = Array.isArray(body.userDeny) ? Array.from(new Set(body.userDeny.map(String))) : []

        db.exec('BEGIN')
        try {
          // Replace static (non-request-granted) permissions for this KB
          db.prepare(`DELETE FROM kb_permissions WHERE kb_id = ? AND source_request_id IS NULL`).run(kbId)
          const ins = db.prepare(`
            INSERT INTO kb_permissions (id, kb_id, subject_type, subject_id, effect, action, status, created_by)
            VALUES (?, ?, ?, ?, ?, 'read', 'active', ?)
          `)
          for (const dId of deptAllow) ins.run(`perm-${crypto.randomUUID().slice(0, 8)}`, kbId, 'department', dId, 'allow', user.id)
          for (const uId of userAllow) ins.run(`perm-${crypto.randomUUID().slice(0, 8)}`, kbId, 'user', uId, 'allow', user.id)
          for (const uId of userDeny) ins.run(`perm-${crypto.randomUUID().slice(0, 8)}`, kbId, 'user', uId, 'deny', user.id)
          writeAudit(db, { actorId: user.id, action: 'kb.permissions.update', targetType: 'knowledge_base', targetId: kbId, result: 'ok', meta: { deptAllow, userAllow, userDeny } })
          db.exec('COMMIT')
        } catch (err) {
          db.exec('ROLLBACK')
          throw err
        }
        createKbSnapshot(kbId, user.id, '更新知识库访问权限')
        return sendJson(res, 200, { ok: true })
      }

      // Super admin: departments CRUD
      if (req.method === 'GET' && pathname === '/api/admin/departments') {
        if (!isAdmin) return sendJson(res, 403, { code: 'auth/forbidden', message: '需要管理员权限' })
        const departments = db.prepare(`
          SELECT d.*, (SELECT COUNT(*) FROM user_departments ud WHERE ud.department_id = d.id) AS member_count
          FROM departments d ORDER BY d.created_at ASC, d.name ASC
        `).all()
        return sendJson(res, 200, { departments })
      }

      if (req.method === 'POST' && pathname === '/api/admin/departments') {
        if (user.role !== 'super_admin') return sendJson(res, 403, { code: 'auth/forbidden', message: '需要超级管理员权限' })
        const body = await readJsonBody(req)
        const name = String(body.name || '').trim()
        if (!name) return sendJson(res, 400, { code: 'dept/invalid', message: '部门名称不能为空' })
        const id = `dept-${crypto.randomUUID().slice(0, 8)}`
        db.prepare(`INSERT INTO departments (id, name, status) VALUES (?, ?, 'active')`).run(id, name)
        writeAudit(db, { actorId: user.id, action: 'department.create', targetType: 'department', targetId: id, result: 'ok', meta: { name } })
        return sendJson(res, 200, { ok: true, id, name })
      }

      const deptPatchMatch = pathname.match(/^\/api\/admin\/departments\/([^/]+)$/)
      if (req.method === 'PATCH' && deptPatchMatch) {
        if (user.role !== 'super_admin') return sendJson(res, 403, { code: 'auth/forbidden', message: '需要超级管理员权限' })
        const deptId = decodeURIComponent(deptPatchMatch[1])
        const dept = db.prepare('SELECT * FROM departments WHERE id = ?').get(deptId)
        if (!dept) return sendJson(res, 404, { code: 'dept/not-found', message: '部门不存在' })
        const body = await readJsonBody(req)
        const name = body.name !== undefined ? String(body.name).trim() : dept.name
        const status = ['active', 'disabled'].includes(body.status) ? body.status : dept.status
        db.prepare('UPDATE departments SET name = ?, status = ? WHERE id = ?').run(name, status, deptId)
        writeAudit(db, { actorId: user.id, action: 'department.update', targetType: 'department', targetId: deptId, result: 'ok', meta: { name, status } })
        return sendJson(res, 200, { ok: true })
      }

      const deptDeleteMatch = pathname.match(/^\/api\/admin\/departments\/([^/]+)$/)
      if (req.method === 'DELETE' && deptDeleteMatch) {
        if (user.role !== 'super_admin') return sendJson(res, 403, { code: 'auth/forbidden', message: '需要超级管理员权限' })
        const deptId = decodeURIComponent(deptDeleteMatch[1])
        const dept = db.prepare('SELECT id, name FROM departments WHERE id = ?').get(deptId)
        if (!dept) return sendJson(res, 404, { code: 'dept/not-found', message: '部门不存在' })
        db.exec('BEGIN')
        try {
          db.prepare(`DELETE FROM kb_permissions WHERE subject_type = 'department' AND subject_id = ?`).run(deptId)
          db.prepare('DELETE FROM user_departments WHERE department_id = ?').run(deptId)
          db.prepare('DELETE FROM departments WHERE id = ?').run(deptId)
          writeAudit(db, { actorId: user.id, action: 'department.delete', targetType: 'department', targetId: deptId, result: 'deleted', meta: { name: dept.name } })
          db.exec('COMMIT')
        } catch (err) {
          db.exec('ROLLBACK')
          throw err
        }
        return sendJson(res, 200, { ok: true })
      }

      // Super admin: list users & departments
      if (req.method === 'GET' && pathname === '/api/admin/users') {
        if (!isAdmin) return sendJson(res, 403, { code: 'auth/forbidden', message: '需要管理员权限' })
        const users = db.prepare('SELECT id, username, display_name, role, status, created_at FROM users ORDER BY id ASC').all()
        const enriched = users.map(u => ({
          ...u,
          departments: db.prepare(`
            SELECT d.id, d.name FROM user_departments ud JOIN departments d ON d.id = ud.department_id
            WHERE ud.user_id = ?
          `).all(u.id),
        }))
        const departments = db.prepare(`SELECT id, name, status FROM departments WHERE status = 'active' ORDER BY name ASC`).all()
        return sendJson(res, 200, { users: enriched, departments })
      }

      // Super admin: update user role / displayName / password
      const userPatchMatch = pathname.match(/^\/api\/admin\/users\/([^/]+)$/)
      if (req.method === 'PATCH' && userPatchMatch) {
        if (user.role !== 'super_admin') return sendJson(res, 403, { code: 'auth/forbidden', message: '需要超级管理员权限' })
        const targetId = decodeURIComponent(userPatchMatch[1])
        const target = db.prepare('SELECT * FROM users WHERE id = ?').get(targetId)
        if (!target) return sendJson(res, 404, { code: 'user/not-found', message: '员工不存在' })
        const body = await readJsonBody(req)
        const displayName = body.displayName !== undefined ? String(body.displayName).trim() : target.display_name
        const role = ['member', 'kb_admin', 'super_admin'].includes(body.role) ? body.role : target.role
        if (body.password && String(body.password).trim().length >= 4) {
          db.prepare('UPDATE users SET display_name = ?, role = ?, password_hash = ?, token_version = token_version + 1 WHERE id = ?')
            .run(displayName, role, hashPassword(String(body.password)), targetId)
        } else {
          db.prepare('UPDATE users SET display_name = ?, role = ? WHERE id = ?').run(displayName, role, targetId)
        }
        writeAudit(db, { actorId: user.id, action: 'user.update', targetType: 'user', targetId, result: 'ok', meta: { displayName, role } })
        return sendJson(res, 200, { ok: true })
      }

      const userDeleteMatch = pathname.match(/^\/api\/admin\/users\/([^/]+)$/)
      if (req.method === 'DELETE' && userDeleteMatch) {
        if (user.role !== 'super_admin') return sendJson(res, 403, { code: 'auth/forbidden', message: '需要超级管理员权限' })
        const targetId = decodeURIComponent(userDeleteMatch[1])
        if (targetId === user.id) return sendJson(res, 400, { code: 'user/self-delete-forbidden', message: '不能删除当前登录的管理员账号' })
        const target = db.prepare('SELECT id, username FROM users WHERE id = ?').get(targetId)
        if (!target) return sendJson(res, 404, { code: 'user/not-found', message: '员工不存在' })
        db.exec('BEGIN')
        try {
          // Reassign owned KBs and clear nullable historical references before deleting user
          db.prepare('UPDATE knowledge_bases SET owner_user_id = ? WHERE owner_user_id = ?').run(user.id, targetId)
          db.prepare('UPDATE access_requests SET reviewer_id = NULL WHERE reviewer_id = ?').run(targetId)
          db.prepare('UPDATE kb_documents SET uploaded_by = NULL WHERE uploaded_by = ?').run(targetId)
          db.prepare('UPDATE kb_snapshots SET created_by = NULL WHERE created_by = ?').run(targetId)
          db.prepare('DELETE FROM access_requests WHERE applicant_id = ?').run(targetId)
          db.prepare(`DELETE FROM kb_permissions WHERE subject_type = 'user' AND subject_id = ?`).run(targetId)
          db.prepare('DELETE FROM user_departments WHERE user_id = ?').run(targetId)
          db.prepare('DELETE FROM users WHERE id = ?').run(targetId)
          writeAudit(db, { actorId: user.id, action: 'user.delete', targetType: 'user', targetId, result: 'deleted', meta: { username: target.username } })
          db.exec('COMMIT')
        } catch (err) {
          db.exec('ROLLBACK')
          throw err
        }
        return sendJson(res, 200, { ok: true })
      }

      // Super admin: create user
      if (req.method === 'POST' && pathname === '/api/admin/users') {
        if (user.role !== 'super_admin') return sendJson(res, 403, { code: 'auth/forbidden', message: '需要超级管理员权限' })
        const body = await readJsonBody(req)
        const username = String(body.username || '').trim()
        const password = String(body.password || '123456')
        const displayName = String(body.displayName || username).trim()
        const role = ['member', 'kb_admin', 'super_admin'].includes(body.role) ? body.role : 'member'
        const departmentIds = Array.isArray(body.departmentIds) ? body.departmentIds.map(String) : []
        if (!username) return sendJson(res, 400, { code: 'user/invalid', message: '用户名不能为空' })
        const userId = `user-${crypto.randomUUID().slice(0, 8)}`
        db.prepare(`
          INSERT INTO users (id, username, password_hash, display_name, role, status)
          VALUES (?, ?, ?, ?, ?, 'active')
        `).run(userId, username, hashPassword(password), displayName, role)
        if (departmentIds.length > 0) {
          transferUserDepartments(db, { actorId: user.id, userId, departmentIds })
        }
        return sendJson(res, 200, { ok: true, userId })
      }

      // Authenticated user: latest active system announcement for top banner
      if (req.method === 'GET' && pathname === '/api/announcements/active') {
        const row = db.prepare(`
          SELECT a.id, a.title, a.content, a.level, a.created_at,
                 COALESCE(u.display_name, u.username, '系统管理员') AS author_name
          FROM announcements a
          LEFT JOIN users u ON u.id = a.created_by
          WHERE a.status = 'active'
          ORDER BY a.created_at DESC, a.rowid DESC
          LIMIT 1
        `).get()
        return sendJson(res, 200, {
          announcement: row ? {
            id: row.id,
            title: row.title,
            content: row.content,
            level: row.level,
            authorName: row.author_name,
            createdAt: row.created_at,
          } : null,
        })
      }

      // Super admin: list recent announcements
      if (req.method === 'GET' && pathname === '/api/admin/announcements') {
        if (user.role !== 'super_admin') return sendJson(res, 403, { code: 'auth/forbidden', message: '需要超级管理员权限' })
        const rows = db.prepare(`
          SELECT a.id, a.title, a.content, a.level, a.status, a.created_at,
                 COALESCE(u.display_name, u.username, '系统管理员') AS author_name
          FROM announcements a
          LEFT JOIN users u ON u.id = a.created_by
          ORDER BY a.created_at DESC, a.rowid DESC
          LIMIT 20
        `).all()
        return sendJson(res, 200, {
          announcements: rows.map(r => ({
            id: r.id,
            title: r.title,
            content: r.content,
            level: r.level,
            status: r.status,
            authorName: r.author_name,
            createdAt: r.created_at,
          })),
        })
      }

      // Super admin: publish a new global announcement
      if (req.method === 'POST' && pathname === '/api/admin/announcements') {
        if (user.role !== 'super_admin') return sendJson(res, 403, { code: 'auth/forbidden', message: '需要超级管理员权限' })
        const body = await readJsonBody(req)
        const title = String(body.title || '').trim()
        const content = String(body.content || '').trim()
        const level = ['update', 'info', 'warning'].includes(body.level) ? body.level : 'update'
        if (!title) return sendJson(res, 400, { code: 'announcement/invalid', message: '通知标题不能为空' })
        const id = `ann-${crypto.randomUUID().slice(0, 10)}`
        db.prepare(`
          INSERT INTO announcements (id, title, content, level, status, created_by)
          VALUES (?, ?, ?, ?, 'active', ?)
        `).run(id, title, content, level, user.id)
        writeAudit(db, {
          actorId: user.id,
          action: 'announcement.publish',
          targetType: 'announcement',
          targetId: id,
          result: 'ok',
          meta: { title, level },
        })
        return sendJson(res, 200, { ok: true, id })
      }

      // Super admin: withdraw / archive an announcement
      const delAnnMatch = pathname.match(/^\/api\/admin\/announcements\/([^/]+)$/)
      if (req.method === 'DELETE' && delAnnMatch) {
        if (user.role !== 'super_admin') return sendJson(res, 403, { code: 'auth/forbidden', message: '需要超级管理员权限' })
        const id = decodeURIComponent(delAnnMatch[1])
        db.prepare(`UPDATE announcements SET status = 'archived' WHERE id = ?`).run(id)
        writeAudit(db, {
          actorId: user.id,
          action: 'announcement.withdraw',
          targetType: 'announcement',
          targetId: id,
          result: 'ok',
        })
        return sendJson(res, 200, { ok: true })
      }

      // Super admin: Blue/Green service status (reads localhost proxy control port 18780)
      if (req.method === 'GET' && pathname === '/api/admin/service/status') {
        if (user.role !== 'super_admin') return sendJson(res, 403, { code: 'auth/forbidden', message: '需要超级管理员权限' })
        const controlUrl = process.env.PROXY_CONTROL_URL || 'http://127.0.0.1:18780'
        try {
          const proxyRes = await fetch(`${controlUrl}/status`, { signal: AbortSignal.timeout(3000) })
          if (proxyRes.ok) {
            const st = await proxyRes.json()
            return sendJson(res, 200, {
              blueGreenEnabled: true,
              activeSlot: st.activeSlot || (st.activePort === 18781 ? 'blue' : 'green'),
              activePort: st.activePort,
              inFlightByPort: st.inFlightByPort || {},
              proxyPid: st.pid,
              workerPid: process.pid,
              uptimeSec: Math.round(process.uptime()),
            })
          }
        } catch { /* proxy not running; fall back to standalone mode */ }
        return sendJson(res, 200, {
          blueGreenEnabled: false,
          activeSlot: 'standalone',
          activePort: Number(process.env.HUB_PORT || 8787),
          inFlightByPort: {},
          workerPid: process.pid,
          uptimeSec: Math.round(process.uptime()),
        })
      }

      // Super admin: trigger zero-downtime Blue/Green hot-swap via deploy-bluegreen.sh
      if (req.method === 'POST' && pathname === '/api/admin/service/hotswap') {
        if (user.role !== 'super_admin') return sendJson(res, 403, { code: 'auth/forbidden', message: '需要超级管理员权限' })
        const scriptPath = process.env.BLUEGREEN_DEPLOY_SCRIPT || '/home/bld/beiliande-enterprise-hub/deploy-bluegreen.sh'
        if (!fs.existsSync(scriptPath)) {
          return sendJson(res, 400, { code: 'service/no-script', message: `未找到热切换脚本：${scriptPath}` })
        }
        writeAudit(db, {
          actorId: user.id,
          action: 'service.hotswap',
          targetType: 'enterprise_hub',
          targetId: `pid:${process.pid}`,
          result: 'started',
        })
        const result = await new Promise((resolve) => {
          execFile('bash', [scriptPath], { timeout: 30_000 }, (err, stdout, stderr) => {
            if (err) {
              resolve({ ok: false, message: (stderr || stdout || err.message || '热切换失败').trim() })
            } else {
              resolve({ ok: true, output: (stdout || '').trim() })
            }
          })
        })
        if (!result.ok) {
          return sendJson(res, 500, { code: 'service/hotswap-failed', message: result.message })
        }
        return sendJson(res, 200, { ok: true, output: result.output })
      }

      // Admin: audit logs
      if (req.method === 'GET' && pathname === '/api/admin/audit-logs') {
        if (!isAdmin) return sendJson(res, 403, { code: 'auth/forbidden', message: '需要管理员权限' })
        const logs = db.prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 50').all()
        return sendJson(res, 200, { logs })
      }

      // Enterprise LLM Gateway (`/v1/*`) & Admin LLM Management (`/api/admin/llm/*`)
      if (await handleLlmGatewayRoutes(req, res, pathname, url, user, db, { sendJson, readJsonBody })) {
        return
      }

      // Admin Desktop Installer Upload (`PUT /api/admin/app/upload`)
      if (await handleAdminAppUpdateRoutes(req, res, pathname, url, user, db, dbPath, { sendJson })) {
        return
      }

      return sendJson(res, 404, { code: 'http/not-found', message: 'Not Found' })
    } catch (err) {
      return sendJson(res, 500, { code: 'internal/error', message: err instanceof Error ? err.message : String(err) })
    }
  })

  function beginGracefulDrain(maxWaitMs = 300_000) {
    if (draining) return
    draining = true
    console.log(`[enterprise-hub] SIGTERM received (pid=${process.pid}), draining ${activeRequests} active request(s)...`)
    server.close(() => {
      if (drainCheckTimer) clearInterval(drainCheckTimer)
      console.log(`[enterprise-hub] all connections drained cleanly (pid=${process.pid}), exiting 0.`)
      process.exit(0)
    })
    const deadline = Date.now() + maxWaitMs
    drainCheckTimer = setInterval(() => {
      if (activeRequests <= 0) {
        clearInterval(drainCheckTimer)
        console.log(`[enterprise-hub] active requests reached 0 (pid=${process.pid}), exiting 0.`)
        process.exit(0)
      } else if (Date.now() >= deadline) {
        clearInterval(drainCheckTimer)
        console.warn(`[enterprise-hub] drain timeout with ${activeRequests} request(s) remaining, forcing exit 0.`)
        process.exit(0)
      }
    }, 500)
    drainCheckTimer.unref()
  }

  return { server, db, retrieval, beginGracefulDrain }
}

// CLI entrypoint when run directly: `node services/enterprise-hub/server.mjs`
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isMain) {
  const host = process.env.HUB_HOST || '0.0.0.0'
  const port = Number(process.env.HUB_PORT || 8787)
  const { server, beginGracefulDrain } = await createHubServer()
  process.on('SIGTERM', () => beginGracefulDrain())
  process.on('SIGINT', () => beginGracefulDrain())
  server.listen(port, host, () => {
    console.log(`Beiliande Enterprise Hub listening on http://${host}:${port} (pid=${process.pid})`)
  })
}
