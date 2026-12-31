/** Pure-client DOCX (OOXML) preview renderer using fflate + browser DOMParser (no LibreOffice required). */
import { useEffect, useMemo, type CSSProperties, type ReactNode } from 'react'
import { unzipSync } from 'fflate'
import css from './DocxXml.module.css'

const W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
const R_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const A_NS = 'http://schemas.openxmlformats.org/drawingml/2006/main'

interface DocxRun {
  readonly text: string
  readonly bold: boolean
  readonly italic: boolean
  readonly underline: boolean
  readonly color?: string
  readonly fontSizePt?: number
  readonly imageRelId?: string
}

interface DocxParagraph {
  readonly kind: 'paragraph'
  readonly headingLevel: 0 | 1 | 2 | 3
  readonly align?: 'left' | 'center' | 'right' | 'justify'
  readonly runs: readonly DocxRun[]
}

interface DocxTableCell {
  readonly paragraphs: readonly DocxParagraph[]
  readonly fill?: string
  readonly colSpan?: number
}

interface DocxTable {
  readonly kind: 'table'
  readonly rows: ReadonlyArray<readonly DocxTableCell[]>
}

type DocxBlock = DocxParagraph | DocxTable

interface ParsedDocx {
  readonly blocks: readonly DocxBlock[]
  readonly mediaUrls: ReadonlyMap<string, string>
}

function guessImageMime(path: string): string {
  const lower = path.toLowerCase()
  if (lower.endsWith('.png')) return 'image/png'
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg'
  if (lower.endsWith('.gif')) return 'image/gif'
  if (lower.endsWith('.webp')) return 'image/webp'
  if (lower.endsWith('.bmp')) return 'image/bmp'
  if (lower.endsWith('.svg')) return 'image/svg+xml'
  return 'application/octet-stream'
}

function parseColor(val: string | null): string | undefined {
  if (!val || val.toLowerCase() === 'auto') return undefined
  if (/^[0-9a-f]{6}$/i.test(val)) return `#${val}`
  return undefined
}

function parseParagraph(pEl: Element): DocxParagraph {
  const pPr = pEl.getElementsByTagNameNS(W_NS, 'pPr')[0]
  let headingLevel: 0 | 1 | 2 | 3 = 0
  let align: DocxParagraph['align']
  if (pPr) {
    const pStyle = pPr.getElementsByTagNameNS(W_NS, 'pStyle')[0]?.getAttributeNS(W_NS, 'val')
      ?? pPr.getElementsByTagNameNS(W_NS, 'pStyle')[0]?.getAttribute('w:val')
      ?? ''
    if (/^(?:heading\s*1|title|标题\s*1|1)$/i.test(pStyle)) headingLevel = 1
    else if (/^(?:heading\s*2|subtitle|标题\s*2|2)$/i.test(pStyle)) headingLevel = 2
    else if (/^(?:heading\s*[3-6]|标题\s*[3-6]|[3-6])$/i.test(pStyle)) headingLevel = 3
    const jc = pPr.getElementsByTagNameNS(W_NS, 'jc')[0]?.getAttributeNS(W_NS, 'val')
      ?? pPr.getElementsByTagNameNS(W_NS, 'jc')[0]?.getAttribute('w:val')
    if (jc === 'center' || jc === 'right' || jc === 'left') align = jc
    else if (jc === 'both') align = 'justify'
  }

  const runs: DocxRun[] = []
  for (const child of Array.from(pEl.childNodes)) {
    if (child.nodeType !== 1) continue
    const el = child as Element
    const local = el.localName
    const runEls = local === 'r' ? [el] : local === 'hyperlink' ? Array.from(el.getElementsByTagNameNS(W_NS, 'r')) : []
    for (const rEl of runEls) {
      const rPr = rEl.getElementsByTagNameNS(W_NS, 'rPr')[0]
      let bold = false
      let italic = false
      let underline = false
      let color: string | undefined
      let fontSizePt: number | undefined
      if (rPr) {
        const bEl = rPr.getElementsByTagNameNS(W_NS, 'b')[0]
        if (bEl) {
          const v = bEl.getAttributeNS(W_NS, 'val') ?? bEl.getAttribute('w:val')
          bold = v !== '0' && v !== 'false'
        }
        const iEl = rPr.getElementsByTagNameNS(W_NS, 'i')[0]
        if (iEl) {
          const v = iEl.getAttributeNS(W_NS, 'val') ?? iEl.getAttribute('w:val')
          italic = v !== '0' && v !== 'false'
        }
        const uEl = rPr.getElementsByTagNameNS(W_NS, 'u')[0]
        if (uEl) {
          const v = uEl.getAttributeNS(W_NS, 'val') ?? uEl.getAttribute('w:val')
          underline = v !== 'none'
        }
        const cEl = rPr.getElementsByTagNameNS(W_NS, 'color')[0]
        if (cEl) color = parseColor(cEl.getAttributeNS(W_NS, 'val') ?? cEl.getAttribute('w:val'))
        const szEl = rPr.getElementsByTagNameNS(W_NS, 'sz')[0]
        const szVal = szEl?.getAttributeNS(W_NS, 'val') ?? szEl?.getAttribute('w:val')
        if (szVal && /^\d+$/.test(szVal)) fontSizePt = Number(szVal) / 2
      }

      // Check for embedded drawing / image blip
      const blips = rEl.getElementsByTagNameNS(A_NS, 'blip')
      if (blips.length > 0) {
        for (const blip of Array.from(blips)) {
          const relId = blip.getAttributeNS(R_NS, 'embed') ?? blip.getAttribute('r:embed')
          if (relId) runs.push({ text: '', bold, italic, underline, imageRelId: relId })
        }
      }

      // Collect text nodes, tabs, and line breaks in order
      let text = ''
      for (const node of Array.from(rEl.childNodes)) {
        if (node.nodeType !== 1) continue
        const part = node as Element
        if (part.localName === 't') text += part.textContent ?? ''
        else if (part.localName === 'tab') text += '    '
        else if (part.localName === 'br') text += '\n'
      }
      if (text.length > 0) {
        runs.push({ text, bold, italic, underline, ...(color ? { color } : {}), ...(fontSizePt ? { fontSizePt } : {}) })
      }
    }
  }
  return { kind: 'paragraph', headingLevel, ...(align ? { align } : {}), runs }
}

