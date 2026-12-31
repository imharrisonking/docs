import {
  PixelChevronRightIcon,
  PixelFolderIcon,
} from '~/components/ui/pixel-icons'
import type { DocTreeNode } from '~/lib/doc-tree'
import { cn } from '~/lib/utils'

export interface StudioTreeProps {
  nodes: DocTreeNode[]
  totalCount: number
  selectedFolder: string | null
  expandedFolders: Set<string>
  onSelectFolder: (folderId: string | null) => void
  onToggleFolder: (folderId: string) => void
}

/**
 * Clean Portfolio Folder Tree rail matching `dashboard-example.html` & `v21.html`:
 * - Quiet `FILES` Departure Mono heading
 * - `All docs` root button + collapsible slug-derived folder buttons (`briefs/`, `designs/`, etc.)
 * - Active folder uses `--accent-wash` fill and `--primary` text (`aria-current="true"`)
 */
export function StudioTree({
  nodes,
  totalCount,
  selectedFolder,
  expandedFolders,
  onSelectFolder,
  onToggleFolder,
}: StudioTreeProps) {
  const folderNodes = nodes.filter((node) => node.children.length > 0)

  return (
    <nav
      aria-label="Folder tree"
      className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-3.5 py-4"
    >
      <div className="px-2 pt-1 pb-2 font-[family-name:var(--font-ui)] text-[9.5px] uppercase tracking-[0.08em] text-[var(--faint)]">
        Files
      </div>

      <button
        type="button"
        aria-current={selectedFolder === null ? 'true' : undefined}
        onClick={() => onSelectFolder(null)}
        className={cn(
          'flex h-8 w-full cursor-pointer items-center justify-between gap-2 rounded-none px-2.5 text-left font-sans text-[12.5px] transition-colors',
          'focus-visible:outline-[1.5px] focus-visible:outline-[var(--primary)]',
          selectedFolder === null
            ? 'bg-[var(--accent-wash)] text-[var(--primary)]'
            : 'text-[var(--muted-foreground)] hover:bg-[var(--surface)] hover:text-[var(--heading)]',
        )}
      >
        <span className="flex min-w-0 items-center gap-2">
          <PixelFolderIcon size={14} className="shrink-0 opacity-80" />
          <span className="truncate">All docs</span>
        </span>
        <em className="shrink-0 font-[family-name:var(--font-ui)] text-[9.5px] not-italic opacity-70">
          {totalCount}
        </em>
      </button>

      {folderNodes.length > 0 ? (
        <ul role="tree" aria-label="Folders" className="m-0 list-none space-y-0.5 p-0">
          {folderNodes.map((node) => (
            <FolderBranchRow
              key={node.id}
              node={node}
              depth={0}
              selectedFolder={selectedFolder}
              expandedFolders={expandedFolders}
              onSelectFolder={onSelectFolder}
              onToggleFolder={onToggleFolder}
            />
          ))}
        </ul>
      ) : null}
    </nav>
  )
}

function FolderBranchRow({
  node,
  depth,
  selectedFolder,
  expandedFolders,
  onSelectFolder,
  onToggleFolder,
}: {
  node: DocTreeNode
  depth: number
  selectedFolder: string | null
  expandedFolders: Set<string>
  onSelectFolder: (folderId: string | null) => void
  onToggleFolder: (folderId: string) => void
}) {
  const childFolders = node.children.filter((child) => child.children.length > 0)
  const hasSubFolders = childFolders.length > 0
  const isExpanded = hasSubFolders && expandedFolders.has(node.id)
  const isSelected = selectedFolder === node.id
  const indentPx = 12 + depth * 12

  return (
    <li
      role="treeitem"
      aria-expanded={hasSubFolders ? isExpanded : undefined}
      aria-selected={isSelected || undefined}
    >
      <div
        style={{ paddingLeft: `${indentPx}px` }}
        className={cn(
          'flex h-8 w-full items-center gap-1 rounded-none pr-2.5 text-[12.5px] transition-colors',
          isSelected
            ? 'bg-[var(--accent-wash)] text-[var(--primary)]'
            : 'text-[var(--muted-foreground)] hover:bg-[var(--surface)] hover:text-[var(--heading)]',
        )}
      >
        {hasSubFolders ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onToggleFolder(node.id)
            }}
            aria-label={`${isExpanded ? 'Collapse' : 'Expand'} ${node.segment}`}
            className="inline-flex h-5 w-4 shrink-0 cursor-pointer items-center justify-center opacity-65 hover:opacity-100"
          >
            <PixelChevronRightIcon
              size={14}
              className={cn(
                'transition-transform duration-100 motion-reduce:transition-none',
                isExpanded && 'rotate-90',
              )}
            />
          </button>
        ) : (
          <span aria-hidden="true" className="w-2 shrink-0" />
        )}

        <button
          type="button"
          aria-current={isSelected ? 'true' : undefined}
          onClick={() => onSelectFolder(node.id)}
          className="flex min-w-0 flex-1 cursor-pointer items-center justify-between gap-2 py-1 text-left focus-visible:outline-2 focus-visible:outline-[var(--primary)]"
        >
          <span className="flex min-w-0 items-center gap-1.5">
            <PixelFolderIcon size={14} className="shrink-0 opacity-75" />
            <span className="truncate">{node.segment}/</span>
          </span>
          <em className="shrink-0 font-[family-name:var(--font-ui)] text-[9.5px] not-italic opacity-70">
            {node.docCount}
          </em>
        </button>
      </div>

      {hasSubFolders && isExpanded ? (
        <ul role="group" className="mt-0.5 space-y-0.5">
          {childFolders.map((child) => (
            <FolderBranchRow
              key={child.id}
              node={child}
              depth={depth + 1}
              selectedFolder={selectedFolder}
              expandedFolders={expandedFolders}
              onSelectFolder={onSelectFolder}
              onToggleFolder={onToggleFolder}
            />
          ))}
        </ul>
      ) : null}
    </li>
  )
}
