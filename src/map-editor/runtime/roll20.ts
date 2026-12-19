// r20 Level Runtime — Roll20 Mod (API) script.
//
// Runs level flows exported by the editor. The site builds it (scripts/build.ts)
// as map-editor/LevelRuntime.js, which the map editor's page offers for download:
// paste it into the game's Mod (API) Scripts.
//
// Setup per page:
//   1. Upload the .dd2vtt as usual (map image, walls, doors, lights).
//   2. Paste the contents of map.flow.txt into the map image's GM Notes.
//   3. Select the map image and type:  !flow load
//      (this also turns portals Roll20 imported as the wrong type — UVTT has
//      no door/window field — into what the editor drew)
//
// Commands:  !flow load | unload | reset | status | help      (GM only)
//            !flow run <name>    fires "On Command" nodes; usable from player macros
//
// Everything in ../flow is shared with the editor, so the preview there runs the
// same interpreter as this script.

import { decodeLevel } from '../flow/codec'
import { FlowRuntime } from '../flow/engine'
import type { DoorOp, FlowHost, FlowLevel, LightOp, RuntimeState, StairsTarget, TokenRef, Vec } from '../flow/types'
import { spreadOffset } from '../flow/nodes'
import { emptyRuntimeState } from '../flow/types'

// ── Roll20 sandbox globals ──────────────────────────────────────────────────
interface R20Obj {
  id: string
  get(key: string): any
  set(attrs: Record<string, unknown>): void
  remove(): void
}
interface ChatMsg { type: string; content: string; playerid: string; who: string; selected?: { _type: string; _id: string }[] }
declare function on(event: string, cb: (...args: any[]) => void): void
declare function findObjs(attrs: Record<string, unknown>): R20Obj[]
declare function getObj(type: string, id: string): R20Obj | undefined
declare function createObj(type: string, attrs: Record<string, unknown>): R20Obj | undefined
declare function sendChat(speakingAs: string, message: string): void
declare function playerIsGM(playerId: string): boolean
declare function Campaign(): R20Obj
declare function log(message: unknown): void
declare const state: Record<string, any>

// ── Persistent data ─────────────────────────────────────────────────────────
interface PageLevel {
  level: FlowLevel
  // Page pixel position of grid (0,0) and pixels per grid square, taken from the
  // map image so the level lines up wherever the image was placed or scaled.
  anchor: { left: number; top: number; unit: number }
  doors: Record<string, { type: 'door' | 'window'; id: string }>
  // Lights' emit flags as they were at load, which is also what reset restores.
  // on: whether it was on at load (absent in flows loaded by older versions = on).
  lights: Record<string, { id: string; bright: boolean; low: boolean; on?: boolean }>
  // Door states at load, restored by reset (absent in flows loaded by older versions).
  initialDoors?: Record<string, { isOpen: boolean; isLocked: boolean }>
  initialDaylight?: { on: boolean; brightness: number }
  // Sheets the flow opened for players: who could see and edit them before, so
  // reset and unload can take the access away again.
  grants?: Record<string, { inplayerjournals: string; controlledby: string }>
  runtime: RuntimeState
}
interface Store { v: 1; pages: Record<string, PageLevel> }

const SPEAKER = 'Level'
const store = (): Store => {
  if (!state.R20Flow || state.R20Flow.v !== 1) state.R20Flow = { v: 1, pages: {} }
  return state.R20Flow as Store
}
const runtimes = new Map<string, FlowRuntime>()
// Pending Delay timers per page, so reset/unload/reload can cancel them.
const timers = new Map<string, ReturnType<typeof setTimeout>[]>()
function cancelTimers(pageId: string) {
  for (const t of timers.get(pageId) ?? []) clearTimeout(t)
  timers.delete(pageId)
}

// Chat renders HTML, so text containing '<' (e.g. an error quoting pasted data)
// could vanish; escape everything we didn't write as markup ourselves.
const escapeHtml = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const whisperGM = (text: string) => sendChat(SPEAKER, `/w gm ${escapeHtml(text)}`)
const whisperGMHtml = (html: string) => sendChat(SPEAKER, `/w gm ${html}`)
// Diagnostics in the Mod (API) Scripts console.
const trace = (text: string) => log(`r20 flow: ${text}`)

// ── Coordinates ─────────────────────────────────────────────────────────────
const toPage = (a: PageLevel['anchor'], v: Vec) => ({ left: a.left + v.x * a.unit, top: a.top + v.y * a.unit })
const toGrid = (a: PageLevel['anchor'], left: number, top: number): Vec => ({ x: (left - a.left) / a.unit, y: (top - a.top) / a.unit })

// Door and window objects use an inverted y axis relative to graphics
// (confirmed in a live game: all doors from a native UVTT upload linked).
const doorCentre = (d: R20Obj) => ({ x: Number(d.get('x')), y: -Number(d.get('y')) })

