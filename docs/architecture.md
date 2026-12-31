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

## 3B. Portfolio Design System & Reader UX

- **Tokens, Theme & Fonts (`src/styles/app.css`, `src/lib/theme.tsx`, `src/routes/__root.tsx`):** Warm-paper light theme (`#fafaf7`, cobalt `#2563eb`) paired with charcoal/amber dark theme (`html.dark`, `#222222` ground with `#2a2a2a` sheet/pill surfaces and amber `oklch(78.79% 0.160506 64.4409)`), with a 3-way `Light | System | Dark` switch defaulting to `system` (`prefers-color-scheme`) and initialized synchronously via an inline `<head>` script (`docs:theme` in `localStorage`) to prevent flash of wrong theme. Loads variable `Commissioner` (with `FLAR`/`VOLM` axes dialed in as the default Sans body) and `Newsreader` (headings + Serif toggle with optical sizing) via Google Fonts and bundles `@fontsource/departure-mono` and `@fontsource/iosevka` locally as Worker static assets.
- **UI Primitives (`src/components/ui/`, `components.json`):** `shadcn/ui` primitives styled with Portfolio tokens (`Button`, `Badge`, `Command` via `cmdk`, `Drawer` via `vaul`, `Sheet`, `Select`, `Popover`, `Dialog`, `Tabs`, `CodeBlock`, `Input`, `Switch`, `Tooltip`) paired with `pixelarticons` (`24×24` pixel-grid React SVGs wrapped via direct subpath imports in `pixel-icons.tsx`, plus a matching `24×24` filled-rail `PixelSidebarIcon` and the bespoke `5×5` `PixelBrandLogo`), `Kbd`, `SegmentedControl`, `StatusBadge`, `TypeBadge`, and `IntensityMeter`.
- **Shared Portal (`src/routes/index.tsx`):** Mirrors Portfolio `v21` Section 10 with optional Cloudflare Access greeting (`Hi {email}` / `Hello`), `Documents shared with you.`, `Dark mode [T]` / `Log out [Q]` pills, and 4-type rounded `--surface` document cards.
- **Studio 3-Column Layout (`src/routes/studio.tsx`, `StudioTree.tsx`, `StudioCommandBar.tsx`):** Matches `dashboard-example.html` & `v21` (`196px` collapsible folder tree / mobile shadcn `Sheet`, expanding `minmax(360px, 1fr)` inspector + inline live preview with bordered hover-copy share grid & 3-cell stats + intensity-ramp region meters, and capped `620px` right document list with shadcn `Select` filter bar, removable chips, and sharp `0px` `48px` rows with active left accent stripe).
- **Markdown Reader & Docs Sounds (`src/components/DocPreview.tsx`, `src/components/MarkdownRenderer.tsx`, `src/components/CodeCard.tsx`, `src/components/VernierScrollbar.tsx`, `src/lib/doc-sounds.ts`):** Matches `document-example.html` with a canvas-flush mobile reading flow (`< sm`, rendering directly on `var(--background)` without card chrome, border, shadow, or aspect-ratio lock, `32px` mobile side gutters, and transparent `.doc-figure` frames — also applied to the Asset `Notes` tab) that transitions to a sharp `0px` bordered A4-proportioned reading sheet (`210/297` aspect ratio, `794px` max width, tighter `84px` horizontal sheet margins at `md+`) at `sm+`, a centered editorial title header with balanced typography and 5-dash divider, generous `1.95` prose line-height, frosted-glass sticky/fixed toolbar (`backdrop-blur-md backdrop-saturate-150`, borderless at scroll top and revealing its hairline bottom border once scrolling; 5×5 pixel brand logo link back to `/` playing `book-flip-3` + ghost `Copy .md [C]`, `Download .md [D]` hidden on mobile `< sm` and surfaced inside the `More` popover as `Download Markdown`, `More [⌘K]` collapsing to icons below `lg`), `More` shadcn `Popover` (Sans/Serif, `A−/100%/A+`, 3-way pixel-icon Light/Dark/System `ThemeSwitch` with `AnimatedBackground`, `Sounds On/Off`, mobile/tablet Sections; the non-document settings are shared with the Portal `More [⌘K]` popover), `⌘K` shadcn `Command` palette, desktop discrete-tick `VernierScrollbar` rail (`xl+`) paired with `motion/react` `ScrollProgress` on mobile/tablet (`< xl`), composable shadcn `CodeBlock` with `rehype-highlight` grayscale-to-color bloom, and docs `soundcn` feedback (`book-flip-2` when opening docs from `/`, `book-flip-3` when returning to `/`, `switch-005` for opening/closing `More`, `click-soft` for menu selections & Copy/Download, synthesized Web Audio `click-wheel` ticks (`src/sounds/click-wheel.ts`) for Vernier hover/scrub, master volume `DEFAULT_DOC_SOUND_VOLUME` in `src/lib/doc-sounds.ts`).
- **HTML Artifacts & Gate UI (`src/components/DocPreview.tsx`, `src/components/AccessGateCard.tsx`):** Decks, canvases, and HTML assets support `Default` / `Full screen [F]` / `Nested iframe [⇧F]` presentation modes with a floating top-right exit pill HUD; gated routes in `src/routes/$.tsx` render independent `email` and `passcode` `AccessGateCard` components ready for backend verification in `#4`.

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
