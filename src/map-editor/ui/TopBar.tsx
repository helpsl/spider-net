import { useEffect, useRef, useState } from 'react'
import { DEFAULT_H, DEFAULT_W, MAX_GRID } from '../editor/constants'
import type { Editor, EditorSnapshot } from '../editor/Editor'

export type ViewMode = 'map' | 'split' | 'flow'

interface Props { ed: Editor; snap: EditorSnapshot; viewMode: ViewMode; setViewMode(v: ViewMode): void }

const time = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

function AutosaveStatus({ status, at }: EditorSnapshot['autosave']) {
  const text = status === 'saving' ? 'Saving…'
    : status === 'saved' && at ? `Autosaved ${time(at)}`
    : status === 'restored' && at ? `Restored draft from ${time(at)}`
    : status === 'error' ? 'Autosave failed — use Save'
    : null
  return text ? <span className={`autosave-status ${status}`} title="Your work is kept in this browser; use Save for a file you can share or back up.">{text}</span> : null
}

// Roll20 page settings: the Mod applies them to the page when the flow loads.
// Daylight also shows in the editor's lighting; the rest only matter in Roll20.
function PageMenu({ ed }: { ed: Editor }) {
  const [open, setOpen] = useState(false)
  const pg = ed.doc.page
  const check = (key: 'dynamicLighting' | 'explorer' | 'daylight' | 'restrictMove', label: string, hint: string) => (
    <label className="prop-item" title={hint}>
      <input type="checkbox" checked={pg[key]} onChange={e => ed.setPage({ [key]: e.target.checked })} />
      {label}
    </label>
  )
  return (
    <div className="tool-group page-group">
      <button className={open ? 'active' : ''} onClick={() => setOpen(!open)} title="Roll20 page settings (applied by the Mod on !flow load)">
        Roll20 page
      </button>
      {open && (
        <div className="page-menu">
          {check('dynamicLighting', 'Dynamic lighting', 'Walls and lights hide what tokens can\'t see')}
          {check('explorer', 'Explorer mode', 'Areas players have seen stay revealed (greyed)')}
          {check('restrictMove', 'Walls block movement', 'Player tokens can\'t be moved through walls')}
          {check('daylight', 'Daylight', 'Light the whole page (shown in the editor\'s lighting too)')}
          {pg.daylight && (
            <label className="prop-item" title="Daylight brightness">Brightness
              <input type="range" min={0.05} max={1} step={0.05} value={pg.daylightOpacity}
                onChange={e => ed.setPage({ daylightOpacity: Number(e.target.value) })} />
              <span className="val">{Math.round(pg.daylightOpacity * 100)}%</span>
            </label>
          )}
        </div>
      )}
    </div>
  )
}

export function TopBar({ ed, snap, viewMode, setViewMode }: Props) {
  const [wInput, setWInput] = useState(String(snap.gridW))
  const [hInput, setHInput] = useState(String(snap.gridH))
  // Follow size changes from undo/load/resize.
  useEffect(() => { setWInput(String(snap.gridW)); setHInput(String(snap.gridH)) }, [snap.gridW, snap.gridH])
  const loadInputRef = useRef<HTMLInputElement>(null)
  const ws = ed.doc.wallShadow

  const commitSize = () => {
    const w = Math.max(1, Math.min(MAX_GRID, parseInt(wInput) || DEFAULT_W))
    const h = Math.max(1, Math.min(MAX_GRID, parseInt(hInput) || DEFAULT_H))
    ed.resize(w, h)
  }

  return (
    <div className="toolbar top-bar">
      <div className="tool-group">
        <button onClick={ed.undo} disabled={!snap.canUndo} title="Ctrl+Z">Undo</button>
        <button onClick={ed.redo} disabled={!snap.canRedo} title="Ctrl+Y">Redo</button>
      </div>
      <div className="tool-group size-group">
        <label>W <input type="number" value={wInput} min={1} max={MAX_GRID}
          onChange={e => setWInput(e.target.value)} onBlur={commitSize}
          onKeyDown={e => e.key === 'Enter' && commitSize()} /></label>
        <label>H <input type="number" value={hInput} min={1} max={MAX_GRID}
          onChange={e => setHInput(e.target.value)} onBlur={commitSize}
          onKeyDown={e => e.key === 'Enter' && commitSize()} /></label>
      </div>
      <div className="tool-group">
        <button onClick={ed.newMap}>New</button>
        <button onClick={ed.save}>Save</button>
        <button onClick={() => loadInputRef.current?.click()}>Load</button>
        <input ref={loadInputRef} type="file" accept=".json"
          onChange={e => { if (e.target.files?.[0]) ed.load(e.target.files[0]); e.target.value = '' }}
          style={{ display: 'none' }} />
        <AutosaveStatus status={snap.autosave.status} at={snap.autosave.at} />
      </div>
      <div className="tool-group lighting-group">
        <button className={snap.lighting ? 'active lighting-btn' : 'lighting-btn'} onClick={ed.toggleLighting}>
          Lighting
        </button>
        <button className={snap.helpers ? 'active' : ''} onClick={ed.toggleHelpers}
          title="Grid, zones, markers, light gizmos and selection highlights (hidden in preview unless turned on)">
          Helpers
        </button>
        {snap.lighting && (
          <label className="prop-item ambient-item">
            Ambient
            <input type="color" value={snap.ambient} onChange={e => ed.setAmbient(e.target.value)} />
          </label>
        )}
      </div>
      <div className="tool-group lighting-group">
        <button className={ws.on ? 'active' : ''} onClick={() => ed.setWallShadow({ on: !ws.on })}
          title="Soft shadows around walls (also in the exported image)">Wall shadow</button>
        {ws.on && (
          <label className="prop-item ambient-item" title="Shadow size">
            <input type="range" min={2} max={40} value={ws.size} onChange={e => ed.setWallShadow({ size: Number(e.target.value) })} />
          </label>
        )}
      </div>
      <PageMenu ed={ed} />
      <div className="tool-group zoom-group">
        <button onClick={() => ed.zoomBy(0.8)} title="Zoom out (-)">−</button>
        <button onClick={() => ed.zoomTo(1)} title="Actual size (0)" className="zoom-level">{Math.round(snap.zoom * 100)}%</button>
        <button onClick={() => ed.zoomBy(1.25)} title="Zoom in (+)">+</button>
        <button onClick={ed.fitView} title="Fit the whole map">Fit</button>
      </div>
      <div className="tool-group view-group">
        {(['map', 'split', 'flow'] as const).map(v => (
          <button key={v} className={viewMode === v ? 'active' : ''} onClick={() => setViewMode(v)}>
            {v === 'map' ? 'Map' : v === 'split' ? 'Map + Flow' : 'Flow'}
          </button>
        ))}
      </div>
      <div className="tool-group">
        <button className={snap.playing ? 'active play-btn' : 'play-btn'} onClick={snap.playing ? ed.stopPreview : ed.startPreview}
          title="Try the level's flow with a test token">
          {snap.playing ? '■ Stop preview' : '▶ Preview'}
        </button>
      </div>
    </div>
  )
}
