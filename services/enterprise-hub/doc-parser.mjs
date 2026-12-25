/**
 * Zero-dependency multi-format document parser (.txt, .md, .csv, .docx, .pptx, .xlsx, .pdf)
 * using Node.js built-in node:zlib for OOXML ZIP extraction.
 * @module enterprise-hub/doc-parser
 */

import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'

/**
 * Extract entries from a ZIP buffer (supports Stored=0 and Deflate=8).
 * @param {Buffer} buf
 * @returns {Map<string, Buffer>}
 */
function unzipBuffer(buf) {
  const files = new Map()
  // Find End of Central Directory signature 0x06054b50 from the end
  let eocdOffset = -1
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i -= 1) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i
      break
    }
  }
  if (eocdOffset < 0) throw new Error('无效的 Office ZIP 文件格式')

  const totalEntries = buf.readUInt16LE(eocdOffset + 10)
  const cdOffset = buf.readUInt32LE(eocdOffset + 16)
  let pos = cdOffset

  for (let idx = 0; idx < totalEntries; idx += 1) {
    if (pos + 46 > buf.length || buf.readUInt32LE(pos) !== 0x02014b50) break
    const method = buf.readUInt16LE(pos + 10)
    const compSize = buf.readUInt32LE(pos + 20)
    const nameLen = buf.readUInt16LE(pos + 28)
    const extraLen = buf.readUInt16LE(pos + 30)
    const commentLen = buf.readUInt16LE(pos + 32)
    const localHeaderOffset = buf.readUInt32LE(pos + 42)
    const name = buf.subarray(pos + 46, pos + 46 + nameLen).toString('utf8')
    pos += 46 + nameLen + extraLen + commentLen

    if (name.endsWith('/')) continue
    if (localHeaderOffset + 30 > buf.length || buf.readUInt32LE(localHeaderOffset) !== 0x04034b50) continue
    const localNameLen = buf.readUInt16LE(localHeaderOffset + 26)
    const localExtraLen = buf.readUInt16LE(localHeaderOffset + 28)
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen
    const slice = buf.subarray(dataStart, dataStart + compSize)
    if (method === 0) {
      files.set(name, slice)
    } else if (method === 8) {
      try {
        files.set(name, zlib.inflateRawSync(slice))
      } catch {
        // Skip unreadable entry
      }
    }
  }
  return files
}

function decodeXmlEntities(str) {
  return str
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
}

function parseDocx(buf) {
  const entries = unzipBuffer(buf)
  const docXml = entries.get('word/document.xml')?.toString('utf8')
  if (!docXml) throw new Error('DOCX 缺少 word/document.xml')
  const paragraphs = docXml.split(/<\/w:p>/g)
  const lines = []
  for (const p of paragraphs) {
    const texts = Array.from(p.matchAll(/<w:t[^>]*>([\s\S]*?)<\/w:t>/g)).map(m => decodeXmlEntities(m[1]))
    const line = texts.join('').trim()
    if (line) lines.push(line)
  }
  return lines.join('\n')
}

function parsePptx(buf) {
  const entries = unzipBuffer(buf)
  const slideNames = Array.from(entries.keys())
    .filter(k => /^ppt\/slides\/slide\d+\.xml$/.test(k))
    .sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]))
  const sections = []
  for (const name of slideNames) {
    const slideNum = name.match(/\d+/)[0]
    const xml = entries.get(name)?.toString('utf8') || ''
    const texts = Array.from(xml.matchAll(/<a:t[^>]*>([\s\S]*?)<\/a:t>/g))
      .map(m => decodeXmlEntities(m[1]).trim())
      .filter(Boolean)
    if (texts.length > 0) {
      sections.push(`# 第 ${slideNum} 页\n${texts.join('\n')}`)
    }
  }
  return sections.join('\n\n')
}

