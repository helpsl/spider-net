import { TILE_SIZE } from '../editor/constants'
import type { EditorSnapshot } from '../editor/Editor'
import { lightLabel, portalLabel } from '../flow/level'
import type { StairsTarget, ZoneEntity } from '../flow/types'
import { STAMP_KINDS, stampThumb } from '../editor/stamps'
import { textureThumb } from '../editor/textures'
import { DEFAULT_DIM_OPACITY, DEFAULT_PORTAL_WIDTH, lightBright, type Light, type LightCone, type VectorPortal, type Wall, type WallBarrier } from '../types'
import { h, type Child } from './dom'
import { field, type View } from './view'

// CSS background showing the current paint (texture thumbnail or colour).
export const brushSwatch = (snap: EditorSnapshot) =>
  snap.brush.texture ? `url(${textureThumb(snap.brush.texture)}) center / cover` : snap.brush.color

const onValue = (fn: (value: string) => void) => (e: Event) => fn(field(e).value)
const onNumber = (fn: (value: number) => void) => (e: Event) => fn(Number(field(e).value))
const onChecked = (fn: (checked: boolean) => void) => (e: Event) => fn(field(e).checked)
const range = (min: number, max: number, step: number | undefined, value: number, onSet: (v: number) => void) =>
  h('input', { type: 'range', min, max, step, value, onInput: onNumber(onSet) })
const checkbox = (checked: boolean, onSet: (v: boolean) => void) => h('input', { type: 'checkbox', checked, onChange: onChecked(onSet) })

export function previewBar({ ed, snap, ui, set }: View) {
  const t = snap.testToken
  return h('div', { class: 'toolbar props-bar preview-bar' },
    h('span', { class: 'props-label' }, 'Preview'),
    ([['name', 'Token', 'Test token'], ['character', 'Character', 'none'], ['players', 'Players', 'none = NPC'], ['markers', 'Markers', 'e.g. red, dead']] as const).map(([k, label, ph]) =>
      h('label', { class: 'prop-item', key: k }, label,
        h('input', { type: 'text', value: t[k], placeholder: ph, class: 'short',
          onInput: onValue(v => ed.setTestToken({ ...ed.state.testToken, [k]: v })) }))),
    h('form', { class: 'prop-item', onSubmit: (e: Event) => { e.preventDefault(); ed.runPreviewCommand(ui.command) } },
      h('code', null, '!flow run'),
      h('input', { type: 'text', value: ui.command, placeholder: 'command', onInput: onValue(v => set({ command: v })) }),
      h('button', { type: 'submit', disabled: !ui.command.trim() }, 'Run')),
    h('button', { onClick: ed.findPreviewToken, style: { marginLeft: 'auto' }, title: 'Centre the view on the test token' }, 'Find token'),
    h('button', { onClick: ed.stopPreview }, '■ Stop'),
    h('div', { class: 'preview-log' }, snap.playLog.map(l => h('div', null, l))),
  )
}

export function roomBar({ ed, snap }: View) {
  if (snap.tool !== 'room') return null
  const { shape, fill } = snap.room
  return h('div', { class: 'toolbar props-bar' },
    h('span', { class: 'props-label' }, 'Room'),
    h('div', { class: 'toggle-btns' },
      h('button', { class: shape === 'rect' ? 'active' : '', onClick: () => ed.setRoom({ shape: 'rect' }) }, 'Rectangle'),
      h('button', { class: shape === 'polygon' ? 'active' : '', onClick: () => ed.setRoom({ shape: 'polygon' }) }, 'Polygon')),
    h('label', { class: 'prop-item' },
      checkbox(fill, v => ed.setRoom({ fill: v })),
      'Fill floor with paint',
      h('span', { class: 'swatch', style: { background: brushSwatch(snap) } })),
    h('span', { class: 'props-hint' },
      shape === 'rect'
        ? 'Drag between grid points (Alt: free)'
        : 'Click corners; finish on the first corner, Enter, double-click or right-click; Esc cancels'),
  )
}

