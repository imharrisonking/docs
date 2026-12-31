import type { ComponentType, SVGProps } from 'react'
import { ArrowLeft } from 'pixelarticons/react/ArrowLeft.js'
import { Check } from 'pixelarticons/react/Check.js'
import { ChevronDown } from 'pixelarticons/react/ChevronDown.js'
import { ChevronRight } from 'pixelarticons/react/ChevronRight.js'
import { Close } from 'pixelarticons/react/Close.js'
import { Collapse } from 'pixelarticons/react/Collapse.js'
import { Copy } from 'pixelarticons/react/Copy.js'
import { Download } from 'pixelarticons/react/Download.js'
import { ExternalLink } from 'pixelarticons/react/ExternalLink.js'
import { Eye } from 'pixelarticons/react/Eye.js'
import { FileText } from 'pixelarticons/react/FileText.js'
import { Folder } from 'pixelarticons/react/Folder.js'
import { Grid2x22 } from 'pixelarticons/react/Grid2x22.js'
import { Lock } from 'pixelarticons/react/Lock.js'
import { Logout } from 'pixelarticons/react/Logout.js'
import { Monitor } from 'pixelarticons/react/Monitor.js'
import { Moon } from 'pixelarticons/react/Moon.js'
import { Presentation } from 'pixelarticons/react/Presentation.js'
import { Reload } from 'pixelarticons/react/Reload.js'
import { Scale } from 'pixelarticons/react/Scale.js'
import { Search } from 'pixelarticons/react/Search.js'
import { Settings2 } from 'pixelarticons/react/Settings2.js'
import { Sun } from 'pixelarticons/react/Sun.js'
import { WindowFrame } from 'pixelarticons/react/WindowFrame.js'
import { cn } from '~/lib/utils'

export type PixelIconProps = SVGProps<SVGSVGElement> & {
  size?: number
}

function createPixelIcon(
  Icon: ComponentType<SVGProps<SVGSVGElement>>,
  displayName: string,
) {
  function PixelIcon({ size = 14, className, ...props }: PixelIconProps) {
    return (
      <Icon
        width={size}
        height={size}
        shapeRendering="crispEdges"
        aria-hidden="true"
        className={cn('shrink-0', className)}
        {...props}
      />
    )
  }

  PixelIcon.displayName = displayName
  return PixelIcon
}

/** Chamfered 24×24 filled-rail sidebar icon matching pixelarticons v2 geometry. */
function PanelLeftFilled(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="24"
      height="24"
      fill="currentColor"
      xmlns="http://www.w3.org/2000/svg"
      {...props}
    >
      <path d="M4 4h16v2H4zm0 14h16v2H4zM2 6h6v12H2zm18 0h2v12h-2z" />
    </svg>
  )
}

export const PixelCopyIcon = createPixelIcon(Copy, 'PixelCopyIcon')
export const PixelDownloadIcon = createPixelIcon(Download, 'PixelDownloadIcon')
export const PixelMoreIcon = createPixelIcon(Settings2, 'PixelMoreIcon')
export const PixelSidebarIcon = createPixelIcon(
  PanelLeftFilled,
  'PixelSidebarIcon',
)
export const PixelEyeIcon = createPixelIcon(Eye, 'PixelEyeIcon')
export const PixelSearchIcon = createPixelIcon(Search, 'PixelSearchIcon')
export const PixelFolderIcon = createPixelIcon(Folder, 'PixelFolderIcon')
export const PixelDeckIcon = createPixelIcon(Presentation, 'PixelDeckIcon')
export const PixelCanvasIcon = createPixelIcon(WindowFrame, 'PixelCanvasIcon')
export const PixelDocIcon = createPixelIcon(FileText, 'PixelDocIcon')
export const PixelAssetIcon = createPixelIcon(Grid2x22, 'PixelAssetIcon')
export const PixelFullscreenIcon = createPixelIcon(Scale, 'PixelFullscreenIcon')
export const PixelExitFullscreenIcon = createPixelIcon(
  Collapse,
  'PixelExitFullscreenIcon',
)
export const PixelLockIcon = createPixelIcon(Lock, 'PixelLockIcon')
export const PixelCheckIcon = createPixelIcon(Check, 'PixelCheckIcon')
export const PixelCloseIcon = createPixelIcon(Close, 'PixelCloseIcon')
export const PixelChevronRightIcon = createPixelIcon(
  ChevronRight,
  'PixelChevronRightIcon',
)
export const PixelChevronDownIcon = createPixelIcon(
  ChevronDown,
  'PixelChevronDownIcon',
)
export const PixelExternalIcon = createPixelIcon(
  ExternalLink,
  'PixelExternalIcon',
)
export const PixelRefreshIcon = createPixelIcon(Reload, 'PixelRefreshIcon')
export const PixelLogoutIcon = createPixelIcon(Logout, 'PixelLogoutIcon')
export const PixelArrowLeftIcon = createPixelIcon(
  ArrowLeft,
  'PixelArrowLeftIcon',
)
export const PixelSunIcon = createPixelIcon(Sun, 'PixelSunIcon')
export const PixelMoonIcon = createPixelIcon(Moon, 'PixelMoonIcon')
export const PixelMonitorIcon = createPixelIcon(Monitor, 'PixelMonitorIcon')

/** Crisp 12×12 pixel sparkle icon matching Docs App v44 "Open in assistant" row. */
export function PixelSparkleIcon({
  size = 14,
  className,
  ...props
}: PixelIconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 12 12"
      fill="currentColor"
      shapeRendering="crispEdges"
      aria-hidden="true"
      className={cn('shrink-0', className)}
      {...props}
    >
      <path d="M5 1h2v3h1v1h3v2H8v1H7v3H5V8H4V7H1V5h3V4h1V1z" />
    </svg>
  )
}

/** Crisp 5×5 pixel brand asterisk matching Harrison's portfolio icon-light.ico / icon-dark.ico. */
export function PixelBrandLogo({
  size = 16,
  className,
  ...props
}: PixelIconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 5 5"
      fill="currentColor"
      shapeRendering="crispEdges"
      aria-hidden="true"
      className={cn('shrink-0', className)}
      {...props}
    >
      <path d="M2 0h1v2h1v1H3v2H2V3H1V2h1V0zM0 1h1v1H0V1zm4 0h1v1H4V1zM0 3h1v1H0V3zm4 0h1v1H4V3z" />
    </svg>
  )
}

export function PixelDocTypeIcon({
  type,
  ...props
}: PixelIconProps & { type: 'doc' | 'deck' | 'canvas' | 'asset' }) {
  if (type === 'deck') return <PixelDeckIcon {...props} />
  if (type === 'canvas') return <PixelCanvasIcon {...props} />
  if (type === 'asset') return <PixelAssetIcon {...props} />
  return <PixelDocIcon {...props} />
}
