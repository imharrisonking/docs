export const MAX_HEARTBEAT_DELTA_MS = 30 * 60 * 1000 // 30 minutes max single segment
export const MAX_TOTAL_ACTIVE_MS = 4 * 60 * 60 * 1000 // 4 hours max per page view

export interface DocAnalyticsLocation {
  country: string | null
  city: string | null
  views: number
}

export interface DocAnalyticsVisit {
  id: string
  viewerName: string | null
  viewerEmail: string | null
  country: string | null
  city: string | null
  referrer: string | null
  lastPage: number | null
  startedAt: string
  lastSeenAt: string
  activeMs: number
}

export interface DocAnalyticsSummary {
  slug: string
  totalViews: number
  uniqueViewers: number
  avgActiveMs: number
  totalActiveMs: number
  locations: DocAnalyticsLocation[]
  recentVisits: DocAnalyticsVisit[]
}

const BOT_UA_RE =
  /(bot|crawl|spider|slurp|mediapartners|facebookexternalhit|facebot|twitterbot|slackbot|discordbot|whatsapp|telegrambot|linkedinbot|pinterest|bingpreview|applebot|googlebot|gptbot|oai-searchbot|claudebot|anthropic-ai|perplexitybot|bytespider|semrush|ahrefs|mj12bot|dotbot|petalbot|yandex|baiduspider|duckduckbot|headlesschrome|phantomjs|puppeteer|playwright|lighthouse|pagespeed|gtmetrix|pingdom|uptimerobot|statuscake|curl\/|wget\/|httpie|python-requests|python-urllib|go-http-client|axios\/|node-fetch|undici|java\/|okhttp|libwww-perl|postmanruntime)/i

const VIEW_ID_RE = /^[a-zA-Z0-9_-]{8,64}$/

export function isLikelyBot(userAgent: string | null | undefined): boolean {
  if (!userAgent) return true
  const trimmed = userAgent.trim()
  if (trimmed.length < 10) return true
  return BOT_UA_RE.test(trimmed)
}

export function isValidViewId(value: unknown): value is string {
  return typeof value === 'string' && VIEW_ID_RE.test(value)
}

export function clampHeartbeatDelta(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return 0
  if (raw <= 0) return 0
  return Math.min(Math.round(raw), MAX_HEARTBEAT_DELTA_MS)
}

export function clampPageNumber(raw: unknown): number | null {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return null
  const rounded = Math.trunc(raw)
  if (rounded < 1 || rounded > 10_000) return null
  return rounded
}

export function sanitizeReferrer(
  raw: string | null | undefined,
  currentOrigin?: string,
): string | null {
  if (!raw) return null
  const trimmed = raw.trim()
  if (!trimmed) return null
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
    if (currentOrigin && parsed.origin === currentOrigin) return null
    const clean = `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, '')
    return clean.slice(0, 256)
  } catch {
    return null
  }
}

export function sanitizeGeoField(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim()
  if (!trimmed || trimmed.toUpperCase() === 'XX' || trimmed.toUpperCase() === 'T1') {
    return null
  }
  return trimmed.slice(0, 80)
}

export function sanitizeUserAgent(raw: string | null | undefined): string | null {
  if (!raw) return null
  const trimmed = raw.trim()
  return trimmed ? trimmed.slice(0, 300) : null
}

/**
 * Privacy-conscious viewer hash using Web Crypto SHA-256 (no raw IPs stored).
 * Scoped to the document slug + UTC day bucket so unique viewer counts work
 * without persistent cross-site cookies or invasive fingerprinting.
 */
export async function computeViewerHash(input: {
  ip: string | null
  userAgent: string | null
  slug: string
  dayBucket: string
}): Promise<string> {
  const payload = `${input.dayBucket}|${input.slug}|${input.ip ?? 'unknown'}|${input.userAgent ?? 'unknown'}`
  const bytes = new TextEncoder().encode(payload)
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  const hex = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
  return hex.slice(0, 24)
}

export function formatActiveDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '0s'
  const totalSeconds = Math.round(ms / 1000)
  if (totalSeconds < 60) return `${totalSeconds}s`
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  if (hours > 0) {
    return `${hours}h ${String(minutes).padStart(2, '0')}m`
  }
  return `${minutes}m ${String(seconds).padStart(2, '0')}s`
}

export function formatLocation(
  country: string | null,
  city: string | null,
): string {
  if (city && country) return `${city}, ${country}`
  if (country) return country
  if (city) return city
  return 'Unknown'
}
