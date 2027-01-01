// tubes-to-mesh.js: a Verdant TubeSet (Verdant.d.ts, API 33) as a triangle mesh, on the
// CPU. A reference for engines: one that has no GPU tube pass, or wants a mesh to keep or
// bake, ports this. It is not part of Verdant's API (the API exports tubes only) and has no
// dependencies. Its geometry is the reference shader's (the viewer, VS_TUBE), so a mesh
// made here and tubes drawn there match; docs/tubes.md explains both.
//
//   const mesh = tubesToMesh(plant.tubes, { crop: 0 });
//   // mesh.positions, normals, uvs, colors, ao, wind, order (per vertex), indices
//   // mesh.jointUvs, joints: at a joint, the parent's bark uv there and (its share, the crotch side)
//
// Its joints are TubeSet's (PlantOutput.vdef, "A joint"): a branch's base swells into a collar
// and fillet on its parent's bark, its normals bend toward the parent's, its colour and AO blend
// into the parent's, with the crotch's ridge shaded in; a material that blends two bark maps
// samples the parent's at jointUvs by the joints' share.
//
// It meshes the set as it is. A plant at an earlier growth time is the set of that time,
// made from the set's growth stream: tubesToMesh(tubesAt(plant.tubes, t)), tubesAt from
// output.js.
//
// Options:
//   crop   the crop's weight now, 0 .. 1 (PlantOutput.cropLoad at the season; default 0):
//          adds each point's loadOffset times it
//   sides  (radius m, order) => sides around a ring (default: 12 on the trunk, 8 on its
//          branches, 6 beyond, as the reference renderer; an engine would pick by size)
//   caps   true (default): round or flat ends and starts where a tube's record asks for them
'use strict';

