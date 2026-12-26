import { MakeProg, Loc } from './Gl';
import { M4, V3 } from './Math';
import { scene } from './Scene';
import { SkyCells } from './Shaders';
import { SunCells, SunSamples } from './SunVolume';

/**
 * The sky the plant leaves each place around it: for a surface there facing ±x, ±y or ±z, the
 * share of an even sky's light on it that reaches it past the plant (its surfaces opaque, as
 * the sun's volume takes them, the season's leaves with them), as an ambient cube. A box over
 * the plant and the ground under it (margins of half its width round it), SkyCells cells along
 * each axis; filled from SkyDirs depth draws of the passes from directions spread evenly over
 * the sky (equal solid angles), each cell weighing each direction by its cosine to each facing.
 * Read by LightGlsl's skyVisibility. Its texture holds two sets of SkyCells slices: +x, -x, +z,
 * -z, then (past one slice between, so the sets never blend) +y. Each draw is framed on the
 * plant's bounds as the sun's is, its pixels as many (SkySide), so leaves smaller than a pixel
 * are no fewer in it than in the sun's.
 */
export const SkyDirs = 32, SkySide = SunCells * SunSamples;
/** The directions drawn in a frame while it is being filled (a change shown SkyDirs / it frames later). */
export const SkyDirsPerFrame = 4;

export interface SkyVolume {
  depth: WebGLTexture;
  depthFbo: WebGLFramebuffer;
  tex: WebGLTexture;
  texFbo: WebGLFramebuffer;
  gather: WebGLProgram;
  /** Toward the sky: each direction, its view and projection over the box. */
  dirs: number[][];
  vps: Float32Array[];
  /** The box (m) and a cell's width; false until filled. */
  min: number[];
  size: number[];
  cell: number;
  filled: boolean;
  /** The box its texture was filled over (as min, size, cell). */
  shown: { min: number[]; size: number[]; cell: number };
}

const VsFull = `#version 300 es
  void main() { gl_Position = vec4(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0, 0.0, 1.0); }`;

/** One slice's cells: the sky's share for each facing (set A: +x, -x, +z, -z; set B: +y). */
const FsSkyGather = `#version 300 es
  precision highp float;
  precision highp sampler2DArray;
  uniform sampler2DArray uDepths;
  uniform mat4 uVPs[${SkyDirs}];
  uniform vec3 uDirs[${SkyDirs}];
  uniform vec3 uMin, uSize;
  uniform float uSlice;
  layout(location = 0) out vec4 oA;
  layout(location = 1) out vec4 oB;
  void main() {
    vec3 p = uMin + vec3(gl_FragCoord.xy / ${SkyCells}.0, (uSlice + 0.5) / ${SkyCells}.0) * uSize;
    vec4 seen = vec4(0.0), all = vec4(0.0);
    float up = 0.0, upAll = 0.0;
    for (int k = 0; k < ${SkyDirs}; k++) {
      vec4 c = uVPs[k] * vec4(p, 1.0);
      vec3 q = c.xyz / c.w * 0.5 + 0.5;
      float z = texture(uDepths, vec3(q.xy, float(k))).r;
      float open = any(lessThan(q.xy, vec2(0.0))) || any(greaterThan(q.xy, vec2(1.0))) || z >= 1.0 || q.z < z ? 1.0 : 0.0;   // (none met there: open)
      vec3 d = uDirs[k];
      vec4 w = max(vec4(d.x, -d.x, d.z, -d.z), 0.0);
      seen += w * open; all += w;
      up += d.y * open; upAll += d.y;
    }
    oA = seen / max(all, vec4(1e-6));
    oB = vec4(up / max(upAll, 1e-6), 0.0, 0.0, 0.0);
  }`;

