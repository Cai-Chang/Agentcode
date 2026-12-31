/** Archive (ZIP) preview copy across supported UI locales. */
export const zh = {
  title: '压缩包预览',
  summary: '共 {count} 个文件 · 解压总大小 {size}',
  filterPlaceholder: '筛选包内文件名...',
  empty: '压缩包内暂无文件',
  noMatch: '没有匹配的文件',
  invalid: '无法解析此压缩包：{message}',
  binaryNotice: '该条目为二进制文件（{size}），暂不支持直接展开文本。',
  truncatedNotice: '仅预览前 200 KB 内容',
  selectHint: '点击左侧或上方列表中的文件可预览内容',
  docxDetected: '检测到这是一个 Word (.docx) 文档结构包',
  viewAsDocx: '查看 Word 正文',
  viewAsFiles: '返回文件列表',
  backToList: '返回列表',
  emptyDocx: '文档内容为空',
} satisfies Record<string, string>

/** Archive preview locale keys. */
export type ArchivePreviewKey = keyof typeof zh

/** English translations checked against the Chinese key set. */
export const en: Record<ArchivePreviewKey, string> = {
  title: 'Archive preview',
  summary: '{count} files · {size} uncompressed',
  filterPlaceholder: 'Filter files in archive...',
  empty: 'This archive is empty',
  noMatch: 'No matching files',
  invalid: 'Unable to open this archive: {message}',
  binaryNotice: 'Binary file ({size}); inline text preview is unavailable.',
  truncatedNotice: 'Showing the first 200 KB',
  selectHint: 'Select a file to preview its contents',
  docxDetected: 'This archive has a Word (.docx) document structure',
  viewAsDocx: 'Preview as Word',
  viewAsFiles: 'Back to files',
  backToList: 'Back to list',
  emptyDocx: 'Document is empty',
}

/** Fallback locales matching the English key set. */
export const ja: Record<ArchivePreviewKey, string> = { ...en }
export const es: Record<ArchivePreviewKey, string> = { ...en }
export const fr: Record<ArchivePreviewKey, string> = { ...en }
export const de: Record<ArchivePreviewKey, string> = { ...en }
export const ru: Record<ArchivePreviewKey, string> = { ...en }
export const pt: Record<ArchivePreviewKey, string> = { ...en }
