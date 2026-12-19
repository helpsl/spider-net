import { useEffect, useRef, useState } from 'react'
import { LayersPanel } from './LayersPanel'
import type { PointerInput } from './editor/Editor'
import { FlowEditor } from './flow/FlowEditor'
import { validateLevel } from './flow/validate'
import { DrawBar } from './ui/DrawBar'
import { EntityBar, LightBar, PortalBar, PreviewBar, RoomBar, ShapeBar, StampBar, WallBar } from './ui/PropsBars'
import { TopBar, type ViewMode } from './ui/TopBar'
import { useEditor } from './ui/useEditor'

export default function App() {
  const [ed, snap] = useEditor()
  const [viewMode, setViewMode] = useState<ViewMode>('map')
  const wrapRef = useRef<HTMLDivElement>(null)

  // Mouse position in map pixels.
  const pointer = (e: React.MouseEvent<HTMLCanvasElement>): PointerInput => {
    const p = ed.toMap(e.clientX, e.clientY)
    return { ...p, button: e.button, shift: e.shiftKey, alt: e.altKey, clientX: e.clientX, clientY: e.clientY }
  }

  useEffect(() => { ed.init() }, [ed])

  // The canvas fills its box; the editor sizes the backing store and redraws.
  useEffect(() => {
    const wrap = wrapRef.current!
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      ed.setViewport(width, height, window.devicePixelRatio || 1)
    })
    ro.observe(wrap)
    // Native listener: React's wheel handlers are passive and can't stop page zoom/scroll.
    const canvas = ed.canvas!
    const onWheel = (e: WheelEvent) => { e.preventDefault(); ed.onWheel(e) }
    canvas.addEventListener('wheel', onWheel, { passive: false })
    return () => { ro.disconnect(); canvas.removeEventListener('wheel', onWheel) }
  }, [ed])

  useEffect(() => {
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
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload)
      window.removeEventListener('keydown', ed.onKeyDown)
      window.removeEventListener('keyup', ed.onKeyUp)
      window.removeEventListener('pointerup', ed.onWindowMouseUp)
      window.removeEventListener('pagehide', ed.flushAutosave)
      document.removeEventListener('visibilitychange', onHide)
    }
  }, [ed])

  const level = viewMode !== 'map' ? ed.flowLevel() : null

  return (
    <div style={{ display: 'flex', width: '100%', height: '100%', overflow: 'hidden' }}>
      <div className="app" style={{ flex: 1, minWidth: 0 }}>
        <TopBar ed={ed} snap={snap} viewMode={viewMode} setViewMode={setViewMode} />
        <DrawBar ed={ed} snap={snap} />
        {snap.playing && <PreviewBar ed={ed} snap={snap} />}
        {!snap.playing && <RoomBar ed={ed} snap={snap} />}
        {!snap.playing && <ShapeBar ed={ed} snap={snap} />}
        {!snap.playing && <StampBar ed={ed} snap={snap} />}
        {!snap.playing && <EntityBar ed={ed} snap={snap} />}
        <LightBar ed={ed} snap={snap} />
        <PortalBar ed={ed} snap={snap} />
        {!snap.playing && <WallBar ed={ed} snap={snap} />}

        <div className="canvas-wrap" ref={wrapRef} style={{ display: viewMode === 'flow' ? 'none' : undefined }}>
          <canvas ref={el => { ed.canvas = el }}
            style={{ cursor: snap.cursor }}
            // Pointer events, not mouse events: a finger or a pen draws too (touch-action: none).
            onPointerDown={e => {
              if (e.button === 1) e.preventDefault()   // no autoscroll; middle-drag pans
              ed.onMouseDown(pointer(e))
            }}
            onPointerMove={e => ed.onMouseMove(pointer(e))}
            onPointerUp={e => ed.onMouseUp(pointer(e))}
            onPointerLeave={ed.onMouseLeave}
            onContextMenu={e => { e.preventDefault(); ed.onContextMenu(pointer(e)) }}
            onDoubleClick={e => ed.onDoubleClick(pointer(e))} />
        </div>
        {level && <FlowEditor graph={snap.flow} level={level} issues={validateLevel(level)} onChange={ed.setFlow} tracer={ed.tracer} />}
      </div>
      <LayersPanel layers={snap.layers} setLayers={ed.setLayers} activeLayerId={snap.activeLayerId} setActiveLayerId={ed.setActiveLayer} />
    </div>
  )
}
