import type { LayerFlat, BlendMode } from './types'
import { h, type Child } from './ui/dom'
import { field, select } from './ui/view'

interface Props {
  layers: LayerFlat[]
  setLayers: (layers: LayerFlat[]) => void
  activeLayerId: string
  setActiveLayerId: (id: string) => void
}

const BLEND_MODES: BlendMode[] = [
  'source-over', 'multiply', 'screen', 'overlay', 'darken', 'lighten',
  'color-dodge', 'color-burn', 'hard-light', 'soft-light', 'difference',
  'exclusion', 'hue', 'saturation', 'color', 'luminosity'
]

const stopped = (fn: () => void) => (e: Event) => { e.stopPropagation(); fn() }

export function layersPanel({ layers, setLayers, activeLayerId, setActiveLayerId }: Props) {

  const addLayer = (type: 'layer' | 'group') => {
    const newId = `layer-${crypto.randomUUID()}`
    const activeIdx = layers.findIndex(l => l.id === activeLayerId)
    let parentId = null
    if (activeIdx >= 0 && type === 'layer') {
      const parent = layers[activeIdx].type === 'group' ? layers[activeIdx].id : layers[activeIdx].parentId
      parentId = parent
    }
    const newLayer: LayerFlat = {
      id: newId,
      name: type === 'layer' ? 'New Layer' : 'New Group',
      type,
      opacity: 1,
      blendMode: 'source-over',
      visible: true,
      expanded: true,
      parentId
    }
    const newLayers = [...layers]
    if (activeIdx >= 0) {
      newLayers.splice(activeIdx, 0, newLayer)
    } else {
      newLayers.unshift(newLayer)
    }
    setLayers(newLayers)
    setActiveLayerId(newId)
  }

  const deleteLayer = (id: string) => {
    // Cascade through every level of nested groups, regardless of array order.
    const toDelete = new Set<string>([id])
    let grew = true
    while (grew) {
      grew = false
      for (const l of layers) {
        if (l.parentId && toDelete.has(l.parentId) && !toDelete.has(l.id)) { toDelete.add(l.id); grew = true }
      }
    }
    const newLayers = layers.filter(l => !toDelete.has(l.id))
    // Keep at least one paintable layer.
    if (!newLayers.some(l => l.type === 'layer')) return
    setLayers(newLayers)
    if (toDelete.has(activeLayerId)) {
      setActiveLayerId((newLayers.find(l => l.type === 'layer') ?? newLayers[0]).id)
    }
  }

  // Reorders among siblings only; swapping with the adjacent array entry could
  // move a layer next to (or effectively into) a different group.
  const moveLayer = (id: string, dir: -1 | 1) => {
    const layer = layers.find(l => l.id === id)
    if (!layer) return
    const siblings = layers.map((l, i) => ({ l, i })).filter(({ l }) => l.parentId === layer.parentId)
    const pos = siblings.findIndex(({ l }) => l.id === id)
    const other = siblings[pos + dir]
    if (!other) return
    const idx = siblings[pos].i
    const newLayers = [...layers];
    [newLayers[idx], newLayers[other.i]] = [newLayers[other.i], newLayers[idx]]
    setLayers(newLayers)
  }

  const updateLayer = (id: string, updates: Partial<LayerFlat>) => {
    setLayers(layers.map(l => l.id === id ? { ...l, ...updates } : l))
  }

  const renderTree = (parentId: string | null, depth: number): Child =>
    layers.filter(l => l.parentId === parentId).map(layer => {
      const active = activeLayerId === layer.id
      return h('div', { key: layer.id, style: { display: 'flex', flexDirection: 'column', gap: 2, paddingLeft: depth > 0 ? 16 : 0 } },
        h('div', { style: {
          display: 'flex', alignItems: 'center', gap: 4, padding: '4px',
          background: active ? 'var(--accent-bg)' : 'transparent',
          border: '1px solid var(--border)', borderRadius: 4,
          color: active ? 'var(--accent)' : 'var(--text)',
        }, onClick: () => setActiveLayerId(layer.id) },
          h('button', { onClick: stopped(() => updateLayer(layer.id, { visible: !layer.visible })), style: { background: 'none', border: 'none', cursor: 'pointer', opacity: layer.visible ? 1 : 0.4 } },
            h('span', { style: { filter: layer.visible ? 'none' : 'grayscale(100%) opacity(50%)' } }, '👁')),
          layer.type === 'group' && h('button', { onClick: stopped(() => updateLayer(layer.id, { expanded: !layer.expanded })), style: { background: 'none', border: 'none', cursor: 'pointer' } },
            layer.expanded ? '▼' : '▶'),
          h('input', { type: 'text', value: layer.name,
            onInput: (e: Event) => updateLayer(layer.id, { name: field(e).value }),
            style: { flex: 1, border: 'none', background: 'none', color: 'inherit', fontSize: 13, fontWeight: layer.type === 'group' ? 'bold' : 'normal' },
            onClick: (e: Event) => e.stopPropagation() }),
          h('div', { style: { display: 'flex', flexDirection: 'column', gap: 1 } },
            h('button', { onClick: stopped(() => moveLayer(layer.id, -1)), style: { fontSize: 9, padding: '0 2px' } }, '▲'),
            h('button', { onClick: stopped(() => moveLayer(layer.id, 1)), style: { fontSize: 9, padding: '0 2px' } }, '▼')),
          h('button', { onClick: stopped(() => deleteLayer(layer.id)), style: { fontSize: 11, padding: '0 4px', color: '#ef4444', background: 'none', border: 'none', cursor: 'pointer' } }, '×')),

        active && h('div', { style: { display: 'flex', gap: 4, padding: '4px 8px', background: 'var(--code-bg)', borderRadius: 4, fontSize: 12 } },
          h('label', { style: { display: 'flex', alignItems: 'center', gap: 4 } }, 'Op:',
            h('input', { type: 'range', min: '0', max: '1', step: '0.05', value: layer.opacity,
              onInput: (e: Event) => updateLayer(layer.id, { opacity: Number(field(e).value) }), style: { width: 50 } })),
          h('select', { value: layer.blendMode, onChange: (e: Event) => updateLayer(layer.id, { blendMode: select(e).value as BlendMode }),
            style: { fontSize: 11, width: 80, background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border)', borderRadius: 4 } },
            BLEND_MODES.map(m => h('option', { key: m, value: m }, m)))),

        layer.type === 'group' && layer.expanded && h('div', { style: { display: 'flex', flexDirection: 'column', gap: 2 } },
          renderTree(layer.id, depth + 1)),
      )
    })

  const toolButton = { padding: '4px 8px', background: 'var(--code-bg)', border: '1px solid var(--border)', color: 'var(--text)', borderRadius: 4, cursor: 'pointer' }
  return h('div', { class: 'layers-panel', style: { width: 260, borderLeft: '2px solid var(--border)', background: 'var(--bg)', color: 'var(--text)', display: 'flex', flexDirection: 'column', padding: 8, gap: 8, height: '100%', overflowY: 'auto' } },
    h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } },
      h('h3', { style: { margin: 0, fontSize: 16, color: 'var(--text-h)' } }, 'Layers'),
      h('div', { style: { display: 'flex', gap: 4 } },
        h('button', { onClick: () => addLayer('layer'), title: 'New Layer', style: toolButton }, '+ L'),
        h('button', { onClick: () => addLayer('group'), title: 'New Group', style: toolButton }, '+ G'))),
    h('div', { style: { display: 'flex', flexDirection: 'column', gap: 4 } },
      renderTree(null, 0)),
  )
}