// Replaces a door with a window or the other way round, keeping its position,
// shape and state. Doors and windows share these fields; isSecret is door-only.
function convertPortal(pageId: string, from: R20Obj, to: 'door' | 'window'): R20Obj | undefined {
  const attrs: Record<string, unknown> = { pageid: pageId }
  for (const k of ['x', 'y', 'path', 'color', 'isOpen', 'isLocked', ...(to === 'door' ? ['isSecret'] : [])]) {
    const v = from.get(k)
    if (v !== undefined) attrs[k] = v
  }
  const made = createObj(to, attrs)
  if (made) from.remove()
  return made
}

// "controlledby" is a comma-separated list of player ids, or "all".
function controllers(obj: R20Obj | undefined): string[] {
  return String(obj?.get('controlledby') ?? '').split(',').map(s => s.trim()).filter(Boolean)
    .map(id => id === 'all' ? '*' : getObj('player', id)?.get('_displayname'))
    .filter((n): n is string => !!n)
}

function tokenRef(t: R20Obj): TokenRef {
  const charId = t.get('represents')
  const character = charId ? getObj('character', charId) : undefined
  const players = [...new Set([...controllers(t), ...controllers(character)])]
  // Status markers look like "red", "dead@2" or "Custom Name::1234@3"; keep the name part.
  const markers = String(t.get('statusmarkers') ?? '').split(',').map(m => m.split('@')[0].split('::')[0].trim()).filter(Boolean)
  return {
    id: t.id,
    name: t.get('name') || 'A token',
    isPlayer: players.length > 0,
    character: character?.get('name'),
    players,
    markers,
  }
}

// ── Stairs to another map ───────────────────────────────────────────────────
// Roll20 can't move a token between pages, so a copy is made on the target page
// and the original removed. Mod scripts may only create graphics whose image is
// in the GM's own art library, as its "thumb" size; anything else (e.g. art
// straight from the marketplace) fails and the token stays where it was.
// Roll20 also expects the "?number" cache-buster its image URLs normally carry.
function libraryThumb(src: string) {
  const thumb = src.replace(/\/(med|original|max)\.(png|jpe?g|gif|webp)/i, '/thumb.$2')
  return thumb.includes('?') ? thumb : `${thumb}?${Date.now()}`
}

const characterNamed = (name: string) =>
  findObjs({ _type: 'character' }).find(c => String(c.get('name')).trim().toLowerCase() === name.trim().toLowerCase())

// Puts sheets the flow opened back to who could see and edit them before.
function revokeGrants(pl: PageLevel) {
  for (const [id, was] of Object.entries(pl.grants ?? {})) getObj('character', id)?.set(was)
  pl.grants = {}
}

function controllerIds(obj: R20Obj | undefined): string[] {
  return String(obj?.get('controlledby') ?? '').split(',').map(s => s.trim()).filter(id => id && id !== 'all')
}

// Sends players to a page: a player-specific page, or back with the party if
// the target is where the Player ribbon already is.
function movePlayers(playerIds: string[], pageId: string) {
  if (!playerIds.length) return
  const campaign = Campaign()
  const ribbon = campaign.get('playerpageid')
  const pages: Record<string, string> = { ...(campaign.get('playerspecificpages') || {}) }
  for (const id of playerIds) { if (pageId === ribbon) delete pages[id]; else pages[id] = pageId }
  // Roll20 only notices a change to this object when it is replaced outright.
  campaign.set({ playerspecificpages: false })
  campaign.set({ playerspecificpages: Object.keys(pages).length ? pages : false })
}

function moveToMap(token: TokenRef, to: StairsTarget, slot: number) {
  const src = getObj('graphic', token.id)
  if (!src) return
  const page = findObjs({ _type: 'page' }).find(p => String(p.get('name')).trim().toLowerCase() === to.page.trim().toLowerCase())
  if (!page) { whisperGM(`Flow: stairs lead to a page called "${to.page}", but there is no such page.`); return }
  const target = store().pages[page.id]
  if (!target) { whisperGM(`Flow: stairs lead to "${to.page}", but no flow is loaded there — select its map image and run !flow load on that page.`); return }
  const marker = target.level.markers.find(m => m.name.trim().toLowerCase() === to.marker.trim().toLowerCase())
  if (!marker) { whisperGM(`Flow: page "${to.page}" has no marker called "${to.marker}".`); return }

  // First free square around the marker, so tokens arriving one by one don't stack.
  const others = findObjs({ _type: 'graphic', _pageid: page.id, _subtype: 'token', layer: 'objects' })
    .map(o => toGrid(target.anchor, Number(o.get('left')), Number(o.get('top'))))
  let spot = marker as Vec
  for (let i = slot; i < slot + 25; i++) {
    const o = spreadOffset(i), c = { x: marker.x + o.x, y: marker.y + o.y }
    if (!others.some(p => Math.abs(p.x - c.x) < 0.5 && Math.abs(p.y - c.y) < 0.5)) { spot = c; break }
  }

  const attrs: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(JSON.parse(JSON.stringify(src)) as Record<string, unknown>)) {
    if (k === '_id' || k === '_type' || k === '_pageid' || k === '_cardid') continue
    attrs[k.startsWith('_') ? k.slice(1) : k] = v
  }
  const made = createObj('graphic', {
    ...attrs, pageid: page.id, imgsrc: libraryThumb(String(src.get('imgsrc'))), ...toPage(target.anchor, spot),
  })
  if (!made) {
    whisperGM(`Flow: couldn't move ${token.name} to "${to.page}" — Roll20 only lets scripts copy tokens whose image is in your own art library. Move it by hand.`)
    return
  }
  src.remove()
  const charId = src.get('represents')
  movePlayers([...new Set([...controllerIds(src), ...controllerIds(charId ? getObj('character', charId) : undefined)])], page.id)
  trace(`${token.name} moved to page ${page.id} at marker ${marker.name}`)
}

