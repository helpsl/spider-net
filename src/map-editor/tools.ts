import type { FloorType, ToolType } from './types'

// What the page's markup and the editor both need to know.

export const TILE_SIZE = 50
export const DEFAULT_W = 20
export const DEFAULT_H = 20

export const FLOOR_COLORS: Record<FloorType, string> = {
  empty: '#ffffff', stone: '#b8b8b8', wood: '#c8a46e',
  grass: '#7cb87c', water: '#5b9bd5', sand: '#d4b483', dirt: '#a0785a',
}

export const EDGE_TOOLS: { type: ToolType; label: string; swatch: string }[] = [
  { type: 'wall',   label: 'Wall (Pen)', swatch: '#333333' },
  { type: 'select', label: 'Select', swatch: '#aaaaaa' },
  { type: 'door',   label: 'Door',   swatch: '#8b4513' },
  { type: 'window', label: 'Window', swatch: '#87ceeb' },
  { type: 'light',  label: 'Light',  swatch: '#ffd700' },
  { type: 'eraser', label: 'Eraser', swatch: 'transparent' },
]

export const FLOOR_TOOLS: { type: FloorType; label: string }[] = [
  { type: 'empty', label: 'Empty' }, { type: 'stone', label: 'Stone' },
  { type: 'wood',  label: 'Wood'  }, { type: 'grass', label: 'Grass' },
  { type: 'water', label: 'Water' }, { type: 'sand',  label: 'Sand'  },
  { type: 'dirt',  label: 'Dirt'  },
]

export const BLEND_MODES = [
  'source-over', 'multiply', 'screen', 'overlay', 'darken', 'lighten',
  'color-dodge', 'color-burn', 'hard-light', 'soft-light', 'difference',
  'exclusion', 'hue', 'saturation', 'color', 'luminosity'
] as const
