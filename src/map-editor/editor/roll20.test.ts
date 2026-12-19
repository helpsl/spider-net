import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import type { Light, VectorPortal, Wall } from '../types'
import { buildBlockingSegs, castVisibility, chainSegs } from '../lighting'
import { buildFlowLevel } from '../flow/level'
import { decodeLevel, encodeLevel } from '../flow/codec'
import { createDoc, deserializeVector, serializeVector } from './doc'
import { computeLightMap } from './lightmap'
import { buildMapFile, parseMapFile } from './mapFile'
import { buildUvtt } from './uvtt'

// Roll20 settings the UVTT file can't carry: doors, windows, wall types, light
// details and page settings.

const line = (id: number, pts: [number, number][], extra: Partial<Wall> = {}): Wall =>
  ({ id, closed: false, nodes: pts.map(([x, y]) => ({ p: { x, y } })), ...extra })

// Whether a point is inside a (star-shaped around the light) visibility polygon.
function inside(poly: { x: number; y: number }[], x: number, y: number) {
  let c = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j]
    if ((a.y > y) !== (b.y > y) && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) c = !c
  }
  return c
}

describe('Roll20 settings: saving', () => {
  const doc = createDoc()
  doc.walls = [line(1, [[0, 0], [100, 0]], { barrier: 'oneWay', reversed: true }), line(2, [[0, 50], [100, 50]], { barrier: 'transparent' })]
  doc.portals = [
    { id: 3, x: 50, y: 0, angle: 0, width: 50, type: 'door', closed: true, locked: true, secret: true, color: '#123456' },
    { id: 4, x: 50, y: 50, angle: 0, width: 50, type: 'window', closed: false, shuttered: true },
  ]
  doc.lights = [{ id: 5, x: 10, y: 10, range: 6, intensity: 1, color: '#ffffff', shadows: true, bright: 2, dimOpacity: 0.3, on: false, brightCone: { angle: 90, facing: 45 }, dimCone: { angle: 180, facing: 0 } }]
  doc.page = { dynamicLighting: false, explorer: true, daylight: true, daylightOpacity: 0.4, restrictMove: false }

  it('round-trips through undo snapshots', () => {
    const back = deserializeVector(serializeVector(doc))
    assert.deepEqual(back.walls.map(w => [w.barrier, w.reversed]), [['oneWay', true], ['transparent', undefined]])
    assert.deepEqual(back.portals, doc.portals)
    assert.deepEqual(back.lights, doc.lights)
    assert.deepEqual(back.page, doc.page)
    assert.equal(serializeVector(back), serializeVector(doc))
  })

  it('round-trips through a saved file, and old files get default page settings', () => {
    const { doc: loaded } = parseMapFile(JSON.stringify(buildMapFile(doc, {})))
    assert.deepEqual(loaded.portals, doc.portals)
    assert.deepEqual(loaded.lights, doc.lights)
    assert.deepEqual(loaded.page, doc.page)
    assert.equal(loaded.walls[0].barrier, 'oneWay')
    const old = parseMapFile(JSON.stringify({ version: 6, gridW: 5, gridH: 5 })).doc
    assert.deepEqual(old.page, createDoc().page)
  })
})

describe('Roll20 settings: wall types in lighting', () => {
  // Horizontal wall across the whole 400×400 map at y = 200, drawn left to right,
  // so its right-hand side (y down) is below it.
  const bounds = { w: 400, h: 400 }
  const wall = (extra: Partial<Wall>) => [line(1, [[0, 200], [400, 200]], extra)]
  const sees = (walls: Wall[], from: [number, number], to: [number, number]) =>
    inside(castVisibility(from[0], from[1], buildBlockingSegs(walls, [], 8, 8), bounds), to[0], to[1])

  it('normal walls block both ways', () => {
    assert.equal(sees(wall({}), [200, 300], [200, 100]), false)
    assert.equal(sees(wall({}), [200, 100], [200, 300]), false)
  })

  it('one-way walls let sight through from the right-hand side only', () => {
    assert.equal(sees(wall({ barrier: 'oneWay' }), [200, 300], [200, 100]), true, 'from below (right-hand side) it sees through')
    assert.equal(sees(wall({ barrier: 'oneWay' }), [200, 100], [200, 300]), false, 'from above it is blocked')
    assert.equal(sees(wall({ barrier: 'oneWay', reversed: true }), [200, 100], [200, 300]), true, 'reversed flips the sides')
    assert.equal(sees(wall({ barrier: 'oneWay', reversed: true }), [200, 300], [200, 100]), false)
  })

  it('transparent walls never block light', () => {
    assert.equal(sees(wall({ barrier: 'transparent' }), [200, 100], [200, 300]), true)
    assert.equal(sees(wall({ barrier: 'transparent' }), [200, 300], [200, 100]), true)
  })

  it('closed windows let light through unless shuttered; closed doors block', () => {
    // A gap in the wall with a portal in it.
    const walls = [line(1, [[0, 200], [400, 200]])]
    const portal = (p: Partial<VectorPortal>): VectorPortal[] => [{ id: 9, x: 200, y: 200, angle: 0, width: 100, type: 'window', closed: true, ...p }]
    const through = (ps: VectorPortal[]) => inside(castVisibility(200, 300, buildBlockingSegs(walls, ps, 8, 8), bounds), 200, 100)
    assert.equal(through(portal({})), true)
    assert.equal(through(portal({ shuttered: true })), false)
    assert.equal(through(portal({ type: 'door' })), false)
    assert.equal(through(portal({ type: 'door', closed: false })), true)
  })
})

