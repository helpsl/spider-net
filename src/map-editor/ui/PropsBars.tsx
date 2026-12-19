import { useEffect, useRef, useState } from 'react'
import { TILE_SIZE } from '../editor/constants'
import type { Editor, EditorSnapshot } from '../editor/Editor'
import { lightLabel, portalLabel } from '../flow/level'
import type { StairsTarget, ZoneEntity } from '../flow/types'
import { STAMP_KINDS, stampThumb } from '../editor/stamps'
import { textureThumb } from '../editor/textures'
import { DEFAULT_DIM_OPACITY, DEFAULT_PORTAL_WIDTH, lightBright, type Light, type LightCone, type VectorPortal, type Wall, type WallBarrier } from '../types'

type BarProps = { ed: Editor; snap: EditorSnapshot }

// CSS background showing the current paint (texture thumbnail or colour).
export const brushSwatch = (snap: EditorSnapshot) =>
  snap.brush.texture ? `url(${textureThumb(snap.brush.texture)}) center / cover` : snap.brush.color

export function PreviewBar({ ed, snap }: BarProps) {
  const [command, setCommand] = useState('')
  const t = snap.testToken
  // Keep the newest log line in view.
  const logRef = useRef<HTMLDivElement>(null)
  useEffect(() => { logRef.current?.scrollTo({ top: logRef.current.scrollHeight }) }, [snap.playLog])
  return (
    <div className="toolbar props-bar preview-bar">
      <span className="props-label">Preview</span>
      {([['name', 'Token', 'Test token'], ['character', 'Character', 'none'], ['players', 'Players', 'none = NPC'], ['markers', 'Markers', 'e.g. red, dead']] as const).map(([k, label, ph]) => (
        <label className="prop-item" key={k}>{label}
          <input type="text" value={t[k]} placeholder={ph} className="short"
            onChange={e => ed.setTestToken({ ...ed.state.testToken, [k]: e.target.value })} />
        </label>
      ))}
      <form className="prop-item" onSubmit={e => { e.preventDefault(); ed.runPreviewCommand(command) }}>
        <code>!flow run</code>
        <input type="text" value={command} placeholder="command" onChange={e => setCommand(e.target.value)} />
        <button type="submit" disabled={!command.trim()}>Run</button>
      </form>
      <button onClick={ed.findPreviewToken} style={{ marginLeft: 'auto' }} title="Centre the view on the test token">Find token</button>
      <button onClick={ed.stopPreview}>■ Stop</button>
      <div className="preview-log" ref={logRef}>{snap.playLog.map((l, i) => <div key={i}>{l}</div>)}</div>
    </div>
  )
}

export function RoomBar({ ed, snap }: BarProps) {
  if (snap.tool !== 'room') return null
  const { shape, fill } = snap.room
  return (
    <div className="toolbar props-bar">
      <span className="props-label">Room</span>
      <div className="toggle-btns">
        <button className={shape === 'rect' ? 'active' : ''} onClick={() => ed.setRoom({ shape: 'rect' })}>Rectangle</button>
        <button className={shape === 'polygon' ? 'active' : ''} onClick={() => ed.setRoom({ shape: 'polygon' })}>Polygon</button>
      </div>
      <label className="prop-item">
        <input type="checkbox" checked={fill} onChange={e => ed.setRoom({ fill: e.target.checked })} />
        Fill floor with paint
        <span className="swatch" style={{ background: brushSwatch(snap) }} />
      </label>
      <span className="props-hint">
        {shape === 'rect'
          ? 'Drag between grid points (Alt: free)'
          : 'Click corners; finish on the first corner, Enter, double-click or right-click; Esc cancels'}
      </span>
    </div>
  )
}

export function ShapeBar({ ed, snap }: BarProps) {
  if (snap.tool !== 'shape') return null
  const { kind, erase } = snap.shape
  return (
    <div className="toolbar props-bar">
      <span className="props-label">Shape</span>
      <div className="toggle-btns">
        {(['rect', 'ellipse', 'polygon'] as const).map(k => (
          <button key={k} className={kind === k ? 'active' : ''} onClick={() => ed.setShape({ kind: k })}>
            {k === 'rect' ? 'Rectangle' : k === 'ellipse' ? 'Ellipse' : 'Polygon'}
          </button>
        ))}
      </div>
      <div className="toggle-btns">
        <button className={!erase ? 'active' : ''} onClick={() => ed.setShape({ erase: false })}>Fill</button>
        <button className={erase ? 'active' : ''} onClick={() => ed.setShape({ erase: true })}>Erase</button>
      </div>
      {!erase && <span className="prop-item">with <span className="swatch" style={{ background: brushSwatch(snap) }} /> paint</span>}
      <span className="props-hint">
        {kind === 'polygon'
          ? 'Click corners; finish on the first corner, Enter, double-click or right-click; Esc cancels'
          : 'Drag between grid points (Alt: free)'}
      </span>
    </div>
  )
}

