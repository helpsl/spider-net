import { buildBlockingSegs, castVisibility, getPortalPoints, refreshWallCache } from '../lighting'
import { lightBright, type LayerFlat, type Light, type LightCone, type Point, type ToolType, type VectorPortal, type Wall } from '../types'
import { LIGHT_RADIUS, TILE_SIZE } from './constants'
import type { MapDoc } from './doc'
import { nearestWallPoint, traceOutline, traceWallPath, type OutlineDraft } from './geometry'
import type { LayerStore } from './layers'
import { computeLightMap } from './lightmap'
import { paintSource } from './paint'
import { drawStamp, stampCorners } from './stamps'
import type { TextureId } from './textures'

export type WallItemSel = { wallId: number; type: 'node' | 'edge' | 'wall'; index?: number }
export type EntitySel = { kind: 'zone' | 'marker'; id: string }

export interface Selection {
  stampId: string | null
  lightId: number | null
  portalId: number | null
  wallItem: WallItemSel | null
  entity: EntitySel | null
}

// Maps map pixels to canvas pixels: canvas = (map - {x, y}) * scale.
export interface Camera { x: number; y: number; scale: number }
export const IDENTITY_CAMERA: Camera = { x: 0, y: 0, scale: 1 }

// Everything the renderer reads. The editor builds one of these per frame.
export interface RenderView {
  doc: MapDoc
  layers: LayerStore
  scratch: { wall?: HTMLCanvasElement; lightMap?: { key: string; tint: HTMLCanvasElement; dark: HTMLCanvasElement } }
  activeWall: Wall | null            // pen stroke in progress
  activeLayerId: string
  tool: ToolType
  sel: Selection
  hover: { wallId: number | null; portalId: number | null; lightId: number | null }
  dragging: { node: boolean; lightId: number | null; portalId: number | null }
  newPortalWidth: number
  brush: { radius: number; color: string; texture: TextureId | null; fill: boolean }
  lighting: boolean
  helpers: boolean                    // editor overlays (off in a clean preview)
  outlineDraft: OutlineDraft | null   // Room/Shape tool outline being drawn
  preview: { token: Point; tokenRadius: number; tokenIsPlayer: boolean; lightsOff: Set<string>; daylight: { on: boolean; brightness: number }; zoneEnabled(id: string): boolean } | null
}

function resetContext(ctx: CanvasRenderingContext2D) {
  if (typeof ctx.reset === 'function') { ctx.reset(); return }
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'source-over'
  ctx.shadowColor = 'rgba(0,0,0,0)'; ctx.shadowBlur = 0; ctx.shadowOffsetX = 0; ctx.shadowOffsetY = 0
  ctx.filter = 'none'
  ctx.setLineDash([])
}

// Light maps (see lightmap.ts), recomputed only when something that affects
// lighting changes; moving the pointer or the view just redraws the images.
function lightMap(v: RenderView, lights: Light[], walls: Wall[]) {
  const { doc } = v
  // In preview the flow may have changed daylight; otherwise the page setting.
  const day = v.preview?.daylight ?? { on: doc.page.daylight, brightness: doc.page.daylightOpacity }
  const daylight = day.on ? day.brightness : 0
  const key = JSON.stringify([
    doc.gridW, doc.gridH, doc.ambient, daylight,
    lights.map(l => [l.x, l.y, l.range, l.intensity, l.color, l.shadows, l.bright, l.dimOpacity, l.brightCone, l.dimCone]),
    walls.map(w => [w.closed, w.nodes, w.barrier, w.reversed]),
    doc.portals.map(p => [p.x, p.y, p.angle, p.width, p.closed, p.type, p.shuttered]),
  ])
  const cached = v.scratch.lightMap
  if (cached?.key === key) return cached
  const SW = doc.gridW * TILE_SIZE, SH = doc.gridH * TILE_SIZE
  const segs = buildBlockingSegs(walls, doc.portals, doc.gridW, doc.gridH)
  const polys = lights.map(l => castVisibility(l.x, l.y, segs, { w: SW, h: SH }))
  const px = computeLightMap(lights, polys, doc.ambient, SW, SH, 3000, daylight)
  const toCanvas = (data: Uint8ClampedArray, c: HTMLCanvasElement) => {
    if (c.width !== px.width || c.height !== px.height) { c.width = px.width; c.height = px.height }
    c.getContext('2d')!.putImageData(new ImageData(data as Uint8ClampedArray<ArrayBuffer>, px.width, px.height), 0, 0)
    return c
  }
  const tint = toCanvas(px.tint, cached?.tint ?? document.createElement('canvas'))
  const dark = toCanvas(px.dark, cached?.dark ?? document.createElement('canvas'))
  v.scratch.lightMap = { key, tint, dark }
  return v.scratch.lightMap
}

