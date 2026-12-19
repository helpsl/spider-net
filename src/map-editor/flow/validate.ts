import { validateGraph, type Issue } from 'flowgraph'
import { NODE_DEF_MAP, entityExists, parseRef } from './nodes'
import type { FlowLevel } from './types'

export type { Issue } from 'flowgraph'

const KIND_LABEL = { zone: 'Zone', marker: 'Marker', door: 'Door', light: 'Light' } as const

export function validateLevel(level: FlowLevel): Issue[] {
  return validateGraph(level.graph, NODE_DEF_MAP, {
    entityIssue: (v, p, def) => {
      if (entityExists(level, v)) return null
      const kind = parseRef(v)?.kind
      return `${def.title}: ${kind ? KIND_LABEL[kind] : 'target'} "${p.label ?? p.name}" no longer exists`
    },
  })
}
