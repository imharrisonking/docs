import fs from 'node:fs'
import path from 'node:path'
import {
  getAssetContentType,
  isBlockedAssetPath,
  isGatedStatus,
  isValidSlug,
  tryParseStatus,
  validateDocSlugs,
  type DocStatus,
  type DocType,
} from './docs.ts'
import type { ScannedDocEntry } from './local-docs.node.ts'

export class NotImplementedError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'NotImplementedError'
  }
}

export interface RemoteDocState {
  slug: string
  status: DocStatus
  r2Key?: string
  isBundle?: boolean
}

export interface UploadFileSpec {
  r2Key: string
  localPath: string
  contentType: string
  sizeBytes: number
}

export interface ExcludedFile {
  relativePath: string
  reason: string
}

export interface D1DocUpsertValues {
  slug: string
  title: string
  description: string | null
  type: DocType
  assetFormat: string | null
  r2Key: string
  isBundle: boolean
  entryFile: string | null
  sourceFilenames: string[]
  status: DocStatus
  tags: string[]
  docDate: string | null
  updatedAt: string
}

export interface UploadPlan {
  slug: string
  title: string
  type: DocType
  bucketName: string
  files: UploadFileSpec[]
  excluded: ExcludedFile[]
  d1Row: D1DocUpsertValues
  isFirstUpload: boolean
  studioUrl: string
  liveUrl: string
}

export interface StatusPlan {
  slug: string
  status: 'draft' | 'unlisted' | 'public'
  studioUrl: string
  liveUrl: string
}

export function parseTargetStatus(raw: string): DocStatus | null {
  return tryParseStatus(raw) ?? null
}

/**
 * Resolves a CLI target argument to a scanned local document entry.
 * Accepts either a slug (e.g. `making-software/components/reading-toolbar`)
 * or a filesystem path (relative to cwd or docsDir).
 */
export function resolveTargetDoc(
  target: string,
  entries: ScannedDocEntry[],
  options: { cwd?: string; docsDir?: string | null } = {},
): ScannedDocEntry | null {
  const cleanedSlug = target.trim().replace(/^\/+|\/+$/g, '')
  const bySlug = entries.find((entry) => entry.doc.slug === cleanedSlug)
  if (bySlug) return bySlug

  const candidatePaths = new Set<string>()
  const cwd = options.cwd ?? process.cwd()
  candidatePaths.add(path.resolve(cwd, target))
  if (options.docsDir) {
    candidatePaths.add(path.resolve(options.docsDir, target))
  }

  for (const resolved of candidatePaths) {
    const match = entries.find((entry) => {
      if (entry.rawFilePath && path.resolve(entry.rawFilePath) === resolved) {
        return true
      }
      if (entry.bundleDir && path.resolve(entry.bundleDir) === resolved) {
        return true
      }
      if (
        entry.bundleDir &&
        entry.doc.entryFile &&
        path.resolve(entry.bundleDir, entry.doc.entryFile) === resolved
      ) {
        return true
      }
      return false
    })
    if (match) return match
  }

  return null
}

/**
 * Collects safe files to upload for a folder-backed HTML or component bundle.
 * Strictly excludes:
 * - source.* (third-party reference screenshots)
 * - feedback/ (local refine-taste comment queue)
 * - dotfiles & dotfolders (.gitignore, .DS_Store, etc.)
 * - meta.json / *.meta.json (metadata is synced into D1 instead)
 * - decisions.md (excluded by default unless includeDecisions is true)
 * - nested sub-bundles (e.g. design-system/, components/<name>/) so each doc is uploaded deliberately
 */
