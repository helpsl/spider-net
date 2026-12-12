/** Grass tussocks, as GrassRenderer keeps them. */
import type { BladeOrganSet, BladeShape, MeshStream } from "../../verdant/package/Verdant";

/** One tussock's mesh: interleaved vertices (FloatsPerVertex each) and triangles. */
export interface GrassTussock {
  Vertices: Float32Array;
  Indices: Uint16Array;
}

/**
 * Position 3, normal 3, spring colour 3, wind 3 (sway, flutter, phase),
 * ambient occlusion 1, summer colour 3, autumn colour 3: each blade's
 * colours through the year (Verdant's keyed colours), blended by the season
 * in the shaders (SeasonColourGLSL).
 */
export const FloatsPerVertex = 19;

/**
 * A tussock's vertex attributes from `vertices` (bound as the array
 * buffer's source): position 0, normal 1, spring colour 2, wind 3, ambient
 * occlusion 4, summer colour 9, autumn colour 10. (5 to 8 are each
 * instance's.)
 */
export function BindTussockVertices(gl: WebGL2RenderingContext, vertices: WebGLBuffer) {
  gl.bindBuffer(gl.ARRAY_BUFFER, vertices);
  const stride = FloatsPerVertex * 4;
  [[0, 3, 0], [1, 3, 3], [2, 3, 6], [3, 3, 9], [4, 1, 12], [9, 3, 13], [10, 3, 16]].forEach(([location, size, offset]) => {
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, size, gl.FLOAT, false, stride, offset * 4);
  });
}

/**
 * A blade's colour in the season (as verdant/Season's ColourAt): spring to
 * summer by the first two keys, summer to autumn by the last two. Uses
 * u_season (DayNight.Season) and u_seasonKeys (the plant's seasonKeys).
 */
export const SeasonColourGLSL = `
uniform float u_season;
uniform vec4 u_seasonKeys;
float seasonRamp(float a, float b) {
  return b <= a ? step(a, u_season) : clamp((u_season - a) / (b - a), 0.0, 1.0);
}
vec3 seasonColour(vec3 spring, vec3 summer, vec3 autumn) {
  return u_season < u_seasonKeys.z
    ? mix(spring, summer, seasonRamp(u_seasonKeys.x, u_seasonKeys.y))
    : mix(summer, autumn, seasonRamp(u_seasonKeys.z, u_seasonKeys.w));
}
`;

/** Floats a blade in Verdant's organ sets (VerdantConstants.ORGAN_STRIDE), and texels (4 floats) a blade in the organ texture. */
export const OrganStride = 44, OrganTexels = 11;

/**
 * Verdant's blades (its BladeOrganSets), built on the GPU: bladeVertex is
 * its bladeMesh, as its page's shader (BLADE_GLSL) walks it, at the plant's
 * age (the age fraction 1: grown); organ(blade, j) a blade's inputs (its
 * j-th texel) from u_organs (UploadBlades), from row organRow; the shape
 * they share as uniforms (SetBladeShape).
 */
