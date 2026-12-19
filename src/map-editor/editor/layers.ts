import { BASE_LAYER_ID, FLOOR_COLORS } from './constants'

export const loadImage = (src: string) => new Promise<HTMLImageElement>((resolve, reject) => {
  const img = new Image(); img.onload = () => resolve(img); img.onerror = reject; img.src = src
})

// Raster content of every paint layer (and group mask), plus the bookkeeping
// that lets undo snapshots reuse encoded PNGs for layers that haven't changed.
export class LayerStore {
  canvases: Record<string, HTMLCanvasElement> = {}
  // Per-group compositing canvases, reused between frames.
  readonly groupScratch: Record<string, HTMLCanvasElement> = {}
  // Encoded PNG per layer; a missing entry means the canvas changed since it was encoded.
  private encoded: Record<string, string> = {}
  // Per-layer restore generation, so a slow image decode from an earlier undo
  // can't overwrite a newer restore or fresh paint on the same layer.
  private generation: Record<string, number> = {}

  markDirty(id: string) {
    delete this.encoded[id]
    this.generation[id] = (this.generation[id] ?? 0) + 1
  }

  private blank(id: string, w: number, h: number) {
    const c = document.createElement('canvas')
    c.width = w; c.height = h
    if (id === BASE_LAYER_ID) {
      const ctx = c.getContext('2d')!
      ctx.fillStyle = FLOOR_COLORS.empty
      ctx.fillRect(0, 0, w, h)
    }
    return c
  }

  // The base layer always exists; it is created filled with the empty floor colour.
  ensureBase(w: number, h: number) {
    if (!this.canvases[BASE_LAYER_ID]) this.canvases[BASE_LAYER_ID] = this.blank(BASE_LAYER_ID, w, h)
  }

  // Canvas to draw on; created if needed and marked as changed.
  forDrawing(id: string, w: number, h: number) {
    if (!this.canvases[id]) this.canvases[id] = this.blank(id, w, h)
    this.markDirty(id)
    return this.canvases[id]
  }

  // PNGs of the given layers, reusing earlier encodings of unchanged ones.
  encode(ids: string[]): Record<string, string> {
    const out: Record<string, string> = {}
    for (const id of Object.keys(this.canvases)) {
      if (!ids.includes(id)) continue
      out[id] = this.encoded[id] ??= this.canvases[id].toDataURL('image/png')
    }
    return out
  }

  // Fresh PNGs (no cache) for saving.
  toDataUrls(ids: string[]): Record<string, string> {
    const out: Record<string, string> = {}
    for (const id of Object.keys(this.canvases)) if (ids.includes(id)) out[id] = this.canvases[id].toDataURL('image/png')
    return out
  }

  // Grows/shrinks every canvas, keeping content anchored top-left.
  resize(w: number, h: number) {
    for (const id of Object.keys(this.canvases)) {
      const next = this.blank(id, w, h)
      next.getContext('2d')!.drawImage(this.canvases[id], 0, 0)
      this.canvases[id] = next
      this.markDirty(id)
    }
  }

  // Makes the canvases match an undo snapshot. Layers whose PNG is already on
  // the canvas are left alone; others decode asynchronously, then call onLoaded.
  restore(rasters: Record<string, string>, w: number, h: number, sizeChanged: boolean, onLoaded: () => void) {
    // Every canvas is the wrong size after a resize; force all of them to be restored.
    if (sizeChanged) for (const id of Object.keys(this.canvases)) this.markDirty(id)
    for (const id of Object.keys(this.canvases)) {
      if (!(id in rasters)) { delete this.canvases[id]; this.markDirty(id) }
    }
    for (const [id, url] of Object.entries(rasters)) {
      if (this.encoded[id] === url) continue
      this.markDirty(id)
      this.encoded[id] = url
      const gen = this.generation[id]
      let c = this.canvases[id]
      if (!c) { c = document.createElement('canvas'); this.canvases[id] = c }
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h }
      loadImage(url).then(img => {
        if (this.generation[id] !== gen) return
        const ctx = c.getContext('2d')!
        ctx.clearRect(0, 0, c.width, c.height)
        ctx.drawImage(img, 0, 0)
        onLoaded()
      })
    }
  }

  // Drops all rasters (loading another map). Bumping generations also cancels
  // any undo restore still decoding into the old canvases.
  clear() {
    for (const id of Object.keys(this.canvases)) this.markDirty(id)
    this.canvases = {}
  }

  // Empty canvas for a layer being loaded from a file.
  create(id: string, w: number, h: number) {
    const c = document.createElement('canvas')
    c.width = w; c.height = h
    this.canvases[id] = c
    return c.getContext('2d')!
  }
}
