import type { Light, Point, VectorPortal } from '../../types'
import { DEFAULT_LIGHT, WALL_HIT } from '../constants'
import type { Editor } from '../Editor'
import { findLight, findPortal, hitWall, nearestWallPoint } from '../geometry'
import { newId } from '../ids'

// Door/window tool: grab an existing portal, or place a new one snapped onto the
// nearest wall.
export function portalMouseDown(ed: Editor, type: 'door' | 'window', pt: Point) {
  const existing = findPortal(ed.doc.portals, pt)
  if (existing) {
    ed.dragPortal = { id: existing.id }
    ed.setSel({ portalId: existing.id })
    ed.draw()
    return
  }
  const snap = nearestWallPoint(ed.doc.walls, pt)
  if (!snap) return
  const np: VectorPortal = { id: newId(), x: snap.x, y: snap.y, angle: snap.angle, width: ed.newPortalWidth, type, closed: type === 'door' }
  ed.doc.portals.push(np)
  ed.setSel({ portalId: np.id })
  ed.dragPortal = { id: np.id }
  ed.clickPos = null   // placing isn't a click, so mouseup mustn't toggle it
  ed.draw()
}

// Portals slide along walls while dragged; off a wall they follow the pointer.
export function dragPortalMove(ed: Editor, pt: Point) {
  const p = ed.doc.portals.find(p => p.id === ed.dragPortal!.id)
  if (!p) return
  const snap = nearestWallPoint(ed.doc.walls, pt)
  if (snap) { p.x = snap.x; p.y = snap.y; p.angle = snap.angle }
  else { p.x = pt.x; p.y = pt.y }
  ed.draw()
}

export function togglePortalAt(ed: Editor, pt: Point): boolean {
  const p = findPortal(ed.doc.portals, pt)
  if (!p) return false
  p.closed = !p.closed
  ed.draw()
  return true
}

export function deleteSelectedPortal(ed: Editor) {
  const id = ed.state.sel.portalId
  if (!id) return
  ed.doc.portals = ed.doc.portals.filter(p => p.id !== id)
  ed.setSel({ portalId: null })
  ed.draw()
}

// Light tool: grab an existing light or place a new one.
export function lightMouseDown(ed: Editor, pt: Point) {
  const hit = findLight(ed.doc.lights, pt)
  if (hit) {
    ed.dragLight = { id: hit.id, ox: pt.x - hit.x, oy: pt.y - hit.y }
    ed.setUi({ cursor: 'grabbing' })
    ed.setSel({ lightId: hit.id })
  } else {
    const nl: Light = { id: newId(), x: pt.x, y: pt.y, ...DEFAULT_LIGHT }
    ed.doc.lights = [...ed.doc.lights, nl]
    ed.setSel({ lightId: nl.id })
    ed.draw()
    ed.snapshot()
  }
}

export function dragLightMove(ed: Editor, pt: Point) {
  const { id, ox, oy } = ed.dragLight!
  ed.doc.lights = ed.doc.lights.map(l => l.id === id ? { ...l, x: pt.x - ox, y: pt.y - oy } : l)
  ed.draw()
}

export function lightHoverCursor(ed: Editor, pt: Point) {
  ed.setUi({ cursor: findLight(ed.doc.lights, pt) ? 'grab' : 'cell' })
}

// Removes the light under the pointer, if any.
export function deleteLightAt(ed: Editor, pt: Point): boolean {
  const hit = findLight(ed.doc.lights, pt)
  if (!hit) return false
  ed.doc.lights = ed.doc.lights.filter(l => l.id !== hit.id)
  if (hit.id === ed.state.sel.lightId) ed.setSel({ lightId: null })
  return true
}

// Tracks what's under the pointer for hover highlights. Returns whether a click
// would act on it: in Select, lights/portals/walls can be grabbed; in
// Wall/Door/Window, clicking a portal toggles it.
export function updateHover(ed: Editor, pt: Point): boolean {
  const light = findLight(ed.doc.lights, pt)
  const portal = findPortal(ed.doc.portals, pt)
  const wall = hitWall(ed.doc.walls, pt, WALL_HIT)
  ed.hover = { lightId: light ? light.id : null, portalId: portal ? portal.id : null, wallId: wall ? wall.wall.id : null }
  const tool = ed.state.tool
  return tool === 'select' ? !!(light || portal || wall)
    : (tool === 'wall' || tool === 'door' || tool === 'window') ? !!portal : false
}

// Scroll over a light changes its range; over a portal, its width; with the
// door/window tool elsewhere, the width of the next portal placed.
export function wheel(ed: Editor, pt: Point, deltaY: number): boolean {
  const light = findLight(ed.doc.lights, pt)
  if (light) {
    light.range = Math.max(1, Math.min(50, light.range + (deltaY > 0 ? -1 : 1)))
    if (ed.state.sel.lightId === light.id) ed.touch()
    ed.draw(); ed.scheduleSnapshot()
    return true
  }
  const portal = findPortal(ed.doc.portals, pt)
  if (portal) {
    portal.width = Math.max(10, Math.min(200, portal.width + (deltaY > 0 ? -5 : 5)))
    if (ed.state.sel.portalId === portal.id) ed.touch()
    ed.draw(); ed.scheduleSnapshot()
    return true
  }
  const tool = ed.state.tool
  if (tool === 'door' || tool === 'window') {
    ed.newPortalWidth = Math.max(10, Math.min(200, ed.newPortalWidth + (deltaY > 0 ? -5 : 5)))
    ed.draw(pt)
    return true
  }
  return false
}
