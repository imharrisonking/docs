import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { describe, expect, it } from 'vitest'
import { createDb } from '~/db'
import { MAX_HEARTBEAT_DELTA_MS, MAX_TOTAL_ACTIVE_MS } from '../analytics'
import {
  deleteD1Doc,
  getAllDocViewCounts,
  getD1DocMeta,
  getDocAnalytics,
  listD1Docs,
  recordHeartbeat,
  recordPageView,
  updateD1DocStatus,
  upsertD1Doc,
} from '../d1-docs'

/**
 * Minimal D1Database shim backed by Node 24's built-in `node:sqlite` DatabaseSync
 * so Drizzle ORM D1 queries and real SQL migrations run directly in Vitest.
 */
function createSqliteD1Shim(): D1Database {
  const sqlite = new DatabaseSync(':memory:')

  const migrationsDir = path.resolve(process.cwd(), 'drizzle/migrations')
  for (const filename of fs.readdirSync(migrationsDir).filter((name) => /^\d+_.*\.sql$/.test(name)).sort()) {
    const migrationSql = fs.readFileSync(path.join(migrationsDir, filename), 'utf-8')
    for (const statement of migrationSql.split('--> statement-breakpoint')) {
      const trimmed = statement.trim()
      if (trimmed) sqlite.exec(trimmed)
    }
  }

  function makePrepared(query: string, params: unknown[] = []) {
    const runMeta = () => ({
      duration: 0,
      size_after: 0,
      rows_read: 0,
      rows_written: 0,
      last_row_id: 0,
      changed_db: true,
      changes: 0,
    })

    return {
      bind(...nextParams: unknown[]) {
        return makePrepared(query, nextParams)
      },
      async all() {
        const stmt = sqlite.prepare(query)
        const results = stmt.all(...(params as never[]))
        return { success: true, results, meta: runMeta() }
      },
      async raw(options?: { columnNames?: boolean }) {
        const stmt = sqlite.prepare(query)
        const rows = stmt.all(...(params as never[])) as Array<Record<string, unknown>>
        const colNames = stmt.columns().map((c) => c.name)
        const values = rows.map((row) => colNames.map((name) => row[name]))
        return options?.columnNames ? [colNames, ...values] : values
      },
      async first(colName?: string) {
        const stmt = sqlite.prepare(query)
        const row = stmt.get(...(params as never[])) as Record<string, unknown> | undefined
        if (!row) return null
        return colName ? (row[colName] ?? null) : row
      },
      async run() {
        const stmt = sqlite.prepare(query)
        const info = stmt.run(...(params as never[]))
        return {
          success: true,
          results: [],
          meta: {
            ...runMeta(),
            changes: Number(info.changes ?? 0),
            last_row_id: Number(info.lastInsertRowid ?? 0),
          },
        }
      },
    }
  }

  return {
    prepare(query: string) {
      return makePrepared(query)
    },
    async batch(statements: Array<{ all: () => Promise<unknown> }>) {
      return Promise.all(statements.map((stmt) => stmt.all()))
    },
    async exec(query: string) {
      sqlite.exec(query)
      return { count: 1, duration: 0 }
    },
    async dump() {
      return new ArrayBuffer(0)
    },
  } as unknown as D1Database
}

