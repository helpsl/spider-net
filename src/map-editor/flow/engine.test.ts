import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { isDeepStrictEqual } from 'node:util'
import { decodeLevel, encodeLevel } from './codec'
import { FlowRuntime, segmentHitsRect } from './engine'
import { NODE_DEF_MAP, defaultParams, spreadOffset, tokenMatches } from './nodes'
import type { FlowEdge, FlowHost, FlowLevel, FlowNode, ParamValue, TokenRef, TraceEvent } from './types'
import { validateLevel } from './validate'

const hero: TokenRef = { id: 't1', name: 'Hero', isPlayer: true }
const goblin: TokenRef = { id: 't2', name: 'Goblin', isPlayer: false }
let party: TokenRef[] = []

function node(id: string, type: string, params: Record<string, ParamValue> = {}): FlowNode {
  return { id, type, x: 0, y: 0, params: { ...defaultParams(NODE_DEF_MAP[type]), ...params } }
}
let edgeN = 0
// "a.out>b.in"
function wire(spec: string): FlowEdge {
  const [from, to] = spec.split('>')
  const [fn, fp] = from.split('.'), [tn, tp] = to.split('.')
  return { id: `e${++edgeN}`, from: { node: fn, pin: fp }, to: { node: tn, pin: tp } }
}

function level(nodes: FlowNode[], edges: string[]): FlowLevel {
  return {
    format: 'r20-flow', version: 1, grid: { w: 20, h: 20 },
    zones: [{ id: 'A', name: 'Pad A', x: 2, y: 2, w: 1, h: 1 }, { id: 'B', name: 'Pad B', x: 10, y: 10, w: 1, h: 1 }],
    markers: [{ id: 'M', name: 'Exit', x: 15.5, y: 3.5 }],
    doors: [{ id: '7', name: 'Vault', a: { x: 5, y: 5 }, b: { x: 6, y: 5 } }],
    lights: [{ id: '9', name: 'Torch', x: 1, y: 1 }],
    graph: { nodes, edges: edges.map(wire) },
  }
}

function fakeHost() {
  const log: string[] = []
  const timers: { at: number; fn: () => void }[] = []
  let clock = 0
  const host: FlowHost & { log: string[]; advance(ms: number): void } = {
    log,
    teleport: (t, to) => log.push(`teleport ${t.name} ${to.x},${to.y}`),
    moveToMap: (t, to, slot) => log.push(`map ${t.name} ${to.page}/${to.marker} ${slot}`),
    setDaylight: (on, b) => log.push(`daylight ${on} ${b}`),
    openSheet: (c, t, who) => log.push(`sheet ${c} ${t?.name ?? '-'} ${who}`),
    setDoor: (id, op) => log.push(`door ${id} ${op}`),
    setLight: (id, op) => log.push(`light ${id} ${op}`),
    say: (text, to, as) => log.push(`say[${to}${as ? ` as ${as}` : ''}] ${text}`),
    playSound: (track, play) => log.push(`sound ${track} ${play}`),
    now: () => clock,
    setTimeout: (fn, ms) => { timers.push({ at: clock + ms, fn }) },
    random: () => 0.3,
    playerTokens: () => party,
    advance(ms) {
      clock += ms
      for (const t of timers.filter(t => t.at <= clock)) { timers.splice(timers.indexOf(t), 1); t.fn() }
    },
  }
  return host
}

const into = (x: number, y: number) => ({ from: { x: 0, y: 0 }, to: { x, y } })

