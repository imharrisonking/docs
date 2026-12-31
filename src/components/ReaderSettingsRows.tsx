import {
  SegmentedControl,
  ThemeSwitch,
} from '~/components/ui/portfolio-primitives'
import {
  READER_SIZE_DELTA_MAX,
  READER_SIZE_DELTA_MIN,
  type ReaderWidth,
} from '~/lib/reader-prefs'
import type { ThemeMode } from '~/lib/theme'

export interface ReaderSettingsRowsProps {
  sheetWidth: ReaderWidth
  onChangeWidth: (next: ReaderWidth) => void
  sizeDelta: number
  sizePercent: number
  onChangeSizeDelta: (next: number) => void
  theme: ThemeMode
  onChangeTheme: (next: ThemeMode) => void
  soundsEnabled: boolean
  onChangeSounds: (next: 'on' | 'off') => void
}

/**
 * Shared reader settings rows rendered in the Document `More` popover
 * (Width: Normal | Wide, Size: A− | % | A+, Theme: 1-bit switch, Sounds: On | Off).
 */
export function ReaderSettingsRows({
  sheetWidth,
  onChangeWidth,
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
        <span className="font-[family-name:var(--font-ui)] text-[10px] uppercase tracking-[0.05em] text-[var(--muted-foreground)]">
          Width
        </span>
        <SegmentedControl
          ariaLabel="Sheet width"
          value={sheetWidth}
          onChange={onChangeWidth}
          options={[
            { value: 'normal', label: 'Normal' },
            { value: 'wide', label: 'Wide' },
          ]}
        />
      </div>

      <div className="flex items-center justify-between gap-2.5">
        <span className="font-[family-name:var(--font-ui)] text-[10px] uppercase tracking-[0.05em] text-[var(--muted-foreground)]">
          Size
        </span>
        <div
          role="group"
          aria-label="Font size"
          className="inline-flex items-center gap-0.5 rounded-none border border-[var(--border)] bg-[var(--surface)] p-0.5"
        >
          <button
            type="button"
            onClick={() => onChangeSizeDelta(sizeDelta - 1)}
            disabled={sizeDelta <= READER_SIZE_DELTA_MIN}
            aria-label="Decrease font size"
            className="inline-flex h-[22px] cursor-pointer items-center justify-center rounded-none px-2 font-[family-name:var(--font-ui)] text-[9.5px] text-[var(--muted-foreground)] transition-colors hover:text-[var(--heading)] disabled:opacity-40"
          >
            A−
          </button>
          <button
            type="button"
            onClick={() => onChangeSizeDelta(0)}
            aria-label="Reset font size to 100%"
            className="inline-flex h-[22px] cursor-pointer items-center justify-center rounded-none bg-[var(--card)] px-2 font-[family-name:var(--font-ui)] text-[9.5px] tabular-nums text-[var(--heading)] shadow-[inset_0_0_0_1px_var(--border)]"
          >
            {sizePercent}%
          </button>
          <button
            type="button"
            onClick={() => onChangeSizeDelta(sizeDelta + 1)}
            disabled={sizeDelta >= READER_SIZE_DELTA_MAX}
            aria-label="Increase font size"
            className="inline-flex h-[22px] cursor-pointer items-center justify-center rounded-none px-2 font-[family-name:var(--font-ui)] text-[9.5px] text-[var(--muted-foreground)] transition-colors hover:text-[var(--heading)] disabled:opacity-40"
          >
            A+
          </button>
        </div>
      </div>

      <div className="flex items-center justify-between gap-2.5">
        <span className="font-[family-name:var(--font-ui)] text-[10px] uppercase tracking-[0.05em] text-[var(--muted-foreground)]">
          Theme
        </span>
        <ThemeSwitch value={theme} onChange={onChangeTheme} size="sm" />
      </div>

      <div className="flex items-center justify-between gap-2.5">
        <span className="font-[family-name:var(--font-ui)] text-[10px] uppercase tracking-[0.05em] text-[var(--muted-foreground)]">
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
