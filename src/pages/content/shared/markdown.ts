/**
 * Tiny markdown to HTML for AI answers. Safe by construction: every line is HTML-escaped
 * first, then only our own tags are added. No links, images or raw HTML get through.
 * ponytail: headings, lists, code, bold, italic and paragraphs only. Swap for a real parser plus a
 * sanitizer if answers need tables or links.
 */
const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')

const inline = (s: string) =>
  esc(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*\w])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>')

export function renderMarkdown(src: string): string {
  const out: string[] = []
  let list: 'ul' | 'ol' | null = null
  let para: string[] = []
  let code: string[] | null = null
  const flush = () => {
    if (para.length) out.push(`<p>${inline(para.join(' '))}</p>`)
    para = []
  }
  const close = () => {
    if (list) out.push(`</${list}>`)
    list = null
  }
  for (const raw of src.replace(/\r\n/g, '\n').split('\n')) {
    const line = raw.trimEnd()
    if (/^\s*```/.test(line)) {
      if (code) {
        out.push(`<pre><code>${esc(code.join('\n'))}</code></pre>`)
        code = null
      } else {
        flush()
        close()
        code = []
      }
      continue
    }
    if (code) {
      code.push(raw)
      continue
    }
    const h = /^#{1,6}\s+(.*)$/.exec(line)
    const ul = /^\s*[-*+]\s+(.*)$/.exec(line)
    const ol = /^\s*\d+[.)]\s+(.*)$/.exec(line)
    if (h) {
      flush()
      close()
      out.push(`<h4>${inline(h[1] ?? '')}</h4>`)
    } else if (ul || ol) {
      flush()
      const kind = ul ? 'ul' : 'ol'
      if (list !== kind) {
        close()
        out.push(`<${kind}>`)
        list = kind
      }
      out.push(`<li>${inline((ul ?? ol)?.[1] ?? '')}</li>`)
    } else if (!line.trim()) {
      flush()
      close()
    } else {
      close()
      para.push(line.trim())
    }
  }
  if (code) out.push(`<pre><code>${esc(code.join('\n'))}</code></pre>`)
  flush()
  close()
  return out.join('')
}
