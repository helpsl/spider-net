// Shared flow data model. Everything in this folder except FlowEditor.tsx must
// stay free of DOM/React so it can also be bundled into the Roll20 Mod runtime.
// The generic graph model lives in the shared flowgraph package.

import type { FlowGraph, Vec } from 'flowgraph'
export type { Commit, FlowEdge, FlowGraph, FlowNode, ParamValue, PinRef, TraceEvent, Vec } from 'flowgraph'
export { emptyGraph } from 'flowgraph'

// Data carried on wires. 'exec' pins carry control flow, not values.
export type PinType = 'exec' | 'token' | 'number' | 'bool' | 'string'

export interface TokenRef {
  id: string
  name: string
  isPlayer: boolean
  character?: string      // name of the character the token represents
  players?: string[]      // display names of controlling players; '*' = all players
  markers?: string[]      // status marker names
}
// A token wire carries one token, or a group of them (e.g. All Player Tokens).
export type Value = number | boolean | string | TokenRef | TokenRef[] | null

export type EntityKind = 'zone' | 'marker' | 'door' | 'light'
// Entity params are stored as "kind:id" so one param can accept several kinds.
export type EntityRef = string

// Editor-side entities, in map pixel coordinates (like walls and lights).
// Stairs to another map: a Roll20 page (by name) and a marker on that page's level.
export interface StairsTarget { page: string; marker: string }
export interface ZoneEntity { id: string; name: string; x: number; y: number; w: number; h: number; stairs?: StairsTarget }
export interface MarkerEntity { id: string; name: string; x: number; y: number }

// Self-contained level handed to the runtime. All coordinates are in grid squares
// so the Roll20 side can map them onto whatever size the map image was placed at.
export interface FlowLevel {
  format: 'r20-flow'
  version: 1
  grid: { w: number; h: number }
  zones: { id: string; name: string; x: number; y: number; w: number; h: number; stairs?: StairsTarget }[]
  markers: { id: string; name: string; x: number; y: number }[]
  // kind: what the editor drew. UVTT can't say, so Roll20 imports every portal
  // as one type and the runtime converts the rest on load. The other settings
  // are also ones UVTT can't carry; the runtime applies them on load. All are
  // absent in older exports.
  doors: {
    id: string; name: string; a: Vec; b: Vec; kind?: 'door' | 'window'
    open?: boolean; locked?: boolean
    secret?: boolean      // doors only
    shuttered?: boolean   // windows only
    color?: string
  }[]
  // Radii in grid squares: range = dim (outer) radius, bright <= range.
  lights: {
    id: string; name: string; x: number; y: number
    range?: number; bright?: number; color?: string
    dimOpacity?: number   // 0-1, darkness left in dim light
    on?: boolean
    brightCone?: FlowCone; dimCone?: FlowCone   // absent = all round
  }[]
  // Walls that aren't plain walls, as drawn (curves flattened). One-way walls
  // let sight through from the right-hand side of each a→b step (y down) to the
  // left; reversed swaps that. Points stay in drawn order either way.
  walls?: { kind: 'oneWay' | 'transparent'; reversed?: boolean; points: Vec[] }[]
  page?: FlowPage
  graph: FlowGraph
}

// Degrees: `angle` wide, centred on `facing` (0 = north/up, clockwise).
export interface FlowCone { angle: number; facing: number }
export interface FlowPage { dynamicLighting: boolean; explorer: boolean; daylight: boolean; daylightOpacity: number; restrictMove: boolean }

export type FlowEvent =
  | { type: 'start' }
  | { type: 'enterZone'; zone: string; token: TokenRef }
  | { type: 'exitZone'; zone: string; token: TokenRef }
  | { type: 'door'; door: string; open: boolean }
  | { type: 'command'; name: string; token: TokenRef | null }

export type DoorOp = 'open' | 'close' | 'toggle' | 'lock' | 'unlock'
export type LightOp = 'on' | 'off' | 'toggle'

// Everything the interpreter needs from the outside world. The editor preview and
// the Roll20 Mod each implement this; the interpreter never touches either directly.
export interface FlowHost {
  teleport(token: TokenRef, to: Vec): void            // grid coordinates
  setDoor(doorId: string, op: DoorOp): void
  setLight(lightId: string, op: LightOp): void
  // asCharacter: speak as that Roll20 character (name and avatar in chat).
  say(text: string, to: 'all' | 'gm', asCharacter?: string): void
  playSound(track: string, play: boolean): void
  now(): number                                       // ms
  setTimeout(fn: () => void, ms: number): void
  random?(): number
  playerTokens(): TokenRef[]                          // every player-controlled token on the level
  // Moves the token to a marker on another map (Roll20 page); `slot` spreads a group.
  moveToMap(token: TokenRef, to: StairsTarget, slot: number): void
  // Roll20 daylight mode; brightness 0-1, undefined keeps the current one.
  setDaylight(on: boolean | 'toggle', brightness?: number): void
  // Gives the token's players (or everyone) access to a character sheet, e.g. a
  // Treasure sheet, and sends them a link that opens it.
  openSheet(character: string, token: TokenRef | null, who: 'token' | 'all'): void
}

// Persistent interpreter state; plain JSON so the Mod can keep it in `state`.
export interface RuntimeState {
  vars: Record<string, number>
  nodes: Record<string, Record<string, number | boolean>>
  disabledZones: string[]
}

export const emptyRuntimeState = (): RuntimeState => ({ vars: {}, nodes: {}, disabledZones: [] })
