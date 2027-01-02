import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from 'react'
import { CodeCard } from '~/components/CodeCard'
import { MarkdownRenderer } from '~/components/MarkdownRenderer'
import { ReaderSettingsRows } from '~/components/ReaderSettingsRows'
import { VernierScrollbar } from '~/components/VernierScrollbar'
import { Button, buttonVariants } from '~/components/ui/button'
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
import {
  PixelCheckIcon,
  PixelCopyIcon,
  PixelDownloadIcon,
  PixelExitFullscreenIcon,
  PixelExternalIcon,
  PixelFullscreenIcon,
  PixelMoreIcon,
  PixelSparkleIcon,
} from '~/components/ui/pixel-icons'
import { Popover, PopoverContent, PopoverTrigger } from '~/components/ui/popover'
import {
  BrandStarLink,
  Kbd,
  SegmentedControl,
  StatusBadge,
  TypeBadge,
} from '~/components/ui/portfolio-primitives'
import { TextMorph } from '~/components/ui/text-morph'
import { useDocSounds, useDocSoundsPref } from '~/lib/doc-sounds'
import { unlockAudioEngine } from '~/lib/sound-engine'
import {
  getAssetFormatLabel,
  getRawEntryUrl,
  isImageAssetFormat,
  type DocRecord,
} from '~/lib/docs'
import {
  estimateReadingTimeMinutes,
  extractMarkdownSections,
} from '~/lib/markdown'
import {
  clampSizeDelta,
  READER_BASE_SIZE_PX,
  useReaderSizeDeltaPref,
  useReaderWidthPref,
  type ReaderWidth,
} from '~/lib/reader-prefs'
import { useTheme, type ThemeMode } from '~/lib/theme'
import { cn } from '~/lib/utils'

const IFRAME_SANDBOX =
  'allow-scripts allow-same-origin allow-forms allow-popups'

type ArtifactViewMode = 'default' | 'fullscreen'

export interface DocPreviewProps {
  doc: DocRecord
  /** When true (e.g. inside /studio split pane), fill parent container height and omit back navigation. */
  embedded?: boolean
  /** Base URL path for raw HTML/bundle assets (defaults to "/raw"; Studio passes "/api/studio/raw"). */
  rawBasePath?: string
}

export function DocPreview({
  doc,
  embedded = false,
  rawBasePath = '/raw',
}: DocPreviewProps) {
  if (doc.type === 'deck' || doc.type === 'canvas') {
    return (
      <HtmlArtifactView
        doc={doc}
        embedded={embedded}
        rawBasePath={rawBasePath}
      />
    )
  }

  if (doc.type === 'asset' && isImageAssetFormat(doc.assetFormat)) {
    return (
      <ImageAssetView
        doc={doc}
        embedded={embedded}
        rawBasePath={rawBasePath}
      />
    )
  }

  if (
    doc.type === 'asset' &&
    (doc.isBundle || ['html', 'htm'].includes(doc.assetFormat ?? ''))
  ) {
    return (
      <AssetDocView
        doc={doc}
        embedded={embedded}
        rawBasePath={rawBasePath}
      />
    )
  }

  if (doc.type === 'asset') {
    return <CodeAssetView doc={doc} embedded={embedded} />
  }

  return <MarkdownDocView doc={doc} embedded={embedded} />
}

function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as { tagName?: string; isContentEditable?: boolean } | null
  if (!el) return false
  const tag = el.tagName?.toUpperCase()
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    Boolean(el.isContentEditable)
  )
}

/**
 * Attaches a keydown handler to both the parent window and a same-origin
 * iframe's contentWindow so artifact presentation shortcuts (`F`, `Esc`)
 * keep working after the reader clicks inside the iframe.
 */
function useArtifactShortcutBridge({
  enabled,
  iframeRef,
  iframeLoadCount,
  onKeyDown,
}: {
  enabled: boolean
  iframeRef: RefObject<HTMLIFrameElement | null>
  iframeLoadCount: number
  onKeyDown: (event: KeyboardEvent) => void
}) {
  useEffect(() => {
    if (!enabled) return
    window.addEventListener('keydown', onKeyDown)

    let frameWin: Window | null = null
    try {
      frameWin = iframeRef.current?.contentWindow ?? null
      frameWin?.addEventListener('keydown', onKeyDown)
    } catch {
      frameWin = null
    }

    return () => {
      window.removeEventListener('keydown', onKeyDown)
      try {
        frameWin?.removeEventListener('keydown', onKeyDown)
      } catch {
        // Ignore detached or cross-origin frames during cleanup.
      }
    }
  }, [enabled, iframeRef, iframeLoadCount, onKeyDown])
}

