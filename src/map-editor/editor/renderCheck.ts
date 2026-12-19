// Diagnostic: draws known shapes with each canvas technique the editor uses,
// reads the pixels back and reports which ones came out wrong in this browser.
// Run from the DevTools console: r20RenderCheck()

type Check = { name: string; draw(ctx: CanvasRenderingContext2D): void; inside: [number, number][]; outside: [number, number][] }

const S = 256
const ring = (cx: number, cy: number, r: number, n = 12): [number, number][] =>
  Array.from({ length: n }, (_, i) => [cx + Math.cos((i / n) * Math.PI * 2) * r, cy + Math.sin((i / n) * Math.PI * 2) * r])

// Star-shaped polygon with long thin spikes, like a light's visibility area.
const spiky = (cx: number, cy: number): [number, number][] => {
  const pts: [number, number][] = []
  for (let i = 0; i < 90; i++) {
    const a = (i / 90) * Math.PI * 2
    const r = i % 15 === 0 ? 120 : 70
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r])
  }
  return pts
}

function imageCanvas(fill: (c: CanvasRenderingContext2D) => void, viaPutImageData: boolean) {
  const c = document.createElement('canvas'); c.width = S; c.height = S
  const x = c.getContext('2d')!
  if (viaPutImageData) {
    const img = new ImageData(S, S)
    for (let y = 60; y < 196; y++) for (let xx = 60; xx < 196; xx++) { const o = (y * S + xx) * 4; img.data[o] = 255; img.data[o + 3] = 255 }
    x.putImageData(img, 0, 0)
  } else fill(x)
  return c
}

const CHECKS: Check[] = [
  { name: 'arc fill (token)', draw: c => { c.fillStyle = '#f00'; c.beginPath(); c.arc(128, 128, 60, 0, Math.PI * 2); c.fill() },
    inside: [[128, 128], ...ring(128, 128, 50)], outside: ring(128, 128, 72) },
  { name: 'arc stroke ring', draw: c => { c.strokeStyle = '#f00'; c.lineWidth = 8; c.beginPath(); c.arc(128, 128, 60, 0, Math.PI * 2); c.stroke() },
    inside: ring(128, 128, 60), outside: [[128, 128], ...ring(128, 128, 72)] },
  { name: 'native roundRect', draw: c => { c.fillStyle = '#f00'; c.beginPath(); c.roundRect(40, 60, 176, 136, 8); c.fill() },
    inside: [[128, 128], [50, 70], [206, 70], [50, 186], [206, 186], [128, 65], [45, 128]], outside: [[20, 20], [236, 236], [128, 50]] },
  { name: 'spiky polygon fill (light area)', draw: c => { c.fillStyle = '#f00'; c.beginPath(); spiky(128, 128).forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.closePath(); c.fill() },
    inside: [[128, 128], ...ring(128, 128, 60, 24)], outside: ring(128, 128, 90, 24).filter((_, i) => i % 2) },
  { name: 'spiky polygon as clip', draw: c => { c.save(); c.beginPath(); spiky(128, 128).forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.closePath(); c.clip(); c.fillStyle = '#f00'; c.fillRect(0, 0, S, S); c.restore() },
    inside: [[128, 128], ...ring(128, 128, 60, 24)], outside: ring(128, 128, 90, 24).filter((_, i) => i % 2) },
  { name: 'radial gradient fill', draw: c => { const g = c.createRadialGradient(128, 128, 0, 128, 128, 100); g.addColorStop(0, 'rgba(255,0,0,1)'); g.addColorStop(1, 'rgba(255,0,0,1)'); c.fillStyle = g; c.fillRect(28, 28, 200, 200) },
    inside: [[128, 128], [40, 40], [216, 216]], outside: [[10, 10], [246, 246]] },
  { name: 'destination-out cut', draw: c => { c.fillStyle = '#f00'; c.fillRect(0, 0, S, S); c.globalCompositeOperation = 'destination-out'; c.beginPath(); c.arc(128, 128, 50, 0, Math.PI * 2); c.fill(); c.globalCompositeOperation = 'source-over' },
    inside: [[10, 10], [246, 246], [128, 20]], outside: [[128, 128], ...ring(128, 128, 40)] },
  { name: 'drawImage of drawn canvas', draw: c => { c.drawImage(imageCanvas(x => { x.fillStyle = '#f00'; x.fillRect(60, 60, 136, 136) }, false), 0, 0) },
    inside: [[128, 128], [70, 70]], outside: [[20, 20], [236, 236]] },
  { name: 'drawImage of putImageData canvas', draw: c => { c.drawImage(imageCanvas(() => {}, true), 0, 0) },
    inside: [[128, 128], [70, 70]], outside: [[20, 20], [236, 236]] },
  { name: 'drawImage scaled (high quality)', draw: c => { c.imageSmoothingQuality = 'high'; const big = imageCanvas(() => {}, true); c.drawImage(big, 0, 0, S / 2, S / 2) },
    inside: [[64, 64], [40, 40]], outside: [[10, 10], [120, 120], [200, 200]] },
  { name: 'drawImage with shadow', draw: c => { c.shadowColor = 'rgba(0,0,0,0.5)'; c.shadowBlur = 12; c.drawImage(imageCanvas(x => { x.fillStyle = '#f00'; x.fillRect(60, 60, 136, 136) }, false), 0, 0); c.shadowColor = 'rgba(0,0,0,0)' },
    inside: [[128, 128], [70, 70]], outside: [[5, 5], [250, 250]] },
  { name: 'huge coordinates', draw: c => { c.fillStyle = '#f00'; c.beginPath(); c.moveTo(128, 128); c.lineTo(60000, -20000); c.lineTo(60000, 20000); c.closePath(); c.fill() },
    inside: [[200, 128], [250, 128], [250, 145]], outside: [[200, 60], [128, 220], [100, 128]] },
]

export function runRenderCheck() {
  const rows = CHECKS.map(chk => {
    const c = document.createElement('canvas'); c.width = S; c.height = S
    const ctx = c.getContext('2d')!
    chk.draw(ctx)
    const d = ctx.getImageData(0, 0, S, S).data
    const px = ([x, y]: [number, number]) => d[(Math.round(y) * S + Math.round(x)) * 4 + 3]
    const missing = chk.inside.filter(p => px(p) < 128).map(p => p.map(Math.round).join(','))
    const extra = chk.outside.filter(p => px(p) >= 128).map(p => p.map(Math.round).join(','))
    return { check: chk.name, ok: !missing.length && !extra.length, 'should be drawn but empty': missing.join(' ') || '-', 'should be empty but drawn': extra.join(' ') || '-' }
  })
  let renderer = 'unknown'
  try {
    const gl = document.createElement('canvas').getContext('webgl')
    const ext = gl?.getExtension('WEBGL_debug_renderer_info')
    if (gl && ext) renderer = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL))
  } catch { /* not available */ }
  console.log(`r20 render check — ${navigator.userAgent}\nGPU: ${renderer}\ndevicePixelRatio: ${window.devicePixelRatio}`)
  console.table(rows)
  return rows.every(r => r.ok) ? 'all checks passed' : `${rows.filter(r => !r.ok).length} check(s) failed — see table`
}
