import fs from 'node:fs'
import path from 'node:path'
import { cloudflare } from '@cloudflare/vite-plugin'
import tailwindcss from '@tailwindcss/vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import viteReact from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import {
  resolveLocalRawRequest,
  scanAndValidateLocalDocs,
  type ScannedDocEntry,
} from './src/lib/local-docs.node.ts'

const VIRTUAL_DOCS_ID = 'virtual:docs-content'
const RESOLVED_VIRTUAL_DOCS_ID = '\0' + VIRTUAL_DOCS_ID

const WATCHED_EXTENSIONS = new Set([
  '.md',
  '.html',
  '.htm',
  '.json',
  '.tsx',
  '.ts',
  '.jsx',
  '.js',
  '.css',
  '.svg',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.avif',
  '.bmp',
  '.ico',
  '.tif',
  '.tiff',
])

function isWatchedDocFile(filePath: string): boolean {
  return WATCHED_EXTENSIONS.has(path.extname(filePath).toLowerCase())
}

function docsContentPlugin(options: {
  contentDir: string
  localDocsDir: string | null
  isBuild: boolean
}): Plugin {
  const { contentDir, localDocsDir, isBuild } = options
  let cachedEntries: ScannedDocEntry[] | null = null

  function refreshEntries(): ScannedDocEntry[] {
    const { entries, issues } = scanAndValidateLocalDocs({
      contentDir,
      localDocsDir,
      isBuild,
    })

    if (issues.length > 0) {
      const summary = issues.map((issue) => `  - ${issue.message}`).join('\n')
      if (isBuild) {
        throw new Error(`Invalid or duplicate document slugs:\n${summary}`)
      }
      console.warn(`[harrison-docs] Slug validation warnings:\n${summary}`)
    }

    cachedEntries = entries
    return entries
  }

  return {
    name: 'harrison-docs-content',
    resolveId(id) {
      if (id === VIRTUAL_DOCS_ID) return RESOLVED_VIRTUAL_DOCS_ID
      return null
    },
    load(id) {
      if (id !== RESOLVED_VIRTUAL_DOCS_ID) return null
      const entries = refreshEntries()
      const docs = entries.map((entry) => entry.doc)
      const inlineHtmlBySlug: Record<string, string> = {}
      for (const entry of entries) {
        if (entry.inlineHtml !== undefined) {
          inlineHtmlBySlug[entry.doc.slug] = entry.inlineHtml
        }
      }
      return [
        `export const localDocs = ${JSON.stringify(docs)};`,
        `export const inlineHtmlBySlug = ${JSON.stringify(inlineHtmlBySlug)};`,
      ].join('\n')
    },
    configureServer(server) {
      // Dev-only middleware serving raw HTML & bundle assets directly from disk (LOCAL_DOCS_DIR / content/).
      // Never included in production Cloudflare Worker builds.
      server.middlewares.use((req, res, next) => {
        if (req.method !== 'GET' && req.method !== 'HEAD') return next()
        const url = new URL(req.url ?? '/', 'http://localhost')

        let rawBasePath: string | null = null
        if (url.pathname.startsWith('/raw/')) {
          rawBasePath = '/raw'
        } else if (url.pathname.startsWith('/api/studio/raw/')) {
          rawBasePath = '/api/studio/raw'
        }
        if (!rawBasePath) return next()

        const rawSplat = url.pathname.slice(rawBasePath.length + 1)
        const entries = cachedEntries ?? refreshEntries()
        const resolved = resolveLocalRawRequest(rawSplat, entries, {
          allowSource: true,
          rawBasePath,
        })

        if (resolved.kind === 'redirect') {
          res.statusCode = 302
          res.setHeader('Location', resolved.location + url.search)
          res.setHeader('X-Robots-Tag', 'noindex, nofollow')
          res.end()
          return
        }

        if (resolved.kind === 'forbidden') {
          res.statusCode = 403
          res.setHeader('Content-Type', 'text/plain; charset=utf-8')
          res.setHeader('X-Robots-Tag', 'noindex, nofollow')
          res.end('Forbidden')
          return
        }

        if (resolved.kind === 'not-found') {
          res.statusCode = 404
          res.setHeader('Content-Type', 'text/plain; charset=utf-8')
          res.setHeader('X-Robots-Tag', 'noindex, nofollow')
          res.end('Not Found')
          return
        }

        res.statusCode = 200
        res.setHeader('Content-Type', resolved.contentType)
        res.setHeader('X-Robots-Tag', 'noindex, nofollow')
        res.setHeader('X-Content-Type-Options', 'nosniff')
        res.setHeader('Cache-Control', 'no-store')

        if (req.method === 'HEAD') {
          res.end()
          return
        }

        fs.createReadStream(resolved.filePath).pipe(res)
      })

      const watchDirs = [
        contentDir,
        ...(localDocsDir ? [localDocsDir] : []),
      ].filter((dir) => fs.existsSync(dir))
      if (watchDirs.length === 0) return

      server.watcher.add(watchDirs)
      const invalidate = (filePath: string) => {
        if (!isWatchedDocFile(filePath)) return
        cachedEntries = null
        const mod = server.moduleGraph.getModuleById(RESOLVED_VIRTUAL_DOCS_ID)
        if (mod) server.moduleGraph.invalidateModule(mod)
        server.ws.send({ type: 'full-reload' })
      }
      server.watcher.on('add', invalidate)
      server.watcher.on('change', invalidate)
      server.watcher.on('unlink', invalidate)
    },
  }
}

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const allowedHosts = env.VITE_ALLOWED_HOSTS?.split(',')
    .map((host) => host.trim())
    .filter(Boolean)
  const localDocsDir = env.LOCAL_DOCS_DIR
    ? path.resolve(process.cwd(), env.LOCAL_DOCS_DIR)
    : null

  return {
    build: {
      assetsDir: '_assets',
    },
    server: {
      port: 4000,
      strictPort: true,
      ...(allowedHosts?.length ? { allowedHosts } : {}),
    },
    resolve: {
      tsconfigPaths: true,
    },
    plugins: [
      docsContentPlugin({
        contentDir: path.resolve(process.cwd(), 'content'),
        localDocsDir,
        isBuild: command === 'build',
      }),
      tailwindcss(),
      cloudflare({ viteEnvironment: { name: 'ssr' } }),
      tanstackStart(),
      viteReact(),
    ],
  }
})
