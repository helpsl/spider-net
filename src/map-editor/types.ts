export type FloorType = 'empty' | 'stone' | 'wood' | 'grass' | 'water' | 'sand' | 'dirt'
export type ToolType  = 'wall' | 'select' | 'door' | 'window' | 'light' | 'eraser' | 'paint' | 'zone' | 'marker' | 'room' | 'shape' | 'stamp'

export interface Point { x: number; y: number }

export interface WallNode {
  p: Point
  cpIn?: Point
  cpOut?: Point
}

export interface Wall {
  id: number
  nodes: WallNode[]
  closed: boolean
  // Roll20 barrier type (absent = 'wall'). One-way walls let sight through from
  // the right-hand side of each segment (walking a→b, y down) to the left, and
  // block it from the left; `reversed` swaps the sides. Transparent walls block
  // movement only, not light or sight.
  barrier?: WallBarrier
  reversed?: boolean
  _segsCache?: { a: Point; b: Point }[]
}

export type WallBarrier = 'wall' | 'oneWay' | 'transparent'

export interface VectorPortal {
  id: number
  x: number
  y: number
  angle: number
  width: number
  type: 'door' | 'window'
  closed: boolean      // starts closed
  name?: string       // label used by the flow editor
  // Roll20 settings the UVTT file can't carry (the Mod applies them on load).
  locked?: boolean
  secret?: boolean    // doors only: hidden from players and drawn as wall in the map image
  shuttered?: boolean // windows only: shutters block sight (an unshuttered window never does)
  color?: string      // Roll20's door/window line colour
}

export const DEFAULT_PORTAL_WIDTH = 50; // TILE_SIZE


export interface Light {
  id:        number
  x:         number
  y:         number
  range:     number
  intensity: number
  color:     string
  shadows?:  boolean
  name?:     string   // label used by the flow editor
  // Roll20 light settings. `range` is the dim (outer) radius in squares.
  bright?:     number     // bright radius in squares; absent = range / 2
  dimOpacity?: number     // 0-1: how much darkness remains in dim light; absent = DEFAULT_DIM_OPACITY
  on?:         boolean    // starts on; absent = on
  brightCone?: LightCone  // absent = all round
  dimCone?:    LightCone
}

// Directional light: `angle` degrees wide, centred on `facing` (0 = up, clockwise).
export interface LightCone { angle: number; facing: number }

export const DEFAULT_DIM_OPACITY = 0.5
export const lightBright = (l: Light) => Math.min(l.range, l.bright ?? l.range / 2)

export interface UVTT {
  format: number
  resolution: {
    map_origin:      { x: number; y: number }
    map_size:        { x: number; y: number }
    pixels_per_grid: number
  }
  line_of_sight: { x: number; y: number }[][]
  portals: {
    position: { x: number; y: number }
    bounds:   { x: number; y: number }[]
    closed:   boolean
  }[]
  lights: {
    position:  { x: number; y: number }
    range:     number
    intensity: number
    color:     string
    shadows:   boolean
  }[]
  environment: {
    baked_lighting: boolean
    ambient_light:  string
  }
  image: string
}

export type BlendMode = 'source-over' | 'multiply' | 'screen' | 'overlay' | 'darken' | 'lighten' | 'color-dodge' | 'color-burn' | 'hard-light' | 'soft-light' | 'difference' | 'exclusion' | 'hue' | 'saturation' | 'color' | 'luminosity';

export interface LayerFlat {
    id: string;
    name: string;
    type: 'layer' | 'group';
    opacity: number;
    blendMode: BlendMode;
    visible: boolean;
    expanded: boolean;
    parentId: string | null;
}
