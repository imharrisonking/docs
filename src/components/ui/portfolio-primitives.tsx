import { Link } from '@tanstack/react-router'
import * as React from 'react'
import { Badge } from '~/components/ui/badge'
import { Button, buttonVariants, type ButtonProps } from '~/components/ui/button'
import {
  PixelBrandLogo,
  PixelLockIcon,
  PixelMonitorIcon,
  PixelMoonIcon,
  PixelSunIcon,
} from '~/components/ui/pixel-icons'
import { useDocSounds, useDocSoundsPref } from '~/lib/doc-sounds'
import type { DocStatus, DocType } from '~/lib/docs'
import { getAssetFormatLabel } from '~/lib/docs'
import type { ThemeMode } from '~/lib/theme'
import { cn } from '~/lib/utils'

/** Strict 0px Departure Mono keycap hint inside buttons (8.5px). */
export function Kbd({
  children,
  variant = 'default',
  className,
}: {
  children: React.ReactNode
  variant?: 'default' | 'inverted' | 'danger'
  className?: string
}) {
  return (
    <kbd
      className={cn(
        'inline-flex h-[17px] min-w-[17px] items-center justify-center rounded-none px-1 font-[family-name:var(--font-ui)] text-[8.5px] leading-none tracking-[0.02em] transition-colors duration-120',
        variant === 'default' &&
          'border border-[var(--border)] bg-[var(--surface)] text-[var(--faint)]',
        variant === 'inverted' &&
          'border border-transparent bg-white/16 text-current dark:bg-black/22',
        variant === 'danger' &&
          'border border-transparent bg-[var(--destructive-kbd)] text-[var(--destructive)]',
        className,
      )}
    >
      {children}
    </kbd>
  )
}

export const pillButtonVariants = buttonVariants
export type PillButtonProps = ButtonProps
export const PillButton = Button

export interface SegmentedOption<T extends string> {
  value: T
  label: string
  kbd?: string
}

/**
 * Strict 0px Swiss segmented toggle. Active text stays neutral on `--card`
 * with a 1px hairline border, reserving accent color for focus and progress.
 */
export function SegmentedControl<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
  size = 'sm',
  className,
}: {
  value: T
  options: ReadonlyArray<SegmentedOption<T>>
  onChange: (next: T) => void
  ariaLabel: string
  size?: 'sm' | 'md'
  className?: string
}) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      data-slot="segmented-control"
      className={cn(
        'inline-flex items-center rounded-none border border-[var(--border)] bg-[var(--surface)] p-0.5',
        className,
      )}
    >
      {options.map((opt) => {
        const active = opt.value === value
        return (
          <button
            key={opt.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(opt.value)}
            className={cn(
              'inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-none font-[family-name:var(--font-ui)] text-[9.5px] uppercase tracking-[0.04em] whitespace-nowrap transition-colors',
              'focus-visible:outline-[1.5px] focus-visible:outline-offset-1 focus-visible:outline-[var(--primary)]',
              size === 'sm' ? 'h-[22px] px-2' : 'h-7 px-3',
              active
                ? 'bg-[var(--card)] text-[var(--heading)] shadow-[inset_0_0_0_1px_var(--border)]'
                : 'text-[var(--muted-foreground)] hover:text-[var(--heading)]',
            )}
          >
            <span>{opt.label}</span>
            {opt.kbd ? <Kbd>{opt.kbd}</Kbd> : null}
          </button>
        )
      })}
    </div>
  )
}

/**
 * Canonical 5-state document status badge built on shadcn `Badge` (0px corners,
 * 50% status dot exception per v44).
 */
export function StatusBadge({
  status,
  showLock = false,
  className,
}: {
  status: DocStatus
  showLock?: boolean
  className?: string
}) {
  const tone =
    status === 'draft'
      ? 'draft'
      : status === 'passcode' || status === 'email'
        ? 'gated'
        : 'live'

  return (
    <Badge
      variant={tone}
      data-slot="status-badge"
      data-tone={tone}
      className={className}
    >
      {showLock && status === 'passcode' ? (
        <PixelLockIcon size={12} />
      ) : (
        <span
          aria-hidden="true"
          className="h-[5px] w-[5px] shrink-0 rounded-full bg-current"
        />
      )}
      <span>{status}</span>
    </Badge>
  )
}

export function StatusDot({
  status,
  className,
}: {
  status: DocStatus
  className?: string
}) {
  const color =
    status === 'draft'
      ? 'bg-[var(--status-draft)]'
      : status === 'passcode' || status === 'email'
        ? 'bg-[var(--status-gated)]'
        : 'bg-[var(--status-live)]'

  return (
    <span
      title={status}
      aria-hidden="true"
      className={cn('h-1.5 w-1.5 shrink-0 rounded-full', color, className)}
    />
  )
}

/** Compact 0px keycap document type badge (.cmd-type). */
export function TypeBadge({
  type,
  assetFormat,
  className,
}: {
  type: DocType
  assetFormat?: string
  className?: string
}) {
  const label =
    type === 'asset' ? getAssetFormatLabel(assetFormat) : type.toUpperCase()

  return (
    <Badge variant="type" data-slot="type-badge" className={className}>
      {label}
    </Badge>
  )
}

