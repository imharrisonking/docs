import {
  buildHtmlDocument,
  getAssetContentType,
  getRawEntryUrl,
  getSourceLanguage,
  isBlockedAssetPath,
  isGatedStatus,
  isImageAssetFormat,
  isValidSlug,
  normalizeDocMeta,
  parseMarkdownDoc,
  parseMetaJson,
  type DocLookupResult,
  type DocMeta,
  type DocMetadataInput,
  type DocRecord,
  type DocSourceFile,
  type DocStatus,
} from './docs'

export type RawAssetResult =
  | {
      status: 200
      body: ReadableStream | string | ArrayBuffer
      contentType: string
      docStatus: DocStatus
      contentLength?: number
    }
  | {
      status: 206
      body: ReadableStream | string | ArrayBuffer
      contentType: string
      docStatus: DocStatus
      contentRange: string
      contentLength: number
    }
  | { status: 302; location: string }
  | { status: 403 }
  | { status: 404 }
  | { status: 416; totalSize: number }
  | { status: 503 }

export interface R2RangeLike {
  offset?: number
  length?: number
  suffix?: number
}

export interface R2ObjectLike {
  key: string
  size?: number
  etag?: string
  range?: R2RangeLike
  body?: ReadableStream | string | ArrayBuffer
  text(): Promise<string>
  json<T = unknown>(): Promise<T>
}

export interface R2GetOptionsLike {
  range?: { offset: number; length: number }
  onlyIf?: { etagMatches?: string }
}

export interface R2BucketLike {
  get(key: string, options?: R2GetOptionsLike): Promise<R2ObjectLike | null>
  head(key: string): Promise<{ key: string; size?: number; etag?: string } | null>
  list(options?: {
    prefix?: string
    limit?: number
    cursor?: string
  }): Promise<{
    objects: Array<{ key: string }>
    truncated: boolean
    cursor?: string
  }>
}

const SOURCE_FILE_EXTS = ['.tsx', '.ts', '.jsx', '.css']
const R2_ASSET_EXTENSIONS = [
  '.html',
  '.htm',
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
  '.tsx',
  '.jsx',
  '.css',
]
const R2_VIDEO_EXTENSIONS = ['.mp4', '.m4v', '.webm', '.mov']
const R2_RAW_ASSET_EXTENSIONS = [...R2_ASSET_EXTENSIONS, ...R2_VIDEO_EXTENSIONS]

function isVideoAssetFormat(formatOrExtension: string): boolean {
  const normalized = formatOrExtension.startsWith('.')
    ? formatOrExtension.toLowerCase()
    : `.${formatOrExtension.toLowerCase()}`
  return R2_VIDEO_EXTENSIONS.includes(normalized)
}

function isBinaryAssetFormat(formatOrExtension: string): boolean {
  return isImageAssetFormat(formatOrExtension) || isVideoAssetFormat(formatOrExtension)
}

function isSourceFilename(filename: string): boolean {
  const lower = filename.toLowerCase()
  if (lower === 'canvas.js' || lower === 'annotate.js') return false
  return SOURCE_FILE_EXTS.some((ext) => lower.endsWith(ext))
}

async function readR2Text(
  bucket: R2BucketLike,
  key: string,
): Promise<string | undefined> {
  const obj = await bucket.get(key)
  if (!obj) return undefined
  return obj.text()
}

async function readR2Meta(
  bucket: R2BucketLike,
  key: string,
): Promise<DocMetadataInput | null> {
  const raw = await readR2Text(bucket, key)
  if (!raw) return null
  return parseMetaJson(raw)
}

async function loadR2BundleSourceFiles(
  bucket: R2BucketLike,
  slug: string,
  meta: DocMetadataInput | null,
): Promise<DocSourceFile[]> {
  let filenames = meta?.sourceFiles?.filter((name) => !name.includes('/')) ?? []

  if (filenames.length === 0) {
    const prefix = `${slug}/`
    const listed = await bucket.list({ prefix, limit: 100 })
    filenames = listed.objects
      .map((obj) => obj.key.slice(prefix.length))
      .filter((name) => !name.includes('/') && isSourceFilename(name))
  }

  const results = await Promise.all(
    filenames.map(async (filename) => {
      if (isBlockedAssetPath(filename, { allowSource: false })) return null
      const content = await readR2Text(bucket, `${slug}/${filename}`)
      if (content === undefined) return null
      return {
        filename,
        language: getSourceLanguage(filename),
        content,
      } satisfies DocSourceFile
    }),
  )

  return results.filter((item): item is DocSourceFile => item !== null)
}

