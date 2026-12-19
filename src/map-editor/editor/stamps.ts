import type { Point } from '../types'
import { TILE_SIZE } from './constants'

// Built-in props, drawn by code as top-down vector art. A stamp is placed by its
// centre, sized in grid squares and rotated in degrees; `seed` varies organic
// shapes (rocks, trees) so copies don't look identical.

export type StampKind =
  | 'barrel' | 'crate' | 'table' | 'roundTable' | 'chair' | 'bed' | 'chest' | 'rug'
  | 'bookshelf' | 'rubble' | 'pillar' | 'tree' | 'bush' | 'campfire' | 'well' | 'stairs'

export interface Stamp {
  id: string
  kind: StampKind
  x: number          // centre, map px
  y: number
  w: number          // grid squares
  h: number
  rotation: number   // degrees, clockwise
  seed: number
}

type Draw = (ctx: CanvasRenderingContext2D, w: number, h: number, rand: () => number) => void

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

const OUTLINE = 'rgba(30,22,14,0.85)'
const WOOD = '#9a6a3c', WOOD_DARK = '#6e4724', WOOD_LIGHT = '#b98552'
const STONE = '#9d9a93', STONE_DARK = '#6f6c66'

// Rounded rectangle from plain lines and curves. (ctx.roundRect is avoided: some
// GPU canvas backends drop triangles from it when drawn at larger scales.)
function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  r = Math.max(0, Math.min(r, w / 2, h / 2))
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r)
  ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r)
  ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y)
  ctx.closePath()
}



// Parallel board lines across a wooden rectangle.
function boards(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, count: number) {
  ctx.strokeStyle = 'rgba(60,38,18,0.55)'; ctx.lineWidth = 1.2
  for (let i = 1; i < count; i++) {
    const yy = y + (h * i) / count
    ctx.beginPath(); ctx.moveTo(x + 2, yy); ctx.lineTo(x + w - 2, yy); ctx.stroke()
  }
}

// Irregular blob (rock, foliage) around the origin.
function blob(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, rand: () => number, points = 9, wobble = 0.25) {
  ctx.beginPath()
  const offs = Array.from({ length: points }, () => 1 - wobble + rand() * wobble * 2)
  for (let i = 0; i <= points; i++) {
    const a = (i / points) * Math.PI * 2, rr = r * offs[i % points]
    const px = cx + Math.cos(a) * rr, py = cy + Math.sin(a) * rr
    if (i === 0) ctx.moveTo(px, py)
    else {
      const pa = ((i - 0.5) / points) * Math.PI * 2, pr = r * (offs[i - 1] + offs[i % points]) / 2 * 1.05
      ctx.quadraticCurveTo(cx + Math.cos(pa) * pr, cy + Math.sin(pa) * pr, px, py)
    }
  }
  ctx.closePath()
}

