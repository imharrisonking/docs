import * as React from 'react'
import { describe, expect, it } from 'vitest'
import { splitReactNodesByNewline } from '~/components/CodeCard'
import {
  estimateReadingTimeMinutes,
  extractFilenameFromMeta,
  extractLanguageFromClassName,
  extractMarkdownSections,
  formatCodeLanguage,
} from '~/lib/markdown'

describe('extractMarkdownSections', () => {
  it('extracts H2 and H3 headings in order with rehype-slug / github-slugger IDs', () => {
    const md = [
      '# System Overview',
      '## System Overview',
      'Some paragraph text.',
      '### Connector Topology',
      '#### Notes',
      '## Notes',
      '### `Worker` **Config** & [Links](https://example.com)',
    ].join('\n')

    expect(extractMarkdownSections(md)).toEqual([
      { id: 'system-overview-1', label: 'System Overview', level: 2 },
      { id: 'connector-topology', label: 'Connector Topology', level: 3 },
      { id: 'notes-1', label: 'Notes', level: 2 },
      {
        id: 'worker-config--links',
        label: 'Worker Config & Links',
        level: 3,
      },
    ])
  })

  it('ignores headings inside fenced code blocks', () => {
    const md = [
      '## Real Heading',
      '```md',
      '## Fake Heading Inside Fence',
      '### Another Fake Heading',
      '```',
      '~~~bash',
      '## Comment Inside Tilde Fence',
      '~~~',
      '### Second Real Heading',
    ].join('\n')

    expect(extractMarkdownSections(md)).toEqual([
      { id: 'real-heading', label: 'Real Heading', level: 2 },
      { id: 'second-real-heading', label: 'Second Real Heading', level: 3 },
    ])
  })
})

describe('splitReactNodesByNewline', () => {
  it('preserves newlines at the end of highlighted spans before the next sibling', () => {
    const nodes = [
      React.createElement('span', { key: 'a', className: 'hljs-comment' }, 'a\n'),
      React.createElement('span', { key: 'b', className: 'hljs-keyword' }, 'b\n'),
    ]

    const lines = splitReactNodesByNewline(nodes)
    expect(lines).toHaveLength(2)
    expect(lines[0]).toHaveLength(1)
    expect(lines[1]).toHaveLength(1)
  })
})

describe('estimateReadingTimeMinutes', () => {
  it('returns at least 1 minute for empty or short markdown', () => {
    expect(estimateReadingTimeMinutes('')).toBe(1)
    expect(estimateReadingTimeMinutes('Hello world')).toBe(1)
  })

  it('estimates minutes from prose word count ignoring fenced code', () => {
    const words = Array.from({ length: 440 }, () => 'word').join(' ')
    expect(estimateReadingTimeMinutes(words)).toBe(2)
  })
})

describe('code metadata helpers', () => {
  it('extracts language from highlight/markdown class names', () => {
    expect(extractLanguageFromClassName('hljs language-tsx')).toBe('tsx')
    expect(extractLanguageFromClassName('language-python')).toBe('python')
    expect(extractLanguageFromClassName(undefined)).toBeUndefined()
  })

  it('formats code language labels cleanly without font names', () => {
    expect(formatCodeLanguage('ts')).toBe('TYPESCRIPT')
    expect(formatCodeLanguage('py')).toBe('PYTHON')
    expect(formatCodeLanguage(undefined)).toBe('PLAIN TEXT')
    expect(formatCodeLanguage('sql')).toBe('SQL')
  })

  it('extracts filename from fence meta strings', () => {
    expect(extractFilenameFromMeta('title="worker.ts"')).toBe('worker.ts')
    expect(extractFilenameFromMeta('file=src/app.tsx')).toBe('src/app.tsx')
    expect(extractFilenameFromMeta('.env.example')).toBe('.env.example')
    expect(extractFilenameFromMeta(undefined)).toBeUndefined()
  })
})