// ── Host ────────────────────────────────────────────────────────────────────
function makeHost(pageId: string): FlowHost {
  const pl = () => store().pages[pageId]
  return {
    teleport(token, to) {
      const t = getObj('graphic', token.id)
      if (t) t.set(toPage(pl().anchor, to))
    },
    setDoor(doorId: string, op: DoorOp) {
      const m = pl().doors[doorId]
      const d = m && getObj(m.type, m.id)
      if (!d) { whisperGM(`Flow: door "${pl().level.doors.find(x => x.id === doorId)?.name}" is not linked to a Roll20 door`); return }
      if (op === 'lock' || op === 'unlock') d.set({ isLocked: op === 'lock' })
      else d.set({ isOpen: op === 'open' ? true : op === 'close' ? false : !d.get('isOpen') })
    },
    setLight(lightId: string, op: LightOp) {
      const m = pl().lights[lightId]
      const g = m && getObj('graphic', m.id)
      if (!g) { whisperGM(`Flow: light "${pl().level.lights.find(x => x.id === lightId)?.name}" is not linked to a Roll20 light`); return }
      const isOn = !!(g.get('emits_bright_light') || g.get('emits_low_light'))
      const on = op === 'on' || (op === 'toggle' && !isOn)
      g.set({ emits_bright_light: on && m.bright, emits_low_light: on && m.low })
    },
    say(text, to, asCharacter) {
      const ch = asCharacter ? characterNamed(asCharacter) : undefined
      if (asCharacter && !ch) whisperGM(`Flow: no character called "${asCharacter}" to speak as; using "${SPEAKER}".`)
      sendChat(ch ? `character|${ch.id}` : SPEAKER, to === 'gm' ? `/w gm ${escapeHtml(text)}` : escapeHtml(text))
    },
    openSheet(character, token, who) {
      const ch = characterNamed(character)
      if (!ch) { whisperGM(`Flow: no character called "${character}" to open.`); return }
      let players: string[] = []
      if (who === 'token') {
        const g = token && getObj('graphic', token.id)
        const charId = g?.get('represents')
        players = [...new Set([...controllerIds(g ?? undefined), ...controllerIds(charId ? getObj('character', charId) : undefined)])]
        if (!players.length) { whisperGM(`Flow: ${token?.name ?? 'that token'} has no player, so nobody was given "${ch.get('name')}".`); return }
      }
      const page = pl()
      page.grants ??= {}
      page.grants[ch.id] ??= { inplayerjournals: String(ch.get('inplayerjournals') ?? ''), controlledby: String(ch.get('controlledby') ?? '') }
      // Journal access to open it, control to take items from it.
      const widen = (list: string) => who === 'all' ? 'all'
        : list.split(',').includes('all') ? list : [...new Set([...list.split(',').filter(Boolean), ...players])].join(',')
      ch.set({ inplayerjournals: widen(String(ch.get('inplayerjournals') ?? '')), controlledby: widen(String(ch.get('controlledby') ?? '')) })
      // Roll20 can't open a window for a player; a journal link opens it in one click.
      const label = String(ch.get('name')).replace(/[[\]()]/g, '')
      const link = `[Open ${escapeHtml(label)}](http://journal.roll20.net/character/${ch.id})`
      if (who === 'all') sendChat(SPEAKER, link)
      else for (const id of players) {
        const name = String(getObj('player', id)?.get('_displayname') ?? '').replace(/"/g, '')
        if (name) sendChat(SPEAKER, `/w "${name}" ${link}`)
      }
      trace(`opened sheet ${ch.id} "${label}" for ${who === 'all' ? 'all' : players.join(',')}`)
    },
    playSound(track, play) {
      const t = findObjs({ _type: 'jukeboxtrack', title: track })[0]
      if (!t) { whisperGM(`Flow: no jukebox track titled "${track}"`); return }
      t.set({ playing: play, softstop: false })
    },
    moveToMap,
    setDaylight(on, brightness) {
      const page = getObj('page', pageId)
      if (!page) return
      const enabled = on === 'toggle' ? !page.get('daylight_mode_enabled') : on
      page.set({ daylight_mode_enabled: enabled, ...(brightness !== undefined ? { daylightModeOpacity: brightness } : {}) })
    },
    playerTokens: () => findObjs({ _type: 'graphic', _pageid: pageId, _subtype: 'token', layer: 'objects' })
      .map(tokenRef).filter(t => t.isPlayer),
    now: () => Date.now(),
    setTimeout: (fn, ms) => {
      const list = timers.get(pageId) ?? []
      const t = setTimeout(() => { timers.set(pageId, (timers.get(pageId) ?? []).filter(x => x !== t)); fn() }, ms)
      list.push(t); timers.set(pageId, list)
    },
  }
}

function startRuntime(pageId: string): FlowRuntime {
  const pl = store().pages[pageId]
  const rt = new FlowRuntime(pl.level, makeHost(pageId), pl.runtime, e => {
    if (e.kind === 'error') whisperGM(`Flow error${e.node ? ` in ${pl.level.graph.nodes.find(n => n.id === e.node)?.type ?? 'node'}` : ''}: ${e.message}`)
  })
  runtimes.set(pageId, rt)
  return rt
}

// ── Loading ─────────────────────────────────────────────────────────────────
function nearest<T>(items: T[], pos: (t: T) => Vec, target: Vec, maxDist: number, taken: Set<T>): T | undefined {
  let best: T | undefined, bestD = maxDist * maxDist
  for (const it of items) {
    if (taken.has(it)) continue
    const p = pos(it), d = (p.x - target.x) ** 2 + (p.y - target.y) ** 2
    if (d <= bestD) { best = it; bestD = d }
  }
  return best
}

// ── Roll20 settings a UVTT file can't carry ─────────────────────────────────
// Applied on load, on top of what the UVTT import created. Property names are
// as a live game reports them (!flow inspect).

// Conventions not yet confirmed in a live game — flip here if Roll20 disagrees:
// dim light is measured beyond bright light (total reach = bright + dim), and a
// one-way wall with oneWayReversed false lets sight through from the right-hand
// side of its first→last point direction (y down), like the editor.
const DIM_IS_BEYOND_BRIGHT = true
const ONE_WAY_FLIPPED = false

type LevelDoor = FlowLevel['doors'][number]
type LevelLight = FlowLevel['lights'][number]

function doorSettings(d: LevelDoor, type: 'door' | 'window'): Record<string, unknown> {
  const s: Record<string, unknown> = {}
  if (d.open !== undefined) s.isOpen = d.open
  if (d.locked !== undefined) s.isLocked = d.locked
  if (type === 'door' && d.secret !== undefined) s.isSecret = d.secret
  if (type === 'window' && d.shuttered !== undefined) s.isShuttered = d.shuttered
  if (d.color) s.color = d.color
  return s
}

// Returns the settings plus which light kinds the light has when switched on.
function lightSettings(l: LevelLight, feetPerSquare: number) {
  if (l.range === undefined) return null
  const bright = Math.max(0, Math.min(l.bright ?? l.range / 2, l.range))
  const dim = DIM_IS_BEYOND_BRIGHT ? l.range - bright : l.range
  const on = l.on !== false
  const has = { bright: bright > 0, low: dim > 0 }
  const s: Record<string, unknown> = {
    emits_bright_light: on && has.bright, bright_light_distance: +(bright * feetPerSquare).toFixed(2),
    emits_low_light: on && has.low, low_light_distance: +(dim * feetPerSquare).toFixed(2),
  }
  if (l.color) s.lightColor = l.color
  if (l.dimOpacity !== undefined) s.dim_light_opacity = String(l.dimOpacity)
  for (const [key, cone] of [['bright', l.brightCone], ['dim', l.dimCone]] as const) {
    const directional = !!cone && cone.angle < 360
    s[`has_directional_${key}_light`] = directional
    s[`directional_${key}_light_total`] = directional ? cone!.angle : 0
    s[`directional_${key}_light_center`] = directional ? cone!.facing : 0
  }
  return { settings: s, has }
}

// A pathv2's points in page pixels: x/y is the centre of the points' bounding box.
function pathPoints(p: R20Obj): Vec[] {
  let pts: [number, number][]
  try { pts = JSON.parse(String(p.get('points'))) } catch { return [] }
  if (!Array.isArray(pts) || !pts.length || Number(p.get('rotation')) % 360) return []
  const xs = pts.map(q => q[0]), ys = pts.map(q => q[1])
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2
  const x = Number(p.get('x')), y = Number(p.get('y'))
  return pts.map(([px, py]) => ({ x: x + px - cx, y: y + py - cy }))
}

// Nearest segment of a polyline to a point: its index and the squared distance.
function nearestSegment(line: Vec[], p: Vec) {
  let best = { i: -1, d: Infinity }
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i], b = line[i + 1], dx = b.x - a.x, dy = b.y - a.y
    const len = dx * dx + dy * dy
    const t = len ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len)) : 0
    const d = (a.x + t * dx - p.x) ** 2 + (a.y + t * dy - p.y) ** 2
    if (d < best.d) best = { i, d }
  }
  return best
}

