import { Link } from '@tanstack/react-router'
import { useEffect, useRef } from 'react'
import { StatusBadge } from '~/components/ui/portfolio-primitives'
import {
  bakeBayerDither,
  drawMiniDocScene,
  renderBayerProgress,
  type BakedBayerMask,
} from '~/lib/bayer-bitmask'
import { getAssetFormatLabel, type DocMeta } from '~/lib/docs'

function formatShortDate(raw?: string): string | null {
  if (!raw) return null
  const parsed = new Date(`${raw}T00:00:00Z`)
  if (Number.isNaN(parsed.getTime())) return raw
  return parsed.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

function formatPortalTypeMeta(doc: DocMeta): string {
  const kind = doc.type.toUpperCase()
  if (doc.type === 'asset') {
    const fmt = getAssetFormatLabel(doc.assetFormat)
    const count = doc.sourceFilenames?.length
    return count && count > 1 ? `${kind} · ${count} files` : `${kind} · ${fmt}`
  }
  return kind
}

export interface PortalDocCardProps {
  doc: DocMeta
  dark: boolean
  onOpen?: () => void
}

/**
 * Docs App v44 16:9 Portal Card with 1px 8×8 Bayer ordered-dither live preview:
 * - Renders a type-aware live miniature preview (`doc`, `deck`, `asset`, `canvas`)
 * - Overlays a crisp 1px 8×8 Bayer 1-bit bit-mask that dissolves on hover (`750ms` in / `500ms` out)
 * - Re-bakes cleanly on theme toggle and container resize
 */
export function PortalDocCard({ doc, dark, onOpen }: PortalDocCardProps) {
  const cardRef = useRef<HTMLAnchorElement | null>(null)
  const shotRef = useRef<HTMLDivElement | null>(null)
  const sceneCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const ditherCanvasRef = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    const cardEl = cardRef.current
    const shotEl = shotRef.current
    const sceneCanvas = sceneCanvasRef.current
    const ditherCanvas = ditherCanvasRef.current
    if (!cardEl || !shotEl || !sceneCanvas || !ditherCanvas) return

    const sctx = sceneCanvas.getContext('2d')
    const dctx = ditherCanvas.getContext('2d')
    if (!sctx || !dctx) return

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let baked: BakedBayerMask | null = null
    let level = 0
    let target = 0
    let lastT = 0
    let raf = 0
    let disposed = false

    const bake = () => {
      if (disposed) return
      const w = Math.max(160, shotEl.clientWidth || 320)
      const h = Math.max(90, shotEl.clientHeight || 180)
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      sceneCanvas.width = Math.round(w * dpr)
      sceneCanvas.height = Math.round(h * dpr)
      sctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      drawMiniDocScene(sctx, w, h, doc, dark)

      const bw = Math.max(16, Math.ceil(w))
      const bh = Math.max(9, Math.ceil(h))
      ditherCanvas.width = bw
      ditherCanvas.height = bh
      baked = bakeBayerDither(sceneCanvas, bw, bh, dark)
      if (baked) renderBayerProgress(dctx, baked, level)
    }

    const paint = (t: number) => {
      raf = 0
      if (!baked || disposed) return
      if (level !== target) {
        const dt = lastT ? Math.min(50, Math.max(0, t - lastT)) : 16
        lastT = t
        level = Math.min(
          1,
          Math.max(0, level + (target > level ? dt / 750 : -dt / 500)),
        )
        if (level === target) lastT = 0
      } else {
        lastT = 0
      }
      renderBayerProgress(dctx, baked, level)
      if (level !== target) raf = window.requestAnimationFrame(paint)
    }

    const setTarget = (val: number) => {
      target = val
      if (reduced) {
        level = val
        lastT = 0
        if (baked) renderBayerProgress(dctx, baked, level)
        return
      }
      if (!raf) raf = window.requestAnimationFrame(paint)
    }

    const onEnter = () => setTarget(1)
    const onLeave = () => setTarget(0)

    cardEl.addEventListener('pointerenter', onEnter)
    cardEl.addEventListener('pointerleave', onLeave)
    cardEl.addEventListener('focus', onEnter)
    cardEl.addEventListener('blur', onLeave)

    const ro =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(bake) : null
    if (ro) ro.observe(shotEl)

    bake()
    void document.fonts?.ready.then(bake)

    return () => {
      disposed = true
      if (raf) window.cancelAnimationFrame(raf)
      cardEl.removeEventListener('pointerenter', onEnter)
      cardEl.removeEventListener('pointerleave', onLeave)
      cardEl.removeEventListener('focus', onEnter)
      cardEl.removeEventListener('blur', onLeave)
      ro?.disconnect()
    }
  }, [doc, dark])

  const dateLabel = formatShortDate(doc.date)

  return (
    <Link
      ref={cardRef}
      to="/$"
      params={{ _splat: doc.slug }}
      onClick={(event) => {
        if (
          !event.metaKey &&
          !event.ctrlKey &&
          !event.shiftKey &&
          !event.altKey &&
          event.button === 0
        ) {
          onOpen?.()
        }
      }}
      className="group flex min-w-0 flex-col text-inherit no-underline focus-visible:outline-[1.5px] focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]"
    >
      <div
        ref={shotRef}
        className="relative mb-2.5 aspect-video w-full overflow-hidden border border-[var(--border)] bg-[var(--surface)] transition-colors duration-140 group-hover:border-[var(--border-strong)]"
      >
        <canvas
          ref={sceneCanvasRef}
          aria-hidden="true"
          className="absolute inset-0 block h-full w-full"
        />
        <canvas
          ref={ditherCanvasRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-[2] h-full w-full [image-rendering:pixelated]"
        />
      </div>

      <div className="mb-1 flex items-baseline justify-between gap-2.5">
        <b className="truncate font-sans text-[13.5px] font-semibold leading-[1.25] tracking-[-0.015em] text-[var(--heading)] transition-colors duration-120 group-hover:text-[var(--primary)]">
          {doc.title}
        </b>
        <StatusBadge status={doc.status} showLock />
      </div>

      {doc.description ? (
        <p className="m-0 mb-1.5 line-clamp-2 font-sans text-[13px] font-normal leading-[1.5] text-[var(--muted-foreground)]">
          {doc.description}
        </p>
      ) : null}

      <div className="mt-auto flex items-center justify-between gap-2 font-[family-name:var(--font-ui)] text-[9.5px] uppercase tracking-[0.05em] text-[var(--faint)]">
        <span className="truncate">{formatPortalTypeMeta(doc)}</span>
        <span className="shrink-0">{dateLabel ?? doc.source}</span>
      </div>
    </Link>
  )
}
