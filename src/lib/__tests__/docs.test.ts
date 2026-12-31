import { describe, expect, it } from 'vitest'
import {
  buildHtmlDocument,
  extractHtmlMetadata,
  extractHtmlTitle,
  getAssetFormat,
  getAssetFormatLabel,
  getAssetContentType,
  getRawEntryUrl,
  getStatusFromFolder,
  isBlockedAssetPath,
  isValidSlug,
  parseMarkdownDoc,
  parseDocType,
  parseMetaJson,
  parseStatus,
  resolveStatusFromLegacy,
  validateDocSlugs,
} from '../docs'

describe('slug validation', () => {
  it('accepts flat and folder-mirrored slugs', () => {
    expect(isValidSlug('hello-docs')).toBe(true)
    expect(isValidSlug('making-software')).toBe(true)
    expect(isValidSlug('making-software/design-system')).toBe(true)
    expect(isValidSlug('making-software/components/reading-toolbar')).toBe(true)
  })

  it('rejects malformed and reserved slugs', () => {
    expect(isValidSlug('')).toBe(false)
    expect(isValidSlug('/leading-slash')).toBe(false)
    expect(isValidSlug('trailing-slash/')).toBe(false)
    expect(isValidSlug('double//slash')).toBe(false)
    expect(isValidSlug('Upper-Case')).toBe(false)
    expect(isValidSlug('../escape')).toBe(false)
    expect(isValidSlug('raw')).toBe(false)
    expect(isValidSlug('raw/pitch-deck')).toBe(false)
    expect(isValidSlug('studio')).toBe(false)
    expect(isValidSlug('studio/settings')).toBe(false)
    expect(isValidSlug('api/events')).toBe(false)
    expect(isValidSlug('designs/shared/assets/logo')).toBe(true)
    expect(isValidSlug('assets/logo')).toBe(true)
    expect(isValidSlug('_assets/app')).toBe(false)
  })

  it('detects duplicate slugs and reserved prefixes across docs', () => {
    const issues = validateDocSlugs([
      { slug: 'reading-toolbar', location: 'local:unlisted/reading-toolbar.html' },
      {
        slug: 'reading-toolbar',
        location: 'local:unlisted/making-software/components/reading-toolbar',
      },
      { slug: 'studio/demo', location: 'local:unlisted/studio/demo.md' },
    ])

    expect(issues).toHaveLength(2)
    expect(issues.some((i) => i.kind === 'duplicate' && i.slug === 'reading-toolbar')).toBe(true)
    expect(issues.some((i) => i.kind === 'reserved' && i.slug === 'studio/demo')).toBe(true)
  })
})

describe('asset path blocking', () => {
  it('blocks traversal, dotfiles, feedback, and meta.json everywhere', () => {
    expect(isBlockedAssetPath('../secret.txt', { allowSource: true })).toBe(true)
    expect(isBlockedAssetPath('sub/../../secret.txt', { allowSource: true })).toBe(true)
    expect(isBlockedAssetPath('.gitignore', { allowSource: true })).toBe(true)
    expect(isBlockedAssetPath('feedback/123.json', { allowSource: true })).toBe(true)
    expect(isBlockedAssetPath('meta.json', { allowSource: true })).toBe(true)
    expect(isBlockedAssetPath('pitch.meta.json', { allowSource: true })).toBe(true)
  })

  it('blocks source.* in production and allows it when allowSource is true', () => {
    expect(isBlockedAssetPath('source.png', { allowSource: false })).toBe(true)
    expect(isBlockedAssetPath('source.jpg', { allowSource: false })).toBe(true)
    expect(isBlockedAssetPath('source.png', { allowSource: true })).toBe(false)
  })

  it('allows normal bundle assets', () => {
    expect(isBlockedAssetPath('index.html')).toBe(false)
    expect(isBlockedAssetPath('canvas.js')).toBe(false)
    expect(isBlockedAssetPath('v2.html')).toBe(false)
    expect(isBlockedAssetPath('assets/diagram.svg')).toBe(false)
  })
})