export function StampBar({ ed, snap }: BarProps) {
  if (snap.tool !== 'stamp') return null
  const sel = ed.doc.stamps.find(s => s.id === snap.sel.stampId)
  const size = (v: string) => Math.max(0.5, Math.min(20, Number(v) || 1))
  return (
    <div className="toolbar props-bar stamp-bar">
      <span className="props-label">Stamp</span>
      <div className="stamp-palette">
        {STAMP_KINDS.map(k => (
          <button key={k.kind} title={k.label} className={snap.stamp === k.kind ? 'active' : ''} onClick={() => ed.setStampKind(k.kind)}>
            <img src={stampThumb(k.kind)} alt={k.label} />
          </button>
        ))}
      </div>
      <div className="toggle-btns" title="Hold Shift or Alt while dragging to place freely">
        <button className={snap.stampSnap ? 'active' : ''} onClick={() => ed.setStampSnap(true)}>Snap ½</button>
        <button className={!snap.stampSnap ? 'active' : ''} onClick={() => ed.setStampSnap(false)}>Free</button>
      </div>
      {sel ? <>
        <label className="prop-item">X
          <input type="number" className="num" step={0.1} value={+(sel.x / TILE_SIZE).toFixed(2)} onChange={e => ed.edit(() => { sel.x = (Number(e.target.value) || 0) * TILE_SIZE })} />
          Y
          <input type="number" className="num" step={0.1} value={+(sel.y / TILE_SIZE).toFixed(2)} onChange={e => ed.edit(() => { sel.y = (Number(e.target.value) || 0) * TILE_SIZE })} />
        </label>
        <label className="prop-item">Size
          <input type="number" className="num" min={0.5} max={20} step={0.5} value={sel.w} onChange={e => ed.edit(() => { sel.w = size(e.target.value) })} />
          ×
          <input type="number" className="num" min={0.5} max={20} step={0.5} value={sel.h} onChange={e => ed.edit(() => { sel.h = size(e.target.value) })} />
          squares
        </label>
        <label className="prop-item">Rotate
          <input type="range" min={0} max={345} step={15} value={sel.rotation} onChange={e => ed.edit(() => { sel.rotation = Number(e.target.value) })} />
          <span className="val">{sel.rotation}°</span>
        </label>
        <button onClick={ed.deleteSelectedStamp} style={{ marginLeft: 'auto' }}>Delete</button>
        <span className="props-hint">Arrows nudge 1px (Shift: ½ square)</span>
      </> : <span className="props-hint">Click to place; drag to move (Shift/Alt: no snap); right-click to remove; R rotates</span>}
    </div>
  )
}

// Empty page and marker means the zone is not stairs.
function stairsPatch(cur: StairsTarget | undefined, patch: Partial<StairsTarget>): StairsTarget | undefined {
  const next = { page: '', marker: '', ...cur, ...patch }
  return next.page || next.marker ? next : undefined
}

export function EntityBar({ ed, snap }: BarProps) {
  const sel = snap.sel.entity
  if (!sel) return null
  const ent = sel.kind === 'zone' ? ed.doc.zones.find(z => z.id === sel.id) : ed.doc.markers.find(m => m.id === sel.id)
  if (!ent) return null
  const zone = sel.kind === 'zone' ? ent as ZoneEntity : null
  return (
    <div className="toolbar props-bar">
      <span className="props-label">{zone ? 'Zone' : 'Marker'}</span>
      <label className="prop-item">Name
        <input type="text" value={ent.name} onChange={e => ed.edit(() => { ent.name = e.target.value })} />
      </label>
      {zone && <span className="val">{+(zone.w / TILE_SIZE).toFixed(2)} × {+(zone.h / TILE_SIZE).toFixed(2)} squares</span>}
      {zone && (
        // Stairs: entering the zone sends the token to a marker on another map.
        <label className="prop-item" title="Stairs to another map: the Roll20 page's name and a marker name on that page's level. Leave empty for an ordinary zone.">Stairs to
          <input type="text" value={zone.stairs?.page ?? ''} placeholder="page name" size={12}
            onChange={e => ed.edit(() => { zone.stairs = stairsPatch(zone.stairs, { page: e.target.value }) })} />
          <input type="text" value={zone.stairs?.marker ?? ''} placeholder="marker" size={10}
            onChange={e => ed.edit(() => { zone.stairs = stairsPatch(zone.stairs, { marker: e.target.value }) })} />
        </label>
      )}
      <span className="props-hint">Drag to move{zone ? ', corner handle to resize' : ''}; Alt for free placement</span>
      <button onClick={ed.deleteSelectedEntity} style={{ marginLeft: 'auto' }}>Delete</button>
    </div>
  )
}

