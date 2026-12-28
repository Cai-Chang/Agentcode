#!/usr/bin/env node
/**
 * Full-workspace and external-plugin package rescope tool:
 *   @deepseek-ai/dsh-*               -> @bld/bld-*
 *   @deepseek-ai/dsh                 -> @bld/bld
 *   @deepseek-ai/<workspace-pkg>     -> @bld/<workspace-pkg>
 *
 * External npm packages that are NOT part of this workspace
 * (specifically @deepseek-ai/libreoffice-kit and its platform binaries)
 * are strictly preserved untouched.
 *
 * Usage:
 *   node scripts/rescope-to-bld.mjs --dry-run
 *   node scripts/rescope-to-bld.mjs
 *   node scripts/rescope-to-bld.mjs --external <path/to/plugin-dir> [--dry-run]
 */

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(__dirname, '..')

const SKIP_DIRS = new Set([
  '.git',
  'node_modules',
  'lib',
  'dist',
  '.desktop-build',
  '.vite',
  '.turbo',
  'coverage',
  '.next',
  '.nuxt',
  '__pycache__',
])

const SKIP_FILES = new Set([
  'pnpm-lock.yaml',
  'package-lock.json',
  'yarn.lock',
])

const SKIP_REL_PATHS = new Set([
  'scripts/rescope-to-bld.mjs',
  'packages/client/ui-plugin-manager/src/client/brand-sanitize.ts',
])

const SKIP_REL_PREFIXES = [
  'branding/',
  '.agents/notes/archived/',
]

const BINARY_EXTS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico', '.icns', '.bmp', '.tiff',
  '.woff', '.woff2', '.ttf', '.otf', '.eot',
  '.pdf', '.zip', '.tgz', '.gz', '.tar', '.7z', '.rar', '.br',
  '.node', '.dll', '.exe', '.dylib', '.so', '.a', '.o', '.obj', '.pdb', '.lib',
  '.mp3', '.mp4', '.wav', '.webm', '.ogg', '.flac', '.mov', '.avi',
  '.sqlite', '.sqlite3', '.db', '.wasm', '.bin', '.dat', '.pack', '.idx',
  '.docx', '.xlsx', '.pptx',
])

const PRESERVED_PATTERNS = [
  /@deepseek-ai\/libreoffice-kit(?:-[a-z0-9-]+)?/g,
  /@deepseek-ai\\\/libreoffice-kit(?:-[a-z0-9-]+)?/g,
  /@deepseek-ai\\\\libreoffice-kit(?:-[a-z0-9-]+)?/g,
  /deepseek-ai-libreoffice-kit(?:-[a-z0-9-]+)?/g,
]

function mapPackageName(name) {
  if (name === '@deepseek-ai/libreoffice-kit' || name.startsWith('@deepseek-ai/libreoffice-kit-')) {
    return name
  }
  if (name === '@deepseek-ai/dsh') {
    return '@bld/bld'
  }
  if (name.startsWith('@deepseek-ai/dsh-')) {
    return '@bld/bld-' + name.slice('@deepseek-ai/dsh-'.length)
  }
  if (name.startsWith('@deepseek-ai/')) {
    return '@bld/' + name.slice('@deepseek-ai/'.length)
  }
  return name
}

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function discoverWorkspacePackages(rootDir) {
  const pkgMap = new Map()
  function scan(dir) {
    let entries
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const ent of entries) {
      if (ent.isDirectory()) {
        if (SKIP_DIRS.has(ent.name)) continue
        scan(path.join(dir, ent.name))
      } else if (ent.name === 'package.json') {
        const pkgPath = path.join(dir, ent.name)
        try {
          const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'))
          if (typeof pkg.name === 'string' && pkg.name.startsWith('@deepseek-ai/')) {
            const mapped = mapPackageName(pkg.name)
            if (mapped !== pkg.name) {
              pkgMap.set(pkg.name, mapped)
            }
          }
        } catch {
          // ignore malformed package.json fixtures
        }
      }
    }
  }
  scan(rootDir)
  return pkgMap
}

