import * as React from 'react'
import { Tabs as TabsPrimitive } from '@base-ui/react/tabs'
import { cn } from '~/lib/utils'

function Tabs({ className, ...props }: TabsPrimitive.Root.Props) {
  return (
    <TabsPrimitive.Root
      data-slot="tabs"
      className={cn('flex flex-col', className)}
      {...props}
    />
  )
}

function TabsList({
  className,
  variant = 'segmented',
  ...props
}: TabsPrimitive.List.Props & { variant?: 'segmented' | 'nav' }) {
  return (
    <TabsPrimitive.List
      data-slot="tabs-list"
      data-variant={variant}
      className={cn(
        variant === 'segmented' &&
          'inline-flex items-center rounded-full border border-[var(--border)] bg-[var(--surface)] p-0.5',
        variant === 'nav' && 'inline-flex items-center gap-1',
        className,
      )}
      {...props}
    />
  )
}

function TabsTrigger({
  className,
  variant = 'segmented',
  ...props
}: TabsPrimitive.Tab.Props & { variant?: 'segmented' | 'nav' }) {
  return (
    <TabsPrimitive.Tab
      data-slot="tabs-trigger"
      className={cn(
        'inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-full font-[family-name:var(--font-ui)] text-[9.5px] uppercase tracking-[0.05em] whitespace-nowrap transition-[background-color,color,box-shadow] duration-150 outline-none',
        'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--primary)]',
        variant === 'segmented' &&
          'h-6 px-2.5 text-[var(--muted-foreground)] hover:text-[var(--heading)] data-[active]:bg-[var(--card)] data-[active]:text-[var(--heading)] data-[active]:shadow-[0_0_0_1px_var(--border),0_1px_2px_rgba(0,0,0,0.06)]',
        variant === 'nav' &&
          'h-8 px-3 text-[var(--muted-foreground)] hover:bg-[var(--surface)] hover:text-[var(--heading)] data-[active]:bg-[var(--accent-wash)] data-[active]:text-[var(--primary)] data-[active]:shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--primary)_24%,transparent)]',
        className,
      )}
      {...props}
    />
  )
}

function TabsContent({ className, ...props }: TabsPrimitive.Panel.Props) {
  return (
    <TabsPrimitive.Panel
      data-slot="tabs-content"
      className={cn('outline-none', className)}
      {...props}
    />
  )
}

export { Tabs, TabsContent, TabsList, TabsTrigger }
