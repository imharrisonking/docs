import * as React from 'react'
import { useMemo } from 'react'
import {
  CodeBlock,
  CodeBlockBody,
  CodeBlockCopyButton,
  CodeBlockFilename,
  CodeBlockFooter,
  CodeBlockHeader,
  CodeBlockLanguage,
  CodeBlockMeta,
} from '~/components/ui/code-block'
import { Kbd } from '~/components/ui/portfolio-primitives'
import { formatCodeLanguage } from '~/lib/markdown'

function splitLinesRecursive(node: React.ReactNode): React.ReactNode[][] {
  const lines: React.ReactNode[][] = [[]]

  function append(item: React.ReactNode) {
    if (item === null || item === undefined || typeof item === 'boolean') return
    if (typeof item === 'string' || typeof item === 'number') {
      const text = String(item)
      const parts = text.split('\n')
      for (let i = 0; i < parts.length; i++) {
        if (i > 0) lines.push([])
        if (parts[i]) lines[lines.length - 1]!.push(parts[i])
      }
      return
    }
    if (Array.isArray(item)) {
      for (const child of item) append(child)
      return
    }
    if (React.isValidElement<{ children?: React.ReactNode }>(item)) {
      const childLines = splitLinesRecursive(item.props.children)
      for (let i = 0; i < childLines.length; i++) {
        if (i > 0) lines.push([])
        const content = childLines[i]!
        if (content.length > 0) {
          lines[lines.length - 1]!.push(
            React.cloneElement(
              item,
              { key: `ln-${lines.length}-${i}` },
              content,
            ),
          )
        }
      }
      return
    }
    lines[lines.length - 1]!.push(item)
  }

  append(node)
  return lines
}

export function splitReactNodesByNewline(
  node: React.ReactNode,
): React.ReactNode[][] {
  const lines = splitLinesRecursive(node)
  // Drop only the single trailing empty line produced by a fenced block's final newline
  if (lines.length > 1 && lines[lines.length - 1]!.length === 0) {
    lines.pop()
  }
  return lines
}

export interface CodeCardProps {
  /** Plain text for clipboard copy and line count fallback. */
  rawCode: string
  /** Optional pre-highlighted React children from rehype-highlight. */
  highlightedChildren?: React.ReactNode
  /** Language identifier (e.g. "ts", "python"). */
  language?: string
  /** Optional filename shown in the card header (never a font name). */
  filename?: string
  /** Optional callback invoked when the user copies code (e.g. docs-only sound). */
  onCopy?: () => void
  /** Show `[C]` shortcut cap inside Copy pill. */
  showShortcutHint?: boolean
  className?: string
}

/**
 * Portfolio CodeCard built on shadcn-style composable `CodeBlock` primitives:
 * - 13px Iosevka with right-aligned tabular line numbers
 * - Header with filename + Departure Mono language chip (zero font names)
 * - Copy pill with pixelated blur swap (`Copy` <-> `Copied`)
 * - Grayscale syntax at rest, blooming into accent colors on hover or for 2.2s after copy
 * - Footer showing `N lines · UTF-8`
 */
export function CodeCard({
  rawCode,
  highlightedChildren,
  language,
  filename,
  onCopy,
  showShortcutHint = false,
  className,
}: CodeCardProps) {
  const lines = useMemo(() => {
    if (highlightedChildren !== undefined) {
      return splitReactNodesByNewline(highlightedChildren)
    }
    const rawLines = rawCode.replace(/\r?\n$/, '').split(/\r?\n/)
    return rawLines.map((line) => [line])
  }, [highlightedChildren, rawCode])

  const languageLabel = formatCodeLanguage(language)
  const lineCount = Math.max(1, lines.length)

  return (
    <CodeBlock className={className}>
      <CodeBlockHeader>
        <CodeBlockMeta>
          {filename ? <CodeBlockFilename>{filename}</CodeBlockFilename> : null}
          <CodeBlockLanguage>{languageLabel}</CodeBlockLanguage>
        </CodeBlockMeta>

        <CodeBlockCopyButton
          value={rawCode}
          onCopy={onCopy}
          shortcut={showShortcutHint ? <Kbd>C</Kbd> : null}
        />
      </CodeBlockHeader>

      <CodeBlockBody>
        {lines.map((lineNodes, idx) => (
          <span key={idx} className="code-line">
            <span className="code-ln" aria-hidden="true">
              {idx + 1}
            </span>
            <span className="whitespace-pre">
              {lineNodes.length > 0 ? lineNodes : '\u200B'}
            </span>
          </span>
        ))}
      </CodeBlockBody>

      <CodeBlockFooter>
        <span>
          {lineCount} {lineCount === 1 ? 'line' : 'lines'} · UTF-8
        </span>
      </CodeBlockFooter>
    </CodeBlock>
  )
}
