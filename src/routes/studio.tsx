import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { DocPreview } from '~/components/DocPreview'
import {
  StudioCommandBar,
  type StudioCommandAction,
} from '~/components/StudioCommandBar'
import { StudioCoverPreview } from '~/components/StudioCoverPreview'
import { StudioTree } from '~/components/StudioTree'
import { Button, buttonVariants } from '~/components/ui/button'
import {
  PixelCheckIcon,
  PixelCloseIcon,
  PixelCopyIcon,
  PixelExitFullscreenIcon,
  PixelExternalIcon,
  PixelEyeIcon,
  PixelFullscreenIcon,
  PixelLogoutIcon,
  PixelMoreIcon,
  PixelRefreshIcon,
  PixelSearchIcon,
  PixelSidebarIcon,
} from '~/components/ui/pixel-icons'
import { Popover, PopoverContent, PopoverTrigger } from '~/components/ui/popover'
import {
  IntensityMeter,
  Kbd,
  SegmentedControl,
  StatusBadge,
  ThemeSwitch,
  TypeBadge,
} from '~/components/ui/portfolio-primitives'
import { TextMorph } from '~/components/ui/text-morph'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '~/components/ui/select'
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '~/components/ui/sheet'
import {
  formatActiveDuration,
  formatLocation,
  type DocAnalyticsSummary,
} from '~/lib/analytics'
import { useDocSounds, useDocSoundsPref } from '~/lib/doc-sounds'
import { unlockAudioEngine } from '~/lib/sound-engine'
import {
  buildDocTree,
  collectAllFolderIds,
  collectAllTags,
  DEFAULT_FILTERS,
  filterDocs,
  getAncestorFolderIds,
  type DocFilterState,
} from '~/lib/doc-tree'
import {
  isValidSlug,
  type DocMeta,
  type DocRecord,
  type DocStatus,
  type DocType,
} from '~/lib/docs'
import {
  getAllDocViewCountsServer,
  getOwnerDocBySlugServer,
  listOwnerDocsServer,
} from '~/lib/docs.server'
import { studioAuthMiddleware } from '~/lib/studio-middleware'
import { useTheme, type ThemeMode } from '~/lib/theme'
import { cn } from '~/lib/utils'

interface StudioSearch {
  doc?: string
}

type StudioSortOption = 'date' | 'views' | 'title-asc' | 'title-desc'
type InspectorMode = 'inspector' | 'preview'

const STORAGE_EXPANDED_KEY = 'studio:expanded-folders:v1'
const STORAGE_TREE_OPEN_KEY = 'studio:tree-open:v1'
const STORAGE_SORT_KEY = 'studio:sort-option:v1'

function readLocalJson<T>(key: string): T | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : null
  } catch {
    return null
  }
}

function writeLocalJson(key: string, value: unknown): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Ignore storage failures.
  }
}

function formatShortDate(raw?: string): string {
  if (!raw) return '—'
  const parsed = new Date(`${raw}T00:00:00Z`)
  if (Number.isNaN(parsed.getTime())) return raw
  return parsed.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    timeZone: 'UTC',
  })
}

const fetchStudioBootstrap = createServerFn({ method: 'GET' })
  .middleware([studioAuthMiddleware])
  .validator((input: { slug?: string }) => ({
    slug:
      typeof input?.slug === 'string' && isValidSlug(input.slug)
        ? input.slug
        : undefined,
  }))
  .handler(async ({ data, context }) => {
    const [docs, viewCounts] = await Promise.all([
      listOwnerDocsServer(),
      getAllDocViewCountsServer(),
    ])
    const targetSlug =
      (data.slug && docs.some((item) => item.slug === data.slug)
        ? data.slug
        : docs[0]?.slug) ?? undefined
    const initialDoc = targetSlug
      ? await getOwnerDocBySlugServer(targetSlug)
      : null

    return {
      docs,
      viewCounts,
      initialDoc,
      identity: context.studioIdentity,
    }
  })

export const Route = createFileRoute('/studio')({
  server: {
    middleware: [studioAuthMiddleware],
  },
  validateSearch: (search: Record<string, unknown>): StudioSearch => ({
    doc:
      typeof search.doc === 'string' && search.doc.trim()
        ? search.doc.trim()
        : undefined,
  }),
  loaderDeps: ({ search }) => ({ doc: search.doc }),
  loader: ({ deps }) => fetchStudioBootstrap({ data: { slug: deps.doc } }),
  head: () => ({
    meta: [
      { title: 'Studio | Harrison King' },
      { name: 'robots', content: 'noindex, nofollow' },
    ],
  }),
  component: StudioPage,
})