// A secret door is part of the wall in what players see (the exported image and
// a preview without helpers) until something opens it.
const hiddenSecret = (p: VectorPortal, helpers: boolean) => !helpers && !!p.secret && p.closed

// Outline of a light's reach: the whole circle, or the cone's wedge.
function traceReach(ctx: CanvasRenderingContext2D, l: Light, radius: number, cone?: LightCone) {
  ctx.beginPath()
  if (!cone || cone.angle >= 360) { ctx.arc(l.x, l.y, radius, 0, Math.PI * 2); return }
  // Facing 0 is up, clockwise; canvas angles start at +x.
  const mid = (cone.facing - 90) * Math.PI / 180, half = (cone.angle / 2) * Math.PI / 180
  ctx.moveTo(l.x, l.y); ctx.arc(l.x, l.y, radius, mid - half, mid + half); ctx.closePath()
}

function drawLight(ctx: CanvasRenderingContext2D, l: Light) {
  if (l.on === false) ctx.globalAlpha = 0.4
  const grad = ctx.createRadialGradient(l.x, l.y, 0, l.x, l.y, LIGHT_RADIUS)
  grad.addColorStop(0, 'rgba(255,220,50,0.9)'); grad.addColorStop(0.5, 'rgba(255,200,0,0.4)'); grad.addColorStop(1, 'rgba(255,200,0,0)')
  ctx.beginPath(); ctx.arc(l.x, l.y, LIGHT_RADIUS, 0, Math.PI * 2); ctx.fillStyle = grad; ctx.fill()
  ctx.beginPath(); ctx.arc(l.x, l.y, 4, 0, Math.PI * 2)
  ctx.fillStyle = '#ffd700'; ctx.fill(); ctx.strokeStyle = '#b8860b'; ctx.lineWidth = 1.5; ctx.stroke()
  ctx.globalAlpha = 1
}

// Small padlock drawn on locked doors and windows.
function drawLock(ctx: CanvasRenderingContext2D, x: number, y: number) {
  ctx.save()
  ctx.lineWidth = 1.5; ctx.strokeStyle = '#1f2937'; ctx.fillStyle = '#facc15'
  ctx.beginPath(); ctx.arc(x, y - 3, 3.5, Math.PI, 0); ctx.stroke()
  ctx.fillRect(x - 5, y - 3, 10, 8); ctx.strokeRect(x - 5, y - 3, 10, 8)
  ctx.restore()
}

