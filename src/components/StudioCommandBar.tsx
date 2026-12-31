import { useMemo, useState } from 'react'
import { Button } from '~/components/ui/button'
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from '~/components/ui/command'
import { PixelDocTypeIcon } from '~/components/ui/pixel-icons'
import {
  Kbd,
  StatusBadge,
  TypeBadge,
} from '~/components/ui/portfolio-primitives'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '~/components/ui/select'
import {
  DEFAULT_FILTERS,
  filterDocs,
  getBreadcrumbSegments,
  hasActiveFilters,
  type DocFilterState,
} from '~/lib/doc-tree'
import type { DocMeta, DocStatus, DocType } from '~/lib/docs'

export interface StudioCommandAction {
  id: string
  label: string
  hint?: string
  keywords: string[]
  run: () => void
}

export interface StudioCommandBarProps {
  open: boolean
  docs: DocMeta[]
  selectedSlug: string | null
  commands: StudioCommandAction[]
  onOpenChange: (open: boolean) => void
  onSelectDoc: (slug: string) => void
}

/**
 * Top-anchored Portfolio ⌘K Command Dock built on shadcn/ui `Command` (`cmdk`).
 * Expands downwards (`-6px -> 0`) with 9.5px Departure Mono group headings,
 * `.cmd-type` badges, canonical 5-state status pills, and `--accent-wash` active rows.
 */
export function StudioCommandBar({
  open,
  docs,
  selectedSlug,
  commands,
  onOpenChange,
  onSelectDoc,
}: StudioCommandBarProps) {
  const [filters, setFilters] = useState<DocFilterState>(DEFAULT_FILTERS)

  const filteredDocs = useMemo(
    () => filterDocs(docs, { ...filters, query: '' }),
    [docs, filters],
  )

  return (
    <CommandDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setFilters(DEFAULT_FILTERS)
        onOpenChange(next)
      }}
      title="Studio command dock"
      description="Search documents, folders, or workspace commands"
    >
      <Command loop>
        <CommandInput
          placeholder="Search docs, folders, or type a command…"
          trailing={<Kbd>ESC</Kbd>}
        />

        {/* Compact shadcn Select filter strip */}
        <div className="flex flex-wrap items-center gap-1.5 border-b border-[var(--border)] bg-[var(--surface)]/55 px-3.5 py-2">
          <Select
            value={filters.status}
            onValueChange={(value) => {
              if (value) {
                setFilters((prev) => ({
                  ...prev,
                  status: value as 'all' | DocStatus,
                }))
              }
            }}
          >
            <SelectTrigger compact aria-label="Filter command results by status">
              <SelectValue>
                {(val: string) =>
                  val === 'all' ? 'Status: All' : `Status: ${val}`
                }
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Status: All</SelectItem>
              <SelectItem value="draft">Draft</SelectItem>
              <SelectItem value="unlisted">Unlisted</SelectItem>
              <SelectItem value="public">Public</SelectItem>
              <SelectItem value="passcode">Passcode</SelectItem>
              <SelectItem value="email">Email</SelectItem>
            </SelectContent>
          </Select>

          <Select
            value={filters.type}
            onValueChange={(value) => {
              if (value) {
                setFilters((prev) => ({
                  ...prev,
                  type: value as 'all' | DocType,
                }))
              }
            }}
          >
            <SelectTrigger compact aria-label="Filter command results by type">
              <SelectValue>
                {(val: string) => (val === 'all' ? 'Type: All' : `Type: ${val}`)}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Type: All</SelectItem>
              <SelectItem value="doc">Doc</SelectItem>
              <SelectItem value="deck">Deck</SelectItem>
              <SelectItem value="canvas">Canvas</SelectItem>
              <SelectItem value="asset">Asset</SelectItem>
            </SelectContent>
          </Select>

          {hasActiveFilters({ ...filters, query: '' }) ? (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setFilters(DEFAULT_FILTERS)}
              className="ml-auto h-7 px-2"
            >
              Clear
            </Button>
          ) : null}
        </div>

        <CommandList>
          <CommandEmpty>No matching documents or commands</CommandEmpty>

          {filteredDocs.length > 0 ? (
            <CommandGroup heading={`Documents · ${filteredDocs.length}`}>
              {filteredDocs.map((doc) => {
                const crumbs = getBreadcrumbSegments(doc.slug)
                const isCurrent = doc.slug === selectedSlug
                return (
                  <CommandItem
                    key={doc.slug}
                    value={`${doc.title} ${doc.slug} ${doc.tags.join(' ')} ${doc.type} ${doc.status}`}
                    onSelect={() => {
                      onSelectDoc(doc.slug)
                      onOpenChange(false)
                    }}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <PixelDocTypeIcon
                        type={doc.type}
                        size={14}
                        className="text-[var(--faint)]"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="truncate font-medium text-[var(--heading)]">
                            {doc.title}
                          </span>
                          {isCurrent ? (
                            <span className="shrink-0 rounded-full bg-[var(--accent-wash)] px-1.5 py-0.5 font-[family-name:var(--font-ui)] text-[8.5px] uppercase tracking-[0.05em] text-[var(--primary)]">
                              open
                            </span>
                          ) : null}
                        </div>
                        <p className="truncate font-mono text-[11px] text-[var(--faint)]">
                          {crumbs.length > 0
                            ? `${crumbs.join(' / ')} / ${doc.slug.split('/').pop()}`
                            : `/${doc.slug}`}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <TypeBadge type={doc.type} assetFormat={doc.assetFormat} />
                      <StatusBadge status={doc.status} showLock />
                    </div>
                  </CommandItem>
                )
              })}
            </CommandGroup>
          ) : null}

          <CommandSeparator />

          <CommandGroup heading="Commands">
            {commands.map((cmd) => (
              <CommandItem
                key={cmd.id}
                value={`${cmd.label} ${cmd.keywords.join(' ')}`}
                onSelect={() => {
                  cmd.run()
                  onOpenChange(false)
                }}
              >
                <span className="font-medium">{cmd.label}</span>
                {cmd.hint ? (
                  <CommandShortcut>
                    <Kbd>{cmd.hint}</Kbd>
                  </CommandShortcut>
                ) : null}
              </CommandItem>
            ))}
          </CommandGroup>
        </CommandList>

        <div className="flex items-center justify-between border-t border-[var(--border)] bg-[var(--surface)]/50 px-4 py-2 font-[family-name:var(--font-ui)] text-[9.5px] uppercase tracking-[0.05em] text-[var(--faint)]">
          <span>↑↓ navigate · ↵ select · esc close</span>
          <span className="flex items-center gap-1">
            <Kbd>⌘</Kbd>
            <Kbd>K</Kbd>
          </span>
        </div>
      </Command>
    </CommandDialog>
  )
}
