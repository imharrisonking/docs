import type { DocMeta, DocStatus, DocType } from '~/lib/docs'
import { humanizeSlug } from '~/lib/docs'

export type DocSortField = 'name' | 'date'
export type DocSortDirection = 'asc' | 'desc'

export interface DocSortState {
  field: DocSortField
  direction: DocSortDirection
}

export interface DocFilterState {
  query: string
  type: 'all' | DocType
  status: 'all' | DocStatus
  tag: string
}

export interface DocTreeNode {
  /** Normalized slug prefix (e.g. "making-software/components"). */
  id: string
  /** Final path segment label (e.g. "components"). */
  segment: string
  /** Display label: doc title when `doc` exists, otherwise `segment`. */
  label: string
  /** Zero-based nesting depth. */
  depth: number
  /** Present for leaf docs and hybrid doc-as-folder nodes. */
  doc?: DocMeta
  /** Sorted child nodes. */
  children: DocTreeNode[]
  /** Recursive count of docs within this subtree (including `doc` if present). */
  docCount: number
}

export const DEFAULT_FILTERS: DocFilterState = {
  query: '',
  type: 'all',
  status: 'all',
  tag: '',
}

export const DEFAULT_SORT: DocSortState = {
  field: 'name',
  direction: 'asc',
}

export function hasActiveFilters(filters: DocFilterState): boolean {
  return (
    Boolean(filters.query.trim()) ||
    filters.type !== 'all' ||
    filters.status !== 'all' ||
    Boolean(filters.tag.trim())
  )
}

export function countActiveFacetFilters(
  filters: Omit<DocFilterState, 'query'>,
): number {
  let count = 0
  if (filters.type !== 'all') count++
  if (filters.status !== 'all') count++
  if (filters.tag.trim()) count++
  return count
}

export function collectAllTags(docs: DocMeta[]): string[] {
  const tags = new Set<string>()
  for (const doc of docs) {
    for (const tag of doc.tags) {
      const cleaned = tag.trim()
      if (cleaned) tags.add(cleaned)
    }
  }
  return Array.from(tags).sort((a, b) => a.localeCompare(b))
}

/**
 * Returns all ancestor folder IDs for a slug, shallowest first.
 * e.g. "making-software/components/reading-toolbar"
 *   -> ["making-software", "making-software/components"]
 */
export function getAncestorFolderIds(slug: string): string[] {
  const segments = slug.split('/').filter(Boolean)
  if (segments.length <= 1) return []
  const ancestors: string[] = []
  for (let i = 1; i < segments.length; i++) {
    ancestors.push(segments.slice(0, i).join('/'))
  }
  return ancestors
}

/**
 * Returns parent path segments for breadcrumb display in flat search views.
 * e.g. "making-software/components/reading-toolbar" -> ["making-software", "components"]
 */
export function getBreadcrumbSegments(slug: string): string[] {
  const segments = slug.split('/').filter(Boolean)
  return segments.length > 1 ? segments.slice(0, -1) : []
}

export function filterDocs(
  docs: DocMeta[],
  filters: DocFilterState,
): DocMeta[] {
  const q = filters.query.trim().toLowerCase()
  const activeTag = filters.tag.trim().toLowerCase()

  return docs.filter((doc) => {
    if (filters.type !== 'all' && doc.type !== filters.type) return false
    if (filters.status !== 'all' && doc.status !== filters.status) return false
    if (
      activeTag &&
      !doc.tags.some((tag) => tag.trim().toLowerCase() === activeTag)
    ) {
      return false
    }
    if (!q) return true

    return (
      doc.title.toLowerCase().includes(q) ||
      doc.slug.toLowerCase().includes(q) ||
      (doc.description?.toLowerCase().includes(q) ?? false) ||
      doc.tags.some((tag) => tag.toLowerCase().includes(q))
    )
  })
}

function compareStrings(a: string, b: string): number {
  return a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true })
}

/**
 * Compares optional ISO date strings (YYYY-MM-DD), always pinning undated items
 * to the bottom regardless of sort direction.
 */
function compareDatesPinnedLast(
  dateA: string | undefined,
  dateB: string | undefined,
  direction: DocSortDirection,
): number {
  const hasA = Boolean(dateA && dateA.trim())
  const hasB = Boolean(dateB && dateB.trim())
  if (!hasA && !hasB) return 0
  if (!hasA) return 1
  if (!hasB) return -1
  const cmp = dateA!.localeCompare(dateB!)
  return direction === 'asc' ? cmp : -cmp
}

