// tubes-to-mesh.js: a Verdant TubeSet (Verdant.d.ts, API 33) as a triangle mesh, on the
// CPU. A reference for engines: one that has no GPU tube pass, or wants a mesh to keep or
// bake, ports this. It is not part of Verdant's API (the API exports tubes only) and has no
// dependencies. Its geometry is the reference shader's (the viewer, VS_TUBE), so a mesh
// made here and tubes drawn there match; docs/tubes.md explains both.
//
//   const mesh = tubesToMesh(plant.tubes, { crop: 0 });
//   // mesh.positions, normals, uvs, colors, ao, wind, order (per vertex), indices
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
//   caps   true (default): round ends where a tube's record asks for them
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
          capStart: caps & 3, capEnd: (caps >> 2) & 3, profiled: (caps & 32) !== 0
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
  function norm(a) { const l = Math.hypot(a[0], a[1], a[2]); return l > 0 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 1, 0]; }
  // a tint (0..1) along the set's colour stops, evenly spaced
  function tintColour(stops, x) {
    const s = Math.min(1, Math.max(0, x)) * (stops.length - 1), k = Math.min(Math.floor(s), stops.length - 2), u = s - k;
    return lerp(stops[k], stops[k + 1], u);
  }

  function tubesToMesh(set, opts = {}) {
    const crop = opts.crop || 0, caps = opts.caps !== false;
    // opts.barkTile: the bark maps' tile (BarkTexture.tileM): uv in tiles, a whole number round each tube
    const tile = opts.barkTile;
    const sidesOf = opts.sides || ((r, order) => (order === 0 ? 12 : order === 1 ? 8 : 6));
    const R = reader(set);
    const P = [], N = [], UV = [], C = [], AO = [], WD = [], OR = [], I = [];

    for (let i = 0; i < set.tubeCount; i++) {
      const tb = R.tube(i), first = tb.first, last = tb.first + tb.count - 1;
      if (!tb.count) continue;   // (none drawn: with a growth stream, a tube shed or not begun)
      const ring = [];   // { c, tan, n, r, j (its point) }
      const tangentAt = (j) => norm(sub(R.pos(Math.min(j + 1, last), crop), R.pos(j > first ? j - 1 : j, crop)));
      for (let j = first; j <= last; j++) ring.push({ c: R.pos(j, crop), tan: tangentAt(j), j });
      const order = tb.order, cs = set.crossSection || {};
      const round = tile ? Math.max(1, Math.round(2 * Math.PI * R.radius(first) / tile[0])) : 1, alongTile = tile ? tile[1] : 1;
      let S = Math.max(3, sidesOf(R.radius(first), order));
      if (tb.profiled) S = Math.max(S, cs.ribCount ? Math.min(48, Math.max(16, cs.ribCount * 4)) : 0, order === 0 ? (cs.buttressCount || 0) * 6 : 0);
      // a profiled tube's radii across (TubeSet.crossSection) at angle th, its slope round, and its shade
      const section = (r, th, fade, along) => {
        let rx = r, ry = r, slope = 0, shade = 1;
        if (!tb.profiled) return { rx, ry, slope, shade };
        if (cs.ribCount > 0) {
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
        return { rx, ry, slope, shade };
      };
      // each ring's frame: the point's frame normal made square to the tangent
      let arc = 0;
      for (let q = 0; q < ring.length; q++) {
        const g = ring[q];
        if (q > 0) arc += Math.hypot(...sub(g.c, ring[q - 1].c));
        let n = R.frameNormal(g.j);
        n = sub(n, g.tan.map((v) => v * dot(n, g.tan)));
        n = dot(n, n) > 1e-8 ? norm(n) : norm(cross(g.tan, Math.abs(g.tan[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
        g.n = n; g.b = cross(g.tan, n); g.r = R.radius(g.j); g.v = arc; g.m = R.misc(g.j);
      }
      // a ring of S + 1 vertices (the seam doubled for uvs); dome rings lean along the tangent
      const emit = (g, phi = 0, along = 0) => {
        const base = P.length / 3, col = tintColour(set.tintColors, g.m.tint), fraction = (g.j - first) / Math.max(1, last - first);
        for (let s = 0; s <= S; s++) {
          const th = s / S * TAU, ct = Math.cos(th), st = Math.sin(th);
          const { rx, ry, slope, shade } = section(g.r, th, Math.cos(phi), fraction);
          const k = phi ? Math.max(1e-4, Math.cos(phi)) : 1;
          const rim = [0, 1, 2].map((a) => (g.n[a] * ct * rx + g.b[a] * st * ry) * k);
          P.push(g.c[0] + rim[0] + g.tan[0] * along, g.c[1] + rim[1] + g.tan[1] * along, g.c[2] + rim[2] + g.tan[2] * along);
          let rad;
          if (Math.abs(slope) > 1e-7) rad = norm(cross([0, 1, 2].map((a) => g.n[a] * (-st * rx + ct * slope) + g.b[a] * (ct * rx + st * slope)), g.tan));
          else rad = norm([0, 1, 2].map((a) => g.n[a] * ct / Math.max(1e-5, rx) + g.b[a] * st / Math.max(1e-5, ry)));
          const nn = phi ? norm(rad.map((v, a) => v * Math.cos(phi) + g.tan[a] * Math.sin(phi))) : rad;
          N.push(nn[0], nn[1], nn[2]);
          UV.push(s / S * round, (g.v + along) / alongTile);
          C.push(col[0] * shade, col[1] * shade, col[2] * shade); AO.push(g.m.ao); WD.push(g.m.sway, g.m.flutter, g.m.phase); OR.push(order);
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
        P.push(...tip.c); N.push(...tip.tan); UV.push(0.5 * round, tip.v / alongTile); C.push(...tintColour(set.tintColors, tip.m.tint)); AO.push(tip.m.ao); WD.push(tip.m.sway, tip.m.flutter, tip.m.phase); OR.push(order);
        const rimBase = emit({ ...tip });
        for (let s = 0; s < S; s++) I.push(rimBase + s, rimBase + s + 1, centre);
        for (let s = 0; s <= S; s++) N.splice((rimBase + s) * 3, 3, ...tip.tan);
      }
      if (caps && tb.capStart === 1) {
        const g = ring[0], centre = P.length / 3, back = g.tan.map((v) => -v);
        P.push(...g.c); N.push(...back); UV.push(0.5, 0); C.push(...tintColour(set.tintColors, g.m.tint)); AO.push(g.m.ao); WD.push(g.m.sway, g.m.flutter, g.m.phase); OR.push(order);
        const rimBase = emit({ ...g });
        for (let s = 0; s < S; s++) I.push(rimBase + s + 1, rimBase + s, centre);
        for (let s = 0; s <= S; s++) N.splice((rimBase + s) * 3, 3, ...back);
      }
    }
    return {
      vertexCount: P.length / 3, positions: new Float32Array(P), normals: new Float32Array(N), uvs: new Float32Array(UV),
      colors: new Float32Array(C), ao: new Float32Array(AO), wind: new Float32Array(WD), order: new Float32Array(OR), indices: new Uint32Array(I)
    };
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = { tubesToMesh };
  else root.tubesToMesh = tubesToMesh;
})(typeof globalThis !== 'undefined' ? globalThis : this);
