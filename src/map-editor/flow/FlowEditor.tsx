import { useLayoutEffect, useMemo, useRef } from 'react'
import { FlowEditor as SharedFlowEditor, type EntityProvider } from 'flowgraph/editor'
import { NODE_DEFS } from './nodes'
import type { Tracer } from './tracer'
import type { Commit, EntityKind, FlowGraph, FlowLevel, PinType } from './types'
import type { Issue } from './validate'

// The shared flowgraph editor with r20's palette, wire types and entities. It is
// plain DOM: this component makes it once and passes each render's props to it.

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
  const host = useRef<HTMLDivElement>(null)
  const editor = useRef<SharedFlowEditor | null>(null)
  const change = useRef(onChange)
  change.current = onChange

  useLayoutEffect(() => {
    const e = new SharedFlowEditor(host.current!, {
      graph, specs: NODE_DEFS, issues, tracer, pinColors: WIRE_COLORS, entities,
      onChange: (g, commit) => change.current(g, commit),
    })
    editor.current = e
    return () => { e.destroy(); editor.current = null }
  }, [])   // made once: the effect below passes later props

  useLayoutEffect(() => { editor.current?.update({ graph, issues, tracer, entities }) }, [graph, issues, tracer, entities])

  // display: contents, so the editor's own box (.flow-editor) is laid out as before.
  return <div ref={host} style={{ display: 'contents' }} />
}