describe('D1 Drizzle metadata & viewer analytics', () => {
  it('migrates legacy stored type labels to the four current types', () => {
    const sqlite = new DatabaseSync(':memory:')
    const migrationsDir = path.resolve(process.cwd(), 'drizzle/migrations')
    const initSql = fs.readFileSync(path.join(migrationsDir, '0000_init.sql'), 'utf-8')
    for (const statement of initSql.split('--> statement-breakpoint')) {
      if (statement.trim()) sqlite.exec(statement)
    }

    sqlite.exec(`
      INSERT INTO docs (slug, title, type, r2_key, is_bundle, source_files_json, published, visibility, updated_at)
      VALUES
        ('old-doc', 'Old Doc', 'markdown', 'old-doc.md', 0, '[]', 0, 'unlisted', '2026-12-19'),
        ('old-deck', 'Old Deck', 'html', 'old-deck.html', 0, '[]', 0, 'unlisted', '2026-12-19'),
        ('old-component', 'Old Component', 'component', 'old-component.html', 0, '[\"Widget.tsx\"]', 0, 'unlisted', '2026-12-19'),
        ('old-bundle', 'Old Bundle', 'component', 'old-bundle/preview.html', 1, '[\"Widget.tsx\"]', 0, 'unlisted', '2026-12-19')
    `)

    const migrationSql = fs.readFileSync(
      path.join(migrationsDir, '0001_doc_type_asset_format.sql'),
      'utf-8',
    )
    for (const statement of migrationSql.split('--> statement-breakpoint')) {
      if (statement.trim()) sqlite.exec(statement)
    }

    const migrated = sqlite
      .prepare('SELECT slug, type, asset_format FROM docs ORDER BY slug')
      .all()
    expect(migrated).toEqual([
      { slug: 'old-bundle', type: 'asset', asset_format: 'tsx' },
      { slug: 'old-component', type: 'asset', asset_format: 'html' },
      { slug: 'old-deck', type: 'deck', asset_format: null },
      { slug: 'old-doc', type: 'doc', asset_format: null },
    ])
    sqlite.close()
  })

  it('migrates legacy published + visibility columns into canonical status', () => {
    const sqlite = new DatabaseSync(':memory:')
    const migrationsDir = path.resolve(process.cwd(), 'drizzle/migrations')
    for (const file of ['0000_init.sql', '0001_doc_type_asset_format.sql']) {
      const sqlText = fs.readFileSync(path.join(migrationsDir, file), 'utf-8')
      for (const statement of sqlText.split('--> statement-breakpoint')) {
        if (statement.trim()) sqlite.exec(statement)
      }
    }

    sqlite.exec(`
      INSERT INTO docs (slug, title, type, r2_key, is_bundle, source_files_json, published, visibility, updated_at)
      VALUES
        ('draft-public', 'Draft Public', 'doc', 'draft-public.md', 0, '[]', 0, 'public', '2026-12-19'),
        ('draft-unlisted', 'Draft Unlisted', 'doc', 'draft-unlisted.md', 0, '[]', 0, 'unlisted', '2026-12-19'),
        ('live-unlisted', 'Live Unlisted', 'doc', 'live-unlisted.md', 0, '[]', 1, 'unlisted', '2026-12-19'),
        ('live-public', 'Live Public', 'doc', 'live-public.md', 0, '[]', 1, 'public', '2026-12-19'),
        ('live-passcode', 'Live Passcode', 'doc', 'live-passcode.md', 0, '[]', 1, 'passcode', '2026-12-19'),
        ('live-email', 'Live Email', 'doc', 'live-email.md', 0, '[]', 1, 'email', '2026-12-19')
    `)

    const statusMigration = fs.readFileSync(
      path.join(migrationsDir, '0002_canonical_doc_status.sql'),
      'utf-8',
    )
    for (const statement of statusMigration.split('--> statement-breakpoint')) {
      if (statement.trim()) sqlite.exec(statement)
    }

    const migrated = sqlite
      .prepare('SELECT slug, status FROM docs ORDER BY slug')
      .all()
    expect(migrated).toEqual([
      { slug: 'draft-public', status: 'draft' },
      { slug: 'draft-unlisted', status: 'draft' },
      { slug: 'live-email', status: 'email' },
      { slug: 'live-passcode', status: 'passcode' },
      { slug: 'live-public', status: 'public' },
      { slug: 'live-unlisted', status: 'unlisted' },
    ])

    const columns = (
      sqlite.prepare('PRAGMA table_info(docs)').all() as Array<{ name: string }>
    ).map((col) => col.name)
    expect(columns).toContain('status')
    expect(columns).not.toContain('published')
    expect(columns).not.toContain('visibility')
    sqlite.close()
  })

  it('upserts and queries docs cleanly across public and owner views', async () => {
    const db = createDb(createSqliteD1Shim())

    await upsertD1Doc(db, {
      slug: 'welcome-r2',
      title: 'Welcome to Docs',
      description: 'Public intro',
      type: 'doc',
      r2Key: 'welcome-r2.md',
      status: 'public',
      tags: ['intro'],
      docDate: '2026-12-18',
    })

    await upsertD1Doc(db, {
      slug: 'making-software/components/reading-toolbar',
      title: 'Reading Toolbar',
      type: 'asset',
      assetFormat: 'tsx',
      r2Key: 'making-software/components/reading-toolbar/preview.html',
      isBundle: true,
      entryFile: 'preview.html',
      sourceFilenames: ['ReadingToolbar.tsx'],
      status: 'draft',
      tags: ['ui', 'toolbar'],
      docDate: '2026-12-19',
    })

    const publicOnly = await listD1Docs(db, { onlyPublic: true })
    expect(publicOnly.map((d) => d.slug)).toEqual(['welcome-r2'])

    const allDocs = await listD1Docs(db, { onlyPublic: false })
    expect(allDocs.map((d) => d.slug)).toEqual([
      'making-software/components/reading-toolbar',
      'welcome-r2',
    ])

    const toolbar = await getD1DocMeta(
      db,
      'making-software/components/reading-toolbar',
    )
    expect(toolbar?.type).toBe('asset')
    expect(toolbar?.assetFormat).toBe('tsx')
    expect(toolbar?.status).toBe('draft')
    expect(toolbar?.isBundle).toBe(true)
    expect(toolbar?.entryFile).toBe('preview.html')
    expect(toolbar?.sourceFilenames).toEqual(['ReadingToolbar.tsx'])

    // Flip status via D1 and verify public listing updates immediately
    const updated = await updateD1DocStatus(
      db,
      'making-software/components/reading-toolbar',
      { status: 'public' },
    )
    expect(updated).toBe(true)
    expect(
      (await listD1Docs(db, { onlyPublic: true })).map((d) => d.slug),
    ).toEqual(['making-software/components/reading-toolbar', 'welcome-r2'])

    // Delete doc row cleanly
    expect(
      await deleteD1Doc(db, 'making-software/components/reading-toolbar'),
    ).toBe(true)
    expect(
      await getD1DocMeta(db, 'making-software/components/reading-toolbar'),
    ).toBeNull()
  })

  it('records views, applies capped heartbeats, rejects wrong-slug updates, and aggregates analytics', async () => {
    const db = createDb(createSqliteD1Shim())

    await recordPageView(db, {
      id: 'view-aaaa-1111',
      slug: 'pitch-deck',
      viewerHash: 'hash-alice',
      viewerName: 'Alice',
      country: 'GB',
      city: 'London',
      referrer: 'https://linkedin.com',
      nowIso: '2026-12-19T10:00:00.000Z',
    })

    // Duplicate viewId is idempotent
    await recordPageView(db, {
      id: 'view-aaaa-1111',
      slug: 'pitch-deck',
      viewerHash: 'hash-alice',
      country: 'GB',
      city: 'London',
      nowIso: '2026-12-19T10:00:05.000Z',
    })

    await recordPageView(db, {
      id: 'view-bbbb-2222',
      slug: 'pitch-deck',
      viewerHash: 'hash-alice',
      viewerName: 'Alice',
      country: 'GB',
      city: 'London',
      nowIso: '2026-12-19T10:05:00.000Z',
    })

    await recordPageView(db, {
      id: 'view-cccc-3333',
      slug: 'pitch-deck',
      viewerHash: 'hash-bob',
      viewerEmail: 'bob@example.com',
      country: 'US',
      city: 'San Francisco',
      nowIso: '2026-12-19T10:10:00.000Z',
    })

    // Valid heartbeat updates activeMs & lastPage
    const hb1 = await recordHeartbeat(db, {
      viewId: 'view-aaaa-1111',
      slug: 'pitch-deck',
      deltaMs: 45_000,
      pageNumber: 3,
      nowIso: '2026-12-19T10:00:45.000Z',
    })
    expect(hb1).toEqual({ updated: true, activeMs: 45_000 })

    // Wrong slug is rejected
    const wrongSlug = await recordHeartbeat(db, {
      viewId: 'view-aaaa-1111',
      slug: 'other-doc',
      deltaMs: 10_000,
    })
    expect(wrongSlug).toEqual({ updated: false })

    // Oversized delta is clamped to MAX_HEARTBEAT_DELTA_MS
    const clamped = await recordHeartbeat(db, {
      viewId: 'view-cccc-3333',
      slug: 'pitch-deck',
      deltaMs: MAX_TOTAL_ACTIVE_MS * 10,
      pageNumber: 7,
    })
    expect(clamped).toEqual({ updated: true, activeMs: MAX_HEARTBEAT_DELTA_MS })

    const summary = await getDocAnalytics(db, 'pitch-deck')
    expect(summary.totalViews).toBe(3)
    expect(summary.uniqueViewers).toBe(2) // Alice (hash-alice) + Bob (bob@example.com)
    expect(summary.totalActiveMs).toBe(45_000 + MAX_HEARTBEAT_DELTA_MS)
    expect(summary.avgActiveMs).toBe(
      Math.round((45_000 + MAX_HEARTBEAT_DELTA_MS) / 3),
    )
    expect(summary.locations[0]).toEqual({
      country: 'GB',
      city: 'London',
      views: 2,
    })
    expect(summary.recentVisits[0]?.viewerEmail).toBe('bob@example.com')
    expect(summary.recentVisits[0]?.lastPage).toBe(7)
    expect(summary.recentVisits[2]?.viewerName).toBe('Alice')
    expect(summary.recentVisits[2]?.lastPage).toBe(3)

    await recordPageView(db, {
      id: 'view-dddd-4444',
      slug: 'other-brief',
      viewerHash: 'hash-bob',
      nowIso: '2026-12-19T10:20:00.000Z',
    })
    expect(await getAllDocViewCounts(db)).toEqual({
      'pitch-deck': 3,
      'other-brief': 1,
    })
  })
})
