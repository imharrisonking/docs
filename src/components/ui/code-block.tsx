import * as React from 'react'
import { PixelCheckIcon, PixelCopyIcon } from '~/components/ui/pixel-icons'
import { cn } from '~/lib/utils'

interface CodeBlockContextValue {
  bloomed: boolean
  triggerBloom: () => void
}

const CodeBlockContext = React.createContext<CodeBlockContextValue>({
  bloomed: false,
  triggerBloom: () => {},
})

export function CodeBlock({
  className,
  children,
  bloomed: controlledBloomed,
  ...props
}: React.ComponentProps<'div'> & { bloomed?: boolean }) {
  const [internalBloomed, setInternalBloomed] = React.useState(false)
  const timerRef = React.useRef<number | null>(null)

  React.useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current)
    }
  }, [])

  const triggerBloom = React.useCallback(() => {
    setInternalBloomed(true)
    if (timerRef.current !== null) window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout(() => {
      setInternalBloomed(false)
    }, 2200)
  }, [])

  const bloomed = controlledBloomed ?? internalBloomed

  return (
    <CodeBlockContext.Provider value={{ bloomed, triggerBloom }}>
      <div
        data-slot="code-block"
        className={cn('code-card not-prose', bloomed && 'bloomed', className)}
        {...props}
      >
        {children}
      </div>
    </CodeBlockContext.Provider>
  )
}

export function CodeBlockHeader({
  className,
  ...props
}: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="code-block-header"
      className={cn(
        'flex items-center justify-between gap-2.5 border-b border-[var(--border)] bg-[var(--code-header)] px-3.5 py-2',
        className,
      )}
      {...props}
    />
  )
}

export function CodeBlockMeta({
  className,
  ...props
}: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="code-block-meta"
      className={cn(
        'flex min-w-0 items-center gap-2 font-[family-name:var(--font-ui)] text-[10.5px] text-[var(--muted-foreground)]',
        className,
      )}
      {...props}
    />
  )
}

export function CodeBlockFilename({
  className,
  ...props
}: React.ComponentProps<'span'>) {
  return (
    <span
      data-slot="code-block-filename"
      className={cn('truncate text-[var(--heading)]', className)}
      {...props}
    />
  )
}

export function CodeBlockLanguage({
  className,
  ...props
}: React.ComponentProps<'span'>) {
  return (
    <span
      data-slot="code-block-language"
      className={cn(
        'inline-flex shrink-0 items-center rounded-[4px] border border-[var(--border)] bg-[var(--card)] px-1.5 py-0.5 text-[9.5px] uppercase tracking-[0.04em] text-[var(--faint)]',
        className,
      )}
      {...props}
    />
  )
}

export function CodeBlockCopyButton({
  value,
  onCopy,
  className,
  shortcut,
}: {
  value: string
  onCopy?: () => void
  className?: string
  shortcut?: React.ReactNode
}) {
  const { triggerBloom } = React.useContext(CodeBlockContext)
  const [copied, setCopied] = React.useState(false)
  const [blurring, setBlurring] = React.useState(false)
  const timersRef = React.useRef<number[]>([])

  React.useEffect(() => {
    return () => {
      for (const id of timersRef.current) window.clearTimeout(id)
    }
  }, [])

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(value)
    } catch {
      return
    }

    onCopy?.()
    triggerBloom()
    for (const id of timersRef.current) window.clearTimeout(id)
    timersRef.current = []

    setBlurring(true)
    const t1 = window.setTimeout(() => {
      setCopied(true)
      setBlurring(false)
    }, 110)
    const t2 = window.setTimeout(() => {
      setBlurring(true)
    }, 2090)
    const t3 = window.setTimeout(() => {
      setCopied(false)
      setBlurring(false)
    }, 2200)
    timersRef.current = [t1, t2, t3]
  }

  return (
    <button
      type="button"
      data-slot="code-block-copy"
      onClick={() => void handleCopy()}
      aria-label={copied ? 'Copied code' : 'Copy code'}
      className={cn(
        'inline-flex h-[26px] shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--card)] px-2.5 font-[family-name:var(--font-ui)] text-[10px] uppercase tracking-[0.04em] text-[var(--heading)] transition-colors hover:bg-[var(--surface)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]',
        className,
      )}
    >
      {copied ? (
        <PixelCheckIcon size={14} className="text-[var(--status-live)]" />
      ) : (
        <PixelCopyIcon size={14} />
      )}
      <span className={cn('morph-label', blurring && 'blurring')}>
        {copied ? 'Copied' : 'Copy'}
      </span>
      {shortcut}
    </button>
  )
}

export function CodeBlockBody({
  className,
  children,
  ...props
}: React.ComponentProps<'pre'>) {
  return (
    <pre
      data-slot="code-block-body"
      className={cn('code-body', className)}
      {...props}
    >
      <code>{children}</code>
    </pre>
  )
}

export function CodeBlockFooter({
  className,
  ...props
}: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="code-block-footer"
      className={cn(
        'flex items-center justify-between border-t border-[var(--border)] px-3.5 py-1.5 font-[family-name:var(--font-ui)] text-[9.5px] uppercase tracking-[0.05em] text-[var(--faint)]',
        className,
      )}
      {...props}
    />
  )
}