async function loadR2StandaloneSourceFiles(
  bucket: R2BucketLike,
  slug: string,
  meta: DocMetadataInput | null,
): Promise<DocSourceFile[]> {
  const candidates = meta?.sourceFiles?.length
    ? meta.sourceFiles
    : [
        `${slug}.source.tsx`,
        `${slug}.source.ts`,
        `${slug}.source.jsx`,
        `${slug}.source.css`,
        `${slug}.tsx`,
        `${slug}.ts`,
        `${slug}.jsx`,
        `${slug}.css`,
      ]

  const results = await Promise.all(
    candidates.map(async (keyOrName) => {
      const key = keyOrName.includes('/') ? keyOrName : keyOrName
      const content = await readR2Text(bucket, key)
      if (content === undefined) return null
      const filename = key.split('/').pop() ?? key
      return {
        filename,
        language: getSourceLanguage(filename),
        content,
      } satisfies DocSourceFile
    }),
  )

  return results.filter((item): item is DocSourceFile => item !== null)
}

async function listAllR2Keys(bucket: R2BucketLike): Promise<string[]> {
  const keys: string[] = []
  let cursor: string | undefined

  while (true) {
    const listed = await bucket.list({ limit: 500, cursor })
    for (const obj of listed.objects) {
      keys.push(obj.key)
    }
    if (!listed.truncated) break
    cursor = listed.cursor
  }

  return keys
}

export async function listR2PublicDocs(bucket: R2BucketLike): Promise<DocMeta[]> {
  // Fast O(1) path if an index.json manifest is published to R2.
  const manifestObj = await bucket.get('index.json')
  if (manifestObj) {
    try {
      const parsed = (await manifestObj.json()) as {
        docs?: Array<Partial<DocMeta> & { slug: string }>
      }
      if (Array.isArray(parsed.docs)) {
        return parsed.docs
          .filter((doc) => typeof doc?.slug === 'string' && isValidSlug(doc.slug))
          .map((doc) => normalizeDocMeta({ ...doc, source: 'r2' }))
          .filter((doc) => doc.status === 'public')
      }
    } catch {
      // Fall through to scanning R2 objects if manifest JSON is malformed.
    }
  }

  const keys = await listAllR2Keys(bucket)
  const keySet = new Set(keys)
  const candidateSlugs = new Set<string>()

  for (const key of keys) {
    if (key.endsWith('.md')) {
      const slug = key.slice(0, -3)
      // Skip bundle README.md files when preview.html exists alongside them
      if (slug.toLowerCase().endsWith('/readme')) continue
      if (isValidSlug(slug)) candidateSlugs.add(slug)
    } else if (key.endsWith('/preview.html')) {
      const slug = key.slice(0, -'/preview.html'.length)
      if (isValidSlug(slug)) candidateSlugs.add(slug)
    } else if (key.endsWith('/index.html')) {
      const slug = key.slice(0, -'/index.html'.length)
      if (isValidSlug(slug)) candidateSlugs.add(slug)
    } else if (key.endsWith('.html')) {
      const slug = key.slice(0, -5)
      // Ignore versioned bundle files like foo/v1.html when foo/index.html exists
      const parentDir = slug.includes('/') ? slug.slice(0, slug.lastIndexOf('/')) : null
      if (parentDir && keySet.has(`${parentDir}/index.html`)) continue
      if (isValidSlug(slug)) candidateSlugs.add(slug)
    } else if (key.toLowerCase().endsWith('.htm')) {
      const slug = key.slice(0, -4)
      if (isValidSlug(slug)) candidateSlugs.add(slug)
    } else {
      const extension = R2_ASSET_EXTENSIONS.find((ext) => key.toLowerCase().endsWith(ext))
      if (
        extension &&
        (key.toLowerCase().split('/').includes('assets') ||
          keySet.has(`${key.slice(0, -extension.length)}.meta.json`)) &&
        !key.toLowerCase().includes('.source.')
      ) {
        const slug = key.slice(0, -extension.length)
        if (isValidSlug(slug)) candidateSlugs.add(slug)
      }
    }
  }

  const results = await Promise.all(
    Array.from(candidateSlugs).map(async (slug) => {
      const lookup = await getR2DocBySlug(bucket, slug)
      if (!lookup) return null
      const meta = lookup.kind === 'ok' ? lookup.doc : lookup.meta
      if (meta.status === 'public') {
        const { content: _content, sourceFiles: _sf, ...docMeta } =
          lookup.kind === 'ok' ? lookup.doc : { ...lookup.meta, content: '', sourceFiles: undefined }
        return docMeta as DocMeta
      }
      return null
    }),
  )

  return results.filter((doc): doc is DocMeta => doc !== null)
}

