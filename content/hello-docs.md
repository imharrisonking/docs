---
title: Hello Docs
description: Starter Markdown document exercising the Portfolio reader, Vernier scrollbar, syntax-bloom code blocks, and hairline tables.
date: 2026-12-21
status: public
tags: [starter, portfolio, architecture]
---

This document is served directly by **TanStack Start** on **Cloudflare Workers** and styled with the **Portfolio** design system. It is intentionally long so you can test the right-hand Vernier section ruler, hover label reveal, scroll scrubbing, `⌘K` section jumps, and light/dark reading modes across several viewport heights.

> Readers should never feel the infrastructure. Chrome stays out of the way in warm paper and cobalt (or charcoal and amber in dark mode) until an action is deliberately invoked.

## System overview

Every document starts as a plain Markdown file or self-contained HTML artifact inside a local authoring folder. During local development (`npm run dev`), Vite scans both `content/` and an optional `LOCAL_DOCS_DIR` directory, validates every slug against reserved prefixes and duplicate collisions, and serves live previews with instant reload on file changes.

In production on `docs.harrisonk.ing`, local drafts are never bundled. Instead, published artifacts live in **Cloudflare R2** (`harrisonk-ing-docs`) while metadata and privacy-conscious viewer telemetry live in **Cloudflare D1** (`harrisonk-ing-docs-db`).

### Document types supported

The platform handles four first-class document types under one unified routing and preview contract:

| Type | Source layout | Viewer behavior | Status support |
| --- | --- | --- | --- |
| `doc` | Single `.md` file with YAML frontmatter | Editorial `0px` reading sheet, Vernier ruler, `More` settings, `⌘K` palette | All 5 states |
| `deck` | Standalone `.html` or `<folder>/index.html` | Sandboxed iframe with `Default`, `Full screen [F]`, and `Nested iframe [⇧F]` HUD | All 5 states |
| `canvas` | `canvas/index.html` + versioned `v*.html` | Sandboxed taste canvas preview with clean presentation controls | All 5 states |
| `asset` | Image files, code files, or `preview.html` bundle | Interactive preview, source `CodeBlock`, README notes, or checkerboard image view | All 5 states |

### Five-state access contract

Rather than splitting visibility across multiple booleans, every document occupies a single canonical `status`:

- `draft` — Uploaded to R2/D1 and visible inside `/studio` only; returns `404` on public routes.
- `unlisted` — Live via direct link only (`noindex, nofollow`), hidden from the `/` portal.
- `public` — Listed on the `/` portal and accessible directly at `/<slug>`.
- `passcode` — Hidden from `/`; renders the Portfolio passcode gate card requiring a name and shared passcode.
- `email` — Hidden from `/`; renders the Portfolio email-only gate card without a passcode field.

## Storage & routing architecture

Requests arrive at the Cloudflare Worker entrypoint and branch cleanly based on route prefix. Vite emits compiled framework assets under `/_assets/`, reserving `/assets/` for real document slugs.

### Slug resolution & safety rules

Slugs mirror nested folder hierarchies (for example `designs/portfolio/design-system`) after stripping top-level staging folders (`drafts/`, `public/`, `unlisted/`, `gated/`). Every raw asset request runs through strict path hygiene before touching R2:

```ts title="src/lib/docs.ts"
export function isBlockedAssetPath(
  assetPath: string,
  options: { allowSource?: boolean } = {},
): boolean {
  const { allowSource = false } = options
  if (!assetPath || assetPath.includes('\0') || assetPath.includes('\\')) {
    return true
  }
  const segments = assetPath.split('/')
  if (segments.some((s) => !s || s === '.' || s === '..' || s.startsWith('.'))) {
    return true
  }
  if (segments.some((s) => s.toLowerCase() === 'feedback')) return true

  const filename = segments[segments.length - 1]!.toLowerCase()
  if (filename === 'meta.json' || filename.endsWith('.meta.json')) return true
  if (!allowSource && /^source(\.[^/]+)?$/i.test(filename)) return true
  return false
}
```

Hover over the code block above (or click **Copy**) to watch the monochrome `Iosevka` tokens bloom into the active theme's syntax palette for 2.2 seconds.

### Raw bundle isolation

HTML decks, canvases, and interactive component previews are always rendered inside an isolated `<iframe>` backed by `/raw/<slug>` (or `/api/studio/raw/<slug>` inside Studio). Bundle roots issue a `302` redirect to their configured `entryFile` (`index.html` or `preview.html`) so relative CSS, JavaScript, and image paths resolve cleanly without colliding with the host application's styles.

## Typography & visual tokens

The Portfolio visual language pairs editorial warmth with crisp technical chrome across both light and dark modes:

