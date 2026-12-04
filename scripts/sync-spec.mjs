// Updates spec/admin.yaml, the admin API contract this panel is built against.
//   pnpm sync:spec            dev: copy ../spec/openapi/admin.yaml (bitstreamott layout)
//   pnpm sync:spec --remote   CI: download it from bitstreamott/spec at SPEC_REF
// Then run `pnpm gen:api` when the types must follow.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'

// Pinned spec release. Bump it when the panel moves to a new contract.
const SPEC_REF = process.env.SPEC_REF ?? 'v0.10.0'
const dst = new URL('../spec/admin.yaml', import.meta.url)
const sibling = new URL('../../spec/openapi/admin.yaml', import.meta.url)

let text
if (!process.argv.includes('--remote') && existsSync(sibling)) {
  text = readFileSync(sibling, 'utf8')
  console.log('copied ../spec/openapi/admin.yaml')
} else {
  const url = `https://raw.githubusercontent.com/bitstreamott/spec/${SPEC_REF}/openapi/admin.yaml`
  const res = await fetch(url)
  if (!res.ok) {
    console.error(`cannot download ${url}: HTTP ${res.status}`)
    process.exit(1)
  }
  text = await res.text()
  console.log(`downloaded admin.yaml from bitstreamott/spec@${SPEC_REF}`)
}
writeFileSync(dst, text)