// Sets one-way and transparent walls. The UVTT import made one pathv2 per wall
// run; a pathv2 belongs to an editor wall when every point and segment middle
// lies on it.
function applyWallTypes(pageId: string, anchor: PageLevel['anchor'], walls: NonNullable<FlowLevel['walls']>) {
  const paths = findObjs({ _type: 'pathv2', _pageid: pageId, layer: 'walls' }).map(o => ({ o, pts: pathPoints(o) })).filter(p => p.pts.length > 1)
  const tol2 = (anchor.unit * 0.1) ** 2
  let changed = 0
  for (const w of walls) {
    const line = w.points.map(v => { const c = toPage(anchor, v); return { x: c.left, y: c.top } })
    for (const p of paths) {
      const probes = p.pts.flatMap((q, i) => i ? [q, { x: (q.x + p.pts[i - 1].x) / 2, y: (q.y + p.pts[i - 1].y) / 2 }] : [q])
      if (!probes.every(q => nearestSegment(line, q).d <= tol2)) continue
      const set: Record<string, unknown> = { barrierType: w.kind }
      if (w.kind === 'oneWay') {
        // Same direction as the editor's wall where the path starts?
        const [a, b] = p.pts, seg = nearestSegment(line, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }).i
        const wa = line[seg], wb = line[seg + 1]
        const same = (b.x - a.x) * (wb.x - wa.x) + (b.y - a.y) * (wb.y - wa.y) >= 0
        set.oneWayReversed = !!w.reversed !== !same !== ONE_WAY_FLIPPED
      }
      p.o.set(set)
      changed++
    }
  }
  return changed
}

