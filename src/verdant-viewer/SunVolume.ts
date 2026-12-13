import { MakeProg, Loc } from './Gl';
import { M4, V3 } from './Math';
import { scene } from './Scene';

/**
 * The sun's light through the plant, as a volume in the sun's frame: what of the plant the
 * sun's rays meet by depth, and the light left at each depth (the share of a cell's rays
 * that have met nothing yet, between its layers' boundaries as if spread evenly within
 * each layer). Filled by SunDraws draws of the passes from the sun at rest (no wind), each
 * fragment marking its depth's layer met (FsSunCountOf: each draw 4 × targets of the
 * layers, each a channel of its colour targets, blended to saturate at 1), then each cell's
 * SunSamples² pixels into the light left at each layer's boundary (FsSunGatherOf). Drawn
 * again only when what it shows changes (the plant, its growth time and season, the sun),
 * never for the wind; read by LightGlsl's sunVisibility.
 */
export const SunCells = 192, SunSamples = 2, SunDraws = 2;

export interface SunVolume {
  /** Colour targets of a count's draw, and the layers (4 a target, of each draw). */
  targets: number;
  layers: number;
  /** The count's side in pixels; each draw's targets and framebuffer. */
  side: number;
  count: WebGLTexture[][];
  countFbo: WebGLFramebuffer[];
  /** The light left (R8, SunCells² × layers + 1: at each layer's near boundary, then the far one). */
  tex: WebGLTexture;
  texFbo: WebGLFramebuffer;
  gather: WebGLProgram;
  /** The sun's view and projection (orthographic, over the plant's bounds), a count pixel's width in metres. */
  vp: Float32Array;
  pixelM: number;
  /** Where it is aimed (the bounds' centre), how far they reach from it, toward the sun. */
  centre: number[];
  radius: number;
  toSun: number[];
}

const VsFull = `#version 300 es
  void main() { gl_Position = vec4(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0, 0.0, 1.0); }`;

/** The count: a fragment marks its depth's layer met (blended ONE + ONE, saturating), those of this draw's (from uLayer0). */
export const FsSunCountOf = (targets: number) => `#version 300 es
  precision highp float;
  uniform float uLayers, uLayer0;
  ${Array.from({ length: targets }, (_, t) => `layout(location = ${t}) out vec4 o${t};`).join('\n  ')}
  void main() {
    int k = min(int(gl_FragCoord.z * uLayers), int(uLayers) - 1) - int(uLayer0), t = k / 4;
    if (k < 0 || k >= ${4 * targets}) discard;
    vec4 v = vec4(equal(ivec4(k - t * 4), ivec4(0, 1, 2, 3)));
    ${Array.from({ length: targets }, (_, t) => `o${t} = t == ${t} ? v : vec4(0.0);`).join('\n    ')}
  }`;

/**
 * The light left at boundaries uBase.. (one a target): the share of the cell's pixels with
 * nothing counted before it (each pixel's leaves and wood opaque: a pixel is lit, or not).
 */
const FsSunGatherOf = (targets: number, counts: number) => `#version 300 es
  precision highp float;
  ${Array.from({ length: counts }, (_, t) => `uniform highp sampler2D uCount${t};`).join('\n  ')}
  uniform int uBase;
  ${Array.from({ length: targets }, (_, t) => `layout(location = ${t}) out vec4 o${t};`).join('\n  ')}
  void main() {
    ivec2 c = ivec2(gl_FragCoord.xy) * ${SunSamples};
    float o[${targets}];
    for (int i = 0; i < ${targets}; i++) o[i] = 0.0;
    for (int y = 0; y < ${SunSamples}; y++) for (int x = 0; x < ${SunSamples}; x++) {
      ivec2 q = c + ivec2(x, y);
      ${Array.from({ length: counts }, (_, t) => `vec4 s${t} = texelFetch(uCount${t}, q, 0);`).join(' ')}
      float n[${4 * counts}] = float[${4 * counts}](${Array.from({ length: counts }, (_, t) => `s${t}.x, s${t}.y, s${t}.z, s${t}.w`).join(', ')});
      float before = 0.0;
      for (int j = 0; j <= ${4 * counts}; j++) {
        int i = j - uBase;
        if (i >= 0 && i < ${targets} && before < 0.5) o[i] += 1.0;
        if (j < ${4 * counts}) before += n[j];
      }
    }
    ${Array.from({ length: targets }, (_, t) => `o${t} = vec4(o[${t}] * ${(1 / (SunSamples * SunSamples)).toFixed(8)});`).join(' ')}
  }`;

