import * as React from 'react'
import { useCallback, useMemo, useRef, useState } from 'react'
import Markdown, { type Components } from 'react-markdown'
import rehypeHighlight from 'rehype-highlight'
import rehypeSlug from 'rehype-slug'
import remarkGfm from 'remark-gfm'
import { CodeCard } from '~/components/CodeCard'
import {
  FigureLightbox,
  type LightboxFigure,
} from '~/components/FigureLightbox'
import {
  extractFilenameFromMeta,
  extractLanguageFromClassName,
} from '~/lib/markdown'
import { cn } from '~/lib/utils'

const REMARK_PLUGINS = [remarkGfm]
const REHYPE_PLUGINS = [
  rehypeSlug,
  [rehypeHighlight, { detect: false }],
] as NonNullable<React.ComponentProps<typeof Markdown>['rehypePlugins']>

function extractPlainText(node: React.ReactNode): string {
  if (node === null || node === undefined || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(extractPlainText).join('')
  if (React.isValidElement<{ children?: React.ReactNode }>(node)) {
    return extractPlainText(node.props.children)
  }
  return ''
}

export interface MarkdownRendererProps {
  content: string
  fontSizePx?: number
  onCodeCopy?: () => void
  onFigureZoom?: (opening: boolean) => void
  className?: string
}

export const MarkdownRenderer = React.memo(function MarkdownRenderer({
  content,
  fontSizePx = 14,
  onCodeCopy,
  onFigureZoom,
  className,
}: MarkdownRendererProps) {
  const onCodeCopyRef = useRef(onCodeCopy)
  onCodeCopyRef.current = onCodeCopy
  const onFigureZoomRef = useRef(onFigureZoom)
  onFigureZoomRef.current = onFigureZoom
  const [activeFigure, setActiveFigure] = useState<LightboxFigure | null>(null)
  const docScale = fontSizePx / 14

  const openFigure = useCallback((fig: LightboxFigure) => {
    setActiveFigure(fig)
    onFigureZoomRef.current?.(true)
  }, [])

  const closeFigure = useCallback(() => {
    setActiveFigure((current) => {
      if (current) {
        onFigureZoomRef.current?.(false)
      }
      return null
    })
  }, [])

  const renderedMarkdown = useMemo(() => {
    let figureIndex = 0

    const components: Components = {
      pre({ children }) {
        const child = React.Children.toArray(children)[0]
        if (
          React.isValidElement<{
            className?: string
            children?: React.ReactNode
            node?: { data?: { meta?: string } }
          }>(child)
        ) {
          const lang = extractLanguageFromClassName(child.props.className)
          const meta = child.props.node?.data?.meta
          const filename = extractFilenameFromMeta(meta)
          const rawCode = extractPlainText(child.props.children)
          return (
            <CodeCard
              rawCode={rawCode}
              highlightedChildren={child.props.children}
              language={lang}
              filename={filename}
              onCopy={() => onCodeCopyRef.current?.()}
            />
          )
        }
        return <pre>{children}</pre>
      },
      table({ children, ...props }) {
        return (
          <div className="table-wrap">
            <table {...props}>{children}</table>
          </div>
        )
      },
      p({ node, children, ...props }) {
        const nonEmptyChildren = (node?.children ?? []).filter((child) => {
          if (child.type === 'text') return child.value.trim().length > 0
          return true
        })

        if (
          nonEmptyChildren.length === 1 &&
          nonEmptyChildren[0]?.type === 'element' &&
          nonEmptyChildren[0].tagName === 'img'
        ) {
          const imgProps = nonEmptyChildren[0].properties ?? {}
          const src =
            typeof imgProps.src === 'string' ? imgProps.src : undefined
          const alt = typeof imgProps.alt === 'string' ? imgProps.alt : ''
          const title =
            typeof imgProps.title === 'string' ? imgProps.title : undefined
          figureIndex += 1
          const currentIdx = figureIndex
          const caption = title || alt

          const handleActivate = () => {
            if (!src) return
            openFigure({ src, alt, index: currentIdx, caption })
          }

          return (
            <figure
              role={src ? 'button' : undefined}
              tabIndex={src || caption ? 0 : undefined}
              aria-label={
                src
                  ? `Zoom figure ${currentIdx}${caption ? `: ${caption}` : ''}`
                  : undefined
              }
              onClick={handleActivate}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  handleActivate()
                }
              }}
              className="doc-figure"
            >
              {caption ? (
                <figcaption className="doc-figure-popover">
                  <span className="fig-prefix">fig {currentIdx}.</span>
                  <span>{caption}</span>
                </figcaption>
              ) : null}
              <img
                src={src}
                alt={alt}
                loading="lazy"
                className="mx-auto block max-w-full"
              />
            </figure>
          )
        }

        return <p {...props}>{children}</p>
      },
      img({ alt, src, title, ...props }) {
        return (
          <img
            src={src}
            alt={alt ?? ''}
            title={title}
            loading="lazy"
            className="inline-block max-w-full align-middle"
            {...props}
          />
        )
      },
    }

    return (
      <Markdown
        remarkPlugins={REMARK_PLUGINS}
        rehypePlugins={REHYPE_PLUGINS}
        components={components}
      >
        {content}
      </Markdown>
    )
  }, [content, openFigure])

  return (
    <>
      <div
        data-slot="markdown-renderer"
        style={{ '--doc-scale': String(docScale) } as React.CSSProperties}
        className={cn('doc-prose max-w-none text-sm leading-[1.95]', className)}
      >
        {renderedMarkdown}
      </div>

      <FigureLightbox figure={activeFigure} onClose={closeFigure} />
    </>
  )
})