export function collectBundleFilesForUpload(
  bundleDir: string,
  slug: string,
  options: {
    includeDecisions?: boolean
    nestedBundleDirs?: Set<string>
    excludedFilePaths?: Set<string>
  } = {},
): { files: UploadFileSpec[]; excluded: ExcludedFile[] } {
  const {
    includeDecisions = false,
    nestedBundleDirs = new Set<string>(),
    excludedFilePaths = new Set<string>(),
  } = options
  const resolvedRoot = path.resolve(bundleDir)
  const files: UploadFileSpec[] = []
  const excluded: ExcludedFile[] = []

  function walk(currentDir: string) {
    const items = fs
      .readdirSync(currentDir, { withFileTypes: true })
      .sort((a, b) => a.name.localeCompare(b.name))

    for (const item of items) {
      const fullPath = path.join(currentDir, item.name)
      const resolvedFull = path.resolve(fullPath)
      const relPosix = path
        .relative(resolvedRoot, fullPath)
        .split(path.sep)
        .join('/')

      if (item.name.startsWith('.')) {
        excluded.push({ relativePath: relPosix, reason: 'dotfile' })
        continue
      }

      if (item.isDirectory()) {
        if (item.name.toLowerCase() === 'feedback') {
          excluded.push({
            relativePath: `${relPosix}/`,
            reason: 'local feedback queue',
          })
          continue
        }
        if (nestedBundleDirs.has(resolvedFull)) {
          excluded.push({
            relativePath: `${relPosix}/`,
            reason: 'separate nested document (upload independently)',
          })
          continue
        }
        walk(fullPath)
        continue
      }

      if (!item.isFile()) continue

      if (excludedFilePaths.has(resolvedFull)) {
        excluded.push({
          relativePath: relPosix,
          reason: 'separate nested document (upload independently)',
        })
        continue
      }

      const lowerName = item.name.toLowerCase()
      if (/^source(\.[^/]+)?$/i.test(item.name)) {
        excluded.push({
          relativePath: relPosix,
          reason: 'reference screenshot (never published)',
        })
        continue
      }

      if (lowerName === 'meta.json' || lowerName.endsWith('.meta.json')) {
        excluded.push({
          relativePath: relPosix,
          reason: 'local metadata file (synced to D1)',
        })
        continue
      }

      if (!includeDecisions && lowerName === 'decisions.md') {
        excluded.push({
          relativePath: relPosix,
          reason: 'local decisions log (pass --include-decisions to include)',
        })
        continue
      }

      if (isBlockedAssetPath(relPosix, { allowSource: false })) {
        excluded.push({ relativePath: relPosix, reason: 'blocked asset path' })
        continue
      }

      const stat = fs.statSync(fullPath)
      files.push({
        r2Key: `${slug}/${relPosix}`,
        localPath: fullPath,
        contentType: getAssetContentType(item.name),
        sizeBytes: stat.size,
      })
    }
  }

  walk(resolvedRoot)
  return { files, excluded }
}

export function buildStandaloneSourceR2Key(slug: string, filename: string): string {
  const slugDir = slug.includes('/') ? slug.slice(0, slug.lastIndexOf('/')) : ''
  const slugLeaf = slug.split('/').pop() ?? slug
  const leafName = filename.startsWith(`${slugLeaf}.`)
    ? filename
    : `${slugLeaf}.source${path.extname(filename)}`
  return slugDir ? `${slugDir}/${leafName}` : leafName
}

