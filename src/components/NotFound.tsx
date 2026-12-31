import { Link } from '@tanstack/react-router'
import { PixelArrowLeftIcon } from '~/components/ui/pixel-icons'

export function NotFound() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--background)] px-5 py-16 text-[var(--foreground)]">
      <main className="w-full max-w-[380px] rounded-none border border-[var(--border)] bg-[var(--card)] p-7 shadow-[var(--sheet-shadow)]">
        <span
          aria-hidden="true"
          className="block font-[family-name:var(--font-ui)] text-[34px] leading-[0.85] text-[var(--primary)]"
        >
          *
        </span>
        <p className="mt-4 font-[family-name:var(--font-ui)] text-[9.5px] uppercase tracking-[0.07em] text-[var(--faint)]">
          404 · Not found
        </p>
        <h1 className="mt-1.5 font-serif text-[28px] font-normal leading-[1.12] tracking-[-0.02em] text-[var(--heading)]">
          Document not found
        </h1>
        <p className="mt-2 font-sans text-[14px] leading-relaxed text-[var(--muted-foreground)]">
          The document you requested does not exist or is no longer published.
        </p>
        <Link
          to="/"
          className="mt-6 inline-flex h-9 items-center gap-1.5 rounded-none bg-[var(--btn)] px-4 font-[family-name:var(--font-ui)] text-[10px] uppercase tracking-[0.06em] text-[var(--btn-ink)] transition-colors hover:bg-[var(--btn-hover)] focus-visible:outline-[1.5px] focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]"
        >
          <PixelArrowLeftIcon size={14} />
          <span>Back to docs</span>
        </Link>
      </main>
    </div>
  )
}
