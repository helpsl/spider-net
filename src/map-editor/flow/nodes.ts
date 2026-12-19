import {
  Branch, Chance, Compare, Cooldown, Delay, Gate, GetVar, Not, Once, Sequence, SetVar,
  type BaseCtx, type NodeDef as CoreNodeDef,
} from 'flowgraph'
import type {
  EntityKind, FlowEvent, FlowHost, FlowLevel, ParamValue, TokenRef, Value, Vec,
} from './types'

// The generic node model and the flow/variable nodes come from the shared
// flowgraph package; this file adds the Roll20 context and nodes.
export type { Category, ParamDef, PinDef, RunResult } from 'flowgraph'
export { defaultParams, findPin } from 'flowgraph'
import type { PinDef } from 'flowgraph'

export interface NodeCtx extends BaseCtx<Value> {
  host: FlowHost
  level: FlowLevel
  setZoneEnabled(zoneId: string, enabled: boolean | 'toggle'): void
}

export type NodeDef = CoreNodeDef<NodeCtx, FlowEvent>

const EXEC_IN: PinDef = { name: 'in', type: 'exec' }
const EXEC_OUT: PinDef = { name: 'out', type: 'exec' }
const TOKEN_OUT: PinDef = { name: 'token', type: 'token' }
const TOKEN_IN: PinDef = { name: 'token', type: 'token' }

export function parseRef(ref: ParamValue | undefined): { kind: EntityKind; id: string } | null {
  if (typeof ref !== 'string') return null
  const i = ref.indexOf(':')
  if (i <= 0) return null
  const kind = ref.slice(0, i) as EntityKind
  if (!['zone', 'marker', 'door', 'light'].includes(kind)) return null
  return { kind, id: ref.slice(i + 1) }
}

export function entityExists(level: FlowLevel, ref: ParamValue | undefined): boolean {
  const r = parseRef(ref)
  if (!r) return false
  const list = r.kind === 'zone' ? level.zones : r.kind === 'marker' ? level.markers
    : r.kind === 'door' ? level.doors : level.lights
  return list.some(e => e.id === r.id)
}

export function entityPoint(level: FlowLevel, ref: ParamValue | undefined): Vec | null {
  const r = parseRef(ref)
  if (r?.kind === 'marker') {
    const m = level.markers.find(m => m.id === r.id)
    return m ? { x: m.x, y: m.y } : null
  }
  if (r?.kind === 'zone') {
    const z = level.zones.find(z => z.id === r.id)
    return z ? { x: z.x + z.w / 2, y: z.y + z.h / 2 } : null
  }
  return null
}

const isToken = (v: Value): v is TokenRef => typeof v === 'object' && v !== null && !Array.isArray(v)
// The token(s) on a token wire, as a list.
export const tokensOf = (v: Value): TokenRef[] => Array.isArray(v) ? v : isToken(v) ? [v] : []
const num = (v: Value) => typeof v === 'number' ? v : Number(v) || 0

// Where the i-th of several teleported tokens lands, in grid squares from the
// destination: the centre, then the 8 squares around it, then the next ring.
export function spreadOffset(i: number): Vec {
  if (i === 0) return { x: 0, y: 0 }
  let ring = 1, first = 1
  while (i >= first + 8 * ring) { first += 8 * ring; ring++ }
  const cells: Vec[] = []
  for (let y = -ring; y <= ring; y++) for (let x = -ring; x <= ring; x++) if (Math.max(Math.abs(x), Math.abs(y)) === ring) cells.push({ x, y })
  // Nearest cells first (edges before corners).
  cells.sort((a, b) => (a.x ** 2 + a.y ** 2) - (b.x ** 2 + b.y ** 2))
  return cells[i - first]
}

// "{token}" -> token name(s), "{var.gold}" -> variable value.
function template(text: string, token: Value, vars: Record<string, number>) {
  const names = tokensOf(token).map(t => t.name)
  return text
    .replace(/\{token\}/g, names.length ? names.join(', ') : 'someone')
    .replace(/\{var\.([\w-]+)\}/g, (_, n) => String(vars[n] ?? 0))
}

const refOf = (ctx: NodeCtx, name: string) => parseRef(ctx.param(name))

