import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { tokenizeTextMorph } from '~/components/ui/text-morph'
import { BAYER_8X8 } from '~/lib/bayer-bitmask'
import {
  LIGHTBOX_CLOSE_RATE,
  LIGHTBOX_OPEN_RATE,
} from '~/lib/doc-sounds'
import {
  clampSizeDelta,
  READER_SIZE_DELTA_KEY,
  READER_SIZE_DELTA_MAX,
  READER_SIZE_DELTA_MIN,
  READER_WIDTH_KEY,
  readReaderSizeDeltaPref,
  readReaderWidthPref,
  writeReaderSizeDeltaPref,
  writeReaderWidthPref,
} from '~/lib/reader-prefs'
import { drop003Sound } from '~/sounds/drop-003'

describe('reader-prefs (v44)', () => {
  const storage = new Map<string, string>()
  const dispatched: Event[] = []

  beforeEach(() => {
    storage.clear()
    dispatched.length = 0
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, value: string) => {
          storage.set(key, value)
        },
      },
      dispatchEvent: (event: Event) => {
        dispatched.push(event)
        return true
      },
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('defaults reader sheet width to normal and persists wide/normal', () => {
    expect(readReaderWidthPref()).toBe('normal')

    writeReaderWidthPref('wide')
    expect(storage.get(READER_WIDTH_KEY)).toBe('wide')
    expect(readReaderWidthPref()).toBe('wide')
    expect(dispatched).toHaveLength(1)

    storage.set(READER_WIDTH_KEY, 'invalid-value')
    expect(readReaderWidthPref()).toBe('normal')
  })

  it('clamps and persists reader font-size delta within bounds', () => {
    expect(clampSizeDelta(-10)).toBe(READER_SIZE_DELTA_MIN)
    expect(clampSizeDelta(20)).toBe(READER_SIZE_DELTA_MAX)
    expect(clampSizeDelta(2)).toBe(2)

    writeReaderSizeDeltaPref(99)
    expect(storage.get(READER_SIZE_DELTA_KEY)).toBe(
      String(READER_SIZE_DELTA_MAX),
    )
    expect(readReaderSizeDeltaPref()).toBe(READER_SIZE_DELTA_MAX)
  })
})

describe('v44 signature utilities', () => {
  it('assigns stable case-insensitive per-character IDs in tokenizeTextMorph', () => {
    const copyTokens = tokenizeTextMorph('Copy .md', 'btn')
    const copiedTokens = tokenizeTextMorph('COPIED', 'btn')

    expect(copyTokens.map((t) => t.id)).toEqual([
      'btn-c1',
      'btn-o1',
      'btn-p1',
      'btn-y1',
      'btn- 1',
      'btn-.1',
      'btn-m1',
      'btn-d1',
    ])
    // Space renders as non-breaking space so layout width stays intact
    expect(copyTokens[4]?.label).toBe('\u00A0')

    // Case-insensitive match shares C, O, P, D layoutIds across Copy .md -> COPIED
    expect(copiedTokens.map((t) => t.id)).toEqual([
      'btn-c1',
      'btn-o1',
      'btn-p1',
      'btn-i1',
      'btn-e1',
      'btn-d1',
    ])
  })

  it('defines a complete 64-entry 8×8 Bayer threshold matrix (0..63)', () => {
    expect(BAYER_8X8).toHaveLength(64)
    const unique = new Set(BAYER_8X8)
    expect(unique.size).toBe(64)
    expect(Math.min(...BAYER_8X8)).toBe(0)
    expect(Math.max(...BAYER_8X8)).toBe(63)
  })

  it('bundles drop-003 audio asset with v44 open/close pitch rates', () => {
    expect(drop003Sound.name).toBe('drop-003')
    expect(drop003Sound.dataUri.startsWith('data:audio/mpeg;base64,')).toBe(
      true,
    )
    expect(LIGHTBOX_OPEN_RATE).toBe(1.0)
    expect(LIGHTBOX_CLOSE_RATE).toBe(1.34)
  })
})
