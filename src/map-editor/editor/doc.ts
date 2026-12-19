import { emptyGraph, type FlowGraph, type MarkerEntity, type ZoneEntity } from '../flow/types'
import type { LayerFlat, Light, VectorPortal, Wall } from '../types'
import { DEFAULT_H, DEFAULT_W, defaultLayers } from './constants'
import type { Stamp } from './stamps'

// Everything that makes up a map, apart from layer rasters (see LayerStore).
// Coordinates are map pixels at TILE_SIZE per grid square.
export interface MapDoc {
  gridW: number
  gridH: number
  walls: Wall[]
  portals: VectorPortal[]
  lights: Light[]
  zones: ZoneEntity[]
  markers: MarkerEntity[]
  layers: LayerFlat[]
  ambient: string
  flow: FlowGraph
  wallShadow: WallShadow
  stamps: Stamp[]
  page: PageSettings
}

// Soft shadow cast around walls (baked into the exported image too).
export interface WallShadow { on: boolean; size: number; opacity: number }
export const DEFAULT_WALL_SHADOW: WallShadow = { on: true, size: 18, opacity: 0.9 }
// Maps saved before wall shadows existed keep their original look.
export const LEGACY_WALL_SHADOW: WallShadow = { ...DEFAULT_WALL_SHADOW, on: false }

// Roll20 page settings, applied by the Mod on load.
export interface PageSettings {
  dynamicLighting: boolean
  explorer: boolean          // explorer mode: explored areas stay revealed
  daylight: boolean
  daylightOpacity: number    // 0-1
  restrictMove: boolean      // walls stop player tokens
}
export const DEFAULT_PAGE: PageSettings = { dynamicLighting: true, explorer: false, daylight: false, daylightOpacity: 1, restrictMove: true }

export const createDoc = (): MapDoc => ({
  gridW: DEFAULT_W, gridH: DEFAULT_H,
  walls: [], portals: [], lights: [], zones: [], markers: [],
  layers: defaultLayers(), ambient: '#000000', flow: emptyGraph(),
  wallShadow: { ...DEFAULT_WALL_SHADOW },
  stamps: [],
  page: { ...DEFAULT_PAGE },
})

export const wallsForSave = (walls: Wall[]) => walls.map(w => ({ ...w, _segsCache: undefined }))

// Undo snapshot of the vector state. Key order is part of the format: equal
// states must serialise identically so no-op snapshots are recognised.
export const serializeVector = (d: MapDoc) => JSON.stringify({
  gw: d.gridW, gh: d.gridH,
  layers: d.layers, a: d.ambient,
  l: d.lights, p: d.portals,
  w: wallsForSave(d.walls),
  z: d.zones, m: d.markers, g: d.flow,
  ws: d.wallShadow, st: d.stamps, pg: d.page,
})

export function deserializeVector(vec: string): MapDoc {
  const s = JSON.parse(vec)
  return {
    gridW: s.gw, gridH: s.gh,
    walls: s.w, portals: s.p, lights: s.l,
    zones: s.z ?? [], markers: s.m ?? [],
    layers: s.layers, ambient: s.a, flow: s.g ?? emptyGraph(),
    wallShadow: s.ws ?? { ...LEGACY_WALL_SHADOW },
    stamps: s.st ?? [],
    page: { ...DEFAULT_PAGE, ...s.pg },
  }
}
