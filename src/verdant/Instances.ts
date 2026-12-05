import type { InstanceSet } from "./package/Verdant";

/** Floats per instance once decoded: position, the template's X, Y, Z axes (scaled), bend (direction x, y, curvature), (unused), colour scale, order, ambient occlusion, sway, flutter, phase. */
export const InstanceFloats = 22;

/** An instance set decoded to floats (the layout above); timelines in season units (for TimelineAt), load offsets in metres. */
export interface DecodedInstances {
  instances: Float32Array;
  timeline?: Float32Array;
  loadOffset?: Float32Array;
}

const TimeAlways = -2, TimeNever = 3;

function fromHalf(h: number) {
  const e = (h >>> 10) & 0x1f, m = h & 0x3ff, sign = h & 0x8000 ? -1 : 1;
  return sign * (e === 0 ? m * 2 ** -24 : e === 31 ? (m ? NaN : Infinity) : (1 + m / 1024) * 2 ** (e - 15));
}

/**
 * Verdant's quantised instance set (package/Verdant.d.ts InstanceSet: 24 bytes
 * an instance, codes over per-set ranges) as plain floats, as its reference
 * decoder (VerdantOutput.js decodeInstance) reads them.
 */
export function DecodeInstances(set: InstanceSet): DecodedInstances {
  const n = set.count, out = new Float32Array(n * InstanceFloats);
  const dv = new DataView(set.instances.buffer, set.instances.byteOffset, set.instances.byteLength);
  const [cLo, cHi] = set.colorRange, [pLo, pHi] = set.phaseRange;
  const bendMax = set.bendMax ?? 0;
  const bend = set.bend && bendMax ? new DataView(set.bend.buffer, set.bend.byteOffset, set.bend.byteLength) : null;
  for (let i = 0; i < n; i++) {
    const b = i * 24, o = i * InstanceFloats;
    for (let k = 0; k < 3; k++)
      out[o + k] = set.positionMin[k] + dv.getUint16(b + k * 2, true) / 65535 * set.positionRange[k];
    const s = fromHalf(dv.getUint16(b + 6, true));
    let x = Math.max(-1, dv.getInt16(b + 8, true) / 32767), y = Math.max(-1, dv.getInt16(b + 10, true) / 32767);
    let z = Math.max(-1, dv.getInt16(b + 12, true) / 32767), w = Math.max(-1, dv.getInt16(b + 14, true) / 32767);
    const l = Math.hypot(x, y, z, w) || 1;
    x /= l; y /= l; z /= l; w /= l;
    out.set([
      (1 - 2 * (y * y + z * z)) * s, 2 * (x * y + z * w) * s, 2 * (x * z - y * w) * s,
      2 * (x * y - z * w) * s, (1 - 2 * (x * x + z * z)) * s, 2 * (y * z + x * w) * s,
      2 * (x * z + y * w) * s, 2 * (y * z - x * w) * s, (1 - 2 * (x * x + y * y)) * s,
    ], o + 3);
    if (bend) {
      out[o + 12] = Math.max(-1, bend.getInt8(i * 4) / 127);
      out[o + 13] = Math.max(-1, bend.getInt8(i * 4 + 1) / 127);
      out[o + 14] = bend.getUint16(i * 4 + 2, true) / 65535 * bendMax;
    }
    out[o + 17] = dv.getUint8(b + 22) / 20;
    out[o + 16] = cLo + dv.getUint8(b + 17) / 255 * (cHi - cLo);
    out[o + 18] = dv.getUint8(b + 16) / 255;
    out[o + 19] = dv.getUint8(b + 18) / 255 * set.swayMax;
    out[o + 20] = dv.getUint8(b + 19) / 255;
    out[o + 21] = pLo + dv.getUint16(b + 20, true) / 65535 * (pHi - pLo);
  }
  const decoded: DecodedInstances = { instances: out };
  if (set.timelineMin) {
    const min = set.timelineMin, range = set.timelineRange ?? [0, 0, 0, 0], codes = set.timeline;
    const timeline = new Float32Array(n * 4);
    for (let i = 0; i < n; i++)
      for (let k = 0; k < 4; k++) {
        if (!codes) { timeline[i * 4 + k] = min[k]; continue; }
        const c = codes[i * 4 + k];
        timeline[i * 4 + k] = c === 0 ? TimeAlways : c === 255 ? TimeNever : min[k] + (c - 1) / 253 * range[k];
      }
    decoded.timeline = timeline;
  }
  if (set.loadOffset && set.loadOffsetMax) {
    const lo = set.loadOffset, m = set.loadOffsetMax;
    decoded.loadOffset = Float32Array.from(lo, (v) => Math.max(-1, v / 32767) * m);
  }
  return decoded;
}