export async function listAllR2Docs(bucket: R2BucketLike): Promise<DocMeta[]> {
  const keys = await listAllR2Keys(bucket)
  const keySet = new Set(keys)
  const candidateSlugs = new Set<string>()

  for (const key of keys) {
    if (key.endsWith('.md')) {
      const slug = key.slice(0, -3)
      if (slug.toLowerCase().endsWith('/readme')) continue
      if (isValidSlug(slug)) candidateSlugs.add(slug)
    } else if (key.endsWith('/preview.html')) {
      const slug = key.slice(0, -'/preview.html'.length)
      if (isValidSlug(slug)) candidateSlugs.add(slug)
    } else if (key.endsWith('/index.html')) {
      const slug = key.slice(0, -'/index.html'.length)
      if (isValidSlug(slug)) candidateSlugs.add(slug)
    } else if (key.endsWith('.html')) {
      const slug = key.slice(0, -5)
      const parentDir = slug.includes('/') ? slug.slice(0, slug.lastIndexOf('/')) : null
      if (parentDir && keySet.has(`${parentDir}/index.html`)) continue
      if (isValidSlug(slug)) candidateSlugs.add(slug)
    } else if (key.toLowerCase().endsWith('.htm')) {
      const slug = key.slice(0, -4)
      if (isValidSlug(slug)) candidateSlugs.add(slug)
    } else {
      const extension = R2_ASSET_EXTENSIONS.find((ext) => key.toLowerCase().endsWith(ext))
      if (
        extension &&
        (key.toLowerCase().split('/').includes('assets') ||
          keySet.has(`${key.slice(0, -extension.length)}.meta.json`)) &&
        !key.toLowerCase().includes('.source.')
      ) {
        const slug = key.slice(0, -extension.length)
        if (isValidSlug(slug)) candidateSlugs.add(slug)
      }
    }
  }

  const results = await Promise.all(
    Array.from(candidateSlugs).map(async (slug) => {
      const lookup = await getR2DocBySlug(bucket, slug, {
        includeDrafts: true,
        bypassGates: true,
      })
      if (!lookup || lookup.kind !== 'ok') return null
      const { content: _content, sourceFiles: _sf, ...docMeta } = lookup.doc
      return docMeta as DocMeta
    }),
  )

  return results
    .filter((doc): doc is DocMeta => doc !== null)
    .sort((a, b) => {
      const dateDiff = (b.date ?? '').localeCompare(a.date ?? '')
      return dateDiff !== 0 ? dateDiff : a.title.localeCompare(b.title)
    })
}

