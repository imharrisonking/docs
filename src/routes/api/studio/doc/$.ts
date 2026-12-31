import { createFileRoute } from '@tanstack/react-router'
import { isValidSlug } from '~/lib/docs'
import { getOwnerDocBySlugServer } from '~/lib/docs.server'
import { studioAuthMiddleware } from '~/lib/studio-middleware'

export const Route = createFileRoute('/api/studio/doc/$')({
  server: {
    middleware: [studioAuthMiddleware],
    handlers: {
      GET: async ({ params }) => {
        const slug = (params._splat ?? '').replace(/^\/+|\/+$/g, '')
        if (!isValidSlug(slug)) {
          return new Response(JSON.stringify({ error: 'Invalid slug' }), {
            status: 400,
            headers: {
              'Content-Type': 'application/json; charset=utf-8',
              'Cache-Control': 'private, no-store',
              'X-Robots-Tag': 'noindex, nofollow',
            },
          })
        }

        const doc = await getOwnerDocBySlugServer(slug)
        if (!doc) {
          return new Response(JSON.stringify({ error: 'Document not found' }), {
            status: 404,
            headers: {
              'Content-Type': 'application/json; charset=utf-8',
              'Cache-Control': 'private, no-store',
              'X-Robots-Tag': 'noindex, nofollow',
            },
          })
        }

        return new Response(JSON.stringify({ doc }), {
          status: 200,
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'private, no-store',
            'X-Robots-Tag': 'noindex, nofollow',
            'X-Content-Type-Options': 'nosniff',
          },
        })
      },
    },
  },
})