describe('FlowRuntime', () => {
  it('stairs zones send the token to another map after the zone events, unless disabled', () => {
    const host = fakeHost()
    const lv = level([node('ev', 'OnEnterZone', { zone: 'zone:A' }), node('say', 'Say', { text: 'down you go', to: 'all' })], ['ev.out>say.in'])
    lv.zones[0].stairs = { page: 'Cellar', marker: 'Bottom' }
    const rt = new FlowRuntime(lv, host)
    rt.tokenMoved(hero, { x: 0.5, y: 0.5 }, { x: 2.5, y: 2.5 })
    assert.deepEqual(host.log, ['say[all] down you go', 'map Hero Cellar/Bottom 0'])
    host.log.length = 0
    rt.state.disabledZones.push('A')
    rt.tokenMoved(hero, { x: 0.5, y: 0.5 }, { x: 2.5, y: 2.5 })
    assert.deepEqual(host.log, [])
  })

  it('Go To Map spreads a group over slots', () => {
    const host = fakeHost()
    party = [hero, { ...hero, id: 't3', name: 'Sidekick' }]
    const rt = new FlowRuntime(level(
      [node('st', 'OnStart'), node('all', 'PlayerTokens'), node('go', 'GoToMap', { page: 'Tower', marker: 'Top' })],
      ['st.out>go.in', 'all.token>go.token'],
    ), host)
    rt.dispatch({ type: 'start' })
    assert.deepEqual(host.log, ['map Hero Tower/Top 0', 'map Sidekick Tower/Top 1'])
    party = []
  })

  it('Set Daylight passes on/off/toggle and brightness as a fraction', () => {
    const host = fakeHost()
    const rt = new FlowRuntime(level(
      [node('st', 'OnStart'), node('a', 'SetDaylight', { op: 'on', brightness: 40 }), node('b', 'SetDaylight', { op: 'toggle' })],
      ['st.out>a.in', 'a.out>b.in'],
    ), host)
    rt.dispatch({ type: 'start' })
    assert.deepEqual(host.log, ['daylight true 0.4', 'daylight toggle undefined'])
  })

  it('chest: speaks as the chest, then opens the sheet for whoever stepped up after a delay', () => {
    const host = fakeHost()
    const rt = new FlowRuntime(level(
      [node('ev', 'OnEnterZone', { zone: 'zone:A' }), node('say', 'Say', { text: 'Creak...', to: 'all', as: 'Crypt Chest' }),
       node('d', 'Delay', { seconds: 1 }), node('open', 'OpenSheet', { character: 'Crypt Chest' })],
      ['ev.out>say.in', 'say.out>d.in', 'd.out>open.in', 'ev.token>open.token'],
    ), host)
    rt.tokenMoved(hero, { x: 0.5, y: 0.5 }, { x: 2.5, y: 2.5 })
    assert.deepEqual(host.log, ['say[all as Crypt Chest] Creak...'])
    host.advance(1000)
    assert.deepEqual(host.log, ['say[all as Crypt Chest] Creak...', 'sheet Crypt Chest Hero token'])
  })

  it('teleports a token that steps on a pad', () => {
    const host = fakeHost()
    const rt = new FlowRuntime(level(
      [node('ev', 'OnEnterZone', { zone: 'zone:A' }), node('tp', 'Teleport', { to: 'marker:M' })],
      ['ev.out>tp.in', 'ev.token>tp.token'],
    ), host)
    rt.tokenMoved(hero, { x: 0.5, y: 0.5 }, { x: 2.5, y: 2.5 })
    assert.deepEqual(host.log, ['teleport Hero 15.5,3.5'])
  })

  it('counts a move that crosses a zone as enter then exit', () => {
    const host = fakeHost()
    const rt = new FlowRuntime(level(
      [node('en', 'OnEnterZone', { zone: 'zone:A' }), node('ex', 'OnExitZone', { zone: 'zone:A' }),
       node('s1', 'Say', { text: 'in' }), node('s2', 'Say', { text: 'out' })],
      ['en.out>s1.in', 'ex.out>s2.in'],
    ), host)
    rt.tokenMoved(hero, { x: 0, y: 2.5 }, { x: 6, y: 2.5 })
    assert.deepEqual(host.log, ['say[gm] in', 'say[gm] out'])
    host.log.length = 0
    rt.tokenMoved(hero, { x: 0, y: 0 }, { x: 0, y: 6 })  // misses
    assert.deepEqual(host.log, [])
  })

  it('does not fire for moves within a zone or for disabled zones', () => {
    const host = fakeHost()
    const rt = new FlowRuntime(level(
      [node('en', 'OnEnterZone', { zone: 'zone:A' }), node('s', 'Say', { text: 'hi' }),
       node('cmd', 'OnCommand', { name: 'off' }), node('dz', 'SetZone', { zone: 'zone:A', op: 'disable' })],
      ['en.out>s.in', 'cmd.out>dz.in'],
    ), host)
    rt.tokenMoved(hero, { x: 2.2, y: 2.2 }, { x: 2.8, y: 2.8 })
    rt.dispatch({ type: 'command', name: 'off', token: null })
    rt.tokenMoved(hero, { x: 0, y: 0 }, { x: 2.5, y: 2.5 })
    assert.deepEqual(host.log, [])
    assert.deepEqual(rt.state.disabledZones, ['A'])
  })

  it('branches on data pulled through pure nodes', () => {
    const host = fakeHost()
    const rt = new FlowRuntime(level(
      [node('ev', 'OnEnterZone', { zone: 'zone:A' }), node('br', 'Branch'), node('isp', 'IsPlayer'),
       node('yes', 'Say', { text: '{token} is a player' }), node('no', 'Say', { text: '{token} is an NPC' })],
      ['ev.out>br.in', 'ev.token>isp.token', 'isp.result>br.cond', 'br.true>yes.in', 'br.false>no.in', 'ev.token>yes.token', 'ev.token>no.token'],
    ), host)
    rt.tokenMoved(hero, into(2.5, 2.5).from, into(2.5, 2.5).to)
    rt.tokenMoved(goblin, into(2.5, 2.5).from, into(2.5, 2.5).to)
    assert.deepEqual(host.log, ['say[gm] Hero is a player', 'say[gm] Goblin is an NPC'])
  })

  it('Once only passes until reset', () => {
    const host = fakeHost()
    const rt = new FlowRuntime(level(
      [node('go', 'OnCommand', { name: 'go' }), node('rs', 'OnCommand', { name: 'reset' }),
       node('once', 'Once'), node('s', 'Say', { text: 'boom' })],
      ['go.out>once.in', 'rs.out>once.reset', 'once.out>s.in'],
    ), host)
    const go = () => rt.dispatch({ type: 'command', name: 'go', token: null })
    go(); go()
    rt.dispatch({ type: 'command', name: 'reset', token: null })
    go()
    assert.deepEqual(host.log, ['say[gm] boom', 'say[gm] boom'])
  })

  it('Cooldown blocks repeats inside the window', () => {
    const host = fakeHost()
    const rt = new FlowRuntime(level(
      [node('go', 'OnCommand', { name: 'go' }), node('cd', 'Cooldown', { seconds: 6 }),
       node('ok', 'Say', { text: 'ok' }), node('no', 'Say', { text: 'wait' })],
      ['go.out>cd.in', 'cd.out>ok.in', 'cd.blocked>no.in'],
    ), host)
    const go = () => rt.dispatch({ type: 'command', name: 'go', token: null })
    go(); host.advance(5000); go(); host.advance(1000); go()
    assert.deepEqual(host.log, ['say[gm] ok', 'say[gm] wait', 'say[gm] ok'])
  })

  it('Gate opens, closes and toggles', () => {
    const host = fakeHost()
    const rt = new FlowRuntime(level(
      [node('go', 'OnCommand', { name: 'go' }), node('t', 'OnCommand', { name: 'toggle' }),
       node('g', 'Gate', { startOpen: false }), node('s', 'Say', { text: 'through' })],
      ['go.out>g.in', 't.out>g.toggle', 'g.out>s.in'],
    ), host)
    const cmd = (name: string) => rt.dispatch({ type: 'command', name, token: null })
    cmd('go'); cmd('toggle'); cmd('go'); cmd('toggle'); cmd('go')
    assert.deepEqual(host.log, ['say[gm] through'])
  })

  it('Sequence finishes each branch before the next', () => {
    const host = fakeHost()
    const rt = new FlowRuntime(level(
      [node('go', 'OnCommand', { name: 'go' }), node('seq', 'Sequence'),
       node('a', 'Say', { text: 'a' }), node('a2', 'Say', { text: 'a2' }), node('b', 'Say', { text: 'b' })],
      ['go.out>seq.in', 'seq.then1>a.in', 'a.out>a2.in', 'seq.then2>b.in'],
    ), host)
    rt.dispatch({ type: 'command', name: 'go', token: null })
    assert.deepEqual(host.log, ['say[gm] a', 'say[gm] a2', 'say[gm] b'])
  })

  it('Delay continues later and keeps event outputs', () => {
    const host = fakeHost()
    const rt = new FlowRuntime(level(
      [node('ev', 'OnEnterZone', { zone: 'zone:A' }), node('d', 'Delay', { seconds: 2 }), node('s', 'Say', { text: '{token} vanishes' })],
      ['ev.out>d.in', 'd.out>s.in', 'ev.token>s.token'],
    ), host)
    rt.tokenMoved(hero, { x: 0, y: 0 }, { x: 2.5, y: 2.5 })
    assert.deepEqual(host.log, [])
    host.advance(2000)
    assert.deepEqual(host.log, ['say[gm] Hero vanishes'])
  })

  it('variables, compare and templates work together', () => {
    const host = fakeHost()
    const rt = new FlowRuntime(level(
      [node('go', 'OnCommand', { name: 'lever' }), node('inc', 'SetVar', { name: 'pulls', mode: 'add', value: 1 }),
       node('get', 'GetVar', { name: 'pulls' }), node('cmp', 'Compare', { op: '>=', b: 3 }), node('br', 'Branch'),
       node('open', 'SetDoor', { door: 'door:7', op: 'open' }), node('say', 'Say', { text: 'pulls: {var.pulls}', to: 'all' })],
      ['go.out>inc.in', 'inc.out>br.in', 'get.value>cmp.a', 'cmp.result>br.cond', 'br.true>open.in', 'br.false>say.in'],
    ), host)
    for (let i = 0; i < 3; i++) rt.dispatch({ type: 'command', name: 'lever', token: null })
    assert.deepEqual(host.log, ['say[all] pulls: 1', 'say[all] pulls: 2', 'door 7 open'])
    assert.equal(rt.state.vars.pulls, 3)
  })

  it('stops runaway loops and reports them', () => {
    const host = fakeHost()
    const trace: TraceEvent[] = []
    const rt = new FlowRuntime(level(
      [node('go', 'OnCommand', { name: 'go' }), node('seq', 'Sequence')],
      ['go.out>seq.in', 'seq.then1>seq.in'],
    ), host, undefined, e => trace.push(e))
    rt.dispatch({ type: 'command', name: 'go', token: null })
    assert.equal(trace.some(e => e.kind === 'error' && /loop/.test(e.message)), true)
  })

  it('reports errors instead of throwing when an action has no target', () => {
    const host = fakeHost()
    const trace: TraceEvent[] = []
    const rt = new FlowRuntime(level(
      [node('go', 'OnCommand', { name: 'go' }), node('tp', 'Teleport', { to: 'marker:M' })],
      ['go.out>tp.in'],
    ), host, undefined, e => trace.push(e))
    rt.dispatch({ type: 'command', name: 'go', token: null })
    assert.ok(trace.some(x => isDeepStrictEqual(x, { kind: 'error', node: 'tp', message: 'No token to teleport' })))
  })
})

