import { env } from 'cloudflare:workers'
import { inlineHtmlBySlug, localDocs } from 'virtual:docs-content'
import { createDb, type DocsDb } from '~/db'
import type { DocAnalyticsSummary } from '~/lib/analytics'
import {
  getAllDocViewCounts,
  getD1DocMeta,
  getDocAnalytics,
  listD1Docs,
} from '~/lib/d1-docs'
import {
  isLiveStatus,
  isValidSlug,
  type DocLookupResult,
  type DocMeta,
  type DocRecord,
} from '~/lib/docs'
import {
  getR2DocBySlug,
  listAllR2Docs,
  listR2PublicDocs,
  resolveR2RawAsset,
  type R2BucketLike,
  type RawAssetResult,
} from '~/lib/r2-docs'

function getR2Bucket(): R2BucketLike | null {
  const candidate = (env as Partial<Cloudflare.Env>).DOCS_BUCKET
  return (candidate as unknown as R2BucketLike) ?? null
}

export function getDocsDbServer(): DocsDb | null {
  const candidate = (env as Partial<Cloudflare.Env>).DOCS_DB
  return candidate ? createDb(candidate) : null
}

function sortDocs(docsList: DocMeta[]): DocMeta[] {
  return [...docsList].sort((a, b) => {
    const dateDiff = (b.date ?? '').localeCompare(a.date ?? '')
    return dateDiff !== 0 ? dateDiff : a.title.localeCompare(b.title)
  })
}

export async function listDocsServer(): Promise<DocMeta[]> {
  if (import.meta.env.DEV) {
    return sortDocs(
      localDocs.map(({ content: _content, sourceFiles: _sf, ...meta }) => meta),
    )
  }

  const db = getDocsDbServer()
  if (db) {
    try {
      const d1Docs = await listD1Docs(db, { onlyPublic: true })
      if (d1Docs.length > 0) return sortDocs(d1Docs)
    } catch {
      // Fall back to R2 if D1 hasn't been populated yet.
    }
  }

  const bucket = getR2Bucket()
  if (!bucket) return []
  return sortDocs(await listR2PublicDocs(bucket))
}

export async function listOwnerDocsServer(): Promise<DocMeta[]> {
  if (import.meta.env.DEV) {
    return sortDocs(
      localDocs.map(({ content: _content, sourceFiles: _sf, ...meta }) => meta),
    )
  }

  const db = getDocsDbServer()
  if (db) {
    try {
      const d1Docs = await listD1Docs(db, { onlyPublic: false })
      if (d1Docs.length > 0) return sortDocs(d1Docs)
    } catch {
      // Fall back to R2 scan if D1 has no rows yet.
    }
  }

  const bucket = getR2Bucket()
  if (!bucket) return []
  return listAllR2Docs(bucket)
}

async function lookupD1Meta(slug: string): Promise<DocMeta | null> {
  const db = getDocsDbServer()
  if (!db) return null
  // Intentionally do NOT swallow D1 errors: failing closed prevents stale R2
  // frontmatter from reopening a document that was moved to `draft` in D1.
  return getD1DocMeta(db, slug)
}

export async function getDocBySlugServer(
  slug: string,
): Promise<DocLookupResult | null> {
  if (!isValidSlug(slug)) return null

  if (import.meta.env.DEV) {
    const match = localDocs.find((entry) => entry.slug === slug)
    if (!match) return null
    return { kind: 'ok', doc: match }
  }

  const bucket = getR2Bucket()
  if (!bucket) return null
  const metaOverride = await lookupD1Meta(slug)
  return getR2DocBySlug(bucket, slug, { metaOverride })
}

export async function getOwnerDocBySlugServer(
  slug: string,
): Promise<DocRecord | null> {
  if (!isValidSlug(slug)) return null

  if (import.meta.env.DEV) {
    return localDocs.find((entry) => entry.slug === slug) ?? null
  }

  const bucket = getR2Bucket()
  if (!bucket) return null
  const metaOverride = await lookupD1Meta(slug)
  const result = await getR2DocBySlug(bucket, slug, {
    includeDrafts: true,
    bypassGates: true,
    metaOverride,
  })
  return result?.kind === 'ok' ? result.doc : null
}

export async function isTrackablePublicDocServer(slug: string): Promise<boolean> {
  if (!isValidSlug(slug)) return false
  const lookup = await getDocBySlugServer(slug)
  if (!lookup) return false
  const meta = lookup.kind === 'ok' ? lookup.doc : lookup.meta
  return isLiveStatus(meta.status)
}

export async function getDocAnalyticsServer(
  slug: string,
): Promise<DocAnalyticsSummary> {
  const empty: DocAnalyticsSummary = {
    slug,
    totalViews: 0,
    uniqueViewers: 0,
    avgActiveMs: 0,
    totalActiveMs: 0,
    locations: [],
    recentVisits: [],
  }

  const db = getDocsDbServer()
  if (!db) return empty

  try {
    return await getDocAnalytics(db, slug)
  } catch {
    return empty
  }
}

export async function getAllDocViewCountsServer(): Promise<
  Record<string, number>
> {
  const db = getDocsDbServer()
  if (!db) return {}
  try {
    return await getAllDocViewCounts(db)
  } catch {
    return {}
  }
}

export async function getRawAssetServer(
  rawSplat: string,
  rangeHeader?: string | null,
): Promise<RawAssetResult> {
  if (import.meta.env.DEV) {
    const slug = rawSplat.replace(/^\/+|\/+$/g, '')
    const inline = inlineHtmlBySlug[slug]
    if (inline !== undefined) {
      return {
        status: 200,
        body: inline,
        contentType: 'text/html; charset=utf-8',
        docStatus: 'unlisted',
      }
    }
    return { status: 404 }
  }

  const bucket = getR2Bucket()
  if (!bucket) return { status: 404 }
  try {
    return await resolveR2RawAsset(bucket, rawSplat, {
      rangeHeader,
      lookupMeta: lookupD1Meta,
    })
  } catch {
    return { status: 503 }
  }
}

export async function getOwnerRawAssetServer(
  rawSplat: string,
  rangeHeader?: string | null,
): Promise<RawAssetResult> {
  if (import.meta.env.DEV) {
    const slug = rawSplat.replace(/^\/+|\/+$/g, '')
    const inline = inlineHtmlBySlug[slug]
    if (inline !== undefined) {
      return {
        status: 200,
        body: inline,
        contentType: 'text/html; charset=utf-8',
        docStatus: 'unlisted',
      }
    }
    return { status: 404 }
  }

  const bucket = getR2Bucket()
  if (!bucket) return { status: 404 }
  try {
    return await resolveR2RawAsset(bucket, rawSplat, {
      owner: true,
      rawBasePath: '/api/studio/raw',
      rangeHeader,
      lookupMeta: lookupD1Meta,
    })
  } catch {
    return { status: 503 }
  }
}
