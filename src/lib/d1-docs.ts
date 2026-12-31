import { and, desc, eq, sql } from 'drizzle-orm'
import { docs, pageViews, type DocRow, type DocsDb } from '~/db'
import {
  clampHeartbeatDelta,
  clampPageNumber,
  MAX_TOTAL_ACTIVE_MS,
  type DocAnalyticsLocation,
  type DocAnalyticsSummary,
  type DocAnalyticsVisit,
} from '~/lib/analytics'
import {
  parseDocType,
  parseAssetFormat,
  parseStatus,
  type DocMeta,
  type DocStatus,
  type DocType,
} from '~/lib/docs'

function parseJsonStringArray(raw: string | null | undefined): string[] {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed.filter((item): item is string => typeof item === 'string')
  } catch {
    return []
  }
}

export function docRowToMeta(row: DocRow): DocMeta {
  const sourceFilenames = parseJsonStringArray(row.sourceFilesJson)
  const assetFormat = parseAssetFormat(row.assetFormat ?? undefined)
  return {
    slug: row.slug,
    title: row.title,
    description: row.description ?? undefined,
    date: row.docDate ?? undefined,
    type: parseDocType(row.type, 'doc'),
    ...(assetFormat ? { assetFormat } : {}),
    status: parseStatus(row.status, 'draft'),
    tags: parseJsonStringArray(row.tagsJson),
    source: 'r2',
    ...(row.isBundle === 1 ? { isBundle: true } : {}),
    ...(row.entryFile ? { entryFile: row.entryFile } : {}),
    ...(sourceFilenames.length > 0 ? { sourceFilenames } : {}),
  }
}

export async function listD1Docs(
  db: DocsDb,
  options: { onlyPublic?: boolean } = {},
): Promise<DocMeta[]> {
  const { onlyPublic = false } = options
  const rows = onlyPublic
    ? await db
        .select()
        .from(docs)
        .where(eq(docs.status, 'public'))
        .orderBy(desc(docs.docDate), docs.title)
    : await db.select().from(docs).orderBy(desc(docs.docDate), docs.title)

  return rows.map(docRowToMeta)
}

export async function getD1DocMeta(
  db: DocsDb,
  slug: string,
): Promise<DocMeta | null> {
  const [row] = await db
    .select()
    .from(docs)
    .where(eq(docs.slug, slug))
    .limit(1)
  return row ? docRowToMeta(row) : null
}

export interface UpsertD1DocInput {
  slug: string
  title: string
  description?: string | null
  type: DocType
  assetFormat?: string | null
  r2Key: string
  isBundle?: boolean
  entryFile?: string | null
  sourceFilenames?: string[]
  status: DocStatus
  passcodeHash?: string | null
  tags?: string[]
  docDate?: string | null
  updatedAt?: string
}

export async function upsertD1Doc(
  db: DocsDb,
  input: UpsertD1DocInput,
): Promise<void> {
  const now = input.updatedAt ?? new Date().toISOString()
  await db
    .insert(docs)
    .values({
      slug: input.slug,
      title: input.title,
      description: input.description ?? null,
      type: input.type,
      assetFormat: input.assetFormat ?? null,
      r2Key: input.r2Key,
      isBundle: input.isBundle ? 1 : 0,
      entryFile: input.entryFile ?? null,
      sourceFilesJson: JSON.stringify(input.sourceFilenames ?? []),
      status: input.status,
      passcodeHash: input.passcodeHash ?? null,
      tagsJson: JSON.stringify(input.tags ?? []),
      docDate: input.docDate ?? null,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: docs.slug,
      set: {
        title: input.title,
        description: input.description ?? null,
        type: input.type,
        assetFormat: input.assetFormat ?? null,
        r2Key: input.r2Key,
        isBundle: input.isBundle ? 1 : 0,
        entryFile: input.entryFile ?? null,
        sourceFilesJson: JSON.stringify(input.sourceFilenames ?? []),
        status: input.status,
        passcodeHash: input.passcodeHash ?? null,
        tagsJson: JSON.stringify(input.tags ?? []),
        docDate: input.docDate ?? null,
        updatedAt: now,
      },
    })
}

export async function updateD1DocStatus(
  db: DocsDb,
  slug: string,
  input: { status: DocStatus; updatedAt?: string },
): Promise<boolean> {
  const [existing] = await db
    .select({ slug: docs.slug })
    .from(docs)
    .where(eq(docs.slug, slug))
    .limit(1)

  if (!existing) return false

  await db
    .update(docs)
    .set({
      status: input.status,
      updatedAt: input.updatedAt ?? new Date().toISOString(),
    })
    .where(eq(docs.slug, slug))

  return true
}

export async function deleteD1Doc(db: DocsDb, slug: string): Promise<boolean> {
  const [existing] = await db
    .select({ slug: docs.slug })
    .from(docs)
    .where(eq(docs.slug, slug))
    .limit(1)

  if (!existing) return false

  await db.delete(docs).where(eq(docs.slug, slug))
  return true
}

export interface RecordPageViewInput {
  id: string
  slug: string
  viewerHash: string | null
  viewerName?: string | null
  viewerEmail?: string | null
  country?: string | null
  city?: string | null
  referrer?: string | null
  userAgent?: string | null
  nowIso?: string
}