// A cone setting: width in degrees, and facing (only meaningful below 360°).
function ConeInputs({ label, cone, onChange }: { label: string; cone?: LightCone; onChange(c: LightCone | undefined): void }) {
  const angle = cone?.angle ?? 360
  return (
    <>
      <label className="prop-item" title={`${label} light cone width (360 = all round)`}>{label} cone
        <input type="range" min={10} max={360} step={5} value={angle}
          onChange={e => { const a = Number(e.target.value); onChange(a >= 360 ? undefined : { angle: a, facing: cone?.facing ?? 0 }) }} />
        <span className="val">{angle}°</span>
      </label>
      {cone && (
        <label className="prop-item" title="Direction the cone points: 0 = up, clockwise">Facing
          <input type="range" min={0} max={355} step={5} value={cone.facing} onChange={e => onChange({ ...cone, facing: Number(e.target.value) })} />
          <span className="val">{cone.facing}°</span>
        </label>
      )}
    </>
  )
}

export function LightBar({ ed, snap }: BarProps) {
  const i = ed.doc.lights.findIndex(l => l.id === snap.sel.lightId)
  const l = ed.doc.lights[i]
  if (snap.sel.lightId === null || !l) return null
  // Lights are replaced (not mutated) while dragged, so look the light up on each edit.
  const set = (fn: (light: Light) => void, redraw = true) =>
    ed.edit(() => { const cur = ed.doc.lights.find(x => x.id === snap.sel.lightId); if (cur) fn(cur) }, redraw)
  const bright = lightBright(l)
  return (
    <div className="toolbar props-bar">
      <span className="props-label">Light</span>
      <label className="prop-item">Name
        <input type="text" value={l.name ?? ''} placeholder={lightLabel(l, i)}
          onChange={e => set(x => { x.name = e.target.value || undefined }, false)} />
      </label>
      <label className="prop-item" title="Bright light radius in squares">Bright
        <input type="range" min={0} max={l.range} step={0.5} value={bright} onChange={e => set(x => { x.bright = Number(e.target.value) })} />
        <span className="val">{bright}</span>
      </label>
      <label className="prop-item" title="Dim light (outer) radius in squares">Dim
        <input type="range" min={1} max={50} value={l.range}
          onChange={e => set(x => { const r = Number(e.target.value); x.bright = Math.min(lightBright(x), r); x.range = r })} />
        <span className="val">{l.range}</span>
      </label>
      <label className="prop-item" title="How dark dim light looks (Roll20's dim light opacity)">Dim opacity
        <input type="range" min={0} max={1} step={0.05} value={l.dimOpacity ?? DEFAULT_DIM_OPACITY} onChange={e => set(x => { x.dimOpacity = Number(e.target.value) })} />
        <span className="val">{Math.round((l.dimOpacity ?? DEFAULT_DIM_OPACITY) * 100)}%</span>
      </label>
      <label className="prop-item" title="Editor preview brightness (not a Roll20 setting)">Intensity
        <input type="range" min={0.1} max={2.0} step={0.1} value={l.intensity} onChange={e => set(x => { x.intensity = Number(e.target.value) })} />
        <span className="val">{l.intensity.toFixed(1)}</span>
      </label>
      <label className="prop-item color-prop">Color
        <input type="color" value={l.color} onChange={e => set(x => { x.color = e.target.value })} />
      </label>
      <ConeInputs label="Bright" cone={l.brightCone} onChange={c => set(x => { x.brightCone = c })} />
      <ConeInputs label="Dim" cone={l.dimCone} onChange={c => set(x => { x.dimCone = c })} />
      <label className="prop-item" title="Whether the light is on when the level starts">
        <input type="checkbox" checked={l.on !== false} onChange={e => set(x => { x.on = e.target.checked ? undefined : false })} />
        Starts on
      </label>
      <label className="prop-item" style={{ marginLeft: 'auto' }}>
        <input type="checkbox" checked={l.shadows !== false} onChange={e => set(x => { x.shadows = e.target.checked })} />
        Cast Shadows
      </label>
    </div>
  )
}