export function sortDocsList(
  docs: DocMeta[],
  sort: DocSortState,
): DocMeta[] {
  return [...docs].sort((a, b) => {
    if (sort.field === 'date') {
      const dateCmp = compareDatesPinnedLast(a.date, b.date, sort.direction)
      if (dateCmp !== 0) return dateCmp
      const titleCmp = compareStrings(a.title, b.title)
      return titleCmp !== 0 ? titleCmp : compareStrings(a.slug, b.slug)
    }

    const nameCmp = compareStrings(a.title, b.title)
    const directed = sort.direction === 'asc' ? nameCmp : -nameCmp
    return directed !== 0 ? directed : compareStrings(a.slug, b.slug)
  })
}

interface MutableNode {
  id: string
  segment: string
  depth: number
  doc?: DocMeta
  childrenMap: Map<string, MutableNode>
}

function getEffectiveNodeDate(
  node: DocTreeNode,
  direction: DocSortDirection,
): string | undefined {
  if (node.doc?.date) return node.doc.date
  let chosen: string | undefined
  for (const child of node.children) {
    const childDate = getEffectiveNodeDate(child, direction)
    if (!childDate) continue
    if (!chosen) {
      chosen = childDate
    } else if (
      direction === 'desc' ? childDate > chosen : childDate < chosen
    ) {
      chosen = childDate
    }
  }
  return chosen
}

function finalizeNodes(
  nodesMap: Map<string, MutableNode>,
  sort: DocSortState,
): DocTreeNode[] {
  const result: DocTreeNode[] = []

  for (const raw of nodesMap.values()) {
    const children = finalizeNodes(raw.childrenMap, sort)
    const childDocCount = children.reduce((sum, child) => sum + child.docCount, 0)
    const docCount = childDocCount + (raw.doc ? 1 : 0)

    result.push({
      id: raw.id,
      segment: raw.segment,
      label: raw.doc?.title ?? humanizeSlug(raw.segment),
      depth: raw.depth,
      ...(raw.doc ? { doc: raw.doc } : {}),
      children,
      docCount,
    })
  }

  // VS Code-style ordering: folders & hybrid doc-as-folder nodes always sort
  // above standalone leaf files at each level, then follow the active sort.
  result.sort((a, b) => {
    const aIsFolder = a.children.length > 0
    const bIsFolder = b.children.length > 0
    if (aIsFolder !== bIsFolder) {
      return aIsFolder ? -1 : 1
    }

    if (sort.field === 'date') {
      const dateA = getEffectiveNodeDate(a, sort.direction)
      const dateB = getEffectiveNodeDate(b, sort.direction)
      const dateCmp = compareDatesPinnedLast(dateA, dateB, sort.direction)
      if (dateCmp !== 0) return dateCmp
      return compareStrings(a.label, b.label)
    }

    const nameCmp = compareStrings(a.label, b.label)
    const directed = sort.direction === 'asc' ? nameCmp : -nameCmp
    return directed !== 0 ? directed : compareStrings(a.id, b.id)
  })

  return result
}

/**
 * Builds a recursive collapsible folder tree derived purely from `doc.slug`
 * segments (one level per segment, supporting hybrid doc-as-folder nodes and
 * pure virtual folder nodes).
 */
export function buildDocTree(
  docs: DocMeta[],
  sort: DocSortState = DEFAULT_SORT,
): DocTreeNode[] {
  const rootMap = new Map<string, MutableNode>()

  for (const doc of docs) {
    const segments = doc.slug.split('/').filter(Boolean)
    if (segments.length === 0) continue

    let currentMap = rootMap
    let currentNode: MutableNode | undefined

    for (let i = 0; i < segments.length; i++) {
      const segment = segments[i]!
      const id = segments.slice(0, i + 1).join('/')
      let node = currentMap.get(segment)
      if (!node) {
        node = {
          id,
          segment,
          depth: i,
          childrenMap: new Map(),
        }
        currentMap.set(segment, node)
      }
      currentNode = node
      currentMap = node.childrenMap
    }

    if (currentNode) {
      currentNode.doc = doc
    }
  }

  return finalizeNodes(rootMap, sort)
}

export function collectAllFolderIds(nodes: DocTreeNode[]): string[] {
  const ids: string[] = []
  function walk(list: DocTreeNode[]) {
    for (const node of list) {
      if (node.children.length > 0) {
        ids.push(node.id)
        walk(node.children)
      }
    }
  }
  walk(nodes)
  return ids
}