function loadLevel(mapGraphic: R20Obj, notes: string) {
  trace(`load: map ${mapGraphic.id} on page ${mapGraphic.get('_pageid')}, layer ${mapGraphic.get('layer')}, GM notes ${notes.length} chars, starting ${JSON.stringify(notes.slice(0, 60))}`)
  let text = notes
  try { text = decodeURIComponent(notes) } catch { /* not URL-encoded */ }
  const level = decodeLevel(text)
  const pageId: string = mapGraphic.get('_pageid')
  const width = Number(mapGraphic.get('width')), height = Number(mapGraphic.get('height'))
  const anchor = {
    left: Number(mapGraphic.get('left')) - width / 2,
    top: Number(mapGraphic.get('top')) - height / 2,
    unit: width / level.grid.w,
  }
  if (Math.abs(height / level.grid.h - anchor.unit) > anchor.unit * 0.05) {
    whisperGM(`Flow: warning — the map image's aspect ratio does not match the level's ${level.grid.w}×${level.grid.h} grid.`)
  }
  const tolerance = anchor.unit * 0.75

  // Link exported doors/windows to what Roll20's UVTT import created, by position.
  const roll20Doors = [
    ...findObjs({ _type: 'door', _pageid: pageId }).map(o => ({ o, type: 'door' as const })),
    ...findObjs({ _type: 'window', _pageid: pageId }).map(o => ({ o, type: 'window' as const })),
  ]
  const doors: PageLevel['doors'] = {}
  const takenDoors = new Set<typeof roll20Doors[number]>()
  const unmatched: string[] = []
  const converted: string[] = []
  for (const d of level.doors) {
    const c = toPage(anchor, { x: (d.a.x + d.b.x) / 2, y: (d.a.y + d.b.y) / 2 })
    const hit = nearest(roll20Doors, r => doorCentre(r.o), { x: c.left, y: c.top }, tolerance, takenDoors)
    if (!hit) { unmatched.push(d.name); continue }
    takenDoors.add(hit)
    let obj = hit.o, type = hit.type
    if (d.kind && d.kind !== type) {
      const made = convertPortal(pageId, obj, d.kind)
      if (made) { obj = made; type = d.kind; converted.push(d.name) }
      else trace(`could not turn ${d.name} into a ${d.kind}`)
    }
    doors[d.id] = { type, id: obj.id }
    const settings = doorSettings(d, type)
    if (Object.keys(settings).length) obj.set(settings)
  }

  // Lights: graphics on the page that emit light (how Roll20's native UVTT
  // upload represents them; confirmed in a live game).
  const roll20Lights = findObjs({ _type: 'graphic', _pageid: pageId })
    .filter(g => g.get('emits_bright_light') || g.get('emits_low_light'))
  const lights: PageLevel['lights'] = {}
  const takenLights = new Set<R20Obj>()
  // A reload keeps lights linked last time: the flow may have switched them off,
  // and an unlit light can't be told apart from any other graphic.
  const prev = store().pages[pageId]?.lights ?? {}
  const page = getObj('page', pageId)
  const feetPerSquare = Number(page?.get('scale_number')) || 5
  const applyLight = (g: R20Obj, l: LevelLight) => {
    const r = lightSettings(l, feetPerSquare)
    if (!r) return null
    g.set(r.settings)
    return { id: g.id, bright: r.has.bright, low: r.has.low, on: l.on !== false }
  }
  const reused = new Set<string>()
  for (const l of level.lights) {
    const was = prev[l.id], wasObj = was && getObj('graphic', was.id)
    if (wasObj && !reused.has(wasObj.id)) { reused.add(wasObj.id); lights[l.id] = applyLight(wasObj, l) ?? { ...was }; continue }
    const c = toPage(anchor, l)
    const hit = nearest(roll20Lights.filter(g => !reused.has(g.id)), g => ({ x: Number(g.get('left')), y: Number(g.get('top')) }), { x: c.left, y: c.top }, tolerance, takenLights)
    if (hit) {
      takenLights.add(hit)
      lights[l.id] = applyLight(hit, l) ?? { id: hit.id, bright: !!hit.get('emits_bright_light'), low: !!hit.get('emits_low_light') }
    } else unmatched.push(l.name)
  }

  const wallsTyped = level.walls?.length ? applyWallTypes(pageId, anchor, level.walls) : 0
  if (level.page && page) page.set({
    dynamic_lighting_enabled: level.page.dynamicLighting,
    explorer_mode: level.page.explorer ? 'basic' : 'off',
    daylight_mode_enabled: level.page.daylight,
    daylightModeOpacity: level.page.daylightOpacity,
    lightrestrictmove: level.page.restrictMove,
  })

  const initialDoors: PageLevel['initialDoors'] = {}
  for (const [id, m] of Object.entries(doors)) {
    const d = getObj(m.type, m.id)
    if (d) initialDoors[id] = { isOpen: !!d.get('isOpen'), isLocked: !!d.get('isLocked') }
  }

  cancelTimers(pageId)
  const initialDaylight = page ? { on: !!page.get('daylight_mode_enabled'), brightness: Number(page.get('daylightModeOpacity')) || 1 } : undefined
  const before = store().pages[pageId]
  if (before) revokeGrants(before)
  store().pages[pageId] = { level, anchor, doors, lights, initialDoors, initialDaylight, runtime: emptyRuntimeState() }
  const rt = startRuntime(pageId)
  whisperGM(
    `Flow loaded: ${level.graph.nodes.length} nodes, ${level.zones.length} zones, ${level.markers.length} markers, ` +
    `${Object.keys(doors).length}/${level.doors.length} doors and ${Object.keys(lights).length}/${level.lights.length} lights linked.` +
    (converted.length ? ` Fixed door/window type: ${converted.join(', ')}.` : '') +
    (level.walls?.length ? ` Wall pieces set one-way/transparent: ${wallsTyped}.` : '') +
    (level.page ? ' Page settings applied.' : '') +
    (unmatched.length ? ` Not linked: ${unmatched.join(', ')}.` : ''))
  trace(`loaded on page ${pageId}: ${level.graph.nodes.length} nodes; doors linked ${Object.keys(doors).length}/${level.doors.length}, lights ${Object.keys(lights).length}/${level.lights.length}`)
  rt.dispatch({ type: 'start' })
}

