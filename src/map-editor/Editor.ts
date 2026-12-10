import type { FloorType, Light, ToolType, UVTT, Wall, WallNode, Point, VectorPortal, LayerFlat } from './types'
import { AttachLayersPanel } from './LayersPanel'
import { DEFAULT_PORTAL_WIDTH } from './types'
import { DEFAULT_H, DEFAULT_W, FLOOR_COLORS, FLOOR_TOOLS, TILE_SIZE } from './tools'
import { buildBlockingSegs, castVisibility, hexToRgb, renderDarkness, refreshWallCache, computeWallSegs, getPortalPoints } from './lighting'

const MAX_HISTORY = 50
const LIGHT_RADIUS = TILE_SIZE * 0.4
const LIGHT_HIT = 16
const NODE_HIT = 8

const DEFAULT_LIGHT = { range: 5, intensity: 1.0, color: '#ffddaa', shadows: true }



const hexToRgba = (hex: string, alpha: number) => {
    const r = parseInt(hex.slice(1,3), 16) || 0;
    const g = parseInt(hex.slice(3,5), 16) || 0;
    const b = parseInt(hex.slice(5,7), 16) || 0;
    return `rgba(${r},${g},${b},${alpha})`;
};

const drawSoftDab = (ctx: CanvasRenderingContext2D, x: number, y: number, r: number, hexColor: string, opacity: number, falloff: number, isErase = false) => {
    ctx.save();
    ctx.globalCompositeOperation = isErase ? 'destination-out' : 'source-over';
    ctx.globalAlpha = opacity;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    if (falloff > 0) {
        const grad = ctx.createRadialGradient(x, y, r * Math.max(0, 1 - falloff), x, y, r);
        grad.addColorStop(0, hexColor);
        grad.addColorStop(1, hexToRgba(hexColor, 0));
        ctx.fillStyle = grad;
    } else {
        ctx.fillStyle = hexColor;
    }
    ctx.fill();
    ctx.restore();
};

function findLight(lights: Light[], px: number, py: number): Light | undefined {
  return lights.find(l => (l.x - px) ** 2 + (l.y - py) ** 2 < LIGHT_HIT ** 2)
}

function distSq(a: Point, b: Point) { return (a.x - b.x)**2 + (a.y - b.y)**2; }

function findNearestWallSegment(walls: Wall[], px: number, py: number) {
  let minD = Infinity;
  let best: { x: number, y: number, angle: number } | null = null;
  for (const w of walls) {
     const segs = computeWallSegs(w);
     for (const s of segs) {
        const l2 = (s.a.x - s.b.x)**2 + (s.a.y - s.b.y)**2;
        if (l2 === 0) continue;
        let t = ((px - s.a.x) * (s.b.x - s.a.x) + (py - s.a.y) * (s.b.y - s.a.y)) / l2;
        t = Math.max(0, Math.min(1, t));
        const projX = s.a.x + t * (s.b.x - s.a.x);
        const projY = s.a.y + t * (s.b.y - s.a.y);
        const d = (px - projX)**2 + (py - projY)**2;
        if (d < minD) {
           minD = d;
           best = { x: projX, y: projY, angle: Math.atan2(s.b.y - s.a.y, s.b.x - s.a.x) };
        }
     }
  }
  if (minD < 400) return best;
  return null;
}

function drawLight(ctx: CanvasRenderingContext2D, l: Light) {
  const grad = ctx.createRadialGradient(l.x, l.y, 0, l.x, l.y, LIGHT_RADIUS)
  grad.addColorStop(0, 'rgba(255,220,50,0.9)'); grad.addColorStop(0.5, 'rgba(255,200,0,0.4)'); grad.addColorStop(1, 'rgba(255,200,0,0)')
  ctx.beginPath(); ctx.arc(l.x, l.y, LIGHT_RADIUS, 0, Math.PI*2); ctx.fillStyle = grad; ctx.fill()
  ctx.beginPath(); ctx.arc(l.x, l.y, 4, 0, Math.PI*2)
  ctx.fillStyle = '#ffd700'; ctx.fill(); ctx.strokeStyle = '#b8860b'; ctx.lineWidth = 1.5; ctx.stroke()
}

function colorMatch(c1: number, c2: number) {
  if (c1 === c2) return true;
  const r1 = c1 & 0xff, g1 = (c1 >> 8) & 0xff, b1 = (c1 >> 16) & 0xff;
  const r2 = c2 & 0xff, g2 = (c2 >> 8) & 0xff, b2 = (c2 >> 16) & 0xff;
  return Math.abs(r1-r2) <= 32 && Math.abs(g1-g2) <= 32 && Math.abs(b1-b2) <= 32;
}

const ref = <T,>(current: T) => ({ current })
const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T

/**
 * Drives the map editor on its page: the page's markup is already there
 * (pages/map-editor/page.tsx); this holds the map, draws it and keeps the
 * controls showing what is chosen.
 */
