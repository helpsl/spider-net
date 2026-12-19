import { FlowEditor, type EntityProvider } from 'flowgraph/editor'
import type { Editor } from '../editor/Editor'
import { hosted } from '../ui/dom'
import { NODE_DEFS } from './nodes'
import type { EntityKind, FlowLevel, PinType } from './types'
import { validateLevel } from './validate'

// The shared flowgraph editor with r20's palette, wire types and entities,
// following the map editor's flow.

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

// The flow view's editor, as a part of the page: made when the view opens,
// updated from the editor on each render, stopped when it closes.
export function flowView(ed: Editor) {
  let editor: FlowEditor | null = null
  const options = () => {
    const level = ed.flowLevel()
    return { graph: ed.getSnapshot().flow, issues: validateLevel(level), entities: levelEntities(level) }
  }
  return hosted('flow',
    () => {
      // Made in a box of its own, then moved into the page; patch updates it once there.
      editor = new FlowEditor(document.createElement('div'), {
        ...options(), specs: NODE_DEFS, tracer: ed.tracer, pinColors: WIRE_COLORS, onChange: ed.setFlow,
      })
      return editor.element
    },
    () => editor?.update(options()),
    () => { editor?.destroy(); editor = null })
}
