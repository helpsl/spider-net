import { DEFAULT_H, DEFAULT_W, MAX_GRID } from '../editor/constants'
import type { EditorSnapshot } from '../editor/Editor'
import { h } from './dom'
import { field, type View } from './view'

const time = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

function autosaveStatus({ status, at }: EditorSnapshot['autosave']) {
  const text = status === 'saving' ? 'Saving…'
    : status === 'saved' && at ? `Autosaved ${time(at)}`
    : status === 'restored' && at ? `Restored draft from ${time(at)}`
    : status === 'error' ? 'Autosave failed — use Save'
    : null
  return text ? h('span', { class: `autosave-status ${status}`, title: 'Your work is kept in this browser; use Save for a file you can share or back up.' }, text) : null
}

// Roll20 page settings: the Mod applies them to the page when the flow loads.
// Daylight also shows in the editor's lighting; the rest only matter in Roll20.
function pageMenu({ ed, ui, set }: View) {
  const pg = ed.doc.page
  const check = (key: 'dynamicLighting' | 'explorer' | 'daylight' | 'restrictMove', label: string, hint: string) =>
    h('label', { class: 'prop-item', title: hint },
      h('input', { type: 'checkbox', checked: pg[key], onChange: (e: Event) => ed.setPage({ [key]: field(e).checked }) }),
      label)
  return h('div', { class: 'tool-group page-group' },
    h('button', { class: ui.pageMenu ? 'active' : '', onClick: () => set({ pageMenu: !ui.pageMenu }), title: 'Roll20 page settings (applied by the Mod on !flow load)' },
      'Roll20 page'),
    ui.pageMenu && h('div', { class: 'page-menu' },
      check('dynamicLighting', 'Dynamic lighting', 'Walls and lights hide what tokens can\'t see'),
      check('explorer', 'Explorer mode', 'Areas players have seen stay revealed (greyed)'),
      check('restrictMove', 'Walls block movement', 'Player tokens can\'t be moved through walls'),
      check('daylight', 'Daylight', 'Light the whole page (shown in the editor\'s lighting too)'),
      pg.daylight && h('label', { class: 'prop-item', title: 'Daylight brightness' }, 'Brightness',
        h('input', { type: 'range', min: 0.05, max: 1, step: 0.05, value: pg.daylightOpacity,
          onInput: (e: Event) => ed.setPage({ daylightOpacity: Number(field(e).value) }) }),
        h('span', { class: 'val' }, `${Math.round(pg.daylightOpacity * 100)}%`)),
    ))
}

export function topBar(v: View) {
  const { ed, snap, ui, set } = v
  // The W and H fields follow size changes from undo, load and resize.
  if (!ui.grid || ui.grid.w !== snap.gridW || ui.grid.h !== snap.gridH) {
    ui.grid = { w: snap.gridW, h: snap.gridH }
    ui.wInput = String(snap.gridW); ui.hInput = String(snap.gridH)
  }
  const ws = ed.doc.wallShadow
  const commitSize = () => {
    const w = Math.max(1, Math.min(MAX_GRID, parseInt(ui.wInput) || DEFAULT_W))
    const hh = Math.max(1, Math.min(MAX_GRID, parseInt(ui.hInput) || DEFAULT_H))
    ed.resize(w, hh)
  }
  const sizeField = (key: 'wInput' | 'hInput') => h('input', { type: 'number', value: ui[key], min: 1, max: MAX_GRID,
    onInput: (e: Event) => set({ [key]: field(e).value }), onBlur: commitSize,
    onKeyDown: (e: KeyboardEvent) => { if (e.key === 'Enter') commitSize() } })

  return h('div', { class: 'toolbar top-bar' },
    h('div', { class: 'tool-group' },
      h('button', { onClick: ed.undo, disabled: !snap.canUndo, title: 'Ctrl+Z' }, 'Undo'),
      h('button', { onClick: ed.redo, disabled: !snap.canRedo, title: 'Ctrl+Y' }, 'Redo')),
    h('div', { class: 'tool-group size-group' },
      h('label', null, 'W ', sizeField('wInput')),
      h('label', null, 'H ', sizeField('hInput'))),
    h('div', { class: 'tool-group' },
      h('button', { onClick: ed.newMap }, 'New'),
      h('button', { onClick: ed.save }, 'Save'),
      // Load opens the hidden file field beside it.
      h('button', { onClick: (e: Event) => ((e.currentTarget as Element).nextElementSibling as HTMLInputElement).click() }, 'Load'),
      h('input', { type: 'file', accept: '.json', style: { display: 'none' },
        onChange: (e: Event) => { const f = field(e); if (f.files?.[0]) ed.load(f.files[0]); f.value = '' } }),
      autosaveStatus(snap.autosave)),
    h('div', { class: 'tool-group lighting-group' },
      h('button', { class: snap.lighting ? 'active lighting-btn' : 'lighting-btn', onClick: ed.toggleLighting }, 'Lighting'),
      h('button', { class: snap.helpers ? 'active' : '', onClick: ed.toggleHelpers,
        title: 'Grid, zones, markers, light gizmos and selection highlights (hidden in preview unless turned on)' }, 'Helpers'),
      snap.lighting && h('label', { class: 'prop-item ambient-item' }, 'Ambient',
        h('input', { type: 'color', value: snap.ambient, onInput: (e: Event) => ed.setAmbient(field(e).value) }))),
    h('div', { class: 'tool-group lighting-group' },
      h('button', { class: ws.on ? 'active' : '', onClick: () => ed.setWallShadow({ on: !ws.on }),
        title: 'Soft shadows around walls (also in the exported image)' }, 'Wall shadow'),
      ws.on && h('label', { class: 'prop-item ambient-item', title: 'Shadow size' },
        h('input', { type: 'range', min: 2, max: 40, value: ws.size, onInput: (e: Event) => ed.setWallShadow({ size: Number(field(e).value) }) }))),
    pageMenu(v),
    h('div', { class: 'tool-group zoom-group' },
      h('button', { onClick: () => ed.zoomBy(0.8), title: 'Zoom out (-)' }, '−'),
      h('button', { onClick: () => ed.zoomTo(1), title: 'Actual size (0)', class: 'zoom-level' }, `${Math.round(snap.zoom * 100)}%`),
      h('button', { onClick: () => ed.zoomBy(1.25), title: 'Zoom in (+)' }, '+'),
      h('button', { onClick: ed.fitView, title: 'Fit the whole map' }, 'Fit')),
    h('div', { class: 'tool-group view-group' },
      (['map', 'split', 'flow'] as const).map(m =>
        h('button', { key: m, class: ui.viewMode === m ? 'active' : '', onClick: () => set({ viewMode: m }) },
          m === 'map' ? 'Map' : m === 'split' ? 'Map + Flow' : 'Flow'))),
    h('div', { class: 'tool-group' },
      h('button', { class: snap.playing ? 'active play-btn' : 'play-btn', onClick: snap.playing ? ed.stopPreview : ed.startPreview,
        title: 'Try the level\'s flow with a test token' },
        snap.playing ? '■ Stop preview' : '▶ Preview')),
  )
}
