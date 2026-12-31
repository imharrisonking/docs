import { createFileRoute } from '@tanstack/react-router'
import {
  clampHeartbeatDelta,
  clampPageNumber,
  isLikelyBot,
  isValidViewId,
} from '~/lib/analytics'
import { recordHeartbeat } from '~/lib/d1-docs'
import { isValidSlug } from '~/lib/docs'
import { getDocsDbServer } from '~/lib/docs.server'

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'private, no-store',
      'X-Robots-Tag': 'noindex, nofollow',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}

export const Route = createFileRoute('/api/events/heartbeat')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (import.meta.env.DEV) {
          return jsonResponse({ updated: false, reason: 'dev' })
        }

        if (isLikelyBot(request.headers.get('user-agent'))) {
          return jsonResponse({ updated: false, reason: 'bot' })
        }

        let body: Record<string, unknown>
        try {
          const text = await request.text()
          const parsed = JSON.parse(text) as unknown
          if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
            return jsonResponse({ error: 'Invalid JSON payload' }, 400)
          }
          body = parsed as Record<string, unknown>
        } catch {
          return jsonResponse({ error: 'Invalid JSON payload' }, 400)
        }

        const slug =
          typeof body.slug === 'string'
            ? body.slug.trim().replace(/^\/+|\/+$/g, '')
            : ''
        if (!isValidSlug(slug)) {
          return jsonResponse({ error: 'Invalid slug' }, 400)
        }

        if (!isValidViewId(body.viewId)) {
          return jsonResponse({ error: 'Invalid viewId' }, 400)
        }

        const deltaMs = clampHeartbeatDelta(body.deltaMs)
        const pageNumber = clampPageNumber(body.pageNumber)

        const db = getDocsDbServer()
        if (!db) {
          return jsonResponse({ updated: false, reason: 'db-unavailable' })
        }

        const result = await recordHeartbeat(db, {
          viewId: body.viewId,
          slug,
          deltaMs,
          pageNumber,
        })

        if (!result.updated) {
          return jsonResponse({ error: 'View not found' }, 404)
        }

        return jsonResponse({ updated: true, activeMs: result.activeMs ?? 0 })
      },
    },
  },
})
