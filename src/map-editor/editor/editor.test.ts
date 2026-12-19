import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import type { VectorPortal, Wall } from '../types'
import { createDoc } from './doc'
import { cutWallAt, hitWall, nearestWallPoint, pointOnWalls, projectOnSegment } from './geometry'
import { buildMapFile, parseMapFile } from './mapFile'
import { stampContains, stampCorners, type Stamp } from './stamps'
import { buildUvtt, toUvttColor } from './uvtt'
import { buildBlockingSegs, castVisibility } from '../lighting'
import { computeLightMap } from './lightmap'
import { deserializeVector, serializeVector } from './doc'

const line = (id: number, ...pts: [number, number][]): Wall =>
  ({ id, closed: false, nodes: pts.map(([x, y]) => ({ p: { x, y } })) })

describe('geometry', () => {
  it('projects onto segments, clamping to the ends', () => {
    assert.deepEqual(projectOnSegment({ x: 5, y: 3 }, { x: 0, y: 0 }, { x: 10, y: 0 }), { x: 5, y: 0 })
    assert.deepEqual(projectOnSegment({ x: -4, y: 1 }, { x: 0, y: 0 }, { x: 10, y: 0 }), { x: 0, y: 0 })
    assert.deepEqual(projectOnSegment({ x: 3, y: 3 }, { x: 1, y: 1 }, { x: 1, y: 1 }), { x: 1, y: 1 })
  })

  it('hit-tests walls with exclusive or inclusive radius', () => {
    const walls = [line(1, [0, 0], [100, 0]), line(2, [0, 50], [100, 50])]
    assert.equal(hitWall(walls, { x: 30, y: 49 }, 8)?.wall.id, 2)
    assert.equal(hitWall(walls, { x: 30, y: 8 }, 8), null)
    assert.equal(hitWall(walls, { x: 30, y: 8 }, 8, { inclusive: true })?.wall.id, 1)
    assert.equal(pointOnWalls(walls, { x: 30, y: 2 }), true)
    assert.equal(pointOnWalls(walls, { x: 30, y: 3 }), false)
  })

  it('finds the nearest wall point and direction within 20px', () => {
    const walls = [line(1, [0, 0], [0, 100])]
    const hit = nearestWallPoint(walls, { x: 10, y: 40 })
    assert.deepEqual({ x: hit?.x, y: hit?.y }, { x: 0, y: 40 })
    assert.equal(hit?.angle, Math.PI / 2)
    assert.equal(nearestWallPoint(walls, { x: 25, y: 40 }), null)
  })

  it('cuts open walls in two and opens closed ones', () => {
    const walls = [line(1, [0, 0], [10, 0], [20, 0], [30, 0])]
    cutWallAt(walls, 0, 1, () => 99)
    assert.deepEqual(walls.map(w => [w.id, w.nodes.map(n => n.p.x)]), [[1, [0, 10]], [99, [20, 30]]])

    const stub = [line(1, [0, 0], [10, 0], [20, 0])]
    cutWallAt(stub, 0, 0, () => 7)   // first piece would be a single node: dropped
    assert.deepEqual(stub.map(w => [w.id, w.nodes.length]), [[7, 2]])

    const loop: Wall[] = [{ ...line(1, [0, 0], [10, 0], [10, 10]), closed: true }]
    cutWallAt(loop, 0, 0, () => 5)
    assert.equal(loop[0].closed, false)
    assert.deepEqual(loop[0].nodes.map(n => n.p), [{ x: 10, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 0 }])
  })
})

describe('UVTT export', () => {
  it('converts to grid units, gaps walls at doors, and uses ARGB colours', () => {
    const doc = createDoc()
    doc.walls = [line(1, [0, 100], [400, 100])]
    const door: VectorPortal = { id: 9, x: 200, y: 100, angle: 0, width: 50, type: 'door', closed: true }
    doc.portals = [door]
    doc.lights = [{ id: 3, x: 125, y: 75, range: 4, intensity: 1, color: '#FFDDAA' }]
    doc.ambient = '#102030'
    const u = buildUvtt(doc, doc.walls, 'IMG', 70)
    assert.equal(u.resolution.pixels_per_grid, 70)
    assert.deepEqual(u.line_of_sight, [[{ x: 0, y: 2 }, { x: 3.5, y: 2 }], [{ x: 4.5, y: 2 }, { x: 8, y: 2 }]])
    assert.deepEqual(u.portals[0].bounds, [{ x: 3.5, y: 2 }, { x: 4.5, y: 2 }])
    assert.deepEqual(u.lights[0], { position: { x: 2.5, y: 1.5 }, range: 4, intensity: 1, color: 'ffffddaa', shadows: true })
    assert.equal(u.environment.ambient_light, 'ff102030')
    assert.equal(toUvttColor('#ABCDEF'), 'ffabcdef')
  })
})

