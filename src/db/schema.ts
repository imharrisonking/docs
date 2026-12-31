import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'

export const docs = sqliteTable('docs', {
  slug: text('slug').primaryKey(),
  title: text('title').notNull(),
  description: text('description'),
  type: text('type').notNull().default('doc'),
  assetFormat: text('asset_format'),
  r2Key: text('r2_key').notNull(),
  isBundle: integer('is_bundle').notNull().default(0),
  entryFile: text('entry_file'),
  sourceFilesJson: text('source_files_json').notNull().default('[]'),
  status: text('status').notNull().default('draft'),
  passcodeHash: text('passcode_hash'),
  tagsJson: text('tags_json').notNull().default('[]'),
  docDate: text('doc_date'),
  updatedAt: text('updated_at').notNull(),
})

export const pageViews = sqliteTable(
  'page_views',
  {
    id: text('id').primaryKey(),
    slug: text('slug').notNull(),
    viewerHash: text('viewer_hash'),
    viewerName: text('viewer_name'),
    viewerEmail: text('viewer_email'),
    country: text('country'),
    city: text('city'),
    referrer: text('referrer'),
    userAgent: text('user_agent'),
    lastPage: integer('last_page'),
    startedAt: text('started_at').notNull(),
    lastSeenAt: text('last_seen_at').notNull(),
    activeMs: integer('active_ms').notNull().default(0),
  },
  (table) => [
    index('idx_page_views_slug_started').on(table.slug, table.startedAt),
  ],
)

export type DocRow = typeof docs.$inferSelect
export type NewDocRow = typeof docs.$inferInsert
export type PageViewRow = typeof pageViews.$inferSelect
export type NewPageViewRow = typeof pageViews.$inferInsert