export function MakeSunVolume(): SunVolume {
  const gl = scene.gl;
  const targets = Math.max(1, Math.min(8, gl.getParameter(gl.MAX_DRAW_BUFFERS) as number, gl.getParameter(gl.MAX_COLOR_ATTACHMENTS) as number));
  const layers = 4 * targets * SunDraws, side = SunCells * SunSamples;
  const filtered = (target: number, linear: boolean) => {
    gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, linear ? gl.LINEAR : gl.NEAREST);
    gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, linear ? gl.LINEAR : gl.NEAREST);
    gl.texParameteri(target, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(target, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(target, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);
  };
  const countFbo: WebGLFramebuffer[] = [];
  const count = Array.from({ length: SunDraws }, (_, d) => {
    countFbo[d] = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, countFbo[d]);
    const xs = Array.from({ length: targets }, (_, t) => {
      const x = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, x);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, side, side);
      filtered(gl.TEXTURE_2D, false);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + t, gl.TEXTURE_2D, x, 0);
      return x;
    });
    gl.drawBuffers(xs.map((_, t) => gl.COLOR_ATTACHMENT0 + t));
    return xs;
  });
  const tex = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_3D, tex);
  gl.texStorage3D(gl.TEXTURE_3D, 1, gl.R8, SunCells, SunCells, layers + 1);
  filtered(gl.TEXTURE_3D, true);
  gl.bindTexture(gl.TEXTURE_3D, null);
  gl.bindTexture(gl.TEXTURE_2D, null);
  const texFbo = gl.createFramebuffer()!;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  const gather = MakeProg(VsFull, FsSunGatherOf(targets, targets * SunDraws));
  gl.useProgram(gather);
  for (let t = 0; t < targets * SunDraws; t++) gl.uniform1i(Loc(gather, 'uCount' + t), t);
  return { targets, layers, side, count, countFbo, tex, texFbo, gather, vp: new Float32Array(16), pixelM: 0, centre: [0, 0, 0], radius: 1, toSun: [0, 1, 0] };
}

/** Aims the volume from the sun over the bounds: their outline seen from it (square), their depth along it. */
export function AimSunVolume(v: SunVolume, toSun: readonly number[], min: readonly number[], max: readonly number[]) {
  const c = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
  const r = Math.max(0.05, 0.5 * Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]));
  const L = V3.norm(toSun), up = Math.abs(L[1]) > 0.99 ? [1, 0, 0] : [0, 1, 0];
  const view = M4.lookAt(V3.addS(c, L, 2 * r), c, up);
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let k = 0; k < 8; k++) {
    const p = [k & 1 ? max[0] : min[0], k & 2 ? max[1] : min[1], k & 4 ? max[2] : min[2]];
    for (let a = 0; a < 3; a++) {
      const q = view[a] * p[0] + view[4 + a] * p[1] + view[8 + a] * p[2] + view[12 + a];
      lo[a] = Math.min(lo[a], q);
      hi[a] = Math.max(hi[a], q);
    }
  }
  const half = 0.51 * Math.max(hi[0] - lo[0], hi[1] - lo[1], 0.02), mx = (lo[0] + hi[0]) / 2, my = (lo[1] + hi[1]) / 2;
  const pad = 0.01 * r;
  v.vp = M4.mul(M4.ortho(mx - half, mx + half, my - half, my + half, -hi[2] - pad, -lo[2] + pad), view);
  v.pixelM = 2 * half / v.side;
  v.centre = c;
  v.radius = r;
  v.toSun = L;
}

/**
 * The sun's view as the levels of detail are picked for it (PickTubes, the instance sorts):
 * an eye far along the sun's direction, every part of the plant about as far, its pixel the
 * count's.
 */
const SunFar = 1000;
export function SunView(v: SunVolume) {
  const D = SunFar * v.radius;
  return { eye: V3.addS(v.centre, v.toSun, D), target: [...v.centre], aspect: 1, dist: D, pxPerRad: D / v.pixelM };
}

/** Before a count's draw d of the passes (`progs`: theirs): its targets cleared and bound, blended as counts, no depth. */
export function SunCountStart(v: SunVolume, d: number, progs: Iterable<WebGLProgram>) {
  const gl = scene.gl;
  for (const p of progs) {
    gl.useProgram(p);
    gl.uniform1f(Loc(p, 'uLayers'), v.layers);
    gl.uniform1f(Loc(p, 'uLayer0'), d * 4 * v.targets);
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, v.countFbo[d]);
  gl.viewport(0, 0, v.side, v.side);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.disable(gl.DEPTH_TEST);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE);
}

/** After them: the light left at each layer's boundary (a draw for each `targets` of them; the count's units, 0 up, left unbound). */
export function SunCountEnd(v: SunVolume) {
  const gl = scene.gl;
  gl.disable(gl.BLEND);
  gl.bindVertexArray(null);
  gl.bindFramebuffer(gl.FRAMEBUFFER, v.texFbo);
  gl.viewport(0, 0, SunCells, SunCells);
  gl.useProgram(v.gather);
  v.count.flat().forEach((x, t) => {
    gl.activeTexture(gl.TEXTURE0 + t);
    gl.bindTexture(gl.TEXTURE_2D, x);
  });
  for (let base = 0; base <= v.layers; base += v.targets) {
    const bufs: number[] = [];
    for (let t = 0; t < v.targets; t++) {
      const on = base + t <= v.layers;
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + t, on ? v.tex : null, 0, on ? base + t : 0);
      bufs.push(on ? gl.COLOR_ATTACHMENT0 + t : gl.NONE);
    }
    gl.drawBuffers(bufs);
    gl.uniform1i(Loc(v.gather, 'uBase'), base);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  v.count.flat().forEach((_, t) => {
    gl.activeTexture(gl.TEXTURE0 + t);
    gl.bindTexture(gl.TEXTURE_2D, null);
  });
  gl.activeTexture(gl.TEXTURE0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.enable(gl.DEPTH_TEST);
}
