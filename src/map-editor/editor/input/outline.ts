import { refreshWallCache } from '../../lighting'
import type { Point } from '../../types'
import { NODE_HIT, TILE_SIZE } from '../constants'
import type { Editor, PointerInput } from '../Editor'
import { distSq, traceOutline, type OutlineDraft, type OutlineShape } from '../geometry'
import { newId } from '../ids'
import { paintSource } from '../paint'
import { snapPoint } from './walls'

// Outlines drawn by the Room and Shape tools. Rectangles and ellipses are dragged
// between grid points; polygons are clicked corner by corner (snapping like the
// pen) and finished on the first corner, Enter, double-click or right-click.


const snapGrid = (p: Point, free: boolean) =>
  free ? { x: p.x, y: p.y } : { x: Math.round(p.x / TILE_SIZE) * TILE_SIZE, y: Math.round(p.y / TILE_SIZE) * TILE_SIZE }


const currentShape = (ed: Editor): OutlineShape => ed.state.tool === 'room' ? ed.state.room.shape : ed.state.shape.kind

export function mouseDown(ed: Editor, pt: Point, e: PointerInput) {
  if (e.button === 2) { finish(ed); return }
  const shape = currentShape(ed)
  if (shape !== 'polygon') {
    const a = snapGrid(pt, e.alt)
    ed.outlineDraft = { shape, points: [a, a], dragging: true }
    ed.draw(pt)
    return
  }
  const draft = ed.outlineDraft
  const last = draft?.points[draft.points.length - 1]
  const p = snapPoint(ed, pt, e.shift, e.alt, last)
  if (draft && draft.points.length >= 3 && distSq(p, draft.points[0]) < NODE_HIT ** 2) { finish(ed); return }
  if (last && distSq(p, last) < 1) return   // second click of a double-click
  ed.outlineDraft = { shape, points: [...(draft?.points ?? []), p], dragging: false }
  ed.draw(pt)
}

// Dragged shapes follow the pointer; polygons show a rubber band to the snapped pointer.
export function move(ed: Editor, pt: Point, e: PointerInput) {
  const draft = ed.outlineDraft
  if (!draft) return
  if (draft.dragging) {
    draft.points = [draft.points[0], snapGrid(pt, e.alt)]
    ed.draw()
  } else {
    ed.draw(snapPoint(ed, pt, e.shift, e.alt, draft.points[draft.points.length - 1]))
  }
}

export function mouseUp(ed: Editor) {
  if (ed.outlineDraft?.dragging) finish(ed)
}

export function cancel(ed: Editor) {
  if (!ed.outlineDraft) return
  ed.outlineDraft = null
  ed.draw()
}

function polygonArea(points: Point[]) {
  let a = 0
  for (let i = 0; i < points.length; i++) {
    const p = points[i], q = points[(i + 1) % points.length]
    a += p.x * q.y - q.x * p.y
  }
  return Math.abs(a) / 2
}

// Corners as a closed polygon (for walls). Ellipses aren't offered for rooms.
function corners(d: OutlineDraft): Point[] {
  if (d.shape === 'polygon') return d.points.map(p => ({ x: p.x, y: p.y }))
  const [a, b] = d.points
  return [{ x: a.x, y: a.y }, { x: b.x, y: a.y }, { x: b.x, y: b.y }, { x: a.x, y: b.y }]
}

const isEmpty = (d: OutlineDraft) => d.shape === 'polygon'
  ? d.points.length < 3 || polygonArea(d.points) < 1
  : d.points[0].x === d.points[1].x || d.points[0].y === d.points[1].y

// Paints the outline's interior on the active layer (or erases it).
function fillOutline(ed: Editor, d: OutlineDraft, erase: boolean) {
  const layer = ed.activeLayerCanvas()
  if (!layer) return
  const ctx = layer.getContext('2d')!
  ctx.save()
  ctx.globalAlpha = ed.state.brush.opacity
  if (erase) ctx.globalCompositeOperation = 'destination-out'
  ctx.fillStyle = erase ? '#000' : paintSource(ctx, ed.state.brush)
  ctx.beginPath()
  traceOutline(ctx, d.shape, d.points)
  ctx.fill()
  ctx.restore()
}

export function finish(ed: Editor) {
  const draft = ed.outlineDraft
  ed.outlineDraft = null
  if (!draft || isEmpty(draft)) { ed.draw(); return }
  if (ed.state.tool === 'room') {
    const wall = { id: newId(), nodes: corners(draft).map(p => ({ p })), closed: true }
    ed.doc.walls.push(wall)
    refreshWallCache(wall)
    if (ed.state.room.fill) fillOutline(ed, draft, false)
  } else {
    fillOutline(ed, draft, ed.state.shape.erase)
  }
  ed.draw()
  ed.snapshot()
}
