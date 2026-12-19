import { FlowEngine } from 'flowgraph'
import { NODE_DEF_MAP, type NodeCtx } from './nodes'
import type { FlowEvent, FlowHost, FlowLevel, RuntimeState, TokenRef, TraceEvent, Vec } from './types'
import { emptyRuntimeState } from './types'

type Rect = { x: number; y: number; w: number; h: number }

function contains(r: Rect, p: Vec) {
  return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h
}

// Liang–Barsky: does the segment a→b touch the rectangle anywhere?
export function segmentHitsRect(a: Vec, b: Vec, r: Rect) {
  let t0 = 0, t1 = 1
  const dx = b.x - a.x, dy = b.y - a.y
  const checks: [number, number][] = [[-dx, a.x - r.x], [dx, r.x + r.w - a.x], [-dy, a.y - r.y], [dy, r.y + r.h - a.y]]
  for (const [p, q] of checks) {
    if (p === 0) { if (q < 0) return false; continue }
    const t = q / p
    if (p < 0) { if (t > t1) return false; if (t > t0) t0 = t }
    else { if (t < t0) return false; if (t < t1) t1 = t }
  }
  return true
}

// The Roll20 side of the shared flowgraph engine: zones, token moves and stairs,
// with the host and level added to every node's context.
export class FlowRuntime {
  private engine: FlowEngine<NodeCtx, FlowEvent>
  readonly state: RuntimeState
  private level: FlowLevel
  private host: FlowHost

  // `state` is mutated in place, so a host can pass an object it persists itself.
  constructor(level: FlowLevel, host: FlowHost, state?: RuntimeState, trace?: (e: TraceEvent) => void) {
    this.level = level
    this.host = host
    this.state = state ?? emptyRuntimeState()
    this.engine = new FlowEngine<NodeCtx, FlowEvent>(level.graph, NODE_DEF_MAP, {
      state: this.state,
      trace,
      now: () => host.now(),
      random: () => (host.random ?? Math.random)(),
      schedule: (fn, ms) => host.setTimeout(fn, ms),
      extend: base => ({
        ...base, host, level,
        setZoneEnabled: (zoneId, enabled) => {
          const on = enabled === 'toggle' ? !this.zoneEnabled(zoneId) : enabled
          const rest = this.state.disabledZones.filter(z => z !== zoneId)
          this.state.disabledZones = on ? rest : [...rest, zoneId]
        },
      }),
    })
  }

  zoneEnabled(id: string) { return !this.state.disabledZones.includes(id) }

  dispatch(ev: FlowEvent) { this.engine.dispatch(ev) }

  // Positions are token centres in grid units. Checks the whole path, so a token
  // dragged across a zone in one move gets both enter and exit.
  tokenMoved(token: TokenRef, from: Vec, to: Vec) {
    const events: FlowEvent[] = []
    for (const z of this.level.zones) {
      if (!this.zoneEnabled(z.id)) continue
      const inFrom = contains(z, from), inTo = contains(z, to)
      const crossed = !inFrom && !inTo && segmentHitsRect(from, to, z)
      if (!inFrom && (inTo || crossed)) events.push({ type: 'enterZone', zone: z.id, token })
      if (!inTo && (inFrom || crossed)) events.push({ type: 'exitZone', zone: z.id, token })
    }
    for (const ev of events) this.dispatch(ev)
    // Stairs move the token after the zone's own events, so the flow can still
    // react to it (say something, count visitors) on the way out.
    for (const ev of events) {
      if (ev.type !== 'enterZone') continue
      const stairs = this.level.zones.find(z => z.id === ev.zone)?.stairs
      if (stairs?.page && stairs.marker && this.zoneEnabled(ev.zone)) { this.host.moveToMap(token, stairs, 0); break }
    }
  }
}
