/**
 * Draws a notice video: three still layers. The server moves the middle one
 * and encodes (core, internal/node/notices/render.go), the preview moves it
 * here with the same maths, so both look the same.
 */
export const W = 1280
export const H = 720
export const FPS = 25
/** Nothing is written closer to the edge: old TVs cut it. */
export const MARGIN = 96

export const MOTIONS = ['waves', 'glow', 'particles', 'stripes'] as const
export type Motion = (typeof MOTIONS)[number]
export const ICONS = ['none', 'banned', 'expired', 'limit', 'offline'] as const
export type Icon = (typeof ICONS)[number]

export interface NoticeFields {
  brand: string
  title: string
  text: string
  icon: Icon
  /** Data URL, already small. */
  logo: string
  back: string
  shape: string
  ink: string
  motion: Motion
  duration_s: number
}

export const PALETTES = {
  green: { back: '#0e3b2c', shape: '#4fbf8b', ink: '#faf6ec' },
  blue: { back: '#10294f', shape: '#5b9be6', ink: '#f4f7fc' },
  wine: { back: '#451526', shape: '#d4708c', ink: '#fcf3f5' },
  graphite: { back: '#1d2126', shape: '#8a949e', ink: '#f5f6f7' },
} as const

/** Where the moving layer is at t of a loop of T seconds. */
export function offset(m: Motion, t: number, T: number): { x: number; y: number } {
  const p = t / T
  switch (m) {
    case 'waves':
      return { x: -W * p, y: 0 }
    case 'particles':
      return { x: 0, y: -H * p }
    case 'stripes':
      return { x: -W * p, y: -H * p }
    case 'glow':
      return { x: -80 + 80 * Math.sin(2 * Math.PI * p), y: -70 + 70 * Math.cos(2 * Math.PI * p) }
  }
}

/** Size of the moving layer: twice the screen along each axis it moves on, or a margin for glow. */
export function layerSize(m: Motion): [number, number] {
  if (m === 'glow') return [W + 160, H + 140]
  return [m === 'particles' ? W : 2 * W, m === 'waves' ? H : 2 * H]
}

/** Lines no wider than max. A word that does not fit alone is cut. */
export function wrap(text: string, max: number, width: (s: string) => number): string[] {
  const out: string[] = []
  for (const para of text.trim().split('\n')) {
    let line = ''
    for (let word of para.split(/\s+/)) {
      const next = line ? `${line} ${word}` : word
      if (width(next) <= max) {
        line = next
        continue
      }
      if (line) out.push(line)
      while (width(word) > max && word.length > 1) {
        let n = word.length - 1
        while (n > 1 && width(word.slice(0, n)) > max) n--
        out.push(word.slice(0, n))
        word = word.slice(n)
      }
      line = word
    }
    out.push(line)
  }
  return out
}

/** The largest size, from big down to small, at which text takes at most max lines. */
export function fit(text: string, big: number, small: number, max: number, width: (s: string, size: number) => number) {
  for (let size = big; ; size -= 4) {
    const lines = wrap(text, W - 2 * MARGIN, (s) => width(s, size))
    if (lines.length <= max || size - 4 < small) return { size, lines: lines.slice(0, max) }
  }
}

const FONT = '"Manrope Variable", ui-sans-serif, system-ui, sans-serif'
// 24x24 line drawings.
const ICON_PATHS: Record<Exclude<Icon, 'none'>, string> = {
  banned: 'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4',
  expired: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20M12 7v5l3 3',
  limit: 'M2 4h14v10H2zM6 18h5M18 9h4v11h-7v-3',
  offline: 'M2 3l20 18M5 6H3v12h13M10 6h11v11',
}

