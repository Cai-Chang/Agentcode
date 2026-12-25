/**
 * Real-time permission evaluation, approval workflows, revocation, department transfer, and audit logging.
 * @module enterprise-hub/permissions
 */

import crypto from 'node:crypto'

/**
 * Write one audit log entry (metadata only, never plaintext secrets or document content).
 * @param {import('node:sqlite').DatabaseSync} db
 * @param {{ actorId: string | null; action: string; targetType: string; targetId: string; result: string; meta?: Record<string, unknown> }} entry
 */
export function writeAudit(db, entry) {
  db.prepare(`
    INSERT INTO audit_logs (actor_id, action, target_type, target_id, result, meta_json)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    entry.actorId ?? null,
    entry.action,
    entry.targetType,
    entry.targetId,
    entry.result,
    JSON.stringify(entry.meta ?? {}),
  )
}

/**
 * Load an active user with their current departments.
 * @param {import('node:sqlite').DatabaseSync} db
 * @param {string} userId
 */
export function getUserProfile(db, userId) {
  const user = db.prepare(`
    SELECT id, username, display_name, role, status, token_version
    FROM users WHERE id = ?
  `).get(userId)
  if (!user) return null
  const departments = db.prepare(`
    SELECT d.id, d.name, ud.is_primary
    FROM user_departments ud
    JOIN departments d ON d.id = ud.department_id
    WHERE ud.user_id = ? AND d.status = 'active'
    ORDER BY ud.is_primary DESC, d.name ASC
  `).all(userId)
  return {
    id: user.id,
    username: user.username,
    displayName: user.display_name,
    role: user.role,
    status: user.status,
    tokenVersion: user.token_version,
    departments,
  }
}

/**
 * Compute all readable knowledge base IDs for an active user right now.
 * Rules: explicit deny > (public U active department allow U unexpired personal allow).
 * @param {import('node:sqlite').DatabaseSync} db
 * @param {string} userId
 * @returns {Set<string>}
 */
export function resolveAllowedKbIds(db, userId) {
  const profile = getUserProfile(db, userId)
  if (!profile || profile.status !== 'active') return new Set()

  const deptIds = profile.departments.map(d => d.id)
  const nowIso = new Date().toISOString()

  const activeKbs = db.prepare(`SELECT id, visibility, owner_user_id FROM knowledge_bases WHERE status = 'active'`).all()
  const activeKbIds = new Set(activeKbs.map(k => k.id))

  const perms = db.prepare(`
    SELECT kb_id, subject_type, subject_id, effect, expires_at
    FROM kb_permissions
    WHERE status = 'active' AND action = 'read'
  `).all()

  const denied = new Set()
  const allowed = new Set()

  for (const kb of activeKbs) {
    if (kb.visibility === 'public' || kb.owner_user_id === userId) {
      allowed.add(kb.id)
    }
  }

  for (const p of perms) {
    if (!activeKbIds.has(p.kb_id)) continue
    if (p.expires_at && p.expires_at <= nowIso) continue
    const matchesUser = p.subject_type === 'user' && p.subject_id === userId
    const matchesDept = p.subject_type === 'department' && deptIds.includes(p.subject_id)
    if (!matchesUser && !matchesDept) continue
    if (p.effect === 'deny') {
      denied.add(p.kb_id)
    } else if (p.effect === 'allow') {
      allowed.add(p.kb_id)
    }
  }

  for (const id of denied) {
    allowed.delete(id)
  }
  return allowed
}

/**
 * Return accessible KBs and discoverable (requestable) KBs for a user.
 * Hidden KBs the user cannot access are completely omitted.
 * @param {import('node:sqlite').DatabaseSync} db
 * @param {string} userId
 */
export function listUserKnowledgeBases(db, userId) {
  const allowed = resolveAllowedKbIds(db, userId)
  const kbs = db.prepare(`
    SELECT k.id, k.name, k.description, k.visibility, k.owner_user_id, u.display_name AS owner_name,
      (SELECT COUNT(*) FROM kb_documents d WHERE d.kb_id = k.id AND d.status = 'active') AS doc_count
    FROM knowledge_bases k
    JOIN users u ON u.id = k.owner_user_id
    WHERE k.status = 'active'
    ORDER BY k.id ASC
  `).all()

  const pendingReqs = db.prepare(`
    SELECT kb_id, id, created_at, duration_days FROM access_requests
    WHERE applicant_id = ? AND status = 'pending'
  `).all(userId)
  const pendingByKb = new Map(pendingReqs.map(r => [r.kb_id, r]))

  const accessible = []
  const requestable = []

  for (const kb of kbs) {
    if (allowed.has(kb.id)) {
      accessible.push({
        id: kb.id,
        name: kb.name,
        description: kb.description,
        visibility: kb.visibility,
        ownerName: kb.owner_name,
        docCount: kb.doc_count,
      })
    } else if (kb.visibility === 'discoverable') {
      const pending = pendingByKb.get(kb.id)
      requestable.push({
        id: kb.id,
        name: kb.name,
        description: kb.description,
        ownerName: kb.owner_name,
        pendingRequestId: pending ? pending.id : null,
      })
    }
    // visibility === 'hidden' and not allowed => completely omitted!
  }

  return { accessible, requestable }
}

/**
 * Submit an access request for a discoverable KB. Deduplicates existing pending requests.
 * @param {import('node:sqlite').DatabaseSync} db
 * @param {{ applicantId: string; kbId: string; reason: string; durationDays?: number }} input
 */
export function createAccessRequest(db, { applicantId, kbId, reason, durationDays = 7 }) {
  const kb = db.prepare(`SELECT id, name, visibility, status FROM knowledge_bases WHERE id = ?`).get(kbId)
  if (!kb || kb.status !== 'active' || kb.visibility === 'hidden') {
    return { ok: false, status: 404, code: 'kb/not-found', message: '目标知识库不存在或不可申请' }
  }
  const allowed = resolveAllowedKbIds(db, applicantId)
  if (allowed.has(kbId)) {
    return { ok: false, status: 400, code: 'kb/already-authorized', message: '你已经拥有该知识库的访问权限' }
  }
  const existing = db.prepare(`
    SELECT id FROM access_requests WHERE kb_id = ? AND applicant_id = ? AND status = 'pending'
  `).get(kbId, applicantId)
  if (existing) {
    return { ok: true, deduplicated: true, requestId: existing.id, message: '已存在待审批申请，请勿重复提交' }
  }
  const safeDays = Math.max(1, Math.min(90, Number(durationDays) || 7))
  const reqId = `req-${crypto.randomUUID().slice(0, 8)}`
  db.prepare(`
    INSERT INTO access_requests (id, kb_id, applicant_id, reason, duration_days, status)
    VALUES (?, ?, ?, ?, ?, 'pending')
  `).run(reqId, kbId, applicantId, reason.trim() || '业务需要临时查阅', safeDays)

  writeAudit(db, {
    actorId: applicantId,
    action: 'access_request.create',
    targetType: 'knowledge_base',
    targetId: kbId,
    result: 'pending',
    meta: { requestId: reqId, durationDays: safeDays },
  })
  return { ok: true, deduplicated: false, requestId: reqId, message: `已提交对「${kb.name}」的 ${safeDays} 天访问申请，等待管理员审批` }
}

/**
 * Approve or reject an access request atomically. Prevents self-approval and double-grant.
 * @param {import('node:sqlite').DatabaseSync} db
 * @param {{ reviewerId: string; requestId: string; decision: 'approved' | 'rejected'; durationDays?: number; reviewNote?: string }} input
 */
export function decideAccessRequest(db, { reviewerId, requestId, decision, durationDays, reviewNote = '' }) {
  const reviewer = getUserProfile(db, reviewerId)
  if (!reviewer || reviewer.status !== 'active') {
    return { ok: false, status: 403, code: 'auth/forbidden', message: '审批人账号无效' }
  }

  const req = db.prepare(`
    SELECT r.*, k.owner_user_id, k.name AS kb_name
    FROM access_requests r
    JOIN knowledge_bases k ON k.id = r.kb_id
    WHERE r.id = ?
  `).get(requestId)
  if (!req) {
    return { ok: false, status: 404, code: 'request/not-found', message: '申请单不存在' }
  }
  if (req.applicant_id === reviewerId) {
    writeAudit(db, { actorId: reviewerId, action: 'access_request.self_approve_blocked', targetType: 'access_request', targetId: requestId, result: 'denied' })
    return { ok: false, status: 403, code: 'request/self-approval-forbidden', message: '禁止审批自己提交的权限申请' }
  }
  if (reviewer.role !== 'super_admin' && req.owner_user_id !== reviewerId) {
    return { ok: false, status: 403, code: 'auth/forbidden', message: '你不是该知识库的管理员，无权审批' }
  }
  if (req.status !== 'pending') {
    return { ok: false, status: 409, code: 'request/already-decided', message: `该申请单已处理（当前状态：${req.status}）` }
  }

  const finalDays = Math.max(1, Math.min(90, Number(durationDays) || req.duration_days || 7))
  const expiresAt = new Date(Date.now() + finalDays * 86400 * 1000).toISOString()
  let grantId = null

  db.exec('BEGIN')
  try {
    const updated = db.prepare(`
      UPDATE access_requests
      SET status = ?, reviewer_id = ?, review_note = ?, duration_days = ?, reviewed_at = datetime('now')
      WHERE id = ? AND status = 'pending'
    `).run(decision, reviewerId, reviewNote, finalDays, requestId)

    if (updated.changes !== 1) {
      db.exec('ROLLBACK')
      return { ok: false, status: 409, code: 'request/already-decided', message: '申请单已被其他管理员处理' }
    }

    if (decision === 'approved') {
      grantId = `grant-${crypto.randomUUID().slice(0, 8)}`
      db.prepare(`
        INSERT INTO kb_permissions (id, kb_id, subject_type, subject_id, effect, action, status, expires_at, source_request_id, created_by)
        VALUES (?, ?, 'user', ?, 'allow', 'read', 'active', ?, ?, ?)
      `).run(grantId, req.kb_id, req.applicant_id, expiresAt, requestId, reviewerId)
    }

    writeAudit(db, {
      actorId: reviewerId,
      action: `access_request.${decision}`,
      targetType: 'access_request',
      targetId: requestId,
      result: decision,
      meta: { kbId: req.kb_id, applicantId: req.applicant_id, grantId, expiresAt: decision === 'approved' ? expiresAt : null },
    })
    db.exec('COMMIT')
  } catch (err) {
    db.exec('ROLLBACK')
    throw err
  }

  return { ok: true, decision, grantId, expiresAt: decision === 'approved' ? expiresAt : null }
}

/**
 * Revoke a granted permission immediately.
 * @param {import('node:sqlite').DatabaseSync} db
 * @param {{ actorId: string; grantId: string }} input
 */
export function revokeGrant(db, { actorId, grantId }) {
  const actor = getUserProfile(db, actorId)
  if (!actor || actor.status !== 'active') {
    return { ok: false, status: 403, code: 'auth/forbidden', message: '操作人账号无效' }
  }
  const grant = db.prepare(`
    SELECT p.*, k.owner_user_id FROM kb_permissions p
    JOIN knowledge_bases k ON k.id = p.kb_id
    WHERE p.id = ?
  `).get(grantId)
  if (!grant) return { ok: false, status: 404, code: 'grant/not-found', message: '授权记录不存在' }
  if (actor.role !== 'super_admin' && grant.owner_user_id !== actorId) {
    return { ok: false, status: 403, code: 'auth/forbidden', message: '无权撤销该知识库的授权' }
  }
  db.prepare(`UPDATE kb_permissions SET status = 'revoked' WHERE id = ?`).run(grantId)
  writeAudit(db, {
    actorId,
    action: 'grant.revoke',
    targetType: 'kb_permission',
    targetId: grantId,
    result: 'revoked',
    meta: { kbId: grant.kb_id, subjectId: grant.subject_id },
  })
  return { ok: true }
}

/**
 * Transfer a user to new departments and automatically suspend prior personal grants for review.
 * @param {import('node:sqlite').DatabaseSync} db
 * @param {{ actorId: string; userId: string; departmentIds: string[] }} input
 */
export function transferUserDepartments(db, { actorId, userId, departmentIds }) {
  db.exec('BEGIN')
  try {
    db.prepare('DELETE FROM user_departments WHERE user_id = ?').run(userId)
    const ins = db.prepare('INSERT INTO user_departments (user_id, department_id, is_primary) VALUES (?, ?, ?)')
    departmentIds.forEach((deptId, idx) => {
      ins.run(userId, deptId, idx === 0 ? 1 : 0)
    })
    // Suspend prior personal temporary grants on transfer so they require re-review
    db.prepare(`
      UPDATE kb_permissions
      SET status = 'suspended'
      WHERE subject_type = 'user' AND subject_id = ? AND status = 'active' AND source_request_id IS NOT NULL
    `).run(userId)
    writeAudit(db, {
      actorId,
      action: 'user.transfer_department',
      targetType: 'user',
      targetId: userId,
      result: 'ok',
      meta: { departmentIds },
    })
    db.exec('COMMIT')
  } catch (err) {
    db.exec('ROLLBACK')
    throw err
  }
  return { ok: true }
}

/**
 * Disable a user account and immediately invalidate all active JWT tokens.
 * @param {import('node:sqlite').DatabaseSync} db
 * @param {{ actorId: string; userId: string; status: 'active' | 'disabled' }} input
 */
export function setUserStatus(db, { actorId, userId, status }) {
  db.prepare(`
    UPDATE users SET status = ?, token_version = token_version + 1 WHERE id = ?
  `).run(status, userId)
  writeAudit(db, {
    actorId,
    action: status === 'disabled' ? 'user.disable' : 'user.enable',
    targetType: 'user',
    targetId: userId,
    result: status,
  })
  return { ok: true }
}