describe('Filter Token', () => {
  const rogue: TokenRef = { id: 'r', name: 'Vex', isPlayer: true, character: 'Vex the Rogue', players: ['Alice'], markers: ['invisible'] }
  const shared: TokenRef = { id: 's', name: 'Mule', isPlayer: true, players: ['*'] }
  const boss: TokenRef = { id: 'b', name: 'Goblin Boss', isPlayer: false, players: [], markers: ['red'] }

  it('matches players, characters, names and markers with lists and wildcards', () => {
    assert.equal(tokenMatches(rogue, 'player', 'bob, alice'), true)
    assert.equal(tokenMatches(rogue, 'player', 'Bob'), false)
    assert.equal(tokenMatches(shared, 'player', 'Bob'), true)          // controlled by all players
    assert.equal(tokenMatches(boss, 'player', '*'), false)             // no controllers
    assert.equal(tokenMatches(rogue, 'character', '*rogue'), true)
    assert.equal(tokenMatches(boss, 'character', '*'), false)
    assert.equal(tokenMatches(boss, 'name', 'goblin*'), true)
    assert.equal(tokenMatches(boss, 'name', 'goblin'), false)          // exact unless wildcarded
    assert.equal(tokenMatches(rogue, 'marker', 'Invisible'), true)
    assert.equal(tokenMatches(rogue, 'name', 'V.x'), false)            // regex characters are literal
  })

  it('routes pass/fail in a flow, and chains for AND', () => {
    const host = fakeHost()
    const rt = new FlowRuntime(level(
      [node('ev', 'OnEnterZone', { zone: 'zone:A' }),
       node('f1', 'FilterToken', { by: 'player', match: 'Alice' }),
       node('f2', 'FilterToken', { by: 'marker', match: 'invisible' }),
       node('yes', 'Say', { text: '{token} slips past' }), node('no', 'Say', { text: '{token} trips the alarm' })],
      ['ev.out>f1.in', 'ev.token>f1.token', 'f1.pass>f2.in', 'ev.token>f2.token',
       'f2.pass>yes.in', 'f1.fail>no.in', 'f2.fail>no.in', 'ev.token>yes.token', 'ev.token>no.token'],
    ), host)
    const step = (t: TokenRef) => rt.tokenMoved(t, { x: 0, y: 0 }, { x: 2.5, y: 2.5 })
    step(rogue); step(boss); step({ ...rogue, markers: [] })
    assert.deepEqual(host.log, ['say[gm] Vex slips past', 'say[gm] Goblin Boss trips the alarm', 'say[gm] Vex trips the alarm'])
  })

  it('warns when the match list is empty', () => {
    const issues = validateLevel(level([node('f', 'FilterToken', { match: ' ' })], []))
    assert.ok(issues.some(i => i.level === 'warning' && /nothing will pass/.test(i.message)))
  })
})