// ── Commands ────────────────────────────────────────────────────────────────
function selectedGraphics(msg: ChatMsg) {
  return (msg.selected ?? []).filter(s => s._type === 'graphic').map(s => getObj('graphic', s._id)).filter((g): g is R20Obj => !!g)
}

// The page a command is about: the selected token's page, else the page the
// sender is currently viewing (GMs often work on a page other than the one the
// players are on), else the Player ribbon page.
function pageFor(msg: ChatMsg): string {
  return selectedGraphics(msg)[0]?.get('_pageid')
    || getObj('player', msg.playerid)?.get('_lastpage')
    || Campaign().get('playerpageid')
}

// Puts doors and lights back the way they were when the flow was loaded.
function restoreMap(pageId: string, pl: PageLevel): { doors: number; lights: number } {
  let doors = 0, lights = 0
  for (const [id, st] of Object.entries(pl.initialDoors ?? {})) {
    const m = pl.doors[id], d = m && getObj(m.type, m.id)
    if (d) { d.set({ isOpen: st.isOpen, isLocked: st.isLocked }); doors++ }
  }
  for (const m of Object.values(pl.lights)) {
    const g = getObj('graphic', m.id)
    const on = m.on !== false
    if (g) { g.set({ emits_bright_light: on && m.bright, emits_low_light: on && m.low }); lights++ }
  }
  revokeGrants(pl)
  if (pl.initialDaylight) getObj('page', pageId)?.set({ daylight_mode_enabled: pl.initialDaylight.on, daylightModeOpacity: pl.initialDaylight.brightness })
  return { doors, lights }
}

const HELP = [
  '<b>!flow load</b> — select the map image (with the flow code in its GM Notes) first',
  '<b>!flow unload</b> — stop the flow on this page',
  '<b>!flow reset</b> — restart the level: doors, lights and daylight back to how they were at load, flow state cleared, On Level Start runs again',
  '<b>!flow status</b> — show variables',
  '<b>!flow inspect</b> — write this page\'s door, window, wall, light and page properties to the Mod console',
  '<b>!flow run &lt;name&gt;</b> — fire On Command nodes (players may use this)',
].join('<br>')

