import { useCallback, useEffect, useState } from 'react'

export type ReaderWidth = 'normal' | 'wide'

export const READER_WIDTH_KEY = 'docs:reader:width:v1'
export const READER_SIZE_DELTA_KEY = 'docs:reader:size-delta'
export const READER_BASE_SIZE_PX = 14
export const READER_SIZE_DELTA_MIN = -3
export const READER_SIZE_DELTA_MAX = 5

const READER_WIDTH_CHANGE_EVENT = 'docs:reader:width-change'
const READER_SIZE_CHANGE_EVENT = 'docs:reader:size-change'

export function clampSizeDelta(value: number): number {
  return Math.min(READER_SIZE_DELTA_MAX, Math.max(READER_SIZE_DELTA_MIN, value))
}

export function readReaderWidthPref(): ReaderWidth {
  if (typeof window === 'undefined') return 'normal'
  try {
    const raw = window.localStorage.getItem(READER_WIDTH_KEY)
    if (raw === 'normal' || raw === 'wide') return raw
    return 'normal'
  } catch {
    return 'normal'
  }
}

export function writeReaderWidthPref(next: ReaderWidth): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(READER_WIDTH_KEY, next)
  } catch {
    // Ignore storage failures.
  }
  window.dispatchEvent(
    new CustomEvent<ReaderWidth>(READER_WIDTH_CHANGE_EVENT, { detail: next }),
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
 * SSR-safe synced hook for reader sheet width (`normal` 794px sheet vs `wide` full-width sheet up to 1600px).
 */
export function useReaderWidthPref(): [
  ReaderWidth,
  (next: ReaderWidth) => void,
] {
  const [sheetWidth, setSheetWidth] = useState<ReaderWidth>('normal')

  useEffect(() => {
    setSheetWidth(readReaderWidthPref())

    const onCustom = (event: Event) => {
      const next = (event as CustomEvent<ReaderWidth>).detail
      if (next === 'normal' || next === 'wide') {
        setSheetWidth(next)
      }
    }
    const onStorage = (event: StorageEvent) => {
      if (event.key === READER_WIDTH_KEY) {
        setSheetWidth(readReaderWidthPref())
      }
    }

    window.addEventListener(READER_WIDTH_CHANGE_EVENT, onCustom)
    window.addEventListener('storage', onStorage)
    return () => {
      window.removeEventListener(READER_WIDTH_CHANGE_EVENT, onCustom)
      window.removeEventListener('storage', onStorage)
    }
  }, [])

  const update = useCallback((next: ReaderWidth) => {
    setSheetWidth(next)
    writeReaderWidthPref(next)
  }, [])

  return [sheetWidth, update]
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
