import type { TubeSet } from "../../verdant/package/Verdant";

/**
 * A tree's wood as Verdant's tubes (package/Verdant.d.ts TubeSet; its
 * docs/tubes.md), for the GPU to build (NearTrees: one instance a segment,
 * as many sides as its size on screen calls for). Worked out once here, in
 * the tree worker, at the plant's age, as Verdant's reference
 * (docs/tubes-to-mesh.js) does: each tube standing then, its points formed
 * by then and its growing tip; at each, a ring's centre, radius, frame
 * (the point's frame normal made square to the tangent) and look. The GPU
 * then only turns each ring's frame round it.
 */

/** Texels (RGBA32F) a ring: centre and radius; frame normal and AO; tangent and colour (packed: TubeColour). */
export const TubeTexels = 3;
/** Rings a row of the texture. */
export const TubeRowRings = 1024;
/** A tip instance's ring with this bit set has a round end (else flat). */
export const RoundTip = 0x80000000;

/** The rings' texture data, and the segments and tips: each its ring, order, and where it is (its middle; its radius). */
export interface TubeRings {
  Rings: Float32Array;
  Segments: { ring: number, order: number, at: number[], radius: number }[];
  Tips: { ring: number, order: number, at: number[], radius: number }[];
}

/** An sRGB colour (0..1 each) packed into a float (exact: under 2^24), as the shader unpacks it. */
const TubeColour = (c: number[]) => [0, 1, 2].reduce((v, k) => v * 256 + Math.round(Math.min(1, Math.max(0, c[k])) * 255), 0);

/**
 * The tubes of branch order `fromOrder` and finer, at the plant's age, with
 * the crop's weight `crop` (0..1: each point moved by its loadOffset times
 * it, as the wood mesh is) and colours times `tint`.
 */
export function DecodeTubes(set: TubeSet, crop: number, tint: number, fromOrder: number): TubeRings {
  const tv = new DataView(set.tubes.buffer, set.tubes.byteOffset, set.tubes.byteLength);
  const pv = new DataView(set.points.buffer, set.points.byteOffset, set.points.byteLength);
  const pb = set.points, t = set.age;
  const pos = (j: number) => {
    const c = j * 28, p = [0, 1, 2].map((k) => set.positionMin[k] + pv.getUint16(c + k * 2, true) / 65535 * set.positionRange[k]);
    if (crop && set.loadOffset && set.loadOffsetMax)
      for (let k = 0; k < 3; k++)
        p[k] += Math.max(-1, set.loadOffset[j * 3 + k] / 32767) * set.loadOffsetMax * crop;
    return p;
  };
  const formed = (j: number) => pv.getUint16(j * 28 + 8, true) / 65535 * set.timeMax;
  const s8 = (b: number) => Math.max(-1, b / 127);
  const frameNormal = (j: number) => {
    const u = s8(pv.getInt8(j * 28 + 6)), v = s8(pv.getInt8(j * 28 + 7)), z = 1 - Math.abs(u) - Math.abs(v);
    return norm(z < 0 ? [(1 - Math.abs(v)) * Math.sign(u || 1), (1 - Math.abs(u)) * Math.sign(v || 1), z] : [u, v, z]);
  };
  // The radius at t from the point's six keys: linear between them, held outside.
  const radius = (j: number, end: number) => {
    const c = j * 28, f = formed(j), span = Math.max(0, end - f);
    const top = pv.getUint16(c + 10, true) / 65535 * set.radiusMax;
    const T = [f], R = [17, 18, 19, 20, 21, 27].map((b) => top * (pb[c + b] / 255) ** 2);
    for (let k = 1; k < 6; k++)
      T.push(f + pb[c + 11 + k] / 255 * span);
    if (t <= T[0])
      return R[0];
    for (let k = 0; k < 5; k++)
      if (t <= T[k + 1])
        return T[k + 1] > T[k] ? R[k] + (R[k + 1] - R[k]) * (t - T[k]) / (T[k + 1] - T[k]) : R[k + 1];
    return R[5];
  };
  const stops = set.tintColors;
  const colour = (x: number) => {
    const s = Math.min(1, Math.max(0, x)) * (stops.length - 1), k = Math.min(Math.floor(s), stops.length - 2), u = s - k;
    return [0, 1, 2].map((a) => (stops[k][a] + (stops[k + 1][a] - stops[k][a]) * u) * tint);
  };

  const rings: number[] = [];
  const segments: TubeRings['Segments'] = [], tips: TubeRings['Tips'] = [];
  for (let i = 0; i < set.tubeCount; i++) {
    const b = i * 16, d = tv.getUint16(b + 12, true), order = set.tubes[b + 14], capEnd = (set.tubes[b + 15] >> 2) & 3;
    const first = tv.getUint32(b, true), last = first + tv.getUint16(b + 4, true) - 1;
    const death = d === 65535 ? Infinity : d / 65534 * set.age, end = Math.min(set.age, death);
    if (order < fromOrder || death <= t || formed(first) > t)
      continue;   // the trunk and limbs (the mesh's), not yet grown, or shed
    // Its points formed by t, and the growing tip towards the next.
    let k = first;
    while (k < last && formed(k + 1) <= t)
      k++;
    const tangentAt = (j: number) => norm(sub(pos(Math.min(j + 1, last)), pos(j > first ? j - 1 : j)));
    const along: { c: number[], tan: number[], j: number }[] = [];
    for (let j = first; j <= k; j++)
      along.push({ c: pos(j), tan: tangentAt(j), j });
    if (k < last) {
      const f0 = formed(k), f1 = formed(k + 1), grow = f1 > f0 ? Math.min(1, Math.max(0, (t - f0) / (f1 - f0))) : 1;
      if (grow > 0) {
        const a = pos(k), c = pos(k + 1);
        along.push({ c: lerp(a, c, grow), tan: norm(sub(c, a)), j: k + 1 });
      }
    }
    if (along.length < 2)
      continue;
    const firstRing = rings.length / (TubeTexels * 4);
    along.forEach((g, q) => {
      let n = frameNormal(g.j);
      n = sub(n, g.tan.map((v) => v * dot(n, g.tan)));
      n = dot(n, n) > 1e-8 ? norm(n) : norm(cross(g.tan, Math.abs(g.tan[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
      const r = radius(g.j, end), c = g.j * 28;
      rings.push(g.c[0], g.c[1], g.c[2], r, n[0], n[1], n[2], pb[c + 22] / 255, g.tan[0], g.tan[1], g.tan[2], TubeColour(colour(pb[c + 23] / 255)));
      if (q > 0) {
        const p = along[q - 1].c;
        segments.push({ ring: firstRing + q - 1, order, at: lerp(p, g.c, 0.5), radius: Math.max(r, rings[(firstRing + q - 1) * TubeTexels * 4 + 3]) });
      }
    });
    if (capEnd) {
      const tip = along[along.length - 1];
      tips.push({ ring: (firstRing + along.length - 1) | (capEnd === 2 ? RoundTip : 0), order, at: tip.c, radius: rings[rings.length - TubeTexels * 4 + 3] });
    }
  }
  // (Rows filled out to the texture's width.)
  const count = rings.length / (TubeTexels * 4), padded = new Float32Array(Math.max(1, Math.ceil(count / TubeRowRings)) * TubeRowRings * TubeTexels * 4);
  padded.set(rings);
  return { Rings: padded, Segments: segments, Tips: tips };
}

const sub = (a: number[], b: number[]) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const lerp = (a: number[], b: number[], u: number) => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
function norm(a: number[]) {
  const l = Math.hypot(a[0], a[1], a[2]);
  return l > 0 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 1, 0];
}
