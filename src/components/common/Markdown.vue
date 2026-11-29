<script lang="ts">
import { defineComponent, h, type VNode } from 'vue'

/**
 * Safe markdown for AI answers and tuning tips. Builds VNodes with h(), never v-html,
 * so any HTML in the input shows as text. Supports headings, paragraphs, lists,
 * code blocks, inline code, bold, italic and http(s) links.
 * ponytail: no tables or nested lists. Add them when an answer needs them.
 */
function inline(text: string): (VNode | string)[] {
  const out: (VNode | string)[] = []
  const re = /`([^`]+)`|\*\*([^*]+)\*\*|\*([^*]+)\*|_([^_]+)_|\[([^\]]+)\]\(([^)\s]+)\)/g
  let last = 0
  for (const m of text.matchAll(re)) {
    if (m.index > last) out.push(text.slice(last, m.index))
    if (m[1] !== undefined) out.push(h('code', m[1]))
    else if (m[2] !== undefined) out.push(h('strong', inline(m[2])))
    else if (m[3] !== undefined || m[4] !== undefined) out.push(h('em', inline(m[3] ?? m[4] ?? '')))
    else if (m[5] !== undefined) {
      const href = m[6] ?? ''
      out.push(/^https?:\/\//i.test(href) ? h('a', { href, target: '_blank', rel: 'noopener noreferrer' }, m[5]) : m[5])
    }
    last = m.index + m[0].length
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}

function blocks(src: string): VNode[] {
  const lines = src.replace(/\r\n?/g, '\n').split('\n')
  const out: VNode[] = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i] ?? ''
    if (!line.trim()) {
      i++
      continue
    }
    if (line.startsWith('```')) {
      const code: string[] = []
      i++
      while (i < lines.length && !(lines[i] ?? '').startsWith('```')) code.push(lines[i++] ?? '')
      i++
      out.push(h('pre', h('code', code.join('\n'))))
      continue
    }
    const head = /^(#{1,6})\s+(.*)$/.exec(line)
    if (head) {
      // Headings inside a page section: start at h3 so the page outline stays right.
      out.push(h(`h${Math.min(6, (head[1]?.length ?? 1) + 2)}`, inline(head[2] ?? '')))
      i++
      continue
    }
    const listRe = /^\s*(?:[-*+]|(\d+)[.)])\s+(.*)$/
    const first = listRe.exec(line)
    if (first) {
      const ordered = first[1] !== undefined
      const items: VNode[] = []
      let m: RegExpExecArray | null
      while (i < lines.length && (m = listRe.exec(lines[i] ?? ''))) {
        items.push(h('li', inline(m[2] ?? '')))
        i++
      }
      out.push(h(ordered ? 'ol' : 'ul', items))
      continue
    }
    const para: string[] = []
    while (i < lines.length && (lines[i] ?? '').trim() && !/^(#{1,6}\s|```|\s*(?:[-*+]|\d+[.)])\s)/.test(lines[i] ?? '')) para.push(lines[i++] ?? '')
    out.push(h('p', inline(para.join(' '))))
  }
  return out
}

export default defineComponent({
  props: { source: { type: String, required: true } },
  setup(props) {
    return () => h('div', { class: 'bs-md' }, blocks(props.source))
  },
})
</script>

<style>
.bs-md { line-height: 1.6; }
.bs-md > :first-child { margin-top: 0; }
.bs-md h3, .bs-md h4, .bs-md h5, .bs-md h6 { font-weight: 600; margin: 1em 0 0.35em; }
.bs-md p { margin: 0.5em 0; }
.bs-md ul { list-style: disc; padding-left: 1.25rem; margin: 0.5em 0; }
.bs-md ol { list-style: decimal; padding-left: 1.25rem; margin: 0.5em 0; }
.bs-md a { color: var(--primary); text-decoration: underline; text-underline-offset: 3px; }
.bs-md code { font-family: var(--font-mono, monospace); font-size: 0.85em; background: var(--muted); padding: 0.1em 0.3em; border-radius: 0.25rem; }
.bs-md pre { background: var(--muted); padding: 0.75rem; border-radius: 0.5rem; overflow-x: auto; margin: 0.5em 0; }
.bs-md pre code { background: none; padding: 0; }
</style>
