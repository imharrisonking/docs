import fs from 'node:fs'
import path from 'node:path'
import { scanAndValidateLocalDocs } from '../src/lib/local-docs.node.ts'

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

const cwd = process.cwd()
const fileEnv = {
  ...readEnvFile(path.join(cwd, '.env')),
  ...readEnvFile(path.join(cwd, '.env.local')),
}

const argDir = process.argv[2]
const rawLocalDir = argDir ?? process.env.LOCAL_DOCS_DIR ?? fileEnv.LOCAL_DOCS_DIR
const localDocsDir = rawLocalDir ? path.resolve(cwd, rawLocalDir) : null

const { entries, issues } = scanAndValidateLocalDocs({
  contentDir: path.join(cwd, 'content'),
  localDocsDir,
  isBuild: false,
})

console.log(`Scanned ${entries.length} document(s):`)
for (const entry of entries) {
  const { doc } = entry
  console.log(
    `  /${doc.slug.padEnd(44)} ${doc.type.padEnd(10)} ${doc.status.padEnd(9)} (${doc.source}:${entry.location})`,
  )
}

if (issues.length > 0) {
  console.error('\nSlug validation failed:')
  for (const issue of issues) {
    console.error(`  - ${issue.message}`)
  }
  process.exit(1)
}

console.log('\nAll document slugs are valid and unique.')
