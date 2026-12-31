import { Link, createFileRoute } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ReaderSettingsRows } from '~/components/ReaderSettingsRows'
import { Button, buttonVariants } from '~/components/ui/button'
import { PixelLogoutIcon, PixelMoreIcon } from '~/components/ui/pixel-icons'
import { Popover, PopoverContent, PopoverTrigger } from '~/components/ui/popover'
import {
  BrandStarLink,
  Kbd,
  MAIN_SITE_URL,
  StatusBadge,
} from '~/components/ui/portfolio-primitives'
import { getAssetFormatLabel, type DocMeta } from '~/lib/docs'
import { useDocSounds, useDocSoundsPref } from '~/lib/doc-sounds'
import { listDocsServer } from '~/lib/docs.server'
import {
  clampSizeDelta,
  READER_BASE_SIZE_PX,
  useReaderFontPref,
  useReaderSizeDeltaPref,
  type ReaderFont,
} from '~/lib/reader-prefs'
import { optionalViewerMiddleware } from '~/lib/studio-middleware'
import { useTheme, type ThemeMode } from '~/lib/theme'

const fetchPortalData = createServerFn({ method: 'GET' })
  .middleware([optionalViewerMiddleware])
  .handler(async ({ context }) => {
    const docs = await listDocsServer()
    return {
      docs,
      viewer: context.viewerIdentity,
    }
  })

export const Route = createFileRoute('/')({
  loader: () => fetchPortalData(),
  component: DocsPortalPage,
})

function formatShortDate(raw?: string): string | null {
  if (!raw) return null
  const parsed = new Date(`${raw}T00:00:00Z`)
  if (Number.isNaN(parsed.getTime())) return raw
  return parsed.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    timeZone: 'UTC',
  })
}

function formatPortalTypeMeta(doc: DocMeta): string {
  const kind = doc.type.toUpperCase()
  if (doc.type === 'asset') {
    const fmt = getAssetFormatLabel(doc.assetFormat)
    const count = doc.sourceFilenames?.length
    return count && count > 1 ? `${kind} · ${count} files` : `${kind} · ${fmt}`
  }
  const dateLabel = formatShortDate(doc.date)
  if (dateLabel) return `${kind} · ${dateLabel}`
  return `${kind} · ${doc.source}`
}

