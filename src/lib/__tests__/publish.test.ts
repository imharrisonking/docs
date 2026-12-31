import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { scanDocsDir } from '../local-docs.node'
import {
  buildD1DeleteSql,
  buildD1StatusSql,
  buildD1UpsertSql,
  buildStatusPlan,
  buildUploadPlan,
  NotImplementedError,
  resolveTargetDoc,
} from '../publish.node'

const tempDirs: string[] = []

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'harrison-docs-publish-'))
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
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true })
  }
})

describe('publish planner', () => {
  it('always uploads first-time docs as Studio-only drafts and excludes source.*, feedback/, dotfiles, meta.json, decisions.md, and nested bundles', () => {
    const root = makeTempDir()

    writeFile(
      root,
      'public/making-software/index.html',
      '<html><head><title>Making Software</title></head><body>Canvas</body></html>',
    )
    writeFile(root, 'public/making-software/canvas.js', 'console.log(1)')
    writeFile(root, 'public/making-software/annotate.js', 'console.log(2)')
    writeFile(root, 'public/making-software/source.png', 'screenshot-bytes')
    writeFile(root, 'public/making-software/decisions.md', '# Decisions')
    writeFile(root, 'public/making-software/.gitignore', 'source.png\n')
    writeFile(root, 'public/making-software/feedback/1.json', '{"note":"hi"}')
    writeFile(
      root,
      'public/making-software/meta.json',
      JSON.stringify({ status: 'public' }),
    )
    writeFile(
      root,
      'public/making-software/design-system/index.html',
      '<html><head><title>Design System</title></head></html>',
    )
    writeFile(
      root,
      'public/making-software/components/shared.css',
      ':root { --gap: 8px; }',
    )
    writeFile(
      root,
      'public/making-software/notes/private.md',
      '---\npublished: false\n---\n# Secret draft note',
    )
    writeFile(
      root,
      'public/making-software/components/reading-toolbar/preview.html',
      '<html><head><title>Reading Toolbar</title></head></html>',
    )
    writeFile(
      root,
      'public/making-software/components/reading-toolbar/ReadingToolbar.tsx',
      'export const ReadingToolbar = () => null',
    )

    const entries = scanDocsDir(root, 'local')
    const target = resolveTargetDoc('making-software', entries, {
      docsDir: root,
    })
    expect(target).not.toBeNull()

    const plan = buildUploadPlan(target!, entries, {
      bucketName: 'harrisonk-ing-docs',
      existingRemote: null,
      nowIso: '2026-12-19T12:00:00.000Z',
    })

    // First upload MUST be Studio-only draft even though local folder is public/
    expect(plan.isFirstUpload).toBe(true)
    expect(plan.d1Row.status).toBe('draft')
    expect(plan.studioUrl).toBe(
      'https://docs.harrisonk.ing/studio?doc=making-software',
    )

    // Only safe bundle files uploaded (including shared components/shared.css),
    // excluding source.png, feedback/, decisions.md, dotfiles, meta.json, nested bundles, and standalone child docs
    expect(plan.files.map((f) => f.r2Key).sort()).toEqual([
      'making-software/annotate.js',
      'making-software/canvas.js',
      'making-software/components/shared.css',
      'making-software/index.html',
    ])

    const excludedPaths = plan.excluded.map((e) => e.relativePath)
    expect(excludedPaths).toContain('source.png')
    expect(excludedPaths).toContain('feedback/')
    expect(excludedPaths).toContain('decisions.md')
    expect(excludedPaths).toContain('.gitignore')
    expect(excludedPaths).toContain('meta.json')
    expect(excludedPaths).toContain('design-system/')
    expect(excludedPaths).toContain('components/reading-toolbar/')
    expect(excludedPaths).toContain('notes/private.md')

    // Re-uploading an already-live doc preserves its remote status
    const reupload = buildUploadPlan(target!, entries, {
      bucketName: 'harrisonk-ing-docs',
      existingRemote: {
        slug: 'making-software',
        status: 'public',
      },
      includeDecisions: true,
    })
    expect(reupload.isFirstUpload).toBe(false)
    expect(reupload.d1Row.status).toBe('public')
    expect(reupload.files.map((f) => f.r2Key)).toContain(
      'making-software/decisions.md',
    )
  })

  it('resolves docs by filesystem path from outside the docs repo', () => {
    const root = makeTempDir()
    writeFile(
      root,
      'unlisted/components/reading-toolbar/preview.html',
      '<html><head><title>Toolbar</title></head></html>',
    )
    writeFile(
      root,
      'unlisted/components/reading-toolbar/ReadingToolbar.tsx',
      'export const ReadingToolbar = () => null',
    )

    const entries = scanDocsDir(root, 'local')
    const byFolder = resolveTargetDoc(
      path.join(root, 'unlisted/components/reading-toolbar'),
      entries,
      { cwd: '/tmp', docsDir: root },
    )
    expect(byFolder?.doc.slug).toBe('components/reading-toolbar')
  })

  it('plans status changes cleanly and throws NotImplementedError for passcode/email gates', () => {
    expect(buildStatusPlan('pitch-deck', 'draft')).toMatchObject({
      slug: 'pitch-deck',
      status: 'draft',
    })
    expect(buildStatusPlan('pitch-deck', 'unlisted')).toMatchObject({
      slug: 'pitch-deck',
      status: 'unlisted',
    })
    expect(buildStatusPlan('pitch-deck', 'public')).toMatchObject({
      slug: 'pitch-deck',
      status: 'public',
    })

    expect(() => buildStatusPlan('pitch-deck', 'passcode')).toThrow(
      NotImplementedError,
    )
    expect(() => buildStatusPlan('pitch-deck', 'email')).toThrow(
      NotImplementedError,
    )
  })

  it('escapes quotes safely in generated D1 SQL statements', () => {
    const sql = buildD1UpsertSql({
      slug: 'harrisons-deck',
      title: "Harrison's Q4 Deck",
      description: "Bob's & Alice's brief",
      type: 'deck',
      assetFormat: null,
      r2Key: 'harrisons-deck.html',
      isBundle: false,
      entryFile: null,
      sourceFilenames: [],
      status: 'draft',
      tags: ['deck'],
      docDate: '2026-12-19',
      updatedAt: '2026-12-19T12:00:00.000Z',
    })

    expect(sql).toContain("'Harrison''s Q4 Deck'")
    expect(sql).toContain("'Bob''s & Alice''s brief'")
    // ON CONFLICT update preserves existing remote status column
    expect(sql).toContain('ON CONFLICT(slug) DO UPDATE SET')
    expect(sql.split('ON CONFLICT')[1]).not.toContain('status =')

    expect(
      buildD1StatusSql('harrisons-deck', {
        status: 'public',
        updatedAt: '2026-12-19T12:05:00.000Z',
      }),
    ).toContain("SET status = 'public'")

    expect(buildD1DeleteSql('harrisons-deck')).toBe(
      "DELETE FROM docs WHERE slug = 'harrisons-deck';",
    )
  })

  it('keeps nested standalone component source R2 keys aligned with d1Row.sourceFilenames', () => {
    const root = makeTempDir()
    writeFile(
      root,
      'unlisted/ui/toolbar.html',
      '<html><head><title>Toolbar</title></head><body>Hi</body></html>',
    )
    writeFile(
      root,
      'unlisted/ui/toolbar.source.tsx',
      'export const Toolbar = () => null',
    )

    const entries = scanDocsDir(root, 'local')
    const target = resolveTargetDoc('ui/toolbar', entries, { docsDir: root })
    expect(target).not.toBeNull()

    const plan = buildUploadPlan(target!, entries, {
      bucketName: 'harrisonk-ing-docs',
    })

    expect(plan.files.map((f) => f.r2Key)).toEqual([
      'ui/toolbar.html',
      'ui/toolbar.source.tsx',
    ])
    expect(plan.d1Row.sourceFilenames).toEqual(['ui/toolbar.source.tsx'])
  })

  it('resolves and plans uploads for documents inside top-level drafts/ folder', () => {
    const root = makeTempDir()
    writeFile(
      root,
      'drafts/acme/design-system/index.html',
      '<html><head><title>Design System · Acme UI</title></head><body>DS</body></html>',
    )

    const entries = scanDocsDir(root, 'local')
    const byPath = resolveTargetDoc(
      path.join(root, 'drafts/acme/design-system'),
      entries,
      { cwd: '/tmp', docsDir: root },
    )
    expect(byPath?.doc.slug).toBe('acme/design-system')

    const plan = buildUploadPlan(byPath!, entries, {
      bucketName: 'harrisonk-ing-docs',
      existingRemote: null,
    })
    expect(plan.slug).toBe('acme/design-system')
    expect(plan.d1Row.status).toBe('draft')
    expect(plan.files.map((f) => f.r2Key)).toEqual([
      'acme/design-system/index.html',
    ])
  })

  it('uploads standalone image assets with their original file extension and format metadata', () => {
    const root = makeTempDir()
    writeFile(root, 'drafts/designs/shared/assets/wordmark.svg', '<svg><title>Wordmark</title></svg>')
    writeFile(
      root,
      'drafts/designs/shared/assets/wordmark.meta.json',
      JSON.stringify({ title: 'Wordmark', description: 'Shared logo' }),
    )

    const entries = scanDocsDir(root, 'local')
    const target = resolveTargetDoc('designs/shared/assets/wordmark', entries)
    expect(target).not.toBeNull()

    const plan = buildUploadPlan(target!, entries, {
      bucketName: 'harrisonk-ing-docs',
      existingRemote: null,
    })
    expect(plan.type).toBe('asset')
    expect(plan.d1Row.assetFormat).toBe('svg')
    expect(plan.files.map((file) => file.r2Key)).toEqual([
      'designs/shared/assets/wordmark.svg',
    ])
  })
})
