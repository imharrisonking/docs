import { Link } from '@tanstack/react-router'
import * as React from 'react'
import { AnimatedBackground } from '~/components/ui/animated-background'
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

/** Compact Departure Mono keycap hint inside pill buttons (8.5px). */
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
        'inline-flex h-[17px] min-w-[17px] items-center justify-center rounded-[4px] px-1 font-[family-name:var(--font-ui)] text-[8.5px] leading-none tracking-[0.02em]',
        variant === 'default' &&
          'border border-[var(--border)] bg-[var(--surface)] text-[var(--faint)]',
        variant === 'inverted' &&
          'border border-transparent bg-white/16 text-current dark:bg-black/18',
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
 * Rounded 999px segmented toggle. Active text stays neutral on a subtle
 * selected surface, reserving accent color for focus and progress.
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
        'inline-flex items-center rounded-full border border-[var(--border)] bg-[var(--surface)] p-0.5',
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
              'inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-full font-[family-name:var(--font-ui)] text-[10px] uppercase tracking-[0.04em] whitespace-nowrap transition-colors',
              'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--primary)]',
              size === 'sm' ? 'h-6 px-2.5' : 'h-7 px-3',
              active
                ? 'bg-[var(--card)] text-[var(--heading)] shadow-[0_0_0_1px_var(--border),0_1px_2px_rgba(10,10,10,0.06)]'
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
 * Canonical 5-state document status badge built on shadcn `Badge`:
 * - draft -> amber
 * - public / unlisted -> emerald
 * - passcode / email -> violet (with pixel lock icon when showLock is true)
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
        <PixelLockIcon size={14} />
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

/** Compact CMD-style keycap document type badge (.cmd-type) built on shadcn `Badge`. */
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
 * Intensity-ramp progress/metric bar: sky -> cobalt in light mode,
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
 * 3-way Light / Dark / System icon switcher ported from `../portfolio`
 * (`AnimatedBackground` spring pill) upgraded with crisp pixel icons.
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
  const [mounted, setMounted] = React.useState(false)

  React.useEffect(() => {
    setMounted(true)
  }, [])

  const btnSizeClass = size === 'sm' ? 'h-6 w-6' : 'h-7 w-7'
  const iconSize = size === 'sm' ? 14 : 16

  if (!mounted) {
    return (
      <div
        role="group"
        aria-label="Color theme"
        data-slot="theme-switch"
        className={cn(
          'inline-flex items-center gap-0.5 rounded-[9px] border border-[var(--border)] bg-[var(--surface)] p-0.5',
          className,
        )}
      >
        {THEME_OPTIONS.map((opt) => (
          <button
            key={opt.id}
            type="button"
            disabled
            aria-label={`Switch to ${opt.label} theme`}
            className={cn(
              'inline-flex items-center justify-center rounded-[7px] text-[var(--muted-foreground)] transition-colors duration-100',
              btnSizeClass,
            )}
          >
            {opt.renderIcon(iconSize)}
          </button>
        ))}
      </div>
    )
  }

  return (
    <div
      role="group"
      aria-label="Color theme"
      data-slot="theme-switch"
      className={cn(
        'inline-flex items-center gap-0.5 rounded-[9px] border border-[var(--border)] bg-[var(--surface)] p-0.5',
        className,
      )}
    >
      <AnimatedBackground
        className="pointer-events-none rounded-[7px] bg-[var(--accent-wash-strong)] shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--primary)_24%,transparent)]"
        defaultValue={value}
        transition={{
          type: 'spring',
          bounce: 0,
          duration: 0.2,
        }}
        enableHover={false}
        onValueChange={(id) => {
          if (
            (id === 'light' || id === 'dark' || id === 'system') &&
            id !== value
          ) {
            onChange(id)
          }
        }}
      >
        {THEME_OPTIONS.map((opt) => (
          <button
            key={opt.id}
            type="button"
            data-id={opt.id}
            aria-label={`Switch to ${opt.label} theme`}
            aria-pressed={value === opt.id}
            title={`${opt.label} theme`}
            className={cn(
              'inline-flex cursor-pointer items-center justify-center rounded-[7px] text-[var(--muted-foreground)] transition-colors duration-100 hover:text-[var(--heading)] data-[checked=true]:text-[var(--primary)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--primary)]',
              btnSizeClass,
            )}
          >
            {opt.renderIcon(iconSize)}
          </button>
        ))}
      </AnimatedBackground>
    </div>
  )
}

export const MAIN_SITE_URL = 'https://harrisonk.ing'

/**
 * Pixel brand logo:
 * - On document pages (default, no `href`): navigates back to the subdomain
 *   homepage (`/`) via SPA `<Link>` and plays `book-flip-3`.
 * - On the subdomain homepage (`href={MAIN_SITE_URL}`): links out to the main
 *   portfolio domain (`https://harrisonk.ing`).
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
    'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-transparent bg-transparent text-[var(--primary)] transition-[background-color,color,opacity] duration-150 hover:bg-[var(--surface)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]',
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