export async function getR2DocBySlug(
  bucket: R2BucketLike,
  slug: string,
  options: {
    includeDrafts?: boolean
    bypassGates?: boolean
    metaOverride?: DocMeta | null
  } = {},
): Promise<DocLookupResult | null> {
  const {
    includeDrafts = false,
    bypassGates = false,
    metaOverride = null,
  } = options
  if (!isValidSlug(slug)) return null

  let doc: DocRecord | null = null

  // 1. Markdown document: <slug>.md
  const mdObj = await bucket.get(`${slug}.md`)
  if (mdObj) {
    doc = parseMarkdownDoc(slug, await mdObj.text(), 'r2')
  }

  // 2. Standalone deck / HTML asset: <slug>.html or <slug>.htm
  if (!doc) {
    const [htmlObj, htmObj] = await Promise.all([
      bucket.get(`${slug}.html`),
      bucket.get(`${slug}.htm`),
    ])
    const entryHtml = htmlObj ?? htmObj
    const htmlFormat = htmlObj ? 'html' : 'htm'
    if (entryHtml) {
      const [html, meta] = await Promise.all([
        entryHtml.text(),
        metaOverride ? Promise.resolve(null) : readR2Meta(bucket, `${slug}.meta.json`),
      ])
      const effectiveMeta = metaOverride
        ? {
            title: metaOverride.title,
            description: metaOverride.description,
            date: metaOverride.date,
            type: metaOverride.type,
            assetFormat: metaOverride.assetFormat,
            status: metaOverride.status,
            tags: metaOverride.tags,
            sourceFiles: metaOverride.sourceFilenames,
          }
        : meta
      const sourceFiles = await loadR2StandaloneSourceFiles(
        bucket,
        slug,
        effectiveMeta,
      )
      const isInAssetsFolder = slug.toLowerCase().split('/').includes('assets')
      const defaultType =
        sourceFiles.length > 0 ||
        isInAssetsFolder ||
        effectiveMeta?.type === 'asset'
          ? 'asset'
          : 'deck'
      doc = buildHtmlDocument({
        slug,
        html,
        meta: effectiveMeta,
        sourceFiles,
        source: 'r2',
        defaultType,
        isBundle: false,
        assetFormat:
          effectiveMeta?.assetFormat ??
          (defaultType === 'asset' ? htmlFormat : undefined),
      })
    }
  }

  // 3. Standalone asset: <slug>.<extension>
  if (!doc) {
    const assetMeta = metaOverride
      ? null
      : await readR2Meta(bucket, `${slug}.meta.json`)
    const preferredFormat =
      metaOverride?.type === 'asset'
        ? metaOverride.assetFormat
        : assetMeta?.assetFormat
    const assetExtensions = preferredFormat
      ? [`.${preferredFormat}`]
      : R2_ASSET_EXTENSIONS

    const isInAssetsFolder = slug.toLowerCase().split('/').includes('assets')
    const sidecarDeclaresAsset =
      assetMeta !== null &&
      (assetMeta.type === undefined || assetMeta.type === 'asset')
    const isAsset =
      metaOverride !== null
        ? metaOverride.type === 'asset'
        : isInAssetsFolder || sidecarDeclaresAsset

    if (isAsset) {
      for (const extension of assetExtensions) {
        const objectKey = `${slug}${extension}`
        const isBinary = isBinaryAssetFormat(extension)
        let content = ''

        if (isBinary) {
          const assetHead = await bucket.head(objectKey)
          if (!assetHead) continue
        } else {
          const assetObj = await bucket.get(objectKey)
          if (!assetObj) continue
          content = await assetObj.text()
        }

        const format = extension.slice(1)
        const sourceFiles: DocSourceFile[] = isBinary
          ? []
          : [
              {
                filename: `${slug.split('/').pop()}.${format}`,
                language: getSourceLanguage(`${slug}.${format}`),
                content,
              },
            ]
        const effectiveMeta = metaOverride
          ? {
              title: metaOverride.title,
              description: metaOverride.description,
              date: metaOverride.date,
              type: metaOverride.type,
              assetFormat: metaOverride.assetFormat ?? format,
              status: metaOverride.status,
              tags: metaOverride.tags,
            }
          : { ...assetMeta, type: 'asset' as const, assetFormat: assetMeta?.assetFormat ?? format }
        doc = buildHtmlDocument({
          slug,
          meta: effectiveMeta,
          sourceFiles,
          source: 'r2',
          defaultType: 'asset',
          isBundle: false,
          assetFormat: format,
        })
        break
      }
    }
  }

  // 4. Component bundle: <slug>/preview.html (+ optional meta.json, README.md, source files)
  if (!doc) {
    const previewObj = await bucket.get(`${slug}/preview.html`)
    if (previewObj) {
      const [html, meta, readme] = await Promise.all([
        previewObj.text(),
        metaOverride ? Promise.resolve(null) : readR2Meta(bucket, `${slug}/meta.json`),
        readR2Text(bucket, `${slug}/README.md`),
      ])
      const effectiveMeta = metaOverride
        ? {
            title: metaOverride.title,
            description: metaOverride.description,
            date: metaOverride.date,
            type: metaOverride.type,
            assetFormat: metaOverride.assetFormat,
            status: metaOverride.status,
            tags: metaOverride.tags,
            entryFile: metaOverride.entryFile,
            sourceFiles: metaOverride.sourceFilenames,
          }
        : meta
      const sourceFiles = await loadR2BundleSourceFiles(
        bucket,
        slug,
        effectiveMeta,
      )
      doc = buildHtmlDocument({
        slug,
        html,
        meta: effectiveMeta,
        readme,
        sourceFiles,
        source: 'r2',
        defaultType: 'asset',
        isBundle: true,
        entryFile: 'preview.html',
      })
    }
  }

  // 5. HTML / Taste bundle: <slug>/index.html (+ optional meta.json)
  if (!doc) {
    const indexObj = await bucket.get(`${slug}/index.html`)
    if (indexObj) {
      const [html, meta] = await Promise.all([
        indexObj.text(),
        metaOverride ? Promise.resolve(null) : readR2Meta(bucket, `${slug}/meta.json`),
      ])
      const effectiveMeta = metaOverride
        ? {
            title: metaOverride.title,
            description: metaOverride.description,
            date: metaOverride.date,
            type: metaOverride.type,
            assetFormat: metaOverride.assetFormat,
            status: metaOverride.status,
            tags: metaOverride.tags,
            entryFile: metaOverride.entryFile,
          }
        : meta
      doc = buildHtmlDocument({
        slug,
        html,
        meta: effectiveMeta,
        source: 'r2',
        defaultType: 'deck',
        isBundle: true,
        entryFile: 'index.html',
      })
    }
  }

  if (doc && metaOverride) {
    doc = {
      ...doc,
      title: metaOverride.title,
      description: metaOverride.description ?? doc.description,
      date: metaOverride.date ?? doc.date,
      type: metaOverride.type,
      assetFormat: metaOverride.assetFormat ?? doc.assetFormat,
      status: metaOverride.status,
      tags: metaOverride.tags.length > 0 ? metaOverride.tags : doc.tags,
    }
  }

  if (!doc || (!includeDrafts && doc.status === 'draft')) return null

  if (!bypassGates && isGatedStatus(doc.status)) {
    const { content: _content, sourceFiles: _sourceFiles, ...meta } = doc
    return { kind: 'gated', meta }
  }

  return { kind: 'ok', doc }
}

