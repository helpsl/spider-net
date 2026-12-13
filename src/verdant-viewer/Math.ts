/** Small vector and matrix helpers for the Verdant viewer (column-major 4x4, as WebGL takes them). */
export type Vec3 = [number, number, number];

export const Clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const Deg2Rad = (d: number) => d * Math.PI / 180;

export const V3 = {
  sub: (a: readonly number[], b: readonly number[]): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  scale: (a: readonly number[], s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s],
  addS: (a: readonly number[], b: readonly number[], s: number): Vec3 => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s],
  dot: (a: readonly number[], b: readonly number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a: readonly number[], b: readonly number[]): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  norm(a: readonly number[]): Vec3 { const l = Math.hypot(a[0], a[1], a[2]); return l > 1e-7 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 1, 0]; },
};

export const M4 = {
  persp(fov: number, aspect: number, n: number, f: number) {
    const t = 1 / Math.tan(fov * 0.5), nf = 1 / (n - f);
    return new Float32Array([t / aspect, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) * nf, -1, 0, 0, 2 * f * n * nf, 0]);
  },
  lookAt(eye: readonly number[], tgt: readonly number[], up: readonly number[]) {
    const z = V3.norm(V3.sub(eye, tgt)), x = V3.norm(V3.cross(up, z)), y = V3.cross(z, x);
    return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -V3.dot(x, eye), -V3.dot(y, eye), -V3.dot(z, eye), 1]);
  },
  ortho(l: number, r: number, b: number, t: number, n: number, f: number) {
    return new Float32Array([2 / (r - l), 0, 0, 0, 0, 2 / (t - b), 0, 0, 0, 0, -2 / (f - n), 0, -(r + l) / (r - l), -(t + b) / (t - b), -(f + n) / (f - n), 1]);
  },
  /** The inverse of a 4x4 (cofactors); the identity where it has none. */
  invert(m: Float32Array) {
    const o = new Float32Array(16);
    const [a00, a01, a02, a03, a10, a11, a12, a13, a20, a21, a22, a23, a30, a31, a32, a33] = m;
    const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10, b03 = a01 * a12 - a02 * a11;
    const b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12, b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30;
    const b08 = a20 * a33 - a23 * a30, b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
    const det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
    if (!det) return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    const k = 1 / det;
    o[0] = (a11 * b11 - a12 * b10 + a13 * b09) * k; o[1] = (a02 * b10 - a01 * b11 - a03 * b09) * k;
    o[2] = (a31 * b05 - a32 * b04 + a33 * b03) * k; o[3] = (a22 * b04 - a21 * b05 - a23 * b03) * k;
    o[4] = (a12 * b08 - a10 * b11 - a13 * b07) * k; o[5] = (a00 * b11 - a02 * b08 + a03 * b07) * k;
    o[6] = (a32 * b02 - a30 * b05 - a33 * b01) * k; o[7] = (a20 * b05 - a22 * b02 + a23 * b01) * k;
    o[8] = (a10 * b10 - a11 * b08 + a13 * b06) * k; o[9] = (a01 * b08 - a00 * b10 - a03 * b06) * k;
    o[10] = (a30 * b04 - a31 * b02 + a33 * b00) * k; o[11] = (a21 * b02 - a20 * b04 - a23 * b00) * k;
    o[12] = (a11 * b07 - a10 * b09 - a12 * b06) * k; o[13] = (a00 * b09 - a01 * b07 + a02 * b06) * k;
    o[14] = (a31 * b01 - a30 * b03 - a32 * b00) * k; o[15] = (a20 * b03 - a21 * b01 + a22 * b00) * k;
    return o;
  },
  mul(a: Float32Array, b: Float32Array) {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++)
      for (let r = 0; r < 4; r++)
        o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    return o;
  },
};
