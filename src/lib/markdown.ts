import GithubSlugger from 'github-slugger'

export interface MarkdownSection {
  id: string
  label: string
  level: 2 | 3
}

function stripInlineMarkdown(text: string): string {
  return text
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/(\*\*|__|\*|_)(.*?)\1/g, '$2')
    .replace(/<[^>]+>/g, '')
    .trim()
}

/**
 * Extracts ordered H2/H3 sections from Markdown source while ignoring headings
 * inside fenced code blocks (``` or ~~~). Runs every H1–H6 heading through
 * `github-slugger` in document order so emitted IDs match `rehype-slug`.
 */
export function extractMarkdownSections(markdown: string): MarkdownSection[] {
  const sections: MarkdownSection[] = []
  const slugger = new GithubSlugger()
  const lines = markdown.split(/\r?\n/)
  let activeFence: string | null = null

  for (const line of lines) {
    const fenceMatch = line.match(/^\s*(```+|~~~+)/)
    if (fenceMatch) {
      const marker = fenceMatch[1]![0]!
      if (!activeFence) {
        activeFence = marker
      } else if (activeFence === marker) {
        activeFence = null
      }
      continue
    }
    if (activeFence) continue

    const headingMatch = line.match(/^(#{1,6})\s+(.+?)\s*#*\s*$/)
    if (!headingMatch) continue

    const level = headingMatch[1]!.length
    const rawLabel = stripInlineMarkdown(headingMatch[2]!)
    if (!rawLabel) continue

    const id = slugger.slug(rawLabel)
    if (level === 2 || level === 3) {
      sections.push({ id, label: rawLabel, level })
    }
  }

  return sections
}

/** Estimates editorial reading time in whole minutes (minimum 1 min). */
export function estimateReadingTimeMinutes(markdown: string): number {
  const plain = markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/~~~[\s\S]*?~~~/g, ' ')
    .replace(/[#>*_`~[\]()!-]+/g, ' ')
    .trim()
  if (!plain) return 1
  const words = plain.split(/\s+/).filter(Boolean).length
  return Math.max(1, Math.round(words / 220))
}

const LANGUAGE_LABELS: Record<string, string> = {
  ts: 'TYPESCRIPT',
  tsx: 'TSX',
  typescript: 'TYPESCRIPT',
  js: 'JAVASCRIPT',
  jsx: 'JSX',
  javascript: 'JAVASCRIPT',
  py: 'PYTHON',
  python: 'PYTHON',
  sh: 'SHELL',
  bash: 'BASH',
  zsh: 'SHELL',
  json: 'JSON',
  yaml: 'YAML',
  yml: 'YAML',
  sql: 'SQL',
  css: 'CSS',
  html: 'HTML',
  htm: 'HTML',
  md: 'MARKDOWN',
  markdown: 'MARKDOWN',
  toml: 'TOML',
  rust: 'RUST',
  rs: 'RUST',
  go: 'GO',
  diff: 'DIFF',
  env: 'ENV',
  txt: 'PLAIN TEXT',
  text: 'PLAIN TEXT',
  plaintext: 'PLAIN TEXT',
}

/**
 * Formats a code fence language token into a crisp Departure Mono chip label.
 * Never includes font names.
 */
export function formatCodeLanguage(lang?: string): string {
  const cleaned = lang?.trim().toLowerCase()
  if (!cleaned) return 'PLAIN TEXT'
  return LANGUAGE_LABELS[cleaned] ?? cleaned.toUpperCase()
}

export function extractLanguageFromClassName(
  className?: string,
): string | undefined {
  if (!className) return undefined
  const match = className.match(/\blanguage-([a-z0-9_+-]+)\b/i)
  return match?.[1]?.toLowerCase()
}

export function extractFilenameFromMeta(meta?: string): string | undefined {
  if (!meta) return undefined
  const titleMatch = meta.match(/(?:title|file|filename)=["']?([^"'\s]+)["']?/i)
  if (titleMatch?.[1]) return titleMatch[1]
  const firstToken = meta.trim().split(/\s+/)[0]
  if (firstToken && /[./]/.test(firstToken) && !firstToken.includes('=')) {
    return firstToken
  }
  return undefined
}
