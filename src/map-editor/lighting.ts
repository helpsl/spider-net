import type { Light, Wall, VectorPortal, Point as Pt } from './types'

const TS = 50

export interface Seg { a: Pt; b: Pt; nodeIdx?: number }

const FALLOFF: [number, number][] = [[0, 1], [0.45, 0.75], [0.75, 0.25], [1, 0]]

export function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '')
  return [parseInt(h.slice(0,2),16), parseInt(h.slice(2,4),16), parseInt(h.slice(4,6),16)]
}

function distanceSqToSegment(p: Pt, a: Pt, b: Pt) {
  const l2 = (a.x - b.x)**2 + (a.y - b.y)**2;
  if (l2 == 0) return (p.x - a.x)**2 + (p.y - a.y)**2;
  let t = ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / l2;
  t = Math.max(0, Math.min(1, t));
  return (p.x - (a.x + t * (b.x - a.x)))**2 + (p.y - (a.y + t * (b.y - a.y)))**2;
}

function flattenCubic(p0: Pt, p1: Pt, p2: Pt, p3: Pt, tolerance: number, depth: number, out: Pt[]) {
  if (depth === 0) out.push(p0);
  
  const d1 = distanceSqToSegment(p1, p0, p3);
  const d2 = distanceSqToSegment(p2, p0, p3);
  
  if (depth >= 8 || (d1 <= tolerance*tolerance && d2 <= tolerance*tolerance)) {
    out.push(p3);
    return;
  }
  
  const p01 = { x: (p0.x + p1.x)/2, y: (p0.y + p1.y)/2 };
  const p12 = { x: (p1.x + p2.x)/2, y: (p1.y + p2.y)/2 };
  const p23 = { x: (p2.x + p3.x)/2, y: (p2.y + p3.y)/2 };
  const p012 = { x: (p01.x + p12.x)/2, y: (p01.y + p12.y)/2 };
  const p123 = { x: (p12.x + p23.x)/2, y: (p12.y + p23.y)/2 };
  const p0123 = { x: (p012.x + p123.x)/2, y: (p012.y + p123.y)/2 };
  
  flattenCubic(p0, p01, p012, p0123, tolerance, depth + 1, out);
  flattenCubic(p0123, p123, p23, p3, tolerance, depth + 1, out);
}

// Pure: always computes fresh from the wall's current nodes. Never reads or writes
// the cache, so transient callers (snapping, hit-testing, in-progress walls) can use
// it freely without poisoning a finalized wall's occlusion geometry.
export function computeWallSegs(wall: Wall, tolerance = 0.1 * TS): Seg[] {
  const segs: Seg[] = [];
  const nodes = wall.nodes;
  if (nodes.length < 2) return segs;

  for (let i = 0; i < nodes.length - (wall.closed ? 0 : 1); i++) {
    const n1 = nodes[i];
    const n2 = nodes[(i + 1) % nodes.length];

    if (!n1.cpOut && !n2.cpIn) {
      segs.push({ a: { x: n1.p.x, y: n1.p.y }, b: { x: n2.p.x, y: n2.p.y }, nodeIdx: i });
    } else {
      const p0 = n1.p;
      const p1 = n1.cpOut || n1.p;
      const p2 = n2.cpIn || n2.p;
      const p3 = n2.p;
      const pts: Pt[] = [];
      flattenCubic(p0, p1, p2, p3, tolerance, 0, pts);
      for (let j = 0; j < pts.length - 1; j++) {
        segs.push({ a: pts[j], b: pts[j+1], nodeIdx: i });
      }
    }
  }
  return segs;
}

// Memoized wrapper for stable, finalized walls. Callers MUST invalidate
// (wall._segsCache = undefined) whenever the wall's nodes change.
export function refreshWallCache(wall: Wall, tolerance = 0.1 * TS): Seg[] {
  if (!wall._segsCache) wall._segsCache = computeWallSegs(wall, tolerance);
  return wall._segsCache;
}

// Returns the forward distance t (>0) at which the ray O+t*(dx,dy) crosses the
// segment, or null. Rejects hits at or behind the light origin; uses only a tiny
// numerical epsilon on the segment parameter (no artificial occluder extension).
function rayHit(ox: number, oy: number, dx: number, dy: number, { a, b }: Seg): number | null {
  const sx = b.x - a.x, sy = b.y - a.y
  const denom = dx * sy - dy * sx
  if (Math.abs(denom) < 1e-12) return null
  const t = ((a.x - ox) * sy - (a.y - oy) * sx) / denom
  const u = ((a.x - ox) * dy - (a.y - oy) * dx) / denom
  if (t > 1e-9 && u >= -1e-9 && u <= 1 + 1e-9) return t
  return null
}

