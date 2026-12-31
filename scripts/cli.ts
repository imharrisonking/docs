#!/usr/bin/env node
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { getAssetFormatLabel, isValidSlug } from '../src/lib/docs.ts'
import { scanAndValidateLocalDocs } from '../src/lib/local-docs.node.ts'
import {
  buildD1DeleteSql,
  buildD1SelectOneSql,
  buildD1StatusSql,
  buildD1UpsertSql,
  buildStandaloneSourceR2Key,
  buildStatusPlan,
  buildUploadPlan,
  NotImplementedError,
  parseTargetStatus,
  resolveTargetDoc,
  type RemoteDocState,
} from '../src/lib/publish.node.ts'

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(SCRIPT_DIR, '..')

interface WranglerConfigSummary {
  bucketName: string
  d1Binding: string
  accountId?: string
  siteUrl: string
}

function readEnvFile(filePath: string): Record<string, string> {
  if (!fs.existsSync(filePath)) return {}
  const env: Record<string, string> = {}
  for (const line of fs.readFileSync(filePath, 'utf-8').split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const eq = trimmed.indexOf('=')
    if (eq <= 0) continue
    const key = trimmed.slice(0, eq).trim()
    const value = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, '')
    env[key] = value
  }
  return env
}

function stripJsoncComments(raw: string): string {
  return raw
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:\\])\/\/.*$/gm, '$1')
}

function readWranglerConfig(repoRoot: string): WranglerConfigSummary {
  const configPath = path.join(repoRoot, 'wrangler.jsonc')
  const parsed = JSON.parse(
    stripJsoncComments(fs.readFileSync(configPath, 'utf-8')),
  ) as {
    account_id?: string
    r2_buckets?: Array<{ binding?: string; bucket_name?: string }>
    d1_databases?: Array<{ binding?: string; database_name?: string }>
    routes?: Array<{ pattern?: string }>
  }

  const bucketName =
    parsed.r2_buckets?.find((b) => b.binding === 'DOCS_BUCKET')?.bucket_name ??
    parsed.r2_buckets?.[0]?.bucket_name ??
    'harrisonk-ing-docs'

  const d1Binding =
    parsed.d1_databases?.find((d) => d.binding === 'DOCS_DB')?.binding ??
    parsed.d1_databases?.[0]?.binding ??
    'DOCS_DB'

  const routePattern = parsed.routes?.[0]?.pattern
  const siteUrl = routePattern
    ? routePattern.startsWith('http')
      ? routePattern
      : `https://${routePattern.replace(/\/\*$/, '')}`
    : 'https://docs.harrisonk.ing'

  return {
    bucketName,
    d1Binding,
    accountId: parsed.account_id,
    siteUrl,
  }
}

interface ParsedArgs {
  command: string | null
  positionals: string[]
  flags: Record<string, string | boolean>
}

function parseCliArgs(argv: string[]): ParsedArgs {
  const positionals: string[] = []
  const flags: Record<string, string | boolean> = {}

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!
    if (arg === '--') {
      positionals.push(...argv.slice(i + 1))
      break
    }
    if (arg.startsWith('--')) {
      const eq = arg.indexOf('=')
      if (eq > 0) {
        flags[arg.slice(2, eq)] = arg.slice(eq + 1)
      } else {
        const name = arg.slice(2)
        const next = argv[i + 1]
        if (
          name === 'dir' ||
          name === 'account-id' ||
          name === 'profile' ||
          name === 'site-url'
        ) {
          if (!next || next.startsWith('--')) {
            throw new Error(`Flag --${name} requires a value.`)
          }
          flags[name] = next
          i++
        } else {
          flags[name] = true
        }
      }
    } else if (arg === '-h') {
      flags.help = true
    } else {
      positionals.push(arg)
    }
  }

  const [command = null, ...rest] = positionals
  return { command, positionals: rest, flags }
}

function getWranglerCommand(): { cmd: string; baseArgs: string[] } {
  const localBin = path.join(REPO_ROOT, 'node_modules', '.bin', 'wrangler')
  if (fs.existsSync(localBin)) {
    return { cmd: localBin, baseArgs: [] }
  }
  return { cmd: 'npx', baseArgs: ['wrangler'] }
}