export function buildUploadPlan(
  entry: ScannedDocEntry,
  allEntries: ScannedDocEntry[],
  options: {
    bucketName: string
    siteUrl?: string
    existingRemote?: RemoteDocState | null
    includeDecisions?: boolean
    nowIso?: string
  },
): UploadPlan {
  const slugIssues = validateDocSlugs(
    allEntries.map((item) => ({
      slug: item.doc.slug,
      location: `${item.doc.source}:${item.location}`,
    })),
  )
  if (slugIssues.length > 0) {
    const details = slugIssues.map((i) => `  - ${i.message}`).join('\n')
    throw new Error(`Cannot upload while local slug validation has errors:\n${details}`)
  }

  const { doc } = entry
  if (!isValidSlug(doc.slug)) {
    throw new Error(`Invalid slug: "${doc.slug}"`)
  }

  const siteUrl = (options.siteUrl ?? 'https://docs.harrisonk.ing').replace(
    /\/+$/,
    '',
  )
  const files: UploadFileSpec[] = []
  const excluded: ExcludedFile[] = []
  let primaryR2Key: string
  let uploadedSourceFilenames: string[] = doc.sourceFilenames ?? []

  if (doc.isBundle && entry.bundleDir) {
    const bundleRoot = path.resolve(entry.bundleDir)
    const nestedBundleDirs = new Set<string>()
    const excludedFilePaths = new Set<string>()

    for (const other of allEntries) {
      if (other === entry) continue
      if (
        other.bundleDir &&
        path.resolve(other.bundleDir).startsWith(bundleRoot + path.sep)
      ) {
        nestedBundleDirs.add(path.resolve(other.bundleDir))
      }
      if (
        other.rawFilePath &&
        path.resolve(other.rawFilePath).startsWith(bundleRoot + path.sep)
      ) {
        excludedFilePaths.add(path.resolve(other.rawFilePath))
      }
      for (const sourcePath of other.standaloneSourcePaths ?? []) {
        if (path.resolve(sourcePath).startsWith(bundleRoot + path.sep)) {
          excludedFilePaths.add(path.resolve(sourcePath))
        }
      }
    }

    const collected = collectBundleFilesForUpload(entry.bundleDir, doc.slug, {
      includeDecisions: options.includeDecisions,
      nestedBundleDirs,
      excludedFilePaths,
    })
    files.push(...collected.files)
    excluded.push(...collected.excluded)
    primaryR2Key = `${doc.slug}/${doc.entryFile ?? 'index.html'}`
  } else if (doc.type === 'doc' && entry.rawFilePath) {
    const stat = fs.statSync(entry.rawFilePath)
    primaryR2Key = `${doc.slug}.md`
    files.push({
      r2Key: primaryR2Key,
      localPath: entry.rawFilePath,
      contentType: 'text/markdown; charset=utf-8',
      sizeBytes: stat.size,
    })
  } else if (doc.type === 'asset' && doc.assetFormat && entry.rawFilePath) {
    const stat = fs.statSync(entry.rawFilePath)
    primaryR2Key = `${doc.slug}.${doc.assetFormat}`
    files.push({
      r2Key: primaryR2Key,
      localPath: entry.rawFilePath,
      contentType: getAssetContentType(entry.rawFilePath),
      sizeBytes: stat.size,
    })
    const standaloneKeys: string[] = []
    for (const sourcePath of entry.standaloneSourcePaths ?? []) {
      const sourceStat = fs.statSync(sourcePath)
      const filename = path.basename(sourcePath)
      const r2Key = buildStandaloneSourceR2Key(doc.slug, filename)
      standaloneKeys.push(r2Key)
      files.push({
        r2Key,
        localPath: sourcePath,
        contentType: getAssetContentType(filename),
        sizeBytes: sourceStat.size,
      })
    }
    if (standaloneKeys.length > 0) {
      uploadedSourceFilenames = standaloneKeys
    }
  } else if (entry.rawFilePath) {
    const stat = fs.statSync(entry.rawFilePath)
    primaryR2Key = `${doc.slug}.html`
    files.push({
      r2Key: primaryR2Key,
      localPath: entry.rawFilePath,
      contentType: 'text/html; charset=utf-8',
      sizeBytes: stat.size,
    })

    const standaloneKeys: string[] = []
    for (const sourcePath of entry.standaloneSourcePaths ?? []) {
      const sourceStat = fs.statSync(sourcePath)
      const filename = path.basename(sourcePath)
      const r2Key = buildStandaloneSourceR2Key(doc.slug, filename)
      standaloneKeys.push(r2Key)
      files.push({
        r2Key,
        localPath: sourcePath,
        contentType: getAssetContentType(filename),
        sizeBytes: sourceStat.size,
      })
    }
    if (standaloneKeys.length > 0) {
      uploadedSourceFilenames = standaloneKeys
    }
  } else {
    throw new Error(`Could not locate local file or bundle directory for "${doc.slug}".`)
  }

  if (files.length === 0) {
    throw new Error(`No uploadable files found for "${doc.slug}".`)
  }

  // Two-step safety model:
  // - First upload ALWAYS starts as draft (Studio-only; uploaded != available to viewers).
  // - Re-upload preserves existing remote status in D1 so content refreshes don't alter access.
  const isFirstUpload = !options.existingRemote
  const status: DocStatus = isFirstUpload
    ? 'draft'
    : options.existingRemote!.status

  const d1Row: D1DocUpsertValues = {
    slug: doc.slug,
    title: doc.title,
    description: doc.description ?? null,
    type: doc.type,
    assetFormat: doc.assetFormat ?? null,
    r2Key: primaryR2Key,
    isBundle: Boolean(doc.isBundle),
    entryFile: doc.entryFile ?? null,
    sourceFilenames: uploadedSourceFilenames,
    status,
    tags: doc.tags,
    docDate: doc.date ?? null,
    updatedAt: options.nowIso ?? new Date().toISOString(),
  }

  return {
    slug: doc.slug,
    title: doc.title,
    type: doc.type,
    bucketName: options.bucketName,
    files,
    excluded,
    d1Row,
    isFirstUpload,
    studioUrl: `${siteUrl}/studio?doc=${encodeURIComponent(doc.slug)}`,
    liveUrl: `${siteUrl}/${doc.slug}`,
  }
}