function parseTable(tblEl: Element): DocxTable {
  const rows: DocxTableCell[][] = []
  for (const tr of Array.from(tblEl.childNodes)) {
    if (tr.nodeType !== 1 || (tr as Element).localName !== 'tr') continue
    const cells: DocxTableCell[] = []
    for (const tc of Array.from(tr.childNodes)) {
      if (tc.nodeType !== 1 || (tc as Element).localName !== 'tc') continue
      const tcEl = tc as Element
      const tcPr = tcEl.getElementsByTagNameNS(W_NS, 'tcPr')[0]
      let fill: string | undefined
      let colSpan: number | undefined
      if (tcPr) {
        const shd = tcPr.getElementsByTagNameNS(W_NS, 'shd')[0]
        if (shd) fill = parseColor(shd.getAttributeNS(W_NS, 'fill') ?? shd.getAttribute('w:fill'))
        const spanEl = tcPr.getElementsByTagNameNS(W_NS, 'gridSpan')[0]
        const spanVal = spanEl?.getAttributeNS(W_NS, 'val') ?? spanEl?.getAttribute('w:val')
        if (spanVal && /^\d+$/.test(spanVal) && Number(spanVal) > 1) colSpan = Number(spanVal)
      }
      const paragraphs: DocxParagraph[] = []
      for (const child of Array.from(tcEl.childNodes)) {
        if (child.nodeType === 1 && (child as Element).localName === 'p') {
          paragraphs.push(parseParagraph(child as Element))
        }
      }
      cells.push({ paragraphs, ...(fill ? { fill } : {}), ...(colSpan ? { colSpan } : {}) })
    }
    if (cells.length > 0) rows.push(cells)
  }
  return { kind: 'table', rows }
}

/**
 * Parse a DOCX binary archive into structured paragraphs, tables, and Blob URLs for embedded images.
 * @param bytes - Complete `.docx` file bytes.
 * @returns Parsed blocks and a map of relationship IDs to object URLs (caller must revoke on unmount).
 */
export function parseDocxBytes(bytes: Uint8Array): ParsedDocx {
  const files = unzipSync(bytes)
  const docEntry = Object.entries(files).find(([k]) => k.toLowerCase() === 'word/document.xml')
  if (!docEntry) throw new Error('word/document.xml not found')

  const decoder = new TextDecoder('utf-8')
  const parser = new DOMParser()

  // Map relationship IDs -> media object URLs
  const mediaUrls = new Map<string, string>()
  const relsEntry = Object.entries(files).find(([k]) => k.toLowerCase() === 'word/_rels/document.xml.rels')
  if (relsEntry) {
    const relsDoc = parser.parseFromString(decoder.decode(relsEntry[1]), 'application/xml')
    for (const rel of Array.from(relsDoc.getElementsByTagName('Relationship'))) {
      const id = rel.getAttribute('Id')
      const target = rel.getAttribute('Target')
      if (!id || !target) continue
      const normalized = target.startsWith('/') ? target.slice(1) : `word/${target.replace(/^\.\//, '')}`
      const mediaEntry = Object.entries(files).find(([k]) => k.toLowerCase() === normalized.toLowerCase())
      if (mediaEntry) {
        const copy = new Uint8Array(mediaEntry[1].byteLength)
        copy.set(mediaEntry[1])
        const blob = new Blob([copy], { type: guessImageMime(normalized) })
        mediaUrls.set(id, URL.createObjectURL(blob))
      }
    }
  }

  const xmlDoc = parser.parseFromString(decoder.decode(docEntry[1]), 'application/xml')
  const body = xmlDoc.getElementsByTagNameNS(W_NS, 'body')[0]
  const blocks: DocxBlock[] = []
  if (body) {
    for (const child of Array.from(body.childNodes)) {
      if (child.nodeType !== 1) continue
      const el = child as Element
      if (el.localName === 'p') blocks.push(parseParagraph(el))
      else if (el.localName === 'tbl') blocks.push(parseTable(el))
    }
  }
  return { blocks, mediaUrls }
}

