export type DocType = 'doc' | 'deck' | 'canvas' | 'asset'

export type DocStatus = 'draft' | 'unlisted' | 'public' | 'passcode' | 'email'

export const VALID_DOC_STATUSES: readonly DocStatus[] = [
  'draft',
  'unlisted',
  'public',
  'passcode',
  'email',
] as const

export function isGatedStatus(status: DocStatus): status is 'passcode' | 'email' {
  return status === 'passcode' || status === 'email'
}

export function isLiveStatus(status: DocStatus): boolean {
  return status !== 'draft'
}

export type DocSource = 'r2' | 'content' | 'local'

export interface DocSourceFile {
  filename: string
  language: string
  content: string
}

export interface DocMeta {
  slug: string
  title: string
  description?: string
  date?: string
  type: DocType
  /** Source file extension for standalone or folder-backed assets (e.g. svg, tsx). */
  assetFormat?: string
  status: DocStatus
  tags: string[]
  source: DocSource
  /** Entry HTML filename for folder-backed decks or asset bundles (e.g. index.html or preview.html). */
  entryFile?: string
  /** True when the doc is a folder bundle served under /raw/<slug>/<asset>. */
  isBundle?: boolean
  /** Optional list of source filenames for code assets. */
  sourceFilenames?: string[]
}

export interface DocRecord extends DocMeta {
  /** Markdown body for docs; optional README notes for asset bundles; empty string for HTML documents. */
  content: string
  /** Copyable source files for code assets (e.g. Component.tsx, styles.css). */
  sourceFiles?: DocSourceFile[]
}

export type DocLookupResult =
  | { kind: 'ok'; doc: DocRecord }
  | { kind: 'gated'; meta: DocMeta }

export interface DocMetadataInput {
  slug?: string
  title?: string
  description?: string
  date?: string
  type?: DocType
  assetFormat?: string
  status?: DocStatus
  /** @deprecated Legacy fallback; prefer `status`. */
  published?: boolean
  /** @deprecated Legacy fallback; prefer `status`. */
  visibility?: DocStatus
  tags?: string[]
  entryFile?: string
  sourceFiles?: string[]
}

export interface SlugValidationIssue {
  kind: 'invalid' | 'reserved' | 'duplicate'
  slug: string
  locations: string[]
  message: string
}

const SEGMENT_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

export const RESERVED_SLUG_PREFIXES = new Set([
  'raw',
  'studio',
  'api',
  '_serverfn',
  '_assets',
])

const VALID_TYPES = new Set<DocType>(['doc', 'deck', 'canvas', 'asset'])
const IMAGE_ASSET_EXTENSIONS = new Set([
  '.svg',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.avif',
  '.bmp',
  '.ico',
  '.tif',
  '.tiff',
])
const FILE_ASSET_EXTENSIONS = new Set([
  ...IMAGE_ASSET_EXTENSIONS,
  '.html',
  '.htm',
  '.tsx',
  '.jsx',
  '.css',
])

export function isImageAssetFormat(format: string | undefined): boolean {
  if (!format) return false
  const normalized = format.startsWith('.') ? format.toLowerCase() : `.${format.toLowerCase()}`
  return IMAGE_ASSET_EXTENSIONS.has(normalized)
}

export function getAssetFormat(filename: string): string | undefined {
  const ext = filename.slice(filename.lastIndexOf('.')).toLowerCase()
  return FILE_ASSET_EXTENSIONS.has(ext) ? ext.slice(1) : undefined
}

export function parseAssetFormat(value: string | undefined): string | undefined {
  const normalized = value?.trim().replace(/^\./, '').toLowerCase()
  return normalized && FILE_ASSET_EXTENSIONS.has(`.${normalized}`)
    ? normalized
    : undefined
}

export function getAssetFormatLabel(format: string | null | undefined): string {
  const normalized = format?.replace(/^\./, '').toLowerCase()
  if (!normalized) return 'HTML'
  if (normalized === 'jpeg') return 'JPG'
  if (normalized === 'htm') return 'HTML'
  return normalized.toUpperCase()
}

const VALID_STATUSES = new Set<DocStatus>(VALID_DOC_STATUSES)

const STATUS_FOLDER_DEFAULTS: Record<string, DocStatus> = {
  drafts: 'draft',
  public: 'public',
  unlisted: 'unlisted',
  gated: 'passcode',
}

