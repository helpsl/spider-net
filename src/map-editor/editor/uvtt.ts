import { buildBlockingSegs, chainSegs, getPortalPoints } from '../lighting'
import type { UVTT, Wall } from '../types'
import { TILE_SIZE } from './constants'
import type { MapDoc } from './doc'

// UVTT (Dungeondraft) colours are 8-digit ARGB hex without '#', e.g. "ffffddaa".
export const toUvttColor = (hex: string) => 'ff' + hex.replace('#', '').toLowerCase()

// Universal VTT export. `walls` should include any in-progress wall so the export
// matches what is drawn; `imageB64` is the rendered map (PNG, base64, no prefix).
export function buildUvtt(doc: MapDoc, walls: Wall[], imageB64: string, pixelsPerGrid: number): UVTT {
  const W = doc.gridW, H = doc.gridH
  const g = (v: number) => v / TILE_SIZE
  const uvtt: UVTT = {
    format: 0.2,
    resolution: { map_origin: { x: 0, y: 0 }, map_size: { x: W, y: H }, pixels_per_grid: pixelsPerGrid },
    line_of_sight: [], portals: [], lights: [],
    environment: { baked_lighting: false, ambient_light: toUvttColor(doc.ambient) },
    image: imageB64,
  }

  // Walls with gaps where doors/windows are (those are exported as portals),
  // joined into one polyline per continuous run.
  const segs = buildBlockingSegs(walls, doc.portals, W, H, false)
  for (const line of chainSegs(segs)) uvtt.line_of_sight.push(line.map(pt => ({ x: g(pt.x), y: g(pt.y) })))

  for (const p of doc.portals) {
    // Same endpoints the editor draws, so exported doors sit where they appear.
    const { p1, p2 } = getPortalPoints(p, walls)
    uvtt.portals.push({
      position: { x: g(p.x), y: g(p.y) },
      bounds: [{ x: g(p1.x), y: g(p1.y) }, { x: g(p2.x), y: g(p2.y) }],
      closed: p.closed,
    })
  }

  for (const l of doc.lights) {
    uvtt.lights.push({ position: { x: g(l.x), y: g(l.y) }, range: l.range, intensity: l.intensity, color: toUvttColor(l.color), shadows: l.shadows !== false })
  }
  return uvtt
}
