import * as React from 'react'
import { PixelCheckIcon, PixelCopyIcon } from '~/components/ui/pixel-icons'
import { TextMorph } from '~/components/ui/text-morph'
import { unlockAudioEngine } from '~/lib/sound-engine'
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
        'inline-flex shrink-0 items-center rounded-none border border-[var(--border)] bg-[var(--card)] px-1.5 py-0.5 text-[9.5px] uppercase tracking-[0.04em] text-[var(--faint)]',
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
  const timerRef = React.useRef<number | null>(null)

  React.useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current)
    }
  }, [])

  async function handleCopy() {
    unlockAudioEngine()
    try {
      await navigator.clipboard.writeText(value)
    } catch {
      return
    }

    onCopy?.()
    triggerBloom()
    if (timerRef.current !== null) window.clearTimeout(timerRef.current)
    setCopied(true)
    timerRef.current = window.setTimeout(() => {
      setCopied(false)
      timerRef.current = null
    }, 2200)
  }

  return (
    <button
      type="button"
      data-slot="code-block-copy"
      onClick={() => void handleCopy()}
      aria-label={copied ? 'Copied code' : 'Copy code'}
      className={cn(
        'inline-flex h-[26px] shrink-0 cursor-pointer items-center gap-1.5 rounded-none border-0 bg-transparent px-1.5 font-[family-name:var(--font-ui)] text-[10px] uppercase tracking-[0.04em] text-[var(--heading)] transition-colors duration-120 hover:text-[var(--primary)] focus-visible:outline-[1.5px] focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]',
        className,
      )}
    >
      {copied ? (
        <PixelCheckIcon size={13} className="text-[var(--status-live)]" />
      ) : (
        <PixelCopyIcon size={13} />
      )}
      <TextMorph>{copied ? 'Copied' : 'Copy'}</TextMorph>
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