function handleChat(msg: ChatMsg) {
  if (msg.type !== 'api') return
  const args = msg.content.trim().split(/\s+/)
  if (args[0] !== '!flow') return
  const cmd = args[1] ?? 'help'
  const gm = playerIsGM(msg.playerid)
  trace(`command "${msg.content}" from ${msg.who} (gm: ${gm}), selected: ${JSON.stringify(msg.selected ?? [])}`)

  if (cmd === 'run') {
    const name = args.slice(2).join(' ')
    const pageId = pageFor(msg)
    const rt = runtimes.get(pageId)
    if (!rt) { sendChat(SPEAKER, `/w "${msg.who}" No level flow is running on this page.`); return }
    const tok = selectedGraphics(msg).find(g => g.get('_subtype') === 'token')
    rt.dispatch({ type: 'command', name, token: tok ? tokenRef(tok) : null })
    return
  }
  if (!gm) { sendChat(SPEAKER, `/w "${msg.who}" Only the GM can use !flow ${cmd}.`); return }

  switch (cmd) {
    case 'load': {
      const map = selectedGraphics(msg)[0]
      if (!map) { whisperGM('Select the map image first, then run !flow load.'); return }
      // A graphic's GM Notes are a plain (URL-encoded) property; only handouts and
      // characters deliver notes through a callback.
      try { loadLevel(map, String(map.get('gmnotes') ?? '')) } catch (err) {
        trace(`load failed: ${(err as Error).stack ?? err}`)
        whisperGM(`Flow load failed: ${(err as Error).message}`)
      }
      return
    }
    case 'unload': {
      const pageId = pageFor(msg)
      cancelTimers(pageId)
      const old = store().pages[pageId]
      if (old) revokeGrants(old)
      delete store().pages[pageId]
      runtimes.delete(pageId)
      whisperGM('Flow unloaded for this page.')
      return
    }
    case 'reset': {
      const pageId = pageFor(msg)
      const pl = store().pages[pageId]
      if (!pl) { whisperGM('No flow on this page.'); return }
      cancelTimers(pageId)
      const restored = restoreMap(pageId, pl)
      pl.runtime = emptyRuntimeState()
      const rt = startRuntime(pageId)
      whisperGM(`Level reset: ${restored.doors} doors, ${restored.lights} lights and daylight restored, flow state cleared, On Level Start run.` +
        (pl.initialDoors ? '' : ' (Door states weren\'t recorded when this flow was loaded — run !flow load once to enable restoring them.)'))
      rt.dispatch({ type: 'start' })
      return
    }
    case 'status': {
      const pl = store().pages[pageFor(msg)]
      if (!pl) {
        const loaded = Object.keys(store().pages).map(id => getObj('page', id)?.get('name') ?? id)
        whisperGM(`No flow on this page.${loaded.length ? ` Flows are loaded on: ${loaded.join(', ')}.` : ' No flows are loaded yet — select the map image and run !flow load.'}`)
        return
      }
      const vars = Object.entries(pl.runtime.vars).map(([k, v]) => `${k} = ${v}`).join(', ') || 'none'
      whisperGM(`Flow running. Variables: ${vars}. Disabled zones: ${pl.runtime.disabledZones.length}.`)
      return
    }
    case 'inspect': {
      // Writes the raw properties of this page's Roll20 objects to the Mod
      // console, so the editor can be matched to the names a live game uses.
      const pageId = pageFor(msg)
      const dump = (label: string, o: R20Obj | undefined) => { if (o) log(`r20 inspect ${label}: ${JSON.stringify(o)}`) }
      const one = (type: string, extra: Record<string, unknown> = {}) => findObjs({ _type: type, _pageid: pageId, ...extra })
      dump('page', getObj('page', pageId))
      one('door').slice(0, 2).forEach(o => dump('door', o))
      one('window').slice(0, 2).forEach(o => dump('window', o))
      one('path', { layer: 'walls' }).slice(0, 3).forEach(o => dump('path', o))
      one('pathv2', { layer: 'walls' }).slice(0, 3).forEach(o => dump('pathv2', o))
      one('graphic').filter(g => g.get('emits_bright_light') || g.get('emits_low_light')).slice(0, 2).forEach(o => dump('light', o))
      for (const s of msg.selected ?? []) {
        const o = getObj(s._type, s._id)
        dump(`selected ${s._type}`, o)
        // The character sheet behind a token (e.g. a loot sheet): its fields,
        // including repeating sections such as item lists.
        const charId = o?.get('represents')
        const ch = charId ? getObj('character', charId) : undefined
        if (!ch) continue
        dump('character', ch)
        const attrs = findObjs({ _type: 'attribute', _characterid: ch.id })
        log(`r20 inspect attribute names: ${JSON.stringify(attrs.map(a => `${a.get('name')} (${JSON.stringify(a.get('current') ?? '').length} chars)`))}`)
        for (const a of attrs) {
          const name = String(a.get('name')), cur = a.get('current')
          const size = JSON.stringify(cur ?? '').length
          if (size <= 400) { log(`r20 inspect attr ${name}: ${JSON.stringify(a.get('max') ? [cur, a.get('max')] : cur)}`); continue }
          // Big blobs (newer sheets keep everything in one): only the settings that
          // look relevant, skipping the per-item records.
          let data: unknown = cur
          if (typeof cur === 'string') { try { data = JSON.parse(cur) } catch { /* plain text */ } }
          const hits: string[] = []
          const walk = (v: unknown, path: string) => {
            if (hits.length > 60 || !v || typeof v !== 'object') return
            for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
              const at = `${path}.${k}`
              if (k === 'integrants') { log(`r20 inspect attr ${name}${at}: ${Object.keys(x as object).length} records (items, conditions...)`); continue }
              if (/lock|dc|shop|loot|treasure|open|profile|hidden|visib/i.test(k)) hits.push(`${at} = ${JSON.stringify(x).slice(0, 200)}`)
              walk(x, at)
            }
          }
          walk(data, '')
          log(`r20 inspect attr ${name} (${size} chars), matching settings: ${hits.length ? hits.join(' | ') : 'none'}`)
        }
      }
      whisperGM('Inspect written to the Mod (API) Scripts console (lines starting "r20 inspect").')
      return
    }
    default:
      whisperGMHtml(HELP)
  }
}

