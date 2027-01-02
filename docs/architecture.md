# Architecture & Technical Reference

This document describes how `docs.harrisonk.ing` works end to end across routing, local/production document loading, Cloudflare Access authentication, Drizzle + D1 storage, and viewer analytics.

## 1. Document Sources & Slug Resolution

### Local Development (`LOCAL_DOCS_DIR` + `content/`)
- Handled exclusively in Node by `src/lib/local-docs.node.ts` and `vite.config.ts`.
- `LOCAL_DOCS_DIR` is loaded **only** when `command !== 'build'` so private local drafts in `LOCAL_DOCS_DIR` are never bundled into Cloudflare deployments.
- Top-level staging folders (`drafts/`, `public/`, `unlisted/`, `gated/`) are stripped from URL slugs and used as default `status` values (`draft` for `drafts/`, `unlisted` for `unlisted/`, `public` for `public/`, `passcode` for `gated/`).
- Root `README.md` files in `LOCAL_DOCS_DIR` and `content/` are ignored.
- Supported layouts:
  - **`doc`:** `<slug>.md` (YAML frontmatter supports optional `slug:` override).
  - **`deck`:** Standalone `<slug>.html` or `<folder>/index.html` presentation/design-system bundle.
  - **`canvas`:** `<folder>/index.html` in a `canvas/` folder or with `canvas.js`, including versioned `v*.html` files.
  - **`asset`:** Image/code files within an `assets/` path, an image accompanied by `<stem>.meta.json`, or a component folder containing `preview.html` and source files.
  - HTML metadata can come from `<title>` and `<meta name="description">` / `<meta name="doc:*">`; `meta.json` and `<stem>.meta.json` override those values.
- **Slug validation (`validateDocSlugs`, `npm run check:docs`):**
  - Enforces lowercase alphanumeric hyphenated segments (supporting folder-mirrored nested paths like `making-software/components/reading-toolbar`).
  - Blocks reserved top-level prefixes (`raw`, `studio`, `api`, `_serverfn`, `_assets`); `/assets/` is available for document-library URLs.
  - Detects duplicate slug collisions across files and vanity `slug` overrides.

### Production (Cloudflare R2 + D1)
- **Cloudflare R2 (`DOCS_BUCKET` → `harrisonk-ing-docs`):** Stores document bodies and bundle assets under resolved slug keys (`<slug>.md`, `<slug>.html`, `<slug>.<asset-extension>`, `<slug>/index.html`, `<slug>/preview.html`, `<slug>/<asset>`).
- **Cloudflare D1 (`DOCS_DB` → `harrisonk-ing-docs-db`):** Single source of truth for document metadata (`docs` table: `type`, `asset_format`, `status`, `title`, `tags`, bundle info) and viewer telemetry (`page_views` table). `/`, `/<slug>`, `/raw/*`, and `/studio` read D1 metadata first (falling back to R2 frontmatter / `.meta.json` only for objects without a D1 row), so status changes take effect immediately without re-uploading R2 files.

## 2. Raw Asset Serving & Isolation (`/raw/*` and `/api/studio/raw/*`)

Standalone HTML decks, taste canvases, and HTML asset previews render inside an isolated `<iframe>` (`sandbox="allow-scripts allow-same-origin allow-forms allow-popups"`) so their CSS/JS never collides with the host Tailwind app. Image assets render in the Studio image viewer; code assets display their source.

- **Public `/raw/$` (`src/routes/raw/$.ts`):**
  - Enforces identical `status` rules as `/$`: returns `404` for `draft` docs and `403` for gated (`passcode` / `email`) docs.
  - Redirects bundle root requests (`/raw/<slug>`) to `/raw/<slug>/<entryFile>` (`302`) so relative asset paths resolve cleanly.
  - Always sets `X-Robots-Tag: noindex, nofollow` and `X-Content-Type-Options: nosniff`.
  - Strictly blocks path traversal (`..`), dotfiles (`.gitignore`, `.env`), `feedback/*`, `meta.json` / `*.meta.json`, and (in production) `source.*` reference screenshots (`allowSource: true` only in local dev Vite middleware).
