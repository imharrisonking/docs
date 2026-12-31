import { describe, expect, it } from 'vitest'
import {
  buildDocTree,
  collectAllFolderIds,
  collectAllTags,
  DEFAULT_FILTERS,
  filterDocs,
  getAncestorFolderIds,
  getBreadcrumbSegments,
  sortDocsList,
} from '../doc-tree'
import type { DocMeta } from '../docs'

const sampleDocs: DocMeta[] = [
  {
    slug: 'hello-docs',
    title: 'Hello Docs',
    description: 'Welcome guide',
    date: '2026-12-17',
    type: 'doc',
    status: 'public',
    tags: ['intro'],
    source: 'content',
  },
  {
    slug: 'components',
    title: 'Spun-Out Components Index',
    date: '2026-12-18',
    type: 'doc',
    status: 'draft',
    tags: ['design', 'components'],
    source: 'local',
  },
  {
    slug: 'making-software',
    title: 'Taste · Making Software',
    type: 'deck',
    status: 'draft',
    tags: ['taste'],
    source: 'local',
    isBundle: true,
    entryFile: 'index.html',
  },
  {
    slug: 'making-software/design-system',
    title: 'Making Software Design System',
    date: '2026-12-19',
    type: 'deck',
    status: 'draft',
    tags: ['design'],
    source: 'local',
    isBundle: true,
    entryFile: 'index.html',
  },
  {
    slug: 'making-software/components/reading-toolbar',
    title: 'ReadingToolbar',
    description: 'Sticky frosted top bar',
    type: 'asset',
    status: 'draft',
    tags: ['ui', 'toolbar'],
    source: 'local',
    isBundle: true,
    entryFile: 'preview.html',
  },
  {
    slug: 'making-software/components/vernier-scrollbar',
    title: 'VernierScrollbar',
    date: '2026-12-18',
    type: 'asset',
    status: 'unlisted',
    tags: ['ui'],
    source: 'local',
    isBundle: true,
    entryFile: 'preview.html',
  },
  {
    slug: 'clients/acme/brief',
    title: 'Acme Launch Brief',
    date: '2026-12-15',
    type: 'doc',
    status: 'passcode',
    tags: ['client'],
    source: 'local',
  },
]

describe('doc-tree utilities', () => {
  it('builds a recursive folder tree with hybrid doc-as-folder nodes, virtual folders, and VS Code folder-first ordering', () => {
    const tree = buildDocTree(sampleDocs, { field: 'name', direction: 'asc' })

    // Folders & hybrid nodes (`clients`, `making-software`) sort above standalone leaf files (`hello-docs`, `components`)
    expect(tree.map((n) => n.id)).toEqual([
      'clients',
      'making-software',
      'hello-docs',
      'components',
    ])

    // Single-child virtual folders render one level per segment (no compaction)
    const clients = tree[0]!
    expect(clients.doc).toBeUndefined()
    expect(clients.docCount).toBe(1)
    expect(clients.children.map((n) => n.id)).toEqual(['clients/acme'])
    expect(clients.children[0]!.children.map((n) => n.id)).toEqual([
      'clients/acme/brief',
    ])

    // Hybrid doc-as-folder node: `making-software` has its own doc AND children (`components`, `design-system`)
    const makingSoftware = tree[1]!
    expect(makingSoftware.doc?.slug).toBe('making-software')
    expect(makingSoftware.label).toBe('Taste · Making Software')
    expect(makingSoftware.docCount).toBe(4)
    // Pure virtual folder `components` sorts above leaf `design-system`
    expect(makingSoftware.children.map((n) => n.id)).toEqual([
      'making-software/components',
      'making-software/design-system',
    ])

    const componentsFolder = makingSoftware.children[0]!
    expect(componentsFolder.doc).toBeUndefined()
    expect(componentsFolder.label).toBe('Components')
    expect(componentsFolder.docCount).toBe(2)
    expect(componentsFolder.children.map((n) => n.id)).toEqual([
      'making-software/components/reading-toolbar',
      'making-software/components/vernier-scrollbar',
    ])

    expect(collectAllFolderIds(tree)).toEqual([
      'clients',
      'clients/acme',
      'making-software',
      'making-software/components',
    ])
  })

  it('extracts ancestor folder IDs and breadcrumbs accurately', () => {
    expect(getAncestorFolderIds('hello-docs')).toEqual([])
    expect(
      getAncestorFolderIds('making-software/components/reading-toolbar'),
    ).toEqual(['making-software', 'making-software/components'])

    expect(getBreadcrumbSegments('hello-docs')).toEqual([])
    expect(
      getBreadcrumbSegments('making-software/components/reading-toolbar'),
    ).toEqual(['making-software', 'components'])
  })

  it('filters by query, type, status, and tag', () => {
    expect(
      filterDocs(sampleDocs, { ...DEFAULT_FILTERS, query: 'frosted' }).map(
        (d) => d.slug,
      ),
    ).toEqual(['making-software/components/reading-toolbar'])

    expect(
      filterDocs(sampleDocs, { ...DEFAULT_FILTERS, type: 'asset' }).map(
        (d) => d.slug,
      ),
    ).toEqual([
      'making-software/components/reading-toolbar',
      'making-software/components/vernier-scrollbar',
    ])

    expect(
      filterDocs(sampleDocs, {
        ...DEFAULT_FILTERS,
        status: 'passcode',
      }).map((d) => d.slug),
    ).toEqual(['clients/acme/brief'])

    expect(
      filterDocs(sampleDocs, {
        ...DEFAULT_FILTERS,
        status: 'draft',
      }).map((d) => d.slug),
    ).toEqual([
      'components',
      'making-software',
      'making-software/design-system',
      'making-software/components/reading-toolbar',
    ])

    expect(
      filterDocs(sampleDocs, { ...DEFAULT_FILTERS, tag: 'design' }).map(
        (d) => d.slug,
      ),
    ).toEqual(['components', 'making-software/design-system'])

    expect(collectAllTags(sampleDocs)).toEqual([
      'client',
      'components',
      'design',
      'intro',
      'taste',
      'toolbar',
      'ui',
    ])
  })

  it('sorts flat docs by name or date asc/desc with undated items always pinned last', () => {
    const byDateDesc = sortDocsList(sampleDocs, {
      field: 'date',
      direction: 'desc',
    })
    expect(byDateDesc.slice(0, 5).map((d) => d.date)).toEqual([
      '2026-12-19',
      '2026-12-18',
      '2026-12-18',
      '2026-12-17',
      '2026-12-15',
    ])
    // Undated items pinned at the end even in asc order
    const byDateAsc = sortDocsList(sampleDocs, {
      field: 'date',
      direction: 'asc',
    })
    expect(byDateAsc.slice(0, 5).map((d) => d.date)).toEqual([
      '2026-12-15',
      '2026-12-17',
      '2026-12-18',
      '2026-12-18',
      '2026-12-19',
    ])
    expect(byDateAsc.slice(5).every((d) => !d.date)).toBe(true)

    const byNameDesc = sortDocsList(sampleDocs, {
      field: 'name',
      direction: 'desc',
    })
    expect(byNameDesc[0]?.title).toBe('VernierScrollbar')
    expect(byNameDesc[byNameDesc.length - 1]?.title).toBe('Acme Launch Brief')
  })
})