function renderParagraph(p: DocxParagraph, mediaUrls: ReadonlyMap<string, string>, key: string): ReactNode {
  const style: CSSProperties = p.align ? { textAlign: p.align } : {}
  const cls = p.headingLevel === 1 ? css.h1 : p.headingLevel === 2 ? css.h2 : p.headingLevel === 3 ? css.h3 : css.para
  const hasOnlyImage = p.runs.length > 0 && p.runs.every(r => r.imageRelId !== undefined && r.text === '')
  if (hasOnlyImage) {
    return (
      <div key={key} className={css.imageWrap} style={style}>
        {p.runs.map((r, i) => {
          const url = r.imageRelId ? mediaUrls.get(r.imageRelId) : undefined
          return url ? <img key={i} src={url} alt="" className={css.image} /> : null
        })}
      </div>
    )
  }
  return (
    <p key={key} className={cls} style={style}>
      {p.runs.length === 0 ? '\u00a0' : p.runs.map((r, i) => {
        if (r.imageRelId) {
          const url = mediaUrls.get(r.imageRelId)
          return url ? <img key={i} src={url} alt="" className={css.image} /> : null
        }
        const runStyle: CSSProperties = {
          ...(r.bold ? { fontWeight: 700 } : {}),
          ...(r.italic ? { fontStyle: 'italic' } : {}),
          ...(r.underline ? { textDecoration: 'underline' } : {}),
          ...(r.color ? { color: r.color } : {}),
          ...(r.fontSizePt && p.headingLevel === 0 ? { fontSize: `${String(Math.min(26, Math.max(11, Math.round(r.fontSizePt * 1.25))))}px` } : {}),
        }
        return <span key={i} style={runStyle}>{r.text}</span>
      })}
    </p>
  )
}

/**
 * Render a `.docx` byte buffer directly in the browser without requiring LibreOffice.
 * @param props - Raw `.docx` bytes, optional header banner, and empty-document label.
 * @returns Formatted document view.
 */
export function DocxXmlView({
  data,
  banner,
  emptyLabel,
}: {
  readonly data: Uint8Array
  readonly banner?: ReactNode
  readonly emptyLabel: string
}) {
  const parsed = useMemo(() => {
    try {
      return { ok: true as const, value: parseDocxBytes(data) }
    } catch (error) {
      return { ok: false as const, error: error instanceof Error ? error.message : String(error) }
    }
  }, [data])

  useEffect(() => {
    if (!parsed.ok) return
    return () => {
      for (const url of parsed.value.mediaUrls.values()) URL.revokeObjectURL(url)
    }
  }, [parsed])

  if (!parsed.ok) {
    return <div className={css.empty}>{parsed.error}</div>
  }

  return (
    <div className={css.page}>
      {banner}
      <div className={css.sheet}>
        {parsed.value.blocks.length === 0 ? (
          <div className={css.empty}>{emptyLabel}</div>
        ) : parsed.value.blocks.map((block, idx) => {
          if (block.kind === 'paragraph') {
            return renderParagraph(block, parsed.value.mediaUrls, `p-${String(idx)}`)
          }
          return (
            <table key={`t-${String(idx)}`} className={css.table}>
              <tbody>
                {block.rows.map((row, rIdx) => (
                  <tr key={rIdx}>
                    {row.map((cell, cIdx) => (
                      <td
                        key={cIdx}
                        colSpan={cell.colSpan}
                        className={css.cell}
                        style={cell.fill ? { backgroundColor: cell.fill } : undefined}
                      >
                        {cell.paragraphs.map((p, pIdx) => renderParagraph(p, parsed.value.mediaUrls, `c-${String(rIdx)}-${String(cIdx)}-${String(pIdx)}`))}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )
        })}
      </div>
    </div>
  )
}