describe('Roll20 settings: light map', () => {
  const W = 1000
  const base: Light = { id: 1, x: 500, y: 500, range: 8, intensity: 1, color: '#ffffff', shadows: false }
  const darkAt = (l: Light, x: number, y: number) => {
    const lm = computeLightMap([l], [[]], '#000000', W, W)
    return lm.dark[(Math.floor(y * lm.res) * lm.width + Math.floor(x * lm.res)) * 4 + 3]
  }

  it('is fully lit to the bright radius, then dim light to the range', () => {
    const l = { ...base, bright: 3, dimOpacity: 0.5 }
    assert.ok(darkAt(l, 500, 500 - 100) < 5, 'inside bright (2 squares) no darkness is left')
    const dim = darkAt(l, 500, 500 - 250)   // 5 squares
    assert.ok(dim > 100 && dim < 140, `dim light leaves about half the darkness: ${dim}`)
    assert.ok(darkAt(l, 500, 500 - 450) > 230, 'beyond the range it stays dark')
    assert.ok(darkAt({ ...l, dimOpacity: 0 }, 500, 500 - 250) < 5, 'dim opacity 0 is as bright as bright light')
  })

  it('masks light outside its cones', () => {
    // Bright cone 90° facing east; dim light all round.
    const l = { ...base, bright: 4, dimOpacity: 0.5, brightCone: { angle: 90, facing: 90 } }
    assert.ok(darkAt(l, 600, 500) < 5, 'east of the light is in the bright cone')
    const west = darkAt(l, 400, 500)
    assert.ok(west > 100 && west < 140, `west only gets dim light: ${west}`)
    // Dim cone too: north-facing 60°, nothing else.
    const l2 = { ...l, dimCone: { angle: 60, facing: 0 } }
    assert.ok(darkAt(l2, 400, 500) > 230, 'outside both cones stays dark')
    assert.ok(darkAt(l2, 500, 300) < 140, 'north gets the dim cone')
  })
})

describe('Roll20 settings: exports', () => {
  const doc = createDoc()
  doc.gridW = 10; doc.gridH = 10
  doc.walls = [
    line(1, [[0, 0], [100, 0]]),
    line(2, [[100, 0], [200, 0]]),                                    // continues wall 1: same line
    line(3, [[200, 0], [300, 0]], { barrier: 'oneWay' }),             // touches wall 2 but is one-way
    line(4, [[300, 0], [400, 0]], { barrier: 'oneWay', reversed: true }),
    line(5, [[400, 0], [450, 0]], { barrier: 'transparent' }),
  ]

  it('UVTT keeps wall types on separate lines, one-way walls in drawn order', () => {
    const lines = buildUvtt(doc, doc.walls, '', 50).line_of_sight.map(l => l.map(p => p.x))
    assert.deepEqual(lines, [[0, 2, 4], [4, 6], [6, 8], [8, 9]])
  })

  it('chains segments only within the same barrier type', () => {
    const segs = buildBlockingSegs(doc.walls, [], 10, 10, false)
    assert.equal(chainSegs(segs).length, 4)
    // Without barrier types everything touching joins, as before.
    assert.equal(chainSegs(segs.map(s => ({ a: s.a, b: s.b }))).length, 1)
  })

  it('carries the Roll20 settings in the flow level', () => {
    doc.portals = [{ id: 7, x: 50, y: 0, angle: 0, width: 50, type: 'door', closed: false, locked: true, secret: true, color: '#ff0000' },
      { id: 8, x: 150, y: 0, angle: 0, width: 50, type: 'window', closed: true, shuttered: true }]
    doc.lights = [{ id: 9, x: 100, y: 100, range: 6, intensity: 1, color: '#ffeeaa', dimOpacity: 0.2, on: false, dimCone: { angle: 120, facing: 270 } }]
    doc.page = { dynamicLighting: true, explorer: true, daylight: false, daylightOpacity: 1, restrictMove: true }
    const level = decodeLevel(encodeLevel(buildFlowLevel({
      gridW: 10, gridH: 10, tile: 50, zones: [], markers: [], portals: doc.portals, lights: doc.lights, walls: doc.walls, page: doc.page, graph: doc.flow,
    })))
    const [door, win] = level.doors
    assert.deepEqual([door.kind, door.open, door.locked, door.secret, door.color], ['door', true, true, true, '#ff0000'])
    assert.deepEqual([win.kind, win.open, win.locked, win.shuttered, win.secret], ['window', false, false, true, undefined])
    assert.deepEqual(level.lights[0], {
      id: '9', name: 'Light 1', x: 2, y: 2, range: 6, bright: 3, color: '#ffeeaa', dimOpacity: 0.2, on: false, dimCone: { angle: 120, facing: 270 },
    })
    assert.deepEqual(level.walls, [
      { kind: 'oneWay', points: [{ x: 4, y: 0 }, { x: 6, y: 0 }] },
      { kind: 'oneWay', reversed: true, points: [{ x: 6, y: 0 }, { x: 8, y: 0 }] },
      { kind: 'transparent', points: [{ x: 8, y: 0 }, { x: 9, y: 0 }] },
    ])
    assert.deepEqual(level.page, doc.page)
  })
})

it('daylight lifts that share of the darkness everywhere', () => {
  const alpha = (daylight: number) => computeLightMap([], [], '#000000', 100, 100, 3000, daylight).dark[3]
  assert.equal(alpha(0), Math.round(0.92 * 255))
  assert.equal(alpha(1), 0)
  assert.ok(Math.abs(alpha(0.25) - 0.92 * 0.75 * 255) <= 1)
})
