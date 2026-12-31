import { createFileRoute } from '@tanstack/react-router'
import {
  computeViewerHash,
  isLikelyBot,
  isValidViewId,
  sanitizeGeoField,
  sanitizeReferrer,
  sanitizeUserAgent,
} from '~/lib/analytics'
import { recordPageView } from '~/lib/d1-docs'
import { isValidSlug } from '~/lib/docs'
import {
  getDocsDbServer,
  isTrackablePublicDocServer,
} from '~/lib/docs.server'
import { verifyStudioAuthServer } from '~/lib/studio-auth.server'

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

export const Route = createFileRoute('/api/events/view')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (import.meta.env.DEV) {
          return jsonResponse({ recorded: false, reason: 'dev' })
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

        const viewId = isValidViewId(body.viewId)
          ? body.viewId
          : crypto.randomUUID()

        const userAgent = request.headers.get('user-agent')
        if (isLikelyBot(userAgent)) {
          return jsonResponse({ recorded: false, reason: 'bot' })
        }

        // Exclude Harrison's own visits when authenticated via Cloudflare Access cookie/header
        const ownerCheck = await verifyStudioAuthServer(request)
        if (ownerCheck.ok) {
          return jsonResponse({ recorded: false, reason: 'owner' })
        }

        const trackable = await isTrackablePublicDocServer(slug)
        if (!trackable) {
          return jsonResponse({ error: 'Document not found' }, 404)
        }

        const db = getDocsDbServer()
        if (!db) {
          return jsonResponse({ recorded: false, reason: 'db-unavailable' })
        }

        const cf = (request as Request & { cf?: Record<string, unknown> }).cf
        const country = sanitizeGeoField(cf?.country)
        const city = sanitizeGeoField(cf?.city)
        const ip = request.headers.get('cf-connecting-ip')
        const nowIso = new Date().toISOString()
        const dayBucket = nowIso.slice(0, 10)
        const viewerHash = await computeViewerHash({
          ip,
          userAgent,
          slug,
          dayBucket,
        })

        const requestOrigin = (() => {
          try {
            return new URL(request.url).origin
          } catch {
            return undefined
          }
        })()
        const referrer = sanitizeReferrer(
          typeof body.referrer === 'string'
            ? body.referrer
            : request.headers.get('referer'),
          requestOrigin,
        )

        await recordPageView(db, {
          id: viewId,
          slug,
          viewerHash,
          country,
          city,
          referrer,
          userAgent: sanitizeUserAgent(userAgent),
          nowIso,
        })

        return jsonResponse({ recorded: true, viewId })
      },
    },
  },
})
