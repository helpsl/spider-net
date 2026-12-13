import { M4, V3 } from './Math';
import { scene } from './Scene';

/**
 * The sun's shadow map: the plant's depth seen from the sun (an orthographic view over a
 * sphere round its bounds), drawn by each pass's vertex shader with no colour. A point
 * the sun's view puts behind what was drawn there is in shadow (LightGlsl's sunVisibility).
 */
export interface ShadowMap {
  fbo: WebGLFramebuffer;
  tex: WebGLTexture;
  size: number;
  /** The sun's view and projection, and its texel's width in metres. */
  vp: Float32Array;
  texelM: number;
  /** The sphere it is aimed over (its centre, its radius), and the sun's direction. */
  centre: number[];
  radius: number;
  toSun: number[];
}

/** The map, its side the largest of 4096 or 2048 the GPU takes. */
export function MakeShadowMap(): ShadowMap {
  const gl = scene.gl;
  const size = gl.getParameter(gl.MAX_TEXTURE_SIZE) >= 8192 ? 4096 : 2048;
  const tex = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, size, size);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
  gl.bindTexture(gl.TEXTURE_2D, null);
  const fbo = gl.createFramebuffer()!;
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0);
  gl.drawBuffers([gl.NONE]);
  gl.readBuffer(gl.NONE);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { fbo, tex, size, vp: new Float32Array(16), texelM: 0, centre: [0, 0, 0], radius: 1, toSun: [0, 1, 0] };
}

/**
 * Aims the map at the plant from the sun: a sphere round its bounds, with room for its sway.
 * The ground beyond takes its shadow too: a point there is seen through the same texels.
 */
export function AimShadowMap(map: ShadowMap, toSun: readonly number[], min: readonly number[], max: readonly number[]) {
  const c = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
  const r = Math.max(0.05, 0.5 * Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) * 1.1);
  const L = V3.norm(toSun), up = Math.abs(L[1]) > 0.99 ? [1, 0, 0] : [0, 1, 0];
  const view = M4.lookAt(V3.addS(c, L, 2 * r), c, up);
  map.vp = M4.mul(M4.ortho(-r, r, -r, r, r, 3 * r), view);
  map.texelM = 2 * r / map.size;
  map.centre = c;
  map.radius = r;
  map.toSun = L;
}

/**
 * The sun's view as the levels of detail are picked for it (PickTubes, the instance sorts):
 * an eye far along the sun's direction (ShadowFar of the sphere's radii), seen from that far
 * every part of the plant about as far, as the orthographic map sees it. Its pixel is the
 * smallest detail its shadow can show: the filter's width in texels (LightGlsl's 3x3), or
 * the camera's pixel where the plant stands (`seenM`), the wider.
 */
export const ShadowFar = 1000;
const ShadowFilterTexels = 3;
export function ShadowView(map: ShadowMap, seenM: number) {
  const D = ShadowFar * map.radius, pixelM = Math.max(ShadowFilterTexels * map.texelM, seenM);
  return { eye: V3.addS(map.centre, map.toSun, D), target: [...map.centre], aspect: 1, dist: D, pxPerRad: D / pixelM };
}