const DRAW: Record<StampKind, Draw> = {
  barrel(ctx, w, h) {
    const r = Math.min(w, h) / 2 * 0.92
    const g = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r)
    g.addColorStop(0, WOOD_LIGHT); g.addColorStop(1, WOOD_DARK)
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill()
    ctx.lineWidth = r * 0.12; ctx.strokeStyle = '#4b4b4f'; ctx.stroke()
    ctx.beginPath(); ctx.arc(0, 0, r * 0.68, 0, Math.PI * 2); ctx.lineWidth = r * 0.07; ctx.stroke()
    ctx.strokeStyle = 'rgba(60,38,18,0.5)'; ctx.lineWidth = 1
    for (const k of [-0.35, 0, 0.35]) { ctx.beginPath(); ctx.moveTo(-r * 0.6, k * r); ctx.lineTo(r * 0.6, k * r); ctx.stroke() }
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.lineWidth = 1.5; ctx.strokeStyle = OUTLINE; ctx.stroke()
  },
  crate(ctx, w, h) {
    const x = -w / 2 + 2, y = -h / 2 + 2, cw = w - 4, ch = h - 4
    ctx.fillStyle = WOOD; ctx.fillRect(x, y, cw, ch)
    boards(ctx, x, y, cw, ch, 4)
    const f = Math.min(cw, ch) * 0.14
    ctx.strokeStyle = WOOD_DARK; ctx.lineWidth = f
    ctx.strokeRect(x + f / 2, y + f / 2, cw - f, ch - f)
    ctx.beginPath(); ctx.moveTo(x + f, y + f); ctx.lineTo(x + cw - f, y + ch - f); ctx.stroke()
    ctx.lineWidth = 1.5; ctx.strokeStyle = OUTLINE; ctx.strokeRect(x, y, cw, ch)
  },
  table(ctx, w, h) {
    const x = -w / 2 + 3, y = -h / 2 + 3, tw = w - 6, th = h - 6
    roundRect(ctx, x, y, tw, th, 4); ctx.fillStyle = WOOD_LIGHT; ctx.fill()
    boards(ctx, x, y, tw, th, Math.max(2, Math.round(th / 12)))
    roundRect(ctx, x, y, tw, th, 4); ctx.lineWidth = 3; ctx.strokeStyle = WOOD_DARK; ctx.stroke()
    ctx.lineWidth = 1; ctx.strokeStyle = OUTLINE; ctx.stroke()
  },
  roundTable(ctx, w, h) {
    const r = Math.min(w, h) / 2 - 3
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fillStyle = WOOD_LIGHT; ctx.fill()
    ctx.strokeStyle = 'rgba(60,38,18,0.35)'; ctx.lineWidth = 1
    for (let k = 0.25; k < 1; k += 0.25) { ctx.beginPath(); ctx.arc(0, 0, r * k, 0, Math.PI * 2); ctx.stroke() }
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.lineWidth = 3; ctx.strokeStyle = WOOD_DARK; ctx.stroke()
    ctx.lineWidth = 1; ctx.strokeStyle = OUTLINE; ctx.stroke()
  },
  chair(ctx, w, h) {
    const s = Math.min(w, h) * 0.7
    roundRect(ctx, -s / 2, -s / 2 + s * 0.12, s, s * 0.8, 3); ctx.fillStyle = WOOD; ctx.fill(); ctx.lineWidth = 1.2; ctx.strokeStyle = OUTLINE; ctx.stroke()
    roundRect(ctx, -s / 2, -s / 2, s, s * 0.2, 2); ctx.fillStyle = WOOD_DARK; ctx.fill(); ctx.stroke()
  },
  bed(ctx, w, h) {
    const x = -w / 2 + 3, y = -h / 2 + 3, bw = w - 6, bh = h - 6
    roundRect(ctx, x, y, bw, bh, 4); ctx.fillStyle = WOOD_DARK; ctx.fill()
    roundRect(ctx, x + 4, y + 4, bw - 8, bh - 8, 3); ctx.fillStyle = '#e9e2d0'; ctx.fill()
    const pillowH = Math.min(bh * 0.18, 22)
    roundRect(ctx, x + 8, y + 7, bw - 16, pillowH, 6); ctx.fillStyle = '#fbf8f0'; ctx.fill(); ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.stroke()
    const top = y + 10 + pillowH
    roundRect(ctx, x + 4, top, bw - 8, y + bh - 4 - top, 3); ctx.fillStyle = '#7b3b3b'; ctx.fill()
    ctx.fillStyle = '#9b5050'; ctx.fillRect(x + 4, top, bw - 8, 7)
    roundRect(ctx, x, y, bw, bh, 4); ctx.lineWidth = 1.5; ctx.strokeStyle = OUTLINE; ctx.stroke()
  },
  chest(ctx, w, h) {
    const x = -w / 2 + 3, y = -h / 2 + 5, cw = w - 6, ch = h - 10
    roundRect(ctx, x, y, cw, ch, 3); ctx.fillStyle = WOOD; ctx.fill()
    boards(ctx, x, y, cw, ch, 3)
    ctx.fillStyle = '#56565c'
    ctx.fillRect(x + cw * 0.18, y, cw * 0.08, ch); ctx.fillRect(x + cw * 0.74, y, cw * 0.08, ch)
    ctx.fillStyle = '#d4a93a'; ctx.fillRect(-cw * 0.07, y + ch - ch * 0.35, cw * 0.14, ch * 0.3)
    roundRect(ctx, x, y, cw, ch, 3); ctx.lineWidth = 1.5; ctx.strokeStyle = OUTLINE; ctx.stroke()
  },
  rug(ctx, w, h) {
    const x = -w / 2 + 4, y = -h / 2 + 4, rw = w - 8, rh = h - 8
    ctx.fillStyle = '#8c2f2f'; ctx.fillRect(x, y, rw, rh)
    ctx.strokeStyle = '#d9b45c'; ctx.lineWidth = 3; ctx.strokeRect(x + 5, y + 5, rw - 10, rh - 10)
    ctx.strokeStyle = '#243f73'; ctx.lineWidth = 2; ctx.strokeRect(x + 11, y + 11, rw - 22, rh - 22)
    ctx.fillStyle = '#d9b45c'
    ctx.beginPath(); ctx.moveTo(0, -rh * 0.22); ctx.lineTo(rw * 0.18, 0); ctx.lineTo(0, rh * 0.22); ctx.lineTo(-rw * 0.18, 0); ctx.closePath(); ctx.fill()
    ctx.strokeStyle = '#e8dcc0'; ctx.lineWidth = 1
    for (let fx = x + 3; fx < x + rw; fx += 4) {
      ctx.beginPath(); ctx.moveTo(fx, y); ctx.lineTo(fx, y - 3); ctx.moveTo(fx, y + rh); ctx.lineTo(fx, y + rh + 3); ctx.stroke()
    }
  },
  bookshelf(ctx, w, h, rand) {
    const x = -w / 2 + 2, y = -h / 2 + 2, bw = w - 4, bh = h - 4
    ctx.fillStyle = WOOD_DARK; ctx.fillRect(x, y, bw, bh)
    const colours = ['#7a2e2e', '#2e4f7a', '#3d6b3a', '#7a6a2e', '#5b3a6b', '#8a5a2a']
    let bx = x + 3
    while (bx < x + bw - 4) {
      const bwid = 3 + rand() * 5
      ctx.fillStyle = colours[Math.floor(rand() * colours.length)]
      const inset = rand() * bh * 0.2
      ctx.fillRect(bx, y + 3 + inset, Math.min(bwid, x + bw - 3 - bx), bh - 6 - inset)
      bx += bwid + 0.8
    }
    ctx.lineWidth = 1.5; ctx.strokeStyle = OUTLINE; ctx.strokeRect(x, y, bw, bh)
  },
  rubble(ctx, w, h, rand) {
    const n = 7 + Math.floor(rand() * 5)
    for (let i = 0; i < n; i++) {
      const r = Math.min(w, h) * (0.07 + rand() * 0.12)
      const cx = (rand() - 0.5) * (w - r * 2.2), cy = (rand() - 0.5) * (h - r * 2.2)
      blob(ctx, cx, cy, r, rand, 6, 0.35)
      ctx.fillStyle = rand() < 0.5 ? STONE : STONE_DARK; ctx.fill()
      ctx.lineWidth = 1.2; ctx.strokeStyle = OUTLINE; ctx.stroke()
    }
  },
  pillar(ctx, w, h) {
    const r = Math.min(w, h) / 2 * 0.9
    const g = ctx.createRadialGradient(-r * 0.35, -r * 0.35, r * 0.1, 0, 0, r)
    g.addColorStop(0, '#d8d4cb'); g.addColorStop(1, STONE_DARK)
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill()
    ctx.beginPath(); ctx.arc(0, 0, r * 0.78, 0, Math.PI * 2); ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.stroke()
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.lineWidth = 1.5; ctx.strokeStyle = OUTLINE; ctx.stroke()
  },
  tree(ctx, w, h, rand) {
    const r = Math.min(w, h) / 2 * 0.95
    ctx.beginPath(); ctx.arc(0, 0, r * 0.2, 0, Math.PI * 2); ctx.fillStyle = '#5a3a1e'; ctx.fill()
    const clusters = 6 + Math.floor(rand() * 3)
    for (let i = 0; i < clusters; i++) {
      const a = (i / clusters) * Math.PI * 2 + rand() * 0.5, d = r * (0.35 + rand() * 0.2)
      blob(ctx, Math.cos(a) * d, Math.sin(a) * d, r * (0.42 + rand() * 0.12), rand, 8, 0.18)
      ctx.fillStyle = i % 2 ? '#3f7a34' : '#4c8c3c'; ctx.fill()
      ctx.lineWidth = 1.2; ctx.strokeStyle = 'rgba(20,50,18,0.8)'; ctx.stroke()
    }
    blob(ctx, 0, 0, r * 0.45, rand, 8, 0.2); ctx.fillStyle = '#5aa047'; ctx.fill()
  },
  bush(ctx, w, h, rand) {
    const r = Math.min(w, h) / 2 * 0.85
    for (let i = 0; i < 4; i++) {
      const a = rand() * Math.PI * 2, d = r * 0.3 * rand()
      blob(ctx, Math.cos(a) * d, Math.sin(a) * d, r * (0.55 + rand() * 0.2), rand, 7, 0.22)
      ctx.fillStyle = i % 2 ? '#467f38' : '#56954a'; ctx.fill()
      ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(20,50,18,0.8)'; ctx.stroke()
    }
  },
  campfire(ctx, w, h, rand) {
    const r = Math.min(w, h) / 2 * 0.85
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2
      blob(ctx, Math.cos(a) * r * 0.78, Math.sin(a) * r * 0.78, r * 0.18, rand, 6, 0.3)
      ctx.fillStyle = STONE; ctx.fill(); ctx.lineWidth = 1; ctx.strokeStyle = OUTLINE; ctx.stroke()
    }
    ctx.strokeStyle = '#4a2f18'; ctx.lineWidth = r * 0.12; ctx.lineCap = 'round'
    for (const a of [0.4, 1.9, 3.5]) { ctx.beginPath(); ctx.moveTo(Math.cos(a) * r * 0.5, Math.sin(a) * r * 0.5); ctx.lineTo(-Math.cos(a) * r * 0.2, -Math.sin(a) * r * 0.2); ctx.stroke() }
    const g = ctx.createRadialGradient(0, 0, 1, 0, 0, r * 0.5)
    g.addColorStop(0, '#fff3b0'); g.addColorStop(0.4, '#ffb429'); g.addColorStop(1, 'rgba(230,70,20,0)')
    blob(ctx, 0, 0, r * 0.45, rand, 7, 0.35); ctx.fillStyle = g; ctx.fill()
  },
  well(ctx, w, h) {
    const r = Math.min(w, h) / 2 * 0.9
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fillStyle = STONE; ctx.fill()
    ctx.strokeStyle = 'rgba(0,0,0,0.3)'; ctx.lineWidth = 1
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; ctx.beginPath(); ctx.moveTo(Math.cos(a) * r * 0.62, Math.sin(a) * r * 0.62); ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); ctx.stroke() }
    const g = ctx.createRadialGradient(0, 0, 1, 0, 0, r * 0.62)
    g.addColorStop(0, '#0d2233'); g.addColorStop(1, '#2d5c7a')
    ctx.beginPath(); ctx.arc(0, 0, r * 0.62, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill()
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.lineWidth = 1.5; ctx.strokeStyle = OUTLINE; ctx.stroke()
  },
  stairs(ctx, w, h) {
    const x = -w / 2 + 2, y = -h / 2 + 2, sw = w - 4, sh = h - 4
    const steps = Math.max(3, Math.round(sh / 10))
    for (let i = 0; i < steps; i++) {
      const t = i / steps
      ctx.fillStyle = `rgb(${150 - t * 70},${146 - t * 70},${138 - t * 70})`
      ctx.fillRect(x, y + (sh * i) / steps, sw, sh / steps)
      ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 1
      ctx.beginPath(); ctx.moveTo(x, y + (sh * i) / steps); ctx.lineTo(x + sw, y + (sh * i) / steps); ctx.stroke()
    }
    ctx.lineWidth = 1.5; ctx.strokeStyle = OUTLINE; ctx.strokeRect(x, y, sw, sh)
  },
}