function stripQuotes(value: string): string {
  const trimmed = value.trim()
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1)
  }
  return trimmed
}

function parseBool(value: string | undefined, fallback: boolean): boolean {
  if (!value) return fallback
  const lower = value.trim().toLowerCase()
  if (lower === 'true' || lower === 'yes') return true
  if (lower === 'false' || lower === 'no') return false
  return fallback
}

export function parseDocType(
  value: string | undefined,
  fallback: DocType = 'doc',
): DocType {
  const lower = (value ?? '').trim().toLowerCase() as DocType
  return VALID_TYPES.has(lower) ? lower : fallback
}

export function parseStatus(
  value: string | undefined,
  fallback: DocStatus = 'draft',
): DocStatus {
  const lower = (value ?? '').trim().toLowerCase() as DocStatus
  return VALID_STATUSES.has(lower) ? lower : fallback
}

export function tryParseStatus(value: string | undefined): DocStatus | undefined {
  if (!value) return undefined
  const lower = value.trim().toLowerCase() as DocStatus
  return VALID_STATUSES.has(lower) ? lower : undefined
}

export function getStatusFromFolder(
  folderName: string | undefined,
): DocStatus | undefined {
  if (!folderName) return undefined
  return STATUS_FOLDER_DEFAULTS[folderName.toLowerCase()]
}

export function resolveStatusFromLegacy(options: {
  status?: string
  published?: boolean | string
  visibility?: string
  fallback?: DocStatus
}): DocStatus {
  const { status, published, visibility, fallback = 'draft' } = options
  const parsedStatus = tryParseStatus(status)
  if (parsedStatus) return parsedStatus

  const hasPublished =
    typeof published === 'boolean' ||
    (typeof published === 'string' && published.trim().length > 0)

  if (hasPublished) {
    const isPublished =
      typeof published === 'boolean' ? published : parseBool(published, false)
    if (!isPublished) return 'draft'
    const parsedVisibility = tryParseStatus(visibility)
    if (parsedVisibility && parsedVisibility !== 'draft') {
      return parsedVisibility
    }
    return fallback !== 'draft' ? fallback : 'unlisted'
  }

  return fallback
}

function parseTags(value: string | undefined): string[] {
  if (!value) return []
  const cleaned = value.trim().replace(/^\[/, '').replace(/\]$/, '')
  if (!cleaned) return []
  return cleaned
    .split(',')
    .map((item) => stripQuotes(item))
    .filter(Boolean)
}

export function normalizeSlugSegment(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
}

export function normalizeSlug(raw: string): string {
  return raw
    .replace(/\\/g, '/')
    .split('/')
    .map((segment) => normalizeSlugSegment(segment))
    .filter(Boolean)
    .join('/')
}

export function isReservedSlug(slug: string): boolean {
  const firstSegment = slug.split('/')[0]?.toLowerCase()
  return Boolean(firstSegment && RESERVED_SLUG_PREFIXES.has(firstSegment))
}

export function isValidSlug(slug: string): boolean {
  if (!slug || slug.startsWith('/') || slug.endsWith('/')) return false
  const segments = slug.split('/')
  if (segments.length === 0) return false
  if (!segments.every((segment) => SEGMENT_RE.test(segment))) return false
  if (isReservedSlug(slug)) return false
  return true
}

export function validateDocSlugs(
  entries: Array<{ slug: string; location: string }>,
): SlugValidationIssue[] {
  const issues: SlugValidationIssue[] = []
  const bySlug = new Map<string, string[]>()

  for (const entry of entries) {
    const slug = entry.slug
    if (isReservedSlug(slug)) {
      issues.push({
        kind: 'reserved',
        slug,
        locations: [entry.location],
        message: `Slug "${slug}" (${entry.location}) uses reserved prefix "${slug.split('/')[0]}".`,
      })
      continue
    }
    if (!isValidSlug(slug)) {
      issues.push({
        kind: 'invalid',
        slug,
        locations: [entry.location],
        message: `Slug "${slug}" (${entry.location}) is invalid. Use lowercase alphanumeric hyphenated path segments.`,
      })
      continue
    }
    const existing = bySlug.get(slug) ?? []
    existing.push(entry.location)
    bySlug.set(slug, existing)
  }

  for (const [slug, locations] of bySlug.entries()) {
    if (locations.length > 1) {
      issues.push({
        kind: 'duplicate',
        slug,
        locations,
        message: `Duplicate slug "${slug}" claimed by multiple docs: ${locations.join(', ')}.`,
      })
    }
  }

  return issues
}

