import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { Button, type ButtonProps } from '~/components/ui/button'
import { cn } from '~/lib/utils'

/**
 * Composable shadcn-style `InputGroup` primitives styled with Portfolio tokens
 * for labeled read-only/editable fields with inline copy or action addons.
 */
function InputGroup({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="input-group"
      role="group"
      className={cn(
        'group/input-group relative flex h-9 w-full min-w-0 items-center overflow-hidden border border-[var(--border)] bg-[var(--card)] transition-[border-color,box-shadow]',
        'has-[[data-slot=input-group-control]:focus-visible]:border-[var(--primary)] has-[[data-slot=input-group-control]:focus-visible]:ring-2 has-[[data-slot=input-group-control]:focus-visible]:ring-[var(--accent-wash-strong)]',
        className,
      )}
      {...props}
    />
  )
}

const inputGroupAddonVariants = cva(
  'flex h-full shrink-0 items-center justify-center gap-1.5 select-none',
  {
    variants: {
      align: {
        'inline-start':
          'border-r border-[var(--border)] bg-[var(--surface)] px-2.5 text-[var(--faint)]',
        'inline-end': 'px-1.5 text-[var(--muted-foreground)]',
      },
    },
    defaultVariants: {
      align: 'inline-start',
    },
  },
)

function InputGroupAddon({
  className,
  align = 'inline-start',
  ...props
}: React.ComponentProps<'div'> & VariantProps<typeof inputGroupAddonVariants>) {
  return (
    <div
      data-slot="input-group-addon"
      data-align={align}
      className={cn(inputGroupAddonVariants({ align }), className)}
      {...props}
    />
  )
}

function InputGroupText({
  className,
  ...props
}: React.ComponentProps<'span'>) {
  return (
    <span
      data-slot="input-group-text"
      className={cn(
        'font-[family-name:var(--font-ui)] text-[9.5px] uppercase tracking-[0.06em] text-[var(--faint)]',
        className,
      )}
      {...props}
    />
  )
}

function InputGroupInput({
  className,
  ...props
}: React.ComponentProps<'input'>) {
  return (
    <input
      data-slot="input-group-control"
      className={cn(
        'h-full min-w-0 flex-1 border-0 bg-transparent px-2.5 font-mono text-[12px] font-medium text-[var(--foreground)] outline-none placeholder:text-[var(--faint)] selection:bg-[var(--highlight)] selection:text-[var(--highlight-ink)]',
        className,
      )}
      {...props}
    />
  )
}

function InputGroupButton({
  className,
  variant = 'ghost',
  size = 'icon',
  ...props
}: ButtonProps) {
  return (
    <Button
      data-slot="input-group-button"
      variant={variant}
      size={size}
      className={cn('h-7 w-7 rounded-[6px]', className)}
      {...props}
    />
  )
}

export {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
  InputGroupText,
}