// If the light sits essentially on a blocking segment, that segment can't occlude
// (its hits resolve to t≈0 and are rejected), leaking light straight through the
// wall. Nudge the light just off any segment it lies within ~1px of.
function offsetFromWalls(lx: number, ly: number, segs: Seg[]): { x: number; y: number } {
  const EPS = 1.0
  let x = lx, y = ly
  for (let iter = 0; iter < 4; iter++) {
    let moved = false
    for (const s of segs) {
      const sx = s.b.x - s.a.x, sy = s.b.y - s.a.y
      const l2 = sx*sx + sy*sy
      if (l2 < 1e-12) continue
      let t = ((x - s.a.x) * sx + (y - s.a.y) * sy) / l2
      t = Math.max(0, Math.min(1, t))
      const cx = s.a.x + t*sx, cy = s.a.y + t*sy
      const ddx = x - cx, ddy = y - cy
      const d2 = ddx*ddx + ddy*ddy
      if (d2 < EPS*EPS) {
        const d = Math.sqrt(d2)
        let nx: number, ny: number
        if (d > 1e-6) { nx = ddx/d; ny = ddy/d }       // push away from closest point
        else { const sl = Math.sqrt(l2); nx = -sy/sl; ny = sx/sl } // coincident: use normal
        x = cx + nx * (EPS + 0.01)
        y = cy + ny * (EPS + 0.01)
        moved = true
      }
    }
    if (!moved) break
  }
  return { x, y }
}

export function castVisibility(lx: number, ly: number, segs: Seg[], bounds?: {w: number, h: number}): Pt[] {
  ({ x: lx, y: ly } = offsetFromWalls(lx, ly, segs))
  const angles: number[] = []

  // Distance-aware corner nudge: offset the ray a fixed ~0.5px laterally at the
  // target vertex (δ ≈ offset / distance), so silhouette handling is consistent
  // for both near and far geometry instead of a fixed angular epsilon.
  const NUDGE_PX = 0.5
  const addVertex = (px: number, py: number) => {
    const ddx = px - lx, ddy = py - ly
    const dist = Math.hypot(ddx, ddy)
    const a0 = Math.atan2(ddy, ddx)
    const delta = dist > 1e-6 ? Math.min(0.01, NUDGE_PX / dist) : 1e-4
    angles.push(a0 - delta, a0, a0 + delta)
  }

  if (bounds) {
    addVertex(0, 0)
    addVertex(bounds.w, 0)
    addVertex(bounds.w, bounds.h)
    addVertex(0, bounds.h)
  }

  for (let i = 0; i < segs.length; i++) {
    addVertex(segs[i].a.x, segs[i].a.y)
    addVertex(segs[i].b.x, segs[i].b.y)
    // Crossing points of two walls are real silhouette transitions — sample them.
    for (let j = i + 1; j < segs.length; j++) {
       const denom = (segs[i].a.x - segs[i].b.x) * (segs[j].a.y - segs[j].b.y) - (segs[i].a.y - segs[i].b.y) * (segs[j].a.x - segs[j].b.x);
       if (Math.abs(denom) > 1e-10) {
           const s = ((segs[i].a.x - segs[j].a.x) * (segs[j].a.y - segs[j].b.y) - (segs[i].a.y - segs[j].a.y) * (segs[j].a.x - segs[j].b.x)) / denom;
           const t = ((segs[i].a.x - segs[j].a.x) * (segs[i].a.y - segs[i].b.y) - (segs[i].a.y - segs[j].a.y) * (segs[i].a.x - segs[i].b.x)) / denom;
           if (s >= 0 && s <= 1 && t >= 0 && t <= 1) {
               const px = segs[i].a.x + s * (segs[i].b.x - segs[i].a.x);
               const py = segs[i].a.y + s * (segs[i].b.y - segs[i].a.y);
               angles.push(Math.atan2(py - ly, px - lx));
           }
       }
    }
  }

  angles.sort((a, b) => a - b)
  const pts: Pt[] = []
  for (const ang of angles) {
    const dx = Math.cos(ang), dy = Math.sin(ang)
    let minT = Infinity

    if (bounds) {
      if (dx > 0) minT = Math.min(minT, (bounds.w - lx) / dx)
      else if (dx < 0) minT = Math.min(minT, -lx / dx)

      if (dy > 0) minT = Math.min(minT, (bounds.h - ly) / dy)
      else if (dy < 0) minT = Math.min(minT, -ly / dy)
    }

    for (const seg of segs) {
      const t = rayHit(lx, ly, dx, dy, seg)
      if (t !== null && t < minT) minT = t
    }
    if (minT < Infinity) pts.push({ x: lx + dx * minT, y: ly + dy * minT })
  }
  return pts
}

