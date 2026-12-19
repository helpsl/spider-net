import type { MarkerEntity, ZoneEntity } from '../../flow/types'
import type { Point } from '../../types'
import { MARKER_HIT, TILE_SIZE } from '../constants'
import type { Editor } from '../Editor'
import { distSq } from '../geometry'

// Zones snap to whole grid cells and markers to cell centres; Alt places freely.

const nextName = (base: string, list: { name: string }[]) => {
  let i = list.length + 1
  while (list.some(e => e.name === `${base} ${i}`)) i++
  return `${base} ${i}`
}

const hitZone = (ed: Editor, p: Point) =>
  [...ed.doc.zones].reverse().find(z => p.x >= z.x && p.x <= z.x + z.w && p.y >= z.y && p.y <= z.y + z.h)
const hitMarker = (ed: Editor, p: Point) => ed.doc.markers.find(m => distSq(p, m) < MARKER_HIT ** 2)
const snapDelta = (d: number, free: boolean) => free ? d : Math.round(d / TILE_SIZE) * TILE_SIZE
const shortId = (prefix: string) => `${prefix}-${crypto.randomUUID().slice(0, 8)}`

export function mouseDown(ed: Editor, tool: 'zone' | 'marker', pt: Point, free: boolean) {
  const sel = ed.state.sel.entity
  if (tool === 'zone') {
    const selected = sel?.kind === 'zone' ? ed.doc.zones.find(z => z.id === sel.id) : undefined
    if (selected && Math.abs(pt.x - (selected.x + selected.w)) < 9 && Math.abs(pt.y - (selected.y + selected.h)) < 9) {
      ed.dragEntity = { kind: 'zone', id: selected.id, mode: 'resize', ox: pt.x, oy: pt.y, start: { ...selected } }
      return
    }
    const hit = hitZone(ed, pt)
    if (hit) {
      ed.setSel({ entity: { kind: 'zone', id: hit.id } })
      ed.dragEntity = { kind: 'zone', id: hit.id, mode: 'move', ox: pt.x, oy: pt.y, start: { ...hit } }
    } else {
      const z: ZoneEntity = { id: shortId('zone'), name: nextName('Zone', ed.doc.zones), x: pt.x, y: pt.y, w: 0, h: 0 }
      ed.doc.zones = [...ed.doc.zones, z]
      ed.setSel({ entity: { kind: 'zone', id: z.id } })
      ed.dragEntity = { kind: 'zone', id: z.id, mode: 'create', ox: pt.x, oy: pt.y, start: { ...z } }
      drag(ed, pt, free)
    }
  } else {
    const hit = hitMarker(ed, pt)
    if (hit) {
      ed.setSel({ entity: { kind: 'marker', id: hit.id } })
      ed.dragEntity = { kind: 'marker', id: hit.id, mode: 'move', ox: pt.x, oy: pt.y, start: { x: hit.x, y: hit.y, w: 0, h: 0 } }
    } else {
      const x = free ? pt.x : (Math.floor(pt.x / TILE_SIZE) + 0.5) * TILE_SIZE
      const y = free ? pt.y : (Math.floor(pt.y / TILE_SIZE) + 0.5) * TILE_SIZE
      const m: MarkerEntity = { id: shortId('marker'), name: nextName('Marker', ed.doc.markers), x, y }
      ed.doc.markers = [...ed.doc.markers, m]
      ed.setSel({ entity: { kind: 'marker', id: m.id } })
      ed.dragEntity = { kind: 'marker', id: m.id, mode: 'move', ox: pt.x, oy: pt.y, start: { x, y, w: 0, h: 0 } }
    }
  }
  ed.draw()
}

export function drag(ed: Editor, pt: Point, free: boolean) {
  const d = ed.dragEntity
  if (!d) return
  if (d.kind === 'marker') {
    const m = ed.doc.markers.find(m => m.id === d.id)
    if (m) { m.x = d.start.x + snapDelta(pt.x - d.ox, free); m.y = d.start.y + snapDelta(pt.y - d.oy, free) }
  } else {
    const z = ed.doc.zones.find(z => z.id === d.id)
    if (!z) return
    if (d.mode === 'move') {
      z.x = d.start.x + snapDelta(pt.x - d.ox, free); z.y = d.start.y + snapDelta(pt.y - d.oy, free)
    } else if (d.mode === 'resize') {
      const min = free ? 5 : TILE_SIZE
      z.w = Math.max(min, d.start.w + snapDelta(pt.x - d.ox, free))
      z.h = Math.max(min, d.start.h + snapDelta(pt.y - d.oy, free))
    } else if (free) {
      z.x = Math.min(d.ox, pt.x); z.y = Math.min(d.oy, pt.y); z.w = Math.abs(pt.x - d.ox); z.h = Math.abs(pt.y - d.oy)
    } else {
      // Cover every cell between the press and the pointer; a plain click makes one cell.
      const cx0 = Math.floor(d.ox / TILE_SIZE), cy0 = Math.floor(d.oy / TILE_SIZE)
      const cx1 = Math.floor(pt.x / TILE_SIZE), cy1 = Math.floor(pt.y / TILE_SIZE)
      z.x = Math.min(cx0, cx1) * TILE_SIZE; z.y = Math.min(cy0, cy1) * TILE_SIZE
      z.w = (Math.abs(cx1 - cx0) + 1) * TILE_SIZE; z.h = (Math.abs(cy1 - cy0) + 1) * TILE_SIZE
    }
  }
  ed.draw()
}

// Ends a zone/marker drag; returns false if none was in progress.
export function finishDrag(ed: Editor): boolean {
  const d = ed.dragEntity
  if (!d) return false
  ed.dragEntity = null
  if (d.kind === 'zone' && d.mode === 'create') {
    const z = ed.doc.zones.find(z => z.id === d.id)
    if (z && (z.w < 5 || z.h < 5)) {
      ed.doc.zones = ed.doc.zones.filter(q => q.id !== d.id)
      ed.setSel({ entity: null })
    }
  }
  ed.draw(); ed.snapshot(); ed.touch()
  return true
}

export function deleteSelected(ed: Editor) {
  const sel = ed.state.sel.entity
  if (!sel) return
  if (sel.kind === 'zone') ed.doc.zones = ed.doc.zones.filter(z => z.id !== sel.id)
  else ed.doc.markers = ed.doc.markers.filter(m => m.id !== sel.id)
  ed.setSel({ entity: null })
  ed.draw(); ed.snapshot()
}
