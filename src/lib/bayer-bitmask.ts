import type { DocMeta } from '~/lib/docs'
import { getAssetFormatLabel } from '~/lib/docs'

/** Standard 8×8 Bayer ordered-dither threshold matrix (0..63). */
export const BAYER_8X8: ReadonlyArray<number> = [
  0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26, 12, 44, 4, 36,
  14, 46, 6, 38, 60, 28, 52, 20, 62, 30, 54, 22, 3, 35, 11, 43, 1, 33, 9, 41,
  51, 19, 59, 27, 49, 17, 57, 25, 15, 47, 7, 39, 13, 45, 5, 37, 63, 31, 55, 23,
  61, 29, 53, 21,
]

export interface BakedBayerMask {
  base: ImageData
  work: ImageData
  mask: Uint8Array
  bw: number
  bh: number
}

function truncateText(text: string, maxLen: number): string {
  const clean = text.trim()
  if (clean.length <= maxLen) return clean
  return `${clean.slice(0, Math.max(1, maxLen - 1)).trimEnd()}…`
}

function formatMiniDate(raw?: string): string {
  if (!raw) return '2026'
  const parsed = new Date(`${raw}T00:00:00Z`)
  if (Number.isNaN(parsed.getTime())) return raw.toUpperCase()
  return parsed
    .toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    })
    .toUpperCase()
}

/**
 * Draws a type-aware live miniature scene (`doc`, `deck`, `asset`, `canvas`)
 * into a 16:9 canvas using the real document's metadata and theme palette.
 */
