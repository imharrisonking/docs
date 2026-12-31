import * as React from 'react'
import { Switch as SwitchPrimitive } from '@base-ui/react/switch'
import { cn } from '~/lib/utils'

function Switch({ className, ...props }: SwitchPrimitive.Root.Props) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      className={cn(
        'peer inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-none border border-[var(--border)] bg-[var(--surface)] p-0.5 transition-colors outline-none',
        'data-[checked]:border-[var(--primary)] data-[checked]:bg-[var(--primary)]',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]',
        'disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className={cn(
          'pointer-events-none block h-3.5 w-3.5 rounded-none bg-[var(--card)] shadow-sm transition-transform duration-150 motion-reduce:transition-none',
          'translate-x-0 data-[checked]:translate-x-4 data-[checked]:bg-[var(--primary-foreground)]',
        )}
      />
    </SwitchPrimitive.Root>
  )
}

export { Switch }