export function shapeBar({ ed, snap }: View) {
  if (snap.tool !== 'shape') return null
  const { kind, erase } = snap.shape
  return h('div', { class: 'toolbar props-bar' },
    h('span', { class: 'props-label' }, 'Shape'),
    h('div', { class: 'toggle-btns' },
      (['rect', 'ellipse', 'polygon'] as const).map(k =>
        h('button', { key: k, class: kind === k ? 'active' : '', onClick: () => ed.setShape({ kind: k }) },
          k === 'rect' ? 'Rectangle' : k === 'ellipse' ? 'Ellipse' : 'Polygon'))),
    h('div', { class: 'toggle-btns' },
      h('button', { class: !erase ? 'active' : '', onClick: () => ed.setShape({ erase: false }) }, 'Fill'),
      h('button', { class: erase ? 'active' : '', onClick: () => ed.setShape({ erase: true }) }, 'Erase')),
    !erase && h('span', { class: 'prop-item' }, 'with ', h('span', { class: 'swatch', style: { background: brushSwatch(snap) } }), ' paint'),
    h('span', { class: 'props-hint' },
      kind === 'polygon'
        ? 'Click corners; finish on the first corner, Enter, double-click or right-click; Esc cancels'
        : 'Drag between grid points (Alt: free)'),
  )
}

export function stampBar({ ed, snap }: View) {
  if (snap.tool !== 'stamp') return null
  const sel = ed.doc.stamps.find(s => s.id === snap.sel.stampId)
  const size = (v: string) => Math.max(0.5, Math.min(20, Number(v) || 1))
  const num = (props: { min?: number; max?: number; step: number; value: number }, onSet: (v: string) => void) =>
    h('input', { type: 'number', class: 'num', ...props, onInput: onValue(onSet) })
  return h('div', { class: 'toolbar props-bar stamp-bar' },
    h('span', { class: 'props-label' }, 'Stamp'),
    h('div', { class: 'stamp-palette' },
      STAMP_KINDS.map(k =>
        h('button', { key: k.kind, title: k.label, class: snap.stamp === k.kind ? 'active' : '', onClick: () => ed.setStampKind(k.kind) },
          h('img', { src: stampThumb(k.kind), alt: k.label })))),
    h('div', { class: 'toggle-btns', title: 'Hold Shift or Alt while dragging to place freely' },
      h('button', { class: snap.stampSnap ? 'active' : '', onClick: () => ed.setStampSnap(true) }, 'Snap ½'),
      h('button', { class: !snap.stampSnap ? 'active' : '', onClick: () => ed.setStampSnap(false) }, 'Free')),
    sel ? [
      h('label', { class: 'prop-item' }, 'X',
        num({ step: 0.1, value: +(sel.x / TILE_SIZE).toFixed(2) }, v => ed.edit(() => { sel.x = (Number(v) || 0) * TILE_SIZE })),
        'Y',
        num({ step: 0.1, value: +(sel.y / TILE_SIZE).toFixed(2) }, v => ed.edit(() => { sel.y = (Number(v) || 0) * TILE_SIZE }))),
      h('label', { class: 'prop-item' }, 'Size',
        num({ min: 0.5, max: 20, step: 0.5, value: sel.w }, v => ed.edit(() => { sel.w = size(v) })),
        '×',
        num({ min: 0.5, max: 20, step: 0.5, value: sel.h }, v => ed.edit(() => { sel.h = size(v) })),
        'squares'),
      h('label', { class: 'prop-item' }, 'Rotate',
        range(0, 345, 15, sel.rotation, v => ed.edit(() => { sel.rotation = v })),
        h('span', { class: 'val' }, `${sel.rotation}°`)),
      h('button', { onClick: ed.deleteSelectedStamp, style: { marginLeft: 'auto' } }, 'Delete'),
      h('span', { class: 'props-hint' }, 'Arrows nudge 1px (Shift: ½ square)'),
    ] : h('span', { class: 'props-hint' }, 'Click to place; drag to move (Shift/Alt: no snap); right-click to remove; R rotates'),
  )
}

// Empty page and marker means the zone is not stairs.
function stairsPatch(cur: StairsTarget | undefined, patch: Partial<StairsTarget>): StairsTarget | undefined {
  const next = { page: '', marker: '', ...cur, ...patch }
  return next.page || next.marker ? next : undefined
}

