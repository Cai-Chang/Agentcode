/**
 * Zero-dependency MCP stdio bridge connecting Beiliande Desktop to Enterprise Hub.
 * Exposes enterprise auth, department KB listing, permission-filtered RAG search, and access requests.
 * @module enterprise-hub/mcp-server
 */

import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import readline from 'node:readline'

let currentHubUrl = (process.env.BEILIANDE_HUB_URL || 'http://127.0.0.1:8787').replace(/\/+$/, '')
const SESSION_FILE = process.env.BEILIANDE_HUB_SESSION_FILE
  || path.join(os.homedir(), '.beiliande', 'enterprise-hub-session.json')
const SYNC_PORT = Number(process.env.BEILIANDE_MCP_SYNC_PORT || 18787)

function loadSession() {
  try {
    const raw = fs.readFileSync(SESSION_FILE, 'utf8')
    const parsed = JSON.parse(raw)
    if (typeof parsed.hubUrl === 'string' && parsed.hubUrl) {
      currentHubUrl = parsed.hubUrl.replace(/\/+$/, '')
    }
    return typeof parsed.token === 'string' ? parsed.token : ''
  } catch {
    return ''
  }
}

function loadToken() {
  if (process.env.BEILIANDE_HUB_TOKEN) return process.env.BEILIANDE_HUB_TOKEN
  return loadSession()
}

function saveSession(token, user, hubUrl = currentHubUrl) {
  currentHubUrl = String(hubUrl || currentHubUrl).replace(/\/+$/, '')
  fs.mkdirSync(path.dirname(SESSION_FILE), { recursive: true })
  fs.writeFileSync(SESSION_FILE, JSON.stringify({ hubUrl: currentHubUrl, token, user: user ?? null, updatedAt: new Date().toISOString() }, null, 2), 'utf8')
}

// Localhost-only session sync + OpenAI-compatible LLM gateway bridge so signing in/out
// at Beiliande's bottom-left immediately synchronizes the active enterprise identity
// for both MCP RAG calls and LLM gateway requests (`/v1/*`).
const syncServer = http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  if (req.method === 'OPTIONS') {
    res.writeHead(204)
    res.end()
    return
  }
  if (req.method === 'POST' && req.url === '/session') {
    let raw = ''
    req.on('data', chunk => { raw += chunk })
    req.on('end', () => {
      try {
        const body = JSON.parse(raw || '{}')
        saveSession(String(body.token || ''), body.user ?? null, body.hubUrl || currentHubUrl)
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end('{"ok":true}')
      } catch {
        res.writeHead(400, { 'Content-Type': 'application/json' })
        res.end('{"ok":false}')
      }
    })
    return
  }
  if (req.url && req.url.startsWith('/v1/')) {
    const token = loadToken()
    if (!token) {
      res.writeHead(401, { 'Content-Type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify({ error: { message: '请先登录企业账号后再使用统一模型网关', type: 'authentication_error' } }))
      return
    }
    try {
      const chunks = []
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        for await (const chunk of req) chunks.push(chunk)
      }
      const upstreamRes = await fetch(`${currentHubUrl}${req.url}`, {
        method: req.method,
        headers: {
          'Content-Type': req.headers['content-type'] || 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: chunks.length > 0 ? Buffer.concat(chunks) : undefined,
      })
      res.writeHead(upstreamRes.status, {
        'Content-Type': upstreamRes.headers.get('content-type') || 'application/json; charset=utf-8',
        'Cache-Control': 'no-cache',
      })
      if (upstreamRes.body) {
        const reader = upstreamRes.body.getReader()
        while (true) {
          const { done, value } = await reader.read()
          if (done) break
          res.write(value)
        }
      }
      res.end()
    } catch (err) {
      res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify({ error: { message: `连接企业模型网关失败: ${err instanceof Error ? err.message : String(err)}`, type: 'upstream_error' } }))
    }
    return
  }
  res.writeHead(404)
  res.end()
})
syncServer.on('error', () => { /* Port already bound by another MCP instance; shared SESSION_FILE still works */ })
syncServer.listen(SYNC_PORT, '127.0.0.1')

async function callHub(endpoint, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) }
  const token = options.token ?? loadToken()
  if (token) headers.Authorization = `Bearer ${token}`
  const res = await fetch(`${currentHubUrl}${endpoint}`, {
    ...options,
    headers,
    signal: AbortSignal.timeout(15000),
  })
  const data = await res.json().catch(() => ({}))
  return { ok: res.ok, status: res.status, data }
}

