import { refreshWallCache } from '../../lighting'
import type { Point } from '../../types'
import { NODE_HIT, NODE_SNAP, TILE_SIZE, WALL_HIT } from '../constants'
import type { Editor, PointerInput } from '../Editor'
import { cutWallAt, distSq, findLight, findPortal, hitWall, nearestWallPoint } from '../geometry'
import { newId } from '../ids'

// Adds the in-progress pen stroke to the map (if it has at least one segment).
export function commitActiveWall(ed: Editor) {
  const a = ed.activeWall
  if (a && a.nodes.length > 1) {
    ed.doc.walls.push(a)
    refreshWallCache(a)
  }
  ed.activeWall = null
}

// Where a pen/node drag lands: Shift constrains to 45° from `lastPt`, Alt places
// freely; otherwise snap to a nearby node, then onto a nearby wall, then to the
// nearest grid intersection.
export function snapPoint(ed: Editor, p: Point, shift = false, alt = false, lastPt?: Point): Point {
  if (shift && lastPt) {
    const dx = p.x - lastPt.x, dy = p.y - lastPt.y
    const angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4)
    const dist = Math.hypot(dx, dy)
    return { x: lastPt.x + Math.cos(angle) * dist, y: lastPt.y + Math.sin(angle) * dist }
  }
  if (alt) return { x: p.x, y: p.y }

  const all = ed.activeWall ? [...ed.doc.walls, ed.activeWall] : ed.doc.walls
  let best: Point | null = null
  let bestDist = Infinity
  for (const w of all) {
    for (const n of w.nodes) {
      if (lastPt && n.p.x === lastPt.x && n.p.y === lastPt.y) continue
      const d = distSq(p, n.p)
      if (d < NODE_SNAP ** 2 && d < bestDist) { bestDist = d; best = { x: n.p.x, y: n.p.y } }
    }
  }
  if (best) return best
  const edge = nearestWallPoint(all, p)
  if (edge) return { x: edge.x, y: edge.y }
  return { x: Math.round(p.x / TILE_SIZE) * TILE_SIZE, y: Math.round(p.y / TILE_SIZE) * TILE_SIZE }
}

// Select tool: grab a light, a portal, a wall node/handle, or a whole wall.
export function selectMouseDown(ed: Editor, pt: Point, alt: boolean) {
  const hitLight = findLight(ed.doc.lights, pt)
  if (hitLight) {
    ed.dragLight = { id: hitLight.id, ox: pt.x - hitLight.x, oy: pt.y - hitLight.y }
    ed.setSel({ lightId: hitLight.id, portalId: null, wallItem: null })
    return
  }
  const hitPortal = findPortal(ed.doc.portals, pt)
  if (hitPortal) {
    ed.dragPortal = { id: hitPortal.id }
    ed.setSel({ portalId: hitPortal.id, lightId: null, wallItem: null })
    return
  }

  const all = ed.activeWall ? ed.doc.walls.concat([ed.activeWall]) : ed.doc.walls
  for (const w of all) {
    for (let i = 0; i < w.nodes.length; i++) {
      const n = w.nodes[i]
      // Handles drag symmetrically unless Alt is held (to break the tangent).
      const grab = distSq(pt, n.p) < NODE_HIT ** 2 ? { type: 'p' as const, symmetric: false }
        : n.cpOut && distSq(pt, n.cpOut) < NODE_HIT ** 2 ? { type: 'cpOut' as const, symmetric: !alt }
        : n.cpIn && distSq(pt, n.cpIn) < NODE_HIT ** 2 ? { type: 'cpIn' as const, symmetric: !alt }
        : null
      if (grab) {
        ed.dragNode = { wallId: w.id, nodeIdx: i, ...grab }
        ed.setSel({ wallItem: { wallId: w.id, type: 'node', index: i } })
        ed.isDrawing = true
        return
      }
    }
  }

  const hit = hitWall(ed.doc.walls, pt, WALL_HIT)
  if (hit) {
    ed.setSel({ wallItem: { wallId: hit.wall.id, type: 'edge', index: hit.seg.nodeIdx } })
    ed.dragWall = { wallId: hit.wall.id, ox: pt.x, oy: pt.y, initialNodes: JSON.parse(JSON.stringify(hit.wall.nodes)) }
  } else {
    ed.setSel({ wallItem: null })
  }
}

