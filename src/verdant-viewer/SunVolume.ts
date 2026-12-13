import { MakeProg, Loc } from './Gl';
import { M4, V3 } from './Math';
import { scene } from './Scene';

/**
 * The sun's light through the plant, as a volume in the sun's frame: the light left at each
 * depth along the sun's rays, as the share of a cell's rays that have met nothing yet (the
 * plant's surfaces opaque), at each of SunLayers layers' boundaries, as if spread evenly
 * within each layer. Filled by one depth-only draw of the passes from the sun at rest (no
 * wind; each pixel its ray's first surface), then each cell's SunSamples² pixels compared
 * with each boundary (FsSunGatherOf). Drawn again only when what it shows changes (the
 * plant, its growth time and season, the sun), never for the wind; read by LightGlsl's
 * sunVisibility.
 */
export const SunCells = 192, SunSamples = 2, SunLayers = 128;

export interface SunVolume {
  /** The layers; the boundaries the gather writes in a draw (its colour targets). */
  layers: number;
  targets: number;
  /** The depth draw's side in pixels, its depth and framebuffer. */
  side: number;
  depth: WebGLTexture;
  depthFbo: WebGLFramebuffer;
  /** The light left (R8, SunCells² × layers + 1: at each layer's near boundary, then the far one). */
  tex: WebGLTexture;
  texFbo: WebGLFramebuffer;
  gather: WebGLProgram;
  /** The sun's view and projection (orthographic, over the plant's bounds), a pixel's width in metres. */
  vp: Float32Array;
  pixelM: number;
  /** Where it is aimed (the bounds' centre), how far they reach from it, toward the sun. */
  centre: number[];
  radius: number;
  toSun: number[];
}

const VsFull = `#version 300 es
  void main() { gl_Position = vec4(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0, 0.0, 1.0); }`;

/** The light left at boundaries uBase.. (one a target): the share of the cell's pixels whose first surface lies beyond it. */
const FsSunGatherOf = (targets: number) => `#version 300 es
  precision highp float;
  uniform highp sampler2D uDepth;
  uniform int uBase;
  ${Array.from({ length: targets }, (_, t) => `layout(location = ${t}) out vec4 o${t};`).join('\n  ')}
  void main() {
    ivec2 c = ivec2(gl_FragCoord.xy) * ${SunSamples};
    float o[${targets}];
    for (int i = 0; i < ${targets}; i++) o[i] = 0.0;
    for (int y = 0; y < ${SunSamples}; y++) for (int x = 0; x < ${SunSamples}; x++) {
      float z = texelFetch(uDepth, c + ivec2(x, y), 0).r, d = z >= 1.0 ? 1e9 : z * ${SunLayers.toFixed(1)};   // (none met: lit at every depth)
      for (int i = 0; i < ${targets}; i++) o[i] += d > float(uBase + i) ? 1.0 : 0.0;
    }
    ${Array.from({ length: targets }, (_, t) => `o${t} = vec4(o[${t}] * ${(1 / (SunSamples * SunSamples)).toFixed(8)});`).join(' ')}
  }`;

export function MakeSunVolume(): SunVolume {
  const gl = scene.gl;
  const targets = Math.max(1, Math.min(8, gl.getParameter(gl.MAX_DRAW_BUFFERS) as number, gl.getParameter(gl.MAX_COLOR_ATTACHMENTS) as number));
  const layers = SunLayers, side = SunCells * SunSamples;
  const filtered = (target: number, linear: boolean) => {
    gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, linear ? gl.LINEAR : gl.NEAREST);
    gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, linear ? gl.LINEAR : gl.NEAREST);
    gl.texParameteri(target, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(target, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(target, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);
  };
  const depth = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, depth);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, side, side);
  filtered(gl.TEXTURE_2D, false);
  const depthFbo = gl.createFramebuffer()!;
  gl.bindFramebuffer(gl.FRAMEBUFFER, depthFbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0);
  gl.drawBuffers([gl.NONE]);
  gl.readBuffer(gl.NONE);
  const tex = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_3D, tex);
  gl.texStorage3D(gl.TEXTURE_3D, 1, gl.R8, SunCells, SunCells, layers + 1);
  filtered(gl.TEXTURE_3D, true);
  gl.bindTexture(gl.TEXTURE_3D, null);
  gl.bindTexture(gl.TEXTURE_2D, null);
  const texFbo = gl.createFramebuffer()!;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  const gather = MakeProg(VsFull, FsSunGatherOf(targets));
  gl.useProgram(gather);
  gl.uniform1i(Loc(gather, 'uDepth'), 0);
  return { layers, targets, side, depth, depthFbo, tex, texFbo, gather, vp: new Float32Array(16), pixelM: 0, centre: [0, 0, 0], radius: 1, toSun: [0, 1, 0] };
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
 * volume's.
 */
const SunFar = 1000;
export function SunView(v: SunVolume) {
  const D = SunFar * v.radius;
  return { eye: V3.addS(v.centre, v.toSun, D), target: [...v.centre], aspect: 1, dist: D, pxPerRad: D / v.pixelM };
}

/** Before the depth draw of the passes: its depth cleared and bound. */
export function SunDepthStart(v: SunVolume) {
  const gl = scene.gl;
  gl.bindFramebuffer(gl.FRAMEBUFFER, v.depthFbo);
  gl.viewport(0, 0, v.side, v.side);
  gl.clear(gl.DEPTH_BUFFER_BIT);
}

/** After it: the light left at each layer's boundary (a draw for each `targets` of them; texture unit 0 left unbound). */
export function SunDepthEnd(v: SunVolume) {
  const gl = scene.gl;
  gl.bindVertexArray(null);
  gl.disable(gl.DEPTH_TEST);
  gl.bindFramebuffer(gl.FRAMEBUFFER, v.texFbo);
  gl.viewport(0, 0, SunCells, SunCells);
  gl.useProgram(v.gather);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, v.depth);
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
  gl.bindTexture(gl.TEXTURE_2D, null);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.enable(gl.DEPTH_TEST);
}
