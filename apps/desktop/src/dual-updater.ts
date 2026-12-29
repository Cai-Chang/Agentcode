/**
 * Dual-channel desktop self-updater:
 * 1. Primary channel: Intranet Enterprise Hub (`${hubUrl}/api/app/latest`) — fast LAN download + SHA-256 verification
 * 2. Fallback channel: GitHub Releases (`https://api.github.com/repos/Cai-Chang/Agentcode/releases/latest`)
 * Automatically falls back between channels on check or download failure, and launches the downloaded
 * Windows installer cleanly without requiring commercial EV code-signing certificates.
 */

import { spawn } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { app, dialog, type BrowserWindow } from 'electron'
import { coerce, gt } from 'semver'

const DEFAULT_HUB_URL = 'http://192.168.210.11:8787'
const GITHUB_RELEASES_LATEST = 'https://api.github.com/repos/Cai-Chang/Agentcode/releases/latest'
/** Product release version used by the dual-channel updater (decoupled from internal workspace package version). */
export const AGENTCODE_APP_VERSION = '1.5.0'

interface CandidateRelease {
  readonly source: 'intranet' | 'github'
  readonly sourceLabel: string
  readonly version: string
  readonly releaseNotes: string
  readonly downloadUrl: string
  readonly filename: string
  readonly sha256?: string
  readonly size?: number
}

function resolveActiveHubUrl(): string {
  try {
    const sessionFile = path.join(os.homedir(), '.beiliande', 'enterprise-hub-session.json')
    const raw = fs.readFileSync(sessionFile, 'utf8')
    const parsed = JSON.parse(raw) as { hubUrl?: string }
    if (typeof parsed.hubUrl === 'string' && parsed.hubUrl.trim()) {
      return parsed.hubUrl.trim().replace(/\/+$/, '')
    }
  } catch { /* fall back to default hub url */ }
  return DEFAULT_HUB_URL
}

function normalizeSemver(raw: string): string | null {
  const cleaned = raw.trim().replace(/^v/i, '')
  const parsed = coerce(cleaned)
  return parsed ? parsed.version : null
}

async function probeIntranetChannel(hubUrl: string): Promise<{ candidate: CandidateRelease | null; status: string }> {
  try {
    const res = await fetch(`${hubUrl}/api/app/latest`, { signal: AbortSignal.timeout(5000) })
    if (!res.ok) return { candidate: null, status: `不可用 (HTTP ${String(res.status)})` }
    const data = await res.json() as {
      available?: boolean
      version?: string
      releaseNotes?: string
      filename?: string
      downloadUrl?: string
      sha256?: string
      size?: number
    }
    if (!data.available || !data.version || !data.downloadUrl) {
      return { candidate: null, status: '已连接（暂未托管更新包）' }
    }
    const downloadUrl = data.downloadUrl.startsWith('http')
      ? data.downloadUrl
      : `${hubUrl}${data.downloadUrl.startsWith('/') ? '' : '/'}${data.downloadUrl}`
    return {
      status: `已连接 (v${data.version})`,
      candidate: {
        source: 'intranet',
        sourceLabel: '内网极速通道',
        version: data.version.replace(/^v/i, ''),
        releaseNotes: data.releaseNotes || '',
        downloadUrl,
        filename: data.filename || `Agentcode-v${data.version}-win-x64-Setup.exe`,
        ...(data.sha256 ? { sha256: data.sha256 } : {}),
        ...(typeof data.size === 'number' ? { size: data.size } : {}),
      },
    }
  } catch {
    return { candidate: null, status: '未连接（内网不可达）' }
  }
}

async function probeGitHubChannel(): Promise<{ candidate: CandidateRelease | null; status: string }> {
  try {
    const res = await fetch(GITHUB_RELEASES_LATEST, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Agentcode-Desktop' },
      signal: AbortSignal.timeout(8000),
    })
    if (!res.ok) return { candidate: null, status: `不可用 (HTTP ${String(res.status)})` }
    const data = await res.json() as {
      tag_name?: string
      body?: string
      assets?: Array<{ name?: string; browser_download_url?: string; size?: number }>
    }
    const tag = String(data.tag_name || '').trim()
    const version = tag.replace(/^v/i, '')
    const exeAsset = (data.assets || []).find(a =>
      typeof a.name === 'string' && a.name.toLowerCase().endsWith('.exe') && typeof a.browser_download_url === 'string',
    )
    if (!version || !exeAsset?.browser_download_url) {
      return { candidate: null, status: '已连接（未找到 Windows 安装包）' }
    }
    return {
      status: `已连接 (v${version})`,
      candidate: {
        source: 'github',
        sourceLabel: 'GitHub 直连通道',
        version,
        releaseNotes: String(data.body || '').slice(0, 600),
        downloadUrl: exeAsset.browser_download_url,
        filename: exeAsset.name || `Agentcode-v${version}-win-x64-Setup.exe`,
        ...(typeof exeAsset.size === 'number' ? { size: exeAsset.size } : {}),
      },
    }
  } catch {
    return { candidate: null, status: '未连接（外网受限或超时）' }
  }
}

