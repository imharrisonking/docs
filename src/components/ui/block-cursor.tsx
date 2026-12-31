import { useEffect, useRef } from 'react'

export type BlockCursorState =
  | 'off'
  | 'on'
  | 'over'
  | 'link'
  | 'highlight'
  | 'danger'

export interface BlockCursorProps {
  /** Enable the 5-state borderless mix-blend-mode block cursor (Portal & Reader/Gate only). */
  enabled?: boolean
}

function resolveCursorState(
  clientX: number,
  clientY: number,
  selecting: boolean,
): BlockCursorState {
  if (selecting) return 'highlight'
  const el = document.elementFromPoint(clientX, clientY)
  if (!el) return 'on'
  if (el.closest('[data-cursor="danger"]')) return 'danger'
  if (
    el.closest(
      'a, button, [role="button"], [role="option"], .doc-figure, [data-cursor="link"]',
    )
  ) {
    return 'link'
  }
  if (el.closest('[data-cursor="over"]')) return 'over'
  return 'on'
}

/**
 * Docs App v44 5-state borderless `mix-blend-mode` `4px`-snapped block cursor:
 * - `on`: `16×16` difference block
 * - `over`: `32×32` difference block (wordmark)
 * - `link`: `32×32` cobalt multiply / amber screen (links, buttons, figures)
 * - `highlight`: `32×32` yellow `#facc15` during live prose drag-selection
 * - `danger`: `32×32` crimson over destructive actions (`data-cursor="danger"`)
 *
 * Automatically disables on coarse pointers and `prefers-reduced-motion: reduce`.
 */
export function BlockCursor({ enabled = true }: BlockCursorProps) {
  const cursorRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return
    const reducedQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
    const fineQuery = window.matchMedia('(pointer: fine)')

    if (reducedQuery.matches || !fineQuery.matches) return

    document.body.classList.add('has-block-cursor')
    const cur = cursorRef.current
    if (!cur) {
      return () => {
        document.body.classList.remove('has-block-cursor')
      }
    }

    let selecting = false
    let lastX = 0
    let lastY = 0

    const setPos = (clientX: number, clientY: number) => {
      const sx = 4 * Math.round((clientX - 8) / 4)
      const sy = 4 * Math.round((clientY - 8) / 4)
      cur.style.transform = `translate3d(${sx}px, ${sy}px, 0)`
    }

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' && e.pointerType !== 'pen') return
      lastX = e.clientX
      lastY = e.clientY
      setPos(lastX, lastY)
      cur.dataset.state = resolveCursorState(lastX, lastY, selecting)
    }

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return
      lastX = e.clientX
      lastY = e.clientY
      const el = document.elementFromPoint(lastX, lastY)
      if (
        el &&
        el.closest('.doc-prose, [data-cursor-selectable]') &&
        !el.closest('button, a, input, textarea, select, .doc-figure')
      ) {
        selecting = true
        cur.dataset.state = 'highlight'
      }
    }

    const onPointerUp = () => {
      if (!selecting) return
      selecting = false
      cur.dataset.state = resolveCursorState(lastX, lastY, false)
    }

    const onPointerLeave = () => {
      selecting = false
      cur.dataset.state = 'off'
    }

    document.addEventListener('pointermove', onPointerMove, { passive: true })
    document.addEventListener('pointerdown', onPointerDown, { passive: true })
    window.addEventListener('pointerup', onPointerUp, { passive: true })
    window.addEventListener('blur', onPointerLeave)
    document.documentElement.addEventListener('pointerleave', onPointerLeave)

    return () => {
      document.body.classList.remove('has-block-cursor')
      document.removeEventListener('pointermove', onPointerMove)
      document.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('pointerup', onPointerUp)
      window.removeEventListener('blur', onPointerLeave)
      document.documentElement.removeEventListener(
        'pointerleave',
        onPointerLeave,
      )
    }
  }, [enabled])

  if (!enabled) return null

  return (
    <div
      ref={cursorRef}
      aria-hidden="true"
      data-slot="block-cursor"
      data-state="off"
      className="docs-block-cursor"
    />
  )
}
