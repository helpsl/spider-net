import { getPortalPoints } from '../lighting'
import type { Point, VectorPortal, Wall } from '../types'
import { traceWallPath } from './geometry'
import { texturePattern, textureTile, type TextureId } from './textures'

// Paint is a flat colour or, when `texture` is set, a built-in texture.
export interface Brush { radius: number; opacity: number; falloff: number; color: string; texture?: TextureId | null }

// What to fill/stroke with on `ctx` (whose coordinates are map pixels).
export const paintSource = (ctx: CanvasRenderingContext2D, brush: Pick<Brush, 'color' | 'texture'>): string | CanvasPattern =>
  brush.texture ? texturePattern(ctx, brush.texture) : brush.color

// Scratch canvas for soft texture dabs.
let dabCanvas: HTMLCanvasElement | null = null

// A soft round stamp of texture: the texture seen through a feathered circle.
function drawSoftTextureDab(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, texture: TextureId, opacity: number, falloff: number) {
  const ox = Math.floor(x - r) - 1, oy = Math.floor(y - r) - 1
  const size = Math.ceil(r * 2) + 3
  dabCanvas ??= document.createElement('canvas')
  if (dabCanvas.width < size || dabCanvas.height < size) { dabCanvas.width = size; dabCanvas.height = size }
  const s = dabCanvas.getContext('2d')!
  s.globalCompositeOperation = 'source-over'
  s.clearRect(0, 0, size, size)
  const grad = s.createRadialGradient(x - ox, y - oy, r * Math.max(0, 1 - falloff), x - ox, y - oy, r)
  grad.addColorStop(0, 'rgba(0,0,0,1)')
  grad.addColorStop(1, 'rgba(0,0,0,0)')
  s.fillStyle = grad
  s.beginPath(); s.arc(x - ox, y - oy, r, 0, Math.PI * 2); s.fill()
  s.globalCompositeOperation = 'source-in'
  const pattern = s.createPattern(textureTile(texture), 'repeat')!
  pattern.setTransform(new DOMMatrix().translate(-ox, -oy))   // keep the texture in map coordinates
  s.fillStyle = pattern
  s.fillRect(0, 0, size, size)
  ctx.save()
  ctx.globalAlpha = opacity
  ctx.drawImage(dabCanvas, 0, 0, size, size, ox, oy, size, size)
  ctx.restore()
}

const hexToRgba = (hex: string, alpha: number) => {
  const r = parseInt(hex.slice(1, 3), 16) || 0
  const g = parseInt(hex.slice(3, 5), 16) || 0
  const b = parseInt(hex.slice(5, 7), 16) || 0
  return `rgba(${r},${g},${b},${alpha})`
}

// One soft round stamp; falloff is the fraction of the radius that fades out.
function drawSoftDab(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, hexColor: string, opacity: number, falloff: number, isErase = false) {
  ctx.save()
  ctx.globalCompositeOperation = isErase ? 'destination-out' : 'source-over'
  ctx.globalAlpha = opacity
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  if (falloff > 0) {
    const grad = ctx.createRadialGradient(x, y, r * Math.max(0, 1 - falloff), x, y, r)
    grad.addColorStop(0, hexColor)
    grad.addColorStop(1, hexToRgba(hexColor, 0))
    ctx.fillStyle = grad
  } else {
    ctx.fillStyle = hexColor
  }
  ctx.fill()
  ctx.restore()
}