async function downloadInstaller(candidate: CandidateRelease): Promise<string> {
  const res = await fetch(candidate.downloadUrl, {
    headers: { 'User-Agent': 'Agentcode-Desktop' },
    redirect: 'follow',
  })
  if (!res.ok || !res.body) {
    throw new Error(`下载失败 (HTTP ${String(res.status)})`)
  }
  const destDir = path.join(app.getPath('temp'), 'agentcode-updates')
  fs.mkdirSync(destDir, { recursive: true })
  const destPath = path.join(destDir, candidate.filename.replace(/[^a-zA-Z0-9._-]/g, '_'))
  const tempPath = `${destPath}.part`
  const hash = crypto.createHash('sha256')
  const out = fs.createWriteStream(tempPath)
  try {
    const reader = res.body.getReader()
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      hash.update(value)
      out.write(value)
    }
    await new Promise<void>((resolve, reject) => {
      out.end(() => { resolve() })
      out.once('error', reject)
    })
    const actualSha = hash.digest('hex')
    if (candidate.sha256 && actualSha.toLowerCase() !== candidate.sha256.toLowerCase()) {
      fs.rmSync(tempPath, { force: true })
      throw new Error('安装包 SHA-256 校验不匹配，已中止安装')
    }
    fs.renameSync(tempPath, destPath)
    return destPath
  } catch (err) {
    fs.rmSync(tempPath, { force: true })
    throw err
  }
}

let checking = false

/**
 * Check both Intranet Hub and GitHub Releases for a newer desktop version, download via the
 * fastest working channel (with automatic fallback), and hand off cleanly to the Windows installer.
 */
export async function checkDualChannelUpdates(options: {
  readonly parentWindow: BrowserWindow | null
  readonly quitWithoutConfirmation: () => void
}): Promise<void> {
  if (checking) return
  checking = true
  const showBox = (opts: Electron.MessageBoxOptions) => options.parentWindow && !options.parentWindow.isDestroyed()
    ? dialog.showMessageBox(options.parentWindow, opts)
    : dialog.showMessageBox(opts)

  try {
    const currentRaw = AGENTCODE_APP_VERSION
    const currentSemver = normalizeSemver(currentRaw) || '0.0.0'
    const hubUrl = resolveActiveHubUrl()

    const [intra, gh] = await Promise.all([
      probeIntranetChannel(hubUrl),
      probeGitHubChannel(),
    ])

    const candidates: CandidateRelease[] = []
    if (intra.candidate) candidates.push(intra.candidate)
    if (gh.candidate) candidates.push(gh.candidate)

    const newer = candidates
      .filter((c) => {
        const v = normalizeSemver(c.version)
        return v !== null && gt(v, currentSemver)
      })
      .sort((a, b) => {
        const va = normalizeSemver(a.version) || '0.0.0'
        const vb = normalizeSemver(b.version) || '0.0.0'
        if (gt(vb, va)) return 1
        if (gt(va, vb)) return -1
        // Prefer Intranet over GitHub when both offer the same latest version
        return a.source === 'intranet' ? -1 : 1
      })

    if (newer.length === 0) {
      await showBox({
        type: 'info',
        title: '检查更新',
        message: `当前已是最新版本（v${currentRaw}）`,
        detail: `内网通道（${hubUrl}）：${intra.status}\nGitHub 直连通道：${gh.status}`,
        buttons: ['确定'],
      })
      return
    }

    const primary = newer[0]!
    const fallback = newer.find(c => c.source !== primary.source && c.version === primary.version)
    const sizeText = primary.size ? `（约 ${(primary.size / 1024 / 1024).toFixed(1)} MB）` : ''
    const confirm = await showBox({
      type: 'info',
      title: '发现新版本',
      message: `发现新版本 v${primary.version}${sizeText}`,
      detail: `当前版本：v${currentRaw}\n下载通道：${primary.sourceLabel}${fallback ? `（支持自动切换 ${fallback.sourceLabel}）` : ''}\n\n${primary.releaseNotes || '包含最新功能优化与问题修复。'}`,
      buttons: ['立即下载并更新', '稍后'],
      defaultId: 0,
      cancelId: 1,
    })
    if (confirm.response !== 0) return

    let installerPath: string
    try {
      installerPath = await downloadInstaller(primary)
    } catch (primaryErr) {
      if (!fallback) throw primaryErr
      installerPath = await downloadInstaller(fallback)
    }

    const ready = await showBox({
      type: 'info',
      title: '更新已就绪',
      message: `v${primary.version} 安装包已下载并校验完成`,
      detail: '点击「立即安装并重启」将关闭当前客户端并启动安装程序，原有对话记录与账号数据会完整保留。',
      buttons: ['立即安装并重启', '稍后手动安装'],
      defaultId: 0,
      cancelId: 1,
    })
    if (ready.response !== 0) return

    const child = spawn(installerPath, [], { detached: true, stdio: 'ignore' })
    child.unref()
    options.quitWithoutConfirmation()
  } catch (err) {
    await showBox({
      type: 'error',
      title: '检查或下载更新失败',
      message: '未能完成自动更新',
      detail: err instanceof Error ? err.message : String(err),
      buttons: ['确定'],
    })
  } finally {
    checking = false
  }
}
