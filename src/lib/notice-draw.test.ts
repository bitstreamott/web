// Run with `pnpm test` (the test runner of Node).
import assert from 'node:assert/strict'
import test from 'node:test'
import { fit, layerSize, MARGIN, MOTIONS, offset, W, wrap } from './notice-draw.ts'

void test('the loop closes, with the numbers of the server', () => {
  const near = (a: number, b: number) => Math.abs(a - b) < 1e-9
  for (const m of MOTIONS) {
    const [w, h] = layerSize(m)
    const a = offset(m, 0, 8)
    const b = offset(m, 8, 8)
    // The end is the start, or one whole screen further on a layer that repeats.
    assert.ok(near(a.x, b.x) || near(a.x - b.x, w / 2), m)
    assert.ok(near(a.y, b.y) || near(a.y - b.y, h / 2), m)
    for (let t = 0; t <= 8; t += 0.04) {
      const { x, y } = offset(m, t, 8)
      assert.ok(x <= 1e-9 && y <= 1e-9 && x + w >= 1280 - 1e-9 && y + h >= 720 - 1e-9, `${m} leaves a gap at ${t}`)
    }
  }
  assert.deepEqual(offset('waves', 2, 8), { x: -320, y: 0 })
  assert.deepEqual(offset('particles', 2, 8), { x: 0, y: -180 })
  assert.deepEqual(offset('stripes', 2, 8), { x: -320, y: -180 })
  const g = offset('glow', 2, 8)
  assert.ok(near(g.x, 0) && near(g.y, -70))
})

void test('text stays inside the margins', () => {
  const width = (s: string, size: number) => s.length * size * 0.6
  const max = W - 2 * MARGIN
  const cases = ['Sua conta foi aberta em outro aparelho neste momento e por isso parou de tocar', 'x'.repeat(80)]
  for (const c of cases) {
    const r = fit(c, 80, 48, 3, width)
    assert.ok(r.lines.length <= 3 && r.lines.every((l) => width(l, r.size) <= max), JSON.stringify(r))
    assert.equal(r.lines.join('').replaceAll(' ', ''), c.replaceAll(' ', ''))
  }
  assert.deepEqual(wrap('a\nb', 100, (s) => s.length), ['a', 'b'])
})
