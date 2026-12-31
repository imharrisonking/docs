import * as React from 'react'
import { Dialog as SheetPrimitive } from '@base-ui/react/dialog'
import { PixelCloseIcon } from '~/components/ui/pixel-icons'
import { cn } from '~/lib/utils'

function Sheet({ ...props }: SheetPrimitive.Root.Props) {
  return <SheetPrimitive.Root data-slot="sheet" {...props} />
}

function SheetTrigger({ ...props }: SheetPrimitive.Trigger.Props) {
  return <SheetPrimitive.Trigger data-slot="sheet-trigger" {...props} />
}

function SheetClose({ ...props }: SheetPrimitive.Close.Props) {
  return <SheetPrimitive.Close data-slot="sheet-close" {...props} />
}

function SheetBackdrop({
  className,
  ...props
}: SheetPrimitive.Backdrop.Props) {
  return (
    <SheetPrimitive.Backdrop
      data-slot="sheet-backdrop"
      className={cn(
        'fixed inset-0 z-50 bg-black/30 backdrop-blur-[2px] transition-opacity duration-200 data-[starting-style]:opacity-0 data-[ending-style]:opacity-0 motion-reduce:transition-none',
        className,
      )}
      {...props}
    />
  )
}

function SheetContent({
  className,
  children,
  side = 'right',
  showCloseButton = true,
  ...props
}: SheetPrimitive.Popup.Props & {
  side?: 'top' | 'right' | 'bottom' | 'left'
  showCloseButton?: boolean
}) {
  return (
    <SheetPrimitive.Portal>
      <SheetBackdrop />
      <SheetPrimitive.Popup
        data-slot="sheet-content"
        data-side={side}
        className={cn(
          'fixed z-50 flex flex-col bg-[var(--card)] text-[var(--foreground)] shadow-[var(--popover-shadow)] outline-none transition-transform duration-200 ease-out motion-reduce:transition-none',
          side === 'left' &&
            'inset-y-0 left-0 h-full w-[min(300px,85vw)] border-r border-[var(--border)] data-[starting-style]:-translate-x-full data-[ending-style]:-translate-x-full',
          side === 'right' &&
            'inset-y-0 right-0 h-full w-[min(360px,90vw)] border-l border-[var(--border)] data-[starting-style]:translate-x-full data-[ending-style]:translate-x-full',
          side === 'top' &&
            'inset-x-0 top-0 border-b border-[var(--border)] data-[starting-style]:-translate-y-full data-[ending-style]:-translate-y-full',
          side === 'bottom' &&
            'inset-x-0 bottom-0 max-h-[82vh] rounded-none border-t border-[var(--border-strong)] data-[starting-style]:translate-y-full data-[ending-style]:translate-y-full',
          className,
        )}
        {...props}
      >
        {children}
        {showCloseButton ? (
          <SheetPrimitive.Close
            aria-label="Close"
            className="absolute top-2.5 right-3 inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-none border border-transparent bg-transparent text-[var(--muted-foreground)] transition-colors hover:bg-[var(--surface)] hover:text-[var(--heading)] focus-visible:outline-[1.5px] focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]"
          >
            <PixelCloseIcon size={16} />
          </SheetPrimitive.Close>
        ) : null}
      </SheetPrimitive.Popup>
    </SheetPrimitive.Portal>
  )
}

function SheetHeader({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="sheet-header"
      className={cn(
        'flex min-h-[52px] flex-col justify-center gap-1 border-b border-[var(--border)] px-4 py-2.5',
        className,
      )}
      {...props}
    />
  )
}

function SheetFooter({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="sheet-footer"
      className={cn(
        'mt-auto flex items-center justify-end gap-2 border-t border-[var(--border)] px-4 py-3',
        className,
      )}
      {...props}
    />
  )
}

function SheetTitle({ className, ...props }: SheetPrimitive.Title.Props) {
  return (
    <SheetPrimitive.Title
      data-slot="sheet-title"
      className={cn(
        'font-[family-name:var(--font-ui)] text-[10px] uppercase tracking-[0.08em] text-[var(--faint)]',
        className,
      )}
      {...props}
    />
  )
}

function SheetDescription({
  className,
  ...props
}: SheetPrimitive.Description.Props) {
  return (
    <SheetPrimitive.Description
      data-slot="sheet-description"
      className={cn('text-xs text-[var(--muted-foreground)]', className)}
      {...props}
    />
  )
}

export {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
}
