import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import {
  PixelArrowLeftIcon,
  PixelAssetIcon,
  PixelBrandLogo,
  PixelCanvasIcon,
  PixelCheckIcon,
  PixelChevronDownIcon,
  PixelChevronRightIcon,
  PixelCloseIcon,
  PixelCopyIcon,
  PixelDeckIcon,
  PixelDocIcon,
  PixelDocTypeIcon,
  PixelDownloadIcon,
  PixelExitFullscreenIcon,
  PixelExternalIcon,
  PixelEyeIcon,
  PixelFolderIcon,
  PixelFullscreenIcon,
  PixelLockIcon,
  PixelLogoutIcon,
  PixelMonitorIcon,
  PixelMoonIcon,
  PixelMoreIcon,
  PixelRefreshIcon,
  PixelSearchIcon,
  PixelSidebarIcon,
  PixelSunIcon,
} from '~/components/ui/pixel-icons'

const LIBRARY_ICONS = [
  PixelArrowLeftIcon,
  PixelAssetIcon,
  PixelCanvasIcon,
  PixelCheckIcon,
  PixelChevronDownIcon,
  PixelChevronRightIcon,
  PixelCloseIcon,
  PixelCopyIcon,
  PixelDeckIcon,
  PixelDocIcon,
  PixelDownloadIcon,
  PixelExitFullscreenIcon,
  PixelExternalIcon,
  PixelEyeIcon,
  PixelFolderIcon,
  PixelFullscreenIcon,
  PixelLockIcon,
  PixelLogoutIcon,
  PixelMonitorIcon,
  PixelMoonIcon,
  PixelMoreIcon,
  PixelRefreshIcon,
  PixelSearchIcon,
  PixelSidebarIcon,
  PixelSunIcon,
]

describe('pixel-icons', () => {
  it('renders every pixelarticons wrapper with crisp 24x24 viewBox and defaults', () => {
    for (const Icon of LIBRARY_ICONS) {
      const html = renderToStaticMarkup(createElement(Icon))
      expect(html).toContain('viewBox="0 0 24 24"')
      expect(html).toContain('width="14"')
      expect(html).toContain('height="14"')
      expect(html).toContain('fill="currentColor"')
      expect(html).toContain('shape-rendering="crispEdges"')
      expect(html).toContain('aria-hidden="true"')
      expect(html).toContain('class="shrink-0"')
    }
  })

  it('forwards custom size, className, and SVG props', () => {
    const html = renderToStaticMarkup(
      createElement(PixelMonitorIcon, {
        size: 14,
        className: 'text-amber-500',
        'aria-hidden': false,
      }),
    )
    expect(html).toContain('width="14"')
    expect(html).toContain('height="14"')
    expect(html).toContain('class="shrink-0 text-amber-500"')
    expect(html).toContain('aria-hidden="false"')
  })

  it('preserves the bespoke 5x5 PixelBrandLogo', () => {
    const html = renderToStaticMarkup(createElement(PixelBrandLogo))
    expect(html).toContain('viewBox="0 0 5 5"')
    expect(html).toContain('width="16"')
    expect(html).toContain('height="16"')
  })

  it('renders distinct icons for each document type and separates deck from monitor', () => {
    const rendered = {
      doc: renderToStaticMarkup(createElement(PixelDocTypeIcon, { type: 'doc' })),
      deck: renderToStaticMarkup(createElement(PixelDocTypeIcon, { type: 'deck' })),
      canvas: renderToStaticMarkup(
        createElement(PixelDocTypeIcon, { type: 'canvas' }),
      ),
      asset: renderToStaticMarkup(
        createElement(PixelDocTypeIcon, { type: 'asset' }),
      ),
      monitor: renderToStaticMarkup(createElement(PixelMonitorIcon)),
    }

    expect(new Set(Object.values(rendered)).size).toBe(5)
  })
})
