import { Editor, type PointerInput } from './editor/Editor'
import { flowView } from './flow/FlowEditor'
import { layersPanel } from './LayersPanel'
import { h, patch } from './ui/dom'
import { drawBar } from './ui/DrawBar'
import { entityBar, lightBar, portalBar, previewBar, roomBar, shapeBar, stampBar, wallBar } from './ui/PropsBars'
import { topBar } from './ui/TopBar'
import { initialUi, type LocalUi, type View } from './ui/view'

// The map editor's page: its bars, canvas, flow view and layers, drawn from
// the editor's snapshot each time it changes (and from the UI's own state).
export function mountApp(root: Element) {
  root.replaceChildren() // as React's createRoot did: the page's <noscript> goes
  const ed = new Editor()
  const ui: LocalUi = initialUi()
  const flow = flowView(ed)
  let rendering = false, again = false
  let shownLog: string[] | null = null

  // Mouse position in map pixels.
  const pointer = (e: PointerEvent | MouseEvent): PointerInput => {
    const p = ed.toMap(e.clientX, e.clientY)
    return { ...p, button: e.button, shift: e.shiftKey, alt: e.altKey, clientX: e.clientX, clientY: e.clientY }
  }

  const view = (v: View) => {
    const { snap } = v
    return h('div', { style: { display: 'flex', width: '100%', height: '100%', overflow: 'hidden' } },
      h('div', { class: 'app', style: { flex: 1, minWidth: 0 } },
        topBar(v),
        drawBar(v),
        snap.playing && previewBar(v),
        !snap.playing && roomBar(v),
        !snap.playing && shapeBar(v),
        !snap.playing && stampBar(v),
        !snap.playing && entityBar(v),
        lightBar(v),
        portalBar(v),
        !snap.playing && wallBar(v),

        h('div', { class: 'canvas-wrap', style: { display: ui.viewMode === 'flow' ? 'none' : undefined } },
          h('canvas', {
            ref: el => { ed.canvas = el as HTMLCanvasElement },
            style: { cursor: snap.cursor },
            // Pointer events, not mouse events: a finger or a pen draws too (touch-action: none).
            onPointerDown: (e: PointerEvent) => {
              if (e.button === 1) e.preventDefault()   // no autoscroll; middle-drag pans
              ed.onMouseDown(pointer(e))
            },
            onPointerMove: (e: PointerEvent) => ed.onMouseMove(pointer(e)),
            onPointerUp: (e: PointerEvent) => ed.onMouseUp(pointer(e)),
            onPointerLeave: ed.onMouseLeave,
            onContextMenu: (e: MouseEvent) => { e.preventDefault(); ed.onContextMenu(pointer(e)) },
            onDoubleClick: (e: MouseEvent) => ed.onDoubleClick(pointer(e)),
            // Not passive (as listeners on elements are): it keeps the page from zooming or scrolling.
            onWheel: (e: WheelEvent) => { e.preventDefault(); ed.onWheel(e) },
          })),
        ui.viewMode !== 'map' && flow),
      layersPanel({ layers: snap.layers, setLayers: ed.setLayers, activeLayerId: snap.activeLayerId, setActiveLayerId: ed.setActiveLayer }),
    )
  }

  const render = () => {
    // A change made while drawing (by a field's handler, or the flow editor's) draws again after.
    if (rendering) { again = true; return }
    rendering = true
    try {
      do {
        again = false
        const snap = ed.getSnapshot()
        if (!snap.playing) ui.command = ''   // the preview's command field starts empty each time
        patch(root, view({ ed, snap, ui, set }))
        // Keep the newest preview log line in view.
        if (snap.playLog !== shownLog) {
          shownLog = snap.playLog
          const log = root.querySelector('.preview-log')
          log?.scrollTo({ top: log.scrollHeight })
        }
      } while (again)
    } finally { rendering = false }
  }
  const set = (p: Partial<LocalUi>) => { Object.assign(ui, p); render() }

  ed.subscribe(render)
  render()
  ed.init()

  // The canvas fills its box; the editor sizes the backing store and redraws.
  const wrap = root.querySelector('.canvas-wrap')!
  new ResizeObserver(([entry]) => {
    const { width, height } = entry.contentRect
    ed.setViewport(width, height, window.devicePixelRatio || 1)
  }).observe(wrap)

  // Save the draft right away when the tab is hidden or closed.
  const onHide = () => { if (document.visibilityState === 'hidden') ed.flushAutosave() }
  // If the latest edit is still being written, ask before leaving (gives it time to finish).
  const onBeforeUnload = (e: BeforeUnloadEvent) => {
    ed.flushAutosave()
    if (ed.hasUnsavedDraft) e.preventDefault()
  }
  window.addEventListener('keydown', ed.onKeyDown)
  window.addEventListener('keyup', ed.onKeyUp)
  window.addEventListener('pointerup', ed.onWindowMouseUp)
  window.addEventListener('pagehide', ed.flushAutosave)
  window.addEventListener('beforeunload', onBeforeUnload)
  document.addEventListener('visibilitychange', onHide)
}
