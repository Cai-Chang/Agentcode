/**
 * Read-only incremental session importer from legacy `~/.dsh` (or a user-picked data home)
 * into the isolated `~/.beiliande` data home.
 * Copies only `sessions/` and missing `attachments/` files; never modifies or deletes source data
 * and never imports legacy `profiles/` or credentials.
 */

import fs from 'node:fs'
import path from 'node:path'
import { app, dialog, type BrowserWindow } from 'electron'

interface ImportStats {
  readonly importedSessions: number
  readonly skippedSessions: number
  readonly copiedAttachments: number
}

function resolveTargetHome(): string {
  return path.resolve(process.env.DSH_HOME || path.join(app.getPath('home'), '.beiliande'))
}

function resolveDefaultLegacyHome(): string {
  return path.resolve(path.join(app.getPath('home'), '.dsh'))
}

function countLegacySessions(sourceHome: string): number {
  const sessionsRoot = path.join(sourceHome, 'sessions')
  if (!fs.existsSync(sessionsRoot)) return 0
  let total = 0
  try {
    for (const wsEnt of fs.readdirSync(sessionsRoot, { withFileTypes: true })) {
      if (!wsEnt.isDirectory()) continue
      const wsDir = path.join(sessionsRoot, wsEnt.name)
      for (const sEnt of fs.readdirSync(wsDir, { withFileTypes: true })) {
        if (sEnt.name.startsWith('session-')) total++
      }
    }
  } catch { /* ignore unreadable dirs */ }
  return total
}

function copyMissingTree(srcDir: string, destDir: string): number {
  if (!fs.existsSync(srcDir)) return 0
  fs.mkdirSync(destDir, { recursive: true })
  let copied = 0
  for (const ent of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const src = path.join(srcDir, ent.name)
    const dst = path.join(destDir, ent.name)
    if (ent.isDirectory()) {
      copied += copyMissingTree(src, dst)
    } else if (ent.isFile() && !fs.existsSync(dst)) {
      fs.copyFileSync(src, dst)
      copied++
    }
  }
  return copied
}

function importSessionsReadOnly(sourceHome: string, targetHome: string): ImportStats {
  const srcSessions = path.join(sourceHome, 'sessions')
  const dstSessions = path.join(targetHome, 'sessions')
  fs.mkdirSync(dstSessions, { recursive: true })

  let importedSessions = 0
  let skippedSessions = 0

  for (const wsEnt of fs.readdirSync(srcSessions, { withFileTypes: true })) {
    if (!wsEnt.isDirectory()) continue
    const srcWsDir = path.join(srcSessions, wsEnt.name)
    const dstWsDir = path.join(dstSessions, wsEnt.name)
    fs.mkdirSync(dstWsDir, { recursive: true })

    for (const sEnt of fs.readdirSync(srcWsDir, { withFileTypes: true })) {
      if (!sEnt.name.startsWith('session-')) continue
      const srcSession = path.join(srcWsDir, sEnt.name)
      const dstSession = path.join(dstWsDir, sEnt.name)
      if (fs.existsSync(dstSession)) {
        skippedSessions++
        continue
      }
      fs.cpSync(srcSession, dstSession, { recursive: true, force: false, errorOnExist: false })
      importedSessions++
    }
  }

  const copiedAttachments = copyMissingTree(
    path.join(sourceHome, 'attachments'),
    path.join(targetHome, 'attachments'),
  )

  return { importedSessions, skippedSessions, copiedAttachments }
}

/**
 * Interactive menu flow for importing historical sessions from legacy `~/.dsh` (or a chosen folder).
 */
export async function importLegacySessionsInteractive(options: {
  readonly parentWindow: BrowserWindow | null
  readonly relaunchApp: () => void
}): Promise<void> {
  const showBox = (opts: Electron.MessageBoxOptions) => options.parentWindow && !options.parentWindow.isDestroyed()
    ? dialog.showMessageBox(options.parentWindow, opts)
    : dialog.showMessageBox(opts)

  const targetHome = resolveTargetHome()
  let sourceHome = resolveDefaultLegacyHome()
  let detectedCount = sourceHome !== targetHome ? countLegacySessions(sourceHome) : 0

  const intro = await showBox({
    type: 'question',
    title: '导入历史会话',
    message: detectedCount > 0
      ? `检测到本机旧版目录中共有 ${String(detectedCount)} 条历史会话`
      : '未在默认目录 (~/.dsh) 检测到旧版历史会话',
    detail: `来源目录：${sourceHome}\n目标目录：${targetHome}\n\n导入过程仅做只读增量复制（保留原版所有数据不变，且不会导入旧插件或旧账号配置，已导入的会话会自动去重）。`,
    buttons: detectedCount > 0
      ? ['立即导入', '选择其他目录…', '取消']
      : ['选择其他目录…', '取消'],
    defaultId: 0,
    cancelId: detectedCount > 0 ? 2 : 1,
  })

  const pickCustomIndex = detectedCount > 0 ? 1 : 0
  const cancelIndex = detectedCount > 0 ? 2 : 1
  if (intro.response === cancelIndex) return

  if (intro.response === pickCustomIndex) {
    const picked = options.parentWindow && !options.parentWindow.isDestroyed()
      ? await dialog.showOpenDialog(options.parentWindow, {
        title: '选择旧版数据目录（包含 sessions 文件夹）',
        properties: ['openDirectory'],
      })
      : await dialog.showOpenDialog({
        title: '选择旧版数据目录（包含 sessions 文件夹）',
        properties: ['openDirectory'],
      })
    if (picked.canceled || !picked.filePaths[0]) return
    sourceHome = path.resolve(picked.filePaths[0])
    if (sourceHome === targetHome) {
      await showBox({
        type: 'warning',
        title: '导入历史会话',
        message: '来源目录与当前应用数据目录相同，无需导入。',
        buttons: ['确定'],
      })
      return
    }
    detectedCount = countLegacySessions(sourceHome)
    if (detectedCount === 0) {
      await showBox({
        type: 'info',
        title: '导入历史会话',
        message: '所选目录下未找到 sessions 会话记录。',
        detail: `已检查路径：${path.join(sourceHome, 'sessions')}`,
        buttons: ['确定'],
      })
      return
    }
  }

  try {
    const stats = importSessionsReadOnly(sourceHome, targetHome)
    if (stats.importedSessions === 0) {
      await showBox({
        type: 'info',
        title: '导入完成',
        message: '所有历史会话均已存在，无需重复导入',
        detail: `已跳过重复会话：${String(stats.skippedSessions)} 条`,
        buttons: ['确定'],
      })
      return
    }

    const done = await showBox({
      type: 'info',
      title: '导入成功',
      message: `已成功导入 ${String(stats.importedSessions)} 条历史会话`,
      detail: `跳过已存在：${String(stats.skippedSessions)} 条 · 同步附件：${String(stats.copiedAttachments)} 个\n\n点击「立即重启加载」后，导入的历史会话将立刻显示在左侧工作区中。`,
      buttons: ['立即重启加载', '稍后手动重启'],
      defaultId: 0,
      cancelId: 1,
    })
    if (done.response === 0) {
      options.relaunchApp()
    }
  } catch (err) {
    await showBox({
      type: 'error',
      title: '导入失败',
      message: '导入历史会话时发生错误',
      detail: err instanceof Error ? err.message : String(err),
      buttons: ['确定'],
    })
  }
}