function parseXlsx(buf) {
  const entries = unzipBuffer(buf)
  const sharedStringsXml = entries.get('xl/sharedStrings.xml')?.toString('utf8') || ''
  const sharedStrings = Array.from(sharedStringsXml.matchAll(/<si>([\s\S]*?)<\/si>/g)).map(m =>
    Array.from(m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)).map(t => decodeXmlEntities(t[1])).join(''),
  )
  const sheetNames = Array.from(entries.keys())
    .filter(k => /^xl\/worksheets\/sheet\d+\.xml$/.test(k))
    .sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]))

  const sections = []
  for (const name of sheetNames) {
    const sheetNum = name.match(/\d+/)[0]
    const xml = entries.get(name)?.toString('utf8') || ''
    const rows = Array.from(xml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g))
    const rowLines = []
    for (const r of rows) {
      const cells = Array.from(r[1].matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/g))
      const vals = []
      for (const c of cells) {
        const attrs = c[1]
        const inner = c[2]
        const isShared = /\bt="s"/.test(attrs)
        const vMatch = inner.match(/<v>([\s\S]*?)<\/v>/)
        const tMatch = inner.match(/<t[^>]*>([\s\S]*?)<\/t>/)
        if (isShared && vMatch) {
          vals.push(sharedStrings[Number(vMatch[1])] ?? '')
        } else if (vMatch) {
          vals.push(decodeXmlEntities(vMatch[1]))
        } else if (tMatch) {
          vals.push(decodeXmlEntities(tMatch[1]))
        }
      }
      const line = vals.map(v => v.trim()).filter(Boolean).join(' | ')
      if (line) rowLines.push(line)
    }
    if (rowLines.length > 0) {
      sections.push(`# 工作表 ${sheetNum}\n${rowLines.join('\n')}`)
    }
  }
  return sections.join('\n\n')
}

function parsePdf(buf) {
  const tmpFile = path.join(os.tmpdir(), `beiliande-pdf-${Date.now()}-${Math.random().toString(36).slice(2)}.pdf`)
  try {
    fs.writeFileSync(tmpFile, buf)
    try {
      const text = execFileSync('pdftotext', ['-enc', 'UTF-8', tmpFile, '-'], { encoding: 'utf8', timeout: 15000 })
      if (text.trim()) return text.trim()
    } catch {
      // Fallback: try python pypdf / fitz if available on host
      try {
        const pyText = execFileSync('python3', [
          '-c',
          'import sys; p=sys.argv[1]\ntry:\n import pypdf; r=pypdf.PdfReader(p); print("\\n".join((pg.extract_text() or "") for pg in r.pages))\nexcept Exception:\n import fitz; d=fitz.open(p); print("\\n".join(pg.get_text() for pg in d))',
          tmpFile,
        ], { encoding: 'utf8', timeout: 15000 })
        if (pyText.trim()) return pyText.trim()
      } catch {
        // Ignore
      }
    }
    throw new Error('该 PDF 未提取到文本层（可能是扫描件或服务器缺少 pdftotext/pypdf），建议先转为 DOCX/TXT 或开启 OCR')
  } finally {
    try { fs.unlinkSync(tmpFile) } catch {}
  }
}

/**
 * Parse an uploaded file buffer into searchable plain/markdown text.
 * @param {string} fileName
 * @param {Buffer} buffer
 * @returns {{ fileType: string; content: string }}
 */
export function parseUploadedDocument(fileName, buffer) {
  const ext = path.extname(fileName || '').toLowerCase().replace(/^\./, '') || 'txt'
  if (ext === 'md' || ext === 'txt' || ext === 'csv' || ext === 'json') {
    return { fileType: ext, content: buffer.toString('utf8').trim() }
  }
  if (ext === 'docx') {
    return { fileType: 'docx', content: parseDocx(buffer).trim() }
  }
  if (ext === 'pptx') {
    return { fileType: 'pptx', content: parsePptx(buffer).trim() }
  }
  if (ext === 'xlsx') {
    return { fileType: 'xlsx', content: parseXlsx(buffer).trim() }
  }
  if (ext === 'pdf') {
    return { fileType: 'pdf', content: parsePdf(buffer).trim() }
  }
  throw new Error(`暂不支持的文件格式: .${ext}（支持 .md / .txt / .csv / .docx / .pptx / .xlsx / .pdf）`)
}