function MarkdownDocView({
  doc,
  embedded,
}: {
  doc: DocRecord
  embedded: boolean
}) {
  const { theme, resolvedTheme, setTheme } = useTheme()
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const [scrollContainer, setScrollContainer] = useState<HTMLElement | null>(
    null,
  )

  const [sheetWidth, setSheetWidth] = useReaderWidthPref()
  const [sizeDelta, setSizeDelta] = useReaderSizeDeltaPref()
  const [soundsEnabled, setSoundsEnabled] = useDocSoundsPref()
  const [moreOpen, setMoreOpen] = useState(false)
  const [cmdOpen, setCmdOpen] = useState(false)
  const moreOpenRef = useRef(false)
  const cmdOpenRef = useRef(false)

  const [copiedMd, setCopiedMd] = useState(false)
  const [savedMd, setSavedMd] = useState(false)
  const copyTimerRef = useRef<number | null>(null)
  const saveTimerRef = useRef<number | null>(null)
  const [isScrolled, setIsScrolled] = useState(false)

  const { playMenuToggle, playClick, playEnableClick, playZoom, playTick } =
    useDocSounds(soundsEnabled)

  const baseSizePx = READER_BASE_SIZE_PX
  const fontSizePx = baseSizePx + sizeDelta
  const docScale = fontSizePx / baseSizePx
  const sizePercent = Math.round(docScale * 100)

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current)
      if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current)
    }
  }, [])

  useEffect(() => {
    if (embedded) {
      setScrollContainer(scrollRef.current)
    } else {
      setScrollContainer(null)
    }
  }, [embedded])

  useEffect(() => {
    const el = embedded ? scrollRef.current : null
    const updateScrolled = () => {
      const top = el
        ? el.scrollTop
        : window.scrollY || document.documentElement.scrollTop || 0
      setIsScrolled(top > 2)
    }
    updateScrolled()
    const target: EventTarget = el ?? window
    target.addEventListener('scroll', updateScrolled, { passive: true })
    return () => target.removeEventListener('scroll', updateScrolled)
  }, [embedded, doc.slug])

  const sections = useMemo(
    () => extractMarkdownSections(doc.content),
    [doc.content],
  )
  const readingMinutes = useMemo(
    () => estimateReadingTimeMinutes(doc.content),
    [doc.content],
  )

  const handleCopyMarkdown = useCallback(async () => {
    unlockAudioEngine()
    playClick()
    try {
      await navigator.clipboard.writeText(doc.content)
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current)
      setCopiedMd(true)
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedMd(false)
        copyTimerRef.current = null
      }, 1600)
    } catch {
      setCopiedMd(false)
    }
  }, [doc.content, playClick])

  const handleDownloadMarkdown = useCallback(() => {
    playClick()
    const filename = `${doc.slug.split('/').pop() || 'document'}.md`
    const blob = new Blob([doc.content], {
      type: 'text/markdown;charset=utf-8',
    })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = filename
    document.body.appendChild(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current)
    setSavedMd(true)
    saveTimerRef.current = window.setTimeout(() => {
      setSavedMd(false)
      saveTimerRef.current = null
    }, 1600)
  }, [doc.content, doc.slug, playClick])

  const handleChangeWidth = useCallback(
    (next: ReaderWidth) => {
      if (next === sheetWidth) return
      setSheetWidth(next)
      playClick()
    },
    [sheetWidth, setSheetWidth, playClick],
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

  const handleChangeTheme = useCallback(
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

  const setMoreMenuOpen = useCallback(
    (open: boolean, playSoundEffect = true) => {
      if (open === moreOpenRef.current) return
      moreOpenRef.current = open
      setMoreOpen(open)
      if (playSoundEffect) {
        playMenuToggle()
      }
    },
    [playMenuToggle],
  )

  const setCommandPaletteOpen = useCallback(
    (open: boolean, playSoundEffect = true) => {
      if (open === cmdOpenRef.current) return
      cmdOpenRef.current = open
      setCmdOpen(open)
      if (playSoundEffect) {
        playMenuToggle()
      }
    },
    [playMenuToggle],
  )

  const jumpToSection = useCallback(
    (id: string) => {
      playClick()
      setMoreMenuOpen(false, false)
      setCommandPaletteOpen(false, false)
      const el = document.getElementById(id)
      if (!el) return
      const reduced = window.matchMedia(
        '(prefers-reduced-motion: reduce)',
      ).matches
      el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' })
    },
    [playClick, setMoreMenuOpen, setCommandPaletteOpen],
  )

  // Reader keyboard shortcuts (disabled in embedded Studio pane)
  useEffect(() => {
    if (embedded) return
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setMoreMenuOpen(false, false)
        setCommandPaletteOpen(!cmdOpenRef.current)
        return
      }

      if (isTypingTarget(event.target)) return
      if (event.metaKey || event.ctrlKey || event.altKey) return

      const key = event.key.toLowerCase()
      if (key === 'c') {
        if (window.getSelection()?.toString()) return
        event.preventDefault()
        void handleCopyMarkdown()
      } else if (key === 'd') {
        event.preventDefault()
        handleDownloadMarkdown()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [
    embedded,
    handleCopyMarkdown,
    handleDownloadMarkdown,
    setMoreMenuOpen,
    setCommandPaletteOpen,
  ])

  // Play click-soft when user copies highlighted document text
  useEffect(() => {
    if (embedded) return
    function onCopy() {
      if (!window.getSelection()?.toString()) return
      playClick()
    }
    window.addEventListener('copy', onCopy)
    return () => window.removeEventListener('copy', onCopy)
  }, [embedded, playClick])

  return (
    <div
      ref={scrollRef}
      className={cn(
        'relative bg-[var(--background)] text-[var(--foreground)]',
        embedded ? 'h-full overflow-y-auto' : 'min-h-screen pt-[54px]',
      )}
    >
      {/* Sticky/fixed Document Toolbar with glass blur and scroll-triggered hairline border */}
      <header
        className={cn(
          'top-0 z-30 h-[54px] border-b backdrop-blur-md backdrop-saturate-150 transition-colors duration-200',
          sheetWidth === 'wide'
            ? 'bg-[color-mix(in_srgb,var(--card)_84%,transparent)]'
            : 'bg-[color-mix(in_srgb,var(--background)_74%,transparent)]',
          embedded ? 'sticky' : 'fixed inset-x-0',
          isScrolled ? 'border-[var(--border)]' : 'border-transparent',
        )}
      >
        <div className="flex h-full items-center justify-between gap-3 px-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-2">
            {!embedded ? <BrandStarLink /> : null}

            <div className="flex min-w-0 flex-col gap-0.5">
              <span className="truncate font-sans text-[13.5px] font-semibold leading-tight tracking-[-0.01em] text-[var(--heading)]">
                {doc.title}
              </span>
              <span className="hidden truncate font-[family-name:var(--font-ui)] text-[10px] uppercase tracking-[0.04em] text-[var(--faint)] sm:block">
                Harrison King
                {doc.date ? ` · ${doc.date}` : ''}
                {` · ${readingMinutes} min read`}
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1 lg:gap-1.5">
            <Button
              size="sm"
              variant="ghost"
              onClick={() => void handleCopyMarkdown()}
              aria-label={copiedMd ? 'Copied markdown' : 'Copy markdown source'}
              title={copiedMd ? 'Copied' : 'Copy .md (C)'}
              className={cn(
                'h-8 w-8 px-0 lg:h-[30px] lg:w-auto',
                embedded ? 'lg:px-2' : 'lg:pr-1.5 lg:pl-2.5',
              )}
            >
              {copiedMd ? (
                <PixelCheckIcon size={14} className="text-[var(--status-live)]" />
              ) : (
                <PixelCopyIcon size={14} />
              )}
              <TextMorph className="hidden lg:inline-flex">
                {copiedMd ? 'COPIED' : 'Copy .md'}
              </TextMorph>
              {!embedded ? <Kbd className="hidden lg:inline-flex">C</Kbd> : null}
            </Button>

            <Button
              size="sm"
              variant="ghost"
              onClick={handleDownloadMarkdown}
              aria-label="Download markdown file"
              title="Download .md (D)"
              className={cn(
                'hidden h-8 w-8 px-0 lg:inline-flex lg:h-[30px] lg:w-auto',
                embedded ? 'lg:px-2' : 'lg:pr-1.5 lg:pl-2.5',
              )}
            >
              {savedMd ? (
                <PixelCheckIcon size={14} className="text-[var(--status-live)]" />
              ) : (
                <PixelDownloadIcon size={14} />
              )}
              <TextMorph className="hidden lg:inline-flex">
                {savedMd ? 'SAVED' : 'Download .md'}
              </TextMorph>
              {!embedded ? <Kbd className="hidden lg:inline-flex">D</Kbd> : null}
            </Button>

            <Popover
              open={moreOpen}
              onOpenChange={(open) => setMoreMenuOpen(open)}
            >
              <PopoverTrigger
                render={
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label="Reader settings"
                    title="More settings (⌘K)"
                    className={cn(
                      'h-8 w-8 px-0 lg:h-[30px] lg:w-auto',
                      embedded ? 'lg:px-2' : 'lg:pr-1.5 lg:pl-2.5',
                      moreOpen && 'bg-[var(--surface)]',
                    )}
                  >
                    <PixelMoreIcon size={14} />
                    <span className="hidden lg:inline">More</span>
                    {!embedded ? (
                      <span className="hidden items-center gap-0.5 lg:inline-flex">
                        <Kbd>⌘</Kbd>
                        <Kbd>K</Kbd>
                      </span>
                    ) : null}
                  </Button>
                }
              />

              <PopoverContent
                align="end"
                positionMethod="fixed"
                className="flex w-[288px] flex-col gap-2.5 p-3"
              >
                <ReaderSettingsRows
                  sheetWidth={sheetWidth}
                  onChangeWidth={handleChangeWidth}
                  sizeDelta={sizeDelta}
                  sizePercent={sizePercent}
                  onChangeSizeDelta={handleSetSizeDelta}
                  theme={theme}
                  onChangeTheme={handleChangeTheme}
                  soundsEnabled={soundsEnabled}
                  onChangeSounds={handleChangeSounds}
                />

                {/* No-op placeholder for follow-up Open in assistant issue */}
                <div className="border-t border-[var(--border)] pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      // Placeholder button — wired in a follow-up issue.
                    }}
                    className="flex h-8 w-full cursor-pointer items-center justify-between gap-2 rounded-none px-2 font-[family-name:var(--font-ui)] text-[10px] uppercase tracking-[0.04em] text-[var(--heading)] transition-colors hover:bg-[var(--accent-wash)] hover:text-[var(--primary)] focus-visible:outline-[1.5px] focus-visible:outline-offset-1 focus-visible:outline-[var(--primary)]"
                  >
                    <span className="inline-flex items-center gap-2">
                      <PixelSparkleIcon
                        size={12}
                        className="text-[var(--muted-foreground)]"
                      />
                      <span>Open in assistant</span>
                    </span>
                    <Kbd>A</Kbd>
                  </button>
                </div>

                {/* Mobile/tablet Download Markdown action (header button is hidden below lg) */}
                <div className="border-t border-[var(--border)] pt-2 lg:hidden">
                  <button
                    type="button"
                    onClick={() => {
                      handleDownloadMarkdown()
                      setMoreMenuOpen(false, false)
                    }}
                    className="flex h-8 w-full cursor-pointer items-center justify-between gap-2 rounded-none px-2 font-[family-name:var(--font-ui)] text-[10px] uppercase tracking-[0.04em] text-[var(--heading)] transition-colors hover:bg-[var(--accent-wash)] hover:text-[var(--primary)] focus-visible:outline-[1.5px] focus-visible:outline-offset-1 focus-visible:outline-[var(--primary)]"
                  >
                    <span className="inline-flex items-center gap-2">
                      <PixelDownloadIcon size={13} />
                      <span>Download Markdown</span>
                    </span>
                    <span className="text-[9.5px] text-[var(--faint)]">.md</span>
                  </button>
                </div>

                {/* Sections list at bottom of More popover on mobile/tablet */}
                {sections.length > 0 ? (
                  <div className="border-t border-[var(--border)] pt-2 lg:hidden">
                    <p className="mb-1 px-2 font-[family-name:var(--font-ui)] text-[9px] uppercase tracking-[0.08em] text-[var(--faint)]">
                      Sections
                    </p>
                    <nav
                      aria-label="Document sections"
                      className="max-h-48 space-y-0.5 overflow-y-auto"
                    >
                      {sections.map((section, idx) => (
                        <button
                          key={section.id}
                          type="button"
                          onClick={() => jumpToSection(section.id)}
                          className={cn(
                            'flex w-full cursor-pointer items-center gap-2 rounded-none px-2 py-1.5 text-left text-[12.5px] text-[var(--muted-foreground)] transition-colors hover:bg-[var(--accent-wash)] hover:text-[var(--heading)]',
                            section.level === 3 && 'pl-5',
                          )}
                        >
                          <span className="font-[family-name:var(--font-ui)] text-[9.5px] text-[var(--faint)]">
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                          <span className="truncate">{section.label}</span>
                        </button>
                      ))}
                    </nav>
                  </div>
                ) : null}
              </PopoverContent>
            </Popover>
          </div>
        </div>
      </header>

      {/* Painted --background desk wrapper so mix-blend-mode cursor inverts cleanly over margins.
          Below 640px: edge-to-edge sheet with 20px horizontal gutters.
          Normal: crisp 0px bordered 794px paper sheet on desk.
          Wide: full-width white sheet (capped at 1600px on ultrawide screens) with a centered 720px prose measure. */}
      <div
        className={cn(
          'mx-auto w-full bg-[var(--background)]',
          sheetWidth === 'wide'
            ? 'px-0 py-0'
            : 'max-w-[1360px] px-0 pt-0 pb-[72px] sm:px-6 sm:pt-7 sm:pb-24 lg:pr-24 xl:px-6',
        )}
      >
        <main
          data-width={sheetWidth}
          className={cn(
            'mx-auto w-full bg-[var(--card)] pt-7 pb-14 transition-[max-width,padding] duration-200 sm:rounded-none sm:pt-[76px] sm:pb-[88px]',
            sheetWidth === 'wide'
              ? cn(
                  'max-w-[1600px] px-5 sm:px-10 md:px-16 min-[1600px]:border-x min-[1600px]:border-[var(--border)]',
                  embedded
                    ? 'min-h-full'
                    : 'min-h-[calc(100vh-54px)] lg:px-24',
                )
              : 'px-5 sm:max-w-[794px] sm:border sm:border-[var(--border)] sm:px-[60px] sm:pb-[76px] sm:shadow-[var(--sheet-shadow)] md:px-[84px]',
          )}
        >
          <article
            style={{ '--doc-scale': String(docScale) } as React.CSSProperties}
          >
            <header
              data-cursor-selectable="true"
              className="mb-12 flex flex-col items-center pt-1 text-center sm:mb-14"
            >
              <div className="mb-5 flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1.5 font-[family-name:var(--font-ui)] text-[calc(11px*var(--doc-scale,1))] uppercase tracking-[0.06em] text-[var(--faint)]">
                {doc.status !== 'public' ? (
                  <StatusBadge status={doc.status} showLock />
                ) : null}
                <span>
                  {doc.date ? `${doc.date} · ` : ''}
                  {readingMinutes} min read
                </span>
              </div>

              <h1
                className={cn(
                  'm-0 text-balance font-serif text-[calc(1.875rem*var(--doc-scale,1))] font-normal leading-[1.12] tracking-[-0.02em] text-[var(--heading)] sm:text-[calc(2.25rem*var(--doc-scale,1))]',
                  sheetWidth === 'wide' ? 'max-w-[720px]' : 'max-w-[600px]',
                  doc.description && 'mb-4',
                )}
              >
                {doc.title}
              </h1>

              {doc.description ? (
                <p
                  className={cn(
                    'm-0 text-balance font-[family-name:var(--font-prose)] text-[calc(0.875rem*var(--doc-scale,1))] leading-[1.85] text-[var(--muted-foreground)]',
                    sheetWidth === 'wide' ? 'max-w-[540px]' : 'max-w-[420px]',
                  )}
                  style={{
                    fontVariationSettings:
                      "'FLAR' var(--commissioner-flar), 'VOLM' var(--commissioner-volm)",
                  }}
                >
                  {doc.description}
                </p>
              ) : null}

              <div
                aria-hidden="true"
                className="mt-7 flex items-center justify-center gap-[3px]"
              >
                <span className="h-px w-1.5 bg-[var(--border-strong)]" />
                <span className="h-px w-1.5 bg-[var(--border-strong)]" />
                <span className="h-px w-1.5 bg-[var(--border-strong)]" />
                <span className="h-px w-1.5 bg-[var(--border-strong)]" />
                <span className="h-px w-1.5 bg-[var(--border-strong)]" />
              </div>
            </header>

            <MarkdownRenderer
              content={doc.content}
              fontSizePx={fontSizePx}
              onCodeCopy={playClick}
              onFigureZoom={playZoom}
            />
          </article>
        </main>
      </div>

      {/* Desktop Vernier ruler (>= 1024px) + mobile/tablet 2px top scroll progress bar (< 1024px) */}
      {!embedded ? (
        <VernierScrollbar
          sections={sections}
          scrollContainer={scrollContainer}
          onSelectSection={() => playClick()}
          onHoverTick={(major) => playTick({ major })}
        />
      ) : null}

      {/* Top-anchored Command palette (⌘K) */}
      {!embedded ? (
        <CommandDialog
          open={cmdOpen}
          onOpenChange={(open) => setCommandPaletteOpen(open)}
          title="Document command palette"
          description="Jump to a section or toggle reader settings"
          className="w-[min(540px,calc(100vw-24px))]"
        >
          <Command loop>
            <CommandInput
              placeholder="Jump to section or toggle reader setting…"
              trailing={<Kbd>ESC</Kbd>}
            />
            <CommandList>
              <CommandEmpty>No matching sections or commands</CommandEmpty>

              <CommandGroup heading="Reader settings">
                <CommandItem
                  value="Toggle Light Dark theme color mode"
                  onSelect={() => {
                    handleChangeTheme(
                      resolvedTheme === 'dark' ? 'light' : 'dark',
                    )
                    setCommandPaletteOpen(false, false)
                  }}
                >
                  <span>
                    Switch to {resolvedTheme === 'dark' ? 'Light' : 'Dark'}{' '}
                    theme
                  </span>
                  <CommandShortcut>Theme</CommandShortcut>
                </CommandItem>
                <CommandItem
                  value="Use System automatic OS theme color mode"
                  onSelect={() => {
                    handleChangeTheme('system')
                    setCommandPaletteOpen(false, false)
                  }}
                >
                  <span>Use System theme</span>
                  <CommandShortcut>
                    {theme === 'system' ? 'Active' : 'Theme'}
                  </CommandShortcut>
                </CommandItem>
                <CommandItem
                  value="Switch Normal Wide sheet width reading layout"
                  onSelect={() => {
                    handleChangeWidth(
                      sheetWidth === 'wide' ? 'normal' : 'wide',
                    )
                    setCommandPaletteOpen(false, false)
                  }}
                >
                  <span>
                    Switch to {sheetWidth === 'wide' ? 'Normal (794px sheet)' : 'Wide (full width)'} width
                  </span>
                  <CommandShortcut>Width</CommandShortcut>
                </CommandItem>
                <CommandItem
                  value="Increase larger bigger font size A+"
                  onSelect={() => {
                    handleSetSizeDelta(sizeDelta + 1)
                    setCommandPaletteOpen(false, false)
                  }}
                >
                  <span>Increase font size</span>
                  <CommandShortcut>A+</CommandShortcut>
                </CommandItem>
                <CommandItem
                  value="Decrease smaller font size A-"
                  onSelect={() => {
                    handleSetSizeDelta(sizeDelta - 1)
                    setCommandPaletteOpen(false, false)
                  }}
                >
                  <span>Decrease font size</span>
                  <CommandShortcut>A−</CommandShortcut>
                </CommandItem>
                <CommandItem
                  value="Reset default font size 100%"
                  onSelect={() => {
                    handleSetSizeDelta(0)
                    setCommandPaletteOpen(false, false)
                  }}
                >
                  <span>Reset font size (100%)</span>
                  <CommandShortcut>{sizePercent}%</CommandShortcut>
                </CommandItem>
                <CommandItem
                  value="Toggle interface sounds audio"
                  onSelect={() => {
                    handleChangeSounds(soundsEnabled ? 'off' : 'on')
                    setCommandPaletteOpen(false, false)
                  }}
                >
                  <span>
                    {soundsEnabled
                      ? 'Mute reader sounds'
                      : 'Enable reader sounds'}
                  </span>
                  <CommandShortcut>Sounds</CommandShortcut>
                </CommandItem>
                <CommandItem
                  value="Copy markdown source .md"
                  onSelect={() => {
                    void handleCopyMarkdown()
                    setCommandPaletteOpen(false, false)
                  }}
                >
                  <span>Copy Markdown source</span>
                  <CommandShortcut>
                    <Kbd>C</Kbd>
                  </CommandShortcut>
                </CommandItem>
                <CommandItem
                  value="Download markdown file .md"
                  onSelect={() => {
                    handleDownloadMarkdown()
                    setCommandPaletteOpen(false, false)
                  }}
                >
                  <span>Download .md file</span>
                  <CommandShortcut>
                    <Kbd>D</Kbd>
                  </CommandShortcut>
                </CommandItem>
              </CommandGroup>

              {sections.length > 0 ? (
                <>
                  <CommandSeparator />
                  <CommandGroup heading="Sections">
                    {sections.map((section, idx) => (
                      <CommandItem
                        key={section.id}
                        value={`${section.label} ${section.id}`}
                        onSelect={() => jumpToSection(section.id)}
                      >
                        <span className="truncate">
                          {String(idx + 1).padStart(2, '0')} · {section.label}
                        </span>
                        <CommandShortcut>Section</CommandShortcut>
                      </CommandItem>
                    ))}
                  </CommandGroup>
                </>
              ) : null}
            </CommandList>
          </Command>
        </CommandDialog>
      ) : null}
    </div>
  )
}