// Helpers for Roll20 wall types: transparent walls dashed, one-way walls with
// arrows pointing the way sight passes (from the right-hand side to the left).
function drawBarrier(ctx: CanvasRenderingContext2D, w: Wall) {
  const barrier = w.barrier ?? 'wall'
  if (barrier === 'wall') return
  const segs = refreshWallCache(w)
  ctx.save()
  ctx.lineCap = 'butt'
  if (barrier === 'transparent') {
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.95)'; ctx.lineWidth = 3; ctx.setLineDash([5, 5])
    for (const s of segs) { ctx.beginPath(); ctx.moveTo(s.a.x, s.a.y); ctx.lineTo(s.b.x, s.b.y); ctx.stroke() }
  } else {
    ctx.strokeStyle = '#f97316'; ctx.fillStyle = '#f97316'; ctx.lineWidth = 2
    // One arrow every 40px along the wall, measured across segments so curves
    // (many short segments) get them too.
    let next = 20
    for (const s of segs) {
      const dx = s.b.x - s.a.x, dy = s.b.y - s.a.y, len = Math.hypot(dx, dy)
      if (len < 1e-6) continue
      // Left-hand normal of a→b (y down), flipped for reversed walls.
      const k = w.reversed ? -1 : 1, nx = (dy / len) * k, ny = (-dx / len) * k
      for (; next < len; next += 40) {
        const x = s.a.x + dx * next / len, y = s.a.y + dy * next / len
        ctx.beginPath(); ctx.moveTo(x - nx * 8, y - ny * 8); ctx.lineTo(x + nx * 8, y + ny * 8); ctx.stroke()
        ctx.beginPath(); ctx.moveTo(x + nx * 11, y + ny * 11)
        ctx.lineTo(x + nx * 5 - ny * 4, y + ny * 5 + nx * 4); ctx.lineTo(x + nx * 5 + ny * 4, y + ny * 5 - nx * 4); ctx.closePath(); ctx.fill()
      }
      next -= len
    }
  }
  ctx.restore()
}

// Outlined label so names stay readable over any floor colour.
function drawLabel(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, color: string) {
  ctx.font = '12px system-ui, sans-serif'
  ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.strokeText(text, x, y)
  ctx.fillStyle = color; ctx.fillText(text, x, y)
}

