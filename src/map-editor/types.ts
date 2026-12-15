export type FloorType = 'empty' | 'stone' | 'wood' | 'grass' | 'water' | 'sand' | 'dirt'
export type ToolType  = 'wall' | 'select' | 'door' | 'window' | 'light' | 'eraser' | 'paint'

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
  _segsCache?: { a: Point; b: Point }[]
}

export interface VectorPortal {
  id: number
  x: number
  y: number
  angle: number
  width: number
  type: 'door' | 'window'
  closed: boolean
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
}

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