async function getR2BundleAccessMeta(
  bucket: R2BucketLike,
  slug: string,
  entryFile: 'index.html' | 'preview.html',
): Promise<DocMeta | null> {
  const [meta, readme] = await Promise.all([
    readR2Meta(bucket, `${slug}/meta.json`),
    entryFile === 'preview.html'
      ? readR2Text(bucket, `${slug}/README.md`)
      : Promise.resolve(undefined),
  ])

  const doc = buildHtmlDocument({
    slug,
    meta,
    readme,
    source: 'r2',
    defaultType: entryFile === 'preview.html' ? 'asset' : 'deck',
    isBundle: true,
    entryFile,
  })
  return doc
}

function parseByteRange(
  rangeHeader: string,
  totalSize: number,
): { offset: number; length: number; end: number } | 'unsatisfiable' | null {
  const trimmed = rangeHeader.trim()
  if (!/^bytes=/i.test(trimmed) || trimmed.includes(',')) return null
  if (totalSize <= 0) return 'unsatisfiable'
  const match = /^bytes=(\d*)-(\d*)$/i.exec(trimmed)
  if (!match) return null
  const [, startStr, endStr] = match
  if (!startStr && !endStr) return null

  let start: number
  let end: number
  if (!startStr) {
    const suffixLen = Number(endStr)
    if (!Number.isFinite(suffixLen) || suffixLen <= 0) return 'unsatisfiable'
    start = Math.max(0, totalSize - suffixLen)
    end = totalSize - 1
  } else {
    start = Number(startStr)
    end = endStr ? Math.min(totalSize - 1, Number(endStr)) : totalSize - 1
  }

  if (
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    start < 0 ||
    start >= totalSize ||
    start > end
  ) {
    return 'unsatisfiable'
  }

  return { offset: start, length: end - start + 1, end }
}