describe('All Player Tokens', () => {
  const alice: TokenRef = { id: 'a', name: 'Aria', isPlayer: true, players: ['Alice'] }
  const bob: TokenRef = { id: 'b', name: 'Bram', isPlayer: true, players: ['Bob'] }
  const cara: TokenRef = { id: 'c', name: 'Cora', isPlayer: true, players: ['Cara'] }

  it('teleports the whole party on level start, spread around the marker', () => {
    party = [alice, bob, cara]
    const host = fakeHost()
    const rt = new FlowRuntime(level(
      [node('st', 'OnStart'), node('all', 'PlayerTokens'), node('tp', 'Teleport', { to: 'marker:M' }), node('s', 'Say', { text: '{token} arrive' })],
      ['st.out>tp.in', 'all.token>tp.token', 'tp.out>s.in', 'all.token>s.token'],
    ), host)
    rt.dispatch({ type: 'start' })
    assert.deepEqual(host.log, ['teleport Aria 15.5,3.5', 'teleport Bram 15.5,2.5', 'teleport Cora 14.5,3.5', 'say[gm] Aria, Bram, Cora arrive'])
  })

  it('an empty party is not an error', () => {
    party = []
    const host = fakeHost()
    const trace: TraceEvent[] = []
    const rt = new FlowRuntime(level(
      [node('st', 'OnStart'), node('all', 'PlayerTokens'), node('tp', 'Teleport', { to: 'marker:M' })],
      ['st.out>tp.in', 'all.token>tp.token'],
    ), host, undefined, e => trace.push(e))
    rt.dispatch({ type: 'start' })
    assert.deepEqual(host.log, [])
    assert.ok(!trace.some(e => e.kind === 'error'))
  })

  it('Filter Token narrows a group and passes the matches on', () => {
    party = [alice, bob, cara]
    const host = fakeHost()
    const rt = new FlowRuntime(level(
      [node('st', 'OnStart'), node('all', 'PlayerTokens'), node('f', 'FilterToken', { by: 'player', match: 'Alice, Cara' }),
       node('tp', 'Teleport', { to: 'zone:A' })],
      ['st.out>f.in', 'all.token>f.token', 'f.pass>tp.in', 'f.token>tp.token'],
    ), host)
    rt.dispatch({ type: 'start' })
    assert.deepEqual(host.log, ['teleport Aria 2.5,2.5', 'teleport Cora 2.5,1.5'])
  })

  it('spreads tokens ring by ring without repeating a square', () => {
    const seen = new Set(Array.from({ length: 25 }, (_, i) => { const o = spreadOffset(i); return `${o.x},${o.y}` }))
    assert.equal(seen.size, 25)
    assert.deepEqual(spreadOffset(0), { x: 0, y: 0 })
    assert.ok([1, 2, 3, 4].every(i => { const o = spreadOffset(i); return Math.abs(o.x) + Math.abs(o.y) === 1 }))
  })
})

