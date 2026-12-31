import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  resolveLocalRawRequest,
  scanAndValidateLocalDocs,
  scanDocsDir,
} from '../local-docs.node'

const tempDirs: string[] = []

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'harrison-docs-test-'))
  tempDirs.push(dir)
  return dir
}

function writeFile(root: string, rel: string, content: string) {
  const full = path.join(root, rel)
  fs.mkdirSync(path.dirname(full), { recursive: true })
  fs.writeFileSync(full, content, 'utf-8')
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

describe('scanDocsDir', () => {
  it('strips visibility folders, ignores root README.md, and discovers markdown, html, bundles, and components', () => {
    const root = makeTempDir()

    writeFile(root, 'README.md', '# Root docs README should be ignored')
    writeFile(
      root,
      'public/brand-deck.html',
      '<html><head><title>Brand Deck</title></head><body>Deck</body></html>',
    )
    writeFile(
      root,
      'public/brand-deck.meta.json',
      JSON.stringify({ published: true, tags: ['slides'] }),
    )
    writeFile(
      root,
      'gated/board-memo.html',
      '<html><head><title>Board Memo</title></head><body>Secret</body></html>',
    )
    writeFile(
      root,
      'unlisted/making-software/index.html',
      '<html><head><title>Taste · Making Software</title></head><body><script src="canvas.js"></script></body></html>',
    )
    writeFile(root, 'unlisted/making-software/canvas.js', 'console.log("canvas")')
    writeFile(root, 'unlisted/making-software/v1.html', '<html><body>v1</body></html>')
    writeFile(root, 'unlisted/making-software/decisions.md', '# Decisions')
    writeFile(root, 'unlisted/making-software/source.png', 'png-bytes')
    writeFile(root, 'unlisted/making-software/feedback/1.json', '{"note":"hi"}')
    writeFile(
      root,
      'unlisted/making-software/design-system/index.html',
      '<html><head><title>Design System</title></head><body>DS</body></html>',
    )
    writeFile(
      root,
      'unlisted/making-software/components/reading-toolbar/preview.html',
      '<html><head><title>ReadingToolbar Preview</title></head><body>Preview</body></html>',
    )
    writeFile(
      root,
      'unlisted/making-software/components/reading-toolbar/ReadingToolbar.tsx',
      'export function ReadingToolbar() { return null }',
    )
    writeFile(
      root,
      'unlisted/making-software/components/reading-toolbar/README.md',
      '# ReadingToolbar\n\nSticky frosted toolbar.',
    )

    const entries = scanDocsDir(root, 'local')
    const slugs = entries.map((e) => e.doc.slug).sort()

    expect(slugs).toEqual([
      'board-memo',
      'brand-deck',
      'making-software',
      'making-software/components/reading-toolbar',
      'making-software/design-system',
    ])

    const brandDeck = entries.find((e) => e.doc.slug === 'brand-deck')!.doc
    expect(brandDeck.type).toBe('deck')
    expect(brandDeck.status).toBe('public')
    expect(brandDeck.isBundle).toBe(false)

    const boardMemo = entries.find((e) => e.doc.slug === 'board-memo')!.doc
    expect(boardMemo.status).toBe('passcode')

    const toolbar = entries.find(
      (e) => e.doc.slug === 'making-software/components/reading-toolbar',
    )!.doc
    expect(toolbar.type).toBe('asset')
    expect(toolbar.isBundle).toBe(true)
    expect(toolbar.entryFile).toBe('preview.html')
    expect(toolbar.title).toBe('ReadingToolbar')
    expect(toolbar.sourceFiles?.map((f) => f.filename)).toEqual(['ReadingToolbar.tsx'])
    expect(toolbar.content).toContain('Sticky frosted toolbar.')

    // Verify local raw resolution
    expect(resolveLocalRawRequest('brand-deck', entries).kind).toBe('file')
    expect(resolveLocalRawRequest('making-software', entries)).toEqual({
      kind: 'redirect',
      location: '/raw/making-software/index.html',
    })
    expect(resolveLocalRawRequest('making-software/canvas.js', entries).kind).toBe('file')
    expect(
      resolveLocalRawRequest('making-software/source.png', entries, {
        allowSource: true,
      }).kind,
    ).toBe('file')
    expect(
      resolveLocalRawRequest('making-software/source.png', entries, {
        allowSource: false,
      }).kind,
    ).toBe('forbidden')
    expect(resolveLocalRawRequest('making-software/feedback/1.json', entries).kind).toBe(
      'forbidden',
    )
    expect(resolveLocalRawRequest('making-software/../secret.txt', entries).kind).toBe(
      'forbidden',
    )
    expect(
      resolveLocalRawRequest(
        'making-software/components/reading-toolbar/preview.html',
        entries,
      ).kind,
    ).toBe('file')
  })

  it('excludes LOCAL_DOCS_DIR completely when isBuild is true and flags vanity slug collisions', () => {
    const contentDir = makeTempDir()
    const localDir = makeTempDir()

    writeFile(contentDir, 'hello.md', '# Hello\n\nPublic content')
    writeFile(localDir, 'unlisted/draft.html', '<html><body>Draft</body></html>')
    writeFile(
      localDir,
      'unlisted/a/preview.html',
      '<html><head><title>A</title></head></html>',
    )
    writeFile(localDir, 'unlisted/a/meta.json', JSON.stringify({ slug: 'shared-slug' }))
    writeFile(
      localDir,
      'unlisted/b/preview.html',
      '<html><head><title>B</title></head></html>',
    )
    writeFile(localDir, 'unlisted/b/meta.json', JSON.stringify({ slug: 'shared-slug' }))

    const prod = scanAndValidateLocalDocs({
      contentDir,
      localDocsDir: localDir,
      isBuild: true,
    })
    expect(prod.entries.map((e) => e.doc.slug)).toEqual(['hello'])
    expect(prod.issues).toEqual([])

    const dev = scanAndValidateLocalDocs({
      contentDir,
      localDocsDir: localDir,
      isBuild: false,
    })
    expect(dev.issues.some((i) => i.kind === 'duplicate' && i.slug === 'shared-slug')).toBe(
      true,
    )
  })

  it('strips top-level drafts/ folder from slugs and defaults docs to unpublished drafts', () => {
    const root = makeTempDir()

    writeFile(root, 'drafts/wip-brief.md', '# Work in Progress\n\nEarly notes.')
    writeFile(
      root,
      'drafts/acme/design-system/index.html',
      '<html><head><title>Design System · Acme UI</title></head><body>DS</body></html>',
    )
    writeFile(
      root,
      'drafts/acme/design-system/landing-example.html',
      '<html><head><title>Landing</title></head><body>Landing</body></html>',
    )

    const entries = scanDocsDir(root, 'local')
    const slugs = entries.map((e) => e.doc.slug).sort()

    expect(slugs).toEqual(['acme/design-system', 'wip-brief'])

    const brief = entries.find((e) => e.doc.slug === 'wip-brief')!.doc
    expect(brief.type).toBe('doc')
    expect(brief.status).toBe('draft')

    const ds = entries.find((e) => e.doc.slug === 'acme/design-system')!.doc
    expect(ds.type).toBe('deck')
    expect(ds.status).toBe('draft')
    expect(ds.isBundle).toBe(true)

    expect(resolveLocalRawRequest('acme/design-system', entries)).toEqual({
      kind: 'redirect',
      location: '/raw/acme/design-system/index.html',
    })
    expect(
      resolveLocalRawRequest('acme/design-system/landing-example.html', entries).kind,
    ).toBe('file')
  })

  it('discovers standalone image and code assets inside assets folders with extension formats', () => {
    const root = makeTempDir()
    writeFile(root, 'drafts/designs/one/assets/logo.svg', '<svg><title>Logo</title></svg>')
    writeFile(root, 'drafts/designs/one/assets/card.tsx', 'export const Card = () => null')
    writeFile(root, 'drafts/designs/one/assets/intro.html', '<html><head><title>Intro</title></head></html>')
    writeFile(root, 'drafts/designs/one/assets/button.html', '<html><head><title>Button</title></head></html>')
    writeFile(root, 'drafts/designs/one/assets/button.tsx', 'export const Button = () => null')
    writeFile(root, 'drafts/designs/one/assets/widget.html', '<html><head><title>Widget</title></head></html>')
    writeFile(root, 'drafts/designs/one/assets/widget.jsx', 'export const Widget = () => null')
    writeFile(root, 'drafts/designs/one/assets/legacy.htm', '<html><head><title>Legacy</title></head></html>')

    const entries = scanDocsDir(root, 'local')
    const logo = entries.find((entry) => entry.doc.slug === 'designs/one/assets/logo')!
    const card = entries.find((entry) => entry.doc.slug === 'designs/one/assets/card')!
    const intro = entries.find((entry) => entry.doc.slug === 'designs/one/assets/intro')!
    const button = entries.find((entry) => entry.doc.slug === 'designs/one/assets/button')!
    const widget = entries.find((entry) => entry.doc.slug === 'designs/one/assets/widget')!
    const legacy = entries.find((entry) => entry.doc.slug === 'designs/one/assets/legacy')!
    const validation = scanAndValidateLocalDocs({
      contentDir: makeTempDir(),
      localDocsDir: root,
      isBuild: false,
    })

    expect(logo.doc.type).toBe('asset')
    expect(logo.doc.assetFormat).toBe('svg')
    expect(logo.doc.title).toBe('Logo')
    expect(resolveLocalRawRequest('designs/one/assets/logo.svg', entries)).toMatchObject({
      kind: 'file',
      contentType: 'image/svg+xml',
    })

    expect(card.doc.type).toBe('asset')
    expect(card.doc.assetFormat).toBe('tsx')
    expect(card.doc.sourceFiles?.[0]?.content).toContain('Card')
    expect(resolveLocalRawRequest('designs/one/assets/card.tsx', entries)).toMatchObject({
      kind: 'file',
      contentType: 'text/plain; charset=utf-8',
    })

    expect(intro.doc.type).toBe('asset')
    expect(intro.doc.assetFormat).toBe('html')
    expect(intro.doc.title).toBe('Intro')
    expect(button.doc.type).toBe('asset')
    expect(button.doc.assetFormat).toBe('html')
    expect(button.doc.sourceFiles?.[0]?.filename).toBe('button.tsx')
    expect(widget.doc.sourceFiles?.[0]?.filename).toBe('widget.jsx')
    expect(legacy.doc.type).toBe('asset')
    expect(legacy.doc.assetFormat).toBe('htm')
    expect(validation.issues).toEqual([])
  })
})
