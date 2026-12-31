/** Built-in browser-side ZIP archive explorer and inline entry previewer. */
import { useEffect, useMemo, useState, type ChangeEvent, type ReactNode } from 'react'
import { unzipSync } from 'fflate'
import type { PropsLocale } from '@bld/bld-client-ui-slots/client'
import type { DocumentPreviewProps } from '../document/contract.ts'
import { DocxXmlView } from '../office/docx-xml.tsx'
import css from './ArchiveBody.module.css'

const MAX_TEXT_PREVIEW_BYTES = 200 * 1024
const IMAGE_RE = /\.(?:png|jpe?g|gif|webp|bmp|svg)$/i
const TEXT_RE = new RegExp(
  '\\.(?:txt|md|json|ya?ml|xml|csv|tsv|html?|css|js|jsx|ts|tsx|mjs|cjs|py|sh|ps1|bat|cmd|sql|ini|conf|log|toml|env|gitignore)$',
  'i',
)
const BINARY_RE = /\.(?:exe|dll|so|dylib|bin|pdf|docx?|xlsx?|pptx?|zip|tar|gz|7z|rar|mp3|mp4|wav|woff2?|ttf|otf)$/i

interface ArchiveEntry {
  readonly path: string
  readonly bytes: Uint8Array
}

function formatBytes(n: number): string {
  if (n < 1024) return `${String(n)} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / 1024 / 1024).toFixed(2)} MB`
}

function imageMime(path: string): string {
  const lower = path.toLowerCase()
  if (lower.endsWith('.png')) return 'image/png'
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg'
  if (lower.endsWith('.gif')) return 'image/gif'
  if (lower.endsWith('.webp')) return 'image/webp'
  if (lower.endsWith('.bmp')) return 'image/bmp'
  if (lower.endsWith('.svg')) return 'image/svg+xml'
  return 'application/octet-stream'
}

function looksLikeText(path: string, bytes: Uint8Array): boolean {
  if (TEXT_RE.test(path)) return true
  const sampleLen = Math.min(bytes.byteLength, 2048)
  if (sampleLen === 0) return true
  let nulCount = 0
  for (let i = 0; i < sampleLen; i++) {
    if (bytes[i] === 0) nulCount++
  }
  return nulCount === 0 && !IMAGE_RE.test(path) && !BINARY_RE.test(path)
}

/** Complete props for the builtin ZIP archive body. */
export type ArchiveBodyProps = DocumentPreviewProps & PropsLocale<'sidebarArchive'>

/**
 * Render an interactive ZIP archive explorer with inline text/image/Word-package preview.
 * @param props - Document bytes content and localized copy helper.
 * @returns Archive explorer view.
 */