export function isBlockedAssetPath(
  assetPath: string,
  options: { allowSource?: boolean } = {},
): boolean {
  const { allowSource = false } = options
  if (!assetPath) return true
  if (assetPath.includes('\0') || assetPath.includes('\\')) return true
  if (assetPath.startsWith('/') || assetPath.endsWith('/')) return true

  const segments = assetPath.split('/')
  if (segments.some((segment) => !segment || segment === '.' || segment === '..')) {
    return true
  }
  if (segments.some((segment) => segment.startsWith('.'))) {
    return true
  }
  if (segments.some((segment) => segment.toLowerCase() === 'feedback')) {
    return true
  }

  const filename = segments[segments.length - 1]!.toLowerCase()
  if (filename === 'meta.json' || filename.endsWith('.meta.json')) {
    return true
  }
  if (!allowSource && /^source(\.[^/]+)?$/i.test(filename)) {
    return true
  }

  return false
}

const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.avif': 'image/avif',
  '.bmp': 'image/bmp',
  '.tif': 'image/tiff',
  '.tiff': 'image/tiff',
  '.ico': 'image/x-icon',
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.tsx': 'text/plain; charset=utf-8',
  '.ts': 'text/plain; charset=utf-8',
  '.jsx': 'text/plain; charset=utf-8',
}

export function getAssetContentType(filename: string): string {
  const lower = filename.toLowerCase()
  const dotIdx = lower.lastIndexOf('.')
  if (dotIdx === -1) return 'application/octet-stream'
  const ext = lower.slice(dotIdx)
  return CONTENT_TYPES[ext] ?? 'application/octet-stream'
}

export function getSourceLanguage(filename: string): string {
  const lower = filename.toLowerCase()
  if (lower.endsWith('.tsx')) return 'tsx'
  if (lower.endsWith('.ts')) return 'ts'
  if (lower.endsWith('.jsx')) return 'jsx'
  if (lower.endsWith('.js') || lower.endsWith('.mjs')) return 'js'
  if (lower.endsWith('.css')) return 'css'
  if (lower.endsWith('.html') || lower.endsWith('.htm')) return 'html'
  if (lower.endsWith('.json')) return 'json'
  if (lower.endsWith('.md')) return 'markdown'
  return 'text'
}

export function getRawEntryUrl(
  doc: Pick<DocMeta, 'slug' | 'isBundle' | 'entryFile' | 'type' | 'assetFormat'>,
  rawBasePath = '/raw',
): string {
  const normalizedBase = rawBasePath.replace(/\/+$/, '')
  const encodedSlug = doc.slug
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/')
  if (doc.isBundle) {
    const entry = doc.entryFile ?? 'index.html'
    return `${normalizedBase}/${encodedSlug}/${encodeURIComponent(entry)}`
  }
  if (doc.type === 'asset' && doc.assetFormat) {
    return `${normalizedBase}/${encodedSlug}.${encodeURIComponent(doc.assetFormat)}`
  }
  return `${normalizedBase}/${encodedSlug}`
}

export function parseFrontmatter(raw: string): {
  meta: Record<string, string>
  body: string
} {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/)
  if (!match) {
    return { meta: {}, body: raw }
  }

  const meta: Record<string, string> = {}
  for (const line of match[1].split(/\r?\n/)) {
    const idx = line.indexOf(':')
    if (idx <= 0) continue
    const key = line.slice(0, idx).trim().toLowerCase()
    const value = stripQuotes(line.slice(idx + 1))
    if (key && value) meta[key] = value
  }
  return { meta, body: match[2].trim() }
}

function extractFirstHeading(markdown: string): string | null {
  const match = markdown.match(/^#\s+(.+)$/m)
  return match ? match[1].trim() : null
}

export function extractHtmlTitle(html: string): string | null {
  return extractHtmlMetadata(html).title ?? null
}

export interface HtmlDocumentMetadata {
  title?: string
  description?: string
  date?: string
  type?: DocType
  tags?: string[]
}

function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&middot;/gi, '·')
    .replace(/&#x([0-9a-f]+);/gi, (_match, code: string) =>
      String.fromCodePoint(Number.parseInt(code, 16)),
    )
    .replace(/&#(\d+);/g, (_match, code: string) =>
      String.fromCodePoint(Number.parseInt(code, 10)),
    )
}

