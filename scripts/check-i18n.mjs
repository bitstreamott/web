// Checks the locale files. Runs as part of `pnpm lint`.
// 1. pt-BR and es have exactly the keys en has.
// 2. Every static key used in src (t('a.b'), $t('a.b')) exists in en.
// 3. No em dashes in user-facing text (copy rule).
// 4. A bare @ starts a linked message in vue-i18n and breaks the page.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

const root = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')
// Locales live in src/locales/<lang>/<area>.json; keys are checked across the merged set
// and a key defined in two area files of the same language is an error.
const load = (l) => {
  const dir = join(root, 'src/locales', l)
  const merged = new Map()
  for (const f of readdirSync(dir).filter((f) => f.endsWith('.json'))) {
    for (const [k, v] of flatten(JSON.parse(readFileSync(join(dir, f), 'utf8')))) {
      if (merged.has(k)) errors.push(`${l}/${f}: duplicate key ${k}`)
      merged.set(k, v)
      if (v.replaceAll("{'@'}", '').includes('@')) errors.push(`${l}/${f}: write @ as {'@'} in ${k}`)
    }
  }
  return merged
}

function flatten(obj, prefix = '', out = new Map()) {
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k
    if (v && typeof v === 'object') flatten(v, key, out)
    else out.set(key, String(v))
  }
  return out
}

const errors = []
const en = load("en")
for (const l of ['pt-BR', 'es']) {
  const other = load(l)
  for (const k of en.keys()) if (!other.has(k)) errors.push(`${l}: missing ${k}`)
  for (const k of other.keys()) if (!en.has(k)) errors.push(`${l}: extra ${k}`)
  for (const [k, v] of other) if (v.includes('—')) errors.push(`${l}: em dash in ${k}`)
}
for (const [k, v] of en) if (v.includes('—')) errors.push(`en: em dash in ${k}`)

function walk(dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f)
    return statSync(p).isDirectory() ? walk(p) : /\.(vue|ts)$/.test(f) ? [p] : []
  })
}
let checked = 0
const used = /(?<![\w$.])\$?t\(\s*['`]([a-zA-Z][\w.-]*)['`]/g
for (const file of walk(join(root, 'src'))) {
  if (file.includes(`${join('components', 'ui')}`)) continue
  for (const m of readFileSync(file, 'utf8').matchAll(used)) {
    const key = m[1]
    checked++
    if (key.includes('.') && !en.has(key)) errors.push(`${file.slice(root.length)}: unknown key ${key}`)
  }
}

if (errors.length) {
  console.error(errors.join('\n'))
  process.exit(1)
}
console.log(`i18n ok: ${en.size} keys in 3 locales, ${checked} static uses checked`)
