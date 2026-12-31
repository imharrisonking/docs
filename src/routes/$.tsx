import { createFileRoute, notFound } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
import { AccessGateCard } from '~/components/AccessGateCard'
import { DocPreview } from '~/components/DocPreview'
import { BlockCursor } from '~/components/ui/block-cursor'
import {
  BrandStarLink,
  ThemeSwitch,
} from '~/components/ui/portfolio-primitives'
import { ViewTracker } from '~/components/ViewTracker'
import { useDocSounds, useDocSoundsPref } from '~/lib/doc-sounds'
import { isValidSlug } from '~/lib/docs'
import { getDocBySlugServer } from '~/lib/docs.server'
import { useTheme } from '~/lib/theme'

const fetchDoc = createServerFn({ method: 'GET' })
  .validator((slug: string) => {
    const cleaned =
      typeof slug === 'string' ? slug.replace(/^\/+|\/+$/g, '') : ''
    if (!isValidSlug(cleaned)) {
      throw notFound()
    }
    return cleaned
  })
  .handler(async ({ data: slug }) => {
    const result = await getDocBySlugServer(slug)
    if (!result) {
      throw notFound()
    }
    return result
  })

export const Route = createFileRoute('/$')({
  loader: ({ params }) => fetchDoc({ data: params._splat ?? '' }),
  head: ({ loaderData }) => {
    const meta = loaderData?.kind === 'ok' ? loaderData.doc : loaderData?.meta
    return {
      meta: [
        {
          title: meta
            ? `${meta.title} | Harrison King`
            : 'Document | Harrison King',
        },
        ...(meta?.description
          ? [{ name: 'description', content: meta.description }]
          : []),
      ],
    }
  },
  component: DocPage,
})

function DocPage() {
  const result = Route.useLoaderData()
  const { theme, setTheme } = useTheme()
  const [soundsEnabled] = useDocSoundsPref()
  const { playClick } = useDocSounds(soundsEnabled)

  if (result.kind === 'gated') {
    const variant = result.meta.status === 'email' ? 'email' : 'passcode'
    return (
      <div className="flex min-h-screen flex-col bg-[var(--background)] text-[var(--foreground)]">
        <BlockCursor />

        <header className="flex h-[54px] items-center justify-between border-b border-[var(--border)] bg-[color-mix(in_srgb,var(--background)_88%,transparent)] px-4 backdrop-blur-[12px] sm:px-6">
          <BrandStarLink />

          <ThemeSwitch
            value={theme}
            onChange={(next) => {
              if (next === theme) return
              setTheme(next)
              playClick()
            }}
            size="sm"
          />
        </header>

        <main className="flex flex-1 items-center justify-center px-5 py-12">
          <AccessGateCard
            variant={variant}
            title={result.meta.title}
            description={result.meta.description}
          />
        </main>
      </div>
    )
  }

  return (
    <>
      <BlockCursor />
      <ViewTracker slug={result.doc.slug} />
      <DocPreview doc={result.doc} />
    </>
  )
}