function buildTransformer(pkgMap) {
  // Single-pass lookup regexes instead of looping 950+ regexes per file.
  const escapedLookup = new Map()
  for (const [oldName, newName] of pkgMap) {
    escapedLookup.set(oldName.replace('/', '\\/'), newName.replace('/', '\\/'))
  }
  const exactPattern = new RegExp(
    '@deepseek-ai/([a-z0-9-]+)',
    'g',
  )
  const escapedPattern = new RegExp(
    '@deepseek-ai\\\\/([a-z0-9-]+)',
    'g',
  )

  return function transformContent(content) {
    if (!content.includes('@deepseek-ai') && !content.includes('deepseek-ai-dsh') && !content.includes('deepseek-ai-cordis')) {
      return content
    }

    // 1. Protect preserved external packages (@deepseek-ai/libreoffice-kit*)
    const placeholders = []
    let out = content
    for (const pat of PRESERVED_PATTERNS) {
      out = out.replace(pat, (match) => {
        const token = `__BLD_PRESERVE_${placeholders.length}__`
        placeholders.push([token, match])
        return token
      })
    }

    // 2. Replace exact known workspace package names in a single pass
    out = out.replace(exactPattern, (match) => pkgMap.get(match) ?? match)
    out = out.replace(escapedPattern, (match) => escapedLookup.get(match) ?? match)

    // 3. Replace dynamic prefixes, regexes, join() pairs, Windows paths, and tsconfig wildcards
    out = out
      // Multi-argument join(..., '@deepseek-ai', 'dsh-...') / ('@deepseek-ai', 'dsh') / ('@deepseek-ai', 'cordis...')
      .replace(/(['"`])@deepseek-ai\1(\s*,\s*)(['"`])dsh-([a-z0-9-]+)\3/g, '$1@bld$1$2$3bld-$4$3')
      .replace(/(['"`])@deepseek-ai\1(\s*,\s*)(['"`])dsh\3/g, '$1@bld$1$2$3bld$3')
      .replace(/(['"`])@deepseek-ai\1(\s*,\s*)(['"`])(cordis(?:-[a-z0-9-]+)?|cosmokit|schemastery|node-addon-system(?:-[a-z0-9-]+)?)\3/g, '$1@bld$1$2$3$4$3')
      // node_modules/@deepseek-ai and join(..., 'node_modules', '@deepseek-ai')
      .replace(/node_modules\/@deepseek-ai(?![a-z0-9-])/g, 'node_modules/@bld')
      .replace(/node_modules\\@deepseek-ai(?![a-z0-9-])/g, 'node_modules\\@bld')
      .replace(/(['"`])node_modules\1(\s*,\s*)(['"`])@deepseek-ai\3/g, '$1node_modules$1$2$3@bld$3')
      // Single-backslash Windows paths (e.g. .cmd, docs, raw strings)
      .replace(/@deepseek-ai\\dsh-/g, '@bld\\bld-')
      .replace(/@deepseek-ai\\dsh(?![a-z0-9-])/g, '@bld\\bld')
      .replace(/@deepseek-ai\\cordis-/g, '@bld\\cordis-')
      .replace(/@deepseek-ai\\cordis(?![a-z0-9-])/g, '@bld\\cordis')
      .replace(/@deepseek-ai\\node-addon-system/g, '@bld\\node-addon-system')
      // Forward-slash and escaped-slash prefixes
      .replace(/@deepseek-ai\/dsh-/g, '@bld/bld-')
      .replace(/@deepseek-ai\\\/dsh-/g, '@bld\\/bld-')
      .replace(/@deepseek-ai\\\\dsh-/g, '@bld\\\\bld-')
      .replace(/@deepseek-ai\/dsh(?![a-z0-9-])/g, '@bld/bld')
      .replace(/@deepseek-ai\\\/dsh(?![a-z0-9-])/g, '@bld\\/bld')
      .replace(/@deepseek-ai\/cordis-/g, '@bld/cordis-')
      .replace(/@deepseek-ai\\\/cordis-/g, '@bld\\/cordis-')
      .replace(/@deepseek-ai\/cordis(?![a-z0-9-])/g, '@bld/cordis')
      .replace(/@deepseek-ai\\\/cordis(?![a-z0-9-])/g, '@bld\\/cordis')
      .replace(/@deepseek-ai\/cosmokit(?![a-z0-9-])/g, '@bld/cosmokit')
      .replace(/@deepseek-ai\/schemastery(?![a-z0-9-])/g, '@bld/schemastery')
      .replace(/@deepseek-ai\/node-addon-system/g, '@bld/node-addon-system')
      .replace(/@deepseek-ai\\\/node-addon-system/g, '@bld\\/node-addon-system')
      .replace(/@deepseek-ai\/\*/g, '@bld/*')
      .replace(/@deepseek-ai\\\/\*/g, '@bld\\/*')
      .replace(/(['"`])@deepseek-ai\/\1/g, '$1@bld/$1')
      .replace(/(['"`])@deepseek-ai\/(?=[$'"}`])/g, '$1@bld/')
      .replace(/([/(^])@deepseek-ai\\\//g, '$1@bld\\/')
      .replace(/@deepseek-ai%2fdsh-/gi, '@bld%2fbld-')
      .replace(/deepseek-ai-dsh-/g, 'bld-bld-')
      .replace(/deepseek-ai-cordis-/g, 'bld-cordis-')
      .replace(/deepseek-ai-node-addon-system/g, 'bld-node-addon-system')

    // 4. Restore preserved external packages
    for (let i = placeholders.length - 1; i >= 0; i--) {
      const [token, original] = placeholders[i]
      out = out.split(token).join(original)
    }

    return out
  }
}

function shouldSkipRelPath(relPosix) {
  if (SKIP_REL_PATHS.has(relPosix)) return true
  for (const prefix of SKIP_REL_PREFIXES) {
    if (relPosix.startsWith(prefix)) return true
  }
  return false
}

const EXTERNAL_SKIP_DIRS = new Set([
  '.git',
  'node_modules',
  '__pycache__',
])

function collectFiles(targetRoot, isExternal) {
  const files = []
  const skipDirs = isExternal ? EXTERNAL_SKIP_DIRS : SKIP_DIRS
  function walk(dir) {
    let entries
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const ent of entries) {
      const fullPath = path.join(dir, ent.name)
      if (ent.isDirectory()) {
        if (skipDirs.has(ent.name)) continue
        if (!isExternal) {
          const relPosix = path.relative(targetRoot, fullPath).replace(/\\/g, '/') + '/'
          if (shouldSkipRelPath(relPosix)) continue
        }
        walk(fullPath)
      } else if (ent.isFile()) {
        if (SKIP_FILES.has(ent.name)) continue
        const ext = path.extname(ent.name).toLowerCase()
        if (BINARY_EXTS.has(ext)) continue
        if (!isExternal) {
          const relPosix = path.relative(targetRoot, fullPath).replace(/\\/g, '/')
          if (shouldSkipRelPath(relPosix)) continue
        }
        files.push(fullPath)
      }
    }
  }
  walk(targetRoot)
  return files
}

function main() {
  const args = process.argv.slice(2)
  const dryRun = args.includes('--dry-run')
  const extIdx = args.indexOf('--external')
  const isExternal = extIdx !== -1
  const targetRoot = isExternal
    ? path.resolve(args[extIdx + 1] || '')
    : REPO_ROOT

  if (isExternal && (!args[extIdx + 1] || !fs.existsSync(targetRoot))) {
    console.error('Usage: node scripts/rescope-to-bld.mjs --external <existing-plugin-dir> [--dry-run]')
    process.exit(1)
  }

  const pkgMap = discoverWorkspacePackages(REPO_ROOT)
  if (isExternal) {
    const extPkgMap = discoverWorkspacePackages(targetRoot)
    for (const [k, v] of extPkgMap) pkgMap.set(k, v)
  }

  console.log(`[rescope-to-bld] Discovered ${pkgMap.size} workspace @deepseek-ai/* packages to map -> @bld/*`)
  console.log(`[rescope-to-bld] Target: ${targetRoot} (${dryRun ? 'DRY RUN' : 'APPLY'})`)

  const transform = buildTransformer(pkgMap)
  const files = collectFiles(targetRoot, isExternal)

  let changedCount = 0
  const remainingDeepseek = []

  for (const filePath of files) {
    let raw
    try {
      raw = fs.readFileSync(filePath, 'utf8')
    } catch {
      continue
    }
    if (raw.includes('\u0000')) continue // skip binary files without known ext

    const next = transform(raw)
    if (next !== raw) {
      changedCount++
      if (!dryRun) {
        fs.writeFileSync(filePath, next, 'utf8')
      }
    }

    // Audit any non-libreoffice-kit @deepseek-ai occurrences remaining
    if (next.includes('@deepseek-ai')) {
      const rel = path.relative(targetRoot, filePath).replace(/\\/g, '/')
      const lines = next.split(/\r?\n/)
      lines.forEach((line, idx) => {
        if (line.includes('@deepseek-ai') && !line.includes('libreoffice-kit')) {
          remainingDeepseek.push(`${rel}:${idx + 1}: ${line.trim().slice(0, 140)}`)
        }
      })
    }
  }

  console.log(`[rescope-to-bld] Scanned ${files.length} text files; ${dryRun ? 'would modify' : 'modified'} ${changedCount} files.`)
  console.log(`[rescope-to-bld] Remaining non-libreoffice-kit @deepseek-ai lines: ${remainingDeepseek.length}`)
  if (remainingDeepseek.length > 0) {
    console.log(remainingDeepseek.slice(0, 150).join('\n'))
    if (remainingDeepseek.length > 150) {
      console.log(`... and ${remainingDeepseek.length - 150} more lines.`)
    }
  }
}

main()
