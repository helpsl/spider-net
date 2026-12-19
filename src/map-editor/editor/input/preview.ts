import { FlowRuntime } from '../../flow/engine'
import type { FlowHost, FlowLevel, TokenRef, TraceEvent } from '../../flow/types'
import type { Point, VectorPortal } from '../../types'
import { PORTAL_HIT, TILE_SIZE } from '../constants'
import type { Editor } from '../Editor'
import { distSq, findPortal } from '../geometry'

// Stand-in for the Roll20 token details that Filter Token nodes look at.
export interface TestToken { name: string; character: string; players: string; markers: string }
export const DEFAULT_TEST_TOKEN: TestToken = { name: 'Test token', character: '', players: 'Alice', markers: '' }
export const splitList = (s: string) => s.split(',').map(v => v.trim()).filter(Boolean)

// Editor preview of the level's flow: a draggable test token and a live runtime.
export interface PreviewSession {
  runtime: FlowRuntime
  level: FlowLevel              // what the runtime is running; rebuilt when the flow is edited
  host: FlowHost
  trace: (e: TraceEvent) => void
  token: Point                  // map px, token centre
  dragFrom: Point | null
  timers: number[]
  savedPortals: { id: number; closed: boolean }[]   // restored when preview stops
  lockedDoors: Set<string>
  lightsOff: Set<string>
  daylight: { on: boolean; brightness: number }   // the page's, as the flow changes it
}

// Grab area: a bit larger than the drawn token.
const tokenHit = (ed: Editor) => ed.previewTokenRadius() * 1.25

export function previewToken(ed: Editor): TokenRef {
  const t = ed.state.testToken
  const players = splitList(t.players)
  return {
    id: 'preview', name: t.name.trim() || 'Test token', isPlayer: players.length > 0,
    character: t.character.trim() || undefined, players, markers: splitList(t.markers),
  }
}

