// Writes dist/config.json and dist/_headers for a static host (Cloudflare Pages).
// Run after `pnpm build`:  API_ORIGIN=https://api.example.com node scripts/pages-files.mjs
// Optional: DOCS_URL=https://docs.example.com
// HTML keeps the Pages default (revalidate every time); hashed assets are cached for a year.
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'

const dist = new URL('../dist/', import.meta.url)
const api = (process.env.API_ORIGIN ?? '').replace(/\/+$/, '')
if (!/^https?:\/\/[^/]+$/.test(api)) {
  console.error('Set API_ORIGIN to the API origin, like https://api.example.com (no path).')
  process.exit(1)
}

const config = { apiBase: `${api}/api/v1` }
if (process.env.DOCS_URL) config.docsUrl = process.env.DOCS_URL
writeFileSync(new URL('config.json', dist), JSON.stringify(config, null, 2) + '\n')

// Same policy bs-control sends (core/internal/control/server spaCSP): inline scripts of
// index.html only by hash, API calls only to the API origin. Images and media stay open
// (logos and the player preview come from other hosts).
const html = readFileSync(new URL('index.html', dist), 'utf8')
const hashes = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(
  (m) => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`,
)
const csp = [
  "default-src 'self'",
  ['script-src', "'self'", ...hashes].join(' '),
  "style-src 'self' 'unsafe-inline'",
  'img-src * data: blob:',
  'media-src * blob:',
  `connect-src 'self' ${api} https: http:`,
  "worker-src 'self' blob:",
  "font-src 'self' data:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ')

writeFileSync(
  new URL('_headers', dist),
  `/*
  Content-Security-Policy: ${csp}
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Referrer-Policy: strict-origin-when-cross-origin

/assets/*
  Cache-Control: public, max-age=31536000, immutable

/config.json
  Cache-Control: no-cache
`,
)
console.log(`wrote dist/config.json and dist/_headers for ${api}`)