// ── Events ──────────────────────────────────────────────────────────────────
// Changes made by Mod scripts (e.g. a Teleport) do not raise these events, which
// is what stops teleporter pads from bouncing tokens back and forth.
// Roll20's "restrict movement" stops tokens at walls but not at doors or
// windows (seen in a live game), and the UVTT walls have gaps where those are.
// So the script does it: a closed door or window stops player tokens. (For a
// window, open/closed is only about passing; its curtains decide sight.)
const cross = (o: Vec, a: Vec, b: Vec) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)
function segmentsCross(p1: Vec, p2: Vec, q1: Vec, q2: Vec) {
  const d1 = cross(q1, q2, p1), d2 = cross(q1, q2, p2), d3 = cross(p1, p2, q1), d4 = cross(p1, p2, q2)
  return d1 * d2 <= 0 && d3 * d4 <= 0 && (d1 !== 0 || d2 !== 0)
}

function closedPortalBetween(pl: PageLevel, from: Vec, to: Vec) {
  for (const d of pl.level.doors) {
    const m = pl.doors[d.id], o = m && getObj(m.type, m.id)
    if (!o || o.get('isOpen')) continue
    // Stretched a little past each end so a token can't slip past a corner.
    const dx = d.b.x - d.a.x, dy = d.b.y - d.a.y, len = Math.hypot(dx, dy) || 1, e = 0.1 / len
    const a = { x: d.a.x - dx * e, y: d.a.y - dy * e }, b = { x: d.b.x + dx * e, y: d.b.y + dy * e }
    if (segmentsCross(from, to, a, b)) return d
  }
  return null
}

function handleTokenMove(obj: R20Obj, prev: Record<string, any>) {
  if (obj.get('_subtype') !== 'token' || obj.get('layer') !== 'objects') return
  const left = Number(obj.get('left')), top = Number(obj.get('top'))
  if (prev.left === left && prev.top === top) return
  const pageId = obj.get('_pageid')
  const rt = runtimes.get(pageId)
  const pl = store().pages[pageId]
  if (!rt || !pl) return
  const ref = tokenRef(obj)
  const from = toGrid(pl.anchor, Number(prev.left), Number(prev.top)), to = toGrid(pl.anchor, left, top)
  if (ref.isPlayer && getObj('page', pageId)?.get('lightrestrictmove')) {
    const door = closedPortalBetween(pl, from, to)
    if (door) {
      // Changes made by a script don't raise events, so this won't loop.
      obj.set({ left: Number(prev.left), top: Number(prev.top) })
      trace(`${ref.name} stopped at ${door.kind ?? 'door'} ${door.name}`)
      return
    }
  }
  rt.tokenMoved(ref, from, to)
}

function handlePortalChange(obj: R20Obj, prev: Record<string, any>) {
  if (!!prev.isOpen === !!obj.get('isOpen')) return
  const pageId = obj.get('_pageid')
  const pl = store().pages[pageId]
  const rt = runtimes.get(pageId)
  if (!pl || !rt) return
  const levelId = Object.keys(pl.doors).find(k => pl.doors[k].id === obj.id)
  if (levelId) rt.dispatch({ type: 'door', door: levelId, open: !!obj.get('isOpen') })
}

on('ready', () => {
  for (const pageId of Object.keys(store().pages)) startRuntime(pageId)
  // Report failures instead of dropping the command silently.
  on('chat:message', (msg: ChatMsg) => {
    try { handleChat(msg) } catch (err) { whisperGM(`Flow command failed: ${(err as Error).message}`); log(err) }
  })
  on('change:graphic', handleTokenMove)
  // Research: what Roll20's interaction settings do. Logs any change to them.
  const watchInteraction = (obj: R20Obj, prev: Record<string, any>) => {
    const keys = ['interactionTriggered', 'interactionManualReset']
    if (keys.some(k => prev[k] !== obj.get(k))) {
      trace(`interaction on ${obj.get('_type')} ${obj.id} "${obj.get('name') ?? ''}": ` +
        keys.map(k => `${k} ${prev[k]} → ${obj.get(k)}`).join(', '))
    }
  }
  on('change:graphic', watchInteraction)
  on('change:pathv2', watchInteraction)
  on('change:door', handlePortalChange)
  on('change:window', handlePortalChange)
  log(`r20 Level Runtime ready (${runtimes.size} page flow${runtimes.size === 1 ? '' : 's'} restored)`)
})
