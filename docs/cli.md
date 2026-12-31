# `docs-cli` CLI Reference

Complete usage guide for the `docs-cli` CLI (`scripts/cli.ts`), designed to publish, promote, and manage documents in Cloudflare R2 (`DOCS_BUCKET`) and Cloudflare D1 (`DOCS_DB`) from any directory—including a sibling content repository.

## Prerequisites & Setup

- **Node.js 24+** (`.nvmrc`)
- **Wrangler OAuth login** (`npx wrangler login --device --browser=false`)
- **Multi-account Wrangler logins:** If your Wrangler OAuth login has access to more than one Cloudflare account, specify the target account via any of:
  - `--account-id <id>`
  - `CLOUDFLARE_ACCOUNT_ID` in your shell or `docs/.env.local`
  - `--profile <name>` (Wrangler auth profile)

### Calling from another repo

The CLI resolves `wrangler.jsonc`, `node_modules/.bin/wrangler`, and `docs/.env.local` relative to `scripts/cli.ts`—**not** your current working directory—so you can run it from anywhere:

```bash
# Option A (recommended): link globally once inside the docs repo
cd /path/to/docs && npm link
docs-cli --help

# Option B: invoke directly without global linking
node /path/to/docs/scripts/cli.ts --help

# Option C: via npm script inside the docs repo
npm run docs -- --help
```

## Safe Two-Step Publishing Workflow

The CLI enforces a deliberate two-step flow so half-finished drafts or reference assets never go public by accident:

1. **Upload** → Always uploads new documents as **Studio-only `draft` (`status = 'draft'`)** — uploaded to R2 + D1, but not available to viewers.
2. **Review** → Inspect the live render in Zero Trust Studio at `https://docs.harrisonk.ing/studio?doc=<slug>`.
3. **Set status** → Explicitly promote the document to `unlisted` or `public` (an instant 1-row D1 update; zero R2 re-uploading).
4. **Delete** *(optional)* → Remove the document from Cloudflare R2 and D1 while leaving local source files untouched.

---

## Commands

### `docs-cli list`

List local documents (with slug validation) or remote documents currently tracked in Cloudflare D1.

```bash
docs-cli list [--dir <path>]
docs-cli list --remote [--account-id <id>] [--profile <name>]
```

- **Local mode (default):** Scans `content/` + `LOCAL_DOCS_DIR` (or `--dir`), strips top-level staging folders (`drafts/`, `public/`, `unlisted/`, `gated/`), prints each doc's slug, type, status (`draft`, `unlisted`, `public`, `passcode`, `email`), and source path, and validates all slugs for syntax, reserved prefixes (`raw`, `studio`, `api`, `_serverfn`, `_assets`), and duplicates. Exits `1` if any validation issue is found.
- **Remote mode (`--remote`):** Queries the remote D1 `docs` table and prints each doc's slug, type, status (`draft`, `unlisted`, `public`, `passcode`, `email`), and title.

---

### `docs-cli upload <slug-or-path>`

Validate, filter, and upload a `doc` (Markdown), `deck` (HTML), `canvas` bundle, or `asset` (image, HTML, or code) to R2 and upsert its metadata into D1.

```bash
docs-cli upload <slug-or-path> [--dry-run] [--include-decisions] [--dir <path>] [--account-id <id>] [--profile <name>]
```

**Arguments & flags:**
- `<slug-or-path>`: Accepts either a resolved slug (e.g. `designs/acme/canvas`, `designs/shared/assets/logo`) or a file/folder path relative to your current directory or `LOCAL_DOCS_DIR` (e.g. `docs/drafts/designs/acme/design-system`).
- `--dry-run`: Makes **zero network calls**. Prints the exact R2 keys to upload, excluded files, target status, Studio URL, and public URL.
- `--include-decisions`: Include `decisions.md` inside bundle uploads (excluded by default).

