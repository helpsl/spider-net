import { encodeLevel } from '../flow/codec'
import { buildFlowLevel } from '../flow/level'
import { createTracer } from '../flow/tracer'
import type { Commit, FlowGraph, FlowLevel } from '../flow/types'
import { validateLevel } from '../flow/validate'
import type { LayerFlat, Point, ToolType, VectorPortal, Wall, WallNode } from '../types'
import { DEFAULT_PORTAL_WIDTH } from '../types'
import { BASE_LAYER_ID, DEFAULT_EXPORT_PPG, FLOOR_COLORS, MAX_ZOOM, MIN_ZOOM, TILE_SIZE } from './constants'
import { createDoc, deserializeVector, serializeVector, type MapDoc } from './doc'
import { loadDraft, saveDraft } from './autosave'
import { pointOnWalls, type OutlineDraft, type OutlineShape } from './geometry'
import { History, type HistoryEntry } from './history'
import { reserveIds } from './ids'
import * as entities from './input/entities'
import * as objects from './input/objects'
import * as paint from './input/paint'
import * as preview from './input/preview'
import * as outline from './input/outline'
import * as stamps from './input/stamps'
import * as walls from './input/walls'
import { LayerStore, loadImage } from './layers'
import { buildMapFile, parseMapFile } from './mapFile'
import { renderScene, type Camera, type RenderView, type Selection } from './render'
import type { StampKind } from './stamps'
import type { TextureId } from './textures'
import { buildUvtt } from './uvtt'

// A pointer event in map pixel coordinates.
export interface PointerInput { x: number; y: number; button: number; shift: boolean; alt: boolean; clientX: number; clientY: number }

// State the React UI renders from. Changing it through setUi() notifies subscribers.
export interface UiState {
  tool: ToolType
  brush: { color: string; texture: TextureId | null; radius: number; opacity: number; falloff: number }
  fill: boolean
  bucket: 'similar' | 'walls'   // what bounds a bucket fill besides walls
  lighting: boolean
  sel: Selection
  cursor: string
  canUndo: boolean
  canRedo: boolean
  activeLayerId: string
  exportPPG: number
  playing: boolean
  playLog: string[]
  helpers: boolean          // editor overlays: grid, zones, markers, gizmos, highlights
  testToken: preview.TestToken
  autosave: { status: 'idle' | 'saving' | 'saved' | 'restored' | 'error'; at: number | null }
  zoom: number         // screen pixels per map pixel
  room: { shape: 'rect' | 'polygon'; fill: boolean }
  shape: { kind: OutlineShape; erase: boolean }
  stamp: StampKind          // what the Stamp tool places
  stampSnap: boolean        // stamps snap to half squares
}

export interface EditorSnapshot extends UiState {
  gridW: number
  gridH: number
  layers: LayerFlat[]
  flow: FlowGraph
  ambient: string
  revision: number     // bumps when the document changes in place (names, properties)
}

type DragEntity = { kind: 'zone' | 'marker'; id: string; mode: 'create' | 'move' | 'resize'; ox: number; oy: number; start: { x: number; y: number; w: number; h: number } }

export function download(name: string, blob: Blob) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name; a.click(); URL.revokeObjectURL(a.href)
}

// The map editor, independent of React: owns the document, the layer rasters,
// undo history and all pointer/keyboard interaction. The UI subscribes to
// getSnapshot() and forwards input events to the on* methods.
export class Editor {
  doc: MapDoc = createDoc()
  readonly layers = new LayerStore()
  readonly history = new History()
  readonly tracer = createTracer()

  canvas: HTMLCanvasElement | null = null
  private readonly scratch: RenderView['scratch'] = {}

  // ── View ──
  view = { x: 0, y: 0 }                              // map pixel shown at the canvas's top-left
  private viewport = { w: 0, h: 0, dpr: 1 }          // canvas size in CSS pixels
  private lastDrawMouse: Point | undefined           // so a resize can redraw the same frame
  private spaceDown = false                          // Space + drag pans

  // ── Interaction state ──
  activeWall: Wall | null = null                     // pen stroke in progress
  dragNode: { wallId: number; nodeIdx: number; type: 'p' | 'cpIn' | 'cpOut'; symmetric: boolean } | null = null
  dragWall: { wallId: number; ox: number; oy: number; initialNodes: WallNode[] } | null = null
  dragPortal: { id: number } | null = null
  dragLight: { id: number; ox: number; oy: number } | null = null
  dragEntity: DragEntity | null = null
  dragStamp: { id: string; ox: number; oy: number; sx: number; sy: number; moved: boolean } | null = null
  outlineDraft: OutlineDraft | null = null   // Room/Shape tool outline in progress
  hover: RenderView['hover'] = { wallId: null, portalId: null, lightId: null }
  clickPos: Point | null = null                      // for telling clicks from drags
  isDrawing = false                                  // a stroke/placement is in progress
  lastPaint: Point = { x: 0, y: 0 }
  newPortalWidth = DEFAULT_PORTAL_WIDTH
  preview: preview.PreviewSession | null = null
  private isPanning = false
  private lastPan = { x: 0, y: 0 }
  private pendingSnapshot: number | null = null
  helpersBeforePreview = true                         // restored when preview stops
  private pendingAutosave: number | null = null
  private autosavesInFlight = 0
  // Bumped whenever a map is loaded or created, so a draft restore that finishes
  // late never replaces something the user opened in the meantime.
  private loadGeneration = 0

