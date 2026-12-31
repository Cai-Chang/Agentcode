/**
 * Zero-downtime Blue/Green HTTP reverse proxy for Enterprise Hub.
 * - Permanently listens on public port `PROXY_PORT` (default 8787)
 * - Streams requests/SSE responses directly to the active backend (`18781` blue or `18782` green)
 * - Existing in-flight SSE/upload streams remain pinned to their original backend during hot-swap
 * - Localhost-only control server (`CONTROL_PORT`, default 18780) supports atomic `/switch` & `/status`
 */

import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'

const PROXY_HOST = process.env.PROXY_HOST || '0.0.0.0'
const PROXY_PORT = Number(process.env.PROXY_PORT || 8787)
const CONTROL_PORT = Number(process.env.CONTROL_PORT || 18780)
const STATE_FILE = process.env.PROXY_STATE_FILE || path.resolve(process.cwd(), 'active-slot.json')
const ALLOWED_PORTS = new Set([18781, 18782])

function readActivePort() {
  try {
    const data = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'))
    if (ALLOWED_PORTS.has(Number(data.activePort))) return Number(data.activePort)
  } catch { /* default to blue 18781 */ }
  return 18781
}

function writeActivePort(port) {
  try {
    fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true })
    fs.writeFileSync(STATE_FILE, JSON.stringify({
      activePort: port,
      slot: port === 18781 ? 'blue' : 'green',
      switchedAt: new Date().toISOString(),
    }, null, 2), 'utf8')
  } catch { /* best-effort state persistence */ }
}

let activePort = readActivePort()
let inFlightByPort = { 18781: 0, 18782: 0 }

const proxyServer = http.createServer((clientReq, clientRes) => {
  const targetPort = activePort
  inFlightByPort[targetPort] = (inFlightByPort[targetPort] || 0) + 1
  let released = false
  const release = () => {
    if (released) return
    released = true
    inFlightByPort[targetPort] = Math.max(0, (inFlightByPort[targetPort] || 1) - 1)
  }
  clientRes.once('finish', release)
  clientRes.once('close', release)
  clientRes.on('error', () => { release() })

  const headers = { ...clientReq.headers }
  headers['x-forwarded-for'] = clientReq.socket.remoteAddress || ''
  headers['x-bluegreen-slot'] = targetPort === 18781 ? 'blue' : 'green'

  const upstreamReq = http.request({
    hostname: '127.0.0.1',
    port: targetPort,
    method: clientReq.method,
    path: clientReq.url,
    headers,
  }, (upstreamRes) => {
    if (!clientRes.headersSent && !clientRes.writableEnded) {
      clientRes.writeHead(upstreamRes.statusCode || 502, upstreamRes.headers)
    }
    upstreamRes.pipe(clientRes)
    upstreamRes.on('error', () => {
      if (!clientRes.writableEnded) try { clientRes.end() } catch { /* ignore */ }
      release()
    })
  })

  upstreamReq.on('error', (err) => {
    release()
    if (!clientRes.headersSent && !clientRes.writableEnded) {
      const body = JSON.stringify({
        code: 'proxy/upstream-unavailable',
        message: `后端实例 (${targetPort}) 暂不可用: ${err.message}`,
      })
      clientRes.writeHead(502, {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Length': Buffer.byteLength(body),
        'Access-Control-Allow-Origin': '*',
      })
      clientRes.end(body)
    } else if (!clientRes.writableEnded) {
      try { clientRes.end() } catch { /* ignore */ }
    }
  })

  clientReq.on('aborted', () => {
    upstreamReq.destroy()
    release()
  })

  clientReq.pipe(upstreamReq)
})

const controlServer = http.createServer(async (req, res) => {
  const send = (status, obj) => {
    const body = JSON.stringify(obj)
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(body) })
    res.end(body)
  }

  if (req.method === 'GET' && req.url === '/status') {
    return send(200, {
      ok: true,
      activePort,
      activeSlot: activePort === 18781 ? 'blue' : 'green',
      inFlightByPort,
      pid: process.pid,
    })
  }

  if (req.method === 'POST' && req.url === '/switch') {
    const chunks = []
    for await (const c of req) chunks.push(c)
    try {
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
      const nextPort = Number(body.targetPort)
      if (!ALLOWED_PORTS.has(nextPort)) {
        return send(400, { ok: false, message: 'targetPort must be 18781 or 18782' })
      }
      const prevPort = activePort
      activePort = nextPort
      writeActivePort(activePort)
      console.log(`[bluegreen-proxy] switched active backend ${prevPort} -> ${activePort} (inFlight=${JSON.stringify(inFlightByPort)})`)
      return send(200, { ok: true, previousPort: prevPort, activePort, inFlightByPort })
    } catch (err) {
      return send(400, { ok: false, message: err instanceof Error ? err.message : String(err) })
    }
  }

  return send(404, { ok: false, message: 'Not Found' })
})

proxyServer.listen(PROXY_PORT, PROXY_HOST, () => {
  console.log(`[bluegreen-proxy] public entrypoint listening on http://${PROXY_HOST}:${PROXY_PORT} -> active backend 127.0.0.1:${activePort}`)
})

controlServer.listen(CONTROL_PORT, '127.0.0.1', () => {
  console.log(`[bluegreen-proxy] localhost control listening on http://127.0.0.1:${CONTROL_PORT}`)
})
