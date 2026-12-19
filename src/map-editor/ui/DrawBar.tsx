import { useState } from 'react'
import { EDGE_TOOLS, EXPORT_PPG_OPTIONS, FLOOR_COLORS, FLOOR_TOOLS } from '../editor/constants'
import type { Editor, EditorSnapshot } from '../editor/Editor'
import { TEXTURES, textureThumb, type TextureId } from '../editor/textures'
import { brushSwatch } from './PropsBars'

export function DrawBar({ ed, snap }: { ed: Editor; snap: EditorSnapshot }) {
  const [showPaintMenu, setShowPaintMenu] = useState(false)
  const [showPresets, setShowPresets] = useState(false)
  const { brush } = snap
  const pickColor = (color: string) => { ed.setBrush({ color, texture: null }); ed.selectTool('paint') }
  const pickTexture = (texture: TextureId) => { ed.setBrush({ texture }); ed.selectTool('paint') }
  const texture = TEXTURES.find(t => t.id === brush.texture)
  const paintLabel = texture?.label ?? FLOOR_TOOLS.find(t => FLOOR_COLORS[t.type] === brush.color)?.label ?? 'Custom'
  const swatch = brushSwatch(snap)

  return (
    <div className="toolbar draw-bar">
      <div className="tool-group">
        {EDGE_TOOLS.map(({ type, label, swatch }) => (
          <button key={type} className={snap.tool === type ? 'active' : ''}
            style={{ '--swatch': swatch } as React.CSSProperties}
            onClick={() => ed.selectTool(type)}>{label}</button>
        ))}
      </div>
      <div className="tool-group floor-group" style={{ position: 'relative' }}>
        <button
          className={`floor-btn${snap.tool === 'paint' ? ' active' : ''}`}
          style={{ '--swatch': swatch } as React.CSSProperties}
          onClick={() => { ed.selectTool('paint'); setShowPaintMenu(!showPaintMenu) }}
          title="Paint Tool">
          Paint ({paintLabel})
        </button>

        {showPaintMenu && (
          <div className="paint-menu" style={{
            position: 'absolute', top: '100%', left: 0, marginTop: 4,
            background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 4,
            padding: 8, display: 'flex', flexDirection: 'column', gap: 4,
            boxShadow: 'var(--shadow)', zIndex: 100,
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input type="color" value={brush.color} onChange={e => pickColor(e.target.value)}
                style={{ width: 32, height: 32, padding: 0, border: 'none', borderRadius: 4, cursor: 'pointer' }} />
              <span style={{ fontSize: 14 }}>Custom Color</span>
            </div>
            <hr style={{ margin: '4px 0', border: 'none', borderTop: '1px solid var(--border)' }} />
            <button className="paint-menu-toggle" onClick={() => setShowPresets(!showPresets)} style={{ width: '100%', textAlign: 'left', background: 'none', border: 'none', padding: '4px 0', cursor: 'pointer', fontSize: 13, fontWeight: 'bold', color: 'var(--text-h)' }}>
              {showPresets ? '▼ Presets' : '▶ Presets'}
            </button>
            {showPresets && <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {FLOOR_TOOLS.map(({ type, label }) => (
                <button key={type} className={`floor-btn${!brush.texture && brush.color === FLOOR_COLORS[type] ? ' active' : ''}`}
                  style={{ '--swatch': FLOOR_COLORS[type], display: 'block', width: '100%', textAlign: 'left' } as React.CSSProperties}
                  onClick={() => pickColor(FLOOR_COLORS[type])} title={label}>{label}</button>
              ))}
            </div>}
            <hr style={{ margin: '4px 0', border: 'none', borderTop: '1px solid var(--border)' }} />
            <div className="paint-menu-heading">Textures</div>
            <div className="texture-grid">
              {TEXTURES.map(t => (
                <button key={t.id} className={brush.texture === t.id ? 'active' : ''} title={t.label} onClick={() => pickTexture(t.id)}>
                  <img src={textureThumb(t.id)} alt="" />
                  <span>{t.label}</span>
                </button>
              ))}
            </div>
            <hr style={{ margin: '4px 0', border: 'none', borderTop: '1px solid var(--border)' }} />
            <label style={{ fontSize: 12 }}>Bucket fills
              <select value={snap.bucket} onChange={e => ed.setBucket(e.target.value as 'similar' | 'walls')} style={{ marginLeft: 6 }}>
                <option value="similar">similar colour</option>
                <option value="walls">whole area inside walls</option>
              </select>
            </label>
            <label style={{ fontSize: 12 }}>Radius: {brush.radius}</label>
            <input type="range" min="5" max="100" value={brush.radius} onChange={e => ed.setBrush({ radius: Number(e.target.value) })} />
            <label style={{ fontSize: 12 }}>Opacity: {Math.round(brush.opacity * 100)}%</label>
            <input type="range" min="0.05" max="1" step="0.05" value={brush.opacity} onChange={e => ed.setBrush({ opacity: Number(e.target.value) })} />
            <label style={{ fontSize: 12 }}>Falloff: {Math.round(brush.falloff * 100)}%</label>
            <input type="range" min="0" max="1" step="0.05" value={brush.falloff} onChange={e => ed.setBrush({ falloff: Number(e.target.value) })} />
          </div>
        )}
        <button className={snap.fill ? 'active fill-btn' : 'fill-btn'} onClick={ed.toggleFill} title="Flood Fill">Bucket</button>
        <button className={snap.tool === 'shape' ? 'active fill-btn' : 'fill-btn'} onClick={() => ed.selectTool('shape')} title="Fill or erase rectangles, ellipses and polygons">Shape</button>
        <button className={snap.tool === 'eraser' ? 'active' : ''} onClick={() => ed.selectTool('eraser')}>Eraser</button>
      </div>
      <label className="export-res" title="Pixels per grid square in the exported image (Roll20 uses 70)">
        px/grid
        <select value={snap.exportPPG} onChange={e => ed.setExportPPG(Number(e.target.value))}>
          {EXPORT_PPG_OPTIONS.map(v => <option key={v} value={v}>{v}</option>)}
        </select>
      </label>
      <button className="export" onClick={ed.exportUvtt}>Export uvtt</button>
      <button className="export" onClick={ed.exportFlow}
        title="Downloads map.flow.txt and copies it to the clipboard. Paste it into the map image's GM Notes in Roll20, then run !flow load with the map selected.">
        Export flow
      </button>
    </div>
  )
}
