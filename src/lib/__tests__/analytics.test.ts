import { describe, expect, it } from 'vitest'
import {
  clampHeartbeatDelta,
  clampPageNumber,
  computeViewerHash,
  formatActiveDuration,
  formatLocation,
  isLikelyBot,
  isValidViewId,
  MAX_HEARTBEAT_DELTA_MS,
  sanitizeReferrer,
} from '../analytics'

describe('analytics helpers', () => {
  it('identifies bots and allows real browser user agents', () => {
    expect(isLikelyBot(null)).toBe(true)
    expect(isLikelyBot('')).toBe(true)
    expect(isLikelyBot('curl/8.5.0')).toBe(true)
    expect(
      isLikelyBot(
        'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
      ),
    ).toBe(true)
    expect(isLikelyBot('HeadlessChrome/120.0.0.0')).toBe(true)
    expect(
      isLikelyBot(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      ),
    ).toBe(false)
  })

  it('validates view IDs and clamps heartbeat deltas & page numbers', () => {
    expect(isValidViewId('550e8400-e29b-41d4-a716-446655440000')).toBe(true)
    expect(isValidViewId('short')).toBe(false)
    expect(isValidViewId('bad/id/value')).toBe(false)

    expect(clampHeartbeatDelta(-500)).toBe(0)
    expect(clampHeartbeatDelta('not-a-number')).toBe(0)
    expect(clampHeartbeatDelta(12_345.6)).toBe(12_346)
    expect(clampHeartbeatDelta(999_999_999)).toBe(MAX_HEARTBEAT_DELTA_MS)

    expect(clampPageNumber(0)).toBeNull()
    expect(clampPageNumber(-3)).toBeNull()
    expect(clampPageNumber(4.9)).toBe(4)
    expect(clampPageNumber(99_999)).toBeNull()
  })

  it('sanitizes referrers by dropping same-origin and query strings', () => {
    expect(
      sanitizeReferrer(
        'https://news.ycombinator.com/item?id=12345',
        'https://docs.harrisonk.ing',
      ),
    ).toBe('https://news.ycombinator.com/item')

    expect(
      sanitizeReferrer(
        'https://docs.harrisonk.ing/studio',
        'https://docs.harrisonk.ing',
      ),
    ).toBeNull()

    expect(sanitizeReferrer('javascript:alert(1)')).toBeNull()
  })

  it('computes privacy-preserving viewer hashes without raw IP leakage', async () => {
    const hashA = await computeViewerHash({
      ip: '203.0.113.42',
      userAgent: 'Mozilla/5.0 Chrome/131',
      slug: 'pitch-deck',
      dayBucket: '2026-12-19',
    })
    const hashB = await computeViewerHash({
      ip: '203.0.113.42',
      userAgent: 'Mozilla/5.0 Chrome/131',
      slug: 'pitch-deck',
      dayBucket: '2026-12-19',
    })
    const hashDifferentDay = await computeViewerHash({
      ip: '203.0.113.42',
      userAgent: 'Mozilla/5.0 Chrome/131',
      slug: 'pitch-deck',
      dayBucket: '2026-12-20',
    })

    expect(hashA).toHaveLength(24)
    expect(hashA).toBe(hashB)
    expect(hashA).not.toBe(hashDifferentDay)
    expect(hashA).not.toContain('203.0.113.42')
  })

  it('formats durations and locations cleanly', () => {
    expect(formatActiveDuration(0)).toBe('0s')
    expect(formatActiveDuration(42_000)).toBe('42s')
    expect(formatActiveDuration(135_000)).toBe('2m 15s')
    expect(formatActiveDuration(3_900_000)).toBe('1h 05m')

    expect(formatLocation('GB', 'London')).toBe('London, GB')
    expect(formatLocation('US', null)).toBe('US')
    expect(formatLocation(null, null)).toBe('Unknown')
  })
})
