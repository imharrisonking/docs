import { useCallback, useEffect, useRef, useState } from 'react'
import {
  hasWebAudioSupport,
  installAudioUnlock,
  playSound,
  type SoundPlayback,
} from '~/lib/sound-engine'
import { bookFlip2Sound } from '~/sounds/book-flip-2'
import { bookFlip3Sound } from '~/sounds/book-flip-3'
import { clickSoftSound } from '~/sounds/click-soft'
import {
  playClickWheelTick,
  type ClickWheelPreset,
} from '~/sounds/click-wheel'
import { switch005Sound } from '~/sounds/switch-005'

export const DOC_SOUNDS_STORAGE_KEY = 'docs:reader:sounds'
const DOC_SOUNDS_CHANGE_EVENT = 'docs:reader:sounds-change'

/**
 * Master volume multiplier for Docs UI sounds (`0` = muted, `1` = 100% of base mix).
 * Change this value to make all Docs sounds quieter or louder across the board.
 *
 * Effective gains are `DEFAULT_DOC_SOUND_VOLUME * BASE_*_VOLUME` (clamped to `[0, 1]`),
 * balanced for each asset's peak/RMS loudness (`book-flip-2` peaks at -7 dB, `click-soft`
 * is a 7ms transient, `switch-005` peaks at 0 dB, and synthesized click-wheel ticks).
 */
export const DEFAULT_DOC_SOUND_VOLUME = 0.7

const BASE_MENU_SWITCH_VOLUME = 0.45
const BASE_CLICK_VOLUME = 0.55
const BASE_BOOK_FLIP_VOLUME = 0.85
const BASE_BOOK_FLIP_BACK_VOLUME = 0.72
const BASE_TICK_VOLUME = 0.35
const MIN_TICK_INTERVAL_MS = 24

const ALL_DOC_SOUND_URIS = [
  bookFlip2Sound.dataUri,
  bookFlip3Sound.dataUri,
  switch005Sound.dataUri,
  clickSoftSound.dataUri,
] as const

type InterruptChannel = 'menu' | 'click'

function scaledVolume(base: number): number {
  return Math.min(1, Math.max(0, base * DEFAULT_DOC_SOUND_VOLUME))
}

export function readDocSoundsPref(): boolean {
  if (typeof window === 'undefined') return true
  try {
    const raw = window.localStorage.getItem(DOC_SOUNDS_STORAGE_KEY)
    if (raw === 'off' || raw === 'false') return false
    return true
  } catch {
    return true
  }
}

export function writeDocSoundsPref(enabled: boolean): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(DOC_SOUNDS_STORAGE_KEY, enabled ? 'on' : 'off')
  } catch {
    // Ignore storage failures.
  }
  window.dispatchEvent(
    new CustomEvent<boolean>(DOC_SOUNDS_CHANGE_EVENT, { detail: enabled }),
  )
}

/**
 * SSR-safe synced hook for the shared Docs sound preference (`DOC_SOUNDS_STORAGE_KEY`).
 * Keeps standalone routes, Studio, embedded previews, and multiple tabs in sync live.
 */
export function useDocSoundsPref(): [boolean, (enabled: boolean) => void] {
  const [enabled, setEnabled] = useState(true)

  useEffect(() => {
    setEnabled(readDocSoundsPref())

    const onCustomChange = (event: Event) => {
      const next = (event as CustomEvent<boolean>).detail
      if (typeof next === 'boolean') {
        setEnabled(next)
      }
    }
    const onStorage = (event: StorageEvent) => {
      if (event.key === DOC_SOUNDS_STORAGE_KEY) {
        setEnabled(readDocSoundsPref())
      }
    }

    window.addEventListener(DOC_SOUNDS_CHANGE_EVENT, onCustomChange)
    window.addEventListener('storage', onStorage)
    return () => {
      window.removeEventListener(DOC_SOUNDS_CHANGE_EVENT, onCustomChange)
      window.removeEventListener('storage', onStorage)
    }
  }, [])

  const update = useCallback((next: boolean) => {
    setEnabled(next)
    writeDocSoundsPref(next)
  }, [])

  return [enabled, update]
}