- **Owner `/api/studio/raw/$` (`src/routes/api/studio/raw/$.ts`):**
  - Protected by `studioAuthMiddleware`.
  - Allows previewing drafts and gated HTML/component docs inside `/studio` while continuing to block `source.*`, `feedback/*`, `meta.json`, dotfiles, and `..` in production.

## 3. Owner Studio & Cloudflare Access (`/studio`, `/api/studio/*`)

- **Cloudflare Zero Trust:** A self-hosted Cloudflare Access application protects `/studio`, `/studio/*`, `/api/studio/*`, and (optionally) Worker preview deployments with an owner-only policy. Runtime Access settings (`CF_ACCESS_TEAM_DOMAIN`, `CF_ACCESS_AUD`, `STUDIO_ALLOWED_EMAILS`) are stored as Cloudflare Worker Secrets (production via `wrangler secret put` and previews via `wrangler preview base-config secret put`) rather than committed in `wrangler.jsonc`. See [`README.md`](../README.md#self-hosting--cloudflare-setup) for full setup instructions.
- **Worker-side verification (`src/lib/studio-auth.ts`, `src/lib/studio-middleware.ts`):**
  - Verifies the RS256 JWT from `Cf-Access-Jwt-Assertion` (or `CF_Authorization` cookie fallback) against `${CF_ACCESS_TEAM_DOMAIN}/cdn-cgi/access/certs` via `jose`, validating `issuer`, `audience` (`CF_ACCESS_AUD`), `exp`, and `STUDIO_ALLOWED_EMAILS`.
  - Fails closed (`401`/`403`, `Cache-Control: private, no-store`) in production if unauthenticated or misconfigured.
  - Automatically bypassed in `import.meta.env.DEV` so `localhost:4000/studio` opens immediately.
- **Fullscreen preservation:** `src/routes/studio.tsx` toggles `fixed inset-0 z-50` on the wrapper around `<DocPreview />` without unmounting the iframe, preserving scroll, pan/zoom, and slide state across expand/minimize (`f` / `Esc`), with a floating exit pill HUD.
- **Folder tree & `⌘K` Command Dock (`src/lib/doc-tree.ts`, `src/components/StudioTree.tsx`, `src/components/StudioCommandBar.tsx`):** Derives a collapsible folder tree purely from `doc.slug` segments (one level per segment, hybrid doc-as-folder nodes, VS Code-style folders-first ordering), persists expanded folders, desktop tree visibility, and sort/filter preferences in `localStorage`, auto-reveals ancestor folders for the selected doc, provides scalable pill `<select>` filters with removable active chips, and exposes a top-expanding `⌘K` / `/` Command Dock for flat search, multi-facet filtering, sorting, and quick workspace commands (`Enter full-screen preview`, `Toggle file tree`, `Switch theme`, `Collapse/Expand all folders`, `Reset filters`).

## 3B. Docs App v44 Design System (`Portfolio Swiss × Reading Studio`)

- **Tokens, Theme & 5-Role Typography (`src/styles/app.css`, `src/lib/theme.tsx`, `src/routes/__root.tsx`):** Swiss light palette (`#fafafa` desk, `#ffffff` sheet & portal, `#000000` headings, `#0c0a09` prose, `#2450ff` Swiss cobalt, `#f6f6f8` surfaces) paired with dark studio palette (`html.dark`, `#161618` ground, `#1e1e21` sheet, `#27272a` surfaces, `#f5a623` warm amber), controlled by a 1-bit `0px` 3-way `Light | Dark | System` sliding solid-ink thumb `ThemeSwitch` (`docs:theme` in `localStorage`, no-flash `<head>` init script). Loads **Geist** (`--font-ui-sans` for UI chrome, Portal masthead, and Studio), **EB Garamond** (`--font-display` for Markdown `H1` & gate/error headings only), and variable **Commissioner** (`FLAR 80, VOLM 50`, `14px / 1.95` for Markdown prose, bold `600` `H2`–`H4` section headings, and `500` inline emphasis, centered at a `520px` Normal / `720px` Wide editorial measure inside the paper sheet) via Google Fonts, alongside locally bundled `@fontsource/departure-mono` (UI controls/keycaps/Vernier) and `@fontsource/iosevka` (code & URLs).
- **Strict `0px` Swiss Hairline Primitives (`src/components/ui/`, `components.json`):** `shadcn/ui` (Base UI) primitives styled with strict `0px` geometry across buttons, badges, inputs, selects, popovers, dialogs, sheets, drawers, tabs, code blocks, and gate cards (retaining only two exceptions: `50%` status dots and `6px` `#fef9c3` figure hover popovers), paired with borderless tint-on-hover ghost buttons, `pixelarticons`, `TextMorph` (`spring(280, 18, 0.3)`), `TextScramble`, and a 5-state borderless `mix-blend-mode` `4px`-snapped `BlockCursor` active on `/` and `/$slug` (disabled on coarse pointers, `prefers-reduced-motion`, and inside `/studio`).
- **Shared Portal (`src/routes/index.tsx`, `RasterWordmark.tsx`, `PortalDocCard.tsx`, `src/lib/bayer-bitmask.ts`):** `1120px` 12-column Swiss layout with a `3px` 1-bit pixel-hole `Documents` wordmark, underlined Swiss navigation (`harrisonk.ing`, `Studio` when authenticated, `Email`, `GitHub`, `Log out [Q]`), single-line intro, 2-column `16:9` type-aware live-preview cards behind a `1px` `8×8` Bayer ordered-dither bit-mask (`750ms` in / `500ms` out smoothstep dissolve, re-baking on theme switch), and a 3-column footer with the 1-bit `ThemeSwitch`.
- **Studio 3-Column Layout (`src/routes/studio.tsx`, `StudioCoverPreview.tsx`, `StudioTree.tsx`, `StudioCommandBar.tsx`):** Strict `0px` topbar with solid-ink active `Studio` tab, `196px` collapsible folder tree (mobile `Sheet`), expanding inspector/live preview featuring type-aware live miniature covers (`Doc`, `Deck`, `Canvas`, `Asset`), hover-reveal `22×22px` `TextMorph` share copy controls, 3-cell stats + `0px` intensity-ramp region meters, and capped `620px` right document list with `0px` filter selects, removable chips, and `50px` rows with left accent stripe.
- **Markdown Reader, Lightbox & Docs Sounds (`src/components/DocPreview.tsx`, `src/components/MarkdownRenderer.tsx`, `src/components/FigureLightbox.tsx`, `src/components/CodeCard.tsx`, `src/components/VernierScrollbar.tsx`, `src/lib/doc-sounds.ts`):** Paints `--background` directly on the desk wrapper for clean `mix-blend-mode` cursor inversion, transitions from edge-to-edge mobile sheets (`< 640px`, `20px` horizontal gutters) to sharp `0px` bordered `794px` paper sheets in `Normal` mode or full-width sheets (capped at `1600px` with a `720px` prose column and `960px` code/figure/table column) in `Wide` mode (`src/lib/reader-prefs.ts`), scales all document typography (including code blocks, tables, figures, and header metadata) proportionally with `--doc-scale`, borderless ghost toolbar controls with `TextMorph`, `More` popover (`Width`, `Size`, `Theme`, `Sounds`, `Open in assistant [A]` no-op placeholder, mobile download & sections), `⌘K` Command palette, clickable Markdown figures opening `FigureLightbox` (`10px` blur backdrop, `280ms` zoom, `300ms`-delayed blur-in + `TextScramble` serif `fig x.` caption, `drop-003` audio at `1.0×` open / `1.34×` close), desktop discrete-tick `VernierScrollbar` (`>= 1024px`) paired with a `2px` top `ScrollProgress` bar (`< 1024px`, with sections inside `More`), `0px` `CodeBlock` with grayscale-to-color syntax bloom, and Web Audio `soundcn` feedback (`book-flip-2`, `book-flip-3`, `switch-005`, `click-soft`, `drop-003`, synthesized `click-wheel` detents).
- **HTML Artifacts & Gate UI (`src/components/DocPreview.tsx`, `src/components/AccessGateCard.tsx`):** Decks, canvases, and HTML assets support `Default` ↔ `Full screen [F]` presentation mode with a `0px` floating top-right `Exit full screen [ESC]` HUD; gated routes in `src/routes/$.tsx` render independent `0px` `email` and `passcode` `AccessGateCard` components ready for backend verification in `#1`.

## 4. Database Schema & Migrations (Drizzle ORM + D1)

Schema lives in `src/db/schema.ts` and generates SQLite migrations into `drizzle/migrations/` via `drizzle.config.ts`:

- **`docs`**: `slug` (PK), `title`, `description`, `type` (`doc | deck | canvas | asset`), `asset_format`, `r2_key`, `is_bundle`, `entry_file`, `source_files_json`, `status` (`draft | unlisted | public | passcode | email`), `passcode_hash`, `tags_json`, `doc_date`, `updated_at`.
- **`page_views`**: `id` (PK), `slug`, `viewer_hash`, `viewer_name`, `viewer_email`, `country`, `city`, `referrer`, `user_agent`, `last_page`, `started_at`, `last_seen_at`, `active_ms`.
  - Indexed on `(slug, started_at)` via `idx_page_views_slug_started`.

### Migration workflow
1. Edit `src/db/schema.ts`.
2. Run `npm run db:generate` to create a new SQL migration under `drizzle/migrations/`.
3. Apply locally with `npm run db:migrate:local` and test with `npm test`.
4. Apply to preview and production D1 with `npm run db:migrate:preview` and `npm run db:migrate:remote`.

## 5. Viewer Analytics & Free-Tier Design

- **Endpoints:**
  - `POST /api/events/view` (`src/routes/api/events/view.ts`): Validates `slug` exists and is live (non-`draft`), reads `request.cf.country` / `request.cf.city` (no external geo API), computes a daily-salted SHA-256 `viewer_hash` (no raw IP stored), and inserts into `page_views`.
  - `POST /api/events/heartbeat` (`src/routes/api/events/heartbeat.ts`): Updates `active_ms`, `last_seen_at`, and optional `last_page` for matching `(viewId, slug)` rows, clamping single segments to `30m` and total session duration to `4h`.
  - `GET /api/studio/analytics/$` (`src/routes/api/studio/analytics/$.ts`): Owner-only endpoint returning total views, unique viewers, average active time, country/city breakdown, and recent visits for `/studio`.
- **Exclusions:** Automatically skips local dev (`import.meta.env.DEV`), `/studio` previews (`ViewTracker` is never mounted in Studio), authenticated owner visits carrying a valid `CF_Authorization` cookie, and known bot User-Agents.
- **Write efficiency:** `src/components/ViewTracker.tsx` uses hide/unload-only beacons (`visibilitychange` to `hidden` and `pagehide` via `navigator.sendBeacon`) with zero periodic background timers (~2 D1 writes per visit, staying well within Cloudflare's free tier).

## 6. Publishing CLI (`docs-cli`)

`scripts/cli.ts` + `src/lib/publish.node.ts` implement a portable Node 24 CLI (`bin: "docs-cli"`) usable from any directory (resolving `wrangler.jsonc` relative to the script, authenticating via Wrangler OAuth). Full usage and flags live in [`docs/cli.md`](cli.md).

Vite's generated client and server assets are emitted under `/_assets/` (`build.assetsDir`) so document slugs can use `/assets/`.

- **`upload <slug-or-path> [--dry-run] [--include-decisions]`:** Validates all local slugs, strips `source.*`, `feedback/`, dotfiles, `meta.json`, `decisions.md` (by default), and separate nested bundles, uploads safe files to R2, and upserts D1. First upload **always** starts as `status = 'draft'` (uploaded to R2/D1, Studio-only — not available to viewers); re-uploads refresh content/metadata while preserving the remote `status`.
- **`status <slug> <draft|unlisted|public|passcode|email> [--dry-run]`** *(deprecated alias: `visibility`)*: Updates `status` in D1 directly with zero R2 re-upload (`passcode` and `email` throw `NotImplementedError` until #4 lands).
- **`delete <slug> [--dry-run]`:** Deletes the doc's R2 objects (protecting separate nested docs) and removes its D1 `docs` row while leaving local files untouched.
- **`list [--remote]`:** Lists validated local docs or remote D1 docs.
