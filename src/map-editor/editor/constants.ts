import type { FloorType, LayerFlat, ToolType } from '../types'

export const TILE_SIZE = 50
export const DEFAULT_W = 20
export const DEFAULT_H = 20
export const MAX_GRID = 100
export const MAX_HISTORY = 50

// View zoom, in screen pixels per map pixel.
export const MIN_ZOOM = 0.1
export const MAX_ZOOM = 8

// Pointer hit radii, in map pixels.
export const LIGHT_RADIUS = TILE_SIZE * 0.4   // drawn gizmo
export const LIGHT_HIT = 16
export const NODE_HIT = 8
export const WALL_HIT = 8
export const PORTAL_HIT = 20
export const MARKER_HIT = 12
export const NODE_SNAP = 15                    // pen snaps to existing nodes within this
// A portal "belongs" to a wall when its centre lies this close to the wall's geometry.
export const PORTAL_ON_WALL_DIST = 2

// Roll20's native grid is 70px per square; the editor itself always works at TILE_SIZE.
export const EXPORT_PPG_OPTIONS = [50, 70, 100, 140]
export const DEFAULT_EXPORT_PPG = 70

export const DEFAULT_LIGHT = { range: 5, intensity: 1.0, color: '#ffddaa', shadows: true }

export const FLOOR_COLORS: Record<FloorType, string> = {
  empty: '#ffffff', stone: '#b8b8b8', wood: '#c8a46e',
  grass: '#7cb87c', water: '#5b9bd5', sand: '#d4b483', dirt: '#a0785a',
}

export const EDGE_TOOLS: { type: ToolType; label: string; swatch: string }[] = [
  { type: 'wall',   label: 'Wall (Pen)', swatch: '#333333' },
  { type: 'room',   label: 'Room',   swatch: '#64748b' },
  { type: 'select', label: 'Select', swatch: '#aaaaaa' },
  { type: 'door',   label: 'Door',   swatch: '#8b4513' },
  { type: 'window', label: 'Window', swatch: '#87ceeb' },
  { type: 'light',  label: 'Light',  swatch: '#ffd700' },
  { type: 'zone',   label: 'Zone',   swatch: '#a855f7' },
  { type: 'marker', label: 'Marker', swatch: '#22c55e' },
  { type: 'stamp',  label: 'Stamp',  swatch: '#b98552' },
  { type: 'eraser', label: 'Eraser', swatch: 'transparent' },
]

export const FLOOR_TOOLS: { type: FloorType; label: string }[] = [
  { type: 'empty', label: 'Empty' }, { type: 'stone', label: 'Stone' },
  { type: 'wood',  label: 'Wood'  }, { type: 'grass', label: 'Grass' },
  { type: 'water', label: 'Water' }, { type: 'sand',  label: 'Sand'  },
  { type: 'dirt',  label: 'Dirt'  },
]

// The base layer is created filled with the "empty" floor colour.
export const BASE_LAYER_ID = 'layer-1'
export const defaultLayers = (): LayerFlat[] => [
  { id: BASE_LAYER_ID, name: 'Background', type: 'layer', opacity: 1, blendMode: 'source-over', visible: true, expanded: true, parentId: null },
]
