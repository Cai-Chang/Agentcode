/**
 * Intranet desktop installer hosting for Enterprise Hub.
 * - Public GET /api/app/latest            -> latest uploaded version metadata + SHA-256
 * - Public GET /api/app/download/:file    -> streams the hosted installer (.exe)
 * - Super-admin PUT /api/admin/app/upload -> streams raw installer binary to disk and publishes it
 * Zero external dependencies.
 * @module enterprise-hub/app-updates
 */

import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { pipeline } from 'node:stream/promises'
import { writeAudit } from './permissions.mjs'

function updatesDirOf(dbPath) {
  const baseDir = dbPath === ':memory:' ? path.join(process.cwd(), 'tmp-updates') : path.dirname(dbPath)
  return path.join(baseDir, 'updates')
}

function safeFileName(raw) {
  return path.basename(String(raw || '')).replace(/[^a-zA-Z0-9._-]/g, '_')
}

/**
 * Handle public (unauthenticated) desktop update download routes.
 * Returns `true` if handled.
 */
export function handlePublicAppUpdateRoutes(req, res, pathname, dbPath, { sendJson }) {
  const updatesDir = updatesDirOf(dbPath)
  const latestPath = path.join(updatesDir, 'latest.json')

  if (req.method === 'GET' && pathname === '/api/app/latest') {
    if (!fs.existsSync(latestPath)) {
      sendJson(res, 200, { available: false })
      return true
    }
    try {
      const meta = JSON.parse(fs.readFileSync(latestPath, 'utf8'))
      const filePath = path.join(updatesDir, safeFileName(meta.filename))
      if (!meta.version || !fs.existsSync(filePath)) {
        sendJson(res, 200, { available: false })
        return true
      }
      sendJson(res, 200, {
        available: true,
        version: String(meta.version),
        releaseNotes: String(meta.releaseNotes || ''),
        filename: String(meta.filename),
        size: Number(meta.size || fs.statSync(filePath).size),
        sha256: String(meta.sha256 || ''),
        downloadUrl: `/api/app/download/${encodeURIComponent(String(meta.filename))}`,
        publishedAt: String(meta.publishedAt || ''),
      })
    } catch {
      sendJson(res, 200, { available: false })
    }
    return true
  }

  const dlMatch = pathname.match(/^\/api\/app\/download\/([^/]+)$/)
  if (req.method === 'GET' && dlMatch) {
    const filename = safeFileName(decodeURIComponent(dlMatch[1]))
    const filePath = path.join(updatesDir, filename)
    if (!filename || !fs.existsSync(filePath)) {
      sendJson(res, 404, { code: 'update/not-found', message: '安装包不存在' })
      return true
    }
    const stat = fs.statSync(filePath)
    res.writeHead(200, {
      'Content-Type': 'application/octet-stream',
      'Content-Length': stat.size,
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Access-Control-Allow-Origin': '*',
    })
    fs.createReadStream(filePath).pipe(res)
    return true
  }

  return false
}

/**
 * Handle super-admin desktop installer upload route:
 * `PUT /api/admin/app/upload?version=1.5.0&filename=Agentcode-v1.5.0-win-x64-Setup.exe&notes=...`
 * Streams the request body directly to disk while computing SHA-256 (supports 200+ MB files cleanly).
 */
export async function handleAdminAppUpdateRoutes(req, res, pathname, url, user, db, dbPath, { sendJson }) {
  if (req.method !== 'PUT' || pathname !== '/api/admin/app/upload') return false
  if (user.role !== 'super_admin') {
    sendJson(res, 403, { code: 'auth/forbidden', message: '需要系统管理员权限' })
    return true
  }

  const version = String(url.searchParams.get('version') || '').trim().replace(/^v/i, '')
  const rawName = String(url.searchParams.get('filename') || `Agentcode-v${version}-win-x64-Setup.exe`).trim()
  const filename = safeFileName(rawName)
  const releaseNotes = String(url.searchParams.get('notes') || '').trim()
  if (!version || !filename) {
    sendJson(res, 400, { code: 'update/invalid', message: '请提供有效的版本号（如 1.5.0）和安装包文件名' })
    return true
  }

  const updatesDir = updatesDirOf(dbPath)
  fs.mkdirSync(updatesDir, { recursive: true })
  const tempPath = path.join(updatesDir, `.${filename}.uploading-${Date.now()}`)
  const finalPath = path.join(updatesDir, filename)

  const hash = crypto.createHash('sha256')
  let totalBytes = 0
  try {
    const out = fs.createWriteStream(tempPath)
    req.on('data', (chunk) => {
      totalBytes += chunk.length
      hash.update(chunk)
    })
    await pipeline(req, out)
    if (totalBytes < 1024) {
      fs.rmSync(tempPath, { force: true })
      sendJson(res, 400, { code: 'update/empty', message: '上传的安装包内容为空或过小' })
      return true
    }
    fs.renameSync(tempPath, finalPath)
    const sha256 = hash.digest('hex')
    const meta = {
      version,
      filename,
      size: totalBytes,
      sha256,
      releaseNotes,
      publishedAt: new Date().toISOString(),
      uploadedBy: user.username,
    }
    fs.writeFileSync(path.join(updatesDir, 'latest.json'), `${JSON.stringify(meta, null, 2)}\n`, 'utf8')
    writeAudit(db, {
      actorId: user.id,
      action: 'app.update.publish',
      targetType: 'app_release',
      targetId: version,
      result: 'ok',
      meta: { filename, size: totalBytes, sha256 },
    })
    sendJson(res, 200, { ok: true, release: meta })
  } catch (err) {
    fs.rmSync(tempPath, { force: true })
    sendJson(res, 500, { code: 'update/upload-failed', message: err instanceof Error ? err.message : String(err) })
  }
  return true
}