/**
 * Floating top-right 0px exit HUD shown when HTML artifacts collapse chrome
 * into `Full screen [F]` presentation mode.
 */
function ArtifactExitHud({ onExit }: { onExit: () => void }) {
  return (
    <div
      data-slot="artifact-exit-hud"
      className="fixed top-4 right-4 z-[65] flex items-center"
    >
      <Button
        size="md"
        onClick={onExit}
        className="border-[var(--border-strong)] bg-[var(--card)]/95 pr-[6px] pl-[11px] shadow-[var(--popover-shadow)] backdrop-blur-md"
      >
        <PixelExitFullscreenIcon size={14} />
        <span>Exit full screen</span>
        <Kbd>ESC</Kbd>
      </Button>
    </div>
  )
}

function HtmlArtifactView({
  doc,
  embedded,
  rawBasePath,
}: {
  doc: DocRecord
  embedded: boolean
  rawBasePath: string
}) {
  const [viewMode, setViewMode] = useState<ArtifactViewMode>('default')
  const [iframeLoadCount, setIframeLoadCount] = useState(0)
  const [soundsEnabled] = useDocSoundsPref()
  const { playClick } = useDocSounds(soundsEnabled)
  const iframeRef = useRef<HTMLIFrameElement | null>(null)
  const src = getRawEntryUrl(doc, rawBasePath)

  const handleShortcut = useCallback(
    (event: KeyboardEvent) => {
      if (isTypingTarget(event.target)) return
      if (event.metaKey || event.ctrlKey || event.altKey) return

      if (event.key === 'Escape') {
        if (viewMode === 'default') return
        event.preventDefault()
        setViewMode('default')
        return
      }

      if (event.key.toLowerCase() === 'f') {
        event.preventDefault()
        setViewMode((prev) =>
          prev === 'fullscreen' ? 'default' : 'fullscreen',
        )
      }
    },
    [viewMode],
  )

  useArtifactShortcutBridge({
    enabled: !embedded,
    iframeRef,
    iframeLoadCount,
    onKeyDown: handleShortcut,
  })

  const isCollapsedChrome = !embedded && viewMode === 'fullscreen'

  return (
    <div
      className={cn(
        'flex flex-col bg-[var(--background)] text-[var(--foreground)]',
        isCollapsedChrome
          ? 'fixed inset-0 z-50 h-screen w-screen'
          : embedded
            ? 'h-full w-full'
            : 'h-screen w-screen',
      )}
    >
      {!embedded && !isCollapsedChrome ? (
        <header className="flex min-h-[52px] shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[color-mix(in_srgb,var(--background)_90%,transparent)] px-4 py-2 backdrop-blur-[10px] sm:px-5">
          <div className="flex min-w-0 items-center gap-2">
            <BrandStarLink />
            <h1 className="truncate font-sans text-[13.5px] font-semibold tracking-[-0.01em] text-[var(--heading)]">
              {doc.title}
            </h1>
            <TypeBadge type={doc.type} assetFormat={doc.assetFormat} />
          </div>

          <div className="flex items-center gap-1.5">
            <SegmentedControl
              ariaLabel="Presentation mode"
              value={viewMode}
              onChange={(next) => {
                if (next === viewMode) return
                setViewMode(next)
                playClick()
              }}
              options={[
                { value: 'default', label: 'Default' },
                { value: 'fullscreen', label: 'Full screen', kbd: 'F' },
              ]}
            />
            <a
              href={src}
              target="_blank"
              rel="noreferrer"
              aria-label="Open raw HTML"
              title="Open raw"
              className={cn(
                buttonVariants({ variant: 'ghost', size: 'sm' }),
                'h-8 w-8 px-0 lg:h-[30px] lg:w-auto lg:px-2.5',
              )}
            >
              <PixelExternalIcon size={14} />
              <span className="hidden lg:inline">Raw</span>
            </a>
          </div>
        </header>
      ) : null}

      {isCollapsedChrome ? (
        <ArtifactExitHud onExit={() => setViewMode('default')} />
      ) : null}

      <div className="relative min-h-0 flex-1 bg-white">
        <div className="h-full w-full overflow-hidden bg-white">
          <iframe
            ref={iframeRef}
            src={src}
            title={doc.title}
            sandbox={IFRAME_SANDBOX}
            allow="clipboard-write"
            onLoad={() => setIframeLoadCount((c) => c + 1)}
            className="block h-full w-full border-0"
          />
        </div>
      </div>
    </div>
  )
}

