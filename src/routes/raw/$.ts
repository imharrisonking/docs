import { createFileRoute } from '@tanstack/react-router'
import { getRawAssetServer } from '~/lib/docs.server'
import { createRawResponse } from '~/lib/r2-docs'

export const Route = createFileRoute('/raw/$')({
  server: {
    handlers: {
      GET: async ({ params, request }) => {
        const splat = params._splat ?? ''
        const result = await getRawAssetServer(splat, request.headers.get('range'))
        return createRawResponse(result)
      },
    },
  },
})
