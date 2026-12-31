import fs from 'node:fs'
import path from 'node:path'
import {
  buildHtmlDocument,
  getAssetFormat,
  getAssetContentType,
  getRawEntryUrl,
  getSourceLanguage,
  getStatusFromFolder,
  isBlockedAssetPath,
  isImageAssetFormat,
  normalizeSlug,
  normalizeSlugSegment,
  parseMarkdownDoc,
  parseMetaJson,
  validateDocSlugs,
  type DocRecord,
  type DocSource,
  type DocSourceFile,
  type DocStatus,
  type SlugValidationIssue,
} from './docs.ts'

export interface ScannedDocEntry {
  doc: DocRecord
  location: string
  /** Absolute path for single-file Markdown or HTML docs on local disk. */
  rawFilePath?: string
  /** Absolute paths for companion standalone source files (e.g. <stem>.source.tsx). */
  standaloneSourcePaths?: string[]
  /** Absolute directory path for folder-backed HTML/component bundles on local disk. */
  bundleDir?: string
  /** Inline HTML for repo-bundled `content/` HTML docs so they also work in Worker builds. */
  inlineHtml?: string
}

export type LocalRawResolution =
  | { kind: 'file'; filePath: string; contentType: string; doc: DocRecord }
  | { kind: 'redirect'; location: string }
  | { kind: 'forbidden'; reason: string }
  | { kind: 'not-found' }

const COMPONENT_SOURCE_EXTS = new Set(['.tsx', '.ts', '.jsx', '.css'])
const IGNORED_BUNDLE_RUNTIME_FILES = new Set(['canvas.js', 'annotate.js'])

function isAssetLocation(slugSegments: string[]): boolean {
  return slugSegments.some((segment) => segment.toLowerCase() === 'assets')
}

function readFileIfExists(filePath: string): string | undefined {
  if (!fs.existsSync(filePath)) return undefined
  try {
    return fs.readFileSync(filePath, 'utf-8')
  } catch {
    return undefined
  }
}

function collectComponentSourceFiles(dir: string): DocSourceFile[] {
  const files: DocSourceFile[] = []
  for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!item.isFile() || item.name.startsWith('.')) continue
    if (IGNORED_BUNDLE_RUNTIME_FILES.has(item.name.toLowerCase())) continue
    const ext = path.extname(item.name).toLowerCase()
    if (!COMPONENT_SOURCE_EXTS.has(ext)) continue
    const content = readFileIfExists(path.join(dir, item.name))
    if (content === undefined) continue
    files.push({
      filename: item.name,
      language: getSourceLanguage(item.name),
      content,
    })
  }

  // Prefer .tsx/.jsx primary component files first, then .ts, then .css
  const extRank = (name: string) => {
    const ext = path.extname(name).toLowerCase()
    if (ext === '.tsx') return 0
    if (ext === '.jsx') return 1
    if (ext === '.ts') return 2
    if (ext === '.css') return 3
    return 4
  }

  files.sort((a, b) => {
    const rankDiff = extRank(a.filename) - extRank(b.filename)
    return rankDiff !== 0 ? rankDiff : a.filename.localeCompare(b.filename)
  })
  return files
}

function collectStandaloneSourceFiles(
  dir: string,
  stem: string,
): { files: DocSourceFile[]; paths: string[] } {
  const candidates = [
    `${stem}.source.tsx`,
    `${stem}.source.ts`,
    `${stem}.source.jsx`,
    `${stem}.source.css`,
    `${stem}.tsx`,
    `${stem}.ts`,
    `${stem}.jsx`,
    `${stem}.css`,
  ]
  const files: DocSourceFile[] = []
  const paths: string[] = []
  for (const filename of candidates) {
    const fullPath = path.join(dir, filename)
    const content = readFileIfExists(fullPath)
    if (content !== undefined) {
      files.push({
        filename,
        language: getSourceLanguage(filename),
        content,
      })
      paths.push(fullPath)
    }
  }
  return { files, paths }
}

