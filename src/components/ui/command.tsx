import * as React from 'react'
import { Dialog as DialogPrimitive } from '@base-ui/react/dialog'
import { Command as CommandPrimitive } from 'cmdk'
import { PixelSearchIcon } from '~/components/ui/pixel-icons'
import { cn } from '~/lib/utils'

function Command({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive>) {
  return (
    <CommandPrimitive
      data-slot="command"
      className={cn(
        'flex h-full w-full flex-col overflow-hidden rounded-[16px] bg-[var(--popover)] text-[var(--popover-foreground)]',
        className,
      )}
      {...props}
    />
  )
}

/**
 * Portfolio top-anchored Command Dialog expanding downwards (`-6px -> 0`).
 * Built on shadcn/ui `cmdk` + Base UI Dialog.
 */
function CommandDialog({
  title = 'Command palette',
  description = 'Search documents or run a command',
  children,
  className,
  open,
  onOpenChange,
  ...props
}: Omit<DialogPrimitive.Root.Props, 'children'> & {
  title?: string
  description?: string
  className?: string
  children: React.ReactNode
}) {
  // Ensure ⌘K / Ctrl+K always closes an open CommandDialog even while its input is focused
  React.useEffect(() => {
    if (!open) return
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        event.stopPropagation()
        onOpenChange?.(false, {} as never)
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [open, onOpenChange])

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange} {...props}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Backdrop
          data-slot="command-backdrop"
          className="fixed inset-0 z-[70] bg-black/28 backdrop-blur-[2px] transition-opacity duration-150 data-[starting-style]:opacity-0 data-[ending-style]:opacity-0 motion-reduce:transition-none"
        />
        <DialogPrimitive.Popup
          data-slot="command-dialog"
          className={cn(
            'animate-cmd-drop fixed top-3 left-1/2 z-[75] flex max-h-[78vh] w-[min(640px,calc(100vw-24px))] -translate-x-1/2 flex-col overflow-hidden rounded-[16px] border border-[var(--border-strong)] bg-[var(--popover)] text-[var(--popover-foreground)] shadow-[var(--popover-shadow)] outline-none sm:top-4',
            className,
          )}
        >
          <DialogPrimitive.Title className="sr-only">
            {title}
          </DialogPrimitive.Title>
          <DialogPrimitive.Description className="sr-only">
            {description}
          </DialogPrimitive.Description>
          {children}
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}

function CommandInput({
  className,
  trailing,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.Input> & {
  trailing?: React.ReactNode
}) {
  return (
    <div
      data-slot="command-input-wrapper"
      className="flex items-center gap-2.5 border-b border-[var(--border)] px-4 py-3"
    >
      <PixelSearchIcon size={16} className="shrink-0 text-[var(--faint)]" />
      <CommandPrimitive.Input
        data-slot="command-input"
        className={cn(
          'min-w-0 flex-1 bg-transparent font-sans text-[14px] text-[var(--heading)] placeholder:text-[var(--faint)] outline-none disabled:cursor-not-allowed disabled:opacity-50',
          className,
        )}
        {...props}
      />
      {trailing}
    </div>
  )
}

function CommandList({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.List>) {
  return (
    <CommandPrimitive.List
      data-slot="command-list"
      className={cn(
        'min-h-0 flex-1 overflow-x-hidden overflow-y-auto p-2',
        className,
      )}
      {...props}
    />
  )
}

function CommandEmpty({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.Empty>) {
  return (
    <CommandPrimitive.Empty
      data-slot="command-empty"
      className={cn(
        'py-10 text-center font-[family-name:var(--font-ui)] text-[10px] uppercase tracking-[0.06em] text-[var(--faint)]',
        className,
      )}
      {...props}
    />
  )
}

function CommandGroup({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.Group>) {
  return (
    <CommandPrimitive.Group
      data-slot="command-group"
      className={cn(
        'overflow-hidden py-1 text-[var(--foreground)] [&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:pb-1.5 [&_[cmdk-group-heading]]:font-[family-name:var(--font-ui)] [&_[cmdk-group-heading]]:text-[9.5px] [&_[cmdk-group-heading]]:font-normal [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-[0.07em] [&_[cmdk-group-heading]]:text-[var(--faint)]',
        className,
      )}
      {...props}
    />
  )
}

function CommandSeparator({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.Separator>) {
  return (
    <CommandPrimitive.Separator
      data-slot="command-separator"
      className={cn('my-1.5 h-px bg-[var(--border)]', className)}
      {...props}
    />
  )
}

function CommandItem({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.Item>) {
  return (
    <CommandPrimitive.Item
      data-slot="command-item"
      className={cn(
        'relative flex cursor-pointer items-center justify-between gap-3 rounded-[8px] px-2.5 py-2 font-sans text-[13px] text-[var(--foreground)] outline-none select-none transition-colors',
        'data-[selected=true]:bg-[var(--accent-wash)] data-[selected=true]:text-[var(--primary)]',
        'data-[disabled=true]:pointer-events-none data-[disabled=true]:opacity-50',
        className,
      )}
      {...props}
    />
  )
}

function CommandShortcut({
  className,
  ...props
}: React.ComponentProps<'span'>) {
  return (
    <span
      data-slot="command-shortcut"
      className={cn(
        'ml-auto inline-flex items-center gap-1 font-[family-name:var(--font-ui)] text-[9.5px] uppercase tracking-[0.04em] text-[var(--faint)]',
        className,
      )}
      {...props}
    />
  )
}

export {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
}