export function getPortalPoints(p: VectorPortal, walls: Wall[]) {
   const pts: Pt[] = [];
   const r = p.width / 2;
   const r2 = r * r;
   for (const w of walls) {
      const segs = refreshWallCache(w);
      for (const s of segs) {
         const ax = s.a.x, ay = s.a.y;
         const bx = s.b.x, by = s.b.y;
         const dx = bx - ax, dy = by - ay;
         const fx = ax - p.x, fy = ay - p.y;
         const a = dx*dx + dy*dy;
         const b = 2 * (fx*dx + fy*dy);
         const c = fx*fx + fy*fy - r2;
         let disc = b*b - 4*a*c;
         if (disc >= 0 && a > 0) {
            disc = Math.sqrt(disc);
            const t1 = (-b - disc) / (2*a);
            const t2 = (-b + disc) / (2*a);
            if (t1 >= 0 && t1 <= 1) pts.push({ x: ax + dx*t1, y: ay + dy*t1 });
            if (t2 >= 0 && t2 <= 1) pts.push({ x: ax + dx*t2, y: ay + dy*t2 });
         }
      }
   }
   if (pts.length >= 2) {
      return { p1: pts[0], p2: pts[pts.length - 1] };
   }
   const a = p.angle;
   return {
      p1: { x: p.x - Math.cos(a)*r, y: p.y - Math.sin(a)*r },
      p2: { x: p.x + Math.cos(a)*r, y: p.y + Math.sin(a)*r }
   };
}

// Snap near-coincident endpoints to a single shared coordinate so sub-pixel gaps
// between separate wall strokes (e.g. drift after dragging, or pen ends that don't
// land on the exact same pixel) don't leak light. Genuine free ends stay free
// because no other endpoint lies within WELD_EPS, so corner light-wrapping is
// unaffected. Uses a coarse spatial hash for O(n) welding.
const WELD_EPS = 0.6
function weldEndpoints(segs: Seg[]): Seg[] {
  const cell = WELD_EPS
  const buckets = new Map<string, Pt[]>()
  const canon = (p: Pt): Pt => {
    const gx = Math.round(p.x / cell), gy = Math.round(p.y / cell)
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++) {
        const arr = buckets.get(`${gx + dx}:${gy + dy}`)
        if (arr) for (const q of arr)
          if ((q.x - p.x) ** 2 + (q.y - p.y) ** 2 <= WELD_EPS * WELD_EPS) return q
      }
    const key = `${gx}:${gy}`
    let arr = buckets.get(key); if (!arr) { arr = []; buckets.set(key, arr) }
    const np = { x: p.x, y: p.y }; arr.push(np); return np
  }
  return segs.map(s => ({ ...s, a: canon(s.a), b: canon(s.b) }))
}

