import type { Point } from '../../types'
import { TILE_SIZE } from '../constants'
import type { Editor } from '../Editor'
import { STAMP_KINDS, stampContains, type Stamp } from '../stamps'

// Stamp tool: click to place the chosen prop, drag to move, right-click or Delete
// to remove, R to rotate, arrow keys to nudge. Centres snap to half squares
// unless snapping is off or Shift/Alt is held.

const HALF = TILE_SIZE / 2
const snapHalf = (v: number, free: boolean) => free ? v : Math.round(v / HALF) * HALF
const isFree = (ed: Editor, noSnapKey: boolean) => noSnapKey || !ed.state.stampSnap

export const stampAt = (ed: Editor, p: Point): Stamp | undefined =>
  [...ed.doc.stamps].reverse().find(s => stampContains(s, p))

export function mouseDown(ed: Editor, pt: Point, noSnapKey: boolean) {
  const free = isFree(ed, noSnapKey)
  const hit = stampAt(ed, pt)
  if (hit) {
    ed.setSel({ stampId: hit.id })
    ed.dragStamp = { id: hit.id, ox: pt.x, oy: pt.y, sx: hit.x, sy: hit.y, moved: false }
    ed.draw()
    return
  }
  const def = STAMP_KINDS.find(k => k.kind === ed.state.stamp)!
  const s: Stamp = {
    id: `stamp-${crypto.randomUUID().slice(0, 8)}`, kind: def.kind,
    x: snapHalf(pt.x, free), y: snapHalf(pt.y, free), w: def.w, h: def.h, rotation: 0,
    seed: Math.floor(Math.random() * 1e9),
  }
  ed.doc.stamps = [...ed.doc.stamps, s]
  ed.setSel({ stampId: s.id })
  ed.dragStamp = { id: s.id, ox: pt.x, oy: pt.y, sx: s.x, sy: s.y, moved: true }
  ed.draw()
}

export function drag(ed: Editor, pt: Point, noSnapKey: boolean) {
  const free = isFree(ed, noSnapKey)
  const d = ed.dragStamp!
  const s = ed.doc.stamps.find(s => s.id === d.id)
  if (!s) return
  s.x = snapHalf(d.sx + pt.x - d.ox, free)
  s.y = snapHalf(d.sy + pt.y - d.oy, free)
  if (s.x !== d.sx || s.y !== d.sy) d.moved = true
  ed.draw()
}

export function finishDrag(ed: Editor): boolean {
  const d = ed.dragStamp
  if (!d) return false
  ed.dragStamp = null
  if (d.moved) ed.snapshot()
  ed.touch()
  return true
}

export function deleteStamp(ed: Editor, id: string) {
  ed.doc.stamps = ed.doc.stamps.filter(s => s.id !== id)
  if (ed.state.sel.stampId === id) ed.setSel({ stampId: null })
  ed.draw()
  ed.snapshot()
}

// Moves the selected stamp by (dx, dy) map pixels.
export function nudgeSelected(ed: Editor, dx: number, dy: number) {
  const s = ed.doc.stamps.find(s => s.id === ed.state.sel.stampId)
  if (!s) return
  s.x += dx; s.y += dy
  ed.touch()
  ed.draw()
  ed.scheduleSnapshot()
}

export function rotateSelected(ed: Editor, degrees: number) {
  const s = ed.doc.stamps.find(s => s.id === ed.state.sel.stampId)
  if (!s) return
  s.rotation = ((s.rotation + degrees) % 360 + 360) % 360
  ed.touch()
  ed.draw()
  ed.scheduleSnapshot()
}