export function StartMapEditor() {
  // What the controls show follows these values: a change asks for the
  // controls to be brought up to date once the current event is done, and
  // for the map to be drawn again where the drawing depends on the value.
  let renderQueued = false
  let drawQueued = false
  const invalidate = (redraw = false) => {
    drawQueued ||= redraw
    if (renderQueued) return
    renderQueued = true
    queueMicrotask(() => {
      renderQueued = false
      render()
      if (drawQueued) { drawQueued = false; draw(); syncHistoryButtons() }
    })
  }

  let gridW = DEFAULT_W
  const setGridW = (v: typeof gridW) => { if (Object.is(gridW, v)) return; gridW = v; invalidate(true) }
  let gridH = DEFAULT_H
  const setGridH = (v: typeof gridH) => { if (Object.is(gridH, v)) return; gridH = v; invalidate(true) }
  const gridWRef = ref(DEFAULT_W)
  const gridHRef = ref(DEFAULT_H)

  const canvasRef       = ref(element<HTMLCanvasElement>('me-canvas'))
  const canvasWrapRef   = ref(element<HTMLDivElement>('me-canvas-wrap'))
  const isPanning       = ref(false)
  const lastPanPos      = ref({ x: 0, y: 0 })
  
  const layerCanvasesRef = ref<Record<string, HTMLCanvasElement>>({})
  const groupCanvasesRef = ref<Record<string, HTMLCanvasElement>>({})

  const lightsRef       = ref<Light[]>([])
  const portalsRef      = ref<VectorPortal[]>([])
  const wallsRef        = ref<Wall[]>([])

  const isDrawing   = ref(false)
  const lastMousePos = ref<Point>({x:0, y:0})
  const dragLight   = ref<{ id: number; ox: number; oy: number } | null>(null)
  
  // Wall drag states
  const activeWallRef = ref<Wall | null>(null)
  const dragNodeRef = ref<{ wallId: number, nodeIdx: number, type: 'p'|'cpIn'|'cpOut', symmetric: boolean } | null>(null)
  const hoverWallId = ref<number | null>(null)
  const hoverPortalId = ref<number | null>(null)
  const hoverLightId = ref<number | null>(null)
  const dragWallRef = ref<{ wallId: number, ox: number, oy: number, initialNodes: WallNode[] } | null>(null)
  const dragPortalRef = ref<{ id: number } | null>(null)
  const defaultPortalWidthRef = ref(DEFAULT_PORTAL_WIDTH)
  const clickPosRef = ref<Point | null>(null)

  const toolRef     = ref<ToolType>('wall')
  const fillRef     = ref(false)
  const lightingRef  = ref(false)
  const ambientRef   = ref('#000000')
  const offscreenRef = ref<HTMLCanvasElement | null>(null)
  const wallCanvasRef = ref<HTMLCanvasElement | null>(null)

  const history = ref<string[]>([])
  const histIdx = ref(-1)

  let layers: LayerFlat[] = [
    { id: 'layer-1', name: 'Background', type: 'layer', opacity: 1, blendMode: 'source-over', visible: true, expanded: true, parentId: null }
  ];
  const layersRef = ref<LayerFlat[]>(layers);
  const setLayers = (v: LayerFlat[]) => { layers = v; layersRef.current = v; invalidate() }
  let activeLayerId: string = 'layer-1';
  const activeLayerIdRef = ref<string>(activeLayerId);
  const setActiveLayerId = (v: string) => { if (activeLayerId === v) return; activeLayerId = v; activeLayerIdRef.current = v; invalidate(true) }
  const getActiveLayerCanvas = () => {
     const activeLayer = layers.find(l => l.id === activeLayerId);
     if (!activeLayer) return null;
     if (!layerCanvasesRef.current[activeLayerId]) {
         const c = document.createElement('canvas');
         c.width = gridWRef.current * TILE_SIZE;
         c.height = gridHRef.current * TILE_SIZE;
         const ctx = c.getContext('2d')!;
         if (activeLayerId === 'layer-1') {
            ctx.fillStyle = FLOOR_COLORS['empty'];
            ctx.fillRect(0, 0, c.width, c.height);
         }
         layerCanvasesRef.current[activeLayerId] = c;
     }
     return layerCanvasesRef.current[activeLayerId];
  }

  let currentTool: ToolType = 'wall'
  const setCurrentTool = (v: typeof currentTool) => { if (Object.is(currentTool, v)) return; currentTool = v; invalidate() }
  let paintColor = FLOOR_COLORS['stone']
  const setPaintColor = (v: typeof paintColor) => { if (Object.is(paintColor, v)) return; paintColor = v; invalidate() }
  const paintColorRef = ref(FLOOR_COLORS['stone'])
  let paintRadius = 25
  const setPaintRadius = (v: typeof paintRadius) => { if (Object.is(paintRadius, v)) return; paintRadius = v; invalidate() }
  const paintRadiusRef = ref(25)
  let paintOpacity = 1.0
  const setPaintOpacity = (v: typeof paintOpacity) => { if (Object.is(paintOpacity, v)) return; paintOpacity = v; invalidate() }
  const paintOpacityRef = ref(1.0)
  let paintFalloff = 0
  const setPaintFalloff = (v: typeof paintFalloff) => { if (Object.is(paintFalloff, v)) return; paintFalloff = v; invalidate() }
  const paintFalloffRef = ref(0)
  let showPaintMenu = false
  const setShowPaintMenu = (v: typeof showPaintMenu) => { if (Object.is(showPaintMenu, v)) return; showPaintMenu = v; invalidate() }
  let showPresets = false
  const setShowPresets = (v: typeof showPresets) => { if (Object.is(showPresets, v)) return; showPresets = v; invalidate() }
  let fillMode = false
  const setFillMode = (v: typeof fillMode) => { if (Object.is(fillMode, v)) return; fillMode = v; invalidate() }
  let lightingMode = false
  const setLightingMode = (v: typeof lightingMode) => { if (Object.is(lightingMode, v)) return; lightingMode = v; invalidate() }
  let ambientColor = '#000000'
  const setAmbientColor = (v: typeof ambientColor) => { if (Object.is(ambientColor, v)) return; ambientColor = v; invalidate() }
  let selectedLightId: number | null = null
  const setSelectedLightId = (v: typeof selectedLightId) => { if (Object.is(selectedLightId, v)) return; selectedLightId = v; invalidate() }

  
  let selectedPortalId: number | null = null
  const setSelectedPortalId = (v: typeof selectedPortalId) => { if (Object.is(selectedPortalId, v)) return; selectedPortalId = v; invalidate(true) }
  let selectedWallItem: { wallId: number, type: 'node' | 'edge' | 'wall', index?: number } | null = null
  const setSelectedWallItem = (v: typeof selectedWallItem) => { if (Object.is(selectedWallItem, v)) return; selectedWallItem = v; invalidate(true) }
  const forceUpdate = (_: object) => invalidate()

  let cursor = 'crosshair'
  const setCursor = (v: typeof cursor) => { if (Object.is(cursor, v)) return; cursor = v; invalidate() }
  let wInput = String(DEFAULT_W)
  const setWInput = (v: typeof wInput) => { if (Object.is(wInput, v)) return; wInput = v; invalidate() }
  let hInput = String(DEFAULT_H)
  const setHInput = (v: typeof hInput) => { if (Object.is(hInput, v)) return; hInput = v; invalidate() }
  let canUndo = false
  const setCanUndo = (v: typeof canUndo) => { if (Object.is(canUndo, v)) return; canUndo = v; invalidate() }
  let canRedo = false
  const setCanRedo = (v: typeof canRedo) => { if (Object.is(canRedo, v)) return; canRedo = v; invalidate() }
  const loadInput = element<HTMLInputElement>('me-load-file')

  // Single source of truth for "all walls that exist right now" — committed walls
  // plus the in-progress pen stroke. Every geometry consumer (lighting, export,
  // dump) must use this so what you see drawn is what occludes and exports.
  const getAllWalls = (): Wall[] =>
    activeWallRef.current && activeWallRef.current.nodes.length > 1
      ? [...wallsRef.current, activeWallRef.current]
      : wallsRef.current

  const draw = (currentMousePos?: Point) => {
    const canvas = canvasRef.current; if (!canvas) return
    const ctx = canvas.getContext('2d')!
    const W = gridWRef.current, H = gridHRef.current
    ctx.clearRect(0, 0, W * TILE_SIZE, H * TILE_SIZE)

    if (!layerCanvasesRef.current['layer-1']) {
        const c = document.createElement('canvas');
        c.width = W * TILE_SIZE;
        c.height = H * TILE_SIZE;
        const cctx = c.getContext('2d')!;
        cctx.fillStyle = FLOOR_COLORS['empty'];
        cctx.fillRect(0, 0, c.width, c.height);
        layerCanvasesRef.current['layer-1'] = c;
    }

    const renderLayerTree = (nodes: LayerFlat[], parentCtx: CanvasRenderingContext2D) => {
        for (let i = nodes.length - 1; i >= 0; i--) {
            const node = nodes[i];
            if (!node.visible) continue;
            
            if (node.type === 'layer') {
                const layerCanvas = layerCanvasesRef.current[node.id];
                if (layerCanvas) {
                    parentCtx.save();
                    parentCtx.globalAlpha = node.opacity;
                    parentCtx.globalCompositeOperation = node.blendMode;
                    parentCtx.drawImage(layerCanvas, 0, 0);
                    parentCtx.restore();
                }
            } else if (node.type === 'group') {
                if (!groupCanvasesRef.current[node.id]) {
                    groupCanvasesRef.current[node.id] = document.createElement('canvas');
                }
                const gCanvas = groupCanvasesRef.current[node.id];
                if (gCanvas.width !== W * TILE_SIZE || gCanvas.height !== H * TILE_SIZE) {
                    gCanvas.width = W * TILE_SIZE; gCanvas.height = H * TILE_SIZE;
                }
                const gCtx = gCanvas.getContext('2d')!;
                gCtx.clearRect(0, 0, gCanvas.width, gCanvas.height);
                
                renderLayerTree(layersRef.current.filter(l => l.parentId === node.id), gCtx);
                
                const groupMaskCanvas = layerCanvasesRef.current[node.id];
                if (groupMaskCanvas) {
                    if (activeLayerIdRef.current === node.id) {
                        gCtx.save();
                        gCtx.globalAlpha = 0.5;
                        gCtx.drawImage(groupMaskCanvas, 0, 0);
                        gCtx.restore();
                    } else {
                        gCtx.save();
                        gCtx.globalCompositeOperation = 'destination-in';
                        gCtx.drawImage(groupMaskCanvas, 0, 0);
                        gCtx.restore();
                    }
                }

                parentCtx.save();
                parentCtx.globalAlpha = node.opacity;
                parentCtx.globalCompositeOperation = node.blendMode;
                parentCtx.drawImage(gCanvas, 0, 0);
                parentCtx.restore();
            }
        }


    };
    renderLayerTree(layersRef.current.filter(l => l.parentId === null), ctx);

    ctx.strokeStyle = 'rgba(0,0,0,0.1)'; ctx.lineWidth = 1
    for (let i = 0; i <= W; i++) { ctx.beginPath(); ctx.moveTo(i*TILE_SIZE,0); ctx.lineTo(i*TILE_SIZE,H*TILE_SIZE); ctx.stroke() }
    for (let i = 0; i <= H; i++) { ctx.beginPath(); ctx.moveTo(0,i*TILE_SIZE); ctx.lineTo(W*TILE_SIZE,i*TILE_SIZE); ctx.stroke() }

    if (!wallCanvasRef.current) wallCanvasRef.current = document.createElement('canvas');
    if (wallCanvasRef.current.width !== W * TILE_SIZE || wallCanvasRef.current.height !== H * TILE_SIZE) {
        wallCanvasRef.current.width = W * TILE_SIZE;
        wallCanvasRef.current.height = H * TILE_SIZE;
    }
    const wallCtx = wallCanvasRef.current.getContext('2d')!;
    wallCtx.clearRect(0, 0, W * TILE_SIZE, H * TILE_SIZE);
    
    wallCtx.globalCompositeOperation = 'source-over';
    for (const wall of wallsRef.current.concat(activeWallRef.current ? [activeWallRef.current] : [])) {
       const isSelected = selectedWallItem?.wallId === wall.id || wall === activeWallRef.current;
       const isHovered = hoverWallId.current === wall.id;
       const nodes = wall.nodes;
      
      wallCtx.beginPath();
      if (nodes.length > 0) {
        wallCtx.moveTo(nodes[0].p.x, nodes[0].p.y);
        for (let i = 0; i < nodes.length - (wall.closed ? 0 : 1); i++) {
          const n1 = nodes[i];
          const n2 = nodes[(i + 1) % nodes.length];
          if (!n1.cpOut && !n2.cpIn) {
            wallCtx.lineTo(n2.p.x, n2.p.y);
          } else {
            const p1 = n1.cpOut || n1.p;
            const p2 = n2.cpIn || n2.p;
            wallCtx.bezierCurveTo(p1.x, p1.y, p2.x, p2.y, n2.p.x, n2.p.y);
          }
        }
        if (wall.closed) wallCtx.closePath();
      }

      if (wall === activeWallRef.current && nodes.length > 0 && currentMousePos && !wall.closed && !dragNodeRef.current) {
         const n1 = nodes[nodes.length - 1];
         if (n1.cpOut) {
           wallCtx.bezierCurveTo(n1.cpOut.x, n1.cpOut.y, currentMousePos.x, currentMousePos.y, currentMousePos.x, currentMousePos.y);
         } else {
           wallCtx.lineTo(currentMousePos.x, currentMousePos.y);
         }
      }

      wallCtx.strokeStyle = isSelected ? '#ff5555' : (isHovered ? '#ffaa00' : '#333333');
      wallCtx.lineWidth = 5;
      wallCtx.lineCap = 'round';
      wallCtx.lineJoin = 'round';
      wallCtx.stroke();
      
      if (isSelected && (toolRef.current === 'select' || toolRef.current === 'wall')) {
        wallCtx.lineWidth = 1.5;
        wallCtx.strokeStyle = '#2196F3';
        for (let i = 0; i < nodes.length; i++) {
           const n = nodes[i];
           const isSelectedNode = selectedWallItem?.type === 'node' && selectedWallItem.index === i;
           wallCtx.fillStyle = isSelectedNode ? '#ff5555' : '#fff';
           wallCtx.beginPath();
           wallCtx.arc(n.p.x, n.p.y, 4, 0, Math.PI*2);
           wallCtx.fill();
           wallCtx.stroke();
           
           if (n.cpIn) {
             wallCtx.beginPath(); wallCtx.moveTo(n.p.x, n.p.y); wallCtx.lineTo(n.cpIn.x, n.cpIn.y); wallCtx.stroke();
             wallCtx.fillStyle = '#2196F3';
             wallCtx.beginPath(); wallCtx.arc(n.cpIn.x, n.cpIn.y, 3, 0, Math.PI*2); wallCtx.fill();
           }
           if (n.cpOut) {
             wallCtx.beginPath(); wallCtx.moveTo(n.p.x, n.p.y); wallCtx.lineTo(n.cpOut.x, n.cpOut.y); wallCtx.stroke();
             wallCtx.fillStyle = '#2196F3';
             wallCtx.beginPath(); wallCtx.arc(n.cpOut.x, n.cpOut.y, 3, 0, Math.PI*2); wallCtx.fill();
           }
        }
      }
    }
    
    wallCtx.globalCompositeOperation = 'destination-out';
    for (const p of portalsRef.current) {
       wallCtx.save();
       wallCtx.beginPath();
       wallCtx.arc(p.x, p.y, p.width/2, 0, Math.PI*2);
       wallCtx.clip();
       
       wallCtx.lineWidth = 7;
       wallCtx.lineCap = 'round';
       wallCtx.lineJoin = 'round';
       
       for (const wall of wallsRef.current.concat(activeWallRef.current ? [activeWallRef.current] : [])) {
           wallCtx.beginPath();
           const nodes = wall.nodes;
           if (nodes.length > 0) {
               wallCtx.moveTo(nodes[0].p.x, nodes[0].p.y);
               for (let i = 0; i < nodes.length - (wall.closed ? 0 : 1); i++) {
                   const n1 = nodes[i];
                   const n2 = nodes[(i + 1) % nodes.length];
                   if (!n1.cpOut && !n2.cpIn) {
                       wallCtx.lineTo(n2.p.x, n2.p.y);
                   } else {
                       const p1 = n1.cpOut || n1.p;
                       const p2 = n2.cpIn || n2.p;
                       wallCtx.bezierCurveTo(p1.x, p1.y, p2.x, p2.y, n2.p.x, n2.p.y);
                   }
               }
               if (wall.closed) wallCtx.closePath();
           }
           wallCtx.stroke();
       }
       wallCtx.restore();
    }
    
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(wallCanvasRef.current, 0, 0);

    for (const p of portalsRef.current) {
       if (selectedPortalId === p.id || hoverPortalId.current === p.id || dragPortalRef.current?.id === p.id) {
           ctx.beginPath();
           ctx.arc(p.x, p.y, p.width/2, 0, Math.PI*2);
           ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
           ctx.fill();
           ctx.strokeStyle = 'rgba(255, 170, 0, 0.5)';
           ctx.lineWidth = 1;
           ctx.stroke();
       }
    }
    
    lightsRef.current.forEach(l => {
       if (l.id === selectedLightId || hoverLightId.current === l.id || dragLight.current?.id === l.id) {
           ctx.beginPath();
           ctx.arc(l.x, l.y, l.range * TILE_SIZE, 0, Math.PI * 2);
           ctx.strokeStyle = 'rgba(255, 153, 0, 0.8)';
           ctx.lineWidth = 1.5;
           ctx.setLineDash([6, 4]);
           ctx.stroke();
           ctx.setLineDash([]);
       }
    });
    
    ctx.globalCompositeOperation = 'source-over';
    for (const p of portalsRef.current) {
       ctx.save();
       const pts = getPortalPoints(p, wallsRef.current.concat(activeWallRef.current ? [activeWallRef.current] : []));
       const p1 = pts.p1, p2 = pts.p2;
       
       if (p.type === 'door') {
          ctx.strokeStyle = selectedPortalId === p.id ? '#ff5555' : (hoverPortalId.current === p.id ? '#ffaa00' : '#8b4513');
          ctx.lineWidth = p.closed ? 5 : 3;
          if (p.closed) {
             ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
          } else {
             const angle = Math.atan2(p2.y - p1.y, p2.x - p1.x);
             const a1 = angle + Math.PI / 4;
             const a2 = angle + Math.PI - Math.PI / 4;
             const doorW = p.width / 2;
             ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p1.x + Math.cos(a1)*doorW, p1.y + Math.sin(a1)*doorW); ctx.stroke();
             ctx.beginPath(); ctx.moveTo(p2.x, p2.y); ctx.lineTo(p2.x + Math.cos(a2)*doorW, p2.y + Math.sin(a2)*doorW); ctx.stroke();
          }
       } else {
          ctx.strokeStyle = selectedPortalId === p.id ? '#ff5555' : (hoverPortalId.current === p.id ? '#ffaa00' : '#4499cc');
          ctx.lineWidth = 4; ctx.setLineDash([6,4]); ctx.lineCap = 'butt';
          ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
       }
       ctx.restore();
    }

    if (currentMousePos && (toolRef.current === 'door' || toolRef.current === 'window')) {
       const snap = findNearestWallSegment(wallsRef.current, currentMousePos.x, currentMousePos.y);
       if (snap) {
          ctx.beginPath();
          ctx.arc(snap.x, snap.y, defaultPortalWidthRef.current/2, 0, Math.PI*2);
          ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
          ctx.fill();
          ctx.strokeStyle = 'rgba(255, 170, 0, 0.5)';
          ctx.lineWidth = 1;
          ctx.stroke();

          ctx.save();
          ctx.translate(snap.x, snap.y);
          ctx.rotate(snap.angle);
          ctx.globalAlpha = 0.5;
          ctx.strokeStyle = toolRef.current === 'door' ? '#8b4513' : '#4499cc';
          ctx.lineWidth = 5;
          ctx.beginPath(); ctx.moveTo(-defaultPortalWidthRef.current/2, 0); ctx.lineTo(defaultPortalWidthRef.current/2, 0); ctx.stroke();
          ctx.restore();
       }
    }
    
    if (currentMousePos && ((toolRef.current === 'paint' && !fillRef.current) || toolRef.current === 'eraser')) {
       ctx.globalAlpha = 0.5;
       ctx.beginPath();
       ctx.arc(currentMousePos.x, currentMousePos.y, paintRadiusRef.current, 0, Math.PI*2);
       if (toolRef.current === 'eraser') {
           ctx.strokeStyle = '#ff0000';
           ctx.lineWidth = 2;
           ctx.stroke();
       } else {
           ctx.fillStyle = paintColorRef.current;
           ctx.fill();
       }
       ctx.globalAlpha = 1.0;
    }

    lightsRef.current.forEach(l => drawLight(ctx, l))

    if (lightingRef.current) {
      const segs  = buildBlockingSegs(getAllWalls(), portalsRef.current, W, H)
      const lights = lightsRef.current
      const SW = W * TILE_SIZE, SH = H * TILE_SIZE
      const polys  = lights.map(l => castVisibility(l.x, l.y, segs, {w: SW, h: SH}))

      for (let i = 0; i < lights.length; i++) {
        const poly = polys[i]; if (poly.length < 3) continue
        const { x, y, range, intensity, color } = lights[i]
        const [r, g, b] = hexToRgb(color)
        ctx.save()
        ctx.beginPath(); ctx.moveTo(poly[0].x, poly[0].y)
        for (let j = 1; j < poly.length; j++) ctx.lineTo(poly[j].x, poly[j].y)
        ctx.closePath(); ctx.clip()
        const tint = ctx.createRadialGradient(x, y, 0, x, y, range * TILE_SIZE)
        tint.addColorStop(0,    `rgba(${r},${g},${b},${(0.45 * intensity).toFixed(3)})`)
        tint.addColorStop(0.45, `rgba(${r},${g},${b},${(0.34 * intensity).toFixed(3)})`)
        tint.addColorStop(0.75, `rgba(${r},${g},${b},${(0.11 * intensity).toFixed(3)})`)
        tint.addColorStop(1,    `rgba(${r},${g},${b},0)`)
        ctx.fillStyle = tint; ctx.fillRect(0, 0, SW, SH); ctx.restore()
      }

      if (!offscreenRef.current) offscreenRef.current = document.createElement('canvas')
      const off = offscreenRef.current
      if (off.width !== SW || off.height !== SH) { off.width = SW; off.height = SH }
      renderDarkness(off, lights, polys, ambientRef.current)
      ctx.drawImage(off, 0, 0)
     if (hoverPortalId.current !== null || hoverWallId.current !== null) { setCursor('pointer'); return }
     setCursor('crosshair');
    }
  }

  const syncHistoryButtons = () => {
    setCanUndo(histIdx.current > 0)
    setCanRedo(histIdx.current < history.current.length - 1)
  }

  const snapshot = () => {
    const snap = JSON.stringify({
      f: Object.keys(layerCanvasesRef.current).reduce((acc, k) => {
        if (layersRef.current.some(l => l.id === k)) {
            acc[k] = layerCanvasesRef.current[k].toDataURL('image/png');
        }
        return acc;
      }, {} as Record<string, string>),
      layers: layersRef.current,
      l: lightsRef.current, p: portalsRef.current,
      w: wallsRef.current.map(w => ({ ...w, _segsCache: undefined }))
    })
    history.current = history.current.slice(0, histIdx.current + 1)
    if (history.current.length > 0 && history.current[history.current.length - 1] === snap) return;
    history.current.push(snap)
    if (history.current.length > MAX_HISTORY) history.current.shift()
    else histIdx.current++
    syncHistoryButtons()
  }

  const applySnap = (snap: string) => {
    const s = JSON.parse(snap)
    lightsRef.current = s.l
    portalsRef.current = s.p ?? []
    wallsRef.current = s.w ?? []
    
    if (s.layers) {
        setLayers(s.layers);
        layersRef.current = s.layers;
    }

    if (s.f && typeof s.f === 'object' && !Array.isArray(s.f)) {
        Object.keys(s.f).forEach(k => {
           if (!layerCanvasesRef.current[k]) {
               layerCanvasesRef.current[k] = document.createElement('canvas');
               layerCanvasesRef.current[k].width = gridWRef.current * TILE_SIZE;
               layerCanvasesRef.current[k].height = gridHRef.current * TILE_SIZE;
           }
           const img = new Image();
           img.onload = () => {
              const ctx = layerCanvasesRef.current[k].getContext('2d')!;
              ctx.clearRect(0, 0, gridWRef.current * TILE_SIZE, gridHRef.current * TILE_SIZE);
              ctx.drawImage(img, 0, 0);
              draw();
           };
           img.src = s.f[k];
        });
    } else if (s.f && typeof s.f === 'string') {
       if (!layerCanvasesRef.current['layer-1']) {
           layerCanvasesRef.current['layer-1'] = document.createElement('canvas');
           layerCanvasesRef.current['layer-1'].width = gridWRef.current * TILE_SIZE;
           layerCanvasesRef.current['layer-1'].height = gridHRef.current * TILE_SIZE;
       }
       const img = new Image();
       img.onload = () => {
          const ctx = layerCanvasesRef.current['layer-1'].getContext('2d')!;
          ctx.clearRect(0, 0, layerCanvasesRef.current['layer-1'].width, layerCanvasesRef.current['layer-1'].height);
          ctx.drawImage(img, 0, 0);
          draw();
       };
       img.src = s.f;
    } else if (s.f && Array.isArray(s.f)) {
       if (!layerCanvasesRef.current['layer-1']) {
           layerCanvasesRef.current['layer-1'] = document.createElement('canvas');
           layerCanvasesRef.current['layer-1'].width = gridWRef.current * TILE_SIZE;
           layerCanvasesRef.current['layer-1'].height = gridHRef.current * TILE_SIZE;
       }
       const ctx = layerCanvasesRef.current['layer-1'].getContext('2d')!;
       for (let x = 0; x < s.gridW; x++) {
          for (let y = 0; y < s.gridH; y++) {
             ctx.fillStyle = FLOOR_COLORS[s.f[x]?.[y] as FloorType ?? 'empty'];
             ctx.fillRect(x*TILE_SIZE, y*TILE_SIZE, TILE_SIZE, TILE_SIZE);
          }
       }
       draw();
    }
    
    syncHistoryButtons()
  }

  const undo = () => {
    if (histIdx.current > 0) { histIdx.current--; applySnap(history.current[histIdx.current]) }
  }

  const redo = () => {
    if (histIdx.current < history.current.length - 1) { histIdx.current++; applySnap(history.current[histIdx.current]) }
  }

  const applyResize = (newW: number, newH: number) => {
    Object.keys(layerCanvasesRef.current).forEach(k => {
      const oldCanvas = layerCanvasesRef.current[k];
      const newCanvas = document.createElement('canvas');
      newCanvas.width = newW * TILE_SIZE;
      newCanvas.height = newH * TILE_SIZE;
      const ctx = newCanvas.getContext('2d')!;
      if (k === 'layer-1') {
         ctx.fillStyle = FLOOR_COLORS['empty'];
         ctx.fillRect(0, 0, newCanvas.width, newCanvas.height);
      }
      ctx.drawImage(oldCanvas, 0, 0);
      layerCanvasesRef.current[k] = newCanvas;
    });

    gridWRef.current = newW; gridHRef.current = newH
    setGridW(newW); setGridH(newH)
    setWInput(String(newW)); setHInput(String(newH))
    history.current = []; histIdx.current = -1
    snapshot()
  }

  const commitSize = () => {
    const w = Math.max(1, Math.min(100, parseInt(wInput) || DEFAULT_W))
    const h = Math.max(1, Math.min(100, parseInt(hInput) || DEFAULT_H))
    if (w !== gridWRef.current || h !== gridHRef.current) applyResize(w, h)
  }

  const saveMap = () => {
    const data = {
      version: 5, gridW: gridWRef.current, gridH: gridHRef.current,
      layers: layersRef.current,
      floor: Object.keys(layerCanvasesRef.current).reduce((acc, k) => {
        if (layersRef.current.some(l => l.id === k)) {
            acc[k] = layerCanvasesRef.current[k].toDataURL('image/png');
        }
        return acc;
      }, {} as Record<string, string>),
      lights: lightsRef.current,
      ambientColor: ambientRef.current,
      portals: portalsRef.current,
      walls: wallsRef.current.map(w => ({ ...w, _segsCache: undefined }))
    }
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }))
    a.download = 'map.r20map.json'; a.click(); URL.revokeObjectURL(a.href)
  }

  const loadMap = (file: File) => {
    const reader = new FileReader()
    reader.onload = ev => {
      try {
        const d = JSON.parse(ev.target!.result as string)
        lightsRef.current = (d.lights as Light[]).map(l => ({ ...DEFAULT_LIGHT, ...l }))
        portalsRef.current = d.portals ?? []
        wallsRef.current = d.walls ?? []
        const ac = d.ambientColor ?? '#000000'
        ambientRef.current = ac; setAmbientColor(ac)
        gridWRef.current = d.gridW; gridHRef.current = d.gridH
        setGridW(d.gridW); setGridH(d.gridH); setWInput(String(d.gridW)); setHInput(String(d.gridH))
        
        if (d.layers) {
            setLayers(d.layers);
            layersRef.current = d.layers;
        } else {
            const defaultLayer = { id: 'layer-1', name: 'Background', type: 'layer', opacity: 1, blendMode: 'source-over', visible: true, expanded: true, parentId: null } as LayerFlat;
            setLayers([defaultLayer]);
            layersRef.current = [defaultLayer];
        }

        if (d.floor && typeof d.floor === 'object' && !Array.isArray(d.floor)) {
            Object.keys(d.floor).forEach(k => {
               if (!layerCanvasesRef.current[k]) layerCanvasesRef.current[k] = document.createElement('canvas');
               layerCanvasesRef.current[k].width = d.gridW * TILE_SIZE;
               layerCanvasesRef.current[k].height = d.gridH * TILE_SIZE;
               const img = new Image();
               img.onload = () => {
                  layerCanvasesRef.current[k].getContext('2d')!.drawImage(img, 0, 0);
                  history.current = []; histIdx.current = -1; snapshot(); draw();
               };
               img.src = d.floor[k];
            });
        } else if (d.floor && typeof d.floor === 'string') {
           if (!layerCanvasesRef.current['layer-1']) layerCanvasesRef.current['layer-1'] = document.createElement('canvas');
           layerCanvasesRef.current['layer-1'].width = d.gridW * TILE_SIZE;
           layerCanvasesRef.current['layer-1'].height = d.gridH * TILE_SIZE;
           const img = new Image();
           img.onload = () => {
              layerCanvasesRef.current['layer-1'].getContext('2d')!.drawImage(img, 0, 0);
              history.current = []; histIdx.current = -1; snapshot(); draw();
           };
           img.src = d.floor;
        } else if (d.floor && Array.isArray(d.floor)) {
           if (!layerCanvasesRef.current['layer-1']) layerCanvasesRef.current['layer-1'] = document.createElement('canvas');
           layerCanvasesRef.current['layer-1'].width = d.gridW * TILE_SIZE;
           layerCanvasesRef.current['layer-1'].height = d.gridH * TILE_SIZE;
           const ctx = layerCanvasesRef.current['layer-1'].getContext('2d')!;
           for (let x = 0; x < d.gridW; x++) {
              for (let y = 0; y < d.gridH; y++) {
                 ctx.fillStyle = FLOOR_COLORS[d.floor[x]?.[y] as FloorType ?? 'empty'];
                 ctx.fillRect(x*TILE_SIZE, y*TILE_SIZE, TILE_SIZE, TILE_SIZE);
              }
           }
           history.current = []; histIdx.current = -1; snapshot(); draw();
        } else {
           history.current = []; histIdx.current = -1; snapshot(); draw();
        }
      } catch { /* invalid file */ }
    }
    reader.readAsText(file)
  }

  const doFloodFill = (startX: number, startY: number, fillColorHex: string) => {
    const activeCanvas = getActiveLayerCanvas();
    if (!activeCanvas) return;
    const W = gridWRef.current, H = gridHRef.current;
    const width = W * TILE_SIZE, height = H * TILE_SIZE;
    
    const collisionCanvas = document.createElement('canvas');
    collisionCanvas.width = width;
    collisionCanvas.height = height;
    const colCtx = collisionCanvas.getContext('2d', { willReadFrequently: true })!;
    
    colCtx.globalCompositeOperation = 'source-over';
    for (const wall of wallsRef.current) {
        colCtx.beginPath();
        const nodes = wall.nodes;
        if (nodes.length > 0) {
            colCtx.moveTo(nodes[0].p.x, nodes[0].p.y);
            for (let i = 0; i < nodes.length - (wall.closed ? 0 : 1); i++) {
                const n1 = nodes[i];
                const n2 = nodes[(i + 1) % nodes.length];
                if (!n1.cpOut && !n2.cpIn) {
                    colCtx.lineTo(n2.p.x, n2.p.y);
                } else {
                    const p1 = n1.cpOut || n1.p;
                    const p2 = n2.cpIn || n2.p;
                    colCtx.bezierCurveTo(p1.x, p1.y, p2.x, p2.y, n2.p.x, n2.p.y);
                }
            }
            if (wall.closed) colCtx.closePath();
        }
        colCtx.strokeStyle = '#000';
        colCtx.lineWidth = 2;
        colCtx.lineCap = 'round';
        colCtx.lineJoin = 'round';
        colCtx.stroke();
    }
        colCtx.globalCompositeOperation = 'destination-out';
    for (const p of portalsRef.current) {
       colCtx.beginPath();
       colCtx.arc(p.x, p.y, p.width/2, 0, Math.PI*2);
       colCtx.fill();
    }

    colCtx.globalCompositeOperation = 'source-over';
    for (const p of portalsRef.current) {
       const pts = getPortalPoints(p, wallsRef.current);
       colCtx.beginPath();
       colCtx.moveTo(pts.p1.x, pts.p1.y);
       colCtx.lineTo(pts.p2.x, pts.p2.y);
       colCtx.strokeStyle = '#000';
       colCtx.lineWidth = 2;
       colCtx.lineCap = 'round';
       colCtx.stroke();
    }
    
    const colData = new Uint32Array(colCtx.getImageData(0, 0, width, height).data.buffer);
    
    const floorCtx = activeCanvas.getContext('2d', { willReadFrequently: true })!;
    const floorImg = floorCtx.getImageData(0, 0, width, height);
    const floor32 = new Uint32Array(floorImg.data.buffer);

    const r = parseInt(fillColorHex.slice(1,3), 16);
    const g = parseInt(fillColorHex.slice(3,5), 16);
    const b = parseInt(fillColorHex.slice(5,7), 16);
    const fill32 = (255 << 24) | (b << 16) | (g << 8) | r;

    const sx = Math.floor(startX);
    const sy = Math.floor(startY);
    if (sx < 0 || sx >= width || sy < 0 || sy >= height) return;
    const startIdx = sy * width + sx;
    
    if ((colData[startIdx] >>> 24) > 128) return; 

    const targetColor = floor32[startIdx];
    if (targetColor === (fill32 >>> 0)) return;

    const stack = new Int32Array(width * height);
    let stackPtr = 0;
    stack[stackPtr++] = startIdx;

    const visited = new Uint8Array(width * height);
    visited[startIdx] = 1;

    while(stackPtr > 0) {
       const idx = stack[--stackPtr];
       const x = idx % width;
       const y = Math.floor(idx / width);
       
       floor32[idx] = fill32;
       
       if (x > 0 && !visited[idx - 1] && (colData[idx - 1] >>> 24) < 128 && colorMatch(floor32[idx - 1], targetColor)) {
          visited[idx - 1] = 1; stack[stackPtr++] = idx - 1;
       }
       if (x < width - 1 && !visited[idx + 1] && (colData[idx + 1] >>> 24) < 128 && colorMatch(floor32[idx + 1], targetColor)) {
          visited[idx + 1] = 1; stack[stackPtr++] = idx + 1;
       }
       if (y > 0 && !visited[idx - width] && (colData[idx - width] >>> 24) < 128 && colorMatch(floor32[idx - width], targetColor)) {
          visited[idx - width] = 1; stack[stackPtr++] = idx - width;
       }
       if (y < height - 1 && !visited[idx + width] && (colData[idx + width] >>> 24) < 128 && colorMatch(floor32[idx + width], targetColor)) {
          visited[idx + width] = 1; stack[stackPtr++] = idx + width;
       }
    }
    floorCtx.putImageData(floorImg, 0, 0);
  }

  const getPos = (e: MouseEvent) => {
    const canvas = canvasRef.current
    const r = canvas.getBoundingClientRect()
    const sx = canvas.width / r.width, sy = canvas.height / r.height
    return { px: (e.clientX - r.left) * sx, py: (e.clientY - r.top) * sy }
  }

  const eraseAt = (px: number, py: number) => {
    let erased = false;
    const pIdx = portalsRef.current.findIndex(p => distSq({x:px, y:py}, {x:p.x, y:p.y}) < 400);
    if (pIdx >= 0) {
        portalsRef.current.splice(pIdx, 1);
        erased = true;
    }
    
    const newWalls = wallsRef.current.filter(w => {
       const segs = refreshWallCache(w);
       for (const s of segs) {
          const l2 = (s.a.x - s.b.x)**2 + (s.a.y - s.b.y)**2;
          let t = ((px - s.a.x) * (s.b.x - s.a.x) + (py - s.a.y) * (s.b.y - s.a.y)) / (l2 || 1);
          t = Math.max(0, Math.min(1, t));
          const projX = s.a.x + t * (s.b.x - s.a.x);
          const projY = s.a.y + t * (s.b.y - s.a.y);
          if (distSq({x:px, y:py}, {x:projX, y:projY}) < 64) {
             erased = true;
             return false;
          }
       }
       return true;
    });
    if (erased) {
       wallsRef.current = newWalls;
       const sel = selectedWallItem;
       if (sel && !newWalls.find(w => w.id === sel.wallId)) setSelectedWallItem(null);
       if (selectedPortalId && !portalsRef.current.find(p => p.id === selectedPortalId)) setSelectedPortalId(null);
    }
  }

  const paintPixels = (px: number, py: number, isErase = false, continuous = false) => {
      const activeCanvas = getActiveLayerCanvas();
      if (!activeCanvas) return;
      const fCtx = activeCanvas.getContext('2d')!;
      const r = paintRadiusRef.current;
      const opacity = paintOpacityRef.current;
      const falloff = paintFalloffRef.current;
      const color = isErase ? '#000000' : paintColorRef.current;

      if (continuous && lastMousePos.current) {
         if (falloff > 0) {
             const dx = px - lastMousePos.current.x, dy = py - lastMousePos.current.y;
             const dist = Math.sqrt(dx*dx + dy*dy);
             const steps = Math.max(1, Math.floor(dist / (r * 0.25)));
             for (let i = 0; i <= steps; i++) {
                 const cx = lastMousePos.current.x + dx * (i / steps);
                 const cy = lastMousePos.current.y + dy * (i / steps);
                 drawSoftDab(fCtx, cx, cy, r, color, opacity, falloff, isErase);
             }
         } else {
             fCtx.save();
             fCtx.globalAlpha = opacity;
             fCtx.globalCompositeOperation = isErase ? 'destination-out' : 'source-over';
             fCtx.strokeStyle = color;
             fCtx.lineWidth = r * 2;
             fCtx.lineCap = 'round';
             fCtx.lineJoin = 'round';
             fCtx.beginPath();
             fCtx.moveTo(lastMousePos.current.x, lastMousePos.current.y);
             fCtx.lineTo(px, py);
             fCtx.stroke();
             fCtx.restore();
         }
      } else {
          if (falloff > 0) {
              drawSoftDab(fCtx, px, py, r, color, opacity, falloff, isErase);
          } else {
              fCtx.save();
              fCtx.globalAlpha = opacity;
              fCtx.globalCompositeOperation = isErase ? 'destination-out' : 'source-over';
              fCtx.fillStyle = color;
              fCtx.beginPath();
              fCtx.arc(px, py, r, 0, Math.PI*2);
              fCtx.fill();
              fCtx.restore();
          }
      }
      lastMousePos.current = { x: px, y: py };
  }

  const selectTool = (tool: ToolType) => {
    setCurrentTool(tool); toolRef.current = tool
    setCursor(tool === 'light' ? 'cell' : 'crosshair')
    if (tool !== 'light') { setSelectedLightId(null) }
    if (tool !== 'door' && tool !== 'window') setSelectedPortalId(null);
    if (tool !== 'select' && tool !== 'wall') setSelectedWallItem(null);
    if (tool !== 'wall') {
      if (activeWallRef.current) {
         if (activeWallRef.current.nodes.length > 1) {
             wallsRef.current.push(activeWallRef.current);
             refreshWallCache(activeWallRef.current);
         }
         activeWallRef.current = null;
         snapshot();
      }
    }
    draw();
  }



  const togglePortalAt = (px: number, py: number): boolean => {
     const p = portalsRef.current.find(p => distSq({x:px, y:py}, {x:p.x, y:p.y}) < 400);
     if (p) {
        p.closed = !p.closed;
        draw();
        return true;
     }
     return false;
  }
  
  const snapPoint = (px: number, py: number, shiftKey: boolean = false, altKey: boolean = false, lastPt?: Point) => {
     if (shiftKey && lastPt) {
        const dx = px - lastPt.x, dy = py - lastPt.y;
        const angle = Math.atan2(dy, dx);
        const snappedAngle = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4);
        const dist = Math.hypot(dx, dy);
        return { x: lastPt.x + Math.cos(snappedAngle) * dist, y: lastPt.y + Math.sin(snappedAngle) * dist };
     }

     if (altKey) {
        return { x: px, y: py };
     }

     let bestPt: Point | null = null;
     let bestDist = Infinity;
     const allWalls = activeWallRef.current ? [...wallsRef.current, activeWallRef.current] : wallsRef.current;
     
     for (const w of allWalls) {
        for (const n of w.nodes) {
           const d = distSq({x:px, y:py}, n.p);
           if (lastPt && n.p.x === lastPt.x && n.p.y === lastPt.y) continue;
           
           if (d < 225 && d < bestDist) {
              bestDist = d;
              bestPt = { x: n.p.x, y: n.p.y };
           }
        }
     }
     if (bestPt) return bestPt;

     const edgeSnap = findNearestWallSegment(allWalls, px, py);
     if (edgeSnap) {
        return { x: edgeSnap.x, y: edgeSnap.y };
     }

     const hx = Math.round(px / TILE_SIZE) * TILE_SIZE;
     const hy = Math.round(py / TILE_SIZE) * TILE_SIZE;
     return { x: hx, y: hy };
  }

  const handleMouseDown = (e: MouseEvent) => {
    if (e.button === 1) {
        e.preventDefault();
        isPanning.current = true;
        setCursor('grabbing');
        lastPanPos.current = { x: e.clientX, y: e.clientY };
        return;
    }
    if (e.button !== 0 && e.button !== 2) return
    const { px, py } = getPos(e)
    const tool = toolRef.current
    const isRightClick = e.button === 2;

    clickPosRef.current = { x: px, y: py };

    snapshot()

    if (tool === 'select') {
       if (isRightClick) {
       } else {
          const hitLight = findLight(lightsRef.current, px, py);
          if (hitLight) {
             dragLight.current = { id: hitLight.id, ox: px - hitLight.x, oy: py - hitLight.y };
             setSelectedLightId(hitLight.id);
             
             setSelectedPortalId(null);
             setSelectedWallItem(null);
             return;
          }

          const hitPortal = portalsRef.current.find(p => distSq({x:px, y:py}, {x:p.x, y:p.y}) < 400);
          if (hitPortal) {
             dragPortalRef.current = { id: hitPortal.id };
             setSelectedPortalId(hitPortal.id);
             setSelectedLightId(null);
             ;
             setSelectedWallItem(null);
             return;
          }

          let hitNode = false;
          for (const w of wallsRef.current.concat(activeWallRef.current ? [activeWallRef.current] : [])) {
             for (let i = 0; i < w.nodes.length; i++) {
                const n = w.nodes[i];
                if (distSq({x:px,y:py}, n.p) < NODE_HIT*NODE_HIT) {
                   dragNodeRef.current = { wallId: w.id, nodeIdx: i, type: 'p', symmetric: false };
                   if (tool === 'select') setSelectedWallItem({ wallId: w.id, type: 'node', index: i });
                   hitNode = true; break;
                }
                if (n.cpOut && distSq({x:px,y:py}, n.cpOut) < NODE_HIT*NODE_HIT) {
                   dragNodeRef.current = { wallId: w.id, nodeIdx: i, type: 'cpOut', symmetric: !e.altKey };
                   if (tool === 'select') setSelectedWallItem({ wallId: w.id, type: 'node', index: i });
                   hitNode = true; break;
                }
                if (n.cpIn && distSq({x:px,y:py}, n.cpIn) < NODE_HIT*NODE_HIT) {
                   dragNodeRef.current = { wallId: w.id, nodeIdx: i, type: 'cpIn', symmetric: !e.altKey };
                   if (tool === 'select') setSelectedWallItem({ wallId: w.id, type: 'node', index: i });
                   hitNode = true; break;
                }
             }
             if (hitNode) break;
          }
          if (hitNode) {
             isDrawing.current = true;
             return;
          }
          
          let hitWall = false;
          for (const w of wallsRef.current) {
             const segs = refreshWallCache(w);
             for (const s of segs) {
                const l2 = (s.a.x - s.b.x)**2 + (s.a.y - s.b.y)**2;
                let t = ((px - s.a.x) * (s.b.x - s.a.x) + (py - s.a.y) * (s.b.y - s.a.y)) / (l2 || 1);
                t = Math.max(0, Math.min(1, t));
                const projX = s.a.x + t * (s.b.x - s.a.x);
                const projY = s.a.y + t * (s.b.y - s.a.y);
                if (distSq({x:px, y:py}, {x:projX, y:projY}) < 64) {
                   setSelectedWallItem({ wallId: w.id, type: 'edge', index: s.nodeIdx });
                   dragWallRef.current = { wallId: w.id, ox: px, oy: py, initialNodes: JSON.parse(JSON.stringify(w.nodes)) };
                   hitWall = true;
                   break;
                }
             }
             if (hitWall) break;
          }
          
          if (!hitWall && !hitNode && tool === 'select') {
             setSelectedWallItem(null);
          }
       }
    }

    if (tool === 'wall') {
      if (isRightClick) {
         if (activeWallRef.current && activeWallRef.current.nodes.length > 1) {
            wallsRef.current.push(activeWallRef.current);
            refreshWallCache(activeWallRef.current);
         }
         activeWallRef.current = null;
         draw();
         snapshot();
         return;
      }

      const active = activeWallRef.current;
      const pt = snapPoint(px, py, e.shiftKey, e.altKey, active && active.nodes.length > 0 ? active.nodes[active.nodes.length-1].p : undefined);
      
      if (active) {
         if (active.nodes.length > 2 && distSq(pt, active.nodes[0].p) < NODE_HIT*NODE_HIT) {
            active.closed = true;
            active._segsCache = undefined;
            wallsRef.current.push(active);
            refreshWallCache(active);
            activeWallRef.current = null;
         } else {
            active.nodes.push({ p: pt });
            active._segsCache = undefined;
            dragNodeRef.current = { wallId: active.id, nodeIdx: active.nodes.length - 1, type: 'cpOut', symmetric: true };
         }
      } else {
         activeWallRef.current = { id: Date.now(), nodes: [{ p: pt }], closed: false };
         dragNodeRef.current = { wallId: activeWallRef.current.id, nodeIdx: 0, type: 'cpOut', symmetric: true };
      }
      isDrawing.current = true;
      draw({x:px, y:py});
      return;
    }

    if (tool === 'door' || tool === 'window') {
       const p = portalsRef.current.find(p => distSq({x:px, y:py}, {x:p.x, y:p.y}) < 400);
       if (p) {
          dragPortalRef.current = { id: p.id };
          setSelectedPortalId(p.id);
          draw();
          return;
       }
       const snap = findNearestWallSegment(wallsRef.current, px, py);
       if (snap) {
          const np: VectorPortal = {
             id: Date.now(), x: snap.x, y: snap.y, angle: snap.angle, width: defaultPortalWidthRef.current,
             type: tool, closed: tool === 'door'
          };
          portalsRef.current.push(np);
          setSelectedPortalId(np.id);
          dragPortalRef.current = { id: np.id };
          clickPosRef.current = null;
          draw();
       }
       return;
    }

    if (tool === 'light') {
      const hit = findLight(lightsRef.current, px, py)
      if (hit) {
        dragLight.current = { id: hit.id, ox: px-hit.x, oy: py-hit.y }; setCursor('grabbing')
        setSelectedLightId(hit.id)
        
      } else {
        const nl: Light = { id: Date.now(), x: px, y: py, ...DEFAULT_LIGHT }
        lightsRef.current = [...lightsRef.current, nl]
        setSelectedLightId(nl.id)
        draw()
      }
    } else if (tool === 'eraser') {
      isDrawing.current = true
      const hit = findLight(lightsRef.current, px, py)
      if (hit) {
        lightsRef.current = lightsRef.current.filter(l => l.id !== hit.id)
        if (hit.id === selectedLightId) { setSelectedLightId(null) }
      } else {
        eraseAt(px, py)
        paintPixels(px, py, true, false);
      }
      draw()
    } else if (tool === 'paint') {
      isDrawing.current = true
      if (fillRef.current) {
         doFloodFill(px, py, paintColorRef.current)
      } else {
         paintPixels(px, py, false, false);
      }
      draw()
    }
  }

  const handleMouseMove = (e: MouseEvent) => {
    if (isPanning.current && canvasWrapRef.current) {
        const dx = e.clientX - lastPanPos.current.x;
        const dy = e.clientY - lastPanPos.current.y;
        canvasWrapRef.current.scrollLeft -= dx;
        canvasWrapRef.current.scrollTop -= dy;
        lastPanPos.current = { x: e.clientX, y: e.clientY };
        return;
    }
    const { px, py } = getPos(e)
    const tool = toolRef.current

    if (dragLight.current) {
      const { id, ox, oy } = dragLight.current
      lightsRef.current = lightsRef.current.map(l => l.id === id ? { ...l, x: px-ox, y: py-oy } : l)
      draw(); return
    }

    if (dragPortalRef.current) {
       const p = portalsRef.current.find(p => p.id === dragPortalRef.current!.id);
       if (p) {
          const snap = findNearestWallSegment(wallsRef.current, px, py);
          if (snap) {
             p.x = snap.x;
             p.y = snap.y;
             p.angle = snap.angle;
          } else {
             p.x = px;
             p.y = py;
          }
          draw();
       }
       return;
    }
    
    if (dragWallRef.current) {
       const { wallId, ox, oy, initialNodes } = dragWallRef.current;
       const dx = px - ox;
       const dy = py - oy;
       let sdx = dx, sdy = dy;
       if (e.shiftKey) {
          sdx = Math.round(dx / TILE_SIZE) * TILE_SIZE;
          sdy = Math.round(dy / TILE_SIZE) * TILE_SIZE;
       }
       const w = wallsRef.current.find(w => w.id === wallId);
       if (w) {
          w.nodes = initialNodes.map(n => ({
             p: { x: n.p.x + sdx, y: n.p.y + sdy },
             cpIn: n.cpIn ? { x: n.cpIn.x + sdx, y: n.cpIn.y + sdy } : undefined,
             cpOut: n.cpOut ? { x: n.cpOut.x + sdx, y: n.cpOut.y + sdy } : undefined
          }));
          w._segsCache = undefined;
          draw();
       }
       return;
    }

    if (dragNodeRef.current) {
       const { wallId, nodeIdx, type, symmetric } = dragNodeRef.current;
       const w = wallsRef.current.find(w => w.id === wallId) || activeWallRef.current;
       if (w) {
          const n = w.nodes[nodeIdx];
          const lastPt = nodeIdx > 0 ? w.nodes[nodeIdx-1].p : undefined;
          
          if (type === 'p') {
             const pt = snapPoint(px, py, e.shiftKey, e.altKey, lastPt);
             const dx = pt.x - n.p.x, dy = pt.y - n.p.y;
             n.p = pt;
             if (n.cpIn) n.cpIn = { x: n.cpIn.x + dx, y: n.cpIn.y + dy };
             if (n.cpOut) n.cpOut = { x: n.cpOut.x + dx, y: n.cpOut.y + dy };
          } else {
             const pt = e.shiftKey ? snapPoint(px, py, true, false, n.p) : { x: px, y: py };
             if (type === 'cpOut') {
                if (distSq(pt, n.p) > 16) {
                   n.cpOut = pt;
                   if (symmetric) n.cpIn = { x: n.p.x - (pt.x - n.p.x), y: n.p.y - (pt.y - n.p.y) };
                } else {
                   n.cpOut = undefined;
                   if (symmetric) n.cpIn = undefined;
                }
             } else if (type === 'cpIn') {
                if (distSq(pt, n.p) > 16) {
                   n.cpIn = pt;
                   if (symmetric) n.cpOut = { x: n.p.x - (pt.x - n.p.x), y: n.p.y - (pt.y - n.p.y) };
                } else {
                   n.cpIn = undefined;
                   if (symmetric) n.cpOut = undefined;
                }
             }
          }
          w._segsCache = undefined;
          draw(activeWallRef.current ? {x:px, y:py} : undefined);
       }
       return;
    }

    if (tool === 'light') { setCursor(findLight(lightsRef.current, px, py) ? 'grab' : 'cell'); return }

    let renderPx = px;
    let renderPy = py;
    
    if (tool === 'wall' && isDrawing.current && activeWallRef.current && !dragNodeRef.current) {
        const lastPt = activeWallRef.current.nodes[activeWallRef.current.nodes.length-1].p;
        const pt = snapPoint(px, py, e.shiftKey, e.altKey, lastPt);
        renderPx = pt.x;
        renderPy = pt.y;
    }

    const hl = findLight(lightsRef.current, px, py);
    hoverLightId.current = hl ? hl.id : null;

    const p = portalsRef.current.find(p => distSq({x:px, y:py}, {x:p.x, y:p.y}) < 400);
    hoverPortalId.current = p ? p.id : null;
    
    let hitW = null;
    for (const w of wallsRef.current) {
       const segs = refreshWallCache(w);
       for (const s of segs) {
          const l2 = (s.a.x - s.b.x)**2 + (s.a.y - s.b.y)**2;
          let t = ((px - s.a.x) * (s.b.x - s.a.x) + (py - s.a.y) * (s.b.y - s.a.y)) / (l2 || 1);
          t = Math.max(0, Math.min(1, t));
          const projX = s.a.x + t * (s.b.x - s.a.x);
          const projY = s.a.y + t * (s.b.y - s.a.y);
          if (distSq({x:px, y:py}, {x:projX, y:projY}) < 64) {
             hitW = w.id; break;
          }
       }
       if (hitW) break;
    }
    hoverWallId.current = hitW;

    if (isDrawing.current) {
      if (tool === 'eraser') {
          eraseAt(px, py)
          paintPixels(px, py, true, true);
      }
      else if (tool === 'paint' && !fillRef.current) {
          paintPixels(px, py, false, true);
      }
    }
    draw({x:renderPx, y:renderPy})
  }

  const handleMouseUp = (e: MouseEvent) => {
    isPanning.current = false;
    const { px, py } = getPos(e);
    
    if (clickPosRef.current) {
       const dist = Math.hypot(px - clickPosRef.current.x, py - clickPosRef.current.y);
       if (dist < 5) {
          const tool = toolRef.current;
          if (tool !== 'light' && tool !== 'eraser' && tool !== 'paint') {
             if (togglePortalAt(px, py)) snapshot();
          }
       }
    }
    
    if (
        (isDrawing.current && (toolRef.current === 'paint' || toolRef.current === 'eraser')) ||
        dragLight.current ||
        dragNodeRef.current ||
        dragWallRef.current ||
        dragPortalRef.current
    ) {
        snapshot();
    }
    isDrawing.current = false; dragLight.current = null; dragNodeRef.current = null; dragWallRef.current = null; dragPortalRef.current = null;
    setCursor(toolRef.current === 'light' ? 'cell' : 'crosshair')
    syncHistoryButtons()
  }

  const handleMouseLeave = () => { 
    isPanning.current = false;
    if (
        (isDrawing.current && (toolRef.current === 'paint' || toolRef.current === 'eraser')) ||
        dragLight.current ||
        dragNodeRef.current ||
        dragWallRef.current ||
        dragPortalRef.current
    ) {
        snapshot();
    }
    isDrawing.current = false; dragLight.current = null; dragNodeRef.current = null; dragWallRef.current = null; dragPortalRef.current = null; draw() 
    setCursor(toolRef.current === 'light' ? 'cell' : 'crosshair')
  }

  const handleContextMenu = (e: MouseEvent) => {
    e.preventDefault()
    const { px, py } = getPos(e)
    
    if (toolRef.current === 'wall') {
       if (activeWallRef.current && activeWallRef.current.nodes.length > 1) {
          wallsRef.current.push(activeWallRef.current);
          refreshWallCache(activeWallRef.current);
       }
       activeWallRef.current = null;
       draw();
       snapshot();
       return;
    }
    
    snapshot()
    const hit = findLight(lightsRef.current, px, py)
    if (hit) {
      lightsRef.current = lightsRef.current.filter(l => l.id !== hit.id)
      if (hit.id === selectedLightId) { setSelectedLightId(null) }
    } else {
      eraseAt(px, py)
    }
    draw(); syncHistoryButtons()
  }

  const handleDoubleClick = (e: MouseEvent) => {
    const { px, py } = getPos(e)
    const tool = toolRef.current
    if (tool === 'select' || tool === 'wall') {
      for (const w of wallsRef.current.concat(activeWallRef.current ? [activeWallRef.current] : [])) {
        for (let i = 0; i < w.nodes.length; i++) {
           const n = w.nodes[i];
           if (n.cpOut && distSq({x:px,y:py}, n.cpOut) < NODE_HIT*NODE_HIT) {
              n.cpOut = undefined;
              w._segsCache = undefined;
              draw();
              snapshot();
              return;
           }
           if (n.cpIn && distSq({x:px,y:py}, n.cpIn) < NODE_HIT*NODE_HIT) {
              n.cpIn = undefined;
              w._segsCache = undefined;
              draw();
              snapshot();
              return;
           }
           if (distSq({x:px,y:py}, n.p) < NODE_HIT*NODE_HIT) {
              if (!n.cpIn && !n.cpOut) {
                 const prev = i > 0 ? w.nodes[i-1] : (w.closed ? w.nodes[w.nodes.length-1] : null);
                 const next = i < w.nodes.length - 1 ? w.nodes[i+1] : (w.closed ? w.nodes[0] : null);
                 if (prev && next) {
                    const dx = next.p.x - prev.p.x;
                    const dy = next.p.y - prev.p.y;
                    const len = Math.hypot(dx, dy);
                    if (len > 0) {
                       const d = 30;
                       n.cpOut = { x: n.p.x + (dx/len)*d, y: n.p.y + (dy/len)*d };
                       n.cpIn = { x: n.p.x - (dx/len)*d, y: n.p.y - (dy/len)*d };
                    }
                 } else {
                    n.cpOut = { x: n.p.x + 30, y: n.p.y };
                    n.cpIn = { x: n.p.x - 30, y: n.p.y };
                 }
              } else {
                 if (n.cpIn && n.cpOut) {
                    const dxIn = n.p.x - n.cpIn.x, dyIn = n.p.y - n.cpIn.y;
                    const dxOut = n.cpOut.x - n.p.x, dyOut = n.cpOut.y - n.p.y;
                    const diff = Math.hypot(dxIn - dxOut, dyIn - dyOut);
                    if (diff > 1) {
                       n.cpIn = { x: n.p.x - dxOut, y: n.p.y - dyOut };
                    } else {
                       n.cpIn = undefined;
                       n.cpOut = undefined;
                    }
                 } else {
                    n.cpIn = undefined;
                    n.cpOut = undefined;
                 }
              }
              w._segsCache = undefined;
              draw();
              snapshot();
              return;
           }
        }
      }
      
      for (let wIdx = 0; wIdx < wallsRef.current.length; wIdx++) {
         const w = wallsRef.current[wIdx];
         const segs = refreshWallCache(w);
         for (const s of segs) {
            const l2 = (s.a.x - s.b.x)**2 + (s.a.y - s.b.y)**2;
            let t = ((px - s.a.x) * (s.b.x - s.a.x) + (py - s.a.y) * (s.b.y - s.a.y)) / (l2 || 1);
            t = Math.max(0, Math.min(1, t));
            const projX = s.a.x + t * (s.b.x - s.a.x);
            const projY = s.a.y + t * (s.b.y - s.a.y);
            if (distSq({x:px, y:py}, {x:projX, y:projY}) < 64) {
                const idx = s.nodeIdx;
                if (idx !== undefined) {
                    if (w.closed) {
                       w.closed = false;
                       w.nodes = [...w.nodes.slice(idx + 1), ...w.nodes.slice(0, idx + 1)];
                    } else {
                       const w1Nodes = w.nodes.slice(0, idx + 1);
                       const w2Nodes = w.nodes.slice(idx + 1);
                       if (w1Nodes.length >= 2) {
                          w.nodes = w1Nodes;
                          w._segsCache = undefined;
                       } else {
                          wallsRef.current.splice(wIdx, 1);
                       }
                       if (w2Nodes.length >= 2) {
                          wallsRef.current.push({ id: Date.now(), nodes: w2Nodes, closed: false });
                       }
                    }
                    if (selectedWallItem && selectedWallItem.wallId === w.id) setSelectedWallItem(null);
                    draw();
                    snapshot();
                    return;
                }
            }
         }
      }
    }
  }

  const handleWheel = (e: WheelEvent) => {
    const { px, py } = getPos(e)
    const hitLight = findLight(lightsRef.current, px, py)
    if (hitLight) {
      e.preventDefault();
      const delta = e.deltaY > 0 ? -1 : 1;
      hitLight.range = Math.max(1, Math.min(50, hitLight.range + delta));
      if (selectedLightId === hitLight.id) {
         
      }
      draw();
      return;
    }

    const hitPortal = portalsRef.current.find(p => distSq({x:px, y:py}, {x:p.x, y:p.y}) < 400);
    if (hitPortal) {
      e.preventDefault();
      const delta = e.deltaY > 0 ? -5 : 5;
      hitPortal.width = Math.max(10, Math.min(200, hitPortal.width + delta));
      if (selectedPortalId === hitPortal.id) {
         forceUpdate({});
      }
      draw();
      return;
    }

    if (toolRef.current === 'door' || toolRef.current === 'window') {
       e.preventDefault();
       const delta = e.deltaY > 0 ? -5 : 5;
       defaultPortalWidthRef.current = Math.max(10, Math.min(200, defaultPortalWidthRef.current + delta));
       draw({x: px, y: py});
    }
  }

  {
    const onKey = (e: KeyboardEvent) => {
      // Keys typed into a field (a layer's name, the map's size) are that field's.
      // Sliders and the other controls don't take these keys, so the map still does.
      const target = e.target
      if (target instanceof HTMLSelectElement || (target instanceof HTMLInputElement && (target.type === 'text' || target.type === 'number'))) return
      const mod = e.ctrlKey || e.metaKey
      if (mod && !e.shiftKey && e.key === 'z') { e.preventDefault(); undo() }
      if (mod && (e.key === 'y' || (e.shiftKey && e.key === 'Z'))) { e.preventDefault(); redo() }
      if (e.key === 'Escape' && toolRef.current === 'wall' && activeWallRef.current) {
         if (activeWallRef.current.nodes.length > 1) {
            wallsRef.current.push(activeWallRef.current);
            refreshWallCache(activeWallRef.current);
         }
         activeWallRef.current = null;
         draw();
         snapshot();
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
         if (selectedWallItem) {
            const wallId = selectedWallItem.wallId;
            const wIdx = wallsRef.current.findIndex(w => w.id === wallId);
            if (wIdx >= 0) {
               const w = wallsRef.current[wIdx];
               if (selectedWallItem.type === 'node' && selectedWallItem.index !== undefined) {
                  w.nodes.splice(selectedWallItem.index, 1);
                  w._segsCache = undefined;
                  if (w.nodes.length < 2) wallsRef.current.splice(wIdx, 1);
               } else if (selectedWallItem.type === 'edge' && selectedWallItem.index !== undefined) {
                  const idx = selectedWallItem.index;
                  if (w.closed) {
                     w.closed = false;
                     w.nodes = [...w.nodes.slice(idx + 1), ...w.nodes.slice(0, idx + 1)];
                  } else {
                     const w1Nodes = w.nodes.slice(0, idx + 1);
                     const w2Nodes = w.nodes.slice(idx + 1);
                     if (w1Nodes.length >= 2) {
                        w.nodes = w1Nodes;
                        w._segsCache = undefined;
                     } else {
                        wallsRef.current.splice(wIdx, 1);
                     }
                     if (w2Nodes.length >= 2) {
                        wallsRef.current.push({ id: Date.now(), nodes: w2Nodes, closed: false });
                     }
                  }
               } else {
                  wallsRef.current.splice(wIdx, 1);
               }
            }
            setSelectedWallItem(null);
            draw();
         }
         if (selectedPortalId) {
            portalsRef.current = portalsRef.current.filter(p => p.id !== selectedPortalId);
            setSelectedPortalId(null);
            draw();
         }
      }
    }
    window.addEventListener('keydown', onKey)
  }

  {
    const stop = () => { isDrawing.current = false; dragLight.current = null; dragNodeRef.current = null; dragWallRef.current = null; }
    window.addEventListener('pointerup', stop)
  }

  const exportUVTT = () => {
    const canvas = canvasRef.current; if (!canvas) return
    const W = gridWRef.current, H = gridHRef.current
    const [ar, ag, ab2] = hexToRgb(ambientRef.current)
    const uvtt: UVTT = {
      format: 0.2,
      resolution: { map_origin:{x:0,y:0}, map_size:{x:W,y:H}, pixels_per_grid: TILE_SIZE },
      line_of_sight: [], portals: [], lights: [],
      environment: { baked_lighting: false, ambient_light: `rgb(${ar},${ag},${ab2})` },
      image: canvas.toDataURL('image/png').split(',')[1],
    }

    for (const w of getAllWalls()) {
       const segs = computeWallSegs(w);
       for (const s of segs) {
          uvtt.line_of_sight.push([{x:s.a.x/TILE_SIZE, y:s.a.y/TILE_SIZE}, {x:s.b.x/TILE_SIZE, y:s.b.y/TILE_SIZE}]);
       }
    }

    for (const p of portalsRef.current) {
       const bx1 = p.x - Math.cos(p.angle)*(p.width/2);
       const by1 = p.y - Math.sin(p.angle)*(p.width/2);
       const bx2 = p.x + Math.cos(p.angle)*(p.width/2);
       const by2 = p.y + Math.sin(p.angle)*(p.width/2);
       uvtt.portals.push({
          position: {x: p.x/TILE_SIZE, y: p.y/TILE_SIZE},
          bounds: [{x: bx1/TILE_SIZE, y: by1/TILE_SIZE}, {x: bx2/TILE_SIZE, y: by2/TILE_SIZE}],
          closed: p.closed
       });
    }

    for (const l of lightsRef.current)
      uvtt.lights.push({ position:{x:l.x/TILE_SIZE,y:l.y/TILE_SIZE}, range:l.range, intensity:l.intensity, color:l.color.replace('#',''), shadows: l.shadows !== false })

    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([JSON.stringify(uvtt,null,2)],{type:'application/json'}))
    a.download = 'map.dd2vtt'; a.click(); URL.revokeObjectURL(a.href)
  }

  // The controls. Their markup is the page's; here they are given what
  // they do, and `render` shows in them what is chosen now.

  const canvas = canvasRef.current
  const undoButton = element<HTMLButtonElement>('me-undo')
  const redoButton = element<HTMLButtonElement>('me-redo')
  const widthInput = element<HTMLInputElement>('me-width')
  const heightInput = element<HTMLInputElement>('me-height')
  const lightingButton = element<HTMLButtonElement>('me-lighting')
  const ambientItem = element<HTMLElement>('me-ambient-item')
  const ambientInput = element<HTMLInputElement>('me-ambient')
  const toolButtons = [...document.querySelectorAll<HTMLButtonElement>('#map-editor [data-tool]')]
  const paintButton = element<HTMLButtonElement>('me-paint')
  const paintMenu = element<HTMLElement>('me-paint-menu')
  const paintColorInput = element<HTMLInputElement>('me-paint-color')
  const presetsButton = element<HTMLButtonElement>('me-presets-toggle')
  const presets = element<HTMLElement>('me-presets')
  const presetButtons = [...presets.querySelectorAll<HTMLButtonElement>('[data-floor]')]
  const radiusInput = element<HTMLInputElement>('me-radius')
  const opacityInput = element<HTMLInputElement>('me-opacity')
  const falloffInput = element<HTMLInputElement>('me-falloff')
  const fillButton = element<HTMLButtonElement>('me-fill')
  const lightProps = element<HTMLElement>('me-light-props')
  const lightRange = element<HTMLInputElement>('me-light-range')
  const lightIntensity = element<HTMLInputElement>('me-light-intensity')
  const lightColor = element<HTMLInputElement>('me-light-color')
  const lightShadows = element<HTMLInputElement>('me-light-shadows')
  const portalProps = element<HTMLElement>('me-portal-props')
  const portalWidth = element<HTMLInputElement>('me-portal-width')
  const text = (id: string, value: string) => { const node = element<HTMLElement>(id); if (node.textContent !== value) node.textContent = value }
  const value = (input: HTMLInputElement, v: string | number) => { if (input.value !== String(v)) input.value = String(v) }

  const renderLayers = AttachLayersPanel(element<HTMLElement>('me-layers'), () => ({
    layers,
    setLayers: (ls) => { setLayers(ls); setTimeout(() => draw(), 0); },
    activeLayerId,
    setActiveLayerId,
  }))

  const render = () => {
    if (canvas.width !== gridW * TILE_SIZE) canvas.width = gridW * TILE_SIZE
    if (canvas.height !== gridH * TILE_SIZE) canvas.height = gridH * TILE_SIZE
    canvas.style.cursor = cursor
    undoButton.disabled = !canUndo
    redoButton.disabled = !canRedo
    value(widthInput, wInput)
    value(heightInput, hInput)

    lightingButton.classList.toggle('active', lightingMode)
    lightingButton.textContent = lightingMode ? 'Lighting: ON' : 'Lighting: OFF'
    ambientItem.hidden = !lightingMode
    value(ambientInput, ambientColor)

    for (const button of toolButtons) button.classList.toggle('active', currentTool === button.dataset.tool)
    paintButton.classList.toggle('active', currentTool === 'paint')
    paintButton.style.setProperty('--swatch', paintColor)
    paintButton.textContent = `Paint (${FLOOR_TOOLS.find(t => FLOOR_COLORS[t.type] === paintColor)?.label || 'Custom'})`
    paintMenu.hidden = !showPaintMenu
    value(paintColorInput, paintColor)
    presetsButton.textContent = showPresets ? '▼ Presets' : '▶ Presets'
    presets.hidden = !showPresets
    for (const button of presetButtons) button.classList.toggle('active', paintColor === FLOOR_COLORS[button.dataset.floor as FloorType])
    value(radiusInput, paintRadius)
    text('me-radius-label', `Radius: ${paintRadius}`)
    value(opacityInput, paintOpacity)
    text('me-opacity-label', `Opacity: ${Math.round(paintOpacity * 100)}%`)
    value(falloffInput, paintFalloff)
    text('me-falloff-label', `Falloff: ${Math.round(paintFalloff * 100)}%`)
    fillButton.classList.toggle('active', fillMode)

    const light = lightsRef.current.find(l => l.id === selectedLightId)
    lightProps.hidden = selectedLightId === null
    value(lightRange, light?.range ?? 5)
    text('me-light-range-value', String(light?.range ?? 5))
    value(lightIntensity, light?.intensity ?? 1.0)
    text('me-light-intensity-value', light?.intensity?.toFixed(1) ?? '1.0')
    value(lightColor, light?.color ?? '#ffffff')
    lightShadows.checked = light?.shadows !== false

    const portal = portalsRef.current.find(p => p.id === selectedPortalId)
    portalProps.hidden = selectedPortalId === null
    text('me-portal-label', portal?.type === 'door' ? 'Door' : 'Window')
    value(portalWidth, portal?.width ?? DEFAULT_PORTAL_WIDTH)
    text('me-portal-width-value', `${portal?.width ?? DEFAULT_PORTAL_WIDTH}px`)

    renderLayers()
  }

  undoButton.onclick = undo
  redoButton.onclick = redo
  widthInput.oninput = () => { wInput = widthInput.value }
  heightInput.oninput = () => { hInput = heightInput.value }
  for (const input of [widthInput, heightInput]) {
    input.onblur = commitSize
    input.onkeydown = (e) => { if (e.key === 'Enter') commitSize() }
  }
  element('me-save').onclick = saveMap
  element('me-load').onclick = () => loadInput.click()
  loadInput.onchange = () => { if (loadInput.files?.[0]) loadMap(loadInput.files[0]); loadInput.value = '' }
  lightingButton.onclick = () => { lightingRef.current = !lightingRef.current; setLightingMode(!lightingMode); draw() }
  ambientInput.oninput = () => { ambientRef.current = ambientInput.value; setAmbientColor(ambientInput.value); draw() }

  for (const button of toolButtons) button.onclick = () => selectTool(button.dataset.tool as ToolType)
  paintButton.onclick = () => { selectTool('paint'); setShowPaintMenu(!showPaintMenu); }
  paintColorInput.oninput = () => {
    setPaintColor(paintColorInput.value);
    paintColorRef.current = paintColorInput.value;
    selectTool('paint');
  }
  presetsButton.onclick = () => setShowPresets(!showPresets)
  for (const button of presetButtons) button.onclick = () => {
    const type = button.dataset.floor as FloorType
    setPaintColor(FLOOR_COLORS[type]);
    paintColorRef.current = FLOOR_COLORS[type];
    selectTool('paint');
  }
  radiusInput.oninput = () => { setPaintRadius(Number(radiusInput.value)); paintRadiusRef.current = Number(radiusInput.value); }
  opacityInput.oninput = () => { setPaintOpacity(Number(opacityInput.value)); paintOpacityRef.current = Number(opacityInput.value); }
  falloffInput.oninput = () => { setPaintFalloff(Number(falloffInput.value)); paintFalloffRef.current = Number(falloffInput.value); }
  fillButton.onclick = () => { setFillMode(!fillMode); fillRef.current = !fillRef.current; selectTool('paint') }
  element('me-export').onclick = exportUVTT

  const selectedLight = () => lightsRef.current.find(l => l.id === selectedLightId)
  lightRange.oninput = () => { const l = selectedLight(); if (l) { l.range = Number(lightRange.value); forceUpdate({}); draw(); } }
  lightIntensity.oninput = () => { const l = selectedLight(); if (l) { l.intensity = Number(lightIntensity.value); forceUpdate({}); draw(); } }
  lightColor.oninput = () => { const l = selectedLight(); if (l) { l.color = lightColor.value; forceUpdate({}); draw(); } }
  lightShadows.onchange = () => { const l = selectedLight(); if (l) { l.shadows = lightShadows.checked; forceUpdate({}); draw(); } }
  portalWidth.oninput = () => { const p = portalsRef.current.find(p => p.id === selectedPortalId); if (p) { p.width = Number(portalWidth.value); forceUpdate({}); draw(); } }

  // Pointer events, so that a finger or a pen draws as the mouse does.
  canvas.addEventListener('pointerdown', handleMouseDown)
  // The middle button pans the map; without this the browser starts its own scrolling.
  canvas.addEventListener('mousedown', (e) => { if (e.button === 1) e.preventDefault() })
  canvas.addEventListener('pointermove', handleMouseMove)
  canvas.addEventListener('pointerup', handleMouseUp)
  canvas.addEventListener('pointerleave', handleMouseLeave)
  canvas.addEventListener('contextmenu', handleContextMenu)
  canvas.addEventListener('dblclick', handleDoubleClick)
  canvas.addEventListener('wheel', handleWheel, { passive: false })

  render()
  draw()
  syncHistoryButtons()
  snapshot()
}