export function extractHtmlMetadata(html: string): HtmlDocumentMetadata {
  const head = html.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i)?.[1] ?? html
  const meta = new Map<string, string>()
  for (const match of head.matchAll(/<meta\b([^>]*)>/gi)) {
    const attrs = new Map<string, string>()
    for (const attribute of match[1].matchAll(
      /([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g,
    )) {
      attrs.set(
        attribute[1]!.toLowerCase(),
        decodeHtmlEntities(attribute[2] ?? attribute[3] ?? attribute[4] ?? '').trim(),
      )
    }
    const name = attrs.get('name')?.toLowerCase()
    const content = attrs.get('content')
    if (name && content) meta.set(name, content)
  }

  const titleTag = head.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1]
  const title = meta.get('doc:title') || (titleTag ? decodeHtmlEntities(titleTag.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()) : undefined)
  const description = meta.get('doc:description') || meta.get('description')
  const date = meta.get('doc:date')
  const typeValue = meta.get('doc:type')
  const tags = meta.get('doc:tags')

  return {
    ...(title ? { title } : {}),
    ...(description ? { description } : {}),
    ...(date ? { date } : {}),
    ...(typeValue && VALID_TYPES.has(typeValue.toLowerCase() as DocType)
      ? { type: typeValue.toLowerCase() as DocType }
      : {}),
    ...(tags ? { tags: parseTags(tags) } : {}),
  }
}

export function humanizeSlug(slug: string): string {
  const lastSegment = slug.split('/').pop() ?? slug
  return lastSegment
    .replace(/-/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
}

export function parseMetaJson(raw: string): DocMetadataInput | null {
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null
    }

    const result: DocMetadataInput = {}
    if (typeof parsed.slug === 'string' && parsed.slug.trim()) {
      result.slug = normalizeSlug(parsed.slug)
    }
    if (typeof parsed.title === 'string' && parsed.title.trim()) {
      result.title = parsed.title.trim()
    }
    if (typeof parsed.description === 'string' && parsed.description.trim()) {
      result.description = parsed.description.trim()
    }
    if (typeof parsed.date === 'string' && parsed.date.trim()) {
      result.date = parsed.date.trim()
    }
    if (typeof parsed.type === 'string') {
      const candidate = parsed.type.trim().toLowerCase() as DocType
      if (VALID_TYPES.has(candidate)) {
        result.type = candidate
      }
    }
    if (typeof parsed.assetFormat === 'string' && parsed.assetFormat.trim()) {
      const format = parseAssetFormat(parsed.assetFormat)
      if (format) result.assetFormat = format
    }
    if (typeof parsed.status === 'string') {
      const candidate = tryParseStatus(parsed.status)
      if (candidate) {
        result.status = candidate
      }
    }
    if (typeof parsed.published === 'boolean') {
      result.published = parsed.published
    } else if (typeof parsed.published === 'string') {
      result.published = parseBool(parsed.published, false)
    }
    if (typeof parsed.visibility === 'string') {
      const candidate = tryParseStatus(parsed.visibility)
      if (candidate) {
        result.visibility = candidate
      }
    }
    if (Array.isArray(parsed.tags)) {
      result.tags = parsed.tags
        .filter((item): item is string => typeof item === 'string')
        .map((item) => item.trim())
        .filter(Boolean)
    } else if (typeof parsed.tags === 'string') {
      result.tags = parseTags(parsed.tags)
    }
    if (typeof parsed.entryFile === 'string' && parsed.entryFile.trim()) {
      result.entryFile = parsed.entryFile.trim()
    }
    if (Array.isArray(parsed.sourceFiles)) {
      result.sourceFiles = parsed.sourceFiles
        .filter((item): item is string => typeof item === 'string')
        .map((item) => item.trim())
        .filter(Boolean)
    }

    return result
  } catch {
    return null
  }
}

