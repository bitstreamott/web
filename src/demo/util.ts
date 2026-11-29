/** Small helpers shared by the demo data files. Seeded, so screenshots look the same on every reload. */

export function rng(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647
    return (seed - 1) / 2147483646
  }
}

/** ISO time relative to now (ms). */
export const iso = (ms: number) => new Date(Date.now() + ms).toISOString()
export const MIN = 60_000
export const HOUR = 60 * MIN
export const DAY = 24 * HOUR

export const pick = <T>(r: () => number, xs: readonly T[]): T => xs[Math.floor(r() * xs.length)] as T

const PALETTE = ['#2563eb', '#16a34a', '#dc2626', '#9333ea', '#ea580c', '#0891b2', '#db2777', '#4f46e5', '#65a30d', '#0d9488']

/** Inline SVG logo with the channel initials (no network, no real brands). */
export function logo(name: string, i: number) {
  const initials = name
    .replace(/[^A-Za-z0-9 ]/g, '')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase()
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><rect width="96" height="96" rx="20" fill="${PALETTE[i % PALETTE.length]}"/><text x="48" y="60" font-family="Arial,sans-serif" font-size="36" font-weight="700" fill="#fff" text-anchor="middle">${initials}</text></svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}

/** Inline SVG poster: a gradient with the title. */
export function poster(title: string, i: number) {
  const a = PALETTE[i % PALETTE.length]
  const b = PALETTE[(i + 3) % PALETTE.length]
  const words = title.split(' ')
  const lines = words.length > 2 ? [words.slice(0, 2).join(' '), words.slice(2).join(' ')] : [title]
  const text = lines
    .map((l, n) => `<text x="100" y="${150 + n * 30}" font-family="Arial,sans-serif" font-size="22" font-weight="700" fill="#fff" text-anchor="middle">${l}</text>`)
    .join('')
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="300"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="200" height="300" fill="url(#g)"/>${text}</svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}