// Draws the map onto ctx's whole canvas through `camera`. exportMode renders only
// what belongs in the final map image: layers, walls and portals, without grid,
// selection/hover highlights, gizmos or lighting. All drawing below is in
// TILE_SIZE map coordinates.
export function renderScene(ctx: CanvasRenderingContext2D, v: RenderView, mouse?: Point, exportMode = false, camera: Camera = IDENTITY_CAMERA) {
  const { doc, sel, hover } = v
  const W = doc.gridW, H = doc.gridH
  const PW = ctx.canvas.width, PH = ctx.canvas.height
  const { scale } = camera
  const tx = -camera.x * scale, ty = -camera.y * scale
  const allWalls = v.activeWall ? doc.walls.concat([v.activeWall]) : doc.walls
  // Editor-only overlays: grid, highlights, gizmos, zones, markers, previews.
  const helpers = !exportMode && v.helpers

  // Size an intermediate canvas to the output, clear it, and leave it in map coordinates.
  const prepScratch = (c: HTMLCanvasElement) => {
    if (c.width !== PW || c.height !== PH) { c.width = PW; c.height = PH }
    const x = c.getContext('2d')!
    x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, PW, PH)
    x.setTransform(scale, 0, 0, scale, tx, ty)
    x.imageSmoothingQuality = 'high'
    return x
  }
  // Scratch canvases already match the output, so composite them untransformed.
  const blit = (dst: CanvasRenderingContext2D, src: HTMLCanvasElement) => {
    dst.save(); dst.setTransform(1, 0, 0, 1, 0, 0); dst.drawImage(src, 0, 0); dst.restore()
  }
  // Start every frame from a clean context: nothing (blend mode, alpha,
  // shadows, clips) may carry over from the previous frame.
  resetContext(ctx)
  ctx.clearRect(0, 0, PW, PH)
  ctx.setTransform(scale, 0, 0, scale, tx, ty)
  ctx.imageSmoothingQuality = 'high'

  // ── Layers (bottom of the list is drawn first) ──
  v.layers.ensureBase(W * TILE_SIZE, H * TILE_SIZE)
  const renderLayerTree = (nodes: LayerFlat[], parentCtx: CanvasRenderingContext2D) => {
    for (let i = nodes.length - 1; i >= 0; i--) {
      const node = nodes[i]
      if (!node.visible) continue
      if (node.type === 'layer') {
        const layerCanvas = v.layers.canvases[node.id]
        if (layerCanvas) {
          parentCtx.save()
          parentCtx.globalAlpha = node.opacity
          parentCtx.globalCompositeOperation = node.blendMode
          parentCtx.drawImage(layerCanvas, 0, 0)
          parentCtx.restore()
        }
      } else {
        const gCanvas = (v.layers.groupScratch[node.id] ??= document.createElement('canvas'))
        const gCtx = prepScratch(gCanvas)
        renderLayerTree(doc.layers.filter(l => l.parentId === node.id), gCtx)
        // A group's own canvas is a mask; while the group is being edited it is
        // shown translucently instead of applied.
        const mask = v.layers.canvases[node.id]
        if (mask) {
          gCtx.save()
          if (v.activeLayerId === node.id && !exportMode) gCtx.globalAlpha = 0.5
          else gCtx.globalCompositeOperation = 'destination-in'
          gCtx.drawImage(mask, 0, 0)
          gCtx.restore()
        }
        parentCtx.save()
        parentCtx.globalAlpha = node.opacity
        parentCtx.globalCompositeOperation = node.blendMode
        blit(parentCtx, gCanvas)
        parentCtx.restore()
      }
    }
  }
  renderLayerTree(doc.layers.filter(l => l.parentId === null), ctx)

  // Props sit on top of the floor paint, under the grid and walls.
  for (const s of doc.stamps) drawStamp(ctx, s, scale)

  if (helpers) {
    ctx.strokeStyle = 'rgba(0,0,0,0.1)'; ctx.lineWidth = 1
    for (let i = 0; i <= W; i++) { ctx.beginPath(); ctx.moveTo(i * TILE_SIZE, 0); ctx.lineTo(i * TILE_SIZE, H * TILE_SIZE); ctx.stroke() }
    for (let i = 0; i <= H; i++) { ctx.beginPath(); ctx.moveTo(0, i * TILE_SIZE); ctx.lineTo(W * TILE_SIZE, i * TILE_SIZE); ctx.stroke() }
  }

  // ── Walls, drawn on their own canvas so doorways can be cut out of them ──
  const wallCanvas = (v.scratch.wall ??= document.createElement('canvas'))
  const wallCtx = prepScratch(wallCanvas)
  wallCtx.globalCompositeOperation = 'source-over'
  for (const wall of allWalls) {
    const isSelected = helpers && (sel.wallItem?.wallId === wall.id || wall === v.activeWall)
    const isHovered = helpers && hover.wallId === wall.id
    const nodes = wall.nodes
    wallCtx.beginPath()
    traceWallPath(wallCtx, wall)
    // Rubber band from the last pen node to the pointer.
    if (wall === v.activeWall && nodes.length > 0 && mouse && !wall.closed && !v.dragging.node) {
      const last = nodes[nodes.length - 1]
      if (last.cpOut) wallCtx.bezierCurveTo(last.cpOut.x, last.cpOut.y, mouse.x, mouse.y, mouse.x, mouse.y)
      else wallCtx.lineTo(mouse.x, mouse.y)
    }
    wallCtx.strokeStyle = isSelected ? '#ff5555' : (isHovered ? '#ffaa00' : '#333333')
    wallCtx.lineWidth = 5
    wallCtx.lineCap = 'round'
    wallCtx.lineJoin = 'round'
    wallCtx.stroke()

    if (isSelected && (v.tool === 'select' || v.tool === 'wall')) {
      wallCtx.lineWidth = 1.5
      wallCtx.strokeStyle = '#2196F3'
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i]
        wallCtx.fillStyle = sel.wallItem?.type === 'node' && sel.wallItem.index === i ? '#ff5555' : '#fff'
        wallCtx.beginPath(); wallCtx.arc(n.p.x, n.p.y, 4, 0, Math.PI * 2); wallCtx.fill(); wallCtx.stroke()
        for (const cp of [n.cpIn, n.cpOut]) {
          if (!cp) continue
          wallCtx.beginPath(); wallCtx.moveTo(n.p.x, n.p.y); wallCtx.lineTo(cp.x, cp.y); wallCtx.stroke()
          wallCtx.fillStyle = '#2196F3'
          wallCtx.beginPath(); wallCtx.arc(cp.x, cp.y, 3, 0, Math.PI * 2); wallCtx.fill()
        }
      }
    }
  }
  wallCtx.globalCompositeOperation = 'destination-out'
  for (const p of doc.portals) {
    if (hiddenSecret(p, helpers)) continue
    wallCtx.save()
    wallCtx.beginPath()
    wallCtx.arc(p.x, p.y, p.width / 2, 0, Math.PI * 2)
    wallCtx.clip()
    wallCtx.lineWidth = 7
    wallCtx.lineCap = 'round'
    wallCtx.lineJoin = 'round'
    for (const wall of allWalls) { wallCtx.beginPath(); traceWallPath(wallCtx, wall); wallCtx.stroke() }
    wallCtx.restore()
  }
  ctx.globalCompositeOperation = 'source-over'
  const ws = doc.wallShadow
  if (ws.on && ws.size > 0) {
    // Canvas shadows ignore the transform, so scale the blur to the output. A
    // thin wall casts a faint blurred shadow, so it is laid down twice.
    ctx.save()
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.shadowColor = `rgba(0,0,0,${ws.opacity})`
    ctx.shadowBlur = ws.size * scale
    ctx.drawImage(wallCanvas, 0, 0)
    ctx.drawImage(wallCanvas, 0, 0)
    ctx.restore()
  } else {
    blit(ctx, wallCanvas)
  }

  // ── Portal and light highlights ──
  if (helpers) for (const p of doc.portals) {
    if (sel.portalId === p.id || hover.portalId === p.id || v.dragging.portalId === p.id) {
      ctx.beginPath()
      ctx.arc(p.x, p.y, p.width / 2, 0, Math.PI * 2)
      ctx.fillStyle = 'rgba(255, 255, 255, 0.2)'
      ctx.fill()
      ctx.strokeStyle = 'rgba(255, 170, 0, 0.5)'
      ctx.lineWidth = 1
      ctx.stroke()
    }
  }
  if (helpers) for (const l of doc.lights) {
    if (l.id === sel.lightId || hover.lightId === l.id || v.dragging.lightId === l.id) {
      ctx.lineWidth = 1.5
      ctx.setLineDash([6, 4])
      traceReach(ctx, l, l.range * TILE_SIZE, l.dimCone)
      ctx.strokeStyle = 'rgba(255, 153, 0, 0.8)'; ctx.stroke()
      traceReach(ctx, l, lightBright(l) * TILE_SIZE, l.brightCone)
      ctx.strokeStyle = 'rgba(255, 220, 0, 0.9)'; ctx.stroke()
      ctx.setLineDash([])
    }
  }

  // ── Doors and windows ── (in their Roll20 colour when one is set)
  ctx.globalCompositeOperation = 'source-over'
  for (const p of doc.portals) {
    if (hiddenSecret(p, helpers)) continue
    ctx.save()
    const { p1, p2 } = getPortalPoints(p, allWalls)
    const isSel = helpers && sel.portalId === p.id
    const isHov = helpers && hover.portalId === p.id
    if (p.type === 'door') {
      ctx.strokeStyle = isSel ? '#ff5555' : (isHov ? '#ffaa00' : p.color ?? '#8b4513')
      ctx.lineWidth = p.closed ? 5 : 3
      if (helpers && p.secret) ctx.setLineDash([4, 3])
      if (p.closed) {
        ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke()
      } else {
        // Open door: two leaves swung 45° from each jamb.
        const angle = Math.atan2(p2.y - p1.y, p2.x - p1.x)
        const a1 = angle + Math.PI / 4
        const a2 = angle + Math.PI - Math.PI / 4
        const leaf = p.width / 2
        ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p1.x + Math.cos(a1) * leaf, p1.y + Math.sin(a1) * leaf); ctx.stroke()
        ctx.beginPath(); ctx.moveTo(p2.x, p2.y); ctx.lineTo(p2.x + Math.cos(a2) * leaf, p2.y + Math.sin(a2) * leaf); ctx.stroke()
      }
    } else {
      // As in Roll20: curtains decide sight and light, open/closed decides passing.
      ctx.lineCap = 'butt'
      if (p.shuttered) {
        // Curtains: a dark band behind the pane, the part that blocks sight.
        ctx.save(); ctx.globalAlpha = 0.55; ctx.strokeStyle = '#3b2a4a'; ctx.lineWidth = 9
        ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke(); ctx.restore()
      }
      ctx.strokeStyle = isSel ? '#ff5555' : (isHov ? '#ffaa00' : p.color ?? '#4499cc')
      ctx.lineWidth = 4
      if (p.closed) {
        ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke()
      } else {
        // Open: only the frame's ends, leaving a gap to climb through.
        const fx = (p2.x - p1.x) * 0.2, fy = (p2.y - p1.y) * 0.2
        ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p1.x + fx, p1.y + fy)
        ctx.moveTo(p2.x, p2.y); ctx.lineTo(p2.x - fx, p2.y - fy); ctx.stroke()
      }
    }
    ctx.restore()
    if (helpers && p.secret && p.type === 'door') {
      ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
      drawLabel(ctx, 'S', p.x, p.y - 12, '#7c2d12')
      ctx.restore()
    }
    if (helpers && p.locked) drawLock(ctx, p.x + (p.secret ? 12 : 0), p.y - (p.secret ? 12 : 0) + 14)
  }

  if (exportMode) return

  // ── Editor-only overlays ──
  const pv = v.preview
  if (helpers) {
    for (const w of doc.walls) drawBarrier(ctx, w)
    ctx.textBaseline = 'top'
    for (const z of doc.zones) {
      const selected = sel.entity?.kind === 'zone' && sel.entity.id === z.id
      const off = pv ? !pv.zoneEnabled(z.id) : false
      ctx.save()
      ctx.fillStyle = off ? 'rgba(120,120,120,0.12)' : 'rgba(168,85,247,0.14)'
      ctx.fillRect(z.x, z.y, z.w, z.h)
      ctx.setLineDash(selected ? [] : [6, 4]); ctx.lineWidth = selected ? 2.5 : 1.5
      ctx.strokeStyle = off ? '#888' : '#a855f7'
      ctx.strokeRect(z.x, z.y, z.w, z.h)
      ctx.setLineDash([])
      drawLabel(ctx, z.stairs?.page ? `${z.name} ⇅ ${z.stairs.page} / ${z.stairs.marker || '?'}` : z.name, z.x + 4, z.y + 3, off ? '#555' : '#6b21a8')
      if (selected && !pv) { ctx.fillStyle = '#a855f7'; ctx.fillRect(z.x + z.w - 5, z.y + z.h - 5, 10, 10) }
      ctx.restore()
    }
    ctx.textBaseline = 'middle'
    for (const m of doc.markers) {
      const selected = sel.entity?.kind === 'marker' && sel.entity.id === m.id
      ctx.save(); ctx.translate(m.x, m.y)
      ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(9, 0); ctx.lineTo(0, 9); ctx.lineTo(-9, 0); ctx.closePath()
      ctx.fillStyle = selected ? '#16a34a' : 'rgba(34,197,94,0.85)'; ctx.fill()
      ctx.strokeStyle = selected ? '#fff' : '#14532d'; ctx.lineWidth = 1.5; ctx.stroke()
      drawLabel(ctx, m.name, 12, 0, '#14532d')
      ctx.restore()
    }
    ctx.textBaseline = 'alphabetic'

    const selStamp = sel.stampId !== null ? doc.stamps.find(s => s.id === sel.stampId) : undefined
    if (selStamp) {
      const c = stampCorners(selStamp)
      ctx.save()
      ctx.beginPath(); c.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); ctx.closePath()
      ctx.setLineDash([6, 4]); ctx.lineWidth = 2; ctx.strokeStyle = '#2196F3'; ctx.stroke()
      ctx.restore()
    }

    // Room/Shape outline being drawn (polygons rubber-band to the pointer).
    if (v.outlineDraft) {
      const d = v.outlineDraft
      const pts = d.shape === 'polygon' ? d.points : []
      ctx.save()
      ctx.beginPath()
      traceOutline(ctx, d.shape, d.points, d.shape === 'polygon' ? mouse : undefined)
      ctx.fillStyle = v.tool === 'shape' ? paintSource(ctx, v.brush) : 'rgba(100,116,139,0.15)'
      ctx.globalAlpha = v.tool === 'shape' ? 0.6 : 1
      ctx.fill()
      ctx.globalAlpha = 1
      ctx.setLineDash([8, 5]); ctx.lineWidth = 3; ctx.strokeStyle = '#475569'; ctx.stroke()
      ctx.setLineDash([])
      ctx.fillStyle = '#fff'; ctx.strokeStyle = '#475569'; ctx.lineWidth = 1.5
      for (const p of pts) { ctx.beginPath(); ctx.arc(p.x, p.y, 4, 0, Math.PI * 2); ctx.fill(); ctx.stroke() }
      ctx.restore()
    }

    // Where a new door/window would snap to.
    if (mouse && (v.tool === 'door' || v.tool === 'window')) {
      const snap = nearestWallPoint(doc.walls, mouse)
      if (snap) {
        ctx.beginPath()
        ctx.arc(snap.x, snap.y, v.newPortalWidth / 2, 0, Math.PI * 2)
        ctx.fillStyle = 'rgba(255, 255, 255, 0.2)'
        ctx.fill()
        ctx.strokeStyle = 'rgba(255, 170, 0, 0.5)'
        ctx.lineWidth = 1
        ctx.stroke()
        ctx.save()
        ctx.translate(snap.x, snap.y)
        ctx.rotate(snap.angle)
        ctx.globalAlpha = 0.5
        ctx.strokeStyle = v.tool === 'door' ? '#8b4513' : '#4499cc'
        ctx.lineWidth = 5
        ctx.beginPath(); ctx.moveTo(-v.newPortalWidth / 2, 0); ctx.lineTo(v.newPortalWidth / 2, 0); ctx.stroke()
        ctx.restore()
      }
    }

    // Brush outline.
    if (mouse && ((v.tool === 'paint' && !v.brush.fill) || v.tool === 'eraser')) {
      ctx.globalAlpha = 0.5
      ctx.beginPath()
      ctx.arc(mouse.x, mouse.y, v.brush.radius, 0, Math.PI * 2)
      if (v.tool === 'eraser') { ctx.strokeStyle = '#ff0000'; ctx.lineWidth = 2; ctx.stroke() }
      else { ctx.fillStyle = paintSource(ctx, v.brush); ctx.fill() }
      ctx.globalAlpha = 1.0
    }

    for (const l of doc.lights) drawLight(ctx, l)
  }

  if (v.lighting) {
    // Lights set to start off stay dark until the preview's flow turns them on.
    const lights = doc.lights.filter(l => pv ? !pv.lightsOff.has(String(l.id)) : l.on !== false)
    const lightWalls = v.activeWall && v.activeWall.nodes.length > 1 ? allWalls : doc.walls
    const { tint, dark } = lightMap(v, lights, lightWalls)
    ctx.drawImage(tint, 0, 0, W * TILE_SIZE, H * TILE_SIZE)
    ctx.drawImage(dark, 0, 0, W * TILE_SIZE, H * TILE_SIZE)
  }




  // Preview token goes on top of everything, including the darkness overlay.
  if (pv) {
    ctx.save()
    const r = pv.tokenRadius, k = r / (TILE_SIZE * 0.36)
    ctx.beginPath(); ctx.arc(pv.token.x, pv.token.y, r, 0, Math.PI * 2)
    ctx.fillStyle = pv.tokenIsPlayer ? '#3b82f6' : '#ef4444'; ctx.fill()
    ctx.lineWidth = 3 * k; ctx.strokeStyle = '#fff'; ctx.stroke()
    ctx.fillStyle = '#fff'; ctx.font = `bold ${14 * k}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
    ctx.fillText('T', pv.token.x, pv.token.y + 1)
    ctx.restore()
  }
}

