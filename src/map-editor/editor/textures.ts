// Built-in floor textures, drawn by code. Each is a seamless square tile made
// from a fixed seed, so it looks identical every session and in exports, and is
// used as a canvas pattern anchored at the map origin (strokes line up).

export type TextureId = 'flagstones' | 'cobbles' | 'planks' | 'tiles' | 'grass' | 'dirt' | 'sand' | 'water'

const SIZE = 200   // 4 grid squares; tiles at grid-aligned multiples

// Deterministic PRNG (mulberry32).
function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// Periodic value noise in [0,1]: wraps every SIZE pixels, so tiles are seamless.
function noiseField(seed: number, cells: number) {
  const r = rng(seed)
  const v = Array.from({ length: cells * cells }, () => r())
  const at = (i: number, j: number) => v[((j % cells + cells) % cells) * cells + ((i % cells + cells) % cells)]
  const s = (t: number) => t * t * (3 - 2 * t)
  return (x: number, y: number) => {
    const fx = (x / SIZE) * cells, fy = (y / SIZE) * cells
    const i = Math.floor(fx), j = Math.floor(fy)
    const tx = s(fx - i), ty = s(fy - j)
    const a = at(i, j) + (at(i + 1, j) - at(i, j)) * tx
    const b = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * tx
    return a + (b - a) * ty
  }
}

// Fractal noise: several octaves of periodic value noise.
function fbm(seed: number, base: number, octaves = 4) {
  const layers = Array.from({ length: octaves }, (_, o) => noiseField(seed + o * 101, base << o))
  return (x: number, y: number) => {
    let sum = 0, amp = 0.5, norm = 0
    for (const n of layers) { sum += n(x, y) * amp; norm += amp; amp *= 0.5 }
    return sum / norm
  }
}

type RGB = [number, number, number]

