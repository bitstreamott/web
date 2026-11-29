/**
 * Reads a theme CSS variable and returns it as rgb()/rgba().
 * ECharts draws on canvas and parses colors itself, and it does not understand oklch().
 * Painting one pixel and reading it back converts any CSS color the browser knows.
 */
let ctx: CanvasRenderingContext2D | null = null

export function cssColor(variable: string, alpha = 1): string {
  const raw = getComputedStyle(document.documentElement).getPropertyValue(variable).trim()
  if (!raw) return 'rgba(0,0,0,0)'
  ctx ??= Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', {
    willReadFrequently: true,
  })
  if (!ctx) return raw
  ctx.clearRect(0, 0, 1, 1)
  ctx.fillStyle = raw
  ctx.fillRect(0, 0, 1, 1)
  const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data
  return `rgba(${r},${g},${b},${(((a ?? 255) / 255) * alpha).toFixed(3)})`
}
