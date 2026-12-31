import {
  createRemoteJWKSet,
  jwtVerify,
  type JWTVerifyGetKey,
} from 'jose'

export interface StudioAuthIdentity {
  email: string
  sub?: string
  mode: 'cloudflare-access' | 'dev'
}

export type StudioAuthResult =
  | { ok: true; identity: StudioAuthIdentity }
  | { ok: false; status: 401 | 403; reason: string }

export interface StudioAuthConfig {
  teamDomain?: string
  aud?: string
  allowedEmails?: string
}

const jwksCache = new Map<string, JWTVerifyGetKey>()

function getCachedJwks(teamDomain: string): JWTVerifyGetKey {
  const existing = jwksCache.get(teamDomain)
  if (existing) return existing
  const jwksUrl = new URL('/cdn-cgi/access/certs', teamDomain)
  const resolver = createRemoteJWKSet(jwksUrl)
  jwksCache.set(teamDomain, resolver)
  return resolver
}

function normalizeTeamDomain(raw: string | undefined): string | null {
  if (!raw) return null
  const trimmed = raw.trim().replace(/\/+$/, '')
  if (!trimmed) return null
  const withScheme = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`
  try {
    const parsed = new URL(withScheme)
    if (parsed.protocol !== 'https:') return null
    return `${parsed.protocol}//${parsed.host}`
  } catch {
    return null
  }
}

export function parseAllowedEmails(raw: string | undefined): Set<string> {
  if (!raw) return new Set()
  return new Set(
    raw
      .split(',')
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean),
  )
}

function parseCookieHeader(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=')
    if (idx <= 0) continue
    const key = part.slice(0, idx).trim()
    if (key === name) {
      const value = part.slice(idx + 1).trim()
      return value || null
    }
  }
  return null
}

/**
 * Extracts the signed Cloudflare Access JWT from `Cf-Access-Jwt-Assertion`
 * (attached by Cloudflare Access on protected paths) or falls back to the
 * `CF_Authorization` cookie (carrying the same signed JWT).
 */
export function extractAccessJwt(headers: Headers): string | null {
  const headerToken = headers.get('cf-access-jwt-assertion')?.trim()
  if (headerToken) return headerToken
  return parseCookieHeader(headers.get('cookie'), 'CF_Authorization')
}

export async function verifyStudioRequest(
  request: Request,
  config: StudioAuthConfig,
  options: {
    isDev?: boolean
    getKey?: JWTVerifyGetKey
  } = {},
): Promise<StudioAuthResult> {
  if (options.isDev) {
    return {
      ok: true,
      identity: {
        email: 'local-dev@localhost',
        mode: 'dev',
      },
    }
  }

  const teamDomain = normalizeTeamDomain(config.teamDomain)
  const aud = config.aud?.trim()
  if (!teamDomain || !aud) {
    return {
      ok: false,
      status: 403,
      reason: 'Cloudflare Access is not configured for Studio.',
    }
  }

  const token = extractAccessJwt(request.headers)
  if (!token) {
    return {
      ok: false,
      status: 401,
      reason: 'Authentication required to access Studio.',
    }
  }

  try {
    const keyResolver = options.getKey ?? getCachedJwks(teamDomain)
    const { payload } = await jwtVerify(token, keyResolver, {
      issuer: teamDomain,
      audience: aud,
      algorithms: ['RS256'],
      requiredClaims: ['exp'],
    })

    const email =
      typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : ''
    const allowedEmails = parseAllowedEmails(config.allowedEmails)

    if (allowedEmails.size > 0 && (!email || !allowedEmails.has(email))) {
      return {
        ok: false,
        status: 403,
        reason: 'Authenticated user is not permitted to access Studio.',
      }
    }

    return {
      ok: true,
      identity: {
        email: email || 'owner',
        sub: typeof payload.sub === 'string' ? payload.sub : undefined,
        mode: 'cloudflare-access',
      },
    }
  } catch {
    return {
      ok: false,
      status: 403,
      reason: 'Invalid or expired Cloudflare Access token.',
    }
  }
}

export function createUnauthorizedStudioResponse(
  result: Extract<StudioAuthResult, { ok: false }>,
): Response {
  return new Response(JSON.stringify({ error: result.reason }), {
    status: result.status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'private, no-store',
      'X-Robots-Tag': 'noindex, nofollow',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}