export function scanDocsDir(dir: string, source: DocSource): ScannedDocEntry[] {
  if (!fs.existsSync(dir)) return []
  const resolvedRoot = path.resolve(dir)
  const entries: ScannedDocEntry[] = []

  function walk(
    currentDir: string,
    slugSegments: string[],
    defaultStatus: DocStatus | undefined,
    isRoot: boolean,
  ) {
    const items = fs.readdirSync(currentDir, { withFileTypes: true })
    const fileNames = new Set(
      items.filter((i) => i.isFile()).map((i) => i.name.toLowerCase()),
    )

    // Case A: Component folder (contains preview.html)
    if (!isRoot && fileNames.has('preview.html')) {
      const slug = normalizeSlug(slugSegments.join('/'))
      if (slug) {
        const previewPath = path.join(currentDir, 'preview.html')
        const html = readFileIfExists(previewPath) ?? ''
        const metaRaw = readFileIfExists(path.join(currentDir, 'meta.json'))
        const meta = metaRaw ? parseMetaJson(metaRaw) : null
        const readme =
          readFileIfExists(path.join(currentDir, 'README.md')) ??
          readFileIfExists(path.join(currentDir, 'readme.md'))
        const sourceFiles = collectComponentSourceFiles(currentDir)

        const doc = buildHtmlDocument({
          slug,
          html,
          meta,
          readme,
          sourceFiles,
          source,
          defaultType: 'asset',
          defaultStatus,
          isBundle: true,
          entryFile: 'preview.html',
          assetFormat: getAssetFormat(sourceFiles[0]?.filename ?? '') ?? 'html',
        })

        entries.push({
          doc,
          location: path.relative(resolvedRoot, currentDir) || '.',
          bundleDir: currentDir,
          ...(source === 'content' ? { inlineHtml: html } : {}),
        })
      }
      // Do not recurse inside component folders; their README.md & preview.html belong to the component.
      return
    }

    // Case B: HTML / Taste bundle folder (contains index.html)
    const isHtmlBundle = !isRoot && fileNames.has('index.html')
    if (isHtmlBundle) {
      const slug = normalizeSlug(slugSegments.join('/'))
      if (slug) {
        const indexPath = path.join(currentDir, 'index.html')
        const html = readFileIfExists(indexPath) ?? ''
        const metaRaw = readFileIfExists(path.join(currentDir, 'meta.json'))
        const meta = metaRaw ? parseMetaJson(metaRaw) : null

        const doc = buildHtmlDocument({
          slug,
          html,
          meta,
          source,
          defaultType: isAssetLocation(slugSegments)
            ? 'asset'
            : slugSegments.at(-1)?.toLowerCase() === 'canvas' ||
                fileNames.has('canvas.js')
              ? 'canvas'
              : 'deck',
          defaultStatus,
          isBundle: true,
          entryFile: 'index.html',
          ...(isAssetLocation(slugSegments) ? { assetFormat: 'html' } : {}),
        })

        entries.push({
          doc,
          location: path.relative(resolvedRoot, currentDir) || '.',
          bundleDir: currentDir,
          ...(source === 'content' ? { inlineHtml: html } : {}),
        })
      }
    }

    // Collect HTML stems in this directory so standalone files don't double-register with companion files
    const htmlStems = new Set(
      items
        .filter(
          (i) =>
            i.isFile() &&
            (i.name.toLowerCase().endsWith('.html') ||
              i.name.toLowerCase().endsWith('.htm')),
        )
        .map((i) => i.name.slice(0, -path.extname(i.name).length).toLowerCase()),
    )

    for (const item of items) {
      if (item.name.startsWith('.')) continue
      const fullPath = path.join(currentDir, item.name)

      if (item.isDirectory()) {
        if (item.name.toLowerCase() === 'feedback') continue

        // Strip top-level staging/status folders (drafts/, public/, unlisted/, gated/) from URL slugs
        if (isRoot) {
          const folderStatus = getStatusFromFolder(item.name)
          if (folderStatus) {
            walk(fullPath, [], folderStatus, false)
            continue
          }
        }

        const seg = normalizeSlugSegment(item.name)
        if (!seg) continue
        walk(fullPath, [...slugSegments, seg], defaultStatus, false)
        continue
      }

      if (!item.isFile()) continue

      // Inside an HTML bundle folder, sibling files (v1.html, decisions.md, canvas.js) belong to the bundle,
      // not as separate top-level documents. Only subdirectories (e.g. design-system/, components/) are walked.
      if (isHtmlBundle) continue

      const lower = item.name.toLowerCase()

      // Ignore root README.md in LOCAL_DOCS_DIR / content/
      if (isRoot && lower === 'readme.md') continue

      if (lower.endsWith('.html') || lower.endsWith('.htm')) {
        const assetFormat = lower.endsWith('.htm') ? 'htm' : 'html'
        const stem = item.name.slice(0, -path.extname(item.name).length)
        const seg = normalizeSlugSegment(stem)
        const slug = normalizeSlug([...slugSegments, seg].join('/'))
        if (!slug) continue

        const html = readFileIfExists(fullPath) ?? ''
        const metaRaw = readFileIfExists(path.join(currentDir, `${stem}.meta.json`))
        const meta = metaRaw ? parseMetaJson(metaRaw) : null
        const { files: sourceFiles, paths: standaloneSourcePaths } =
          collectStandaloneSourceFiles(currentDir, stem)
        const assetFormatValue = isAssetLocation(slugSegments) ? assetFormat : undefined
        const defaultType = assetFormatValue
          ? 'asset'
          : sourceFiles.length > 0
            ? 'asset'
            : 'deck'

        const doc = buildHtmlDocument({
          slug,
          html,
          meta,
          sourceFiles,
          source,
          defaultType,
          defaultStatus,
          isBundle: false,
          assetFormat:
            assetFormatValue ?? (defaultType === 'asset' ? assetFormat : undefined),
        })

        entries.push({
          doc,
          location: path.relative(resolvedRoot, fullPath),
          rawFilePath: fullPath,
          ...(standaloneSourcePaths.length > 0 ? { standaloneSourcePaths } : {}),
          ...(source === 'content' ? { inlineHtml: html } : {}),
        })
        continue
      }

      const assetFormat = getAssetFormat(item.name)
      const assetStem =
        assetFormat === undefined
          ? ''
          : item.name.slice(0, -(assetFormat.length + 1)).toLowerCase()
      const htmlCompanionStem = assetStem.replace(/\.source$/, '')
      if (
        ['tsx', 'ts', 'jsx', 'css'].includes(assetFormat ?? '') &&
        htmlStems.has(htmlCompanionStem)
      ) {
        continue
      }
      const isStandaloneAsset =
        assetFormat !== undefined &&
        assetFormat !== 'html' &&
        assetFormat !== 'htm' &&
        (isAssetLocation(slugSegments) ||
          fileNames.has(
            `${item.name.slice(0, -assetFormat.length - 1)}.meta.json`.toLowerCase(),
          ))

      if (isStandaloneAsset) {
        const stem = item.name.slice(0, -(assetFormat.length + 1))
        const slug = normalizeSlug([...slugSegments, stem].join('/'))
        if (!slug) continue

        const fullPath = path.join(currentDir, item.name)
        const metaRaw = readFileIfExists(path.join(currentDir, `${stem}.meta.json`))
        const meta = metaRaw ? parseMetaJson(metaRaw) : null
        const content = readFileIfExists(fullPath) ?? ''
        const isImage = isImageAssetFormat(assetFormat)
        const doc = buildHtmlDocument({
          slug,
          html: assetFormat === 'html' ? content : undefined,
          meta,
          sourceFiles:
            isImage
              ? undefined
              : [
                  {
                    filename: item.name,
                    language: getSourceLanguage(item.name),
                    content,
                  },
                ],
          source,
          defaultType: 'asset',
          defaultStatus,
          isBundle: false,
          assetFormat,
        })

        entries.push({
          doc,
          location: path.relative(resolvedRoot, fullPath),
          rawFilePath: fullPath,
        })
        continue
      }

      if (lower.endsWith('.md')) {
        const stem = item.name.slice(0, -3)
        // If a standalone .html has the exact same stem, don't duplicate
        if (htmlStems.has(stem.toLowerCase())) continue

        const seg = normalizeSlugSegment(stem)
        const slug = normalizeSlug([...slugSegments, seg].join('/'))
        if (!slug) continue

        const raw = readFileIfExists(fullPath)
        if (raw === undefined) continue
        const doc = parseMarkdownDoc(slug, raw, source, {
          status: defaultStatus,
        })

        entries.push({
          doc,
          location: path.relative(resolvedRoot, fullPath),
          rawFilePath: fullPath,
        })
      }
    }
  }

  walk(resolvedRoot, [], undefined, true)
  return entries
}

