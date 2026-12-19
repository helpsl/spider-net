import { chainSegs, getPortalPoints, refreshWallCache } from '../lighting'
import { lightBright, type Light, type VectorPortal, type Wall } from '../types'
import type { FlowGraph, FlowLevel, FlowPage, MarkerEntity, ZoneEntity } from './types'

export const portalLabel = (p: VectorPortal, index: number) =>
  p.name || `${p.type === 'door' ? 'Door' : 'Window'} ${index + 1}`
export const lightLabel = (l: Light, index: number) => l.name || `Light ${index + 1}`

// Snapshot of the editor state as the runtime sees it: grid-unit coordinates,
// doors/windows as the endpoints actually drawn, and a copy of the graph.
export function buildFlowLevel(s: {
  gridW: number; gridH: number; tile: number
  zones: ZoneEntity[]; markers: MarkerEntity[]
  portals: VectorPortal[]; lights: Light[]; walls: Wall[]
  page?: FlowPage
  graph: FlowGraph
}): FlowLevel {
  const g = (v: number) => v / s.tile
  return {
    format: 'r20-flow',
    version: 1,
    grid: { w: s.gridW, h: s.gridH },
    zones: s.zones.map(z => ({ id: z.id, name: z.name, x: g(z.x), y: g(z.y), w: g(z.w), h: g(z.h), ...(z.stairs ? { stairs: { ...z.stairs } } : {}) })),
    markers: s.markers.map(m => ({ id: m.id, name: m.name, x: g(m.x), y: g(m.y) })),
    doors: s.portals.map((p, i) => {
      const { p1, p2 } = getPortalPoints(p, s.walls)
      return {
        id: String(p.id), name: portalLabel(p, i), a: { x: g(p1.x), y: g(p1.y) }, b: { x: g(p2.x), y: g(p2.y) }, kind: p.type,
        open: !p.closed, locked: !!p.locked, color: p.color,
        ...(p.type === 'door' ? { secret: !!p.secret } : { shuttered: !!p.shuttered }),
      }
    }),
    lights: s.lights.map((l, i) => ({
      id: String(l.id), name: lightLabel(l, i), x: g(l.x), y: g(l.y),
      range: l.range, bright: lightBright(l), color: l.color, dimOpacity: l.dimOpacity, on: l.on !== false,
      brightCone: l.brightCone && { ...l.brightCone }, dimCone: l.dimCone && { ...l.dimCone },
    })),
    walls: s.walls.flatMap(w => {
      const kind = w.barrier ?? 'wall'
      if (kind === 'wall') return []
      return chainSegs(refreshWallCache(w)).map(line => ({
        kind, ...(kind === 'oneWay' && w.reversed ? { reversed: true } : {}), points: line.map(p => ({ x: g(p.x), y: g(p.y) })),
      }))
    }),
    page: s.page && { ...s.page },
    graph: s.graph,
  }
}