export const STAMP_KINDS: { kind: StampKind; label: string; w: number; h: number }[] = [
  { kind: 'barrel', label: 'Barrel', w: 1, h: 1 },
  { kind: 'crate', label: 'Crate', w: 1, h: 1 },
  { kind: 'chest', label: 'Chest', w: 1, h: 1 },
  { kind: 'table', label: 'Table', w: 2, h: 1 },
  { kind: 'roundTable', label: 'Round table', w: 2, h: 2 },
  { kind: 'chair', label: 'Chair', w: 1, h: 1 },
  { kind: 'bed', label: 'Bed', w: 1, h: 2 },
  { kind: 'bookshelf', label: 'Bookshelf', w: 2, h: 1 },
  { kind: 'rug', label: 'Rug', w: 3, h: 2 },
  { kind: 'pillar', label: 'Pillar', w: 1, h: 1 },
  { kind: 'rubble', label: 'Rubble', w: 2, h: 2 },
  { kind: 'stairs', label: 'Stairs', w: 2, h: 3 },
  { kind: 'well', label: 'Well', w: 2, h: 2 },
  { kind: 'campfire', label: 'Campfire', w: 1, h: 1 },
  { kind: 'tree', label: 'Tree', w: 3, h: 3 },
  { kind: 'bush', label: 'Bush', w: 1, h: 1 },
]

