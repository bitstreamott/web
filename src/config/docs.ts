/**
 * Links into the docs site (docs/, VitePress). The site is published separately,
 * so its address comes from VITE_DOCS_URL. Without it the panel shows no docs links.
 * Paths are the English pages; pt-BR and es have their own copy of some pages.
 */
export let DOCS_URL = (import.meta.env.VITE_DOCS_URL ?? '').replace(/\/+$/, '')

/** Runtime override (config.json). */
export function setDocsUrl(url: string) {
  DOCS_URL = url.replace(/\/+$/, '')
}

const PT_BR = new Set(['/tutorials/install', '/tutorials/first-channel', '/tutorials/reseller', '/explanation/low-cost-deployment', '/guides/backups'])
const ES = new Set(['/explanation/low-cost-deployment', '/guides/backups'])

export function docsLink(path: string, locale: string): string {
  if (!DOCS_URL) return ''
  if (locale === 'pt-BR' && PT_BR.has(path)) return `${DOCS_URL}/pt-BR${path}`
  if (locale === 'es' && ES.has(path)) return `${DOCS_URL}/es${path}`
  return DOCS_URL + path
}