export function PortalBar({ ed, snap }: BarProps) {
  if (snap.sel.portalId === null) return null
  const i = ed.doc.portals.findIndex(p => p.id === snap.sel.portalId)
  const p = ed.doc.portals[i]
  if (!p) return null
  const set = (fn: (portal: VectorPortal) => void, redraw = true) =>
    ed.edit(() => { const cur = ed.doc.portals.find(x => x.id === snap.sel.portalId); if (cur) fn(cur) }, redraw)
  const isDoor = p.type === 'door'
  return (
    <div className="toolbar props-bar">
      <span className="props-label">{isDoor ? 'Door' : 'Window'}</span>
      <label className="prop-item">Name
        <input type="text" value={p.name ?? ''} placeholder={portalLabel(p, i)}
          onChange={e => set(x => { x.name = e.target.value || undefined }, false)} />
      </label>
      <label className="prop-item">Width
        <input type="range" min={10} max={100} step={5} value={p.width ?? DEFAULT_PORTAL_WIDTH} onChange={e => set(x => { x.width = Number(e.target.value) })} />
        <span className="val">{p.width ?? DEFAULT_PORTAL_WIDTH}px</span>
      </label>
      <label className="prop-item" title="Open when the level starts">
        <input type="checkbox" checked={!p.closed} onChange={e => set(x => { x.closed = !e.target.checked })} />
        Starts open
      </label>
      <label className="prop-item" title="Players can't open it (the flow still can)">
        <input type="checkbox" checked={!!p.locked} onChange={e => set(x => { x.locked = e.target.checked || undefined })} />
        Locked
      </label>
      {isDoor ? (
        <label className="prop-item" title="Hidden from players; drawn as wall in the map image until opened">
          <input type="checkbox" checked={!!p.secret} onChange={e => set(x => { x.secret = e.target.checked || undefined })} />
          Secret
        </label>
      ) : (
        <label className="prop-item" title="Curtains drawn: blocks sight and light. Open or closed only decides whether tokens can pass.">
          <input type="checkbox" checked={!!p.shuttered} onChange={e => set(x => { x.shuttered = e.target.checked || undefined })} />
          Curtains
        </label>
      )}
      <label className="prop-item color-prop" title="Line colour for this door or window, in the editor and in Roll20">Colour
        <input type="color" value={p.color ?? (p.type === 'door' ? '#8b4513' : '#4499cc')} onChange={e => set(x => { x.color = e.target.value })} />
        {p.color
          ? <button onClick={() => set(x => { x.color = undefined })} title="Use Roll20's default colour">Default</button>
          : <span className="val">default</span>}
      </label>
    </div>
  )
}

const BARRIERS: { id: WallBarrier; label: string; hint: string }[] = [
  { id: 'wall', label: 'Wall', hint: 'Blocks movement, light and sight' },
  { id: 'oneWay', label: 'One-way', hint: 'Sight passes one way only (arrows show which)' },
  { id: 'transparent', label: 'Transparent', hint: 'Blocks movement, not light or sight' },
]

export function WallBar({ ed, snap }: BarProps) {
  const id = snap.sel.wallItem?.wallId
  const w = id === undefined ? undefined : ed.doc.walls.find(x => x.id === id)
  if (!w) return null
  const set = (fn: (wall: Wall) => void) => ed.edit(() => { const cur = ed.doc.walls.find(x => x.id === id); if (cur) fn(cur) })
  const barrier = w.barrier ?? 'wall'
  return (
    <div className="toolbar props-bar">
      <span className="props-label">Wall</span>
      <div className="toggle-btns">
        {BARRIERS.map(b => (
          <button key={b.id} className={barrier === b.id ? 'active' : ''} title={b.hint}
            onClick={() => set(x => { x.barrier = b.id === 'wall' ? undefined : b.id; if (b.id !== 'oneWay') x.reversed = undefined })}>
            {b.label}
          </button>
        ))}
      </div>
      {barrier === 'oneWay' && (
        <button onClick={() => set(x => { x.reversed = !x.reversed || undefined })} title="Swap which side can see through">Flip side</button>
      )}
      <span className="props-hint">Roll20 wall type, applied by the Mod when the flow loads</span>
    </div>
  )
}