export function ArchiveBody({ content, t }: ArchiveBodyProps): ReactNode {
  const [filter, setFilter] = useState('')
  const [selectedPath, setSelectedPath] = useState<string | null>(null)
  const [docxMode, setDocxMode] = useState(false)

  const rawBytes = content.kind === 'bytes' ? content.data : null

  const unpacked = useMemo(() => {
    if (!rawBytes) return null
    try {
      const files = unzipSync(rawBytes)
      const entries: ArchiveEntry[] = Object.entries(files)
        .filter(([p]) => !p.endsWith('/'))
        .map(([p, bytes]) => ({ path: p, bytes }))
        .sort((a, b) => a.path.localeCompare(b.path))
      const totalBytes = entries.reduce((sum, e) => sum + e.bytes.byteLength, 0)
      const hasWordDoc = entries.some(e => e.path.toLowerCase() === 'word/document.xml')
      return { ok: true as const, entries, totalBytes, hasWordDoc }
    } catch (error) {
      return { ok: false as const, message: error instanceof Error ? error.message : String(error) }
    }
  }, [rawBytes])

  const selectedEntry = useMemo(() => {
    if (!unpacked?.ok || !selectedPath) return null
    return unpacked.entries.find(e => e.path === selectedPath) ?? null
  }, [unpacked, selectedPath])

  const imageUrl = useMemo(() => {
    if (!selectedEntry || !IMAGE_RE.test(selectedEntry.path)) return null
    const copy = new Uint8Array(selectedEntry.bytes.byteLength)
    copy.set(selectedEntry.bytes)
    return URL.createObjectURL(new Blob([copy], { type: imageMime(selectedEntry.path) }))
  }, [selectedEntry])

  useEffect(() => {
    if (!imageUrl) return
    return () => { URL.revokeObjectURL(imageUrl) }
  }, [imageUrl])

  if (!rawBytes || !unpacked) return null
  if (!unpacked.ok) {
    return <div className={css.empty}>{t('invalid', { message: unpacked.message })}</div>
  }

  if (docxMode && unpacked.hasWordDoc) {
    return (
      <div className={css.root}>
        <div className={css.docxBanner}>
          <span>{t('docxDetected')}</span>
          <button type="button" className={css.secondaryBtn} onClick={() => { setDocxMode(false) }}>
            {t('viewAsFiles')}
          </button>
        </div>
        <div style={{ flex: 1, minHeight: 0 }}>
          <DocxXmlView data={rawBytes} emptyLabel={t('emptyDocx')} />
        </div>
      </div>
    )
  }

  const normalizedFilter = filter.trim().toLowerCase()
  const filtered = normalizedFilter
    ? unpacked.entries.filter(e => e.path.toLowerCase().includes(normalizedFilter))
    : unpacked.entries

  return (
    <div className={css.root}>
      <div className={css.toolbar}>
        <span className={css.summary}>
          {t('summary', { count: String(unpacked.entries.length), size: formatBytes(unpacked.totalBytes) })}
        </span>
        <input
          className={css.filter}
          placeholder={t('filterPlaceholder')}
          value={filter}
          onChange={(e: ChangeEvent<HTMLInputElement>) => { setFilter(e.target.value) }}
        />
      </div>

      {unpacked.hasWordDoc && (
        <div className={css.docxBanner}>
          <span>{t('docxDetected')}</span>
          <button type="button" className={css.actionBtn} onClick={() => { setDocxMode(true) }}>
            {t('viewAsDocx')}
          </button>
        </div>
      )}

      <div className={css.body}>
        {selectedEntry ? (
          <div>
            <div className={css.previewHeader}>
              <span className={css.previewTitle}>{selectedEntry.path} ({formatBytes(selectedEntry.bytes.byteLength)})</span>
              <button type="button" className={css.secondaryBtn} onClick={() => { setSelectedPath(null) }}>
                {t('backToList')}
              </button>
            </div>
            {imageUrl ? (
              <div className={css.imageBox}>
                <img src={imageUrl} alt={selectedEntry.path} />
              </div>
            ) : looksLikeText(selectedEntry.path, selectedEntry.bytes) ? (
              <>
                {selectedEntry.bytes.byteLength > MAX_TEXT_PREVIEW_BYTES && (
                  <div className={css.summary} style={{ marginBottom: 6 }}>{t('truncatedNotice')}</div>
                )}
                <pre className={css.codeBox}>
                  {new TextDecoder('utf-8', { fatal: false }).decode(selectedEntry.bytes.subarray(0, MAX_TEXT_PREVIEW_BYTES))}
                </pre>
              </>
            ) : (
              <div className={css.empty}>{t('binaryNotice', { size: formatBytes(selectedEntry.bytes.byteLength) })}</div>
            )}
          </div>
        ) : unpacked.entries.length === 0 ? (
          <div className={css.empty}>{t('empty')}</div>
        ) : filtered.length === 0 ? (
          <div className={css.empty}>{t('noMatch')}</div>
        ) : (
          <div className={css.list}>
            {filtered.map(entry => (
              <button
                key={entry.path}
                type="button"
                className={css.row}
                onClick={() => { setSelectedPath(entry.path) }}
              >
                <span className={css.rowName}>{entry.path}</span>
                <span className={css.rowSize}>{formatBytes(entry.bytes.byteLength)}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
