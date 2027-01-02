import { useEffect, useRef, useState } from 'react'
import { PixelCloseIcon } from '~/components/ui/pixel-icons'
import { Kbd } from '~/components/ui/portfolio-primitives'
import { TextScramble } from '~/components/ui/text-scramble'
import { cn } from '~/lib/utils'

export interface LightboxFigure {
  src: string
  alt: string
  index: number
  caption?: string
}

export interface FigureLightboxProps {
  figure: LightboxFigure | null
  onClose: () => void
}

/**
 * Docs App v44 Markdown Figure Lightbox:
 * - `10px` backdrop blur overlay
 * - `280ms` zoom-in frame (`0px` hairline border, viewport-wide up to `1280px`)
 * - Delayed blur-in + `TextScramble` EB Garamond `fig x.` caption
 * - Moves focus to Close on open, traps Tab inside modal, and restores focus on close
 */
export function FigureLightbox({ figure, onClose }: FigureLightboxProps) {
  const [renderedFigure, setRenderedFigure] = useState<LightboxFigure | null>(
    figure,
  )
  const [visible, setVisible] = useState(false)
  const closeBtnRef = useRef<HTMLButtonElement | null>(null)
  const previouslyFocusedRef = useRef<HTMLElement | null>(null)
  const isOpen = figure !== null

  useEffect(() => {
    if (figure) {
      setRenderedFigure(figure)
      const frame = window.requestAnimationFrame(() => {
        setVisible(true)
      })
      return () => window.cancelAnimationFrame(frame)
    }
    setVisible(false)
    const timer = window.setTimeout(() => {
      setRenderedFigure(null)
    }, 240)
    return () => window.clearTimeout(timer)
  }, [figure])

  useEffect(() => {
    if (!isOpen) return
    const active =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null
    let openedViaKeyboard = false
    try {
      openedViaKeyboard = Boolean(active?.matches(':focus-visible'))
    } catch {
      openedViaKeyboard = false
    }
    previouslyFocusedRef.current = openedViaKeyboard ? active : null

    const frame = window.requestAnimationFrame(() => {
      closeBtnRef.current?.focus({ preventScroll: true })
    })

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
      } else if (event.key === 'Tab') {
        // Keep keyboard focus trapped inside the lightbox modal.
        event.preventDefault()
        closeBtnRef.current?.focus({ preventScroll: true })
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.cancelAnimationFrame(frame)
      window.removeEventListener('keydown', onKeyDown)
      const prev = previouslyFocusedRef.current
      previouslyFocusedRef.current = null
      if (prev && prev.isConnected) {
        prev.focus({ preventScroll: true })
      } else if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur()
      }
    }
  }, [isOpen, onClose])

  if (!renderedFigure) return null

  const captionText = renderedFigure.caption || renderedFigure.alt

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={
        captionText
          ? `Figure ${renderedFigure.index}: ${captionText}`
          : `Figure ${renderedFigure.index}`
      }
      aria-hidden={!isOpen}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
      className={cn('lb-overlay', visible && isOpen && 'is-open')}
    >
      <button
        ref={closeBtnRef}
        type="button"
        onClick={onClose}
        aria-label="Close figure lightbox"
        className="fixed top-4 right-5 inline-flex h-[30px] cursor-pointer items-center gap-1.5 rounded-none border-0 bg-transparent px-1.5 font-[family-name:var(--font-ui)] text-[10px] uppercase tracking-[0.05em] text-[var(--heading)] transition-colors duration-120 hover:text-[var(--primary)] [&:hover_kbd]:border-transparent [&:hover_kbd]:bg-[var(--accent-wash)] [&:hover_kbd]:text-[var(--primary)] focus-visible:outline-[1.5px] focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]"
      >
        <PixelCloseIcon size={13} />
        <span>Close</span>
        <Kbd>ESC</Kbd>
      </button>

      <div className="lb-frame">
        <img
          src={renderedFigure.src}
          alt={renderedFigure.alt}
          className="block h-auto max-h-[calc(100vh-208px)] w-full object-contain"
        />
      </div>

      {captionText ? (
        <p className="lb-cap m-0">
          <em className="mr-1.5 italic">fig {renderedFigure.index}.</em>
          <TextScramble
            key={`${renderedFigure.index}-${renderedFigure.src}`}
            text={captionText}
            trigger={visible && isOpen}
            delayMs={260}
            durationSec={0.52}
            speedSec={0.032}
          />
        </p>
      ) : null}
    </div>
  )
}
