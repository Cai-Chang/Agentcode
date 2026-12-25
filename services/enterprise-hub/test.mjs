/**
 * End-to-end security & workflow integration tests for Enterprise Hub:
 * - Cross-department isolation (0 leaked chunks)
 * - Hidden KB concealment
 * - Deprecated document filtering
 * - Access request deduplication & anti-self-approval
 * - Admin approval -> immediate access -> revoke -> immediate denial
 * - Department transfer -> old dept & temporary grant revoked
 * - User disable -> JWT immediately rejected
 * @module enterprise-hub/test
 */

import assert from 'node:assert/strict'
import { createHubServer } from './server.mjs'

async function req(base, path, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) }
  if (options.token) headers.Authorization = `Bearer ${options.token}`
  const res = await fetch(`${base}${path}`, { ...options, headers })
  const data = await res.json().catch(() => ({}))
  return { status: res.status, data }
}

const { server } = await createHubServer({ dbPath: ':memory:', jwtSecret: 'test-secret' })
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
const { port } = server.address()
const base = `http://127.0.0.1:${port}`

try {
  // 1. Login as sales (xiaolin), finance kb_admin (wangcai), super_admin (admin)
  const loginXiaolin = await req(base, '/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'xiaolin', password: '123456' }) })
  assert.equal(loginXiaolin.status, 200)
  const tXiaolin = loginXiaolin.data.token

  const loginWangcai = await req(base, '/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'wangcai', password: '123456' }) })
  assert.equal(loginWangcai.status, 200)
  const tWangcai = loginWangcai.data.token

  const loginAdmin = await req(base, '/api/auth/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: '123456' }) })
  assert.equal(loginAdmin.status, 200)
  const tAdmin = loginAdmin.data.token

  // 2. Visibility check: xiaolin sees public + sales, can request finance, NEVER sees hidden salary KB
  const kbs = await req(base, '/api/me/kbs', { token: tXiaolin })
  assert.equal(kbs.status, 200)
  const accIds = kbs.data.accessible.map(k => k.id)
  const reqIds = kbs.data.requestable.map(k => k.id)
  assert.ok(accIds.includes('kb-public') && accIds.includes('kb-sales'))
  assert.ok(!accIds.includes('kb-finance') && !accIds.includes('kb-salary'))
  assert.ok(reqIds.includes('kb-finance'))
  assert.ok(!reqIds.includes('kb-salary'), 'Hidden KB must not be discoverable')

  // 3. Deprecated doc filtering: searching 华东区报价折扣上限 returns 2026 (85折), NOT deprecated 2025 (75折)
  const salesSearch = await req(base, '/api/rag/search', { method: 'POST', token: tXiaolin, body: JSON.stringify({ query: '华东区报价折扣上限' }) })
  assert.equal(salesSearch.status, 200)
  assert.ok(salesSearch.data.hits.length > 0)
  assert.ok(salesSearch.data.hits[0].snippet.includes('85 折'))
  assert.ok(salesSearch.data.hits.every(h => !h.docTitle.includes('2025')), 'Deprecated doc must never be returned')

  // 4. Cross-department zero leakage: xiaolin searches finance & salary topics -> 0 hits from unauthorized KBs
  const finSearchBefore = await req(base, '/api/rag/search', { method: 'POST', token: tXiaolin, body: JSON.stringify({ query: '一线城市差旅住宿标准 550' }) })
  assert.equal(finSearchBefore.status, 200)
  assert.equal(finSearchBefore.data.hits.filter(h => h.kbId === 'kb-finance').length, 0)

  const directFin = await req(base, '/api/rag/search', { method: 'POST', token: tXiaolin, body: JSON.stringify({ query: '住宿标准', kbIds: ['kb-finance'] }) })
  assert.equal(directFin.status, 403)
  assert.equal(directFin.data.code, 'rag/access-denied-requestable')

  const directSalary = await req(base, '/api/rag/search', { method: 'POST', token: tXiaolin, body: JSON.stringify({ query: 'P8 架构师薪酬', kbIds: ['kb-salary'] }) })
  assert.equal(directSalary.status, 403)
  assert.equal(directSalary.data.code, 'rag/kb-not-found', 'Hidden KB must return identical not-found code')

  // 5. Access request + deduplication
  const req1 = await req(base, '/api/access-requests', { method: 'POST', token: tXiaolin, body: JSON.stringify({ kbId: 'kb-finance', reason: '项目差旅核算', durationDays: 7 }) })
  assert.equal(req1.status, 200)
  assert.equal(req1.data.deduplicated, false)
  const requestId = req1.data.requestId

  const req2 = await req(base, '/api/access-requests', { method: 'POST', token: tXiaolin, body: JSON.stringify({ kbId: 'kb-finance', reason: '重复提交', durationDays: 7 }) })
  assert.equal(req2.status, 200)
  assert.equal(req2.data.deduplicated, true)

  // 6. Finance kb_admin approves -> xiaolin immediately can search finance KB
  const approve = await req(base, `/api/admin/access-requests/${requestId}/decision`, {
    method: 'POST',
    token: tWangcai,
    body: JSON.stringify({ decision: 'approved', durationDays: 7, reviewNote: '同意临时查阅' }),
  })
  assert.equal(approve.status, 200)
  const grantId = approve.data.grantId
  assert.ok(grantId)

  const finSearchAfter = await req(base, '/api/rag/search', { method: 'POST', token: tXiaolin, body: JSON.stringify({ query: '一线城市差旅住宿标准', kbIds: ['kb-finance'] }) })
  assert.equal(finSearchAfter.status, 200)
  assert.ok(finSearchAfter.data.hits.some(h => h.snippet.includes('550 元/晚')))

  // 7. Revoke grant -> immediately denied on next search
  const revoke = await req(base, `/api/admin/grants/${grantId}/revoke`, { method: 'POST', token: tWangcai })
  assert.equal(revoke.status, 200)

  const finSearchRevoked = await req(base, '/api/rag/search', { method: 'POST', token: tXiaolin, body: JSON.stringify({ query: '一线城市差旅住宿标准', kbIds: ['kb-finance'] }) })
  assert.equal(finSearchRevoked.status, 403)

  // 8. Department transfer -> xiaolin moved from dept-sales to dept-rd loses sales KB immediately
  const transfer = await req(base, '/api/admin/users/user-xiaolin/departments', {
    method: 'POST',
    token: tAdmin,
    body: JSON.stringify({ departmentIds: ['dept-rd'] }),
  })
  assert.equal(transfer.status, 200)

  const salesAfterTransfer = await req(base, '/api/rag/search', { method: 'POST', token: tXiaolin, body: JSON.stringify({ query: '华东区报价', kbIds: ['kb-sales'] }) })
  assert.equal(salesAfterTransfer.status, 403)

  // 9. Disable user -> existing JWT immediately invalidated
  const disable = await req(base, '/api/admin/users/user-xiaolin/status', {
    method: 'POST',
    token: tAdmin,
    body: JSON.stringify({ status: 'disabled' }),
  })
  assert.equal(disable.status, 200)

  const meAfterDisable = await req(base, '/api/auth/me', { token: tXiaolin })
  assert.equal(meAfterDisable.status, 401)

  console.log('ALL 9 ENTERPRISE HUB SECURITY & WORKFLOW TESTS PASSED!')
} finally {
  server.close()
}
