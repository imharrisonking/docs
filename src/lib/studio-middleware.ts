import { createMiddleware } from '@tanstack/react-start'
import type { StudioAuthIdentity } from '~/lib/studio-auth'

export const studioAuthMiddleware = createMiddleware().server(
  async ({ next, request }) => {
    const [{ verifyStudioAuthServer }, { createUnauthorizedStudioResponse }] =
      await Promise.all([
        import('~/lib/studio-auth.server'),
        import('~/lib/studio-auth'),
      ])

    const auth = await verifyStudioAuthServer(request)
    if (!auth.ok) {
      throw createUnauthorizedStudioResponse(auth)
    }

    return next({
      context: {
        studioIdentity: auth.identity satisfies StudioAuthIdentity,
      },
    })
  },
)

/**
 * Non-blocking viewer identity middleware for public portal routes (e.g. `/`).
 * Resolves the signed Cloudflare Access identity if present (or local dev
 * identity), returning `null` for anonymous visitors without throwing.
 */
export const optionalViewerMiddleware = createMiddleware().server(
  async ({ next, request }) => {
    const { verifyStudioAuthServer } = await import('~/lib/studio-auth.server')
    const auth = await verifyStudioAuthServer(request)
    return next({
      context: {
        viewerIdentity: (auth.ok
          ? auth.identity
          : null) satisfies StudioAuthIdentity | null,
      },
    })
  },
)
