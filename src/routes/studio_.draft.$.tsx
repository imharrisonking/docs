import { createFileRoute, notFound } from '@tanstack/react-router'
import { createServerFn } from '@tanstack/react-start'
import { DocPreview } from '~/components/DocPreview'
import { isValidSlug } from '~/lib/docs'
import { getOwnerDocBySlugServer } from '~/lib/docs.server'
import { studioAuthMiddleware } from '~/lib/studio-middleware'

const fetchStudioDraft = createServerFn({ method: 'GET' })
  .middleware([studioAuthMiddleware])
  .validator((slug: string) => {
    const cleaned =
      typeof slug === 'string' ? slug.replace(/^\/+|\/+$/g, '') : ''
    if (!isValidSlug(cleaned)) {
      throw notFound()
    }
    return cleaned
  })
  .handler(async ({ data: slug }) => {
    const doc = await getOwnerDocBySlugServer(slug)
    if (!doc) {
      throw notFound()
    }
    return doc
  })

export const Route = createFileRoute('/studio_/draft/$')({
  server: {
    middleware: [studioAuthMiddleware],
  },
  loader: ({ params }) => fetchStudioDraft({ data: params._splat ?? '' }),
  head: ({ loaderData }) => ({
    meta: [
      {
        title: loaderData
          ? `${loaderData.title} · Draft | Studio | Harrison King`
          : 'Draft Preview | Studio | Harrison King',
      },
      { name: 'robots', content: 'noindex, nofollow' },
    ],
  }),
  component: StudioDraftPreviewPage,
})

function StudioDraftPreviewPage() {
  const doc = Route.useLoaderData()
  return <DocPreview doc={doc} rawBasePath="/api/studio/raw" />
}