export function drawMiniDocScene(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  doc: Pick<
    DocMeta,
    'title' | 'description' | 'type' | 'date' | 'slug' | 'assetFormat' | 'sourceFilenames'
  >,
  dark: boolean,
): void {
  const pal = dark
    ? {
        bg: '#161618',
        sheet: '#1c1c20',
        surface: '#242429',
        canvasBg: '#111113',
        ink: '#f4f4f5',
        muted: '#a1a1aa',
        faint: '#71717a',
        line: 'rgba(214,211,209,0.22)',
        accent: '#f5a623',
        accentWash: 'rgba(245,166,35,0.20)',
        codeKw: '#f5a623',
        codeStr: '#34d399',
        codeNum: '#fbbf24',
      }
    : {
        bg: '#ffffff',
        sheet: '#ffffff',
        surface: '#f0f0f4',
        canvasBg: '#e4e4e9',
        ink: '#09090b',
        muted: '#52525b',
        faint: '#71717a',
        line: 'rgba(10,10,10,0.16)',
        accent: '#2450ff',
        accentWash: 'rgba(36,80,255,0.14)',
        codeKw: '#2450ff',
        codeStr: '#047857',
        codeNum: '#d97706',
      }

  const s = w / 340
  const dateText = formatMiniDate(doc.date)
  const slugSegment = doc.slug.split('/')[0]?.toUpperCase() || 'DOCUMENT'

  ctx.save()
  ctx.textBaseline = 'alphabetic'

  if (doc.type === 'doc') {
    ctx.fillStyle = pal.surface
    ctx.fillRect(0, 0, w, h)

    // Sticky top bar
    const barH = Math.round(24 * s)
    ctx.fillStyle = pal.sheet
    ctx.fillRect(0, 0, w, barH)
    ctx.fillStyle = pal.line
    ctx.fillRect(0, barH, w, 1)
    ctx.fillStyle = pal.ink
    ctx.font = `600 ${Math.round(9 * s)}px "Geist", system-ui, sans-serif`
    ctx.fillText(truncateText(doc.title, 34), 12 * s, 15.5 * s)
    ctx.fillStyle = pal.faint
    ctx.font = `400 ${Math.round(7.5 * s)}px "Departure Mono", monospace`
    ctx.textAlign = 'right'
    ctx.fillText('.MD C   .MD D   MORE', w - 11 * s, 15 * s)
    ctx.textAlign = 'left'

    // Square paper sheet
    const sx = Math.round(16 * s)
    const sy = barH + Math.round(10 * s)
    const sw = Math.round(w - 44 * s)
    const sh = h - sy + 2
    ctx.fillStyle = pal.sheet
    ctx.fillRect(sx, sy, sw, sh)
    ctx.strokeStyle = pal.line
    ctx.lineWidth = 1
    ctx.strokeRect(sx + 0.5, sy + 0.5, sw - 1, sh)

    // Eyebrow
    ctx.fillStyle = pal.accent
    ctx.font = `400 ${Math.round(7.5 * s)}px "Departure Mono", monospace`
    ctx.fillText(`${slugSegment} · DOC`, sx + 16 * s, sy + 18 * s)

    // Serif H1
    ctx.fillStyle = pal.ink
    ctx.font = `400 ${Math.round(20 * s)}px "EB Garamond", Georgia, serif`
    ctx.fillText(truncateText(doc.title, 26), sx + 16 * s, sy + 42 * s)

    // Lead copy
    ctx.fillStyle = pal.muted
    ctx.font = `400 ${Math.round(9.5 * s)}px "EB Garamond", Georgia, serif`
    ctx.fillText(
      truncateText(
        doc.description || 'Structured technical notes and editorial reference.',
        56,
      ),
      sx + 16 * s,
      sy + 58 * s,
    )

    // Hairline meta band
    ctx.fillStyle = pal.line
    ctx.fillRect(sx + 16 * s, sy + 67 * s, sw - 32 * s, 1)
    ctx.fillRect(sx + 16 * s, sy + 82 * s, sw - 32 * s, 1)
    ctx.fillStyle = pal.faint
    ctx.font = `400 ${Math.round(6.8 * s)}px "Departure Mono", monospace`
    ctx.fillText(`HARRISON KING  ·  ${dateText}`, sx + 16 * s, sy + 77 * s)

    // Section 01 + prose bars
    ctx.fillStyle = pal.accent
    ctx.font = `400 ${Math.round(8 * s)}px "Departure Mono", monospace`
    ctx.fillText('01', sx + 16 * s, sy + 99 * s)
    ctx.fillStyle = pal.ink
    ctx.font = `600 ${Math.round(10.5 * s)}px "Geist", system-ui, sans-serif`
    ctx.fillText('Overview', sx + 32 * s, sy + 99 * s)

    ctx.fillStyle = dark ? 'rgba(214,211,209,0.24)' : 'rgba(10,10,10,0.16)'
    const widths = [0.84, 0.78, 0.82, 0.56]
    widths.forEach((pct, idx) => {
      ctx.fillRect(
        sx + 16 * s,
        sy + (109 + idx * 8.5) * s,
        (sw - 32 * s) * pct,
        3 * s,
      )
    })

    // Right-hand Vernier tick ruler
    const rx = w - 10 * s
    for (let i = 0; i < 16; i++) {
      const ty = sy + 6 * s + i * 8.5 * s
      const isAct = i === 0
      const isMaj = i % 4 === 0
      ctx.fillStyle = isAct ? pal.accent : isMaj ? pal.ink : pal.line
      const tw = isAct ? 12 * s : isMaj ? 10 * s : 5 * s
      ctx.fillRect(rx - tw, ty, tw, isAct ? 2 : 1.2)
    }
  } else if (doc.type === 'deck') {
    ctx.fillStyle = pal.sheet
    ctx.fillRect(0, 0, w, h)
    const grad = ctx.createLinearGradient(w * 0.45, 0, w, h * 0.65)
    grad.addColorStop(0, 'transparent')
    grad.addColorStop(
      1,
      dark ? 'rgba(245,166,35,0.18)' : 'rgba(36,80,255,0.12)',
    )
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, w, h)

    ctx.fillStyle = pal.accent
    ctx.font = `400 ${Math.round(8.5 * s)}px "Departure Mono", monospace`
    ctx.fillText('01', 18 * s, 24 * s)
    ctx.fillStyle = pal.faint
    ctx.fillText(' · SLIDE COVER', 32 * s, 24 * s)
    ctx.textAlign = 'right'
    ctx.fillText(dateText, w - 18 * s, 24 * s)
    ctx.textAlign = 'left'

    ctx.fillStyle = pal.ink
    ctx.font = `700 ${Math.round(23 * s)}px "Geist", system-ui, sans-serif`
    ctx.fillText(truncateText(doc.title, 22), 18 * s, 72 * s)
    ctx.fillStyle = pal.muted
    ctx.font = `400 ${Math.round(10 * s)}px "Geist", system-ui, sans-serif`
    ctx.fillText(
      truncateText(
        doc.description || 'Interactive HTML presentation deck.',
        50,
      ),
      18 * s,
      92 * s,
    )

    const kpis: ReadonlyArray<[string, string]> = [
      ['FORMAT', 'HTML DECK'],
      ['MODE', 'FULLSCREEN'],
      ['UPDATED', dateText.split(' ').slice(0, 2).join(' ')],
    ]
    const ky = 114 * s
    const kh = 46 * s
    const gap = 8 * s
    const kw = (w - 36 * s - gap * 2) / 3
    kpis.forEach(([k, v], i) => {
      const kx = 18 * s + i * (kw + gap)
      ctx.fillStyle = i === 0 ? pal.accentWash : pal.surface
      ctx.fillRect(kx, ky, kw, kh)
      ctx.strokeStyle = i === 0 ? pal.accent : pal.line
      ctx.lineWidth = 1
      ctx.strokeRect(kx + 0.5, ky + 0.5, kw - 1, kh - 1)
      ctx.fillStyle = i === 0 ? pal.accent : pal.faint
      ctx.font = `400 ${Math.round(7 * s)}px "Departure Mono", monospace`
      ctx.fillText(k, kx + 9 * s, ky + 16 * s)
      ctx.fillStyle = pal.ink
      ctx.font = `600 ${Math.round(11.5 * s)}px "Geist", system-ui, sans-serif`
      ctx.fillText(v, kx + 9 * s, ky + 35 * s)
    })

    ctx.fillStyle = pal.line
    ctx.fillRect(18 * s, h - 22 * s, w - 36 * s, 1)
    ctx.fillStyle = pal.faint
    ctx.font = `400 ${Math.round(7 * s)}px "Departure Mono", monospace`
    ctx.fillText('HARRISON KING', 18 * s, h - 9 * s)
    ctx.textAlign = 'right'
    ctx.fillText('DECK PREVIEW', w - 18 * s, h - 9 * s)
    ctx.textAlign = 'left'
  } else if (doc.type === 'asset') {
    const fmt = getAssetFormatLabel(doc.assetFormat)
    const fname =
      doc.sourceFilenames?.[0] ||
      `${doc.slug.split('/').pop() || 'Component'}.${(doc.assetFormat || 'tsx').toLowerCase()}`

    ctx.fillStyle = pal.sheet
    ctx.fillRect(0, 0, w, h)
    const cx = 16 * s
    const cy = 16 * s
    const cw = w - 76 * s
    const ch = h - 32 * s
    ctx.fillStyle = pal.surface
    ctx.fillRect(cx, cy, cw, ch)
    ctx.strokeStyle = pal.line
    ctx.lineWidth = 1
    ctx.strokeRect(cx + 0.5, cy + 0.5, cw - 1, ch - 1)

    const chH = 22 * s
    ctx.fillStyle = pal.sheet
    ctx.fillRect(cx + 1, cy + 1, cw - 2, chH)
    ctx.fillStyle = pal.line
    ctx.fillRect(cx, cy + chH, cw, 1)
    ctx.fillStyle = pal.ink
    ctx.font = `500 ${Math.round(8.5 * s)}px "Iosevka", monospace`
    ctx.fillText(truncateText(fname, 26), cx + 10 * s, cy + 14.5 * s)
    ctx.fillStyle = pal.accent
    ctx.font = `400 ${Math.round(7 * s)}px "Departure Mono", monospace`
    ctx.textAlign = 'right'
    ctx.fillText(fmt, cx + cw - 9 * s, cy + 14 * s)
    ctx.textAlign = 'left'

    const codeLines: ReadonlyArray<ReadonlyArray<[string, string]>> = [
      [
        ['01 ', pal.faint],
        ['export ', pal.codeKw],
        ['function ', pal.codeKw],
        ['Asset', pal.ink],
        ['() {', pal.muted],
      ],
      [
        ['02 ', pal.faint],
        ['  format: ', pal.muted],
        [`"${fmt}"`, pal.codeStr],
        [',', pal.muted],
      ],
      [
        ['03 ', pal.faint],
        ['  radius: ', pal.muted],
        ['0', pal.codeNum],
        [', // swiss 0px', pal.faint],
      ],
      [
        ['04 ', pal.faint],
        ['  theme: ', pal.muted],
        ['"auto"', pal.codeStr],
        [',', pal.muted],
      ],
      [
        ['05 ', pal.faint],
        ['  scale: ', pal.muted],
        ['1.0', pal.codeNum],
        [' // crisp', pal.faint],
      ],
      [['06 ', pal.faint], ['}', pal.muted]],
    ]
    ctx.font = `400 ${Math.round(9.2 * s)}px "Iosevka", monospace`
    codeLines.forEach((parts, row) => {
      let tx = cx + 10 * s
      const ty = cy + chH + 18 * s + row * 18.5 * s
      parts.forEach(([txt, col]) => {
        ctx.fillStyle = col
        ctx.fillText(txt, tx, ty)
        tx += ctx.measureText(txt).width
      })
    })

    // Miniature Vernier ruler specimen on right
    const vx = w - 20 * s
    ctx.fillStyle = pal.line
    ctx.fillRect(w - 48 * s, cy, 1, ch)
    for (let i = 0; i < 14; i++) {
      const ty = cy + 10 * s + i * 10.5 * s
      const isAct = i === 3
      const isMaj = i % 3 === 0
      ctx.fillStyle = isAct ? pal.accent : isMaj ? pal.ink : pal.line
      const tw = isAct ? 22 * s : isMaj ? 15 * s : 8 * s
      ctx.fillRect(vx - tw, ty, tw, isAct ? 2.2 : 1.3)
    }
    ctx.fillStyle = pal.accent
    ctx.font = `400 ${Math.round(7.5 * s)}px "Departure Mono", monospace`
    ctx.textAlign = 'right'
    ctx.fillText('02', vx - 18 * s, cy + 45 * s)
    ctx.textAlign = 'left'
  } else {
    // Canvas board preview
    ctx.fillStyle = pal.canvasBg
    ctx.fillRect(0, 0, w, h)
    const p = 14 * s
    const gap = 8 * s
    const lw = Math.round((w - p * 2 - gap) * 0.56)
    const lh = h - p * 2

    ctx.fillStyle = pal.sheet
    ctx.fillRect(p, p, lw, lh)
    ctx.strokeStyle = pal.line
    ctx.lineWidth = 1
    ctx.strokeRect(p + 0.5, p + 0.5, lw - 1, lh - 1)
    ctx.fillStyle = pal.faint
    ctx.font = `400 ${Math.round(7 * s)}px "Departure Mono", monospace`
    ctx.fillText(truncateText(doc.title.toUpperCase(), 22), p + 10 * s, p + 16 * s)
    ctx.fillStyle = pal.ink
    ctx.font = `700 ${Math.round(40 * s)}px "Geist", system-ui, sans-serif`
    ctx.fillText('Aa', p + 10 * s, p + 58 * s)
    ctx.fillStyle = pal.accent
    ctx.font = `400 ${Math.round(11 * s)}px "Departure Mono", monospace`
    ctx.fillText('* 0PX', p + 68 * s, p + 42 * s)
    ctx.fillStyle = dark ? 'rgba(214,211,209,0.22)' : 'rgba(10,10,10,0.16)'
    ;[0.82, 0.68, 0.76, 0.48].forEach((pct, i) => {
      ctx.fillRect(p + 10 * s, p + (72 + i * 9) * s, (lw - 20 * s) * pct, 3 * s)
    })

    ctx.fillStyle = pal.ink
    ctx.fillRect(p + 10 * s, p + lh - 26 * s, 36 * s, 14 * s)
    ctx.fillStyle = pal.sheet
    ctx.font = `400 ${Math.round(6.8 * s)}px "Departure Mono", monospace`
    ctx.fillText('0PX', p + 18 * s, p + lh - 16.5 * s)
    ctx.fillStyle = pal.accentWash
    ctx.fillRect(p + 50 * s, p + lh - 26 * s, 54 * s, 14 * s)
    ctx.fillStyle = pal.accent
    ctx.fillText(dark ? '#F5A623' : '#2450FF', p + 56 * s, p + lh - 16.5 * s)

    const rx = p + lw + gap
    const rw = w - rx - p
    const rh1 = Math.round(lh * 0.48)
    ctx.fillStyle = pal.sheet
    ctx.fillRect(rx, p, rw, rh1)
    ctx.strokeStyle = pal.line
    ctx.strokeRect(rx + 0.5, p + 0.5, rw - 1, rh1 - 1)
    ctx.fillStyle = pal.faint
    ctx.font = `400 ${Math.round(7 * s)}px "Departure Mono", monospace`
    ctx.fillText('PALETTE', rx + 9 * s, p + 16 * s)
    const sws = ['#ffffff', '#000000', '#2450ff', '#f5a623']
    const flx = [0.38, 0.24, 0.19, 0.19]
    let sx = rx + 9 * s
    const stW = rw - 18 * s
    const stY = p + 25 * s
    const stH = 24 * s
    sws.forEach((hex, idx) => {
      const bw = stW * flx[idx]!
      ctx.fillStyle = hex
      ctx.fillRect(sx, stY, bw, stH)
      sx += bw
    })
    ctx.strokeStyle = pal.line
    ctx.strokeRect(rx + 9 * s + 0.5, stY + 0.5, stW - 1, stH - 1)

    const ry2 = p + rh1 + gap
    const rh2 = lh - rh1 - gap
    ctx.fillStyle = pal.sheet
    ctx.fillRect(rx, ry2, rw, rh2)
    ctx.strokeStyle = pal.line
    ctx.strokeRect(rx + 0.5, ry2 + 0.5, rw - 1, rh2 - 1)
    ctx.fillStyle = pal.faint
    ctx.font = `400 ${Math.round(7 * s)}px "Departure Mono", monospace`
    ctx.fillText('CANVAS', rx + 9 * s, ry2 + 16 * s)
    ctx.fillStyle = pal.ink
    ctx.font = `600 ${Math.round(13 * s)}px "Geist", system-ui, sans-serif`
    ctx.fillText('Live board', rx + 9 * s, ry2 + 40 * s)

    const pillTxt = '‹ live canvas ›'
    ctx.font = `400 ${Math.round(7.5 * s)}px "Departure Mono", monospace`
    const pw = ctx.measureText(pillTxt).width + 18 * s
    const ph = 18 * s
    const px = (w - pw) / 2
    const py = h - ph - 8 * s
    ctx.fillStyle = pal.sheet
    ctx.fillRect(px, py, pw, ph)
    ctx.strokeStyle = pal.line
    ctx.strokeRect(px + 0.5, py + 0.5, pw - 1, ph - 1)
    ctx.fillStyle = pal.ink
    ctx.textAlign = 'center'
    ctx.fillText(pillTxt, w / 2, py + 11.5 * s)
    ctx.textAlign = 'left'
  }

  ctx.restore()
}