export function parseMarkdownDoc(
  slug: string,
  raw: string,
  source: DocSource,
  defaults: { status?: DocStatus } = {},
): DocRecord {
  const { meta, body } = parseFrontmatter(raw)
  const resolvedSlug = meta.slug ? normalizeSlug(meta.slug) : slug
  const title =
    meta.title || extractFirstHeading(body) || humanizeSlug(resolvedSlug)

  return {
    slug: resolvedSlug,
    title,
    description: meta.description,
    date: meta.date,
    type: parseDocType(meta.type, 'doc'),
    status: resolveStatusFromLegacy({
      status: meta.status,
      published: meta.published,
      visibility: meta.visibility,
      fallback: defaults.status ?? 'draft',
    }),
    tags: parseTags(meta.tags),
    source,
    content: body,
  }
}

export function buildHtmlDocument(options: {
  slug: string
  html?: string
  meta?: DocMetadataInput | null
  readme?: string
  sourceFiles?: DocSourceFile[]
  source: DocSource
  defaultType: DocType
  defaultStatus?: DocStatus
  isBundle: boolean
  entryFile?: string
  assetFormat?: string
}): DocRecord {
  const {
    slug,
    html,
    meta,
    readme,
    sourceFiles,
    source,
    defaultType,
    defaultStatus = 'draft',
    isBundle,
    entryFile,
    assetFormat,
  } = options

  const readmeParsed = readme ? parseFrontmatter(readme) : null
  const resolvedSlug = meta?.slug || slug
  const htmlMeta = html ? extractHtmlMetadata(html) : {}
  const title =
    meta?.title ||
    readmeParsed?.meta.title ||
    (readmeParsed ? extractFirstHeading(readmeParsed.body) : null) ||
    htmlMeta.title ||
    humanizeSlug(resolvedSlug)

  const description =
    meta?.description ?? readmeParsed?.meta.description ?? htmlMeta.description
  const date = meta?.date ?? readmeParsed?.meta.date ?? htmlMeta.date
  const status = resolveStatusFromLegacy({
    status: meta?.status ?? readmeParsed?.meta.status,
    published: meta?.published ?? readmeParsed?.meta.published,
    visibility: meta?.visibility ?? readmeParsed?.meta.visibility,
    fallback: defaultStatus,
  })
  const tags =
    meta?.tags ??
    (readmeParsed?.meta.tags
      ? parseTags(readmeParsed.meta.tags)
      : htmlMeta.tags ?? [])
  const resolvedType = meta?.type ?? htmlMeta.type ?? defaultType
  const resolvedAssetFormat =
    meta?.assetFormat ??
    assetFormat ??
    (resolvedType === 'asset'
      ? getAssetFormat(sourceFiles?.[0]?.filename ?? entryFile ?? 'preview.html')
      : undefined)

  return {
    slug: resolvedSlug,
    title,
    description,
    date,
    type: resolvedType,
    ...(resolvedAssetFormat ? { assetFormat: resolvedAssetFormat } : {}),
    status,
    tags,
    source,
    isBundle,
    entryFile: meta?.entryFile ?? entryFile,
    sourceFilenames: sourceFiles?.map((file) => file.filename) ?? meta?.sourceFiles,
    content: readmeParsed?.body ?? '',
    ...(sourceFiles?.length ? { sourceFiles } : {}),
  }
}

export function normalizeDocMeta(
  raw: Partial<DocMeta> & {
    slug: string
    published?: boolean
    visibility?: string
  },
): DocMeta {
  return {
    slug: raw.slug,
    title: raw.title || humanizeSlug(raw.slug),
    description: raw.description,
    date: raw.date,
    type: parseDocType(raw.type, 'doc'),
    status: resolveStatusFromLegacy({
      status: raw.status,
      published: raw.published,
      visibility: raw.visibility,
      fallback: 'draft',
    }),
    tags: Array.isArray(raw.tags) ? raw.tags : [],
    source: raw.source ?? 'r2',
    ...(raw.isBundle ? { isBundle: true } : {}),
    ...(raw.entryFile ? { entryFile: raw.entryFile } : {}),
    ...(parseAssetFormat(raw.assetFormat)
      ? { assetFormat: parseAssetFormat(raw.assetFormat) }
      : {}),
    ...(raw.sourceFilenames?.length ? { sourceFilenames: raw.sourceFilenames } : {}),
  }
}
