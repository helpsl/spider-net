import type { Point } from '../../types'
import { WALL_HIT } from '../constants'
import type { Editor } from '../Editor'
import { findPortal, hitWall } from '../geometry'
import { floodFill, paintStroke } from '../paint'
import { deleteLightAt } from './objects'

// Paints (or erases) on the active layer: a stamp, or a stroke continuing from
// the previous pointer position.
export function paintAt(ed: Editor, pt: Point, isErase: boolean, continuous: boolean) {
  const layer = ed.activeLayerCanvas()
  if (!layer) return
  paintStroke(layer.getContext('2d')!, continuous ? ed.lastPaint : null, pt, ed.state.brush, isErase)
  ed.lastPaint = { x: pt.x, y: pt.y }
}

export function paintMouseDown(ed: Editor, pt: Point) {
  ed.isDrawing = true
  if (ed.state.fill) {
    const layer = ed.activeLayerCanvas()
    if (layer) floodFill(layer, ed.doc.walls, ed.doc.portals, pt, ed.state.brush, ed.state.bucket === 'similar')
  } else {
    paintAt(ed, pt, false, false)
  }
  ed.draw()
}

// The eraser removes a light, or else walls/portals under the pointer as well as paint.
export function eraserMouseDown(ed: Editor, pt: Point) {
  ed.isDrawing = true
  if (!deleteLightAt(ed, pt)) {
    eraseAt(ed, pt)
    paintAt(ed, pt, true, false)
  }
  ed.draw()
}

// Deletes the portal under the pointer and every wall passing under it (plus
// doors left hanging on deleted walls).
export function eraseAt(ed: Editor, pt: Point) {
  let erased = false
  const attached = ed.portalsOnWalls()
  const portal = findPortal(ed.doc.portals, pt)
  if (portal) {
    ed.doc.portals.splice(ed.doc.portals.indexOf(portal), 1)
    erased = true
  }
  const kept = ed.doc.walls.filter(w => !hitWall([w], pt, WALL_HIT))
  if (kept.length !== ed.doc.walls.length) erased = true
  if (!erased) return
  ed.doc.walls = kept
  ed.dropDetachedPortals(attached)
  const sel = ed.state.sel
  if (sel.wallItem && !kept.find(w => w.id === sel.wallItem!.wallId)) ed.setSel({ wallItem: null })
  if (sel.portalId && !ed.doc.portals.find(p => p.id === sel.portalId)) ed.setSel({ portalId: null })
}