| Role | Font family | Hosting | Usage |
| --- | --- | --- | --- |
| Display & Serif body | `EB Garamond` | Google Fonts | Headings, portal greetings, editorial Markdown body |
| Sans body & UI titles | `Inter` | Google Fonts | Toolbar titles, Studio document rows, optional Sans reading mode |
| Technical chrome | `Departure Mono` | Self-hosted `@fontsource` | `999px` pill buttons, `<kbd>` keycaps, status pills, Vernier ticks |
| Code & telemetry | `Iosevka` | Self-hosted `@fontsource` | Fenced code blocks, inline code, URLs, tabular line numbers |

### Light paper & charcoal dark pairing

Warm paper (`#fafaf7`) with cobalt (`#2563eb`) is the default theme. Switching to dark mode (`html.dark`) transitions smoothly to warm charcoal (`#222222`) with an elevated reading sheet and pill chrome (`#2a2a2a`), luminous amber accents (`oklch(78.79% 0.160506 64.4409)`), and a synchronous `<head>` theme initializer that avoids flash of wrong theme on initial paint.

## Reader ergonomics & shortcuts

The Markdown reader is designed for distraction-free reading on desktop and mobile while keeping controls one keystroke away:

- Press `C` to copy the raw Markdown source with a pixelated blur transition (`Copy .md ↔ Copied`).
- Press `D` to download the document directly as a `.md` file.
- Press `⌘K` (or `Ctrl+K`) to open or close the top-anchored reader Command palette for instant section jumps and typography/theme toggles.
- Open **More** to switch between `Serif` and `Sans`, step font size (`A− | 100% | A+`), toggle `Normal` (`720px`) vs `Wide` (`860px`) measure, change theme, or toggle `soundcn` audio feedback.

### Vernier section ruler

Along the right edge on desktop viewports, the Vernier ruler maps every `10px` tick proportionally across the document height and marks `H2` and `H3` headings with bold ticks. Hovering the ruler reveals uppercase section labels with instant hover highlighting, while clicking or dragging directly on the right-edge tick track scrubs smoothly through the document with zero CSS transition lag. On smaller viewports, a floating `44px` bottom pill opens a touch-friendly outline drawer.

## Owner Studio workspace

`/studio` is protected in production by **Cloudflare Access (Zero Trust)** with cryptographic RS256 JWT verification via `jose` against the team's JWKS endpoint.

```ts title="src/lib/studio-middleware.ts"
export const studioAuthMiddleware = createMiddleware().server(
  async ({ next, request }) => {
    const auth = await verifyStudioAuthServer(request)
    if (!auth.ok) {
      throw createUnauthorizedStudioResponse(auth)
    }
    return next({ context: { studioIdentity: auth.identity } })
  },
)
```

### Three-column desktop layout

Studio uses a three-column layout tuned for laptop and desktop viewports:

1. **Collapsible Folder Tree (`196px`)** — Derived automatically from slug segments with folder counts; collapses cleanly via the topbar icon toggle (or slides out as a Sheet on mobile).
2. **Inspector & Live Preview (`minmax(360px, 1fr)`)** — Expands to absorb freed width when the tree closes. Displays the cover card, status badge, hover-copy share grid, 3-cell analytics strip, and intensity-ramp region meters, or toggles inline Live Preview (`P`) and Full screen (`F`) without unmounting iframes.
3. **Document List (`max-width: 620px`)** — Scalable `Status`, `Type`, `Tag`, and `Sort` pill selects, removable filter chips, and sharp `0px` rows with a `3px` active accent indicator.

## Publishing workflow (`docs-cli`)

Publishing from local authoring folders to Cloudflare R2 and D1 runs through the portable `docs-cli` command:

```bash title="publish-workflow.sh"
# Inspect local validated slugs or remote D1 records
docs-cli list
docs-cli list --remote

# Preview and upload safely as a Studio-only draft
docs-cli upload welcome-r2 --dry-run
docs-cli upload welcome-r2

# Promote status in D1 without re-uploading R2 files
docs-cli status welcome-r2 public
```

First uploads always start as `draft` so nothing becomes public accidentally. Re-uploads refresh content and metadata while preserving the existing remote `status` in D1.

## Privacy-conscious viewer analytics

Viewer telemetry is designed to stay comfortably within Cloudflare D1's free tier while giving owners actionable signal per document:

- Daily-salted SHA-256 `viewer_hash` counts unique readers without storing raw IP addresses.
- Country and city breakdowns come straight from Cloudflare's edge `request.cf` metadata with no third-party GeoIP calls.
- Active reading time uses hide/unload-only beacons (`visibilitychange` + `pagehide` via `navigator.sendBeacon`) with zero background polling timers (~2 D1 writes per visit).
- Studio previews, localhost dev traffic, authenticated owner sessions, and known bots are excluded automatically.

## Verification checklist

- [x] Warm paper light theme and elevated charcoal dark theme
- [x] `⌘K` opens and closes the Command palette alongside `ESC`
- [x] Zero-lag Vernier needle tracking and click/drag rail scrubbing
- [x] Grayscale-at-rest `CodeBlock` with 2.2s syntax bloom on hover or copy
- [x] Three-column `/studio` layout with persistent iframe preview state
