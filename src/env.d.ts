/// <reference types="vite/client" />

declare module 'virtual:docs-content' {
  export const localDocs: Array<import('~/lib/docs').DocRecord>
  export const inlineHtmlBySlug: Record<string, string>
}

declare namespace Cloudflare {
  interface Env {
    CF_ACCESS_TEAM_DOMAIN?: string
    CF_ACCESS_AUD?: string
    STUDIO_ALLOWED_EMAILS?: string
  }
}
