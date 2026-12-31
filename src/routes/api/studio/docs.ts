import { createFileRoute } from '@tanstack/react-router'
import { listOwnerDocsServer } from '~/lib/docs.server'
import { studioAuthMiddleware } from '~/lib/studio-middleware'

export const Route = createFileRoute('/api/studio/docs')({
  server: {
    middleware: [studioAuthMiddleware],
    handlers: {
      GET: async ({ context }) => {
        const docs = await listOwnerDocsServer()
        return new Response(
          JSON.stringify({
            docs,
            identity: context.studioIdentity,
          }),
          {
            status: 200,
            headers: {
              'Content-Type': 'application/json; charset=utf-8',
              'Cache-Control': 'private, no-store',
              'X-Robots-Tag': 'noindex, nofollow',
              'X-Content-Type-Options': 'nosniff',
            },
          },
        )
      },
    },
  },
})