function AssetDocView({
  doc,
  embedded,
  rawBasePath,
}: {
  doc: DocRecord
  embedded: boolean
  rawBasePath: string
}) {
  const sourceFiles = doc.sourceFiles ?? []
  const hasSource = sourceFiles.length > 0
  const hasNotes = Boolean(doc.content.trim())
  const [activeTab, setActiveTab] = useState<'preview' | 'source' | 'notes'>(
    'preview',
  )
  const [viewMode, setViewMode] = useState<ArtifactViewMode>('default')
  const [selectedFileIndex, setSelectedFileIndex] = useState(0)
  const [iframeLoadCount, setIframeLoadCount] = useState(0)
  const [soundsEnabled] = useDocSoundsPref()
  const iframeRef = useRef<HTMLIFrameElement | null>(null)
  const { playClick, playZoom } = useDocSounds(soundsEnabled)

  const activeFile = sourceFiles[selectedFileIndex] ?? sourceFiles[0]
  const iframeSrc = getRawEntryUrl(doc, rawBasePath)

  const handleShortcut = useCallback(
    (event: KeyboardEvent) => {
      if (isTypingTarget(event.target)) return
      if (event.metaKey || event.ctrlKey || event.altKey) return

      if (event.key === 'Escape') {
        if (viewMode === 'default') return
        event.preventDefault()
        setViewMode('default')
        return
      }

      if (event.key.toLowerCase() === 'f' && activeTab === 'preview') {
        event.preventDefault()
        setViewMode((prev) =>
          prev === 'fullscreen' ? 'default' : 'fullscreen',
        )
      }
    },
    [viewMode, activeTab],
  )

  useArtifactShortcutBridge({
    enabled: !embedded,
    iframeRef,
    iframeLoadCount,
    onKeyDown: handleShortcut,
  })

  const tabOptions = useMemo(() => {
    const opts: Array<{ value: 'preview' | 'source' | 'notes'; label: string }> =
      [{ value: 'preview', label: 'Preview' }]
    if (hasSource) opts.push({ value: 'source', label: 'Source' })
    if (hasNotes) opts.push({ value: 'notes', label: 'Notes' })
    return opts
  }, [hasSource, hasNotes])

  const isCollapsedChrome =
    !embedded && activeTab === 'preview' && viewMode === 'fullscreen'

  return (
    <div
      className={cn(
        'flex flex-col bg-[var(--background)] text-[var(--foreground)]',
        isCollapsedChrome
          ? 'fixed inset-0 z-50 h-screen w-screen'
          : embedded
            ? 'h-full w-full'
            : 'h-screen w-screen',
      )}
    >
      {!isCollapsedChrome ? (
        <header className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[var(--border)] bg-[color-mix(in_srgb,var(--background)_90%,transparent)] px-4 py-2.5 backdrop-blur-[10px] sm:px-5">
          <div className="flex min-w-0 items-center gap-2">
            {!embedded ? <BrandStarLink /> : null}

            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="truncate font-sans text-[13.5px] font-semibold tracking-[-0.01em] text-[var(--heading)]">
                  {doc.title}
                </h1>
                <TypeBadge type={doc.type} assetFormat={doc.assetFormat} />
              </div>
              {doc.description ? (
                <p className="truncate text-xs text-[var(--muted-foreground)]">
                  {doc.description}
                </p>
              ) : null}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <SegmentedControl
              ariaLabel="Asset view"
              value={activeTab}
              onChange={(next) => {
                if (next === activeTab) return
                setActiveTab(next)
                if (next !== 'preview') setViewMode('default')
                playClick()
              }}
              options={tabOptions}
            />

            {!embedded && activeTab === 'preview' ? (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setViewMode('fullscreen')}
                aria-label="Full screen preview"
                title="Full screen (F)"
                className="h-8 w-8 px-0 lg:h-[30px] lg:w-auto lg:pr-[6px] lg:pl-[11px]"
              >
                <PixelFullscreenIcon size={14} />
                <span className="hidden lg:inline">Full screen</span>
                <Kbd className="hidden lg:inline-flex">F</Kbd>
              </Button>
            ) : null}
          </div>
        </header>
      ) : null}

      {isCollapsedChrome ? (
        <ArtifactExitHud onExit={() => setViewMode('default')} />
      ) : null}

      <div className="relative min-h-0 flex-1">
        <div
          className={cn(
            'h-full w-full',
            activeTab === 'preview' ? 'block' : 'hidden',
          )}
        >
          <div className="h-full w-full overflow-hidden bg-white">
            <iframe
              ref={iframeRef}
              src={iframeSrc}
              title={doc.title}
              sandbox={IFRAME_SANDBOX}
              allow="clipboard-write"
              onLoad={() => setIframeLoadCount((c) => c + 1)}
              className="block h-full w-full border-0"
            />
          </div>
        </div>

        {activeTab === 'source' && activeFile ? (
          <div className="flex h-full flex-col overflow-auto bg-[var(--background)] p-4 sm:p-6">
            <div className="mx-auto w-full max-w-[960px]">
              {sourceFiles.length > 1 ? (
                <div className="mb-3 flex flex-wrap items-center gap-1.5">
                  {sourceFiles.map((file, idx) => (
                    <Button
                      key={file.filename}
                      size="sm"
                      variant={idx === selectedFileIndex ? 'accent' : 'default'}
                      onClick={() => setSelectedFileIndex(idx)}
                    >
                      {file.filename}
                    </Button>
                  ))}
                </div>
              ) : null}

              <CodeCard
                rawCode={activeFile.content}
                filename={activeFile.filename}
                language={activeFile.language}
                onCopy={playClick}
                className="my-0"
              />
            </div>
          </div>
        ) : null}

        {activeTab === 'notes' && hasNotes ? (
          <div className="h-full overflow-auto bg-[var(--background)] px-0 pt-0 pb-16 sm:p-8">
            <div className="mx-auto w-full max-w-[794px] bg-[var(--card)] px-5 py-7 sm:rounded-none sm:border sm:border-[var(--border)] sm:px-[60px] sm:py-[76px] sm:shadow-[var(--sheet-shadow)] md:px-[84px]">
              <MarkdownRenderer
                content={doc.content}
                onCodeCopy={playClick}
                onFigureZoom={playZoom}
              />
            </div>
          </div>
        ) : null}
      </div>
    </div>
  )
}