/**
 * 0px Intensity-ramp progress/metric bar: sky -> cobalt in light mode,
 * white -> amber -> signal orange in dark mode. Bar width carries the value.
 */
export function IntensityMeter({
  value,
  max,
  className,
}: {
  value: number
  max: number
  className?: string
}) {
  const pct = max > 0 ? Math.min(100, Math.max(4, (value / max) * 100)) : 0
  const spanPct = pct > 0 ? Math.round((100 / pct) * 100) : 100
  return (
    <div
      data-slot="intensity-meter"
      className={cn('intensity-meter-track', className)}
    >
      <span
        className="intensity-meter-fill"
        style={
          {
            width: `${pct}%`,
            '--meter-span': `${spanPct}%`,
          } as React.CSSProperties
        }
      />
    </div>
  )
}

const THEME_OPTIONS: ReadonlyArray<{
  id: ThemeMode
  label: string
  renderIcon: (size: number) => React.ReactNode
}> = [
  {
    id: 'light',
    label: 'Light',
    renderIcon: (size) => <PixelSunIcon size={size} />,
  },
  {
    id: 'dark',
    label: 'Dark',
    renderIcon: (size) => <PixelMoonIcon size={size} />,
  },
  {
    id: 'system',
    label: 'System',
    renderIcon: (size) => <PixelMonitorIcon size={size} />,
  },
]

/**
 * 1-bit 0px 3-way Light / Dark / System switcher (Docs App v44):
 * - 1px solid ink border (`--ts-border`)
 * - Sliding solid-ink thumb (`--ts-thumb`, 30×30px default or 26×26px compact)
 * - Active icon inverts to `--ts-thumb-ink`
 */
export function ThemeSwitch({
  value,
  onChange,
  size = 'md',
  className,
}: {
  value: ThemeMode
  onChange: (next: ThemeMode) => void
  size?: 'sm' | 'md'
  className?: string
}) {
  const activeIndex = Math.max(
    0,
    THEME_OPTIONS.findIndex((opt) => opt.id === value),
  )
  const cellPx = size === 'sm' ? 26 : 30
  const iconSize = size === 'sm' ? 13 : 14

  return (
    <div
      role="group"
      aria-label="Color theme"
      data-slot="theme-switch"
      style={{
        gridTemplateColumns: `repeat(3, ${cellPx}px)`,
        height: `${cellPx}px`,
      }}
      className={cn(
        'relative inline-grid shrink-0 rounded-none border border-[var(--ts-border)] bg-[var(--card)]',
        className,
      )}
    >
      <span
        aria-hidden="true"
        style={{
          width: `${cellPx}px`,
          height: `${cellPx - 2}px`,
          transform: `translateX(${activeIndex * cellPx}px)`,
        }}
        className="pointer-events-none absolute top-0 left-0 bg-[var(--ts-thumb)] transition-transform duration-180 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
      />
      {THEME_OPTIONS.map((opt) => {
        const active = value === opt.id
        return (
          <button
            key={opt.id}
            type="button"
            aria-label={`Switch to ${opt.label} theme`}
            aria-pressed={active}
            title={`${opt.label} theme`}
            onClick={() => {
              if (opt.id !== value) onChange(opt.id)
            }}
            className={cn(
              'relative z-10 inline-flex h-full w-full cursor-pointer items-center justify-center border-0 bg-transparent transition-colors duration-120 focus-visible:outline-[1.5px] focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]',
              active
                ? 'text-[var(--ts-thumb-ink)]'
                : 'text-[var(--heading)] hover:text-[var(--primary)]',
            )}
          >
            {opt.renderIcon(iconSize)}
          </button>
        )
      })}
    </div>
  )
}

export const MAIN_SITE_URL = 'https://harrisonk.ing'

/**
 * Square 32×32px 0px pixel brand logo link:
 * - On document pages (default, no `href`): navigates back to `/` and plays `book-flip-3`.
 * - On the portal (`href={MAIN_SITE_URL}`): links out to `https://harrisonk.ing`.
 */
export function BrandStarLink({
  href,
  size = 15,
  className,
}: {
  href?: string
  size?: number
  className?: string
}) {
  const [soundsEnabled] = useDocSoundsPref()
  const { playBookFlipBack } = useDocSounds(soundsEnabled)
  const sharedClass = cn(
    'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-none border-0 bg-transparent text-[var(--primary)] transition-[background-color,color,opacity] duration-150 hover:bg-[var(--accent-wash)] focus-visible:outline-[1.5px] focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]',
    className,
  )

  if (href) {
    return (
      <a
        href={href}
        aria-label="Harrison King"
        title="harrisonk.ing"
        className={sharedClass}
      >
        <PixelBrandLogo size={size} />
      </a>
    )
  }

  return (
    <Link
      to="/"
      aria-label="Back to documents"
      title="Documents"
      onClick={(event) => {
        if (
          !event.metaKey &&
          !event.ctrlKey &&
          !event.shiftKey &&
          !event.altKey &&
          event.button === 0
        ) {
          playBookFlipBack()
        }
      }}
      className={sharedClass}
    >
      <PixelBrandLogo size={size} />
    </Link>
  )
}