function runWrangler(
  args: string[],
  options: { accountId?: string; profile?: string; quiet?: boolean } = {},
): string {
  const { cmd, baseArgs } = getWranglerCommand()
  const configPath = path.join(REPO_ROOT, 'wrangler.jsonc')
  const fullArgs = [
    ...baseArgs,
    ...args,
    '--config',
    configPath,
    ...(options.profile ? ['--profile', options.profile] : []),
  ]

  const env: NodeJS.ProcessEnv = {
    ...process.env,
    WRANGLER_HIDE_BANNER: 'true',
    ...(options.accountId ? { CLOUDFLARE_ACCOUNT_ID: options.accountId } : {}),
  }

  try {
    return execFileSync(cmd, fullArgs, {
      cwd: REPO_ROOT,
      env,
      encoding: 'utf-8',
      stdio: ['ignore', 'pipe', 'pipe'],
    })
  } catch (err) {
    const execErr = err as { stdout?: string; stderr?: string; message?: string }
    const detail = [execErr.stderr, execErr.stdout, execErr.message]
      .filter(Boolean)
      .join('\n')
      .trim()
    throw new Error(`Wrangler command failed (${args.slice(0, 3).join(' ')}):\n${detail}`)
  }
}

function executeD1Json<T = Record<string, unknown>>(
  d1Binding: string,
  sql: string,
  wranglerOpts: { accountId?: string; profile?: string },
): T[] {
  const output = runWrangler(
    ['d1', 'execute', d1Binding, '--remote', '--yes', '--json', '--command', sql],
    wranglerOpts,
  )
  const parsed = JSON.parse(output) as Array<{ results?: T[]; success?: boolean }>
  return parsed[0]?.results ?? []
}

