import { useEffect, useRef } from 'react'
import { cn } from '~/lib/utils'

function hexRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '').trim()
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
  ]
}

function hash2(x: number, y: number): number {
  let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263)
  n = Math.imul(n ^ (n >>> 13), 1274126177)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295
}

export interface RasterWordmarkProps {
  text: string
  dark: boolean
  cell?: number
  tile?: number
  className?: string
}

/**
 * Exact v44 1-bit `3px` rasterized `Documents` wordmark:
 * - Bakes the Geist bold display wordmark into a 1-bit bitmap canvas
 * - Sweeping the pointer punches transient `3×3` pixel holes that heal over ~220–940ms
 * - Re-bakes cleanly on theme change (`#000000/#ffffff` light, `#fafafa/#161618` dark) & resize
 * - Exposes `data-cursor="over"` so the block cursor expands to `32×32` difference over it
 */
export function RasterWordmark({
  text,
  dark,
  cell = 3,
  tile = 3,
  className,
}: RasterWordmarkProps) {
  const hostRef = useRef<HTMLSpanElement | null>(null)
  const textRef = useRef<HTMLSpanElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    const host = hostRef.current
    const textEl = textRef.current
    const bitsCanvas = canvasRef.current
    if (!host || !textEl || !bitsCanvas) return

    const bctx = bitsCanvas.getContext('2d')
    if (!bctx) return

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const fgHex = dark ? '#fafafa' : '#000000'
    const bgHex = dark ? '#161618' : '#ffffff'

    let bw = 1
    let bh = 1
    let tw = 1
    let th = 1
    let baked: ImageData | null = null
    const holes = new Map<number, number>()
    const ptr = { active: false, x: 0, y: 0 }
    let raf = 0
    let disposed = false

    const bake = () => {
      if (disposed) return
      const w = Math.max(40, textEl.clientWidth)
      const h = Math.max(24, textEl.clientHeight)
      bw = Math.max(8, Math.ceil((w + 14) / cell))
      bh = Math.max(8, Math.ceil((h + 4) / cell))
      tw = Math.ceil(bw / tile)
      th = Math.ceil(bh / tile)
      bitsCanvas.width = bw
      bitsCanvas.height = bh
      bitsCanvas.style.width = `${bw * cell}px`
      bitsCanvas.style.height = `${bh * cell}px`

      const off = document.createElement('canvas')
      off.width = bw
      off.height = bh
      const octx = off.getContext('2d', { willReadFrequently: true })
      if (!octx) return

      octx.fillStyle = '#ffffff'
      octx.fillRect(0, 0, bw, bh)
      const cs = window.getComputedStyle(textEl)
      const fs = parseFloat(cs.fontSize) / cell
      octx.font = `${cs.fontWeight} ${fs}px ${cs.fontFamily}`
      if ('letterSpacing' in octx) {
        ;(octx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing =
          `${(parseFloat(cs.letterSpacing) || 0) / cell}px`
      }
      octx.fillStyle = '#000000'
      octx.textBaseline = 'alphabetic'
      octx.fillText(text.trim(), 0, fs * 0.85)

      const img = octx.getImageData(0, 0, bw, bh)
      const d = img.data
      const fg = hexRgb(fgHex)
      const bg = hexRgb(bgHex)
      for (let y = 0, i = 0; y < bh; y++) {
        for (let x = 0; x < bw; x++, i++) {
          const lum =
            (0.299 * d[4 * i]! + 0.587 * d[4 * i + 1]! + 0.114 * d[4 * i + 2]!) /
            255
          const col = lum <= 0.5 ? fg : bg
          d[4 * i] = col[0]
          d[4 * i + 1] = col[1]
          d[4 * i + 2] = col[2]
          d[4 * i + 3] = 255
        }
      }
      baked = img
      holes.clear()
      bctx.putImageData(baked, 0, 0)
    }

    const stampPointer = (now: number, px: number, py: number) => {
      const tx = Math.floor(px / tile)
      const ty = Math.floor(py / tile)
      const r = 6
      for (
        let y = Math.max(0, ty - r);
        y <= Math.min(th - 1, ty + r);
        y++
      ) {
        for (
          let x = Math.max(0, tx - r);
          x <= Math.min(tw - 1, tx + r);
          x++
        ) {
          const dist =
            Math.hypot((x + 0.5) * tile - px, (y + 0.5) * tile - py) / tile +
            (hash2(x, y) - 0.5) * 3
          if (dist >= 4.2) continue
          const exp =
            now + 220 + (1 - dist / 4.2) * 520 + 420 * hash2(y, x)
          const key = y * tw + x
          if ((holes.get(key) ?? 0) < exp) holes.set(key, exp)
        }
      }
    }

    const tick = (now: number) => {
      if (!baked || disposed) {
        raf = 0
        return
      }
      if (ptr.active) stampPointer(now, ptr.x, ptr.y)
      for (const [k, exp] of holes) {
        if (exp <= now) holes.delete(k)
      }
      bctx.putImageData(baked, 0, 0)
      for (const k of holes.keys()) {
        bctx.clearRect((k % tw) * tile, Math.floor(k / tw) * tile, tile, tile)
      }
      if (holes.size > 0 || ptr.active) {
        raf = window.requestAnimationFrame(tick)
      } else {
        raf = 0
      }
    }

    const onMove = (e: PointerEvent) => {
      if (reduced) return
      const r = bitsCanvas.getBoundingClientRect()
      if (!r.width || !r.height) return
      ptr.active = true
      ptr.x = ((e.clientX - r.left) / r.width) * bw
      ptr.y = ((e.clientY - r.top) / r.height) * bh
      if (!raf) raf = window.requestAnimationFrame(tick)
    }

    const onLeave = () => {
      ptr.active = false
    }

    host.addEventListener('pointermove', onMove)
    host.addEventListener('pointerleave', onLeave)

    const ro =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(bake) : null
    if (ro) ro.observe(textEl)

    bake()
    void document.fonts?.ready.then(bake)

    return () => {
      disposed = true
      if (raf) window.cancelAnimationFrame(raf)
      host.removeEventListener('pointermove', onMove)
      host.removeEventListener('pointerleave', onLeave)
      ro?.disconnect()
    }
  }, [text, dark, cell, tile])

  return (
    <span
      ref={hostRef}
      data-cursor="over"
      className={cn('relative inline-block select-none', className)}
    >
      <span ref={textRef} className="inline-block text-[var(--heading)]">
        {text}
      </span>
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-0 [image-rendering:pixelated]"
      />
    </span>
  )
}
