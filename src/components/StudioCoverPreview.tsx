import type { DocMeta } from '~/lib/docs'
import { getAssetFormatLabel } from '~/lib/docs'

function formatCoverDate(raw?: string): string {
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

export interface StudioCoverPreviewProps {
  doc: DocMeta
  onClick?: () => void
}

/**
 * Docs App v44 16:9 strict 0px type-aware live miniature cover previews
 * for the `/studio` inspector (`doc`, `deck`, `canvas`, `asset`),
 * replacing the legacy orange placeholder box.
 */
export function StudioCoverPreview({ doc, onClick }: StudioCoverPreviewProps) {
  const dateLabel = formatCoverDate(doc.date)
  const slugSegment = doc.slug.split('/')[0]?.toUpperCase() || 'DOCUMENT'

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Preview ${doc.title}`}
      className="group relative aspect-video w-full cursor-pointer overflow-hidden rounded-none border border-[var(--border)] bg-[var(--surface)] p-0 text-left transition-colors duration-140 hover:border-[var(--border-strong)] focus-visible:outline-[1.5px] focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]"
    >
      {doc.type === 'deck' ? (
        <div className="flex h-full w-full flex-col justify-between bg-[var(--card)] p-4">
          <div className="flex items-center justify-between font-[family-name:var(--font-ui)] text-[7.5px] uppercase tracking-[0.08em] text-[var(--faint)]">
            <span>
              <em className="not-italic text-[var(--primary)]">01</em> · SLIDE
              COVER
            </span>
            <span>{dateLabel}</span>
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="truncate font-sans text-[19px] font-bold leading-[1.04] tracking-[-0.04em] text-[var(--heading)]">
              {doc.title}
            </div>
            <div className="line-clamp-2 font-sans text-[9px] leading-[1.4] text-[var(--muted-foreground)]">
              {doc.description ||
                'Interactive HTML presentation deck with full-screen slide controls.'}
            </div>
            <div className="mt-1 grid grid-cols-3 gap-1.5">
              <div className="flex flex-col gap-0.5 border border-[var(--primary)] bg-[var(--accent-wash)] px-1.5 py-1">
                <span className="font-[family-name:var(--font-ui)] text-[6px] uppercase text-[var(--primary)]">
                  Format
                </span>
                <b className="font-sans text-[9.5px] font-semibold leading-none text-[var(--heading)]">
                  HTML Deck
                </b>
              </div>
              <div className="flex flex-col gap-0.5 border border-[var(--border)] bg-[var(--surface)] px-1.5 py-1">
                <span className="font-[family-name:var(--font-ui)] text-[6px] uppercase text-[var(--faint)]">
                  Stage
                </span>
                <b className="font-sans text-[9.5px] font-semibold leading-none text-[var(--heading)]">
                  Full screen
                </b>
              </div>
              <div className="flex flex-col gap-0.5 border border-[var(--border)] bg-[var(--surface)] px-1.5 py-1">
                <span className="font-[family-name:var(--font-ui)] text-[6px] uppercase text-[var(--faint)]">
                  Status
                </span>
                <b className="font-sans text-[9.5px] font-semibold capitalize leading-none text-[var(--heading)]">
                  {doc.status}
                </b>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-[var(--border)] pt-1.5 font-[family-name:var(--font-ui)] text-[7px] uppercase text-[var(--faint)]">
            <span>Harrison King</span>
            <span>Deck preview</span>
          </div>
        </div>
      ) : doc.type === 'canvas' ? (
        <div className="relative grid h-full w-full grid-cols-[1.1fr_0.9fr] grid-rows-[1fr_0.85fr] gap-[7px] bg-[#e9e9ec] p-3 dark:bg-[#101012]">
          <div className="row-span-2 flex flex-col gap-1 overflow-hidden border border-[var(--border)] bg-[var(--card)] px-2 py-1.5">
            <span className="truncate font-[family-name:var(--font-ui)] text-[6px] uppercase tracking-[0.06em] text-[var(--faint)]">
              Canvas · {doc.title}
            </span>
            <div className="mt-0.5 font-sans text-[22px] font-bold leading-[0.9] tracking-[-0.05em] text-[var(--heading)]">
              Aa
            </div>
            <div className="mt-1 flex flex-col gap-[3px]">
              <i className="block h-[2.5px] w-[92%] bg-[var(--border)]" />
              <i className="block h-[2.5px] w-[78%] bg-[var(--border)]" />
              <i className="block h-[2.5px] w-[86%] bg-[var(--border)]" />
              <i className="block h-[2.5px] w-[64%] bg-[var(--border)]" />
            </div>
            <div className="mt-auto flex items-center gap-1 pt-1">
              <span className="bg-[var(--heading)] px-1 py-0.5 font-[family-name:var(--font-ui)] text-[6px] text-[var(--background)]">
                0PX
              </span>
              <span className="bg-[var(--accent-wash)] px-1 py-0.5 font-[family-name:var(--font-ui)] text-[6px] text-[var(--primary)]">
                LIVE
              </span>
            </div>
          </div>

          <div className="flex flex-col gap-1.5 overflow-hidden border border-[var(--border)] bg-[var(--card)] px-2 py-1.5">
            <span className="font-[family-name:var(--font-ui)] text-[6px] uppercase tracking-[0.06em] text-[var(--faint)]">
              Palette
            </span>
            <div className="flex h-4 border border-[var(--border)]">
              <span className="w-[38%] bg-white" />
              <span className="w-[24%] bg-black" />
              <span className="w-[19%] bg-[#2450ff]" />
              <span className="w-[19%] bg-[#f5a623]" />
            </div>
          </div>

          <div className="flex flex-col gap-1 overflow-hidden border border-[var(--border)] bg-[var(--card)] px-2 py-1.5">
            <span className="font-[family-name:var(--font-ui)] text-[6px] uppercase tracking-[0.06em] text-[var(--faint)]">
              Tokens
            </span>
            <div className="font-sans text-[10px] font-semibold tracking-[-0.02em] text-[var(--heading)]">
              Copy → Copied
            </div>
          </div>

          <span className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 border border-[var(--border)] bg-[var(--card)] px-2 py-0.5 font-[family-name:var(--font-ui)] text-[6.5px] text-[var(--heading)]">
            ‹ live canvas ›
          </span>
        </div>
      ) : doc.type === 'asset' ? (
        <div className="flex h-full w-full gap-2.5 bg-[var(--card)] p-3">
          <div className="flex min-w-0 flex-1 flex-col overflow-hidden border border-[var(--border)] bg-[var(--surface)]">
            <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--card)] px-2 py-1">
              <span className="truncate font-mono text-[8px] font-medium text-[var(--heading)]">
                {doc.sourceFilenames?.[0] || doc.title}
              </span>
              <span className="shrink-0 font-[family-name:var(--font-ui)] text-[6.5px] uppercase text-[var(--primary)]">
                {getAssetFormatLabel(doc.assetFormat)}
              </span>
            </div>
            <div className="flex flex-1 flex-col justify-center gap-1 px-2 py-1.5 font-mono text-[7.5px] leading-[1.35]">
              <div>
                <span className="text-[var(--faint)]">01 </span>
                <span className="text-[var(--code-kw)]">export function </span>
                <span className="text-[var(--heading)]">Asset</span>
                <span className="text-[var(--muted-foreground)]">() {'{'}</span>
              </div>
              <div>
                <span className="text-[var(--faint)]">02 </span>
                <span className="text-[var(--muted-foreground)]">  type: </span>
                <span className="text-[var(--code-str)]">
                  &quot;{getAssetFormatLabel(doc.assetFormat)}&quot;
                </span>
              </div>
              <div>
                <span className="text-[var(--faint)]">03 </span>
                <span className="text-[var(--muted-foreground)]">  radius: </span>
                <span className="text-[var(--code-num)]">0</span>
                <span className="text-[var(--faint)]">, // swiss</span>
              </div>
              <div>
                <span className="text-[var(--faint)]">04 </span>
                <span className="text-[var(--muted-foreground)]">{'}'}</span>
              </div>
            </div>
          </div>

          <div
            aria-hidden="true"
            className="flex w-6 shrink-0 flex-col items-end justify-center gap-[4px] border-l border-[var(--border)] pr-1"
          >
            {Array.from({ length: 12 }, (_, idx) => (
              <i
                key={idx}
                className={
                  idx === 3
                    ? 'block h-[2px] w-3 bg-[var(--primary)]'
                    : idx % 3 === 0
                      ? 'block h-px w-2.5 bg-[var(--heading)]'
                      : 'block h-px w-1.5 bg-[var(--border-strong)]'
                }
              />
            ))}
          </div>
        </div>
      ) : (
        /* Markdown Doc miniature preview */
        <div className="flex h-full w-full flex-col bg-[var(--surface)]">
          <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--card)] px-2.5 py-1.5">
            <b className="max-w-[58%] truncate font-sans text-[8px] font-semibold leading-none text-[var(--heading)]">
              {doc.title}
            </b>
            <div className="flex gap-1.5 font-[family-name:var(--font-ui)] text-[6.5px] uppercase leading-none text-[var(--faint)]">
              <span>.MD</span>
              <span>MORE</span>
            </div>
          </div>

          <div className="grid min-h-0 flex-1 grid-cols-[1fr_20px] gap-2 px-3 pt-2 pr-2">
            <div className="flex flex-col gap-1 overflow-hidden border border-b-0 border-[var(--border)] bg-[var(--card)] px-3.5 pt-2.5 pb-2">
              <span className="font-[family-name:var(--font-ui)] text-[6.5px] uppercase leading-none tracking-[0.08em] text-[var(--primary)]">
                {slugSegment} · DOC
              </span>
              <div className="truncate font-serif text-[16px] font-normal leading-[1.08] tracking-[-0.02em] text-[var(--heading)]">
                {doc.title}
              </div>
              <div className="line-clamp-1 font-serif text-[8px] leading-[1.45] text-[var(--muted-foreground)]">
                {doc.description ||
                  'Editorial document with Vernier ruler and Lightbox figures.'}
              </div>
              <div className="my-0.5 border-y border-[var(--border)] py-1 font-[family-name:var(--font-ui)] text-[6px] uppercase leading-none tracking-[0.05em] text-[var(--faint)]">
                Harrison King · {dateLabel}
              </div>
              <div className="mt-0.5 flex items-baseline gap-1 font-sans text-[8.5px] font-semibold leading-[1.2] text-[var(--heading)]">
                <em className="font-[family-name:var(--font-ui)] text-[6.5px] not-italic text-[var(--primary)]">
                  01
                </em>
                <span>Overview</span>
              </div>
              <div className="mt-0.5 flex flex-col gap-[3px]">
                <i className="block h-[2.5px] w-[92%] bg-[var(--border)]" />
                <i className="block h-[2.5px] w-[84%] bg-[var(--border)]" />
                <i className="block h-[2.5px] w-[70%] bg-[var(--border)]" />
              </div>
            </div>

            <div
              aria-hidden="true"
              className="flex flex-col items-end gap-[3.5px] pt-1"
            >
              {Array.from({ length: 14 }, (_, idx) => (
                <i
                  key={idx}
                  className={
                    idx === 0
                      ? 'block h-[1.5px] w-3 bg-[var(--primary)]'
                      : idx % 4 === 0
                        ? 'block h-px w-2.5 bg-[var(--heading)]'
                        : 'block h-px w-1.5 bg-[var(--border-strong)]'
                  }
                />
              ))}
            </div>
          </div>
        </div>
      )}
    </button>
  )
}
