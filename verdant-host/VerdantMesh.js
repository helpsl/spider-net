// @ts-nocheck
// A plant as plain triangles, on the CPU, for the page's .glb export and the tools: not part
// of the API (an engine draws PlantOutput's tubes, instances and organ sets itself, or ports
// this). Needs VerdantOutput (in Node, tools/VerdantNode.js sets it) and tubes-to-mesh.js.
//
//   supportMesh(plant.supports, plant.medium)        MeshStream of the supports' shapes, and of the
//       growing medium when there is one (its top a disc; a Block's side and bottom too)
//   plantMesh(plant, templates, { lod, maxTris })    { wood, leaves, repro, support: { pos,
//       norm, col, ao, idx }, tris, lod }: the plant at its age and season, its tubes meshed,
//       every instance alive then placed from its template's level `lod` (or coarser to stay
//       under maxTris), and its organs from `plant.organMesh` (a build with the internal flag
//       organsAsMesh) when there is one, its triangles from organMeshReproductiveFirstIndex
//       on in repro
//   plantGlb(plant, templates, name)                 Uint8Array: glTF 2.0 binary. Materials as
//       PlantOutput.materials (and a patterned fruit skin's and petals': FruitSkin.material,
//       PetalPattern.material; with Material.underside the leaves single-sided and a
//       leavesUnderside material for their back faces, a primitive of their own wound the other
//       way, its normalTexture and baseColorTexture made from the underside's image); meshes wood (tubes), leaves (organs), reproductive and
//       support, each template's finest level placed through EXT_mesh_gpu_instancing;
//       POSITION, NORMAL, TEXCOORD_0, COLOR_0 (linear, keyed colours at the season; on a
//       patterned fruit skin or petals, the colour over the one its base colour texture is
//       drawn on: the skin's ripe colour over FruitSkin.skinColor) and
//       _OCCLUSION (baked AO); the materials' images (PlantMaterials.images: the leaves' veins, the bark's maps)
//       as PNG textures. Left out: wind, timelines and playback, the crop's bend,
//       per-instance tint and AO, and instances not alive at the age.
'use strict';