export function entityBar({ ed, snap }: View) {
  const sel = snap.sel.entity
  if (!sel) return null
  const ent = sel.kind === 'zone' ? ed.doc.zones.find(z => z.id === sel.id) : ed.doc.markers.find(m => m.id === sel.id)
  if (!ent) return null
  const zone = sel.kind === 'zone' ? ent as ZoneEntity : null
  return h('div', { class: 'toolbar props-bar' },
    h('span', { class: 'props-label' }, zone ? 'Zone' : 'Marker'),
    h('label', { class: 'prop-item' }, 'Name',
      h('input', { type: 'text', value: ent.name, onInput: onValue(v => ed.edit(() => { ent.name = v })) })),
    zone && h('span', { class: 'val' }, `${+(zone.w / TILE_SIZE).toFixed(2)} × ${+(zone.h / TILE_SIZE).toFixed(2)} squares`),
    // Stairs: entering the zone sends the token to a marker on another map.
    zone && h('label', { class: 'prop-item', title: 'Stairs to another map: the Roll20 page\'s name and a marker name on that page\'s level. Leave empty for an ordinary zone.' }, 'Stairs to',
      h('input', { type: 'text', value: zone.stairs?.page ?? '', placeholder: 'page name', size: 12,
        onInput: onValue(v => ed.edit(() => { zone.stairs = stairsPatch(zone.stairs, { page: v }) })) }),
      h('input', { type: 'text', value: zone.stairs?.marker ?? '', placeholder: 'marker', size: 10,
        onInput: onValue(v => ed.edit(() => { zone.stairs = stairsPatch(zone.stairs, { marker: v }) })) })),
    h('span', { class: 'props-hint' }, `Drag to move${zone ? ', corner handle to resize' : ''}; Alt for free placement`),
    h('button', { onClick: ed.deleteSelectedEntity, style: { marginLeft: 'auto' } }, 'Delete'),
  )
}

// A cone setting: width in degrees, and facing (only meaningful below 360°).
function coneInputs(label: string, cone: LightCone | undefined, onSet: (c: LightCone | undefined) => void): Child {
  const angle = cone?.angle ?? 360
  return [
    h('label', { class: 'prop-item', title: `${label} light cone width (360 = all round)` }, `${label} cone`,
      range(10, 360, 5, angle, a => onSet(a >= 360 ? undefined : { angle: a, facing: cone?.facing ?? 0 })),
      h('span', { class: 'val' }, `${angle}°`)),
    cone && h('label', { class: 'prop-item', title: 'Direction the cone points: 0 = up, clockwise' }, 'Facing',
      range(0, 355, 5, cone.facing, f => onSet({ ...cone, facing: f })),
      h('span', { class: 'val' }, `${cone.facing}°`)),
  ]
}

export function lightBar({ ed, snap }: View) {
  const i = ed.doc.lights.findIndex(l => l.id === snap.sel.lightId)
  const l = ed.doc.lights[i]
  if (snap.sel.lightId === null || !l) return null
  // Lights are replaced (not mutated) while dragged, so look the light up on each edit.
  const set = (fn: (light: Light) => void, redraw = true) =>
    ed.edit(() => { const cur = ed.doc.lights.find(x => x.id === snap.sel.lightId); if (cur) fn(cur) }, redraw)
  const bright = lightBright(l)
  const dimOpacity = l.dimOpacity ?? DEFAULT_DIM_OPACITY
  return h('div', { class: 'toolbar props-bar' },
    h('span', { class: 'props-label' }, 'Light'),
    h('label', { class: 'prop-item' }, 'Name',
      h('input', { type: 'text', value: l.name ?? '', placeholder: lightLabel(l, i),
        onInput: onValue(v => set(x => { x.name = v || undefined }, false)) })),
    h('label', { class: 'prop-item', title: 'Bright light radius in squares' }, 'Bright',
      range(0, l.range, 0.5, bright, v => set(x => { x.bright = v })),
      h('span', { class: 'val' }, bright)),
    h('label', { class: 'prop-item', title: 'Dim light (outer) radius in squares' }, 'Dim',
      range(1, 50, undefined, l.range, r => set(x => { x.bright = Math.min(lightBright(x), r); x.range = r })),
      h('span', { class: 'val' }, l.range)),
    h('label', { class: 'prop-item', title: 'How dark dim light looks (Roll20\'s dim light opacity)' }, 'Dim opacity',
      range(0, 1, 0.05, dimOpacity, v => set(x => { x.dimOpacity = v })),
      h('span', { class: 'val' }, `${Math.round(dimOpacity * 100)}%`)),
    h('label', { class: 'prop-item', title: 'Editor preview brightness (not a Roll20 setting)' }, 'Intensity',
      range(0.1, 2.0, 0.1, l.intensity, v => set(x => { x.intensity = v })),
      h('span', { class: 'val' }, l.intensity.toFixed(1))),
    h('label', { class: 'prop-item color-prop' }, 'Color',
      h('input', { type: 'color', value: l.color, onInput: onValue(v => set(x => { x.color = v })) })),
    coneInputs('Bright', l.brightCone, c => set(x => { x.brightCone = c })),
    coneInputs('Dim', l.dimCone, c => set(x => { x.dimCone = c })),
    h('label', { class: 'prop-item', title: 'Whether the light is on when the level starts' },
      checkbox(l.on !== false, v => set(x => { x.on = v ? undefined : false })),
      'Starts on'),
    h('label', { class: 'prop-item', style: { marginLeft: 'auto' } },
      checkbox(l.shadows !== false, v => set(x => { x.shadows = v })),
      'Cast Shadows'),
  )
}