function canvas(w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return [c, c.getContext('2d')!] as const
}
function rgba(hex: string, a: number) {
  const n = parseInt(hex.slice(1), 16)
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`
}
function image(src: string) {
  return new Promise<HTMLImageElement | null>((done) => {
    const i = new Image()
    i.onload = () => done(i)
    i.onerror = () => done(null)
    i.src = src
  })
}

function drawBack(f: NoticeFields) {
  const [c, g] = canvas(W, H)
  g.fillStyle = f.back
  g.fillRect(0, 0, W, H)
  const shade = g.createLinearGradient(0, 0, 0, H)
  shade.addColorStop(0, 'rgba(0,0,0,0)')
  shade.addColorStop(1, 'rgba(0,0,0,0.35)')
  g.fillStyle = shade
  g.fillRect(0, 0, W, H)
  return c
}

export function drawMotion(m: Motion, color: string) {
  const [w, h] = layerSize(m)
  const [c, g] = canvas(w, h)
  if (m === 'waves') {
    // Whole periods per screen, so the second half equals the first.
    for (const [y, amp, k, phase, a] of [
      [570, 40, 1, 0, 0.16],
      [612, 28, 2, 2, 0.2],
      [660, 20, 1, 4, 0.26],
    ] as const) {
      g.beginPath()
      g.moveTo(0, h)
      for (let x = 0; x <= w; x += 8) g.lineTo(x, y + amp * Math.sin((2 * Math.PI * k * x) / W + phase))
      g.lineTo(w, h)
      g.fillStyle = rgba(color, a)
      g.fill()
    }
  } else if (m === 'glow') {
    for (const [x, y, r, a] of [
      [1120, 220, 560, 0.42],
      [260, 760, 460, 0.26],
    ] as const) {
      const s = g.createRadialGradient(x, y, 0, x, y, r)
      for (let i = 0; i <= 8; i++) s.addColorStop(i / 8, rgba(color, a * (0.5 + 0.5 * Math.cos((Math.PI * i) / 8))))
      g.fillStyle = s
      g.fillRect(0, 0, w, h)
    }
  } else if (m === 'particles') {
    let seed = 7
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    for (let i = 0; i < 46; i++) {
      const x = rnd() * W
      const y = rnd() * H
      const r = 3 + rnd() * rnd() * 26
      g.fillStyle = rgba(color, 0.12 + rnd() * 0.22)
      for (const dy of [-H, 0, H, 2 * H]) {
        g.beginPath()
        g.arc(x, y + dy, r, 0, 2 * Math.PI)
        g.fill()
      }
    }
  } else {
    // Bands of constant x/320 + y/180: whole steps along both sides of the screen.
    g.fillStyle = rgba(color, 0.13)
    for (let n = -1; n < w / 320 + h / 180; n++) {
      const at = (y: number, p: number) => (p - y / 180) * 320
      g.beginPath()
      g.moveTo(at(0, n), 0)
      g.lineTo(at(0, n + 0.5), 0)
      g.lineTo(at(h, n + 0.5), h)
      g.lineTo(at(h, n), h)
      g.fill()
    }
  }
  return c
}

async function drawFront(f: NoticeFields) {
  const [c, g] = canvas(W, H)
  await Promise.all([document.fonts.load(`700 40px ${FONT}`), document.fonts.load(`500 40px ${FONT}`)]).catch(() => {})
  const width = (weight: number) => (s: string, size: number) => {
    g.font = `${weight} ${size}px ${FONT}`
    return g.measureText(s).width
  }
  g.fillStyle = g.strokeStyle = f.ink
  g.textBaseline = 'alphabetic'
  const logo = f.logo ? await image(f.logo) : null
  if (logo) {
    const k = Math.min(96 / logo.height, 420 / logo.width)
    g.drawImage(logo, MARGIN, 72, logo.width * k, logo.height * k)
  } else if (f.brand.trim()) {
    const [line = ''] = wrap(f.brand, W - 2 * MARGIN, (s) => width(700)(s, 34))
    g.font = `700 34px ${FONT}`
    g.fillText(line, MARGIN, 112)
  }
  const title = fit(f.title, 80, 48, 3, width(700))
  const text = f.text.trim() ? fit(f.text, 34, 26, 4, width(500)) : { size: 0, lines: [] }
  const icon = f.icon === 'none' ? 0 : 128
  const total = icon + title.lines.length * title.size * 1.12 + (text.lines.length ? 26 + text.lines.length * text.size * 1.45 : 0)
  let y = Math.max(190, (H + 60 - total) / 2)
  if (f.icon !== 'none') {
    g.save()
    g.translate(MARGIN - 6, y)
    g.scale(3.6, 3.6)
    g.lineWidth = 1.7
    g.lineCap = g.lineJoin = 'round'
    g.stroke(new Path2D(ICON_PATHS[f.icon]))
    g.restore()
    y += icon
  }
  g.font = `700 ${title.size}px ${FONT}`
  for (const l of title.lines) {
    g.fillText(l, MARGIN - 3, y + title.size * 0.86)
    y += title.size * 1.12
  }
  g.font = `500 ${text.size}px ${FONT}`
  g.globalAlpha = 0.86
  y += 26
  for (const l of text.lines) {
    g.fillText(l, MARGIN, y + text.size)
    y += text.size * 1.45
  }
  return c
}

export interface Layers {
  back: HTMLCanvasElement
  motion: HTMLCanvasElement
  front: HTMLCanvasElement
}
export async function drawLayers(f: NoticeFields): Promise<Layers> {
  return { back: drawBack(f), motion: drawMotion(f.motion, f.shape), front: await drawFront(f) }
}

/** One frame of the video, for the preview. */
export function drawFrame(g: CanvasRenderingContext2D, l: Layers, f: NoticeFields, t: number) {
  const { x, y } = offset(f.motion, t % f.duration_s, f.duration_s)
  g.drawImage(l.back, 0, 0)
  g.drawImage(l.motion, x, y)
  g.drawImage(l.front, 0, 0)
}

export const toPng = (c: HTMLCanvasElement) =>
  new Promise<Blob>((done, fail) => c.toBlob((b) => (b ? done(b) : fail(new Error('no picture'))), 'image/png'))

/** A logo file as a small data URL (it is stored with the design). Throws when it is not a picture. */
export async function smallLogo(file: File): Promise<string> {
  const url = URL.createObjectURL(file)
  try {
    const i = await image(url)
    if (!i?.width) throw new Error('not a picture')
    const k = Math.min(1, 192 / i.height, 840 / i.width)
    const [c, g] = canvas(Math.max(1, Math.round(i.width * k)), Math.max(1, Math.round(i.height * k)))
    g.drawImage(i, 0, 0, c.width, c.height)
    return c.toDataURL('image/png')
  } finally {
    URL.revokeObjectURL(url)
  }
}
