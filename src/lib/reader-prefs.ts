import { useCallback, useEffect, useState } from 'react'

export type ReaderFont = 'serif' | 'sans'

export const READER_FONT_KEY = 'docs:reader:font:v2'
export const READER_SIZE_DELTA_KEY = 'docs:reader:size-delta'
export const READER_BASE_SIZE_PX = 14
export const READER_SIZE_DELTA_MIN = -3
export const READER_SIZE_DELTA_MAX = 5

const READER_FONT_CHANGE_EVENT = 'docs:reader:font-change'
const READER_SIZE_CHANGE_EVENT = 'docs:reader:size-change'

export function clampSizeDelta(value: number): number {
  return Math.min(READER_SIZE_DELTA_MAX, Math.max(READER_SIZE_DELTA_MIN, value))
}

export function readReaderFontPref(): ReaderFont {
  if (typeof window === 'undefined') return 'sans'
  try {
    const raw = window.localStorage.getItem(READER_FONT_KEY)
    if (raw === 'serif' || raw === 'sans') return raw
    return 'sans'
  } catch {
    return 'sans'
  }
}

export function writeReaderFontPref(next: ReaderFont): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(READER_FONT_KEY, next)
  } catch {
    // Ignore storage failures.
  }
  window.dispatchEvent(
    new CustomEvent<ReaderFont>(READER_FONT_CHANGE_EVENT, { detail: next }),
  )
}

export function readReaderSizeDeltaPref(): number {
  if (typeof window === 'undefined') return 0
  try {
    const raw = window.localStorage.getItem(READER_SIZE_DELTA_KEY)
    if (raw === null) return 0
    const parsed = Number(raw)
    return Number.isFinite(parsed) ? clampSizeDelta(parsed) : 0
  } catch {
    return 0
  }
}

export function writeReaderSizeDeltaPref(next: number): void {
  const clamped = clampSizeDelta(next)
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(READER_SIZE_DELTA_KEY, String(clamped))
  } catch {
    // Ignore storage failures.
  }
  window.dispatchEvent(
    new CustomEvent<number>(READER_SIZE_CHANGE_EVENT, { detail: clamped }),
  )
}

/**
 * SSR-safe synced hook for reader body typography (`sans` Commissioner Flare vs `serif` Newsreader).
 */
export function useReaderFontPref(): [ReaderFont, (next: ReaderFont) => void] {
  const [fontFamily, setFontFamily] = useState<ReaderFont>('sans')

  useEffect(() => {
    setFontFamily(readReaderFontPref())

    const onCustom = (event: Event) => {
      const next = (event as CustomEvent<ReaderFont>).detail
      if (next === 'serif' || next === 'sans') {
        setFontFamily(next)
      }
    }
    const onStorage = (event: StorageEvent) => {
      if (event.key === READER_FONT_KEY) {
        setFontFamily(readReaderFontPref())
      }
    }

    window.addEventListener(READER_FONT_CHANGE_EVENT, onCustom)
    window.addEventListener('storage', onStorage)
    return () => {
      window.removeEventListener(READER_FONT_CHANGE_EVENT, onCustom)
      window.removeEventListener('storage', onStorage)
    }
  }, [])

  const update = useCallback((next: ReaderFont) => {
    setFontFamily(next)
    writeReaderFontPref(next)
  }, [])

  return [fontFamily, update]
}

/**
 * SSR-safe synced hook for reader font-size delta (`-3..+5` around `14px`).
 */
export function useReaderSizeDeltaPref(): [number, (next: number) => void] {
  const [sizeDelta, setSizeDelta] = useState(0)

  useEffect(() => {
    setSizeDelta(readReaderSizeDeltaPref())

    const onCustom = (event: Event) => {
      const next = (event as CustomEvent<number>).detail
      if (typeof next === 'number' && Number.isFinite(next)) {
        setSizeDelta(clampSizeDelta(next))
      }
    }
    const onStorage = (event: StorageEvent) => {
      if (event.key === READER_SIZE_DELTA_KEY) {
        setSizeDelta(readReaderSizeDeltaPref())
      }
    }

    window.addEventListener(READER_SIZE_CHANGE_EVENT, onCustom)
    window.addEventListener('storage', onStorage)
    return () => {
      window.removeEventListener(READER_SIZE_CHANGE_EVENT, onCustom)
      window.removeEventListener('storage', onStorage)
    }
  }, [])

  const update = useCallback((next: number) => {
    const clamped = clampSizeDelta(next)
    setSizeDelta(clamped)
    writeReaderSizeDeltaPref(clamped)
  }, [])

  return [sizeDelta, update]
}