// Stamps are rendered once per size/zoom into a cached bitmap, then drawn with a
// single drop shadow (shadowing each detail separately would look muddy).
const sprites = new Map<string, HTMLCanvasElement>()
const SPRITE_PAD = 2

function sprite(s: Stamp, scale: number): { canvas: HTMLCanvasElement; q: number } {
  const q = Math.max(0.25, Math.round(scale * 4) / 4)
  const key = `${s.kind}|${s.w}|${s.h}|${s.seed}|${q}`
  let c = sprites.get(key)
  if (c) { sprites.delete(key); sprites.set(key, c) }   // most recently used last
  else {
    const w = s.w * TILE_SIZE, h = s.h * TILE_SIZE
    c = document.createElement('canvas')
    c.width = Math.ceil((w + SPRITE_PAD * 2) * q); c.height = Math.ceil((h + SPRITE_PAD * 2) * q)
    const ctx = c.getContext('2d')!
    ctx.scale(q, q)
    ctx.translate(w / 2 + SPRITE_PAD, h / 2 + SPRITE_PAD)
    DRAW[s.kind](ctx, w, h, rng(s.seed))
    sprites.set(key, c)
    if (sprites.size > 300) sprites.delete(sprites.keys().next().value!)
  }
  return { canvas: c, q }
}

