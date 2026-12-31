import { Link, createFileRoute } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
import { useCallback, useEffect } from 'react'
import { PortalDocCard } from '~/components/PortalDocCard'
import { RasterWordmark } from '~/components/RasterWordmark'
import { BlockCursor } from '~/components/ui/block-cursor'
import { Button } from '~/components/ui/button'
import { PixelBrandLogo, PixelLogoutIcon } from '~/components/ui/pixel-icons'
import {
  Kbd,
  MAIN_SITE_URL,
  ThemeSwitch,
} from '~/components/ui/portfolio-primitives'
import { useDocSounds, useDocSoundsPref } from '~/lib/doc-sounds'
import { listDocsServer } from '~/lib/docs.server'
import { optionalViewerMiddleware } from '~/lib/studio-middleware'
import { useTheme, type ThemeMode } from '~/lib/theme'

const EMAIL_HREF = 'mailto:hi@harrisonk.ing'
const GITHUB_HREF = 'https://github.com/imharrisonking'
const SOURCE_CODE_HREF = 'https://github.com/imharrisonking/docs'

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

function DocsPortalPage() {
  const { docs, viewer } = Route.useLoaderData()
  const { theme, resolvedTheme, setTheme, cycleTheme } = useTheme()
  const [soundsEnabled] = useDocSoundsPref()

  const { playClick, playBookFlip } = useDocSounds(soundsEnabled)

  const canLogout = viewer?.mode === 'cloudflare-access'
  const isDark = resolvedTheme === 'dark'

  const handleSelectTheme = useCallback(
    (next: ThemeMode) => {
      if (next === theme) return
      setTheme(next)
      playClick()
    },
    [theme, setTheme, playClick],
  )

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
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
  }, [cycleTheme, canLogout, playClick])

  return (
    <div className="min-h-screen bg-[var(--portal-bg)] text-[var(--heading)] transition-[background-color,color] duration-160">
      <BlockCursor />

      <div className="mx-auto max-w-[1120px] px-5 pt-10 pb-12 text-[13.5px] leading-[1.55] sm:px-8 sm:pt-14 lg:px-12 lg:pt-[68px] lg:pb-16">
        {/* 12-column Swiss masthead */}
        <header className="grid grid-cols-1 items-end gap-x-6 gap-y-4 pb-7 lg:grid-cols-12">
          <h1 className="m-0 -mb-[0.08em] -ml-[0.04em] font-sans text-[44px] font-bold leading-none tracking-[-0.05em] whitespace-nowrap text-[var(--heading)] sm:text-[54px] lg:col-span-6 lg:text-[62px]">
            <RasterWordmark text="Documents" dark={isDark} />
          </h1>

          <nav
            aria-label="Portal navigation"
            className="lg:col-span-6"
          >
            <ul className="m-0 flex list-none flex-wrap items-center justify-start gap-x-5 gap-y-2 p-0 lg:justify-end">
              <li>
                <a
                  href={MAIN_SITE_URL}
                  className="inline-flex items-center gap-1.5 text-[var(--heading)] underline decoration-1 underline-offset-[3px] transition-colors duration-120 hover:text-[var(--primary)] focus-visible:outline-[1.5px] focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]"
                >
                  <PixelBrandLogo size={14} className="text-[var(--primary)]" />
                  <span>harrisonk.ing</span>
                </a>
              </li>

              {viewer ? (
                <li>
                  <Link
                    to="/studio"
                    className="inline-flex items-center text-[var(--heading)] underline decoration-1 underline-offset-[3px] transition-colors duration-120 hover:text-[var(--primary)] focus-visible:outline-[1.5px] focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]"
                  >
                    Studio
                  </Link>
                </li>
              ) : null}

              <li>
                <a
                  href={EMAIL_HREF}
                  className="inline-flex items-center text-[var(--heading)] underline decoration-1 underline-offset-[3px] transition-colors duration-120 hover:text-[var(--primary)] focus-visible:outline-[1.5px] focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]"
                >
                  Email
                </a>
              </li>

              <li>
                <a
                  href={GITHUB_HREF}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center text-[var(--heading)] underline decoration-1 underline-offset-[3px] transition-colors duration-120 hover:text-[var(--primary)] focus-visible:outline-[1.5px] focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]"
                >
                  GitHub
                </a>
              </li>

              {canLogout ? (
                <li>
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => {
                      window.location.href = '/cdn-cgi/access/logout'
                    }}
                    aria-label="Log out"
                    title="Log out (Q)"
                    className="h-7 px-2 sm:pr-1.5 sm:pl-2.5"
                  >
                    <PixelLogoutIcon size={13} className="sm:hidden" />
                    <span className="hidden sm:inline">Log out</span>
                    <Kbd variant="danger" className="hidden sm:inline-flex">
                      Q
                    </Kbd>
                  </Button>
                </li>
              ) : null}
            </ul>
          </nav>
        </header>

        {/* Single-line Swiss intro */}
        <section className="grid grid-cols-1 gap-x-6 pb-8 lg:grid-cols-12">
          <p className="m-0 leading-[1.68] text-[var(--muted-foreground)] lg:col-span-9">
            Articles, presentations, and designs shared with you.
          </p>
        </section>

        {/* 2-column 16:9 1px 8×8 Bayer live-preview document cards */}
        <main>
          {docs.length === 0 ? (
            <div className="border border-[var(--border)] bg-[var(--surface)] px-6 py-12">
              <p className="m-0 font-serif text-[22px] leading-[1.2] tracking-[-0.015em] text-[var(--heading)]">
                No documents shared yet.
              </p>
              <p className="mt-1.5 mb-0 font-sans text-[13px] leading-[1.5] text-[var(--muted-foreground)]">
                Documents published as public will appear here.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-x-6 gap-y-8 md:grid-cols-2">
              {docs.map((doc) => (
                <PortalDocCard
                  key={doc.slug}
                  doc={doc}
                  dark={isDark}
                  onOpen={playBookFlip}
                />
              ))}
            </div>
          )}
        </main>

        {/* 3-column Swiss footer */}
        <footer className="mt-14 grid grid-cols-1 items-start gap-6 border-t border-[var(--border)] pt-6 sm:grid-cols-12">
          <div className="sm:col-span-5">
            <h3 className="m-0 mb-2 font-sans text-[13px] font-semibold leading-[1.3] text-[var(--heading)]">
              Access
            </h3>
            <ul className="m-0 grid list-none gap-1 p-0 text-[13px] leading-[1.55] text-[var(--muted-foreground)]">
              <li>
                {viewer?.email ? (
                  <>
                    Signed in as{' '}
                    <span className="font-[family-name:var(--font-ui)] text-[11px] text-[var(--primary)]">
                      {viewer.email}
                    </span>
                  </>
                ) : (
                  'Public articles, decks, and assets.'
                )}
              </li>
              <li>
                Press <Kbd>T</Kbd> to cycle theme
                {canLogout ? (
                  <>
                    {' '}
                    · <Kbd>Q</Kbd> to log out
                  </>
                ) : null}
              </li>
            </ul>
          </div>

          <div className="sm:col-span-4">
            <h3 className="m-0 mb-2 font-sans text-[13px] font-semibold leading-[1.3] text-[var(--heading)]">
              Links
            </h3>
            <ul className="m-0 grid list-none gap-1 p-0 text-[13px] leading-[1.55]">
              <li>
                <a
                  href={MAIN_SITE_URL}
                  className="text-[var(--heading)] underline decoration-1 underline-offset-[3px] transition-colors hover:text-[var(--primary)]"
                >
                  harrisonk.ing
                </a>
              </li>
              <li>
                <a
                  href={GITHUB_HREF}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[var(--heading)] underline decoration-1 underline-offset-[3px] transition-colors hover:text-[var(--primary)]"
                >
                  GitHub
                </a>
              </li>
              <li>
                <a
                  href={SOURCE_CODE_HREF}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[var(--heading)] underline decoration-1 underline-offset-[3px] transition-colors hover:text-[var(--primary)]"
                >
                  Source code
                </a>
              </li>
              <li>
                <a
                  href={EMAIL_HREF}
                  className="text-[var(--heading)] underline decoration-1 underline-offset-[3px] transition-colors hover:text-[var(--primary)]"
                >
                  Email
                </a>
              </li>
            </ul>
          </div>

          <div className="sm:col-span-3 sm:justify-self-end sm:text-right">
            <h3 className="m-0 mb-2 font-sans text-[13px] font-semibold leading-[1.3] text-[var(--heading)]">
              More
            </h3>
            <div className="flex sm:justify-end">
              <ThemeSwitch value={theme} onChange={handleSelectTheme} />
            </div>
            <p className="mt-2.5 mb-0 whitespace-nowrap font-sans text-[12.5px] leading-[1.5] text-[var(--faint)]">
              © 2026 Harrison King
            </p>
          </div>
        </footer>
      </div>
    </div>
  )
}