export function startPreview(ed: Editor) {
  const level = ed.flowLevel()
  // Start on a "start" marker, else the first marker, else wherever you're looking.
  const start = ed.doc.markers.find(m => /start/i.test(m.name)) ?? ed.doc.markers[0]
  const pv: PreviewSession = {
    runtime: null as unknown as FlowRuntime,
    level,
    host: null as unknown as FlowHost,
    trace: e => {
      ed.tracer.emit(e)
      if (e.kind === 'error') ed.previewLog(`⚠ ${e.message}`)
    },
    token: start ? { x: start.x, y: start.y } : ed.viewCenter(),
    dragFrom: null, timers: [],
    savedPortals: ed.doc.portals.map(p => ({ id: p.id, closed: p.closed })),
    // Doors and lights start the way the level sets them up in Roll20.
    lockedDoors: new Set(ed.doc.portals.filter(p => p.locked).map(p => String(p.id))),
    lightsOff: new Set(ed.doc.lights.filter(l => l.on === false).map(l => String(l.id))),
    daylight: { on: ed.doc.page.daylight, brightness: ed.doc.page.daylightOpacity },
  }
  const doorName = (id: string) => pv.level.doors.find(d => d.id === id)?.name ?? 'Door'
  pv.host = {
    teleport: (_t, to) => {
      pv.token = { x: to.x * TILE_SIZE, y: to.y * TILE_SIZE }
      ed.previewLog(`Teleported to (${to.x.toFixed(1)}, ${to.y.toFixed(1)})`)
      ed.draw()
    },
    // Like a Mod script in Roll20, the flow can open and close locked doors.
    setDoor: (id, op) => {
      const p = ed.doc.portals.find(p => String(p.id) === id)
      if (!p) return
      if (op === 'lock') pv.lockedDoors.add(id)
      else if (op === 'unlock') pv.lockedDoors.delete(id)
      else p.closed = op === 'close' ? true : op === 'open' ? false : !p.closed
      ed.previewLog(`${doorName(id)}: ${op}`)
      ed.draw()
    },
    setLight: (id, op) => {
      const off = op === 'off' || (op === 'toggle' && !pv.lightsOff.has(id))
      if (off) pv.lightsOff.add(id); else pv.lightsOff.delete(id)
      ed.previewLog(`${pv.level.lights.find(l => l.id === id)?.name ?? 'Light'}: ${off ? 'off' : 'on'}`)
      ed.draw()
    },
    say: (text, to, as) => ed.previewLog(`${to === 'gm' ? '(to GM) ' : ''}${as ? `${as}: ` : ''}${text}`),
    openSheet: (character, t, who) => ed.previewLog(`Sheet "${character}" opened for ${who === 'all' ? 'all players' : `${t?.name || 'the token'}'s players`}`),
    playSound: (track, play) => ed.previewLog(`♪ ${play ? 'play' : 'stop'} "${track}"`),
    // Other maps aren't open in the editor; show where Roll20 would send the token.
    moveToMap: (t, to) => ed.previewLog(`${t.name || 'Token'} takes the stairs → map "${to.page}", marker "${to.marker}"`),
    setDaylight: (on, brightness) => {
      const d = pv.daylight
      d.on = on === 'toggle' ? !d.on : on
      if (brightness !== undefined) d.brightness = brightness
      ed.previewLog(`Daylight ${d.on ? `on (${Math.round(d.brightness * 100)}%)` : 'off'}`)
      ed.draw()
    },
    playerTokens: () => { const t = previewToken(ed); return t.isPlayer ? [t] : [] },
    now: () => Date.now(),
    setTimeout: (fn, ms) => { pv.timers.push(window.setTimeout(fn, ms)) },
  }
  pv.runtime = new FlowRuntime(level, pv.host, undefined, pv.trace)
  ed.preview = pv
  // Preview shows what players see; helpers come back when it stops.
  ed.helpersBeforePreview = ed.state.helpers
  ed.setUi({ helpers: false, playing: true, playLog: ['Preview started. Drag the token; click doors to open or close them.'] })
  pv.runtime.dispatch({ type: 'start' })
  if (!ed.isVisible(pv.token)) ed.centerOn(pv.token)
  ed.draw()
}

// The flow was edited during preview: run the new graph from now on, keeping
// variables, Once/Gate/Cooldown state and disabled zones. (Delays already
// waiting finish on the graph they started in.)
export function reloadPreview(ed: Editor) {
  const pv = ed.preview
  if (!pv) return
  pv.level = ed.flowLevel()
  pv.runtime = new FlowRuntime(pv.level, pv.host, pv.runtime.state, pv.trace)
}

export function stopPreview(ed: Editor) {
  const pv = ed.preview
  if (!pv) return
  pv.timers.forEach(t => clearTimeout(t))
  for (const s of pv.savedPortals) {
    const p = ed.doc.portals.find(p => p.id === s.id)
    if (p) p.closed = s.closed
  }
  ed.preview = null
  ed.setUi({ playing: false, helpers: ed.helpersBeforePreview })
  ed.draw()
}

const portalName = (ed: Editor, p: VectorPortal) => ed.flowLevel().doors.find(d => d.id === String(p.id))?.name ?? 'Door'

export function previewMouseDown(ed: Editor, pt: Point) {
  const pv = ed.preview!
  if (distSq(pt, pv.token) < tokenHit(ed) ** 2) { pv.dragFrom = { ...pv.token }; return }
  const door = findPortal(ed.doc.portals, pt)
  if (!door) return
  const id = String(door.id)
  // Players can't see a secret door, let alone open it; the flow still can.
  if (door.secret && door.closed) return
  if (pv.lockedDoors.has(id)) { ed.previewLog(`${portalName(ed, door)} is locked`); return }
  door.closed = !door.closed
  ed.draw()
  pv.runtime.dispatch({ type: 'door', door: id, open: !door.closed })
}

export function previewMouseMove(ed: Editor, pt: Point) {
  const pv = ed.preview!
  if (pv.dragFrom) { pv.token = pt; ed.draw(); return }
  const overToken = distSq(pt, pv.token) < tokenHit(ed) ** 2
  const overDoor = ed.doc.portals.some(p => !(p.secret && p.closed) && distSq(pt, p) < PORTAL_HIT ** 2)
  ed.setUi({ cursor: overToken ? 'grab' : overDoor ? 'pointer' : 'default' })
}

export function previewMouseUp(ed: Editor) {
  const pv = ed.preview!
  if (!pv.dragFrom) return
  const from = pv.dragFrom
  pv.dragFrom = null
  pv.runtime.tokenMoved(previewToken(ed), { x: from.x / TILE_SIZE, y: from.y / TILE_SIZE }, { x: pv.token.x / TILE_SIZE, y: pv.token.y / TILE_SIZE })
  ed.draw()
}

export function runPreviewCommand(ed: Editor, command: string) {
  const name = command.trim()
  if (!name || !ed.preview) return
  ed.previewLog(`!flow run ${name}`)
  ed.preview.runtime.dispatch({ type: 'command', name, token: previewToken(ed) })
}
