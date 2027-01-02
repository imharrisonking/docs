import { useEffect, useState } from 'react'

const UPPER_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
const LOWER_CHARS = 'abcdefghijkmnopqrstuvwxyz'
const DIGIT_CHARS = '0123456789'

function pickReplacement(ch: string): string {
  if (ch >= 'A' && ch <= 'Z') {
    return UPPER_CHARS[Math.floor(Math.random() * UPPER_CHARS.length)]!
  }
  if (ch >= 'a' && ch <= 'z') {
    return LOWER_CHARS[Math.floor(Math.random() * LOWER_CHARS.length)]!
  }
  if (ch >= '0' && ch <= '9') {
    return DIGIT_CHARS[Math.floor(Math.random() * DIGIT_CHARS.length)]!
  }
  return ch
}

function scrambleSeed(target: string): string {
  let out = ''
  for (let i = 0; i < target.length; i++) {
    out += pickReplacement(target[i]!)
  }
  return out
}

export interface TextScrambleProps {
  text: string
  /** Starts/restarts the scramble animation when true. */
  trigger?: boolean
  /** Delay before settling begins in ms (v44 default: 300ms for Lightbox caption). */
  delayMs?: number
  /** Duration of scramble settle in seconds (v44 default: 0.56s). */
  durationSec?: number
  /** Step interval in seconds (v44 default: 0.032s). */
  speedSec?: number
  className?: string
}

export function TextScramble({
  text,
  trigger = true,
  delayMs = 300,
  durationSec = 0.56,
  speedSec = 0.032,
  className,
}: TextScrambleProps) {
  const [display, setDisplay] = useState(text)

  useEffect(() => {
    if (!trigger) {
      setDisplay(text)
      return
    }

    if (
      typeof window === 'undefined' ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      setDisplay(text)
      return
    }

    const steps = Math.max(1, Math.round(durationSec / speedSec))
    setDisplay(scrambleSeed(text))

    let intervalId: number | null = null
    const delayId = window.setTimeout(() => {
      let step = 0
      const tick = () => {
        const progress = step / steps
        let out = ''
        for (let i = 0; i < text.length; i++) {
          const ch = text[i]!
          if (progress * text.length > i) {
            out += ch
          } else {
            out += pickReplacement(ch)
          }
        }
        setDisplay(out)
        step += 1
        if (step > steps) {
          if (intervalId !== null) window.clearInterval(intervalId)
          intervalId = null
          setDisplay(text)
        }
      }
      intervalId = window.setInterval(tick, speedSec * 1000)
      tick()
    }, delayMs)

    return () => {
      window.clearTimeout(delayId)
      if (intervalId !== null) window.clearInterval(intervalId)
    }
  }, [text, trigger, delayMs, durationSec, speedSec])

  return <span className={className}>{display}</span>
}
