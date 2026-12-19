import { useMemo } from 'react'
import { FlowEditor as SharedFlowEditor, type EntityProvider } from 'flowgraph/editor'
import { NODE_DEFS } from './nodes'
import type { Tracer } from './tracer'
import type { Commit, EntityKind, FlowGraph, FlowLevel, PinType } from './types'
import type { Issue } from './validate'

// The shared flowgraph editor with r20's palette, wire types and entities.

interface Props {
  graph: FlowGraph
  level: FlowLevel                                   // entity choices for params
  issues: Issue[]
  onChange(graph: FlowGraph, commit: Commit): void   // 'none' = transient (mid-drag)
  tracer: Tracer
}

const WIRE_COLORS: Record<PinType, string> = {
  exec: '#e5e7eb', token: '#fbbf24', number: '#22d3ee', bool: '#f87171', string: '#f472b6',
}
const ENTITY_LABEL: Record<EntityKind, string> = { zone: 'Zones', marker: 'Markers', door: 'Doors & windows', light: 'Lights' }

function levelEntities(level: FlowLevel): EntityProvider {
  const list = (kind: EntityKind) => kind === 'zone' ? level.zones : kind === 'marker' ? level.markers : kind === 'door' ? level.doors : level.lights
  const all = (['zone', 'marker', 'door', 'light'] as EntityKind[]).flatMap(k => list(k).map(e => `${k}:${e.id}`))
  return {
    groups: kinds => (kinds as EntityKind[]).map(kind => ({
      kind, label: ENTITY_LABEL[kind], items: list(kind).map(e => ({ value: `${kind}:${e.id}`, name: e.name })),
    })),
    known: v => all.includes(v),
  }
}

export function FlowEditor({ graph, level, issues, onChange, tracer }: Props) {
  const entities = useMemo(() => levelEntities(level), [level])
  return <SharedFlowEditor graph={graph} specs={NODE_DEFS} issues={issues} onChange={onChange} tracer={tracer}
    pinColors={WIRE_COLORS} entities={entities} />
}