// "Alice, bob*" → case-insensitive exact matches with * wildcards.
function patterns(list: string): RegExp[] {
  return list.split(',').map(s => s.trim()).filter(Boolean).map(p =>
    new RegExp('^' + p.split('*').map(part => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$', 'i'))
}

export type TokenFilter = 'player' | 'character' | 'name' | 'marker'

export function tokenMatches(t: TokenRef, by: TokenFilter, list: string): boolean {
  const pats = patterns(list)
  const any = (values: string[] | undefined) => (values ?? []).some(v => pats.some(p => p.test(v)))
  switch (by) {
    case 'player': return !!t.players?.includes('*') ? pats.length > 0 : any(t.players)
    case 'character': return any(t.character ? [t.character] : [])
    case 'name': return any([t.name])
    case 'marker': return any(t.markers)
  }
}

export const NODE_DEFS: NodeDef[] = [
  // ── Events ────────────────────────────────────────────────────────────────
  {
    type: 'OnEnterZone', title: 'On Enter Zone', category: 'event',
    description: 'Fires when a token moves into the zone. Tokens that cross the zone in a single move also count.',
    inputs: [], outputs: [EXEC_OUT, TOKEN_OUT],
    params: [{ name: 'zone', kind: 'entity', entities: ['zone'] }],
    match: (n, ev) => ev.type === 'enterZone' && n.params.zone === `zone:${ev.zone}`
      ? { pin: 'out', values: { token: ev.token } } : null,
  },
  {
    type: 'OnExitZone', title: 'On Exit Zone', category: 'event',
    description: 'Fires when a token leaves the zone.',
    inputs: [], outputs: [EXEC_OUT, TOKEN_OUT],
    params: [{ name: 'zone', kind: 'entity', entities: ['zone'] }],
    match: (n, ev) => ev.type === 'exitZone' && n.params.zone === `zone:${ev.zone}`
      ? { pin: 'out', values: { token: ev.token } } : null,
  },
  {
    type: 'OnDoor', title: 'On Door', category: 'event',
    description: 'Fires when someone opens or closes the door by hand. Changes made by the flow itself do not fire it.',
    inputs: [], outputs: [{ name: 'opened', type: 'exec' }, { name: 'closed', type: 'exec' }],
    params: [{ name: 'door', kind: 'entity', entities: ['door'] }],
    match: (n, ev) => ev.type === 'door' && n.params.door === `door:${ev.door}`
      ? { pin: ev.open ? 'opened' : 'closed', values: {} } : null,
  },
  {
    type: 'OnCommand', title: 'On Command', category: 'event',
    description: 'Fires on the chat command "!flow run <name>". The token output is the first selected token, if any. Handy for levers and buttons as player macros.',
    inputs: [], outputs: [EXEC_OUT, TOKEN_OUT],
    params: [{ name: 'name', kind: 'string', default: 'lever', placeholder: 'command name' }],
    match: (n, ev) => ev.type === 'command' && ev.name === n.params.name
      ? { pin: 'out', values: { token: ev.token } } : null,
  },
  {
    type: 'OnStart', title: 'On Level Start', category: 'event',
    description: 'Fires once when the level is loaded ("!flow load") or preview starts.',
    inputs: [], outputs: [EXEC_OUT], params: [],
    match: (_n, ev) => ev.type === 'start' ? { pin: 'out', values: {} } : null,
  },

  // ── Flow control ──────────────────────────────────────────────────────────
  Branch,
  Once,
  Cooldown,
  Gate,
  Sequence,
  {
    type: 'FilterToken', title: 'Filter Token', category: 'flow',
    description: 'Continues on "pass" if the token matches, otherwise "fail". "match" is a comma-separated list, case-insensitive, with * as a wildcard (e.g. "Alice, Bob" or "Goblin*"). "player" matches the display name of any player controlling the token or its character; "character" the character it represents; "name" the token name; "marker" its status markers. Given a group of tokens, it passes if any match, and its token output carries just the ones that matched. Chain filters for AND; route "fail" into another filter for OR.',
    inputs: [EXEC_IN, TOKEN_IN],
    outputs: [{ name: 'pass', type: 'exec' }, { name: 'fail', type: 'exec' }, { name: 'token', type: 'token', label: 'matched' }],
    params: [
      { name: 'by', kind: 'enum', options: ['player', 'character', 'name', 'marker'], default: 'player' },
      { name: 'match', kind: 'string', default: '', placeholder: 'e.g. Alice, Bob' },
    ],
    run: ctx => {
      const input = ctx.input('token')
      const tokens = tokensOf(input)
      if (!tokens.length) { if (!Array.isArray(input)) ctx.error('No token to filter'); ctx.setOutput('token', []); return 'fail' }
      const matched = tokens.filter(t => tokenMatches(t, ctx.param('by') as TokenFilter, String(ctx.param('match'))))
      ctx.setOutput('token', isToken(input) ? (matched[0] ?? null) : matched)
      return matched.length ? 'pass' : 'fail'
    },
    check: n => String(n.params.match ?? '').trim() ? null : 'Filter Token: "match" is empty, so nothing will pass',
  },
  { ...Delay, description: 'Waits, then continues. Pending delays are lost if the Roll20 sandbox restarts.' },
  Chance,

  // ── Data ──────────────────────────────────────────────────────────────────
  { ...GetVar, description: 'Reads a level variable (numbers; unset variables are 0).' },
  Compare,
  {
    type: 'IsPlayer', title: 'Is Player Token', category: 'data',
    description: 'True if the token is controlled by a player (not a GM-only NPC).',
    inputs: [TOKEN_IN], outputs: [{ name: 'result', type: 'bool' }], params: [],
    evaluate: ctx => { const ts = tokensOf(ctx.input('token')); return { result: ts.length > 0 && ts.every(t => t.isPlayer) } },
  },
  {
    type: 'PlayerTokens', title: 'All Player Tokens', category: 'data',
    description: 'Every token on the level controlled by a player, as a group. Wire it into Teleport (e.g. from On Level Start) to move the whole party; use Filter Token to pick some of them. In preview this is the test token, if it has players.',
    inputs: [], outputs: [{ name: 'token', type: 'token', label: 'tokens' }], params: [],
    evaluate: ctx => ({ token: ctx.host.playerTokens() }),
  },
  Not,

  // ── Actions ───────────────────────────────────────────────────────────────
  {
    type: 'Teleport', title: 'Teleport', category: 'action',
    description: 'Moves the token to a marker, or to the centre of a zone. A group of tokens is spread over the squares around it. Teleporting does not fire zone events, so teleporter pads cannot bounce tokens back and forth.',
    inputs: [EXEC_IN, TOKEN_IN], outputs: [EXEC_OUT],
    params: [{ name: 'to', kind: 'entity', entities: ['marker', 'zone'] }],
    run: ctx => {
      const input = ctx.input('token')
      const tokens = tokensOf(input)
      if (!tokens.length) {
        if (!Array.isArray(input)) { ctx.error('No token to teleport'); return null }
        return 'out'   // an empty group is fine: nobody to move
      }
      const to = entityPoint(ctx.level, ctx.param('to'))
      if (!to) { ctx.error('Teleport destination is missing'); return null }
      tokens.forEach((t, i) => {
        const o = spreadOffset(i)
        ctx.host.teleport(t, { x: to.x + o.x, y: to.y + o.y })
      })
      return 'out'
    },
  },
  {
    type: 'GoToMap', title: 'Go To Map', category: 'action',
    description: 'Moves the token to a marker on another map (Roll20 page, by name), and takes its players there. The flow must be loaded on that page too. In the editor preview this is only logged.',
    inputs: [EXEC_IN, TOKEN_IN], outputs: [EXEC_OUT],
    params: [
      { name: 'page', kind: 'string', default: '', placeholder: 'Roll20 page name' },
      { name: 'marker', kind: 'string', default: '', placeholder: 'marker name on that page' },
    ],
    run: ctx => {
      const page = String(ctx.param('page') ?? '').trim(), marker = String(ctx.param('marker') ?? '').trim()
      if (!page || !marker) { ctx.error('Page and marker must be set'); return null }
      tokensOf(ctx.input('token')).forEach((t, i) => ctx.host.moveToMap(t, { page, marker }, i))
      return 'out'
    },
    check: n => !String(n.params.page ?? '').trim() || !String(n.params.marker ?? '').trim() ? 'Set the page and marker names' : null,
  },
  {
    type: 'SetDaylight', title: 'Set Daylight', category: 'action',
    description: 'Turns the page\'s daylight mode on, off, or toggles it, and optionally sets its brightness (1-100%; 0 keeps the current brightness).',
    inputs: [EXEC_IN, { name: 'brightness', type: 'number', label: 'brightness %' }], outputs: [EXEC_OUT],
    params: [
      { name: 'op', kind: 'enum', options: ['on', 'off', 'toggle'], default: 'on' },
      { name: 'brightness', kind: 'number', default: 0, min: 0, step: 5 },
    ],
    run: ctx => {
      const pct = num(ctx.input('brightness'))
      const op = ctx.param('op')
      ctx.host.setDaylight(op === 'toggle' ? 'toggle' : op === 'on', pct > 0 ? Math.min(100, pct) / 100 : undefined)
      return 'out'
    },
  },
  {
    type: 'SetDoor', title: 'Set Door', category: 'action',
    description: 'Opens, closes, toggles, locks or unlocks a door or window.',
    inputs: [EXEC_IN], outputs: [EXEC_OUT],
    params: [
      { name: 'door', kind: 'entity', entities: ['door'] },
      { name: 'op', kind: 'enum', options: ['open', 'close', 'toggle', 'lock', 'unlock'], default: 'open' },
    ],
    run: ctx => {
      const r = refOf(ctx, 'door')
      if (!r) { ctx.error('Door is not set'); return null }
      ctx.host.setDoor(r.id, ctx.param('op') as 'open')
      return 'out'
    },
  },
  {
    type: 'SetLight', title: 'Set Light', category: 'action',
    description: 'Turns a light on, off, or toggles it.',
    inputs: [EXEC_IN], outputs: [EXEC_OUT],
    params: [
      { name: 'light', kind: 'entity', entities: ['light'] },
      { name: 'op', kind: 'enum', options: ['on', 'off', 'toggle'], default: 'toggle' },
    ],
    run: ctx => {
      const r = refOf(ctx, 'light')
      if (!r) { ctx.error('Light is not set'); return null }
      ctx.host.setLight(r.id, ctx.param('op') as 'on')
      return 'out'
    },
  },
  {
    type: 'SetZone', title: 'Enable Zone', category: 'action',
    description: 'Enables or disables a zone. Disabled zones fire no enter/exit events.',
    inputs: [EXEC_IN], outputs: [EXEC_OUT],
    params: [
      { name: 'zone', kind: 'entity', entities: ['zone'] },
      { name: 'op', kind: 'enum', options: ['enable', 'disable', 'toggle'], default: 'disable' },
    ],
    run: ctx => {
      const r = refOf(ctx, 'zone')
      if (!r) { ctx.error('Zone is not set'); return null }
      const op = ctx.param('op')
      ctx.setZoneEnabled(r.id, op === 'toggle' ? 'toggle' : op === 'enable')
      return 'out'
    },
  },
  {
    type: 'Say', title: 'Say', category: 'action',
    description: 'Posts a chat message to everyone or whispers the GM. Use {token} for the token name and {var.name} for a variable. "As character" speaks as that Roll20 character (e.g. a chest\'s sheet).',
    inputs: [EXEC_IN, TOKEN_IN], outputs: [EXEC_OUT],
    params: [
      { name: 'text', kind: 'string', default: '{token} triggers a trap!' },
      { name: 'to', kind: 'enum', options: ['all', 'gm'], default: 'gm' },
      { name: 'as', label: 'as character', kind: 'string', default: '', placeholder: 'character name (optional)' },
    ],
    run: ctx => {
      const as = String(ctx.param('as') ?? '').trim()
      ctx.host.say(template(String(ctx.param('text')), ctx.input('token'), ctx.vars), ctx.param('to') === 'all' ? 'all' : 'gm', as || undefined)
      return 'out'
    },
  },
  {
    type: 'OpenSheet', title: 'Open Sheet', category: 'action',
    description: 'Lets the token\'s players (or everyone) open and edit a character sheet, such as a Treasure sheet to loot, and whispers them a link that opens it. Roll20 can\'t open windows for players, so they click the link. Reset takes the access away again.',
    inputs: [EXEC_IN, TOKEN_IN], outputs: [EXEC_OUT],
    params: [
      { name: 'character', kind: 'string', default: '', placeholder: 'character / Treasure sheet name' },
      { name: 'who', kind: 'enum', options: ['token', 'all'], default: 'token' },
    ],
    run: ctx => {
      const character = String(ctx.param('character') ?? '').trim()
      if (!character) { ctx.error('Character is not set'); return null }
      const who = ctx.param('who') === 'all' ? 'all' : 'token'
      const tokens = tokensOf(ctx.input('token'))
      if (who === 'token' && !tokens.length) { ctx.error('No token: wire the token whose players get the sheet'); return null }
      if (who === 'all') ctx.host.openSheet(character, null, 'all')
      else for (const t of tokens) ctx.host.openSheet(character, t, 'token')
      return 'out'
    },
    check: n => !String(n.params.character ?? '').trim() ? 'Set the character name' : null,
  },
  {
    type: 'PlaySound', title: 'Play Sound', category: 'action',
    description: 'Plays or stops a Roll20 jukebox track by its title.',
    inputs: [EXEC_IN], outputs: [EXEC_OUT],
    params: [
      { name: 'track', kind: 'string', default: '', placeholder: 'jukebox track title' },
      { name: 'op', kind: 'enum', options: ['play', 'stop'], default: 'play' },
    ],
    run: ctx => { ctx.host.playSound(String(ctx.param('track')), ctx.param('op') !== 'stop'); return 'out' },
  },
  { ...SetVar, description: 'Sets or adds to a level variable.' },
]

export const NODE_DEF_MAP: Record<string, NodeDef> = Object.fromEntries(NODE_DEFS.map(d => [d.type, d]))
