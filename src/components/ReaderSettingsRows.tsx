import {
  SegmentedControl,
  ThemeSwitch,
} from '~/components/ui/portfolio-primitives'
import {
  READER_SIZE_DELTA_MAX,
  READER_SIZE_DELTA_MIN,
  type ReaderFont,
} from '~/lib/reader-prefs'
import type { ThemeMode } from '~/lib/theme'

export interface ReaderSettingsRowsProps {
  fontFamily: ReaderFont
  onChangeFont: (next: ReaderFont) => void
  sizeDelta: number
  sizePercent: number
  onChangeSizeDelta: (next: number) => void
  theme: ThemeMode
  onChangeTheme: (next: ThemeMode) => void
  soundsEnabled: boolean
  onChangeSounds: (next: 'on' | 'off') => void
}

/**
 * Shared global reader settings rows rendered in both the Portal `More`
 * popover and the Document `More` popover (Text, Size, Theme, Sounds).
 */
export function ReaderSettingsRows({
  fontFamily,
  onChangeFont,
  sizeDelta,
  sizePercent,
  onChangeSizeDelta,
  theme,
  onChangeTheme,
  soundsEnabled,
  onChangeSounds,
}: ReaderSettingsRowsProps) {
  return (
    <>
      <div className="flex items-center justify-between gap-2.5">
        <span className="font-[family-name:var(--font-ui)] text-[10.5px] uppercase tracking-[0.05em] text-[var(--muted-foreground)]">
          Text
        </span>
        <SegmentedControl
          ariaLabel="Font family"
          value={fontFamily}
          onChange={onChangeFont}
          options={[
            { value: 'sans', label: 'Sans' },
            { value: 'serif', label: 'Serif' },
          ]}
        />
      </div>

      <div className="flex items-center justify-between gap-2.5">
        <span className="font-[family-name:var(--font-ui)] text-[10.5px] uppercase tracking-[0.05em] text-[var(--muted-foreground)]">
          Size
        </span>
        <div
          role="group"
          aria-label="Font size"
          className="inline-flex items-center gap-0.5 rounded-full border border-[var(--border)] bg-[var(--surface)] p-0.5"
        >
          <button
            type="button"
            onClick={() => onChangeSizeDelta(sizeDelta - 1)}
            disabled={sizeDelta <= READER_SIZE_DELTA_MIN}
            aria-label="Decrease font size"
            className="inline-flex h-6 cursor-pointer items-center justify-center rounded-full px-2 font-[family-name:var(--font-ui)] text-[10px] text-[var(--muted-foreground)] transition-colors hover:text-[var(--heading)] disabled:opacity-40"
          >
            A−
          </button>
          <button
            type="button"
            onClick={() => onChangeSizeDelta(0)}
            aria-label="Reset font size to 100%"
            className="inline-flex h-6 cursor-pointer items-center justify-center rounded-full bg-[var(--card)] px-2 font-[family-name:var(--font-ui)] text-[10px] tabular-nums text-[var(--heading)] shadow-[0_1px_2px_rgba(0,0,0,0.08)]"
          >
            {sizePercent}%
          </button>
          <button
            type="button"
            onClick={() => onChangeSizeDelta(sizeDelta + 1)}
            disabled={sizeDelta >= READER_SIZE_DELTA_MAX}
            aria-label="Increase font size"
            className="inline-flex h-6 cursor-pointer items-center justify-center rounded-full px-2 font-[family-name:var(--font-ui)] text-[10px] text-[var(--muted-foreground)] transition-colors hover:text-[var(--heading)] disabled:opacity-40"
          >
            A+
          </button>
        </div>
      </div>

      <div className="flex items-center justify-between gap-2.5">
        <span className="font-[family-name:var(--font-ui)] text-[10.5px] uppercase tracking-[0.05em] text-[var(--muted-foreground)]">
          Theme
        </span>
        <ThemeSwitch value={theme} onChange={onChangeTheme} />
      </div>

      <div className="flex items-center justify-between gap-2.5">
        <span className="font-[family-name:var(--font-ui)] text-[10.5px] uppercase tracking-[0.05em] text-[var(--muted-foreground)]">
          Sounds
        </span>
        <SegmentedControl
          ariaLabel="Interface sounds"
          value={soundsEnabled ? 'on' : 'off'}
          onChange={onChangeSounds}
          options={[
            { value: 'on', label: 'On' },
            { value: 'off', label: 'Off' },
          ]}
        />
      </div>
    </>
  )
}
