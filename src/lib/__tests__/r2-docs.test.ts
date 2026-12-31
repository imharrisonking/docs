import { describe, expect, it } from 'vitest'
import {
  createRawResponse,
  getR2DocBySlug,
  listAllR2Docs,
  listR2PublicDocs,
  resolveR2RawAsset,
  type R2BucketLike,
} from '../r2-docs'

function createFakeBucket(
  files: Record<string, string>,
  onGet?: (key: string) => void,
): R2BucketLike {
  return {
    async get(key, options) {
      onGet?.(key)
      if (!(key in files)) return null
      const full = files[key]!
      const slice = options?.range
        ? full.slice(options.range.offset, options.range.offset + options.range.length)
        : full
      return {
        key,
        size: full.length,
        body: slice,
        async text() {
          return slice
        },
        async json<T>() {
          return JSON.parse(slice) as T
        },
      }
    },
    async head(key) {
      return key in files ? { key, size: files[key]!.length } : null
    },
    async list(options) {
      const prefix = options?.prefix ?? ''
      const keys = Object.keys(files).filter((key) => key.startsWith(prefix))
      return {
        objects: keys.map((key) => ({ key })),
        truncated: false,
      }
    },
  }
}

describe('R2 docs & /raw/$ enforcement', () => {
  const bucket = createFakeBucket({
    'public-deck.html': '<html><head><title>Public Deck</title></head><body>Hi</body></html>',
    'public-deck.meta.json': JSON.stringify({ status: 'public' }),

    'draft-deck.html': '<html><head><title>Draft Deck</title></head><body>Draft</body></html>',
    'draft-deck.meta.json': JSON.stringify({ status: 'draft' }),

    'secret-deck.html': '<html><head><title>Secret Deck</title></head><body>Secret</body></html>',
    'secret-deck.meta.json': JSON.stringify({ status: 'passcode' }),

    'newsletter-doc.html': '<html><head><title>Newsletter Doc</title></head><body>List</body></html>',
    'newsletter-doc.meta.json': JSON.stringify({ status: 'email' }),

    'making-software/index.html': '<html><head><title>Making Software</title></head><body>Canvas</body></html>',
    'making-software/canvas.js': 'console.log("ok")',
    'making-software/diagram.svg': '<svg></svg>',
    'making-software/source.png': 'should-never-be-served',
    'making-software/feedback/1.json': '{"note":"private"}',
    'making-software/meta.json': JSON.stringify({ status: 'unlisted' }),

    'making-software/components/reading-toolbar/preview.html': '<html><body>Toolbar</body></html>',
    'making-software/components/reading-toolbar/ReadingToolbar.tsx': 'export const ReadingToolbar = () => null',
    'making-software/components/reading-toolbar/meta.json': JSON.stringify({
      title: 'Reading Toolbar',
      status: 'public',
    }),

    'designs/one/assets/logo.svg': '<svg><title>Logo</title></svg>',
    'designs/one/assets/logo.meta.json': JSON.stringify({
      title: 'Brand Logo',
      type: 'asset',
      assetFormat: 'svg',
      status: 'public',
    }),
    'designs/one/assets/button.html': '<html><head><title>Button</title></head></html>',
    'designs/one/assets/button.css': '.button { color: red; }',
    'designs/one/assets/button.meta.json': JSON.stringify({
      title: 'Button Asset',
      type: 'asset',
      assetFormat: 'html',
      sourceFiles: ['designs/one/assets/button.css'],
      status: 'public',
    }),
    'designs/shared/assets/card.tsx': 'export const Card = () => null',
    'designs/shared/assets/card.svg': '<svg><title>Old Card</title></svg>',
    'designs/shared/assets/card.meta.json': JSON.stringify({
      title: 'Shared Card',
      type: 'asset',
      assetFormat: 'tsx',
      status: 'public',
    }),
    'brand/mark.png': 'png-bytes',
    'brand/mark.meta.json': JSON.stringify({
      title: 'Brand Mark',
      status: 'public',
    }),
  })

  it('lists only published public docs from R2', async () => {
    const docs = await listR2PublicDocs(bucket)
    expect(docs.map((d) => d.slug).sort()).toEqual([
      'brand/mark',
      'designs/one/assets/button',
      'designs/one/assets/logo',
      'designs/shared/assets/card',
      'making-software/components/reading-toolbar',
      'public-deck',
    ])
  })

  it('loads and serves standalone asset files by their concrete format', async () => {
    const logo = await getR2DocBySlug(bucket, 'designs/one/assets/logo')
    expect(logo?.kind).toBe('ok')
    if (logo?.kind === 'ok') {
      expect(logo.doc.type).toBe('asset')
      expect(logo.doc.assetFormat).toBe('svg')
      expect(logo.doc.title).toBe('Brand Logo')
    }

    const rawLogo = await resolveR2RawAsset(bucket, 'designs/one/assets/logo.svg')
    expect(rawLogo.status).toBe(200)
    if (rawLogo.status === 200) {
      expect(rawLogo.contentType).toBe('image/svg+xml')
    }

    const card = await getR2DocBySlug(bucket, 'designs/shared/assets/card')
    expect(card?.kind).toBe('ok')
    if (card?.kind === 'ok') {
      expect(card.doc.type).toBe('asset')
      expect(card.doc.assetFormat).toBe('tsx')
      expect(card.doc.sourceFiles?.[0]?.content).toContain('Card')
    }
    expect((await resolveR2RawAsset(bucket, 'designs/shared/assets/card.tsx')).status).toBe(200)
    expect((await resolveR2RawAsset(bucket, 'designs/shared/assets/card.svg')).status).toBe(404)

    const sidecarImage = await getR2DocBySlug(bucket, 'brand/mark')
    expect(sidecarImage?.kind).toBe('ok')
    if (sidecarImage?.kind === 'ok') {
      expect(sidecarImage.doc.type).toBe('asset')
      expect(sidecarImage.doc.assetFormat).toBe('png')
      expect(sidecarImage.doc.title).toBe('Brand Mark')
    }
    expect((await resolveR2RawAsset(bucket, 'brand/mark.png')).status).toBe(200)
    const buttonCss = await resolveR2RawAsset(
      bucket,
      'designs/one/assets/button.css',
    )
    expect(buttonCss.status).toBe(200)
    if (buttonCss.status === 200) {
      expect(buttonCss.contentType).toBe('text/css; charset=utf-8')
    }
  })

  it('loads component source files from R2 and hides drafts / gates passcode docs', async () => {
    const toolbar = await getR2DocBySlug(
      bucket,
      'making-software/components/reading-toolbar',
    )
    expect(toolbar?.kind).toBe('ok')
    if (toolbar?.kind === 'ok') {
      expect(toolbar.doc.type).toBe('asset')
      expect(toolbar.doc.sourceFiles?.[0]?.filename).toBe('ReadingToolbar.tsx')
    }

    expect(await getR2DocBySlug(bucket, 'draft-deck')).toBeNull()

    const secret = await getR2DocBySlug(bucket, 'secret-deck')
    expect(secret?.kind).toBe('gated')
    if (secret?.kind === 'gated') {
      expect(secret.meta.status).toBe('passcode')
    }

    const newsletter = await getR2DocBySlug(bucket, 'newsletter-doc')
    expect(newsletter?.kind).toBe('gated')
    if (newsletter?.kind === 'gated') {
      expect(newsletter.meta.status).toBe('email')
    }
  })

  it('enforces status and blocked asset rules on /raw/$', async () => {
    const okHtml = await resolveR2RawAsset(bucket, 'public-deck')
    expect(okHtml.status).toBe(200)
    const okRes = createRawResponse(okHtml)
    expect(okRes.headers.get('Content-Type')).toBe('text/html; charset=utf-8')
    expect(okRes.headers.get('X-Robots-Tag')).toBe('noindex, nofollow')

    // Draft -> 404
    expect((await resolveR2RawAsset(bucket, 'draft-deck')).status).toBe(404)

    // Gated (passcode or email) -> 403
    expect((await resolveR2RawAsset(bucket, 'secret-deck')).status).toBe(403)
    expect((await resolveR2RawAsset(bucket, 'newsletter-doc')).status).toBe(403)

    // Bundle root redirects to entry HTML
    expect(await resolveR2RawAsset(bucket, 'making-software')).toEqual({
      status: 302,
      location: '/raw/making-software/index.html',
    })

    // Bundle JS asset -> 200
    const jsAsset = await resolveR2RawAsset(bucket, 'making-software/canvas.js')
    expect(jsAsset.status).toBe(200)
    if (jsAsset.status === 200) {
      expect(jsAsset.contentType).toBe('text/javascript; charset=utf-8')
    }
    expect(
      (await resolveR2RawAsset(bucket, 'making-software/diagram.svg')).status,
    ).toBe(200)

    // Blocked assets in production -> 404
    expect((await resolveR2RawAsset(bucket, 'making-software/source.png')).status).toBe(404)
    expect((await resolveR2RawAsset(bucket, 'making-software/feedback/1.json')).status).toBe(404)
    expect((await resolveR2RawAsset(bucket, 'making-software/meta.json')).status).toBe(404)
    expect((await resolveR2RawAsset(bucket, 'making-software/../public-deck.html')).status).toBe(404)
  })

  it('allows Studio owner mode to list and preview drafts & gated docs while keeping blocked assets locked', async () => {
    const allDocs = await listAllR2Docs(bucket)
    expect(allDocs.map((d) => d.slug).sort()).toEqual([
      'brand/mark',
      'designs/one/assets/button',
      'designs/one/assets/logo',
      'designs/shared/assets/card',
      'draft-deck',
      'making-software',
      'making-software/components/reading-toolbar',
      'newsletter-doc',
      'public-deck',
      'secret-deck',
    ])

    const ownerDraft = await getR2DocBySlug(bucket, 'draft-deck', {
      includeDrafts: true,
      bypassGates: true,
    })
    expect(ownerDraft?.kind).toBe('ok')

    const ownerSecret = await getR2DocBySlug(bucket, 'secret-deck', {
      includeDrafts: true,
      bypassGates: true,
    })
    expect(ownerSecret?.kind).toBe('ok')

    // Owner raw serving allows drafts & gated docs, redirects under /api/studio/raw
    expect((await resolveR2RawAsset(bucket, 'draft-deck', { owner: true })).status).toBe(200)
    expect((await resolveR2RawAsset(bucket, 'secret-deck', { owner: true })).status).toBe(200)
    expect(
      await resolveR2RawAsset(bucket, 'making-software', {
        owner: true,
        rawBasePath: '/api/studio/raw',
      }),
    ).toEqual({
      status: 302,
      location: '/api/studio/raw/making-software/index.html',
    })

    // Still blocks source.* and feedback/* in production even in owner mode
    expect(
      (await resolveR2RawAsset(bucket, 'making-software/source.png', { owner: true })).status,
    ).toBe(404)
    expect(
      (await resolveR2RawAsset(bucket, 'making-software/feedback/1.json', { owner: true })).status,
    ).toBe(404)
  })

  it('honors D1 metaOverride as single source of truth for status', async () => {
    // draft-deck.meta.json says status: 'draft', but D1 override flips it live to public
    const publishedViaD1 = await getR2DocBySlug(bucket, 'draft-deck', {
      metaOverride: {
        slug: 'draft-deck',
        title: 'Draft Promoted',
        type: 'deck',
        status: 'public',
        tags: [],
        source: 'r2',
      },
    })
    expect(publishedViaD1?.kind).toBe('ok')
    if (publishedViaD1?.kind === 'ok') {
      expect(publishedViaD1.doc.title).toBe('Draft Promoted')
      expect(publishedViaD1.doc.status).toBe('public')
    }

    // Raw serving also honors lookupMeta override (draft -> 200 when D1 sets status to unlisted)
    const rawPromoted = await resolveR2RawAsset(bucket, 'draft-deck', {
      lookupMeta: async () => ({
        slug: 'draft-deck',
        title: 'Draft Promoted',
        type: 'deck',
        status: 'unlisted',
        tags: [],
        source: 'r2',
      }),
    })
    expect(rawPromoted.status).toBe(200)

    // And taking a previously-public R2 doc back to draft in D1 returns 404 publicly
    const rawDemoted = await resolveR2RawAsset(bucket, 'public-deck', {
      lookupMeta: async () => ({
        slug: 'public-deck',
        title: 'Public Deck',
        type: 'deck',
        status: 'draft',
        tags: [],
        source: 'r2',
      }),
    })
    expect(rawDemoted.status).toBe(404)
  })

  it('serves bundle MP4 videos with video/mp4, HTTP Range 206/416, and single R2 get', async () => {
    const getCalls: string[] = []
    const mediaBucket = createFakeBucket(
      {
        'designs/acme/canvas/index.html': '<html><body>Canvas</body></html>',
        'designs/acme/canvas/meta.json': JSON.stringify({ status: 'public' }),
        'designs/acme/canvas/hero.mp4': '0123456789abcdefghij',
      },
      (key) => getCalls.push(key),
    )

    // Full request: video/mp4, Accept-Ranges: bytes, and only one R2 get for the mp4
    const full = await resolveR2RawAsset(mediaBucket, 'designs/acme/canvas/hero.mp4')
    expect(full.status).toBe(200)
    if (full.status === 200) {
      expect(full.contentType).toBe('video/mp4')
      const resp = createRawResponse(full)
      expect(resp.headers.get('Accept-Ranges')).toBe('bytes')
      expect(resp.headers.get('Content-Length')).toBe('20')
    }
    expect(getCalls.filter((k) => k.endsWith('.mp4'))).toHaveLength(1)

    // Byte range request -> 206 Partial Content
    const partial = await resolveR2RawAsset(
      mediaBucket,
      'designs/acme/canvas/hero.mp4',
      { rangeHeader: 'bytes=4-9' },
    )
    expect(partial.status).toBe(206)
    if (partial.status === 206) {
      expect(partial.body).toBe('456789')
      expect(partial.contentRange).toBe('bytes 4-9/20')
      expect(partial.contentLength).toBe(6)
      const resp = createRawResponse(partial)
      expect(resp.status).toBe(206)
      expect(resp.headers.get('Content-Range')).toBe('bytes 4-9/20')
      expect(resp.headers.get('Content-Length')).toBe('6')
    }

    // Out-of-bounds range -> 416 Range Not Satisfiable
    const oob = await resolveR2RawAsset(
      mediaBucket,
      'designs/acme/canvas/hero.mp4',
      { rangeHeader: 'bytes=50-100' },
    )
    expect(oob.status).toBe(416)
    const oobResp = createRawResponse(oob)
    expect(oobResp.status).toBe(416)
    expect(oobResp.headers.get('Content-Range')).toBe('bytes */20')
  })

  it('excludes bundle video files from R2 fallback document listing without reading video bodies', async () => {
    const getCalls: string[] = []
    const mediaBucket = createFakeBucket(
      {
        'project/index.html': '<html><body>Deck</body></html>',
        'project/meta.json': JSON.stringify({ status: 'public', title: 'Project Deck' }),
        'project/assets/hero.mp4': 'fake-large-binary-video-payload',
      },
      (key) => getCalls.push(key),
    )

    const publicDocs = await listR2PublicDocs(mediaBucket)
    const allDocs = await listAllR2Docs(mediaBucket)

    expect(publicDocs.map((d) => d.slug)).toEqual(['project'])
    expect(allDocs.map((d) => d.slug)).toEqual(['project'])
    expect(getCalls.filter((k) => k.endsWith('.mp4'))).toHaveLength(0)
  })

  it('retries range reads when a video object changes between head and get', async () => {
    let headCount = 0
    const v1 = '0123456789' // 10 bytes, etag v1
    const v2 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ' // 26 bytes, etag v2
    const racingBucket: R2BucketLike = {
      async head(key) {
        if (key === 'designs/acme/canvas/index.html') return { key, size: 10 }
        if (key === 'designs/acme/canvas/hero.mp4') {
          headCount += 1
          return headCount === 1
            ? { key, size: v1.length, etag: '"v1"' }
            : { key, size: v2.length, etag: '"v2"' }
        }
        return null
      },
      async get(key, options) {
        if (key === 'designs/acme/canvas/meta.json') {
          const text = JSON.stringify({ status: 'public' })
          return {
            key,
            size: text.length,
            body: text,
            async text() {
              return text
            },
            async json<T>() {
              return JSON.parse(text) as T
            },
          }
        }
        if (key === 'designs/acme/canvas/hero.mp4') {
          // Object was overwritten to v2 before `get` executes
          if (options?.onlyIf?.etagMatches && options.onlyIf.etagMatches !== '"v2"') {
            // R2 returns metadata without body when onlyIf fails
            return {
              key,
              size: v2.length,
              etag: '"v2"',
              async text() {
                return ''
              },
              async json<T>() {
                return null as T
              },
            }
          }
          const slice = options?.range
            ? v2.slice(options.range.offset, options.range.offset + options.range.length)
            : v2
          return {
            key,
            size: v2.length,
            etag: '"v2"',
            range: options?.range
              ? { offset: options.range.offset, length: slice.length }
              : undefined,
            body: slice,
            async text() {
              return slice
            },
            async json<T>() {
              return JSON.parse(slice) as T
            },
          }
        }
        return null
      },
      async list() {
        return { objects: [], truncated: false }
      },
    }

    const res = await resolveR2RawAsset(
      racingBucket,
      'designs/acme/canvas/hero.mp4',
      { rangeHeader: 'bytes=0-3' },
    )
    expect(res.status).toBe(206)
    if (res.status === 206) {
      expect(res.body).toBe('ABCD')
      expect(res.contentRange).toBe('bytes 0-3/26')
      expect(res.contentLength).toBe(4)
    }
    expect(headCount).toBe(2)
  })
})