function queryRemoteDoc(
  d1Binding: string,
  slug: string,
  wranglerOpts: { accountId?: string; profile?: string },
): (RemoteDocState & { sourceFilesJson?: string }) | null {
  const rows = executeD1Json<{
    slug: string
    r2_key: string
    is_bundle: number
    source_files_json: string
    status: RemoteDocState['status']
  }>(d1Binding, buildD1SelectOneSql(slug), wranglerOpts)

  const row = rows[0]
  if (!row) return null
  return {
    slug: row.slug,
    r2Key: row.r2_key,
    isBundle: row.is_bundle === 1,
    sourceFilesJson: row.source_files_json,
    status: row.status,
  }
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

function printHelp() {
  console.log(`docs-cli — Publish and manage documents on docs.harrisonk.ing

Usage:
  docs-cli upload <slug-or-path> [--dry-run] [--include-decisions] [--dir <path>]
  docs-cli status <slug> <draft|unlisted|public|passcode|email> [--dry-run]
  docs-cli delete <slug> [--dry-run]
  docs-cli list [--remote] [--dir <path>]

Safe two-step workflow:
  1. Upload a doc:       docs-cli upload designs/making-software/assets/reading-toolbar
                         (Always uploads as Studio-only draft on first upload — never immediately public.)
  2. Review in Studio:   https://docs.harrisonk.ing/studio?doc=<slug>
  3. Change status:      docs-cli status <slug> unlisted   (or: public | draft)
  4. Delete from cloud:  docs-cli delete <slug>            (leaves local files untouched)

Global options:
  --dry-run              Preview planned R2 & D1 changes with zero network calls
  --dir <path>           Override LOCAL_DOCS_DIR (defaults to docs/.env.local or cwd)
  --account-id <id>      Override CLOUDFLARE_ACCOUNT_ID for multi-account Wrangler logins
  --profile <name>       Pass a specific Wrangler OAuth auth profile
  --site-url <url>       Override site base URL (default from wrangler.jsonc)
  -h, --help             Show this help
`)
}

function resolveRuntimeContext(flags: Record<string, string | boolean>) {
  const envFromRepo = {
    ...readEnvFile(path.join(REPO_ROOT, '.env')),
    ...readEnvFile(path.join(REPO_ROOT, '.env.local')),
  }
  const wranglerConfig = readWranglerConfig(REPO_ROOT)

  const dirFlag = typeof flags.dir === 'string' ? flags.dir : undefined
  const localDocsDir = dirFlag
    ? path.resolve(process.cwd(), dirFlag)
    : process.env.LOCAL_DOCS_DIR
      ? path.resolve(process.cwd(), process.env.LOCAL_DOCS_DIR)
      : envFromRepo.LOCAL_DOCS_DIR
        ? path.resolve(REPO_ROOT, envFromRepo.LOCAL_DOCS_DIR)
        : null

  const accountId =
    (typeof flags['account-id'] === 'string' ? flags['account-id'] : undefined) ??
    process.env.CLOUDFLARE_ACCOUNT_ID ??
    envFromRepo.CLOUDFLARE_ACCOUNT_ID ??
    wranglerConfig.accountId

  const profile =
    typeof flags.profile === 'string' ? flags.profile : undefined

  const siteUrl =
    (typeof flags['site-url'] === 'string' ? flags['site-url'] : undefined) ??
    wranglerConfig.siteUrl

  return {
    localDocsDir,
    bucketName: wranglerConfig.bucketName,
    d1Binding: wranglerConfig.d1Binding,
    siteUrl,
    wranglerOpts: { accountId, profile },
  }
}

async function handleList(
  flags: Record<string, string | boolean>,
  ctx: ReturnType<typeof resolveRuntimeContext>,
) {
  if (flags.remote) {
    const rows = executeD1Json<{
      slug: string
      title: string
      type: string
      asset_format: string | null
      status: string
      doc_date: string | null
    }>(
      ctx.d1Binding,
      'SELECT slug, title, type, asset_format, status, doc_date FROM docs ORDER BY doc_date DESC, title ASC;',
      ctx.wranglerOpts,
    )

    if (rows.length === 0) {
      console.log('No documents recorded in remote D1 yet.')
      return
    }

    console.log(`Remote D1 documents (${rows.length}):`)
    for (const row of rows) {
      const type = row.type === 'asset'
        ? `ASSET:${getAssetFormatLabel(row.asset_format)}`
        : row.type.toUpperCase()
      console.log(
        `  /${row.slug.padEnd(44)} ${type.padEnd(16)} ${row.status.padEnd(9)} ${row.title}`,
      )
    }
    return
  }

  const { entries, issues } = scanAndValidateLocalDocs({
    contentDir: path.join(REPO_ROOT, 'content'),
    localDocsDir: ctx.localDocsDir,
    isBuild: false,
  })

  console.log(`Local documents (${entries.length}):`)
  for (const entry of entries) {
    const { doc } = entry
    const type = doc.type === 'asset'
      ? `ASSET:${getAssetFormatLabel(doc.assetFormat)}`
      : doc.type.toUpperCase()
    console.log(
      `  /${doc.slug.padEnd(44)} ${type.padEnd(16)} ${doc.status.padEnd(9)} (${doc.source}:${entry.location})`,
    )
  }

  if (issues.length > 0) {
    console.error('\nSlug validation issues:')
    for (const issue of issues) {
      console.error(`  - ${issue.message}`)
    }
    process.exitCode = 1
  }
}

async function handleUpload(
  positionals: string[],
  flags: Record<string, string | boolean>,
  ctx: ReturnType<typeof resolveRuntimeContext>,
) {
  const target = positionals[0]
  if (!target) {
    throw new Error('Missing target slug or path. Usage: docs-cli upload <slug-or-path> [--dry-run]')
  }

  const dryRun = Boolean(flags['dry-run'])
  const includeDecisions = Boolean(flags['include-decisions'])

  const { entries, issues } = scanAndValidateLocalDocs({
    contentDir: path.join(REPO_ROOT, 'content'),
    localDocsDir: ctx.localDocsDir,
    isBuild: false,
  })

  if (issues.length > 0) {
    const details = issues.map((issue) => `  - ${issue.message}`).join('\n')
    throw new Error(
      `Cannot upload while local slug validation has errors:\n${details}`,
    )
  }

  const entry = resolveTargetDoc(target, entries, {
    cwd: process.cwd(),
    docsDir: ctx.localDocsDir,
  })
  if (!entry) {
    throw new Error(
      `Could not find local document matching "${target}". Run "docs-cli list" to see available slugs.`,
    )
  }

  // Only inspect remote D1 state on real runs so --dry-run makes zero network calls.
  const existingRemote = dryRun
    ? null
    : queryRemoteDoc(ctx.d1Binding, entry.doc.slug, ctx.wranglerOpts)

  const plan = buildUploadPlan(entry, entries, {
    bucketName: ctx.bucketName,
    siteUrl: ctx.siteUrl,
    existingRemote,
    includeDecisions,
  })

  console.log(`${dryRun ? '[DRY RUN] ' : ''}Upload plan for /${plan.slug}`)
  console.log(`  Title:       ${plan.title}`)
  console.log(`  Type:        ${plan.type}`)
  console.log(
    `  Status:      ${plan.d1Row.status === 'draft' ? 'draft (Studio-only — 404 publicly)' : plan.d1Row.status}${
      dryRun
        ? ' [new uploads start as draft; existing live docs keep their current status]'
        : plan.isFirstUpload
          ? ' [first upload]'
          : ' [preserved existing remote status]'
    }`,
  )
  console.log(`  R2 bucket:   ${plan.bucketName}`)
  console.log(`  Files (${plan.files.length}):`)
  for (const file of plan.files) {
    console.log(
      `    + ${file.r2Key} (${file.contentType}, ${formatBytes(file.sizeBytes)})`,
    )
  }
  if (plan.excluded.length > 0) {
    console.log(`  Excluded (${plan.excluded.length}):`)
    for (const item of plan.excluded) {
      console.log(`    - ${item.relativePath} (${item.reason})`)
    }
  }
  console.log(`  Studio URL:  ${plan.studioUrl}`)
  console.log(`  Public URL:  ${plan.liveUrl}`)

  if (dryRun) {
    console.log('\nDry run complete — zero network calls made.')
    return
  }

  // On first upload, create the draft D1 row BEFORE uploading to R2 so a Markdown
  // file with `status: public` (or legacy `published: true`) in frontmatter can
  // never briefly become public via the legacy R2 fallback while uploads are in flight.
  if (plan.isFirstUpload) {
    executeD1Json(ctx.d1Binding, buildD1UpsertSql(plan.d1Row), ctx.wranglerOpts)
  }

  for (const file of plan.files) {
    runWrangler(
      [
        'r2',
        'object',
        'put',
        `${plan.bucketName}/${file.r2Key}`,
        '--remote',
        '--file',
        file.localPath,
        '--content-type',
        file.contentType,
      ],
      ctx.wranglerOpts,
    )
  }

  if (!plan.isFirstUpload) {
    executeD1Json(ctx.d1Binding, buildD1UpsertSql(plan.d1Row), ctx.wranglerOpts)
  }

  console.log(`\nUploaded ${plan.files.length} file(s) to R2 and synced D1 metadata.`)
  console.log(`Review in Studio: ${plan.studioUrl}`)
  if (plan.d1Row.status === 'draft') {
    console.log(
      `When ready to share, run:\n  docs-cli status ${plan.slug} unlisted   # or: public`,
    )
  }
}

async function handleStatus(
  positionals: string[],
  flags: Record<string, string | boolean>,
  ctx: ReturnType<typeof resolveRuntimeContext>,
) {
  const [rawSlug, rawStatus] = positionals
  if (!rawSlug || !rawStatus) {
    throw new Error(
      'Usage: docs-cli status <slug> <draft|unlisted|public|passcode|email> [--dry-run]',
    )
  }

  const slug = rawSlug.trim().replace(/^\/+|\/+$/g, '')
  const status = parseTargetStatus(rawStatus)
  if (!status) {
    throw new Error(
      `Invalid status "${rawStatus}". Expected one of: draft, unlisted, public, passcode, email.`,
    )
  }

  const plan = buildStatusPlan(slug, status, { siteUrl: ctx.siteUrl })
  const dryRun = Boolean(flags['dry-run'])

  console.log(`${dryRun ? '[DRY RUN] ' : ''}Status update for /${plan.slug}`)
  console.log(`  D1 status:    ${plan.status}`)
  console.log(`  Studio URL:   ${plan.studioUrl}`)
  console.log(
    `  Public URL:   ${plan.status !== 'draft' ? plan.liveUrl : '(404 — Studio-only draft)'}`,
  )

  if (dryRun) {
    console.log('\nDry run complete — zero network calls made.')
    return
  }

  const existing = queryRemoteDoc(ctx.d1Binding, slug, ctx.wranglerOpts)
  if (!existing) {
    throw new Error(
      `Document "/${slug}" was not found in remote D1. Run "docs-cli upload ${slug}" first.`,
    )
  }

  executeD1Json(
    ctx.d1Binding,
    buildD1StatusSql(slug, { status: plan.status }),
    ctx.wranglerOpts,
  )

  console.log(`\nUpdated /${slug} -> ${plan.status}.`)
  if (plan.status !== 'draft') {
    console.log(`Live URL: ${plan.liveUrl}`)
  } else {
    console.log(`Now Studio-only: ${plan.studioUrl}`)
  }
}

async function listRemoteR2KeysByPrefix(
  bucketName: string,
  prefix: string,
  accountId: string,
  profile?: string,
): Promise<string[]> {
  const token = runWrangler(['auth', 'token'], { accountId, profile }).trim()
  const keys: string[] = []
  let cursor: string | undefined

  while (true) {
    const params = new URLSearchParams({ prefix, per_page: '1000' })
    if (cursor) params.set('cursor', cursor)
    const url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/r2/buckets/${encodeURIComponent(bucketName)}/objects?${params.toString()}`
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
    })
    if (!res.ok) {
      throw new Error(`Failed to list R2 objects for prefix "${prefix}" (HTTP ${res.status}).`)
    }
    const data = (await res.json()) as {
      result?: Array<{ key: string }>
      result_info?: { cursor?: string; is_truncated?: boolean }
    }
    for (const item of data.result ?? []) {
      keys.push(item.key)
    }
    if (!data.result_info?.is_truncated || !data.result_info.cursor) break
    cursor = data.result_info.cursor
  }

  return keys
}

function resolveAccountIdForR2Api(wranglerOpts: {
  accountId?: string
  profile?: string
}): string | null {
  if (wranglerOpts.accountId) return wranglerOpts.accountId
  try {
    const out = runWrangler(['whoami'], wranglerOpts)
    const matches = Array.from(out.matchAll(/\b([a-f0-9]{32})\b/g)).map(
      (m) => m[1]!,
    )
    const unique = Array.from(new Set(matches))
    return unique.length === 1 ? unique[0]! : null
  } catch {
    return null
  }
}

function parseSourceFilesJson(raw: string | null | undefined): string[] {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed.filter((item): item is string => typeof item === 'string')
  } catch {
    return []
  }
}

async function handleDelete(
  positionals: string[],
  flags: Record<string, string | boolean>,
  ctx: ReturnType<typeof resolveRuntimeContext>,
) {
  const rawSlug = positionals[0]
  if (!rawSlug) {
    throw new Error('Usage: docs-cli delete <slug> [--dry-run]')
  }

  const slug = rawSlug.trim().replace(/^\/+|\/+$/g, '')
  if (!isValidSlug(slug)) {
    throw new Error(`Invalid slug: "${slug}"`)
  }

  const dryRun = Boolean(flags['dry-run'])

  if (dryRun) {
    console.log(`[DRY RUN] Delete plan for /${slug}`)
    console.log(`  R2 bucket:   ${ctx.bucketName}`)
    console.log(`  R2 targets:  ${slug}.md, ${slug}.html, or ${slug}/* (excluding separate nested docs)`)
    console.log(`  D1 table:    DELETE FROM docs WHERE slug = '${slug}'`)
    console.log('  Local files: untouched')
    console.log('\nDry run complete — zero network calls made.')
    return
  }

  const existing = queryRemoteDoc(ctx.d1Binding, slug, ctx.wranglerOpts)
  if (!existing) {
    throw new Error(`Document "/${slug}" was not found in remote D1.`)
  }

  const keysToDelete = new Set<string>()
  if (existing.r2Key) keysToDelete.add(existing.r2Key)

  if (existing.isBundle) {
    const accountId = resolveAccountIdForR2Api(ctx.wranglerOpts)
    if (!accountId) {
      throw new Error(
        `Cannot safely delete bundle "/${slug}" without a Cloudflare account ID to list all owned R2 objects. Pass --account-id <id> or set CLOUDFLARE_ACCOUNT_ID so no bundle files are left behind in R2.`,
      )
    }

    const allDocs = executeD1Json<{
      slug: string
      r2_key: string
      is_bundle: number
      source_files_json: string
    }>(
      ctx.d1Binding,
      'SELECT slug, r2_key, is_bundle, source_files_json FROM docs;',
      ctx.wranglerOpts,
    )

    const protectedPrefixes: string[] = []
    const protectedKeys = new Set<string>()

    for (const row of allDocs) {
      if (row.slug === slug) continue
      if (row.is_bundle === 1 && row.slug.startsWith(`${slug}/`)) {
        protectedPrefixes.push(`${row.slug}/`)
      }
      if (row.r2_key) {
        protectedKeys.add(row.r2_key)
      }
      for (const sourceEntry of parseSourceFilesJson(row.source_files_json)) {
        if (row.is_bundle === 1) {
          protectedKeys.add(`${row.slug}/${sourceEntry}`)
        } else {
          protectedKeys.add(
            sourceEntry.includes('/')
              ? sourceEntry
              : buildStandaloneSourceR2Key(row.slug, sourceEntry),
          )
        }
      }
    }

    // Fail safely before deleting the D1 row if we cannot enumerate all bundle objects in R2.
    const listed = await listRemoteR2KeysByPrefix(
      ctx.bucketName,
      `${slug}/`,
      accountId,
      ctx.wranglerOpts.profile,
    )
    for (const key of listed) {
      if (protectedKeys.has(key)) continue
      if (protectedPrefixes.some((prefix) => key.startsWith(prefix))) continue
      keysToDelete.add(key)
    }
  } else {
    for (const sourceEntry of parseSourceFilesJson(existing.sourceFilesJson)) {
      keysToDelete.add(
        sourceEntry.includes('/')
          ? sourceEntry
          : buildStandaloneSourceR2Key(slug, sourceEntry),
      )
    }
  }

  for (const key of keysToDelete) {
    runWrangler(
      ['r2', 'object', 'delete', `${ctx.bucketName}/${key}`, '--remote'],
      ctx.wranglerOpts,
    )
  }

  executeD1Json(ctx.d1Binding, buildD1DeleteSql(slug), ctx.wranglerOpts)

  console.log(`Deleted /${slug} (${keysToDelete.size} R2 object(s) + D1 row).`)
  console.log('Local files in your docs folder were left untouched.')
}

async function main() {
  const { command, positionals, flags } = parseCliArgs(process.argv.slice(2))

  if (flags.help || !command || command === 'help') {
    printHelp()
    return
  }

  const ctx = resolveRuntimeContext(flags)

  switch (command) {
    case 'list':
      await handleList(flags, ctx)
      return
    case 'upload':
      await handleUpload(positionals, flags, ctx)
      return
    case 'status':
      await handleStatus(positionals, flags, ctx)
      return
    case 'visibility':
      console.error('Note: "docs-cli visibility" is deprecated; use "docs-cli status" instead.')
      await handleStatus(positionals, flags, ctx)
      return
    case 'delete':
      await handleDelete(positionals, flags, ctx)
      return
    default:
      throw new Error(
        `Unknown command "${command}". Run "docs-cli --help" for usage.`,
      )
  }
}

main().catch((err) => {
  if (err instanceof NotImplementedError) {
    console.error(`Not implemented: ${err.message}`)
    process.exit(2)
  }
  console.error(err instanceof Error ? err.message : String(err))
  process.exit(1)
})