export function portalBar({ ed, snap }: View) {
  if (snap.sel.portalId === null) return null
  const i = ed.doc.portals.findIndex(p => p.id === snap.sel.portalId)
  const p = ed.doc.portals[i]
  if (!p) return null
  const set = (fn: (portal: VectorPortal) => void, redraw = true) =>
    ed.edit(() => { const cur = ed.doc.portals.find(x => x.id === snap.sel.portalId); if (cur) fn(cur) }, redraw)
  const isDoor = p.type === 'door'
  const width = p.width ?? DEFAULT_PORTAL_WIDTH
  return h('div', { class: 'toolbar props-bar' },
    h('span', { class: 'props-label' }, isDoor ? 'Door' : 'Window'),
    h('label', { class: 'prop-item' }, 'Name',
      h('input', { type: 'text', value: p.name ?? '', placeholder: portalLabel(p, i),
        onInput: onValue(v => set(x => { x.name = v || undefined }, false)) })),
    h('label', { class: 'prop-item' }, 'Width',
      range(10, 100, 5, width, v => set(x => { x.width = v })),
      h('span', { class: 'val' }, `${width}px`)),
    h('label', { class: 'prop-item', title: 'Open when the level starts' },
      checkbox(!p.closed, v => set(x => { x.closed = !v })),
      'Starts open'),
    h('label', { class: 'prop-item', title: 'Players can\'t open it (the flow still can)' },
      checkbox(!!p.locked, v => set(x => { x.locked = v || undefined })),
      'Locked'),
    isDoor
      ? h('label', { class: 'prop-item', title: 'Hidden from players; drawn as wall in the map image until opened' },
        checkbox(!!p.secret, v => set(x => { x.secret = v || undefined })),
        'Secret')
      : h('label', { class: 'prop-item', title: 'Curtains drawn: blocks sight and light. Open or closed only decides whether tokens can pass.' },
        checkbox(!!p.shuttered, v => set(x => { x.shuttered = v || undefined })),
        'Curtains'),
    h('label', { class: 'prop-item color-prop', title: 'Line colour for this door or window, in the editor and in Roll20' }, 'Colour',
      h('input', { type: 'color', value: p.color ?? (p.type === 'door' ? '#8b4513' : '#4499cc'), onInput: onValue(v => set(x => { x.color = v })) }),
      p.color
        ? h('button', { onClick: () => set(x => { x.color = undefined }), title: 'Use Roll20\'s default colour' }, 'Default')
        : h('span', { class: 'val' }, 'default')),
  )
}

const BARRIERS: { id: WallBarrier; label: string; hint: string }[] = [
  { id: 'wall', label: 'Wall', hint: 'Blocks movement, light and sight' },
  { id: 'oneWay', label: 'One-way', hint: 'Sight passes one way only (arrows show which)' },
  { id: 'transparent', label: 'Transparent', hint: 'Blocks movement, not light or sight' },
]

export function wallBar({ ed, snap }: View) {
  const id = snap.sel.wallItem?.wallId
  const w = id === undefined ? undefined : ed.doc.walls.find(x => x.id === id)
  if (!w) return null
  const set = (fn: (wall: Wall) => void) => ed.edit(() => { const cur = ed.doc.walls.find(x => x.id === id); if (cur) fn(cur) })
  const barrier = w.barrier ?? 'wall'
  return h('div', { class: 'toolbar props-bar' },
    h('span', { class: 'props-label' }, 'Wall'),
    h('div', { class: 'toggle-btns' },
      BARRIERS.map(b =>
        h('button', { key: b.id, class: barrier === b.id ? 'active' : '', title: b.hint,
          onClick: () => set(x => { x.barrier = b.id === 'wall' ? undefined : b.id; if (b.id !== 'oneWay') x.reversed = undefined }) },
          b.label))),
    barrier === 'oneWay' && h('button', { onClick: () => set(x => { x.reversed = !x.reversed || undefined }), title: 'Swap which side can see through' }, 'Flip side'),
    h('span', { class: 'props-hint' }, 'Roll20 wall type, applied by the Mod when the flow loads'),
  )
}