/**
 * Docs UI sound triggers powered by soundcn + the persistent Web Audio engine
 * (zero React state updates on playback, so playing SFX never triggers component re-renders):
 * - `playBookFlip()` plays `book-flip-2` when opening a doc from `/`
 * - `playBookFlipBack()` plays `book-flip-3` when returning to `/` from a doc
 * - `playMenuToggle()` plays `switch-005` when opening or closing the `More` menu
 * - `playClick()` plays `click-soft` for menu selections, Copy, Download, and A−/A+
 * - `playTick({ major, preset })` synthesizes a classic iPhone click-wheel detent via Web Audio on Vernier tick hover/scrub
 * Gated on `enabled` (persisted via `DOC_SOUNDS_STORAGE_KEY`).
 */
export function useDocSounds(enabled: boolean) {
  const menuSwitchVolume = scaledVolume(BASE_MENU_SWITCH_VOLUME)
  const clickVolume = scaledVolume(BASE_CLICK_VOLUME)
  const bookFlipVolume = scaledVolume(BASE_BOOK_FLIP_VOLUME)
  const bookFlipBackVolume = scaledVolume(BASE_BOOK_FLIP_BACK_VOLUME)
  const tickVolume = scaledVolume(BASE_TICK_VOLUME)
  const lastTickAtRef = useRef(0)
  const activeChannelRef = useRef<
    Partial<Record<InterruptChannel, SoundPlayback>>
  >({})
  const channelSeqRef = useRef<Record<InterruptChannel, number>>({
    menu: 0,
    click: 0,
  })

  useEffect(() => {
    if (!enabled) return
    installAudioUnlock(ALL_DOC_SOUND_URIS)
  }, [enabled])

  const playInterruptible = useCallback(
    (channel: InterruptChannel, dataUri: string, volume: number) => {
      if (!hasWebAudioSupport()) return
      const seq = (channelSeqRef.current[channel] += 1)
      activeChannelRef.current[channel]?.stop()
      activeChannelRef.current[channel] = undefined

      void playSound(dataUri, {
        volume,
        onEnd: () => {
          if (channelSeqRef.current[channel] === seq) {
            activeChannelRef.current[channel] = undefined
          }
        },
      })
        .then((playback) => {
          if (channelSeqRef.current[channel] !== seq) {
            playback.stop()
            return
          }
          activeChannelRef.current[channel] = playback
        })
        .catch(() => {
          // Silently ignore playback restrictions.
        })
    },
    [],
  )

  const playMenuToggle = useCallback(() => {
    if (!enabled) return
    playInterruptible('menu', switch005Sound.dataUri, menuSwitchVolume)
  }, [enabled, playInterruptible, menuSwitchVolume])

  const playClick = useCallback(() => {
    if (!enabled) return
    playInterruptible('click', clickSoftSound.dataUri, clickVolume)
  }, [enabled, playInterruptible, clickVolume])

  // Force-play click helper used right when flipping Sounds from Off -> On
  const playEnableClick = useCallback(() => {
    playInterruptible('click', clickSoftSound.dataUri, clickVolume)
  }, [playInterruptible, clickVolume])

  // Plays on the module-level AudioContext so SPA route unmount never cuts off the 430ms page flip.
  const playBookFlip = useCallback(() => {
    if (!enabled || !hasWebAudioSupport()) return
    void playSound(bookFlip2Sound.dataUri, { volume: bookFlipVolume }).catch(
      () => {
        // Silently ignore playback restrictions.
      },
    )
  }, [enabled, bookFlipVolume])

  // Plays on the module-level AudioContext when returning from a document to the docs homepage.
  const playBookFlipBack = useCallback(() => {
    if (!enabled || !hasWebAudioSupport()) return
    void playSound(bookFlip3Sound.dataUri, {
      volume: bookFlipBackVolume,
    }).catch(() => {
      // Silently ignore playback restrictions.
    })
  }, [enabled, bookFlipBackVolume])

  const playTick = useCallback(
    (options?: { major?: boolean; preset?: ClickWheelPreset }) => {
      if (!enabled || !hasWebAudioSupport()) return
      const now = performance.now()
      const elapsed = now - lastTickAtRef.current
      if (elapsed < MIN_TICK_INTERVAL_MS) return

      const velocity =
        lastTickAtRef.current > 0
          ? Math.min(1, Math.max(0, 1 - (elapsed - MIN_TICK_INTERVAL_MS) / 140))
          : 0
      lastTickAtRef.current = now

      playClickWheelTick({
        preset: options?.preset ?? 'iphone',
        major: Boolean(options?.major),
        volume: tickVolume,
        velocity,
      })
    },
    [enabled, tickVolume],
  )

  return {
    playMenuToggle,
    playClick,
    playEnableClick,
    playBookFlip,
    playBookFlipBack,
    playTick,
  }
}
