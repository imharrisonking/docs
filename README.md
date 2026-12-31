# docs (`docs.harrisonk.ing`)

Personal document host, design and asset library, and owner studio built with **TanStack Start**, **Cloudflare Workers**, **Cloudflare R2**, **Cloudflare D1 (Drizzle ORM)**, and **Cloudflare Access (Zero Trust)**.

Hosts Markdown briefs, self-contained HTML presentations/design systems/taste canvases, and reusable image/code assets with live previews, copyable source code, an owner-only `/studio` workspace, and privacy-conscious viewer analytics.

For deeper technical details, see:
- [`docs/architecture.md`](docs/architecture.md) — routing, storage layout, Cloudflare Access JWT verification, D1 Drizzle schema, and viewer analytics
- [`docs/cli.md`](docs/cli.md) — full `docs-cli` CLI reference (setup, commands, flags, exclusions, and cross-repo/agent usage)

## How it works

The app uses **one codebase with two document sources**, keeping private local drafts completely isolated from public Cloudflare deploys:

- **Local development (`npm run dev`, port `4000`):**
  - Loads documents from `content/` plus an optional local directory configured via `LOCAL_DOCS_DIR` in `.env.local` (e.g. `../my-docs`).
  - Supports four document types: `doc` (Markdown), `deck` (HTML presentations/design systems), `canvas` (versioned taste canvases), and `asset` (images and reusable HTML/JSX/TSX/CSS files).
  - Discovers image/code files under `assets/`; folder conventions include `designs/<name>/canvas/`, `designs/<name>/design-system/`, `designs/<name>/assets/`, and `designs/shared/assets/`.
  - Strips top-level staging folders (`drafts/`, `public/`, `unlisted/`, `gated/`) from URL slugs while inferring default `status`, ignores root `README.md`, and hot-reloads on changes.
  - `/studio` is auto-unlocked locally; viewer analytics beacons are skipped in dev.
- **Production (`docs.harrisonk.ing` via Cloudflare Workers Builds):**
  - `LOCAL_DOCS_DIR` is **never** bundled into production builds (`npm run build`).
  - **Storage:** Cloudflare R2 (`DOCS_BUCKET` → `harrisonk-ing-docs`) stores document bodies and bundle assets; Cloudflare D1 (`DOCS_DB` → `harrisonk-ing-docs-db`, managed via Drizzle ORM) stores document metadata and viewer analytics (with graceful fallback to R2 listing until D1 is populated).
  - **Public routes:** `/` lists only `status: 'public'` docs; `/<slug>` serves `public` & `unlisted` docs (folder-mirrored URLs with optional `slug` override); `/raw/<slug>` serves isolated HTML/assets for `<iframe>` previews while blocking `draft` docs (`404`), gated (`passcode` / `email`) docs (`403`), and private files (`source.*`, `feedback/*`, `meta.json`, dotfiles).
  - **Owner Studio (`/studio` & `/api/studio/*`):** Protected by Cloudflare Access (Zero Trust) with cryptographic `Cf-Access-Jwt-Assertion` / `CF_Authorization` RS256 verification via `jose` (configured via Worker secrets). Displays all docs (including drafts, unlisted, and gated), live split-pane `DocPreview` with fullscreen mode (`f` / `Esc`), and per-doc D1 viewer analytics.

## Document formats & metadata

### `doc` — Markdown (`.md`)
Use YAML frontmatter at the top of the file:

```markdown
---
title: My Document Title
description: One-line summary shown on the index and in page metadata.
date: 2026-12-19
status: public
slug: optional-vanity-slug
tags: [research, notes]
---
```

### `deck`, `canvas`, and `asset`
HTML files can name themselves with `<title>` and optional `<meta name="description">`,
`<meta name="doc:title">`, `doc:description`, `doc:date`, `doc:tags`, and `doc:type`
tags in `<head>`. `meta.json` (folder bundle) or `<stem>.meta.json` (standalone
file) can override those fields. This is also the metadata source for binary image
assets, which cannot carry HTML head tags:

```json
{
  "title": "Brand mark",
  "description": "Primary vector logo",
  "type": "asset",
  "assetFormat": "svg",
  "status": "unlisted",
  "tags": ["brand", "logo"]
}
```

