/// <reference types="vite/client" />
import { HeadContent, Scripts, createRootRoute } from '@tanstack/react-router'
import * as React from 'react'
import { DefaultCatchBoundary } from '~/components/DefaultCatchBoundary'
import { NotFound } from '~/components/NotFound'
import { THEME_INIT_SCRIPT, ThemeProvider } from '~/lib/theme'
import appCss from '~/styles/app.css?url'

const GOOGLE_FONTS_HREF =
  'https://fonts.googleapis.com/css2?family=Commissioner:slnt,wght,FLAR,VOLM@-12..0,400..700,0..100,0..100&family=EB+Garamond:ital,wght@0,400..600;1,400..600&family=Geist:wght@400..700&display=swap'

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { title: 'Harrison King | Docs' },
      { name: 'robots', content: 'noindex, nofollow' },
    ],
    links: [
      { rel: 'preconnect', href: 'https://fonts.googleapis.com' },
      {
        rel: 'preconnect',
        href: 'https://fonts.gstatic.com',
        crossOrigin: 'anonymous',
      },
      { rel: 'stylesheet', href: GOOGLE_FONTS_HREF },
      { rel: 'stylesheet', href: appCss },
      {
        rel: 'icon',
        type: 'image/ico',
        media: '(prefers-color-scheme: light)',
        href: '/icon-light.ico',
      },
      {
        rel: 'icon',
        type: 'image/ico',
        media: '(prefers-color-scheme: dark)',
        href: '/icon-dark.ico',
      },
      {
        rel: 'icon',
        type: 'image/png',
        sizes: '150x150',
        media: '(prefers-color-scheme: light)',
        href: '/logo-light.png',
      },
      {
        rel: 'icon',
        type: 'image/png',
        sizes: '150x150',
        media: '(prefers-color-scheme: dark)',
        href: '/logo-dark.png',
      },
      {
        rel: 'apple-touch-icon',
        sizes: '150x150',
        href: '/logo-light.png',
      },
    ],
  }),
  errorComponent: DefaultCatchBoundary,
  notFoundComponent: () => <NotFound />,
  shellComponent: RootDocument,
})

function RootDocument({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script
          // Prevent flash of wrong light/dark theme before React hydrates.
          dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }}
        />
        <HeadContent />
      </head>
      <body className="min-h-screen bg-[var(--background)] text-[var(--foreground)] antialiased selection:bg-[var(--highlight)] selection:text-[var(--highlight-ink)]">
        <ThemeProvider>{children}</ThemeProvider>
        <Scripts />
      </body>
    </html>
  )
}
