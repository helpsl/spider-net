import { emptyGraph } from '../flow/types'
import type { FloorType, LayerFlat, Light } from '../types'
import { DEFAULT_H, DEFAULT_LIGHT, DEFAULT_W, defaultLayers } from './constants'
import { DEFAULT_PAGE, LEGACY_WALL_SHADOW, wallsForSave, type MapDoc } from './doc'

// Saved map file (.r20map.json). Version history: v1–v4 stored the floor as a
// grid of floor types or a single image; v5 added layers; v6 added zones,
// markers and the flow graph; later v6 files may add stamps and wallShadow
// (older readers ignore them); v7 added Roll20 settings: page, door lock/secret/
// colour, wall barrier types and light bright/dim/cone settings (all optional, so
// v6 files load unchanged).
export const MAP_FILE_VERSION = 7

export function buildMapFile(doc: MapDoc, rasters: Record<string, string>) {
  return {
    version: MAP_FILE_VERSION, gridW: doc.gridW, gridH: doc.gridH,
    layers: doc.layers,
    floor: rasters,
    lights: doc.lights,
    ambientColor: doc.ambient,
    portals: doc.portals,
    walls: wallsForSave(doc.walls),
    zones: doc.zones,
    markers: doc.markers,
    flow: doc.flow,
    wallShadow: doc.wallShadow,
    stamps: doc.stamps,
    page: doc.page,
  }
}

export type FloorData =
  | { kind: 'layers'; rasters: Record<string, string> }   // v5+: PNG per layer
  | { kind: 'image'; url: string }                        // single background image
  | { kind: 'cells'; cells: FloorType[][] }               // oldest: floor type per cell
  | { kind: 'none' }

// Parses a saved map; throws on malformed JSON. Missing fields get defaults.
export function parseMapFile(text: string): { doc: MapDoc; floor: FloorData } {
  const d = JSON.parse(text)
  const layers: LayerFlat[] = d.layers ?? defaultLayers()
  const doc: MapDoc = {
    gridW: d.gridW ?? DEFAULT_W, gridH: d.gridH ?? DEFAULT_H,
    lights: ((d.lights ?? []) as Light[]).map(l => ({ ...DEFAULT_LIGHT, ...l })),
    portals: d.portals ?? [],
    walls: d.walls ?? [],
    zones: d.zones ?? [],
    markers: d.markers ?? [],
    flow: d.flow ?? emptyGraph(),
    ambient: d.ambientColor ?? '#000000',
    wallShadow: d.wallShadow ?? { ...LEGACY_WALL_SHADOW },
    stamps: d.stamps ?? [],
    page: { ...DEFAULT_PAGE, ...d.page },
    layers,
  }
  const f = d.floor
  const floor: FloorData =
    f && typeof f === 'object' && !Array.isArray(f) ? { kind: 'layers', rasters: f }
    : f && typeof f === 'string' ? { kind: 'image', url: f }
    : f && Array.isArray(f) ? { kind: 'cells', cells: f }
    : { kind: 'none' }
  return { doc, floor }
}
