import {
  useCallback,
  useRef,
  type HTMLAttributes,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type WheelEvent as ReactWheelEvent,
} from 'react'
import { cn } from '~/lib/utils'
import {
  playClickWheelTick,
  type ClickWheelPreset,
  type ClickWheelTickOptions,
} from '~/sounds/click-wheel'

export interface UseClickWheelSoundOptions {
  /** Acoustic preset (`iphone` picker wheel, `ipod` piezo wheel, or `soft`). Default: `iphone`. */
  preset?: ClickWheelPreset
  /** Output volume in `[0, 1]`. Default: `0.25`. */
  volume?: number
  /** Pitch multiplier. Default: `1`. */
  pitch?: number
  /** Organic micro-variation ratio. Default: `0.025`. */
  jitter?: number
  /** Minimum interval between ticks in ms to prevent harsh buzzing. Default: `24`. */
  minIntervalMs?: number
  /** Gate playback without unmounting. Default: `true`. */
  enabled?: boolean
}

export interface UseClickWheelSoundReturn {
  /** Trigger a single click-wheel tick (respects `enabled` and `minIntervalMs`). */
  play: (overrides?: Partial<ClickWheelTickOptions>) => void
  /** Convenience trigger for a subtle minor detent tick. */
  playMinor: (overrides?: Partial<ClickWheelTickOptions>) => void
  /** Convenience trigger for a heavier major detent tick. */
  playMajor: (overrides?: Partial<ClickWheelTickOptions>) => void
}

/**
 * Zero-rerender React hook for synthesizing classic iPhone picker / iPod click-wheel ticks.
 */
export function useClickWheelSound(
  options: UseClickWheelSoundOptions = {},
): UseClickWheelSoundReturn {
  const {
    preset = 'iphone',
    volume = 0.25,
    pitch = 1,
    jitter = 0.025,
    minIntervalMs = 24,
    enabled = true,
  } = options

  const lastTickAtRef = useRef(0)

  const play = useCallback(
    (overrides?: Partial<ClickWheelTickOptions>) => {
      if (!enabled) return
      const now =
        typeof performance !== 'undefined' ? performance.now() : Date.now()
      const elapsed = now - lastTickAtRef.current
      if (minIntervalMs > 0 && elapsed < minIntervalMs) return

      // Estimate normalized scrub velocity (0..1) from inter-tick cadence when not provided.
      const autoVelocity =
        lastTickAtRef.current > 0
          ? Math.min(1, Math.max(0, 1 - (elapsed - minIntervalMs) / 140))
          : 0

      lastTickAtRef.current = now

      playClickWheelTick({
        preset,
        volume,
        pitch,
        jitter,
        velocity: autoVelocity,
        ...overrides,
      })
    },
    [enabled, jitter, minIntervalMs, pitch, preset, volume],
  )

  const playMinor = useCallback(
    (overrides?: Partial<ClickWheelTickOptions>) => {
      play({ ...overrides, major: false })
    },
    [play],
  )

  const playMajor = useCallback(
    (overrides?: Partial<ClickWheelTickOptions>) => {
      play({ ...overrides, major: true })
    },
    [play],
  )

  return { play, playMinor, playMajor }
}

export type ClickWheelTriggerEvent = 'click' | 'pointerdown' | 'hover' | 'wheel'

export interface ClickWheelSoundProps
  extends Omit<HTMLAttributes<HTMLSpanElement>, 'children'> {
  children: ReactNode
  /** Which DOM interaction triggers a click-wheel tick. Default: `'click'`. */
  on?: ClickWheelTriggerEvent
  /** Acoustic preset (`iphone`, `ipod`, `soft`). Default: `'iphone'`. */
  preset?: ClickWheelPreset
  /** Output volume in `[0, 1]`. Default: `0.25`. */
  volume?: number
  /** Play heavier major detent ticks. Default: `false`. */
  major?: boolean
  /** Pitch multiplier. Default: `1`. */
  pitch?: number
  /** Minimum interval between ticks in ms. Default: `24`. */
  minIntervalMs?: number
  /** Wheel pixel delta per notch when `on="wheel"`. Default: `28`. */
  wheelStepPx?: number
  /** Enable or mute audio feedback. Default: `true`. */
  enabled?: boolean
}

/**
 * Composable wrapper component that adds classic iPhone/iPod click-wheel detent sound
 * feedback to any child element on click, pointerdown, hover, or wheel scroll.
 */
export function ClickWheelSound({
  children,
  on = 'click',
  preset = 'iphone',
  volume = 0.25,
  major = false,
  pitch = 1,
  minIntervalMs = 24,
  wheelStepPx = 28,
  enabled = true,
  className,
  onClick,
  onPointerDown,
  onMouseEnter,
  onWheel,
  ...rest
}: ClickWheelSoundProps) {
  const wheelAccumRef = useRef(0)
  const { play } = useClickWheelSound({
    preset,
    volume,
    pitch,
    minIntervalMs,
    enabled,
  })

  const handleClick = useCallback(
    (event: ReactMouseEvent<HTMLSpanElement>) => {
      if (on === 'click') play({ major })
      onClick?.(event)
    },
    [major, on, onClick, play],
  )

  const handlePointerDown = useCallback(
    (event: ReactPointerEvent<HTMLSpanElement>) => {
      if (on === 'pointerdown') play({ major })
      onPointerDown?.(event)
    },
    [major, on, onPointerDown, play],
  )

  const handleMouseEnter = useCallback(
    (event: ReactMouseEvent<HTMLSpanElement>) => {
      if (on === 'hover') play({ major })
      onMouseEnter?.(event)
    },
    [major, on, onMouseEnter, play],
  )

  const handleWheel = useCallback(
    (event: ReactWheelEvent<HTMLSpanElement>) => {
      if (on === 'wheel') {
        const delta = Math.abs(event.deltaY) || Math.abs(event.deltaX)
        wheelAccumRef.current += delta
        const step = Math.max(4, wheelStepPx)
        if (wheelAccumRef.current >= step) {
          wheelAccumRef.current %= step
          const velocity = Math.min(1, delta / (step * 4))
          play({ major, velocity })
        }
      }
      onWheel?.(event)
    },
    [major, on, onWheel, play, wheelStepPx],
  )

  return (
    <span
      data-slot="click-wheel-sound"
      className={cn('contents', className)}
      onClick={handleClick}
      onPointerDown={handlePointerDown}
      onMouseEnter={handleMouseEnter}
      onWheel={handleWheel}
      {...rest}
    >
      {children}
    </span>
  )
}
