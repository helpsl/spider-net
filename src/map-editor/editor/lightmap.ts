import { DEFAULT_DIM_OPACITY, lightBright, type Light, type LightCone, type Point } from '../types'
import { TILE_SIZE } from './constants'

// Lighting rendered in software: each light's visibility polygon is rasterised
// into a pixel mask here, and the resulting tint and darkness images are then
// just drawn over the map. Drawing the light shapes as canvas paths instead
// (as outlines, clip regions or triangle fans) comes out wrong on some GPU
// canvas backends — wedges, seams or lost pieces, worse when zoomed — while
// drawing a finished image is reliable everywhere.

// Note: the returned pixel arrays are reused by the next call; copy them out
// (e.g. with putImageData) before computing again.
export interface LightMapPixels {
  width: number
  height: number
  res: number                     // mask pixels per map pixel
  tint: Uint8ClampedArray         // RGBA, straight alpha: coloured glow over the map
  dark: Uint8ClampedArray         // RGBA: ambient darkness with the lit areas cut out
}

// Darkness where no light reaches, and the strongest glow a light tints the map with.
const DARKNESS = 0.92
const TINT_MAX = 0.45
// Roll20-style falloff: full light out to the bright radius, then dim light out to
// the range, with short soft edges (fractions of the range) so the steps don't alias.
const BRIGHT_EDGE = 0.06, RANGE_EDGE = 0.08

// How much darkness the bright and the dim light each remove at t = distance /
// range, as lookup tables (the inner loop is hot). They have separate cones, so
// a pixel gets whichever of the two reaches it more strongly.
const LUT_SIZE = 1024
const smooth = (e0: number, e1: number, x: number) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t) }
function falloff(l: Light) {
  const b = lightBright(l) / l.range, dim = 1 - (l.dimOpacity ?? DEFAULT_DIM_OPACITY)
  const edge = (t: number) => 1 - smooth(1 - RANGE_EDGE, 1, t)
  const inBright = new Float32Array(LUT_SIZE + 1), inDim = new Float32Array(LUT_SIZE + 1)
  for (let i = 0; i <= LUT_SIZE; i++) {
    const t = i / LUT_SIZE
    inDim[i] = dim * edge(t)
    inBright[i] = (1 - smooth(b, b + BRIGHT_EDGE, t)) * edge(t)
  }
  return { inBright, inDim }
}

// Whether a pixel offset (dx, dy) from the light is inside a cone (y down).
function coneTest(cone: LightCone | undefined): (dx: number, dy: number) => boolean {
  if (!cone || cone.angle >= 360) return () => true
  const half = (cone.angle / 2) * Math.PI / 180, facing = cone.facing * Math.PI / 180
  return (dx, dy) => {
    let d = Math.atan2(dx, -dy) - facing
    d = Math.atan2(Math.sin(d), Math.cos(d))
    return Math.abs(d) <= half
  }
}

// Buffers reused between recomputes of the same size.
let buffers: { n: number; tint: Uint8ClampedArray; dark: Uint8ClampedArray; mask: Uint8Array } | null = null

const hex = (c: string) => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) || 0)

// Marks every pixel whose centre lies in triangle (a, b, c), within [x0,x1]×[y0,y1].
// Adjacent triangles may both claim a pixel on their shared edge; the mask is a
// union, so that's harmless and leaves no gaps.
function fillTriangle(mask: Uint8Array, w: number, a: Point, b: Point, c: Point, x0: number, y0: number, x1: number, y1: number) {
  const ys = Math.max(y0, Math.ceil(Math.min(a.y, b.y, c.y) - 0.5))
  const ye = Math.min(y1, Math.floor(Math.max(a.y, b.y, c.y) - 0.5))
  const edges: [Point, Point][] = [[a, b], [b, c], [c, a]]
  for (let py = ys; py <= ye; py++) {
    const yc = py + 0.5
    let xl = Infinity, xr = -Infinity
    for (const [p, q] of edges) {
      if ((p.y <= yc && q.y >= yc) || (q.y <= yc && p.y >= yc)) {
        if (p.y === q.y) { xl = Math.min(xl, p.x, q.x); xr = Math.max(xr, p.x, q.x); continue }
        const x = p.x + (yc - p.y) * (q.x - p.x) / (q.y - p.y)
        if (x < xl) xl = x
        if (x > xr) xr = x
      }
    }
    if (xl > xr) continue
    const xs = Math.max(x0, Math.ceil(xl - 0.5 - 1e-6)), xe = Math.min(x1, Math.floor(xr - 0.5 + 1e-6))
    const row = py * w
    for (let px = xs; px <= xe; px++) mask[row + px] = 1
  }
}