function cancelUnusedBody(
  body: ReadableStream | string | ArrayBuffer | undefined,
): void {
  if (
    body &&
    typeof body === 'object' &&
    'cancel' in body &&
    typeof body.cancel === 'function'
  ) {
    void body.cancel().catch(() => {})
  }
}

async function readR2ObjectWithRange(
  bucket: R2BucketLike,
  key: string,
  contentType: string,
  docStatus: DocStatus,
  rangeHeader?: string | null,
): Promise<RawAssetResult> {
  if (rangeHeader) {
    // Retry once if the object changes between `head` and `get` so Content-Range
    // and Content-Length always match the exact object version whose bytes are sent.
    for (let attempt = 0; attempt < 2; attempt++) {
      const head = await bucket.head(key)
      if (!head) return { status: 404 }
      if (typeof head.size !== 'number') break

      const parsed = parseByteRange(rangeHeader, head.size)
      if (parsed === 'unsatisfiable') {
        return { status: 416, totalSize: head.size }
      }
      if (!parsed) break

      const obj = await bucket.get(key, {
        range: { offset: parsed.offset, length: parsed.length },
        ...(head.etag ? { onlyIf: { etagMatches: head.etag } } : {}),
      })
      if (!obj) return { status: 404 }

      // Conditional etag mismatch (R2 returns an object without a body) or
      // concurrent overwrite changed the object's size/etag: retry against new metadata.
      const hasBody = obj.body !== undefined
      const etagChanged = Boolean(head.etag && obj.etag && obj.etag !== head.etag)
      const sizeChanged = typeof obj.size === 'number' && obj.size !== head.size
      if (!hasBody || etagChanged || sizeChanged) {
        cancelUnusedBody(obj.body)
        continue
      }

      const totalSize = typeof obj.size === 'number' ? obj.size : head.size
      const actualOffset =
        typeof obj.range?.offset === 'number' ? obj.range.offset : parsed.offset
      const actualLength =
        typeof obj.range?.length === 'number' ? obj.range.length : parsed.length
      if (actualLength <= 0 || actualOffset + actualLength > totalSize) {
        cancelUnusedBody(obj.body)
        continue
      }

      return {
        status: 206,
        body: obj.body!,
        contentType,
        docStatus,
        contentRange: `bytes ${actualOffset}-${actualOffset + actualLength - 1}/${totalSize}`,
        contentLength: actualLength,
      }
    }
  }

  const obj = await bucket.get(key)
  if (!obj || obj.body === undefined) return { status: 404 }
  return {
    status: 200,
    body: obj.body,
    contentType,
    docStatus,
    contentLength: typeof obj.size === 'number' ? obj.size : undefined,
  }
}