function DocsPortalPage() {
  const { docs, viewer } = Route.useLoaderData()
  const { theme, setTheme, cycleTheme } = useTheme()
  const [fontFamily, setFontFamily] = useReaderFontPref()
  const [sizeDelta, setSizeDelta] = useReaderSizeDeltaPref()
  const [soundsEnabled, setSoundsEnabled] = useDocSoundsPref()
  const [moreOpen, setMoreOpen] = useState(false)
  const moreOpenRef = useRef(false)

  const { playMenuToggle, playClick, playEnableClick, playBookFlip } =
    useDocSounds(soundsEnabled)

  const canLogout = viewer?.mode === 'cloudflare-access'
  const sizePercent = Math.round(
    ((READER_BASE_SIZE_PX + sizeDelta) / READER_BASE_SIZE_PX) * 100,
  )

  const handleMoreOpenChange = useCallback(
    (open: boolean) => {
      if (open === moreOpenRef.current) return
      moreOpenRef.current = open
      setMoreOpen(open)
      playMenuToggle()
    },
    [playMenuToggle],
  )

  const handleChangeFont = useCallback(
    (next: ReaderFont) => {
      if (next === fontFamily) return
      setFontFamily(next)
      playClick()
    },
    [fontFamily, setFontFamily, playClick],
  )

  const handleSetSizeDelta = useCallback(
    (nextDelta: number) => {
      const clamped = clampSizeDelta(nextDelta)
      if (clamped === sizeDelta) return
      setSizeDelta(clamped)
      playClick()
    },
    [sizeDelta, setSizeDelta, playClick],
  )

  const handleSelectTheme = useCallback(
    (next: ThemeMode) => {
      if (next === theme) return
      setTheme(next)
      playClick()
    },
    [theme, setTheme, playClick],
  )

  const handleChangeSounds = useCallback(
    (next: 'on' | 'off') => {
      const enabled = next === 'on'
      if (enabled === soundsEnabled) return
      setSoundsEnabled(enabled)
      if (enabled) {
        playEnableClick()
      }
    },
    [soundsEnabled, setSoundsEnabled, playEnableClick],
  )

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        handleMoreOpenChange(!moreOpenRef.current)
        return
      }
      if (event.key === 'Escape' && moreOpenRef.current) {
        event.preventDefault()
        handleMoreOpenChange(false)
        return
      }
      const target = event.target as HTMLElement | null
      if (
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
        target?.isContentEditable ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey
      ) {
        return
      }
      const key = event.key.toLowerCase()
      if (key === 't') {
        event.preventDefault()
        cycleTheme()
        playClick()
      } else if (key === 'q' && canLogout) {
        event.preventDefault()
        window.location.href = '/cdn-cgi/access/logout'
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [cycleTheme, canLogout, handleMoreOpenChange, playClick])

  return (
    <div className="min-h-screen bg-[var(--background)] text-[var(--foreground)] transition-[background-color,color] duration-150">
      <div className="mx-auto max-w-[760px] px-5 pt-7 pb-16 sm:px-7 sm:pt-10">
        {/* Top bar matching Portfolio v21 Shared Portal */}
        <header className="mb-7 flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5">
          <BrandStarLink href={MAIN_SITE_URL} size={20} />

          <nav
            aria-label="Portal actions"
            className="flex flex-wrap items-center justify-end gap-1.5"
          >
            {viewer ? (
              <Link
                to="/studio"
                className={buttonVariants({ variant: 'ghost', size: 'md' })}
              >
                Studio
              </Link>
            ) : null}

            <Popover open={moreOpen} onOpenChange={handleMoreOpenChange}>
              <PopoverTrigger
                render={
                  <Button
                    size="md"
                    variant={moreOpen ? 'accent' : 'ghost'}
                    aria-label="Portal settings"
                    title="More settings (⌘K)"
                    className="w-8 px-0 lg:w-auto lg:pr-[6px] lg:pl-[11px]"
                  >
                    <PixelMoreIcon size={14} />
                    <span className="hidden lg:inline">More</span>
                    <Kbd className="hidden lg:inline-flex">⌘K</Kbd>
                  </Button>
                }
              />
              <PopoverContent align="end" className="w-[308px] space-y-3 p-3.5">
                <ReaderSettingsRows
                  fontFamily={fontFamily}
                  onChangeFont={handleChangeFont}
                  sizeDelta={sizeDelta}
                  sizePercent={sizePercent}
                  onChangeSizeDelta={handleSetSizeDelta}
                  theme={theme}
                  onChangeTheme={handleSelectTheme}
                  soundsEnabled={soundsEnabled}
                  onChangeSounds={handleChangeSounds}
                />
              </PopoverContent>
            </Popover>

            {canLogout ? (
              <Button
                size="md"
                variant="danger"
                onClick={() => {
                  window.location.href = '/cdn-cgi/access/logout'
                }}
                aria-label="Log out"
                title="Log out (Q)"
                className="w-8 px-0 sm:w-auto sm:pr-[7px] sm:pl-3"
              >
                <PixelLogoutIcon size={14} className="sm:hidden" />
                <span className="hidden sm:inline">Log out</span>
                <Kbd variant="danger" className="hidden sm:inline-flex">
                  Q
                </Kbd>
              </Button>
            ) : null}
          </nav>
        </header>

        {/* Portal greeting (Newsreader 400 + Departure Mono accent email when signed in) */}
        <main>
          <h1 className="m-0 mb-2 font-serif text-[34px] font-normal leading-[1.12] tracking-[-0.02em] text-[var(--heading)]">
            {viewer?.email ? (
              <>
                Hi{' '}
                <em className="font-[family-name:var(--font-ui)] text-[0.6em] font-normal not-italic tracking-[-0.01em] text-[var(--primary)]">
                  {viewer.email}
                </em>
              </>
            ) : (
              'Documents'
            )}
          </h1>
          <p className="m-0 mb-6 font-sans text-[15px] text-[var(--muted-foreground)]">
            {viewer?.email ? 'Documents shared with you.' : 'Public documents.'}
          </p>

          {docs.length === 0 ? (
            <div className="rounded-[14px] bg-[var(--surface)] px-5 py-10">
              <p className="font-serif text-[21px] leading-[1.18] tracking-[-0.015em] text-[var(--heading)]">
                No documents shared yet.
              </p>
              <p className="mt-1.5 font-sans text-[13px] leading-[1.45] text-[var(--muted-foreground)]">
                Documents published as public will appear here.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {docs.map((doc) => (
                <Link
                  key={doc.slug}
                  to="/$"
                  params={{ _splat: doc.slug }}
                  onClick={(event) => {
                    if (
                      !event.metaKey &&
                      !event.ctrlKey &&
                      !event.shiftKey &&
                      !event.altKey &&
                      event.button === 0
                    ) {
                      playBookFlip()
                    }
                  }}
                  className="group flex flex-col gap-[7px] rounded-[14px] bg-[var(--surface)] px-5 py-[18px] text-[var(--heading)] no-underline transition-colors duration-150 hover:bg-[var(--surface-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]"
                >
                  <b className="font-serif text-[21px] font-normal leading-[1.18] tracking-[-0.015em] text-[var(--heading)]">
                    {doc.title}
                  </b>

                  {doc.description ? (
                    <p className="m-0 line-clamp-2 font-sans text-[13px] font-normal leading-[1.45] text-[var(--muted-foreground)]">
                      {doc.description}
                    </p>
                  ) : null}

                  <div className="mt-auto flex items-center justify-between gap-2 pt-2 font-[family-name:var(--font-ui)] text-[10px] uppercase tracking-[0.05em] text-[var(--faint)]">
                    <span className="truncate">
                      {formatPortalTypeMeta(doc)}
                    </span>
                    <StatusBadge status={doc.status} showLock />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </main>
      </div>
    </div>
  )
}