export const BladeGLSL = `
uniform highp sampler2D u_organs;
uniform float u_peakPow, u_vFold, u_normalBias, u_sag, u_apexShape, u_baseShape, u_lobes, u_lobeDepth, u_serration, u_teeth, u_bendDeg, u_variegation, u_gravity, u_floor;
uniform vec3 u_variegationColor, u_gravityDir, u_plantUp;
const float PI = 3.14159265358979;
vec3 nrm(vec3 a) { float l = length(a); return l > 1e-7 ? a / l : vec3(0.0, 1.0, 0.0); }
vec3 perp(vec3 v, vec3 t) { return v - t * dot(v, t); }

// A blade's vertex at row s, column c of a rows x cols grid, in the plant's
// frame: Verdant's bladeMesh, as its page's shader (BLADE_GLSL) walks it,
// at the plant's age (the age fraction 1: grown).
void bladeVertex(vec3 base, vec3 sDir, vec3 sHint, float len, float halfW, float arch, float camber, float ruffle, float pet,
    float phase, float tint, vec3 k1, vec3 k2, vec3 k3, int rows, int cols, int s, int c,
    out vec3 pt, out vec3 n, out vec3 c1, out vec3 c2, out vec3 c3, out float u) {
  float du = 1.0 / float(rows), ds = len * du;
  vec3 p = base, d = nrm(sDir);
  vec3 side = -nrm(perp(sHint, d));
  vec3 up = nrm(cross(side, d));
  for (int k = 0; k < s; k++) {
    float uk = float(k) * du;
    if (u_bendDeg != 0.0 && pet > 0.01 && uk < pet && float(k + 1) * du >= pet) {
      float ba = radians(u_bendDeg);
      d = nrm(d * cos(ba) - up * sin(ba));
      side = nrm(perp(side, d)); up = nrm(cross(side, d));
    }
    // (the young blade's curl, (1 - x) coil, is none at the age fraction 1)
    float ib = arch * du, gb = u_gravity * u_sag * 0.42 * ds;
    vec3 fB = -up * ib + perp(u_gravityDir, d) * gb;
    float fm = length(fB);
    if (fm > 1e-5) {
      float ang = min(0.62, fm);
      vec3 nd = nrm(d * cos(ang) + (fB / fm) * sin(ang));
      side = nrm(perp(side, nd)); up = nrm(cross(side, nd)); d = nd;
    }
    p += d * ds;
    float h = dot(p, u_plantUp);
    if (h < u_floor) {
      p += u_plantUp * (u_floor - h);
      if (dot(d, u_plantUp) < 0.0) { d = nrm(d - u_plantUp * dot(d, u_plantUp)); side = nrm(perp(side, d)); up = nrm(cross(side, d)); }
    }
  }
  u = float(s) * du;
  float hw, lu = 0.0;
  if (u < pet && pet > 0.01) hw = max(0.0015, halfW * 0.045);
  else {
    lu = clamp((u - pet) / max(0.05, 1.0 - pet), 0.0, 1.0);
    float tw = pow(lu, u_peakPow);
    // (the ends closed: sin(pi) is not 0 in floats)
    float env = (tw <= 0.0 || tw >= 1.0) ? 0.0 : sin(tw * PI);
    float sh = tw > 0.5 ? u_apexShape : u_baseShape;
    if (sh > 0.001) env = env > 1e-9 ? pow(env, 1.0 - 0.85 * clamp(sh, 0.0, 1.0)) : 0.0;
    hw = halfW * env;
    if (u_lobes > 0.0) hw *= 1.0 - clamp(u_lobeDepth, 0.0, 0.95) * pow(1.0 - abs(sin(PI * u_lobes * lu)), 2.2);
    if (u_serration > 0.01) hw *= 1.0 + u_serration * pow(abs(sin(lu * PI * u_teeth)), 2.6) * sin(lu * PI);
  }
  float halfC = float(cols - 1) * 0.5, x = (float(c) - halfC) / halfC, ax = abs(x);
  float lift = sin(u_vFold) * hw * ax + camber * hw * 0.55 * x * x + ruffle * hw * 0.34 * x * x * pow(u, 0.7) * sin(u * 22.0 + phase + x * 1.6);
  pt = p + side * (x * hw * cos(u_vFold)) + up * lift;
  float h = dot(pt, u_plantUp);
  if (h < u_floor) pt += u_plantUp * (u_floor - h);
  n = nrm(mix(nrm(up - side * (x * (sin(u_vFold) + camber * 0.5))), vec3(0.0, 1.0, 0.0), u_normalBias));
  float cm = tint * mix(0.88, 1.12, u), vm = u_variegation > 0.01 ? u_variegation * clamp((ax - 0.52) * 2.2, 0.0, 1.0) : 0.0;
  c1 = clamp(mix(k1 * cm, u_variegationColor, vm), 0.0, 1.0); c2 = clamp(mix(k2 * cm, u_variegationColor, vm), 0.0, 1.0); c3 = clamp(mix(k3 * cm, u_variegationColor, vm), 0.0, 1.0);
}

int organRow;
vec4 organ(int blade, int j) { return texelFetch(u_organs, ivec2(j, organRow + blade), 0); }
`;