function ImageAssetView({
  doc,
  embedded,
  rawBasePath,
}: {
  doc: DocRecord
  embedded: boolean
  rawBasePath: string
}) {
  const [checkerTone, setCheckerTone] = useState<'light' | 'dark'>('light')
  const [dimensions, setDimensions] = useState('')
  const [copied, setCopied] = useState(false)
  const [soundsEnabled] = useDocSoundsPref()
  const { playClick } = useDocSounds(soundsEnabled)
  const src = getRawEntryUrl(doc, rawBasePath)

  async function copySvg() {
    if (doc.assetFormat !== 'svg') return
    unlockAudioEngine()
    playClick()
    try {
      const response = await fetch(src, { credentials: 'same-origin' })
      if (!response.ok) throw new Error('Unable to fetch SVG')
      await navigator.clipboard.writeText(await response.text())
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      setCopied(false)
    }
  }

  return (
    <div
      className={cn(
        'flex flex-col bg-[var(--background)] text-[var(--foreground)]',
        embedded ? 'h-full' : 'h-screen',
      )}
    >
      <header className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[var(--border)] bg-[color-mix(in_srgb,var(--background)_90%,transparent)] px-4 py-2.5 backdrop-blur-[10px] sm:px-5">
        <div className="flex min-w-0 items-center gap-2">
          {!embedded ? <BrandStarLink /> : null}
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="truncate font-sans text-[13.5px] font-semibold tracking-[-0.01em] text-[var(--heading)]">
                {doc.title}
              </h1>
              <TypeBadge type={doc.type} assetFormat={doc.assetFormat} />
            </div>
            <p className="font-[family-name:var(--font-ui)] text-[11px] uppercase tracking-[0.04em] text-[var(--faint)]">
              {getAssetFormatLabel(doc.assetFormat)}
              {dimensions ? ` · ${dimensions}` : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <SegmentedControl
            ariaLabel="Checkerboard background"
            value={checkerTone}
            onChange={(next) => {
              if (next === checkerTone) return
              setCheckerTone(next)
              playClick()
            }}
            options={[
              { value: 'light', label: 'Light' },
              { value: 'dark', label: 'Dark' },
            ]}
          />
          {doc.assetFormat === 'svg' ? (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => void copySvg()}
              aria-label={copied ? 'Copied SVG' : 'Copy SVG'}
              title={copied ? 'Copied SVG' : 'Copy SVG'}
              className="h-8 w-8 px-0 lg:h-[30px] lg:w-auto lg:px-2.5"
            >
              {copied ? (
                <PixelCheckIcon size={14} className="text-[var(--status-live)]" />
              ) : (
                <PixelCopyIcon size={14} />
              )}
              <TextMorph className="hidden lg:inline-flex">
                {copied ? 'Copied SVG' : 'Copy SVG'}
              </TextMorph>
            </Button>
          ) : null}
          <a
            href={src}
            download={`${doc.slug.split('/').pop()}.${doc.assetFormat}`}
            onClick={() => playClick()}
            aria-label="Download asset"
            title="Download"
            className={cn(
              buttonVariants({ variant: 'ghost', size: 'sm' }),
              'h-8 w-8 px-0 lg:h-[30px] lg:w-auto lg:px-2.5',
            )}
          >
            <PixelDownloadIcon size={14} />
            <span className="hidden lg:inline">Download</span>
          </a>
        </div>
      </header>

      <div
        className={cn(
          'flex min-h-0 flex-1 items-center justify-center overflow-auto p-8',
          checkerTone === 'dark'
            ? 'bg-[#161618] bg-[linear-gradient(45deg,#1e1e21_25%,transparent_25%),linear-gradient(-45deg,#1e1e21_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#1e1e21_75%),linear-gradient(-45deg,transparent_75%,#1e1e21_75%)] bg-[length:24px_24px] bg-[position:0_0,0_12px,12px_-12px,-12px_0]'
            : 'bg-[#fafafa] bg-[linear-gradient(45deg,#f0f0f2_25%,transparent_25%),linear-gradient(-45deg,#f0f0f2_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#f0f0f2_75%),linear-gradient(-45deg,transparent_75%,#f0f0f2_75%)] bg-[length:24px_24px] bg-[position:0_0,0_12px,12px_-12px,-12px_0]',
        )}
      >
        <img
          src={src}
          alt={doc.description || doc.title}
          onLoad={(event) => {
            const image = event.currentTarget
            setDimensions(`${image.naturalWidth} × ${image.naturalHeight}px`)
          }}
          className="max-h-full max-w-full object-contain shadow-[var(--popover-shadow)]"
        />
      </div>
    </div>
  )
}

