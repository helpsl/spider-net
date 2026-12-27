import { EDGE_TOOLS, EXPORT_PPG_OPTIONS, FLOOR_COLORS, FLOOR_TOOLS } from '../editor/constants'
import { TEXTURES, textureThumb, type TextureId } from '../editor/textures'
import { h } from './dom'
import { brushSwatch } from './PropsBars'
import { field, select, type View } from './view'

const rule = () => h('hr', { style: { margin: '4px 0', border: 'none', borderTop: '1px solid var(--border)' } })

export function drawBar({ ed, snap, ui, set }: View) {
  const { brush } = snap
  const pickColor = (color: string) => { ed.setBrush({ color, texture: null }); ed.selectTool('paint') }
  const pickTexture = (texture: TextureId) => { ed.setBrush({ texture }); ed.selectTool('paint') }
  const texture = TEXTURES.find(t => t.id === brush.texture)
  const paintLabel = texture?.label ?? FLOOR_TOOLS.find(t => FLOOR_COLORS[t.type] === brush.color)?.label ?? 'Custom'
  const swatch = brushSwatch(snap)
  const range = (min: number, max: number, step: number | undefined, value: number, onSet: (v: number) => void) =>
    h('input', { type: 'range', min, max, step, value, onInput: (e: Event) => onSet(Number(field(e).value)) })

  return h('div', { class: 'toolbar draw-bar' },
    h('div', { class: 'tool-group' },
      EDGE_TOOLS.map(({ type, label, swatch }) =>
        h('button', { key: type, class: snap.tool === type ? 'active' : '', style: { '--swatch': swatch }, onClick: () => ed.selectTool(type) }, label))),
    h('div', { class: 'tool-group floor-group', style: { position: 'relative' } },
      h('button', { class: `floor-btn${snap.tool === 'paint' ? ' active' : ''}`, style: { '--swatch': swatch }, title: 'Paint Tool',
        onClick: () => { ed.selectTool('paint'); set({ paintMenu: !ui.paintMenu }) } },
        `Paint (${paintLabel})`),
      ui.paintMenu && h('div', { class: 'paint-menu', style: {
        position: 'absolute', top: '100%', left: 0, marginTop: 4,
        background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 4,
        padding: 8, display: 'flex', flexDirection: 'column', gap: 4,
        boxShadow: 'var(--shadow)', zIndex: 100,
      } },
        h('div', { style: { display: 'flex', alignItems: 'center', gap: 8 } },
          h('input', { type: 'color', value: brush.color, onInput: (e: Event) => pickColor(field(e).value),
            style: { width: 32, height: 32, padding: 0, border: 'none', borderRadius: 4, cursor: 'pointer' } }),
          h('span', { style: { fontSize: 14 } }, 'Custom Color')),
        rule(),
        h('button', { class: 'paint-menu-toggle', onClick: () => set({ presets: !ui.presets }),
          style: { width: '100%', textAlign: 'left', background: 'none', border: 'none', padding: '4px 0', cursor: 'pointer', fontSize: 13, fontWeight: 'bold', color: 'var(--text-h)' } },
          ui.presets ? '▼ Presets' : '▶ Presets'),
        ui.presets && h('div', { style: { display: 'flex', flexDirection: 'column', gap: 4 } },
          FLOOR_TOOLS.map(({ type, label }) =>
            h('button', { key: type, class: `floor-btn${!brush.texture && brush.color === FLOOR_COLORS[type] ? ' active' : ''}`,
              style: { '--swatch': FLOOR_COLORS[type], display: 'block', width: '100%', textAlign: 'left' },
              onClick: () => pickColor(FLOOR_COLORS[type]), title: label }, label))),
        rule(),
        h('div', { class: 'paint-menu-heading' }, 'Textures'),
        h('div', { class: 'texture-grid' },
          TEXTURES.map(t =>
            h('button', { key: t.id, class: brush.texture === t.id ? 'active' : '', title: t.label, onClick: () => pickTexture(t.id) },
              h('img', { src: textureThumb(t.id), alt: '' }),
              h('span', null, t.label)))),
        rule(),
        h('label', { style: { fontSize: 12 } }, 'Bucket fills',
          h('select', { value: snap.bucket, onChange: (e: Event) => ed.setBucket(select(e).value as 'similar' | 'walls'), style: { marginLeft: 6 } },
            h('option', { value: 'similar' }, 'similar colour'),
            h('option', { value: 'walls' }, 'whole area inside walls'))),
        h('label', { style: { fontSize: 12 } }, 'Radius: ', brush.radius),
        range(5, 100, undefined, brush.radius, v => ed.setBrush({ radius: v })),
        h('label', { style: { fontSize: 12 } }, 'Opacity: ', Math.round(brush.opacity * 100), '%'),
        range(0.05, 1, 0.05, brush.opacity, v => ed.setBrush({ opacity: v })),
        h('label', { style: { fontSize: 12 } }, 'Falloff: ', Math.round(brush.falloff * 100), '%'),
        range(0, 1, 0.05, brush.falloff, v => ed.setBrush({ falloff: v })),
      ),
      h('button', { class: snap.fill ? 'active fill-btn' : 'fill-btn', onClick: ed.toggleFill, title: 'Flood Fill' }, 'Bucket'),
      h('button', { class: snap.tool === 'shape' ? 'active fill-btn' : 'fill-btn', onClick: () => ed.selectTool('shape'), title: 'Fill or erase rectangles, ellipses and polygons' }, 'Shape'),
      h('button', { class: snap.tool === 'eraser' ? 'active' : '', onClick: () => ed.selectTool('eraser') }, 'Eraser')),
    h('label', { class: 'export-res', title: 'Pixels per grid square in the exported image (Roll20 uses 70)' }, 'px/grid',
      h('select', { value: snap.exportPPG, onChange: (e: Event) => ed.setExportPPG(Number(select(e).value)) },
        EXPORT_PPG_OPTIONS.map(v => h('option', { key: v, value: v }, v)))),
    h('button', { class: 'export', onClick: ed.exportUvtt }, 'Export uvtt'),
    h('button', { class: 'export', onClick: ed.exportFlow,
      title: 'Downloads map.flow.txt and copies it to the clipboard. Paste it into the map image\'s GM Notes in Roll20, then run !flow load with the map selected.' },
      'Export flow'),
  )
}