export function buildStatusPlan(
  slug: string,
  targetStatus: DocStatus,
  options: { siteUrl?: string } = {},
): StatusPlan {
  if (!isValidSlug(slug)) {
    throw new Error(`Invalid slug: "${slug}"`)
  }

  if (isGatedStatus(targetStatus)) {
    throw new NotImplementedError(
      `Status "${targetStatus}" (passcode & email gates) is not implemented yet — tracked in GitHub Issue #4.`,
    )
  }

  const siteUrl = (options.siteUrl ?? 'https://docs.harrisonk.ing').replace(
    /\/+$/,
    '',
  )

  return {
    slug,
    status: targetStatus,
    studioUrl: `${siteUrl}/studio?doc=${encodeURIComponent(slug)}`,
    liveUrl: `${siteUrl}/${slug}`,
  }
}

function sqlString(value: string | null | undefined): string {
  if (value === null || value === undefined) return 'NULL'
  return `'${value.replace(/'/g, "''")}'`
}

export function buildD1UpsertSql(row: D1DocUpsertValues): string {
  return [
    'INSERT INTO docs (slug, title, description, type, asset_format, r2_key, is_bundle, entry_file, source_files_json, status, tags_json, doc_date, updated_at)',
    `VALUES (${sqlString(row.slug)}, ${sqlString(row.title)}, ${sqlString(row.description)}, ${sqlString(row.type)}, ${sqlString(row.assetFormat)}, ${sqlString(row.r2Key)}, ${row.isBundle ? 1 : 0}, ${sqlString(row.entryFile)}, ${sqlString(JSON.stringify(row.sourceFilenames))}, ${sqlString(row.status)}, ${sqlString(JSON.stringify(row.tags))}, ${sqlString(row.docDate)}, ${sqlString(row.updatedAt)})`,
    'ON CONFLICT(slug) DO UPDATE SET',
    '  title = excluded.title,',
    '  description = excluded.description,',
    '  type = excluded.type,',
    '  asset_format = excluded.asset_format,',
    '  r2_key = excluded.r2_key,',
    '  is_bundle = excluded.is_bundle,',
    '  entry_file = excluded.entry_file,',
    '  source_files_json = excluded.source_files_json,',
    '  tags_json = excluded.tags_json,',
    '  doc_date = excluded.doc_date,',
    '  updated_at = excluded.updated_at;',
  ].join('\n')
}

export function buildD1StatusSql(
  slug: string,
  input: { status: DocStatus; updatedAt?: string },
): string {
  const updatedAt = input.updatedAt ?? new Date().toISOString()
  return `UPDATE docs SET status = ${sqlString(input.status)}, updated_at = ${sqlString(updatedAt)} WHERE slug = ${sqlString(slug)};`
}

export function buildD1DeleteSql(slug: string): string {
  return `DELETE FROM docs WHERE slug = ${sqlString(slug)};`
}

export function buildD1SelectOneSql(slug: string): string {
  return `SELECT slug, title, type, r2_key, is_bundle, entry_file, source_files_json, status, doc_date, updated_at FROM docs WHERE slug = ${sqlString(slug)} LIMIT 1;`
}