**Safety rules:**
- Refuses to upload if any local document has an invalid, reserved, or duplicate slug.
- **First upload:** Always writes `status = 'draft'` (Studio-only draft, `404` publicly) regardless of local folder or frontmatter.
- **Re-upload:** Refreshes R2 files and updates metadata (`title`, `description`, `type`, `asset_format`, `tags`, `doc_date`, bundle fields) in D1 while **preserving** the document's existing remote `status`.
- **Automatic exclusions on folder bundles:**
  - `source.*` (third-party reference screenshots — never uploaded)
  - `feedback/` (local `refine-taste` comment queue)
  - Dotfiles and dotfolders (`.gitignore`, `.DS_Store`, etc.)
  - `meta.json` / `*.meta.json` (metadata is stored in D1 instead)
  - `decisions.md` (unless `--include-decisions` is passed)
  - Separate nested documents (e.g. uploading a design skips nested `canvas/`, `design-system/`, and `assets/` entries so each document is uploaded deliberately on its own)
  - Standalone assets are stored as `<slug>.<asset_format>` (for example `designs/shared/assets/logo.svg`); images and code retain their file format.

**Example:**
```bash
docs-cli upload making-software/components/reading-toolbar --dry-run
docs-cli upload making-software/components/reading-toolbar
```

---

### `docs-cli status <slug> <status>`

Update a previously uploaded document's `status` directly in Cloudflare D1 (takes effect immediately across `/`, `/<slug>`, `/raw/*`, and `/studio` with zero R2 re-uploads). `docs-cli visibility` is kept as a deprecated alias.

```bash
docs-cli status <slug> <draft|unlisted|public|passcode|email> [--dry-run] [--account-id <id>] [--profile <name>]
```

| Status | Public `/` index | Direct `/<slug>` | `/studio` |
| --- | :---: | :---: | :---: |
| `draft` | Hidden | `404` | Visible |
| `unlisted` | Hidden | Open (`noindex`) | Visible |
| `public` | Listed | Open (`noindex`) | Visible |
| `passcode` | Hidden | Not yet implemented (exits `2`, tracked in #4) | Visible |
| `email` | Hidden | Not yet implemented (exits `2`, tracked in #4) | Visible |

**Example:**
```bash
docs-cli status making-software/components/reading-toolbar unlisted --dry-run
docs-cli status making-software/components/reading-toolbar unlisted
docs-cli status making-software/components/reading-toolbar public
docs-cli status making-software/components/reading-toolbar draft
```

---

### `docs-cli delete <slug>`

Remove a document's objects from Cloudflare R2 and delete its row from the D1 `docs` table. **Never deletes local files.**

```bash
docs-cli delete <slug> [--dry-run] [--account-id <id>] [--profile <name>]
```

- When deleting a parent bundle (e.g. `making-software`), separate nested documents tracked in D1 (e.g. `making-software/design-system` or `making-software/components/reading-toolbar`) are protected and skipped.

---

## Global Options & Exit Codes

| Flag | Description |
| --- | --- |
| `--dry-run` | Print planned operations with zero network calls |
| `--dir <path>` | Override `LOCAL_DOCS_DIR` (defaults to `LOCAL_DOCS_DIR` env or `docs/.env.local`) |
| `--account-id <id>` | Override `CLOUDFLARE_ACCOUNT_ID` |
| `--profile <name>` | Use a specific Wrangler OAuth auth profile |
| `--site-url <url>` | Override base URL printed in output (default from `wrangler.jsonc`) |
| `-h`, `--help` | Print command help |

**Exit codes:**
- `0` — Success
- `1` — Validation error, missing doc, or Wrangler/network error
- `2` — `NotImplementedError` (e.g. `passcode` / `email` status before #4)

## Using from AI Agents in Other Repos

When wiring an agent skill or automation in another repo (such as a `publish-doc` skill):
1. Always run `docs-cli upload <slug-or-path> --dry-run` first to inspect included/excluded files and confirm zero slug collisions.
2. Run `docs-cli upload <slug-or-path>` (lands safely as Studio-only `draft`) and share the Studio URL (`https://docs.harrisonk.ing/studio?doc=<slug>`).
3. Only after explicit confirmation, run `docs-cli status <slug> unlisted` (or `public`).