(function (root) {
  const output = () => root.VerdantOutput;
  const tubesToMesh = (...a) => (root.tubesToMesh || require('./tubes-to-mesh.js').tubesToMesh)(...a);
  const ramp = (a, b, x) => (b > a ? Math.min(1, Math.max(0, (x - a) / (b - a))) : x >= a ? 1 : 0);
  const CAPSULE_SIDES = 12, MEDIUM_SIDES = 48;

  /** The supports: each capsule a tube with round ends, each box six faces; and the medium. */
  function supportMesh(supports, medium) {
    const pos = [], norm = [], uv = [], col = [], idx = [];
    const vertex = (p, n, u, v, c) => { pos.push(...p); norm.push(...n); uv.push(u, v); col.push(...c); return pos.length / 3 - 1; };
    const add = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); };
    for (const c of (supports && supports.capsules) || []) {
      const axis = unit([c.end[0] - c.start[0], c.end[1] - c.start[1], c.end[2] - c.start[2]]);
      const side = unit(cross(axis, Math.abs(axis[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), across = cross(axis, side);
      // rings from the start's pole to the end's: half spheres either side of the shaft
      const RINGS = 4, rings = [];
      for (let i = 0; i <= RINGS; i++) rings.push([c.start, -Math.cos((i / RINGS) * Math.PI / 2), Math.sin((i / RINGS) * Math.PI / 2)]);
      for (let i = 0; i <= RINGS; i++) rings.push([c.end, Math.sin((i / RINGS) * Math.PI / 2), Math.cos((i / RINGS) * Math.PI / 2)]);
      const first = pos.length / 3;
      rings.forEach(([centre, along, around], r) => {
        for (let j = 0; j <= CAPSULE_SIDES; j++) {
          const t = (j / CAPSULE_SIDES) * Math.PI * 2, out = add(add([0, 0, 0], side, Math.cos(t) * around), across, Math.sin(t) * around);
          const n = add(out, axis, along);
          vertex(add(centre, n, c.radius), unit(n), j / CAPSULE_SIDES, r / (rings.length - 1), c.color);
        }
      });
      for (let r = 0; r + 1 < rings.length; r++)
        for (let j = 0; j < CAPSULE_SIDES; j++) {
          const a = first + r * (CAPSULE_SIDES + 1) + j, b = a + CAPSULE_SIDES + 1;
          // wound counter-clockwise seen from outside (the rings turn counter-clockwise about the axis)
          idx.push(a, a + 1, b, a + 1, b + 1, b);
        }
    }
    for (const box of (supports && supports.boxes) || []) {
      const H = box.halfAxes;
      for (let k = 0; k < 3; k++)
        for (const s of [-1, 1]) {
          const n = unit(H[k].map((x) => x * s)), u = H[(k + 1) % 3], v = H[(k + 2) % 3], centre = add(box.center, H[k], s);
          const first = pos.length / 3;
          for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) vertex(add(add(centre, u, a), v, b), n, (a + 1) / 2, (b + 1) / 2, box.color);
          // wound counter-clockwise seen from outside
          if (s > 0) idx.push(first, first + 1, first + 2, first + 2, first + 1, first + 3);
          else idx.push(first, first + 2, first + 1, first + 1, first + 2, first + 3);
        }
    }
    if (medium) {
      // the top a fan about its centre, square to its normal; a Block's wall and bottom below it
      const n = unit(medium.normal), side = unit(cross(n, Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), across = cross(n, side);
      const R = medium.radiusM, D = medium.depthM, c = medium.color, bottom = add(medium.center, n, -D);
      const rim = (j) => { const t = (j / MEDIUM_SIDES) * Math.PI * 2; return add(add([0, 0, 0], side, Math.cos(t)), across, Math.sin(t)); };
      const disc = (centre, up) => {
        const first = vertex(centre, up, 0.5, 0.5, c);
        for (let j = 0; j <= MEDIUM_SIDES; j++) { const o = rim(j); vertex(add(centre, o, R), up, 0.5 + o[0] / 2, 0.5 + o[2] / 2, c); }
        // wound counter-clockwise seen from the side up faces (side × across = n)
        for (let j = 0; j < MEDIUM_SIDES; j++) up === n ? idx.push(first, first + 1 + j, first + 2 + j) : idx.push(first, first + 2 + j, first + 1 + j);
      };
      disc(medium.center, n);
      if (D > 0) {
        disc(bottom, n.map((x) => -x));
        const first = pos.length / 3;
        for (let j = 0; j <= MEDIUM_SIDES; j++) {
          const o = rim(j);
          vertex(add(medium.center, o, R), o, j / MEDIUM_SIDES, 0, c);
          vertex(add(bottom, o, R), o, j / MEDIUM_SIDES, 1, c);
        }
        for (let j = 0; j < MEDIUM_SIDES; j++) { const a = first + j * 2; idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
      }
    }
    return { vertexCount: pos.length / 3, position: new Float32Array(pos), normal: new Float32Array(norm), uv: new Float32Array(uv), color: new Float32Array(col), index: new Uint32Array(idx) };
  }

  /** keyed leaf colours blended at the season */
  function coloursAt(s, mat, season, sk) {
    const c1 = s.color || s.colors;
    if (s.color2 && mat === 'fruitSkin') return s.color2;
    if (!(s.color2 && mat === 'leaves')) return c1;
    const c2 = s.color2, c3 = s.color3 || s.color2, early = season < sk[2], f = early ? ramp(sk[0], sk[1], season) : ramp(sk[2], sk[3], season);
    const c = new Float32Array(c1.length);
    for (let i = 0; i < c.length; i++) c[i] = early ? c1[i] + (c2[i] - c1[i]) * f : c2[i] + (c3[i] - c2[i]) * f;
    return c;
  }

  /**
   * The organ mesh (PlantOutput.organMesh) as its two materials' meshes: its triangles before
   * organMeshReproductiveFirstIndex the leaves', from there the reproductive's (the flower and
   * fruit stalks, storage organs), each with only the vertices its triangles use.
   */
  function organMeshParts(plant) {
    const m = plant.organMesh;
    if (!m || !m.vertexCount) return { leaves: null, reproductive: null };
    const I = m.index, first = Math.min(I.length, Math.max(0, plant.organMeshReproductiveFirstIndex || 0));
    const part = (from, to) => {
      if (to <= from) return null;
      const remap = new Int32Array(m.vertexCount).fill(-1), used = [];
      const index = new Uint32Array(to - from);
      for (let i = from; i < to; i++) { const v = I[i]; if (remap[v] < 0) { remap[v] = used.length; used.push(v); } index[i - from] = remap[v]; }
      const out = { vertexCount: used.length, index };
      for (const [k, a] of Object.entries(m)) {
        if (k === 'vertexCount' || k === 'index' || !ArrayBuffer.isView(a) || a.length % m.vertexCount) continue;
        const per = a.length / m.vertexCount, o = new a.constructor(used.length * per);
        used.forEach((v, j) => o.set(a.subarray(v * per, v * per + per), j * per));
        out[k] = o;
      }
      return out;
    };
    return { leaves: part(0, first), reproductive: part(first, I.length) };
  }

  /** each instance alive at the plant's age, decoded */
  function liveInstances(plant, templates) {
    const O = output(), age = plant.age;
    return plant.instanceSets.map((set) => {
      const t = templates.get(set.template), d = [];
      if (t) for (let i = 0; i < set.count; i++) { const x = O.decodeInstance(set, i); if (!x.life || (x.life[0] <= age && age < x.life[1])) d.push(x); }
      return { set, t, d };
    });
  }

  function plantMesh(plant, templates, opts = {}) {
    const season = plant.season, sk = plant.seasonKeys, age = plant.age;
    const out = {};
    for (const k of ['wood', 'leaves', 'reproductive', 'support']) out[k] = { pos: [], norm: [], col: [], ao: [], idx: [] };
    /** each vertex placed by place(p, n) if given */
    const add = (s, mat, place, aoMul = 1) => {
      if (!s || !s.vertexCount) return;
      const M = out[mat === 'fruitSkin' || mat === 'petals' ? 'reproductive' : mat], base = M.pos.length / 3, P = s.position || s.positions, N = s.normal || s.normals, C = coloursAt(s, mat, season, sk), A = s.ao, I = s.index || s.indices;
      for (let i = 0; i < s.vertexCount; i++) {
        let p = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], n = [N[i * 3], N[i * 3 + 1], N[i * 3 + 2]];
        if (place) [p, n] = place(p, n);
        M.pos.push(p[0], p[1], p[2]); M.norm.push(n[0], n[1], n[2]);
        M.col.push(C ? C[i * 3] : 1, C ? C[i * 3 + 1] : 1, C ? C[i * 3 + 2] : 1);
        M.ao.push((A ? A[i] : 1) * aoMul);
      }
      for (let i = 0; i < I.length; i++) M.idx.push(base + I[i]);
    };
    if (plant.tubes) add(tubesToMesh(plant.tubes, { time: age }), 'wood');
    const organs = organMeshParts(plant);
    add(organs.leaves, 'leaves');
    add(organs.reproductive, 'reproductive');
    add(supportMesh(plant.supports, plant.medium), 'support');
    const live = liveInstances(plant, templates), O = output();
    // a part at level k: the one before where it is null (no coarser than that one)
    const levelOf = (p, k) => { let L = Math.min(k, p.lods.length - 1); while (L > 0 && !p.lods[L]) L--; return p.lods[L] && O.decodeTemplateMesh(p.lods[L]); };
    const trisAt = (k) => live.reduce((a, { t, d }) => a + (t ? d.length * t.parts.reduce((b, p) => { const l = levelOf(p, k); return b + (l ? l.index.length / 3 : 0); }, 0) : 0), 0);
    let lod = opts.lod != null ? opts.lod : 0;
    if (opts.lod == null && opts.maxTris) while (lod < 3 && trisAt(lod) > opts.maxTris) lod++;
    for (const { t, d } of live) {
      if (!t) continue;
      for (const x of d) {
        const s = x.scale || 1e-9;
        const place = (p, n) => [
          [0, 1, 2].map((k) => x.pos[k] + x.X[k] * p[0] + x.Y[k] * p[1] + x.Z[k] * p[2]),
          [0, 1, 2].map((k) => (x.X[k] * n[0] + x.Y[k] * n[1] + x.Z[k] * n[2]) / s)
        ];
        for (const part of t.parts) add(levelOf(part, lod), part.material, place, x.ao);
      }
    }
    const mesh = (m) => ({ pos: Float32Array.from(m.pos), norm: Float32Array.from(m.norm), col: Float32Array.from(m.col), ao: Float32Array.from(m.ao), idx: Uint32Array.from(m.idx) });
    const r = { wood: mesh(out.wood), leaves: mesh(out.leaves), repro: mesh(out.reproductive), support: mesh(out.support), lod };
    r.tris = (r.wood.idx.length + r.leaves.idx.length + r.repro.idx.length + r.support.idx.length) / 3;
    return r;
  }

  // An RGBA8 image (PlantMaterials.images) as a PNG: its deflate stream in stored blocks
  // (uncompressed), no colour space chunk (the values are linear, as glTF's normal textures)
  let crcTable = null;
  function pngOf(image) {
    if (!crcTable) {
      crcTable = new Uint32Array(256);
      for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcTable[n] = c >>> 0; }
    }
    const crc = (bytes) => { let c = 0xffffffff; for (let i = 0; i < bytes.length; i++) c = crcTable[(c ^ bytes[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
    const { width, height, pixels } = image, rowBytes = width * 4 + 1;
    const raw = new Uint8Array(rowBytes * height);
    for (let y = 0; y < height; y++) raw.set(pixels.subarray(y * width * 4, (y + 1) * width * 4), y * rowBytes + 1);
    const BLOCK = 65535, blocks = Math.max(1, Math.ceil(raw.length / BLOCK)), z = new Uint8Array(2 + raw.length + blocks * 5 + 4);
    z[0] = 0x78; z[1] = 0x01;
    let at = 2, a = 1, b = 0;
    for (let i = 0; i < blocks; i++) {
      const part = raw.subarray(i * BLOCK, Math.min(raw.length, (i + 1) * BLOCK)), n = part.length;
      z[at++] = i === blocks - 1 ? 1 : 0; z[at++] = n & 255; z[at++] = n >>> 8; z[at++] = ~n & 255; z[at++] = (~n >>> 8) & 255;
      z.set(part, at); at += n;
    }
    for (let i = 0; i < raw.length; i++) { a = (a + raw[i]) % 65521; b = (b + a) % 65521; }
    new DataView(z.buffer).setUint32(at, ((b << 16) | a) >>> 0);
    const chunk = (type, data) => {
      const out = new Uint8Array(12 + data.length), dv = new DataView(out.buffer);
      dv.setUint32(0, data.length);
      for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
      out.set(data, 8);
      dv.setUint32(8 + data.length, crc(out.subarray(4, 8 + data.length)));
      return out;
    };
    const header = new Uint8Array(13), hv = new DataView(header.buffer);
    hv.setUint32(0, width); hv.setUint32(4, height); header[8] = 8; header[9] = 6;
    const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', z), chunk('IEND', new Uint8Array(0))];
    const png = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let o = 0;
    for (const p of parts) { png.set(p, o); o += p.length; }
    return png;
  }

  function plantGlb(plant, templates, name) {
    const season = plant.season, sk = plant.seasonKeys;
    const chunks = [], bufferViews = [], accessors = [];
    let byteLength = 0;
    const view = (bytes, target) => {
      const pad = (4 - (byteLength % 4)) % 4;
      if (pad) { chunks.push(new Uint8Array(pad)); byteLength += pad; }
      chunks.push(new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength));
      const v = { buffer: 0, byteOffset: byteLength, byteLength: bytes.byteLength };
      if (target) v.target = target;
      bufferViews.push(v); byteLength += bytes.byteLength;
      return bufferViews.length - 1;
    };
    const TYPES = { 1: 'SCALAR', 2: 'VEC2', 3: 'VEC3', 4: 'VEC4' };
    const accessor = (arr, n, { target = 34962, minmax = false } = {}) => {
      const count = arr.length / n, a = { bufferView: view(arr, target), componentType: arr instanceof Uint32Array ? 5125 : 5126, count, type: TYPES[n] };
      if (minmax) {
        const lo = Array(n).fill(Infinity), hi = Array(n).fill(-Infinity);
        for (let i = 0; i < count; i++) for (let k = 0; k < n; k++) { const v = arr[i * n + k]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; }
        a.min = lo; a.max = hi;
      }
      accessors.push(a); return accessors.length - 1;
    };
    const matNames = ['wood', 'leaves', 'reproductive', 'support'];
    const materials = matNames.map((k) => plant.materials[k]);
    // (with Material.underside: the leaves' back faces as a primitive of their own, wound the
    // other way, in a material of the underside's: glTF has no back-face material)
    const under = plant.materials.leaves.underside, imageCount = (plant.materials.images || []).length, leafSum = [0, 0, 0, 0];
    if (under) {
      const { underside, ...leaves } = plant.materials.leaves;
      materials[matNames.indexOf('leaves')] = { ...leaves, doubleSided: false };
      matNames.push('leavesUnderside');
      // (its normal map and colour from the underside's image, where the leaves' images were
      // baked: LeafUnderside.texture; without, the leaves' own material on the back faces)
      materials.push(underside.texture
        ? { ...leaves, name: 'leavesUnderside', doubleSided: false, normalTexture: { index: imageCount, scale: underside.texture.scale },
          pbrMetallicRoughness: { ...leaves.pbrMetallicRoughness, baseColorTexture: { index: imageCount + 1 } } }
        : { ...leaves, name: 'leavesUnderside', doubleSided: false });
    }
    for (const k of ['fruitSkin', 'petals']) if (plant.materials[k]) { matNames.push(k); materials.push(plant.materials[k].material); }
    const extensionsUsed = new Set();
    for (const m of materials) for (const e of Object.keys(m.extensions || {})) extensionsUsed.add(e);
    // a patterned surface's base colour texture is its albedo drawn on its own colour
    // (FruitSkin.skinColor; PetalPattern.baseColor to tipColor along v): its COLOR_0 that over it
    const ownColours = (s, material, c) => {
      const skin = material === 'fruitSkin' && plant.materials.fruitSkin, petals = material === 'petals' && plant.materials.petals, UV = s.uv || s.uvs;
      if (!c || !(skin || (petals && UV))) return c;
      const out = new Float32Array(c.length);
      for (let i = 0; i < c.length / 3; i++) for (let k = 0; k < 3; k++) {
        const own = skin ? skin.skinColor[k] : petals.baseColor[k] + (petals.tipColor[k] - petals.baseColor[k]) * Math.min(1, Math.max(0, UV[i * 2 + 1]));
        out[i * 3 + k] = own > 1e-4 ? Math.min(1, c[i * 3 + k] / own) : 1;
      }
      return out;
    };
    const primitive = (s, material) => {
      const n = s && s.vertexCount;
      if (!n) return null;
      const P = s.position || s.positions, N = s.normal || s.normals, UV = s.uv || s.uvs, idx = s.index || s.indices, col = ownColours(s, material, coloursAt(s, material, season, sk));
      // glTF requires unit normals: renormalise what quantising left
      const Nn = Float32Array.from(N);
      for (let i = 0; i < n; i++) {
        const l = Math.hypot(Nn[i * 3], Nn[i * 3 + 1], Nn[i * 3 + 2]);
        if (l > 0) for (let k = 0; k < 3; k++) Nn[i * 3 + k] /= l; else Nn[i * 3 + 1] = 1;
      }
      const attributes = { POSITION: accessor(Float32Array.from(P), 3, { minmax: true }), NORMAL: accessor(Nn, 3) };
      if (UV) attributes.TEXCOORD_0 = accessor(Float32Array.from(UV), 2);
      if (col) attributes.COLOR_0 = accessor(Float32Array.from(col, (v) => Math.min(1, Math.max(0, v))), 3);
      if (s.ao) attributes._OCCLUSION = accessor(Float32Array.from(s.ao, (v) => Math.min(1, Math.max(0, v))), 1);
      const front = { attributes, indices: accessor(Uint32Array.from(idx), 1, { target: 34963 }), material: matNames.indexOf(material) };
      if (!(under && material === 'leaves')) return front;
      if (col) for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) leafSum[k] += col[i * 3 + k]; leafSum[3]++; }
      const back = Uint32Array.from(idx);
      for (let i = 0; i + 2 < back.length; i += 3) { const v = back[i + 1]; back[i + 1] = back[i + 2]; back[i + 2] = v; }
      return [front, { attributes: { ...attributes, NORMAL: accessor(Nn.map((v) => -v), 3) }, indices: accessor(back, 1, { target: 34963 }), material: matNames.indexOf('leavesUnderside') }];
    };
    const meshes = [], nodes = [];
    const addMesh = (meshName, prims, extra) => {
      const p = prims.flat().filter(Boolean);
      if (!p.length) return;
      meshes.push({ name: meshName, primitives: p });
      nodes.push({ name: meshName, mesh: meshes.length - 1, ...extra });
    };
    const barkMaps = plant.materials.wood.extras && plant.materials.wood.extras.bark && plant.materials.wood.extras.bark.texture;
    addMesh('wood', [plant.tubes ? primitive(tubesToMesh(plant.tubes, { barkTile: barkMaps ? barkMaps.tileM : undefined }), 'wood') : null]);
    const organs = organMeshParts(plant);
    addMesh('leaves', [primitive(organs.leaves, 'leaves')]);
    addMesh('reproductive', [primitive(organs.reproductive, 'reproductive')]);
    addMesh('support', [primitive(supportMesh(plant.supports, plant.medium), 'support')]);
    liveInstances(plant, templates).forEach(({ t, d }, si) => {
      if (!t || !d.length) return;
      const T = [], R = [], Sc = [];
      for (const x of d) {
        const s = x.scale || 1e-9, m = [x.X.map((v) => v / s), x.Y.map((v) => v / s), x.Z.map((v) => v / s)];   // columns
        const m00 = m[0][0], m11 = m[1][1], m22 = m[2][2], tr = m00 + m11 + m22;
        let q;
        if (tr > 0) { const k = 0.5 / Math.sqrt(tr + 1); q = [(m[1][2] - m[2][1]) * k, (m[2][0] - m[0][2]) * k, (m[0][1] - m[1][0]) * k, 0.25 / k]; }
        else if (m00 > m11 && m00 > m22) { const k = 2 * Math.sqrt(1 + m00 - m11 - m22); q = [0.25 * k, (m[1][0] + m[0][1]) / k, (m[2][0] + m[0][2]) / k, (m[1][2] - m[2][1]) / k]; }
        else if (m11 > m22) { const k = 2 * Math.sqrt(1 + m11 - m00 - m22); q = [(m[1][0] + m[0][1]) / k, 0.25 * k, (m[2][1] + m[1][2]) / k, (m[2][0] - m[0][2]) / k]; }
        else { const k = 2 * Math.sqrt(1 + m22 - m00 - m11); q = [(m[2][0] + m[0][2]) / k, (m[2][1] + m[1][2]) / k, 0.25 * k, (m[0][1] - m[1][0]) / k]; }
        const ql = Math.hypot(...q);
        T.push(...x.pos); R.push(...q.map((v) => v / ql)); Sc.push(s, s, s);
      }
      const prims = t.parts.map((p) => (p.lods[0] ? primitive(output().decodeTemplateMesh(p.lods[0]), p.material) : null));
      extensionsUsed.add('EXT_mesh_gpu_instancing');
      addMesh(t.kind + ' ' + si, prims, { extensions: { EXT_mesh_gpu_instancing: { attributes: {
        TRANSLATION: accessor(new Float32Array(T), 3), ROTATION: accessor(new Float32Array(R), 4), SCALE: accessor(new Float32Array(Sc), 3) } } } });
    });
    // instance attributes are not vertex buffers: no target on their views
    for (const n of nodes) {
      const ex = n.extensions && n.extensions.EXT_mesh_gpu_instancing;
      if (ex) for (const a of Object.values(ex.attributes)) delete bufferViews[accessors[a].bufferView].target;
    }
    // the materials' images (their textures index them)
    const sources = (plant.materials.images || []).slice();
    if (under?.texture) {
      // the underside's image as glTF reads it on a back face: a normal map (its RG turned with
      // the face, B out of it) and a base colour toward the sori's (over the leaves' mean colour)
      const im = sources[under.texture.index], px = im.pixels, normal = new Uint8Array(px.length), tone = new Uint8Array(px.length);
      const mean = [0, 1, 2].map((k) => (leafSum[3] ? leafSum[k] / leafSum[3] : 0.1)), toward = under.soriColor.map((c, k) => Math.min(1, c / Math.max(1e-3, mean[k])));
      for (let i = 0; i < px.length; i += 4) {
        const x = px[i] / 127.5 - 1, y = px[i + 1] / 127.5 - 1, cover = px[i + 2] / 255;
        normal[i] = 255 - px[i]; normal[i + 1] = 255 - px[i + 1]; normal[i + 2] = Math.round(127.5 + 127.5 * Math.sqrt(Math.max(0, 1 - x * x - y * y))); normal[i + 3] = 255;
        for (let k = 0; k < 3; k++) tone[i + k] = Math.round(255 * (1 + (toward[k] - 1) * cover));
        tone[i + 3] = 255;
      }
      sources.push({ ...im, pixels: normal, repeat: false }, { ...im, pixels: tone, repeat: false });
    }
    const images = sources.map((im) => ({ bufferView: view(pngOf(im)), mimeType: 'image/png' }));
    const gltf = {
      asset: { version: '2.0', generator: 'Verdant' },
      extensionsUsed: [...extensionsUsed],
      scene: 0, scenes: [{ name: name || 'plant', nodes: nodes.map((_, i) => i) }],
      nodes, meshes, materials, accessors, bufferViews, buffers: [{ byteLength }]
    };
    if (images.length) {
      gltf.images = images;
      // (sampler 0 clamped at the edges, 1 repeating: Image.repeat)
      gltf.textures = images.map((_, i) => ({ source: i, sampler: sources[i].repeat ? 1 : 0 }));
      gltf.samplers = [{ magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 }, { magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }];
    }
    if (extensionsUsed.has('EXT_mesh_gpu_instancing')) gltf.extensionsRequired = ['EXT_mesh_gpu_instancing'];
    const json = new TextEncoder().encode(JSON.stringify(gltf)), jsonLength = json.length + ((4 - (json.length % 4)) % 4);
    const binLength = byteLength + ((4 - (byteLength % 4)) % 4), total = 12 + 8 + jsonLength + 8 + binLength;
    const glb = new Uint8Array(total), dv = new DataView(glb.buffer);
    dv.setUint32(0, 0x46546c67, true); dv.setUint32(4, 2, true); dv.setUint32(8, total, true);
    dv.setUint32(12, jsonLength, true); dv.setUint32(16, 0x4e4f534a, true);
    glb.set(json, 20); glb.fill(0x20, 20 + json.length, 20 + jsonLength);
    dv.setUint32(20 + jsonLength, binLength, true); dv.setUint32(24 + jsonLength, 0x004e4942, true);
    let at = 28 + jsonLength;
    for (const c of chunks) { glb.set(c, at); at += c.byteLength; }
    return glb;
  }

  const api = { supportMesh, plantMesh, plantGlb };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.VerdantMesh = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