// Paints (or erases) a stamp at `to`, or a stroke from `from` to `to`. Soft
// brushes are drawn as overlapping dabs; hard ones as a single round stroke.
export function paintStroke(ctx: CanvasRenderingContext2D, from: Point | null, to: Point, brush: Brush, isErase: boolean) {
  const { radius: r, opacity, falloff } = brush
  const texture = isErase ? null : brush.texture ?? null
  const color: string | CanvasPattern = isErase ? '#000000' : texture ? texturePattern(ctx, texture) : brush.color
  const dab = (x: number, y: number) => texture
    ? drawSoftTextureDab(ctx, x, y, r, texture, opacity, falloff)
    : drawSoftDab(ctx, x, y, r, color as string, opacity, falloff, isErase)
  if (from) {
    if (falloff > 0) {
      const dx = to.x - from.x, dy = to.y - from.y
      const steps = Math.max(1, Math.floor(Math.sqrt(dx * dx + dy * dy) / (r * 0.25)))
      for (let i = 0; i <= steps; i++) dab(from.x + dx * (i / steps), from.y + dy * (i / steps))
    } else {
      ctx.save()
      ctx.globalAlpha = opacity
      ctx.globalCompositeOperation = isErase ? 'destination-out' : 'source-over'
      ctx.strokeStyle = color
      ctx.lineWidth = r * 2
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      ctx.beginPath()
      ctx.moveTo(from.x, from.y)
      ctx.lineTo(to.x, to.y)
      ctx.stroke()
      ctx.restore()
    }
  } else if (falloff > 0) {
    dab(to.x, to.y)
  } else {
    ctx.save()
    ctx.globalAlpha = opacity
    ctx.globalCompositeOperation = isErase ? 'destination-out' : 'source-over'
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(to.x, to.y, r, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }
}

// Pixels within 32 per channel count as the same colour, so fills flow across
// antialiased edges and slight shading.
function colorMatch(c1: number, c2: number) {
  if (c1 === c2) return true
  const r1 = c1 & 0xff, g1 = (c1 >> 8) & 0xff, b1 = (c1 >> 16) & 0xff
  const r2 = c2 & 0xff, g2 = (c2 >> 8) & 0xff, b2 = (c2 >> 16) & 0xff
  return Math.abs(r1 - r2) <= 32 && Math.abs(g1 - g2) <= 32 && Math.abs(b1 - b2) <= 32
}

// Bucket fill on `layer`, bounded by walls and, with `matchColour`, by colour
// changes. Doors and windows count as closed, so a fill never leaks through a
// doorway. Fills with the brush's texture if it has one, else its colour.
export function floodFill(layer: HTMLCanvasElement, walls: Wall[], portals: VectorPortal[], start: Point, brush: Pick<Brush, 'color' | 'texture'>, matchColour = true) {
  const fillColorHex = brush.color
  const texture = brush.texture ?? null
  const width = layer.width, height = layer.height

  // Barrier mask: walls, with portal openings replaced by a straight line across.
  const collision = document.createElement('canvas')
  collision.width = width; collision.height = height
  const col = collision.getContext('2d', { willReadFrequently: true })!
  col.globalCompositeOperation = 'source-over'
  for (const wall of walls) {
    col.beginPath()
    traceWallPath(col, wall)
    col.strokeStyle = '#000'
    col.lineWidth = 2
    col.lineCap = 'round'
    col.lineJoin = 'round'
    col.stroke()
  }
  col.globalCompositeOperation = 'destination-out'
  for (const p of portals) {
    col.beginPath()
    col.arc(p.x, p.y, p.width / 2, 0, Math.PI * 2)
    col.fill()
  }
  col.globalCompositeOperation = 'source-over'
  for (const p of portals) {
    const pts = getPortalPoints(p, walls)
    col.beginPath()
    col.moveTo(pts.p1.x, pts.p1.y)
    col.lineTo(pts.p2.x, pts.p2.y)
    col.strokeStyle = '#000'
    col.lineWidth = 2
    col.lineCap = 'round'
    col.stroke()
  }
  const colData = new Uint32Array(col.getImageData(0, 0, width, height).data.buffer)

  // No willReadFrequently here: layers are drawn to the screen, and some GPU
  // setups composite such CPU canvases as opaque.
  const floorCtx = layer.getContext('2d')!
  const floorImg = floorCtx.getImageData(0, 0, width, height)
  const floor32 = new Uint32Array(floorImg.data.buffer)

  const r = parseInt(fillColorHex.slice(1, 3), 16)
  const g = parseInt(fillColorHex.slice(3, 5), 16)
  const b = parseInt(fillColorHex.slice(5, 7), 16)
  const fill32 = (255 << 24) | (b << 16) | (g << 8) | r

  const sx = Math.floor(start.x), sy = Math.floor(start.y)
  if (sx < 0 || sx >= width || sy < 0 || sy >= height) return
  const startIdx = sy * width + sx
  if ((colData[startIdx] >>> 24) > 128) return   // clicked on a wall
  const targetColor = floor32[startIdx]
  if (!texture && targetColor === (fill32 >>> 0)) return
  // Texture fills collect the region as a mask and composite the texture through it.
  const mask = texture ? new Uint32Array(width * height) : null

  const stack = new Int32Array(width * height)
  let stackPtr = 0
  stack[stackPtr++] = startIdx
  const visited = new Uint8Array(width * height)
  visited[startIdx] = 1
  const open = (i: number) => !visited[i] && (colData[i] >>> 24) < 128 && (!matchColour || colorMatch(floor32[i], targetColor))

  while (stackPtr > 0) {
    const idx = stack[--stackPtr]
    const x = idx % width
    const y = Math.floor(idx / width)
    if (mask) mask[idx] = 0xff000000
    else floor32[idx] = fill32
    if (x > 0 && open(idx - 1)) { visited[idx - 1] = 1; stack[stackPtr++] = idx - 1 }
    if (x < width - 1 && open(idx + 1)) { visited[idx + 1] = 1; stack[stackPtr++] = idx + 1 }
    if (y > 0 && open(idx - width)) { visited[idx - width] = 1; stack[stackPtr++] = idx - width }
    if (y < height - 1 && open(idx + width)) { visited[idx + width] = 1; stack[stackPtr++] = idx + width }
  }
  if (!mask) { floorCtx.putImageData(floorImg, 0, 0); return }
  const tmp = document.createElement('canvas')
  tmp.width = width; tmp.height = height
  const t = tmp.getContext('2d')!
  t.putImageData(new ImageData(new Uint8ClampedArray(mask.buffer), width, height), 0, 0)
  t.globalCompositeOperation = 'source-in'
  t.fillStyle = texturePattern(t, texture!)
  t.fillRect(0, 0, width, height)
  floorCtx.drawImage(tmp, 0, 0)
}