function CodeAssetView({
  doc,
  embedded,
}: {
  doc: DocRecord
  embedded: boolean
}) {
  const source = doc.sourceFiles?.[0]
  const content = source?.content ?? doc.content
  const [soundsEnabled] = useDocSoundsPref()
  const { playClick } = useDocSounds(soundsEnabled)

  return (
    <div
      className={cn(
        'flex flex-col bg-[var(--background)] text-[var(--foreground)]',
        embedded ? 'h-full' : 'min-h-screen',
      )}
    >
      <header className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[var(--border)] bg-[color-mix(in_srgb,var(--background)_90%,transparent)] px-4 py-2.5 backdrop-blur-[10px] sm:px-5">
        <div className="flex min-w-0 items-center gap-2">
          {!embedded ? <BrandStarLink /> : null}
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="truncate font-sans text-[13.5px] font-semibold tracking-[-0.01em] text-[var(--heading)]">
                {doc.title}
              </h1>
              <TypeBadge type={doc.type} assetFormat={doc.assetFormat} />
            </div>
            <p className="truncate font-[family-name:var(--font-ui)] text-[11px] uppercase tracking-[0.04em] text-[var(--faint)]">
              {source?.filename ?? doc.slug}
            </p>
          </div>
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-auto p-4 sm:p-6">
        <div className="mx-auto max-w-[960px]">
          <CodeCard
            rawCode={content}
            filename={source?.filename ?? doc.slug.split('/').pop()}
            language={source?.language ?? doc.assetFormat}
            onCopy={playClick}
            className="my-0"
          />
        </div>
      </div>
    </div>
  )
}