  // ── Observable UI state ──
  private ui: UiState = {
    tool: 'wall',
    brush: { color: FLOOR_COLORS.stone, texture: null, radius: 25, opacity: 1, falloff: 0 },
    fill: false,
    bucket: 'similar',
    lighting: false,
    sel: { stampId: null, lightId: null, portalId: null, wallItem: null, entity: null },
    cursor: 'crosshair',
    canUndo: false,
    canRedo: false,
    activeLayerId: BASE_LAYER_ID,
    exportPPG: DEFAULT_EXPORT_PPG,
    playing: false,
    playLog: [],
    helpers: true,
    testToken: preview.DEFAULT_TEST_TOKEN,
    autosave: { status: 'idle', at: null },
    zoom: 1,
    room: { shape: 'rect', fill: true },
    shape: { kind: 'rect', erase: false },
    stamp: 'barrel',
    stampSnap: true,
  }
  private revision = 0
  private snap: EditorSnapshot = this.buildSnapshot()
  private listeners = new Set<() => void>()
  private dirty = false
  private redrawAfterEvent = false

  get state(): Readonly<UiState> { return this.ui }

  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn) } }
  getSnapshot = () => this.snap

  private buildSnapshot(): EditorSnapshot {
    const d = this.doc
    return { ...this.ui, gridW: d.gridW, gridH: d.gridH, layers: d.layers, flow: d.flow, ambient: d.ambient, revision: this.revision }
  }

  setUi(patch: Partial<UiState>) {
    let changed = false
    for (const k of Object.keys(patch) as (keyof UiState)[]) if (!Object.is(this.ui[k], patch[k])) changed = true
    if (!changed) return
    // The view shows selection and the active layer, so changing them redraws
    // once the current event is done (without the pointer-dependent overlays).
    if (patch.activeLayerId !== undefined && patch.activeLayerId !== this.ui.activeLayerId) this.redrawAfterEvent = true
    this.ui = { ...this.ui, ...patch }
    this.dirty = true
  }

  setSel(patch: Partial<Selection>) {
    const cur = this.ui.sel
    const next = { ...cur, ...patch }
    if ((Object.keys(patch) as (keyof Selection)[]).every(k => Object.is(cur[k], next[k]))) return
    this.redrawAfterEvent = true
    this.setUi({ sel: next })
  }

  // The document was changed in place in a way the UI shows.
  touch() { this.revision++; this.dirty = true }

  // Publishes pending UI changes. Called at the end of every entry point.
  flush() {
    if (this.redrawAfterEvent) { this.redrawAfterEvent = false; this.draw() }
    if (!this.dirty) return
    this.dirty = false
    this.snap = this.buildSnapshot()
    this.listeners.forEach(fn => fn())
  }

  private act<T>(fn: () => T): T {
    try { return fn() } finally { this.flush() }
  }

  // ── Rendering ─────────────────────────────────────────────────────────────
  // Committed walls plus the in-progress pen stroke (once it has a segment).
  // Lighting, export and flow all use this so what you see is what you get.
  allWalls(): Wall[] {
    return this.activeWall && this.activeWall.nodes.length > 1 ? [...this.doc.walls, this.activeWall] : this.doc.walls
  }

  renderView(): RenderView {
    const pv = this.preview
    return {
      doc: this.doc, layers: this.layers, scratch: this.scratch,
      activeWall: this.activeWall, activeLayerId: this.ui.activeLayerId, tool: this.ui.tool,
      sel: this.ui.sel, hover: this.hover,
      dragging: { node: !!this.dragNode, lightId: this.dragLight?.id ?? null, portalId: this.dragPortal?.id ?? null },
      newPortalWidth: this.newPortalWidth,
      brush: { radius: this.ui.brush.radius, color: this.ui.brush.color, texture: this.ui.brush.texture, fill: this.ui.fill },
      lighting: this.ui.lighting,
      helpers: this.ui.helpers,
      outlineDraft: this.outlineDraft,
      preview: pv && {
        token: pv.token, tokenRadius: this.previewTokenRadius(), lightsOff: pv.lightsOff, daylight: pv.daylight, zoneEnabled: id => pv.runtime.zoneEnabled(id),
        tokenIsPlayer: preview.splitList(this.ui.testToken.players).length > 0,
      },
    }
  }

  draw(mouse?: Point) {
    this.lastDrawMouse = mouse
    if (this.canvas) renderScene(this.canvas.getContext('2d')!, this.renderView(), mouse, false, this.camera())
  }

  // ── Viewport, pan and zoom ────────────────────────────────────────────────
  camera(): Camera { return { x: this.view.x, y: this.view.y, scale: this.ui.zoom * this.viewport.dpr } }

  // The canvas element was laid out at w×h CSS pixels: size its backing store to
  // match the screen's pixel density, and redraw the same frame.
  setViewport = (w: number, h: number, dpr: number) => this.act(() => {
    this.viewport = { w, h, dpr }
    const c = this.canvas
    if (c) {
      const bw = Math.max(1, Math.round(w * dpr)), bh = Math.max(1, Math.round(h * dpr))
      if (c.width !== bw) c.width = bw
      if (c.height !== bh) c.height = bh
    }
    this.clampView()
    this.draw(this.lastDrawMouse)
  })

  // Map pixel under a point on screen.
  toMap(clientX: number, clientY: number): Point {
    const r = this.canvas!.getBoundingClientRect()
    return { x: this.view.x + (clientX - r.left) / this.ui.zoom, y: this.view.y + (clientY - r.top) / this.ui.zoom }
  }

  // Keeps at least a sliver of the map on screen. Skipped while the canvas has
  // no size (before first layout, or hidden in Flow view).
  private clampView() {
    if (!this.viewport.w || !this.viewport.h) return
    const z = this.ui.zoom, margin = 40 / z
    const mw = this.doc.gridW * TILE_SIZE, mh = this.doc.gridH * TILE_SIZE
    this.view = {
      x: Math.min(mw - margin, Math.max(margin - this.viewport.w / z, this.view.x)),
      y: Math.min(mh - margin, Math.max(margin - this.viewport.h / z, this.view.y)),
    }
  }

  panBy = (dx: number, dy: number) => this.act(() => {
    this.view = { x: this.view.x - dx / this.ui.zoom, y: this.view.y - dy / this.ui.zoom }
    this.clampView()
    this.draw()
  })

  // Zooms by `factor`, keeping the map point under (clientX, clientY) in place
  // (the viewport centre if omitted).
  zoomBy = (factor: number, clientX?: number, clientY?: number) => this.act(() => {
    const old = this.ui.zoom
    const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, old * factor))
    if (zoom === old || !this.canvas) return
    const r = this.canvas.getBoundingClientRect()
    const ax = (clientX ?? r.left + r.width / 2) - r.left, ay = (clientY ?? r.top + r.height / 2) - r.top
    const anchor = { x: this.view.x + ax / old, y: this.view.y + ay / old }
    this.view = { x: anchor.x - ax / zoom, y: anchor.y - ay / zoom }
    this.setUi({ zoom })
    this.clampView()
    this.draw()
  })

  zoomTo = (zoom: number) => this.zoomBy(zoom / this.ui.zoom)

  // Map point at the middle of the visible area, kept inside the map.
  viewCenter(): Point {
    const mw = this.doc.gridW * TILE_SIZE, mh = this.doc.gridH * TILE_SIZE
    const z = this.ui.zoom
    const c = this.viewport.w ? { x: this.view.x + this.viewport.w / 2 / z, y: this.view.y + this.viewport.h / 2 / z } : { x: mw / 2, y: mh / 2 }
    return { x: Math.min(mw - TILE_SIZE / 2, Math.max(TILE_SIZE / 2, c.x)), y: Math.min(mh - TILE_SIZE / 2, Math.max(TILE_SIZE / 2, c.y)) }
  }

  isVisible(p: Point, margin = TILE_SIZE): boolean {
    const z = this.ui.zoom
    return p.x >= this.view.x + margin / z && p.x <= this.view.x + this.viewport.w / z - margin / z
      && p.y >= this.view.y + margin / z && p.y <= this.view.y + this.viewport.h / z - margin / z
  }

  centerOn = (p: Point) => this.act(() => {
    const z = this.ui.zoom
    this.view = { x: p.x - this.viewport.w / 2 / z, y: p.y - this.viewport.h / 2 / z }
    this.clampView()
    this.draw()
  })

  // The preview token is at least ~14 screen pixels across the radius, so it
  // stays findable and grabbable when zoomed out.
  previewTokenRadius() { return Math.max(TILE_SIZE * 0.36, 14 / this.ui.zoom) }

  // Whole map on screen, centred.
  fitView = () => this.act(() => {
    const mw = this.doc.gridW * TILE_SIZE, mh = this.doc.gridH * TILE_SIZE
    const { w, h } = this.viewport
    if (!w || !h) return
    const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.min((w - 40) / mw, (h - 40) / mh)))
    this.setUi({ zoom })
    this.view = { x: mw / 2 - w / 2 / zoom, y: mh / 2 - h / 2 / zoom }
    this.draw()
  })

  // Ctrl/⌘ + wheel (and trackpad pinch) zooms; plain wheel over a light or portal
  // adjusts it, otherwise scrolls the view.
  onWheel = (e: WheelEvent) => this.act(() => {
    const px = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? this.viewport.h : 1
    if (e.ctrlKey || e.metaKey) { this.zoomBy(Math.exp(-e.deltaY * px * 0.002), e.clientX, e.clientY); return }
    if (!this.preview && objects.wheel(this, this.toMap(e.clientX, e.clientY), e.deltaY)) return
    this.panBy(-e.deltaX * px, -e.deltaY * px)
  })

  // ── History ───────────────────────────────────────────────────────────────
  snapshot() {
    if (this.pendingSnapshot !== null) { clearTimeout(this.pendingSnapshot); this.pendingSnapshot = null }
    const rasters = this.layers.encode(this.doc.layers.map(l => l.id))
    if (this.history.push({ vec: serializeVector(this.doc), rasters })) this.scheduleAutosave()
    this.syncHistory()
  }

  // ── Autosave ──────────────────────────────────────────────────────────────
  // Writes a draft right after each recorded change (bursts coalesce). Uses the
  // undo history's cached layer PNGs, so unchanged layers aren't re-encoded.
  private scheduleAutosave() {
    if (this.pendingAutosave !== null) clearTimeout(this.pendingAutosave)
    this.pendingAutosave = window.setTimeout(() => this.autosaveNow(), 150)
  }

  // True while the latest changes aren't safely stored yet.
  get hasUnsavedDraft() { return this.pendingSnapshot !== null || this.pendingAutosave !== null || this.autosavesInFlight > 0 }

  private autosaveNow() {
    if (this.pendingAutosave !== null) { clearTimeout(this.pendingAutosave); this.pendingAutosave = null }
    const rasters = this.layers.encode(this.doc.layers.map(l => l.id))
    const text = JSON.stringify(buildMapFile(this.doc, rasters))
    this.act(() => this.setUi({ autosave: { status: 'saving', at: this.ui.autosave.at } }))
    this.autosavesInFlight++
    saveDraft(text).then(
      () => this.act(() => this.setUi({ autosave: { status: 'saved', at: Date.now() } })),
      () => this.act(() => this.setUi({ autosave: { status: 'error', at: this.ui.autosave.at } })),
    ).finally(() => { this.autosavesInFlight-- })
  }

  // Saves right away (tab hidden or closing): records any pending edit first.
  flushAutosave = () => {
    if (this.pendingSnapshot !== null) this.act(() => this.snapshot())
    if (this.pendingAutosave !== null) this.autosaveNow()
  }

  // Reopens the last draft, unless the user has already loaded or edited something.
  private async restoreDraft() {
    const gen = this.loadGeneration
    const draft = await loadDraft().catch(() => null)
    if (!draft || gen !== this.loadGeneration || this.history.canUndo) return
    if (!(await this.loadText(draft.text))) return
    // It's already stored; no need to write it back.
    if (this.pendingAutosave !== null) { clearTimeout(this.pendingAutosave); this.pendingAutosave = null }
    this.act(() => this.setUi({ autosave: { status: 'restored', at: draft.savedAt } }))
  }

  // Coalesces rapid edits (sliders, wheel, typing) into a single undo step.
  scheduleSnapshot() {
    if (this.pendingSnapshot !== null) clearTimeout(this.pendingSnapshot)
    this.pendingSnapshot = window.setTimeout(() => { this.pendingSnapshot = null; this.act(() => this.snapshot()) }, 400)
  }

  syncHistory() { this.setUi({ canUndo: this.history.canUndo, canRedo: this.history.canRedo }) }

  undo = () => this.act(() => this.stepHistory(() => this.history.undo()))
  redo = () => this.act(() => this.stepHistory(() => this.history.redo()))

  private stepHistory(step: () => HistoryEntry | null) {
    if (this.preview) return
    if (this.pendingSnapshot !== null) this.snapshot()
    const entry = step()
    if (entry) this.applyEntry(entry)
  }

  private applyEntry(entry: HistoryEntry) {
    const d = deserializeVector(entry.vec)
    const sizeChanged = d.gridW !== this.doc.gridW || d.gridH !== this.doc.gridH
    Object.assign(this.doc, d)
    if (sizeChanged) this.clampView()
    this.layers.restore(entry.rasters, d.gridW * TILE_SIZE, d.gridH * TILE_SIZE, sizeChanged, () => this.draw())
    const sel = this.ui.sel
    this.setSel({
      lightId: sel.lightId !== null && d.lights.some(l => l.id === sel.lightId) ? sel.lightId : null,
      portalId: sel.portalId !== null && d.portals.some(p => p.id === sel.portalId) ? sel.portalId : null,
      wallItem: sel.wallItem && d.walls.some(w => w.id === sel.wallItem!.wallId) ? sel.wallItem : null,
      entity: sel.entity && (sel.entity.kind === 'zone' ? d.zones : d.markers).some(e => e.id === sel.entity!.id) ? sel.entity : null,
      stampId: sel.stampId !== null && d.stamps.some(s => s.id === sel.stampId) ? sel.stampId : null,
    })
    const active = this.ui.activeLayerId
    this.setUi({ activeLayerId: d.layers.some(l => l.id === active) ? active : (d.layers[0]?.id ?? active) })
    this.touch()
    this.draw()
    this.syncHistory()
  }

  // Called once the canvas is mounted.
  init() {
    this.act(() => { this.draw(); this.syncHistory(); this.snapshot() })
    // Never autosave the untouched blank map: it would overwrite the draft
    // we're about to restore.
    if (this.pendingAutosave !== null) { clearTimeout(this.pendingAutosave); this.pendingAutosave = null }
    this.restoreDraft()
  }

  // ── Document actions ──────────────────────────────────────────────────────
  resize = (w: number, h: number) => this.act(() => {
    if (w === this.doc.gridW && h === this.doc.gridH) return
    this.layers.resize(w * TILE_SIZE, h * TILE_SIZE)
    this.doc.gridW = w; this.doc.gridH = h
    this.clampView()
    this.touch()
    this.snapshot()
    this.draw()
  })

  save = () => {
    const rasters = this.layers.toDataUrls(this.doc.layers.map(l => l.id))
    download('map.r20map.json', new Blob([JSON.stringify(buildMapFile(this.doc, rasters))], { type: 'application/json' }))
  }

  load = async (file: File) => { await this.loadText(await file.text()) }

  // Starts over with an empty map and a fresh undo history.
  newMap = () => {
    if (!window.confirm('Start a new map? Unsaved changes to this map will be lost.')) return
    this.loadText(JSON.stringify(buildMapFile(createDoc(), {})))
  }

  // Replaces the current map; returns false if `text` isn't a map file.
  private async loadText(text: string): Promise<boolean> {
    let parsed
    try { parsed = parseMapFile(text) } catch { return false }
    const { doc, floor } = parsed
    // A newer load (or draft restore) supersedes this one at its next await.
    const gen = ++this.loadGeneration
    const current = () => gen === this.loadGeneration
    if (this.preview) preview.stopPreview(this)
    try {
      Object.assign(this.doc, doc)
      this.clampView()
      this.activeWall = null
      reserveIds([...doc.lights, ...doc.portals, ...doc.walls])
      this.setSel({ stampId: null, lightId: null, portalId: null, wallItem: null, entity: null })
      this.setUi({ activeLayerId: doc.layers[0]?.id ?? BASE_LAYER_ID })
      this.touch()
      this.flush()   // lets the UI resize the canvas before the rasters arrive

      const w = doc.gridW * TILE_SIZE, h = doc.gridH * TILE_SIZE
      this.layers.clear()
      if (floor.kind === 'layers') {
        await Promise.all(Object.entries(floor.rasters).map(async ([id, url]) => {
          const img = await loadImage(url)
          if (current()) this.layers.create(id, w, h).drawImage(img, 0, 0)
        }))
      } else if (floor.kind === 'image') {
        const img = await loadImage(floor.url)
        if (current()) this.layers.create(BASE_LAYER_ID, w, h).drawImage(img, 0, 0)
      } else if (floor.kind === 'cells') {
        const ctx = this.layers.create(BASE_LAYER_ID, w, h)
        for (let x = 0; x < doc.gridW; x++) {
          for (let y = 0; y < doc.gridH; y++) {
            ctx.fillStyle = FLOOR_COLORS[floor.cells[x]?.[y] ?? 'empty']
            ctx.fillRect(x * TILE_SIZE, y * TILE_SIZE, TILE_SIZE, TILE_SIZE)
          }
        }
      }
      if (!current()) return false
      this.history.reset()
      this.snapshot()
      this.draw()
      return true
    } catch { return false /* a layer image failed to decode */ } finally { this.flush() }
  }

  exportUvtt = () => {
    const ppg = this.ui.exportPPG
    const scale = ppg / TILE_SIZE
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(this.doc.gridW * TILE_SIZE * scale); canvas.height = Math.round(this.doc.gridH * TILE_SIZE * scale)
    renderScene(canvas.getContext('2d')!, this.renderView(), undefined, true, { x: 0, y: 0, scale })
    this.draw()  // the export shares scratch canvases with the editor view
    const uvtt = buildUvtt(this.doc, this.allWalls(), canvas.toDataURL('image/png').split(',')[1], ppg)
    download('map.dd2vtt', new Blob([JSON.stringify(uvtt, null, 2)], { type: 'application/json' }))
  }

  flowLevel(): FlowLevel {
    const d = this.doc
    return buildFlowLevel({
      gridW: d.gridW, gridH: d.gridH, tile: TILE_SIZE,
      zones: d.zones, markers: d.markers, portals: d.portals, lights: d.lights,
      walls: this.allWalls(), page: d.page, graph: d.flow,
    })
  }

  setFlow = (g: FlowGraph, commit: Commit) => this.act(() => {
    this.doc.flow = g
    this.touch()
    // A running preview follows edits (mid-drag changes are only node positions).
    if (commit !== 'none') preview.reloadPreview(this)
    if (commit === 'now') this.snapshot()
    else if (commit === 'later') this.scheduleSnapshot()
  })

  exportFlow = () => {
    const level = this.flowLevel()
    const errs = validateLevel(level).filter(i => i.level === 'error')
    if (errs.length && !window.confirm(
      `The flow has ${errs.length} error${errs.length === 1 ? '' : 's'}:\n\n${errs.slice(0, 6).map(e => '• ' + e.message).join('\n')}\n\nExport anyway?`)) return
    const text = encodeLevel(level)
    navigator.clipboard?.writeText(text).catch(() => {})
    download('map.flow.txt', new Blob([text], { type: 'text/plain' }))
  }

  setLayers = (layers: LayerFlat[]) => this.act(() => {
    this.doc.layers = layers
    this.touch()
    setTimeout(() => this.draw(), 0)
    this.scheduleSnapshot()
  })

  setActiveLayer = (id: string) => this.act(() => this.setUi({ activeLayerId: id }))

  // Canvas of the active layer, for painting; null if that layer no longer exists.
  activeLayerCanvas() {
    const id = this.ui.activeLayerId
    if (!this.doc.layers.some(l => l.id === id)) return null
    return this.layers.forDrawing(id, this.doc.gridW * TILE_SIZE, this.doc.gridH * TILE_SIZE)
  }

  selectTool = (tool: ToolType) => this.act(() => {
    this.setUi({ tool, cursor: tool === 'light' ? 'cell' : 'crosshair' })
    if (tool !== 'light') this.setSel({ lightId: null })
    if (tool !== 'door' && tool !== 'window') this.setSel({ portalId: null })
    if (tool !== 'select' && tool !== 'wall') this.setSel({ wallItem: null })
    if (tool !== 'zone' && tool !== 'marker') this.setSel({ entity: null })
    if (tool !== 'stamp') this.setSel({ stampId: null })
    if (tool !== 'room' && tool !== 'shape') this.outlineDraft = null
    if (tool !== 'wall' && this.activeWall) {
      walls.commitActiveWall(this)
      this.snapshot()
    }
    this.draw()
  })

  setRoom = (patch: Partial<UiState['room']>) => this.act(() => {
    this.outlineDraft = null
    this.setUi({ room: { ...this.ui.room, ...patch } })
    this.draw()
  })

  setShape = (patch: Partial<UiState['shape']>) => this.act(() => {
    this.outlineDraft = null
    this.setUi({ shape: { ...this.ui.shape, ...patch } })
    this.draw()
  })

  setStampKind = (stamp: StampKind) => this.act(() => this.setUi({ stamp }))
  setStampSnap = (stampSnap: boolean) => this.act(() => this.setUi({ stampSnap }))
  deleteSelectedStamp = () => this.act(() => { if (this.ui.sel.stampId) stamps.deleteStamp(this, this.ui.sel.stampId) })
  rotateSelectedStamp = (degrees: number) => this.act(() => stamps.rotateSelected(this, degrees))

  setBucket = (bucket: UiState['bucket']) => this.act(() => this.setUi({ bucket }))

  setBrush = (patch: Partial<UiState['brush']>) => this.act(() => this.setUi({ brush: { ...this.ui.brush, ...patch } }))
  toggleFill = () => { this.act(() => this.setUi({ fill: !this.ui.fill })); this.selectTool('paint') }
  toggleLighting = () => this.act(() => { this.setUi({ lighting: !this.ui.lighting }); this.draw() })
  setExportPPG = (ppg: number) => this.act(() => this.setUi({ exportPPG: ppg }))

  setAmbient = (color: string) => this.act(() => {
    this.doc.ambient = color
    this.touch(); this.draw(); this.scheduleSnapshot()
  })

  setPage = (patch: Partial<MapDoc['page']>) => this.act(() => {
    this.doc.page = { ...this.doc.page, ...patch }
    this.touch(); this.draw(); this.scheduleSnapshot()
  })

  setWallShadow = (patch: Partial<MapDoc['wallShadow']>) => this.act(() => {
    this.doc.wallShadow = { ...this.doc.wallShadow, ...patch }
    this.touch(); this.draw(); this.scheduleSnapshot()
  })

  // Property edits from the side panels: applied in place, one undo step per burst.
  edit = (fn: () => void, redraw = true) => this.act(() => {
    fn()
    this.touch()
    if (redraw) this.draw()
    this.scheduleSnapshot()
  })

  deleteSelectedEntity = () => this.act(() => entities.deleteSelected(this))

  // ── Portals attached to walls ─────────────────────────────────────────────
  // Take portalsOnWalls() before deleting wall geometry, then pass it to
  // dropDetachedPortals() afterwards: portals that were sitting on a wall and no
  // longer are get deleted with it. Free-standing portals are left alone.
  portalsOnWalls(): VectorPortal[] {
    const all = this.allWalls()
    return this.doc.portals.filter(p => pointOnWalls(all, p))
  }

  dropDetachedPortals(attachedBefore: VectorPortal[]) {
    const all = this.allWalls()
    const gone = new Set(attachedBefore.filter(p => !pointOnWalls(all, p)).map(p => p.id))
    if (gone.size === 0) return
    this.doc.portals = this.doc.portals.filter(p => !gone.has(p.id))
    if (this.ui.sel.portalId !== null && gone.has(this.ui.sel.portalId)) this.setSel({ portalId: null })
  }

  // ── Preview ───────────────────────────────────────────────────────────────
  startPreview = () => this.act(() => preview.startPreview(this))
  stopPreview = () => this.act(() => preview.stopPreview(this))
  runPreviewCommand = (command: string) => this.act(() => preview.runPreviewCommand(this, command))
  findPreviewToken = () => { if (this.preview) this.centerOn(this.preview.token) }
  toggleHelpers = () => this.act(() => { this.setUi({ helpers: !this.ui.helpers }); this.draw() })
  setTestToken = (t: preview.TestToken) => this.act(() => { this.setUi({ testToken: t }); this.draw() })
  previewLog = (line: string) => this.act(() => this.setUi({ playLog: [...this.ui.playLog.slice(-199), line] }))

  // ── Pointer input ─────────────────────────────────────────────────────────
  startPan = (clientX: number, clientY: number) => this.act(() => {
    this.isPanning = true
    this.lastPan = { x: clientX, y: clientY }
    this.setUi({ cursor: 'grabbing' })
  })

  onMouseDown = (e: PointerInput) => this.act(() => {
    if (e.button === 1 || (e.button === 0 && this.spaceDown)) { this.startPan(e.clientX, e.clientY); return }
    if (e.button !== 0 && e.button !== 2) return
    const pt = { x: e.x, y: e.y }
    const tool = this.ui.tool
    const isRightClick = e.button === 2
    if (this.preview) { if (!isRightClick) preview.previewMouseDown(this, pt); return }
    if (tool === 'zone' || tool === 'marker') { if (!isRightClick) entities.mouseDown(this, tool, pt, e.alt); return }
    if (tool === 'room' || tool === 'shape') { outline.mouseDown(this, pt, e); return }
    if (tool === 'stamp') {
      if (isRightClick) { const hit = stamps.stampAt(this, pt); if (hit) stamps.deleteStamp(this, hit.id) }
      else stamps.mouseDown(this, pt, e.alt || e.shift)
      return
    }

    this.clickPos = pt
    if (tool === 'select') { if (!isRightClick) walls.selectMouseDown(this, pt, e.alt); return }
    if (tool === 'wall') { walls.penMouseDown(this, pt, e, isRightClick); return }
    if (tool === 'door' || tool === 'window') { objects.portalMouseDown(this, tool, pt); return }
    if (tool === 'light') objects.lightMouseDown(this, pt)
    else if (tool === 'eraser') paint.eraserMouseDown(this, pt)
    else if (tool === 'paint') paint.paintMouseDown(this, pt)
  })

  onMouseMove = (e: PointerInput) => this.act(() => {
    if (this.isPanning) {
      this.panBy(e.clientX - this.lastPan.x, e.clientY - this.lastPan.y)
      this.lastPan = { x: e.clientX, y: e.clientY }
      return
    }
    const pt = { x: e.x, y: e.y }
    const tool = this.ui.tool
    if (this.preview) { preview.previewMouseMove(this, pt); return }
    if (this.dragEntity) { entities.drag(this, pt, e.alt); return }
    if (this.dragStamp) { stamps.drag(this, pt, e.alt || e.shift); return }
    if (this.dragLight) { objects.dragLightMove(this, pt); return }
    if (this.dragPortal) { objects.dragPortalMove(this, pt); return }
    if (this.dragWall) { walls.dragWallMove(this, pt, e.shift); return }
    if (this.dragNode) { walls.dragNodeMove(this, pt, e.shift, e.alt); return }
    if (tool === 'light') { objects.lightHoverCursor(this, pt); return }
    // These tools don't highlight walls/portals/lights, so drop any stale hover.
    if (tool === 'room' || tool === 'shape' || tool === 'stamp') {
      const hadHover = this.hover.wallId !== null || this.hover.portalId !== null || this.hover.lightId !== null
      this.hover = { wallId: null, portalId: null, lightId: null }
      if (tool === 'stamp') {
        this.setUi({ cursor: stamps.stampAt(this, pt) ? 'move' : 'copy' })
        if (hadHover) this.draw()
      } else {
        outline.move(this, pt, e)
        if (hadHover && !this.outlineDraft) this.draw()
      }
      return
    }

    // Where the pen's rubber band ends (snapped like the next node would be).
    let render = pt
    if (tool === 'wall' && this.isDrawing && this.activeWall && !this.dragNode) {
      render = walls.snapPoint(this, pt, e.shift, e.alt, this.activeWall.nodes[this.activeWall.nodes.length - 1].p)
    }
    const clickable = objects.updateHover(this, pt)
    if (!this.isDrawing) this.setUi({ cursor: clickable ? 'pointer' : 'crosshair' })

    if (this.isDrawing) {
      if (tool === 'eraser') { paint.eraseAt(this, pt); paint.paintAt(this, pt, true, true) }
      else if (tool === 'paint' && !this.ui.fill) paint.paintAt(this, pt, false, true)
    }
    this.draw(render)
  })

  onMouseUp = (e: PointerInput) => this.act(() => {
    if (this.isPanning) { this.isPanning = false; this.setUi({ cursor: this.spaceDown ? 'grab' : this.idleCursor() }); return }
    const pt = { x: e.x, y: e.y }
    if (this.preview) { preview.previewMouseUp(this); return }
    if (entities.finishDrag(this)) return
    if (stamps.finishDrag(this)) return
    if (this.ui.tool === 'room' || this.ui.tool === 'shape') { outline.mouseUp(this); return }

    // A click (not a drag) on a door/window toggles it, except with tools that
    // place or paint things there.
    if (this.clickPos && Math.hypot(pt.x - this.clickPos.x, pt.y - this.clickPos.y) < 5) {
      const tool = this.ui.tool
      if (tool !== 'light' && tool !== 'eraser' && tool !== 'paint' && objects.togglePortalAt(this, pt)) this.snapshot()
    }
    this.endGesture()
    this.syncHistory()
  })

  onMouseLeave = () => this.act(() => {
    this.isPanning = false
    if (this.preview) { preview.previewMouseUp(this); return }
    entities.finishDrag(this)
    stamps.finishDrag(this)
    this.endGesture()
    this.draw()
  })

  // Ends any drag or stroke, recording it as one undo step.
  private endGesture() {
    if (this.isDrawing || this.dragLight || this.dragNode || this.dragWall || this.dragPortal) this.snapshot()
    this.isDrawing = false; this.dragLight = null; this.dragNode = null; this.dragWall = null; this.dragPortal = null
    this.setUi({ cursor: this.idleCursor() })
  }

  private idleCursor() { return this.ui.tool === 'light' ? 'cell' : 'crosshair' }

  // A mouseup outside the canvas still ends drags (without recording them).
  onWindowMouseUp = () => {
    this.isPanning = false
    this.isDrawing = false; this.dragLight = null; this.dragNode = null; this.dragWall = null
  }

  // Right-click: finishes the pen stroke, or deletes the light/wall/portal under the pointer.
  onContextMenu = (e: PointerInput) => this.act(() => {
    const tool = this.ui.tool
    if (this.preview || tool === 'zone' || tool === 'marker' || tool === 'room' || tool === 'shape' || tool === 'stamp') return
    const pt = { x: e.x, y: e.y }
    if (tool === 'wall') {
      walls.commitActiveWall(this)
      this.draw(); this.snapshot()
      return
    }
    if (!objects.deleteLightAt(this, pt)) paint.eraseAt(this, pt)
    this.draw(); this.snapshot()
  })

  onDoubleClick = (e: PointerInput) => this.act(() => {
    if (this.preview) return
    const tool = this.ui.tool
    if (tool === 'select' || tool === 'wall') walls.doubleClick(this, { x: e.x, y: e.y })
    else if (tool === 'room' || tool === 'shape') outline.finish(this)
  })

  // ── Keyboard ──────────────────────────────────────────────────────────────
  onKeyUp = (e: KeyboardEvent) => this.act(() => {
    if (e.key === ' ' && this.spaceDown) {
      this.spaceDown = false
      if (!this.isPanning) this.setUi({ cursor: this.idleCursor() })
    }
  })

  onKeyDown = (e: KeyboardEvent) => this.act(() => {
    if (isTextEntry(e.target)) return
    const mod = e.ctrlKey || e.metaKey
    // View keys work in preview too.
    if (e.key === ' ') {
      e.preventDefault()
      if (!this.spaceDown) { this.spaceDown = true; if (!this.isPanning) this.setUi({ cursor: 'grab' }) }
      return
    }
    if (!mod && (e.key === '+' || e.key === '=')) { this.zoomBy(1.25); return }
    if (!mod && e.key === '-') { this.zoomBy(0.8); return }
    if (!mod && e.key === '0') { this.zoomTo(1); return }
    if (this.preview) return
    if (mod && !e.shiftKey && e.key === 'z') { e.preventDefault(); this.undo() }
    if (mod && (e.key === 'y' || (e.shiftKey && e.key === 'Z'))) { e.preventDefault(); this.redo() }
    if (this.outlineDraft) {
      if (e.key === 'Enter') { outline.finish(this); return }
      if (e.key === 'Escape') { outline.cancel(this); return }
    }
    if (e.key === 'Escape' && this.ui.tool === 'wall' && this.activeWall) {
      walls.commitActiveWall(this)
      this.draw(); this.snapshot()
    }
    if (e.key === 'Escape' && this.ui.sel.stampId) { this.setSel({ stampId: null }); return }
    const arrow = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
    if (arrow && !mod && this.ui.sel.stampId) {
      e.preventDefault()
      const step = e.shiftKey ? TILE_SIZE / 2 : 1
      stamps.nudgeSelected(this, arrow[0] * step, arrow[1] * step)
      return
    }
    if ((e.key === 'r' || e.key === 'R') && !mod && this.ui.sel.stampId) { stamps.rotateSelected(this, e.shiftKey ? -90 : 90); return }
    if (e.key === 'Delete' || e.key === 'Backspace') {
      if (this.ui.sel.entity) { entities.deleteSelected(this); return }
      if (this.ui.sel.stampId) { stamps.deleteStamp(this, this.ui.sel.stampId); return }
      walls.deleteSelection(this)
      objects.deleteSelectedPortal(this)
      this.snapshot()
    }
  })

}

// Text-entry fields keep their native Backspace/Delete/Ctrl+Z behaviour.
export function isTextEntry(t: EventTarget | null) {
  if (t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement) return true
  if (t instanceof HTMLInputElement) return !['range', 'checkbox', 'radio', 'color', 'button'].includes(t.type)
  return t instanceof HTMLElement && t.isContentEditable
}