(function (root) {
  const TAU = Math.PI * 2;

  // ---- decoding the records (the tables in Verdant.d.ts, TubeSet) ----
  function reader(set) {
    const tv = new DataView(set.tubes.buffer, set.tubes.byteOffset, set.tubes.byteLength);
    const pv = new DataView(set.points.buffer, set.points.byteOffset, set.points.byteLength);
    const pb = set.points, s8 = (b) => Math.max(-1, b / 127);
    return {
      tube(i) {
        const b = i * 16, par = tv.getUint32(b + 6, true), caps = set.tubes[b + 15];
        return {
          first: tv.getUint32(b, true), count: tv.getUint16(b + 4, true),
          parent: par === 0xffffffff ? -1 : par, parentPoint: tv.getUint16(b + 10, true), order: set.tubes[b + 14],
          capStart: caps & 3, capEnd: (caps >> 2) & 3, root: (caps & 16) !== 0, profiled: (caps & 32) !== 0, corners: set.tubes[b + 12]
        };
      },
      pos(j, crop) {
        const c = j * 16, p = [0, 1, 2].map((k) => set.positionMin[k] + pv.getUint16(c + k * 2, true) / 65535 * set.positionRange[k]);
        if (crop && set.loadOffset && set.loadOffsetMax) for (let k = 0; k < 3; k++) p[k] += Math.max(-1, set.loadOffset[j * 3 + k] / 32767) * set.loadOffsetMax * crop;
        return p;
      },
      frameNormal(j) {   // octahedral
        const u = s8(pv.getInt8(j * 16 + 6)), v = s8(pv.getInt8(j * 16 + 7)), z = 1 - Math.abs(u) - Math.abs(v);
        const n = z < 0 ? [(1 - Math.abs(v)) * Math.sign(u || 1), (1 - Math.abs(u)) * Math.sign(v || 1), z] : [u, v, z];
        return norm(n);
      },
      radius(j) { return pv.getUint16(j * 16 + 8, true) / 65535 * set.radiusMax; },
      lobes(j) { const lobeMax = (set.crossSection && set.crossSection.lobeMax) || 0; return [12, 13, 14, 15].map((b) => s8(pv.getInt8(j * 16 + b)) * lobeMax); },
      misc(j) {
        const c = j * 16;
        return {
          ao: pb[c + 10] / 255, tint: pb[c + 11] / 255, sway: 0, flutter: 0, phase: 0   // (the wood's sway: PlantOutput.windRig)
        };
      }
    };
  }

  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const lerp = (a, b, u) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
  function norm(a) { const l = Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]); return l > 0 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 1, 0]; }
  // a tint (0..1) along the set's colour stops, evenly spaced
  function tintColour(stops, x) {
    const s = Math.min(1, Math.max(0, x)) * (stops.length - 1), k = Math.min(Math.floor(s), stops.length - 2), u = s - k;
    return lerp(stops[k], stops[k + 1], u);
  }

  const jv = { grow: 1, x: 1, share: 0, crotch: 0, blendN: 0, tx: 0, ty: 0, tz: 0, u: 0, v: 0 };   // (a joint's vertex: seat.vertex)

  function tubesToMesh(set, opts = {}) {
    const crop = opts.crop || 0, caps = opts.caps !== false;
    // opts.barkTile: the bark maps' tile (BarkTexture.tileM): uv in tiles, a whole number round each tube
    const tile = opts.barkTile;
    const sidesOf = opts.sides || ((r, order) => (order === 0 ? 12 : order === 1 ? 8 : 6));
    const R = reader(set);
    const P = [], N = [], UV = [], C = [], AO = [], WD = [], OR = [], I = [], JUV = [], JT = [];
    // each tube drawn so far, for the joints of those it bears (parents come first): its rings,
    // cross-section, sides and uv tiling round it
    const drawn = [], seats = new Map();   // (seats: a parent's points its children leave from, by tube)
    for (let i = 0; i < set.tubeCount; i++) {
      const tb = R.tube(i);
      if (tb.parent >= 0 && tb.count) (seats.get(tb.parent) || seats.set(tb.parent, new Set()).get(tb.parent)).add(tb.parentPoint);
    }
    const swells = [set.junctionSwell || 0, set.rootJunctionSwell || 0];

    for (let i = 0; i < set.tubeCount; i++) {
      const tb = R.tube(i), first = tb.first, last = tb.first + tb.count - 1;
      if (!tb.count) continue;   // (none drawn: with a growth stream, a tube shed or not begun)
      const ring = [];   // { c, tan, n, r, j (its point) }
      const tangentAt = (j) => norm(sub(R.pos(Math.min(j + 1, last), crop), R.pos(j > first ? j - 1 : j, crop)));
      // (every ring of one shape: n, b, r, v, m, lobes set below; d, near for a seated tube)
      const ringAt = (c, tan, j, collar) => ({ c, tan, j, collar, n: null, b: null, r: NaN, v: NaN, bv: NaN, m: null, lobes: null, d: NaN, near: false });   // (NaN: its numbers held as doubles from the start)
      for (let j = first; j <= last; j++) ring.push(ringAt(R.pos(j, crop), tangentAt(j), j, false));
      const order = tb.order, cs = set.crossSection || {};
      const round = tile ? Math.max(1, Math.round(2 * Math.PI * R.radius(first) / tile[0])) : 1, alongTile = tile ? tile[1] : 1;
      let S = Math.max(3, sidesOf(R.radius(first), order));
      const oldWood = tb.profiled && cs.oldWoodRadius && cs.oldWoodRadius[1] > 0 ? cs.oldWoodRadius : null, fluteCount = cs.fluteCount >= 2 ? cs.fluteCount : 0;
      if (tb.profiled) S = Math.max(S, cs.ribCount ? Math.min(48, Math.max(16, cs.ribCount * 4)) : 0, order === 0 ? (cs.buttressCount || 0) * 6 : 0, oldWood ? Math.max(16, Math.min(48, fluteCount * 4)) : 0, tb.corners >= 3 ? Math.max(12, Math.min(48, tb.corners * 4)) : 0);
      // old wood's flutes, lumps and lobes (TubeSet.crossSection): the radius they add at th to a
      // ring g, its slopes round and along, and a groove's floor's share of the sky (its AO)
      const hash = Math.imul(i + 1, 0x9e3779b1) >>> 0, phase = [0, 8, 16, 24].map((b) => ((hash >>> b) & 255) * TAU / 256);
      const oldWoodAt = (g, th, fade) => {
        const out = { add: 0, slope: 0, along: 0, sky: 1 };
        const x = Math.min(1, Math.max(0, (g.r - oldWood[0]) / (oldWood[1] - oldWood[0]))), m = x * x * (3 - 2 * x) * fade;
        if (!(m > 0)) return out;
        const v = g.v, sl = v / cs.lumpLength, ct = Math.cos(th), st = Math.sin(th);
        let add = 0, dth = 0, dv = 0;
        if (fluteCount) {
          const tw = th - cs.fluteTwist * v, wa = tw + phase[0] + sl, X = fluteCount * tw + 0.6 * Math.sin(wa), cw = 0.6 * Math.cos(wa), sx = Math.sin(X), cx = Math.cos(X);
          add = cs.fluteDepth * cx;
          dth = -cs.fluteDepth * sx * (fluteCount + cw);
          dv = -cs.fluteDepth * sx * (-cs.fluteTwist * (fluteCount + cw) + cw / cs.lumpLength);
          // (a groove's floor sees the sky between its ridges, as a trench's floor does: its AO)
          const wedge = Math.PI / fluteCount, deep = 2 * m * cs.fluteDepth;
          out.sky = 1 + (wedge / Math.hypot(wedge, deep) - 1) * (0.5 - 0.5 * cx);
        }
        if (cs.lumpDepth > 0) {
          const a2 = 2 * th + phase[1] + sl, a3 = 3 * th + phase[2] - 1.3 * sl;
          add += cs.lumpDepth * (0.6 * Math.cos(a2) + 0.4 * Math.cos(a3));
          dth -= cs.lumpDepth * (1.2 * Math.sin(a2) + 1.2 * Math.sin(a3));
          dv -= cs.lumpDepth * (0.6 * Math.sin(a2) - 0.52 * Math.sin(a3)) / cs.lumpLength;
        }
        if (cs.lobeMax > 0) for (let k = 0; k < 4; k += 2) {
          const lx = g.lobes[k], ly = g.lobes[k + 1], size = Math.hypot(lx, ly);
          if (size < 1e-4) continue;
          const q = 0.5 + 0.5 * (ct * lx + st * ly) / size;
          add += size * q ** 4;
          dth += 2 * q ** 3 * (ct * ly - st * lx);
        }
        out.add = g.r * m * add; out.slope = g.r * m * dth; out.along = g.r * m * dv;
        return out;
      };
      // a profiled tube's radii across (TubeSet.crossSection) at angle th, its slope round, its shade and its sky
      const section = (g, th, fade, along) => {
        const r = g.r;
        let rx = r, ry = r, slope = 0, slopeAlong = 0, shade = 1, sky = 1;
        if (!tb.profiled) return { rx, ry, slope, slopeAlong, shade, sky };
        if (tb.corners >= 3) {
          // a polygonal stem: a rounded regular polygon, its corners on r, rounding off as it thickens
          const rr = cs.cornerRoundRadius || [0, 0], x = rr[1] > 0 ? Math.min(1, Math.max(0, (r - rr[0]) / (rr[1] - rr[0]))) : 0;
          const rounding = cs.cornerRounding + (1 - cs.cornerRounding) * x * x * (3 - 2 * x);
          const N = tb.corners, q = rounding * r, c = r - q, wedge = Math.PI / N;
          const psi = th - 2 * wedge * Math.floor(th / (2 * wedge) + 0.5), a = Math.abs(psi);
          let R, normalAngle;
          if (a >= Math.atan2(q * Math.sin(wedge), c + q * Math.cos(wedge))) { R = (c * Math.cos(wedge) + q) / Math.cos(a - wedge); normalAngle = wedge; }
          else { R = c * Math.cos(a) + Math.sqrt(Math.max(0, q * q - (c * Math.sin(a)) ** 2)); normalAngle = Math.atan2(R * Math.sin(a), R * Math.cos(a) - c); }
          rx = ry = r + (R - r) * fade;
          slope = -R * Math.tan(normalAngle - a) * Math.sign(psi) * fade;
        } else if (cs.ribCount > 0) {
          const depth = cs.ribDepth * fade;
          rx = ry = r * (1 + depth * Math.cos(th * cs.ribCount));
          slope = -r * depth * cs.ribCount * Math.sin(th * cs.ribCount);
          shade = 0.86 + 0.14 * Math.cos(th * cs.ribCount) * fade;
        } else if (cs.padRadius > 0) {
          const f = Math.min(r, cs.padRadius), e = Math.max(0, r - cs.padRadius);
          rx = f * cs.padWidth + e; ry = f * cs.padThickness + e;
        }
        const bf = order === 0 && cs.buttressCount > 0 ? Math.max(0, 1 - along / 0.45) ** 1.8 * fade : 0, bc = Math.cos(th * cs.buttressCount);
        if (bf > 0.002 && bc > 0) {
          const add = r * cs.buttressReach * bf * bc ** 5;
          rx += add; ry += add;
          slope += -r * cs.buttressReach * bf * 5 * bc ** 4 * cs.buttressCount * Math.sin(th * cs.buttressCount);
        }
        if (oldWood) {
          const o = oldWoodAt(g, th, fade);
          rx += o.add; ry += o.add; slope += o.slope; slopeAlong = o.along; sky = o.sky;
        }
        return { rx, ry, slope, slopeAlong, shade, sky };
      };
      // each ring's frame: the point's frame normal made square to the tangent; v its arc length
      // (old wood's shape) and bv its bark's place along it, a fork's shoot's running on from its
      // parent's (TubeSet, "A fork")
      const fromParent = tb.parent >= 0 && drawn[tb.parent] && tb.parentPoint === drawn[tb.parent].count - 1 && drawn[tb.parent].ring[tb.parentPoint];
      const barkStart = fromParent ? fromParent.bv : 0;
      let arc = 0;
      for (let q = 0; q < ring.length; q++) {
        const g = ring[q];
        if (q > 0) arc += Math.hypot(...sub(g.c, ring[q - 1].c));
        let n = R.frameNormal(g.j);
        n = sub(n, g.tan.map((v) => v * dot(n, g.tan)));
        n = dot(n, n) > 1e-8 ? norm(n) : norm(cross(g.tan, Math.abs(g.tan[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
        g.n = n; g.b = cross(g.tan, n); g.r = R.radius(g.j); g.v = arc; g.bv = barkStart + arc; g.m = R.misc(g.j); g.lobes = R.lobes(g.j);
      }
      // (kept for its children: only the rings they leave from)
      const kept = seats.get(i);
      if (kept) drawn[i] = { ring: Object.fromEntries(ring.filter((g) => !g.collar && kept.has(g.j - first)).map((g) => [g.j - first, g])), count: tb.count, section, round, alongTile, first, last, profiled: tb.profiled };
      // its seat on its parent (TubeSet.junctionSwell): the parent's ring there, its bark (its
      // cross-section's radius) toward a direction, and how far a place is from its axis
      let seat = null;
      const pd = tb.parent >= 0 ? drawn[tb.parent] : null, pg = pd && pd.ring[tb.parentPoint];
      if (pg && ring.length > 1 && Math.hypot(...sub(ring[0].c, pg.c)) < pg.r * 0.75 + 1e-4) {
        const atTip = tb.parentPoint === pd.count - 1, out = norm(sub(ring[1].c, ring[0].c));
        // (fromAxis: a place's offset from the parent's axis, and [3] its distance along it)
        const fromAxis = (v) => {
          const x = v[0] - pg.c[0], y = v[1] - pg.c[1], z = v[2] - pg.c[2], past = x * pg.tan[0] + y * pg.tan[1] + z * pg.tan[2], k = atTip ? Math.min(past, 0) : past;
          return [x - pg.tan[0] * k, y - pg.tan[1] * k, z - pg.tan[2] * k, past];
        };
        const fromAxisLength = (v) => { const q = fromAxis(v); return Math.hypot(q[0], q[1], q[2]); };
        // (a round parent's bark is its radius; a profiled one's, its cross-section toward dir,
        // its old wood at dir's own place along it)
        const fraction = (pg.j - pd.first) / Math.max(1, pd.last - pd.first);
        const bark = pd.profiled ? (dir) => {
          const th = Math.atan2(dot(dir, pg.b), dot(dir, pg.n)), sec = pd.section({ ...pg, v: pg.v + (dir[3] || 0) }, th < 0 ? th + TAU : th, 1, fraction);
          return 1 / Math.hypot(Math.cos(th) / sec.rx, Math.sin(th) / sec.ry);
        } : () => pg.r;
        const up = sub(pg.tan, out.map((t) => t * dot(pg.tan, out)));
        seat = { pg, pd, out, fromAxis, bark, rb: Math.max(ring[0].r, 1e-5), swell: swells[tb.root ? 1 : 0], up: dot(up, up) > 1e-6 ? norm(up) : null, col: tintColour(set.tintColors, pg.m.tint) };
        seat.ringBark = bark(out);
        // the collar's rings, as the viewer's (TubeCurveRings): from the base to 1.5 of its radii
        // out of the bark, closing on it
        const dA = fromAxisLength(ring[0].c), span = Math.max(1e-6, fromAxisLength(ring[1].c) - dA), extra = [];
        for (const f of [1 / 4, 2 / 4, 3 / 4, 1]) {
          const u = (seat.ringBark + 1.5 * seat.rb * f * f - dA) / span;
          if (u > (extra.length ? extra[extra.length - 1].u : 0) + 1e-4 && u < 1 - 1e-4) extra.push({ u });
        }
        const g0 = ring[0], g1 = ring[1];
        ring.splice(1, 0, ...extra.map(({ u }) => {
          const g = ringAt(lerp(g0.c, g1.c, u), out, g0.j, true);
          g.n = g0.n; g.b = g0.b; g.r = g0.r + (g1.r - g0.r) * u; g.v = g0.v + (g1.v - g0.v) * u; g.bv = g0.bv + (g1.bv - g0.bv) * u; g.m = g0.m; g.lobes = g0.lobes;
          return g;
        }));
        // (the rings whose rims may reach the collar's end)
        for (const g of ring) { g.d = fromAxisLength(g.c); g.near = g.d < seat.ringBark + 1.5 * seat.rb + 1.5 * g.r; }
        // a vertex of ring g at rim point (rx, ry, rz) out from its centre, radial direction
        // (dx, dy, dz), `along` its tangent: the collar's swell of its rim, how far out of the
        // bark (x), the parent's share, its normal's turn toward the parent, the crotch side and
        // the parent's bark uv, into the scratch `jv`
        const rb = seat.rb, ringBark = seat.ringBark, swell = seat.swell, sup = seat.up;
        seat.vertex = (g, rx, ry, rz, dx, dy, dz, along, phi) => {
          let grow = 1;
          if (swell > 0) {
            const q0 = fromAxis([g.c[0] + rx, g.c[1] + ry, g.c[2] + rz]), away = Math.sqrt(q0[0] * q0[0] + q0[1] * q0[1] + q0[2] * q0[2]);
            const x = Math.min(1, Math.max(0, (away - bark(q0)) / (1.5 * rb)));
            const facing = Math.min(1.5, Math.max(0, 1 - (dx * q0[0] + dy * q0[1] + dz * q0[2]) / Math.max(away, 1e-6)));
            grow = 1 + swell * facing * (1 - x) * (1 - x);
            if (g.d < ringBark) grow = Math.min(grow, Math.max(ringBark * (0.7 + 0.2 * g.d / ringBark), Math.min(g.r, 0.97 * ringBark)) / Math.max(g.r, 1e-6));
          }
          const p = [g.c[0] + rx * grow + g.tan[0] * along, g.c[1] + ry * grow + g.tan[1] * along, g.c[2] + rz * grow + g.tan[2] * along];
          const q = fromAxis(p), away = Math.sqrt(q[0] * q[0] + q[1] * q[1] + q[2] * q[2]), b = bark(q), inv = 1 / Math.max(away, 1e-6);
          const x = Math.min(1, Math.max(0, (away - b) / (1.5 * rb))), e = Math.min(1, Math.max(0, (away - b) / (1.2 * rb)));
          const sd = sup ? Math.min(1, Math.max(0, (dx * sup[0] + dy * sup[1] + dz * sup[2] - 0.1) / 0.8)) : 0;
          const ex = p[0] - pg.c[0], ey = p[1] - pg.c[1], ez = p[2] - pg.c[2];
          const th = Math.atan2(ex * pg.b[0] + ey * pg.b[1] + ez * pg.b[2], ex * pg.n[0] + ey * pg.n[1] + ez * pg.n[2]);
          jv.grow = grow; jv.x = x; jv.share = 1 - x * x * (3 - 2 * x); jv.crotch = sd * sd * (3 - 2 * sd);
          jv.blendN = phi ? 0 : 0.85 * (1 - e * e * (3 - 2 * e)); jv.tx = q[0] * inv; jv.ty = q[1] * inv; jv.tz = q[2] * inv;
          jv.u = (th < 0 ? th + TAU : th) / TAU * pd.round; jv.v = (pg.bv + q[3]) / pd.alongTile;
        };
      }
      // a ring of S + 1 vertices (the seam doubled for uvs); dome rings lean along the tangent
      const emit = (g, phi = 0, along = 0) => {
        const base = P.length / 3, col = tintColour(set.tintColors, g.m.tint), fraction = (g.j - first) / Math.max(1, last - first);
        for (let s = 0; s <= S; s++) {
          const th = s / S * TAU, ct = Math.cos(th), st = Math.sin(th);
          const { rx, ry, slope, slopeAlong, shade, sky } = section(g, th, Math.cos(phi), fraction);
          const k = phi ? Math.max(1e-4, Math.cos(phi)) : 1;
          const rim = [0, 1, 2].map((a) => (g.n[a] * ct * rx + g.b[a] * st * ry) * k);
          let jointX = 1, share = 0, crotch = 0, blendN = 0, pu = 0, pv = 0, grow = 1;
          if (seat && g.near) {
            // where it comes out of its parent: the collar and the fillet, its normal and bark turned to the parent's
            seat.vertex(g, rim[0], rim[1], rim[2], g.n[0] * ct + g.b[0] * st, g.n[1] * ct + g.b[1] * st, g.n[2] * ct + g.b[2] * st, along, phi);
            grow = jv.grow; jointX = jv.x; share = jv.share; crotch = jv.crotch; blendN = jv.blendN; pu = jv.u; pv = jv.v;
          }
          P.push(g.c[0] + rim[0] * grow + g.tan[0] * along, g.c[1] + rim[1] * grow + g.tan[1] * along, g.c[2] + rim[2] * grow + g.tan[2] * along);
          let rad;
          if (Math.abs(slope) > 1e-7) rad = norm(cross([0, 1, 2].map((a) => g.n[a] * (-st * rx + ct * slope) + g.b[a] * (ct * rx + st * slope)), [0, 1, 2].map((a) => g.tan[a] + (g.n[a] * ct + g.b[a] * st) * slopeAlong)));
          else rad = norm([0, 1, 2].map((a) => g.n[a] * ct / Math.max(1e-5, rx) + g.b[a] * st / Math.max(1e-5, ry)));
          let nn = phi ? norm(rad.map((v, a) => v * Math.cos(phi) + g.tan[a] * Math.sin(phi))) : rad;
          if (blendN > 0) nn = norm([nn[0] + (jv.tx - nn[0]) * blendN, nn[1] + (jv.ty - nn[1]) * blendN, nn[2] + (jv.tz - nn[2]) * blendN]);
          N.push(nn[0], nn[1], nn[2]);
          UV.push(s / S * round, (g.bv + along) / alongTile);
          if (share > 0) {
            // toward the parent's colour and AO; the crotch's ridge and the collar's folds as shade
            // (the folds' mean: too fine for its rings), as the viewer's far tubes
            const pc = seat.col, ridge = (1 - 0.45 * (set.barkRidge || 0) * crotch * Math.sin(Math.PI * Math.min(1, jointX / 0.3))) * (1 - 0.15 * (set.collarWrinkles || 0) * (1 - jointX));
            C.push((col[0] * shade + (pc[0] - col[0] * shade) * share) * ridge, (col[1] * shade + (pc[1] - col[1] * shade) * share) * ridge, (col[2] * shade + (pc[2] - col[2] * shade) * share) * ridge);
            AO.push(g.m.ao * sky + (seat.pg.m.ao - g.m.ao * sky) * share);
          } else { C.push(col[0] * shade, col[1] * shade, col[2] * shade); AO.push(g.m.ao * sky); }
          WD.push(g.m.sway, g.m.flutter, g.m.phase); OR.push(order);
          JUV.push(pu, pv); JT.push(share, crotch);
        }
        return base;
      };
      const band = (a, b) => { for (let s = 0; s < S; s++) I.push(a + s, a + s + 1, b + s + 1, a + s, b + s + 1, b + s); };
      let prev = -1;
      for (const g of ring) { const cur = emit(g); if (prev >= 0) band(prev, cur); prev = cur; }
      const tip = ring[ring.length - 1];
      if (caps && tb.capEnd === 2) {   // a round end: three rings over 0.65 radii, as the mesh's
        for (let c = 1; c <= 3; c++) { const phi = c / 3 * Math.PI / 2, cur = emit(tip, phi, Math.sin(phi) * tip.r * 0.65); band(prev, cur); prev = cur; }
      } else if (caps && tb.capEnd === 1) {   // flat: a fan to the centre
        const centre = P.length / 3;
        P.push(...tip.c); N.push(...tip.tan); UV.push(0.5 * round, tip.bv / alongTile); C.push(...tintColour(set.tintColors, tip.m.tint)); AO.push(tip.m.ao); WD.push(tip.m.sway, tip.m.flutter, tip.m.phase); OR.push(order); JUV.push(0, 0); JT.push(0, 0);
        const rimBase = emit({ ...tip });
        for (let s = 0; s < S; s++) I.push(rimBase + s, rimBase + s + 1, centre);
        for (let s = 0; s <= S; s++) N.splice((rimBase + s) * 3, 3, ...tip.tan);
      }
      if (caps && tb.capStart === 2) {   // a round start (a stem's foot above the soil line): a round end's dome, facing back
        const g0 = ring[0], g = { ...g0, tan: g0.tan.map((v) => -v), b: g0.b.map((v) => -v), near: false };
        let back = emit(g);
        for (let c = 1; c <= 3; c++) { const phi = c / 3 * Math.PI / 2, cur = emit(g, phi, Math.sin(phi) * g.r * 0.65); band(back, cur); back = cur; }
      } else if (caps && tb.capStart === 1) {
        const g = ring[0], centre = P.length / 3, back = g.tan.map((v) => -v);
        P.push(...g.c); N.push(...back); UV.push(0.5, g.bv / alongTile); C.push(...tintColour(set.tintColors, g.m.tint)); AO.push(g.m.ao); WD.push(g.m.sway, g.m.flutter, g.m.phase); OR.push(order); JUV.push(0, 0); JT.push(0, 0);
        const rimBase = emit({ ...g });
        for (let s = 0; s < S; s++) I.push(rimBase + s + 1, rimBase + s, centre);
        for (let s = 0; s <= S; s++) N.splice((rimBase + s) * 3, 3, ...back);
      }
    }
    return {
      vertexCount: P.length / 3, positions: new Float32Array(P), normals: new Float32Array(N), uvs: new Float32Array(UV),
      colors: new Float32Array(C), ao: new Float32Array(AO), wind: new Float32Array(WD), order: new Float32Array(OR), indices: new Uint32Array(I),
      jointUvs: new Float32Array(JUV), joints: new Float32Array(JT)
    };
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = { tubesToMesh };
  else root.tubesToMesh = tubesToMesh;
})(typeof globalThis !== 'undefined' ? globalThis : this);
