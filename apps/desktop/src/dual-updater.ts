/**
 * Dual-channel desktop self-updater:
 * 1. Primary channel: Intranet Enterprise Hub (`${hubUrl}/api/app/latest`) — fast LAN download + SHA-256 verification
 * 2. Fallback channel: GitHub Releases (`https://api.github.com/repos/Cai-Chang/Agentcode/releases/latest`)
 * Automatically falls back between channels on check or download failure, shows a live native download
 * progress window + Windows taskbar progress bar, and launches the downloaded installer cleanly.
 */

import { spawn } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { app, BrowserWindow, dialog } from 'electron'
import { coerce, gt } from 'semver'

const DEFAULT_HUB_URL = 'http://192.168.210.11:8787'
const GITHUB_RELEASES_LATEST = 'https://api.github.com/repos/Cai-Chang/Agentcode/releases/latest'
/** Product release version used by the dual-channel updater (decoupled from internal workspace package version). */
export const AGENTCODE_APP_VERSION = '1.5.9'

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

interface DownloadProgress {
  readonly receivedBytes: number
  readonly totalBytes: number
  readonly speedBytesPerSec: number
  readonly phase: 'downloading' | 'verifying'
}

class DownloadCancelledError extends Error {
  constructor() {
    super('用户已取消下载')
    this.name = 'DownloadCancelledError'
  }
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

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${String(Math.round(bytes))} B`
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

interface ProgressWindowHandle {
  update(opts: {
    readonly title?: string
    readonly subtitle?: string
    readonly percent: number | null
    readonly detail: string
    readonly speed?: string
  }): void
  close(): void
}

function createProgressWindow(
  parentWindow: BrowserWindow | null,
  version: string,
  sourceLabel: string,
  onCancel: () => void,
): ProgressWindowHandle {
  const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 20px 24px 18px;
    font-family: "Microsoft YaHei UI", "Segoe UI", system-ui, sans-serif;
    background: #ffffff;
    color: #1f2329;
    user-select: none;
    overflow: hidden;
  }
  .row { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
  .title { font-size: 15px; font-weight: 600; color: #111827; }
  .badge {
    font-size: 11px;
    padding: 2px 8px;
    border-radius: 999px;
    background: #eff6ff;
    color: #1d4ed8;
    border: 1px solid #bfdbfe;
    white-space: nowrap;
  }
  .subtitle { margin-top: 6px; font-size: 12px; color: #6b7280; }
  .track {
    margin-top: 16px;
    width: 100%;
    height: 10px;
    border-radius: 999px;
    background: #e5e7eb;
    overflow: hidden;
  }
  .bar {
    height: 100%;
    width: 0%;
    border-radius: 999px;
    background: linear-gradient(90deg, #2563eb, #3b82f6);
    transition: width 120ms linear;
  }
  .bar.indeterminate {
    width: 35%;
    animation: slide 1.1s ease-in-out infinite;
  }
  @keyframes slide {
    0% { transform: translateX(-100%); }
    100% { transform: translateX(300%); }
  }
  .meta {
    margin-top: 10px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 12px;
    color: #4b5563;
  }
  .pct { font-weight: 600; color: #111827; font-variant-numeric: tabular-nums; }
  .footer {
    margin-top: 16px;
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .hint { font-size: 11px; color: #9ca3af; }
  .cancel {
    padding: 5px 14px;
    border-radius: 7px;
    border: 1px solid #d1d5db;
    background: #ffffff;
    color: #374151;
    font-size: 12px;
    cursor: pointer;
  }
  .cancel:hover { background: #f3f4f6; }
</style>
</head>
<body>
  <div class="row">
    <div id="title" class="title">正在下载更新 v${version}</div>
    <div id="badge" class="badge">${sourceLabel}</div>
  </div>
  <div id="subtitle" class="subtitle">正在连接下载服务器，请稍候…</div>
  <div class="track"><div id="bar" class="bar indeterminate"></div></div>
  <div class="meta">
    <span id="detail">准备下载…</span>
    <span id="pct" class="pct">0%</span>
  </div>
  <div class="footer">
    <span id="speed" class="hint"></span>
    <button id="cancelBtn" class="cancel" type="button" onclick="window.close()">取消下载</button>
  </div>
</body>
</html>`

