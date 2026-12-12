// node PresetCheck.js [preset ...] [key=value ...]: builds every preset (or those
// named) with the module (src/verdant-viewer/package) and prints a row each: triangles per
// mesh, non-finite positions or normals, degenerate triangles, each mesh's lowest point and
// vertices below ground (y < -2 cm). AGE=0.5 builds at that age; G=0 in weightlessness;
// key=value sets any flat parameter (JSON values). Exits 1 if a build throws or on any NaN.
'use strict';
const { load, overrides } = require('./VerdantNode.js');
const { plantMesh } = require('../VerdantMesh.js');

const args = process.argv.slice(2);
load().then((V) => {
const over = overrides(args.filter((a) => a.includes('=')));
if (process.env.AGE) over.ontogenyAge = +process.env.AGE;
if (process.env.G) over.gravity = +process.env.G;
const names = args.filter((a) => !a.includes('='));

const nan = (m) => { let k = 0; for (const a of [m.pos, m.norm]) for (let i = 0; i < a.length; i++) if (!Number.isFinite(a[i])) k++; return k; };
const degen = (m) => {
  let d = 0;
  const P = m.pos, I = m.idx;
  for (let i = 0; i < I.length; i += 3) {
    const a = I[i] * 3, c = I[i + 1] * 3, e = I[i + 2] * 3;
    const u = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]], v = [P[e] - P[a], P[e + 1] - P[a + 1], P[e + 2] - P[a + 2]];
    const x = u[1] * v[2] - u[2] * v[1], y = u[2] * v[0] - u[0] * v[2], z = u[0] * v[1] - u[1] * v[0];
    if (Math.sqrt(x * x + y * y + z * z) < 1e-12) d++;
  }
  return d;
};
const low = (m) => { let lo = Infinity, below = 0; for (let i = 1; i < m.pos.length; i += 3) { lo = Math.min(lo, m.pos[i]); if (m.pos[i] < -0.02) below++; } return m.pos.length ? lo.toFixed(2) + (below ? ` (${below} below)` : '') : '-'; };

let fails = 0;
for (const name of names.length ? names : V.presets) {
  let r;
  try {
    const { plant, templates } = V.build(V.flat(name, { ...over, organsAsMesh: true }));
    r = plantMesh(plant, templates, { maxTris: 2e7 });
  } catch (e) { fails++; console.log(name.padEnd(10), 'THROWS', e.message); continue; }
  const M = [r.wood, r.leaves, r.repro, r.support], n = M.reduce((a, m) => a + nan(m), 0);
  if (n) fails++;
  console.log([name.padEnd(10), 'tris wood/leaves/repro/support', ...M.map((m) => m.idx.length / 3), r.lod ? `(instances at level ${r.lod})` : '',
    'NaN', n, 'degen', M.reduce((a, m) => a + degen(m), 0), 'lowest', ...M.map(low)].join(' '));
}
process.exit(fails ? 1 : 0);
});