export function MakeSkyVolume(): SkyVolume {
  const gl = scene.gl;
  const nearest = (target: number) => {
    gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(target, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(target, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  };
  const depth = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, depth);
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.DEPTH_COMPONENT24, SkySide, SkySide, SkyDirs);
  nearest(gl.TEXTURE_2D_ARRAY);
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
  const depthFbo = gl.createFramebuffer()!;
  const tex = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_3D, tex);
  gl.texStorage3D(gl.TEXTURE_3D, 1, gl.RGBA8, SkyCells, SkyCells, 2 * SkyCells + 1);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, w, gl.CLAMP_TO_EDGE);
  gl.bindTexture(gl.TEXTURE_3D, null);
  const texFbo = gl.createFramebuffer()!;
  const gather = MakeProg(VsFull, FsSkyGather);
  gl.useProgram(gather);
  gl.uniform1i(Loc(gather, 'uDepths'), 0);
  // (spread evenly over the sky: equal solid angles, a golden-angle spiral)
  const dirs: number[][] = [];
  for (let k = 0; k < SkyDirs; k++) {
    const y = 1 - (k + 0.5) / SkyDirs, r = Math.sqrt(1 - y * y), a = k * Math.PI * (3 - Math.sqrt(5));
    dirs.push([r * Math.cos(a), y, r * Math.sin(a)]);
  }
  gl.uniform3fv(Loc(gather, 'uDirs'), dirs.flat());
  return { depth, depthFbo, tex, texFbo, gather, dirs, vps: dirs.map(() => new Float32Array(16)), min: [0, 0, 0], size: [1, 1, 1], cell: 1, filled: false, shown: { min: [0, 0, 0], size: [1, 1, 1], cell: 1 } };
}

/** Sets the box over the bounds and the ground under them, and each direction's view over the bounds. */
export function AimSkyVolume(v: SkyVolume, min: readonly number[], max: readonly number[]) {
  const wide = Math.max(max[0] - min[0], max[2] - min[2], 0.05);
  const lo = [min[0] - wide / 2, Math.min(0, min[1]), min[2] - wide / 2], hi = [max[0] + wide / 2, Math.max(max[1], 0.05) + 0.05 * wide, max[2] + wide / 2];
  v.min = lo;
  v.size = [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]];
  v.cell = Math.max(v.size[0], v.size[1], v.size[2]) / SkyCells;
  const c = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2], r = Math.max(0.05, 0.5 * Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]));
  v.dirs.forEach((d, k) => {
    const up = Math.abs(d[1]) > 0.99 ? [1, 0, 0] : [0, 1, 0];
    const view = M4.lookAt(V3.addS(c, d, 2 * r), c, up);
    const a = [Infinity, Infinity, Infinity], b = [-Infinity, -Infinity, -Infinity];
    for (let j = 0; j < 8; j++) {
      const p = [j & 1 ? max[0] : min[0], j & 2 ? max[1] : min[1], j & 4 ? max[2] : min[2]];
      for (let i = 0; i < 3; i++) {
        const q = view[i] * p[0] + view[4 + i] * p[1] + view[8 + i] * p[2] + view[12 + i];
        a[i] = Math.min(a[i], q);
        b[i] = Math.max(b[i], q);
      }
    }
    const half = 0.51 * Math.max(b[0] - a[0], b[1] - a[1], 0.02), mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, pad = 0.01 * r;
    v.vps[k] = new Float32Array(M4.mul(M4.ortho(mx - half, mx + half, my - half, my + half, -b[2] - pad, -a[2] + pad), view));
  });
}

/** Before direction k's depth draw of the passes: its layer cleared and bound. */
export function SkyDepthStart(v: SkyVolume, k: number) {
  const gl = scene.gl;
  gl.bindFramebuffer(gl.FRAMEBUFFER, v.depthFbo);
  gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, v.depth, 0, k);
  gl.drawBuffers([gl.NONE]);
  gl.readBuffer(gl.NONE);
  gl.viewport(0, 0, SkySide, SkySide);
  gl.clear(gl.DEPTH_BUFFER_BIT);
}

/** After all the directions' draws: each slice's cells (texture unit 0 left unbound). */
export function SkyGather(v: SkyVolume) {
  const gl = scene.gl;
  gl.bindVertexArray(null);
  gl.disable(gl.DEPTH_TEST);
  gl.bindFramebuffer(gl.FRAMEBUFFER, v.texFbo);
  gl.viewport(0, 0, SkyCells, SkyCells);
  gl.useProgram(v.gather);
  const vps = new Float32Array(16 * v.vps.length);
  v.vps.forEach((m, k) => vps.set(m, 16 * k));
  gl.uniformMatrix4fv(Loc(v.gather, 'uVPs'), false, vps);
  gl.uniform3fv(Loc(v.gather, 'uMin'), v.min);
  gl.uniform3fv(Loc(v.gather, 'uSize'), v.size);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, v.depth);
  for (let z = 0; z < SkyCells; z++) {
    gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, v.tex, 0, z);
    gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, v.tex, 0, z + SkyCells + 1);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    gl.uniform1f(Loc(v.gather, 'uSlice'), z);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.enable(gl.DEPTH_TEST);
  v.filled = true;
  v.shown = { min: v.min.slice(), size: v.size.slice(), cell: v.cell };
}