// Pen tool: each click adds a node (dragging pulls out a curve handle); clicking
// the first node closes the shape; right-click finishes the stroke.
export function penMouseDown(ed: Editor, pt: Point, e: PointerInput, isRightClick: boolean) {
  if (isRightClick) {
    commitActiveWall(ed)
    ed.draw()
    ed.snapshot()
    return
  }
  const active = ed.activeWall
  const p = snapPoint(ed, pt, e.shift, e.alt, active && active.nodes.length > 0 ? active.nodes[active.nodes.length - 1].p : undefined)
  if (active) {
    if (active.nodes.length > 2 && distSq(p, active.nodes[0].p) < NODE_HIT ** 2) {
      active.closed = true
      active._segsCache = undefined
      ed.doc.walls.push(active)
      refreshWallCache(active)
      ed.activeWall = null
    } else {
      active.nodes.push({ p })
      active._segsCache = undefined
      ed.dragNode = { wallId: active.id, nodeIdx: active.nodes.length - 1, type: 'cpOut', symmetric: true }
    }
  } else {
    ed.activeWall = { id: newId(), nodes: [{ p }], closed: false }
    ed.dragNode = { wallId: ed.activeWall.id, nodeIdx: 0, type: 'cpOut', symmetric: true }
  }
  ed.isDrawing = true
  ed.draw(pt)
}

// Moves a whole wall; Shift snaps the offset to whole grid squares.
export function dragWallMove(ed: Editor, pt: Point, shift: boolean) {
  const { wallId, ox, oy, initialNodes } = ed.dragWall!
  let dx = pt.x - ox, dy = pt.y - oy
  if (shift) { dx = Math.round(dx / TILE_SIZE) * TILE_SIZE; dy = Math.round(dy / TILE_SIZE) * TILE_SIZE }
  const w = ed.doc.walls.find(w => w.id === wallId)
  if (!w) return
  const move = (q: Point | undefined) => q ? { x: q.x + dx, y: q.y + dy } : undefined
  w.nodes = initialNodes.map(n => ({ p: move(n.p)!, cpIn: move(n.cpIn), cpOut: move(n.cpOut) }))
  w._segsCache = undefined
  ed.draw()
}

// Moves a node (handles follow) or one of its curve handles. A handle dragged
// back onto its node removes the curve on that side.
export function dragNodeMove(ed: Editor, pt: Point, shift: boolean, alt: boolean) {
  const { wallId, nodeIdx, type, symmetric } = ed.dragNode!
  const w = ed.doc.walls.find(w => w.id === wallId) || ed.activeWall
  if (!w) return
  const n = w.nodes[nodeIdx]
  if (type === 'p') {
    const p = snapPoint(ed, pt, shift, alt, nodeIdx > 0 ? w.nodes[nodeIdx - 1].p : undefined)
    const dx = p.x - n.p.x, dy = p.y - n.p.y
    n.p = p
    if (n.cpIn) n.cpIn = { x: n.cpIn.x + dx, y: n.cpIn.y + dy }
    if (n.cpOut) n.cpOut = { x: n.cpOut.x + dx, y: n.cpOut.y + dy }
  } else {
    const p = shift ? snapPoint(ed, pt, true, false, n.p) : { x: pt.x, y: pt.y }
    const mirror = { x: n.p.x - (p.x - n.p.x), y: n.p.y - (p.y - n.p.y) }
    const other = type === 'cpOut' ? 'cpIn' : 'cpOut'
    if (distSq(p, n.p) > 16) {
      n[type] = p
      if (symmetric) n[other] = mirror
    } else {
      n[type] = undefined
      if (symmetric) n[other] = undefined
    }
  }
  w._segsCache = undefined
  ed.draw(ed.activeWall ? pt : undefined)
}