describe('map file', () => {
  it('round-trips a document', () => {
    const doc = createDoc()
    doc.walls = [{ ...line(1, [0, 0], [50, 0]), _segsCache: [] }]
    doc.zones = [{ id: 'z', name: 'Pit', x: 0, y: 0, w: 50, h: 50 }]
    const file = JSON.stringify(buildMapFile(doc, { 'layer-1': 'data:x' }))
    const back = parseMapFile(file)
    assert.deepEqual(back.floor, { kind: 'layers', rasters: { 'layer-1': 'data:x' } })
    assert.equal(back.doc.walls[0]._segsCache, undefined)
    assert.deepEqual(back.doc.zones, doc.zones)
  })

  it('fills defaults for old files', () => {
    const back = parseMapFile(JSON.stringify({ gridW: 5, gridH: 4, lights: [{ id: 1, x: 0, y: 0 }], floor: [['stone']] }))
    assert.equal(back.doc.lights[0].range, 5)
    assert.equal(back.doc.layers[0].id, 'layer-1')
    assert.deepEqual(back.doc.flow, { nodes: [], edges: [] })
    assert.equal(back.floor.kind, 'cells')
  })
})

describe('stamps', () => {
  const table: Stamp = { id: 's', kind: 'table', x: 100, y: 100, w: 2, h: 1, rotation: 0, seed: 1 }
  it('hit-tests the footprint, following rotation', () => {
    assert.equal(stampContains(table, { x: 145, y: 100 }), true)    // 2 squares wide
    assert.equal(stampContains(table, { x: 100, y: 130 }), false)   // 1 square tall
    const turned = { ...table, rotation: 90 }
    assert.equal(stampContains(turned, { x: 145, y: 100 }), false)
    assert.equal(stampContains(turned, { x: 100, y: 145 }), true)
  })
  it('reports rotated corners', () => {
    const c = stampCorners({ ...table, rotation: 90 }).map(p => ({ x: Math.round(p.x), y: Math.round(p.y) }))
    assert.deepEqual(c, [{ x: 125, y: 50 }, { x: 125, y: 150 }, { x: 75, y: 150 }, { x: 75, y: 50 }])
  })
})

describe('document defaults', () => {
  it('new maps get wall shadows; old files and old undo states do not', () => {
    assert.equal(createDoc().wallShadow.on, true)
    assert.equal(parseMapFile(JSON.stringify({ gridW: 5, gridH: 5 })).doc.wallShadow.on, false)
    const vec = JSON.parse(serializeVector(createDoc()))
    delete vec.ws; delete vec.st
    const back = deserializeVector(JSON.stringify(vec))
    assert.equal(back.wallShadow.on, false)
    assert.deepEqual(back.stamps, [])
  })
  it('round-trips stamps through a saved file', () => {
    const doc = createDoc()
    doc.stamps = [{ id: 'a', kind: 'barrel', x: 25, y: 25, w: 1, h: 1, rotation: 45, seed: 3 }]
    assert.deepEqual(parseMapFile(JSON.stringify(buildMapFile(doc, {}))).doc.stamps, doc.stamps)
  })
})

describe('light map', () => {
  // 20×20 map, closed room (300,100)-(600,350), light inside at (427,204), range 6.
  const room = { id: 1, closed: true, nodes: [[300, 100], [600, 100], [600, 350], [300, 350]].map(([x, y]) => ({ p: { x, y } })) }
  const light = { id: 1, x: 427, y: 204, range: 6, intensity: 1, color: '#ffddaa', shadows: true }
  const segs = buildBlockingSegs([room], [], 20, 20)
  const poly = castVisibility(light.x, light.y, segs, { w: 1000, h: 1000 })
  const lm = computeLightMap([light], [poly], '#000000', 1000, 1000)
  const alpha = (img: Uint8ClampedArray, x: number, y: number) => img[(Math.floor(y * lm.res) * lm.width + Math.floor(x * lm.res)) * 4 + 3]

  it('lights the room and keeps darkness behind walls', () => {
    assert.ok(alpha(lm.dark, 430, 206) < 5, 'next to the light the darkness is cut away')
    assert.ok(alpha(lm.dark, 250, 204) > 230, 'outside the wall it stays dark')
    assert.ok(alpha(lm.dark, 700, 204) > 230, 'beyond the range it stays dark')
    assert.ok(alpha(lm.tint, 430, 206) > 100 && alpha(lm.tint, 250, 204) === 0)
  })

  it('fades with distance and has no seams between the fan triangles', () => {
    const along = [440, 480, 520, 560].map(x => alpha(lm.dark, x, 204))
    assert.ok(along.every((a, i) => i === 0 || a >= along[i - 1]), `darkness grows with distance: ${along}`)
    // Every pixel on a ring around the light (inside the room) is cut the same amount.
    const ring = Array.from({ length: 72 }, (_, i) => {
      const a = (i / 72) * Math.PI * 2
      return alpha(lm.dark, light.x + Math.cos(a) * 80, light.y + Math.sin(a) * 80)
    })
    assert.ok(Math.max(...ring) - Math.min(...ring) <= 12, `ring of equal distance is uniform: ${Math.min(...ring)}..${Math.max(...ring)}`)
  })

  it('ignores walls for lights without shadows', () => {
    const open = computeLightMap([{ ...light, shadows: false }], [poly], '#000000', 1000, 1000)
    assert.ok(open.dark[(Math.floor(204 * open.res) * open.width + Math.floor(290 * open.res)) * 4 + 3] < 200)
  })
})