function StudioPage() {
  const { docs, viewCounts, initialDoc, identity } = Route.useLoaderData()
  const search = Route.useSearch()
  const navigate = useNavigate({ from: Route.fullPath })
  const { theme, resolvedTheme, setTheme, toggleTheme } = useTheme()

  const [selectedFolder, setSelectedFolder] = useState<string | null>(null)
  const [filters, setFilters] = useState<DocFilterState>(DEFAULT_FILTERS)
  const [sortBy, setSortBy] = useState<StudioSortOption>('date')
  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(
    () => new Set(initialDoc ? getAncestorFolderIds(initialDoc.slug) : []),
  )
  const [desktopTreeOpen, setDesktopTreeOpen] = useState(true)
  const [inspectorMode, setInspectorMode] = useState<InspectorMode>('inspector')
  const [hydratedPrefs, setHydratedPrefs] = useState(false)

  const [selectedSlug, setSelectedSlug] = useState<string | null>(
    initialDoc?.slug ?? docs[0]?.slug ?? null,
  )
  const [docCache, setDocCache] = useState<Record<string, DocRecord>>(() =>
    initialDoc ? { [initialDoc.slug]: initialDoc } : {},
  )
  const [loadingSlug, setLoadingSlug] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [analyticsCache, setAnalyticsCache] = useState<
    Record<string, DocAnalyticsSummary>
  >({})
  const [analyticsLoading, setAnalyticsLoading] = useState(false)
  const [analyticsError, setAnalyticsError] = useState<string | null>(null)

  const [commandBarOpen, setCommandBarOpen] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)
  const moreOpenRef = useRef(false)
  const [soundsEnabled] = useDocSoundsPref()
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [mobileTreeSheetOpen, setMobileTreeSheetOpen] = useState(false)
  const [copiedField, setCopiedField] = useState<string | null>(null)

  const { playMenuToggle, playClick } = useDocSounds(soundsEnabled)

  const handleMoreOpenChange = useCallback(
    (open: boolean) => {
      if (open === moreOpenRef.current) return
      moreOpenRef.current = open
      setMoreOpen(open)
      playMenuToggle()
    },
    [playMenuToggle],
  )

  const handleSelectTheme = useCallback(
    (next: ThemeMode) => {
      if (next === theme) return
      setTheme(next)
      playClick()
    },
    [theme, setTheme, playClick],
  )

  const handleSelectInspectorMode = useCallback(
    (next: 'inspector' | 'preview') => {
      if (next === inspectorMode) return
      setInspectorMode(next)
      playClick()
    },
    [inspectorMode, playClick],
  )

  // Hydrate persisted workspace prefs after mount
  useEffect(() => {
    const savedExpanded = readLocalJson<string[]>(STORAGE_EXPANDED_KEY)
    if (Array.isArray(savedExpanded)) {
      const merged = new Set(
        savedExpanded.filter((id): id is string => typeof id === 'string'),
      )
      if (selectedSlug) {
        for (const ancestor of getAncestorFolderIds(selectedSlug)) {
          merged.add(ancestor)
        }
      }
      setExpandedFolders(merged)
    }

    const savedTreeOpen = readLocalJson<boolean>(STORAGE_TREE_OPEN_KEY)
    if (typeof savedTreeOpen === 'boolean') {
      setDesktopTreeOpen(savedTreeOpen)
    }

    const savedSort = readLocalJson<StudioSortOption>(STORAGE_SORT_KEY)
    if (
      savedSort === 'date' ||
      savedSort === 'views' ||
      savedSort === 'title-asc' ||
      savedSort === 'title-desc'
    ) {
      setSortBy(savedSort)
    }

    setHydratedPrefs(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!hydratedPrefs) return
    writeLocalJson(STORAGE_EXPANDED_KEY, Array.from(expandedFolders))
  }, [expandedFolders, hydratedPrefs])

  useEffect(() => {
    if (!hydratedPrefs) return
    writeLocalJson(STORAGE_TREE_OPEN_KEY, desktopTreeOpen)
  }, [desktopTreeOpen, hydratedPrefs])

  useEffect(() => {
    if (!hydratedPrefs) return
    writeLocalJson(STORAGE_SORT_KEY, sortBy)
  }, [sortBy, hydratedPrefs])

  useEffect(() => {
    if (!initialDoc) return
    setDocCache((prev) => ({ ...prev, [initialDoc.slug]: initialDoc }))
    if (search.doc && search.doc === initialDoc.slug) {
      setSelectedSlug(initialDoc.slug)
    }
  }, [initialDoc, search.doc])

  const loadAnalytics = useCallback(async (slug: string) => {
    setAnalyticsLoading(true)
    setAnalyticsError(null)
    try {
      const encoded = slug
        .split('/')
        .map((segment) => encodeURIComponent(segment))
        .join('/')
      const response = await fetch(`/api/studio/analytics/${encoded}`, {
        credentials: 'same-origin',
      })
      if (!response.ok) {
        throw new Error(`Analytics request failed (${response.status})`)
      }
      const data = (await response.json()) as {
        analytics: DocAnalyticsSummary
      }
      setAnalyticsCache((prev) => ({ ...prev, [slug]: data.analytics }))
    } catch (err) {
      setAnalyticsError(
        err instanceof Error ? err.message : 'Failed to load analytics.',
      )
    } finally {
      setAnalyticsLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!selectedSlug) return
    if (analyticsCache[selectedSlug]) return
    void loadAnalytics(selectedSlug)
  }, [selectedSlug, analyticsCache, loadAnalytics])

  const handleLogout = useCallback(() => {
    if (identity.mode !== 'cloudflare-access') return
    window.location.href = '/cdn-cgi/access/logout'
  }, [identity.mode])

  // Global keyboard shortcuts matching dashboard-example & v21
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null
      const isTyping =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
        target?.isContentEditable

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setCommandBarOpen((prev) => !prev)
        return
      }

      if (event.key === 'Escape') {
        if (commandBarOpen) {
          event.preventDefault()
          setCommandBarOpen(false)
        } else if (moreOpenRef.current) {
          event.preventDefault()
          handleMoreOpenChange(false)
        } else if (isFullscreen) {
          event.preventDefault()
          setIsFullscreen(false)
        } else if (mobileTreeSheetOpen) {
          setMobileTreeSheetOpen(false)
        }
        return
      }

      if (
        commandBarOpen ||
        isTyping ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey
      ) {
        return
      }

      const key = event.key.toLowerCase()
      if (event.key === '/') {
        event.preventDefault()
        setCommandBarOpen(true)
      } else if (key === 'f' && selectedSlug) {
        event.preventDefault()
        setIsFullscreen((prev) => !prev)
      } else if (key === 'p' && selectedSlug) {
        event.preventDefault()
        setInspectorMode((prev) =>
          prev === 'inspector' ? 'preview' : 'inspector',
        )
      } else if (key === 'm') {
        event.preventDefault()
        handleMoreOpenChange(!moreOpenRef.current)
      } else if (key === 'q' && identity.mode === 'cloudflare-access') {
        event.preventDefault()
        handleLogout()
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [
    commandBarOpen,
    handleMoreOpenChange,
    isFullscreen,
    mobileTreeSheetOpen,
    selectedSlug,
    identity.mode,
    handleLogout,
  ])

  const allTags = useMemo(() => collectAllTags(docs), [docs])
  const fullTreeNodes = useMemo(() => buildDocTree(docs), [docs])
  const allFolderIds = useMemo(
    () => collectAllFolderIds(fullTreeNodes),
    [fullTreeNodes],
  )

  const getViewsForSlug = useCallback(
    (slug: string) =>
      analyticsCache[slug]?.totalViews ?? viewCounts[slug] ?? 0,
    [analyticsCache, viewCounts],
  )

  const visibleDocs = useMemo(() => {
    const folderScoped =
      selectedFolder === null
        ? docs
        : docs.filter(
            (doc) =>
              doc.slug === selectedFolder ||
              doc.slug.startsWith(`${selectedFolder}/`),
          )
    const filtered = filterDocs(folderScoped, filters)
    const sorted = [...filtered]
    if (sortBy === 'views') {
      sorted.sort((a, b) => {
        const diff = getViewsForSlug(b.slug) - getViewsForSlug(a.slug)
        return diff !== 0 ? diff : a.title.localeCompare(b.title)
      })
    } else if (sortBy === 'title-asc') {
      sorted.sort((a, b) => a.title.localeCompare(b.title))
    } else if (sortBy === 'title-desc') {
      sorted.sort((a, b) => b.title.localeCompare(a.title))
    } else {
      // 'date' -> newest document date first, undated last
      sorted.sort((a, b) => {
        const da = a.date ?? ''
        const db = b.date ?? ''
        if (!da && !db) return a.title.localeCompare(b.title)
        if (!da) return 1
        if (!db) return -1
        const diff = db.localeCompare(da)
        return diff !== 0 ? diff : a.title.localeCompare(b.title)
      })
    }
    return sorted
  }, [docs, selectedFolder, filters, sortBy, getViewsForSlug])

  const selectedMeta: DocMeta | null =
    docs.find((item) => item.slug === selectedSlug) ?? null
  const activeDoc: DocRecord | null = selectedSlug
    ? (docCache[selectedSlug] ?? null)
    : null

  const toggleFolder = useCallback((folderId: string) => {
    setExpandedFolders((prev) => {
      const next = new Set(prev)
      if (next.has(folderId)) next.delete(folderId)
      else next.add(folderId)
      return next
    })
  }, [])

  const resetAllFilters = useCallback(() => {
    setSelectedFolder(null)
    setFilters(DEFAULT_FILTERS)
  }, [])

  const selectDoc = useCallback(
    async (slug: string) => {
      setSelectedSlug(slug)
      setLoadError(null)
      setCopiedField(null)

      void navigate({
        search: { doc: slug },
        replace: true,
      })

      if (docCache[slug]) return

      setLoadingSlug(slug)
      try {
        const encoded = slug
          .split('/')
          .map((segment) => encodeURIComponent(segment))
          .join('/')
        const response = await fetch(`/api/studio/doc/${encoded}`, {
          credentials: 'same-origin',
        })
        if (!response.ok) {
          throw new Error(`Failed to load document (${response.status})`)
        }
        const data = (await response.json()) as { doc: DocRecord }
        setDocCache((prev) => ({ ...prev, [slug]: data.doc }))
      } catch (err) {
        setLoadError(
          err instanceof Error ? err.message : 'Unable to load document.',
        )
      } finally {
        setLoadingSlug((current) => (current === slug ? null : current))
      }
    },
    [docCache, navigate],
  )

  const workspaceCommands: StudioCommandAction[] = useMemo(
    () => [
      {
        id: 'toggle-fullscreen',
        label: isFullscreen
          ? 'Exit full-screen preview'
          : 'Enter full-screen preview',
        hint: 'F',
        keywords: ['fullscreen', 'expand', 'minimize', 'preview', 'focus'],
        run: () => setIsFullscreen((prev) => !prev),
      },
      {
        id: 'toggle-preview-pane',
        label:
          inspectorMode === 'preview'
            ? 'Show document inspector'
            : 'Show inline live preview',
        hint: 'P',
        keywords: ['preview', 'inspector', 'details', 'analytics'],
        run: () =>
          setInspectorMode((prev) =>
            prev === 'inspector' ? 'preview' : 'inspector',
          ),
      },
      {
        id: 'toggle-tree',
        label: desktopTreeOpen ? 'Hide file tree' : 'Show file tree',
        keywords: ['sidebar', 'tree', 'files', 'panel'],
        run: () => setDesktopTreeOpen((prev) => !prev),
      },
      {
        id: 'toggle-theme',
        label:
          resolvedTheme === 'dark'
            ? 'Switch to light theme'
            : 'Switch to dark theme',
        keywords: ['theme', 'dark', 'light', 'color', 'mode'],
        run: toggleTheme,
      },
      {
        id: 'system-theme',
        label: 'Use system theme',
        keywords: ['theme', 'system', 'auto', 'os', 'color'],
        run: () => setTheme('system'),
      },
      {
        id: 'expand-all',
        label: 'Expand all folders',
        keywords: ['expand', 'unfold', 'folders', 'tree'],
        run: () => setExpandedFolders(new Set(allFolderIds)),
      },
      {
        id: 'collapse-all',
        label: 'Collapse all folders',
        keywords: ['collapse', 'fold', 'folders', 'tree'],
        run: () => setExpandedFolders(new Set()),
      },
      {
        id: 'reset-filters',
        label: 'Reset filters',
        keywords: ['reset', 'clear', 'filters', 'all'],
        run: resetAllFilters,
      },
    ],
    [
      isFullscreen,
      inspectorMode,
      desktopTreeOpen,
      resolvedTheme,
      setTheme,
      toggleTheme,
      allFolderIds,
      resetAllFilters,
    ],
  )

  async function handleCopyValue(field: string, value: string) {
    unlockAudioEngine()
    playClick()
    try {
      await navigator.clipboard.writeText(value)
      setCopiedField(field)
      window.setTimeout(() => {
        setCopiedField((cur) => (cur === field ? null : cur))
      }, 1400)
    } catch {
      setCopiedField(null)
    }
  }

  const activeChips: Array<{ key: string; label: string; onRemove: () => void }> =
    []
  if (selectedFolder !== null) {
    activeChips.push({
      key: 'folder',
      label: `${selectedFolder}/`,
      onRemove: () => setSelectedFolder(null),
    })
  }
  if (filters.status !== 'all') {
    activeChips.push({
      key: 'status',
      label: `status: ${filters.status}`,
      onRemove: () => setFilters((prev) => ({ ...prev, status: 'all' })),
    })
  }
  if (filters.type !== 'all') {
    activeChips.push({
      key: 'type',
      label: `type: ${filters.type}`,
      onRemove: () => setFilters((prev) => ({ ...prev, type: 'all' })),
    })
  }
  if (filters.tag.trim()) {
    activeChips.push({
      key: 'tag',
      label: `#${filters.tag}`,
      onRemove: () => setFilters((prev) => ({ ...prev, tag: '' })),
    })
  }
  if (filters.query.trim()) {
    activeChips.push({
      key: 'query',
      label: `"${filters.query.trim()}"`,
      onRemove: () => setFilters((prev) => ({ ...prev, query: '' })),
    })
  }

  const shareHost =
    typeof window !== 'undefined' ? window.location.host : 'docs.harrisonk.ing'
  const shareDisplayLink = selectedMeta
    ? `${shareHost}/${selectedMeta.slug}`
    : ''
  const shareFullUrl =
    selectedMeta && typeof window !== 'undefined'
      ? `${window.location.origin}/${selectedMeta.slug}`
      : selectedMeta
        ? `https://docs.harrisonk.ing/${selectedMeta.slug}`
        : ''

  const openDocHref = selectedMeta
    ? selectedMeta.status === 'draft'
      ? `/studio/draft/${selectedMeta.slug}`
      : `/${selectedMeta.slug}`
    : ''
  const openDocLabel =
    selectedMeta?.status === 'draft'
      ? 'Open draft preview in new tab'
      : 'Open document in new tab'

  const selectedStats = selectedMeta
    ? analyticsCache[selectedMeta.slug]
    : undefined
  const selectedTotalViews = selectedMeta
    ? getViewsForSlug(selectedMeta.slug)
    : 0
  const maxRegionViews =
    selectedStats?.locations.reduce((m, loc) => Math.max(m, loc.views), 0) ?? 1

  return (
    <div className="flex min-h-screen w-full flex-col bg-[var(--background)] text-[var(--foreground)]">
      {/* Sticky Topbar matching Docs App v44 dashboard-example.html (strict 0px) */}
      <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-[var(--border)] bg-[color-mix(in_srgb,var(--background)_90%,transparent)] px-4 py-3 backdrop-blur-[10px] sm:px-[22px]">
        {/* Left: 0px square tree toggle + solid-ink active Studio tab */}
        <div className="flex min-w-0 items-center gap-2">
          <Button
            size="icon"
            variant="default"
            onClick={() => {
              if (window.innerWidth < 1024) {
                setMobileTreeSheetOpen((prev) => !prev)
              } else {
                setDesktopTreeOpen((prev) => !prev)
              }
            }}
            aria-label="Toggle file tree"
            aria-expanded={desktopTreeOpen}
          >
            <PixelSidebarIcon size={14} />
          </Button>

          <nav aria-label="Studio navigation" className="flex items-center gap-0.5">
            <span
              aria-current="page"
              className="inline-flex h-8 items-center rounded-none bg-[var(--heading)] px-[11px] font-[family-name:var(--font-ui)] text-[9.5px] uppercase tracking-[0.05em] text-[var(--background)]"
            >
              Studio
            </span>
            <Link
              to="/"
              className="hidden h-8 items-center gap-1 rounded-none px-[11px] font-[family-name:var(--font-ui)] text-[9.5px] uppercase tracking-[0.05em] text-[var(--muted-foreground)] transition-colors hover:bg-[var(--surface)] hover:text-[var(--heading)] sm:inline-flex"
            >
              <span>Portal</span>
            </Link>
          </nav>
        </div>

        {/* Center: 0px inline search bar with ⌘K keycaps */}
        <div className="relative hidden max-w-[340px] flex-1 md:block">
          <PixelSearchIcon
            size={13}
            className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[var(--faint)]"
          />
          <input
            type="search"
            value={filters.query}
            onChange={(e) =>
              setFilters((prev) => ({ ...prev, query: e.target.value }))
            }
            placeholder="Search docs, folders…"
            aria-label="Search Studio"
            className="h-[34px] w-full rounded-none border border-[var(--border)] bg-[var(--card)] pr-[54px] pl-8 font-sans text-[12.5px] text-[var(--heading)] placeholder:text-[var(--faint)] transition-colors outline-none focus:border-[var(--primary)]"
          />
          <button
            type="button"
            onClick={() => setCommandBarOpen(true)}
            aria-label="Open command dock"
            className="absolute top-1/2 right-2 inline-flex -translate-y-1/2 cursor-pointer items-center gap-0.5"
          >
            <Kbd>⌘</Kbd>
            <Kbd>K</Kbd>
          </button>
        </div>

        {/* Right: compact Search on mobile, ghost Preview & More [M], danger Log out [Q] */}
        <div className="flex shrink-0 items-center gap-1 lg:gap-[7px]">
          <Button
            size="icon"
            variant="ghost"
            onClick={() => setCommandBarOpen(true)}
            aria-label="Search Studio"
            className="md:hidden"
          >
            <PixelSearchIcon size={14} />
          </Button>

          {selectedMeta ? (
            <Button
              size="md"
              variant={inspectorMode === 'preview' ? 'accent' : 'ghost'}
              onClick={() =>
                setInspectorMode((prev) =>
                  prev === 'inspector' ? 'preview' : 'inspector',
                )
              }
              aria-label={
                inspectorMode === 'preview'
                  ? 'Show document inspector'
                  : 'Open document preview'
              }
              aria-pressed={inspectorMode === 'preview'}
              title={
                inspectorMode === 'preview'
                  ? 'Back to inspector (P)'
                  : 'Preview document (P)'
              }
              className="w-8 px-0 lg:w-auto lg:pr-[6px] lg:pl-[11px]"
            >
              <PixelEyeIcon size={14} />
              <span className="hidden lg:inline">Preview</span>
              <Kbd className="hidden lg:inline-flex">P</Kbd>
            </Button>
          ) : null}

          <Popover open={moreOpen} onOpenChange={handleMoreOpenChange}>
            <PopoverTrigger
              render={
                <Button
                  size="md"
                  variant={moreOpen ? 'accent' : 'ghost'}
                  aria-label="Studio settings"
                  title="More settings (M)"
                  className="w-8 px-0 lg:w-auto lg:pr-[6px] lg:pl-[11px]"
                >
                  <PixelMoreIcon size={14} />
                  <span className="hidden lg:inline">More</span>
                  <Kbd className="hidden lg:inline-flex">M</Kbd>
                </Button>
              }
            />
            <PopoverContent
              align="end"
              positionMethod="fixed"
              className="w-[280px] space-y-2.5 p-2.5"
            >
              <div className="flex items-center justify-between gap-2 px-1.5 py-1">
                <span className="font-[family-name:var(--font-ui)] text-[9.5px] uppercase tracking-[0.05em] text-[var(--muted-foreground)]">
                  Theme
                </span>
                <ThemeSwitch value={theme} onChange={handleSelectTheme} size="sm" />
              </div>

              <div className="flex items-center justify-between border-t border-[var(--border)] px-1.5 pt-2.5 pb-1">
                <span className="font-[family-name:var(--font-ui)] text-[9.5px] uppercase tracking-[0.05em] text-[var(--muted-foreground)]">
                  Pane
                </span>
                <SegmentedControl
                  ariaLabel="Inspector mode"
                  value={inspectorMode}
                  onChange={handleSelectInspectorMode}
                  options={[
                    { value: 'inspector', label: 'Info' },
                    { value: 'preview', label: 'Preview' },
                  ]}
                />
              </div>

              <div className="flex items-center justify-between border-t border-[var(--border)] px-1.5 pt-2.5 pb-1">
                <span className="font-[family-name:var(--font-ui)] text-[9.5px] uppercase tracking-[0.05em] text-[var(--faint)]">
                  Session
                </span>
                <span className="max-w-[140px] truncate font-[family-name:var(--font-ui)] text-[9px] uppercase text-[var(--muted-foreground)]">
                  {identity.mode === 'dev' ? 'local dev' : identity.email}
                </span>
              </div>
            </PopoverContent>
          </Popover>

          {identity.mode === 'cloudflare-access' ? (
            <Button
              size="md"
              variant="danger"
              onClick={handleLogout}
              aria-label="Log out"
              title="Log out (Q)"
              className="w-8 px-0 sm:w-auto sm:pr-[6px] sm:pl-[11px]"
            >
              <PixelLogoutIcon size={14} className="sm:hidden" />
              <span className="hidden sm:inline">Log out</span>
              <Kbd variant="danger" className="hidden sm:inline-flex">
                Q
              </Kbd>
            </Button>
          ) : null}
        </div>
      </header>

      {/* Mobile Folder Tree inside shadcn Sheet */}
      <Sheet open={mobileTreeSheetOpen} onOpenChange={setMobileTreeSheetOpen}>
        <SheetContent side="left" showCloseButton={false} className="p-0">
          <SheetHeader className="flex-row items-center justify-between gap-2 px-4 py-2.5">
            <SheetTitle>Folder tree</SheetTitle>
            <SheetClose
              render={
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label="Close folder tree"
                  title="Close folder tree"
                >
                  <PixelSidebarIcon size={14} />
                </Button>
              }
            />
          </SheetHeader>
          <StudioTree
            nodes={fullTreeNodes}
            totalCount={docs.length}
            selectedFolder={selectedFolder}
            expandedFolders={expandedFolders}
            onSelectFolder={(folderId) => {
              setSelectedFolder(folderId)
              setMobileTreeSheetOpen(false)
            }}
            onToggleFolder={toggleFolder}
          />
        </SheetContent>
      </Sheet>

      {/* Exact 3-Column Studio Grid from dashboard-example.html & v21.html:
          [196px Folder Tree] | [minmax(360px, 1fr) Inspector / Preview] | [max-w-620px Filter Bar + 0px Document List]
          When tree collapses, Inspector/Preview expands seamlessly to absorb freed width! */}
      <div
        className={cn(
          'grid min-h-[calc(100vh-59px)] flex-1 grid-cols-1',
          desktopTreeOpen
            ? 'lg:grid-cols-[196px_minmax(360px,1fr)_minmax(0,620px)]'
            : 'lg:grid-cols-[minmax(420px,1fr)_minmax(0,620px)]',
        )}
      >
        {/* Column 1: Collapsible desktop Folder Tree */}
        {desktopTreeOpen ? (
          <div className="hidden border-r border-[var(--border)] lg:flex lg:flex-col">
            <StudioTree
              nodes={fullTreeNodes}
              totalCount={docs.length}
              selectedFolder={selectedFolder}
              expandedFolders={expandedFolders}
              onSelectFolder={setSelectedFolder}
              onToggleFolder={toggleFolder}
            />
          </div>
        ) : null}

        {/* Column 2: Selected Document Inspector / Inline Live Preview */}
        <aside
          aria-label="Selected document inspector and preview"
          className="flex min-w-0 flex-col border-b border-[var(--border)] lg:border-r lg:border-b-0"
        >
          {selectedMeta ? (
            <>
              {/* Stable live preview wrapper: stays mounted across Inspector <-> Live <-> Fullscreen transitions so iframe state is never discarded */}
              <div
                className={
                  isFullscreen
                    ? 'fixed inset-0 z-50 flex flex-col bg-[var(--background)]'
                    : inspectorMode === 'preview'
                      ? 'flex h-[68vh] min-h-0 flex-1 flex-col lg:h-[calc(100vh-59px)]'
                      : 'hidden'
                }
              >
                {isFullscreen ? (
                  <div className="fixed top-4 right-4 z-[60]">
                    <Button
                      size="icon"
                      variant="glass-light"
                      onClick={() => setIsFullscreen(false)}
                      aria-label="Exit full screen preview (Esc)"
                      title="Exit full screen (Esc)"
                    >
                      <PixelExitFullscreenIcon size={14} />
                    </Button>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--card)] px-4 py-2">
                    <SegmentedControl
                      ariaLabel="Inspector view"
                      value={inspectorMode}
                      onChange={setInspectorMode}
                      options={[
                        { value: 'inspector', label: 'Inspector' },
                        { value: 'preview', label: 'Preview' },
                      ]}
                    />
                    <div className="flex items-center gap-1">
                      <a
                        href={openDocHref}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={openDocLabel}
                        title={openDocLabel}
                        className={cn(
                          buttonVariants({ variant: 'ghost', size: 'sm' }),
                          'h-8 w-8 px-0 lg:h-[30px] lg:w-auto lg:px-2.5',
                        )}
                      >
                        <PixelExternalIcon size={14} />
                        <span className="hidden lg:inline">Open</span>
                      </a>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setIsFullscreen(true)}
                        aria-label="Full screen preview"
                        title="Full screen (F)"
                        className="h-8 w-8 px-0 lg:h-[30px] lg:w-auto lg:pr-[6px] lg:pl-[11px]"
                      >
                        <PixelFullscreenIcon size={14} />
                        <span className="hidden lg:inline">Full screen</span>
                        <Kbd className="hidden lg:inline-flex">F</Kbd>
                      </Button>
                    </div>
                  </div>
                )}

                <div className="relative min-h-0 flex-1 overflow-hidden">
                  {loadError ? (
                    <div className="flex h-full items-center justify-center p-6 text-center">
                      <div>
                        <p className="text-sm text-[var(--destructive)]">
                          {loadError}
                        </p>
                        <Button
                          size="sm"
                          onClick={() => void selectDoc(selectedMeta.slug)}
                          className="mt-3"
                        >
                          Retry
                        </Button>
                      </div>
                    </div>
                  ) : loadingSlug && !activeDoc ? (
                    <div className="flex h-full items-center justify-center font-[family-name:var(--font-ui)] text-[10px] uppercase tracking-[0.06em] text-[var(--faint)]">
                      Loading preview…
                    </div>
                  ) : activeDoc ? (
                    <DocPreview
                      key={activeDoc.slug}
                      doc={activeDoc}
                      embedded
                      rawBasePath="/api/studio/raw"
                    />
                  ) : null}
                </div>
              </div>

              {inspectorMode === 'inspector' ? (
                /* Docs App v44 Inspector layout */
                <div className="flex flex-col gap-[13px] px-[22px] py-5">
                {/* 16:9 sharp 0px type-aware live miniature cover — click to open Preview */}
                <StudioCoverPreview
                  doc={selectedMeta}
                  onClick={() => setInspectorMode('preview')}
                />

                {/* Metadata strip: [.cmd-type + DATE] --- [st-badge] */}
                <div className="flex items-center justify-between gap-2 font-[family-name:var(--font-ui)] text-[9.5px] uppercase tracking-[0.06em] text-[var(--faint)]">
                  <span className="inline-flex items-center gap-[7px]">
                    <TypeBadge
                      type={selectedMeta.type}
                      assetFormat={selectedMeta.assetFormat}
                    />
                    <span>{formatShortDate(selectedMeta.date)}</span>
                  </span>
                  <StatusBadge status={selectedMeta.status} showLock />
                </div>

                <div className="flex items-center justify-between gap-2">
                  <strong className="truncate font-sans text-[18px] font-semibold tracking-[-0.02em] text-[var(--heading)]">
                    {selectedMeta.title}
                  </strong>
                  <a
                    href={openDocHref}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={openDocLabel}
                    title={openDocLabel}
                    className={buttonVariants({
                      variant: 'ghost',
                      size: 'icon',
                    })}
                  >
                    <PixelExternalIcon size={14} />
                  </a>
                </div>

                {/* Status & Access header */}
                <div className="flex items-center justify-between border-t border-[var(--border)] pt-3 font-[family-name:var(--font-ui)] text-[9.5px] uppercase tracking-[0.07em] text-[var(--faint)]">
                  <span>Status &amp; Access</span>
                  <StatusBadge status={selectedMeta.status} showLock />
                </div>

                {/* Status & Access fields with hover-reveal centered 22×22px copy control + TextMorph */}
                <div className="grid grid-cols-[auto_minmax(0,1fr)] border border-[var(--border)]">
                  {selectedMeta.status === 'draft' ? (
                    <SharePlainRow label="Public" value="404 · Studio only" first />
                  ) : (
                    <>
                      <ShareCopyRow
                        label="Link"
                        value={shareDisplayLink}
                        copied={copiedField === 'link'}
                        onCopy={() => void handleCopyValue('link', shareFullUrl)}
                        first
                      />
                      <SharePlainRow
                        label={
                          selectedMeta.status === 'email' ||
                          selectedMeta.status === 'passcode'
                            ? 'Gate'
                            : 'Index'
                        }
                        value={
                          selectedMeta.status === 'public'
                            ? 'Live on / portal'
                            : selectedMeta.status === 'unlisted'
                              ? 'Direct · noindex'
                              : selectedMeta.status === 'email'
                                ? 'Email only'
                                : 'Name + passcode'
                        }
                      />
                    </>
                  )}
                  <ShareCopyRow
                    label="Slug"
                    value={`/${selectedMeta.slug}`}
                    copied={copiedField === 'slug'}
                    onCopy={() =>
                      void handleCopyValue('slug', selectedMeta.slug)
                    }
                  />
                </div>

                {/* Exact 3-cell bordered .stats strip */}
                <div className="grid grid-cols-3 divide-x divide-[var(--border)] border border-[var(--border)]">
                  <div className="px-2 py-[9px]">
                    <span className="block font-[family-name:var(--font-ui)] text-[8.5px] uppercase text-[var(--faint)]">
                      Views
                    </span>
                    <b className="font-sans text-[16px] font-semibold tabular-nums text-[var(--heading)]">
                      {selectedTotalViews}
                    </b>
                  </div>
                  <div className="px-2 py-[9px]">
                    <span className="block font-[family-name:var(--font-ui)] text-[8.5px] uppercase text-[var(--faint)]">
                      People
                    </span>
                    <b className="font-sans text-[16px] font-semibold tabular-nums text-[var(--heading)]">
                      {selectedStats ? selectedStats.uniqueViewers : '—'}
                    </b>
                  </div>
                  <div className="px-2 py-[9px]">
                    <span className="block font-[family-name:var(--font-ui)] text-[8.5px] uppercase text-[var(--faint)]">
                      Avg time
                    </span>
                    <b className="font-sans text-[16px] font-semibold tabular-nums text-[var(--heading)]">
                      {selectedStats
                        ? formatActiveDuration(selectedStats.avgActiveMs)
                        : '—'}
                    </b>
                  </div>
                </div>

                {/* Top regions + Intensity-Ramp Meters */}
                <div className="flex items-center justify-between border-t border-[var(--border)] pt-3 font-[family-name:var(--font-ui)] text-[9.5px] uppercase tracking-[0.07em] text-[var(--faint)]">
                  <span>Top regions</span>
                  <button
                    type="button"
                    onClick={() => void loadAnalytics(selectedMeta.slug)}
                    disabled={analyticsLoading}
                    className="inline-flex cursor-pointer items-center gap-1 text-[var(--faint)] hover:text-[var(--heading)] disabled:opacity-50"
                  >
                    <PixelRefreshIcon size={14} />
                    <span>{analyticsLoading ? 'Syncing' : 'Refresh'}</span>
                  </button>
                </div>

                {analyticsError ? (
                  <p className="border border-[var(--destructive-border)] bg-[var(--destructive-bg)] px-3 py-2 text-xs text-[var(--destructive)]">
                    {analyticsError}
                  </p>
                ) : selectedStats && selectedStats.locations.length > 0 ? (
                  <div className="flex flex-col gap-[9px] text-[12.5px]">
                    {selectedStats.locations.map((loc, idx) => (
                      <div key={`${loc.country ?? ''}-${loc.city ?? ''}-${idx}`}>
                        <div className="mb-1 flex justify-between gap-2">
                          <span className="truncate text-[var(--heading)]">
                            {formatLocation(loc.country, loc.city)}
                          </span>
                          <span className="shrink-0 tabular-nums text-[var(--muted-foreground)]">
                            {loc.views}
                          </span>
                        </div>
                        <IntensityMeter
                          value={loc.views}
                          max={maxRegionViews}
                        />
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="border border-dashed border-[var(--border)] p-3 text-xs leading-relaxed text-[var(--muted-foreground)]">
                    {analyticsLoading
                      ? 'Loading analytics…'
                      : 'No external views recorded yet. Studio previews, localhost dev, and bots are excluded automatically.'}
                  </p>
                )}

                {selectedStats && selectedStats.recentVisits.length > 0 ? (
                  <>
                    <div className="flex items-center justify-between border-t border-[var(--border)] pt-3 font-[family-name:var(--font-ui)] text-[9.5px] uppercase tracking-[0.07em] text-[var(--faint)]">
                      <span>Recent visits</span>
                      <span>{selectedStats.recentVisits.length}</span>
                    </div>
                    <ul className="m-0 list-none divide-y divide-[var(--border)] border border-[var(--border)] p-0">
                      {selectedStats.recentVisits.slice(0, 8).map((visit) => (
                        <li key={visit.id} className="px-2.5 py-2 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate font-medium text-[var(--heading)]">
                              {visit.viewerName ||
                                visit.viewerEmail ||
                                'Anonymous'}
                            </span>
                            <span className="shrink-0 font-[family-name:var(--font-ui)] text-[9.5px] tabular-nums text-[var(--muted-foreground)]">
                              {formatActiveDuration(visit.activeMs)}
                            </span>
                          </div>
                          <div className="mt-0.5 flex items-center justify-between gap-2 text-[11px] text-[var(--muted-foreground)]">
                            <span className="truncate">
                              {formatLocation(visit.country, visit.city)}
                            </span>
                            <span className="shrink-0 font-[family-name:var(--font-ui)] text-[9px] text-[var(--faint)]">
                              {formatVisitTimestamp(visit.startedAt)}
                            </span>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </>
                ) : null}
              </div>
              ) : null}
            </>
          ) : (
            <div className="flex flex-1 items-center justify-center p-8 font-[family-name:var(--font-ui)] text-[10px] uppercase tracking-[0.06em] text-[var(--faint)]">
              Select a document
            </div>
          )}
        </aside>

        {/* Column 3: Capped 620px Right Document List with Scalable shadcn Select Filter Bar */}
        <main className="flex w-full min-w-0 flex-col gap-3.5 px-4 py-5 sm:px-6 lg:max-w-[620px] lg:justify-self-end">
          {/* Scalable Filter & Sort Bar using shadcn Select */}
          <div
            role="group"
            aria-label="Filter and sort documents"
            className="flex flex-wrap items-center justify-between gap-2"
          >
            <div className="flex flex-wrap items-center gap-1.5">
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
                <SelectTrigger compact aria-label="Filter by status">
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
                <SelectTrigger compact aria-label="Filter by type">
                  <SelectValue>
                    {(val: string) =>
                      val === 'all' ? 'Type: All' : `Type: ${val}`
                    }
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

              {allTags.length > 0 ? (
                <Select
                  value={filters.tag || '__all__'}
                  onValueChange={(value) => {
                    setFilters((prev) => ({
                      ...prev,
                      tag: !value || value === '__all__' ? '' : value,
                    }))
                  }}
                >
                  <SelectTrigger compact aria-label="Filter by tag">
                    <SelectValue>
                      {(val: string) =>
                        !val || val === '__all__' ? 'Tag: All' : `#${val}`
                      }
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__all__">Tag: All</SelectItem>
                    {allTags.map((tag) => (
                      <SelectItem key={tag} value={tag}>
                        #{tag}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : null}
            </div>

            <Select
              value={sortBy}
              onValueChange={(value) => {
                if (value) setSortBy(value as StudioSortOption)
              }}
            >
              <SelectTrigger compact aria-label="Sort documents">
                <SelectValue>
                  {(val: string) =>
                    val === 'views'
                      ? 'Sort: Views ↓'
                      : val === 'title-asc'
                        ? 'Sort: Title A–Z'
                        : val === 'title-desc'
                          ? 'Sort: Title Z–A'
                          : 'Sort: Date ↓'
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent align="end">
                <SelectItem value="date">Sort: Date ↓</SelectItem>
                <SelectItem value="views">Sort: Views ↓</SelectItem>
                <SelectItem value="title-asc">Sort: Title A–Z</SelectItem>
                <SelectItem value="title-desc">Sort: Title Z–A</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Removable active filter chips (0px Swiss) */}
          {activeChips.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5">
              {activeChips.map((chip) => (
                <button
                  key={chip.key}
                  type="button"
                  onClick={chip.onRemove}
                  aria-label={`Remove ${chip.label} filter`}
                  className="inline-flex h-6 cursor-pointer items-center gap-1.5 rounded-none bg-[var(--accent-wash)] px-2 font-[family-name:var(--font-ui)] text-[9px] uppercase tracking-[0.04em] text-[var(--primary)] transition-colors hover:bg-[var(--accent-wash-strong)]"
                >
                  <span>{chip.label}</span>
                  <PixelCloseIcon size={12} />
                </button>
              ))}
              {activeChips.length > 1 ? (
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="cursor-pointer px-1.5 font-[family-name:var(--font-ui)] text-[9px] uppercase tracking-[0.05em] text-[var(--faint)] hover:text-[var(--heading)]"
                >
                  Clear all
                </button>
              ) : null}
            </div>
          ) : null}

          {/* Exact 5-column table header matching dashboard-example.html */}
          <div className="grid h-7 grid-cols-[minmax(0,1fr)_88px_42px] items-center gap-2.5 px-[13px] font-[family-name:var(--font-ui)] text-[9.5px] uppercase tracking-[0.06em] text-[var(--faint)] sm:grid-cols-[minmax(0,1fr)_98px_64px_66px_42px]">
            <span>Document</span>
            <span>Status</span>
            <span className="hidden sm:inline">Type</span>
            <span className="hidden sm:inline">Date</span>
            <span className="text-right">Views</span>
          </div>

          {/* Exact 0px sharp 48px document rows with 3px left active accent stripe */}
          {visibleDocs.length === 0 ? (
            <div className="border border-dashed border-[var(--border)] px-4 py-12 text-center font-[family-name:var(--font-ui)] text-[10px] uppercase tracking-[0.06em] text-[var(--faint)]">
              {docs.length === 0
                ? 'No documents found yet'
                : 'No documents match those filters'}
            </div>
          ) : (
            <div
              role="listbox"
              aria-label="Workspace documents"
              className="flex flex-col gap-1.5"
            >
              {visibleDocs.map((doc) => {
                const isSelected = doc.slug === selectedSlug
                const rowViews = getViewsForSlug(doc.slug)
                return (
                  <button
                    key={doc.slug}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => void selectDoc(doc.slug)}
                    onDoubleClick={() => {
                      void selectDoc(doc.slug)
                      setIsFullscreen(true)
                    }}
                    className={cn(
                      'relative grid h-[50px] w-full cursor-pointer grid-cols-[minmax(0,1fr)_88px_42px] items-center gap-2.5 rounded-none border px-[13px] text-left font-sans text-[13.5px] transition-[background-color,border-color] duration-150 sm:grid-cols-[minmax(0,1fr)_98px_64px_66px_42px]',
                      'before:absolute before:inset-y-0 before:left-0 before:w-[3px] before:content-[""]',
                      'focus-visible:outline-[1.5px] focus-visible:outline-[var(--primary)]',
                      isSelected
                        ? 'border-[color-mix(in_srgb,var(--primary)_38%,transparent)] bg-[var(--surface-hover)] before:bg-[var(--primary)]'
                        : 'border-[var(--border)] bg-[var(--card)] hover:bg-[var(--surface)] before:bg-transparent',
                    )}
                  >
                    <b className="block truncate font-semibold text-[var(--heading)]">
                      {doc.title}
                    </b>
                    <span>
                      <StatusBadge status={doc.status} showLock />
                    </span>
                    <span className="hidden sm:inline-flex">
                      <TypeBadge
                        type={doc.type}
                        assetFormat={doc.assetFormat}
                        className={
                          isSelected
                            ? 'bg-[var(--background)] text-[var(--heading)]'
                            : undefined
                        }
                      />
                    </span>
                    <span className="hidden whitespace-nowrap text-[12.5px] text-[var(--muted-foreground)] sm:inline">
                      {formatShortDate(doc.date)}
                    </span>
                    <span className="text-right tabular-nums text-[var(--muted-foreground)]">
                      {rowViews}
                    </span>
                  </button>
                )
              })}
            </div>
          )}
        </main>
      </div>

      {/* Top-anchored shadcn Command Dock (⌘K) */}
      <StudioCommandBar
        open={commandBarOpen}
        docs={docs}
        selectedSlug={selectedSlug}
        commands={workspaceCommands}
        onOpenChange={setCommandBarOpen}
        onSelectDoc={(slug) => void selectDoc(slug)}
      />
    </div>
  )
}

function ShareCopyRow({
  label,
  value,
  copied,
  onCopy,
  first = false,
}: {
  label: string
  value: string
  copied: boolean
  onCopy: () => void
  first?: boolean
}) {
  return (
    <>
      <div
        className={cn(
          'flex items-center border-r border-[var(--border)] bg-[var(--surface)] px-2.5 py-2 font-[family-name:var(--font-ui)] text-[9.5px] uppercase tracking-[0.07em] text-[var(--faint)]',
          !first && 'border-t border-[var(--border)]',
        )}
      >
        {label}
      </div>
      <div
        onClick={onCopy}
        className={cn(
          'group/share flex min-w-0 cursor-pointer items-center justify-between gap-2 bg-[var(--card)] px-2.5 py-1.5 transition-colors hover:bg-[var(--accent-wash)]',
          !first && 'border-t border-[var(--border)]',
        )}
      >
        <span className="min-w-0 truncate font-mono text-[12px] font-medium text-[var(--foreground)]">
          {value}
        </span>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            onCopy()
          }}
          aria-label={copied ? `Copied ${label}` : `Copy ${label}`}
          title={copied ? 'Copied' : `Copy ${label}`}
          className={cn(
            'inline-flex shrink-0 cursor-pointer items-center justify-center rounded-none border-0 bg-transparent font-[family-name:var(--font-ui)] text-[9px] uppercase tracking-[0.04em] transition-opacity duration-120 focus-visible:opacity-100 focus-visible:outline-[1.5px] focus-visible:outline-[var(--primary)]',
            copied
              ? 'h-[22px] w-auto gap-1 px-1 text-[var(--status-live)] opacity-100'
              : 'h-[22px] w-[22px] p-0 text-[var(--primary)] opacity-0 group-hover/share:opacity-100 group-focus-within/share:opacity-100',
          )}
        >
          {copied ? <PixelCheckIcon size={12} /> : <PixelCopyIcon size={12} />}
          {copied ? <TextMorph>Copied</TextMorph> : null}
        </button>
      </div>
    </>
  )
}

function SharePlainRow({
  label,
  value,
  first = false,
}: {
  label: string
  value: string
  first?: boolean
}) {
  return (
    <>
      <div
        className={cn(
          'flex items-center border-r border-[var(--border)] bg-[var(--surface)] px-2.5 py-2 font-[family-name:var(--font-ui)] text-[9.5px] uppercase tracking-[0.07em] text-[var(--faint)]',
          !first && 'border-t border-[var(--border)]',
        )}
      >
        {label}
      </div>
      <div
        className={cn(
          'flex min-w-0 items-center bg-[var(--card)] px-2.5 py-1.5',
          !first && 'border-t border-[var(--border)]',
        )}
      >
        <span className="min-w-0 truncate font-mono text-[12px] font-medium text-[var(--foreground)]">
          {value}
        </span>
      </div>
    </>
  )
}

function formatVisitTimestamp(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}