// Double-click a handle to remove it, a node to cycle smooth/corner, or an edge
// to cut the wall there.
export function doubleClick(ed: Editor, pt: Point) {
  const all = ed.activeWall ? ed.doc.walls.concat([ed.activeWall]) : ed.doc.walls
  for (const w of all) {
    for (let i = 0; i < w.nodes.length; i++) {
      const n = w.nodes[i]
      if (n.cpOut && distSq(pt, n.cpOut) < NODE_HIT ** 2) { n.cpOut = undefined; return changed(ed, w) }
      if (n.cpIn && distSq(pt, n.cpIn) < NODE_HIT ** 2) { n.cpIn = undefined; return changed(ed, w) }
      if (distSq(pt, n.p) < NODE_HIT ** 2) {
        if (!n.cpIn && !n.cpOut) {
          // Corner → smooth, with handles along the neighbours' direction.
          const prev = i > 0 ? w.nodes[i - 1] : (w.closed ? w.nodes[w.nodes.length - 1] : null)
          const next = i < w.nodes.length - 1 ? w.nodes[i + 1] : (w.closed ? w.nodes[0] : null)
          if (prev && next) {
            const dx = next.p.x - prev.p.x, dy = next.p.y - prev.p.y
            const len = Math.hypot(dx, dy)
            if (len > 0) {
              n.cpOut = { x: n.p.x + (dx / len) * 30, y: n.p.y + (dy / len) * 30 }
              n.cpIn = { x: n.p.x - (dx / len) * 30, y: n.p.y - (dy / len) * 30 }
            }
          } else {
            n.cpOut = { x: n.p.x + 30, y: n.p.y }
            n.cpIn = { x: n.p.x - 30, y: n.p.y }
          }
        } else if (n.cpIn && n.cpOut) {
          // Broken tangent → symmetric; symmetric → corner.
          const dxIn = n.p.x - n.cpIn.x, dyIn = n.p.y - n.cpIn.y
          const dxOut = n.cpOut.x - n.p.x, dyOut = n.cpOut.y - n.p.y
          if (Math.hypot(dxIn - dxOut, dyIn - dyOut) > 1) n.cpIn = { x: n.p.x - dxOut, y: n.p.y - dyOut }
          else { n.cpIn = undefined; n.cpOut = undefined }
        } else {
          n.cpIn = undefined; n.cpOut = undefined
        }
        return changed(ed, w)
      }
    }
  }

  const hit = hitWall(ed.doc.walls, pt, WALL_HIT)
  if (hit && hit.seg.nodeIdx !== undefined) {
    const attached = ed.portalsOnWalls()
    cutWallAt(ed.doc.walls, hit.wallIndex, hit.seg.nodeIdx, newId)
    ed.dropDetachedPortals(attached)
    if (ed.state.sel.wallItem?.wallId === hit.wall.id) ed.setSel({ wallItem: null })
    ed.draw()
    ed.snapshot()
  }
}

function changed(ed: Editor, w: { _segsCache?: unknown }) {
  w._segsCache = undefined
  ed.draw()
  ed.snapshot()
}

// Delete key: removes the selected node, edge or wall (and doors on it).
export function deleteSelection(ed: Editor) {
  const item = ed.state.sel.wallItem
  if (!item) return
  const walls = ed.doc.walls
  const wIdx = walls.findIndex(w => w.id === item.wallId)
  if (wIdx >= 0) {
    const attached = ed.portalsOnWalls()
    const w = walls[wIdx]
    if (item.type === 'node' && item.index !== undefined) {
      w.nodes.splice(item.index, 1)
      w._segsCache = undefined
      if (w.nodes.length < 2) walls.splice(wIdx, 1)
    } else if (item.type === 'edge' && item.index !== undefined) {
      cutWallAt(walls, wIdx, item.index, newId)
    } else {
      walls.splice(wIdx, 1)
    }
    ed.dropDetachedPortals(attached)
  }
  ed.setSel({ wallItem: null })
  ed.draw()
}