// Map is mapW×mapH map pixels; `polys[i]` is light i's visibility polygon (map
// pixels, star-shaped around the light). Resolution adapts so big maps stay small.
// Only pixels within each light's reach are visited; the rest is a flat fill.
// `daylight` (0-1) is Roll20's daylight mode brightness: it lifts that share of
// the darkness everywhere, walls or not.
export function computeLightMap(lights: Light[], polys: Point[][], ambient: string, mapW: number, mapH: number, maxSide = 3000, daylight = 0): LightMapPixels {
  const res = Math.min(2, maxSide / Math.max(mapW, mapH))
  const w = Math.max(1, Math.ceil(mapW * res)), h = Math.max(1, Math.ceil(mapH * res))
  const n = w * h
  if (buffers?.n !== n) buffers = { n, tint: new Uint8ClampedArray(n * 4), dark: new Uint8ClampedArray(n * 4), mask: new Uint8Array(n) }
  const { tint, dark, mask } = buffers
  const [ar, ag, ab] = hex(ambient)
  const base = Math.round(DARKNESS * (1 - Math.max(0, Math.min(1, daylight))) * 255)
  // RGBA bytes packed little-endian into one word, so the whole map fills in one call.
  new Uint32Array(dark.buffer).fill(((base << 24) | (ab << 16) | (ag << 8) | ar) >>> 0)
  new Uint32Array(tint.buffer).fill(0)

  lights.forEach((l, i) => {
    const poly = polys[i]
    const reach = l.range * TILE_SIZE * res
    const lx = l.x * res, ly = l.y * res
    const x0 = Math.max(0, Math.floor(lx - reach)), x1 = Math.min(w - 1, Math.ceil(lx + reach))
    const y0 = Math.max(0, Math.floor(ly - reach)), y1 = Math.min(h - 1, Math.ceil(ly + reach))
    if (x0 > x1 || y0 > y1 || reach <= 0) return
    const shadowed = l.shadows !== false
    if (shadowed) {
      if (!poly || poly.length < 3) return
      const light = { x: lx, y: ly }
      const pts = poly.map(p => ({ x: p.x * res, y: p.y * res }))
      for (let j = 0; j < pts.length; j++) fillTriangle(mask, w, light, pts[j], pts[(j + 1) % pts.length], x0, y0, x1, y1)
    }
    const [cr, cg, cb] = hex(l.color)
    const inten = l.intensity, invReach = 1 / reach
    const { inBright, inDim } = falloff(l)
    const brightCone = coneTest(l.brightCone), dimCone = coneTest(l.dimCone)
    const cones = !!(l.brightCone || l.dimCone)
    for (let py = y0; py <= y1; py++) {
      const dy = py + 0.5 - ly
      for (let px = x0; px <= x1; px++) {
        const k = py * w + px
        if (shadowed) { if (!mask[k]) continue; mask[k] = 0 }
        const dx = px + 0.5 - lx
        const t = Math.sqrt(dx * dx + dy * dy) * invReach
        if (t >= 1) continue
        const o = k * 4
        const li = (t * LUT_SIZE) | 0
        const bright = !cones || brightCone(dx, dy), dim = !cones || dimCone(dx, dy)
        const strength = Math.max(bright ? inBright[li] : 0, dim ? inDim[li] : 0)
        if (strength <= 0) continue
        // Darkness: each light removes its share of what's left.
        const cut = Math.min(1, strength * inten)
        dark[o + 3] = dark[o + 3] * (1 - cut)
        // Tint: this light's glow composited over earlier ones (straight alpha).
        const a = Math.min(1, strength * TINT_MAX * inten)
        if (a <= 0) continue
        const da = tint[o + 3] / 255, oa = a + da * (1 - a)
        const keep = da * (1 - a)
        tint[o] = (cr * a + tint[o] * keep) / oa
        tint[o + 1] = (cg * a + tint[o + 1] * keep) / oa
        tint[o + 2] = (cb * a + tint[o + 2] * keep) / oa
        tint[o + 3] = oa * 255
      }
    }
  })
  return { width: w, height: h, res, tint, dark }
}
