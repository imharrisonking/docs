import * as React from 'react'
import { Select as SelectPrimitive } from '@base-ui/react/select'
import {
  PixelCheckIcon,
  PixelChevronDownIcon,
} from '~/components/ui/pixel-icons'
import { cn } from '~/lib/utils'

function Select<Value>({ ...props }: SelectPrimitive.Root.Props<Value>) {
  return <SelectPrimitive.Root data-slot="select" {...props} />
}

function SelectValue({ className, ...props }: SelectPrimitive.Value.Props) {
  return (
    <SelectPrimitive.Value
      data-slot="select-value"
      className={cn('truncate', className)}
      {...props}
    />
  )
}

function SelectTrigger({
  className,
  compact = false,
  children,
  ...props
}: SelectPrimitive.Trigger.Props & { compact?: boolean }) {
  return (
    <SelectPrimitive.Trigger
      data-slot="select-trigger"
      className={cn(
        'inline-flex cursor-pointer items-center justify-between gap-2 rounded-none border border-[var(--border)] bg-[var(--card)] pl-3 pr-2.5 font-[family-name:var(--font-ui)] text-[9.5px] uppercase tracking-[0.04em] text-[var(--heading)] whitespace-nowrap transition-[background-color,border-color] duration-150 outline-none',
        'hover:border-[color-mix(in_srgb,var(--primary)_45%,transparent)] hover:bg-[var(--surface)]',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]',
        'disabled:cursor-not-allowed disabled:opacity-50',
        compact ? 'h-7' : 'h-8',
        className,
      )}
      {...props}
    >
      {children}
      <SelectPrimitive.Icon className="shrink-0 text-[var(--faint)]">
        <PixelChevronDownIcon size={14} />
      </SelectPrimitive.Icon>
    </SelectPrimitive.Trigger>
  )
}

function SelectContent({
  className,
  children,
  align = 'start',
  sideOffset = 6,
  ...props
}: SelectPrimitive.Popup.Props &
  Pick<SelectPrimitive.Positioner.Props, 'align' | 'sideOffset'>) {
  return (
    <SelectPrimitive.Portal>
      <SelectPrimitive.Positioner
        align={align}
        sideOffset={sideOffset}
        alignItemWithTrigger={false}
        className="z-[90] outline-none"
      >
        <SelectPrimitive.Popup
          data-slot="select-content"
          className={cn(
            'min-w-[148px] max-h-72 overflow-y-auto rounded-none border border-[var(--border)] bg-[var(--popover)] p-1.5 text-[var(--popover-foreground)] shadow-[var(--popover-shadow)] outline-none',
            'origin-[var(--transform-origin)] transition-[opacity,transform] duration-150 ease-out data-[starting-style]:-translate-y-1 data-[starting-style]:opacity-0 data-[ending-style]:-translate-y-1 data-[ending-style]:opacity-0 motion-reduce:transition-none',
            className,
          )}
          {...props}
        >
          <SelectPrimitive.List className="flex flex-col gap-0.5">
            {children}
          </SelectPrimitive.List>
        </SelectPrimitive.Popup>
      </SelectPrimitive.Positioner>
    </SelectPrimitive.Portal>
  )
}

function SelectItem({
  className,
  children,
  ...props
}: SelectPrimitive.Item.Props) {
  return (
    <SelectPrimitive.Item
      data-slot="select-item"
      className={cn(
        'relative flex cursor-pointer items-center justify-between gap-2 rounded-none px-2.5 py-1.5 font-[family-name:var(--font-ui)] text-[9.5px] uppercase tracking-[0.04em] text-[var(--foreground)] outline-none select-none transition-colors',
        'data-[highlighted]:bg-[var(--accent-wash)] data-[highlighted]:text-[var(--primary)]',
        'data-[selected]:text-[var(--heading)]',
        className,
      )}
      {...props}
    >
      <SelectPrimitive.ItemText className="truncate">
        {children}
      </SelectPrimitive.ItemText>
      <SelectPrimitive.ItemIndicator className="shrink-0 text-[var(--primary)]">
        <PixelCheckIcon size={14} />
      </SelectPrimitive.ItemIndicator>
    </SelectPrimitive.Item>
  )
}

/**
 * Legacy native pill `<select>` helper kept for lightweight forms.
 * Prefer the shadcn `Select` primitive above for interactive menus.
 */
export interface PillSelectProps
  extends React.SelectHTMLAttributes<HTMLSelectElement> {
  compact?: boolean
}

export const PillSelect = React.forwardRef<HTMLSelectElement, PillSelectProps>(
  ({ className, compact = false, ...props }, ref) => {
    return (
      <select
        ref={ref}
        data-slot="pill-select"
        className={cn(
          'portfolio-select cursor-pointer rounded-none border border-[var(--border)] bg-[var(--card)] pl-3 font-[family-name:var(--font-ui)] text-[9.5px] uppercase tracking-[0.05em] text-[var(--heading)] transition-colors hover:bg-[var(--surface)] focus-visible:outline-[1.5px] focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)] disabled:cursor-not-allowed disabled:opacity-50',
          compact ? 'h-7' : 'h-8',
          className,
        )}
        {...props}
      />
    )
  },
)
PillSelect.displayName = 'PillSelect'

export { Select, SelectContent, SelectItem, SelectTrigger, SelectValue }
