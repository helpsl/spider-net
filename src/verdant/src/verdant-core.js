// Verdant's src/verdant-core.js, copied from https://helpsl.github.io/Verdant/ by scripts/update-verdant.ts (with the small patches listed there).
// Don't edit this file: change Verdant, then rerun the script. Fetched 2026-12-03.
// Verdant's prototype generator: plain JavaScript with no dependencies and no DOM, run
// by the page (index.html loads it; tools/build_page.js inlines it in a standalone copy), by a worker
// (src/verdant-worker.js) and by the tools (tools/extract.js). generatePlant(params,
// hooks) is synchronous and deterministic; api/verdant.d.ts describes its output as
// the worker sends it.
'use strict';

// =========================================================================
// 1. PRNG, MATH & UNIFIED MESH BUFFER (ZERO DEPENDENCIES)
// =========================================================================
class PRNG {
  constructor(seed) { this.s = (seed >>> 0) || 1; }
  next() {
    let t = (this.s += 0x6D2B79F5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a, b) { return a + (b - a) * this.next(); }
  signed() { return this.next() * 2 - 1; }
}

// Seeds for independent streams: each axis draws from its own, hashed from its
// parent's seed and where it sits, so adding a twig doesn't reshuffle the rest.
function hash32(...xs) {
  let h = 0x811c9dc5;
  for (const x of xs) {
    h = Math.imul(h ^ (x >>> 0), 0x01000193);
    h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12;
  }
  return (h >>> 0) || 1;
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const mix = (a, b, t) => a + (b - a) * t;
const deg2rad = (d) => d * Math.PI / 180;

// A 3x3 matrix (rows, 9 numbers) times a vector
const mulR = (R, v) => [R[0] * v[0] + R[1] * v[1] + R[2] * v[2], R[3] * v[0] + R[4] * v[1] + R[5] * v[2], R[6] * v[0] + R[7] * v[1] + R[8] * v[2]];
// Colours are linear RGB throughout (glTF's convention: vertex colours and material
// factors are linear; a renderer encodes to the display). Parameters are sRGB hex.
const srgbLin = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const linRgb = (r, g, b) => [srgbLin(r), srgbLin(g), srgbLin(b)];
function hexRgb(hex) {
  const h = (hex || '#808080').replace('#', '');
  return h.length === 6
    ? linRgb(parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255)
    : linRgb(0.5, 0.5, 0.5);
}

// Keyed colours: a colour may carry several keys (spring, summer, autumn; unripe, ripe)
// as 3k numbers; a plain colour counts the same in every key. add, scale, addS and lerp
// take them (vectors stay 3 numbers: the fast path).
function keyed(f, a, b) {
  const n = Math.max(a.length, b.length), o = new Array(n);
  for (let i = 0; i < n; i++) o[i] = f(a[a.length === n ? i : i % 3], b[b.length === n ? i : i % 3]);
  return o;
}
const V3 = {
  add: (a, b) => (a.length === 3 && b.length === 3 ? [a[0] + b[0], a[1] + b[1], a[2] + b[2]] : keyed((x, y) => x + y, a, b)),
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  scale: (a, s) => (a.length === 3 ? [a[0] * s, a[1] * s, a[2] * s] : a.map(x => x * s)),
  addS: (a, b, s) => (a.length === 3 && b.length === 3 ? [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s] : keyed((x, y) => x + y * s, a, b)),
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: (a) => Math.hypot(a[0], a[1], a[2]),
  norm(a) { const l = Math.hypot(a[0], a[1], a[2]); return l > 1e-7 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 1, 0]; },
  lerp: (a, b, t) => (a.length === 3 && b.length === 3 ? [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)] : keyed((x, y) => mix(x, y, t), a, b)),
  perp(d, t) { const k = V3.dot(d, t); return [d[0] - t[0] * k, d[1] - t[1] * k, d[2] - t[2] * k]; },
  rotAxis(v, axis, ang) {
    const c = Math.cos(ang), s = Math.sin(ang), d = V3.dot(axis, v), cr = V3.cross(axis, v);
    return [
      v[0] * c + cr[0] * s + axis[0] * d * (1 - c),
      v[1] * c + cr[1] * s + axis[1] * d * (1 - c),
      v[2] * c + cr[2] * s + axis[2] * d * (1 - c)
    ];
  }
};

const M4 = {
  persp(fov, aspect, n, f) {
    const t = 1 / Math.tan(fov * 0.5), nf = 1 / (n - f);
    return new Float32Array([t / aspect, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) * nf, -1, 0, 0, 2 * f * n * nf, 0]);
  },
  lookAt(eye, tgt, up) {
    const z = V3.norm(V3.sub(eye, tgt));
    const x = V3.norm(V3.cross(up, z));
    const y = V3.cross(z, x);
    return new Float32Array([
      x[0], y[0], z[0], 0,
      x[1], y[1], z[1], 0,
      x[2], y[2], z[2], 0,
      -V3.dot(x, eye), -V3.dot(y, eye), -V3.dot(z, eye), 1
    ]);
  },
  mul(a, b) {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    }
    return o;
  }
};

// Bishop parallel-transport frame helpers (no Frenet-Serret twisting flips)
function initNormal(d) {
  const ref = Math.abs(d[1]) < 0.92 ? [0, 1, 0] : [1, 0, 0];
  return V3.norm(V3.cross(ref, d));
}
function transport(d0, n0, d1) {
  const ax = V3.cross(d0, d1), s = V3.len(ax);
  if (s < 1e-6) return n0;
  const ang = Math.atan2(s, clamp(V3.dot(d0, d1), -1, 1));
  return V3.norm(V3.perp(V3.rotAxis(n0, V3.scale(ax, 1 / s), ang), d1));
}

// Unified indexed geometry builder (all engine-ready vertex attributes kept strictly aligned)
class MeshBuf {
  constructor() {
    this.pos = []; this.norm = []; this.uv = [];
    this.col = []; this.wind = []; this.order = []; this.ao = [];
    this.idx = []; this.count = 0;
    this.anchor = null;
    this.colK = null;   // the colour's further keys (keyed colours), one array per key
    // per-vertex timeline (4 per vertex, as an organ instance's: grows t0..t1, goes
    // t2..t3; leaves: there until they fall); tlNow is the one new vertices take
    this.tl = null; this.tlNow = null;
    // per-vertex growth origin (3 per vertex): a part grows from there with its timeline
    // (a stalk from its site); orgNow is the one new vertices take (none: the vertex)
    this.org = null; this.orgNow = null;
  }
  vert(p, n, u, v, c, w, ord, ao) {
    // anchor {p, w, k}: sway rises from the anchor's by k a metre from it, with its phase,
    // so the parts of one structure (a flower stalk and its flower) sway as one, joined
    if (this.anchor) { const a = this.anchor; w = [Math.min(1, a.w[0] + a.k * Math.hypot(p[0] - a.p[0], p[1] - a.p[1], p[2] - a.p[2])), w[1], a.w[2]]; }
    this.pos.push(p[0], p[1], p[2]);
    this.norm.push(n[0], n[1], n[2]);
    this.uv.push(u, v);
    this.col.push(clamp(c[0], 0, 1), clamp(c[1], 0, 1), clamp(c[2], 0, 1));
    if (c.length > 3 || this.colK) this.pushKeys(c);
    if (this.tlNow || this.tl) {
      if (!this.tl) { this.tl = []; for (let i = 0; i < this.count; i++) this.tl.push(-1, -1, FRUIT_NEVER, FRUIT_NEVER); }
      const t = this.tlNow || ALWAYS;
      this.tl.push(t[0], t[1], t[2], t[3]);
    }
    if (this.orgNow || this.org) {
      if (!this.org) this.org = this.pos.slice(0, -3);
      const o = this.orgNow || p;
      this.org.push(o[0], o[1], o[2]);
    }
    this.wind.push(w[0], w[1], w[2]);
    this.order.push(ord);
    this.ao.push(ao);
    return this.count++;
  }
  // the further keys of a keyed colour (the first is in col); the buffer takes keys at
  // its first keyed colour, and every vertex before has the same colour in each
  pushKeys(c) {
    const K = c.length / 3;
    if (!this.colK) this.colK = Array.from({ length: K - 1 }, () => this.col.slice(0, -3));
    if (K > 1 && K !== this.colK.length + 1) throw new Error('keyed colours of ' + K + ' and ' + (this.colK.length + 1) + ' keys in one mesh');
    for (let k = 0; k < this.colK.length; k++) {
      const o = K > 1 ? 3 * (k + 1) : 0;
      this.colK[k].push(clamp(c[o], 0, 1), clamp(c[o + 1], 0, 1), clamp(c[o + 2], 0, 1));
    }
  }
  // Zero-area triangles (where a blade, petal, sphere or pericarp row collapses
  // to a point at a tip or pole) are dropped: they draw nothing and break
  // tangent and normal computations downstream.
  tri(a, b, c) {
    const P = this.pos, ia = a * 3, ib = b * 3, ic = c * 3;
    const ux = P[ib] - P[ia], uy = P[ib + 1] - P[ia + 1], uz = P[ib + 2] - P[ia + 2];
    const vx = P[ic] - P[ia], vy = P[ic + 1] - P[ia + 1], vz = P[ic + 2] - P[ia + 2];
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
    if (cx * cx + cy * cy + cz * cz < 1e-28) return;
    this.idx.push(a, b, c);
  }
  quad(a, b, c, d) { this.tri(a, b, c); this.tri(b, d, c); }
}

// =========================================================================
// 2. 3D VOXEL LIGHT-FIELD & ANALYTIC SUPPORT/OBSTACLE QUERIES
// =========================================================================
class LightField3D {
  constructor(extent, res = 24) {
    this.res = res; this.ext = extent;
    this.grid = new Float32Array(res * res * res);
  }
  coords(p) {
    const r = this.res;
    return [
      clamp(Math.floor((p[0] / (2 * this.ext) + 0.5) * r), 0, r - 1),
      clamp(Math.floor((p[1] / (2 * this.ext) + 0.08) * r), 0, r - 1),
      clamp(Math.floor((p[2] / (2 * this.ext) + 0.5) * r), 0, r - 1)
    ];
  }
  add(p, amt) {
    const [x, y, z] = this.coords(p), r = this.res;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
      const ix = x + dx, iy = y + dy, iz = z + dz;
      if (ix >= 0 && ix < r && iy >= 0 && iy < r && iz >= 0 && iz < r) {
        const w = (dx === 0 && dy === 0 && dz === 0) ? 1.0 : 0.25;
        this.grid[(iz * r + iy) * r + ix] += amt * w;
      }
    }
  }
  avoidGrad(p) {
    const [x, y, z] = this.coords(p), r = this.res;
    const at = (ix, iy, iz) => this.grid[(clamp(iz, 0, r - 1) * r + clamp(iy, 0, r - 1)) * r + clamp(ix, 0, r - 1)];
    return [at(x - 1, y, z) - at(x + 1, y, z), at(x, y - 1, z) - at(x, y + 1, z), at(x, y, z - 1) - at(x, y, z + 1)];
  }
}

// Leaf area density (m^2 of leaf per m^3) on a grid over the plant, and the light a
// point gets through it: Beer-Lambert, exp(-k x leaf area crossed along the ray).
// Same box as LightField3D, finer cells.
class FoliageLight {
  constructor(extent, res) {
    this.res = res; this.ext = extent; this.vox = (2 * extent) / res;
    this.inv = 1 / (this.vox * this.vox * this.vox);
    this.lad = new Float32Array(res * res * res);
  }
  fc(p) {
    const r = this.res;
    return [(p[0] / (2 * this.ext) + 0.5) * r, (p[1] / (2 * this.ext) + 0.08) * r, (p[2] / (2 * this.ext) + 0.5) * r];
  }
  // area (m^2) at p, spread over its cell and the six next to it
  add(p, area) {
    const r = this.res, f = this.fc(p), d = area * this.inv;
    const x = clamp(Math.floor(f[0]), 0, r - 1), y = clamp(Math.floor(f[1]), 0, r - 1), z = clamp(Math.floor(f[2]), 0, r - 1);
    const put = (ix, iy, iz, w) => {
      if (ix >= 0 && ix < r && iy >= 0 && iy < r && iz >= 0 && iz < r) this.lad[(iz * r + iy) * r + ix] += d * w;
    };
    put(x, y, z, 0.4);
    put(x - 1, y, z, 0.1); put(x + 1, y, z, 0.1); put(x, y - 1, z, 0.1);
    put(x, y + 1, z, 0.1); put(x, y, z - 1, 0.1); put(x, y, z + 1, 0.1);
  }
  // leaf area crossed from p toward dir, per m^2 (a leaf area index along the ray),
  // starting a cell out so a shoot isn't shaded by its own leaves
  depth(p, dir) {
    const r = this.res, f = this.fc(p);
    let sum = 0;
    for (let k = 1; k < 4 * r; k++) {
      const x = Math.floor(f[0] + dir[0] * k), y = Math.floor(f[1] + dir[1] * k), z = Math.floor(f[2] + dir[2] * k);
      if (x < 0 || x >= r || y < 0 || y >= r || z < 0 || z >= r) break;
      sum += this.lad[(z * r + y) * r + x];
    }
    return Math.max(0, sum * this.vox);
  }
}

// Supports: generic shapes a plant leans on, climbs or is tied to, built once from
// the support parameters. Posts, wires and beams are capsules (a segment and a radius);
// the wall is a plane and the pod a sphere. The engine replaces these with its own
// scene geometry (querySurface is the only thing growth asks of them).
function buildSupport(cfg) {
  const mode = cfg.supportMode;
  if (!mode || mode === 'none') return null;
  const S = { mode, caps: [], wall: null, pod: null };
  const H = Math.max(0.2, cfg.supportHeight), off = cfg.supportOffset, span = Math.max(0.2, cfg.supportSpan);
  const gap = Math.max(0.05, cfg.supportWireSpacing), post = Math.max(0.004, cfg.supportRadius), wire = 0.003;
  const cap = (a, b, r, kind, draw = null) => {
    const v = V3.sub(b, a), len = V3.len(v);
    S.caps.push({ a, b, r, kind, len, ax: V3.scale(v, 1 / Math.max(1e-9, len)), draw });
  };
  // the pillar is an unbounded column (drawn to 4.5 m)
  if (mode === 'pillar') cap([0.35, -100, 0], [0.35, 100, 0], 0.22, 'post', [[0.35, 0, 0], [0.35, 4.5, 0]]);
  else if (mode === 'stake') cap([off, 0, 0], [off, H, 0], post, 'post');
  else if (mode === 'trellis' || mode === 'mesh') {
    // two posts in the plane x = supportOffset, wires strung between them; a mesh adds
    // vertical wires (a fence or netting)
    const z0 = -span / 2, z1 = span / 2;
    cap([off, 0, z0], [off, H, z0], post, 'post');
    cap([off, 0, z1], [off, H, z1], post, 'post');
    for (let y = Math.min(H, cfg.supportWireStart); y <= H + 1e-6; y += gap) cap([off, y, z0], [off, y, z1], wire, 'wire');
    if (mode === 'mesh') for (let z = z0 + gap; z < z1 - 1e-6; z += gap) cap([off, 0, z], [off, H, z], wire, 'wire');
  } else if (mode === 'pergola') {
    // four posts round the plant, a frame on top and rafters across it
    const h = span / 2, c = [[-h, -h], [h, -h], [h, h], [-h, h]];
    for (const [x, z] of c) cap([x, 0, z], [x, H, z], post, 'post');
    for (let k = 0; k < 4; k++) { const [x0, z0] = c[k], [x1, z1] = c[(k + 1) % 4]; cap([x0, H, z0], [x1, H, z1], post * 0.8, 'beam'); }
    for (let z = -h + gap; z < h - 1e-6; z += gap) cap([-h, H, z], [h, H, z], post * 0.5, 'beam');
  } else if (mode === 'wall') S.wall = { x: off, h: 4.5, w: 5 };   // its face at x = supportOffset
  else if (mode === 'pod') S.pod = { cy: 2.2, R: 2.2 };
  return S;
}

// Nearest support surface to p: distance (negative inside), outward normal, the closest
// surface point, and for a wire or beam its axis (climbers run along it)
function querySurface(p, S) {
  if (!S) return null;
  if (S.wall) {
    // the wall as drawn: a face h tall and w wide, 0.12 thick; past its top or ends the
    // nearest point is on its edge (shoots don't cling to the air above it)
    const wx = S.wall.x, cy = clamp(p[1], 0, S.wall.h), cz = clamp(p[2], -S.wall.w / 2, S.wall.w / 2);
    if (cy === p[1] && cz === p[2]) return { dist: wx - p[0], normal: [-1, 0, 0], closest: [wx, p[1], p[2]] };
    const c = [clamp(p[0], wx, wx + 0.12), cy, cz], v = V3.sub(p, c), d = V3.len(v);
    return { dist: d, normal: d > 1e-6 ? V3.scale(v, 1 / d) : [0, 1, 0], closest: c };
  }
  if (S.pod) {
    const cy = S.pod.cy, R = S.pod.R;
    const v = [p[0], p[1] - cy, p[2]], d = V3.len(v) || 1e-5;
    const n = V3.scale(v, -1 / d);
    return { dist: R - d, normal: n, closest: [v[0] / d * R, cy + v[1] / d * R, v[2] / d * R] };
  }
  let best = null;
  for (const c of S.caps) {
    const t = clamp(V3.dot(V3.sub(p, c.a), c.ax), 0, c.len);
    const q = V3.addS(c.a, c.ax, t), v = V3.sub(p, q), d = V3.len(v), dist = d - c.r;
    if (best && dist >= best.dist) continue;
    const nrm = d > 1e-6 ? V3.scale(v, 1 / d) : [1, 0, 0];
    best = { dist, normal: nrm, closest: V3.addS(q, nrm, c.r), axis: c.kind === 'post' ? null : c.ax, r: c.r };
  }
  return best;
}

// The support as a mesh of its own (one material): posts, beams and wires as tubes,
// the wall as a slab. Static: no wind.
function supportMesh(S, cfg) {
  const buf = new MeshBuf();
  const tilt = deg2rad(cfg.substrateTilt || 0);
  if (!S && !(tilt > 0.01)) return buf;
  const wood = hexRgb(cfg.supportColor), metal = linRgb(0.56, 0.57, 0.59), W = [0, 0, 0];
  const tube = (a, b, r, col, sides) => {
    const ax = V3.norm(V3.sub(b, a)), n = initNormal(ax), bn = V3.cross(ax, n), base = buf.count;
    for (const [p, v] of [[a, 0], [b, 1]]) for (let j = 0; j <= sides; j++) {
      const th = (j / sides) * Math.PI * 2, nr = V3.add(V3.scale(n, Math.cos(th)), V3.scale(bn, Math.sin(th)));
      buf.vert(V3.addS(p, nr, r), nr, j / sides, v, col, W, 0, 1);
    }
    for (let j = 0; j < sides; j++) buf.quad(base + j, base + j + 1, base + sides + 1 + j, base + sides + 2 + j);
  };
  // an epiphyte's substrate (substrateTilt): a plank of bark under the plant, its
  // face the tilted plane the plant grows from
  if (tilt > 0.01) {
    const up = [Math.sin(tilt), Math.cos(tilt), 0], sx = [Math.cos(tilt), -Math.sin(tilt), 0], sz = [0, 0, 1];
    const L = 0.3, Wd = 0.11, T = 0.03, col = hexRgb(cfg.supportColor);
    const at = (a, b, h) => V3.add(V3.add(V3.scale(sx, a), V3.scale(sz, b)), V3.scale(up, h));
    const face = (ps, nr) => { const b = buf.count; for (const p of ps) buf.vert(p, nr, 0, 0, col, W, 0, 1); buf.quad(b, b + 1, b + 2, b + 3); };
    face([at(-L, -Wd, -0.004), at(L, -Wd, -0.004), at(-L, Wd, -0.004), at(L, Wd, -0.004)], up);
    face([at(-L, Wd, -T), at(L, Wd, -T), at(-L, -Wd, -T), at(L, -Wd, -T)], V3.scale(up, -1));
    for (const sgn of [-1, 1]) {
      face(sgn > 0 ? [at(-L, Wd, -T), at(-L, Wd, -0.004), at(L, Wd, -T), at(L, Wd, -0.004)] : [at(L, -Wd, -T), at(L, -Wd, -0.004), at(-L, -Wd, -T), at(-L, -Wd, -0.004)], V3.scale(sz, sgn));
      face(sgn > 0 ? [at(L, -Wd, -T), at(L, -Wd, -0.004), at(L, Wd, -T), at(L, Wd, -0.004)] : [at(-L, Wd, -T), at(-L, Wd, -0.004), at(-L, -Wd, -T), at(-L, -Wd, -0.004)], V3.scale(sx, sgn));
    }
  }
  if (!S) return buf;
  for (const c of S.caps) tube(c.draw ? c.draw[0] : c.a, c.draw ? c.draw[1] : c.b, c.r, c.kind === 'wire' ? metal : wood, c.kind === 'wire' ? 4 : 8);
  if (S.wall) {
    const x = S.wall.x, h = S.wall.h, z = S.wall.w / 2, t = 0.12, col = linRgb(0.62, 0.58, 0.52);
    const face = (ps, nr) => { const b = buf.count; for (const p of ps) buf.vert(p, nr, 0, 0, col, W, 0, 1); buf.quad(b, b + 1, b + 2, b + 3); };
    face([[x, 0, -z], [x, 0, z], [x, h, -z], [x, h, z]], [-1, 0, 0]);
    face([[x + t, 0, z], [x + t, 0, -z], [x + t, h, z], [x + t, h, -z]], [1, 0, 0]);
    face([[x, h, -z], [x, h, z], [x + t, h, -z], [x + t, h, z]], [0, 1, 0]);
  }
  return buf;
}

// =========================================================================
// 3. GENERALIZED SCIENTIFIC DEFAULTS & DATA-ONLY PRESETS
// =========================================================================
const DEFAULTS = {
  seed: 40921, gravity: 9.81, gravSenseHalfG: 0, gravimorphism: 0, gravimorphFloorG: 0.25, lightAz: 45, lightEl: 62, wind: 0.25,
  juvenileFoliageFraction: 0.15, supportMode: 'none', supportHeight: 2.0, supportOffset: 0.12, supportSpan: 2.0, supportWireSpacing: 0.3, supportWireStart: 0.6,
  // Surface values per mesh part for a renderer (and an engine's impostor bake): how rough
  // (0 mirror .. 1 matte), how much light gets through (0..1), whether a part is a sheet
  // seen from both sides, and the tint of light through a leaf
  woodRoughness: 0.85, leafRoughness: 0.55, leafTranslucency: 0.4, leafTwoSided: true, leafSubsurfaceColor: '#a8c83c',
  reproRoughness: 0.5, reproTranslucency: 0.3, reproSubsurfaceColor: '#f0d8b8',
  leafPubescence: 0, leafGlaucousness: 0, leafCuticleGloss: 0, reproBloom: 0, reproCuticleGloss: 0,
  supportRadius: 0.025, supportColor: '#8a7356', ontogenyAge: 1.0, yearsToMaturity: 1, foliageSeasons: 3,
  waterLevel: 0.0, buoyancy: 0.0, fluidCurrent: 0.0, substrateTilt: 0,
  meristemLayout: 'branching_axes', habit: 'sympodial', phyllo: 'spiral',
  divAngle: 137.5, apical: 0.35, orders: 3, stemCount: 1, crownRadius: 0.16,
  basalSpread: 2, acrotony: 0.82, pipeExp: 2.25, shadeTol: 0.30, spaceComp: 0.75,
  crossSectionMode: 'circular', ribCount: 10, ribDepth: 0.0, stemChlorophyll: 0.0,
  caudexSwelling: 0.0, caudexPeak: 0.45, buttressCount: 0, buttressReach: 0.0,
  internodeConstriction: 0.0, nodalRingBulge: 0.0, aerialRootDensity: 0.0,
  windFlagging: 0.0, dieback: 0.0,
  gravTrop: -0.30, sag: 0.25, photo: 0.45, auto: 0.30, torsion: 4,
  climbingMode: 'none', thigmoWeight: 0.0, climbContactGap: 0.06, circumnutationRadius: 0, selfSupportLength: 0, prostrate: 0.0,
  leafComplexity: 'simple', compoundOrder: 1, laminaAspect: 0.62, laminaPeak: 0.45,
  petioleRatio: 0.08, petioleThickness: 0, petioleInsertion: 0.0, laminaThickness: 0.0, laminaClosure: 0.0,
  marginSerration: 0.0, variegation: 0.0, abaxialColor: '#486a46',
  pinnaePairs: 8, bladeArch: 0.22, bladeVFold: 14, laminaCamber: 0.0, marginRuffle: 0.0,
  rosetteHeading: 0.0, leafDensity: 1.0, abscission: 1.0, season: 0.32, normalBias: 0.55,
  trunkHeight: 5.5, trunkRadius: 0.36, flare: 1.4, insertionAngle: 46, forkProb: 0.42, leafSize: 0.45,
  inflorescenceType: 'none', inflPos: 'terminal', terminalOrgan: 'none',
  // the plant's year (PLAN §5.7): full bloom, fruit ripe, fruit falls (null: a quarter
  // year after ripe), leaves start turning and falling; season is only what's drawn
  bloomTime: 0.25, floweringTime: 0.06, ripeTime: 0.55, fruitFallTime: null, leafOutTime: 0.1, leafAutumnTime: 0.42, leafFallTime: 0.65,
  petalCount: 5, petalLength: 0.074, corollaWhorls: 1, corollaFusion: 0.0, floralSymmetry: 'actinomorphic',
  spatheWrap: 0.0, petalColor: '#fae8ee',
  peduncleLen: 0.16, peduncleGrav: 0.45, whorlTiers: 4, unitsPerTier: 6,
  fruitAggregation: 'simple', fruitScale: 0.045, fruitElongation: 1.1, fruitDensity: 1000, fruitSet: 1, fruitPeak: 0.50,
  leafVariants: 4, leafOutlineJitter: 0, flowerVariants: 1, petalJitter: 0, fruitVariants: 1, fruitAsymmetry: 0,
  fruitTaper: 0.10, fruitPolarIndent: 0.0, fruitRibCount: 0, fruitRibDepth: 0.0,
  fruitFlatness: 0.0, fruitLoment: 0.0, fruitGrav: 0.50, fruitCurve: 0.0,
  fruitImmatureColor: '#3d8229', fruitMatureColor: '#dc2626', bractColor: '#5c152e',
  subterranean: 'none', debugMode: 0, showCollider: false,
  // Per-order structure: perOrder[k] overrides any key for order k and up.
  // null = automatic (the order-dependent rule; see AUTO in generatePlant).
  perOrder: [], maxBranches: 240,
  // Twig clusters (PLAN §5.6): subtrees whose axes total at most clusterSizeRatio of the
  // main axis become instances of a pool of clusterTemplates shapes, baked from a
  // reference tree at the age rounded to clusterAgeStep. 0 = off.
  clusterSizeRatio: 0, clusterTemplates: 32, clusterAgeStep: 0.1,
  whorlCount: 4, pairTwist: 90, rankJitter: 0.2 * 180 / Math.PI, azimuthJitter: 0.15 * 180 / Math.PI,
  insertionJitter: 10, lateralLengthMin: 0.75, lateralLengthMax: 1.15, forkLengthMin: 0.58, forkLengthMax: 0.78, forkCount: null, forkContinuesAxis: false,
  segsPerM: null, flexCompliance: null, nutationDegPerM: -1, nodeDeflectionDeg: 0, bendLimit: null, windFlagWeight: null,
  spawnStart: null, earlyShootStart: null, budBreakProb: null, lengthRatio: null, forkAngle: null,
  foliageStart: null, leafCluster: null, leafDroopDeg: 0, leafAngleJitterDeg: 0, bearsLeaves: null, internodeLength: null, nutationWavelength: null, minNodesPerAxis: 4,
  junctionCap: 0.88, tipTaper: 0.35, junctionBlend: 1.0, branchCollar: 0.0, jointConstriction: 0.42, radiusSmoothing: 1.0, stemModulusGPa: 8, windRefSpeed: 6, tipRadiusFraction: null, gravTropOnset: 0,
  // Counts that were fixed in code
  pinnaLengthFrac: null, pinnaTerminal: false, pinnaAngleDeg: 59.8, pinnaApexSweepDeg: 0, pinnaDroopDeg: 0, circinateCoil: 0, rachisRadiusFrac: 0.008,
  rosetteYoungFraction: 0, rosetteDeadFraction: 0, crownDroopDeg: null, senescentColor: '#8a6b3d', stipeColor: '#6b5a3a',
  branchComplement: 1, complementSpreadDeg: 60, distichousPlane: 'random', lateralLengthTaper: 0.6,
  marginRuffleCycles: null, marginTeeth: null, laminaApexShape: 0, laminaBaseShape: 0, laminaTears: 0, cladodeWidth: 1.45, cladodeThickness: 0.42, cladodeProfile: 0, laminaHoles: 0, laminaHoleSize: 0.5, laminaHolePosition: 0.5, laminaTearDepth: 0.85, laminaTearDroop: 0.3, laminaTearGap: 0, laminaBendDeg: 0, inflHeightBias: null, skyLightFraction: 0, marginLobes: 0, marginLobeDepth: 0.5, padSinusDeg: null, corollaCup: 0, petalApexShape: 0, floatingLeafFraction: 0, rosetteInnerDeg: null, rosetteOuterDeg: null, unitArcDeg: 360, unitSplay: 0.86, unitAlong: 0.48, tendrilProb: 0, tendrilLength: 0.6, tendrilCoils: 4, nodeSheathLength: 0, nodeSheathExtent: 1, leafSheathLength: 0, sheathColor: '#b8a46a', midribRadius: 0, midribColor: null, furledLeaves: 0, deadLeafCollapse: 0, suckerCount: 0, suckerEmergence: 0.4, suckerInterval: 0.2, suckerSpacing: 2.2, suckerLeanDeg: 12, pitcherHood: 0, pitcherWing: 0, pitcherLip: 0, aerialRootSpread: null, labellumScale: null, labellumColor: null, corollaTubeWidth: 1, fruitBluntness: null, petalCurl: 0, pitcherMouthSlope: 0, leafSizeApical: 1, inflHeightMin: 0,
  lightExtinction: 0.5, headLeaves: 0, headElongation: 1, headWrapDeg: 160, headPeel: 0.3, headBlanch: 0.6, pipeModel: 'leaf_area', woodAreaPerLeafArea: 0.0002, disusedPipesPerYear: 0.13,
  needlesPerM: 600, needleAngleDeg: 55, fascicleSize: 1, needleSegmentLength: 0.05,
  // Clumping index (Nilson's Omega, 0-1): how much of its foliage's area a shoot's shade
  // counts. 1 = leaves spread at random; conifer shoots, their needles packed round the
  // stem and shading one another, about 0.4-0.6.
  clumpingIndex: 1,
  shortShootFraction: 0, shortShootLeaves: 5, shortShootLengthFrac: 0.2, shortShootAngleDeg: 50, shortShootLeafAngleDeg: 60,
  spineCount: 5, spineSpreadDeg: 49.46, centralSpineCount: 0, centralSpineSpreadDeg: 20, centralSpineLength: 1.6,
  spineLengthJitter: 0.0, spineWidth: 0.067, areoleSize: 0.0, phenologySpread: 0.0, subPinnaePairs: 5, subunitCount: 22, rayCount: 12, capitulumRadius: null, rayLengthRatio: 2.2,
  palmateSpreadDeg: 65.89, maxInflorescences: null, flowersPerApex: 1, apexFlowerAngleDeg: 55, apexFlowerTiltDeg: 0, apexFlowerProb: 0.48,
  // Colours that were constants (presets can now set them)
  barkColor: '#573d2b', deadBarkColor: '#757066', stemGreenColor: '#387a38', velamenColor: '#9ead8f',
  leafSpringColor: '#479e38', leafSummerColor: '#29702b', leafAutumnColor: '#d1611c', variegationColor: '#dbe6a3',
  spineColor: '#d6cca8', centralSpineColor: '#6b5644', areoleColor: '#9a917f', calyxColor: '#387529', stalkColor: '#477a33',
  floralCenterColor: '#f2c72e', discColor: '#8c521a', rayColor: '#f5ad1f',
  spikeletColor: '#c7c28f', spikeletRipeColor: '#d9b870',
  camDist: 10.5, camTargetY: 3.1
};

// The example presets: src/verdant-presets.js (PRESET_PARAMS; PRESETS there is their flat form)


// =========================================================================
// 4. GENERALIZED BOTANICAL GENERATOR (SPECIES-AGNOSTIC REFERENCE CORE)
// =========================================================================
// Keys whose flat value is Order 0's while higher orders derive their own from it,
// unless perOrder sets them.
const LATERAL = {
  gravTrop: (c) => (c.gravTrop < -0.5 ? c.gravTrop * 0.95 : c.gravTrop * 0.45),
};
// The values order k grows with, before the generator derives the ones left null (its
// AUTO rules): the flat parameters, perOrder[0..k] on top (each entry holds for its order
// and the orders above), and for a lateral the LATERAL rules where perOrder doesn't set
// those keys. (Also what tools/params_roundtrip.js compares.)
function orderSettings(cfg, k) {
  const c = { ...cfg }, set = new Set();
  for (let j = 0; j <= k; j++) {
    const o = (cfg.perOrder || [])[j];
    if (o) for (const key of Object.keys(o)) { c[key] = o[key]; set.add(key); }
  }
  if (k > 0) for (const key of Object.keys(LATERAL)) if (!set.has(key)) c[key] = LATERAL[key](cfg);
  // Old key names (rad/m noise amplitude) still load; a negative nutation means auto
  if (c.noiseAmp != null) c.nutationDegPerM = c.noiseAmp * 180 / Math.PI;
  if (c.noiseWavelength != null) c.nutationWavelength = c.noiseWavelength;
  if (c.nutationDegPerM != null && c.nutationDegPerM < 0) c.nutationDegPerM = null;
  return c;
}

// hooks (optional): { onPass(name, fraction) }, called as each pass starts (fraction: of
// the expected work, from a profile of the oak). It can't change the plant.
// Twig clusters (cfg.clusterSizeRatio > 0; PLAN §5.6): the plant's small subtrees are
// replaced by instances of templates baked from a reference tree of the same settings
// (a fixed seed, the age rounded to clusterAgeStep), so every seed shares them. The pool
// is built here, before the plant, and kept for the next plants of the same settings.
const CLUSTER_REF_SEED = 0x5EEDC1;
const clusterPools = new Map();   // settings (JSON) -> pool; the last few
// The plant's year: the old stages (stalk 0, bud 0.08, full bloom 0.34, wilted 0.60,
// ripe 0.82) put on the year by the growth dates, piecewise: a flower lasts
// floweringTime (bud to wilted, about full bloom); the fruit swells from the wilt to
// ripeTime; the stalk grows in the half of floweringTime before the bud. yr(stage) is
// a stage's time in this year's cycle, stageAt(t) its inverse;
// spread(dph) a site's own offset (phenologySpread, in stages) as a time shift.
const STAGE_KNOTS = [0, 0.08, 0.34, 0.60, 0.82];
function plantYear(cfg) {
  const bloomT = cfg.bloomTime, ripeT = Math.max(cfg.ripeTime, cfg.bloomTime + 0.02);
  const F = clamp(cfg.floweringTime, 0.005, 1.6 * (ripeT - bloomT));
  const T = [bloomT - F, bloomT - 0.5 * F, bloomT, bloomT + 0.5 * F, ripeT], S = STAGE_KNOTS, n = S.length - 1;
  const seg = (xs, x) => { let i = 0; while (i < n - 1 && x > xs[i + 1]) i++; return i; };
  const yr = (st) => { const i = seg(S, st); return T[i] + (st - S[i]) * (T[i + 1] - T[i]) / (S[i + 1] - S[i]); };
  const stageAt = (t) => { const i = seg(T, t); return clamp(S[i] + (t - T[i]) * (S[i + 1] - S[i]) / (T[i + 1] - T[i]), 0, 1); };
  const rate = (0.82 - 0.34) / (ripeT - bloomT);   // (stages a year, bloom to ripe: the spread's scale)
  return { bloomT, ripeT, yr, stageAt, spread: (dph) => dph / rate };
}
// A leaf blade (or lamina) as mesh: rows along its midrib, bent step by step (arch,
// young curl, gravity, buoyancy), columns across; X is its context (generatePlant's
// leaf settings and buffers, or a parametric-organ evaluator's).
// A tube along pts (5 sides, frames carried along by parallel transport) into buf
function polyTube(buf, pts, r0, r1, col, w, ord, ao, windFade = true) {
  if (pts.length < 2) return;
  const sides = 5, stride = sides + 1, baseV = buf.count, last = pts.length - 1;
  let prevD = V3.norm(V3.sub(pts[1], pts[0])), n = initNormal(prevD);
  for (let i = 0; i <= last; i++) {
    const t = i / last;
    const tan = V3.norm(V3.sub(pts[Math.min(last, i + 1)], pts[Math.max(0, i - 1)]));
    n = transport(prevD, n, tan); prevD = tan;
    const b = V3.cross(tan, n), r = mix(r0, r1, t);
    for (let j = 0; j <= sides; j++) {
      const th = (j / sides) * Math.PI * 2, nr = V3.add(V3.scale(n, Math.cos(th)), V3.scale(b, Math.sin(th)));
      buf.vert(V3.addS(pts[i], nr, r), nr, j / sides, t, col, windFade ? [w[0], w[1] * t, w[2]] : w, ord, ao);
    }
  }
  for (let i = 0; i < last; i++) for (let j = 0; j < sides; j++) {
    const a = baseV + i * stride + j, b = a + stride;
    buf.quad(a, a + 1, b, b + 1);
  }
}

// A frond (pinnate leaf): a bare stipe (petioleRatio), then a rachis bearing pinnae in
// pairs (bipinnate with compoundOrder 2), each pinna a blade (bladeMesh). Module level,
// as bladeMesh: a parametric organ's evaluator runs the same code.
function frondMesh(X, baseP, outDir, sideHint, sz, windW, ord, arch, colTint) {
  const { L, LEAF_FLOOR, baseLeafCol, heightOf, leafAgeNow, leafRNG, leaves, liftTo, lightAt, s_g, vernCoil } = X;
  // A frond: a bare stipe (petioleRatio), then a rachis bearing pinnae in pairs
  // (bipinnate with compoundOrder 2). Pinnae leave at pinnaAngleDeg to the rachis,
  // swept toward the tip near the apex (pinnaApexSweepDeg) and drooping below the
  // frond's plane (pinnaDroopDeg). A young frond (leafAgeNow < 1) is smaller and
  // rolled into a crozier toward its upper face (circinate vernation).
  const pairs = clamp(Math.round(L.pinnaePairs), 1, 60);
  const isBipinnate = Math.round(L.compoundOrder || 1) >= 2;
  const ageF = clamp(leafAgeNow, 0, 1);
  const stipe = clamp(L.petioleRatio, 0, 0.8);
  const nSeg = Math.max(pairs + 2, Math.ceil(pairs / Math.max(0.2, 1 - stipe)));
  const du = 1 / nSeg, ds = sz * du;
  const pinFrac = (L.pinnaLengthFrac > 0 ? L.pinnaLengthFrac : (isBipinnate ? 0.30 : 0.24)) * Math.pow(ageF, 1.5);
  const coil = (1 - ageF) * L.circinateCoil + vernCoil;
  let p = [...baseP], d = V3.norm(outDir);
  // up is the frond's upper (adaxial) face; a positive arch bends away from it
  let side = V3.scale(V3.norm(V3.perp(sideHint, d)), -1);
  if (V3.len(side) < 1e-4) side = initNormal(d);
  let up = V3.norm(V3.cross(side, d));
  const rachis = [[...p]];
  let stipeEnd = 0, k = 0;
  const pinAo = clamp(lightAt(baseP), 0.22, 1.0);

  for (let si = 0; si < nSeg; si++) {
    const u = (si + 0.5) * du, span = Math.max(0.05, 1 - stipe);
    const lu = (u - stipe) / span;   // along the blade
    const lu1 = ((si + 1) * du - stipe) / span;
    {
      // pinnae spaced evenly along the blade: the pairs that fall in this segment
      while (k < pairs && (k + 0.5) / pairs < lu1) {
        const pu = (k + 0.5) / pairs;
        k++;
        const env = Math.sin(Math.pow(pu, 0.65) * Math.PI);
        const pLen = sz * pinFrac * env;
        // (too small to show yet: its draws taken all the same, so the pinnae after it
        // draw what they do at every age: a parametric frond)
        if (pLen < 0.006) { leafRNG.signed(); for (let b = 0; b < (isBipinnate ? 4 * Math.max(1, Math.round(L.subPinnaePairs)) : 2); b++) leafRNG.range(0, Math.PI * 2); continue; }
        const angB = deg2rad(L.pinnaAngleDeg) - deg2rad(L.pinnaApexSweepDeg) * clamp((pu - 0.55) / 0.45, 0, 1);
        const droop = deg2rad(L.pinnaDroopDeg);
        const tint = colTint * (1 + 0.06 * leafRNG.signed());
        for (const sign of [-1, 1]) {
          let pDir = V3.norm(V3.add(V3.scale(side, sign * Math.sin(angB)), V3.scale(d, Math.cos(angB))));
          pDir = V3.norm(V3.add(V3.scale(pDir, Math.cos(droop)), V3.scale(up, -Math.sin(droop))));
          const pSide = V3.norm(V3.cross(up, pDir));
          if (isBipinnate) {
            const subPairs = Math.max(1, Math.round(L.subPinnaePairs));
            for (let sk = 0; sk < subPairs; sk++) {
              const su = (sk + 0.5) / subPairs;
              const sp = V3.addS(p, pDir, su * pLen);
              const sLen = pLen * 0.32 * Math.sin(su * Math.PI);
              for (const ss of [-1, 1]) {
                const sd2 = V3.norm(V3.add(V3.scale(pSide, ss * 0.85), V3.scale(pDir, 0.52)));
                if (X.onPinna) X.onPinna(k - 1, sign, sk, ss);
                bladeMesh(X, sp, sd2, V3.norm(V3.cross(up, sd2)), sLen, sLen * L.laminaAspect, arch * 0.2, 0, 0, 0, windW, ord, tint);
              }
            }
          } else {
            if (X.onPinna) X.onPinna(k - 1, sign, 0, 0);
            bladeMesh(X, p, pDir, pSide, pLen, pLen * L.laminaAspect, arch * 0.35, 0, 0, 0, windW, ord, tint);
          }
        }
      }
    }
    if (lu <= 0) stipeEnd = rachis.length;
    // Arch away from the upper face; a crozier coils toward it, tightest at the tip
    const bend = arch * ageF * du - coil * Math.pow(u, 2.2) * du * 3.0 + s_g * L.sag * 0.35 * ds * ageF;
    const nextD = V3.norm(V3.add(d, V3.scale(up, -bend)));
    side = V3.norm(V3.perp(side, nextD));
    up = V3.norm(V3.cross(side, nextD));
    d = nextD;
    p = V3.addS(p, d, ds);
    if (heightOf(p) < LEAF_FLOOR) p = liftTo(p, LEAF_FLOOR);
    rachis.push([...p]);
  }
  // Stipe (browner) and rachis
  const rachisR = Math.max(0.0015, sz * L.rachisRadiusFrac);
  // pinnaTerminal: an odd-pinnate leaf ends in a leaflet (rose, bean, tomato)
  if (L.pinnaTerminal && !isBipinnate) {
    const tLen = sz * pinFrac * 1.15;
    if (tLen > 0.006) { if (X.onPinna) X.onPinna(-1, 0, 0, 0); bladeMesh(X, p, d, V3.norm(V3.cross(up, d)), tLen, tLen * L.laminaAspect, arch * 0.35, 0, 0, 0, windW, ord, colTint); }
    else leafRNG.range(0, Math.PI * 2);   // (its draw all the same, as a pinna's)
  }
  const green = V3.scale(baseLeafCol, 0.8);
  if (stipeEnd > 0) {
    polyTube(leaves, rachis.slice(0, stipeEnd + 1), rachisR * 1.15, rachisR, V3.lerp(green, hexRgb(L.stipeColor), 0.6), windW, ord, pinAo);
  }
  polyTube(leaves, rachis.slice(stipeEnd), rachisR, rachisR * 0.35, green, windW, ord, pinAo);
}

// (a petiole: a quadratic arc with a little rise, as a 5-sided tube)
function leafTube(leaves, p0, p1, r0, r1, col, w, ord, ao) {
  const segs = 5, sides = 5, stride = sides + 1, baseV = leaves.count;
  const mid = V3.add(V3.lerp(p0, p1, 0.5), [0, V3.len(V3.sub(p1, p0)) * 0.08, 0]);
  let prevD = V3.norm(V3.sub(mid, p0)), n = initNormal(prevD);
  for (let i = 0; i <= segs; i++) {
    const t = i / segs, it = 1 - t;
    const pt = [it * it * p0[0] + 2 * it * t * mid[0] + t * t * p1[0], it * it * p0[1] + 2 * it * t * mid[1] + t * t * p1[1], it * it * p0[2] + 2 * it * t * mid[2] + t * t * p1[2]];
    const tan = V3.norm([2 * it * (mid[0] - p0[0]) + 2 * t * (p1[0] - mid[0]), 2 * it * (mid[1] - p0[1]) + 2 * t * (p1[1] - mid[1]), 2 * it * (mid[2] - p0[2]) + 2 * t * (p1[2] - mid[2])]);
    n = transport(prevD, n, tan); prevD = tan;
    const b = V3.cross(tan, n), r = mix(r0, r1, t);
    for (let j = 0; j <= sides; j++) {
      const th = (j / sides) * Math.PI * 2, nr = V3.add(V3.scale(n, Math.cos(th)), V3.scale(b, Math.sin(th)));
      leaves.vert(V3.addS(pt, nr, r), nr, j / sides, t, col, [w[0], w[1] * t, w[2]], ord, ao);
    }
  }
  for (let i = 0; i < segs; i++) for (let j = 0; j < sides; j++) {
    const a = baseV + i * stride + j, b = a + stride;
    leaves.quad(a, a + 1, b, b + 1);
  }
}
// a peltate blade (petioleInsertion > 0.32): its petiole, then the round pad on it
function peltateMesh(X, baseP, startDir, len, radPad, windW, ord, colTint = 1.0) {
  const { L, LEAF_FLOOR, baseLeafCol, heightOf, leafRNG, leaves, liftTo, lightAt, upAxis, varCol, waterY } = X;
  const ao = clamp(lightAt(baseP), 0.28, 1.0);
  let tip = V3.addS(baseP, startDir, len * Math.max(0.3, L.petioleRatio * 1.4));
  let isFloat = false;
  // floatingLeafFraction: of an emergent plant's leaves, this share lie on the water
  // (lotus: its first leaves float, later ones stand above)
  const floats = L.buoyancy > 0.2 || (waterY > 0.02 && L.floatingLeafFraction > 0 && leafRNG.next() < L.floatingLeafFraction);
  if (waterY > 0.02 && floats) {
    tip = [baseP[0] + startDir[0] * len * 0.65, waterY + 0.008 + leafRNG.range(-0.004, 0.012), baseP[2] + startDir[2] * len * 0.65];
    isFloat = true;
  } else if (waterY > 0.02 && L.buoyancy <= 0.2 && heightOf(tip) < waterY + 0.05 * len) {
    // Emergent (buoyancy low, as lotus): the petiole holds the blade above the water,
    // each at its own height, 5-55% of the leaf's length over the surface
    const h = waterY + len * leafRNG.range(0.05, 0.55) - heightOf(tip);
    tip = V3.addS(tip, upAxis, h);
  }
  leafTube(leaves, baseP, tip, 0.011, 0.008, V3.scale(baseLeafCol, 0.85), windW, ord, ao);

  // A peltate blade turns its face up (toward the sky) on the bend at the petiole's top
  const padUp = isFloat ? [0, 1, 0] : (L.buoyancy <= 0.2 && waterY > 0.02)
    ? V3.norm(V3.add(V3.scale(startDir, 0.25), upAxis)) : V3.norm(V3.add(startDir, [0, 0.8, 0]));
  const refX = initNormal(padUp), refZ = V3.cross(padUp, refX);
  // Tessellation from the ruffle's frequency (8 samples a wave), so the rim's waves
  // don't alias into spikes; marginRuffleCycles waves round the rim (default 9)
  const rufCyc = L.marginRuffleCycles != null ? Math.max(0, L.marginRuffleCycles) : 9;
  const fine = L.marginRuffle > 0.05;
  const rings = fine ? 6 : 4, segs = fine ? Math.min(160, Math.max(20, Math.ceil(rufCyc * 8))) : 20;
  const stride = segs + 1, baseV = leaves.count;
  const cIn = V3.scale(baseLeafCol, colTint * 0.92), cOut = V3.scale(baseLeafCol, colTint * 1.10);
  const notchAz = leafRNG.range(0, Math.PI * 2);

  for (let r = 0; r <= rings; r++) {
    const ru = r / rings;
    for (let j = 0; j <= segs; j++) {
      const frac = j / segs;
      // padSinusDeg: the V-notch (sinus) cut to the petiole (water lilies); 0, an
      // entire round pad (lotus); null, the old fixed 0.16 rad notch
      const sin2 = L.padSinusDeg != null ? deg2rad(clamp(L.padSinusDeg, 0, 120)) * 0.5 : 0.08;
      const th = notchAz + mix(sin2, Math.PI * 2 - sin2, frac);
      const dirR = V3.add(V3.scale(refX, Math.cos(th)), V3.scale(refZ, Math.sin(th)));
      const ruf = L.marginRuffle * radPad * 0.16 * (ru * ru) * Math.sin(th * rufCyc);
      const cup = L.laminaCamber * radPad * 0.25 * (ru * ru);
      let pt = V3.add(V3.addS(tip, dirR, ru * radPad), V3.scale(padUp, cup + ruf));
      if (heightOf(pt) < LEAF_FLOOR) pt = liftTo(pt, LEAF_FLOOR);
      const vn = V3.norm(V3.lerp(V3.add(padUp, V3.scale(dirR, -L.laminaCamber * 0.4 * ru)), [0, 1, 0], L.normalBias));
      let col = V3.lerp(cIn, cOut, ru);
      if (L.variegation > 0.02 && ru > 0.72) col = V3.lerp(col, varCol, L.variegation * (ru - 0.72) * 3.2);
      leaves.vert(pt, vn, frac, ru, col, [windW[0] * (isFloat ? 0.15 : 1), windW[1] * (isFloat ? 0.2 : 1), windW[2]], ord, ao);
    }
  }
  for (let r = 0; r < rings; r++) for (let j = 0; j < segs; j++) {
    const a = baseV + r * stride + j, b = a + stride;
    leaves.quad(a, a + 1, b, b + 1);
  }
  X.counted();
}

// Sheaths: a sleeve round an axis (emitSleeve)
function sleeveMesh(leaves, pos, dir, nrm, r0, r1, len, az, arc, col, wind, ord, ao, grad = [0.9, 1.08]) {
  const rings = 5, segs = Math.max(6, Math.ceil(16 * arc / (Math.PI * 2))), stride = segs + 1, baseV = leaves.count;
  for (let i = 0; i <= rings; i++) {
    const t = i / rings, r = mix(r0, r1, t * t), c = V3.scale(col, mix(grad[0], grad[1], t));
    const ctr = V3.addS(pos, dir, len * t);
    for (let j = 0; j <= segs; j++) {
      const a = az + (j / segs - 0.5) * arc, rad = V3.rotAxis(nrm, dir, a);
      leaves.vert(V3.addS(ctr, rad, r), rad, j / segs, t, c, [wind[0], clamp(wind[1] + t * 0.2, 0, 1), wind[2]], ord, ao);
    }
  }
  for (let i = 0; i < rings; i++) for (let j = 0; j < segs; j++) {
    const a = baseV + i * stride + j, b = a + stride;
    leaves.quad(a, b, a + 1, b + 1);
  }
}
// A crown leaf's sheath (leafSheathLength): down the stem from the crown for sl,
// following the stem's nodes N (its curve and girth), over 1.7 pi round it at az
function sheathMesh(leaves, N, sl, f, az, col) {
  let left = sl;
  for (let j = N.length - 1; j > 0 && left > 1e-4; j--) {
    const hi = N[j], lo = N[j - 1], seg = V3.len(V3.sub(hi.pos, lo.pos));
    if (seg < 1e-6) continue;
    const use = Math.min(seg, left), t0 = 1 - use / seg;   // the part of this internode it covers
    const base = V3.lerp(lo.pos, hi.pos, t0), d = V3.norm(V3.sub(hi.pos, lo.pos));
    const r0 = mix(lo.radius, hi.radius, t0) * f, r1 = hi.radius * f * (j === N.length - 1 ? 1.12 : 1);
    const g0 = mix(1.08, 0.9, (left - use * 0) / sl), g1 = mix(1.08, 0.9, (left - use) / sl);
    sleeveMesh(leaves, base, d, hi.normal, r0, r1, use, az, Math.PI * 1.7, col, hi.wind, 1, hi.ao, [g1, g0]);
    left -= use;
  }
}
// (while a leaf template is made: its longest blade, a compound leaf's longest leaflet)
let bladeLenMax = null;
function bladeMesh(X, baseP, startDir, sideHint, len, maxHalfW, archAmt, camberAmt, ruffleAmt, petRatio, windW, ord, colTint = 1.0) {
  if (bladeLenMax) bladeLenMax.v = Math.max(bladeLenMax.v, len);
  const { L, LEAF_FLOOR, abaxCol, alongSubstrate, baseLeafCol, bladeLod, gravDir, heightOf, leafRNG, leaves, liftTo, lightAt, peakPow, s_g, upAxis, vFoldRad, varCol, vernCoil, waterY } = X;
  if (L.petioleInsertion > 0.32 && L.leafComplexity === 'simple') {
    peltateMesh(X, baseP, startDir, len, maxHalfW * 0.58, windW, ord, colTint);
    return;
  }
  // X.furl (0..1): a leaf still rolled up (convolute vernation, rosette.furledLeaves),
  // drawn as a tight tube tapering to a point; X.wilt (0..1): a dead leaf collapsing
  // (rosette.deadLeafCollapse01), folded shut along its midrib and shrunk across
  const furl = clamp(X.furl || 0, 0, 1), wilt = clamp(X.wilt || 0, 0, 1);
  if (wilt > 0) { maxHalfW *= 1 - 0.55 * wilt; }
  const vFoldUse = wilt > 0 ? mix(vFoldRad, 1.35, wilt) : vFoldRad;
  const closure = furl > 0 ? Math.max(clamp(L.laminaClosure || 0, 0, 1), 0.97) : clamp(L.laminaClosure || 0, 0, 1);
  const thick = Math.max(0, L.laminaThickness || 0);
  const isTubular = closure > 0.12;
  const isVolumetric = thick > 0.002 && !isTubular;
  // Rows along the blade: enough for its bending, and from the margin's own
  // frequencies (8 samples a ruffle wave, 4 a tooth) so ruffle and teeth don't alias;
  // tears need rows to fall between. marginRuffleCycles: waves along each margin
  // (default 22/2pi, about 3.5); marginTeeth: teeth along the lamina (default 10).
  const rufCyc = L.marginRuffleCycles != null ? Math.max(0, L.marginRuffleCycles) : 22 / (Math.PI * 2);
  const teeth = L.marginTeeth != null ? Math.max(1, L.marginTeeth) : 10;
  const nTears = isTubular || isVolumetric || bladeLod > 0 ? 0 : Math.max(0, Math.round(L.laminaTears || 0));
  // (a parametric organ has the rows of its curliest age, X.coilRows: the same at every age)
  let segs = (ruffleAmt > 0.08 || Math.abs(archAmt) > 0.7 || Math.max(vernCoil, X.coilRows || 0) > 0.2 || L.marginSerration > 0.05 || isTubular) ? 10 : 6;
  if (ruffleAmt > 0.05) segs = Math.max(segs, Math.ceil(rufCyc * 8));
  if (L.marginSerration > 0.01) segs = Math.max(segs, Math.ceil(teeth * 4 / Math.max(0.05, 1 - petRatio)));
  if (L.laminaApexShape > 0.05 || L.laminaBaseShape > 0.05) segs = Math.max(segs, 12);
  const lobes = isTubular ? 0 : Math.max(0, Math.round(L.marginLobes || 0));
  if (lobes > 0) segs = Math.max(segs, Math.ceil(lobes * 6 / Math.max(0.05, 1 - petRatio)));
  if (nTears > 0) segs = Math.max(segs, Math.ceil((nTears + 1) * 3 / Math.max(0.05, 1 - petRatio)));
  // Fenestration (laminaHoles a side, in a row between midrib and margin, each
  // laminaHoleSize of the room it has): holes are grid cells left out, so the grid
  // needs rows and columns to cut them from
  const nHoles = isTubular || isVolumetric || bladeLod > 0 ? 0 : Math.max(0, Math.round(L.laminaHoles || 0));
  if (nHoles > 0) segs = Math.max(segs, Math.ceil(nHoles * 9 / Math.max(0.05, 1 - petRatio)));
  segs = Math.min(96, bladeLod > 0 ? Math.max(2, BLADE_LOD_ROWS[bladeLod]) : 96, segs);
  // (the coarsest level a kite: two rows, the margins only, no midrib: two triangles)
  const cols = isTubular ? 9 : nHoles > 0 ? 25 : nTears > 0 ? 9 : bladeLod >= 4 ? 2 : bladeLod >= 2 ? 3 : ((camberAmt !== 0 || ruffleAmt > 0.05 || isVolumetric) ? 5 : 3);
  const halfC = (cols - 1) / 2;
  const du = 1 / segs, ds = len * du;
  let p = [...baseP], d = V3.norm(startDir);
  // up is the blade's upper (adaxial) face, toward the axis and the sky for leaves on
  // stems and rosettes; a positive arch bends the tip away from it (it was the other
  // way: arched leaves curled in and up, and the lettuce's inward curl opened out)
  let side = V3.scale(V3.norm(V3.perp(sideHint, d)), -1);
  if (V3.len(side) < 1e-4) side = initNormal(d);
  let up = V3.norm(V3.cross(side, d));

  const baseV = leaves.count;
  const ao = clamp(lightAt(baseP), 0.22, 1.0);
  const col0 = V3.scale(baseLeafCol, colTint * 0.88);
  const col1 = V3.scale(baseLeafCol, colTint * 1.12);
  const rufflePhase = leafRNG.range(0, Math.PI * 2);
  if (X.onBlade) X.onBlade(rufflePhase, segs, cols);   // (recording a parametric organ)
  const phiMax = mix(0.01, Math.PI, closure);
  const rows = [];
  const tearRows = [];
  const tubeRows = [];
  // petioleThickness (x leaf length): the petiole drawn as a round stalk this thick
  // instead of a flat strip in the blade's plane (a thread seen edge-on)
  const petTube = !isTubular && !isVolumetric && petRatio > 0.01 && L.petioleThickness > 0, petC = [];
  const inPet = (s) => petTube && (s + 1) * du <= petRatio + 1e-9;
  const midPts = [];   // the midline, row by row (the midrib runs along it)
  const midR = !isTubular && L.midribRadius > 0 ? L.midribRadius * len : 0;

  for (let s = 0; s <= segs; s++) {
    const u = s * du;
    let hw, lu = 0;
    if (u < petRatio && petRatio > 0.01) {
      hw = Math.max(0.0015, maxHalfW * 0.045);   // the petiole: ~1.5 cm across on a 45 cm leaf
    } else {
      lu = clamp((u - petRatio) / Math.max(0.05, 1 - petRatio), 0, 1);
      let env = isTubular && closure > 0.72 && !furl
        ? mix(0.24, 1.0, Math.sin(Math.pow(lu, peakPow) * Math.PI * 0.78))
        : Math.sin(Math.pow(lu, peakPow) * Math.PI);
      // Outline: laminaApexShape / laminaBaseShape 0 taper to a point (acute), 1 round
      // off bluntly (obtuse, truncate: banana, oblong leaves), by flattening the
      // envelope on that side of its widest point
      if (!isTubular) {
        const tw = Math.pow(lu, peakPow), sh = tw > 0.5 ? L.laminaApexShape : L.laminaBaseShape;
        // (the ends stay closed: sin(pi) ~ 1e-16 raised to a power < 1 would leave a sliver)
        if (sh > 0.001) env = env > 1e-9 ? Math.pow(env, 1 - 0.85 * clamp(sh, 0, 1)) : 0;
      }
      hw = maxHalfW * env;
      // Lobed margin: marginLobes rounded lobes a side, the sinuses between them cutting
      // marginLobeDepth of the way to the midrib (oak, maple-like pinnate lobing)
      if (lobes > 0) {
        const sn = Math.abs(Math.sin(Math.PI * lobes * lu));
        hw *= 1 - clamp(L.marginLobeDepth, 0, 0.95) * Math.pow(1 - sn, 2.2);
      }
      if (L.marginSerration > 0.01) {
        hw *= 1 + L.marginSerration * Math.pow(Math.abs(Math.sin(lu * Math.PI * teeth)), 2.6) * Math.sin(lu * Math.PI);
      }
    }

    const cRow = V3.lerp(col0, col1, u);
    if (petTube && u <= petRatio + du) petC.push({ p: [...p], side: [...side], up: [...up], u });
    const rowPts = [];
    if (midR > 0) midPts.push(V3.addS(p, up, -0.35 * midR));
    // (a furled leaf is rolled several turns: its tube is narrower than one turn's)
    const furlR = 1 / (1 + 2.2 * furl);
    if (isTubular) tubeRows.push({ p: [...p], d: [...d], side: [...side], up: [...up], r: Math.max(0.003, hw / phiMax * furlR), u });
    for (let ci = 0; ci < cols; ci++) {
      const x = (ci - halfC) / halfC;
      const ax = Math.abs(x);
      let pt, rawN;
      if (isTubular) {
        const arcR = Math.max(0.003, hw / phiMax * furlR);
        const phi = x * phiMax;
        const lipFlare = (closure > 0.7 && s === segs && !furl) ? 1.14 : 1.0;
        const dx = Math.sin(phi) * arcR * lipFlare;
        const dy = (1 - Math.cos(phi)) * arcR * lipFlare;
        pt = V3.add(V3.addS(p, side, dx), V3.scale(up, dy));
        rawN = V3.norm(V3.add(V3.scale(side, Math.sin(phi)), V3.scale(up, -Math.cos(phi))));
      } else {
        const vLift = Math.sin(vFoldUse) * hw * ax;
        const cupLift = camberAmt * hw * 0.55 * (x * x);
        const ruf = ruffleAmt * hw * 0.34 * (x * x) * Math.pow(u, 0.7) * Math.sin(u * 22 + rufflePhase + x * 1.6);
        pt = V3.add(V3.addS(p, side, x * hw * Math.cos(vFoldUse)), V3.scale(up, vLift + cupLift + ruf));
        rawN = V3.norm(V3.add(up, V3.scale(side, -x * (Math.sin(vFoldUse) + camberAmt * 0.5))));
      }
      if (heightOf(pt) < LEAF_FLOOR) pt = liftTo(pt, LEAF_FLOOR);
      const vn = V3.norm(V3.lerp(rawN, [0, 1, 0], isTubular ? L.normalBias * 0.25 : L.normalBias));
      let cVert = cRow;
      if (L.variegation > 0.01) {
        const varMask = isTubular ? clamp((u - 0.65) * 3.0, 0, 1) : clamp((ax - 0.52) * 2.2, 0, 1);
        cVert = V3.lerp(cVert, isTubular ? abaxCol : varCol, L.variegation * varMask);
      }
      if (nTears > 0 || nHoles > 0) tearRows.push({ pt, vn, x, u, hw, up: [...up], col: cVert });
      else leaves.vert(pt, vn, ci / (cols - 1), u, cVert, [windW[0], clamp(windW[1] + u * 0.5, 0, 1), windW[2]], ord, ao);
      if (isVolumetric) rowPts.push({ pt, x, u, lu, up: [...up], side: [...side] });
    }
    if (isVolumetric) rows.push(rowPts);

    if (s === segs) break;
    // laminaBendDeg: the blade sets off from the petiole's top bent down (away from its
    // upper face) by this angle, at the joint (geniculum): a stalk that rises, a blade
    // that hangs from it, facing out
    if (L.laminaBendDeg && petRatio > 0.01 && u < petRatio && (s + 1) * du >= petRatio) {
      const ba = deg2rad(L.laminaBendDeg);
      d = V3.norm(V3.add(V3.scale(d, Math.cos(ba)), V3.scale(up, -Math.sin(ba))));
      side = V3.norm(V3.perp(side, d));
      up = V3.norm(V3.cross(side, d));
    }
    const intrinsicBend = (archAmt + vernCoil * Math.pow(u, 1.5)) * du;
    const gravBend = s_g * L.sag * 0.42 * ds;
    let fBend = V3.add(V3.scale(up, -intrinsicBend), V3.scale(V3.perp(gravDir, d), gravBend));
    if (waterY > 0.02 && p[1] < waterY) {
      fBend = V3.add(fBend, V3.scale(V3.perp([0, 1, 0], d), s_g * L.buoyancy * 1.2 * ds));
    }
    const fm = V3.len(fBend);
    if (fm > 1e-5) {
      const ang = Math.min(0.62, fm);
      const nextD = V3.norm(V3.add(V3.scale(d, Math.cos(ang)), V3.scale(V3.scale(fBend, 1 / fm), Math.sin(ang))));
      side = V3.norm(V3.perp(side, nextD));
      up = V3.norm(V3.cross(side, nextD));
      d = nextD;
    }
    p = V3.addS(p, d, ds);
    // A blade that reaches the ground lies along it instead of passing through
    if (heightOf(p) < LEAF_FLOOR) {
      p = liftTo(p, LEAF_FLOOR);
      if (V3.dot(d, upAxis) < 0) {
        d = alongSubstrate(d, 0);
        side = V3.norm(V3.perp(side, d));
        up = V3.norm(V3.cross(side, d));
      }
    }
  }

  // pitcherMouthSlope (x mouth diameter): the mouth cut obliquely, low on the fused
  // seam side and high under the hood. A point at fraction f of the way round from the
  // hood line to the seam moves back down the tube by f x the cut, fading out over
  // twice the cut's length so no rows cross.
  const slopeCut = isTubular && closure > 0.7 && L.pitcherMouthSlope > 0 && tubeRows.length > 1
    ? 2 * tubeRows[tubeRows.length - 1].r * 1.14 * clamp(L.pitcherMouthSlope, 0, 1.5) : 0;
  const slopeFade = Math.min(2 * slopeCut, 0.8 * segs * ds);
  const mouthBack = (s, f) => slopeCut > 0 ? f * slopeCut * Math.max(0, 1 - (segs - s) * ds / slopeFade) : 0;
  if (slopeCut > 0 && nTears === 0 && nHoles === 0) {
    for (let si = 0; si <= segs; si++) for (let ci = 0; ci < cols; ci++) {
      const phi = ((ci - halfC) / halfC) * phiMax, back = mouthBack(si, (1 - Math.cos(phi)) / 2);
      if (back <= 0) continue;
      const k = (baseV + si * cols + ci) * 3, d = tubeRows[si].d;
      leaves.pos[k] -= d[0] * back; leaves.pos[k + 1] -= d[1] * back; leaves.pos[k + 2] -= d[2] * back;
    }
  }

  // Fenestration: grid cells left out, holes centred laminaHolePosition of the way
  // from midrib to margin, spaced evenly along the blade's middle 12-90%
  const hSize = clamp(L.laminaHoleSize, 0.05, 0.95);
  const inHole = (s, ci) => {
    if (nHoles === 0) return false;
    const lu = ((s + 0.5) * du - petRatio) / Math.max(0.05, 1 - petRatio);
    if (lu < 0.12 || lu > 0.9) return false;
    const x = Math.abs((ci + 0.5 - halfC) / halfC);
    const f = (lu - 0.12) / 0.78 * nHoles, k = Math.min(nHoles - 1, Math.floor(f));
    const dl = (f - (k + 0.5)) / (0.5 * hSize), dx = (x - clamp(L.laminaHolePosition, 0.1, 0.9)) / (0.22 * hSize);
    return dl * dl + dx * dx < 1;
  };
  if (nHoles > 0) {
    // Round the holes: a vertex of the kept blade lying inside a hole's ellipse moves
    // out onto its edge (its position read bilinearly off the unmoved grid)
    const hp = clamp(L.laminaHolePosition, 0.1, 0.9), aL = 0.5 * hSize * 0.78 / nHoles, aX = 0.22 * hSize;
    const pts0 = tearRows.map(r => r.pt);
    const at = (sf, cf) => {
      const s0 = clamp(Math.floor(sf), 0, segs - 1), c0 = clamp(Math.floor(cf), 0, cols - 2);
      const ts = clamp(sf - s0, 0, 1), tc = clamp(cf - c0, 0, 1);
      const P = (a, b) => pts0[(s0 + a) * cols + c0 + b];
      return V3.lerp(V3.lerp(P(0, 0), P(0, 1), tc), V3.lerp(P(1, 0), P(1, 1), tc), ts);
    };
    for (let sI = 0; sI <= segs; sI++) for (let ci = 0; ci < cols; ci++) {
      const used = [[-1, -1], [-1, 0], [0, -1], [0, 0]].some(([a, b]) => sI + a >= 0 && sI + a < segs && ci + b >= 0 && ci + b < cols - 1 && !inHole(sI + a, ci + b));
      if (!used) continue;
      const lu = (sI * du - petRatio) / Math.max(0.05, 1 - petRatio), x = (ci - halfC) / halfC;
      const f = (lu - 0.12) / 0.78 * nHoles, k = clamp(Math.floor(f), 0, nHoles - 1);
      const luC = 0.12 + (k + 0.5) * 0.78 / nHoles, sg = x < 0 ? -1 : 1;
      const dl = (lu - luC) / aL, dx = (Math.abs(x) - hp) / aX, d = Math.hypot(dl, dx);
      if (d >= 1 || d < 1e-3) continue;
      const lu2 = luC + (lu - luC) / d, x2 = sg * (hp + (Math.abs(x) - hp) / d);
      tearRows[sI * cols + ci].pt = at((lu2 * Math.max(0.05, 1 - petRatio) + petRatio) / du, x2 * halfC + halfC);
    }
  }
  if (nTears > 0) {
    // Tears along the veins (laminaTears per side, from the margin laminaTearDepth of
    // the way to the midrib): the lamina between two tears is its own strip, and each
    // strip's margin droops by its own amount (laminaTearDroop), so the tears open.
    // A vertex is emitted once per strip that uses it.
    const s0 = Math.min(segs - 1, Math.ceil(petRatio * segs) + 1);
    const tearAt = [[], []];
    for (let sd = 0; sd < 2; sd++) for (let k = 0; k < nTears; k++) {
      const f = (k + 0.5 + 0.6 * (hash32(sd, k, Math.floor(rufflePhase * 1e4)) / 4294967296 - 0.5)) / nTears;
      tearAt[sd].push(Math.min(segs - 1, s0 + Math.round(f * (segs - 1 - s0))));
    }
    const depth = clamp(L.laminaTearDepth, 0.05, 1), droop = L.laminaTearDroop, gap = clamp(L.laminaTearGap || 0, 0, 0.9);
    const stripOf = (sd, s) => tearAt[sd].reduce((n, t) => n + (t <= s ? 1 : 0), 0);
    const cache = new Map();
    const vtx = (s, ci, sd, k) => {
      const r = tearRows[s * cols + ci];
      const m = clamp((Math.abs(r.x) - (1 - depth)) / Math.max(1e-3, depth), 0, 1);
      const key = m > 0 ? (s * cols + ci) * 64 + sd * 32 + k : (s * cols + ci) * 64 + 63;
      let id = cache.get(key);
      if (id !== undefined) return id;
      const dk = m > 0 ? droop * (0.35 + 0.65 * (hash32(sd, k, 77, Math.floor(rufflePhase * 1e4)) / 4294967296)) : 0;
      let pt = V3.addS(r.pt, r.up, -dk * r.hw * m * m);
      // laminaTearGap: each strip narrows toward the margin, drawn in toward its own
      // middle, so a tear opens in the blade's plane as a wedge, widest at the margin
      // (an end strip keeps its end: only its side on a tear draws in)
      if (gap > 0 && m > 0) {
        const lo = k > 0 ? tearAt[sd][k - 1] : 0, hi = k < nTears ? tearAt[sd][k] : segs, c = (lo + hi) / 2;
        if ((s < c && k > 0) || (s > c && k < nTears)) {
          const c0 = Math.floor(c), c1 = Math.min(segs, c0 + 1);
          const pc = V3.lerp(tearRows[c0 * cols + ci].pt, tearRows[c1 * cols + ci].pt, c - c0);
          pt = V3.lerp(pt, V3.addS(pc, r.up, -dk * r.hw * m * m), gap * m);
        }
      }
      if (heightOf(pt) < LEAF_FLOOR) pt = liftTo(pt, LEAF_FLOOR);
      id = leaves.count;
      leaves.vert(pt, r.vn, ci / (cols - 1), r.u, r.col, [windW[0], clamp(windW[1] + r.u * 0.5, 0, 1), windW[2]], ord, ao);
      cache.set(key, id);
      return id;
    };
    for (let s = 0; s < segs; s++) {
      for (let ci = 0; ci < cols - 1; ci++) {
        if (inHole(s, ci) || inPet(s)) continue;
        const sd = ci < halfC ? 0 : 1, k = stripOf(sd, s);
        leaves.quad(vtx(s, ci, sd, k), vtx(s, ci + 1, sd, k), vtx(s + 1, ci, sd, k), vtx(s + 1, ci + 1, sd, k));
      }
    }
  } else {
    const vb = nHoles > 0 ? leaves.count : baseV;
    if (nHoles > 0) for (let i = 0; i < tearRows.length; i++) {
      const r = tearRows[i];
      leaves.vert(r.pt, r.vn, (i % cols) / (cols - 1), r.u, r.col, [windW[0], clamp(windW[1] + r.u * 0.5, 0, 1), windW[2]], ord, ao);
    }
    for (let s = 0; s < segs; s++) {
      for (let ci = 0; ci < cols - 1; ci++) {
        if (inHole(s, ci) || inPet(s)) continue;
        const a = vb + s * cols + ci, b = a + cols;
        leaves.quad(a, a + 1, b, b + 1);
      }
    }
  }

  if (petTube && petC.length > 1) {
    const pb = leaves.count, sides = 6, pcol = V3.scale(baseLeafCol, colTint * 0.85);
    for (const q of petC) {
      const r = 0.5 * L.petioleThickness * len * mix(1.15, 0.85, clamp(q.u / petRatio, 0, 1));
      for (let j = 0; j <= sides; j++) {
        const th = (j / sides) * Math.PI * 2, nr = V3.add(V3.scale(q.side, Math.cos(th)), V3.scale(q.up, Math.sin(th)));
        let pt = V3.addS(q.p, nr, r);
        if (heightOf(pt) < LEAF_FLOOR) pt = liftTo(pt, LEAF_FLOOR);
        leaves.vert(pt, nr, j / sides, q.u, pcol, [windW[0], clamp(windW[1] + q.u * 0.5, 0, 1), windW[2]], ord, ao);
      }
    }
    for (let i = 0; i < petC.length - 1; i++) for (let j = 0; j < sides; j++) {
      const a = pb + i * (sides + 1) + j, b = a + sides + 1;
      leaves.quad(a, a + 1, b, b + 1);
    }
  }
  // midribRadius (x leaf length): the midrib (costa) as a raised ridge along the
  // midline, petiole to tip, tapering, in midribColor (unset: the leaf's, paler); it
  // sits a little under the blade, so it stands out most on the lower face
  if (midR > 0 && midPts.length > 2) {
    const pts = midPts.slice(petTube ? Math.max(0, petC.length - 1) : 0), rM = midR;
    const mc = L.midribColor ? V3.scale(hexRgb(L.midribColor), colTint) : V3.lerp(V3.scale(baseLeafCol, colTint), linRgb(0.9, 0.92, 0.62), 0.45);
    polyTube(leaves, pts, rM, rM * 0.12, mc, [windW[0], clamp(windW[1] + 0.25, 0, 1), windW[2]], ord, ao);
  }

  // Pitcher parts on a closed tube (laminaClosure > 0.7). The tube is the blade rolled
  // round its midrib (the abaxial line at phi 0); the margins fuse along the adaxial
  // line opposite, facing the rosette's axis.
  if (isTubular && closure > 0.7 && tubeRows.length > 1) {
    const lipC = V3.lerp(abaxCol, col1, 0.25), hoodC = V3.lerp(col1, abaxCol, L.variegation);
    const mouth = tubeRows[tubeRows.length - 1], mR = mouth.r * 1.14;
    const mC = V3.addS(mouth.p, mouth.up, mR);   // the mouth's centre
    // pitcherWing (x tube radius): a fin (ala) along the fused adaxial line
    if (L.pitcherWing > 0) {
      const bw = leaves.count;
      for (let ti = 0; ti < tubeRows.length; ti++) {
        const tr = tubeRows[ti];
        const seam = V3.addS(V3.addS(tr.p, tr.up, 2 * tr.r), tr.d, -mouthBack(ti, 1));
        let wW = tr.r * L.pitcherWing * Math.sin(Math.min(1, tr.u * 1.15) * Math.PI * 0.95);
        if (wW < 1e-5) wW = 0;   // closed exactly (a sliver would survive the zero-area drop)
        const n = tr.side;
        leaves.vert(seam, n, 0, tr.u, col0, [windW[0], clamp(windW[1] + tr.u * 0.5, 0, 1), windW[2]], ord, ao);
        leaves.vert(V3.addS(seam, tr.up, wW), n, 1, tr.u, col1, [windW[0], clamp(windW[1] + tr.u * 0.5, 0, 1), windW[2]], ord, ao);
      }
      for (let i = 0; i < tubeRows.length - 1; i++) leaves.quad(bw + 2 * i, bw + 2 * i + 1, bw + 2 * i + 2, bw + 2 * i + 3);
    }
    // pitcherLip (x mouth radius): the peristome, a rolled rim round the mouth
    if (L.pitcherLip > 0) {
      const ring = [];
      for (let j = 0; j <= 16; j++) {
        const a = (j / 16) * Math.PI * 2;
        ring.push(V3.addS(V3.add(mC, V3.add(V3.scale(mouth.side, Math.sin(a) * mR), V3.scale(mouth.up, -Math.cos(a) * mR))), mouth.d, -mouthBack(tubeRows.length - 1, (1 - Math.cos(a)) / 2)));
      }
      const lr = mR * L.pitcherLip;
      polyTube(leaves, ring, lr, lr, lipC, [windW[0], clamp(windW[1] + 0.5, 0, 1), windW[2]], ord, ao, false);
    }
    // pitcherHood (x mouth diameter): an erect, rounded lid on the abaxial side of
    // the mouth, cupped toward it (operculum)
    if (L.pitcherHood > 0) {
      const hL = 2 * mR * L.pitcherHood, hW = mR * 1.15;
      const hd = V3.norm(V3.addS(mouth.d, mouth.up, 0.25)), hs = mouth.side, hu = V3.norm(V3.cross(hs, hd));
      const base = mouth.p, hRows = 6, hCols = 7, bh = leaves.count;
      for (let i = 0; i <= hRows; i++) {
        const t = i / hRows;
        const sn = Math.sin(Math.PI * (0.32 + 0.68 * t)), w = sn > 1e-6 ? hW * Math.pow(sn, 0.6) : 0;
        for (let j = 0; j < hCols; j++) {
          const x = (j / (hCols - 1)) * 2 - 1;
          // (hu points into the mouth: the edges curl toward it, so the lid is hollow
          // on the side over the mouth; its tip leans over the mouth)
          const pt = V3.add(V3.addS(base, hd, hL * t), V3.add(V3.scale(hs, x * w), V3.scale(hu, x * x * w * 0.35 + t * t * hL * 0.15)));
          leaves.vert(pt, hu, j / (hCols - 1), t, V3.lerp(hoodC, abaxCol, 0.8 * Math.pow(Math.abs(Math.sin(x * 7 + t * 3)), 6)), [windW[0], clamp(windW[1] + 0.5, 0, 1), windW[2]], ord, ao);
        }
      }
      for (let i = 0; i < hRows; i++) for (let j = 0; j < hCols - 1; j++) {
        const a = bh + i * hCols + j;
        leaves.quad(a, a + 1, a + hCols, a + hCols + 1);
      }
    }
  }

  // Closed plump abaxial (underside) shell for volumetric succulent blades (Aloe, Agave, Echeveria)
  if (isVolumetric) {
    const botV = leaves.count;
    for (let s = 0; s <= segs; s++) {
      const rRow = rows[s];
      for (let ci = 0; ci < cols; ci++) {
        const rp = rRow[ci];
        const depth = thick * Math.sin(Math.pow(rp.lu, 0.55) * Math.PI) * (1 - rp.x * rp.x);
        let bPt = V3.addS(rp.pt, rp.up, -depth);
        if (heightOf(bPt) < LEAF_FLOOR) bPt = liftTo(bPt, LEAF_FLOOR);
        const bN = V3.norm(V3.add(V3.scale(rp.up, -1), V3.scale(rp.side, rp.x * 0.75)));
        leaves.vert(bPt, bN, ci / (cols - 1), rp.u, V3.scale(abaxCol, colTint), [windW[0], clamp(windW[1] + rp.u * 0.5, 0, 1), windW[2]], ord, ao * 0.85);
      }
    }
    for (let s = 0; s < segs; s++) {
      for (let ci = 0; ci < cols - 1; ci++) {
        const a = botV + s * cols + ci, b = a + cols;
        leaves.quad(a, b, a + 1, b + 1);
      }
    }
  }
  X.counted();
}

// ---- Parametric organs (docs/parametric-organs.md) ----
// A mesh organ that changes with the plant's age is output as its inputs, each a + b x
// in the age fraction x = clamp(t / years, 0.08, 1), with its draws, instead of a mesh:
// evaluated at any time it is the organ a build at that age makes (bladeMesh, the same
// code). OrganSet (core form): { kind: 'blade', rows, cols, years, blade (the leaf
// settings bladeMesh reads), derived (peakPow, vFoldRad, varCol, abaxCol), coilK (young
// curl: (1 - x) coilK), coilRows, scene (s_g, gravDir, upAxis, waterY, floor), organs }.
// An organ: base [a3, b3], dir, side, len [a, b], aspect (width / len), arch,
// camber, ruffle, pet, wind, ord, tint, col (keyed colour), light, phase (the ruffle
// draw), tl (its timeline in the year, or null).
const BLADE_KEYS = ['buoyancy', 'midribColor', 'midribRadius', 'floatingLeafFraction', 'laminaCamber', 'marginRuffle', 'padSinusDeg', 'petioleRatio', 'laminaApexShape', 'laminaBaseShape', 'laminaBendDeg', 'laminaClosure', 'laminaHolePosition', 'laminaHoleSize', 'laminaHoles', 'laminaTearDepth', 'laminaTearDroop', 'laminaTearGap', 'laminaTears', 'laminaThickness', 'leafComplexity', 'marginLobeDepth', 'marginLobes', 'marginRuffleCycles', 'marginSerration', 'marginTeeth', 'normalBias', 'petioleInsertion', 'petioleThickness', 'pitcherHood', 'pitcherLip', 'pitcherMouthSlope', 'pitcherWing', 'sag', 'variegation'];
// a leaf setting whose blades are open (bladeMesh's plain path, thick ones with their
// underside shell): the organs cover these
const bladeIsFlat = (L) => L.leafComplexity === 'simple' && !(L.petioleInsertion > 0.32) && bladeIsOpen(L) && !(L.petioleThickness > 0 && L.petioleRatio > 0.01) && !(L.midribRadius > 0);
// a lamina bladeMesh draws on its plain path (open, thick or not): no tube, tears, holes
const bladeIsOpen = (L) => !((L.laminaClosure || 0) > 0.12) && !(Math.round(L.laminaTears || 0) > 0) && !(Math.round(L.laminaHoles || 0) > 0);
// the frond settings frondMesh reads (with BLADE_KEYS: a frond organ set's)
const FROND_KEYS = ['circinateCoil', 'compoundOrder', 'laminaAspect', 'petioleRatio', 'pinnaAngleDeg', 'pinnaApexSweepDeg', 'pinnaDroopDeg', 'pinnaLengthFrac', 'pinnaTerminal', 'pinnaePairs', 'rachisRadiusFrac', 'stipeColor', 'subPinnaePairs', 'bladeArch'];
// one organ at age fraction x into buf (a MeshBuf), as the build at that age emits it
// (hooks: a frond's onPinna and onBlade, the layout's record)
// A crown's trunk tip at age fraction x: the trunk (all its nodes, anchor) cut as the
// build cuts it (growPlant: 'The plant at age A'): between the last node formed and the
// next, at least 1e-3 along, with the next node's frame
function crownTip(an, x) {
  const n = an.t.length;
  let k = n;
  while (k > 1 && an.t[k - 1] > x) k--;
  if (k < n) {
    const f = clamp((x - an.t[k - 1]) / Math.max(1e-9, an.t[k] - an.t[k - 1]), 0, 1);
    if (f > 1e-3 || k < 2) return { pos: V3.lerp(an.pos[k - 1], an.pos[k], Math.max(f, 1e-3)), dir: an.dir[k], normal: an.normal[k], wind: an.wind[k] };
  }
  return { pos: an.pos[k - 1], dir: an.dir[k - 1], normal: an.normal[k - 1], wind: an.wind[k - 1] };
}
// a crown's light field at x: its interval's two snapshots' cells, linearly
function crownField(os, x) {
  const lf = os.light;
  if (os._fieldX === x) return os._field;
  const fl = new FoliageLight(lf.ext, lf.res);
  const v = lf.iv.find(q => x >= q.t0 && x < q.t1);
  if (!v) fl.lad.set(x >= lf.end || !lf.iv.length ? lf.last : lf.iv[0].a);
  else {
    const f = (x - v.t0) / (v.t1 - v.t0);
    for (let i = 0; i < v.a.length; i++) fl.lad[i] = v.a[i] + (v.b[i] - v.a[i]) * f;
  }
  os._fieldX = x; os._field = fl;
  return fl;
}
// the light at p through a field (growPlant's lightIn): the sun's, mixed with the sky's
function lightThrough(lf, fl, p) {
  const sun = Math.exp(-lf.k * fl.depth(p, lf.dir));
  if (lf.skyF <= 0) return sun;
  let sky = 0;
  for (const sd of lf.sky) sky += Math.exp(-lf.k * fl.depth(p, sd));
  return mix(sun, sky / lf.sky.length, lf.skyF);
}
// the trunk at x, node by node (for a sheath to run down): its nodes formed, then the tip
function crownTrunk(an, x) {
  const n = an.t.length, node = (i, pos = an.pos[i]) => ({ pos, dir: an.dir[i], normal: an.normal[i], radius: an.radius[i], wind: an.wind[i], ao: an.ao[i] });
  let k = n;
  while (k > 1 && an.t[k - 1] > x) k--;
  const N = [];
  for (let i = 0; i < k; i++) N.push(node(i));
  if (k < n) {
    const f = clamp((x - an.t[k - 1]) / Math.max(1e-9, an.t[k] - an.t[k - 1]), 0, 1);
    if (f > 1e-3 || k < 2) N.push(node(k, V3.lerp(an.pos[k - 1], an.pos[k], Math.max(f, 1e-3))));
  }
  return N;
}
// an organ's own light at x, where its set keys it (lightK: the times; o.lk: the values)
function keyedLight(os, o, x) {
  const ts = os.lightK, n = ts.length;
  if (x <= ts[0]) return o.lk[0];
  if (x >= ts[n - 1]) return o.lk[n - 1];
  let j = 0; while (j < n - 2 && x >= ts[j + 1]) j++;
  return o.lk[j] + (o.lk[j + 1] - o.lk[j]) * (x - ts[j]) / (ts[j + 1] - ts[j]);
}
// an axis leaf's base at x: its node's centre plus rv times the node's radius then
// (keyed at its set's light field's times, linearly between)
function organBase(os, o, x) {
  const iv = os.light.iv, K = o.rk;
  let r;
  if (x >= os.light.end) r = K[K.length - 1];
  else if (x <= iv[0].t0) r = K[0];
  else { let j = 0; while (j < iv.length - 1 && x >= iv[j].t1) j++; const f = (x - iv[j].t0) / (iv[j].t1 - iv[j].t0); r = K[j] + (K[j + 1] - K[j]) * f; }
  return V3.addS(o.base[0], o.rv, r);
}
// the light an organ's blade base gets at x: from its set's light field where it has
// one, else the light it was built with
function organLight(os, o, x) {
  if (o.lk) return keyedLight(os, o, x);
  if (!os.light) return o.light;
  const base = os.anchor ? crownPlace(os, o, x).base : o.rk ? organBase(os, o, x) : [0, 1, 2].map(k => o.base[0][k] + o.base[1][k] * x);
  return lightThrough(os.light, crownField(os, x), base);
}
// a crown leaf's base, direction and side at x (as the apical rosette places it)
function crownPlace(os, o, x) {
  const tp = crownTip(os.anchor, Math.min(x, os.anchor.upTo));
  const rad = V3.rotAxis(tp.normal, tp.dir, o.crown.az), side = V3.norm(V3.cross(tp.dir, rad));
  const dir = V3.norm(V3.add(V3.scale(tp.dir, Math.cos(o.crown.pitch)), V3.scale(rad, Math.sin(o.crown.pitch))));
  return { base: V3.addS(tp.pos, rad, os.anchor.r * 0.5), dir, side, wind: tp.wind };
}
// A tendril (docs/parametric-organs.md): from p0 on its node's stem (rad out from it,
// ndDir along it) L0 long, a short arc then coils; a support (sc.S) within reach is
// grasped. nodeR, the stem's radius, caps its girth. (Module level: the build and the
// organs' evaluator both run it.)
function tendrilMesh(buf, sc, p0, rad, ndDir, L0, coilsP, nodeR, col, wind, ord, ao) {
  const { S: SUP, s_g, gravDir, upAxis } = sc;
  let d = V3.norm(V3.add(V3.scale(rad, 0.8), V3.scale(ndDir, 0.6)));
  let reach = L0 * 0.55, grasp = false;
  // Near the ground (a creeping vine) a tendril reaches out over it, not into it
  if (p0[1] < L0 && d[1] < 0.1) d = V3.norm([d[0], 0.1, d[2]]);
  const surf = querySurface(p0, SUP);
  if (surf && surf.dist > 0 && surf.dist < L0 * 0.7) {
    const to = V3.sub(surf.closest, p0);
    reach = V3.len(to); d = V3.norm(to); grasp = true;
  }
  const pts = [p0];
  const n1 = 6;
  for (let k = 1; k <= n1; k++) {
    // a slight arc, sagging toward gravity when free
    const u = k / n1;
    const sagV = grasp ? 0 : s_g * 0.12 * reach * u * u;
    pts.push(V3.addS(V3.addS(p0, d, reach * u), gravDir, sagV));
  }
  // Coil: a helix about the reach's end direction (or the support's surface)
  const end = pts[pts.length - 1];
  const axis = grasp ? V3.norm(V3.perp(upAxis, surf.normal)) : d;
  const ax = V3.len(axis) > 0.1 ? axis : initNormal(d);
  const e1 = initNormal(ax), e2 = V3.cross(ax, e1);
  const coils = Math.max(0.5, coilsP), rc = grasp ? Math.max(0.004, L0 * 0.025) : L0 * 0.05;
  const pitch = rc * (grasp ? 0.9 : 0.6);
  const nc = Math.max(8, Math.ceil(coils * 10));
  const ctr = V3.addS(end, e1, -rc);
  for (let k = 1; k <= nc; k++) {
    const t = k / nc, th = t * coils * Math.PI * 2, rr = rc * (1 - 0.35 * t);
    pts.push(V3.add(V3.addS(ctr, ax, pitch * coils * t), V3.add(V3.scale(e1, Math.cos(th) * rr), V3.scale(e2, Math.sin(th) * rr))));
  }
  const r0 = Math.max(0.0008, Math.min(nodeR * 0.25, L0 * 0.012));
  for (const q of pts) q[1] = Math.max(q[1], r0 * 1.5);   // lying on the ground at worst
  polyTube(buf, pts, r0, r0 * 0.4, col, wind, ord, ao, true);
}
// An axis organ under the crop (the build's loadBend): the nodes of its branch round its
// base (bd: each node's place, then its transform under the crop now, ls, and under the
// full crop, lb; a transform R row by row, then t; 27 numbers a node, NaN: one not
// bent). Each vertex moves as the build moves a meshed leaf's: by the transforms of its
// nearest segment at its place along it, stopping at the ground; lo, its further move
// under the full crop.
function bendMesh(buf, b0, bd, up) {
  const n = bd.length / 27, P = (j, k) => bd[j * 27 + k];
  const hOf = (p) => p[0] * up[0] + p[1] * up[1] + p[2] * up[2];
  const held = (p, to) => { const hp = hOf(p), ht = hOf(to); return ht < 0 && hp >= 0 ? V3.add(p, V3.scale(V3.sub(to, p), hp / (hp - ht))) : to; };
  const seg = (p) => {   // (as alongBranch)
    let best = null, bd2 = Infinity;
    for (let j = 0; j < n - 1; j++) {
      const x0 = P(j, 0), x1 = P(j, 1), x2 = P(j, 2), e0 = P(j + 1, 0) - x0, e1 = P(j + 1, 1) - x1, e2 = P(j + 1, 2) - x2;
      const ee = e0 * e0 + e1 * e1 + e2 * e2, q0 = p[0] - x0, q1 = p[1] - x1, q2 = p[2] - x2;
      const u = ee > 0 ? clamp((q0 * e0 + q1 * e1 + q2 * e2) / ee, 0, 1) : 0;
      const r0 = q0 - e0 * u, r1 = q1 - e1 * u, r2 = q2 - e2 * u, dd = r0 * r0 + r1 * r1 + r2 * r2;
      if (dd < bd2) { bd2 = dd; best = { j, u }; }
    }
    return best && !isNaN(P(best.j, 3)) ? best : null;
  };
  const moved = (p, g, off) => {
    const A = g.j * 27 + off, B = A + 27, u = g.u, v = 1 - u;
    return [0, 1, 2].map(r => p[r] + v * (bd[A + 3 * r] * p[0] + bd[A + 3 * r + 1] * p[1] + bd[A + 3 * r + 2] * p[2] + bd[A + 9 + r]) + u * (bd[B + 3 * r] * p[0] + bd[B + 3 * r + 1] * p[1] + bd[B + 3 * r + 2] * p[2] + bd[B + 9 + r]) - p[r]);
  };
  if (!buf.lo) buf.lo = [];
  while (buf.lo.length < b0 * 3) buf.lo.push(0);
  for (let i = b0; i < buf.count; i++) {
    const p = [buf.pos[3 * i], buf.pos[3 * i + 1], buf.pos[3 * i + 2]], g = seg(p);
    if (!g) { buf.lo.push(0, 0, 0); continue; }
    const sp = held(p, moved(p, g, 3)), fp = held(p, moved(p, g, 15));
    for (let r = 0; r < 3; r++) { buf.pos[3 * i + r] = sp[r]; buf.lo[3 * i + r] = fp[r] - sp[r]; }
    if (buf.org) { const q = [buf.org[3 * i], buf.org[3 * i + 1], buf.org[3 * i + 2]], gq = seg(q); if (gq) { const qs = held(q, moved(q, gq, 3)); for (let r = 0; r < 3; r++) buf.org[3 * i + r] = qs[r]; } }
  }
}
function evalOrgan(os, o, x, buf, hooks = null, lod = 0) {
  const sc = os.scene, lin = (v) => v[0] + v[1] * x;
  if (o.rk) o = { ...o, base: [organBase(os, o, x), [0, 0, 0]] };
  if (os.anchor) {
    const cp = crownPlace(os, o, x), xa = Math.min(x, os.anchor.upTo);
    if (o.sheath) {
      // (its trunk's nodes lit as the build lights them, by the field at their centres)
      let N = crownTrunk(os.anchor, xa);
      if (os.light) { const fl = crownField(os, x), lf = os.light; N = N.map(n => ({ ...n, ao: clamp(lightThrough(lf, fl, n.pos), 0.15, 1.0) })); }
      sheathMesh(buf, N, o.sheath.sl[0] + o.sheath.sl[1] * xa, o.sheath.f, o.crown.az, o.sheath.col);
    }
    o = { ...o, base: [cp.base, [0, 0, 0]], dir: cp.dir, side: cp.side, wind: cp.wind };
  }
  const base = [o.base[0][0] + o.base[1][0] * x, o.base[0][1] + o.base[1][1] * x, o.base[0][2] + o.base[1][2] * x];
  const up = sc.upAxis, heightOf = (p) => V3.dot(p, up);
  const X = {
    L: os.blade, LEAF_FLOOR: sc.floor, abaxCol: os.derived.abaxCol, baseLeafCol: o.col, bladeLod: lod,
    alongSubstrate: (d, lift) => V3.norm(V3.addS(d, up, lift - V3.dot(d, up))),
    gravDir: sc.gravDir, heightOf,
    liftTo: (p, floor) => V3.addS(p, up, floor - heightOf(p)),
    leafRNG: { range: () => o.phase }, leaves: buf, lightAt: () => o.light,
    peakPow: os.derived.peakPow, s_g: sc.s_g, upAxis: up, vFoldRad: os.derived.vFoldRad, varCol: os.derived.varCol,
    vernCoil: (1 - x) * os.coilK, waterY: sc.waterY, coilRows: os.coilRows, counted: () => {}
  };
  if (o.furl) X.furl = o.furl;
  if (o.wilt) X.wilt = o.wilt;
  // (a crown's leaves: lit by its light field at x)
  if (os.light) { const fl = crownField(os, x), lf = os.light; X.lightAt = (p) => lightThrough(lf, fl, p); }
  else if (o.lk) { const l = keyedLight(os, o, x); X.lightAt = () => l; }
  const len = lin(o.len);
  if (os.kind === 'frond') {
    // its draws replayed (the build's, kept: the same at every age)
    let di = 0;
    X.leafRNG = Object.create(PRNG.prototype); X.leafRNG.next = () => o.draws[di++];
    X.leafAgeNow = o.ageF;
    if (hooks) { X.onPinna = hooks.onPinna; X.onBlade = hooks.onBlade; }
    const keepT = buf.tlNow, keepO = buf.orgNow;
    buf.tlNow = o.tl; buf.orgNow = o.tl ? base : null;
    try { frondMesh(X, base, o.dir, o.side, len, o.wind, 1, o.arch, o.tint); }
    finally { buf.tlNow = keepT; buf.orgNow = keepO; }
    if (di !== o.draws.length) throw new Error('frond draws: ' + di + ' of ' + o.draws.length);
    return;
  }
  // (as emitFoliarOrgan: its timeline, unfolding from its base)
  let di = 0;
  if (o.draws) { X.leafRNG = Object.create(PRNG.prototype); X.leafRNG.next = () => o.draws[di++]; }
  const keepT = buf.tlNow, keepO = buf.orgNow;
  buf.tlNow = o.tl; buf.orgNow = o.tl ? base : null;
  const b0 = buf.count;
  try { bladeMesh(X, base, o.dir, o.side, len, len * o.aspect * 0.5, o.arch, o.camber, o.ruffle, o.pet, o.wind, o.ord, o.tint); }
  finally { buf.tlNow = keepT; buf.orgNow = keepO; }
  if (o.bend) bendMesh(buf, b0, o.bend, sc.upAxis);
  if (o.draws && di !== o.draws.length) throw new Error('organ draws: ' + di + ' of ' + o.draws.length);
}
// an organ set at age fraction x into buf: a blade set organ by organ; a linear set
// (organs whose every vertex is linear in x) its mesh at x = 1 moved by (x - 1) × rate
// a tendril at x: on its node's surface (the radius keyed), its length a + b x, its
// light through the plant's field at its node's centre (as the stem's there)
function evalTendril(os, o, x, buf) {
  const r = o.rk ? organBase(os, { base: [[0, 0, 0]], rv: [1, 0, 0], rk: o.rk }, x)[0] : o.r;
  const ao = os.light ? clamp(lightThrough(os.light, crownField(os, x), o.pos), 0.15, 1.0) : o.lk ? clamp(keyedLight(os, o, x), 0.15, 1.0) : o.ao;
  const b0 = buf.count;
  tendrilMesh(buf, os.scene, V3.addS(o.pos, o.rad, r * 0.9), o.rad, o.dir, o.len[0] + o.len[1] * x, o.coils, r, o.col, o.wind, o.ord, ao);
  if (o.bend) bendMesh(buf, b0, o.bend, os.scene.upAxis);
}
function evalOrganSet(os, x, buf) {
  evalOrganSetBody(os, x, buf);
  if (buf.lo) while (buf.lo.length < buf.count * 3) buf.lo.push(0);   // (crop moves: none for the rest)
}
function evalOrganSetBody(os, x, buf, lod = 0) {
  // (an organ with years, a leaf on an axis: drawn while it lives, appeared and not fallen)
  const t = x * os.years;
  if (os.kind === 'tendril') { for (const o of os.organs) if (o.life[0] <= t && t < o.life[1]) evalTendril(os, o, x, buf); return; }
  if (os.kind === 'blade' || os.kind === 'frond') { for (const o of os.organs) if (!o.life || (o.life[0] <= t && t < o.life[1])) evalOrgan(os, o, x, buf, null, lod); return; }
  const m = os.mesh, b0 = buf.count;
  for (let v = 0; v < m.count; v++) {
    buf.vert([0, 1, 2].map(k => m.pos[v * 3 + k] + (x - 1) * os.rate[v * 3 + k]), [0, 1, 2].map(k => m.norm[v * 3 + k]),
      m.uv[v * 2], m.uv[v * 2 + 1], colAt(m, v), [0, 1, 2].map(k => m.wind[v * 3 + k]), m.order[v], m.ao[v]);
  }
  for (const i of m.idx) buf.idx.push(b0 + i);
}
// A box holding an organ set at x (PlantOutput.bounds): its organs made coarser (a
// blade at BLADE_LOD_ROWS[1] rows, a frond's pinnae at the coarsest level: small beside
// the frond) and the box round them grown by ORGAN_BOUNDS_PAD of its size (the finer
// walk bends a little otherwise); a tendril within its length of its base (it coils
// close to its stem; making one is most of a vine's). lo, hi: grown in place
const ORGAN_BOUNDS_PAD = 0.03;
function organSetBounds(os, x, lo, hi) {
  if (os.kind === 'tendril') {
    const t = x * os.years;
    for (const o of os.organs) if (o.life[0] <= t && t < o.life[1]) {
      const r = (o.len[0] + o.len[1] * x) * 1.05 + 0.01;
      for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], o.pos[k] - r); hi[k] = Math.max(hi[k], o.pos[k] + r); }
    }
    return;
  }
  const buf = new MeshBuf();
  evalOrganSetBody(os, x, buf, os.kind === 'frond' ? BLADE_LOD_ROWS.length - 1 : 1);
  const P = buf.pos, a = [Infinity, Infinity, Infinity], b = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { a[k] = Math.min(a[k], P[i + k]); b[k] = Math.max(b[k], P[i + k]); }
  if (!(a[0] <= b[0])) return;
  const pad = ORGAN_BOUNDS_PAD * Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) + 0.005;
  for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], a[k] - pad); hi[k] = Math.max(hi[k], b[k] + pad); }
}
// every organ of a plant's output at time t (years) into buf (a new MeshBuf by default)
function expandOrgans(res, t, buf = new MeshBuf()) {
  for (const os of res.organSets || []) evalOrganSet(os, Math.min(1, Math.max(0.08, t / Math.max(0.05, os.years))), buf);
  return buf;
}

function generatePlant(cfgIn, hooks) {
  const cfg = { ...cfgIn };
  if (!(cfg.clusterSizeRatio > 0) || cfg.meristemLayout !== 'branching_axes') return growPlant(cfg, hooks, null);
  const step = clamp(cfg.clusterAgeStep, 0.02, 1);
  const ageQ = clamp(Math.round(clamp(cfg.ontogenyAge, 0, 1) / step) * step, step, 1);
  // (the season is only what's drawn: the same pool all year)
  const refCfg = { ...cfg, seed: CLUSTER_REF_SEED, ontogenyAge: ageQ, season: 0 };
  // (keyed by what the build reads: not the camera or debug views)
  const key = JSON.stringify(refCfg, (k, v) => (VIEW_ONLY.includes(k) ? undefined : v));
  let pool = clusterPools.get(key);
  if (!pool) {
    // (a host can keep the pool: hooks.onClusterPool hands it out, adoptClusterPool takes
    // it back, e.g. into a worker that replaced one abandoned mid-build)
    if (hooks && hooks.onPass) hooks.onPass('cluster pool', 0);
    const ref = growPlant(refCfg, null, { record: true });
    pool = bakeClusterPool(ref, Math.max(1, Math.round(cfg.clusterTemplates)));
    keepClusterPool(key, pool);
    if (hooks && hooks.onClusterPool) hooks.onClusterPool(key, pool);
  }
  // a reference tree too small to cut has no clusters to give: the plant stays whole
  return growPlant(cfg, hooks, pool.length ? { pool } : null);
}

function keepClusterPool(key, pool) {
  clusterPools.delete(key);
  clusterPools.set(key, pool);
  while (clusterPools.size > 3) clusterPools.delete(clusterPools.keys().next().value);
}
// A pool handed out by onClusterPool (a structured clone: plain objects) taken back
function adoptClusterPool(key, pool) { if (!clusterPools.has(key)) keepClusterPool(key, pool.map(cloneClusterTemplate)); }

// clusterCtx: null (no clusters); { record: true } (the reference tree: each cluster's
// wood, leaves and leaf instances recorded); { pool } (clusters replaced by the pool's)
function growPlant(cfg, hooks, clusterCtx) {
  const t0 = performance.now();
  const onPass = hooks && hooks.onPass ? hooks.onPass : null;
  const pass = (name, fraction) => { if (onPass) onPass(name, fraction); };
  const rng = new PRNG(cfg.seed);
  let leafRNG = new PRNG((cfg.seed ^ 0x5A3C91) >>> 0);   // swapped only while leaf templates are built
  const reproRNG = new PRNG((cfg.seed ^ 0x91E42B) >>> 0);

  const wood = new MeshBuf();
  let leaves = new MeshBuf();   // redirected only while leaf templates are built
  let repro = new MeshBuf();   // redirected only while flower and fruit templates are built
  // What the parts being built ride on, for the fruit's weight (the bend under the crop):
  // a node (wood rings, flowers and fruit), or a branch (foliage: each part its nearest
  // node). Meshes keep runs of vertices ({ v, car }); instance sets one per instance.
  let carNow = null;
  const setCar = (car) => {
    if (carNow === car) return;
    carNow = car;
    for (const b of [wood, leaves, repro]) {
      const r = b.carRuns || (b.carRuns = []);
      if (r.length && r[r.length - 1].v === b.count) r[r.length - 1].car = car; else r.push({ v: b.count, car });
    }
  };
  const pushCar = (set) => { (set.car || (set.car = [])).push(carNow); };
  const loads = [];   // each fruit: its place, full mass, carrier and timeline

  // Environment vectors & normalized gravity scale (cleanly vanishes at 0g)
  const gravDir = [0, -1, 0];
  const s_g = clamp(cfg.gravity / 9.81, 0, 2);
  // Sensed gravity, for responses a plant perceives (gravitropism of shoots, roots,
  // peduncles and fruit, and the phototropism that takes over without it): gravSenseHalfG
  // (in g) is where the response is half its maximum, normalised to the 1 g response, so
  // it saturates in low gravity as perception does; 0: linear in g, as weight is.
  // Mechanical effects (sag, droop, buoyancy, lying on the ground) stay linear (s_g).
  const gK = Math.max(0, cfg.gravSenseHalfG || 0);
  const s_gSense = gK > 0 ? s_g * (1 + gK) / (s_g + gK) : s_g;
  // Gravimorphism: the build answers to the gravity the plant grew in. Plants grown in
  // microgravity elongate more and form less rigid, less lignified walls; in hypergravity
  // they elongate less, expand sideways and stiffen, about in proportion to the logarithm
  // of g (Hoson, Soga et al.), i.e. each factor is a power of g. gravimorphism scales the
  // typical measured response (1); below gravimorphFloorG (g) the build is as in
  // microgravity (lunar gravity acts much like microgravity, Mars' milder: the floor lies
  // between). Exponents: elongation -0.12 (300 g halves it), radius +0.03 (the lateral
  // expansion that keeps the mass), stiffness +0.2 (an estimate: rigidity and lignin rise
  // with g, by how much is not well measured). Sag follows as a beam's: g / (r^2 E).
  const gmK = Math.max(0, cfg.gravimorphism || 0);
  const gmS = Math.max(s_g, clamp(cfg.gravimorphFloorG ?? 0.25, 0.01, 1));
  const gmLen = gmK > 0 ? Math.pow(gmS, -0.12 * gmK) : 1, gmR = gmK > 0 ? Math.pow(gmS, 0.03 * gmK) : 1;
  const gmE = gmK > 0 ? Math.pow(gmS, 0.2 * gmK) : 1, gmSag = 1 / (gmR * gmR * gmE);
  const SUP = buildSupport(cfg);
  // Flat stem segments (crossSectionMode 'cladode_flat'): the cross-section is an
  // ellipse cladodeWidth x cladodeThickness of the radius; cladodeProfile 0..1 swells
  // each axis in its middle and narrows it to its joints, so an axis is one pad
  // (u: along the axis as grown, to its last node: a fork or age may stop it short)
  const cladodeK = (u) => cfg.crossSectionMode === 'cladode_flat' && cfg.cladodeProfile > 0
    ? mix(1, 0.16 + 0.84 * Math.pow(Math.sin(Math.PI * clamp(u, 0, 1)), 0.5), clamp(cfg.cladodeProfile, 0, 1)) : 1;
  // A flat stem's half-axes at radius r: a pad as wide as the plant's smallest (an end
  // pad's base); wood beyond that (from the pads it carries) adds to width and thickness
  // alike, so loaded lower pads thicken and round toward a woody trunk instead of widening
  let padR0 = null;
  const padAxes = (r) => {
    if (padR0 === null) {
      padR0 = Infinity;
      for (const b of branches) if (!b.isAerial && !b.children.length && b.nodes.length) padR0 = Math.min(padR0, b.nodes[0].radius);
    }
    const f = Math.min(r, padR0), e = Math.max(0, r - padR0);
    return [f * cfg.cladodeWidth + e, f * cfg.cladodeThickness + e];
  };
  const az = deg2rad(cfg.lightAz), el = deg2rad(cfg.lightEl);
  const lightDir = V3.norm([Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)]);
  const windDir = V3.norm([1.0, 0.0, 0.25]);
  // skyLightFraction: the share of the light from the sky dome (the zenith and six
  // directions 40 deg above the horizon) instead of the sun alone, so the outside of
  // a tall crown gets its side light and lower tiers aren't all in the upper ones' shade
  const skyF = clamp(cfg.skyLightFraction || 0, 0, 1);
  const skyDirs = [[0, 1, 0]];
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2, e = deg2rad(40);
    skyDirs.push([Math.cos(e) * Math.cos(a), Math.sin(e), Math.cos(e) * Math.sin(a)]);
  }
  const waterY = Math.max(0, cfg.waterLevel || 0);
  const subTiltRad = deg2rad(cfg.substrateTilt || 0);
  const upAxis = [Math.sin(subTiltRad), Math.cos(subTiltRad), 0];
  const sideAxisX = [Math.cos(subTiltRad), -Math.sin(subTiltRad), 0];
  const sideAxisZ = [0, 0, 1];
  // The substrate is the plane through the origin with normal upAxis (tilted
  // for epiphytes). Ground clamps, anchoring and runners measure height from it.
  const heightOf = (p) => V3.dot(p, upAxis);
  const liftTo = (p, floor) => V3.addS(p, upAxis, floor - heightOf(p));
  const alongSubstrate = (d, lift) => V3.norm(V3.addS(d, upAxis, lift - V3.dot(d, upAxis)));
  const photoZeroBoost = 1.0 + 0.65 * (1.0 - clamp(s_gSense, 0, 1));
  const age = clamp(cfg.ontogenyAge, 0.08, 1.0);
  // Age by growth, not by scaling: the mature plant is grown once, each node is dated
  // with the year it formed (nd.t, PASS 1A), and the plant at age A is the part that
  // had formed by then: an older plant always contains the younger one.
  // Y = yearsToMaturity (years). Growth follows the Chapman-Richards curve of tree
  // height, u = ((1 - e^-kx) / (1 - e^-k))^p over time fraction x: slow to establish,
  // fastest when young, slowing with age. ginv gives the time fraction by which
  // fraction u of a path has grown.
  const Y = Math.max(0.05, cfg.yearsToMaturity), A = age * Y, leafMulA = mix(0.38, 1.0, age);
  const kG = 2.5, pG = 1.5, ginv = (u) => -Math.log(1 - Math.pow(u, 1 / pG) * (1 - Math.exp(-kG))) / kG;
  // Leaves live on the growth of the last foliageSeasons years; on older wood, its spurs
  // (short shoots) go on leafing every year while they get light (PASS 1A sheds them
  // in shade: nd.spurOff). 2 = leafy, 1 = spurs only, 0 = bare.
  const foliageYrs = Math.max(0.05, cfg.foliageSeasons);
  const leafState = (br, nd, T) => {
    if (!(nd.t <= T) || T >= br.bareFrom) return 0;
    if (nd.t >= br.renewFrom) return 2;   // an early shoot's tips flush every season until it goes bare
    const a = T - nd.t;
    return a < foliageYrs ? 2 : (nd.spurOff === undefined || T < nd.spurOff) ? 1 : 0;
  };
  // Juvenile foliage (PASS 4, emitJuvenile): a young plant's coarse axes carry leaves at
  // twig spacing, standing in for the shoots that will grow there; they thin out before
  // those shoots form, and they are drawn only (they cast no checkpoint shade), so the
  // mature plant, where every shoot has formed, is unchanged.
  // juvenileFoliageFraction: how long (of the years to maturity) they stand in at most
  const juvYrs = Math.max(foliageYrs, clamp(cfg.juvenileFoliageFraction, 0, 1) * Y);

  const meristem = cfg.meristemLayout;
  const maxOrders = Math.max(1, Math.round(cfg.orders));   // no upper limit: maxBranches is the safety cap
  // The structure is always grown mature; age cuts it back (PASS 1A)
  const effMaxOrd = maxOrders;
  const effProst = clamp(cfg.prostrate, 0, 1) * clamp(s_g, 0, 1);
  // The light field fits the plant: 24 voxels across a tree's crown or a rosette's
  // leaves (a fixed 10 m minimum made a lettuce one voxel and its AO meaningless).
  const isGroundRosette = meristem === 'basal_rosette' || meristem === 'caespitose_tussock';
  const fieldExtent = isGroundRosette
    ? Math.max(0.4, cfg.leafSize * 1.7 + cfg.crownRadius)
    : Math.max(0.6, cfg.trunkHeight * 1.7, cfg.leafSize * 2.0);
  const lightField = new LightField3D(fieldExtent, 24);   // stem occupancy, for space competition
  // Light: the foliage (and stems) shade by their area, Beer-Lambert with the
  // extinction coefficient lightExtinction (0.5: leaves at random angles)
  // Cells no smaller than about a leaf: a leaf's area sits at its node, and in a far
  // smaller cell it would read as a solid block of shade
  const lightRes = clamp(Math.round((2 * fieldExtent) / Math.max(1e-3, cfg.leafSize * 0.8)), 12, 64);
  let foliage = new FoliageLight(fieldExtent, lightRes);
  const kExt = Math.max(0, cfg.lightExtinction);
  const lightIn = (fl, p) => {
    const sun = Math.exp(-kExt * fl.depth(p, lightDir));
    if (skyF <= 0) return sun;
    let sky = 0;
    for (const sd of skyDirs) sky += Math.exp(-kExt * fl.depth(p, sd));
    return mix(sun, sky / skyDirs.length, skyF);
  };
  const lightAt = (p) => lightIn(foliage, p);
  // The foliage at an earlier time T, for what's output with the years it shows
  // (playback): set by PASS 1A (null: none, the age's own)
  let foliageAt = null;
  // The foliage a build at age x (< A) has: every axis then standing, shed ones too
  // (tubeAxes, whole), its nodes on that age's dates (PASS 1A's blend). (foliageAt alone
  // has the axes standing at A on their history dates: a young crown's limbs shed since
  // left out, its twigs years late.) Its fields at A k / 8, k 1..7, made as needed: the
  // bark's light over time (TubeSet.aoKeys). (Gone leaves keep foliageAt's, pbFields: one
  // light a leaf for its life, they came out no nearer a young plant's leaves on these,
  // bush 0.19 mean either way, tools/instplay.js)
  const fieldShown = (x) => {
    const live = branches.slice(), all = tubeAxes || live, keepN = all.map(br => [br.nodes, br.birth]), keepT = [];
    const kb = 1 - x / Y, blend = (T, m) => isFinite(T) ? T - (T - m) * kb : T;
    branches.length = 0;
    for (const br of all) {
      branches.push(br);
      br.nodes = br.nodesAll || br.nodes;
      for (const nd of br.nodes) { keepT.push(nd.t); if (nd.ts !== undefined) nd.t = blend(nd.t0 !== undefined ? nd.t0 : nd.t, nd.ts); }
      br.birth = br.nodes[0].t;
    }
    try { return foliageAt(x); }
    finally {
      let q = 0;
      all.forEach((br, k) => { for (const nd of br.nodes) nd.t = keepT[q++]; [br.nodes, br.birth] = keepN[k]; });
      branches.length = 0; for (const br of live) branches.push(br);
    }
  };
  const pbFields = [], shownFields = [];
  const fieldAtK = (k) => (k >= 8 ? foliage : shownFields[k] || (shownFields[k] = fieldShown(A * k / 8)));

  const branches = [];
  const suckerOf = new Map();   // (an apical rosette's suckers, by their stems' seeds: { e, f })
  let twigSp = Infinity;   // the finest internode grown (m): juvenile leaf spacing
  const MAX_BRANCHES = Math.max(1, Math.round(cfg.maxBranches));

  // ---- PER-ORDER PARAMETERS (inherited down the orders, overridable per order) ----
  // The flat preset is Order 0's. cfg.perOrder[k] overrides keys for order k and
  // every order above it (a graft: another plant's values from some order on).
  // AUTO gives what a key is when neither the preset nor perOrder sets it (null):
  // the rules the generator used to hard-code by order.
  const AUTO = {
    segsPerM: (c, k) => (k === 0 ? 5.5 : 4.5),
    nutationWavelength: (c, k) => 0.6,
    leafCluster: (c, k) => {
      const buds = c.phyllo === 'whorled' ? Math.max(2, Math.round(c.whorlCount)) : (c.phyllo === 'decussate' ? 2 : 1);
      return Math.max(1, Math.round((c.crossSectionMode === 'ribbed' ? 3 : 2) * c.leafDensity / buds));
    },
    flexCompliance: (c, k) => 0.25 + k * 0.55,
    // Nutation's lasting imprint, as a curvature amplitude (deg/m; the plan's
    // nutation_deg_per_m). Tropisms and autotropism act on top and straighten much of it.
    nutationDegPerM: (c, k) => (0.14 + k * 0.06) * (1 - c.apical * 0.45) * 180 / Math.PI,
    bendLimit: (c, k) => 0.22 + k * 0.06,
    windFlagWeight: (c, k) => 0.45 + k * 0.45,
    spawnStart: (c, k) => (k === 0 ? mix(0.08, 0.40, c.acrotony) : 0.16),
    // Early shoots: from how far along an axis (fraction) the young plant's shoots grow,
    // below spawnStart; shade and age shed them (self-pruning). Woody plants (branching,
    // years to mature, round brown stems, free-standing), on the axes that carry branches
    // (not the twig orders), from near the base; else off.
    earlyShootStart: (c, k) => (k < Math.round(cfg.orders) - 2 && cfg.meristemLayout === 'branching_axes' && cfg.yearsToMaturity >= 3 && c.crossSectionMode !== 'ribbed'
      && c.crossSectionMode !== 'cladode_flat' && !(c.stemChlorophyll > 0.5) && c.climbingMode === 'none' && cfg.supportMode === 'none'
      ? Math.min(c.spawnStart, 0.05) : c.spawnStart),
    budBreakProb: (c, k) => (c.crossSectionMode === 'ribbed' ? 0.24 : (0.36 + (1 - c.apical) * 0.28)),
    lengthRatio: (c, k) => mix(0.45, 0.72, 1 - c.apical),
    forkAngle: (c, k) => clamp(c.insertionAngle * 0.62, 18, 52),
    // which orders' leaves shade growth (the mature plant's outer orders); with age,
    // every order bears leaves on its recent growth unless set false (leafyWhenYoung)
    bearsLeaves: (c, k) => k >= ((c.acrotony < 0.35 || c.stemChlorophyll > 0.5) ? 0 : Math.max(0, effMaxOrd - 2)),
    foliageStart: (c, k) => (k === 0 && c.crossSectionMode !== 'ribbed' ? 0.25 : 0),
  };
  const PHYLLO_ALIAS = { alternate: 'distichous', opposite: 'decussate' };
  const orderCfgs = [];
  for (let k = 0; k <= maxOrders + 1; k++) {
    const c = orderSettings(cfg, k);
    c.leafyWhenYoung = c.bearsLeaves !== false;
    for (const key of Object.keys(AUTO)) if (c[key] == null) c[key] = AUTO[key](c, k);
    c.phyllo = PHYLLO_ALIAS[c.phyllo] || c.phyllo;
    orderCfgs.push(c);
  }
  const OC = (k) => orderCfgs[clamp(Math.floor(k), 0, orderCfgs.length - 1)];
  const SO = (br) => br.cfgOrder == null ? br.order : br.cfgOrder;   // the order whose settings an axis takes
  // Expected leaf area at each node of an axis (m^2): leaves, spurs, needles
  // T null: while growing (the mature leaves of the leaf-bearing orders); T a year:
  // the leaves then, on recent growth (leafState), leaf size scaled by mul
  // (young: all its nodes leafy as on a young plant, the leaves an early shoot carried)
  const nodeLeafAreas = (br, T = null, mul = 1, young = false) => {
    const c = OC(SO(br)), nn = br.nodes.length, A = new Float64Array(nn);
    if (!(T == null && !young ? c.bearsLeaves : c.leafyWhenYoung) || c.leafComplexity === 'spine_cluster') return A;
    const fs = Math.floor(br.nMature * c.foliageStart), sz = c.leafSize * mul;
    const one = sz * sz * (c.leafComplexity === 'simple' ? 0.3 * Math.max(0.15, c.laminaAspect) * 2 : 0.35);
    const ss = clamp(c.shortShootFraction, 0, 1), perBud = c.leafCluster * (1 - ss) + ss * Math.max(1, Math.round(c.shortShootLeaves));
    for (let i = Math.max(1, fs); i < nn; i++) {
      const ls = T == null ? 2 : leafState(br, br.nodes[i], T);
      if (ls === 0 || (ls === 1 && !(ss > 0))) continue;
      if (c.leafComplexity === 'needle') {
        if (ls < 2) continue;
        const segL = V3.len(V3.sub(br.nodes[i].pos, br.nodes[i - 1].pos));
        A[i] = c.needlesPerM * segL * sz * sz * Math.max(0.02, c.laminaAspect);
      } else if (br.nodes[i].isNode) {
        A[i] = one * (ls === 2 ? perBud : ss * Math.max(1, Math.round(c.shortShootLeaves))) * (br.nodes[i].buds ? br.nodes[i].buds.length : 1);
      }
    }
    return A;
  };

  pass('skeleton', 0);
  // ---- PASS 1: SKELETON TOPOLOGY + TROPISMS + LIGHT-FIELD + THIGMOTROPISM ----
  // Growth is breadth-first: an axis's laterals are queued, not grown at once, so
  // every axis of one order grows before any of the next and a branch budget
  // (maxBranches) is shared across the crown instead of spent on the first limbs.
  // Each axis draws from its own stream, so only the light field sees the order.
  const growQueue = [];
  let growNext = 0;
  // (an early shoot counts against the early budget: queueEarly)
  const pendingAxes = () => growingEarly ? 0 : branches.length + growQueue.length - growNext;
  // Early shoots (earlyShootStart) grow after the plant's own axes, from their own queue
  // and budget; their laterals are early shoots too. growingEarly: the axis growing is one.
  const earlyQueue = [];
  let growingEarly = false, earlyCount = 0;
  const queueEarly = (parent, nodeIdx, args) => {
    if (earlyQueue.length < MAX_BRANCHES * 0.5) earlyQueue.push({ parent, nodeIdx, args });
  };
  const queueAxis = (parent, nodeIdx, args) => {
    if (parent && parent.early) { queueEarly(parent, nodeIdx, args); return; }
    if (pendingAxes() < MAX_BRANCHES) growQueue.push({ parent, nodeIdx, args });
  };
  function growEarly() {
    growingEarly = true;
    for (let q = 0; q < earlyQueue.length; q++) {
      const t = earlyQueue[q];
      const ch = growBranch(...t.args);
      if (ch) { earlyCount++; t.parent.children.push({ branch: ch, nodeIdx: t.nodeIdx }); }
    }
    growingEarly = false;
  }
  function growQueued() {
    while (growNext < growQueue.length) {
      const t = growQueue[growNext++];
      const ch = growBranch(...t.args);
      if (ch && t.parent) t.parent.children.push({ branch: ch, nodeIdx: t.nodeIdx });
    }
  }
  // cfgOrder: the order whose settings an axis takes (unset: its own). forkContinuesAxis:
  // a fork's shoots carry on the axis that forked, with its settings (a sympodial stem's
  // continuation, tied like the stem), though they count as the next order
  function growBranch(order, startPos, startDir, refDir, length, baseR, parentBr, parentIdx, baseWind, seed, startNormal = null, cfgOrder = null) {
    if ((!growingEarly && branches.length >= MAX_BRANCHES) || length < 0.04) return null;
    const so = cfgOrder == null ? order : cfgOrder;
    const c = OC(so), cc = OC(so + 1);   // this axis, and the axes it bears
    const rng = new PRNG(seed);                 // this axis's own stream
    const br = { order, cfgOrder: so, nodes: [], children: [], parentBr, parentIdx, baseR, seed, L: length, birth: 0, bareFrom: Infinity, death: Infinity, early: growingEarly };
    branches.push(br);

    // Node-based: a node every internodeLength (m), each growth step a fixed
    // fraction of an internode, so the shape doesn't depend on mesh resolution.
    // internodeLength set (> 0): used as given, so an axis has as many nodes as its
    // length holds. Auto (null or 0): 0.18 m on the trunk and 0.22 m above it, at
    // least minNodesPerAxis nodes (small plants have short internodes), and a long
    // axis keeps about 16 tiers (length / 16) as the presets were tuned with.
    const internode = c.internodeLength > 0 ? Math.max(0.005, c.internodeLength * gmLen)
      : Math.max(0.01, length / 16, Math.min(order === 0 ? 0.18 : 0.22, length / Math.max(1, c.minNodesPerAxis)));
    const stepsPerNode = Math.max(1, Math.round(internode * c.segsPerM));
    const ds = internode / stepsPerNode;
    const segs = Math.max(2, Math.round(length / ds));
    br.ds = ds; br.nMature = segs + 1; br.internode = internode; twigSp = Math.min(twigSp, internode);

    // Nutation: smooth noise in arc length (value noise on a lattice of nutationWavelength m),
    // from its own stream: a finer step samples the same curve.
    const nrng = new PRNG(hash32(seed, 0x6e6f6973));
    const dnrng = new PRNG(hash32(seed, 0x64666c));   // node deflection jitter
    const lattice = [];
    const latAt = (k) => { while (lattice.length <= k) lattice.push([nrng.signed(), nrng.signed()]); return lattice[k]; };
    const lam = Math.max(0.05, c.nutationWavelength);
    const noiseAt = (sArc) => {
      const x = sArc / lam, k = Math.floor(x), f = x - k, t = f * f * (3 - 2 * f);
      const a = latAt(k), b = latAt(k + 1);
      return [mix(a[0], b[0], t), mix(a[1], b[1], t)];
    };

    // Phyllotaxis: the bud azimuths at node j, about the node's normal
    const az0 = rng.range(0, Math.PI * 2), divRad = deg2rad(c.divAngle);
    const budsAt = (j) => {
      if (c.phyllo === 'distichous') {
        // distichousPlane 'horizontal': the two ranks lie left and right in the
        // horizontal plane (plagiotropic flat sprays: spruce, fir, beech, elm)
        let a0 = az0;
        if (c.distichousPlane === 'horizontal') {
          const h = V3.cross(upAxis, d);
          if (V3.len(h) > 0.05) a0 = Math.atan2(V3.dot(h, V3.cross(d, n)), V3.dot(h, n));
        }
        return [a0 + j * Math.PI + rng.signed() * deg2rad(c.rankJitter)];
      }
      if (c.phyllo === 'decussate') { const a = az0 + j * deg2rad(c.pairTwist); return [a, a + Math.PI]; }
      if (c.phyllo === 'whorled') {
        const wc = Math.max(2, Math.round(c.whorlCount)), a = az0 + j * divRad, out = [];
        for (let w = 0; w < wc; w++) out.push(a + (w / wc) * Math.PI * 2);
        return out;
      }
      return [az0 + j * divRad];   // spiral
    };
    let nodeJ = 0;
    const flex = c.flexCompliance;
    const torsionStep = deg2rad(c.torsion) * ds;

    let p = [...startPos], d = V3.norm(startDir), n = startNormal ? V3.norm(V3.perp(startNormal, d)) : initNormal(d);
    // Sway phase: an axis moves with its parent where it attaches, not on its own clock,
    // so the plant bends as one body; a small lag builds up along it (none at its base,
    // which would part it from its parent)
    const phR = rng.range(0, 6.28);
    const phase = parentBr ? parentBr.nodes[parentIdx].wind[2] : phR, phLag = parentBr ? (phR - 3.14) * 0.06 : 0;
    br.nodes.push({ pos: [...p], dir: [...d], normal: [...n], radius: baseR, u: 0, wind: [baseWind, order * 0.18, phase], ao: 1.0 });

    // Resumable: extend(maxSteps) grows up to maxSteps more steps, keeping the axis's
    // state (position, frame, step, streams) between calls; finish() deposits its
    // leaves' shade and sets its buds' laterals going.
    let i = 0, stopped = false;
    let freeFrom = 0;   // arc length where it last touched a support (circumnutation)
    br.extend = (maxSteps) => {
      for (; i < segs && !stopped && maxSteps > 0; i++, maxSteps--) {
        const u = (i + 1) / segs;
        const sArc = i * ds;

        // 1. Gravitropism & order-weighted self-weight sag (vanish at 0g)
        // gravTropOnset (m): gravitropism ramps up over this length from the axis base,
        // so an axis first grows out along its insertion angle and then turns (an elbow)
        const onsetT = c.gravTropOnset > 0 ? clamp(sArc / c.gravTropOnset, 0, 1) : 1;
        // A shoot turning toward gravity (gravTrop > 0) that points straight up has no
        // torque (sin 180 = 0) but tips over from the slightest lean: give it one
        let gPerp = V3.perp(gravDir, d);
        if (c.gravTrop > 0 && V3.len(gPerp) < 0.2 && V3.dot(d, gravDir) < 0) gPerp = V3.addS(gPerp, n, 0.2);
        const fGrav = V3.scale(gPerp, s_gSense * c.gravTrop * 0.85 * ds * onsetT * onsetT * (3 - 2 * onsetT));
        const fSag = V3.scale(V3.perp(gravDir, d), s_g * gmSag * c.sag * flex * (0.25 + u * 0.95) * ds);
        // 2. Phototropism (dominant directional cue at 0g)
        const fPhoto = V3.scale(V3.perp(lightDir, d), c.photo * photoZeroBoost * 0.85 * ds);
        // 3. Autotropism (self-straightening prevents 0g spaghetti)
        const fAuto = V3.scale(V3.perp(refDir, d), c.auto * 1.15 * ds);
        // 4. 3D space competition (avoid crowded canopy voxels)
        // (not for an early shoot: the field holds the mature crown, not there when it grew)
        const fSpace = growingEarly ? [0, 0, 0] : V3.scale(V3.perp(lightField.avoidGrad(p), d), c.spaceComp * 0.55 * ds);
        // 5. Nutation's imprint (curvature nutationDegPerM at full noise)
        const bVec = V3.cross(d, n);
        const nAmp = deg2rad(c.nutationDegPerM) * ds, nz = noiseAt(sArc);
        const fNoise = V3.add(V3.scale(n, nz[0] * nAmp), V3.scale(bVec, nz[1] * nAmp));

        let fTotal = V3.add(V3.add(fGrav, fSag), V3.add(V3.add(fPhoto, fAuto), V3.add(fSpace, fNoise)));

        // 5b. Aquatic buoyancy & fluid current (active when submerged below waterLevel)
        if (waterY > 0.02 && p[1] < waterY) {
          const fBuoy = V3.scale(V3.perp([0, 1, 0], d), s_g * c.buoyancy * 1.65 * ds);
          const fCurr = V3.scale(V3.perp(windDir, d), c.fluidCurrent * 1.45 * ds);
          fTotal = V3.add(fTotal, V3.add(fBuoy, fCurr));
        }

        // 5c. Prevailing wind flagging (krummholz leeward deformation)
        if (c.windFlagging > 0.01) {
          fTotal = V3.add(fTotal, V3.scale(V3.perp(windDir, d), c.windFlagging * c.windFlagWeight * ds));
        }

        // 6. Prostrate ground conformance (1g runners hug soil; 0g float freely)
        if (effProst > 0.02) {
          const hz = V3.norm(V3.addS(d, upAxis, -V3.dot(d, upAxis)));
          const targetY = Math.max(0.03, baseR * 1.25);
          const desired = V3.norm(V3.addS(hz, upAxis, clamp((targetY - heightOf(p)) * 1.8, -1.2, 0.8)));
          fTotal = V3.add(fTotal, V3.scale(V3.perp(desired, d), effProst * 3.8 * ds));
        }

        // 6b. A climbing stem holds itself up for selfSupportLength (m) of growth beyond its
        // last support (0: any length); past that, over about as much again, its own weight
        // wins: it arches over and comes down (only under gravity)
        const SSL = c.selfSupportLength;
        const flop = SSL > 0 && c.climbingMode !== 'none' && s_g > 0.05 ? clamp((sArc - freeFrom - SSL) / SSL, 0, 1) : 0;
        if (flop > 0) {
          let gp = V3.perp(gravDir, d);
          if (V3.len(gp) < 0.2 && V3.dot(d, gravDir) < 0) gp = V3.addS(gp, n, 0.2);   // (straight up: lean first)
          fTotal = V3.add(V3.scale(fTotal, 1 - flop), V3.scale(gp, flop * Math.min(1, s_g) * 5 * ds));
        }

        // 7. Thigmotropism & obstacle avoidance
        const surf = querySurface(p, SUP);
        // Circumnutation (circumnutationRadius > 0): a free climbing tip sweeps in circles
        // many times per metre it grows, wider the longer it has grown free (full width
        // after three radii); it catches a support within its sweep and misses one beyond.
        // Off (0): it bends toward any support within 1.8 m.
        const CN = c.circumnutationRadius;
        const reach = CN > 0 ? Math.max(baseR + c.climbContactGap, CN * clamp((sArc - freeFrom) / (3 * CN), 0.15, 1)) : 1.8;
        if (surf) {
          if (c.climbingMode !== 'none' && c.thigmoWeight > 0.01 && surf.dist < reach) {
            // climbContactGap (m): how near its surface comes before it runs along the support
            if (surf.dist > baseR + c.climbContactGap) {   // its surface, not its centre, nears the support
              const toSurf = V3.norm(V3.sub(surf.closest, p));
              fTotal = V3.add(fTotal, V3.scale(V3.perp(toSurf, d), c.thigmoWeight * 2.2 * ds));
            } else {
              // up (or toward the light at 0 g) along a wall or post; along a wire or
              // beam, onward the way the shoot is heading (up it if it stands upright)
              const pref = s_g > 0.05 ? [0, 1, 0] : lightDir;
              let tangUp;
              if (surf.axis) {
                const pa = V3.dot(pref, surf.axis);
                tangUp = V3.scale(surf.axis, Math.abs(pa) > 0.5 ? Math.sign(pa) : (Math.sign(V3.dot(d, surf.axis)) || 1));
              } else tangUp = V3.norm(V3.perp(pref, surf.normal));
              const tangSide = V3.norm(V3.cross(surf.normal, tangUp));
              // twining spirals round; clinging (adventitious roots) holds the shoot's own
              // heading flat on the surface, bent up a little and pressed onto it, so side
              // shoots fan out across a wall
              let climbDir;
              if (c.climbingMode === 'twining') climbDir = V3.norm(V3.add(V3.scale(tangUp, 0.58), V3.scale(tangSide, 0.82)));
              // tied (trained by a gardener): held along the support; a shoot heading up
              // across a level wire or beam is tied where it crosses and keeps its heading
              else if (c.climbingMode === 'tied') climbDir = surf.axis && Math.abs(V3.dot(pref, surf.axis)) < 0.5 && V3.dot(d, pref) > 0.7 ? d : tangUp;
              else {
                const own = V3.perp(d, surf.normal), ol = V3.len(own);
                climbDir = V3.norm(V3.addS(V3.add(ol > 1e-3 ? V3.scale(own, 1 / ol) : tangUp, V3.scale(tangUp, 0.45)), surf.normal, -0.25));
              }
              fTotal = V3.add(fTotal, V3.scale(V3.perp(climbDir, d), c.thigmoWeight * 3.4 * ds));
            }
          } else if (surf.dist < 0.25 && !(CN > 0 && c.climbingMode !== 'none')) {   // (a searching climber brushes past)
            fTotal = V3.add(fTotal, V3.scale(V3.perp(surf.normal, d), (0.25 - surf.dist) * 8.0 * ds));
          }
        }

        const fMag = V3.len(fTotal);
        if (fMag > 1e-5) {
          // The bend limit is per metre (bendLimit x 2.5 rad/m: the old per-step limit
          // at the old 0.22 m step), so finer steps don't allow sharper curves
          const maxBend = Math.min(0.42, c.bendLimit * 2.5 * ds);
          const ang = maxBend * Math.tanh(fMag / maxBend);
          const nextD = V3.norm(V3.add(V3.scale(d, Math.cos(ang)), V3.scale(V3.scale(fTotal, 1 / fMag), Math.sin(ang))));
          n = transport(d, n, nextD);
          d = nextD;
        }
        if (Math.abs(torsionStep) > 1e-5) n = V3.norm(V3.rotAxis(n, d, torsionStep));

        p = V3.addS(p, d, ds);

        // Ground clamp so weeping/prostrate limbs stay above floor
        const floorY = effProst > 0.05 ? Math.max(0.025, baseR * 1.1) : 0.08;
        let supported = false;   // resting on the ground or clinging to a support (wind sway)
        let supN = null;         // the support's outward normal where the stem rests on it
        let supR = Infinity;     // and its radius of curvature there (a wall: Infinity)
        if (heightOf(p) < floorY && (order > 0 || effProst > 0.05 || flop > 0)) {
          // an early shoot that comes down to the ground stops there (it would be shaded
          // out under the crown, not run along the ground)
          if (growingEarly && effProst <= 0.05 && i > 2) { stopped = true; break; }
          p = liftTo(p, floorY); supported = s_g > 0.05;
          if (V3.dot(d, upAxis) < 0) {
            const nextD = alongSubstrate(d, 0.02);
            n = transport(d, n, nextD);
            d = nextD;
          }
        }
        // A prostrate stem lying along the ground rests on it
        if (effProst > 0.2 && s_g > 0.05 && heightOf(p) < Math.max(0.03, baseR * 1.25) * 1.6 + 0.02) supported = true;
        // Resting against the support: held at its surface where it is now (not where
        // it was before this step) and turned to run along it, not into it (standing off
        // 2.5 cm, or climbContactGap if less: thin vines hug thin poles)
        const sNow = surf ? querySurface(p, SUP) : null;
        if (sNow && sNow.dist < baseR + Math.min(0.02, c.climbContactGap)) {
          p = V3.addS(sNow.closest, sNow.normal, baseR + Math.min(0.025, c.climbContactGap));
          supported = true; supN = sNow.normal; supR = sNow.r || Infinity; freeFrom = sArc;
          const dn = V3.dot(d, sNow.normal);
          if (dn < 0) {
            const nextD = V3.norm(V3.addS(d, sNow.normal, -dn));
            n = transport(d, n, nextD);
            d = nextD;
          }
        }

        // Occupancy per metre of stem (it was per growth step: short internodes, which
        // take one step each, shaded the crown many times over), at the 0.22 m reference step
        if (!growingEarly) lightField.add(p, (0.25 + (order > 0 ? 0.18 : 0.1)) * Math.min(1, ds / 0.22));
        // the stem's own shade: its silhouette (diameter x length)
        const stemA = 2 * baseR * (1 - 0.55 * u) * ds;
        if (!growingEarly) foliage.add(p, stemA);
        const wSway = clamp(baseWind + u * (0.24 + order * 0.22), 0, 1);
        const isNode = (i + 1) % stepsPerNode === 0;
        br.nodes.push({ pos: [...p], dir: [...d], normal: [...n], radius: baseR * (1 - 0.55 * u), u, wind: [wSway, clamp(order * 0.25 + u * 0.35, 0, 1), phase + phLag * u], ao: 1, stemA,
          isNode, buds: isNode ? budsAt(nodeJ++) : null, supported, supN, supR });

        // Sympodial / dichotomous early apical termination: the apex of this axis forks at a node
        if (isNode && order < effMaxOrd - 1 && c.habit !== 'monopodial' && u > 0.55 && rng.next() < c.forkProb * 0.38) {
          // forkCount: shoots at a fork (unset: two, or two or three on a sympodial axis);
          // 1, a monochasial sympodium: one bud carries the stem on
          const forks = c.forkCount > 0 ? Math.max(1, Math.round(c.forkCount)) : c.habit === 'dichotomous' ? 2 : (rng.next() < 0.65 ? 2 : 3);
          const forkAng = deg2rad(c.forkAngle);
          const baseAz = rng.range(0, Math.PI * 2);
          // flat pads fork in their own plane, from the rim: side by side, edge to edge
          // (a third one straight on), each turned a little out of its parent's plane
          const isPad = c.crossSectionMode === 'cladode_flat';
          for (let f = 0; f < forks; f++) {
            const jit = rng.signed() * 0.25;
            const az = isPad ? (f === 2 ? 0 : f * Math.PI) + jit * 0.3 : baseAz + (f / forks) * Math.PI * 2 + jit;
            const rad = V3.rotAxis(n, d, az), fa = isPad && f === 2 ? forkAng * 0.15 : forkAng;
            const chD = V3.norm(V3.add(V3.scale(d, Math.cos(fa)), V3.scale(rad, Math.sin(fa))));
            const chN = isPad ? V3.rotAxis(transport(d, n, chD), chD, (hash32(seed, i + 1, 200 + f) / 4294967296 - 0.5) * 0.7) : null;
            queueAxis(br, i + 1, [order + 1, p, chD, chD, length * rng.range(c.forkLengthMin, c.forkLengthMax), baseR * 0.68, br, i + 1, wSway, hash32(seed, i + 1, 100 + f), chN, c.forkContinuesAxis ? so : null]);
          }
          stopped = true;   // the apex is spent
          break;
        }

        // Node deflection: the next internode sets off at nodeDeflectionDeg away from
        // this node's bud (the bud on the elbow's outer side), as flexuous and sympodial
        // stems zig-zag. Buds round the node (opposite, whorled) cancel: no deflection.
        if (isNode && c.nodeDeflectionDeg > 0) {
          const bs = br.nodes[br.nodes.length - 1].buds;
          let bx = 0, by = 0;
          for (const a of bs) { bx += Math.cos(a); by += Math.sin(a); }
          const k = Math.hypot(bx, by) / bs.length;
          if (k > 1e-6) {
            const away = V3.rotAxis(n, d, Math.atan2(by, bx) + Math.PI);
            const ang = deg2rad(c.nodeDeflectionDeg) * k * (1 + 0.25 * dnrng.signed());
            const nextD = V3.norm(V3.add(V3.scale(d, Math.cos(ang)), V3.scale(away, Math.sin(ang))));
            n = transport(d, n, nextD);
            d = nextD;
          }
        }
      }
      return i >= segs || stopped;
    };
    br.finish = () => {
      // This axis's mature leaves now shade what grows after it (breadth-first: the next orders)
      br.LA = nodeLeafAreas(br);
      const om = clamp(c.clumpingIndex, 0.05, 1);
      for (let i = 0; i < br.nodes.length; i++) if (br.LA[i] > 0) foliage.add(br.nodes[i].pos, br.LA[i] * om);

      // Spawn lateral branches along phyllotactic nodes. Where buds sit and whether
      // they break belong to this axis (c); how the laterals grow, to their order (cc).
      if (order < effMaxOrd - 1 && pendingAxes() < MAX_BRANCHES) {
        for (let i = 1; i < br.nodes.length; i++) {
          const nd = br.nodes[i];
          if (!nd.isNode || nd.u < c.spawnStart) continue;
          // a bud in too deep a shade for its order stays dormant (not on an early shoot:
          // the mature crown's shade was not there; the checkpoints shed it)
          if (!growingEarly && order > 0 && c.shadeTol < 1 && lightAt(nd.pos) < (1 - c.shadeTol) * 0.32) continue;

          if (rng.next() > c.budBreakProb) continue;

          for (let w = 0; w < nd.buds.length; w++) {
            if (pendingAxes() >= MAX_BRANCHES) break;
            // (a flat pad's shoots leave from its rim: the bud's nearer edge)
            const budAz = c.crossSectionMode === 'cladode_flat' ? (Math.cos(nd.buds[w]) >= 0 ? 0 : Math.PI) : nd.buds[w];
            const rad = V3.rotAxis(nd.normal, nd.dir, budAz + rng.signed() * deg2rad(c.azimuthJitter));
            const insAng = deg2rad(cc.insertionAngle + rng.signed() * cc.insertionJitter);
            const chD = V3.norm(V3.add(V3.scale(nd.dir, Math.cos(insAng)), V3.scale(rad, Math.sin(insAng))));
            // Wind flagging suppresses windward bud outgrowth
            if (c.windFlagging > 0.05 && V3.dot(chD, windDir) < -0.15 && rng.next() < c.windFlagging * 0.85) continue;
            // lateralLengthTaper: how much shorter laterals get toward the axis tip (1 ~ conical)
            const lenWeight = mix(Math.max(0.03, 1.05 - nd.u * c.lateralLengthTaper), 0.45 + Math.sin(nd.u * Math.PI) * 0.65, c.acrotony);
            const chLen = length * cc.lengthRatio * lenWeight * rng.range(cc.lateralLengthMin, cc.lateralLengthMax);
            // Branch complement: a bud that breaks may give several shoots side by side
            // (bamboos: a fan of branches at each culm node), spread round the axis by
            // complementSpreadDeg, the outer ones shorter. 1 = a single shoot.
            const nComp = Math.max(1, Math.round(c.branchComplement));
            for (let j = 0; j < nComp; j++) {
              if (pendingAxes() >= MAX_BRANCHES) break;
              const off = nComp > 1 ? (j - (nComp - 1) / 2) / ((nComp - 1) / 2) : 0;
              const dj = nComp > 1 ? V3.norm(V3.rotAxis(chD, nd.dir, off * deg2rad(c.complementSpreadDeg) * 0.5)) : chD;
              const lj = chLen * (1 - 0.35 * Math.abs(off));
              // a side pad keeps its parent pad's plane, turned a little out of it
              const chN = c.crossSectionMode === 'cladode_flat' ? V3.rotAxis(transport(nd.dir, nd.normal, dj), dj, (hash32(seed, i, 300 + w) / 4294967296 - 0.5) * 0.7) : null;
              queueAxis(br, i, [order + 1, nd.pos, dj, dj, lj, nd.radius * (nComp > 1 ? 0.5 : 0.65), br, i, nd.wind[0], j === 0 ? hash32(seed, i, w) : hash32(seed, i, w * 31 + j), chN]);
            }
          }
        }
      }
      // Early shoots below spawnStart (earlyShootStart): the same buds, by their own
      // hashed draws (the axis's stream, above, is untouched), grown later (growEarly)
      if (order < effMaxOrd - 1 && c.earlyShootStart < c.spawnStart) {
        for (let i = 1; i < br.nodes.length; i++) {
          const nd = br.nodes[i];
          if (!nd.isNode || nd.u < c.earlyShootStart || nd.u >= c.spawnStart) continue;
          // (no dormancy test: the crown that shades these buds at maturity was not there)
          const hq = (w, salt) => hash32(seed, i * 64 + w, salt) / 4294967296;
          if (hq(0, 0x657262) > c.budBreakProb) continue;
          for (let w = 0; w < nd.buds.length; w++) {
            const rad = V3.rotAxis(nd.normal, nd.dir, nd.buds[w] + (hq(w, 0x65617a) * 2 - 1) * deg2rad(c.azimuthJitter));
            const insAng = deg2rad(cc.insertionAngle + (hq(w, 0x65696e) * 2 - 1) * cc.insertionJitter);
            const chD = V3.norm(V3.add(V3.scale(nd.dir, Math.cos(insAng)), V3.scale(rad, Math.sin(insAng))));
            const lenWeight = mix(Math.max(0.03, 1.05 - nd.u * c.lateralLengthTaper), 0.45 + Math.sin(nd.u * Math.PI) * 0.65, c.acrotony);
            // (a low shoot grows little longer than its height: it would sag to the ground)
            const chLen = Math.min(length * cc.lengthRatio * lenWeight * mix(cc.lateralLengthMin, cc.lateralLengthMax, hq(w, 0x656c6e)),
              Math.max(0.3, 1.2 * heightOf(nd.pos)));
            queueEarly(br, i, [order + 1, nd.pos, chD, chD, chLen, nd.radius * 0.65, br, i, nd.wind[0], hash32(seed, i, w, 0x656172)]);
          }
        }
      }
    };
    br.extend(Infinity);
    br.finish();
    br.extend = br.finish = null;   // (they hold the axis's growth state)
    return br;
  }

  const effH = cfg.trunkHeight * gmLen;                    // mature: age cuts it back
  const effR = cfg.trunkRadius * Math.pow(age, 0.72);      // tip radii by age (pipe pass)
  const R0 = cfg.trunkRadius;
  const effLeafSz = cfg.leafSize * mix(0.38, 1.0, age);

  if (meristem === 'branching_axes' || meristem === 'apical_rosette') {
    const stems = meristem === 'apical_rosette' ? 1 : Math.max(1, Math.round(cfg.stemCount));
    const spreadRad = deg2rad(cfg.basalSpread);
    for (let s = 0; s < stems; s++) {
      const a = (s / stems) * Math.PI * 2 + rng.signed() * 0.22;
      const ro = stems > 1 ? cfg.crownRadius * Math.sqrt(rng.range(0.15, 1.0)) : 0;
      const radSub = V3.add(V3.scale(sideAxisX, Math.cos(a)), V3.scale(sideAxisZ, Math.sin(a)));
      const sp = V3.addS(V3.scale(radSub, ro), upAxis, effProst > 0.1 ? R0 * 1.15 : 0);
      const tilt = mix(stems > 1 ? spreadRad * rng.range(0.45, 1.05) : spreadRad, Math.PI * 0.48, effProst);
      const sd = V3.norm(V3.add(V3.scale(upAxis, Math.cos(tilt)), V3.scale(radSub, Math.sin(tilt))));
      queueAxis(null, -1, [0, sp, sd, sd, effH * (stems > 1 ? rng.range(0.75, 1.15) : 1.0), R0, null, -1, 0, hash32(cfg.seed, 0x73746d, s)]);
    }
    // rosette.suckerCount: an apical rosette's suckers, shoots from the corm round the
    // stem, each a younger stem of the plant with its own crown. The k-th emerges at
    // suckerEmergence + k suckerInterval (e) of the time to maturity and grows as the
    // plant does from then (dateAxis), so the plant at maturity carries it at the size
    // the plant had at 1 - e: its length then, its girth as the stem's to the 3/4. It
    // stands suckerSpacing base radii out from the stem's surface, leaning suckerLeanDeg out.
    if (meristem === 'apical_rosette') {
      const gfwd = (x) => Math.pow((1 - Math.exp(-kG * x)) / (1 - Math.exp(-kG)), pG);
      const nS = clamp(Math.round(cfg.suckerCount || 0), 0, 6), srng = new PRNG(hash32(cfg.seed, 0x73636b) || 1), a0 = srng.range(0, Math.PI * 2);
      for (let k = 0; k < nS; k++) {
        const e = Math.max(0, cfg.suckerEmergence + k * Math.max(0, cfg.suckerInterval));
        if (e > 0.92) break;
        const f = gfwd(1 - e), r = R0 * Math.pow(f, 0.75), a = a0 + k * 2.39996 + srng.signed() * 0.3;
        const radSub = V3.add(V3.scale(sideAxisX, Math.cos(a)), V3.scale(sideAxisZ, Math.sin(a)));
        const lean = deg2rad(clamp(cfg.suckerLeanDeg, 0, 45));
        const sd = V3.norm(V3.add(V3.scale(upAxis, Math.cos(lean)), V3.scale(radSub, Math.sin(lean))));
        const seed = hash32(cfg.seed, 0x73636b, k + 1);
        suckerOf.set(seed, { e, f });
        queueAxis(null, -1, [0, V3.scale(radSub, R0 * (1 + Math.max(0, cfg.suckerSpacing)) + r), sd, sd, effH * f, r, null, -1, 0, seed]);
      }
    }
    growQueued();
    for (const br of branches) if (!br.parentBr && suckerOf.has(br.seed)) br.sucker = suckerOf.get(br.seed);
    growEarly();
  }

  // ---- THE PIPE MODEL (DA VINCI'S VASCULAR RULE), FOR THE MATURE PLANT ----
  // Run in PASS 1A on the plant at maturity; PASS 2 thins the wood to the age.
  // pipeModel 'tips': an axis starts at a set tip radius and thickens only where its
  // children join (r^pipeExp adds up). 'leaf_area' (Shinozaki's pipe model): the
  // foliage carries the wood, each unit of leaf area needing woodAreaPerLeafArea of
  // stem cross-section below it (sapwood plus the disused pipes of past leaves), so
  // twigs stay as thin as their tips and the trunk follows the whole crown's leaf area.
  // Older wood also holds the disused pipes of leaves since shed: the cross-section grows
  // by 1 + disusedPipesPerYear x the wood's age (years from the node forming to maturity
  // or to the axis's death), so long young axes stay thin and old wood thickens.
  const pipeRadii = (LAof) => {
    const pipeEnd = (br) => Math.min(br.death === undefined ? Y : br.death, Y);
    const useLeafPipes = cfg.pipeModel === 'leaf_area';
    const pipeP = clamp(cfg.pipeExp, 1.8, 3.0);
    const tipRBase = cfg.crossSectionMode === 'ribbed' ? R0 * 0.62 : Math.max(0.008, R0 * 0.085);
    for (let bi = branches.length - 1; bi >= 0; bi--) {
      const br = branches[bi];
      const tipFrac = OC(SO(br)).tipRadiusFraction;   // of the trunk's base radius; unset: the old rule
      const tipR = tipFrac != null ? R0 * tipFrac
        : (useLeafPipes ? 0.003
        : (br.order === 0 && meristem === 'apical_rosette' ? br.baseR * 0.58 : tipRBase * Math.pow(0.78, br.order)));   // (a sucker: its own)
      let pipeSum = Math.pow(tipR, pipeP);
      const LA = useLeafPipes ? LAof(br) : null;
      let leafA = 0;
      for (let i = br.nodes.length - 1; i >= 0; i--) {
        for (const ch of br.children) {
          if (ch.nodeIdx === i) pipeSum += useLeafPipes ? ch.branch.pipeS0 : Math.pow(ch.branch.nodes[0].radius, pipeP);
        }
        let r;
        if (useLeafPipes) {
          // this axis's own leaves above i form one pipe (areas add); it joins the
          // tip and the children (their working pipes only) by the da Vinci rule
          leafA += LA[i];
          const rL = Math.sqrt(cfg.woodAreaPerLeafArea * leafA / Math.PI);
          const S = pipeSum + Math.pow(rL, pipeP);
          if (i === 0) br.pipeS0 = S;
          const woodAge = Math.max(0, pipeEnd(br) - (br.nodes[i].t || 0));
          r = Math.pow(S, 1 / pipeP) * Math.sqrt(1 + cfg.disusedPipesPerYear * woodAge);
        } else {
          r = Math.pow(pipeSum, 1 / pipeP);
        }
        if (br.order === 0 && (meristem === 'branching_axes' || meristem === 'apical_rosette') && cfg.crossSectionMode === 'circular') {
          const flareT = Math.pow(Math.max(0, 1 - br.nodes[i].u * 4.5), 2);
          r *= 1 + (cfg.flare - 1) * flareT;
          // Non-monotonic caudex water-storage swelling (baobabs / bottle trees)
          if (cfg.caudexSwelling > 0.01) {
            const dp = (br.nodes[i].u - cfg.caudexPeak) / 0.30;
            r *= 1 + cfg.caudexSwelling * Math.exp(-dp * dp);
          }
        }
        // Smooth natural tip tapering on non-ribbed terminal shoots
        if (i === br.nodes.length - 1 && br.children.length === 0 && cfg.crossSectionMode === 'circular' && meristem !== 'apical_rosette') {
          r *= OC(SO(br)).tipTaper;
        }
        br.nodes[i].radius = r;
      }
    }
    // Radius smoothing: the pipe model steps the radius at every junction; blur it along
    // the axis over radiusSmoothing x the local radius, so the stem swells smoothly
    // below a branch instead of in a step (ends kept: base flare and tip taper)
    if (cfg.radiusSmoothing > 0) {
      for (const br of branches) {
        const nn = br.nodes.length;
        if (nn < 4) continue;
        const sArr = [0];
        for (let i = 1; i < nn; i++) sArr.push(sArr[i - 1] + V3.len(V3.sub(br.nodes[i].pos, br.nodes[i - 1].pos)));
        const r0 = br.nodes.map(nd => nd.radius);
        for (let i = 1; i < nn - 1; i++) {
          const sig = Math.max(1e-4, cfg.radiusSmoothing * r0[i]);
          let sw = 0, sr = 0;
          for (let j = 0; j < nn; j++) {
            const x = (sArr[j] - sArr[i]) / sig;
            if (x * x > 16) continue;
            const w = Math.exp(-0.5 * x * x); sw += w; sr += w * r0[j];
          }
          br.nodes[i].radius = sr / sw;
        }
      }
    }

    // Junction cap, top-down once every radius is final (parents come before their
    // children in `branches`): no axis is thicker than 0.88 of its parent where it
    // attaches. The whole axis is capped, not only its base ring, so it never
    // thickens just past the junction.
    for (const br of branches) {
      if (br.order === 0 || !br.parentBr) continue;
      const cap = br.parentBr.nodes[br.parentIdx].radius * OC(SO(br)).junctionCap;
      for (const nd of br.nodes) nd.radius = Math.min(nd.radius, cap);
    }
  };

  const rootPlan = [];   // aerial roots: { br, i, nd, u } (PASS 1A, grown in PASS 1B)
  let freshShootR = Infinity;   // (m) PASS 1A
  let leafAreaMax = null;       // (axis, t) -> the most leaf area it had carried by t (m^2), PASS 1A
  // Foliage playback (PASS 4, docs/playback-notes.md): every leaf ever grown is output
  // with the years it shows, solved through the date blend as the tubes are. Kept before
  // the cut (PASS 1A): each node's history date (nd.th), which child gives a node its
  // crown time (setCrownT, by position: br.kidsAt, br.crownIdx), each axis's death as
  // played back (br.deathX), and an early shoot's bare time, which earlyBare finds from
  // the whole plant's foliage: on a grid of ages (br.bfGrid), interpolated.
  const shownAtX = (T, s) => { const den = Y - T + s; return Math.max(0, den > 1e-9 ? s * Y / den : T); };
  const PB_GRID = 24;
  function playbackPrep(earlyBare) {
    for (const br of branches) {
      for (const nd of br.nodes) nd.th = nd.t0 !== undefined ? nd.t0 : nd.t;
      const n = br.nodes.length, has = new Array(n).fill(false), ci = new Int32Array(n).fill(-1);
      br.kidsAt = new Map();
      for (const ch of br.children) {
        has[ch.nodeIdx] = true;
        if (!br.kidsAt.has(ch.nodeIdx)) br.kidsAt.set(ch.nodeIdx, []);
        br.kidsAt.get(ch.nodeIdx).push(ch.branch);
      }
      for (let i = n - 1, f = -1; i >= 0; i--) { if (has[i]) f = i; ci[i] = f; }
      for (let i = 0, b = -1; i < n; i++) { if (has[i]) b = i; if (ci[i] < 0) ci[i] = b; }
      br.crownIdx = ci;
      const D = br.death0 !== undefined ? br.death0 : br.death;
      br.deathX = isFinite(D) ? shownAtX(D, br.tsMap ? br.tsMap(D) : D) : Infinity;
      if (br.parentBr && br.parentBr.deathX !== undefined) br.deathX = Math.min(br.deathX, br.parentBr.deathX);   // (parents come first)
    }
    const early = branches.filter(br => br.early);
    if (!early.length || !earlyBare) return;
    // the dates at age x (PASS 1A's blend), earlyBare on them, then everything put back
    const keepT = branches.map(br => br.nodes.map(nd => nd.t)), keepB = branches.map(br => [br.birth, br.renewFrom, br.bareFrom]);
    for (const br of early) br.bfGrid = { A, v: new Float64Array(PB_GRID + 1) };
    for (let g = 0; g <= PB_GRID; g++) {
      const x = A * g / PB_GRID, keep = 1 - x / Y, blend = (T, m) => isFinite(T) ? T - (T - m) * keep : T;
      for (const br of branches) {
        for (const nd of br.nodes) nd.t = nd.ts !== undefined ? blend(nd.th, nd.ts) : nd.th;
        br.birth = br.nodes[0].t;
        if (br.early && br.tsMap && br.renewFrom0 !== undefined) br.renewFrom = blend(br.renewFrom0, br.tsMap(br.renewFrom0));
      }
      earlyBare();
      for (const br of early) br.bfGrid.v[g] = br.bareFrom;
    }
    branches.forEach((br, k) => { br.nodes.forEach((nd, i) => { nd.t = keepT[k][i]; }); [br.birth, br.renewFrom, br.bareFrom] = keepB[k]; });
  }
  let tubeAxes = null;          // every axis ever grown, with all its nodes (nodesAll): the tubes, PASS 1A
  const matureList = [];   // the axes at maturity, with their full nodes (nodesM, childrenM)
  pass('shading history', 0.18);
  // ---- PASS 1A: SELF-SHADING SHED, THEN CUT BACK TO THE AGE ----
  // Light is checked at four points of the plant's life, on the foliage it had then.
  // Shoots whose foliage gets less light than their order's shadeTol allows go bare
  // (again while any do: each shedding lets light back in); axes left with no leaves
  // on them or above them die. Each does so at its own time in the interval before the
  // checkpoint, so crowns hollow and lift gradually as the plant ages. The trunk stays.
  {
    // Dating: a growth front moves out along every path from the base, reaching every
    // tip in the last year. A node at path distance d from the base, with the longest
    // path h from it to a tip beyond, formed when d / (d + h) of that path had grown:
    // inner wood early, the twigs at the crown's surface last.
    // (early shoots are dated after, from their buds: they take no part in the paths)
    const ownKids = (x) => x.children.filter(ch => !ch.branch.early);
    const H = new Map();   // per axis: longest path to a tip from each node
    for (let bi = branches.length - 1; bi >= 0; bi--) {
      const br = branches[bi], N = br.nodes, h = new Float64Array(N.length);
      if (br.early) continue;
      const chH = new Map();
      // an end twig grows in its own season (below), not as part of the path ahead
      // (a fork at an axis's end continues the stem: it is part of the path)
      const isTwig = (x) => x.order > 0 && !ownKids(x).length && x.parentIdx < x.parentBr.nodes.length - 1;
      for (const ch of ownKids(br)) { const hh = H.get(ch.branch); if (hh && !isTwig(ch.branch)) chH.set(ch.nodeIdx, Math.max(chH.get(ch.nodeIdx) || 0, hh[0])); }
      for (let i = N.length - 1; i >= 0; i--) {
        const up = i + 1 < N.length ? h[i + 1] + V3.len(V3.sub(N[i + 1].pos, N[i].pos)) : 0;
        h[i] = Math.max(up, chH.get(i) || 0);
      }
      H.set(br, h);
    }
    let earlyBare = null;
    const shownDates = (br) => {
      const N = br.nodes, P = br.parentBr ? br.parentBr.nodes : null;
      if (!P) { for (const nd of N) nd.ts = nd.t; return; }
      const b = Math.min(N[0].t, P[Math.min(br.parentIdx, P.length - 1)].ts), t0 = N[0].t, k = Y - t0 > 1e-9 ? (Y - b) / (Y - t0) : 0;
      // (the last seasons' growth keeps its dates: no jump into maturity)
      const late = Y - foliageYrs;
      br.tsMap = (T) => T >= late || !isFinite(T) ? T : Math.min(T, b + Math.max(0, T - t0) * k);
      for (const nd of N) nd.ts = br.tsMap(nd.t);
    };
    const dateAxis = (br, d0) => {
      const N = br.nodes, h = H.get(br);
      let d = d0;
      for (let i = 0; i < N.length; i++) {
        if (i > 0) d += V3.len(V3.sub(N[i].pos, N[i - 1].pos));
        N[i].t = d + h[i] > 1e-9 ? Y * ginv(d / (d + h[i])) : 0;
        N[i].d = d;
      }
      // a sucker grows as the plant's stem did, from its emergence (its stem the plant's
      // first, its length that one's then)
      if (br.sucker) {
        const Hm = Math.max(1e-9, H.get(branches[0])[0]), tS = br.sucker.e * Y;
        // (its tip at maturity exactly: tS + Y ginv(gfwd(1 - e)) can round past it)
        for (let i = 0; i < N.length; i++) N[i].t = Math.min(Y, tS + Y * ginv(clamp(N[i].d / Hm, 0, 1)));
      }
      // An end twig (carrying no axes) is one season's shoot: it grows within a year
      // of the front reaching its base (crowns renew their twigs every year)
      if (br.order > 0 && !ownKids(br).length && N.length > 1 && br.parentIdx < br.parentBr.nodes.length - 1) {
        const b = br.parentBr ? br.parentBr.nodes[br.parentIdx].t : N[0].t;   // its bud's node formed
        const D = Math.min(1, Y - b), L = Math.max(1e-9, N[N.length - 1].d - N[0].d);
        for (let i = 0; i < N.length; i++) N[i].t = b + D * ginv(clamp((N[i].d - N[0].d) / L, 0, 1));
      }
      // Shown dates (nd.ts, swapped in for a plant younger than mature at PASS 1A's end):
      // the dates above start a shoot only when the front along its own path reaches it,
      // after the node bearing it formed, so a young plant had no shoots above its oldest
      // limbs. Shown, a shoot sets off when the node bearing it forms and keeps its own
      // schedule, drawn from then to maturity (shownDates). The plant's history (shade,
      // shedding, wood) keeps the dates above, so the mature plant is unchanged.
      shownDates(br);
      br.birth = N[0].t;
      for (const ch of ownKids(br)) dateAxis(ch.branch, N[ch.nodeIdx].d);
    };
    for (const br of branches) if (!br.parentBr) dateAxis(br, 0);
    // Early shoots: each grows from its bud as the front would, at the plant's own rate
    // (the longest path in the growth time), and stops at its length: shoots that are
    // shed have no growth at the end (their leaves age off unless they keep spurs)
    {
      let Hmax = 0;
      for (const br of branches) if (!br.parentBr && H.get(br)) Hmax = Math.max(Hmax, H.get(br)[0]);
      const gfwd = (x) => Math.pow((1 - Math.exp(-kG * x)) / (1 - Math.exp(-kG)), pG);
      for (const br of branches) {
        if (!br.early) continue;   // parents come first
        const N = br.nodes, b = br.parentBr.nodes[br.parentIdx].t, u0 = gfwd(clamp(b / Y, 0, 1));
        let s = 0;
        for (let i = 0; i < N.length; i++) {
          if (i > 0) s += V3.len(V3.sub(N[i].pos, N[i - 1].pos));
          N[i].t = Math.max(b, Y * ginv(clamp(u0 + s / Math.max(1e-9, Hmax), 0, 1)));
          N[i].d = br.parentBr.nodes[br.parentIdx].d + s;
        }
        br.birth = N[0].t;
        br.renewFrom = br.renewFrom0 = N[N.length - 1].t - foliageYrs;   // (renewFrom0: the history's, for playback)
        shownDates(br);   // (parents come first)
      }
      // The crown rises as the plant grows: an early shoot keeps flushing at its tips until
      // its parent axis has grown so long that the shoot sits below the parent's
      // spawnStart (live crown a constant share of the axis), then goes bare and dies;
      // not before the plant's own crown has formed, which is what shades it out (each
      // shoot waits for its own share of the mature leaf area, a quarter to three quarters, so they
      // hand over gradually). Shade at the checkpoints may take it sooner.
      // (again for a younger plant, on the shown dates: earlyBare)
      H.clear();   // (earlyBare keeps this scope: H would keep every axis ever grown)
      earlyBare = () => {
      const M = 20, ownLA = new Float64Array(M + 1);
      {
        const own = (T) => {
          let la = 0;
          for (const br of branches) {
            if (br.early || !(br.birth <= T)) continue;
            const a = nodeLeafAreas(br, T, mix(0.38, 1.0, T / Y));
            for (let i = 0; i < a.length; i++) la += a[i];
          }
          return la;
        };
        for (let m = 1; m <= M; m++) ownLA[m] = Math.max(ownLA[m - 1], own((Y * m) / M));
      }
      const crownT = (q) => {
        const want = q * ownLA[M];
        for (let m = 1; m <= M; m++) if (ownLA[m] >= want) return (Y * (m - 1 + (want - ownLA[m - 1]) / Math.max(1e-12, ownLA[m] - ownLA[m - 1]))) / M;
        return Y;
      };
      for (const br of branches) {
        if (!br.early) continue;
        const P = br.parentBr.nodes, d0 = P[0].d, dBud = P[br.parentIdx].d - d0;
        const thr = OC(SO(br.parentBr)).spawnStart * mix(1.0, 1.3, hash32(br.seed, 0x6c6966) / 4294967296);
        // (an axis that stopped short of its length: when it stopped)
        let lift = P[P.length - 1].t;
        for (let j = br.parentIdx; j < P.length; j++) if ((P[j].d - d0) * thr >= dBud) { lift = P[j].t; break; }
        br.bareFrom = Math.max(br.birth + foliageYrs, lift, crownT(mix(0.25, 0.75, hash32(br.seed, 0x63726e) / 4294967296)));
        if (br.parentBr.early) br.bareFrom = Math.min(br.bareFrom, Math.max(br.birth, br.parentBr.bareFrom));   // (parents come first)
      }
      };
      earlyBare();
    }
    // each segment's crown time: the birth of the first side shoot at or beyond it
    // on its axis (or the last one before it; Infinity on an axis with none)
    const setCrownT = () => { for (const br of branches) {
      const N = br.nodes, sh = new Array(N.length).fill(Infinity);
      for (const ch of br.children) sh[ch.nodeIdx] = Math.min(sh[ch.nodeIdx], ch.branch.birth);
      let f = Infinity;
      for (let i = N.length - 1; i >= 0; i--) { if (sh[i] < Infinity) f = sh[i]; N[i].crownT = f; }
      let b = Infinity;
      for (let i = 0; i < N.length; i++) { if (sh[i] < Infinity) b = sh[i]; if (N[i].crownT === Infinity) N[i].crownT = b; }
    } };
    setCrownT();

    // whether an axis or any axis it carries bears leaves at some age
    const canLeaf = (br) => {
      if (br.canLeaf !== undefined) return br.canLeaf;
      const c = OC(SO(br));
      let v = false;
      if (c.leafyWhenYoung && c.leafComplexity !== 'spine_cluster' && !(c.stemChlorophyll > 0.5)) {
        const fs = Math.max(1, Math.floor(br.nMature * c.foliageStart));
        for (let i = fs; i < br.nodes.length && !v; i++) if (br.nodes[i].isNode || c.leafComplexity === 'needle') v = true;
      }
      for (const ch of br.children) if (canLeaf(ch.branch)) v = true;
      return (br.canLeaf = v);
    };
    const K = 4;
    const frac = (br, j) => hash32(br.seed, j, 0x736864) / 4294967296;
    const kill = (br, T) => { if (br.death <= T) return; br.death = T; for (const ch of br.children) kill(ch.branch, T); };
    const shadeOm = (br) => clamp(OC(SO(br)).clumpingIndex, 0.05, 1);   // its shade's share of its leaf area
    // An axis's stem shades by the foliage it carries: its radius there is the pipe
    // model's for the leaf area beyond that point (wood area = leaf area x
    // woodAreaPerLeafArea), so a twig casts a twig's shadow. Axes that carry no leaves
    // at any age (cactus pads, green or spined stems) shade by their grown silhouette.
    const waLA = Math.max(1e-6, cfg.woodAreaPerLeafArea);
    const deposit = (fl, T, mul) => {
      for (const br of branches) br.LAt = (br.birth <= T && br.death > T) ? nodeLeafAreas(br, T, mul) : null;
      // leaf area each axis carries in all (its own and its living axes'), tips first
      for (let bi = branches.length - 1; bi >= 0; bi--) {
        const br = branches[bi];
        let t = 0;
        if (br.LAt) { for (let i = 0; i < br.LAt.length; i++) t += br.LAt[i]; for (const ch of br.children) t += ch.branch.carried || 0; }
        br.carried = t;
      }
      for (const br of branches) {
        if (!br.LAt) continue;
        const om = shadeOm(br), byLeaves = canLeaf(br);
        // carried beyond each node, from the tip back
        const N = br.nodes, beyond = new Float64Array(N.length), chAt = new Float64Array(N.length);
        for (const ch of br.children) chAt[ch.nodeIdx] += ch.branch.carried || 0;
        for (let i = N.length - 1, acc = 0; i >= 0; i--) { acc += br.LAt[i] + chAt[i]; beyond[i] = acc; }
        for (let i = 0; i < N.length; i++) {
          const nd = N[i];
          if (nd.t > T) break;
          if (nd.stemA > 0) {
            if (!byLeaves) fl.add(nd.pos, nd.stemA);
            else if (i > 0 && beyond[i] > 0) fl.add(nd.pos, 2 * Math.sqrt(beyond[i] * waLA / Math.PI) * V3.len(V3.sub(nd.pos, N[i - 1].pos)));
          }
          if (br.LAt[i] > 0) fl.add(nd.pos, br.LAt[i] * om);
        }
      }
    };
    const sumLA = (br) => { let t = 0; if (br.LAt) for (let i = 0; i < br.LAt.length; i++) t += br.LAt[i]; return t; };
    for (let j = 1; j <= K; j++) {
      const T = (Y * j) / K, T0 = (Y * (j - 1)) / K;
      foliage = new FoliageLight(fieldExtent, lightRes);
      deposit(foliage, T, mix(0.38, 1.0, j / K));
      for (let pass = 0; pass < 6; pass++) {
        const doomed = [];
        for (const br of branches) {
          if (!br.LAt || br.order === 0) continue;
          const tol = OC(SO(br)).shadeTol;
          if (tol >= 1) continue;
          const tot = sumLA(br);
          if (tot <= 0) continue;
          // light on its foliage, from up to six of its leafy nodes, weighted by leaf area
          const leafy = [];
          for (let i = 0; i < br.nodes.length; i++) if (br.LAt[i] > 0) leafy.push(i);
          const stp = Math.max(1, Math.ceil(leafy.length / 6));
          let lit = 0, wt = 0;
          for (let q = 0; q < leafy.length; q += stp) { const i = leafy[q]; lit += br.LAt[i] * lightAt(br.nodes[i].pos); wt += br.LAt[i]; }
          if (lit / wt < (1 - tol) * 0.32) doomed.push(br);
        }
        if (!doomed.length) break;
        for (const br of doomed) {
          for (let i = 0; i < br.nodes.length; i++) if (br.LAt[i] > 0) foliage.add(br.nodes[i].pos, -br.LAt[i] * shadeOm(br));
          br.LAt.fill(0);
          br.bareFrom = Math.max(br.birth, mix(T0, T, frac(br, j)));
          for (let a = br; a; a = a.parentBr) a.lostShoots = true;
        }
      }
      // Spurs on older wood in too deep a shade for their order shed (inner crowns go
      // bare); each node by its own light, at its own time before the checkpoint
      for (const br of branches) {
        if (!br.LAt) continue;
        const c = OC(SO(br));
        if (!(c.shortShootFraction > 0) || c.shadeTol >= 1) continue;
        const thr = (1 - c.shadeTol) * 0.32;
        for (let i = 0; i < br.nodes.length; i++) {
          const nd = br.nodes[i];
          if (!(br.LAt[i] > 0) || leafState(br, nd, T) !== 1 || lightAt(nd.pos) >= thr) continue;
          nd.spurOff = Math.max(nd.t + foliageYrs, mix(T0, T, hash32(br.seed, i, j, 0x7370) / 4294967296));
          foliage.add(nd.pos, -br.LAt[i] * shadeOm(br));
          br.LAt[i] = 0;
        }
      }
      const living = (br) => {
        if (!br.LAt) return false;
        let alive = sumLA(br) > 0;
        for (const ch of br.children) if (living(ch.branch)) alive = true;
        // bare by shade or by age (its leaves only on growth it no longer makes): it dies.
        // Axes that never bear leaves (spined, green or leafless stems) die only once
        // shade has cost them shoots.
        const mayDie = br.order > 0 && (canLeaf(br) || br.lostShoots);
        // still growing, or its leaves not yet all fallen (shaded off, or aged off its
        // last growth): not bare yet, only not leafy at this instant
        // (its own growth's leaves fall foliageSeasons after it; its spurs, when shaded off)
        const c = OC(SO(br)), last = br.nodes[br.nodes.length - 1].t;
        let leafEnd = last + foliageYrs;
        if (c.shortShootFraction > 0) for (const nd of br.nodes) if (nd.isNode) leafEnd = Math.max(leafEnd, nd.spurOff === undefined ? Infinity : nd.spurOff);
        if (br.early) leafEnd = Infinity;   // its tips flush until it goes bare
        leafEnd = Math.min(br.bareFrom, leafEnd);
        if (!alive && mayDie && leafEnd <= T) {
          kill(br, clamp(mix(T0, T, frac(br, j + 7)), Math.max(br.birth, leafEnd), T));
          return false;
        }
        if (leafEnd > T && br.order > 0) alive = true;
        return alive || !mayDie;
      };
      for (const br of branches) if (br.order === 0) living(br);
    }
    // The leaf area each axis carries (its own and its axes') through the plant's life, at
    // 20 times, as a running maximum: wood area follows the foliage it carries (the pipe
    // model), and the wood of shed foliage stays (PASS 2). (Axes follow their parents in
    // the list, so carried leaf area adds up from the end.)
    {
      const M = 20;
      for (const br of branches) br.LAc = new Float64Array(M + 1);
      for (let m = 1; m <= M; m++) {
        const T = (Y * m) / M;
        for (let bi = branches.length - 1; bi >= 0; bi--) {
          const br = branches[bi];
          let la = 0;
          if (br.birth <= T && br.death > T) {
            const a = nodeLeafAreas(br, T, mix(0.38, 1.0, m / M));
            for (let i = 0; i < a.length; i++) la += a[i];
            for (const ch of br.children) la += ch.branch.LAnow || 0;
          }
          br.LAnow = la;
          br.LAc[m] = Math.max(br.LAc[m - 1], la);
        }
      }
      leafAreaMax = (br, t) => {
        const C = br.LAc, x = clamp(t / Y, 0, 1) * M, m = Math.min(M - 1, Math.floor(x));
        return mix(C[m], C[m + 1], x - m);
      };
    }
    // Mature wood: the pipe model on everything ever grown (the wood of axes shed
    // before maturity), then on the plant at maturity
    pipeRadii((br) => nodeLeafAreas(br, null, 1, !!br.early));
    for (const br of branches) for (const nd of br.nodes) nd.rMat = nd.radius;
    {
      const all = branches.slice(), keep = new Map();
      const mature = all.filter(br => br.death > Y);
      for (const br of mature) { keep.set(br, br.children); br.children = br.children.filter(ch => ch.branch.death > Y); }
      branches.length = 0; branches.push(...mature);
      pipeRadii((br) => nodeLeafAreas(br, Y, 1));
      for (const br of mature) for (const nd of br.nodes) nd.rMat = nd.radius;
      branches.length = 0; branches.push(...all);
      for (const [br, ch] of keep) br.children = ch;
    }
    for (const br of branches) br.rTipMat = br.nodes[br.nodes.length - 1].rMat;
    // A fresh shoot's radius: the median mature tip of the axes that carry no others (a
    // season's shoot). Wood starts there wherever it forms, so a growing limb tapers to
    // a shoot, not to its mature tip (which carries the crown beyond). Ribbed and flat
    // stems form near their full width and start at their own tips.
    {
      const t = branches.filter(br => !br.isAerial && !br.children.length).map(br => br.rTipMat).sort((a, b) => a - b);
      freshShootR = cfg.crossSectionMode === 'ribbed' || cfg.crossSectionMode === 'cladode_flat' || !t.length ? Infinity : t[Math.floor((t.length - 1) / 2)];
    }

    // Aerial root origins, chosen once on the mature plant (each node by its own draw,
    // so the same roots at every age); PASS 1B grows each from its year
    if (cfg.aerialRootDensity > 0.02) {
      for (const br of branches) {
        if (br.death <= Y || (br.order < 1 && effMaxOrd > 1)) continue;
        for (let i = 1; i < br.nodes.length - 1; i++) {
          const nd = br.nodes[i];
          if (heightOf(nd.pos) > 0.45 && hash32(br.seed, i, 0x726f6f) / 4294967296 < cfg.aerialRootDensity * 0.28)
            rootPlan.push({ br, i, nd, u: hash32(br.seed, i, 0x72736c) / 4294967296 });
        }
      }
      // aerialRootSpread (0..1): favour origins far out from the trunk (banyans drop prop
      // roots from far along their limbs); null takes the first 28 found
      if (cfg.aerialRootSpread != null && rootPlan.length > 28) {
        const b0 = branches[0].nodes[0].pos;
        const dOf = (q) => { const v = V3.sub(q, b0); return V3.len(V3.sub(v, V3.scale(upAxis, V3.dot(v, upAxis)))); };
        let dMax = 1e-6;
        for (const o of rootPlan) dMax = Math.max(dMax, dOf(o.nd.pos));
        const k = 5 * clamp(cfg.aerialRootSpread, 0, 1);
        const keyed = rootPlan.map((o, idx) => ({ o, idx, key: Math.log(Math.max(1e-12, o.u)) / Math.exp(k * dOf(o.nd.pos) / dMax) }));
        keyed.sort((a, b) => b.key - a.key || a.idx - b.idx);
        const keep = keyed.slice(0, 28).sort((a, b) => a.idx - b.idx);
        rootPlan.length = 0;
        for (const e of keep) rootPlan.push(e.o);
      }
      rootPlan.length = Math.min(28, rootPlan.length);
    }

    // (childrenM keeps only where each child was borne: holding the child axes would keep
    // every shed shoot, its nodes and its own shoots, alive to the end)
    for (const br of branches) if (br.death > Y) { matureList.push(br); br.nodesM = br.nodes.slice(); br.childrenM = br.children.map(ch => ({ nodeIdx: ch.nodeIdx })); }

    // A plant younger than mature shows its side shoots by their shown dates (dateAxis)
    if (A < Y - 1e-9) {
      // The shift fades as the plant ages (none at maturity), less than a year per year,
      // so what is shown at one age is shown at every later age, and growth formed near
      // maturity has not aged out before then (the skeleton grows nothing new to replace it)
      const keep = 1 - A / Y, blend = (T, m) => isFinite(T) ? T - (T - m) * keep : T;
      // (the wood keeps the plant's history: nd.t0, br.death0, PASS 2)
      for (const br of branches) { br.death0 = br.death; for (const nd of br.nodes) { nd.t0 = nd.t; if (nd.ts !== undefined) nd.t = blend(nd.t, nd.ts); } br.birth = br.nodes[0].t; }
      // an early shoot's foliage keeps its schedule too: it renews as much sooner as it
      // formed, and goes bare when the crown that shades it out has formed, as shown
      for (const br of branches) if (br.early && br.tsMap) br.renewFrom = blend(br.renewFrom, br.tsMap(br.renewFrom));
      earlyBare();
      // and so does its death (shaded out, shed): no later than the axis bearing it
      for (const br of branches) {
        if (br.tsMap) br.death = blend(br.death, br.tsMap(br.death));
        if (br.parentBr) br.death = Math.min(br.death, br.parentBr.death);
      }
      setCrownT();
    }

    // The tubes (TUBES below) keep every axis ever grown, whole, shed ones too, so one
    // plant plays its growth back: the cut below shortens the shown axes' own node lists
    for (const br of branches) br.nodesAll = br.nodes.slice();
    tubeAxes = branches.slice();
    if (!(clusterCtx && clusterCtx.record)) playbackPrep(earlyBare);

    // The plant at age A: axes born and not yet dead, each cut back to what had grown,
    // its tip between the last node formed and the next
    const shown = (br) => (A - br.birth > 1e-6 || br.nodes[br.nodes.length - 1].t <= A) && br.death > A;
    for (const br of branches) {
      if (!shown(br)) continue;
      const N = br.nodes;
      let k = N.length;
      while (k > 1 && N[k - 1].t > A) k--;
      if (k < N.length) {
        const n0 = N[k - 1], n1 = N[k], f = clamp((A - n0.t) / Math.max(1e-9, n1.t - n0.t), 0, 1);
        N.length = k;
        if (f > 1e-3 || k < 2) N.push({ ...n1, pos: V3.lerp(n0.pos, n1.pos, Math.max(f, 1e-3)), isNode: false, buds: null, t: A });
      }
    }
    for (const br of branches) br.children = br.children.filter(ch => shown(ch.branch) && ch.nodeIdx < br.nodes.length);
    let w = 0;
    for (const br of branches) if (shown(br)) branches[w++] = br;
    branches.length = w;
    // The light the plant at A has, for shading what's emitted from here on
    foliage = new FoliageLight(fieldExtent, lightRes);
    deposit(foliage, A, leafMulA);
    for (const br of branches) br.LA = br.LAt;
    // (the same at T: the plant's foliage then, its axes as dated here; LAt and carried
    // are left as they were)
    foliageAt = (T) => {
      const keep = branches.map((br) => [br.LAt, br.carried]), fl = new FoliageLight(fieldExtent, lightRes);
      deposit(fl, T, mix(0.38, 1.0, clamp(T / Y, 0, 1)));
      branches.forEach((br, i) => { br.LAt = keep[i][0]; br.carried = keep[i][1]; });
      return fl;
    };
  }

  pass('aerial roots', 0.58);
  // ---- PASS 1B: AERIAL ROOTS (PROP ROOTS AT 1G, FLOATING VELAMEN AT 0G) ----
  const aerialRoots = [];
  // A root emerges once the plant is past a third of its life and its node's wood is a
  // few years old (each root at its own time, out to 0.7 of the life), reaches down over
  // a tenth of the life (at least a season), then thickens: roots appear and grow
  // with age instead of all at once.
  const rootT = (u, tNode) => Math.max(tNode + 0.05 * Y, Y * (0.35 + 0.35 * u));
  const rootGrowT = Math.max(Math.min(1, Y), 0.1 * Y);
  if (cfg.aerialRootDensity > 0.02) {
    const rootOrigins = [];
    if (rootPlan.length > 0 || branches.length > 0) {
      for (const o of rootPlan) {
        const tb = rootT(o.u, o.nd.t0 !== undefined ? o.nd.t0 : o.nd.t);   // (the node's history date: the same root at every age)
        if (A <= tb || o.br.death <= A || o.i >= o.br.nodes.length - 1) continue;   // not yet, or its limb not there
        const nd = o.nd;
        rootOrigins.push({ pos: nd.pos, r: Math.max(0.012, nd.rMat * 0.42), wind: nd.wind, ao: clamp(lightAt(nd.pos), 0.15, 1), isEpiphyte: false,
          seed: hash32(o.br.seed, o.i, 0x72746b), grow: clamp((A - tb) / rootGrowT, 0, 1), thick: clamp((A - tb) / Math.max(1e-6, Y - tb), 0, 1), tb, par: o });
      }
    } else {
      // Epiphytic basal aerial roots (orchids / bromeliads)
      const rCnt = Math.round(10 * cfg.aerialRootDensity);
      for (let k = 0; k < rCnt; k++) {
        const a = (k / Math.max(1, rCnt)) * Math.PI * 2 + rng.signed() * 0.3;
        const radSub = V3.add(V3.scale(sideAxisX, Math.cos(a)), V3.scale(sideAxisZ, Math.sin(a)));
        const tb = rootT(hash32(cfg.seed, k, 0x657069) / 4294967296, 0);
        if (A <= tb) continue;
        rootOrigins.push({
          pos: V3.scale(radSub, cfg.crownRadius * 0.8 + 0.015),
          dir: V3.norm(V3.add(V3.scale(radSub, 0.85), V3.scale(upAxis, -0.52))),
          r: 0.0045, wind: [0.1, 0.3, a], ao: 0.85, isEpiphyte: true,   // velamen roots ~9 mm across
          seed: hash32(cfg.seed, k, 0x72746b), grow: clamp((A - tb) / rootGrowT, 0, 1), thick: clamp((A - tb) / Math.max(1e-6, Y - tb), 0, 1), tb, par: null
        });
      }
    }
    const maxRoots = Math.min(28, rootOrigins.length);
    for (let rIdx = 0; rIdx < maxRoots; rIdx++) {
      const orig = rootOrigins[rIdx];
      const rng = new PRNG(orig.seed);   // its own stream: the same root at every age
      const rNodes = [];
      let p = [...orig.pos];
      let d = orig.dir ? [...orig.dir] : V3.norm(V3.add(V3.scale(gravDir, s_g > 0.05 ? 0.9 : 0.2), [rng.signed() * 0.35, -0.35, rng.signed() * 0.35]));
      let n = initNormal(d);
      // Prop roots are sized to reach the ground below them at 1g; without gravity
      // nothing pulls them down, so they stay short dangling filaments.
      const sg01 = clamp(s_g, 0, 1), hOrig = heightOf(orig.pos);
      const maxLen = orig.isEpiphyte ? cfg.leafSize * rng.range(0.55, 1.15)
        : mix(clamp(hOrig * 0.35, 0.4, 1.5), Math.max(1.0, hOrig * 1.25), sg01);
      const segs = orig.isEpiphyte ? 16 : 12;
      const ds = maxLen / segs, segsNow = orig.grow * segs;   // reached down so far
      orig.r *= mix(0.4, 1, orig.thick);
      let anchored = false;
      rNodes.push({ pos: [...p], dir: [...d], normal: [...n], radius: orig.r, u: 0, wind: orig.wind, ao: orig.ao, tApp: orig.tb });
      for (let s = 1; s <= segs; s++) {
        if (s > segsNow + 1) break;
        const u = s / segs;
        const fG = V3.scale(V3.perp(gravDir, d), s_gSense * (orig.isEpiphyte ? 0.9 : 3.2) * ds);
        const bV = V3.cross(d, n);
        const wan = orig.isEpiphyte ? 3.2 : 0.45;   // epiphyte roots wander
        const fN = V3.add(V3.scale(n, rng.signed() * wan * ds), V3.scale(bV, rng.signed() * wan * ds));
        // Roots are negatively phototropic: at low g that, not gravity, orients them
        const fAway = V3.scale(V3.perp(V3.scale(lightDir, -1), d), (1 - sg01) * 0.6 * ds);
        const fT = V3.add(V3.add(fG, fN), fAway);
        const fm = V3.len(fT);
        if (fm > 1e-5) {
          const ang = Math.min(0.45, fm);
          const nd = V3.norm(V3.add(V3.scale(d, Math.cos(ang)), V3.scale(V3.scale(fT, 1 / fm), Math.sin(ang))));
          n = transport(d, n, nd); d = nd;
        }
        const part = Math.min(1, segsNow - (s - 1));   // the growing tip's last bit
        if (part < 1e-3) break;
        p = V3.addS(p, d, ds * part);
        if (!orig.isEpiphyte && heightOf(p) <= 0.0) { p = liftTo(p, 0.0); anchored = true; }
        // Epiphytic velamen roots cling along the substrate instead of passing through it
        if (orig.isEpiphyte && heightOf(p) < orig.r) {
          p = liftTo(p, orig.r);
          const nd = alongSubstrate(d, 0);
          n = transport(d, n, nd); d = nd;
        }
        const windF = 1 - u * (anchored ? 1 : 0.2);
        rNodes.push({ pos: [...p], dir: [...d], normal: [...n], radius: orig.r * (anchored ? 1.15 : mix(1.0, 0.55, u)), u, wind: [orig.wind[0] * windF, orig.wind[1], orig.wind[2]], windSrc: orig.isEpiphyte ? null : orig.wind, windF, ao: orig.ao,
          tApp: part < 1 ? A : orig.tb + rootGrowT * s / segs });   // (the growing tip is where it is at A)
        if (anchored) break;
      }
      // Anchored prop roots thicken into load-bearing pillars
      // (each node's radius before it, for the tubes: rUn)
      rNodes.forEach((rn) => { rn.rUn = orig.r * (rn.u > 0 ? mix(1.0, 0.55, rn.u) : 1); });
      if (anchored) rNodes.forEach((rn, idx) => { rn.radius = orig.r * mix(0.85, 1.45, idx / Math.max(1, rNodes.length - 1)); });
      aerialRoots.push({ order: 1, nodes: rNodes, children: [], isAerial: true, isEpiphyte: orig.isEpiphyte, tb: orig.tb, par: orig.par, thickA: mix(0.4, 1, orig.thick),
        tAnchor: anchored ? rNodes[rNodes.length - 1].tApp : Infinity });
    }
  }

  pass('wood at the age', 0.6);
  // ---- PASS 2: WOOD AT THE AGE ----
  // Each piece of wood has its mature radius (PASS 1A); at a younger age it has only
  // the rings it had grown by then: it thickens from a fresh shoot's radius, when it
  // formed, to its mature radius at maturity (or at its death, if shed). Its added wood
  // area follows the leaf area its axis carries since it formed (the pipe model: a
  // sapling's trunk is slim, a full crown's thick). Thickness only grows with age.
  // (on the plant's history: a younger plant shows shoots sooner, PASS 1A, but their
  // wood follows the leaf area they carried then.) A node's radius at age x, before the
  // cap by the axis bearing it: here at A, and for the tubes' radius keys at every age
  const woodRule = (br, nd) => {
    const end = Math.min(Y, br.death0 !== undefined ? br.death0 : br.death);
    const t = nd.t0 !== undefined ? nd.t0 : nd.t;
    const c0 = leafAreaMax(br, t), c1 = leafAreaMax(br, end);
    // (an apical rosette's stems each start at their own tip: a sucker's thinner one is not the plant's)
    return { br, end, t, c0, c1, r0: Math.min(br.rTipMat, nd.rMat, meristem === 'apical_rosette' ? Infinity : freshShootR), rMat: nd.rMat,
      byLeaves: end - t > 1e-9 && c1 - c0 > 1e-12, caudex: br.order === 0 && cfg.caudexSwelling > 0.01 };
  };
  const woodRAt = (w, x) => {
    const fTime = x >= w.end ? 1 : clamp((x - w.t) / Math.max(1e-9, w.end - w.t), 0, 1);
    const f = w.byLeaves ? clamp((leafAreaMax(w.br, x) - w.c0) / (w.c1 - w.c0), 0, 1) : fTime;
    const r0 = w.r0;
    let r = Math.sqrt(r0 * r0 + (w.rMat * w.rMat - r0 * r0) * f);
    // a water-storing trunk (caudexSwelling) fills out with the years, not with the leaves it feeds
    if (w.caudex) r = mix(r, r0 + (w.rMat - r0) * fTime, clamp(cfg.caudexSwelling, 0, 1));
    return r * gmR;
  };
  const woodR = (br, nd, x) => woodRAt(woodRule(br, nd), x);
  for (const br of branches) {
    for (const nd of br.nodes) {
      nd.radius = woodR(br, nd, A);
      nd.ao = clamp(lightAt(nd.pos), 0.15, 1.0);
    }
  }
  for (const br of branches) {
    if (br.order === 0 || !br.parentBr) continue;
    const cap = br.parentBr.nodes[br.parentIdx].radius * OC(SO(br)).junctionCap;
    for (const nd of br.nodes) nd.radius = Math.min(nd.radius, cap);
  }

  pass('wind mechanics', 0.62);
  // ---- PASS 2B: WIND SWAY FROM BEAM MECHANICS ----
  // Each node's sway is the static deflection of the axes under a reference wind:
  // drag on stems (Cd 1 x diameter) and leaves (reconfigured, Cd ~0.3) beyond each node
  // gives a bending moment M; curvature M / (E pi r^4 / 4) integrates up from the
  // base, and an axis starts with its parent's deflection and slope where it attaches.
  // Thick stems (r^4) barely move; twigs and long leafy shoots do.
  {
    const q = 0.5 * 1.2 * cfg.windRefSpeed * cfg.windRefSpeed;   // dynamic pressure, Pa
    const leafArea = (c) => {
      if (!c.bearsLeaves || c.leafComplexity === 'spine_cluster' || c.leafComplexity === 'needle') return 0;
      const sz = c.leafSize * leafMulA;
      return sz * sz * (c.leafComplexity === 'simple' ? 0.3 * Math.max(0.15, c.laminaAspect) * 2 : 0.35);
    };
    const mech = new Map();
    for (let bi = branches.length - 1; bi >= 0; bi--) {
      const br = branches[bi], c = OC(SO(br)), nn = br.nodes.length;
      const LAm = nodeLeafAreas(br, A, leafMulA);
      const F = new Float64Array(nn), P = br.nodes.map(nd => nd.pos);
      for (let i = 1; i < nn; i++) {
        const segL = V3.len(V3.sub(P[i], P[i - 1]));
        F[i] = q * (1.0 * 2 * br.nodes[i].radius * segL);
        F[i] += q * 0.3 * LAm[i];   // its leaves' drag (needles, leaves, spurs' clusters)
      }
      // Child loads sit at their own load centroid
      const extra = [];
      for (const ch of br.children) { const m = mech.get(ch.branch); if (m) extra.push({ idx: ch.nodeIdx, F: m.F, pos: m.c }); }
      const M = new Float64Array(nn);
      let Ft = 0, cx = 0, cy = 0, cz = 0;
      for (let i = 0; i < nn; i++) {
        let m = 0;
        for (let j = i + 1; j < nn; j++) m += F[j] * V3.len(V3.sub(P[j], P[i]));
        for (const e of extra) if (e.idx >= i) m += e.F * V3.len(V3.sub(e.pos, P[i]));
        M[i] = m;
        Ft += F[i]; cx += F[i] * P[i][0]; cy += F[i] * P[i][1]; cz += F[i] * P[i][2];
      }
      for (const e of extra) { Ft += e.F; cx += e.F * e.pos[0]; cy += e.F * e.pos[1]; cz += e.F * e.pos[2]; }
      mech.set(br, { F: Ft, c: Ft > 0 ? [cx / Ft, cy / Ft, cz / Ft] : P[nn - 1], M });
    }
    const slope = new Map();
    for (const br of branches) {
      const c = OC(SO(br)), E = Math.max(1e6, c.stemModulusGPa * 1e9 * gmE), M = mech.get(br).M;
      let disp = 0, th = 0;
      if (br.parentBr) { disp = br.parentBr.nodes[br.parentIdx].sway || 0; th = slope.get(br.parentBr)[br.parentIdx]; }
      const thA = new Float64Array(br.nodes.length);
      for (let i = 0; i < br.nodes.length; i++) {
        const nd = br.nodes[i];
        if (nd.supported) { disp = 0; th = 0; }   // held by the ground or a support
        nd.sway = disp; thA[i] = th;
        nd.wind[0] = clamp(disp / 0.22, 0, 6);   // the shader's unit: 0.22 m
        if (i + 1 < br.nodes.length) {
          const segL = V3.len(V3.sub(br.nodes[i + 1].pos, nd.pos)), r = Math.max(1e-4, nd.radius);
          // cos^2: a stem bent far streamlines into the wind and catches less of it
          const ct = Math.cos(th);
          th = Math.min(1.2, th + M[i] / (E * Math.PI * r * r * r * r / 4) * segL * ct * ct);
          disp += Math.sin(th) * segL;
        }
      }
      slope.set(br, thA);
    }
    // Aerial roots follow the node they hang from, fading to nothing where anchored
    for (const ar of aerialRoots) for (const rn of ar.nodes) if (rn.windSrc) rn.wind[0] = rn.windSrc[0] * rn.windF;
  }

  // ---- TWIG CLUSTERS: THE CUT ----
  // The plant at its age is cut into clusters: the largest subtrees (an axis of order 1
  // or more with everything on it) whose axes total at most clusterSizeRatio of the main
  // axis's length. Each gets a shape description (size, base radius, the tilt of its
  // mass against gravity, age, light) that a pool template is matched by.
  const clusterRoots = clusterCtx ? cutClusters() : null;
  const skipCluster = (br) => !!(clusterCtx && clusterCtx.pool && br.inCluster);
  function cutClusters() {
    const live = new Set(branches);
    const arc = (br) => { let a = 0; for (let i = 1; i < br.nodes.length; i++) a += V3.len(V3.sub(br.nodes[i].pos, br.nodes[i - 1].pos)); return a; };
    const kids = (br) => br.children.map(ch => ch.branch).filter(b => live.has(b));
    const size = new Map();
    const sizeOf = (br) => { let a = size.get(br); if (a !== undefined) return a; a = arc(br); for (const b of kids(br)) a += sizeOf(b); size.set(br, a); return a; };
    const trunks = branches.filter(b => !b.parentBr);
    const thr = cfg.clusterSizeRatio * Math.max(1e-6, ...trunks.map(arc));
    const roots = [];
    const walk = (br) => {
      if (br.order >= 1 && br.nodes.length >= 2 && sizeOf(br) <= thr) { roots.push(br); return; }
      for (const b of kids(br)) walk(b);
    };
    for (const t of trunks) walk(t);
    const side0 = V3.norm(V3.cross(upAxis, [0, 0, 1]));
    for (const br of roots) {
      const sub = [];
      const collect = (b) => { b.inCluster = true; b.clusterRoot = br; sub.push(b); for (const k of kids(b)) collect(k); };
      collect(br);
      const p0 = br.nodes[0].pos;
      let c = [0, 0, 0], n = 0, light = 0;
      for (const b of sub) for (const nd of b.nodes) { c = V3.add(c, nd.pos); light += nd.ao; n++; }
      c = V3.sub(V3.scale(c, 1 / n), p0);
      const along = V3.dot(c, upAxis), horiz = V3.sub(c, V3.scale(upAxis, along)), hl = V3.len(horiz);
      const F = hl > 1e-9 ? V3.scale(horiz, 1 / hl) : side0;
      const R = V3.norm(V3.cross(upAxis, F));
      br.cluster = {
        sub, S: sizeOf(br), r0: br.nodes[0].radius, p0, R, U: upAxis, F,
        tilt: Math.atan2(along, hl) / (Math.PI / 2),
        age: clamp((A - br.birth) / Math.max(1, Y), 0, 1), light: light / n,
        dir0: br.nodes[0].dir, wind0: br.nodes[0].wind, order: br.order
      };
    }
    return roots;
  }
  // the reference tree: each branch's ranges in the meshes and instance sets, by pass
  const recOn = !!(clusterCtx && clusterCtx.record);
  const recorder = (field, mark) => {
    let cur = null, at = null;
    return (br) => {
      if (!recOn) return;
      const now = mark();
      if (cur) (cur[field] || (cur[field] = [])).push({ from: at, to: now });
      cur = br; at = br ? now : null;
    };
  };
  const recWood = recorder('recW', () => ({ v: wood.count, i: wood.idx.length }));

  // ---- TUBES: THE WOOD AS CURVES (PlantOutput.tubes; docs/PLAN.md §5.4.6) ----
  const tubePointNode = [];   // each tube point's node (the crop's bend moves it, below)
  // (a cluster pool's reference tree is cut into clusters: its tubes would go unused)
  const tubes = recOn ? { tubes: new Float32Array(0), points: new Float32Array(0), years: Y, age: A, tintColors: [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]] } : collectTubes();
  function collectTubes() {
    // A point shows at age x once its shown date (blended toward the history date as the
    // plant ages, PASS 1A) is past x: solved for x. Likewise an axis's death; a child goes
    // with its parent.
    const shownAt = (T, s) => { const den = Y - T + s; return Math.max(0, den > 1e-9 ? s * Y / den : T); };
    const appear = (nd) => { const T = nd.t0 !== undefined ? nd.t0 : nd.t; return shownAt(T, nd.ts !== undefined ? nd.ts : T); };
    const idx = new Map(), T = [], P = [];
    // the radius at age x, capped by the axis bearing it (PASS 2): the cap (the parent's
    // radius where the axis starts, itself capped) kept per axis on a grid of ages
    const CAP_GRID = 64, capGrid = new Map();
    const rAt = (br, i, x, w = woodRule(br, (br.nodesAll || br.nodes)[i])) => {
      const r = woodRAt(w, x), g = capGrid.get(br);
      if (!g) return r;
      const u = clamp((x - g.x0) / Math.max(1e-12, g.x1 - g.x0), 0, 1) * CAP_GRID, m = Math.min(CAP_GRID - 1, Math.floor(u));
      return Math.min(r, mix(g.v[m], g.v[m + 1], u - m));
    };
    const makeCap = (br, x0, x1) => {
      if (br.order === 0 || !br.parentBr) return;
      const k = OC(SO(br)).junctionCap, v = new Float64Array(CAP_GRID + 1);
      const w = woodRule(br.parentBr, (br.parentBr.nodesAll || br.parentBr.nodes)[br.parentIdx]);
      for (let m = 0; m <= CAP_GRID; m++) v[m] = rAt(br.parentBr, br.parentIdx, x0 + (x1 - x0) * m / CAP_GRID, w) * k;
      capGrid.set(br, { x0, x1, v });
    };
    // (samples denser early, plus the times leaf area is known at (PASS 1A, 20 over the
    // life): the radius bends there, and a key must be able to sit on the bend)
    const S = TUBE_KEY_SAMPLES, LA_TIMES = 20, xs = [], rs = [];
    const barkCol = hexRgb(cfg.barkColor);
    const tintOf = (br, nd) => {
      if (br.isAerial) return br.isEpiphyte ? 1 : 1 / 3;
      const dead = cfg.dieback > 0.02 && br.order >= effMaxOrd - 1 && nd.u > (1 - cfg.dieback * 0.85);
      return dead ? 0 : (1 + OC(SO(br)).stemChlorophyll * clamp(0.35 + nd.u * 0.65 + br.order * 0.25, 0, 1)) / 3;
    };
    const point = (br, nd, keys, tint, ao) => {
      tubePointNode.push(nd);
      P.push(nd.pos[0], nd.pos[1], nd.pos[2], nd.normal[0], nd.normal[1], nd.normal[2], ...keys,
        ao, tint, nd.wind[0], nd.wind[1], nd.wind[2]);
    };
    // AO: the shown plant's (PASS 2); an axis shed or not yet shown takes its parent's where
    // it starts (the light at A says little about a shoot shed decades before)
    const live = new Set(branches);
    for (const br of tubeAxes || branches) {
      // (an axis whose parent isn't a tube, or starts past what the parent has grown, isn't one)
      if (skipCluster(br) || (br.parentBr && !(idx.has(br.parentBr) && br.parentIdx < T[idx.get(br.parentBr) * TUBE_STRIDE + 1]))) continue;
      const N = br.nodesAll || br.nodes;
      if (appear(N[0]) > A + 1e-9) continue;   // not yet grown
      const D = br.death0 !== undefined ? br.death0 : br.death;
      let death = isFinite(D) ? shownAt(D, br.tsMap ? br.tsMap(D) : D) : Infinity;
      if (br.parentBr) death = Math.min(death, T[idx.get(br.parentBr) * TUBE_STRIDE + 4]);
      const first = P.length / TUBE_POINT_STRIDE;
      const aoIn = live.has(br) ? null : br.parentBr ? P[(T[idx.get(br.parentBr) * TUBE_STRIDE] + br.parentIdx) * TUBE_POINT_STRIDE + 6 + 2 * TUBE_KEYS] : 1;
      // (a shed axis's radius matters only while it stands)
      const xEnd = Math.max(appear(N[0]), Math.min(A, death));
      makeCap(br, appear(N[0]), xEnd);
      let nLive = 0;   // (the shown axis's own nodes, before its cut tip)
      if (aoIn === null) while (nLive < br.nodes.length && br.nodes[nLive] === N[nLive]) nLive++;
      let a = 0;
      for (let i = 0; i < N.length; i++) {
        const nd = N[i];
        a = Math.max(a, appear(nd));   // (in order along the axis)
        const keys = new Array(2 * TUBE_KEYS);
        const w = woodRule(br, nd);
        if (a > xEnd) {   // the next node to form (or one never formed before the axis died)
          const r = rAt(br, i, xEnd, w);
          for (let k = 0; k < TUBE_KEYS; k++) { keys[k] = a; keys[TUBE_KEYS + k] = r; }
        } else {
          xs.length = 0;
          for (let q = 0; q <= S; q++) { const u = q / S; xs.push(a + (xEnd - a) * u * u); }
          for (let m = 1; m < LA_TIMES; m++) { const x = Y * m / LA_TIMES; if (x > a && x < xEnd) xs.push(x); }
          // (on the 1/255 steps of the point's life its key times are packed on: TubeSet)
          if (xEnd > a) for (let q = 0; q < xs.length; q++) xs[q] = a + Math.round((xs[q] - a) / (xEnd - a) * 255) / 255 * (xEnd - a);
          xs.sort((p, q) => p - q);
          rs.length = xs.length;
          for (let q = 0; q < xs.length; q++) rs[q] = rAt(br, i, xs[q], w);
          fitKeys(xs, rs, keys);
        }
        point(br, nd, keys, tintOf(br, nd), aoIn !== null ? aoIn : N[Math.min(i, Math.max(0, nLive - 1))].ao);
        if (a > xEnd) break;
      }
      idx.set(br, T.length / TUBE_STRIDE);
      br.tubeI = T.length / TUBE_STRIDE;   // (a flower at its apex rides its growing tip: InstanceSet.anchorTube)
      T.push(first, P.length / TUBE_POINT_STRIDE - first, br.parentBr ? idx.get(br.parentBr) : -1, br.parentBr ? br.parentIdx : 0,
        death, br.order, TUBE_CAP_NONE, TUBE_CAP_ROUND);
    }
    // aerial roots: a node forms as the root reaches it; the root thickens linearly from
    // its start to maturity (PASS 1B), tapering to its tip until it anchors, then as a
    // pillar (thickest at the ground): the keys, a step where it anchors, are exact
    for (const ar of aerialRoots) {
      const parT = ar.par ? idx.get(ar.par.br) : -1;
      if (ar.par && (parT === undefined || ar.par.i >= T[parT * TUBE_STRIDE + 1])) continue;
      const first = P.length / TUBE_POINT_STRIDE;
      const thick = (x) => mix(0.4, 1, clamp((x - ar.tb) / Math.max(1e-6, Y - ar.tb), 0, 1));
      for (const nd of ar.nodes) {
        // (the step where it anchors on the 1/255 steps its key times are packed on: TubeSet)
        const a = Math.min(A, nd.tApp), k = 1 / ar.thickA, un = nd.rUn * k, pil = nd.radius * k;
        const tn = A > a ? a + Math.round((Math.max(a, ar.tAnchor) - a) / (A - a) * 255) / 255 * (A - a) : a;
        const ks = tn < A
          ? [[a, (tn > a ? un : pil) * thick(a)], [tn, un * thick(tn)], [tn, pil * thick(tn)], [A, nd.radius]]
          : [[a, un * thick(a)], [A, nd.radius]];
        while (ks.length < TUBE_KEYS) ks.push(ks[ks.length - 1]);
        point(ar, nd, [...ks.map(q => q[0]), ...ks.map(q => q[1])], tintOf(ar, nd), nd.ao);
      }
      T.push(first, ar.nodes.length, ar.par ? parT : -1, ar.par ? ar.par.i : 0,
        ar.par ? T[parT * TUBE_STRIDE + 4] : Infinity, ar.order, TUBE_CAP_NONE, TUBE_CAP_ROUND);
    }
    // the bark's light over time (TubeSet.aoKeys): each point's under the foliage at
    // A x TUBE_AO_K[k] / 8 (the record's AO is at A)
    let aoK = null;
    if (foliageAt && A > 0) {
      const np = P.length / TUBE_POINT_STRIDE;
      aoK = new Float32Array(np * TUBE_AO_K.length);
      TUBE_AO_K.forEach((k, q) => {
        const fl = fieldAtK(k);
        for (let j = 0; j < np; j++) {
          const o = j * TUBE_POINT_STRIDE;
          aoK[j * TUBE_AO_K.length + q] = clamp(lightIn(fl, [P[o], P[o + 1], P[o + 2]]), 0.15, 1.0);
        }
      });
    }
    return { tubes: new Float32Array(T), points: new Float32Array(P), aoK, years: Y, age: A,
      tintColors: [hexRgb(cfg.deadBarkColor), barkCol, hexRgb(cfg.stemGreenColor), hexRgb(cfg.velamenColor)] };
  }

  pass('wood mesh', 0.66);
  // ---- PASS 3: STEM TUBE SWEEP WITH FLUTED NORMALS, BUTTRESSES, NODAL RINGS & DOME CAPS ----
  const barkCol = hexRgb(cfg.barkColor);
  const deadBarkCol = hexRgb(cfg.deadBarkColor);
  const greenStemCol = hexRgb(cfg.stemGreenColor);
  const velamenCol = hexRgb(cfg.velamenColor);
  const isRibbed = cfg.crossSectionMode === 'ribbed';
  const isCladode = cfg.crossSectionMode === 'cladode_flat';
  const allStems = branches.concat(aerialRoots);

  for (const br of allStems) {
    recWood(br);
    if (skipCluster(br)) continue;
    const hasButtress = !br.isAerial && br.order === 0 && cfg.buttressCount > 0 && cfg.buttressReach > 0.02;
    const baseSides = br.isAerial ? 6 : (isRibbed ? clamp(Math.round(cfg.ribCount) * 4, 16, 48) : (br.order === 0 ? 12 : (br.order === 1 ? 8 : 6)));
    const sides = hasButtress ? Math.max(baseSides, Math.round(cfg.buttressCount) * 6) : baseSides;
    const stride = sides + 1;
    const baseV = wood.count;
    const nCount = br.nodes.length;
    const hasNodalMod = !br.isAerial && (cfg.nodalRingBulge > 0.01 || cfg.internodeConstriction > 0.01);

    // Build regular rings (with optional nodal bulges/constrictions) + 3 hemispherical apical cap rings
    const rings = [];
    const sNode = [0];
    for (let i = 1; i < nCount; i++) sNode.push(sNode[i - 1] + V3.len(V3.sub(br.nodes[i].pos, br.nodes[i - 1].pos)));
    // Weld to the parent: near the parent's surface this axis takes the parent's surface
    // normal, colour and occlusion, so the junction shades as one piece
    let weld = null;
    if (br.parentBr && !br.isAerial && cfg.junctionBlend > 0) {
      const pb = br.parentBr, pn = pb.nodes[br.parentIdx];
      const pu = pn.u, pChl = cfg.stemChlorophyll * clamp(0.35 + pu * 0.65 + pb.order * 0.25, 0, 1);
      weld = { pos: pn.pos, dir: pn.dir, norm: pn.normal, r: pn.radius, ao: pn.ao,
        col: V3.lerp(barkCol, greenStemCol, pChl), width: Math.max(1e-4, cfg.junctionBlend * 0.6 * br.nodes[0].radius) };
    }
    for (let i = 0; i < nCount; i++) {
      const nd = br.nodes[i];
      let rScale = 1.0;
      if ((isRibbed || isCladode) && !br.isAerial && br.order > 0 && i === 0) rScale = 1 - cfg.jointConstriction;
      if (isCladode && !br.isAerial) rScale *= cladodeK(nd.u / Math.max(1e-6, br.nodes[nCount - 1].u));
      // Branch collar: the base swells into the parent over ~1.5 of its own radii
      if (br.parentBr && !br.isAerial && cfg.branchCollar > 0) {
        const t = clamp(sNode[i] / Math.max(1e-4, 1.5 * br.nodes[0].radius), 0, 1);
        rScale *= 1 + cfg.branchCollar * (1 - t) * (1 - t);
      }
      if (hasNodalMod && i > 0 && i < nCount - 1) {
        const prev = br.nodes[i - 1], next = br.nodes[i + 1];
        const pinchR = nd.radius * Math.max(0.12, 1.0 - cfg.internodeConstriction);
        const bulgeR = nd.radius * (1.0 + cfg.nodalRingBulge);
        rings.push({ pos: V3.lerp(prev.pos, nd.pos, 0.88), dir: nd.dir, norm: nd.normal, r: nd.radius * rScale, u: mix(prev.u, nd.u, 0.88), wind: nd.wind, ao: nd.ao, capTilt: 0, nd: prev });
        rings.push({ pos: nd.pos, dir: nd.dir, norm: nd.normal, r: (cfg.internodeConstriction > cfg.nodalRingBulge ? pinchR : bulgeR) * rScale, u: nd.u, wind: nd.wind, ao: nd.ao, capTilt: 0, nd });
        rings.push({ pos: V3.lerp(nd.pos, next.pos, 0.12), dir: nd.dir, norm: nd.normal, r: nd.radius * rScale, u: mix(nd.u, next.u, 0.12), wind: nd.wind, ao: nd.ao, capTilt: 0, nd });
      } else {
        rings.push({ pos: nd.pos, dir: nd.dir, norm: nd.normal, r: nd.radius * rScale, u: nd.u, wind: nd.wind, ao: nd.ao, capTilt: 0, nd });
      }
    }
    const tip = br.nodes[nCount - 1];
    const tipR = tip.radius * (isCladode && !br.isAerial ? cladodeK(1) : 1);
    const capLen = tipR * (isRibbed ? 0.95 : 0.65);
    for (let c = 1; c <= 3; c++) {
      const phi = (c / 3) * (Math.PI * 0.5);
      rings.push({
        pos: V3.addS(tip.pos, tip.dir, Math.sin(phi) * capLen),
        dir: tip.dir, norm: tip.normal,
        r: Math.max(1e-4, tipR * Math.cos(phi)),
        u: 1 + c * 0.02, wind: tip.wind, ao: tip.ao, capTilt: phi, nd: tip
      });
    }

    const buttK = Math.round(cfg.buttressCount);
    for (let i = 0; i < rings.length; i++) {
      const rg = rings[i];
      const bVec = V3.cross(rg.dir, rg.norm);
      const chloro = br.isAerial ? 0 : OC(SO(br)).stemChlorophyll * clamp(0.35 + rg.u * 0.65 + br.order * 0.25, 0, 1);
      const isDeadTip = !br.isAerial && cfg.dieback > 0.02 && br.order >= effMaxOrd - 1 && rg.u > (1 - cfg.dieback * 0.85);
      const stemBaseCol = br.isEpiphyte ? velamenCol : (isDeadTip ? deadBarkCol : V3.lerp(barkCol, greenStemCol, chloro));
      const ribFade = Math.cos(rg.capTilt);
      setCar(rg.nd);
      const buttFade = hasButtress ? Math.pow(Math.max(0, 1 - rg.u / 0.45), 1.8) * ribFade : 0;

      for (let j = 0; j <= sides; j++) {
        const frac = j / sides;
        const theta = frac * Math.PI * 2;
        const ct = Math.cos(theta), st = Math.sin(theta);
        let rx = rg.r, ry = rg.r, dr = 0;
        if (!br.isAerial && isRibbed && cfg.ribDepth > 0.005) {
          const wave = Math.cos(theta * cfg.ribCount);
          rx = ry = rg.r * (1 + cfg.ribDepth * ribFade * wave);
          dr = -rg.r * cfg.ribDepth * ribFade * cfg.ribCount * Math.sin(theta * cfg.ribCount);
        } else if (!br.isAerial && isCladode) {
          [rx, ry] = padAxes(rg.r);
        }
        if (buttFade > 0.002) {
          const cB = Math.cos(theta * buttK);
          if (cB > 0) {
            const fl = Math.pow(cB, 5.0);
            const addR = rg.r * cfg.buttressReach * buttFade * fl;
            rx += addR; ry += addR;
            dr += -rg.r * cfg.buttressReach * buttFade * 5.0 * Math.pow(cB, 4.0) * buttK * Math.sin(theta * buttK);
          }
        }
        let vp = V3.add(rg.pos, V3.add(V3.scale(rg.norm, ct * rx), V3.scale(bVec, st * ry)));
        // a wide foot on a leaning trunk would tip its rim under the ground: held at it
        if (!br.isAerial && br.order === 0 && rg.u < 0.1 && heightOf(vp) < 0) vp = liftTo(vp, 0);
        let vn;
        if (rg.capTilt > 1.45) {
          vn = rg.dir;
        } else if (Math.abs(dr) > 1e-6) {
          const dTh = V3.add(V3.scale(rg.norm, -st * rx + ct * dr), V3.scale(bVec, ct * rx + st * dr));
          const radN = V3.norm(V3.cross(dTh, rg.dir));
          vn = V3.norm(V3.add(V3.scale(radN, Math.cos(rg.capTilt)), V3.scale(rg.dir, Math.sin(rg.capTilt))));
        } else {
          const radN = V3.norm(V3.add(V3.scale(rg.norm, ct / Math.max(1e-4, rx)), V3.scale(bVec, st / Math.max(1e-4, ry))));
          vn = V3.norm(V3.add(V3.scale(radN, Math.cos(rg.capTilt)), V3.scale(rg.dir, Math.sin(rg.capTilt))));
        }
        const ribShade = isRibbed && !br.isAerial ? (0.86 + 0.14 * Math.cos(theta * cfg.ribCount) * ribFade) : 1.0;
        let vCol = V3.scale(stemBaseCol, ribShade), vAO = rg.ao;
        if (weld && rg.u < 0.5) {
          const rel = V3.sub(vp, weld.pos), radial = V3.sub(rel, V3.scale(weld.dir, V3.dot(rel, weld.dir)));
          const dPar = V3.len(radial);
          const e = (dPar - weld.r * (isRibbed ? 1 + cfg.ribDepth * 0.5 : 1)) / weld.width;
          const w = e <= 0 ? 1 : (e >= 1 ? 0 : 1 - e * e * (3 - 2 * e));
          if (w > 0 && dPar > 1e-6) {
            const pN = V3.scale(radial, 1 / dPar);
            vn = V3.norm(V3.lerp(vn, pN, w));
            const pTh = Math.atan2(V3.dot(pN, V3.cross(weld.dir, weld.norm)), V3.dot(pN, weld.norm));
            const pShade = isRibbed ? 0.86 + 0.14 * Math.cos(pTh * cfg.ribCount) : 1.0;
            vCol = V3.lerp(vCol, V3.scale(weld.col, pShade), w);
            vAO = mix(vAO, weld.ao, w);
          }
        }
        wood.vert(vp, vn, frac, rg.u * 4, vCol, rg.wind, br.order, vAO);
      }
    }
    for (let i = 0; i < rings.length - 1; i++) {
      for (let j = 0; j < sides; j++) {
        const a = baseV + i * stride + j, b = a + stride;
        wood.quad(a, a + 1, b, b + 1);
      }
    }
  }

  recWood(null);
  setCar(null);
  pass('foliage', 0.77);
  // ---- PASS 4: GENERALIZED FOLIAR ORGANS (SIMPLE, VOLUMETRIC, TUBULAR, PELTATE, BI/PINNATE, PALMATE, SPINES) ----
  let leafCount = 0;
  // (checks only, hooks.instTags: each instance's origin, kept beside its set as `ids`
  // and never output: the axis's seed, the node or site, the slot: tools/instplay.js)
  const instTags = !!(hooks && hooks.instTags);
  let instTag = '', instSeq = 0;
  let placeSeq = 0;   // (meshed leaves under the tag: their organs' keys)
  const tagInst = (t) => { instTag = t; instSeq = 0; placeSeq = 0; };
  const pushTag = (set) => { if (instTags) (set.ids || (set.ids = [])).push(instTag + '#' + instSeq++); };
  // Leaves take the parameters of the order that bears them: L is that order's
  // resolved config, set by useLeafCfg before each axis's leaves are emitted.
  let L, springCol, summerCol, autumnCol, varCol, baseLeafCol, abaxCol, peakPow, vFoldRad, vernCoil;
  let leafAgeNow = 1;   // the leaf being built: 0 = just emerging, 1 = mature
  let leafFurl = 0, leafWilt = 0;   // the leaf being built: still rolled up; dead and collapsing (bladeMesh)
  // a leaf's year from its draw: one that falls (the share abscission says) comes out
  // in spring and falls in autumn, null: it stays all year; instLife, the next instanced
  // leaf's or needle shoot's
  const leafLife = (r) => {
    if (!(r < L.abscission)) return null;
    const u = r / L.abscission, out = cfg.leafOutTime + LEAF_OUT_STAGGER * u, g = cfg.leafFallTime + LEAF_FALL_SPAN * u;
    return [out, out + LEAF_OUT_SPAN, g, g];
  };
  let instLife = ALWAYS;
  // ---- Foliage playback (docs/playback-notes.md) ----
  // Every leaf, needle shoot and juvenile leaf the plant ever carried is an instance, with
  // the years it shows, [appear, gone) (set.life; gone Infinity: still there at the age);
  // the ones gone by the age are output too (pbNow false) but never counted or meshed.
  // The years are solved through the date blend (PASS 1A): a node's date at age x is
  // linear in x, so each condition the age's own leafState sets is a half-line of ages.
  const PB_ON = !(clusterCtx && clusterCtx.record);   // (a cluster pool's reference tree: as at the age)
  let instSpan = null, pbNow = true;
  // the ages [lo, hi) where c0 + c1 x < 0
  const below = (c0, c1) => Math.abs(c1) < 1e-12 ? (c0 < 0 ? [-Infinity, Infinity] : [Infinity, -Infinity]) : c1 > 0 ? [-Infinity, -c0 / c1] : [-c0 / c1, Infinity];
  const cutI = (a, b) => [Math.max(a[0], b[0]), Math.min(a[1], b[1])];
  const NONE = [Infinity, -Infinity];
  // (two spans as one: their hull where they meet, else the earlier)
  const joinI = (a, b) => !(a[0] < a[1]) ? b : !(b[0] < b[1]) ? a : (a[0] <= b[1] && b[0] <= a[1]) ? [Math.min(a[0], b[0]), Math.max(a[1], b[1])] : (a[0] < b[0] ? a : b);
  // a node's date at age x: c0 + c1 x
  const dateL = (nd) => nd.ts === undefined || nd.th === undefined || !isFinite(nd.th) ? [nd.th !== undefined ? nd.th : nd.t, 0] : [nd.ts, (nd.th - nd.ts) / Y];
  const formedI = (nd) => { const t = dateL(nd); return below(t[0], t[1] - 1); };   // t(x) < x
  const axisI = (br) => cutI(formedI((br.nodesAll || br.nodes)[0]), [-Infinity, br.deathX !== undefined ? br.deathX : Infinity]);
  // x < bareFrom(x): fixed, or an early shoot's on its grid (the first age it is past)
  const bareCut = (br, I) => {
    if (!(I[0] < I[1])) return I;
    const g = br.bfGrid;
    if (!g) return cutI(I, [-Infinity, br.bareFrom]);
    const n = g.v.length - 1, h = g.A / n, at = (x) => { const u = clamp(x / h, 0, n), m = Math.min(n - 1, Math.floor(u)); return mix(g.v[m], g.v[m + 1], u - m); };
    const x0 = Math.max(0, I[0]);
    if (at(x0) <= x0) return NONE;
    for (let m = Math.floor(x0 / h); m < n; m++) {
      const xa = Math.max(x0, m * h), xb = (m + 1) * h, ga = at(xa) - xa, gb = g.v[m + 1] - xb;
      if (gb <= 0) return [I[0], Math.min(I[1], xa + ga / Math.max(1e-12, ga - gb) * (xb - xa))];
    }
    return I;
  };
  // a node's leaves (leafState 2), or with spurs (1 or 2)
  const leafI = (br, nd, spur) => {
    const t = dateL(nd);
    let I = cutI(formedI(nd), axisI(br));
    let J = below(-(foliageYrs + t[0]), 1 - t[1]);   // x - t(x) < foliageYrs
    if (br.early && br.renewFrom0 !== undefined) {   // t(x) >= renewFrom(x)
      const R = br.renewFrom0, m = br.tsMap ? br.tsMap(R) : R;
      J = joinI(J, below(m - t[0], (R - m) / Y - t[1]));
    }
    if (spur) J = nd.spurOff === undefined ? [-Infinity, Infinity] : joinI(J, [-Infinity, nd.spurOff]);
    return bareCut(br, cutI(I, J));
  };
  // juvenile foliage at node i (q: the site's share of its span, emitJuvenile)
  const juvI = (br, i, nd, q) => {
    const ci = br.crownIdx ? br.crownIdx[i] : -1, kids = ci >= 0 ? br.kidsAt.get(ci) : null;
    if (!kids || !kids.length) return NONE;
    const t = dateL(nd);
    let I = cutI(formedI(nd), axisI(br));
    I = cutI(I, below(-(t[0] + q * juvYrs), 1 - t[1]));   // x < t + q juvYrs
    for (const k of kids) {   // x < t + q (crownT - t), crownT the child's birth
      const b = dateL((k.nodesAll || k.nodes)[0]);
      I = cutI(I, below(-((1 - q) * t[0] + q * b[0]), 1 - (1 - q) * t[1] - q * b[1]));
    }
    return bareCut(br, I);
  };
  const dateAt = (nd, x) => { const t = dateL(nd); return t[0] + t[1] * x; };
  // A site at fraction fs of the segment pv..nd is on the plant from when the growing tip
  // passes it (PASS 1A's cut: the tip at (x - t(pv)) / (t(nd) - t(pv)) along it) until
  // nd forms; there it carries what the tip carries (its date is x: young foliage)
  const tipI = (br, pv, nd, fs) => {
    const a = dateL(pv), b = dateL(nd), on = formedI(nd)[0];
    // x - a(x) = fs (b(x) - a(x))
    const k = 1 - a[1] - fs * (b[1] - a[1]), x = k > 1e-12 ? (a[0] + fs * (b[0] - a[0])) / k : Infinity;
    return cutI([Math.max(x, formedI(pv)[0]), on], axisI(br));
  };
  // (and before its crown time: juvenile foliage, x < every child's birth)
  const beforeKids = (br, i, I) => {
    const ci = br.crownIdx ? br.crownIdx[i] : -1, kids = ci >= 0 ? br.kidsAt.get(ci) : null;
    if (!kids || !kids.length) return NONE;
    for (const k of kids) { const b = dateL((k.nodesAll || k.nodes)[0]); I = cutI(I, below(-b[0], 1 - b[1])); }
    return I;
  };
  // its years as output: one shown at the age stays (gone: Infinity); null: never shown
  const pbLife = (I, now) => {
    if (now) return [clamp(I[0], 0, A), Infinity];
    const l = [Math.max(0, I[0]), Math.min(I[1], A)];
    return l[1] > l[0] ? l : null;
  };
  // where a gone leaf sat: the wood at the middle of its life
  const pbR = (br, nd, l) => woodR(br, nd, (l[0] + Math.min(l[1], A)) / 2);
  // the light an instance gets: a gone one's under the foliage at the middle of its life
  // (eight fields over the life, made as needed), so a young crown isn't shaded by the
  // grown one's leaves
  const lightInst = (p) => {
    if (pbNow || !instSpan || !foliageAt || !(A > 0)) return lightAt(p);
    const k = clamp(Math.round((instSpan[0] + Math.min(instSpan[1], A)) / 2 / A * 8), 1, 8);
    if (k === 8) return lightAt(p);
    return lightIn(pbFields[k] || (pbFields[k] = foliageAt(A * k / 8)), p);
  };
  function useLeafCfg(c) {
    if (L === c) return;
    L = c;
    springCol = hexRgb(L.leafSpringColor); summerCol = hexRgb(L.leafSummerColor);
    autumnCol = hexRgb(L.leafAutumnColor); varCol = hexRgb(L.variegationColor);
    // spring, summer and autumn keys (autumn as far as this order's abscission turns
    // it): a viewer blends them by the season (seasonKeys)
    baseLeafCol = [...springCol, ...summerCol, ...V3.lerp(summerCol, autumnCol, L.abscission)];
    abaxCol = hexRgb(L.abaxialColor);
    peakPow = Math.log(0.5) / Math.log(clamp(L.laminaPeak, 0.15, 0.85));
    vFoldRad = deg2rad(L.bladeVFold);
    vernCoil = (1 - age) * (L.leafComplexity === 'pinnate' ? 2.4 : 0.4);
  }
  useLeafCfg(OC(0));

  const LEAF_FLOOR = 0.004;   // leaves rest this far above the substrate plane

  // A tube along a polyline (rachis), with transported frames
  function emitPolyTube(pts, r0, r1, col, w, ord, ao, buf = leaves, windFade = true) { polyTube(buf, pts, r0, r1, col, w, ord, ao, windFade); }

  function emitLeafTube(p0, p1, r0, r1, col, w, ord, ao) { leafTube(leaves, p0, p1, r0, r1, col, w, ord, ao); }


  function emitPeltatePad(...a) { peltateMesh(bladeX, ...a); }

  // Head leaves (a closed head, as in cabbages and iceberg lettuce): leaf t (0 innermost,
  // 1 outermost) lies on a shell of the head ellipsoid (radius R, height/width elong),
  // shells nested and all touching the stem at the bottom. Each leaf's midrib is a great
  // circle running up from the stem at azimuth rad0 and over the top; the blade spreads
  // across the midrib (wrapRad in all, up to 180 deg), so tips cross the top as broad
  // bands. Inner leaves reach past the top and overlap; outer ones peel open (peel).
  function emitHeadLeaf(base, rad0, t, R, elong, wrapRad, peel, col, wind, ao) {
    const sc = mix(0.42, 1.0, t), Rs = R * sc, Hs = R * elong * sc;
    const C = V3.addS(base, upAxis, Hs), side = V3.norm(V3.cross(upAxis, rad0));
    const lam0 = 0.22, lam1 = Math.PI * mix(1.25, 0.9, t),   // (the outer ones stop short of the crown: the leaves under them show)
    wMax = Math.min(wrapRad, Math.PI * 0.98) * 0.5;
    const rows = 24, cols = 20, stride = cols + 1, bv = leaves.count;   // fine enough for veins
    const ribC = V3.lerp(col, linRgb(0.94, 0.95, 0.82), 0.4), rimC = V3.scale(V3.lerp(col, linRgb(0.30, 0.52, 0.40), 0.45), 0.92);
    for (let i = 0; i <= rows; i++) {
      const u = i / rows, lam = mix(lam0, lam1, u);
      const mid = V3.add(V3.scale(upAxis, -Math.cos(lam)), V3.scale(rad0, Math.sin(lam)));
      // broad to a blunt tip, closed exactly at the last row
      const halfW = i < rows ? wMax * Math.pow(Math.sin(Math.PI * mix(0.12, 0.88, u)), 0.35) : 0;
      const lift = peel * t * t * u * u * u * R * 0.7;
      for (let j = 0; j <= cols; j++) {
        const v = (j / cols) * 2 - 1, be = v * halfW;
        const q = V3.add(V3.scale(mid, Math.cos(be)), V3.scale(side, Math.sin(be)));
        const qu = V3.dot(q, upAxis), qh = V3.sub(q, V3.scale(upAxis, qu));
        const nrm = V3.norm(V3.add(V3.scale(qh, 1 / Rs), V3.scale(upAxis, qu / Hs)));
        // Venation: a pale midrib, and lateral veins running out and up from it; both
        // stand slightly proud, and the margin lifts in a gentle wave, so the outer
        // leaves read as leaves wrapped round the head, not one smooth shell
        const rib = Math.exp(-(v * 6) * (v * 6));
        const ph = (u * 5.5 - Math.abs(v) * 1.6) % 1, vein = Math.abs(v) > 0.08 ? Math.exp(-Math.pow(Math.min(ph, 1 - ph) * 9, 2)) * (1 - 0.6 * Math.abs(v)) : 0;
        const edge = Math.pow(Math.abs(v), 6) * (0.5 + 0.5 * Math.sin(u * 23 + t * 7)) * R * 0.06 * sc;
        const pt = V3.addS(V3.add(V3.addS(C, qh, Rs), V3.scale(upAxis, qu * Hs)), nrm, lift * (1 - 0.5 * v * v) + (rib * 0.012 + vein * 0.006) * Rs + edge);
        // greener toward the margin, so an outer leaf's edge shows on the paler one under it
        const c = V3.lerp(V3.lerp(V3.lerp(col, rimC, Math.pow(Math.abs(v), 3)), ribC, rib), V3.lerp(col, ribC, 0.55), vein);
        leaves.vert(pt, nrm, j / cols, u, c, [wind[0], clamp(wind[1] + u * 0.15, 0, 1), wind[2]], 1, ao);
      }
    }
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
      const a = bv + i * stride + j, b = a + stride;
      leaves.quad(a, b, a + 1, b + 1);
    }
  }

  // Sheaths: a sleeve round an axis, from a (r0) along dir for len to b (r1), over an
  // arc of the circumference centred on az (2pi: closed), in the leaf buffer
  // grad [c0, c1]: the shade ramp along it (a sheath drawn in pieces passes its own)
  function emitSleeve(...a) { sleeveMesh(leaves, ...a); }


  // Viewer level of detail for leaf templates (0 = full): a coarser level keeps at most
  // BLADE_LOD_ROWS[level] rows, three columns from level 2, and no tears or holes
  let bladeLod = cfg.bladeLod || 0;   // spider-net: cfg.bladeLod sets every blade's level of detail
  // (the blade itself: bladeMesh, outside generatePlant, so a viewer-side evaluator
  // runs the same code: parametric organs)
  const bladeX = {
    get L() { return L; }, LEAF_FLOOR, get abaxCol() { return abaxCol; }, alongSubstrate, get baseLeafCol() { return baseLeafCol; },
    get bladeLod() { return bladeLod; }, gravDir, heightOf, get leafRNG() { return leafRNG; }, get leaves() { return leaves; }, liftTo, lightAt,
    get leafAgeNow() { return leafAgeNow; }, get furl() { return leafFurl; }, get wilt() { return leafWilt; }, get peakPow() { return peakPow; }, s_g, upAxis, get vFoldRad() { return vFoldRad; }, get varCol() { return varCol; }, get vernCoil() { return vernCoil; }, waterY,
    counted: () => { leafCount++; }
  };
  function emitBlade(...a) { bladeMesh(bladeX, ...a); }

  // A meshed leaf: every leaf is built, with its fall season on its vertices
  function emitFoliarOrgan(baseP, outDir, sideHint, sz, windW, ord, archOverride = null, colTint = 1.0) {
    const keep = leaves.tlNow, buf = leaves;
    const keepO = buf.orgNow;
    buf.tlNow = leafLife(leafRNG.next());
    buf.orgNow = buf.tlNow ? baseP : null;   // (it unfolds from its base)
    try { emitFoliarOrganBody(baseP, outDir, sideHint, sz, windW, ord, archOverride, colTint); } finally { buf.tlNow = keep; buf.orgNow = keepO; }
  }
  function emitFoliarOrganBody(baseP, outDir, sideHint, sz, windW, ord, archOverride, colTint) {
    const arch = archOverride !== null ? archOverride : L.bladeArch;

    if (L.leafComplexity === 'spine_cluster') {
      // An areole: a felt pad, radial spines spreading near the surface, and central
      // spines standing out (longer, darker). Each spine's angle and length vary, and
      // spines are lit by the light field like the stem they sit on.
      const ao = clamp(lightAt(baseP), 0.22, 1.0);
      const radCol = hexRgb(L.spineColor), cenCol = hexRgb(L.centralSpineColor);
      const jit = clamp(L.spineLengthJitter, 0, 1);
      const emitSpine = (az, tilt, len, halfW, col) => {
        const rad = V3.rotAxis(sideHint, outDir, az);
        const spD = V3.norm(V3.add(V3.scale(outDir, Math.cos(tilt)), V3.scale(rad, Math.sin(tilt))));
        const sSide = V3.norm(V3.cross(spD, rad));
        const sN = V3.norm(V3.cross(sSide, spD));   // faces out of the stem, across the spine
        const bV = leaves.count;
        leaves.vert(V3.addS(baseP, sSide, -halfW), sN, 0, 0, col, windW, ord, ao);
        leaves.vert(V3.addS(baseP, sSide, halfW), sN, 1, 0, col, windW, ord, ao);
        leaves.vert(V3.addS(baseP, spD, len), sN, 0.5, 1, V3.scale(col, 0.85), windW, ord, ao);
        leaves.tri(bV, bV + 1, bV + 2);
      };
      // Felt pad (areole tomentum)
      if (L.areoleSize > 0) {
        const padR = sz * L.areoleSize, bV = leaves.count, padC = hexRgb(L.areoleColor);
        const pc = V3.addS(baseP, outDir, padR * 0.15);
        leaves.vert(pc, outDir, 0.5, 0.5, padC, windW, ord, ao);
        for (let k = 0; k < 6; k++) {
          const rr = V3.rotAxis(sideHint, outDir, (k / 6) * Math.PI * 2);
          leaves.vert(V3.addS(baseP, rr, padR), outDir, 0.5, 0.5, padC, windW, ord, ao);
        }
        for (let k = 0; k < 6; k++) leaves.tri(bV, bV + 1 + k, bV + 1 + ((k + 1) % 6));
      }
      const nSp = Math.max(0, Math.round(L.spineCount)), spread = deg2rad(L.spineSpreadDeg);
      const halfW = sz * L.spineWidth * 0.5, az0 = leafRNG.range(0, Math.PI * 2);
      for (let k = 0; k < nSp; k++) {
        const az = az0 + ((k + 0.5 * leafRNG.signed()) / Math.max(1, nSp)) * Math.PI * 2;
        const tilt = spread * (1 + 0.15 * leafRNG.signed());
        emitSpine(az, tilt, sz * (1 - jit * leafRNG.next()), halfW, V3.scale(radCol, 1 + 0.12 * leafRNG.signed()));
      }
      const nC = Math.max(0, Math.round(L.centralSpineCount));
      for (let k = 0; k < nC; k++) {
        const az = az0 + (k / Math.max(1, nC)) * Math.PI * 2 + leafRNG.signed() * 0.4;
        const tilt = nC === 1 ? deg2rad(8) * leafRNG.next() : deg2rad(L.centralSpineSpreadDeg) * (1 + 0.2 * leafRNG.signed());
        emitSpine(az, tilt, sz * L.centralSpineLength * (1 - jit * 0.5 * leafRNG.next()), halfW * 1.6, cenCol);
      }
      leafCount++;
      return;
    }

    if (L.leafComplexity === 'pinnate') {
      // (frondMesh: module level, the parametric organs' evaluator runs it too)
      frondMesh(bladeX, baseP, outDir, sideHint, sz, windW, ord, arch, colTint);
      return;
    }

    if (L.leafComplexity === 'palmate') {
      const lobes = clamp(Math.round(L.pinnaePairs), 3, 60);
      // Optional petiole offset before palmate fan
      const petL = sz * L.petioleRatio;
      const fanP = V3.addS(baseP, outDir, petL);
      // The petiole up to the fan (it was not drawn: the fan floated off the stem)
      if (petL > 0.005) {
        const petR = Math.max(0.002, sz * 0.01);
        emitLeafTube(baseP, fanP, petR, petR * 0.8, V3.scale(baseLeafCol, 0.8), windW, ord,
          clamp(lightAt(baseP), 0.22, 1.0));
      }
      const up = V3.norm(V3.cross(sideHint, outDir));
      for (let k = 0; k < lobes; k++) {
        const f = lobes > 1 ? (k / (lobes - 1)) * 2 - 1 : 0;
        const lDir = V3.norm(V3.rotAxis(outDir, up, f * deg2rad(L.palmateSpreadDeg)));
        const lSide = V3.norm(V3.cross(up, lDir));
        const lLen = sz * (1 - L.petioleRatio) * (1 - 0.32 * Math.abs(f));
        emitBlade(fanP, lDir, lSide, lLen, lLen * L.laminaAspect * 0.42, arch * 0.6, L.laminaCamber, L.marginRuffle, 0, windW, ord, colTint);
      }
      return;
    }

    emitBlade(baseP, outDir, sideHint, sz, sz * L.laminaAspect * 0.5, arch, L.laminaCamber, L.marginRuffle, L.petioleRatio, windW, ord, colTint);
  }

  // ---- Leaf instancing ----
  // A simple blade on an axis is a rigid, uniformly scaled copy of a template, so it
  // is output as an instance (as leaves are drawn in the engine): one template per
  // order's leaf settings and margin-ruffle variant, and per leaf a position, a scaled
  // frame, a gravity bend, tint, AO, order and wind. emitBlade itself builds each
  // template in a canonical frame (base at the origin, length 1 along +Z, upper face
  // +Y) without gravity sag or the normal up-bias, which depend on the leaf's
  // orientation: the instance applies both (the sag as a circular bend toward gravity,
  // the bias toward world up). expandLeafInstances() bakes them back into a mesh.
  // A variant's own draws (-1 .. 1): from the variant alone, never the seed, so every
  // seed of these settings makes the same templates (shared templates: always, the user
  // 2026-12-01; a forest sends them once)
  const variantDraw = (v, salt, i) => hash32(0x5eed5eed, salt, v, i) / 4294967296 * 2 - 1;
  const leafVariantCount = (c) => clamp(Math.round(c.leafVariants != null ? c.leafVariants : 4), 1, 16);
  // leafVariants templates per leaf kind (orders.leaf.variantCount), each its own
  // ruffle phase and, with leafOutlineJitter, its own lobe depth, tooth size and tip
  const leafSets = [];
  const bladeOrgans = [];   // parametric organs (output organSets)
  const organCar = new WeakMap();   // (an axis organ's carrier: its branch, for the bend under the crop)
  let organTris = 0;   // (their triangles at the age: in the stats)
  const recFoliage = recorder('recF', () => ({ v: leaves.count, i: leaves.idx.length, s: leafSets.map(st => st.inst.length) }));
  const leafTmplOf = new Map();
  // (a compound leaf, pinnate or palmate, is one rigid template too: its rachis bends by
  // its own arch, not toward gravity, and its leaflets' sag becomes the instance's one bend)
  // meshed leaves on axes as parametric organs (not a cluster pool's reference tree)
  const axisOrgans = PB_ON;
  const canInstanceLeaf = (c) => (c.leafComplexity === 'simple' ? c.petioleInsertion <= 0.32 : c.leafComplexity === 'pinnate' || c.leafComplexity === 'palmate' || c.leafComplexity === 'spine_cluster')
    && (c.laminaClosure || 0) <= 0.12 && !((c.laminaThickness || 0) > 0.002);
  // (coil: the young leaf's curl, vernCoil; growth playback: a leaf gone by the age has
  // the curl it formed with, its appear year's, in steps of 0.1: its own templates)
  function leafTemplates(c, coil = null) {
    const byC = leafTmplOf.get(c) || new Map();
    leafTmplOf.set(c, byC);
    let ids = byC.get(coil);
    if (ids) return ids;
    ids = [];
    const keepBuf = leaves, keepRNG = leafRNG, keepCount = leafCount, keepL = L;
    useLeafCfg({ ...c, sag: 0, normalBias: 0 });
    if (coil !== null) vernCoil = coil;
    const T = V3.scale(upAxis, 1000);   // far above the substrate and any water: no clamps
    const nVar = leafVariantCount(c), oj = clamp(c.leafOutlineJitter || 0, 0, 1);
    for (let v = 0; v < nVar; v++) {
      const phase = ((v + 0.5) / nVar) * Math.PI * 2;
      if (oj > 0) {
        const h = (i) => variantDraw(v, 0x1eaf, i);
        useLeafCfg({ ...c, sag: 0, normalBias: 0,
          marginLobeDepth: clamp((c.marginLobeDepth || 0) * (1 + oj * 0.6 * h(1)), 0, 0.95),
          marginSerration: Math.max(0, (c.marginSerration || 0) * (1 + oj * 0.6 * h(2))),
          laminaApexShape: clamp((c.laminaApexShape || 0) + oj * 0.5 * h(3), 0, 1) });
        if (coil !== null) vernCoil = coil;
      }
      // (an areole's spines: each variant its own draws, from the variant alone, so the
      // spines vary as the meshed areoles' did; a blade: its ruffle phase)
      leafRNG = c.leafComplexity === 'spine_cluster' ? new PRNG(hash32(0x5917e, v)) : { next: () => 1, range: () => phase, signed: () => 0 };
      // level 0 is the template; the coarser levels (viewer only) are as wide as keeps
      // the blade's area, so a far crown keeps its cover
      const lods = [];
      bladeLenMax = { v: 0 };
      for (let lv = 0; lv < BLADE_LOD_ROWS.length; lv++) {
        bladeLod = lv;
        const tm = leaves = new MeshBuf();
        emitFoliarOrgan(T, [0, 0, 1], [1, 0, 0], 1, [0, 0, 0], 0);
        for (let i = 0; i < tm.pos.length; i += 3) { tm.pos[i] -= T[0]; tm.pos[i + 1] -= T[1]; tm.pos[i + 2] -= T[2]; }
        tm.ao.fill(1);
        if (lv > 0) {
          const k = meshArea(lods[0]) / Math.max(1e-12, meshArea(tm));
          if (k > 0.5 && k < 3) for (let i = 0; i < tm.pos.length; i += 3) tm.pos[i] *= k;
        }
        lods.push(tm);
      }
      bladeLod = cfg.bladeLod || 0;
      // (a compound leaf's level by its longest leaflet, not the whole leaf)
      const compound = c.leafComplexity === 'pinnate' || c.leafComplexity === 'palmate';
      const lodSize = compound && bladeLenMax.v > 0 && bladeLenMax.v < 1 ? bladeLenMax.v : null;
      bladeLenMax = null;
      ids.push(leafSets.length);
      leafSets.push({ tmpl: lods[0], lods, lodRows: BLADE_LOD_ROWS, lodSize, inst: [], timeline: [], n: 0 });
    }
    leaves = keepBuf; leafRNG = keepRNG; leafCount = keepCount;
    L = null; useLeafCfg(keepL);
    byC.set(coil, ids);
    return ids;
  }
  // One instance (stride LEAF_INST_STRIDE): position; the template's X, Y, Z axes in
  // the world, scaled by the leaf's length; bend (direction in template X/Y, angle,
  // normal up-bias); tint, order, AO; wind.
  function addLeafInstance(set, baseP, outDir, sideHint, len, windW, ord) {
    const d = V3.norm(outDir);
    let x = V3.perp(sideHint, d);
    x = V3.len(x) < 1e-4 ? V3.scale(initNormal(d), -1) : V3.norm(x);
    const y = V3.norm(V3.cross(V3.scale(x, -1), d));
    // Gravity sag over the blade: the direction turns toward gravity at
    // s_g * sag * 0.42 * sin(angle to gravity) per metre (as in emitBlade), which
    // integrates to tan(a/2) = tan(a0/2) * exp(-k * len)
    let bx = 0, by = 0, th = 0;
    const kg = s_g * L.sag * 0.42;
    const gp = V3.perp(gravDir, d);
    if (kg > 0 && V3.len(gp) > 1e-4) {
      const a0 = Math.acos(clamp(V3.dot(d, gravDir), -1, 1));
      th = a0 - 2 * Math.atan(Math.tan(a0 / 2) * Math.exp(-kg * len));
      const b = V3.norm(gp);
      bx = V3.dot(b, x); by = V3.dot(b, y);
    }
    const ao = clamp(lightInst(baseP), 0.22, 1.0);
    set.inst.push(baseP[0], baseP[1], baseP[2],
      x[0] * len, x[1] * len, x[2] * len, y[0] * len, y[1] * len, y[2] * len, d[0] * len, d[1] * len, d[2] * len,
      bx, by, th, L.normalBias, 1, ord, ao, windW[0], windW[1], windW[2]);
    set.timeline.push(...instLife);
    (set.life || (set.life = [])).push(...(instSpan || [0, Infinity]));
    pushCar(set);
    pushTag(set);
    set.n++;
  }

  if (meristem === 'basal_rosette' || meristem === 'caespitose_tussock') {
    const count = Math.round((meristem === 'caespitose_tussock' ? 44 : 26) * cfg.leafDensity);
    const divR = deg2rad(cfg.divAngle);
    const heading = clamp(cfg.rosetteHeading, 0, 1);
    // headLeaves: the innermost fraction of the rosette's leaves close into a head
    const headF = meristem === 'basal_rosette' ? clamp(cfg.headLeaves, 0, 0.9) : 0;
    const headR = effLeafSz * 0.27, blanchC = linRgb(0.88, 0.92, 0.66);

    const rosetteWindPh = (hash32(cfg.seed, 0x77696e64) / 4294967296) * Math.PI * 2;   // the plant's wind phase
    // Flat blades are parametric organs (docs/parametric-organs.md): each leaf's inputs as
    // a + b x in the age fraction x, its draws kept; organsAsMesh: also in the mesh (the
    // kept form, and the evaluator's check)
    // (gpu: a flat open blade, which the page's shader evaluates; any other simple leaf
    // (tubular, peltate, torn, holed, with a round petiole, over water) is evaluated by
    // the core's evaluator, its draws recorded and replayed)
    const organsOn = !(clusterCtx && clusterCtx.record);
    const organMode = organsOn && L.leafComplexity === 'simple' ? (cfg.organsAsMesh ? 'mesh' : 'sets') : null;
    const organGpu = bladeIsFlat(L) && !(waterY > 0.02);
    // fronds (pinnate) whose pinnae are open blades: organ kind 'frond', draws recorded
    const frondMode = organsOn && L.leafComplexity === 'pinnate' && bladeIsOpen(L) && !(L.midribRadius > 0) ? (cfg.organsAsMesh ? 'mesh' : 'sets') : null;
    // head leaves: each vertex the leaf's base plus its size times a fixed offset, the
    // size linear in x: a mesh at x = 1 and each vertex's rate (an organ set 'linear')
    const headMode = organsOn ? (cfg.organsAsMesh ? 'mesh' : 'sets') : null;
    const headRAt = (x) => cfg.leafSize * mix(0.38, 1.0, x) * 0.27;
    let headSet = null;
    const coilK = L.leafComplexity === 'pinnate' ? 2.4 : 0.4, organSetsBy = new Map();
    for (let k = 0; k < count; k++) {
      const frac = k / Math.max(1, count - 1); // 0 = inner young, 1 = outer mature
      const a = k * divR + leafRNG.signed() * 0.12;
      const rad = V3.add(V3.scale(sideAxisX, Math.cos(a)), V3.scale(sideAxisZ, Math.sin(a)));
      if (frac < headF) {
        const t = frac / headF;
        const hb = V3.addS(V3.scale(rad, cfg.crownRadius * 0.2), upAxis, 0.01);
        const col = V3.lerp(baseLeafCol, blanchC, clamp(cfg.headBlanch, 0, 1) * (1 - 0.6 * t));
        // nested in the head: they move with it, as one
        const hw = [0, 0, rosetteWindPh + 0 * leafRNG.next()], hao = clamp(lightAt(hb), 0.3, 1) * mix(0.75, 1, t);   // (the draw keeps the stream)
        const head = (R) => emitHeadLeaf(hb, rad, t, R, Math.max(0.3, cfg.headElongation), deg2rad(cfg.headWrapDeg), cfg.headPeel, col, hw, hao);
        if (headMode === 'sets') {
          if (Math.abs(headRAt(age) - headR) > 1e-12) throw new Error('head leaf size not linear in age');
          const keepBuf = leaves;
          let m0, m1;
          try { leaves = m0 = new MeshBuf(); head(headRAt(0)); leaves = m1 = new MeshBuf(); head(headRAt(1)); }
          finally { leaves = keepBuf; }
          if (!headSet) { headSet = { kind: 'linear', years: Y, x: age, mesh: new MeshBuf(), rate: [] }; bladeOrgans.push(headSet); }
          const H = headSet.mesh, b0 = H.count;
          // (the cells as at x = 1: a cell of no area there has none at any age)
          for (let v = 0; v < m1.count; v++) {
            const P = [0, 1, 2].map(k => m1.pos[v * 3 + k]);
            H.vert(P, [0, 1, 2].map(k => m1.norm[v * 3 + k]), m1.uv[v * 2], m1.uv[v * 2 + 1], colAt(m1, v),
              [0, 1, 2].map(k => m1.wind[v * 3 + k]), m1.order[v], m1.ao[v]);
            for (let k = 0; k < 3; k++) headSet.rate.push(m1.pos[v * 3 + k] - m0.pos[v * 3 + k]);
          }
          for (const i of m1.idx) H.idx.push(b0 + i);
          organTris += m1.idx.length / 3;
        } else head(headR);
        continue;
      }
      const side = V3.norm(V3.cross(upAxis, rad));
      // (its base and size at age fraction x: the build's at its age)
      const baseAt = (x) => {
        const eS = cfg.leafSize * mix(0.38, 1.0, x), hR = eS * 0.27;
        const rOff = cfg.crownRadius * Math.sqrt(frac) * (heading > 0.3 ? 0.35 : 1.0) + (headF > 0 ? hR * 0.55 : 0);
        return V3.addS(V3.scale(rad, rOff), upAxis, 0.01 + (1 - frac) * heading * eS * 0.12);
      };
      const baseP = baseAt(age);

      let pitch, archUse, szF, tint = 1.0;
      if (heading > 0.05) {
        // Spherical heading kinematics: inner/mid belly out then curl tightly inward into a bulb
        const isWrapper = frac > 0.78;
        pitch = isWrapper ? mix(0.85, 1.25, (frac - 0.78) / 0.22) : mix(0.45, 1.08, frac / 0.78);
        // (negative arch curls toward the upper face, i.e. inward over the heart; the
        // upper face is the one toward the rosette's axis)
        archUse = (isWrapper ? mix(-0.4, cfg.bladeArch + 0.4, (frac - 0.78) / 0.22) : mix(-2.25, -1.35, frac / 0.78) * heading + cfg.bladeArch * (1 - heading));
        szF = mix(0.58, 1.08, Math.pow(frac, 0.55));
        tint = mix(1.22, 0.88, frac); // Pale crisp heart -> deeper green outer wrapper
      } else if (headF > 0) {
        // wrapper leaves round a head spread out below it (rosetteInnerDeg /
        // rosetteOuterDeg, when set, give the innermost and outermost wrappers' angles)
        const t2 = (frac - headF) / (1 - headF);
        pitch = mix(cfg.rosetteInnerDeg != null ? deg2rad(cfg.rosetteInnerDeg) : 1.18, cfg.rosetteOuterDeg != null ? deg2rad(cfg.rosetteOuterDeg) : 1.5, t2);
        archUse = cfg.bladeArch * mix(0.6, 1.2, t2);
        szF = mix(0.75, 1.05, t2);
      } else {
        // rosetteInnerDeg / rosetteOuterDeg: the innermost and outermost leaves' angles
        // from the vertical (unset: 18 and 73 degrees; a tussock 7 and 45)
        const pIn = cfg.rosetteInnerDeg != null ? deg2rad(cfg.rosetteInnerDeg) : (meristem === 'caespitose_tussock' ? 0.12 : 0.32);
        const pOut = cfg.rosetteOuterDeg != null ? deg2rad(cfg.rosetteOuterDeg) : (meristem === 'caespitose_tussock' ? 0.78 : 1.28);
        pitch = mix(pIn, pOut, frac);
        archUse = cfg.bladeArch * mix(0.6, 1.15, frac);
        szF = mix(0.55, 1.1, Math.sin(frac * Math.PI * 0.75 + 0.3));
      }
      // Leaf ages across the rosette: the innermost rosetteYoungFraction are still
      // emerging (smaller, ferns' croziers), the outermost rosetteDeadFraction senescent
      // (browned, lying lower)
      const yF = clamp(cfg.rosetteYoungFraction, 0, 0.9), dF = clamp(cfg.rosetteDeadFraction, 0, 0.9);
      const leafAge = yF > 0 && frac < yF ? frac / yF : 1;
      const isDead = dF > 0 && frac > 1 - dF;
      const szAt = (x) => { let v = cfg.leafSize * mix(0.38, 1.0, x) * szF; if (leafAge < 1) v *= mix(0.25, 1, leafAge); return v; };
      const sz = szAt(age);
      if (leafAge < 1) { pitch *= mix(0.35, 1, leafAge); tint *= 1.1; }
      if (isDead) { pitch = Math.min(1.5, pitch * 1.18); archUse *= 1.6; }
      const dir = V3.norm(V3.add(V3.scale(rad, Math.sin(pitch)), V3.scale(upAxis, Math.cos(pitch))));
      const keepCol = baseLeafCol;
      if (isDead) baseLeafCol = V3.lerp(baseLeafCol, hexRgb(cfg.senescentColor), 0.85);
      leafAgeNow = leafAge;
      // anchored at the base, tips fluttering nearly in step with their neighbours
      const wind = [0, 0.05, rosetteWindPh + leafRNG.signed() * 0.35];
      if (frondMode) {
        const log = [], real = leafRNG, keepBuf = leaves;
        leafRNG = Object.create(PRNG.prototype); leafRNG.next = () => { const v = real.next(); log.push(v); return v; };
        bladeX.coilRows = (1 - 0.08) * coilK;
        if (frondMode === 'sets') leaves = new MeshBuf();
        try { emitFoliarOrgan(baseP, dir, side, sz, wind, 1, archUse, tint); if (frondMode === 'sets') organTris += leaves.idx.length / 3; }
        finally { leaves = keepBuf; leafRNG = real; bladeX.coilRows = 0; }
        const b0 = baseAt(0), b1 = baseAt(1), s0 = szAt(0), s1 = szAt(1);
        const o = { base: [b0, V3.sub(b1, b0)], len: [s0, s1 - s0], dir, side, arch: archUse, tint, wind, ageF: leafAge,
          col: [...baseLeafCol], light: lightAt(baseP), draws: log.slice(1), tl: leafLife(log[0]) };
        const err = Math.max(...[0, 1, 2].map(i => Math.abs(o.base[0][i] + o.base[1][i] * age - baseP[i])), Math.abs(s0 + (s1 - s0) * age - sz));
        if (err > 1e-9) throw new Error('parametric organ not linear in age (' + err + ')');
        const osNew = { kind: 'frond', years: Y, x: age, blade: Object.fromEntries([...BLADE_KEYS, ...FROND_KEYS].map(k => [k, L[k]])),
          derived: { peakPow, vFoldRad, varCol, abaxCol, stipeCol: hexRgb(L.stipeColor) }, coilK, coilRows: (1 - 0.08) * coilK,
          scene: { s_g, gravDir, upAxis, waterY, floor: LEAF_FLOOR }, organs: [o] };
        // (its layout at x = 1, the most it shows: each pinna's blade grid, in order)
        const layout = [];
        let pin = null;
        evalOrgan(osNew, o, 1, new MeshBuf(), { onPinna: (k, sg, sk, ss) => { pin = [k, sg, sk, ss]; }, onBlade: (ph, segs, cols) => { layout.push([...pin, segs, cols]); } });
        const key = 'frond:' + JSON.stringify(layout);
        let os = organSetsBy.get(key);
        if (!os) { os = { ...osNew, layout, organs: [] }; organSetsBy.set(key, os); bladeOrgans.push(os); }
        os.organs.push(o);
      } else if (organMode) {
        let cap = null;
        const log = [], real = leafRNG;
        leafRNG = Object.create(PRNG.prototype); leafRNG.next = () => { const v = real.next(); log.push(v); return v; };
        bladeX.coilRows = (1 - 0.08) * coilK;
        bladeX.onBlade = (phase, segs, cols) => { cap = { phase, segs, cols }; };
        const keepBuf = leaves;
        if (organMode === 'sets') leaves = new MeshBuf();   // (drawn as an organ, not meshed)
        try { emitFoliarOrgan(baseP, dir, side, sz, wind, 1, archUse, tint); if (organMode === 'sets') organTris += leaves.idx.length / 3; }
        finally { leaves = keepBuf; leafRNG = real; bladeX.onBlade = null; bladeX.coilRows = 0; }
        if (!cap) cap = { phase: 0, segs: 0, cols: 0 };   // (a peltate pad: no blade grid)
        cap.tl = leafLife(log[0]);
        const b0 = baseAt(0), b1 = baseAt(1), s0 = szAt(0), s1 = szAt(1);
        const o = {
          base: [b0, V3.sub(b1, b0)], len: [s0, s1 - s0], dir, side, aspect: L.laminaAspect, arch: archUse, camber: L.laminaCamber,
          ruffle: L.marginRuffle, pet: L.petioleRatio, wind, ord: 1, tint, col: [...baseLeafCol], light: lightAt(baseP), phase: cap.phase, tl: cap.tl
        };
        if (!organGpu) o.draws = log.slice(1);
        // (linear in x, as it must be: else the organ would differ from a build at x)
        const err = Math.max(...[0, 1, 2].map(i => Math.abs(o.base[0][i] + o.base[1][i] * age - baseP[i])), Math.abs(s0 + (s1 - s0) * age - sz));
        if (err > 1e-9) throw new Error('parametric organ not linear in age (' + err + ')');
        const key = organGpu ? cap.segs + ':' + cap.cols : 'cpu';
        let os = organSetsBy.get(key);
        if (!os) {
          os = { kind: 'blade', gpu: organGpu, rows: organGpu ? cap.segs : 0, cols: organGpu ? cap.cols : 0, years: Y, x: age, blade: Object.fromEntries(BLADE_KEYS.map(k => [k, L[k]])),
            derived: { peakPow, vFoldRad, varCol, abaxCol }, coilK, coilRows: (1 - 0.08) * coilK,
            scene: { s_g, gravDir, upAxis, waterY, floor: LEAF_FLOOR }, organs: [] };
          organSetsBy.set(key, os); bladeOrgans.push(os);
        }
        os.organs.push(o);
      } else emitFoliarOrgan(baseP, dir, side, sz, wind, 1, archUse, tint);
      leafAgeNow = 1; baseLeafCol = keepCol;
    }
  } else if (meristem === 'apical_rosette' && branches.length > 0) {
    // each stem its crown: the plant's, then its suckers' (rosette.suckerCount)
    const crownStems = branches.filter(b => b === branches[0] || (b.sucker && !b.parentBr));
    // The light field a crown's leaves are shaded by (the whole plant's foliage, 12^3 or
    // so cells) between stem nodes (every crown's: a node's leaves join the field the
    // moment it forms), so each interval between node times keeps its field at its start
    // and just before its end, and a leaf at x is lit by the field linearly between the
    // two (at the snapshots, the field a build at that age makes, as far as foliageAt
    // gives it). One for all the crowns.
    let crownLightK = null;
    const crownLight = () => {
      if (crownLightK) return crownLightK;
      const at = (t) => (foliageAt && t < age - 1e-12 ? foliageAt(t * Y) : foliage).lad.slice();
      const nt = crownStems.flatMap(b => (b.nodesAll || b.nodes).map(n => n.t / Y));
      const ts = [...new Set([0.08, ...nt.filter(t => t > 0.08 && t < age - 1e-9), age])].sort((p, q) => p - q);
      const iv = [];
      for (let i = 0; i + 1 < ts.length; i++) iv.push({ t0: ts[i], t1: ts[i + 1], a: at(ts[i]), b: at(ts[i + 1] - Math.min(1e-7, (ts[i + 1] - ts[i]) * 0.01)) });
      return (crownLightK = { ext: foliage.ext, res: foliage.res, k: kExt, dir: lightDir, sky: skyDirs, skyF, end: age, last: foliage.lad.slice(), iv });
    };
    for (const trunk of crownStems) {
      const sk = trunk.sucker || null, ownAge = sk ? clamp(age - sk.e, 0, 1) : age, mulS = mix(0.38, 1.0, ownAge);
      const effLeafSz = cfg.leafSize * mulS;   // (a sucker's leaves: its own age's)
      const tip = trunk.nodes[trunk.nodes.length - 1];
      const count = Math.max(3, Math.round(14 * cfg.leafDensity * (sk ? mix(0.55, 1, sk.f) : 1)));
      // (a sucker's crown its own draws: the same at every age it is there, the plant's as before)
      const realRNG = leafRNG;
      if (sk) leafRNG = new PRNG(hash32(trunk.seed, 0x63726f) || 1);
      const divR = deg2rad(cfg.divAngle);
      // crownDroopDeg: the outermost (oldest) leaves' angle from the stem (unset: 76);
      // the outermost rosetteDeadFraction of them senescent, hanging lower still
      const droopMax = cfg.crownDroopDeg != null ? deg2rad(clamp(cfg.crownDroopDeg, 20, 170)) : 1.32;
      const dF = clamp(cfg.rosetteDeadFraction, 0, 0.9);
      // Crown leaves as parametric organs (docs/parametric-organs.md): each rides the trunk
      // tip, which at age fraction x is the trunk (every node it will grow, nodesAll) cut at
      // x as the build cuts it: between the last node formed and the next, with the next
      // one's frame. The leaf's size is linear in x; its draws are kept.
      const crownOn = !(clusterCtx && clusterCtx.record) && (L.leafComplexity === 'simple' || (L.leafComplexity === 'pinnate' && bladeIsOpen(L)));
      const crownMode = crownOn ? (cfg.organsAsMesh ? 'mesh' : 'sets') : null;
      const crownNodes = trunk.nodesAll || trunk.nodes;
      const anchor = crownMode ? { t: crownNodes.map(n => n.t / Y), pos: crownNodes.map(n => [...n.pos]), dir: crownNodes.map(n => [...n.dir]),
        normal: crownNodes.map(n => [...n.normal]), wind: crownNodes.map(n => [...n.wind]), radius: crownNodes.map(n => n.radius), ao: crownNodes.map(n => n.ao), r: tip.radius, upTo: age } : null;
      if (anchor) {
        // (the anchor must give this build's own tip: else the organs would not be its leaves)
        const at = crownTip(anchor, age), err = Math.max(...[0, 1, 2].map(i => Math.abs(at.pos[i] - tip.pos[i])), V3.len(V3.sub(at.dir, tip.dir)), V3.len(V3.sub(at.normal, tip.normal)));
        if (err > 1e-12) throw new Error('crown anchor is not the trunk tip (' + err + ')');
      }
      const crownSetsBy = new Map(), crownCoilK = L.leafComplexity === 'pinnate' ? 2.4 : 0.4;
      for (let k = 0; k < count; k++) {
        const frac = k / Math.max(1, count - 1);
        const isDead = dF > 0 && frac > 1 - dF;
        const a = k * divR;
        const rad = V3.rotAxis(tip.normal, tip.dir, a);
        const side = V3.norm(V3.cross(tip.dir, rad));
        // rosette.furledLeaves: the youngest leaves still rolled, standing up from the crown
        // (a banana's cigar leaf, a palm's spear); rosette.deadLeafCollapse01: dead leaves
        // folded shut and hanging straight down the stem
        const furled = k < Math.round(cfg.furledLeaves || 0) && L.leafComplexity === 'simple';
        const collapse = isDead ? clamp(cfg.deadLeafCollapse || 0, 0, 1) : 0;
        let pitch = isDead ? mix(droopMax, Math.max(droopMax, 2.75), (frac - (1 - dF)) / dF) : mix(0.28, droopMax, dF > 0 ? frac / (1 - dF) : frac);
        if (furled) pitch = 0.05 + 0.03 * k;
        if (collapse > 0) pitch = mix(pitch, 2.85, collapse);
        const dir = V3.norm(V3.add(V3.scale(tip.dir, Math.cos(pitch)), V3.scale(rad, Math.sin(pitch))));
        // leafSheathLength (x leaf size): the leaf's base wraps the stem as an open sleeve
        // running down from it, the outer (older) leaves' sleeves outermost: together a
        // pseudostem of overlapping sheaths (bananas), a crownshaft (palms)
        let sheath = null;
        if (cfg.leafSheathLength > 0) {
          // down the stem from the crown, following its curve and girth (a straight
          // sleeve drifted off a leaning stem, which then showed through at its foot)
          const sl = effLeafSz * cfg.leafSheathLength * mix(0.6, 1, frac), f = mix(1.04, 1.18, frac);
          const col = V3.scale(V3.lerp(hexRgb(cfg.sheathColor), baseLeafCol, 0.35), 0.86 + 0.26 * ((k * 0.618034) % 1));
          sheath = { sl, f, col };
          if (!crownMode) sheathMesh(leaves, trunk.nodes, sl, f, a, col);
        }
        const keepCol = baseLeafCol;
        if (isDead) baseLeafCol = V3.lerp(baseLeafCol, hexRgb(cfg.senescentColor), 0.85);
        const cBase = V3.addS(tip.pos, rad, tip.radius * 0.5), cSz = effLeafSz * mix(0.72, 1.05, frac), cArch = furled ? 0 : cfg.bladeArch * mix(0.65, 1.2, frac) * (isDead ? 0.3 * (1 - collapse) : 1);
        leafFurl = furled ? 1 : 0; leafWilt = collapse;
        if (crownMode) {
          const log = [], real = leafRNG, keepBuf = leaves;
          let cap = null;
          leafRNG = Object.create(PRNG.prototype); leafRNG.next = () => { const v = real.next(); log.push(v); return v; };
          bladeX.coilRows = (1 - 0.08) * crownCoilK;
          // (a frond's layout: each pinna's blade grid, in order, as a fern's: the most it
          // shows, at the build's age; the page draws a crown's fronds by it, VS_FROND)
          const layout = [];
          let pin = null;
          bladeX.onPinna = (k2, sg, sk2, ss) => { pin = [k2, sg, sk2, ss]; };
          bladeX.onBlade = (phase, segs, cols) => { if (!cap) cap = { phase, segs, cols }; if (pin) layout.push([...pin, segs, cols]); };
          if (crownMode === 'sets') leaves = new MeshBuf();
          try {
            if (sheath) sheathMesh(leaves, trunk.nodes, sheath.sl, sheath.f, a, sheath.col);
            emitFoliarOrgan(cBase, dir, side, cSz, tip.wind, 1, cArch); if (crownMode === 'sets') organTris += leaves.idx.length / 3;
          }
          finally { leaves = keepBuf; leafRNG = real; bladeX.onBlade = null; bladeX.onPinna = null; bladeX.coilRows = 0; }
          // (size a + b x: a sucker's from its emergence e, as its own age x - e)
          const sc0 = cSz / mulS, e0 = sk ? sk.e : 0;
          const o = { crown: { az: a, pitch }, len: [sc0 * (0.38 - 0.62 * e0), sc0 * 0.62], arch: cArch, tint: 1, ord: 1, ageF: 1, col: [...baseLeafCol], light: lightAt(cBase),
            draws: log.slice(1), tl: leafLife(log[0]) };
          if (leafFurl) o.furl = leafFurl;
          if (leafWilt) o.wilt = leafWilt;
          if (sheath) o.sheath = { sl: [sheath.sl / mulS * (0.38 - 0.62 * e0), sheath.sl / mulS * 0.62], f: sheath.f, col: sheath.col };
          if (sk) o.life = [sk.e * Y, Infinity];
          const fr = L.leafComplexity === 'pinnate';
          if (fr) o.layout = layout;
          if (!fr) Object.assign(o, { aspect: L.laminaAspect, camber: L.laminaCamber, ruffle: L.marginRuffle, pet: L.petioleRatio, phase: cap ? cap.phase : 0 });
          const key = fr ? 'frond' : 'blade';
          let os = crownSetsBy.get(key);
          if (!os) {
            os = { kind: fr ? 'frond' : 'blade', gpu: false, rows: 0, cols: 0, years: Y, x: age, anchor, light: crownLight(),
              blade: Object.fromEntries((fr ? [...BLADE_KEYS, ...FROND_KEYS] : BLADE_KEYS).map(k => [k, L[k]])),
              derived: { peakPow, vFoldRad, varCol, abaxCol, stipeCol: hexRgb(L.stipeColor) }, coilK: crownCoilK, coilRows: (1 - 0.08) * crownCoilK,
              scene: { s_g, gravDir, upAxis, waterY, floor: LEAF_FLOOR }, organs: [] };
            crownSetsBy.set(key, os); bladeOrgans.push(os);
          }
          os.organs.push(o);
        } else emitFoliarOrgan(cBase, dir, side, cSz, tip.wind, 1, cArch);   // dead: hanging limp, near straight
        leafFurl = 0; leafWilt = 0;
        baseLeafCol = keepCol;
      }
      leafRNG = realRNG;
    }
  } else {
    // Branching axes foliage attachment
    // (l: a leaf gone by the age, by the parent's wood then: pbR)
    const inParent = (br, q, l = null) => {
      if (!br.parentBr) return false;
      const pn = (br.parentIdx < br.parentBr.nodes.length ? br.parentBr.nodes : br.parentBr.nodesAll)[br.parentIdx], rel = V3.sub(q, pn.pos);
      const radial = V3.sub(rel, V3.scale(pn.dir, V3.dot(rel, pn.dir))), pr = l ? pbR(br.parentBr, pn, l) : pn.radius;
      return V3.len(radial) < pr * (isRibbed ? 1 + cfg.ribDepth : 1.02) && Math.abs(V3.dot(rel, pn.dir)) < pr * 3;
    };
    // Needles: a needle is a thin four-sided spike, leafSize long and laminaAspect as
    // wide, leaving the shoot at needleAngleDeg; needlesPerM of them stand in a
    // golden-angle spiral, in fascicles of fascicleSize (pines). There are far too many
    // to output one by one, so a template holds one needleSegmentLength of shoot with
    // all its needles and is instanced along the leafy part of each axis.
    const needleRNG = new PRNG((cfg.seed ^ 0x2545F491) >>> 0);
    const needleTmplOf = new Map();
    // Templates per order and twig-radius class (needles start on the twig's surface)
    // (mul: the needles' size factor, the plant's age's; growth playback: a shoot gone by
    // the age has the needles it formed with, its appear year's, in steps of 0.05)
    const needleTemplate = (c, segLen, rb, mul = leafMulA) => {
      const key = needleTmplOf.get(c) || new Map();
      needleTmplOf.set(c, key);
      const kk = mul === leafMulA ? rb : rb + ':' + mul;
      let id = key.get(kk);
      if (id !== undefined) return id;
      const r0 = 0.0015 * Math.pow(2, rb / 2) / segLen;
      const nLen = c.leafSize * mul / segLen, hw = nLen * Math.max(0.02, c.laminaAspect) * 0.5;
      const sites = Math.max(1, Math.round(c.needlesPerM * segLen / Math.max(1, Math.round(c.fascicleSize))));
      const fas = Math.max(1, Math.round(c.fascicleSize));
      const ang = deg2rad(c.needleAngleDeg);
      // the jitter from the template itself (its radius class), never the plant's seed, so
      // every seed of these settings makes the same shoots (shared templates: always)
      const rng = new PRNG((0x2545F491 ^ Math.imul(rb + 64, 0x9E3779B1)) >>> 0);
      const col0 = V3.scale(baseLeafCol, 0.78), col1 = V3.scale(baseLeafCol, 1.08);
      const needles = [];
      for (let k = 0; k < sites; k++) {
        const z = (k + 0.5) / sites, az = k * 2.39996;
        for (let f = 0; f < fas; f++) {
          const a2 = az + (fas > 1 ? (f / fas) * Math.PI * 2 : 0);
          const rad = [Math.cos(a2), Math.sin(a2), 0];
          // fascicle needles splay a little round the fascicle's own axis
          const tilt = ang + (fas > 1 ? 0.12 * Math.sin(f * 2.1) : 0) + rng.signed() * 0.12;
          const d = V3.norm(V3.add(V3.scale([0, 0, 1], Math.cos(tilt)), V3.scale(rad, Math.sin(tilt))));
          const len = nLen * (1 + rng.signed() * 0.12);
          const b = V3.addS([0, 0, z], rad, r0 * 0.9), tip = V3.addS(b, d, len);
          needles.push({ b, tip, e1: V3.norm(V3.cross(d, rad)), e2: V3.norm(V3.cross(d, V3.norm(V3.cross(d, rad)))) });
        }
      }
      // Coverage LOD (viewer only): level L keeps every 2^L-th needle, 2^L times as
      // wide, so a shoot covers the same area with fewer, visible needles far away.
      const spikes = (every) => {
        const tm = new MeshBuf(), w = hw * every;
        for (let q = 0; q < needles.length; q += every) {
          const { b, tip, e1, e2 } = needles[q];
          const ring = [V3.addS(b, e1, w), V3.addS(b, e2, w * 0.7), V3.addS(b, e1, -w), V3.addS(b, e2, -w * 0.7)];
          for (let r = 0; r < 4; r++) {
            const p0 = ring[r], p1 = ring[(r + 1) % 4];
            const n = V3.norm(V3.cross(V3.sub(p1, p0), V3.sub(tip, p0)));
            const v0 = tm.vert(p0, n, 0, 0, col0, [0, 0, 0], 0, 1);
            tm.vert(p1, n, 1, 0, col0, [0, 0, 0], 0, 1);
            tm.vert(tip, n, 0.5, 1, col1, [0, 0.15, 0], 0, 1);
            tm.tri(v0, v0 + 1, v0 + 2);
          }
        }
        return tm;
      };
      const lods = NEEDLE_LOD_STEPS.map(spikes);
      id = leafSets.length;
      leafSets.push({ tmpl: lods[0], lods, needleW: 2 * hw * segLen, inst: [], timeline: [], n: 0, perInst: sites * fas });
      key.set(kk, id);
      return id;
    };
    const emitNeedles = (br, c, N = br.nodes, shed = false) => {
      const seg = Math.max(0.005, c.needleSegmentLength);
      const cum = [0];
      for (let i = 1; i < N.length; i++) cum.push(cum[i - 1] + V3.len(V3.sub(N[i].pos, N[i - 1].pos)));
      // at fixed arc lengths from the base, so a needle stays put as the axis grows on
      const total = cum[cum.length - 1], s0 = br.L * c.foliageStart, step = seg;
      const n = Math.max(0, Math.floor((total - s0) / seg) + 1);
      let j = 1;
      for (let m = 0; m < n; m++) {
        const sAt = s0 + m * step;
        while (j < N.length - 1 && cum[j] < sAt) j++;
        const nd = N[j], q = 0.35 + 0.65 * (hash32(br.seed, m, 0x6a756e) / 4294967296), coarse = br.internode >= twigSp * 1.5;
        let now = !shed && leafState(br, nd, A) >= 2;
        if (!shed && !now) {
          // juvenile needles (as emitJuvenile's leaves): a young coarse axis carries them
          // where its shoots have yet to form, thinning before they do
          const ct = nd.crownT;
          now = coarse && A < br.bareFrom && nd.t <= A && ct > A && ct !== Infinity && A < nd.t + Math.min(ct - nd.t, juvYrs) * q;
        }
        let life = null;
        if (PB_ON) {
          const tip = tipI(br, N[j - 1], nd, clamp((sAt - cum[j - 1]) / Math.max(1e-9, cum[j] - cum[j - 1]), 0, 1));
          const young = bareCut(br, coarse ? joinI(tip, beforeKids(br, j, tip)) : tip);
          life = pbLife(joinI(joinI(young, leafI(br, nd, false)), coarse ? juvI(br, j, nd, q) : NONE), now);
          if (!life) continue;
        } else if (!now) continue;
        needleRNG.s = hash32(br.seed, m, 0x6e6564) || 1;
        tagInst('N' + br.seed + ':' + m);
        const a = N[j - 1], b = N[j], t = clamp((sAt - cum[j - 1]) / Math.max(1e-9, cum[j] - cum[j - 1]), 0, 1);
        const pos = V3.lerp(a.pos, b.pos, t), d = V3.norm(V3.lerp(a.dir, b.dir, t));
        if (c.dieback > 0.02 && br.order >= effMaxOrd - 1 && sAt / br.L > (1 - c.dieback * 0.85)) continue;
        instLife = leafLife(needleRNG.next()) || ALWAYS;
        instSpan = life; pbNow = now;
        const r = now ? mix(a.radius, b.radius, t) : mix(pbR(br, a, life), pbR(br, b, life), t);
        pushNeedles(c, seg, pos, d, a.normal, r, a.wind, br.order + 0.5);
        instSpan = null; pbNow = true;
      }
    };
    // one segment's needles round a stem of radius r at pos, heading d (needleRNG seeded)
    const pushNeedles = (c, seg, pos, d, refN, r, w, ord) => {
      const rb = clamp(Math.round(2 * Math.log2(Math.max(r, 0.0015) / 0.0015)), 0, 16);
      const mul = pbNow || !instSpan ? leafMulA : Math.round(mix(0.38, 1, clamp(instSpan[0] / Y, 0.08, 1)) * 20) / 20;
      const set = leafSets[needleTemplate(c, seg, rb, mul)];
      // the segment's own spiral phase, so neighbours don't line up
      const x = V3.norm(V3.rotAxis(V3.perp(refN, d), d, needleRNG.range(0, 6.28)));
      const y = V3.cross(d, x);
      const ao = clamp(lightInst(pos), 0.22, 1.0);
      set.inst.push(pos[0], pos[1], pos[2], x[0] * seg, x[1] * seg, x[2] * seg, y[0] * seg, y[1] * seg, y[2] * seg,
        d[0] * seg, d[1] * seg, d[2] * seg, 0, 0, 0, L.normalBias * 0.5, 1 + needleRNG.signed() * 0.08, ord, ao, w[0], w[1], w[2]);
      set.timeline.push(...instLife);
      (set.life || (set.life = [])).push(...(instSpan || [0, Infinity]));
      pushCar(set);
      pushTag(set);
      set.n++;
      if (pbNow) leafCount += set.perInst;
    };
    // A leaf on an axis: an instance where its template fits, else a mesh
    const placeLeaf = (c, baseP, outD, side, lSz, wind, ord) => {
      // (one gone by the age: by its size then, the plant's leaf size at the middle of its life)
      const lC = pbNow || !instSpan ? lSz : lSz * mix(0.38, 1, clamp((instSpan[0] + instSpan[1]) / 2 / Y, 0.08, 1)) / leafMulA;
      const clear = heightOf(baseP) > lC * 1.1 + LEAF_FLOOR && !(waterY > 0.02 && baseP[1] < waterY + lC * 1.1);
      if (canInstanceLeaf(c) && clear) {
        // the same draws as the mesh path: the drop test, then the ruffle phase
        instLife = leafLife(leafRNG.next()) || ALWAYS;
        const ph = leafRNG.range(0, Math.PI * 2);
        // (a leaf gone by the age: curled as it formed, when that differs)
        let coil = null;
        if (!pbNow && instSpan) {
          const k = Math.round((1 - clamp(instSpan[0] / Y, 0.08, 1)) * (c.leafComplexity === 'pinnate' ? 2.4 : 0.4) * 10) / 10;
          if (Math.abs(k - vernCoil) > 0.05) coil = k;
        }
        const ids = leafTemplates(c, coil), v = Math.min(ids.length - 1, Math.floor((ph / (Math.PI * 2)) * ids.length));
        addLeafInstance(leafSets[ids[v]], baseP, outD, side, lSz, wind, ord);
        if (pbNow) leafCount++;
      } else if (axisOrgans && c.leafComplexity === 'simple') {
        axisLeafOrgan(c, baseP, outD, side, lSz, wind, ord);
      } else if (pbNow) {   // (a mesh leaf only at the age: docs/playback-notes.md)
        emitFoliarOrgan(baseP, outD, side, lSz, wind, ord);
      }
    };
    // A meshed leaf on an axis as a parametric organ (docs/parametric-organs.md): those
    // shown at the age and those gone by then, each with its years (its appearing and
    // falling, as an instance's), its size as a + b x (leaves scale with the plant), its
    // frame on its node, its light as an instance's and its draws (a gone leaf's from a
    // fork of the stream: the plant's own draws are as before)
    const axisSetsBy = new Map();
    let axisNd = null;   // (the node a leaf being placed sits on, where known)
    // a node's radius at x (as the build at x sets it: woodR, capped at the junction)
    const nodeRAt = (br, nd, x) => {
      let r = woodR(br, nd, x * Y);
      if (br.order !== 0 && br.parentBr) {
        const pn = (br.parentBr.nodesAll || br.parentBr.nodes)[br.parentIdx];
        r = Math.min(r, woodR(br.parentBr, pn, x * Y) * OC(SO(br)).junctionCap);
      }
      return r;
    };
    // the plant's light field over its growth, for its axis leaves: at 17 times from 0.08
    // to the age, linearly between (foliageAt: the field a build at that age makes, as
    // far as it gives it); not for a field finer than 32^3 (it would weigh megabytes)
    let axisLightK;
    const axisLight = () => {
      if (axisLightK !== undefined) return axisLightK;
      if (!foliageAt || foliage.res > 32 || age <= 0.08 + 1e-9) return (axisLightK = null);
      const ts = [];
      for (let k = 0; k <= 16; k++) ts.push(0.08 + (age - 0.08) * k / 16);
      const lad = ts.map((t, k) => (k === 16 ? foliage : foliageAt(t * Y)).lad.slice());
      const iv = [];
      for (let i = 0; i < 16; i++) iv.push({ t0: ts[i], t1: ts[i + 1], a: lad[i], b: lad[i + 1] });
      return (axisLightK = { ext: foliage.ext, res: foliage.res, k: kExt, dir: lightDir, sky: skyDirs, skyF, end: age, last: lad[16], iv });
    };
    const axisLeafOrgan = (c, baseP, outD, side, lSz, wind, ord) => {
      const life = instSpan || [0, Infinity], now = pbNow;
      const log = [], real = leafRNG, src = now ? real : Object.assign(new PRNG(1), { s: real.s });
      let cap = null;
      leafRNG = Object.create(PRNG.prototype); leafRNG.next = () => { const v = src.next(); log.push(v); return v; };
      bladeX.onBlade = (phase, segs, cols) => { if (!cap) cap = { phase, segs, cols }; };
      bladeX.coilRows = (1 - 0.08) * 0.4;
      const keepBuf = leaves;
      if (!(now && cfg.organsAsMesh)) leaves = new MeshBuf();
      const keepCount = leafCount;
      try { emitFoliarOrgan(baseP, outD, side, lSz, wind, ord); if (now && !cfg.organsAsMesh) organTris += leaves.idx.length / 3; }
      finally { leaves = keepBuf; leafRNG = real; bladeX.onBlade = null; bladeX.coilRows = 0; }
      if (!now) leafCount = keepCount;
      if (!cap) return;
      const s1 = lSz / leafMulA;
      const o = {
        key: instTag + '@' + (placeSeq++), base: [baseP, [0, 0, 0]], len: [s1 * 0.38, s1 * 0.62], dir: outD, side, aspect: L.laminaAspect, arch: L.bladeArch,
        camber: L.laminaCamber, ruffle: L.marginRuffle, pet: L.petioleRatio, wind, ord, tint: 1, col: [...baseLeafCol],
        light: now ? lightAt(baseP) : lightInst(baseP), phase: cap.phase, tl: leafLife(log[0]), life: [life[0], life[1]]
      };
      // its base on its node's surface: the node's centre plus a vector times the node's
      // radius, which grows with age (keyed at the light field's times)
      const lt = axisLight();
      if (axisNd && lt && axisNd.nd.radius > 1e-6) {
        const { br, nd } = axisNd, rv = V3.scale(V3.sub(baseP, nd.pos), 1 / nd.radius);
        o.base = [[...nd.pos], [0, 0, 0]]; o.rv = rv;
        o.rk = [...lt.iv.map(q => nodeRAt(br, nd, q.t0)), nodeRAt(br, nd, lt.end)];
      }
      const gpu = bladeIsFlat(L) && !(waterY > 0.02);
      if (!gpu) o.draws = log.slice(1);
      let ids = axisSetsBy.get(L);
      if (!ids) axisSetsBy.set(L, ids = new Map());
      const k2 = gpu ? cap.segs + ':' + cap.cols : 'cpu';
      let os = ids.get(k2);
      if (!os) {
        os = { kind: 'blade', gpu, axis: true, rows: gpu ? cap.segs : 0, cols: gpu ? cap.cols : 0, years: Y, x: age, light: axisLight(), blade: Object.fromEntries(BLADE_KEYS.map(k => [k, L[k]])),
          derived: { peakPow, vFoldRad, varCol, abaxCol }, coilK: 0.4, coilRows: (1 - 0.08) * 0.4,
          scene: { s_g, gravDir, upAxis, waterY, floor: LEAF_FLOOR }, organs: [] };
        ids.set(k2, os); bladeOrgans.push(os);
      }
      os.organs.push(o);
      if (carNow) organCar.set(o, carNow);
    };
    // Short shoots (spurs): a bud that neither breaks into a long shoot nor stays
    // dormant grows a few compressed internodes, a short woody peg, carrying a cluster
    // of shortShootLeaves along it; it takes the place of the leaf that subtended
    // the bud. Most leaves of many trees are on spurs (apple, oak, larch, ginkgo).
    // Spurs draw from their own stream, so turning them on leaves the rest unchanged.
    const spurRNG = new PRNG((cfg.seed ^ 0x3C6EF372) >>> 0);
    const emitShortShoot = (br, c, nd, budAz, leafSz) => {
      const rad = V3.rotAxis(nd.normal, nd.dir, budAz);
      const A = deg2rad(c.shortShootAngleDeg) + spurRNG.signed() * 0.15;
      const sd = V3.norm(V3.add(V3.scale(rad, Math.sin(A)), V3.scale(nd.dir, Math.cos(A))));
      const len = leafSz * c.shortShootLengthFrac * spurRNG.range(0.7, 1.3);
      const p0 = V3.addS(nd.pos, rad, nd.radius * 0.85), p1 = V3.addS(p0, sd, len);
      const r = Math.max(0.0012, Math.min(nd.radius * 0.45, len * 0.12));
      emitPolyTube([p0, V3.lerp(p0, p1, 0.5), p1], r, r * 0.8, barkCol, nd.wind, br.order + 1, nd.ao, pbNow ? wood : new MeshBuf(), false);   // (its peg: at the age only)
      const n = Math.max(1, Math.round(c.shortShootLeaves));
      const B = deg2rad(c.shortShootLeafAngleDeg);
      const ref = initNormal(sd), az0 = spurRNG.range(0, 6.28);
      const keepRNG = leafRNG;
      leafRNG = spurRNG;
      for (let m = 0; m < n; m++) {
        const pr = V3.rotAxis(ref, sd, az0 + m * 2.39996 + spurRNG.signed() * 0.25);
        // leaves spread along the spur, oldest at its base: the lower ones splay wide,
        // the younger ones near the tip stand closer to the spur (no flat ring)
        const t = n > 1 ? m / (n - 1) : 1;
        const baseP = V3.addS(V3.addS(p0, sd, len * (0.2 + 0.8 * t)), pr, r);
        const Bm = clamp(B * mix(1.35, 0.55, t), 0.1, 2.6);
        const outD = V3.norm(V3.add(V3.scale(sd, Math.cos(Bm)), V3.scale(pr, Math.sin(Bm))));
        const side = V3.norm(V3.cross(sd, pr));
        placeLeaf(c, baseP, outD, side, leafSz * spurRNG.range(0.78, 1.18), nd.wind, br.order + 0.5);
      }
      leafRNG = keepRNG;
    };
    // nodeSheathLength (fraction of the internode): a papery sheath at each node of the
    // axis, up to nodeSheathExtent of its length (culm sheaths of bamboos and grasses)
    const sheathRGB = hexRgb(cfg.sheathColor);
    for (const br of branches) {
      recFoliage(br);
      setCar(br);
      if (skipCluster(br)) continue;
      const c = OC(SO(br));
      if (!(c.nodeSheathLength > 0)) continue;
      const N = br.nodes;
      let last = -1;
      for (let i = 0; i < N.length; i++) {
        if (!N[i].isNode) continue;
        let nx = i + 1;
        while (nx < N.length && !N[nx].isNode) nx++;
        if (nx >= N.length || N[i].u > c.nodeSheathExtent) continue;
        const nd = N[i], gap = V3.len(V3.sub(N[nx].pos, nd.pos));
        emitSleeve(nd.pos, nd.dir, nd.normal, nd.radius * 1.06, nd.radius * 1.22, gap * c.nodeSheathLength,
          0, Math.PI * 2, sheathRGB, nd.wind, br.order + 0.3, nd.ao);
      }
    }
    // Tendrils: at a node, opposite its leaf, a thin coiling organ (grape, cucurbits,
    // pea). It reaches out (most of tendrilLength x leaf size) and coils tendrilCoils
    // turns; a support within reach (supportMode) is grasped: the reach ends on it and
    // the coil wraps tight there. Its own stream, so tendrilProb 0 changes nothing.
    const tendrilRNG = new PRNG((cfg.seed ^ 0x7E4D2C11) >>> 0);
    // A tendril at a node (with its leaf's years): drawn at the age, and as a parametric
    // organ its length a + b x (leaves scale with the plant), its radius keyed as an axis
    // leaf's, its light from the plant's field over its growth (docs/parametric-organs.md)
    let tendrilSet = null;
    const emitTendril = (br, c, nd, az, leafSz, life, now, key) => {
      const rad = V3.rotAxis(nd.normal, nd.dir, az);
      const p0 = V3.addS(nd.pos, rad, nd.radius * 0.9);
      const lr = c.tendrilLength * tendrilRNG.range(0.8, 1.2), L0 = leafSz * lr;
      const col = V3.scale(baseLeafCol, 0.85), sc = { S: SUP, s_g, gravDir, upAxis }, ord = br.order + 0.5;
      const mesh = (buf) => tendrilMesh(buf, sc, p0, rad, nd.dir, L0, c.tendrilCoils, nd.radius, col, nd.wind, ord, nd.ao);
      if (!axisOrgans) { if (now) mesh(leaves); return; }
      if (now && cfg.organsAsMesh) mesh(leaves);
      else if (now) { const t = new MeshBuf(); mesh(t); organTris += t.idx.length / 3; }
      const lt = axisLight();
      const o = { key, pos: [...nd.pos], rad, dir: [...nd.dir], len: [c.leafSize * lr * 0.38, c.leafSize * lr * 0.62],
        coils: c.tendrilCoils, r: nd.radius, col, wind: [...nd.wind], ord, ao: nd.ao, life: life ? [life[0], life[1]] : [0, Infinity] };
      if (lt && nd.radius > 1e-6) o.rk = [...lt.iv.map(q => nodeRAt(br, nd, q.t0)), nodeRAt(br, nd, lt.end)];
      if (!tendrilSet) { tendrilSet = { kind: 'tendril', axis: true, gpu: false, years: Y, x: age, light: lt, scene: sc, organs: [] }; bladeOrgans.push(tendrilSet); }
      tendrilSet.organs.push(o);
      if (carNow) organCar.set(o, carNow);
    };
    // Juvenile foliage (see juvYrs): along each young segment of an axis whose own nodes
    // are coarser than twigs, stand-in twigs (as long and thick as the mature plant's end
    // twigs) carrying a bud's worth of leaves (or needles) at each twig internode; where
    // end twigs are short, leaves on the axis itself, one site per twig internode. Each
    // falls at its own time between the segment forming and its crown time, so they thin
    // gradually. Drawn only: they cast no shade and bear nothing.
    twigSp = Math.max(0.01, twigSp);
    let juvTwig = null;   // { L, r } of the mature end twigs (m)
    {
      let n = 0, sl = 0, sr = 0;
      for (const b of matureList) {
        if (b.order < 1 || b.isAerial || b.childrenM.length || b.nodesM.length < 2) continue;
        const N = b.nodesM;
        for (let i = 1; i < N.length; i++) sl += V3.len(V3.sub(N[i].pos, N[i - 1].pos));
        sr += N[0].radius; n++;
      }
      if (n && sl / n >= twigSp * 2) juvTwig = { L: sl / n, r: sr / n };
    }
    // the trunk's mean growth rate (m/yr): how far a stand-in spray has grown
    const juvRate = branches.length ? branches[0].L / Y : 0;
    // one stand-in shoot: an arched stalk from p0 along d, leaves (or needles) along it
    // (spanAt(u), growth playback: the years of what stands at fraction u of the shoot,
    // from the spray's having grown out to it; null: never)
    const standIn = (c, br, p0, d, refN, len, r, wind, seed, a0, m, leafSz, h, isNeedle, col, spanAt = null) => {
      const tip = V3.addS(p0, d, len);
      if (heightOf(tip) < LEAF_FLOOR + r * 2) return;
      const arch = len * 0.08, gold = 2.39996;
      emitStalk(p0, tip, r, r * 0.5, col, wind, br.order + 1, clamp(lightAt(p0), 0.22, 1.0), 0.08, null, 4, pbNow ? wood : new MeshBuf());   // (gone by the age: its leaves only)
      const at = (t) => V3.add(V3.lerp(p0, tip, t), [0, 2 * t * (1 - t) * arch, 0]);
      if (isNeedle) {
        const sg = Math.max(0.005, c.needleSegmentLength), ns = Math.floor(len / sg);
        for (let q = 0; q < ns; q++) {
          needleRNG.s = hash32(br.seed, seed + q, 0x6a746e) || 1;
          instLife = leafLife(needleRNG.next()) || ALWAYS;
          const t0 = (q + 0.5) / ns;
          if (spanAt) { instSpan = spanAt(t0); if (!instSpan) continue; }
          const d2 = V3.norm(V3.sub(at(Math.min(1, t0 + 0.05)), at(Math.max(0, t0 - 0.05))));
          pushNeedles(c, sg, at(t0), d2, refN, r * 0.7, wind, br.order + 1.5);
        }
        return;
      }
      const nn = Math.max(1, Math.round(len / twigSp));
      for (let q = 0; q < nn; q++) {
        const pq = at((q + 0.6) / nn);
        if (spanAt) { instSpan = spanAt((q + 0.6) / nn); if (!instSpan) continue; }
        for (let j = 0; j < m; j++) {
          const r2 = V3.rotAxis(refN, d, a0 + q * gold + (j * 2 * Math.PI) / m);
          const o2 = V3.norm(V3.add(V3.scale(r2, 0.78), V3.scale(d, 0.55)));
          placeLeaf(c, V3.addS(pq, r2, r * 0.5), o2, V3.norm(V3.cross(d, r2)), leafSz * (0.78 + 0.4 * ((h * 7919 + q * 0.29 + j * 0.37) % 1)), wind, br.order + 1.5);
        }
      }
    };
    const emitJuvenile = (br, c, startI, N = br.nodes, shed = false) => {
      if (!(br.internode >= twigSp * 1.5) || (!PB_ON && A >= br.bareFrom)) return;
      const bareNow = shed || A >= br.bareFrom;
      const leafSz = c.leafSize * leafMulA, gold = 2.39996, isNeedle = c.leafComplexity === 'needle';
      if (isNeedle && !juvTwig) return;   // needles stand in on the axis itself (emitNeedles)
      const jt = juvTwig, twigCol = V3.lerp(barkCol, greenStemCol, OC(SO(br) + 1).stemChlorophyll);
      // a site carries a bud's worth of leaves, as elsewhere on the plant (spurs' clusters included)
      const ss = clamp(c.shortShootFraction, 0, 1);
      const perBud = Math.max(1, c.leafCluster * (1 - ss) + ss * Math.max(1, Math.round(c.shortShootLeaves)));
      // sites every sp along the axis (by arc length: a twig can be longer than a segment)
      const sp = jt ? jt.L * 0.8 : twigSp;
      let s0 = 0;
      for (let i = Math.max(1, startI); i < N.length; i++, s0 = sEnd) {
        var sEnd = s0 + V3.len(V3.sub(N[i].pos, N[i - 1].pos));
        const nd = N[i], pv = N[i - 1];
        if (!(nd.t <= A)) break;
        const ct = nd.crownT, span = Math.min(ct - nd.t, juvYrs);
        // (at the age: the segment's stand-ins not all fallen)
        const segNow = !bareNow && ct > A && ct !== Infinity && A - nd.t < span;
        if (!segNow && !PB_ON) continue;
        const seg = V3.sub(nd.pos, pv.pos), sL = sEnd - s0;
        const k0 = Math.ceil(s0 / sp - 0.5), k1 = Math.ceil(sEnd / sp - 0.5);   // sites (k + 0.5) sp in [s0, sEnd)
        for (let k = k0; k < k1; k++) {
          const h = hash32(br.seed, i * 4096 + k, 0x6a7576) / 4294967296;
          const now = segNow && A < nd.t + span * (0.35 + 0.65 * h);   // (else fallen)
          let life = null;
          if (PB_ON) {
            const segL = V3.len(V3.sub(nd.pos, pv.pos));
            const tip = bareCut(br, beforeKids(br, i, tipI(br, pv, nd, clamp(((k + 0.5) * sp - s0) / Math.max(1e-9, segL), 0, 1))));
            life = pbLife(joinI(tip, juvI(br, i, nd, 0.35 + 0.65 * h)), now);
            if (!life) continue;
          }
          else if (!now) continue;
          // (one gone by the age: as it was at the middle of its life)
          const xL = now ? A : (life[0] + life[1]) / 2;
          instSpan = life; pbNow = now;
          tagInst('J' + br.seed + ':' + i + ':' + k);
          // (each site its own leaf stream: the same draws at every age)
          leafRNG.s = hash32(br.seed, i * 4096 + k, 0x6a6c66) || 1;
          const f = clamp(((k + 0.5) * sp - s0) / Math.max(1e-9, sL), 0, 1), p = V3.lerp(pv.pos, nd.pos, f), dir = V3.norm(seg);
          const a = (i * 7 + k) * gold, rad = V3.rotAxis(nd.normal, dir, a);
          const baseP = V3.addS(p, rad, (now ? mix(pv.radius, nd.radius, f) : mix(pbR(br, pv, life), pbR(br, nd, life), f)) * 0.92);
          const outD = V3.norm(V3.add(V3.scale(rad, 0.78), V3.scale(dir, 0.55)));
          const m = Math.floor(perBud) + (((h * 104729) % 1) < perBud % 1 ? 1 : 0);
          if (jt) {
            // a spray standing in for the side branch that will grow here: a main shoot
            // grown at the trunk's mean rate since this segment formed (at most half the
            // branch it stands for), with end twigs along it, all carrying the foliage
            const cap = Math.max(jt.L, 0.5 * OC(SO(br) + 1).lengthRatio * br.L);
            // (growth playback: the spray at its last, longest, each part from when the
            // spray had grown out to it; the one shown at the age is as it is then)
            const fK = 0.75 + 0.4 * ((h * 7919) % 1), xEnd = now ? A : life[1];
            const mainAt = (x) => clamp(jt.L + juvRate * (x - (now && x === A ? nd.t : dateAt(nd, x))) * 0.5, jt.L, cap) * fK;
            const mainL = PB_ON ? mainAt(xEnd) : clamp(jt.L + juvRate * (xL - (now ? nd.t : dateAt(nd, xL))) * 0.5, jt.L, cap) * fK;
            const reach = (dist) => {   // the first age the main shoot is dist long
              let lo = life ? life[0] : 0, hi = xEnd;
              if (mainAt(lo) >= dist) return lo;
              if (mainAt(hi) < dist - 1e-9) return null;
              for (let it = 0; it < 24; it++) { const mid = (lo + hi) / 2; if (mainAt(mid) >= dist) hi = mid; else lo = mid; }
              return hi;
            };
            const spanFrom = (dist) => { if (!PB_ON || !life) return null; const a0 = reach(dist); return a0 === null ? null : (a0 < life[1] ? [Math.max(life[0], a0), life[1]] : null); };
            const keepSpan = instSpan;
            const nSide = Math.floor(mainL / (jt.L * 0.8)) - 1;
            const rMain = Math.min(jt.r * Math.sqrt(1 + Math.max(0, nSide)), (now ? nd.radius : pbR(br, nd, life)) * 0.5);
            const refN = V3.norm(V3.perp(nd.normal, outD));
            // a spray is young long shoots: a bud's own leaves at each node (spurs, with
            // their clusters, come on older wood)
            const mL = Math.max(1, Math.round(c.leafCluster));
            standIn(c, br, baseP, outD, refN, mainL, rMain, nd.wind, (i * 4096 + k) * 64, a, mL, leafSz, h, isNeedle, twigCol, PB_ON ? (u) => spanFrom(u * mainL) : null);
            for (let q = 0; q < nSide; q++) {
              const t0 = (q + 1) / (nSide + 1), pq = V3.addS(baseP, outD, mainL * t0);
              const sa = a + (q + 1) * gold * 1.3, r2 = V3.rotAxis(refN, outD, sa);
              const sd = V3.norm(V3.add(V3.scale(r2, 0.75), V3.scale(outD, 0.65)));
              // (a side shoot from when the main one had grown a side shoot's length past it)
              const sideSpan = PB_ON ? spanFrom(Math.min(mainL, mainL * t0 + jt.L * 0.8)) : null;
              if (PB_ON && !sideSpan) continue;
              standIn(c, br, pq, sd, V3.norm(V3.perp(refN, sd)), jt.L * (0.7 + 0.4 * ((h * 104729 + q * 0.31) % 1)), jt.r, nd.wind, (i * 4096 + k) * 64 + 8 * (q + 1), sa, mL, leafSz * 0.95, h, isNeedle, twigCol, sideSpan ? () => sideSpan : null);
            }
            instSpan = keepSpan;
            continue;
          }
          for (let j = 0; j < m; j++) {
            const r2 = j ? V3.rotAxis(nd.normal, dir, a + (j * 2 * Math.PI) / m) : rad;
            const o2 = j ? V3.norm(V3.add(V3.scale(r2, 0.78), V3.scale(dir, 0.55))) : outD;
            const side = V3.norm(V3.cross(dir, r2));
            placeLeaf(c, j ? V3.addS(baseP, o2, leafSz * 0.08) : baseP, o2, side, leafSz * (0.78 + 0.4 * ((h * 7919 + j * 0.37) % 1)), nd.wind, br.order + 0.5);
          }
        }
      }
      instSpan = null; pbNow = true;
    };
    recFoliage(null);
    // the axes at the age, then (playback) those shed before it, with all their nodes
    const liveAxes = new Set(branches);
    const shedAxes = PB_ON && tubeAxes ? tubeAxes.filter(br => !liveAxes.has(br) && br.deathX !== undefined) : [];
    for (const br of [...branches, ...shedAxes]) {
      const shed = !liveAxes.has(br), N = shed ? br.nodesAll : br.nodes;
      if (!shed) recFoliage(br);
      setCar(shed ? null : br);
      if (skipCluster(br)) continue;
      const c = OC(SO(br));
      if (!c.leafyWhenYoung) continue;
      useLeafCfg(c);
      if (c.leafComplexity === 'needle') { emitNeedles(br, c, N, shed); emitJuvenile(br, c, 0, N, shed); continue; }
      if (c.leafComplexity !== 'spine_cluster' && !isRibbed) emitJuvenile(br, c, Math.floor(br.nMature * c.foliageStart), N, shed);
      const divR = deg2rad(c.divAngle);
      const leafSz = c.leafSize * leafMulA;
      const apicalMul = (b, nd, cc) => cc.leafSizeApical === 1 || cc.leafSizeApical == null ? 1
        : mix(1, Math.max(0.05, cc.leafSizeApical), clamp(nd.u / Math.max(1e-6, N[N.length - 1].u), 0, 1));
      const startI = Math.max(1, Math.floor(br.nMature * c.foliageStart));
      const childAt = new Set(br.children.map(ch => ch.nodeIdx));
      for (let i = startI; i < N.length; i++) {
        const nd = N[i];
        if (!nd.isNode) continue;
        const ls = shed ? 0 : leafState(br, nd, A);
        // Playback: its leaves' years, and its spurs' (gone by the age: on the wood they
        // had then), in pieces: a node grows spurs only while no long shoot stands there,
        // so its foliage before, while and after its side shoots stand is drawn apart
        const IL = PB_ON ? leafI(br, nd, false) : null, IS = PB_ON ? leafI(br, nd, true) : null;
        let kidI = NONE;
        if (PB_ON && br.kidsAt) for (const kb of br.kidsAt.get(i) || []) kidI = joinI(kidI, axisI(kb));
        const pieces = !(kidI[0] < kidI[1]) ? [[-Infinity, Infinity, false]] : [[-Infinity, kidI[0], false], [kidI[0], kidI[1], true], [kidI[1], Infinity, false]];
        const rNow = nd.radius;
        for (const [p0, p1, kid0] of pieces) {
        const here = !shed && A >= p0 && A < p1;   // (the plant at the age: as ever)
        if (!PB_ON && !here) continue;
        const kid = here ? childAt.has(i) : kid0, nowL = here && ls === 2, nowS = here && ls >= 1;
        const lifeL = PB_ON ? pbLife(cutI(IL, [p0, p1]), nowL) : null, lifeS = PB_ON ? pbLife(cutI(IS, [p0, p1]), nowS) : null;
        const showL = PB_ON ? !!lifeL : nowL, showS = PB_ON ? !!lifeS : nowS;
        if (!showL && !showS) continue;
        tagInst('L' + br.seed + ':' + i);
        // each node draws from its own streams: it keeps its leaves as the plant ages
        leafRNG.s = hash32(br.seed, i, 0x6c6561) || 1;
        spurRNG.s = hash32(br.seed, i, 0x737072) || 1;
        tendrilRNG.s = hash32(br.seed, i, 0x74656e) || 1;
        // Crown dieback strips distal outer foliage
        if (c.dieback > 0.02 && br.order >= effMaxOrd - 1 && nd.u > (1 - c.dieback * 0.85)) continue;
        // Leaves sit where the node's buds are (a leaf subtends each bud), so they follow
        // the phyllotaxis; leafCluster > 1 adds a short-shoot cluster round each.
        const cl = c.leafCluster, nb = nd.buds.length;
        // Which buds grow short shoots (not at a node where a long shoot broke)
        const spur = new Array(nb).fill(false);
        if (c.shortShootFraction > 0 && !kid) {
          for (let b = 0; b < nb; b++) spur[b] = spurRNG.next() < c.shortShootFraction;
        }
        instSpan = lifeL; pbNow = nowL;
        if (!pbNow && lifeL) nd.radius = pbR(br, nd, lifeL);
        for (let k = 0; k < nb * cl; k++) {
          const b = Math.floor(k / cl), m = k % cl;
          if (spur[b] || !showL) continue;   // old wood: only its spurs still leaf
          const spread = nb === 1 ? divR : (Math.PI * 2) / (nb * cl);
          let a = nd.buds[b] + m * spread + leafRNG.signed() * 0.2;
          if (isRibbed) {
            const ribIdx = Math.round((a / (Math.PI * 2)) * cfg.ribCount);
            a = (ribIdx / cfg.ribCount) * Math.PI * 2;
          }
          let rad = V3.rotAxis(nd.normal, nd.dir, a);
          const off = nd.radius * (isRibbed ? 1 + cfg.ribDepth * 0.95 : 0.92);
          let baseP = V3.addS(nd.pos, rad, off);
          if (isCladode && !br.isAerial) {
            // on the ellipse of a flat segment, facing out along its surface normal
            const k = nd.radius * cladodeK(nd.u / Math.max(1e-6, N[N.length - 1].u)), bV = V3.cross(nd.dir, nd.normal), ca = Math.cos(a), sa = Math.sin(a);
            const [px, py] = padAxes(k);
            baseP = V3.add(nd.pos, V3.add(V3.scale(nd.normal, ca * px), V3.scale(bV, sa * py)));
            rad = V3.norm(V3.add(V3.scale(nd.normal, ca / px), V3.scale(bV, sa / py)));
          }
          let outD = isRibbed || isCladode ? rad : V3.norm(V3.add(V3.scale(rad, 0.78), V3.scale(nd.dir, 0.55)));
          if (effProst > 0.2) {
            outD = V3.norm(V3.lerp(outD, V3.norm([rad[0] * 0.45, 1, rad[2] * 0.45]), effProst * 0.85));
          }
          // leafDroopDeg: leaves hang from their stalks, turned toward the ground by up to
          // this angle under 1 g (none at 0 g)
          if (c.leafDroopDeg > 0 && s_g > 0 && !isRibbed) {
            const ax = V3.cross(outD, [0, -1, 0]), sn = V3.len(ax);
            if (sn > 1e-4) outD = V3.norm(V3.rotAxis(outD, V3.scale(ax, 1 / sn), Math.min(deg2rad(c.leafDroopDeg) * Math.min(1, s_g), Math.acos(clamp(-outD[1], -1, 1)))));
          }
          // leafAngleJitterDeg: each stalk turned up or down at random by up to this
          if (c.leafAngleJitterDeg > 0) {
            const ax = V3.cross(outD, [0, 1, 0]), sn = V3.len(ax);
            if (sn > 1e-4) outD = V3.norm(V3.rotAxis(outD, V3.scale(ax, 1 / sn), deg2rad(c.leafAngleJitterDeg) * leafRNG.signed()));
          }
          let side = V3.norm(V3.cross(effProst > 0.2 ? [0, 1, 0] : nd.dir, rad));
          const lSz0 = leafSz;
          if (nd.supN && nd.supR < lSz0) {
            const into = V3.dot(outD, nd.supN);
            if (into < 0.3) { outD = V3.norm(V3.addS(outD, nd.supN, 0.3 - into)); side = V3.norm(V3.perp(side, outD)); }
          }
          // on a stem resting on a support, the leaf stands out on its stalk with its blade
          // facing away from the surface (a bud on the support side grows round the stem)
          // (on a support narrow beside the leaf, a pole or wire, the leaf just stands out
          // away from it: it can't lie along it)
          if (nd.supN && !isRibbed && !isCladode && !(nd.supR < lSz0)) {
            const sn = nd.supN, tg = V3.perp(rad, sn), tl = V3.len(tg);
            let along = V3.norm(V3.add(tl > 1e-3 ? V3.scale(tg, 0.8 / tl) : V3.scale(nd.dir, 0.8), V3.scale(nd.dir, 0.4)));
            // leafDroopDeg turns it down along the surface
            const dn = V3.perp([0, -1, 0], sn), dl = V3.len(dn);
            if (c.leafDroopDeg > 0 && s_g > 0 && dl > 1e-3) along = V3.norm(V3.lerp(along, V3.scale(dn, 1 / dl), clamp(c.leafDroopDeg / 180 * Math.min(1, s_g), 0, 1)));
            outD = V3.norm(V3.addS(along, sn, 0.3));
            side = V3.norm(V3.cross(sn, outD));
            baseP = V3.addS(nd.pos, sn, nd.radius * 0.92);
          }
          // leafSizeApical: leaves shrink (or grow) along the axis to this factor at its
          // tip (sunflower: big leaves low, small ones under the head)
          const lSz = leafSz * leafRNG.range(0.78, 1.18) * apicalMul(br, nd, c);
          if (inParent(br, baseP, pbNow ? null : lifeL)) continue;   // buried in the parent stem at the junction
          axisNd = { br, nd };
          placeLeaf(c, baseP, outD, side, lSz, nd.wind, br.order + 0.5);
          axisNd = null;
        }
        // (spur leaves tagged apart: a node's leaves can be gone while its spurs leaf on)
        tagInst('L' + br.seed + ':' + i + 's');
        instSpan = lifeS; pbNow = nowS;
        nd.radius = !pbNow && lifeS ? pbR(br, nd, lifeS) : rNow;
        if (showS) for (let b = 0; b < nb; b++) if (spur[b]) emitShortShoot(br, c, nd, nd.buds[b], leafSz * apicalMul(br, nd, c));
        nd.radius = rNow; instSpan = null; pbNow = true;
        // (the node's own draws: one gone by the age is drawn as it was)
        if ((nowL || (axisOrgans && lifeL)) && c.tendrilProb > 0 && nb > 0 && tendrilRNG.next() < c.tendrilProb) emitTendril(br, c, nd, nd.buds[0] + Math.PI, leafSz, lifeL, nowL, 'T' + br.seed + ':' + i);
        }
      }
    }
  }
  // Axis organs on a plant whose light field is too fine to keep (axisLight): each its own
  // light at the field's 17 times (its base's, or its node's for a tendril), linearly between
  const keyedSets = bladeOrgans.filter(os => os.axis && !os.light && os.organs.length);
  if (keyedSets.length && foliageAt && age > 0.08 + 1e-9) {
    const ts = [];
    for (let k = 0; k <= 16; k++) ts.push(0.08 + (age - 0.08) * k / 16);
    for (const os of keyedSets) { os.lightK = ts; for (const o of os.organs) o.lk = []; }
    for (let k = 0; k <= 16; k++) {
      const fl = k === 16 ? foliage : foliageAt(ts[k] * Y);
      for (const os of keyedSets) for (const o of os.organs) o.lk.push(lightIn(fl, os.kind === 'tendril' ? o.pos : o.base[0]));
    }
  }

  recFoliage(null);
  setCar(null);
  pass('flowers and fruit', 0.91);
  // ---- PASS 5: DECOUPLED INFLORESCENCE SCAFFOLD + UNIVERSAL SWEPT PERICARP ----
  const colImm = hexRgb(cfg.fruitImmatureColor), colMat = hexRgb(cfg.fruitMatureColor), bractRgb = hexRgb(cfg.bractColor), petalRgb = hexRgb(cfg.petalColor);
  // ---- Flowers and fruit as instances (always; PLAN §5.7) ----
  // Each flower, fruit (or cone), ray, spathe and spikelet is an instance of the plant's
  // one template of its kind (built straight, full size, in its own frame) with a
  // timeline in the plant's year (season units), so a viewer grows, ripens and drops
  // them by the season without a rebuild. The old stages (bud 0.08, full bloom 0.34,
  // wilted 0.60; fruit set 0.42, full size 0.77, ripe 0.82) are put on the year by the
  // growth dates (plantYear): full bloom at bloomTime, lasting floweringTime, ripe at
  // ripeTime. Stalks stay mesh, with a
  // per-vertex timeline (they grow from their site to the bud, and go when the fruit
  // falls). A cycle running past the year's end is also built as last year's (its times
  // less one): winter flowers, fruit over winter, two-year cones.
  const PY = plantYear(cfg), { ripeT, yr } = PY;
  const fallT = cfg.fruitFallTime != null ? Math.max(cfg.fruitFallTime, ripeT) : ripeT + 0.25;
  const TL = {
    flower: [yr(0.08), yr(0.34), yr(0.34), yr(0.60)],
    fruit: [yr(0.42), yr(0.77), yr(0.82), fallT],
    cone: [yr(0.34), yr(0.82), yr(0.82), fallT],
    spikelet: [yr(0.08), yr(0.34), ripeT, fallT],
    stalk: [yr(0), yr(0.08), fallT, fallT]
  };
  // a cycle past the year's end is also last year's (its times less one); one that starts
  // before the year (a bud set the autumn before) also next year's (its times plus one)
  const tlAll = Object.values(TL).flat();
  const cycles = [0, ...(Math.max(...tlAll) > 1 ? [-1] : []), ...(Math.min(...tlAll) < 0 ? [1] : [])];
  let siteShift = 0, siteAnchor = null;   // the site being built: its times' shift (own stage, cycle); sway anchor
  const shifted = (t) => [t[0] + siteShift, t[1] + siteShift, t[2] + siteShift, t[3] + siteShift];
  const organSets = {};   // by name: { tmpl, inst, timeline, n, kind, ... }
  // (each site's own draws, siteSeed and a count within it: the same at every age,
  // whichever other sites an age has; growth playback)
  let noFruitGrav = false, unitSerial = 0, siteSeed = 0;
  // Organ variants (flowerVariants, fruitVariants): each instance takes one of N
  // templates by its own draw (organSerial); organVar holds the variant's settings while
  // its template is built (petal jitter; a fruit's asymmetry and lean)
  let organVar = null, organSerial = 0;
  const pickVariant = (n) => { const N = clamp(Math.round(n || 1), 1, 16); return N > 1 ? hash32(cfg.seed >>> 0, 0x7a41, siteSeed, organSerial++) % N : 0; };
  const withVariant = (o, f) => { const keep = organVar; organVar = o; try { return f(); } finally { organVar = keep; } };
  const unitSock0 = { pos: [0, 0, 0], dir: [0, 0, 1], side: [1, 0, 0], wind: [0, 0, 0], order: 0, ao: 1 };
  const buildInto = (fn) => {
    const keep = repro; repro = new MeshBuf(); const tm = repro;
    try { fn(); } finally { repro = keep; }
    return tm;
  };
  // the fruit's size in its template (as emitPericarp's): length and rings
  // (from 2 mm: grain and seed are that small)
  const fruitR0 = Math.max(0.002, cfg.fruitScale), fruitLen = Math.max(0.004, fruitR0 * 2 * cfg.fruitElongation);
  const fruitRings = (Math.round(cfg.fruitRibCount) >= 8 || cfg.fruitPolarIndent > 0.15) ? 10 : (fruitR0 < 0.02 && cfg.fruitElongation < 1.8 ? 6 : 8);
  // the fruit's centreline, from its base, by the sweep's own steps (gravity, its curve):
  // the ring centres, one step apart
  const fruitLine = (d0, n0, grav, rings) => {
    let d = [...d0], n = [...n0], p = [0, 0, 0];
    const pts = [[0, 0, 0]];
    for (let i = 0; i < rings; i++) {
      const fStep = V3.add(V3.scale(V3.perp(gravDir, d), grav ? s_gSense * cfg.fruitGrav * 2.15 / rings : 0), V3.scale(n, cfg.fruitCurve * 1.15 / rings));
      const fm = V3.len(fStep);
      if (fm > 1e-5) {
        const ang = Math.min(0.45, fm);
        const nextD = V3.norm(V3.add(V3.scale(d, Math.cos(ang)), V3.scale(V3.scale(fStep, 1 / fm), Math.sin(ang))));
        n = transport(d, n, nextD); d = nextD;
      }
      p = V3.add(p, d);
      pts.push([...p]);
    }
    return pts;
  };
  // One instance of the named template (built by `build` the first time) at pos, its X,
  // Y, Z axes (scaled) and bend; swaying as the welded part would, from the site's anchor
  // growth playback: the year the site being built first flowers (its node formed and
  // the plant old enough for its onset key); they stay
  let reproAppear = 0, reproAnchor = -1;
  function organInstance(name, kind, build, pos, X, Y, Z, bend, tl, sock, extra) {
    let st = organSets[name];
    if (!st) {
      st = organSets[name] = { tmpl: buildInto(build), inst: [], timeline: [], n: 0, kind, ...extra };
      // a fruit's mass at full size: its density times the volume its template encloses
      if (st.collider) st.collider = { ...st.collider, massKg: cfg.fruitDensity * meshVolume(st.tmpl) };
    }
    if (!st.tmpl.count) return;
    const a = siteAnchor;
    const sw = a ? [Math.min(1, a.w[0] + a.k * V3.len(V3.sub(pos, a.p))), sock.wind[1], a.w[2]] : sock.wind;
    const t = shifted(tl);
    if (t[3] <= 0 || t[0] >= 1) return;   // (no season shows it: a cycle's part before or after the year)
    st.inst.push(pos[0], pos[1], pos[2], ...X, ...Y, ...Z, ...bend, 1, sock.order, sock.ao, ...sw);
    st.timeline.push(...t);
    (st.life || (st.life = [])).push(reproAppear, Infinity);
    (st.anchor || (st.anchor = [])).push(reproAnchor);
    pushCar(st);
    pushTag(st);
    // a hanging fruit's weight (at full size: the template's mass by its scale cubed);
    // one resting on the ground loads nothing
    if (kind === 'fruit' && name !== 'fruitRest' && st.collider && carNow) {
      const k = V3.len(Z);
      if (st.collider.massKg > 0) loads.push({ p: pos, m: st.collider.massKg * k * k * k, car: carNow, tl: t });
    }
    st.n++;
  }
  // a petal-like part's frame: Z along dir, X along side, Y = Z x X (emitPetal's), scaled
  const petalFrame = (dir, side, k) => { const z = V3.norm(dir), x = V3.norm(V3.perp(side, z)); return [V3.scale(x, k), V3.scale(V3.cross(z, x), k), V3.scale(z, k)]; };
  const NO_BEND = [0, 0, 0, 0];
  function unitInstances(sock, scM, sets = true) {
    const pd = V3.norm(sock.dir), isCone = cfg.inflorescenceType === 'strobilus';
    // flower: the template's X to the side, Z along the unit (none on a cone)
    if (!isCone) {
      const [X, Y, Z] = petalFrame(pd, sock.side || initNormal(pd), scM);
      const fv = pickVariant(cfg.flowerVariants), pjit = clamp(cfg.petalJitter || 0, 0, 1);
      organInstance(fv ? 'flower#' + fv : 'flower', 'flower', () => withVariant({ v: fv, petal: pjit }, () => emitUnit(unitSock0, 1, 0, 0, 1, true)), sock.pos, X, Y, Z, NO_BEND, TL.flower, sock);
    }
    if (!sets) return;   // (a flower that sets no fruit)
    // fruit (or cone): built without gravity; the template's frame (initNormal of +Z) to
    // the unit's (initNormal of pd), the droop toward gravity as the instance's bend
    const frv = pickVariant(cfg.fruitVariants), fa = clamp(cfg.fruitAsymmetry || 0, 0, 1);
    const fVar = { v: frv, fruit: true, asym: fa * 0.25 * Math.abs(variantDraw(frv, 0xa5e, 0)), lean: fa * 0.1 * variantDraw(frv, 0xa5e, 1), thA: Math.PI * variantDraw(frv, 0xa5e, 2) };
    const buildFruit = () => { noFruitGrav = true; try { withVariant(fa > 0 ? fVar : null, () => emitUnit(unitSock0, 0, 1, 0, 1, true)); } finally { noFruitGrav = false; } };
    const extra = { len: fruitLen, collider: { type: 'capsule', radius: fruitR0, height: fruitLen } };
    const d0 = [0, 0, 1], n0 = initNormal(d0), b0 = V3.cross(d0, n0);
    const frameOf = (d, nw) => {
      const bw = V3.cross(d, nw);
      const ax = (e) => V3.add(V3.scale(nw, V3.dot(e, n0)), V3.add(V3.scale(bw, V3.dot(e, b0)), V3.scale(d, V3.dot(e, d0))));
      return [ax([1, 0, 0]), ax([0, 1, 0])];
    };
    // a big fruit low on a sprawling plant rests on the ground (as emitPericarp's): its
    // stalk down to the ground, the fruit lying there, pointing down
    const fR = cfg.fruitScale * scM, rR = Math.max(0.002, fR), rLen = Math.max(0.004, rR * 2 * cfg.fruitElongation);
    if (!isCone && cfg.prostrate > 0.35 && fR > 0.08 && s_g > 0.05 && sock.pos[1] - rLen * 0.55 < rR * 0.45) {
      const settleTop = [sock.pos[0], rLen * 0.94, sock.pos[2]];
      // its own template, turned over (180 degrees about X) so the origin is where it
      // touches the ground: it grows on the ground, and at full size is placed as the
      // fruit's template would be (base at settleTop, pointing down)
      const [X, Y] = frameOf([0, -1, 0], [1, 0, 0]);
      // the stalk (instanced) grows with the fruit: each vertex from the line between
      // the socket and the fruit's ground contact, at its share u along the stalk, on the
      // fruit's times, so its end stays on the fruit's top as that rises (and it
      // thickens with it); before the fruit sets there is none
      const keepTl = repro.tlNow, keepOrg = repro.orgNow, v0 = repro.count;
      if (keepTl) { const tf = shifted(TL.fruit); repro.tlNow = [tf[0], tf[1], tf[3], tf[3]]; repro.orgNow = sock.pos; }
      emitStalk(sock.pos, settleTop, rR * 0.14, rR * 0.19, hexRgb(cfg.calyxColor), sock.wind, sock.order, sock.ao, 0.22);
      repro.tlNow = keepTl; repro.orgNow = keepOrg;
      let tipZ = 0;
      const buildRest = () => {
        buildFruit();
        const m = repro;
        for (let v = 0; v < m.count; v++) tipZ = Math.max(tipZ, m.pos[v * 3 + 2]);
        for (let v = 0; v < m.count; v++) {
          m.pos[v * 3 + 1] = -m.pos[v * 3 + 1]; m.pos[v * 3 + 2] = tipZ - m.pos[v * 3 + 2];
          m.norm[v * 3 + 1] = -m.norm[v * 3 + 1]; m.norm[v * 3 + 2] = -m.norm[v * 3 + 2];
        }
      };
      if (!organSets.fruitRest) {
        const t = buildInto(buildRest);
        organSets.fruitRest = { tmpl: t, inst: [], timeline: [], n: 0, kind: 'fruit', ...extra, tipZ, collider: { ...extra.collider, massKg: cfg.fruitDensity * meshVolume(t) } };
      }
      const L = organSets.fruitRest.tipZ * scM;
      if (keepTl) {
        const contact = [settleTop[0], settleTop[1] - L, settleTop[2]];
        for (let v = v0; v < repro.count; v++) {
          const o = V3.lerp(sock.pos, contact, repro.uv[v * 2 + 1]);   // (emitStalk's v: its share along)
          repro.org[v * 3] = o[0]; repro.org[v * 3 + 1] = o[1]; repro.org[v * 3 + 2] = o[2];
        }
      }
      organInstance('fruitRest', 'fruit', buildRest, [settleTop[0], settleTop[1] - L, settleTop[2]], V3.scale(X, scM), V3.scale(Y, -scM), [0, scM, 0], NO_BEND, TL.fruit, sock, extra);
      return;
    }
    const nw = initNormal(pd), [X, Y] = frameOf(pd, nw);
    // the bend: the arc that best carries the fruit's own centreline onto the one with
    // gravity (least squares over the ring centres). It starts from the arc whose chord
    // turns as the sweep's does (twice the chord's turn: an arc's chord is at half its
    // angle) and is refined by a pattern search over its direction and curvature.
    const step = fruitLen / fruitRings, tc = (p) => [V3.dot(p, X) * step, V3.dot(p, Y) * step, V3.dot(p, pd) * step];
    const full = fruitLine(pd, nw, true, fruitRings).map(tc), own = fruitLine(pd, nw, false, fruitRings).map(tc);
    const dFull = V3.norm(full[fruitRings]), dOwn = V3.norm(own[fruitRings]);
    const ang = 2 * Math.acos(clamp(V3.dot(dFull, dOwn), -1, 1));
    const dv = V3.sub(dFull, dOwn), bl = Math.hypot(dv[0], dv[1]);
    let bend = NO_BEND;
    if (ang > 1e-5 && bl > 1e-9) {
      const err = (phi, th) => {
        const bx = Math.cos(phi), by = Math.sin(phi);
        let e = 0;
        for (let i = 1; i <= fruitRings; i++) {
          const q = bendLeafVertex(own[i][0], own[i][1], own[i][2], 0, 0, 1, bx, by, th);
          e += (q[0] - full[i][0]) ** 2 + (q[1] - full[i][1]) ** 2 + (q[2] - full[i][2]) ** 2;
        }
        return e;
      };
      let phi = Math.atan2(dv[1], dv[0]), th = ang / fruitLen, best = err(phi, th), dPhi = 0.25, dTh = th * 0.25;
      for (let it = 0; it < 40 && (dPhi > 1e-4 || dTh > th * 1e-4); it++) {
        let moved = false;
        for (const [a, b] of [[dPhi, 0], [-dPhi, 0], [0, dTh], [0, -dTh]]) {
          const t2 = Math.max(0, th + b), e = err(phi + a, t2);
          if (e < best) { best = e; phi += a; th = t2; moved = true; break; }
        }
        if (!moved) { dPhi *= 0.5; dTh *= 0.5; }
      }
      bend = th > 1e-6 ? [Math.cos(phi), Math.sin(phi), th, 0] : NO_BEND;
    }
    organInstance(frv ? 'fruit#' + frv : 'fruit', 'fruit', buildFruit, sock.pos, V3.scale(X, scM), V3.scale(Y, scM), V3.scale(pd, scM), bend, isCone ? TL.cone : TL.fruit, sock, extra);
  }

  // apex (petalApexShape, 0-1): 0 a pointed petal, 1 obovate (widest high up, a
  // rounded tip), drawn in more segments
  // curl (petalCurl, 0-1): the petal curved across its width too, its edges raised
  // toward the inner face over a midrib vertex, so it keeps a width seen edge-on
  function emitPetal(p0, dir, side, len, hw, c0, c1, w, ord, ao, cup = 0.14, apex = 0, curl = 0) {
    const up = V3.norm(V3.cross(side, dir)), baseV = repro.count, S = apex > 0 ? 6 : 3;
    if (curl > 0) {
      for (let s = 0; s <= S; s++) {
        const u = s / S, wPt = Math.sin(Math.pow(u, 0.7) * Math.PI);
        const wOb = u < 0.65 ? Math.pow(Math.sin((Math.PI / 2) * (u / 0.65)), 0.8) : Math.sqrt(Math.max(0, 1 - ((u - 0.65) / 0.35) ** 2));
        const wNow = hw * (apex > 0 ? mix(wPt, wOb, apex) : wPt);
        const ctr = V3.add(V3.addS(p0, dir, u * len), V3.scale(up, Math.sin(u * Math.PI) * len * cup));
        const c = V3.lerp(c0, c1, u), lift = wNow * curl * 0.7;
        const nL = V3.norm(V3.addS(up, side, curl * 0.6)), nR = V3.norm(V3.addS(up, side, -curl * 0.6));
        repro.vert(V3.addS(V3.addS(ctr, side, -wNow), up, lift), nL, 0, u, c, w, ord, ao);
        repro.vert(ctr, up, 0.5, u, c, w, ord, ao);
        repro.vert(V3.addS(V3.addS(ctr, side, wNow), up, lift), nR, 1, u, c, w, ord, ao);
      }
      for (let s = 0; s < S; s++) { const r = baseV + s * 3; repro.quad(r, r + 1, r + 3, r + 4); repro.quad(r + 1, r + 2, r + 4, r + 5); }
      return;
    }
    for (let s = 0; s <= S; s++) {
      const u = s / S, wPt = Math.sin(Math.pow(u, 0.7) * Math.PI);
      const wOb = u < 0.65 ? Math.pow(Math.sin((Math.PI / 2) * (u / 0.65)), 0.8) : Math.sqrt(Math.max(0, 1 - ((u - 0.65) / 0.35) ** 2));
      const wNow = hw * (apex > 0 ? mix(wPt, wOb, apex) : wPt);
      const ctr = V3.add(V3.addS(p0, dir, u * len), V3.scale(up, Math.sin(u * Math.PI) * len * cup));
      const c = V3.lerp(c0, c1, u);
      repro.vert(V3.addS(ctr, side, -wNow), up, 0, u, c, w, ord, ao);
      repro.vert(V3.addS(ctr, side, wNow), up, 1, u, c, w, ord, ao);
    }
    for (let s = 0; s < S; s++) { const r = baseV + s * 2; repro.quad(r, r + 1, r + 2, r + 3); }
  }

  // An ellipsoid with its ry semi-axis along ax (unit), rx round it
  function emitSphereAxis(ctr, ax, rx, ry, col, w, ord, ao, st = 4, sl = 6) {
    const e1 = V3.norm(V3.perp(Math.abs(ax[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], ax)), e2 = V3.cross(e1, ax);   // (e1, ax, e2) as emitSphere's (x, y, z)
    const stride = sl + 1, baseV = repro.count;
    for (let i = 0; i <= st; i++) {
      const phi = (i / st) * Math.PI, sp = Math.sin(phi), cp = Math.cos(phi);
      for (let j = 0; j <= sl; j++) {
        const th = (j / sl) * Math.PI * 2, c = Math.cos(th), sn = Math.sin(th);
        const n = V3.norm(V3.add(V3.scale(ax, cp / ry), V3.add(V3.scale(e1, sp * c / rx), V3.scale(e2, sp * sn / rx))));
        const p = V3.add(ctr, V3.add(V3.scale(ax, cp * ry), V3.add(V3.scale(e1, sp * c * rx), V3.scale(e2, sp * sn * rx))));
        repro.vert(p, n, j / sl, i / st, V3.scale(col, 0.85 + 0.15 * cp), w, ord, ao);
      }
    }
    for (let i = 0; i < st; i++) for (let j = 0; j < sl; j++) {
      const a = baseV + i * stride + j, b = a + stride;
      repro.quad(a, a + 1, b, b + 1);
    }
  }
  function emitSphere(ctr, rx, ry, col, w, ord, ao, st = 4, sl = 6) {
    const stride = sl + 1, baseV = repro.count;
    for (let i = 0; i <= st; i++) {
      const phi = (i / st) * Math.PI, sp = Math.sin(phi), cp = Math.cos(phi);
      for (let j = 0; j <= sl; j++) {
        const th = (j / sl) * Math.PI * 2;
        const n = [sp * Math.cos(th), cp, sp * Math.sin(th)];
        repro.vert([ctr[0] + n[0] * rx, ctr[1] + n[1] * ry, ctr[2] + n[2] * rx], n, j / sl, i / st, V3.scale(col, 0.85 + 0.15 * cp), w, ord, ao);
      }
    }
    for (let i = 0; i < st; i++) for (let j = 0; j < sl; j++) {
      const a = baseV + i * stride + j, b = a + stride;
      repro.quad(a, a + 1, b, b + 1);
    }
  }

  // Stalks (and leaf stalks, tendrils) sway with what they hang from along their whole
  // length (a ramp from 0 tore them from their organ in wind); only flutter grows to the tip.
  // (ctrl: the curve's control point, so it leaves p0 toward ctrl and reaches p1 from
  // it; unset, a slight arch up; segs: rings along it)
  function emitStalk(p0, p1, r0, r1, col, w, ord, ao, archY = 0.08, ctrl = null, segs = 5, buf = repro) {
    if (V3.len(V3.sub(p1, p0)) < 1e-4) return;   // sessile: no stalk
    const sides = 5, stride = sides + 1, baseV = buf.count;
    const mid = ctrl || V3.add(V3.lerp(p0, p1, 0.5), [0, V3.len(V3.sub(p1, p0)) * archY, 0]);
    let prevD = V3.norm(V3.sub(mid, p0)), n = initNormal(prevD);
    for (let i = 0; i <= segs; i++) {
      const t = i / segs, it = 1 - t;
      const pt = [it * it * p0[0] + 2 * it * t * mid[0] + t * t * p1[0], it * it * p0[1] + 2 * it * t * mid[1] + t * t * p1[1], it * it * p0[2] + 2 * it * t * mid[2] + t * t * p1[2]];
      const tan = V3.norm([2 * it * (mid[0] - p0[0]) + 2 * t * (p1[0] - mid[0]), 2 * it * (mid[1] - p0[1]) + 2 * t * (p1[1] - mid[1]), 2 * it * (mid[2] - p0[2]) + 2 * t * (p1[2] - mid[2])]);
      n = transport(prevD, n, tan); prevD = tan;
      const b = V3.cross(tan, n), r = mix(r0, r1, t);
      for (let j = 0; j <= sides; j++) {
        const th = (j / sides) * Math.PI * 2;
        const nr = V3.add(V3.scale(n, Math.cos(th)), V3.scale(b, Math.sin(th)));
        buf.vert(V3.addS(pt, nr, r), nr, j / sides, t, col, [w[0], w[1] * t, w[2]], ord, ao);
      }
    }
    for (let i = 0; i < segs; i++) for (let j = 0; j < sides; j++) {
      const a = baseV + i * stride + j, b = a + stride;
      buf.quad(a, a + 1, b, b + 1);
    }
  }

  // Universal Swept Pericarp (handles berries, bananas, pumpkins, chillies, cones, taproots)
  function emitPericarp(baseP, startDir, opt, col, w, ord, ao) {
    const maxR = Math.max(0.002, opt.maxR), len = Math.max(0.004, maxR * 2 * opt.elong);
    const ribK = opt.ribK || 0, ribD = opt.ribD || 0, flat = opt.flat || 0, lom = opt.lom || 0, pInd = opt.pInd || 0;
    const pPow = Math.log(0.5) / Math.log(clamp(opt.peak ?? 0.5, 0.18, 0.82));
    // (berries under 2 cm radius coarse; anything bigger reads as a polygon at 7 sides)
    const rings = (ribK >= 8 || pInd > 0.15) ? 10 : (maxR < 0.02 && opt.elong < 1.8 ? 6 : 8);
    const sides = ribK > 0 ? clamp(ribK * 2, 10, 26) : (maxR < 0.02 ? 7 : 10);
    const stride = sides + 1;

    let p = [...baseP], d = V3.norm(startDir), n = initNormal(d), resting = false;
    if (opt.groundRest && s_g > 0.05 && baseP[1] - len * 0.55 < maxR * 0.45) {
      resting = true;
      const settleTop = [baseP[0], len * 0.94, baseP[2]];
      emitStalk(baseP, settleTop, maxR * 0.14, maxR * 0.19, hexRgb(cfg.calyxColor), w, ord, ao, 0.22);
      p = settleTop; d = [0, -1, 0]; n = [1, 0, 0];
    }
    if (!opt.noCalyx) emitSphere(p, maxR * (pInd > 0.1 ? 0.28 : 0.58), maxR * 0.26, hexRgb(cfg.calyxColor), w, ord, ao, 3, 5);

    const ds = len / rings, baseV = repro.count, spine = [];
    const fv = organVar && organVar.fruit ? organVar : null;   // (a fruit variant's template)
    for (let i = 0; i <= rings; i++) {
      const u = i / rings;
      // round fruit (elong < 1.3) close round at the ends like a sphere, not to a cone;
      // fruitBluntness (0-1), when set, rounds the ends of any fruit (1: near cylinder)
      const endE = cfg.fruitBluntness != null ? mix(1, 0.3, clamp(cfg.fruitBluntness, 0, 1)) : (opt.elong < 1.3 ? 0.6 : 1);
      let prof = Math.pow(Math.sin(Math.pow(u, pPow) * Math.PI), endE);
      if (opt.taper > 0.01 && u > (opt.peak ?? 0.5)) {
        const tr = (u - (opt.peak ?? 0.5)) / Math.max(0.05, 1 - (opt.peak ?? 0.5));
        prof = mix(prof, Math.pow(Math.max(0, 1 - tr), 1.45), opt.taper * Math.pow(tr, 0.65));
      }
      if (lom > 0.005) prof *= 1 + lom * Math.sin(u * Math.PI * 10) * Math.sin(u * Math.PI);
      const rB = Math.max(1e-4, maxR * prof);

      let axOff = 0;
      if (pInd > 0.005) {
        axOff = (Math.pow(Math.max(0, 1 - u * 4.2), 2) - Math.pow(Math.max(0, (u - 0.76) * 4.2), 2)) * pInd * len * 0.45;
      }
      let rCtr = V3.addS(p, d, axOff);
      const bVec = V3.cross(d, n), rFade = Math.sin(u * Math.PI), fSc = 1 - flat;
      // a fruit variant's lean: each ring shifted sideways (a shear: the volume stays)
      if (fv && fv.lean !== 0) rCtr = V3.add(rCtr, V3.add(V3.scale(n, Math.cos(fv.thA) * fv.lean * len * u * u), V3.scale(bVec, Math.sin(fv.thA) * fv.lean * len * u * u)));
      spine.push({ p: rCtr, d: [...d], n: [...n], r: rB });

      for (let j = 0; j <= sides; j++) {
        const th = (j / sides) * Math.PI * 2, ct = Math.cos(th), st = Math.sin(th);
        const rMod = ribK > 0 ? (1 + ribD * rFade * Math.cos(th * ribK)) : 1;
        // a fruit variant's asymmetry: one side swollen, the other in (a cosine round the
        // ring: the cross-section's area changes only by asym^2 / 2)
        const rAs = fv && fv.asym > 0 ? 1 + fv.asym * rFade * Math.cos(th - fv.thA) : 1;
        const rx = rB * rMod * rAs, ry = rB * rMod * fSc * rAs;
        const vp = V3.add(rCtr, V3.add(V3.scale(n, ct * rx), V3.scale(bVec, st * ry)));
        let vn;
        if (i === 0) vn = V3.scale(d, -1);
        else if (i === rings) vn = d;
        else if (ribK > 0 && ribD > 0.01) {
          const dr = -rB * ribD * rFade * ribK * Math.sin(th * ribK);
          const dTh = V3.add(V3.scale(n, -st * rx + ct * dr), V3.scale(bVec, (ct * rx + st * dr) * fSc));
          vn = V3.norm(V3.add(V3.norm(V3.cross(dTh, d)), V3.scale(d, -(0.5 - u) * 0.65)));
        } else {
          const radN = V3.norm(V3.add(V3.scale(n, ct / Math.max(1e-4, rx)), V3.scale(bVec, st / Math.max(1e-4, ry))));
          vn = V3.norm(V3.add(radN, V3.scale(d, -(0.5 - u) * 0.72)));
        }
        const sh = (0.86 + 0.16 * (1 - u * 0.35)) * (ribK > 0 ? 0.86 + 0.14 * Math.cos(th * ribK) * rFade : 1);
        repro.vert(vp, vn, j / sides, u, V3.scale(col, sh), w, ord, ao);
      }
      if (i === rings) break;
      if (!resting) {
        const fStep = V3.add(V3.scale(V3.perp(gravDir, d), s_gSense * (opt.fGrav ?? 0) * 2.15 / rings), V3.scale(n, (opt.fCurve ?? 0) * 1.15 / rings));
        const fm = V3.len(fStep);
        if (fm > 1e-5) {
          const ang = Math.min(0.45, fm);
          const nextD = V3.norm(V3.add(V3.scale(d, Math.cos(ang)), V3.scale(V3.scale(fStep, 1 / fm), Math.sin(ang))));
          n = transport(d, n, nextD); d = nextD;
        }
      }
      p = V3.addS(p, d, ds);
    }
    for (let i = 0; i < rings; i++) for (let j = 0; j < sides; j++) {
      const a = baseV + i * stride + j, b = a + stride;
      repro.quad(a, a + 1, b, b + 1);
    }
    if (opt.agg === 'packed_drupelets') {
      const nSub = Math.max(1, Math.round(cfg.subunitCount));
      for (let k = 0; k < nSub; k++) {
        const idx = clamp(Math.floor((0.14 + (k / Math.max(1, nSub - 1)) * 0.74) * rings), 0, rings);
        const sp = spine[idx], rad = V3.rotAxis(sp.n, sp.d, k * 2.39996);
        emitSphere(V3.addS(sp.p, rad, sp.r * 0.88), maxR * 0.28, maxR * 0.24, V3.scale(col, 1.05), w, ord, ao, 3, 5);
      }
    }
    return { tipPos: p, tipDir: d };
  }

  function emitTermOrgan(tipPos, tipDir, sc, mode, w, ord, ao) {
    if (mode === 'none') return;
    const sr = initNormal(tipDir);
    if (mode === 'bract_bud') {
      emitPericarp(tipPos, tipDir, { maxR: Math.max(0.055, sc * 0.24), elong: 1.25, peak: 0.35, taper: 0.55, noCalyx: true }, bractRgb, w, ord, ao);
      for (let k = 0; k < 4; k++) {
        const rad = V3.rotAxis(sr, tipDir, (k / 4) * Math.PI * 2 + 0.4);
        emitPetal(tipPos, V3.norm(V3.add(V3.scale(tipDir, 0.78), V3.scale(rad, 0.58))), V3.norm(V3.cross(tipDir, rad)), sc * 0.55, sc * 0.18, bractRgb, V3.scale(bractRgb, 1.35), w, ord, ao, -0.2);
      }
    } else if (mode === 'vegetative_crown') {
      const bL = Math.max(0.12, sc * 1.35);
      for (let k = 0; k < 12; k++) {
        const f = k / 11, rad = V3.rotAxis(sr, tipDir, k * 2.39996), pt = mix(0.22, 1.05, f);
        emitPetal(tipPos, V3.norm(V3.add(V3.scale(tipDir, Math.cos(pt)), V3.scale(rad, Math.sin(pt)))), V3.norm(V3.cross(tipDir, rad)), bL * mix(0.65, 1, f), bL * 0.14, hexRgb(cfg.leafSummerColor), hexRgb(cfg.leafSpringColor), w, ord, ao, 0.12);
      }
    }
  }

  function emitUnit(sock, bloom, fruit, ripe, scM = 1, asTemplate = false) {
    // fruit set (fruitSet, 0-1): the share of flowers that set fruit; the others bloom
    // and bear none. Each flower's draw is its own (the seed and its place in the
    // order), so the plant's other draws are untouched
    if (!asTemplate && cfg.fruitSet < 1) {
      const sets = hash32(cfg.seed >>> 0, 0x5e7f, siteSeed, unitSerial++) / 4294967296 < Math.max(0, cfg.fruitSet);
      if (!sets) fruit = -1;
    }
    // as instances
    if (!asTemplate) {
      unitInstances(sock, scM, fruit >= 0);
      return;
    }
    // (a template's fruit: unripe and ripe keys, blended by the viewer)
    const pd = sock.dir, sr = sock.side || initNormal(pd), fCol = asTemplate ? [...colImm, ...colMat] : V3.lerp(colImm, colMat, ripe);
    if (bloom > 0.15 && cfg.inflorescenceType !== 'strobilus') {
      // petalLength (m; null, as saved before 2026-12-01: the default)
      const pL = (cfg.petalLength != null ? cfg.petalLength : 0.074) * bloom * scM;
      const pCnt = clamp(Math.round(cfg.petalCount || 5), 3, 60);
      const whorls = clamp(Math.round(cfg.corollaWhorls || 1), 1, 4);
      const fusion = clamp(cfg.corollaFusion || 0, 0, 1);
      const isZygo = cfg.floralSymmetry === 'zygomorphic';
      const cBase = V3.scale(petalRgb, 0.82), cTip = V3.lerp(petalRgb, [1, 1, 1], 0.22);
      // labellumColor / labellumScale: the lip's own colour and size against a petal
      // (unset: a deeper tint of the petals, 1.38 long)
      const lipCol = cfg.labellumColor ? hexRgb(cfg.labellumColor) : [clamp(petalRgb[0] * 1.15, 0, 1), clamp(petalRgb[1] * 0.55, 0, 1), clamp(petalRgb[2] * 0.85, 0, 1)];
      const lipS = cfg.labellumScale != null ? cfg.labellumScale : 1.38;

      let lobeOrigin = sock.pos;
      let tubeRimR = 0;
      // Fused tubular / bell / trumpet corolla sleeve (0 = free petals, 1 = deep tube)
      if (fusion > 0.12) {
        const tLen = pL * fusion * 0.92;
        const rings = 5, sides = Math.max(8, pCnt * 2), stride = sides + 1, baseV = repro.count;
        const bVec = V3.cross(pd, sr);
        for (let ri = 0; ri <= rings; ri++) {
          const u = ri / rings;
          const rNow = pL * mix(0.14, 0.34 + 0.14 * u, Math.pow(u, 0.75)) * clamp(cfg.corollaTubeWidth != null ? cfg.corollaTubeWidth : 1, 0.2, 2);   // corollaTubeWidth: x the tube's girth
          if (ri === rings) tubeRimR = rNow;
          const ctr = V3.addS(sock.pos, pd, u * tLen);
          const c = V3.lerp(cBase, cTip, u);
          for (let j = 0; j <= sides; j++) {
            const th = (j / sides) * Math.PI * 2;
            const rad = V3.add(V3.scale(sr, Math.cos(th)), V3.scale(bVec, Math.sin(th)));
            repro.vert(V3.addS(ctr, rad, rNow), rad, j / sides, u, c, sock.wind, sock.order, sock.ao);
          }
        }
        for (let ri = 0; ri < rings; ri++) for (let j = 0; j < sides; j++) {
          const a = baseV + ri * stride + j, b = a + stride;
          repro.quad(a, a + 1, b, b + 1);
        }
        lobeOrigin = V3.addS(sock.pos, pd, tLen);
      }

      const freeLen = pL * (1.0 - fusion * 0.55);
      for (let wh = 0; wh < whorls; wh++) {
        const wf = whorls > 1 ? wh / (whorls - 1) : 0;
        // corollaCup (0-1): petals raised toward the axis and broadened into a bowl (lotus, tulip)
        // (above 1, up to 1.5, the bowl closes further: a tulip's near-upright tepals)
        const cupX = clamp(cfg.corollaCup || 0, 0, 1.5), cupC = Math.min(1, cupX);
        const pitchUp = Math.min(0.985, mix(mix(0.45, 0.86, wf), mix(0.72, 0.95, wf), cupX));
        const pitchOut = Math.sqrt(Math.max(0.05, 1 - pitchUp * pitchUp));
        const whLen = freeLen * mix(1.0, 0.68, wf);
        const azOff = (wh % 2) * (Math.PI / pCnt);
        for (let k = 0; k < pCnt; k++) {
          // a flower variant's petal jitter: each petal's place, length, width and spread
          const pj = organVar && organVar.petal > 0 ? organVar : null, ph = (i) => variantDraw(pj.v, 0x9e7a, wh * 97 + k * 5 + i);
          const az = azOff + (k / pCnt) * Math.PI * 2 + (pj ? pj.petal * 0.3 * (Math.PI / pCnt) * ph(0) : 0);
          const rad = V3.rotAxis(sr, pd, az);
          // (a fused corolla's lobes as long and wide as its tube allows: corollaTubeWidth)
          let pLenUse = whLen * (tubeRimR > 0 ? clamp(cfg.corollaTubeWidth != null ? cfg.corollaTubeWidth : 1, 0.2, 1) : 1), pHw = whLen * (pCnt > 6 ? 0.30 : 0.42) * (1 + 0.5 * cupC) * (tubeRimR > 0 ? clamp(cfg.corollaTubeWidth != null ? cfg.corollaTubeWidth : 1, 0.2, 2) : 1), cup = mix(0.16, 0.42, cupC) * mix(1, 0.35, (cupX - cupC) / 0.5), c0 = cBase, c1 = cTip;
          let dOut = pitchOut, dUp = pitchUp;
          if (isZygo && wh === 0) {
            if (k === 0) {
              // Ventral landing lip (labellum)
              pLenUse *= lipS; pHw *= cfg.labellumScale != null ? lipS * 1.07 : 1.48; cup = lipS < 1 ? 0.75 : 0.36; c0 = lipCol; c1 = cfg.labellumColor ? V3.lerp(lipCol, cTip, 0.3) : cTip; dOut = 0.92; dUp = 0.38;
            } else if (k === 1 || k === pCnt - 1) {
              // Lateral wing petals
              pLenUse *= 1.05; pHw *= 0.72; dOut = 0.96; dUp = 0.28;
            } else {
              // Dorsal hood petals
              pLenUse *= 0.95; dOut = 0.65; dUp = 0.75;
            }
          }
          if (pj) { pLenUse *= 1 + pj.petal * 0.22 * ph(1); pHw *= 1 + pj.petal * 0.18 * ph(2); dUp += pj.petal * 0.15 * ph(3); }
          const pDir = V3.norm(V3.add(V3.scale(rad, dOut), V3.scale(pd, dUp)));
          const pStart = tubeRimR > 0 ? V3.addS(lobeOrigin, rad, tubeRimR * 0.95) : sock.pos;
          emitPetal(pStart, pDir, V3.norm(V3.cross(pd, rad)), pLenUse, pHw, c0, c1, sock.wind, sock.order, sock.ao, cup, clamp(cfg.petalApexShape || 0, 0, 1), clamp(cfg.petalCurl || 0, 0, 1));
        }
      }
      // (a narrowed tube shows its centre at the mouth, sized to it)
      const tw = clamp(cfg.corollaTubeWidth != null ? cfg.corollaTubeWidth : 1, 0.2, 2);
      if (tubeRimR > 0 && tw < 1) emitSphere(lobeOrigin, tubeRimR * 0.55, tubeRimR * 0.55, hexRgb(cfg.floralCenterColor), sock.wind, sock.order, sock.ao, 3, 5);
      else emitSphere(sock.pos, pL * 0.22, pL * 0.22, hexRgb(cfg.floralCenterColor), sock.wind, sock.order, sock.ao, 3, 5);
    }
    if (fruit > 0.12) {   // (-1: it set none)
      const fR = cfg.fruitScale * fruit * scM;
      const res = emitPericarp(sock.pos, pd, {
        maxR: fR, elong: cfg.fruitElongation, peak: cfg.fruitPeak, taper: cfg.fruitTaper,
        pInd: cfg.fruitPolarIndent, ribK: Math.round(cfg.fruitRibCount), ribD: cfg.fruitRibDepth,
        flat: cfg.fruitFlatness, lom: cfg.fruitLoment, fGrav: noFruitGrav ? 0 : cfg.fruitGrav, fCurve: cfg.fruitCurve,
        agg: cfg.fruitAggregation, groundRest: !asTemplate && cfg.prostrate > 0.35 && fR > 0.08,
        noCalyx: cfg.inflorescenceType === 'strobilus'   // a cone has no calyx
      }, fCol, sock.wind, sock.order, sock.ao);
      if (cfg.inflorescenceType === 'solitary' && cfg.terminalOrgan === 'vegetative_crown') {
        emitTermOrgan(res.tipPos, res.tipDir, fR * 2.2, 'vegetative_crown', sock.wind, sock.order, sock.ao);
      }
    }
  }

  function buildScaffold(site, bloom, fruit, ripe) {
    const type = cfg.inflorescenceType, stalkC = hexRgb(cfg.stalkColor);
    const pedD = V3.norm(V3.add(site.dir, V3.scale(gravDir, s_gSense * cfg.peduncleGrav * 0.85)));
    const sr = initNormal(pedD);

    // Optional enveloping spathe bract sheathing the base of the inflorescence (peace lily / calla / orchid bract)
    if (cfg.spatheWrap > 0.08) {
      const sLen = Math.max(0.08, (cfg.petalLength != null ? cfg.petalLength : 0.074) * (3.2 / 1.65)) * cfg.spatheWrap, [X, Y, Z] = petalFrame(V3.norm(V3.add(pedD, V3.scale(sr, 0.28))), V3.norm(V3.cross(pedD, sr)), sLen);
      organInstance('spathe', 'flower', () => emitPetal([0, 0, 0], [0, 0, 1], [1, 0, 0], 1, 0.48, petalRgb, [1, 1, 1], [0, 0, 0], 0, 1, 0.42), site.pos, X, Y, Z, NO_BEND, TL.flower, site);
    }

    if (type === 'solitary' || type === 'strobilus') {
      const isRest = type === 'solitary' && cfg.prostrate > 0.35 && cfg.fruitScale > 0.08;
      const headP = site.hasCulm || isRest ? site.pos : V3.addS(site.pos, pedD, type === 'strobilus' ? 0.05 : cfg.peduncleLen * 0.55);
      // (a small fruit hangs on a fine stalk; from 2 cm fruit radius up, the old 5 mm)
      const pedR0 = clamp(cfg.fruitScale * 0.25, 0.0015, 0.005);
      if (!site.hasCulm && !isRest) emitStalk(site.pos, headP, pedR0, pedR0 * 0.8, type === 'strobilus' ? hexRgb(cfg.barkColor) : stalkC, site.wind, site.order, site.ao, 0.06);
      const uD = V3.norm(V3.add(V3.scale(pedD, 0.42), V3.scale(gravDir, s_gSense * cfg.fruitGrav * 0.88)));
      emitUnit({ pos: headP, dir: uD, side: sr, wind: site.wind, order: site.order, ao: site.ao }, type === 'strobilus' ? 0 : bloom, type === 'strobilus' ? Math.max(0.5, fruit) : fruit, ripe);
      return;
    }
    if (type === 'capitulum') {
      // capitulumRadius (m): the disc's radius, the disc facing along its stalk and the
      // rays rayLengthRatio of that long; unset, the head scales with the leaves (a
      // disc flattened vertically, rays 2.2 x the disc)
      const capR = cfg.capitulumRadius;
      const sc = capR != null ? capR / 0.055 : clamp(Math.max(0.55, effLeafSz * 1.4), 0.55, 1.8);
      let headP = site.hasCulm ? site.pos : V3.addS(site.pos, pedD, 0.08 * sc);
      if (capR != null && !site.hasCulm && site.stem) {
        // a sized head on its neck (peduncleLen, leafless): the stem's own tip curving
        // smoothly from the stem's direction round to the head's, as thick as the stem
        const neck = Math.max(0.08 * sc, cfg.peduncleLen), st = site.stem;
        const ctrl = V3.addS(st.pos, st.dir, neck * 0.7);
        headP = V3.addS(ctrl, pedD, neck * 0.6);
        emitStalk(st.pos, headP, st.r, Math.max(st.r, capR * 0.12), stalkC, site.wind, site.order, site.ao, 0, ctrl, 10);
      } else if (!site.hasCulm) emitStalk(site.pos, headP, 0.005 * sc, 0.004 * sc, stalkC, site.wind, site.order, site.ao);
      if (capR != null) emitSphereAxis(headP, pedD, capR, capR * 0.4, hexRgb(cfg.discColor), site.wind, site.order, site.ao, 5, 16);
      else emitSphere(headP, 0.055 * sc, 0.026 * sc, hexRgb(cfg.discColor), site.wind, site.order, site.ao);
      const rayRgb = hexRgb(cfg.rayColor), nRay = Math.max(3, Math.round(cfg.rayCount));
      const rayL = capR != null ? capR * cfg.rayLengthRatio : 0.12 * sc, rayW = capR != null ? Math.min(capR * 0.5, (2 * Math.PI * capR / nRay) * 1.4) : 0.028 * sc;
      for (let r = 0; r < nRay; r++) {
        // rays as instances: unit long, as wide as rayW is of rayL
        const rad = V3.rotAxis(sr, pedD, (r / nRay) * Math.PI * 2), [X, Y, Z] = petalFrame(rad, V3.norm(V3.cross(pedD, rad)), rayL);
        organInstance('ray', 'flower', () => emitPetal([0, 0, 0], [0, 0, 1], [1, 0, 0], 1, rayW / rayL, rayRgb, V3.lerp(rayRgb, [1, 1, 0.5], 0.3), [0, 0, 0], 0, 1),
          V3.addS(headP, rad, 0.044 * sc), X, Y, Z, NO_BEND, TL.flower, site);
      }
      return;
    }
    if (type === 'umbel') {
      const apex = V3.addS(site.pos, pedD, cfg.peduncleLen);
      emitStalk(site.pos, apex, 0.006, 0.004, stalkC, site.wind, site.order, site.ao);
      const nU = Math.max(4, Math.round(cfg.unitsPerTier)), rL = Math.max(0.06, cfg.peduncleLen * 0.45);
      for (let k = 0; k < nU; k++) {
        const rad = V3.rotAxis(sr, pedD, (k / nU) * Math.PI * 2);
        const rD = V3.norm(V3.add(V3.scale(pedD, 0.55), V3.scale(rad, 0.84)));
        const tip = V3.addS(apex, rD, rL);
        emitStalk(apex, tip, 0.003, 0.002, stalkC, site.wind, site.order, site.ao, 0.05);
        emitUnit({ pos: tip, dir: rD, side: V3.norm(V3.cross(pedD, rad)), wind: site.wind, order: site.order, ao: site.ao }, bloom, fruit, ripe, 0.82);
      }
      return;
    }

    // Stepped rachis for tiered_whorl (bananas), panicle (grapes), and raceme (plumes/pods)
    // Grass spikelets: a raceme on the culm of a tussock-forming (graminoid) plant. Other
    // rosettes' culms (aloe, orchid) carry real flowers along peduncleLen of raceme
    const spikelets = type === 'raceme' && site.hasCulm && meristem === 'caespitose_tussock';
    const steps = 9, totL = spikelets ? Math.max(0.28, effLeafSz * 0.32) : cfg.peduncleLen;
    let rp = [...site.pos], rd = V3.norm(site.dir), rn = initNormal(rd);
    const pts = [[...rp]], dirs = [[...rd]], norms = [[...rn]];
    for (let s = 1; s <= steps; s++) {
      const u = s / steps;
      const steer = V3.add(V3.scale(V3.perp(gravDir, rd), s_gSense * cfg.peduncleGrav * (0.65 + u * 1.45) * 0.85), V3.scale(V3.perp(lightDir, rd), (1 - Math.abs(cfg.peduncleGrav) * clamp(s_gSense, 0, 1)) * 0.25));
      const sm = V3.len(steer);
      if (sm > 1e-5) {
        const ang = Math.min(0.45, sm);
        const nd = V3.norm(V3.add(V3.scale(rd, Math.cos(ang)), V3.scale(V3.scale(steer, 1 / sm), Math.sin(ang))));
        rn = transport(rd, rn, nd); rd = nd;
      }
      rp = V3.addS(rp, rd, totL / steps);
      pts.push([...rp]); dirs.push([...rd]); norms.push([...rn]);
    }
    // the rachis, and below the stalks to each unit, carry the fruit's weight: big
    // fruit (coconuts) hang on stout stalks; small ones keep the old fine stalks
    const bR = type === 'tiered_whorl' ? 0.028 : (type === 'panicle' ? Math.max(0.007, cfg.fruitScale * 0.16) : 0.007);
    const pedR = Math.max(0.0025, cfg.fruitScale * 0.07);
    for (let s = 0; s < steps; s++) emitStalk(pts[s], pts[s + 1], mix(bR, bR * 0.45, s / steps), mix(bR, bR * 0.45, (s + 1) / steps), stalkC, site.wind, site.order, site.ao, 0);

    const sample = (u) => {
      const f = clamp(u, 0, 1) * steps, i0 = Math.min(steps - 1, Math.floor(f)), t = f - i0;
      return { p: V3.lerp(pts[i0], pts[i0 + 1], t), d: V3.norm(V3.lerp(dirs[i0], dirs[i0 + 1], t)), n: V3.norm(V3.lerp(norms[i0], norms[i0 + 1], t)) };
    };
    const tiers = Math.round(cfg.whorlTiers), perT = Math.round(cfg.unitsPerTier);

    if (type === 'tiered_whorl') {
      // The hands are borne on the hanging part of the stalk: from where it has turned
      // down (under gravity; at 0 g, from a fifth of the way along), the bare rachis
      // running on below them to the terminal organ
      let u0 = 0.2;
      if (s_g > 0.05) for (let s = 1; s <= steps; s++) if (V3.dot(dirs[s], gravDir) > 0.35) { u0 = Math.max(0.2, Math.min(0.6, s / steps)); break; }
      for (let t = 0; t < tiers; t++) {
        const sp = sample(mix(u0, u0 + 0.52 * (1 - u0) / 0.8, tiers > 1 ? t / (tiers - 1) : 0.5));
        // unitArcDeg: how far round the rachis a tier's units sit (a banana hand is a
        // half ring, 360 a full whorl); unitSplay and unitAlong: their starting
        // direction, out from the rachis and along it (negative: back toward its base)
        const arc = deg2rad(clamp(cfg.unitArcDeg, 30, 360)), full = arc > 6.2;
        for (let k = 0; k < perT; k++) {
          const az = t * (full ? 1.15 : Math.PI * 0.8) + (full ? (k / perT) * arc : (k / Math.max(1, perT - 1) - 0.5) * arc);
          const rad = V3.rotAxis(sp.n, sp.d, az);
          const oD = V3.norm(V3.add(V3.scale(rad, cfg.unitSplay), V3.scale(sp.d, cfg.unitAlong)));
          emitUnit({ pos: V3.addS(sp.p, rad, bR * 1.05), dir: oD, side: V3.norm(V3.cross(sp.d, rad)), wind: site.wind, order: site.order, ao: site.ao }, bloom, Math.max(0.35, fruit), ripe, mix(1.06, 0.78, t / Math.max(1, tiers)));
        }
      }
      const tip = sample(1); emitTermOrgan(tip.p, tip.d, totL * 0.35, cfg.terminalOrgan, site.wind, site.order, site.ao);
    } else if (type === 'panicle') {
      for (let t = 0; t < tiers; t++) {
        const u = mix(0.16, 0.94, tiers > 1 ? t / (tiers - 1) : 0.5), sp = sample(u), env = mix(1, 0.24, Math.pow(u, 0.85));
        const rU = Math.max(2, Math.round(perT * env)), lL = totL * 0.24 * env;
        for (let k = 0; k < rU; k++) {
          const rad = V3.rotAxis(sp.n, sp.d, t * 1.618 + (k / rU) * Math.PI * 2);
          const lD = V3.norm(V3.add(V3.scale(rad, 0.85), V3.scale(sp.d, 0.52)));
          const subP = V3.addS(sp.p, lD, lL);
          emitStalk(sp.p, subP, pedR, pedR * 0.8, stalkC, site.wind, site.order, site.ao, 0);
          const bD = V3.norm(V3.add(V3.scale(lD, 0.35), V3.scale(gravDir, s_gSense * cfg.fruitGrav * 0.85)));
          emitUnit({ pos: subP, dir: bD, side: V3.norm(V3.cross(sp.d, rad)), wind: site.wind, order: site.order, ao: site.ao }, bloom, Math.max(0.4, fruit), ripe, mix(1.05, 0.82, u));
        }
      }
      const tip = sample(1); emitUnit({ pos: tip.p, dir: tip.d, side: tip.n, wind: site.wind, order: site.order, ao: site.ao }, bloom, Math.max(0.4, fruit), ripe, 0.85);
    } else if (type === 'raceme') {
      const cnt = spikelets ? 44 : Math.max(4, tiers * 2);
      for (let k = 0; k < cnt; k++) {
        const u = mix(0.10, 0.94, k / Math.max(1, cnt - 1)), sp = sample(u);
        const rad = V3.rotAxis(sp.n, sp.d, k * 2.39996);
        const oD = V3.norm(V3.add(V3.scale(rad, 0.7), V3.scale(sp.d, 0.7)));
        if (spikelets) {
          // a plume: many small spikelets held close to the axis, the lower ones on
          // short branchlets standing a little out (a panicle's outline)
          const sL = 0.03 * Math.max(0.7, effLeafSz) * (1 - u * 0.35);
          const brL = totL * 0.16 * (1 - u) * ((k * 0.618034) % 1);
          const sP = V3.addS(sp.p, rad, brL);
          const sD = V3.norm(V3.add(V3.scale(rad, 0.3), V3.scale(sp.d, 0.95)));
          if (brL > 0.004) emitStalk(sp.p, sP, 0.0012, 0.001, stalkC, site.wind, site.order, site.ao, 0);
          {
            // as instances, ripening as fruit do (keyed colour: unripe, ripe)
            const [X, Y, Z] = petalFrame(sD, V3.norm(V3.cross(sp.d, rad)), sL);
            organInstance('spikelet', 'fruit', () => emitPetal([0, 0, 0], [0, 0, 1], [1, 0, 0], 1, 0.32, [...hexRgb(cfg.spikeletColor), ...hexRgb(cfg.spikeletRipeColor)], V3.lerp(hexRgb(cfg.spikeletColor), [1, 1, 1], 0.45), [0, 0, 0], 0, 1),
              sP, X, Y, Z, NO_BEND, TL.spikelet, site);
          }
        } else {
          // each flower on its pedicel, nodding by fruitGrav (aloe's hang, an orchid's face out)
          const subP = V3.addS(sp.p, oD, 0.04);
          emitStalk(sp.p, subP, 0.0025, 0.002, stalkC, site.wind, site.order, site.ao, 0);
          const fD = V3.norm(V3.add(oD, V3.scale(gravDir, s_gSense * cfg.fruitGrav * 0.85)));
          emitUnit({ pos: subP, dir: fD, side: V3.norm(V3.cross(sp.d, rad)), wind: site.wind, order: site.order, ao: site.ao }, bloom, fruit, ripe, mix(1, 0.72, u));
        }
      }
      if (cfg.terminalOrgan !== 'none') { const tip = sample(1); emitTermOrgan(tip.p, tip.d, totL * 0.32, cfg.terminalOrgan, site.wind, site.order, site.ao); }
    }
  }

  // ---- TWIG CLUSTERS: PLACED (before the flowers: those on a cluster go on its template's sites) ----
  const placed = clusterCtx && clusterCtx.pool ? placeClusters(clusterRoots, clusterCtx.pool) : null;
  // (growth playback: a cluster shows from its root axis's start until the axis is shed;
  // a viewer grows it in from there)
  if (placed) for (const st of placed.clusterSets) {
    st.life = [];
    for (const br of st.roots) { const I = axisI(br); st.life.push(clamp(I[0], 0, A), I[1] > A ? Infinity : Math.max(I[1], I[0])); }
    delete st.roots;
  }
  // the reference tree: every candidate site on a cluster's twigs (each template keeps
  // its own), whichever the plant then picks
  let siteCands = null;

  // Collect reproductive sites
  // Flowering: none in the juvenile phase (before 0.45 of maturity), then building up
  // over the next quarter of the life: each site has its own key and flowers once the
  // plant is old enough for it, so flowers come gradually and stay put.
  const flowerOn = clamp((age - 0.45) / 0.25, 0, 1);
  if (cfg.inflorescenceType !== 'none' && flowerOn > 0) {
    const sites = [];
    if (meristem === 'apical_rosette' && branches.length > 0) {
      const trunk = branches[0], tip = trunk.nodes[trunk.nodes.length - 1];
      if (cfg.inflPos === 'axillary') {
        // In the axils of the crown's leaves: clusters round the stem just under the
        // crown (palms), hanging out and down
        const nS = cfg.maxInflorescences != null ? Math.max(0, Math.round(cfg.maxInflorescences)) : 4;
        const nd = trunk.nodes[Math.max(0, trunk.nodes.length - 2)], az0 = reproRNG.range(0, Math.PI * 2);
        for (let k = 0; k < nS; k++) {
          const rad = V3.rotAxis(nd.normal, nd.dir, az0 + (k / Math.max(1, nS)) * Math.PI * 2 + reproRNG.signed() * 0.3);
          sites.push({ pos: V3.addS(nd.pos, rad, nd.radius * 0.95), dir: V3.norm(V3.add(V3.scale(rad, 0.9), V3.scale(nd.dir, 0.15))), wind: nd.wind, order: 1, ao: nd.ao, nd, axisN: trunk.nodes });
        }
      } else {
        // Terminal: out of the crown's centre, rising before the stalk's own weight
        // (peduncleGrav) arcs it over and down clear of the stem (bananas)
        const rad = V3.rotAxis(tip.normal, tip.dir, reproRNG.range(0, Math.PI * 2));
        sites.push({ pos: V3.addS(tip.pos, tip.dir, tip.radius * 0.6), dir: V3.norm(V3.add(tip.dir, V3.scale(rad, 0.35))), wind: tip.wind, order: 1, ao: tip.ao, nd: tip, axisN: trunk.nodes });
      }
      // each its own key (it flowers once flowerOn passes it), and in growth playback
      // there from then, riding the trunk's growing tip (anchored to its tube)
      sites.forEach((st, k) => {
        st.key = hash32(cfg.seed, k, 0x666b) / 4294967296;
        st.appear = (0.45 + 0.25 * st.key) * Y; st.tagK = k;   // (its debug tag: hooks.instTags)
        if (trunk.tubeI !== undefined) st.anchorTube = trunk.tubeI;
      });
    } else if (branches.length > 0) {
      const maxS0 = cfg.maxInflorescences != null ? Math.max(0, Math.round(cfg.maxInflorescences))
        : (cfg.inflorescenceType === 'panicle' ? 7 : (cfg.inflorescenceType === 'tiered_whorl' ? 3 : 24));
      // inflHeightBias (-1..1): where in the crown the sites are borne, low to high
      // (conifers bear cones in the top of the crown). Set, every candidate is gathered
      // and maxS0 are drawn weighted by height; null keeps the first maxS0 found.
      const biasH = cfg.inflHeightBias != null;
      // Big fruit resting on the ground (pumpkins, melons) need room: candidates are
      // gathered from every axis and picked in a seeded order, none nearer another
      // than restGap (it took the first found, neighbours on one vine, and they merged)
      const restGap = cfg.inflorescenceType === 'solitary' && cfg.prostrate > 0.35 && cfg.fruitScale > 0.08 ? cfg.fruitScale * 2.3 : 0;
      const maxS = biasH || restGap > 0 || recOn ? Infinity : maxS0;
      const tgtOrd = Math.max(0, effMaxOrd - 1);
      // Sites are chosen on the mature plant, so they are the same at every age; each
      // remembers its axis (below, the plant at the age keeps those already formed)
      for (const br of matureList) { br.nodesA = br.nodes; br.childrenA = br.children; br.nodes = br.nodesM; br.children = br.childrenM; }
      const push0 = sites.push;
      let curBr = null;
      sites.push = function (st) { st.br = curBr; st.axisN = curBr.nodesM; return push0.call(this, st); };
      for (const br of matureList) {
        curBr = br;
        if (sites.length >= maxS || br.nodes.length < 2) continue;
        reproRNG.s = hash32(br.seed, 0x666c77) || 1;   // its own draws
        if (cfg.inflPos === 'cauliflorous' && br.order === 0) {
          for (let i = 2; i < br.nodes.length - 1; i += 2) if (sites.length < maxS && reproRNG.next() < 0.48) {
            const nd = br.nodes[i], rad = V3.rotAxis(nd.normal, nd.dir, reproRNG.range(0, 6.28));
            sites.push({ pos: V3.addS(nd.pos, rad, nd.radius * 0.95), dir: rad, wind: nd.wind, order: 0.8, ao: nd.ao, nd });
          }
        } else if (cfg.inflPos === 'axillary') {
          const prob = cfg.prostrate > 0.35 ? 0.55 : (cfg.inflorescenceType === 'panicle' ? 0.45 : 0.72);
          for (const ch of br.children) if (sites.length < maxS && (reproRNG.next() < prob || recOn)) {   // (the reference tree: every place a cluster's template could offer)
            const nd = br.nodes[ch.nodeIdx], rad = V3.rotAxis(nd.normal, nd.dir, reproRNG.range(0, 6.28));
            sites.push({ pos: V3.addS(nd.pos, rad, nd.radius * 0.9), dir: V3.norm(V3.add(V3.scale(rad, 0.75), V3.scale(nd.dir, 0.25))), wind: nd.wind, order: br.order + 0.8, ao: nd.ao, nd });
          }
        } else if (br.order >= Math.max(0, tgtOrd - 1) && (reproRNG.next() < cfg.apexFlowerProb || recOn)) {
          if (cfg.inflorescenceType === 'strobilus') {
            const nd = br.nodes[Math.floor(br.nodes.length * 0.68)];
            sites.push({ pos: nd.pos, dir: nd.dir, wind: nd.wind, order: br.order + 0.8, ao: nd.ao, nd });
            continue;
          }
          // Terminal: on the apex's dome (it was the axis centre, buried in thick stems).
          // flowersPerApex > 1 rings them round the dome's shoulder, on the rib crests
          // of a ribbed stem.
          const nd = br.nodes[br.nodes.length - 1];
          const capLen = nd.radius * (isRibbed ? 0.95 : 0.65);
          const nF = Math.max(1, Math.round(cfg.flowersPerApex));
          if (nF === 1) {
            // apexFlowerTiltDeg: a lone terminal flower or head turned off the axis toward
            // one side (then its stalk's weight can nod it: a vertical stalk can't bend)
            let fd = nd.dir;
            if (cfg.apexFlowerTiltDeg > 0) {
              const tAx = V3.rotAxis(nd.normal, nd.dir, reproRNG.range(0, Math.PI * 2));
              fd = V3.norm(V3.rotAxis(nd.dir, tAx, deg2rad(cfg.apexFlowerTiltDeg)));
            }
            sites.push({ pos: V3.addS(nd.pos, nd.dir, capLen), dir: fd, wind: nd.wind, order: br.order + 0.8, ao: nd.ao, nd,
              stem: { pos: nd.pos, dir: nd.dir, r: nd.radius } });
          } else {
            const phi = deg2rad(cfg.apexFlowerAngleDeg), az0 = reproRNG.range(0, Math.PI * 2);
            for (let f = 0; f < nF && sites.length < maxS; f++) {
              let a = az0 + (f / nF) * Math.PI * 2 + reproRNG.signed() * (Math.PI / nF) * 0.5;
              if (isRibbed) a = (Math.round((a / (Math.PI * 2)) * cfg.ribCount) / cfg.ribCount) * Math.PI * 2;
              const rad = V3.rotAxis(nd.normal, nd.dir, a);
              // A point on the dome at polar angle phi, and the dome's normal there
              const pos = V3.add(V3.addS(nd.pos, nd.dir, Math.cos(phi) * capLen), V3.scale(rad, Math.sin(phi) * nd.radius));
              const dir = V3.norm(V3.add(V3.scale(nd.dir, Math.cos(phi)), V3.scale(rad, Math.sin(phi))));
              sites.push({ pos, dir, wind: nd.wind, order: br.order + 0.8, ao: nd.ao, nd });
            }
          }
        }
      }
      // the reference tree's candidates on its clusters, where they are at its age (a
      // node formed: its own place; the apex's bud: on the tip)
      if (recOn) {
        siteCands = [];
        const shownC = new Set(branches);
        for (const st of sites) {
          const br = st.br;
          if (!br || !br.inCluster || !shownC.has(br)) continue;
          const NM = br.nodesM;
          let bi = 0, bd = Infinity;
          for (let i = 0; i < NM.length; i++) { const dd = V3.len(V3.sub(NM[i].pos, st.pos)); if (dd < bd) { bd = dd; bi = i; } }
          if (NM[bi].t > A && bi !== NM.length - 1) continue;
          const tipN = br.nodesA[br.nodesA.length - 1];
          siteCands.push(NM[bi].t > A ? { ...st, pos: V3.add(tipN.pos, V3.sub(st.pos, NM[bi].pos)), ao: tipN.ao } : st);
        }
        if (sites.length > maxS0 && !biasH && !(restGap > 0)) sites.length = maxS0;   // (its own pick as before)
      }
      // A younger plant's sites are drawn from the crown it has: candidates on axes or
      // nodes it has yet to grow go first, and the height rules below use where the rest
      // are now (they were drawn from the mature crown, whose top a young tree lacks,
      // so a young spruce had no cones)
      if (A < Y - 1e-9) {
        const shownA = new Set(branches);
        let w0 = 0;
        for (const st of sites) {
          const br = st.br;
          if (!br || !shownA.has(br)) continue;
          const NM = br.nodesM, NA = br.nodesA;
          let bi = 0, bd = Infinity;
          for (let i = 0; i < NM.length; i++) { const dd = V3.len(V3.sub(NM[i].pos, st.pos)); if (dd < bd) { bd = dd; bi = i; } }
          if (NM[bi].t > A && bi !== NM.length - 1) continue;
          st.hA = NM[bi].t > A ? heightOf(V3.add(NA[NA.length - 1].pos, V3.sub(st.pos, NM[bi].pos))) : heightOf(st.pos);
          sites[w0++] = st;
        }
        sites.length = w0;
      }
      const siteH = (st) => st.hA !== undefined ? st.hA : heightOf(st.pos);
      // inflHeightMin (0-1): no sites below this fraction of the way up the candidates'
      // height range (seed cones only in the top of a spruce's crown)
      if (cfg.inflHeightMin > 0 && sites.length > 0) {
        let h0 = Infinity, h1 = -Infinity;
        for (const st of sites) { const h = siteH(st); h0 = Math.min(h0, h); h1 = Math.max(h1, h); }
        const cut = h0 + clamp(cfg.inflHeightMin, 0, 0.95) * (h1 - h0);
        const kept = sites.filter(st => siteH(st) >= cut);
        sites.length = 0;
        for (const st of kept) push0.call(sites, st);
      }
      if (biasH && sites.length > maxS0) {
        let h0 = Infinity, h1 = -Infinity;
        for (const st of sites) { const h = siteH(st); h0 = Math.min(h0, h); h1 = Math.max(h1, h); }
        const k = 4 * clamp(cfg.inflHeightBias, -1, 1), span = Math.max(1e-6, h1 - h0);
        // Weighted sampling without replacement: key u^(1/w), keep the largest
        const keyed = sites.map((st, i) => ({ st, i, key: Math.log(Math.max(1e-12, reproRNG.next())) / Math.exp(k * (siteH(st) - h0) / span) }));
        keyed.sort((a, b) => b.key - a.key || a.i - b.i);
        const keep = keyed.slice(0, maxS0).sort((a, b) => a.i - b.i);
        sites.length = 0;
        for (const e of keep) push0.call(sites, e.st);   // (the plain push: each keeps its own axis)
      }
      if (restGap > 0) {
        const order = sites.map((st, i) => ({ st, key: hash32(cfg.seed, i, 0x72657374) }));
        order.sort((a, b) => a.key - b.key);
        const keep = [];
        for (const e of order) {
          if (keep.length >= maxS0) break;
          if (keep.every(k => V3.len(V3.sub(k.pos, e.st.pos)) > restGap)) keep.push(e.st);
        }
        sites.length = 0;
        for (const st of keep) push0.call(sites, st);
      }
      sites.push = push0;
      for (const br of matureList) { br.nodes = br.nodesA; br.children = br.childrenA; }
      // At the age: a site shows once its node has formed on an axis the plant has; one
      // at the axis's apex rides on the growing tip. Each keys its onset by axis and node.
      const shownSet = new Set(branches), nOn = new Map();
      let w = 0;
      for (const st of sites) {
        const br = st.br;
        if (!br || !shownSet.has(br)) continue;
        const NM = br.nodesM;
        let bi = 0, bd = Infinity;
        for (let i = 0; i < NM.length; i++) { const dd = V3.len(V3.sub(NM[i].pos, st.pos)); if (dd < bd) { bd = dd; bi = i; } }
        if (NM[bi].t > A) {
          if (bi !== NM.length - 1) continue;   // its bud not yet formed
          const tipN = br.nodes[br.nodes.length - 1];
          st.pos = V3.add(tipN.pos, V3.sub(st.pos, NM[bi].pos));
          st.ao = tipN.ao;
        }
        // (counted per node, not per axis: the same key at every age, whichever of the
        // axis's other sites an age keeps; growth playback)
        const nk = br.seed + ':' + bi, m = nOn.get(nk) || 0; nOn.set(nk, m + 1);
        st.ph = hash32(br.seed, bi, m, 0x7068) / 4294967296 * 2 - 1;
        st.uid = hash32(br.seed, bi, m, 0x756e);
        st.key = hash32(br.seed, bi, m, 0x666b) / 4294967296;
        // (one at the axis's apex is there from the axis's start, riding its growing tip
        // until it forms: anchored to the axis's tube)
        const apex = bi === NM.length - 1 && !br.inCluster && br.tubeI !== undefined;
        st.appear = Math.max(apex ? axisI(br)[0] : formedI(NM[bi])[0], (0.45 + 0.25 * st.key) * Y);
        if (apex) st.anchorTube = br.tubeI;
        st.bi = bi;
        sites[w++] = st;
      }
      sites.length = w;
    } else {
      // Physical floral culms connecting ground/water crown to grass plumes, lotus blooms, or bolting rosettes
      const culms = meristem === 'caespitose_tussock' ? 6 : (waterY > 0.05 ? 3 : 1);
      for (let c = 0; c < culms; c++) {
        const a = (c / culms) * Math.PI * 2 + reproRNG.signed() * 0.35;
        const rb = cfg.crownRadius * reproRNG.range(0.05, 0.55);
        const radSub = V3.add(V3.scale(sideAxisX, Math.cos(a)), V3.scale(sideAxisZ, Math.sin(a)));
        const p0 = V3.addS(V3.scale(radSub, rb), upAxis, 0.01);
        // Over water the flowers stand above the emergent leaves (which reach up to 0.55
        // of a leaf's length over the surface), or just clear of floating ones
        const baseH = waterY > 0.05
          ? waterY + (cfg.buoyancy <= 0.2 ? effLeafSz * reproRNG.range(0.6, 0.95) : 0.36 + reproRNG.range(0, 0.18))
          : effLeafSz * reproRNG.range(0.95, 1.32);
        const lean = culms > 1 ? reproRNG.range(0.14, 0.34) : 0.08;
        const targetUp = waterY > 0.05 ? [0, 1, 0] : upAxis;
        const p1 = V3.add(p0, V3.add(V3.scale(targetUp, baseH), V3.scale(radSub, baseH * lean)));
        // (rooted at the crown: no sway at its foot, more toward its top; the flowers it
        // carries take on from its top)
        const ph = reproRNG.range(0, 6.28), w = [Math.min(1, 0.6 * V3.len(V3.sub(p1, p0))), 0.48, ph];
        const onKey = hash32(cfg.seed, c, 0x636c6d) / 4294967296;
        if (onKey >= flowerOn) continue;   // not flowering yet
        repro.anchor = { p: p0, w: [0, 0.48, ph], k: 0.6 };
        emitStalk(p0, p1, 0.012, 0.006, V3.lerp(hexRgb(cfg.stalkColor), [1, 1, 1], 0.08), w, 1.2, 0.92, 0.12);
        repro.anchor = null;
        sites.push({ pos: p1, dir: V3.norm(V3.sub(p1, p0)), wind: w, order: 1.5, ao: 0.95, hasCulm: true, appear: (0.45 + 0.25 * onKey) * Y });
      }
    }

    // Past the onset, a site flowers once flowerOn passes its own key
    if (flowerOn < 1) {
      let w = 0;
      for (const st of sites) {
        if (st.hasCulm) { sites[w++] = st; continue; }
        const q = st.pos, key = st.key != null ? st.key : hash32(cfg.seed, w, 0x666b) / 4294967296;
        if (key < flowerOn) sites[w++] = st;
      }
      sites.length = w;
    }

    // A site's place a year back: on the same axis at the node formed about a year
    // before its own (0.5 to 1.5 years), turned about the axis by the golden angle
    // (another axil), offsets scaled with the older, thicker wood. An axis less than
    // 1.5 years old there (or one whose whole life is a year: yearsToMaturity 1, a
    // palm's trunk), the node below; none (a culm), the site itself
    const lastYearSite = (st) => {
      if (st.ly) return st.ly;   // (a site on a cluster: its template's)
      const nd = st.nd, N = st.axisN;
      if (!nd || !N || !N.length || st.hasCulm) return st;
      let p = null;
      if (nd.t - N[0].t >= 1.5) {
        for (const q of N) if (q.t <= nd.t - 0.5 && q.t >= nd.t - 1.5 && (!p || Math.abs(q.t - nd.t + 1) < Math.abs(p.t - nd.t + 1))) p = q;
      }
      if (!p) { const i = N.indexOf(nd); p = i > 0 ? N[i - 1] : null; }
      if (!p) return st;
      // at least a fruit's length (and a tenth) back, so last year's doesn't sit in
      // this year's (a cone on its own shoot's line)
      for (let i = N.indexOf(p); i > 0 && V3.len(V3.sub(p.pos, nd.pos)) < fruitLen * 1.1; ) p = N[--i];
      // the rotation taking nd's frame to p's, then the golden angle about p's axis
      const ax = V3.cross(nd.dir, p.dir), sa = V3.len(ax), ca = clamp(V3.dot(nd.dir, p.dir), -1, 1);
      const turn = (v) => V3.rotAxis(sa > 1e-9 ? V3.rotAxis(v, V3.scale(ax, 1 / sa), Math.atan2(sa, ca)) : v, p.dir, 2.39996);
      const k = p.radius / Math.max(1e-9, nd.radius);
      const at = (q) => V3.add(p.pos, V3.scale(turn(V3.sub(q, nd.pos)), k));
      return { ...st, pos: at(st.pos), dir: V3.norm(turn(st.dir)), wind: p.wind, ao: p.ao,
        ...(st.stem ? { stem: { pos: at(st.stem.pos), dir: V3.norm(turn(st.stem.dir)), r: st.stem.r * k } } : {}) };
    };
    if (siteCands) siteCands = siteCands.map(st => ({ root: st.br.clusterRoot, site: st, ly: lastYearSite(st) }));
    // A site on a twig that a cluster replaced goes on the nearest of that cluster's
    // template's sites (not yet taken), in the cluster's frame: so it hangs from wood
    // that is drawn. A template without one drops it (the plant's count, its times and
    // last year's place stay the template's)
    if (placed) for (const site of sites) {
      const root = site.br && site.br.inCluster ? site.br.clusterRoot : null;
      const inst = root && root.cluster.inst;
      if (!inst) continue;
      const cands = inst.t.sites || [], used = inst.used || (inst.used = new Set());
      const q = inst.local(site.pos);
      let best = -1, bd = Infinity;
      for (let i = 0; i < cands.length; i++) if (!used.has(i)) { const d = V3.len(V3.sub(cands[i].site.pos, q)); if (d < bd) { bd = d; best = i; } }
      if (best < 0) { site.drop = true; placed.diag.sitesDropped++; continue; }
      used.add(best);
      placed.diag.sitesMoved++; placed.diag.siteMove.push(bd * inst.sc);
      const w = inst.wind0, put = (c) => ({ pos: inst.world(c.pos), dir: V3.norm(inst.dir(c.dir)), wind: [w[0], c.wind[1], w[2]], order: c.order, ao: c.ao,
        ...(c.stem ? { stem: { pos: inst.world(c.stem.pos), dir: V3.norm(inst.dir(c.stem.dir)), r: c.stem.r * inst.sc } } : {}) });
      Object.assign(site, put(cands[best].site), { nd: null, axisN: null, ly: put(cands[best].ly) });
    }
    // what a site rides on: the node of its axis nearest it, or for a site on a twig
    // cluster the node the cluster grows from, moved as the cluster's base is (`at`: a
    // cluster instance only moves, it doesn't turn, so what it bears moves with it)
    const clusterCars = new Map();
    const siteCarrier = (st) => {
      const br = st.br;
      if (!br) return null;
      if (br.inCluster && placed) {
        const root = br.clusterRoot;
        if (!root.parentBr) return null;
        if (!clusterCars.has(root)) clusterCars.set(root, { nd: root.parentBr.nodes[root.parentIdx], at: root.cluster.p0 });
        return clusterCars.get(root);
      }
      let best = null, bd = Infinity;
      for (const nd of br.nodes) { const d = V3.len(V3.sub(nd.pos, st.pos)); if (d < bd) { bd = d; best = nd; } }
      return best;
    };
    // phenologySpread: each site's own stage about the plant's (asynchronous flowering:
    // buds, open flowers and fruit at once). Its own stream, so 0 changes nothing.
    const phRNG = new PRNG(hash32(cfg.seed, 0x7068656e));
    for (const [siteIdx, site] of sites.entries()) {
      // (the site's offset before the clamp: an instance's timeline is the same whatever
      // stage the plant is built at)
      // (a site on an axis by its own draw, the same at every age; others in site order)
      const dph = cfg.phenologySpread > 0 ? (site.ph !== undefined ? site.ph : phRNG.signed()) * cfg.phenologySpread : 0;
      if (site.drop) continue;   // (after its draw: the other sites keep theirs)
      // an inflorescence sways from where it is borne, more the farther out (0.6 a metre)
      repro.anchor = wood.anchor = { p: site.pos, w: site.wind, k: 0.6 };
      {
        // every part full size, on its site's times (its own stage; each cycle); the
        // stalks growing from the site
        reproAppear = clamp(site.appear || 0, 0, A);
        siteSeed = site.uid !== undefined ? site.uid : hash32(cfg.seed, siteIdx, 0x756e); unitSerial = 0; organSerial = 0;
        const anchorT = site.anchorTube !== undefined && !site.ly ? site.anchorTube : -1;
        for (const cyc of cycles) {
          tagInst('F' + (site.br ? site.br.seed + ':' + site.bi : site.tagK !== undefined ? 'r' + site.tagK : 'c') + ':' + (site.tagK !== undefined ? '' : site.dir.map(v => Math.round(v * 20)).join(',')) + ':' + cyc);
          siteShift = PY.spread(dph) + cyc;
          const st = shifted(TL.stalk);
          if (st[3] <= 0 || st[0] >= 1) continue;   // (the whole cycle outside the year)
          // last year's on last year's growth (a two-year cone a year back along its
          // shoot, a palm's older bunch lower on the trunk); this year's and next
          // year's buds on this year's
          const cs = cyc < 0 ? lastYearSite(site) : site;
          // (last year's: on older wood, still; a rosette's, under its crown, rides the tip too)
          reproAnchor = cyc < 0 && site.tagK === undefined ? -1 : anchorT;
          repro.anchor = wood.anchor = { p: cs.pos, w: cs.wind, k: 0.6 }; siteAnchor = repro.anchor;
          repro.tlNow = st; repro.orgNow = cs.pos;
          setCar(siteCarrier(cs));
          buildScaffold(cs, 1, 1, 0);
          setCar(null);
          repro.tlNow = null; repro.orgNow = null;
        }
        siteShift = 0; siteAnchor = null;
      }
      repro.anchor = wood.anchor = null;
    }
  }

  // ---- THE CROP'S WEIGHT: THE BEND UNDER FULL CROP ----
  // Every hanging fruit at full size pulls down with m g at its place. A node's moment
  // is that of the fruit beyond it (on its axis further out and on the axes it bears);
  // its segment bends by M / (E pi r^4 / 4) per metre about the moment (the wind pass's
  // beam and modulus), and every point beyond turns with it: a node keeps the turn Om
  // summed from the base and C (the sum of each turn about its own joint), so a point p
  // riding on it moves by Om x p - C. Small turns (each axis capped at 0.6 rad); a
  // support holds its nodes. The live bend is this scaled by the crop's weight at the
  // season (cropLoad).
  const loadBend = (() => {
    if (!loads.length || !(cfg.gravity > 0)) return null;
    const at = new Map();
    for (const L of loads) {
      const F = V3.scale(gravDir, L.m * cfg.gravity), key = L.car.at ? L.car.nd : L.car;
      const q = at.get(key) || { A: [0, 0, 0], B: [0, 0, 0] };
      q.A = V3.add(q.A, V3.cross(L.p, F)); q.B = V3.add(q.B, F);
      at.set(key, q);
    }
    const live = new Set(branches), sums = new Map();
    for (let bi = branches.length - 1; bi >= 0; bi--) {
      const br = branches[bi], n = br.nodes.length, A = new Array(n), B = new Array(n);
      const kids = new Map();
      for (const ch of br.children) if (live.has(ch.branch) && sums.has(ch.branch)) {
        const k = sums.get(ch.branch), i = Math.min(n - 1, ch.nodeIdx);
        const q = kids.get(i) || { A: [0, 0, 0], B: [0, 0, 0] };
        q.A = V3.add(q.A, k.A[0]); q.B = V3.add(q.B, k.B[0]); kids.set(i, q);
      }
      let sA = [0, 0, 0], sB = [0, 0, 0];
      for (let i = n - 1; i >= 0; i--) {
        const q = at.get(br.nodes[i]), k = kids.get(i);
        if (q) { sA = V3.add(sA, q.A); sB = V3.add(sB, q.B); }
        if (k) { sA = V3.add(sA, k.A); sB = V3.add(sB, k.B); }
        A[i] = sA; B[i] = sB;
      }
      sums.set(br, { A, B });
    }
    // The set the past crops left (ls, as lb): wood under a crop year after year creeps
    // and is thickened in its bent shape, so it keeps part of the bend: of each
    // segment's own turn, CROP_SET_MAX x (1 - exp(-n / CROP_SET_YEARS)), n the crops its
    // wood has carried (the years since it formed, from the first flowering at 0.45 of
    // maturity). An estimate; it grows with the age and is the same all year.
    const setShare = (nd) => { const n = Math.max(0, A - Math.max(nd.t || 0, 0.45 * Y)); return CROP_SET_MAX * (1 - Math.exp(-n / CROP_SET_YEARS)); };
    // Each node's move as a rigid motion (R, t: p -> R p + t), the turns of the segments
    // below it chained outward, each about its own node: no stretch however far it turns.
    // ls: the set; lb: under the full crop (the set and the crop's own turn)
    const ID = { R: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: [0, 0, 0] };
    const turnAbout = (T, d, x) => {
      const a = V3.len(d);
      if (a < 1e-12) return T;
      const k = V3.scale(d, 1 / a), c = Math.cos(a), sn = Math.sin(a), v = 1 - c;
      const Rd = [c + k[0] * k[0] * v, k[0] * k[1] * v - k[2] * sn, k[0] * k[2] * v + k[1] * sn,
        k[1] * k[0] * v + k[2] * sn, c + k[1] * k[1] * v, k[1] * k[2] * v - k[0] * sn,
        k[2] * k[0] * v - k[1] * sn, k[2] * k[1] * v + k[0] * sn, c + k[2] * k[2] * v];
      const R = T.R, RR = new Array(9);
      for (let r = 0; r < 3; r++) for (let q = 0; q < 3; q++) RR[r * 3 + q] = R[r * 3] * Rd[q] + R[r * 3 + 1] * Rd[3 + q] + R[r * 3 + 2] * Rd[6 + q];
      const xr = V3.sub(x, mulR(Rd, x));
      return { R: RR, t: V3.add(mulR(R, xr), T.t) };
    };
    let maxTurn = 0;
    for (const br of branches) {
      const c = OC(SO(br)), E = Math.max(1e6, c.stemModulusGPa * 1e9 * gmE), S = sums.get(br);
      let Om = [0, 0, 0], TF = ID, TS = ID;
      if (br.parentBr && br.parentBr.nodes[br.parentIdx].lb) {
        const pn = br.parentBr.nodes[br.parentIdx];
        Om = pn.lbOm; TF = pn.lb; TS = pn.ls;
      }
      for (let i = 0; i < br.nodes.length; i++) {
        const nd = br.nodes[i];
        if (nd.supported) { Om = [0, 0, 0]; TF = ID; TS = ID; }
        nd.lb = TF; nd.ls = TS; nd.lbOm = Om;
        if (i + 1 >= br.nodes.length) break;
        // (the segment to the next node carries what is beyond it: from that node on)
        const x = nd.pos, M = V3.sub(S.A[i + 1], V3.cross(x, S.B[i + 1]));
        const Mp = V3.sub(M, V3.scale(nd.dir, V3.dot(M, nd.dir)));   // (twist left out)
        const r = Math.max(1e-4, nd.radius), segL = V3.len(V3.sub(br.nodes[i + 1].pos, x));
        let d = V3.scale(Mp, segL / (E * Math.PI * r * r * r * r / 4));
        const now = V3.len(Om), dl = V3.len(d);
        if (now + dl > 0.6) d = V3.scale(d, Math.max(0, 0.6 - now) / Math.max(1e-12, dl));
        Om = V3.add(Om, d);
        const sh = setShare(nd);
        TS = turnAbout(TS, V3.scale(d, sh), x); TF = turnAbout(TF, V3.scale(d, 1 + sh), x);
        maxTurn = Math.max(maxTurn, V3.len(Om));
      }
    }
    return { maxTurn };
  })();
  // The bend, from the shape as grown: every vertex and instance moved by its carrier's
  // set (built in, before the colliders and anything measured from the shape), and its
  // further move under the full crop kept (lo, the live bend). A cluster moves as its
  // base does (car.at); a point above the ground stops where its path meets it (a
  // loaded low branch comes to rest there)
  // A point along a branch moves as the wood there does: between its segment's two
  // nodes' moves by where it lies along it (the tube between two rings is so drawn).
  // A carrier node stands for its branch near it (the segments either side of it).
  const nodeAt = new Map();
  if (loadBend) for (const br of branches) br.nodes.forEach((nd, i) => nodeAt.set(nd, { br, i }));
  const alongBranch = (br, i0, i1, p) => {
    const N = br.nodes;
    if (N.length < 2) return { a: N[0], b: N[0], u: 0 };
    let best = null, bd = Infinity, bj = -1;
    const j0 = Math.max(0, i0), j1 = Math.min(N.length - 1, i1);
    for (let j = j0; j < j1; j++) {
      const x = N[j].pos, e0 = N[j + 1].pos[0] - x[0], e1 = N[j + 1].pos[1] - x[1], e2 = N[j + 1].pos[2] - x[2];
      const ee = e0 * e0 + e1 * e1 + e2 * e2, q0 = p[0] - x[0], q1 = p[1] - x[1], q2 = p[2] - x[2];
      const u = ee > 0 ? clamp((q0 * e0 + q1 * e1 + q2 * e2) / ee, 0, 1) : 0;
      const r0 = q0 - e0 * u, r1 = q1 - e1 * u, r2 = q2 - e2 * u, dd = r0 * r0 + r1 * r1 + r2 * r2;
      if (dd < bd) { bd = dd; bj = j; best = { a: N[j], b: N[j + 1], u }; }
    }
    if (best) best.j = bj; best && (best.edge = (bj === j0 && best.u === 0 && j0 > 0) || (bj === j1 - 1 && best.u === 1 && j1 < N.length - 1));
    return best;
  };
  // (foliage on a branch: its vertices come leaf by leaf, so looked for first near the
  // last one's segment, and along the whole branch when that lands on the window's edge)
  const lastSeg = new Map();
  const onBranch = (br, p) => {
    const h = lastSeg.get(br);
    let seg = h != null ? alongBranch(br, h - 2, h + 3, p) : null;
    if (!seg || seg.edge) seg = alongBranch(br, 0, br.nodes.length, p);
    if (seg) lastSeg.set(br, seg.j);
    return seg;
  };
  const held = (p, to, floor = 0) => {   // (stops where its path meets the ground, or the floor)
    const hp = heightOf(p), ht = heightOf(to);
    return ht < floor && hp >= floor ? V3.add(p, V3.scale(V3.sub(to, p), (hp - floor) / (hp - ht))) : to;
  };
  const bendOf = (car, p, floor = 0) => {
    if (!car) return null;
    let seg;
    if (car.at) seg = car.nd.lb ? { a: car.nd, b: car.nd, u: 0 } : null;
    else if (car.nodes) seg = onBranch(car, p);
    else { const w = nodeAt.get(car); seg = w ? alongBranch(w.br, w.i - 1, w.i + 1, p) : null; }
    if (!seg || !seg.a.lb) return null;
    // (in scalars: run for every vertex of the plant)
    const q = car.at || p, q0 = q[0], q1 = q[1], q2 = q[2], u = seg.u, v = 1 - u;
    const moved = (A, B) => {
      const RA = A.R, RB = B.R, tA = A.t, tB = B.t;
      return [
        p[0] + v * (RA[0] * q0 + RA[1] * q1 + RA[2] * q2 + tA[0]) + u * (RB[0] * q0 + RB[1] * q1 + RB[2] * q2 + tB[0]) - q0,
        p[1] + v * (RA[3] * q0 + RA[4] * q1 + RA[5] * q2 + tA[1]) + u * (RB[3] * q0 + RB[4] * q1 + RB[5] * q2 + tB[1]) - q1,
        p[2] + v * (RA[6] * q0 + RA[7] * q1 + RA[8] * q2 + tA[2]) + u * (RB[6] * q0 + RB[7] * q1 + RB[8] * q2 + tB[2]) - q2];
    };
    const s = held(p, moved(seg.a.ls, seg.b.ls), floor), f = held(p, moved(seg.a.lb, seg.b.lb), floor);
    return { s, lo: [f[0] - s[0], f[1] - s[1], f[2] - s[2]] };
  };
  if (loadBend) {
    for (const b of [wood, leaves, repro]) {
      const runs = b.carRuns || [], lo = new Array(b.count * 3).fill(0);
      for (let r = 0; r < runs.length; r++) {
        const end = r + 1 < runs.length ? runs[r + 1].v : b.count;
        if (runs[r].car) for (let v = runs[r].v; v < end; v++) {
          const m = bendOf(runs[r].car, sl3(b.pos, v)), mO = b.org ? bendOf(runs[r].car, sl3(b.org, v)) : null;   // (a growth origin by its own place)
          if (m) for (let a = 0; a < 3; a++) { b.pos[v * 3 + a] = m.s[a]; lo[v * 3 + a] = m.lo[a]; }
          if (mO) for (let a = 0; a < 3; a++) b.org[v * 3 + a] = mO.s[a];
        }
      }
      b.lo = lo;
    }
    // the tubes: a point moves as its node (the set past crops left now; lo under the full crop)
    {
      const P = tubes.points, lo = new Float32Array(tubePointNode.length * 3);
      let any = false;
      const apply = (X, p) => [X.R[0] * p[0] + X.R[1] * p[1] + X.R[2] * p[2] + X.t[0], X.R[3] * p[0] + X.R[4] * p[1] + X.R[5] * p[2] + X.t[1], X.R[6] * p[0] + X.R[7] * p[1] + X.R[8] * p[2] + X.t[2]];
      for (let j = 0; j < tubePointNode.length; j++) {
        const nd = tubePointNode[j];
        if (!nd || !nd.lb || !nd.ls) continue;
        const o = j * TUBE_POINT_STRIDE, p = [P[o], P[o + 1], P[o + 2]], n = [P[o + 3], P[o + 4], P[o + 5]];
        const sp = held(p, apply(nd.ls, p)), fp = held(p, apply(nd.lb, p));
        const R = nd.ls.R, rn = V3.norm([R[0] * n[0] + R[1] * n[1] + R[2] * n[2], R[3] * n[0] + R[4] * n[1] + R[5] * n[2], R[6] * n[0] + R[7] * n[1] + R[8] * n[2]]);
        for (let a = 0; a < 3; a++) { P[o + a] = sp[a]; P[o + 3 + a] = rn[a]; lo[j * 3 + a] = fp[a] - sp[a]; if (lo[j * 3 + a] !== 0) any = true; }
      }
      if (any) tubes.lo = lo;
    }
    const instSets = [...leafSets, ...Object.values(organSets), ...(placed ? placed.clusterSets : [])];
    for (const st of instSets) {
      st.lo = new Array(st.n * 3).fill(0);
      // (an instance only moves, so its origin stops where its lowest point would meet the
      // ground: the corners of its shape's box, through its axes)
      const tp = st.tmpl && st.tmpl.pos, lo3 = [Infinity, Infinity, Infinity], hi3 = [-Infinity, -Infinity, -Infinity];
      if (tp) for (let i = 0; i < tp.length; i += 3) for (let a = 0; a < 3; a++) { lo3[a] = Math.min(lo3[a], tp[i + a]); hi3[a] = Math.max(hi3[a], tp[i + a]); }
      for (let j = 0; j < st.n; j++) {
        const o = j * LEAF_INST_STRIDE, pj = [st.inst[o], st.inst[o + 1], st.inst[o + 2]];
        let floor = 0;
        if (tp && tp.length) {
          const hx = heightOf([st.inst[o + 3], st.inst[o + 4], st.inst[o + 5]]), hy = heightOf([st.inst[o + 6], st.inst[o + 7], st.inst[o + 8]]), hz = heightOf([st.inst[o + 9], st.inst[o + 10], st.inst[o + 11]]);
          const reach = Math.min(hx * lo3[0], hx * hi3[0]) + Math.min(hy * lo3[1], hy * hi3[1]) + Math.min(hz * lo3[2], hz * hi3[2]);
          floor = clamp(-reach, 0, Math.max(0, heightOf(pj)));
        }
        // (one gone by the age isn't bent: nor does it move the carrier search, onBranch)
        const m = st.car && !(st.life && st.life[2 * j + 1] <= A) ? bendOf(st.car[j], pj, floor) : null;
        if (m) for (let a = 0; a < 3; a++) { st.inst[o + a] = m.s[a]; st.lo[j * 3 + a] = m.lo[a]; }
      }
    }
    // axis organs (leaves, tendrils; not one gone by the age, as an instance): their
    // base's segment and its transforms (bendMesh)
    // nodes round its base (bendMesh: the window the build looks in first)
    const nodeBend = (nd) => nd.lb && nd.ls ? [...nd.pos, ...nd.ls.R, ...nd.ls.t, ...nd.lb.R, ...nd.lb.t] : [...nd.pos, ...new Array(24).fill(NaN)];
    for (const os of bladeOrgans) if (os.axis) for (const o of os.organs) {
      const car = organCar.get(o);
      if (!car || !car.nodes || (o.life && o.life[1] <= A)) continue;
      const seg = onBranch(car, os.kind === 'tendril' ? o.pos : o.rk ? organBase(os, o, age) : o.base[0]);
      if (!seg || !seg.a.lb) continue;
      const N = car.nodes, j0 = Math.max(0, seg.j - 2), j1 = Math.min(N.length - 1, seg.j + 3);
      o.bend = [];
      for (let j = j0; j <= j1; j++) o.bend.push(...nodeBend(N[j]));
    }
  }

  // Optional Subterranean Storage Organ (Taproot using Universal Pericarp)
  if (cfg.subterranean === 'taproot') {
    emitPericarp([0, 0.01, 0], s_g > 0.05 ? gravDir : V3.norm([0.25, -0.85, 0.2]), {
      maxR: Math.max(0.055, cfg.fruitScale * 1.4), elong: Math.max(1.2, cfg.fruitElongation),
      peak: 0.22, taper: Math.max(0.65, cfg.fruitTaper), ribK: Math.round(cfg.fruitRibCount),
      ribD: cfg.fruitRibDepth, fGrav: 0.65, fCurve: 0.12, noCalyx: true
    }, colMat, [0, 0, 0], 0, 0.75);
  }


  // Compute simple trunk/bounding collider proxy
  let maxY = 0.5, maxR = 0.2;
  for (let i = 0; i < wood.pos.length; i += 3) {
    maxY = Math.max(maxY, wood.pos[i + 1]);
    maxR = Math.max(maxR, Math.hypot(wood.pos[i], wood.pos[i + 2]));
  }
  if (placed) for (const st of placed.clusterSets) {
    for (let j = 0; j < st.n; j++) {
      const o = j * LEAF_INST_STRIDE, I = st.inst, sc = Math.hypot(I[o + 3], I[o + 4], I[o + 5]) * st.tmpl.bound;
      maxY = Math.max(maxY, I[o + 1] + sc);
      maxR = Math.max(maxR, Math.hypot(I[o], I[o + 2]) + sc);
    }
  }
  if (wood.count === 0) {
    for (let i = 0; i < leaves.pos.length; i += 3) {
      maxY = Math.max(maxY, leaves.pos[i + 1]);
      maxR = Math.max(maxR, Math.hypot(leaves.pos[i], leaves.pos[i + 2]));
    }
  }
  const isTrunkCap = branches.length > 0 && cfg.stemCount === 1 && effProst < 0.2;
  const collider = isTrunkCap
    ? { type: 'capsule', radius: Math.max(0.12, effR * 1.15), height: Math.min(maxY, effH * 0.85) }
    : { type: 'cylinder', radius: Math.max(0.25, maxR * 0.85), height: maxY };

  // Playback: the instances gone by the age move to st.gone (the same arrays and stride:
  // inst, timeline, life, lo, ids, n), so the set itself is the plant at the age
  for (const st of leafSets) {
    const L = st.life;
    if (!L || !st.n) continue;
    let goneN = 0;
    for (let j = 0; j < st.n; j++) if (L[2 * j + 1] <= A) goneN++;
    if (!goneN) continue;
    const keep = { inst: [], timeline: [], life: [], lo: st.lo ? [] : null, car: st.car ? [] : null, ids: st.ids ? [] : null, n: 0 };
    const gone = { inst: [], timeline: [], life: [], lo: st.lo ? [] : null, ids: st.ids ? [] : null, n: 0 };
    for (let j = 0; j < st.n; j++) {
      const to = L[2 * j + 1] <= A ? gone : keep;
      for (let k = 0; k < LEAF_INST_STRIDE; k++) to.inst.push(st.inst[j * LEAF_INST_STRIDE + k]);
      for (let k = 0; k < 4; k++) to.timeline.push(st.timeline[j * 4 + k]);
      to.life.push(L[2 * j], L[2 * j + 1]);
      if (to.lo) for (let k = 0; k < 3; k++) to.lo.push(st.lo[j * 3 + k]);
      if (to.car) to.car.push(st.car[j]);
      if (to.ids) to.ids.push(st.ids[j]);
      to.n++;
    }
    Object.assign(st, keep);
    if (!keep.car) delete st.car;
    st.gone = gone;
  }
  const sets = leafSets.filter(st => st.n > 0);
  // (sets whose every instance is gone by the age: apart, so the plant at the age is unchanged)
  const goneSets = leafSets.filter(st => !st.n && st.gone && st.gone.n > 0);
  let instTris = 0;
  for (const st of sets) instTris += (st.tmpl.idx.length / 3) * st.n;
  // each plant gets its own copies of the pool's meshes (the output takes them over)
  const clusterSets = placed ? placed.clusterSets.map(st => ({ ...st, tmpl: cloneClusterTemplate(st.tmpl) })) : [];
  for (const st of clusterSets) instTris += ((st.tmpl.wood.idx.length + st.tmpl.levels[0].idx.length) / 3) * st.n;
  const reproSets = Object.values(organSets).filter(st => st.n > 0 && st.tmpl.count > 0);
  for (const st of reproSets) instTris += (st.tmpl.idx.length / 3) * st.n;
  // The crop's bend at every vertex and instance (lo: 3 per vertex or instance, under the
  // full crop), and the crop's weight over the year (64 steps, 0 .. 1 of its full mass):
  // each fruit's mass grows as its size cubed and goes when it falls
  let cropLoad = null;
  if (loadBend) {
    // (kept from the bend above; vertices added since move with nothing)
    for (const b of [wood, leaves, repro]) { const lo = b.lo || []; while (lo.length < b.count * 3) lo.push(0); b.lo = lo; }
    for (const st of [...sets, ...clusterSets, ...reproSets]) { const lo = st.lo || []; while (lo.length < st.n * 3) lo.push(0); st.lo = lo; }
    let total = 0;
    for (const L of loads) total += L.m;
    cropLoad = [];
    for (let k = 0; k < 64; k++) {
      const ph = k / 64;
      let w = 0;
      for (const L of loads) { const sz = reproStage('fruit', L.tl, 0, ph).size; w += L.m * sz * sz * sz; }
      cropLoad.push(total > 0 ? w / total : 0);
    }
  }
  return {
    wood, tubes, leaves, repro, collider, lightDir, leafSets: sets, leafSetsGone: goneSets, clusterSets, reproSets, organSets: bladeOrgans,
    season: cfg.season, // (leaves' colour: spring to summer by 1/2.2 at the default autumn date, scaled with it)
    seasonKeys: [0, cfg.leafAutumnTime * (1 / 2.2) / 0.42, cfg.leafAutumnTime, cfg.leafAutumnTime + 0.36],
    ...(placed ? { clusterDiag: placed.diag } : {}),
    ...(recOn ? { rec: { roots: clusterRoots, leafSets, wood, leaves, siteCands: siteCands || [] } } : {}),
    support: supportMesh(SUP, cfg),
    materials: plantMaterials(cfg),
    ...(cropLoad ? { cropLoad, cropMassKg: loads.reduce((a, L) => a + L.m, 0), cropMaxTurn: loadBend.maxTurn } : {}),
    stats: {
      tris: (wood.idx.length + leaves.idx.length + repro.idx.length) / 3 + instTris + organTris,
      branches: branches.length, leaves: leafCount, ms: performance.now() - t0,
      woodAxes: allStems.filter(br => !skipCluster(br)).length   // (the axes in the wood mesh: tools/tubecheck.js)
    }
  };
}

// Each mesh part's surface (PlantOutput.materials) as a glTF 2.0 material: dielectric
// (metallic 0), the colour per vertex (COLOR_0 times a white baseColorFactor), light
// through thin parts as KHR_materials_diffuse_transmission. Wood and supports are
// closed solids; flowers and fruit are seen from both sides (petals are sheets). The
// lighting is the renderer's: these are only the surface's properties.
function plantMaterials(cfg) {
  // The surface's coverings, botanical, as glTF's layers: hairs (pubescence: trichomes)
  // and a waxy bloom (glaucousness: epicuticular wax crystals) scatter light back at
  // grazing angles, KHR_materials_sheen (hairs silvery and soft, the bloom bluish-white
  // and finer); a smooth cuticle is a clear glossy coat over the colour,
  // KHR_materials_clearcoat. 0 leaves the extension out.
  const m = (name, roughness, doubleSided, transmission, transColor, hairs = 0, bloom = 0, gloss = 0) => {
    const o = { name, pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: clamp(roughness, 0, 1) }, doubleSided, alphaMode: 'OPAQUE' };
    const ext = {}, t = clamp(transmission || 0, 0, 1), h = clamp(hairs || 0, 0, 1), b = clamp(bloom || 0, 0, 1), g = clamp(gloss || 0, 0, 1);
    if (t > 0) ext.KHR_materials_diffuse_transmission = { diffuseTransmissionFactor: t, diffuseTransmissionColorFactor: transColor };
    if (h > 0 || b > 0) {
      const hairC = linRgb(0.86, 0.88, 0.82), bloomC = linRgb(0.72, 0.80, 0.88);
      ext.KHR_materials_sheen = {
        sheenColorFactor: [0, 1, 2].map(k => clamp(hairC[k] * h + bloomC[k] * b * (1 - 0.5 * h), 0, 1)),
        sheenRoughnessFactor: (h * 0.55 + b * 0.35) / (h + b)
      };
    }
    if (g > 0) ext.KHR_materials_clearcoat = { clearcoatFactor: g, clearcoatRoughnessFactor: mix(0.3, 0.06, g) };
    if (Object.keys(ext).length) o.extensions = ext;
    return o;
  };
  return {
    wood: m('wood', cfg.woodRoughness, false, 0),
    leaves: m('leaves', cfg.leafRoughness, !!cfg.leafTwoSided, cfg.leafTranslucency, hexRgb(cfg.leafSubsurfaceColor), cfg.leafPubescence, cfg.leafGlaucousness, cfg.leafCuticleGloss),
    reproductive: m('reproductive', cfg.reproRoughness, true, cfg.reproTranslucency, hexRgb(cfg.reproSubsurfaceColor), 0, cfg.reproBloom, cfg.reproCuticleGloss),
    support: m('support', 0.7, false, 0)
  };
}

// Leaf instances (see generatePlant): the gravity bend in template space, where the
// blade is 1 long along +Z. The centre line turns toward b = (bx, by, 0) through th
// radians over its length, a circular arc: a point at z rotates by th * z about the
// arc's centre, and so does its normal.
const LEAF_INST_STRIDE = 22;
// Tubes (generatePlant's `tubes`): per tube [first point, point count, parent tube (-1:
// none), the parent's point it starts at, death (years; Infinity: never), order, start
// cap, end cap]; per point [x, y, z, frame normal xyz, TUBE_KEYS (time, radius) keys as
// their times (years) then their radii (m), AO, tint, sway, flutter, phase]. The first
// key's time is when the point forms; the radius is linear between keys and held past them.
const TUBE_KEYS = 6;
const TUBE_STRIDE = 8, TUBE_POINT_STRIDE = 6 + 2 * TUBE_KEYS + 5;
const TUBE_AO_K = [1, 2, 4, 6];   // the eighths of the age the bark's light is kept at besides A (TubeSet.aoKeys)
const TUBE_CAP_NONE = 0, TUBE_CAP_FLAT = 1, TUBE_CAP_ROUND = 2;
const TUBE_KEY_TRY = 0.05;     // a fit missing by more is searched for better middle keys (fitKeys)
const TUBE_KEY_SAMPLES = 16;   // radius samples a point's keys are fitted to (denser early)
// TUBE_KEYS keys through samples (xs ascending, rs): the ends, then the sample fitting
// worst (relative to its radius: a thin young stem drawn twice too thick shows) added
// until all are placed; where the worst miss is still over TUBE_KEY_TRY (greedy misses
// knees: flat, then rising), each middle key is moved to where the worst miss is least,
// a few rounds. Linear keys chosen so did best of three fits tried (2026-12-02: chosen by
// absolute miss, or log-linear: tools/tubecheck.js). out: the times, then the radii
function fitKeys(xs, rs, out) {
  const K = TUBE_KEYS;
  // (the radius holds after the last key: where it has stopped growing, the keys can end)
  let n = xs.length;
  while (n > 2 && Math.abs(rs[n - 2] - rs[n - 1]) <= 1e-4 * rs[n - 1]) n--;
  // the worst relative miss of keys (sample indices, ascending, ending at n - 1), stopping
  // once it reaches stop
  const worst = (keep, stop) => {
    let e = 0, q = 0;
    for (let j = 1; j < n - 1; j++) {
      while (q + 2 < keep.length && keep[q + 1] <= j) q++;
      const a = keep[q], b = keep[q + 1];
      if (j === a || j === b) continue;
      const d = xs[b] - xs[a], r = d > 1e-12 ? rs[a] + (rs[b] - rs[a]) * (xs[j] - xs[a]) / d : rs[b];
      e = Math.max(e, Math.abs(r - rs[j]) / Math.max(rs[j], 1e-6));
      if (e >= stop) return e;
    }
    return e;
  };
  const keep = [0, n - 1];
  const at = (x) => {
    let q = 0;
    while (q + 2 < keep.length && xs[keep[q + 1]] <= x) q++;
    const a = keep[q], b = keep[q + 1], d = xs[b] - xs[a];
    return d > 1e-12 ? rs[a] + (rs[b] - rs[a]) * (x - xs[a]) / d : rs[b];
  };
  while (keep.length < K) {
    let we = 0, wj = -1;
    for (let j = 1; j < n - 1; j++) { const e = Math.abs(at(xs[j]) - rs[j]) / Math.max(rs[j], 1e-6); if (e > we) { we = e; wj = j; } }
    if (wj < 0 || we < 1e-4) break;
    keep.push(wj); keep.sort((a, b) => a - b);
  }
  if (keep.length === K) {
    let best = worst(keep, Infinity);
    for (let round = 0; round < 3 && best > TUBE_KEY_TRY; round++) {
      let moved = false;
      for (let m = 1; m < K - 1; m++) {
        let bj = keep[m];
        for (let j = keep[m - 1] + 1; j < keep[m + 1]; j++) {
          if (j === bj) continue;
          keep[m] = j;
          const e = worst(keep, best);
          if (e < best) { best = e; bj = j; moved = true; }
        }
        keep[m] = bj;
      }
      if (!moved) break;
    }
  }
  while (keep.length < K) keep.push(n - 1);
  for (let k = 0; k < K; k++) { out[k] = xs[keep[k]]; out[K + k] = rs[keep[k]]; }
}
// The set past crops leave in their wood (of its bend under a full crop): at most this
// share, approached over this many crops
const CROP_SET_MAX = 0.5, CROP_SET_YEARS = 3;
const FRUIT_NEVER = 1e9;   // a timeline's "not yet decided" (fruit that never falls)
const ALWAYS = [-1, -1, FRUIT_NEVER, FRUIT_NEVER];   // an organ timeline: there all year
// Leaf fall: a leaf whose draw r is under its order's abscission falls at leafFallTime +
// 0.35 r / abscission (the share fallen rises over 0.35 of the year); others stay
const LEAF_FALL_SPAN = 0.35;
// Leaf-out: a leaf that falls comes out at leafOutTime + 0.03 r / abscission and unfolds
// to full size over 0.07 of the year (about three and a half weeks)
const LEAF_OUT_STAGGER = 0.03, LEAF_OUT_SPAN = 0.07;
// An instance's (or vertex's) size and ripeness at ph from its timeline at o: a fruit's,
// or any other organ's (a flower, a leaf: grows t0..t1, goes t2..t3)
function reproStage(kind, T, o, ph) {
  const ramp = (a, b) => (b > a ? clamp((ph - a) / (b - a), 0, 1) : (ph >= a ? 1 : 0));
  if (kind !== 'fruit') return { size: ph < T[o + 2] ? ramp(T[o], T[o + 1]) : 1 - ramp(T[o + 2], T[o + 3]), ripe: 0 };
  return { size: ph >= T[o + 3] ? 0 : ramp(T[o], T[o + 1]), ripe: ramp(T[o], T[o + 2]) };
}
// The crop's weight at season s (cropLoad's 64 steps over the year, wrapping)
function cropWeightAt(res, s) {
  const W = res.cropLoad;
  if (!W) return 0;
  const x = (((s % 1) + 1) % 1) * W.length, i = Math.floor(x) % W.length, f = x - Math.floor(x);
  return W[i] + (W[(i + 1) % W.length] - W[i]) * f;
}
// The kept-mesh form at season s: every vertex and instance moved by its bend under the
// crop times the crop's weight then (meshes, their growth origins, instance places)
function applyCropBend(res, s) {
  if (!res.cropLoad) return;
  const w = cropWeightAt(res, s);
  for (const b of [res.wood, res.leaves, res.repro]) {
    if (!b.lo) continue;
    for (let i = 0; i < b.lo.length; i++) { b.pos[i] += b.lo[i] * w; if (b.org) b.org[i] += b.lo[i] * w; }
    b.lo = null;
  }
  if (res.tubes && res.tubes.lo) {
    const P = res.tubes.points, lo = res.tubes.lo;
    for (let j = 0; j < lo.length / 3; j++) for (let a = 0; a < 3; a++) P[j * TUBE_POINT_STRIDE + a] += lo[j * 3 + a] * w;
    res.tubes.lo = null;
  }
  for (const st of [...res.leafSets, ...(res.clusterSets || []), ...(res.reproSets || [])]) {
    if (!st.lo) continue;
    for (let j = 0; j < st.n; j++) for (let a = 0; a < 3; a++) st.inst[j * LEAF_INST_STRIDE + a] += st.lo[j * 3 + a] * w;
    st.lo = null;
  }
}
// Every flower and fruit baked at season ph (for tools and viewers without instancing)
function expandReproInstances(res, ph) {
  const out = new MeshBuf();
  for (const st of res.reproSets || []) {
    const t = st.tmpl;
    for (let j = 0; j < st.n; j++) {
      const o = j * LEAF_INST_STRIDE, { size, ripe } = reproStage(st.kind, st.timeline, j * 4, ph);
      if (!(size > 0)) continue;
      const I = st.inst.slice(o, o + LEAF_INST_STRIDE);
      for (let k = 3; k < 12; k++) I[k] *= size;   // (the bend is in the template's units, before the size)
      const tc = st.kind === 'fruit' && t.colK ? { ...t, col: t.col.map((c, i) => mix(c, t.colK[0][i], ripe)), colK: null } : t;
      expandLeafInstance(out, tc, I, 0, null, null);
    }
  }
  return out;
}
const NEEDLE_LOD_STEPS = [1, 2, 4, 8, 16];   // needles kept: every 1st, 2nd, 4th, 8th, 16th
// Leaf template levels: rows kept along the blade (0: all); a leaf is drawn at the
// coarsest level whose rows are no more than BLADE_LOD_PX pixels apart
const BLADE_LOD_ROWS = [0, 8, 4, 2, 1], BLADE_LOD_PX = 4;
function meshArea(m) {
  let a = 0;
  for (let i = 0; i < m.idx.length; i += 3) {
    const [p, q, r] = [m.idx[i], m.idx[i + 1], m.idx[i + 2]].map(v => [m.pos[v * 3], m.pos[v * 3 + 1], m.pos[v * 3 + 2]]);
    a += 0.5 * V3.len(V3.cross(V3.sub(q, p), V3.sub(r, p)));
  }
  return a;
}
function bendLeafVertex(px, py, pz, nx, ny, nz, bx, by, th) {
  if (th < 1e-6) return [px, py, pz, nx, ny, nz];
  const ph = th * pz, c = Math.cos(ph), sn = Math.sin(ph);
  const h = px * bx + py * by, rx = px - h * bx, ry = py - h * by;
  const zP = sn / th - h * sn, hP = (1 - c) / th + h * c;
  const nh = nx * bx + ny * by, nrx = nx - nh * bx, nry = ny - nh * by;
  const zN = nz * c - nh * sn, hN = nz * sn + nh * c;
  return [rx + hP * bx, ry + hP * by, zP, nrx + hN * bx, nry + hN * by, zN];
}
// The full foliage mesh: the meshed leaves plus every instance baked in (the kept
// mesh, and what a viewer without instancing draws)
// (with a season s: as at s, the kept-mesh form: colours at s, fallen leaves left out;
// built so, not filtered after, as a conifer's needles run to tens of millions)
function expandLeafInstances(res, s = null) {
  const at = s == null ? null : { s, keys: res.seasonKeys };
  let src = at ? flattenSeason(res.leaves, s, res.seasonKeys) : res.leaves;
  const out = new MeshBuf();
  // the parametric organs at the build's age (as built: after the meshed leaves)
  if (res.organSets && res.organSets.length) {
    const om = new MeshBuf();
    for (const os of res.organSets) evalOrganSet(os, os.x, om);
    src = concatMesh(src, at ? flattenSeason(om, s, res.seasonKeys) : om);
  }
  for (const k of ['pos', 'norm', 'uv', 'col', 'wind', 'order', 'ao', 'idx']) out[k] = src[k].slice();
  out.colK = src.colK ? src.colK.map(a => a.slice()) : null;
  out.tl = src.tl ? src.tl.slice() : null;
  out.org = src.org ? src.org.slice() : null;
  out.count = src.count;
  for (const st of res.leafSets || []) {
    for (let j = 0; j < st.n; j++) {
      const size = at && st.timeline.length ? reproStage('organ', st.timeline, j * 4, s).size : 1;
      if (!(size > 0)) continue;
      let I = st.inst, o = j * LEAF_INST_STRIDE;
      if (size < 1) {   // (a leaf unfolding: at its size then, from its base)
        I = st.inst.slice(o, o + LEAF_INST_STRIDE); o = 0;
        for (let k = 3; k < 12; k++) I[k] *= size;
      }
      expandLeafInstance(out, st.tmpl, I, o, null, null, at ? null : st.timeline, j * 4, at);
    }
  }
  return out;
}
// One leaf instance (I from o) of template t into out; xp/xn (optional) map the placed
// positions and normals on (a cluster's frame)
function expandLeafInstance(out, t, I, o, xp, xn, T = null, to = 0, at = null) {
  const base = out.count, keepTl = out.tlNow;
  // the instance's timeline on its vertices (a leaf's fall)
  if (T && T.length) out.tlNow = [T[to], T[to + 1], T[to + 2], T[to + 3]];
  const [bx, by, th, nb] = [I[o + 12], I[o + 13], I[o + 14], I[o + 15]];
  for (let v = 0; v < t.count; v++) {
    const q = bendLeafVertex(t.pos[v * 3], t.pos[v * 3 + 1], t.pos[v * 3 + 2], t.norm[v * 3], t.norm[v * 3 + 1], t.norm[v * 3 + 2], bx, by, th);
    const wp = [0, 1, 2].map(a => I[o + a] + I[o + 3 + a] * q[0] + I[o + 6 + a] * q[1] + I[o + 9 + a] * q[2]);
    let wn = V3.norm([0, 1, 2].map(a => I[o + 3 + a] * q[3] + I[o + 6 + a] * q[4] + I[o + 9 + a] * q[5]));
    wn = V3.norm(V3.lerp(wn, [0, 1, 0], nb));
    const cv = at && t.colK && t.colK.length === 2
      ? [0, 1, 2].map(i => seasonMix(at.keys, at.s, t.col[v * 3 + i], t.colK[0][v * 3 + i], t.colK[1][v * 3 + i])) : colAt(t, v);
    out.vert(xp ? xp(wp) : wp, xn ? xn(wn) : wn, t.uv[v * 2], t.uv[v * 2 + 1], V3.scale(cv, I[o + 16]),
      [I[o + 19], clamp(I[o + 20] + t.wind[v * 3 + 1], 0, 1), I[o + 21]], I[o + 17], I[o + 18] * t.ao[v]);
  }
  for (const i of t.idx) out.idx.push(base + i);
  out.tlNow = keepTl;
}

// ---- Twig clusters (see generatePlant) ----
// A cluster's description, scaled so the size dominates the match: log size (x3; a
// factor of 1.25 is 0.67), base radius against size (x20), the tilt of its mass (-1 down
// .. 1 up), age (of the plant's years), light (0..1), and the direction its base leaves
// the parent in its own frame (x2: the junction shows it).
function clusterDesc(c) {
  const d = [V3.dot(c.dir0, c.R), V3.dot(c.dir0, c.U), V3.dot(c.dir0, c.F)];
  return [Math.log(Math.max(1e-6, c.S)) * 3, (c.r0 / Math.max(1e-6, c.S)) * 20, c.tilt, c.age, c.light, d[0] * 2, d[1] * 2, d[2] * 2];
}
function descDist(a, b) { let d = 0; for (let i = 0; i < a.length; i++) d += (a[i] - b[i]) * (a[i] - b[i]); return d; }
const CLUSTER_SCALE_MIN = 0.8, CLUSTER_SCALE_MAX = 1.25;
const sl3 = (a, v) => [a[v * 3], a[v * 3 + 1], a[v * 3 + 2]];
// a vertex's colour with all its keys
const colAt = (m, v) => (m.colK ? [m.col[v * 3], m.col[v * 3 + 1], m.col[v * 3 + 2]].concat(...m.colK.map(a => sl3(a, v))) : sl3(m.col, v));
// The keyed colours at a season (seasonKeys [t0, t1, t2, t3]: spring to summer over
// t0..t1, summer to autumn over t2..t3; a fruit's two keys aren't seasonal and stay)
function seasonMix(keys, s, c1, c2, c3) {
  const ramp = (a, b) => (b > a ? clamp((s - a) / (b - a), 0, 1) : (s >= a ? 1 : 0));
  return s < keys[2] ? mix(c1, c2, ramp(keys[0], keys[1])) : mix(c2, c3, ramp(keys[2], keys[3]));
}
// A mesh as it is at season s (the kept-mesh form): leaves' colours at s, and what isn't
// there at s (fallen leaves: their per-vertex timeline) left out
function flattenSeason(m, s, keys) {
  if (!(m.colK && m.colK.length === 2) && !m.tl) return m;
  const o = cloneMesh(m);
  if (m.colK && m.colK.length === 2) {
    for (let i = 0; i < o.col.length; i++) o.col[i] = seasonMix(keys, s, m.col[i], m.colK[0][i], m.colK[1][i]);
    o.colK = null;
  }
  if (m.tl) {
    const T = m.tl, here = (v) => reproStage('organ', T, v * 4, s).size > 0;
    // a growing part at its size then, from its origin
    if (m.org) for (let v = 0; v < m.count; v++) {
      const k = reproStage('organ', T, v * 4, s).size;
      if (k !== 1) for (let i = 0; i < 3; i++) o.pos[v * 3 + i] = m.org[v * 3 + i] + (m.pos[v * 3 + i] - m.org[v * 3 + i]) * k;   // (full size: as built)
    }
    o.org = null;
    o.idx = [];
    for (let i = 0; i < m.idx.length; i += 3) if (here(m.idx[i]) && here(m.idx[i + 1]) && here(m.idx[i + 2])) o.idx.push(m.idx[i], m.idx[i + 1], m.idx[i + 2]);
    o.tl = null;
    compactMesh(o);
  }
  return o;
}
// Drops the vertices no triangle uses (fallen leaves, parts not grown yet), in order
function compactMesh(o) {
  const used = new Uint8Array(o.count);
  for (const i of o.idx) used[i] = 1;
  let n = 0;
  const map = new Int32Array(o.count);
  for (let v = 0; v < o.count; v++) map[v] = used[v] ? n++ : -1;
  if (n === o.count) return;
  const keep = (a, k) => {
    if (!a) return a;
    const out = new Array(n * k);
    for (let v = 0; v < o.count; v++) if (map[v] >= 0) for (let i = 0; i < k; i++) out[map[v] * k + i] = a[v * k + i];
    return out;
  };
  o.pos = keep(o.pos, 3); o.norm = keep(o.norm, 3); o.uv = keep(o.uv, 2); o.col = keep(o.col, 3);
  o.wind = keep(o.wind, 3); o.order = keep(o.order, 1); o.ao = keep(o.ao, 1);
  if (o.colK) o.colK = o.colK.map(a => keep(a, 3));
  if (o.tl) o.tl = keep(o.tl, 4);
  if (o.org) o.org = keep(o.org, 3);
  for (let i = 0; i < o.idx.length; i++) o.idx[i] = map[o.idx[i]];
  o.count = n;
}

// The pool: `count` of the reference tree's clusters, spread over their descriptions
// (farthest-point sampling from the one nearest the mean), each baked into its own
// frame at unit size
function bakeClusterPool(ref, count) {
  const R = ref.rec, roots = R.roots || [];
  if (!roots.length) return [];
  const D = roots.map(r => clusterDesc(r.cluster));
  const mean = D[0].map((_, i) => D.reduce((a, d) => a + d[i], 0) / D.length);
  let first = 0;
  for (let i = 1; i < D.length; i++) if (descDist(D[i], mean) < descDist(D[first], mean)) first = i;
  const picked = [first], minD = D.map(d => descDist(d, D[first]));
  while (picked.length < Math.min(count, D.length)) {
    let best = 0;
    for (let i = 1; i < D.length; i++) if (minD[i] > minD[best]) best = i;
    if (!(minD[best] > 0)) break;
    picked.push(best);
    for (let i = 0; i < D.length; i++) minD[i] = Math.min(minD[i], descDist(D[i], D[best]));
  }
  return picked.map(i => bakeCluster(R, roots[i]));
}

// One cluster in its frame: origin at its base, X right, Y up (the plant's up: a cluster
// is only ever turned about the vertical), Z its heading; 1 = its size (axis lengths).
function bakeCluster(R, root) {
  const c = root.cluster, inv = 1 / c.S;
  const local = (p) => { const d = V3.sub(p, c.p0); return [V3.dot(d, c.R) * inv, V3.dot(d, c.U) * inv, V3.dot(d, c.F) * inv]; };
  const localN = (n) => [V3.dot(n, c.R), V3.dot(n, c.U), V3.dot(n, c.F)];
  const copyRanges = (out, src, ranges) => {
    for (const { from, to } of ranges || []) {
      const base = out.count;
      for (let v = from.v; v < to.v; v++) {
        out.tlNow = src.tl ? src.tl.slice(v * 4, v * 4 + 4) : null;
        out.vert(local(sl3(src.pos, v)), localN(sl3(src.norm, v)), src.uv[v * 2], src.uv[v * 2 + 1], colAt(src, v), sl3(src.wind, v), src.order[v], src.ao[v]);
        out.tlNow = null;
      }
      for (let i = from.i; i < to.i; i++) {
        const k = src.idx[i];
        if (k < from.v || k >= to.v) throw new Error('twig cluster: a triangle reaches outside its branch');
        out.idx.push(base + k - from.v);
      }
    }
  };
  const wood = new MeshBuf();
  for (const b of c.sub) copyRanges(wood, R.wood, b.recW);
  // the cluster's leaf instances: [set, first, end) per branch and pass
  const runs = [];
  for (const b of c.sub) for (const { from, to } of b.recF || []) {
    for (let k = 0; k < to.s.length; k++) {
      const a = (from.s[k] || 0) / LEAF_INST_STRIDE, z = to.s[k] / LEAF_INST_STRIDE;
      if (z > a) runs.push([R.leafSets[k], a, z]);
    }
  }
  let nBlade = 0, nNeedle = 0, sizeSum = 0;
  for (const [st, a, z] of runs) {
    if (st.needleW != null) { nNeedle += z - a; sizeSum += st.needleW * (z - a); }
    else { nBlade += z - a; for (let j = a; j < z; j++) { const o = j * LEAF_INST_STRIDE; sizeSum += Math.hypot(st.inst[o + 9], st.inst[o + 10], st.inst[o + 11]) * (st.lodSize || 1); } }   // (a compound leaf: its leaflet)
  }
  const lodKind = nNeedle > nBlade ? 'needles' : 'rows';
  const levels = [];
  // (leaf clusters one level more: the blades' kites)
  for (let L = 0; L < (lodKind === 'rows' ? BLADE_LOD_ROWS.length : NEEDLE_LOD_STEPS.length); L++) {
    const m = new MeshBuf();
    for (const b of c.sub) copyRanges(m, R.leaves, b.recF);
    for (const [st, a, z] of runs) {
      let t = null;
      for (let l = Math.min(L, st.lods.length - 1); l >= 0 && !t; l--) if (st.lods[l] && st.lods[l].idx.length) t = st.lods[l];
      if (!t) t = st.tmpl;
      for (let j = a; j < z; j++) expandLeafInstance(m, t, st.inst, j * LEAF_INST_STRIDE, local, localN, st.timeline, j * 4);
    }
    levels.push(m);
  }
  let bound = 0;
  for (const m of [wood, levels[0]]) for (let v = 0; v < m.count; v++) bound = Math.max(bound, Math.hypot(m.pos[v * 3], m.pos[v * 3 + 1], m.pos[v * 3 + 2]));
  // its flower and fruit sites (every candidate the reference tree had on these twigs),
  // each with last year's place, in the template's frame and units
  const siteLocal = (st) => ({ pos: local(st.pos), dir: localN(st.dir), wind: st.wind.slice(), order: st.order, ao: st.ao,
    ...(st.stem ? { stem: { pos: local(st.stem.pos), dir: localN(st.stem.dir), r: st.stem.r * inv } } : {}) });
  const sites = (R.siteCands || []).filter(sc => sc.root === root).map(sc => ({ site: siteLocal(sc.site), ly: siteLocal(sc.ly) }));
  return {
    wood, levels, lodKind, lodRows: BLADE_LOD_ROWS.slice(), bound, sites,
    // one leaf's length (rows) or one needle's width (needles), in the template's units
    lodSize: (nBlade + nNeedle) ? (sizeSum / (nBlade + nNeedle)) * inv : 0,
    desc: clusterDesc(c), S: c.S, r0: c.r0, dir0: localN(c.dir0)
  };
}
// The volume a closed mesh encloses (divergence theorem; counter-clockwise outside)
function meshVolume(m) {
  const p = m.pos, ix = m.idx;
  let v = 0;
  for (let i = 0; i < ix.length; i += 3) {
    const a = ix[i] * 3, b = ix[i + 1] * 3, d = ix[i + 2] * 3;
    v += p[a] * (p[b + 1] * p[d + 2] - p[b + 2] * p[d + 1]) - p[a + 1] * (p[b] * p[d + 2] - p[b + 2] * p[d]) + p[a + 2] * (p[b] * p[d + 1] - p[b + 1] * p[d]);
  }
  return Math.max(0, v / 6);
}
function cloneMesh(m) {
  const o = new MeshBuf();
  for (const k of ['pos', 'norm', 'uv', 'col', 'wind', 'order', 'ao', 'idx']) o[k] = m[k].slice();
  o.colK = m.colK ? m.colK.map(a => a.slice()) : null;
  o.tl = m.tl ? m.tl.slice() : null;
  o.org = m.org ? m.org.slice() : null;
  o.count = m.count;
  return o;
}
function cloneClusterTemplate(t) { return { ...t, wood: cloneMesh(t.wood), levels: t.levels.map(cloneMesh) }; }

// A frame (R, U, F) turned by the least rotation that takes a direction given in it
// (local) onto a world direction (to)
function turnFrame(R, U, F, local, to) {
  const from = V3.norm(V3.add(V3.add(V3.scale(R, local[0]), V3.scale(U, local[1])), V3.scale(F, local[2])));
  const b = V3.norm(to), ax = V3.cross(from, b), s = V3.len(ax), co = clamp(V3.dot(from, b), -1, 1);
  if (s < 1e-9) return [R, U, F];   // (already along it; a half turn can't happen: matched by direction)
  const ang = Math.atan2(s, co), axis = V3.scale(ax, 1 / s);
  return [V3.rotAxis(R, axis, ang), V3.rotAxis(U, axis, ang), V3.rotAxis(F, axis, ang)];
}
// Each cluster of a plant as an instance of its nearest pool template (22 floats, as a
// leaf's: no bend, colour 1, its order, AO 1 (the template's own), wind sway and phase
// of its base). The scale fits its size within CLUSTER_SCALE_MIN..MAX.
function placeClusters(roots, pool) {
  const sets = pool.map(() => null), diag = { count: 0, scale: [], radius: [], tilt: [], lean: [], sitesMoved: 0, sitesDropped: 0, siteMove: [] };
  for (const br of roots) {
    const c = br.cluster, d = clusterDesc(c);
    let best = 0;
    for (let i = 1; i < pool.length; i++) if (descDist(d, pool[i].desc) < descDist(d, pool[best].desc)) best = i;
    const t = pool[best], raw = c.S / t.S, k = clamp(raw, CLUSTER_SCALE_MIN, CLUSTER_SCALE_MAX), sc = t.S * k;
    // the template turned (the least turn) so its base leaves the parent along the real
    // twig's base: the junction meets; the rest of it leans by as much
    const [R, U, F] = turnFrame(c.R, c.U, c.F, t.dir0, c.dir0);
    // (the flowers on it go on its template's sites: this frame both ways)
    const p0 = c.p0;
    c.inst = { t, sc, wind0: c.wind0,
      local: (p) => { const d = V3.sub(p, p0); return [V3.dot(d, R) / sc, V3.dot(d, U) / sc, V3.dot(d, F) / sc]; },
      world: (q) => V3.add(p0, V3.scale(V3.add(V3.add(V3.scale(R, q[0]), V3.scale(U, q[1])), V3.scale(F, q[2])), sc)),
      dir: (q) => V3.add(V3.add(V3.scale(R, q[0]), V3.scale(U, q[1])), V3.scale(F, q[2])) };
    const st = sets[best] || (sets[best] = { tmpl: t, inst: [], n: 0, roots: [] });
    st.roots.push(br);
    st.inst.push(c.p0[0], c.p0[1], c.p0[2], ...V3.scale(R, sc), ...V3.scale(U, sc), ...V3.scale(F, sc),
      0, 0, 0, 0, 1, c.order, 1, c.wind0[0], 0, c.wind0[2]);
    st.n++;
    (st.car || (st.car = [])).push(br.parentBr ? { nd: br.parentBr.nodes[br.parentIdx], at: c.p0 } : null);   // (it moves as its base does)
    diag.count++; diag.scale.push(raw); diag.radius.push((t.r0 * k) / Math.max(1e-9, c.r0));
    const dl = [V3.dot(c.dir0, R), V3.dot(c.dir0, U), V3.dot(c.dir0, F)];
    diag.tilt.push(Math.acos(clamp(V3.dot(dl, t.dir0), -1, 1)) * 180 / Math.PI);
    diag.lean.push(Math.acos(clamp(V3.dot(U, c.U), -1, 1)) * 180 / Math.PI);
  }
  return { clusterSets: sets.filter(Boolean), diag };
}

// Every cluster instance baked into meshes (for tools and viewers without instancing): its
// wood, and its foliage at full detail
function expandClusterInstances(res) {
  const wood = new MeshBuf(), leaves = new MeshBuf();
  for (const st of res.clusterSets || []) {
    for (let j = 0; j < st.n; j++) {
      const o = j * LEAF_INST_STRIDE, I = st.inst;
      const P = (q) => [0, 1, 2].map(a => I[o + a] + I[o + 3 + a] * q[0] + I[o + 6 + a] * q[1] + I[o + 9 + a] * q[2]);
      const Nn = (q) => V3.norm([0, 1, 2].map(a => I[o + 3 + a] * q[0] + I[o + 6 + a] * q[1] + I[o + 9 + a] * q[2]));
      for (const [src, out] of [[st.tmpl.wood, wood], [st.tmpl.levels[0], leaves]]) {
        const base = out.count;
        for (let v = 0; v < src.count; v++) {
          out.vert(P(sl3(src.pos, v)), Nn(sl3(src.norm, v)), src.uv[v * 2], src.uv[v * 2 + 1], colAt(src, v),
            [I[o + 19], src.wind[v * 3 + 1], I[o + 21]], src.order[v], src.ao[v]);
        }
        for (const i of src.idx) out.idx.push(base + i);
      }
    }
  }
  return { wood, leaves };
}
function concatMesh(a, b) {
  const o = cloneMesh(a);
  // keys: a mesh without them has its colour in each
  const K = Math.max(a.colK ? a.colK.length : 0, b.colK ? b.colK.length : 0);
  if (K) {
    if (!o.colK) o.colK = Array.from({ length: K }, () => o.col.slice());
    for (let k = 0; k < K; k++) for (const x of (b.colK ? b.colK[k] : b.col)) o.colK[k].push(x);
  }
  if (a.org || b.org) {
    if (!o.org) o.org = a.pos.slice();
    for (const x of (b.org || b.pos)) o.org.push(x);
  }
  if (a.tl || b.tl) {
    if (!o.tl) { o.tl = []; for (let i = 0; i < a.count; i++) o.tl.push(...ALWAYS); }
    if (b.tl) for (const x of b.tl) o.tl.push(x); else for (let i = 0; i < b.count; i++) o.tl.push(...ALWAYS);
  }
  for (const k of ['pos', 'norm', 'uv', 'col', 'wind', 'order', 'ao']) for (const x of b[k]) o[k].push(x);
  for (const i of b.idx) o.idx.push(o.count + i);
  o.count += b.count;
  return o;
}

// What the worker (src/verdant-worker.js) and other hosts use: the core's top-level
// names aren't all properties of the global object (const isn't)
// The generator's output version: bump it by hand whenever the same parameters give a
// different plant (it enters every plant key, as kBuildVersion does the C++ engine's)
const BUILD_VERSION = 17;   // 2: least-squares fruit bend, cycles both ways, compacted kept meshes;
// 3: flowering time, leaf-out, last year's parts on last year's growth, resting stalks
// 4: past crops' set in fruiting wood (the bend under fruit weight)
// 5: instance sets quantised (API 9: the same parameters, different output bytes)
// 6: the wood as tubes too (API 10)
// 7: every leaf ever grown, with its years (API 11); juvenile leaves draw from their own streams
// 8: compound leaves (pinnate, palmate) on axes as instances; the baobab retuned
// 9: spine clusters (areoles) as instances; each flowering site its own draws
// 10: leaves gone by the age shaded by the foliage at the middle of their life
// 11: a rosette's flat blades as parametric organs (organSets), not in the leaves mesh
// 12: every simple lamina of a rosette and the leaves of a crown as organs (recorded)
// 13: meshed leaves and tendrils on axes as organs (recorded), with their crop bend
// 14: suckers (rosette.suckerCount); an apical rosette's flowers dated and riding its trunk's tip
// 15: the bark's light over time (TubeSet.aoKeys, API 14)
// 16: colours linear (glTF's convention), materials as glTF material objects (API 15)
// 17: a kite level for blades, a 16th-needle level, a compound leaf's level by its leaflet (Template.lodSize)
// Flat parameters the generator never reads (the page's camera and debug views)
const VIEW_ONLY = ['camDist', 'camTargetY', 'debugMode', 'showCollider'];
globalThis.VerdantCore = { generatePlant, expandOrgans, organSetBounds, evalOrgan, evalOrganSet, organLight, organBase, crownPlace, newMesh: () => new MeshBuf(), applyCropBend, cropWeightAt, adoptClusterPool, plantMaterials, expandLeafInstances, expandClusterInstances, expandReproInstances, concatMesh, flattenSeason, orderSettings, LATERAL, DEFAULTS, BUILD_VERSION, VIEW_ONLY };