// Draws a stamp; ctx is in map coordinates and `scale` is output pixels per map pixel.
export function drawStamp(ctx: CanvasRenderingContext2D, s: Stamp, scale = 1) {
  const { canvas, q } = sprite(s, scale)
  const w = s.w * TILE_SIZE, h = s.h * TILE_SIZE
  ctx.save()
  ctx.translate(s.x, s.y)
  ctx.rotate((s.rotation * Math.PI) / 180)
  // Shadow settings are in output pixels, independent of the transform.
  ctx.shadowColor = 'rgba(0,0,0,0.4)'
  ctx.shadowBlur = 6 * scale
  ctx.shadowOffsetX = 2 * scale
  ctx.shadowOffsetY = 2 * scale
  ctx.drawImage(canvas, -w / 2 - SPRITE_PAD, -h / 2 - SPRITE_PAD, canvas.width / q, canvas.height / q)
  ctx.restore()
}

// Is p inside the stamp's (rotated) footprint?
export function stampContains(s: Stamp, p: Point): boolean {
  const a = (-s.rotation * Math.PI) / 180
  const dx = p.x - s.x, dy = p.y - s.y
  const lx = dx * Math.cos(a) - dy * Math.sin(a), ly = dx * Math.sin(a) + dy * Math.cos(a)
  return Math.abs(lx) <= (s.w * TILE_SIZE) / 2 && Math.abs(ly) <= (s.h * TILE_SIZE) / 2
}

// Corners of the footprint, for selection outlines.
export function stampCorners(s: Stamp): Point[] {
  const a = (s.rotation * Math.PI) / 180, c = Math.cos(a), sn = Math.sin(a)
  const hw = (s.w * TILE_SIZE) / 2, hh = (s.h * TILE_SIZE) / 2
  return [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].map(([x, y]) => ({ x: s.x + x * c - y * sn, y: s.y + x * sn + y * c }))
}

// Preview image for the palette.
const thumbs = new Map<StampKind, string>()
export function stampThumb(kind: StampKind): string {
  let url = thumbs.get(kind)
  if (!url) {
    const def = STAMP_KINDS.find(k => k.kind === kind)!
    const c = document.createElement('canvas')
    c.width = 48; c.height = 48
    const ctx = c.getContext('2d')!
    const k = 40 / (Math.max(def.w, def.h) * TILE_SIZE)
    ctx.translate(24, 24); ctx.scale(k, k)
    DRAW[kind](ctx, def.w * TILE_SIZE, def.h * TILE_SIZE, rng(7))
    url = c.toDataURL()
    thumbs.set(kind, url)
  }
  return url
}