| Field | Values | Default | Behavior in production |
| --- | --- | --- | --- |
| `title` | String | Markdown heading, `meta.json`, HTML `<meta name="doc:title">` / `<title>`, or slug | Page heading & `<title>` |
| `description` | String | — | Subtitle & meta description |
| `type` | `doc` \| `deck` \| `canvas` \| `asset` | Inferred from file and folder layout | Controls `DocPreview` rendering |
| `assetFormat` | File extension (e.g. `svg`, `png`, `tsx`) | Inferred from asset file | Display format and raw asset URL |
| `status` | `draft` \| `unlisted` \| `public` \| `passcode` \| `email` | Parent staging folder or `draft` | `draft` is Studio-only (`404` publicly); `unlisted` is direct-link only; `public` appears on `/`; `passcode` & `email` stay locked until unlocked (#4). Legacy `published` / `visibility` keys remain supported as a read fallback. |
| `slug` | Lowercase hyphenated segments | Path relative to staging folder | Optional vanity URL override (checked for collisions) |
| `tags` | String array | `[]` | Filtering metadata in `/studio` |

Type inference: `.md` → `doc`; an `index.html` bundle in `canvas/` (or with
`canvas.js`) → `canvas`; other HTML bundles and standalone HTML → `deck`; files
inside an `assets/` path, image files under `assets/`, and `preview.html`
component bundles → `asset`. Asset badges use their concrete extension (for
example `SVG`, `PNG`, `TSX`, `CSS`).

Vite's generated application files use `/_assets/`, leaving `/assets/` available
for document-library URLs.

All routes include `noindex, nofollow` by default.

## Local development

Requires **Node.js 24+** (`.nvmrc`) and `npm`:

```bash
npm ci
cp .env.example .env.local   # Optional: set LOCAL_DOCS_DIR=../my-docs
npm run db:migrate:local     # Apply Drizzle SQLite migrations to local Miniflare D1
npm run dev                  # Runs on http://localhost:4000
```

### Scripts

```bash
npm run dev               # Local Vite + Cloudflare Worker dev server (port 4000)
npm run build             # Production Vite client + SSR build and TypeScript check
npm test                  # Run Vitest unit & SQLite D1 tests
npm run check:docs        # Validate local + content doc slugs for collisions/reserved names
npm run docs -- --help    # Run the docs-cli CLI (alias: npm run publish:doc)
npm run db:generate        # Generate Drizzle SQL migrations from src/db/schema.ts
npm run db:migrate:local   # Apply pending D1 migrations to local Miniflare DB
npm run db:migrate:preview # Apply pending D1 migrations to preview Cloudflare D1
npm run db:migrate:remote  # Apply pending D1 migrations to production Cloudflare D1
npm run preview           # Preview the compiled Cloudflare Worker locally
npm run cf-typegen        # Regenerate worker-configuration.d.ts from wrangler.jsonc
npm run deploy            # Manual build + Wrangler deploy
```

## Publishing CLI (`docs-cli`)

The repo exposes a portable Node 24 CLI (`"bin": { "docs-cli": "./scripts/cli.ts" }`) that resolves `wrangler.jsonc` relative to the repo so it can be invoked from any directory (e.g. a sibling content repository). See [`docs/cli.md`](docs/cli.md) for the complete reference.

```bash
# Optional one-time link so `docs-cli` is on your PATH everywhere
npm link

# 1. Inspect local docs (or remote D1 docs with --remote)
docs-cli list
docs-cli list --remote

# 2. Preview upload safely (zero network calls) and upload as a Studio-only draft
docs-cli upload making-software/components/reading-toolbar --dry-run
docs-cli upload making-software/components/reading-toolbar
# -> Always starts as draft (status='draft', Studio-only) on first upload; never immediately public.
# -> Strips source.*, feedback/, dotfiles, meta.json, and decisions.md automatically.

# 3. Review at https://docs.harrisonk.ing/studio?doc=<slug>, then update status in D1
docs-cli status making-software/components/reading-toolbar unlisted   # or: public | draft
# Note: `passcode` and `email` return NotImplementedError until Issue #4 lands. (`visibility` is a deprecated alias.)

# 4. Delete a document from R2 and D1 (leaves local files untouched)
docs-cli delete making-software/components/reading-toolbar --dry-run
docs-cli delete making-software/components/reading-toolbar
```

If your Wrangler OAuth login spans multiple Cloudflare accounts, pass `--account-id <id>`, set `CLOUDFLARE_ACCOUNT_ID` in `.env.local` / your shell, or pass `--profile <name>`.

## Self-hosting & Cloudflare setup

To clone this repository and deploy your own instance on Cloudflare Workers, configure the following Cloudflare resources and secrets:

### 1. Authenticate Wrangler

```bash
npx wrangler login
```

If your Cloudflare login spans multiple accounts, set `CLOUDFLARE_ACCOUNT_ID` in `.env.local` (or your shell) before running Wrangler / `docs-cli` commands.

### 2. Provision R2 & D1 and update `wrangler.jsonc`

Create R2 buckets for document bodies/assets and D1 databases for metadata and viewer analytics (including separate preview resources so PR previews never touch production data):

```bash
npx wrangler r2 bucket create my-docs-bucket
npx wrangler d1 create my-docs-db

# Optional dedicated preview resources (recommended for public repos)
npx wrangler r2 bucket create my-docs-bucket-preview
npx wrangler d1 create my-docs-db-preview
```

Update `wrangler.jsonc` with your own values:
- **`name`:** Your Cloudflare Worker name.
- **`r2_buckets` (`DOCS_BUCKET`):** Set `bucket_name` to your production R2 bucket, `preview_bucket_name` to your preview R2 bucket, and mirror the preview bucket under `previews.r2_buckets`.
- **`d1_databases` (`DOCS_DB`):** Set `database_name`, `database_id`, and `preview_database_id` from the `wrangler d1 create` output, and mirror the preview DB under `previews.d1_databases`.
- **`routes`:** Set `pattern` to your custom domain (e.g. `docs.example.com`).

Then apply the Drizzle SQL migrations to your remote production (and preview) D1 databases:

```bash
npm run db:migrate:remote
npm run db:migrate:preview   # Required if using separate preview D1 bindings
```

### 3. Configure Cloudflare Access (Zero Trust) for `/studio`

`/studio` and `/api/studio/*` fail closed in production until Cloudflare Access is configured:

1. In **Cloudflare Zero Trust → Access → Applications → Add an application → Self-hosted**, create an application covering:
   - `https://<your-domain>/studio`
   - `https://<your-domain>/studio/*`
   - `https://<your-domain>/api/studio/*`
   - *(Optional)* Your Worker preview URLs (`preview_worker` / `*.workers.dev`) if you want `/studio` accessible on PR previews.
2. Attach an **Allow** policy restricting access to your owner email(s) (e.g. One-time PIN, GitHub, or Cloudflare login).
3. Note two values from the Zero Trust dashboard:
   - **Team Domain:** `https://<your-team>.cloudflareaccess.com` (found under **Settings → Custom Pages / Team Domain**).
   - **Application Audience (AUD) Tag:** Found on your Access application's **Overview** tab.

### 4. Set Worker Secrets (production & previews)

Studio Access settings are stored as **Cloudflare Worker Secrets** rather than committed to `wrangler.jsonc`:

| Secret | Required | Description |
| --- | :---: | --- |
| `CF_ACCESS_TEAM_DOMAIN` | Yes | Your Cloudflare Access team domain (e.g. `https://<your-team>.cloudflareaccess.com`) |
| `CF_ACCESS_AUD` | Yes | Application Audience (AUD) tag for your Studio Access app |
| `STUDIO_ALLOWED_EMAILS` | Optional | Comma-separated owner email allowlist enforced inside the Worker in addition to Access policies |

Upload them for production (and optionally for shared Worker Previews):

```bash
# Production Worker secrets
npx wrangler secret put CF_ACCESS_TEAM_DOMAIN
npx wrangler secret put CF_ACCESS_AUD
npx wrangler secret put STUDIO_ALLOWED_EMAILS

# Shared secrets for Worker Previews (optional, if using PR previews)
npx wrangler preview base-config secret put CF_ACCESS_TEAM_DOMAIN
npx wrangler preview base-config secret put CF_ACCESS_AUD
npx wrangler preview base-config secret put STUDIO_ALLOWED_EMAILS
```

*(You can also configure these in **Cloudflare Dashboard → Workers & Pages → `<worker>` → Settings → Variables and Secrets**.)*

### 5. Deploy (manual or Cloudflare Workers Builds)

- **Manual deploy:**
  ```bash
  npm run deploy
  ```
- **Automatic Git deploys (Cloudflare Workers Builds):** Connect your repository in **Workers & Pages** with:
  - **Build command:** `npm run build`
  - **Deploy command:** `npx wrangler deploy` (production branch, e.g. `main`)
  - **Preview command:** `npx wrangler preview` (non-production branches)
- Apply new Drizzle migrations via `npm run db:migrate:preview` and `npm run db:migrate:remote` before or alongside deploys that include schema changes.

> **Security note for public repositories:** Keep `previews.r2_buckets` and `previews.d1_databases` in `wrangler.jsonc` bound to dedicated preview/staging resources (never production) and gate preview URLs behind Cloudflare Access (`preview_worker` destination). Cloudflare Workers Builds triggers preview builds on branch pushes inside the connected repository, so external fork PRs cannot trigger builds directly.

## Project structure

```text
├── components.json                 # shadcn/ui (Base UI + Tailwind v4) & @soundcn registry config
├── content/                        # Built-in sample Markdown docs
├── docs/                           # Architecture & CLI reference docs
│   ├── architecture.md
│   └── cli.md
├── drizzle/
│   └── migrations/                 # Drizzle-generated SQLite migrations for D1
├── scripts/
│   ├── README.md                   # Quick CLI guide (links to docs/cli.md)
│   ├── check-docs.ts               # Slug validation & collision check CLI
│   └── cli.ts                      # Portable `docs-cli` CLI (upload, status, delete, list)
├── src/
│   ├── components/
│   │   ├── AccessGateCard.tsx      # 0px email & passcode gate UI (ready for #1 auth)
│   │   ├── CodeCard.tsx            # 0px code viewer built on shadcn CodeBlock primitives
│   │   ├── DocPreview.tsx          # Doc / deck / canvas / asset viewers + Command & fullscreen HUD
│   │   ├── FigureLightbox.tsx      # Click-to-zoom figure Lightbox with TextScramble serif caption
│   │   ├── MarkdownRenderer.tsx    # Editorial Markdown (Commissioner prose, EB Garamond headings, figures)
│   │   ├── PortalDocCard.tsx       # 16:9 Portal card with 1px 8×8 Bayer live-preview bit-mask
│   │   ├── RasterWordmark.tsx      # 3px 1-bit pixel-hole Documents wordmark
│   │   ├── ReaderSettingsRows.tsx  # Shared reader width, size, theme & sound settings rows
│   │   ├── StudioCommandBar.tsx    # Top-expanding 0px Command (cmdk) ⌘K dock & workspace actions
│   │   ├── StudioCoverPreview.tsx  # Type-aware live miniature inspector covers (Doc/Deck/Canvas/Asset)
│   │   ├── StudioTree.tsx          # Collapsible 0px folder tree rail (Sheet on mobile)
│   │   ├── VernierScrollbar.tsx    # Desktop vernier ruler (>= 1024px) & mobile 2px bar + 44×44px outline button
│   │   ├── ViewTracker.tsx         # Hide/unload-only active reading time beacon
│   │   ├── NotFound.tsx
│   │   ├── DefaultCatchBoundary.tsx
│   │   └── ui/                     # Strict 0px primitives (Button, Badge, BlockCursor, TextMorph, TextScramble, Command, Drawer, Sheet, Select, Popover, Dialog, Tabs, CodeBlock, Input, Switch, Tooltip) & pixelarticons wrappers
│   ├── hooks/
│   │   └── use-sound.ts            # soundcn Web Audio hook (used for docs-only reader sounds)
│   ├── sounds/                     # soundcn audio assets & click-wheel Web Audio synth
│   ├── env.d.ts                    # Virtual docs module & Cloudflare.Env secret type augmentation
│   ├── db/
│   │   ├── index.ts                # Drizzle D1 client factory
│   │   └── schema.ts               # Drizzle tables: docs, page_views
│   ├── lib/
│   │   ├── analytics.ts            # Bot filtering, viewer hashing, duration clamping/formatting
│   │   ├── bayer-bitmask.ts        # 1px 8×8 Bayer ordered-dither & miniature scene renderer
│   │   ├── d1-docs.ts              # Drizzle D1 metadata & analytics queries
│   │   ├── doc-sounds.ts           # Docs soundcn triggers (incl. drop-003 Lightbox zoom) & preference
│   │   ├── doc-tree.ts             # Pure folder-tree builder, multi-facet filters & sorting
│   │   ├── docs.ts                 # Shared types, parsers, slug & asset path validators
│   │   ├── docs.server.ts          # Dev/R2/D1 server facade (D1 authoritative for status)
│   │   ├── local-docs.node.ts      # Node-only LOCAL_DOCS_DIR scanner & raw asset resolver
│   │   ├── markdown.ts             # Heading section extraction, read time & code meta helpers
│   │   ├── publish.node.ts         # Upload/status/delete planner, safety filters & SQL builders
│   │   ├── r2-docs.ts              # R2 doc lookup, listing & /raw/$ asset resolution
│   │   ├── reader-prefs.ts         # Persisted Normal/Wide width & font-size delta hooks
│   │   ├── sound-engine.ts         # soundcn Web Audio decoder/playback engine
│   │   ├── sound-types.ts          # soundcn TypeScript types
│   │   ├── studio-auth.ts          # Cloudflare Access RS256 JWKS verification (jose)
│   │   ├── studio-auth.server.ts   # Worker env adapter for Studio auth
│   │   ├── studio-middleware.ts    # TanStack Start studioAuthMiddleware
│   │   ├── theme.tsx               # Portfolio light/dark ThemeProvider & no-flash init script
│   │   ├── utils.ts                # Tailwind class merge helper (cn)
│   │   └── __tests__/              # Vitest unit & SQLite D1 test suites
│   ├── routes/
│   │   ├── __root.tsx              # Document shell & global meta (noindex)
│   │   ├── index.tsx               # Public document index (/)
│   │   ├── $.tsx                   # Folder-mirrored document viewer (/<slug>)
│   │   ├── studio.tsx              # Owner Studio split-pane workspace (/studio)
│   │   ├── studio_.draft.$.tsx     # Owner-only full-page draft preview (/studio/draft/*)
│   │   ├── raw/$.ts                # Public raw HTML & bundle asset server (/raw/*)
│   │   └── api/
│   │       ├── events/
│   │       │   ├── view.ts         # POST /api/events/view
│   │       │   └── heartbeat.ts    # POST /api/events/heartbeat
│   │       └── studio/
│   │           ├── docs.ts         # GET /api/studio/docs
│   │           ├── doc/$.ts        # GET /api/studio/doc/*
│   │           ├── raw/$.ts        # GET /api/studio/raw/*
│   │           └── analytics/$.ts  # GET /api/studio/analytics/*
│   ├── styles/app.css              # Tailwind CSS v4, Portfolio light/dark tokens & @fontsource fonts
│   └── router.tsx                  # TanStack Router setup
├── drizzle.config.ts               # Drizzle Kit SQLite config
├── vite.config.ts                  # TanStack Start, Cloudflare plugin, dev loader & /raw middleware
├── vitest.config.ts                # Vitest config
└── wrangler.jsonc                  # Worker, R2, D1 & Previews config (Access secrets stored in Cloudflare)
```

## Roadmap

- [x] Minimal TanStack Start + Cloudflare Workers Markdown viewer (`/` and `/<slug>`)
- [x] HTML presentations, folder-backed bundles, and reusable component hosting with copyable source (#1)
- [x] Owner Studio (`/studio`) split-pane live preview, fullscreen mode, and Cloudflare Access Zero Trust auth (#2)
- [x] Studio collapsible folder tree, compact toolbar, and `⌘K` Command Bar search (#10)
- [x] Cloudflare D1 metadata store (Drizzle ORM) and privacy-conscious viewer analytics (#3)
- [ ] Passcode & email-gated document access (#4)
- [x] Publish CLI (`docs-cli`) from local docs to R2 & D1 (#5)
- [x] Docs App v44 design system (`Portfolio Swiss × Reading Studio`) across Portal, Markdown reader, Studio workspace & gate UI (#3)
- [ ] Taste canvas local comment & refinement loop in `/studio` (#6)

## License

MIT — see [LICENSE](LICENSE).
