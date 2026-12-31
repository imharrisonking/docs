import { createFileRoute } from '@tanstack/react-router'
import { getOwnerRawAssetServer } from '~/lib/docs.server'
import { createRawResponse } from '~/lib/r2-docs'
import { studioAuthMiddleware } from '~/lib/studio-middleware'

export const Route = createFileRoute('/api/studio/raw/$')({
  server: {
    middleware: [studioAuthMiddleware],
    handlers: {
      GET: async ({ params, request }) => {
        const splat = params._splat ?? ''
        const result = await getOwnerRawAssetServer(
          splat,
          request.headers.get('range'),
        )
        return createRawResponse(result)
      },
    },
  },
})