export function buildBlockingSegs(
  walls: Wall[],
  portals: VectorPortal[],
  W: number, H: number
): Seg[] {
  let segs: Seg[] = []

  for (const wall of walls) {
    segs.push(...refreshWallCache(wall));
  }

  // Seal sub-pixel gaps between wall strokes before any further processing.
  segs = weldEndpoints(segs)

  if (portals.length > 0) {
    const nextSegs: Seg[] = [];
    for (const seg of segs) {
       let splits = [seg];
       for (const p of portals) {
          const r = p.width / 2;
          const r2 = r * r;
          const cx = p.x, cy = p.y;
          
          let newSplits: Seg[] = [];
          for (const s of splits) {
             const ax = s.a.x, ay = s.a.y;
             const bx = s.b.x, by = s.b.y;
             
             const dx = bx - ax;
             const dy = by - ay;
             const fx = ax - cx;
             const fy = ay - cy;
             
             const a = dx*dx + dy*dy;
             const b = 2 * (fx*dx + fy*dy);
             const c = fx*fx + fy*fy - r2;
             
             let discriminant = b*b - 4*a*c;
             if (discriminant < 0 || a === 0) {
                const midX = ax + dx*0.5, midY = ay + dy*0.5;
                if ((midX-cx)**2 + (midY-cy)**2 >= r2) newSplits.push(s);
             } else {
                discriminant = Math.sqrt(discriminant);
                const t1 = (-b - discriminant) / (2*a);
                const t2 = (-b + discriminant) / (2*a);

                const endA = Math.min(1, t1);
                if (endA > 1e-5) {
                   newSplits.push({ a: {x:ax, y:ay}, b: { x: ax + dx*endA, y: ay + dy*endA } });
                }
                const startB = Math.max(0, t2);
                if (startB < 1 - 1e-5) {
                   newSplits.push({ a: { x: ax + dx*startB, y: ay + dy*startB }, b: {x:bx, y:by} });
                }
             }
          }
          splits = newSplits;
       }
       nextSegs.push(...splits);
    }
    segs = nextSegs;
  }

  for (const p of portals) {
    if (p.closed) {
       const { p1, p2 } = getPortalPoints(p, walls);
       segs.push({ a: p1, b: p2 });
    }
  }

  const SW = W*TS, SH = H*TS
  const clippedSegs: Seg[] = []
  for (const s of segs) {
    let outcode0 = (s.a.x < 0 ? 1 : 0) | (s.a.x > SW ? 2 : 0) | (s.a.y > SH ? 4 : 0) | (s.a.y < 0 ? 8 : 0);
    let outcode1 = (s.b.x < 0 ? 1 : 0) | (s.b.x > SW ? 2 : 0) | (s.b.y > SH ? 4 : 0) | (s.b.y < 0 ? 8 : 0);
    let accept = false;
    let p0 = {x: s.a.x, y: s.a.y};
    let p1 = {x: s.b.x, y: s.b.y};

    while (true) {
      if (!(outcode0 | outcode1)) {
        accept = true;
        break;
      } else if (outcode0 & outcode1) {
        break;
      } else {
        let x = 0, y = 0;
        let outcodeOut = outcode0 ? outcode0 : outcode1;
        
        if (outcodeOut & 8) {
          x = p0.x + (p1.x - p0.x) * (0 - p0.y) / (p1.y - p0.y);
          y = 0;
        } else if (outcodeOut & 4) {
          x = p0.x + (p1.x - p0.x) * (SH - p0.y) / (p1.y - p0.y);
          y = SH;
        } else if (outcodeOut & 2) {
          y = p0.y + (p1.y - p0.y) * (SW - p0.x) / (p1.x - p0.x);
          x = SW;
        } else if (outcodeOut & 1) {
          y = p0.y + (p1.y - p0.y) * (0 - p0.x) / (p1.x - p0.x);
          x = 0;
        }
        
        if (outcodeOut === outcode0) {
          p0.x = x; p0.y = y;
          outcode0 = (p0.x < 0 ? 1 : 0) | (p0.x > SW ? 2 : 0) | (p0.y > SH ? 4 : 0) | (p0.y < 0 ? 8 : 0);
        } else {
          p1.x = x; p1.y = y;
          outcode1 = (p1.x < 0 ? 1 : 0) | (p1.x > SW ? 2 : 0) | (p1.y > SH ? 4 : 0) | (p1.y < 0 ? 8 : 0);
        }
      }
    }
    if (accept) {
      clippedSegs.push({ ...s, a: p0, b: p1 });
    }
  }

  return clippedSegs
}

export function renderDarkness(
  off: HTMLCanvasElement,
  lights: Light[],
  polys: Pt[][],
  ambientColor = '#000000',
): void {
  const ctx = off.getContext('2d')!
  const { width, height } = off
  const [r, g, b] = hexToRgb(ambientColor)

  ctx.globalCompositeOperation = 'source-over'
  ctx.clearRect(0, 0, width, height)
  ctx.fillStyle = `rgba(${r},${g},${b},0.92)`
  ctx.fillRect(0, 0, width, height)
  if (lights.length === 0) return

  ctx.globalCompositeOperation = 'destination-out'
  for (let i = 0; i < lights.length; i++) {
    const poly = polys[i]
    if (poly.length < 3) continue
    const { x, y, range, intensity, shadows } = lights[i]
    ctx.save()
    if (shadows !== false) {
      ctx.beginPath()
      ctx.moveTo(poly[0].x, poly[0].y)
      for (let j = 1; j < poly.length; j++) ctx.lineTo(poly[j].x, poly[j].y)
      ctx.closePath()
      ctx.clip()
    }
    const grad = ctx.createRadialGradient(x, y, 0, x, y, range * TS)
    for (const [pos, alpha] of FALLOFF)
      grad.addColorStop(pos, `rgba(255,255,255,${(alpha * intensity).toFixed(3)})`)
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, width, height)
    ctx.restore()
  }
  ctx.globalCompositeOperation = 'source-over'
}
