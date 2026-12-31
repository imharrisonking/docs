import * as React from 'react'
import { cn } from '~/lib/utils'

export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className, type = 'text', ...props }, ref) => (
  <input
    ref={ref}
    type={type}
    data-slot="input"
    className={cn(
      'flex h-[42px] w-full rounded-[12px] border border-[var(--border)] bg-[var(--background)] px-3.5 font-sans text-[14.5px] text-[var(--heading)] placeholder:text-[var(--faint)] outline-none transition-shadow',
      'focus:border-[var(--primary)] focus:ring-2 focus:ring-[var(--accent-wash-strong)]',
      'disabled:cursor-not-allowed disabled:opacity-60',
      className,
    )}
    {...props}
  />
))
Input.displayName = 'Input'