describe('metadata and parsing', () => {
  it('parses meta.json cleanly (including canonical status and legacy fallback) and rejects invalid JSON', () => {
    const parsed = parseMetaJson(
      JSON.stringify({
        slug: 'reading-toolbar',
        title: 'Reading Toolbar',
        type: 'asset',
        status: 'public',
        tags: ['ui', 'toolbar'],
      }),
    )

    expect(parsed).toEqual({
      slug: 'reading-toolbar',
      title: 'Reading Toolbar',
      type: 'asset',
      status: 'public',
      tags: ['ui', 'toolbar'],
    })

    const legacy = parseMetaJson(
      JSON.stringify({
        published: true,
        visibility: 'email',
      }),
    )
    expect(legacy).toEqual({
      published: true,
      visibility: 'email',
    })

    expect(parseMetaJson('{not json')).toBeNull()
  })

  it('resolves canonical status with legacy published/visibility fallback', () => {
    expect(parseStatus('draft')).toBe('draft')
    expect(parseStatus('email')).toBe('email')
    expect(parseStatus('unknown')).toBe('draft')

    // Canonical status takes precedence over legacy keys
    expect(
      resolveStatusFromLegacy({
        status: 'email',
        published: false,
        visibility: 'public',
        fallback: 'draft',
      }),
    ).toBe('email')

    // Legacy published: false -> draft regardless of visibility/folder
    expect(
      resolveStatusFromLegacy({
        published: false,
        visibility: 'public',
        fallback: 'public',
      }),
    ).toBe('draft')

    // Legacy published: true uses visibility or non-draft folder fallback
    expect(
      resolveStatusFromLegacy({
        published: true,
        visibility: 'passcode',
        fallback: 'draft',
      }),
    ).toBe('passcode')
    expect(
      resolveStatusFromLegacy({
        published: true,
        fallback: 'public',
      }),
    ).toBe('public')
    expect(
      resolveStatusFromLegacy({
        published: true,
        fallback: 'draft',
      }),
    ).toBe('unlisted')
  })

  it('accepts only current document types and derives useful asset format labels', () => {
    expect(parseDocType('doc')).toBe('doc')
    expect(parseDocType('deck')).toBe('deck')
    expect(parseDocType('canvas')).toBe('canvas')
    expect(parseDocType('asset')).toBe('asset')
    expect(parseDocType('markdown')).toBe('doc')
    expect(parseDocType('html')).toBe('doc')
    expect(parseDocType('component')).toBe('doc')
    expect(getAssetFormat('logo.svg')).toBe('svg')
    expect(getAssetFormat('Card.TSX')).toBe('tsx')
    expect(getAssetFormat('notes.md')).toBeUndefined()
    expect(getAssetFormatLabel('jpeg')).toBe('JPG')
    expect(getAssetFormatLabel('tsx')).toBe('TSX')
    expect(getAssetFormatLabel(undefined)).toBe('HTML')
  })

  it('extracts HTML <title> and builds HTML/component docs with fallbacks', () => {
    const html = '<!doctype html><html><head><title>Brand Audit 2026</title></head><body></body></html>'
    expect(extractHtmlTitle(html)).toBe('Brand Audit 2026')

    const doc = buildHtmlDocument({
      slug: 'brand-audit',
      html,
      source: 'local',
      defaultType: 'deck',
      defaultStatus: 'draft',
      isBundle: false,
    })

    expect(doc.title).toBe('Brand Audit 2026')
    expect(doc.type).toBe('deck')
    expect(doc.status).toBe('draft')
    expect(getRawEntryUrl(doc)).toBe('/raw/brand-audit')
  })

  it('extracts HTML head metadata regardless of meta attribute order and decodes entities', () => {
    const html = `<html><head>
      <title>Old &amp; ignored</title>
      <meta content="A&amp;B &#183; Design" name="description">
      <meta name="doc:title" content="Canvas &middot; One">
      <meta content="2026-12-19" name="doc:date">
      <meta name="doc:tags" content="design, taste">
      <meta content="canvas" name="doc:type">
    </head><body></body></html>`

    expect(extractHtmlMetadata(html)).toEqual({
      title: 'Canvas · One',
      description: 'A&B · Design',
      date: '2026-12-19',
      type: 'canvas',
      tags: ['design', 'taste'],
    })
    expect(extractHtmlTitle(html)).toBe('Canvas · One')

    const doc = buildHtmlDocument({
      slug: 'designs/one/canvas',
      html,
      source: 'local',
      defaultType: 'deck',
      isBundle: true,
    })
    expect(doc.type).toBe('canvas')
    expect(doc.title).toBe('Canvas · One')
    expect(doc.description).toBe('A&B · Design')
    expect(doc.date).toBe('2026-12-19')
    expect(doc.tags).toEqual(['design', 'taste'])
  })

  it('uses the asset file extension in its raw URL', () => {
    expect(
      getRawEntryUrl({
        slug: 'designs/one/assets/logo',
        type: 'asset',
        assetFormat: 'svg',
        isBundle: false,
      }),
    ).toBe('/raw/designs/one/assets/logo.svg')
  })

  it('supports frontmatter slug override, canonical status, and legacy fallback on markdown docs', () => {
    const doc = parseMarkdownDoc(
      'nested/original-name',
      `---
title: Custom Doc
slug: vanity-doc
status: email
---
# Ignored Heading
Body text`,
      'local',
      { status: 'public' },
    )

    expect(doc.slug).toBe('vanity-doc')
    expect(doc.status).toBe('email')
    expect(doc.type).toBe('doc')

    const legacyDoc = parseMarkdownDoc(
      'nested/legacy-doc',
      `---
title: Legacy Doc
published: true
---
Body`,
      'local',
      { status: 'public' },
    )
    expect(legacyDoc.status).toBe('public')
  })

  it('maps top-level staging folders to default status', () => {
    expect(getStatusFromFolder('drafts')).toBe('draft')
    expect(getStatusFromFolder('DRAFTS')).toBe('draft')
    expect(getStatusFromFolder('public')).toBe('public')
    expect(getStatusFromFolder('unlisted')).toBe('unlisted')
    expect(getStatusFromFolder('gated')).toBe('passcode')
    expect(getStatusFromFolder('designs')).toBeUndefined()
    expect(getStatusFromFolder(undefined)).toBeUndefined()
  })

  it('maps common asset extensions to Content-Type headers', () => {
    expect(getAssetContentType('index.html')).toBe('text/html; charset=utf-8')
    expect(getAssetContentType('canvas.js')).toBe('text/javascript; charset=utf-8')
    expect(getAssetContentType('source.png')).toBe('image/png')
    expect(getAssetContentType('icon.svg')).toBe('image/svg+xml')
  })
})
