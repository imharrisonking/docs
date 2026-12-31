import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '~/lib/utils'

export const badgeVariants = cva(
  'inline-flex shrink-0 items-center font-[family-name:var(--font-ui)] uppercase whitespace-nowrap',
  {
    variants: {
      variant: {
        draft:
          'h-5 gap-1.5 rounded-full bg-[var(--status-draft-bg)] px-2 text-[9.5px] tracking-[0.05em] text-[var(--status-draft)]',
        live:
          'h-5 gap-1.5 rounded-full bg-[var(--status-live-bg)] px-2 text-[9.5px] tracking-[0.05em] text-[var(--status-live)]',
        gated:
          'h-5 gap-1.5 rounded-full bg-[var(--status-gated-bg)] px-2 text-[9.5px] tracking-[0.05em] text-[var(--status-gated)]',
        type:
          'h-[19px] rounded-[4px] border border-[var(--border)] bg-[var(--surface)] px-1.5 text-[9px] tracking-[0.05em] text-[var(--muted-foreground)]',
        outline:
          'h-5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-2 text-[9px] tracking-[0.04em] text-[var(--muted-foreground)]',
      },
    },
    defaultVariants: {
      variant: 'outline',
    },
  },
)

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <span
      data-slot="badge"
      className={cn(badgeVariants({ variant }), className)}
      {...props}
    />
  )
}