const TOOLS = [
  {
    name: 'kb_login',
    description: '登录或切换倍联德企业知识库账号（用于绑定当前员工的部门与知识库访问权限）。登录成功后凭据会安全保存在本地，后续检索自动按该员工权限过滤。',
    inputSchema: {
      type: 'object',
      properties: {
        username: { type: 'string', description: '企业用户名（如 xiaolin、wangcai、zhangyan、admin）' },
        password: { type: 'string', description: '账号密码' },
      },
      required: ['username', 'password'],
    },
  },
  {
    name: 'kb_whoami',
    description: '查看当前已登录的企业知识库员工身份、所属部门、角色以及 Hub 连接状态。',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'list_knowledge_bases',
    description: '列出当前员工有权查询的企业知识库，以及可以向管理员申请限时访问的其他部门知识库。',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'search_knowledge',
    description: '在当前员工有权访问的企业知识库中执行带权限隔离的 RAG 检索，返回带文档名、版本、章节与原文片段的证据。严禁编造未检索到的制度条款；若用户询问无权访问的其他部门知识库，只需提示用户前往左侧「知识库」面板手动提交权限申请，绝不自动发起申请。',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: '要查询的业务问题或制度关键词' },
        kbIds: {
          type: 'array',
          items: { type: 'string' },
          description: '可选：限定检索的知识库 ID 列表（只能缩小权限范围，不能越权）',
        },
        topK: { type: 'number', description: '返回片段数量，默认 5' },
      },
      required: ['query'],
    },
  },
]

async function handleToolCall(name, args = {}) {
  if (name === 'kb_login') {
    const res = await callHub('/api/auth/login', {
      method: 'POST',
      token: '',
      body: JSON.stringify({ username: args.username, password: args.password }),
    })
    if (!res.ok) {
      return { isError: true, content: [{ type: 'text', text: `登录失败：${res.data.message || res.status}` }] }
    }
    saveSession(res.data.token, res.data.user)
    const depts = (res.data.user.departments || []).map(d => d.name).join('、') || '无部门'
    return {
      content: [{
        type: 'text',
        text: `登录成功！当前员工：${res.data.user.displayName}（部门：${depts}，角色：${res.data.user.role}）。后续知识库检索将严格按该账号权限执行。`,
      }],
    }
  }

  if (name === 'kb_whoami') {
    const res = await callHub('/api/auth/me')
    if (!res.ok) {
      return { content: [{ type: 'text', text: `当前未登录企业知识库（Hub 地址：${currentHubUrl}）。请先在桌面端左下角登录企业账号。` }] }
    }
    const u = res.data.user
    const depts = (u.departments || []).map(d => d.name).join('、') || '无部门'
    return {
      content: [{
        type: 'text',
        text: `已登录企业知识库（${currentHubUrl}）\n- 员工：${u.displayName} (${u.username})\n- 所属部门：${depts}\n- 角色：${u.role}`,
      }],
    }
  }

  if (name === 'list_knowledge_bases') {
    const res = await callHub('/api/me/kbs')
    if (!res.ok) {
      return { isError: true, content: [{ type: 'text', text: `获取知识库列表失败：${res.data.message || '请先调用 kb_login 登录'}` }] }
    }
    return { content: [{ type: 'text', text: JSON.stringify(res.data, null, 2) }] }
  }

  if (name === 'search_knowledge') {
    const res = await callHub('/api/rag/search', {
      method: 'POST',
      body: JSON.stringify({ query: args.query, kbIds: args.kbIds, topK: args.topK ?? 5 }),
    })
    if (!res.ok) {
      return { isError: true, content: [{ type: 'text', text: JSON.stringify(res.data, null, 2) }] }
    }
    return { content: [{ type: 'text', text: JSON.stringify(res.data, null, 2) }] }
  }

  return { isError: true, content: [{ type: 'text', text: `未知工具：${name}` }] }
}

function sendRpc(obj) {
  process.stdout.write(`${JSON.stringify(obj)}\n`)
}

let rpcQueue = Promise.resolve()
const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity })
rl.on('line', (line) => {
  rpcQueue = rpcQueue.then(async () => {
    const trimmed = line.trim()
    if (!trimmed) return
    let msg
    try {
      msg = JSON.parse(trimmed)
    } catch {
      return
    }
    const { id, method, params } = msg
    try {
      if (method === 'initialize') {
        sendRpc({
          jsonrpc: '2.0',
          id,
          result: {
            protocolVersion: params?.protocolVersion || '2024-11-05',
            capabilities: { tools: {} },
            serverInfo: { name: 'beiliande-enterprise-rag', version: '1.0.0' },
          },
        })
        return
      }
      if (method === 'notifications/initialized' || id === undefined) {
        return
      }
      if (method === 'ping') {
        sendRpc({ jsonrpc: '2.0', id, result: {} })
        return
      }
      if (method === 'tools/list') {
        sendRpc({ jsonrpc: '2.0', id, result: { tools: TOOLS } })
        return
      }
      if (method === 'tools/call') {
        const result = await handleToolCall(params?.name, params?.arguments)
        sendRpc({ jsonrpc: '2.0', id, result })
        return
      }
      sendRpc({ jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } })
    } catch (err) {
      if (id !== undefined) {
        sendRpc({ jsonrpc: '2.0', id, error: { code: -32000, message: err instanceof Error ? err.message : String(err) } })
      }
    }
  })
})