export async function recordPageView(
  db: DocsDb,
  input: RecordPageViewInput,
): Promise<{ id: string }> {
  const now = input.nowIso ?? new Date().toISOString()
  await db
    .insert(pageViews)
    .values({
      id: input.id,
      slug: input.slug,
      viewerHash: input.viewerHash,
      viewerName: input.viewerName ?? null,
      viewerEmail: input.viewerEmail ?? null,
      country: input.country ?? null,
      city: input.city ?? null,
      referrer: input.referrer ?? null,
      userAgent: input.userAgent ?? null,
      lastPage: null,
      startedAt: now,
      lastSeenAt: now,
      activeMs: 0,
    })
    .onConflictDoNothing({ target: pageViews.id })

  return { id: input.id }
}

export async function recordHeartbeat(
  db: DocsDb,
  input: {
    viewId: string
    slug: string
    deltaMs: number
    pageNumber?: number | null
    nowIso?: string
  },
): Promise<{ updated: boolean; activeMs?: number }> {
  const deltaMs = clampHeartbeatDelta(input.deltaMs)
  const pageNumber = clampPageNumber(input.pageNumber)

  const [existing] = await db
    .select({
      id: pageViews.id,
      activeMs: pageViews.activeMs,
      lastPage: pageViews.lastPage,
    })
    .from(pageViews)
    .where(and(eq(pageViews.id, input.viewId), eq(pageViews.slug, input.slug)))
    .limit(1)

  if (!existing) {
    return { updated: false }
  }

  const nextActiveMs = Math.min(
    MAX_TOTAL_ACTIVE_MS,
    existing.activeMs + deltaMs,
  )
  const now = input.nowIso ?? new Date().toISOString()

  await db
    .update(pageViews)
    .set({
      activeMs: nextActiveMs,
      lastSeenAt: now,
      ...(pageNumber !== null ? { lastPage: pageNumber } : {}),
    })
    .where(and(eq(pageViews.id, input.viewId), eq(pageViews.slug, input.slug)))

  return { updated: true, activeMs: nextActiveMs }
}

export async function getDocAnalytics(
  db: DocsDb,
  slug: string,
  options: { recentLimit?: number } = {},
): Promise<DocAnalyticsSummary> {
  const recentLimit = options.recentLimit ?? 25

  const [aggRows, locationRows, recentRows] = await Promise.all([
    db
      .select({
        totalViews: sql<number>`count(*)`,
        uniqueViewers: sql<number>`count(distinct coalesce(${pageViews.viewerEmail}, ${pageViews.viewerHash}, ${pageViews.id}))`,
        totalActiveMs: sql<number>`coalesce(sum(${pageViews.activeMs}), 0)`,
      })
      .from(pageViews)
      .where(eq(pageViews.slug, slug)),
    db
      .select({
        country: pageViews.country,
        city: pageViews.city,
        views: sql<number>`count(*)`,
      })
      .from(pageViews)
      .where(eq(pageViews.slug, slug))
      .groupBy(pageViews.country, pageViews.city)
      .orderBy(desc(sql<number>`count(*)`))
      .limit(8),
    db
      .select({
        id: pageViews.id,
        viewerName: pageViews.viewerName,
        viewerEmail: pageViews.viewerEmail,
        country: pageViews.country,
        city: pageViews.city,
        referrer: pageViews.referrer,
        lastPage: pageViews.lastPage,
        startedAt: pageViews.startedAt,
        lastSeenAt: pageViews.lastSeenAt,
        activeMs: pageViews.activeMs,
      })
      .from(pageViews)
      .where(eq(pageViews.slug, slug))
      .orderBy(desc(pageViews.startedAt))
      .limit(recentLimit),
  ])

  const agg = aggRows[0]
  const totalViews = Number(agg?.totalViews ?? 0)
  const uniqueViewers = Number(agg?.uniqueViewers ?? 0)
  const totalActiveMs = Number(agg?.totalActiveMs ?? 0)
  const avgActiveMs =
    totalViews > 0 ? Math.round(totalActiveMs / totalViews) : 0

  const locations: DocAnalyticsLocation[] = locationRows.map((row) => ({
    country: row.country ?? null,
    city: row.city ?? null,
    views: Number(row.views ?? 0),
  }))

  const recentVisits: DocAnalyticsVisit[] = recentRows.map((row) => ({
    id: row.id,
    viewerName: row.viewerName ?? null,
    viewerEmail: row.viewerEmail ?? null,
    country: row.country ?? null,
    city: row.city ?? null,
    referrer: row.referrer ?? null,
    lastPage: row.lastPage ?? null,
    startedAt: row.startedAt,
    lastSeenAt: row.lastSeenAt,
    activeMs: Number(row.activeMs ?? 0),
  }))

  return {
    slug,
    totalViews,
    uniqueViewers,
    avgActiveMs,
    totalActiveMs,
    locations,
    recentVisits,
  }
}

export async function getAllDocViewCounts(
  db: DocsDb,
): Promise<Record<string, number>> {
  const rows = await db
    .select({
      slug: pageViews.slug,
      views: sql<number>`count(*)`,
    })
    .from(pageViews)
    .groupBy(pageViews.slug)

  const counts: Record<string, number> = {}
  for (const row of rows) {
    counts[row.slug] = Number(row.views ?? 0)
  }
  return counts
}
