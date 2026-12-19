import { computeWallSegs, refreshWallCache, type Seg } from '../lighting'
import type { Light, Point, VectorPortal, Wall } from '../types'
import { LIGHT_HIT, PORTAL_HIT, PORTAL_ON_WALL_DIST } from './constants'

export const distSq = (a: Point, b: Point) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2

// Closest point to p on segment a→b (a degenerate segment projects onto a).
export function projectOnSegment(p: Point, a: Point, b: Point): Point {
  const l2 = (a.x - b.x) ** 2 + (a.y - b.y) ** 2
  let t = ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / (l2 || 1)
  t = Math.max(0, Math.min(1, t))
  return { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) }
}

export interface WallHit { wall: Wall; wallIndex: number; seg: Seg }

// First wall segment (in wall order) passing within `radius` of p. `inclusive`
// counts a point exactly at the radius as a hit. Uses each wall's cached segments
// unless told otherwise.
export function hitWall(
  walls: Wall[], p: Point, radius: number,
  opts: { inclusive?: boolean; segsOf?: (w: Wall) => Seg[] } = {},
): WallHit | null {
  const segsOf = opts.segsOf ?? refreshWallCache
  const r2 = radius * radius
  for (let i = 0; i < walls.length; i++) {
    for (const seg of segsOf(walls[i])) {
      const d = distSq(p, projectOnSegment(p, seg.a, seg.b))
      if (opts.inclusive ? d <= r2 : d < r2) return { wall: walls[i], wallIndex: i, seg }
    }
  }
  return null
}

// Nearest point on any wall within 20px, with the wall's direction there. Used
// to snap doors/windows and wall nodes onto existing walls.
export function nearestWallPoint(walls: Wall[], p: Point): { x: number; y: number; angle: number } | null {
  let minD = Infinity
  let best: { x: number; y: number; angle: number } | null = null
  for (const w of walls) {
    for (const s of computeWallSegs(w)) {
      if ((s.a.x - s.b.x) ** 2 + (s.a.y - s.b.y) ** 2 === 0) continue
      const q = projectOnSegment(p, s.a, s.b)
      const d = distSq(p, q)
      if (d < minD) { minD = d; best = { x: q.x, y: q.y, angle: Math.atan2(s.b.y - s.a.y, s.b.x - s.a.x) } }
    }
  }
  return minD < 400 ? best : null
}

export const pointOnWalls = (walls: Wall[], p: Point) =>
  hitWall(walls, p, PORTAL_ON_WALL_DIST, { inclusive: true, segsOf: computeWallSegs }) !== null

export const findLight = (lights: Light[], p: Point): Light | undefined =>
  lights.find(l => distSq(l, p) < LIGHT_HIT ** 2)

export const findPortal = (portals: VectorPortal[], p: Point): VectorPortal | undefined =>
  portals.find(q => distSq(p, q) < PORTAL_HIT ** 2)

// Appends a wall's outline (lines and cubic curves) to the current path.
export function traceWallPath(ctx: CanvasPath, wall: Wall) {
  const nodes = wall.nodes
  if (nodes.length === 0) return
  ctx.moveTo(nodes[0].p.x, nodes[0].p.y)
  for (let i = 0; i < nodes.length - (wall.closed ? 0 : 1); i++) {
    const n1 = nodes[i]
    const n2 = nodes[(i + 1) % nodes.length]
    if (!n1.cpOut && !n2.cpIn) {
      ctx.lineTo(n2.p.x, n2.p.y)
    } else {
      const p1 = n1.cpOut || n1.p
      const p2 = n2.cpIn || n2.p
      ctx.bezierCurveTo(p1.x, p1.y, p2.x, p2.y, n2.p.x, n2.p.y)
    }
  }
  if (wall.closed) ctx.closePath()
}

// Removes segment `idx` (between node idx and idx+1) of walls[wallIndex]: a closed
// wall opens up there; an open wall is cut in two, the second half becoming a new
// wall at the end of the list. Pieces shorter than two nodes are dropped.
export function cutWallAt(walls: Wall[], wallIndex: number, idx: number, makeId: () => number) {
  const wall = walls[wallIndex]
  if (wall.closed) {
    wall.closed = false
    wall.nodes = [...wall.nodes.slice(idx + 1), ...wall.nodes.slice(0, idx + 1)]
    wall._segsCache = undefined
    return
  }
  const first = wall.nodes.slice(0, idx + 1)
  const rest = wall.nodes.slice(idx + 1)
  if (first.length >= 2) { wall.nodes = first; wall._segsCache = undefined }
  else walls.splice(wallIndex, 1)
  if (rest.length >= 2) walls.push({ id: makeId(), nodes: rest, closed: false })
}

// Room/Shape tool outlines.
export type OutlineShape = 'rect' | 'ellipse' | 'polygon'

// rect/ellipse: points are the two dragged corners; polygon: the corners so far.
export interface OutlineDraft { shape: OutlineShape; points: Point[]; dragging: boolean }

// Adds the outline to the current path on ctx.
export function traceOutline(ctx: CanvasPath, shape: OutlineShape, points: Point[], toPointer?: Point) {
  if (shape === 'polygon') {
    points.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))
    if (toPointer) ctx.lineTo(toPointer.x, toPointer.y)
    ctx.closePath()
    return
  }
  const [a, b] = points
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y), w = Math.abs(b.x - a.x), h = Math.abs(b.y - a.y)
  if (shape === 'rect') ctx.rect(x, y, w, h)
  else ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2)
}