export function scanAndValidateLocalDocs(options: {
  contentDir: string
  localDocsDir: string | null
  isBuild: boolean
}): {
  entries: ScannedDocEntry[]
  issues: SlugValidationIssue[]
} {
  const { contentDir, localDocsDir, isBuild } = options
  const allEntries: ScannedDocEntry[] = []

  const contentEntries = scanDocsDir(contentDir, 'content')
  allEntries.push(...contentEntries)

  // Only load LOCAL_DOCS_DIR during dev/checks, never during production builds.
  if (!isBuild && localDocsDir) {
    const localEntries = scanDocsDir(localDocsDir, 'local')
    allEntries.push(...localEntries)
  }

  const issues = validateDocSlugs(
    allEntries.map((entry) => ({
      slug: entry.doc.slug,
      location: `${entry.doc.source}:${entry.location}`,
    })),
  )

  // Deduplicate by slug (later source wins, e.g. local over content, while issues still report duplicates)
  const deduped = new Map<string, ScannedDocEntry>()
  for (const entry of allEntries) {
    deduped.set(entry.doc.slug, entry)
  }

  return {
    entries: Array.from(deduped.values()),
    issues,
  }
}

export function resolveLocalRawRequest(
  rawSplat: string,
  entries: ScannedDocEntry[],
  options: { allowSource?: boolean; rawBasePath?: string } = {},
): LocalRawResolution {
  const { allowSource = true, rawBasePath = '/raw' } = options
  let decoded: string
  try {
    decoded = rawSplat
      .split('/')
      .map((part) => decodeURIComponent(part))
      .join('/')
  } catch {
    return { kind: 'not-found' }
  }

  const trimmed = decoded.replace(/^\/+/, '')
  const withoutTrailingSlash = trimmed.replace(/\/+$/, '')
  if (!withoutTrailingSlash) return { kind: 'not-found' }

  // 1. Exact match to a doc slug
  const exact = entries.find((entry) => entry.doc.slug === withoutTrailingSlash)
  if (exact) {
    if (exact.doc.type === 'doc') return { kind: 'not-found' }
    if (exact.doc.isBundle) {
      return { kind: 'redirect', location: getRawEntryUrl(exact.doc, rawBasePath) }
    }
    if (exact.rawFilePath && fs.existsSync(exact.rawFilePath)) {
      return {
        kind: 'file',
        filePath: exact.rawFilePath,
        contentType: 'text/html; charset=utf-8',
        doc: exact.doc,
      }
    }
    return { kind: 'not-found' }
  }

  const standaloneAsset = entries.find(
    (entry) =>
      entry.doc.type === 'asset' &&
      entry.doc.assetFormat &&
      withoutTrailingSlash === `${entry.doc.slug}.${entry.doc.assetFormat}` &&
      entry.rawFilePath,
  )
  if (standaloneAsset?.rawFilePath) {
    return {
      kind: 'file',
      filePath: standaloneAsset.rawFilePath,
      contentType: getAssetContentType(standaloneAsset.rawFilePath),
      doc: standaloneAsset.doc,
    }
  }

  // 2. Longest matching bundle slug prefix (e.g. making-software/components/reading-toolbar/preview.html)
  const bundleMatches = entries
    .filter(
      (entry) =>
        entry.doc.isBundle &&
        entry.bundleDir &&
        trimmed.startsWith(`${entry.doc.slug}/`),
    )
    .sort((a, b) => b.doc.slug.length - a.doc.slug.length)

  const owner = bundleMatches[0]
  if (!owner || !owner.bundleDir) {
    return { kind: 'not-found' }
  }

  const assetPath = trimmed.slice(owner.doc.slug.length + 1)
  if (isBlockedAssetPath(assetPath, { allowSource })) {
    return { kind: 'forbidden', reason: `Blocked asset path: ${assetPath}` }
  }

  const resolvedBundleRoot = path.resolve(owner.bundleDir)
  const resolvedTarget = path.resolve(resolvedBundleRoot, assetPath)

  // Strict containment check prevents any path traversal
  if (
    resolvedTarget !== resolvedBundleRoot &&
    !resolvedTarget.startsWith(resolvedBundleRoot + path.sep)
  ) {
    return { kind: 'forbidden', reason: 'Path traversal denied' }
  }

  if (!fs.existsSync(resolvedTarget) || !fs.statSync(resolvedTarget).isFile()) {
    return { kind: 'not-found' }
  }

  return {
    kind: 'file',
    filePath: resolvedTarget,
    contentType: getAssetContentType(resolvedTarget),
    doc: owner.doc,
  }
}