/** BladeGLSL's uniforms. */
export const BladeUniformNames = ['u_organs', 'u_peakPow', 'u_vFold', 'u_normalBias', 'u_sag', 'u_apexShape', 'u_baseShape', 'u_lobes', 'u_lobeDepth',
  'u_serration', 'u_teeth', 'u_bendDeg', 'u_variegation', 'u_gravity', 'u_floor', 'u_variegationColor', 'u_gravityDir', 'u_plantUp'];

/** Sets BladeGLSL's shape uniforms from Verdant's BladeShape. */
export function SetBladeShape(gl: WebGL2RenderingContext, u: Record<string, WebGLUniformLocation | null>, b: BladeShape) {
  gl.uniform1f(u.u_peakPow, b.peakPow);
  gl.uniform1f(u.u_vFold, b.vFoldRad);
  gl.uniform1f(u.u_normalBias, b.normalBias);
  gl.uniform1f(u.u_sag, b.sag);
  gl.uniform1f(u.u_apexShape, b.apexShape);
  gl.uniform1f(u.u_baseShape, b.baseShape);
  gl.uniform1f(u.u_lobes, b.lobes);
  gl.uniform1f(u.u_lobeDepth, b.lobeDepth);
  gl.uniform1f(u.u_serration, b.serration);
  gl.uniform1f(u.u_teeth, b.teeth);
  gl.uniform1f(u.u_bendDeg, b.bendDeg);
  gl.uniform1f(u.u_variegation, b.variegation);
  gl.uniform1f(u.u_gravity, b.gravity);
  gl.uniform1f(u.u_floor, b.floor);
  gl.uniform3fv(u.u_variegationColor, b.variegationColor);
  gl.uniform3fv(u.u_gravityDir, b.gravityDir);
  gl.uniform3fv(u.u_plantUp, b.up);
}

/** Blade sets' organs as BladeGLSL's u_organs: a texture row a blade (OrganTexels texels of 4 floats), each set's after the last's. */
export function UploadBlades(gl: WebGL2RenderingContext, sets: BladeOrganSet[]) {
  const texture = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  const rows = sets.reduce((n, set) => n + set.organCount, 0);
  const texels = new Float32Array(rows * OrganTexels * 4);
  let row = 0;
  for (const set of sets)
    for (let o = 0; o < set.organCount; o++, row++)
      texels.set(set.organs.subarray(o * OrganStride, (o + 1) * OrganStride), row * OrganTexels * 4);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, OrganTexels, rows, 0, gl.RGBA, gl.FLOAT, texels);
  gl.bindTexture(gl.TEXTURE_2D, null);
  return texture;
}

/**
 * The blades' average colour keys (spring, summer, autumn: as
 * verdant/Season's MeanColours of their meshes; each blade's colour times
 * its tint, its grid's vertices all as many).
 */
export function MeanBladeColours(sets: BladeOrganSet[]): MeshStream {
  const sums = [new Float32Array(3), new Float32Array(3), new Float32Array(3)];
  let count = 0;
  for (const set of sets) {
    const stride = set.organs.length / Math.max(1, set.organCount);
    for (let o = 0; o < set.organCount; o++, count++) {
      const r = set.organs.subarray(o * stride, (o + 1) * stride), tint = r[19];
      for (let k = 0; k < 3; k++)
        for (let c = 0; c < 3; c++)
          sums[k][c] += Math.min(1, r[32 + k * 3 + c] * tint);
    }
  }
  sums.forEach((sum) => sum.forEach((_, c) => { sum[c] /= Math.max(1, count); }));
  return { vertexCount: 1, position: new Float32Array(3), normal: new Float32Array(3), uv: new Float32Array(2), index: new Uint32Array(0), color: sums[0], color2: sums[1], color3: sums[2],
    wind: new Float32Array(3), order: new Float32Array(1), ao: new Float32Array(1) };
}