/**
 * Bakes a 1-bit 8×8 Bayer ordered-dither ImageData from the rendered scene canvas.
 */
export function bakeBayerDither(
  sceneCanvas: HTMLCanvasElement,
  bw: number,
  bh: number,
  dark: boolean,
): BakedBayerMask | null {
  const off = document.createElement('canvas')
  off.width = bw
  off.height = bh
  const octx = off.getContext('2d', { willReadFrequently: true })
  if (!octx) return null
  octx.imageSmoothingEnabled = true
  octx.drawImage(sceneCanvas, 0, 0, bw, bh)

  const src = octx.getImageData(0, 0, bw, bh).data
  const base = octx.createImageData(bw, bh)
  const work = octx.createImageData(bw, bh)
  const mask = new Uint8Array(bw * bh)

  const dk: [number, number, number] = dark ? [22, 22, 24] : [0, 0, 0]
  const lt: [number, number, number] = dark ? [231, 229, 228] : [255, 255, 255]

  for (let y = 0, i = 0; y < bh; y++) {
    for (let x = 0; x < bw; x++, i++) {
      const raw =
        (0.299 * src[4 * i]! +
          0.587 * src[4 * i + 1]! +
          0.114 * src[4 * i + 2]!) /
        255
      const lum = Math.max(0, Math.min(1, (raw - 0.5) * 1.12 + 0.5))
      const b = BAYER_8X8[(y & 7) * 8 + (x & 7)]!
      const thr = (b + 0.5) / 64
      const col = lum > thr ? lt : dk
      base.data[4 * i] = work.data[4 * i] = col[0]
      base.data[4 * i + 1] = work.data[4 * i + 1] = col[1]
      base.data[4 * i + 2] = work.data[4 * i + 2] = col[2]
      base.data[4 * i + 3] = work.data[4 * i + 3] = 255
      mask[i] = b
    }
  }

  return { base, work, mask, bw, bh }
}

/**
 * Renders the smoothstep 64-threshold Bayer dissolve progress `L ∈ [0, 1]`.
 */
export function renderBayerProgress(
  ctx: CanvasRenderingContext2D,
  baked: BakedBayerMask,
  level: number,
): void {
  if (level >= 1) {
    ctx.clearRect(0, 0, baked.bw, baked.bh)
    return
  }
  if (level <= 0) {
    ctx.putImageData(baked.base, 0, 0)
    return
  }
  const cut = level * level * (3 - 2 * level) * 64
  const wd = baked.work.data
  const m = baked.mask
  for (let i = 0; i < m.length; i++) {
    wd[4 * i + 3] = m[i]! < cut ? 0 : 255
  }
  ctx.putImageData(baked.work, 0, 0)
}
