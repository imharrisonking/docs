import {
  ErrorComponent,
  Link,
  rootRouteId,
  useMatch,
  useRouter,
} from '@tanstack/react-router'
import type { ErrorComponentProps } from '@tanstack/react-router'
import { PixelArrowLeftIcon } from '~/components/ui/pixel-icons'
import { PillButton } from '~/components/ui/portfolio-primitives'

export function DefaultCatchBoundary({ error }: ErrorComponentProps) {
  const router = useRouter()
  const isRoot = useMatch({
    strict: false,
    select: (state) => state.id === rootRouteId,
  })

  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--background)] px-5 py-16 text-[var(--foreground)]">
      <main className="w-full max-w-[520px] rounded-[14px] border border-[var(--border)] bg-[var(--surface)] p-7 shadow-[var(--sheet-shadow)]">
        <span
          aria-hidden="true"
          className="block font-[family-name:var(--font-ui)] text-[34px] leading-[0.85] text-[var(--destructive)]"
        >
          *
        </span>
        <p className="mt-4 font-[family-name:var(--font-ui)] text-[9.5px] uppercase tracking-[0.07em] text-[var(--destructive)]">
          Unexpected error
        </p>
        <div className="mt-3 overflow-auto rounded-[10px] border border-[var(--border)] bg-[var(--card)] p-4 text-xs">
          <ErrorComponent error={error} />
        </div>
        <div className="mt-5 flex flex-wrap items-center gap-2">
          <PillButton variant="solid" onClick={() => router.invalidate()}>
            Try again
          </PillButton>
          {!isRoot ? (
            <Link
              to="/"
              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--card)] px-3 font-[family-name:var(--font-ui)] text-[9.5px] uppercase tracking-[0.05em] text-[var(--heading)] hover:bg-[var(--surface-hover)]"
            >
              <PixelArrowLeftIcon size={14} />
              <span>All documents</span>
            </Link>
          ) : null}
        </div>
      </main>
    </div>
  )
}