describe('segmentHitsRect', () => {
  const r = { x: 0, y: 0, w: 1, h: 1 }
  it('detects crossings and misses', () => {
    assert.equal(segmentHitsRect({ x: -1, y: 0.5 }, { x: 2, y: 0.5 }, r), true)
    assert.equal(segmentHitsRect({ x: -1, y: -1 }, { x: 2, y: 2 }, r), true)
    assert.equal(segmentHitsRect({ x: -1, y: 2 }, { x: 2, y: 2 }, r), false)
    assert.equal(segmentHitsRect({ x: 2, y: -1 }, { x: 3, y: 2 }, r), false)
  })
})

describe('codec', () => {
  it('round-trips through HTML-mangled GM notes, including non-ASCII names', () => {
    const l = level([node('go', 'OnCommand', { name: 'lever' })], [])
    l.zones[0].name = 'Fallgrube – Süd ⚠'
    for (const len of [0, 1, 2]) {  // exercise every base64 tail length
      l.markers[0].name = 'x'.repeat(len)
      const notes = `<p>${encodeLevel(l).replace(/(.{40})/g, '$1\n')}</p><p>&nbsp;</p>`
      assert.deepEqual(decodeLevel(notes), l)
    }
  })
  it('rejects text without level data', () => {
    assert.throws(() => decodeLevel('<p>hello</p>'), /No level data/)
  })
})

describe('validateLevel', () => {
  it('flags missing entities, type mismatches, and doubled data inputs', () => {
    const l = level(
      [node('ev', 'OnEnterZone', { zone: 'zone:gone' }), node('tp', 'Teleport'), node('br', 'Branch'),
       node('isp', 'IsPlayer'), node('not', 'Not')],
      ['ev.out>tp.in', 'ev.token>br.cond', 'isp.result>br.cond', 'not.result>br.cond'],
    )
    const msgs = validateLevel(l).map(i => `${i.level}: ${i.message}`)
    assert.ok(msgs.includes('error: On Enter Zone: Zone "zone" no longer exists'))
    assert.ok(msgs.includes('error: Teleport: "to" is not set'))
    assert.ok(msgs.includes('error: Wire connects token to bool'))
    assert.equal(msgs.filter(m => /more than one wire/.test(m)).length, 2)
  })
})
