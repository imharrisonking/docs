import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '~/lib/utils'

export const buttonVariants = cva(
  [
    'inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-none border font-[family-name:var(--font-ui)] text-[10px] uppercase tracking-[0.05em] whitespace-nowrap transition-[background-color,border-color,color,opacity] duration-150',
    'focus-visible:outline-[1.5px] focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]',
    'disabled:pointer-events-none disabled:opacity-50',
  ].join(' '),
  {
    variants: {
      variant: {
        default:
          'border-[var(--border)] bg-[var(--card)] text-[var(--heading)] hover:border-[color-mix(in_srgb,var(--primary)_45%,transparent)] hover:bg-[var(--surface)]',
        solid:
          'border-[var(--btn)] bg-[var(--btn)] text-[var(--btn-ink)] hover:border-[var(--btn-hover)] hover:bg-[var(--btn-hover)]',
        primary:
          'border-transparent bg-[var(--primary)] text-[var(--primary-foreground)] hover:opacity-90',
        accent:
          'border-[color-mix(in_srgb,var(--primary)_28%,transparent)] bg-[var(--accent-wash)] text-[var(--primary)] hover:bg-[var(--accent-wash-strong)]',
        danger:
          'border-[var(--destructive-border)] bg-[var(--destructive-bg)] text-[var(--destructive)] hover:border-[rgba(229,72,77,0.42)] hover:bg-[rgba(229,72,77,0.18)]',
        ghost:
          'border-transparent bg-transparent text-[var(--heading)] hover:text-[var(--primary)] [&:hover_kbd]:bg-[var(--accent-wash)] [&:hover_kbd]:text-[var(--primary)] [&:hover_kbd]:border-transparent',
        'glass-light':
          'border-black/15 bg-white/80 text-[#000000] shadow-[var(--popover-shadow)] backdrop-blur-[12px] backdrop-saturate-150 hover:border-black/30 hover:bg-white/95',
      },
      size: {
        sm: 'h-[30px] px-2.5',
        md: 'h-8 px-3',
        lg: 'h-[42px] px-4 text-[10px]',
        icon: 'h-8 w-8 p-0',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'md',
    },
  },
)

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, type = 'button', ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      data-slot="button"
      data-cursor={variant === 'danger' ? 'danger' : undefined}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  ),
)
Button.displayName = 'Button'