export async function resolveR2RawAsset(
  bucket: R2BucketLike,
  rawSplat: string,
  options: {
    owner?: boolean
    rawBasePath?: string
    rangeHeader?: string | null
    lookupMeta?: (slug: string) => Promise<DocMeta | null>
  } = {},
): Promise<RawAssetResult> {
  const { owner = false, rawBasePath = '/raw', rangeHeader, lookupMeta } = options
  let decoded: string
  try {
    decoded = rawSplat
      .split('/')
      .map((part) => decodeURIComponent(part))
      .join('/')
  } catch {
    return { status: 404 }
  }

  const trimmed = decoded.replace(/^\/+/, '')
  const withoutTrailing = trimmed.replace(/\/+$/, '')
  if (!withoutTrailing) return { status: 404 }

  // Fast-reject traversal, dotfiles, backslashes, null bytes, or feedback segments before touching R2.
  if (trimmed.includes('\0') || trimmed.includes('\\')) return { status: 404 }
  const rawSegments = withoutTrailing.split('/')
  if (
    rawSegments.some(
      (seg) =>
        !seg ||
        seg === '.' ||
        seg === '..' ||
        seg.startsWith('.') ||
        seg.toLowerCase() === 'feedback',
    )
  ) {
    return { status: 404 }
  }

  const assetExtension = R2_RAW_ASSET_EXTENSIONS.find((extension) =>
    withoutTrailing.toLowerCase().endsWith(extension),
  )
  const rawFilename = withoutTrailing.split('/').pop() ?? ''
  if (assetExtension && !/^source(\.[^/]+)?$/i.test(rawFilename)) {
    const assetSlug = withoutTrailing.slice(0, -assetExtension.length)
    if (isValidSlug(assetSlug)) {
      // Check metadata before reading the R2 object body so bundle assets
      // (like frame sequences or videos) never open and drop an unconsumed stream.
      const overrideMeta = lookupMeta ? await lookupMeta(assetSlug) : null
      const sidecarMeta = overrideMeta
        ? null
        : await readR2Meta(bucket, `${assetSlug}.meta.json`)
      const isAsset = overrideMeta
        ? overrideMeta.type === 'asset'
        : sidecarMeta !== null &&
          (sidecarMeta.type === undefined || sidecarMeta.type === 'asset')
      if (isAsset) {
        const doc = overrideMeta
          ? {
              ...overrideMeta,
              assetFormat: overrideMeta.assetFormat ?? assetExtension.slice(1),
            }
          : buildHtmlDocument({
              slug: assetSlug,
              meta: {
                ...sidecarMeta,
                type: 'asset',
                assetFormat: sidecarMeta?.assetFormat ?? assetExtension.slice(1),
              },
              source: 'r2',
              defaultType: 'asset',
              isBundle: false,
              assetFormat: assetExtension.slice(1),
            })
        const sourceFilenames =
          overrideMeta?.sourceFilenames ?? sidecarMeta?.sourceFiles ?? []
        const isRecordedSource = sourceFilenames.some(
          (filename) =>
            filename === withoutTrailing ||
            filename.split('/').pop() === rawFilename,
        )
        if (
          doc.assetFormat &&
          doc.assetFormat !== assetExtension.slice(1) &&
          !isRecordedSource
        ) {
          return { status: 404 }
        }
        if (!owner && doc.status === 'draft') return { status: 404 }
        if (!owner && isGatedStatus(doc.status)) {
          return { status: 403 }
        }
        return readR2ObjectWithRange(
          bucket,
          withoutTrailing,
          getAssetContentType(withoutTrailing),
          owner ? 'unlisted' : doc.status,
          rangeHeader,
        )
      }
    }
  }

  // 1. Exact doc slug request: /raw/<slug> (single-file HTML or redirect for bundle)
  if (isValidSlug(withoutTrailing)) {
    const [htmlObj, htmObj] = await Promise.all([
      bucket.get(`${withoutTrailing}.html`),
      bucket.get(`${withoutTrailing}.htm`),
    ])
    const singleHtml = htmlObj ?? htmObj
    if (singleHtml && singleHtml.body !== undefined) {
      const overrideMeta = lookupMeta ? await lookupMeta(withoutTrailing) : null
      const meta = overrideMeta
        ? null
        : await readR2Meta(bucket, `${withoutTrailing}.meta.json`)
      const doc =
        overrideMeta ??
        buildHtmlDocument({
          slug: withoutTrailing,
          meta,
          source: 'r2',
          defaultType: 'deck',
          isBundle: false,
        })
      if (!owner && doc.status === 'draft') return { status: 404 }
      if (!owner && isGatedStatus(doc.status)) {
        return { status: 403 }
      }
      return {
        status: 200,
        body: singleHtml.body,
        contentType: 'text/html; charset=utf-8',
        docStatus: owner ? 'unlisted' : doc.status,
      }
    }

    const previewHead = await bucket.head(`${withoutTrailing}/preview.html`)
    const indexHead = previewHead
      ? null
      : await bucket.head(`${withoutTrailing}/index.html`)
    const entryFile = previewHead
      ? 'preview.html'
      : indexHead
        ? 'index.html'
        : null

    if (entryFile) {
      const overrideMeta = lookupMeta ? await lookupMeta(withoutTrailing) : null
      const doc =
        overrideMeta ??
        (await getR2BundleAccessMeta(bucket, withoutTrailing, entryFile))
      if (!doc || (!owner && doc.status === 'draft')) return { status: 404 }
      if (!owner && isGatedStatus(doc.status)) {
        return { status: 403 }
      }
      return {
        status: 302,
        location: getRawEntryUrl(
          { ...doc, isBundle: true, entryFile: doc.entryFile ?? entryFile },
          rawBasePath,
        ),
      }
    }
  }

  // 2. Bundle asset request: /raw/<slug>/<assetPath>
  const parts = trimmed.split('/')
  if (parts.length < 2) return { status: 404 }

  // Walk candidate bundle slugs from longest to shortest so nested bundles
  // (e.g. making-software/components/reading-toolbar) match before parent bundles.
  for (let i = parts.length - 1; i >= 1; i--) {
    const candidateSlug = parts.slice(0, i).join('/')
    if (!isValidSlug(candidateSlug)) continue

    const assetPath = parts.slice(i).join('/')
    if (isBlockedAssetPath(assetPath, { allowSource: false })) {
      return { status: 404 }
    }

    const previewHead = await bucket.head(`${candidateSlug}/preview.html`)
    const indexHead = previewHead
      ? null
      : await bucket.head(`${candidateSlug}/index.html`)
    const entryFile = previewHead
      ? 'preview.html'
      : indexHead
        ? 'index.html'
        : null
    if (!entryFile) continue

    const overrideMeta = lookupMeta ? await lookupMeta(candidateSlug) : null
    const doc =
      overrideMeta ??
      (await getR2BundleAccessMeta(bucket, candidateSlug, entryFile))
    if (!doc || (!owner && doc.status === 'draft')) return { status: 404 }
    if (!owner && isGatedStatus(doc.status)) {
      return { status: 403 }
    }

    return readR2ObjectWithRange(
      bucket,
      `${candidateSlug}/${assetPath}`,
      getAssetContentType(assetPath),
      owner ? 'unlisted' : doc.status,
      rangeHeader,
    )
  }

  return { status: 404 }
}

