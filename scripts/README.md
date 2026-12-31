# Scripts

Helper CLIs for managing documents on `docs.harrisonk.ing`.

## `cli.ts` (`docs-cli`)

Portable Node 24 CLI for uploading, changing status, listing, and deleting documents in Cloudflare R2 + D1. Can be invoked from any directory (e.g. a sibling content repo) via `npm link` (`docs-cli`) or `node /path/to/docs/scripts/cli.ts`.

```bash
docs-cli list [--remote]
docs-cli upload <slug-or-path> [--dry-run] [--include-decisions]
docs-cli status <slug> <draft|unlisted|public> [--dry-run]
docs-cli delete <slug> [--dry-run]
```

New uploads always start as **Studio-only drafts** (`status = 'draft'`) and automatically strip `source.*`, `feedback/`, dotfiles, `meta.json`, `decisions.md`, and separate nested docs.

👉 **Full CLI documentation, flags, exit codes, and agent usage:** [`../docs/cli.md`](../docs/cli.md)

## `check-docs.ts` (`npm run check:docs`)

Scans `content/` and `LOCAL_DOCS_DIR` (or a path passed as the first argument) and validates all document slugs for invalid syntax, reserved route prefixes, and duplicate collisions.

```bash
npm run check:docs
node scripts/check-docs.ts ../my-docs
```