// Per-pixel fill: colour(x, y) → RGB.
function paintPixels(ctx: CanvasRenderingContext2D, colour: (x: number, y: number) => RGB) {
  const img = ctx.createImageData(SIZE, SIZE)
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const [r, g, b] = colour(x, y)
      const i = (y * SIZE + x) * 4
      img.data[i] = r; img.data[i + 1] = g; img.data[i + 2] = b; img.data[i + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
}

const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
const shade = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k]
const css = (c: RGB, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`

// Runs `draw` at every offset needed for a shape near an edge to wrap around.
function wrapped(x: number, y: number, reach: number, draw: (x: number, y: number) => void) {
  for (const dx of [-SIZE, 0, SIZE]) {
    if (x + dx + reach < 0 || x + dx - reach > SIZE) continue
    for (const dy of [-SIZE, 0, SIZE]) {
      if (y + dy + reach < 0 || y + dy - reach > SIZE) continue
      draw(x + dx, y + dy)
    }
  }
}

// Rows of slabs with staggered joints, dark grout and a slight bevel.
function drawFlagstones(ctx: CanvasRenderingContext2D) {
  const r = rng(11), n = fbm(12, 4)
  const base: RGB = [150, 148, 142]
  paintPixels(ctx, (x, y) => shade(base, 0.85 + n(x, y) * 0.3))
  const rowHeights = [50, 50, 50, 50]
  let y = 0
  for (const h of rowHeights) {
    const widths = r() < 0.5 ? [75, 50, 75] : [50, 100, 50]
    let x = r() * SIZE
    for (const w of widths) {
      const tone = 0.82 + r() * 0.3
      wrapped(x + w / 2, y + h / 2, Math.max(w, h), (cx, cy) => {
        ctx.fillStyle = css(shade(base, tone), 0.55)
        ctx.fillRect(cx - w / 2 + 2, cy - h / 2 + 2, w - 4, h - 4)
        ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.lineWidth = 2
        ctx.beginPath(); ctx.moveTo(cx - w / 2 + 3, cy + h / 2 - 3); ctx.lineTo(cx - w / 2 + 3, cy - h / 2 + 3); ctx.lineTo(cx + w / 2 - 3, cy - h / 2 + 3); ctx.stroke()
        ctx.strokeStyle = 'rgba(40,38,35,0.75)'; ctx.lineWidth = 3
        ctx.strokeRect(cx - w / 2, cy - h / 2, w, h)
      })
      x += w
    }
    y += h
  }
}

// Rounded stones on a jittered grid, with mortar between.
function drawCobbles(ctx: CanvasRenderingContext2D) {
  const r = rng(21), n = fbm(22, 8)
  paintPixels(ctx, (x, y) => shade([70, 66, 60], 0.8 + n(x, y) * 0.4))
  const cells = 8, cell = SIZE / cells
  for (let j = 0; j < cells; j++) {
    for (let i = 0; i < cells; i++) {
      const cx = (i + 0.5 + (r() - 0.5) * 0.35) * cell, cy = (j + 0.5 + (r() - 0.5) * 0.35) * cell
      const rx = cell * (0.4 + r() * 0.08), ry = cell * (0.38 + r() * 0.08), rot = r() * Math.PI
      const tone: RGB = mix([128, 124, 116], [165, 158, 145], r())
      wrapped(cx, cy, cell, (x, y) => {
        ctx.save(); ctx.translate(x, y); ctx.rotate(rot)
        ctx.beginPath(); ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2)
        const g = ctx.createRadialGradient(-rx * 0.35, -ry * 0.35, 1, 0, 0, Math.max(rx, ry))
        g.addColorStop(0, css(shade(tone, 1.15))); g.addColorStop(1, css(shade(tone, 0.75)))
        ctx.fillStyle = g; ctx.fill()
        ctx.strokeStyle = 'rgba(30,28,25,0.6)'; ctx.lineWidth = 1.5; ctx.stroke()
        ctx.restore()
      })
    }
  }
}

// Horizontal boards of random lengths, grain, gaps and nails.
function drawPlanks(ctx: CanvasRenderingContext2D) {
  const r = rng(31)
  const grain = fbm(32, 2, 3)
  const rowH = 25, rows = SIZE / rowH
  const tones = Array.from({ length: rows * 4 }, () => 0.8 + r() * 0.3)
  const seams: number[][] = []
  for (let j = 0; j < rows; j++) {
    const start = r() * SIZE, count = 2 + Math.floor(r() * 2)
    seams.push(Array.from({ length: count }, (_, k) => (start + (k * SIZE) / count + (r() - 0.5) * 20 + SIZE) % SIZE).sort((a, b) => a - b))
  }
  const base: RGB = [168, 124, 78]
  paintPixels(ctx, (x, y) => {
    const j = Math.floor(y / rowH)
    const s = seams[j]
    let k = s.findIndex(v => x < v)
    if (k < 0) k = 0
    const tone = tones[j * 4 + k]
    // Grain: stretched noise along the board.
    const g = grain(x * 0.25 + j * 37, y * 3)
    const lines = 0.5 + 0.5 * Math.sin((y % rowH) * 0.9 + g * 12)
    return shade(base, tone * (0.88 + lines * 0.12 + (g - 0.5) * 0.15))
  })
  ctx.fillStyle = 'rgba(45,28,14,0.8)'
  for (let j = 0; j < rows; j++) {
    ctx.fillRect(0, j * rowH, SIZE, 2)
    for (const x of seams[j]) {
      ctx.fillRect(x - 1, j * rowH, 2, rowH)
      ctx.fillStyle = 'rgba(40,40,40,0.7)'
      ctx.beginPath(); ctx.arc(x + 5, j * rowH + 6, 1.4, 0, Math.PI * 2); ctx.arc(x + 5, j * rowH + rowH - 5, 1.4, 0, Math.PI * 2); ctx.fill()
      ctx.fillStyle = 'rgba(45,28,14,0.8)'
    }
  }
}

// Square tiles one grid square each, with grout lines on the grid.
function drawTiles(ctx: CanvasRenderingContext2D) {
  const r = rng(41), n = fbm(42, 8, 3)
  const base: RGB = [196, 186, 168]
  const tone = Array.from({ length: 16 }, () => 0.9 + r() * 0.14)
  paintPixels(ctx, (x, y) => shade(base, tone[Math.floor(y / 50) * 4 + Math.floor(x / 50)] * (0.95 + n(x, y) * 0.1)))
  ctx.fillStyle = 'rgba(90,82,70,0.85)'
  for (let k = 0; k < 4; k++) { ctx.fillRect(k * 50 - 1.5, 0, 3, SIZE); ctx.fillRect(0, k * 50 - 1.5, SIZE, 3) }
  ctx.fillRect(SIZE - 1.5, 0, 1.5, SIZE); ctx.fillRect(0, SIZE - 1.5, SIZE, 1.5)
}

// Mottled green with many short blades.
function drawGrass(ctx: CanvasRenderingContext2D) {
  const r = rng(51), n = fbm(52, 4)
  paintPixels(ctx, (x, y) => mix([72, 112, 48], [118, 156, 70], n(x, y)))
  ctx.lineCap = 'round'
  for (let i = 0; i < 1400; i++) {
    const x = r() * SIZE, y = r() * SIZE, len = 3 + r() * 5, a = -Math.PI / 2 + (r() - 0.5) * 1.2
    const c: RGB = mix([55, 95, 35], [150, 190, 90], r())
    wrapped(x, y, 10, (px, py) => {
      ctx.strokeStyle = css(c, 0.8); ctx.lineWidth = 1 + r() * 0.8
      ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + Math.cos(a) * len, py + Math.sin(a) * len); ctx.stroke()
    })
  }
}

// Brown earth with pebbles.
function drawDirt(ctx: CanvasRenderingContext2D) {
  const r = rng(61), n = fbm(62, 4), fine = fbm(63, 32, 2)
  paintPixels(ctx, (x, y) => shade(mix([118, 86, 58], [150, 114, 80], n(x, y)), 0.9 + fine(x, y) * 0.2))
  for (let i = 0; i < 90; i++) {
    const x = r() * SIZE, y = r() * SIZE, s = 1.5 + r() * 3
    const c: RGB = r() < 0.5 ? [90, 72, 55] : [170, 150, 125]
    wrapped(x, y, 6, (px, py) => {
      ctx.fillStyle = css(c, 0.8)
      ctx.beginPath(); ctx.ellipse(px, py, s, s * (0.6 + r() * 0.4), r() * Math.PI, 0, Math.PI * 2); ctx.fill()
    })
  }
}

// Warm sand with faint ripples and speckle.
function drawSand(ctx: CanvasRenderingContext2D) {
  const n = fbm(71, 4), fine = fbm(72, 64, 2), warp = fbm(73, 2, 2)
  paintPixels(ctx, (x, y) => {
    const ripple = 0.5 + 0.5 * Math.sin(((y + warp(x, y) * 60) / SIZE) * Math.PI * 2 * 10)
    return shade(mix([214, 188, 140], [232, 210, 165], n(x, y)), 0.93 + ripple * 0.05 + (fine(x, y) - 0.5) * 0.1)
  })
}

// Deep blue with bright caustic ridges.
function drawWater(ctx: CanvasRenderingContext2D) {
  const n = fbm(81, 4), c1 = fbm(82, 6, 3), c2 = fbm(83, 6, 3)
  paintPixels(ctx, (x, y) => {
    const ridge = Math.max(0, 1 - Math.abs(c1(x, y) - c2(x, y)) * 9)
    return mix(mix([38, 88, 140], [62, 124, 176], n(x, y)), [190, 225, 245], ridge * ridge * 0.55)
  })
}

export const TEXTURES: { id: TextureId; label: string; draw(ctx: CanvasRenderingContext2D): void }[] = [
  { id: 'flagstones', label: 'Flagstones', draw: drawFlagstones },
  { id: 'cobbles', label: 'Cobblestones', draw: drawCobbles },
  { id: 'planks', label: 'Wood planks', draw: drawPlanks },
  { id: 'tiles', label: 'Tiles', draw: drawTiles },
  { id: 'grass', label: 'Grass', draw: drawGrass },
  { id: 'dirt', label: 'Dirt', draw: drawDirt },
  { id: 'sand', label: 'Sand', draw: drawSand },
  { id: 'water', label: 'Water', draw: drawWater },
]

const tiles = new Map<TextureId, HTMLCanvasElement>()

export function textureTile(id: TextureId): HTMLCanvasElement {
  let c = tiles.get(id)
  if (!c) {
    c = document.createElement('canvas')
    c.width = SIZE; c.height = SIZE
    TEXTURES.find(t => t.id === id)!.draw(c.getContext('2d')!)
    tiles.set(id, c)
  }
  return c
}

// Repeating pattern of the texture, in the coordinates of `ctx` (map pixels on
// layer canvases, so separate strokes line up seamlessly).
export function texturePattern(ctx: CanvasRenderingContext2D, id: TextureId): CanvasPattern {
  return ctx.createPattern(textureTile(id), 'repeat')!
}

// Small preview image for buttons.
const thumbs = new Map<TextureId, string>()
export function textureThumb(id: TextureId): string {
  let url = thumbs.get(id)
  if (!url) {
    const c = document.createElement('canvas')
    c.width = 48; c.height = 48
    c.getContext('2d')!.drawImage(textureTile(id), 0, 0, 100, 100, 0, 0, 48, 48)
    url = c.toDataURL()
    thumbs.set(id, url)
  }
  return url
}