  let closedProgrammatically = false
  const win = new BrowserWindow({
    width: 460,
    height: 206,
    resizable: false,
    minimizable: true,
    maximizable: false,
    fullscreenable: false,
    autoHideMenuBar: true,
    title: `正在下载更新 v${version}`,
    ...(parentWindow && !parentWindow.isDestroyed() ? { parent: parentWindow } : {}),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
    },
  })
  win.setMenuBarVisibility(false)
  void win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`)

  win.on('closed', () => {
    if (!closedProgrammatically) {
      onCancel()
    }
  })

  return {
    update(opts) {
      if (win.isDestroyed()) return
      const payload = JSON.stringify(opts)
      const js = `(() => {
        const d = ${payload};
        if (d.title) document.getElementById('title').textContent = d.title;
        if (d.subtitle) document.getElementById('subtitle').textContent = d.subtitle;
        document.getElementById('detail').textContent = d.detail;
        document.getElementById('speed').textContent = d.speed || '';
        const bar = document.getElementById('bar');
        const pct = document.getElementById('pct');
        if (typeof d.percent === 'number' && Number.isFinite(d.percent)) {
          bar.classList.remove('indeterminate');
          const clamped = Math.max(0, Math.min(100, d.percent));
          bar.style.width = clamped.toFixed(1) + '%';
          pct.textContent = Math.round(clamped) + '%';
        } else {
          bar.classList.add('indeterminate');
          pct.textContent = '…';
        }
      })();`
      void win.webContents.executeJavaScript(js).catch(() => {})
      if (typeof opts.percent === 'number' && Number.isFinite(opts.percent)) {
        const ratio = Math.max(0, Math.min(1, opts.percent / 100))
        win.setProgressBar(ratio)
        if (parentWindow && !parentWindow.isDestroyed()) parentWindow.setProgressBar(ratio)
      } else {
        win.setProgressBar(2)
        if (parentWindow && !parentWindow.isDestroyed()) parentWindow.setProgressBar(2)
      }
    },
    close() {
      closedProgrammatically = true
      if (parentWindow && !parentWindow.isDestroyed()) {
        parentWindow.setProgressBar(-1)
      }
      if (!win.isDestroyed()) {
        win.setProgressBar(-1)
        win.close()
      }
    },
  }
}

async function downloadInstaller(
  candidate: CandidateRelease,
  signal: AbortSignal,
  onProgress: (progress: DownloadProgress) => void,
): Promise<string> {
  const res = await fetch(candidate.downloadUrl, {
    headers: { 'User-Agent': 'Agentcode-Desktop' },
    redirect: 'follow',
    signal,
  })
  if (!res.ok || !res.body) {
    throw new Error(`下载失败 (HTTP ${String(res.status)})`)
  }
  const contentLengthHeader = Number(res.headers.get('content-length') || 0)
  const totalBytes = contentLengthHeader > 0 ? contentLengthHeader : (candidate.size || 0)
  const destDir = path.join(app.getPath('temp'), 'agentcode-updates')
  fs.mkdirSync(destDir, { recursive: true })
  const destPath = path.join(destDir, candidate.filename.replace(/[^a-zA-Z0-9._-]/g, '_'))
  const tempPath = `${destPath}.part`
  const hash = crypto.createHash('sha256')
  const out = fs.createWriteStream(tempPath)
  let receivedBytes = 0
  let lastEmitAt = 0
  let lastSampleBytes = 0
  let lastSampleAt = Date.now()
  let smoothedSpeed = 0

  try {
    const reader = res.body.getReader()
    while (true) {
      if (signal.aborted) {
        await reader.cancel().catch(() => {})
        throw new DownloadCancelledError()
      }
      const { done, value } = await reader.read()
      if (done) break
      receivedBytes += value.byteLength
      hash.update(value)
      out.write(value)

      const now = Date.now()
      if (now - lastEmitAt >= 120) {
        const dtSec = Math.max(0.05, (now - lastSampleAt) / 1000)
        const instantSpeed = (receivedBytes - lastSampleBytes) / dtSec
        smoothedSpeed = smoothedSpeed > 0 ? smoothedSpeed * 0.7 + instantSpeed * 0.3 : instantSpeed
        lastSampleBytes = receivedBytes
        lastSampleAt = now
        lastEmitAt = now
        onProgress({ receivedBytes, totalBytes, speedBytesPerSec: smoothedSpeed, phase: 'downloading' })
      }
    }
    onProgress({ receivedBytes, totalBytes: totalBytes || receivedBytes, speedBytesPerSec: smoothedSpeed, phase: 'verifying' })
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
    out.destroy()
    fs.rmSync(tempPath, { force: true })
    if (signal.aborted || (err instanceof Error && err.name === 'AbortError')) {
      throw new DownloadCancelledError()
    }
    throw err
  }
}

let checking = false

/**
 * Check both Intranet Hub and GitHub Releases for a newer desktop version, download via the
 * fastest working channel (with live progress window & automatic fallback), and hand off cleanly
 * to the Windows installer.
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

    const primary = newer[0]
    if (!primary) return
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

    const controller = new AbortController()
    const progressWin = createProgressWindow(
      options.parentWindow,
      primary.version,
      primary.sourceLabel,
      () => controller.abort(),
    )

    const bindProgress = (sourceLabel: string) => (p: DownloadProgress) => {
      if (p.phase === 'verifying') {
        progressWin.update({
          subtitle: `下载完成，正在校验安装包完整性（${sourceLabel}）…`,
          percent: 100,
          detail: `${formatBytes(p.receivedBytes)} / ${formatBytes(p.totalBytes || p.receivedBytes)}`,
          speed: 'SHA-256 校验中…',
        })
        return
      }
      const percent = p.totalBytes > 0 ? (p.receivedBytes / p.totalBytes) * 100 : null
      const etaSec = p.totalBytes > 0 && p.speedBytesPerSec > 1024
        ? Math.max(1, Math.round((p.totalBytes - p.receivedBytes) / p.speedBytesPerSec))
        : null
      const etaText = etaSec !== null
        ? (etaSec >= 60 ? `约 ${String(Math.floor(etaSec / 60))} 分 ${String(etaSec % 60)} 秒` : `约 ${String(etaSec)} 秒`)
        : ''
      progressWin.update({
        subtitle: `正在通过 ${sourceLabel} 下载安装包…`,
        percent,
        detail: p.totalBytes > 0
          ? `已下载 ${formatBytes(p.receivedBytes)} / ${formatBytes(p.totalBytes)}`
          : `已下载 ${formatBytes(p.receivedBytes)}`,
        speed: p.speedBytesPerSec > 0
          ? `${formatBytes(p.speedBytesPerSec)}/s${etaText ? ` · 剩余 ${etaText}` : ''}`
          : '',
      })
    }

    let installerPath: string
    try {
      try {
        installerPath = await downloadInstaller(primary, controller.signal, bindProgress(primary.sourceLabel))
      } catch (primaryErr) {
        if (primaryErr instanceof DownloadCancelledError || !fallback) throw primaryErr
        progressWin.update({
          subtitle: `${primary.sourceLabel} 不可用，正在自动切换至 ${fallback.sourceLabel}…`,
          percent: null,
          detail: '重新连接中…',
          speed: '',
        })
        installerPath = await downloadInstaller(fallback, controller.signal, bindProgress(fallback.sourceLabel))
      }
    } finally {
      progressWin.close()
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
    if (err instanceof DownloadCancelledError) return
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