export function createRawResponse(result: RawAssetResult): Response {
  const baseHeaders: Record<string, string> = {
    'X-Robots-Tag': 'noindex, nofollow',
    'X-Content-Type-Options': 'nosniff',
  }

  if (result.status === 302) {
    return new Response(null, {
      status: 302,
      headers: {
        ...baseHeaders,
        Location: result.location,
      },
    })
  }

  if (result.status === 403) {
    return new Response('Access restricted', {
      status: 403,
      headers: {
        ...baseHeaders,
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'private, no-store',
      },
    })
  }

  if (result.status === 503) {
    return new Response('Service temporarily unavailable', {
      status: 503,
      headers: {
        ...baseHeaders,
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'private, no-store',
      },
    })
  }

  if (result.status === 404) {
    return new Response('Not Found', {
      status: 404,
      headers: {
        ...baseHeaders,
        'Content-Type': 'text/plain; charset=utf-8',
      },
    })
  }

  if (result.status === 416) {
    return new Response('Range Not Satisfiable', {
      status: 416,
      headers: {
        ...baseHeaders,
        'Content-Type': 'text/plain; charset=utf-8',
        'Content-Range': `bytes */${result.totalSize}`,
      },
    })
  }

  const cacheControl =
    result.docStatus === 'public'
      ? 'public, max-age=60'
      : 'private, no-store'

  if (result.status === 206) {
    return new Response(result.body, {
      status: 206,
      headers: {
        ...baseHeaders,
        'Content-Type': result.contentType,
        'Accept-Ranges': 'bytes',
        'Content-Range': result.contentRange,
        'Content-Length': String(result.contentLength),
        'Cache-Control': cacheControl,
      },
    })
  }

  return new Response(result.body, {
    status: 200,
    headers: {
      ...baseHeaders,
      'Content-Type': result.contentType,
      'Accept-Ranges': 'bytes',
      ...(result.contentLength !== undefined
        ? { 'Content-Length': String(result.contentLength) }
        : {}),
      'Cache-Control': cacheControl,
    },
  })
}
