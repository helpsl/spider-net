import type { ReadonlyVec3 } from "gl-matrix";
import CreateShaderProgram from "../utils/CreateShaderProgram";
import { ChartGLSL, ChartUniformNames, SetChartUniforms } from "./Chart";
import { Radius } from "./Planet";

/** Cells across each ring's grid (a multiple of 4). */
export const RingCells = 64;
/** Grid spacing of the innermost ring, in metres. */
export const FinestSpacing = 2;
/** Rings near the ground; more (coarser) are added higher up, up to MaxRings. */
const Rings = 7;
export const MaxRings = 18;
/** Fraction of each ring, at its outside, over which it blends into the next. */
export const BlendFraction = 0.3;

/** Half the width of ring L, in metres (on the chart). */
export const RingHalfSize = (ring: number) => (RingCells / 2) * FinestSpacing * 2 ** ring;

/** Distance to the horizon from `height` metres up. */
function HorizonDistance(height: number) {
  return Math.sqrt(Math.max(0, height) * (2 * Radius + height));
}

/**
 * The rings to draw for a camera `height` metres above the ground: [first,
 * last]. The last reaches past the horizon (the air hazes distant land only
 * a little, so the land can't just fade out); the first is the finest that
 * still shows from this height.
 */
export function RingsFor(height: number): [number, number] {
  const reach = Math.max(HorizonDistance(height + 400) * 1.25, 4000);
  const last = Math.min(MaxRings - 1, Math.max(Rings - 1, Math.ceil(Math.log2(reach / (0.88 * RingHalfSize(0))))));
  const first = Math.max(0, Math.min(last - 3, Math.floor(Math.log2(Math.max(1, height / 64))) - 1));
  return [first, last];
}

/**
 * Ring `ring`'s grid for a camera at `camera` on the chart: its spacing, and
 * its centre, snapped to twice the spacing (so even indices sit on the
 * coarser ring's grid and the ring always samples the same chart points).
 */
export function RingGrid(ring: number, camera: readonly number[]) {
  const spacing = FinestSpacing * 2 ** ring;
  const snap = spacing * 2;
  return { spacing, halfSize: RingHalfSize(ring), cx: Math.round(camera[0] / snap) * snap, cz: Math.round(camera[1] / snap) * snap };
}

/** Texels across each ring's layer: its grid points, and one more each way for the forward differences (normals). */
const Side = RingCells + 2;

/**
 * The terrain at each ring's grid points, worked out once (when the ring
 * moves onto other points, or the chart moves) instead of in every vertex
 * every frame: the noise is the land's dearest part by far (each terrain
 * vertex needed it four times over, for its height, its normal's two
 * neighbours and the ground's variety; each grass card's four corners,
 * twice a frame). Kept in a float texture array, a layer a ring: land
 * height, relief and variety (TerrainNoise), at the ring's own detail.
 *
 * The terrain's mesh reads its points from it (TerrainRenderer), and
 * things that sit on the land (grass cards) read the ground there, as the
 * mesh draws it (HeightsGLSL). Needs float render targets
 * (EXT_color_buffer_float); without them Ready stays false and they work it
 * out themselves as before.
 */
export default class TerrainHeights {
  private readonly gl: WebGL2RenderingContext;
  private readonly texture: WebGLTexture | null = null;
  /** The texture array (RGBA32F, a layer a ring; null without float render targets). */
  get Texture() {
    return this.texture;
  }
  private readonly framebuffer: WebGLFramebuffer | null = null;
  private readonly program: WebGLProgram | null = null;
  private readonly vao: WebGLVertexArrayObject | null = null;
  private readonly u: Record<string, WebGLUniformLocation> = {};
  /** What each layer holds now (chart version, centre, spacing), to work it out again only when it changes. */
  private readonly held: string[] = new Array(MaxRings).fill('');
  /** The rings drawn this frame, their grids (origin x, z, spacing, 0 a ring), and the camera on the chart. */
  private readonly rings = new Float32Array(MaxRings * 4);
  private range: [number, number] = [0, 0];
  private readonly camera = new Float32Array(2);
  /** Whether the heights are there to read this frame. */
  Ready = false;
  /** Goes up each time a ring's heights are worked out again (what was read from them is stale). */
  Stamp = 0;

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    if (!gl.getExtension('EXT_color_buffer_float'))
      return;
    this.texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.texture);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA32F, Side, Side, MaxRings);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
    this.framebuffer = gl.createFramebuffer();
    this.program = CreateShaderProgram(gl, fillVertexShader, fillFragmentShader);
    for (const name of [...ChartUniformNames, 'u_origin', 'u_spacing'])
      this.u[name] = gl.getUniformLocation(this.program, name)!;   // (some may be unused: null is ignored)
    this.vao = gl.createVertexArray();
  }

  /**
   * Brings the layers of rings [first, last] up to date for a camera at
   * `camera` on the chart (`eye` its world position, doubles). Binds the
   * default framebuffer and the whole canvas's viewport after.
   */
  Update(eye: ReadonlyVec3, chart: { Anchor: ReadonlyVec3, AxisX: ReadonlyVec3, AxisZ: ReadonlyVec3, Version: number },
    camera: readonly number[], first: number, last: number) {
    const { gl } = this;
    this.range = [first, last];
    this.camera.set([camera[0], camera[1]]);
    if (!this.program)
      return;
    let bound = false;
    const blend = gl.isEnabled(gl.BLEND), scissor = gl.isEnabled(gl.SCISSOR_TEST);
    for (let ring = first; ring <= last; ring++) {
      const { spacing, halfSize, cx, cz } = RingGrid(ring, camera);
      this.rings.set([cx - halfSize, cz - halfSize, spacing, 0], ring * 4);
      const key = `${chart.Version} ${cx} ${cz} ${spacing}`;
      if (this.held[ring] === key)
        continue;
      if (!bound) {
        bound = true;
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.framebuffer);
        gl.viewport(0, 0, Side, Side);
        gl.disable(gl.BLEND);   // (float targets can't blend without EXT_float_blend)
        gl.disable(gl.SCISSOR_TEST);
        gl.useProgram(this.program);
        gl.bindVertexArray(this.vao);
        SetChartUniforms(gl, this.u, eye, chart);
      }
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, this.texture, 0, ring);
      gl.uniform2f(this.u.u_origin, cx - halfSize, cz - halfSize);
      gl.uniform1f(this.u.u_spacing, spacing);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      this.held[ring] = key;
      this.Stamp++;
    }
    if (bound) {
      gl.bindVertexArray(null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
      if (blend)
        gl.enable(gl.BLEND);
      if (scissor)
        gl.enable(gl.SCISSOR_TEST);
    }
    this.Ready = true;
  }

  /** HeightsGLSL's uniform names. */
  static readonly UniformNames = ['u_heights', 'u_heightRings', 'u_heightRange', 'u_cameraOnChart', 'u_heightsReady'] as const;

  /** Sets HeightsGLSL's uniforms (in the current program), its texture on texture unit `unit`. */
  Bind(u: Record<string, WebGLUniformLocation | null>, unit: number) {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.texture);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(u.u_heights, unit);
    gl.uniform4fv(u.u_heightRings, this.rings);
    gl.uniform2i(u.u_heightRange, this.range[0], this.range[1]);
    gl.uniform2fv(u.u_cameraOnChart, this.camera);
    gl.uniform1i(u.u_heightsReady, this.Ready ? 1 : 0);
  }
}

/** A triangle over the whole layer. */
const fillVertexShader = `#version 300 es
void main() {
  vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  gl_Position = vec4(p, 0.0, 1.0);
}`;

/** Each texel: its grid point's land height, relief, variety and climate, as the terrain's vertex shader worked them out. */
const fillFragmentShader = `#version 300 es
precision highp float;
precision highp int;
uniform vec2 u_origin;     // the ring's grid point (0, 0) on the chart
uniform float u_spacing;
out vec4 outHeights;
${ChartGLSL}

void main() {
  vec2 w = u_origin + floor(gl_FragCoord.xy) * u_spacing;
  vec3 offset, up;
  surfaceFromChart(w, offset, up);
  TerrainBroad broad = terrainBroad(u_anchorBase, u_anchorFraction + offset, u_spacing);
  float relief;
  float land = terrainHeightWith(broad, u_anchorBase, u_anchorFraction + offset, u_spacing, relief);
  float variety = fractalNoise(u_anchorBase, u_anchorFraction + offset, 1024.0, 1, 81, u_spacing);
  float climate = fractalNoise(u_anchorBase, u_anchorFraction + offset, 65536.0, 3, 91, u_spacing);   // (TerrainNoise's Climate)
  outHeights = vec4(land, relief, variety, climate);
}`;

/**
 * Reading TerrainHeights (after ChartGLSL): the ground at a chart point as
 * the terrain's mesh draws it (bilinear in the finest ring there, blended
 * into the next as the mesh is), for things that sit on it.
 */
export const HeightsGLSL = `
uniform highp sampler2DArray u_heights;
uniform vec4 u_heightRings[${MaxRings}];   // each ring's grid: origin x, z, spacing
uniform ivec2 u_heightRange;               // the rings drawn: first, last
uniform vec2 u_cameraOnChart;
uniform bool u_heightsReady;
const float RingHalfCells = ${(RingCells / 2).toFixed(1)};
const float RingBlendFraction = ${BlendFraction.toFixed(2)};

// A ring's texel: land height, relief, variety.
vec4 ringTexel(int ring, ivec2 t) {
  return texelFetch(u_heights, ivec3(t, ring), 0);
}

// How far ring 'ring' has blended into the next at chart point w (0..1), as TerrainRenderer's mesh.
float ringBlend(int ring, vec2 w) {
  if (ring >= u_heightRange.y)
    return 0.0;
  float spacing = u_heightRings[ring].z, halfSize = RingHalfCells * spacing;
  float end = halfSize - 1.5 * spacing, start = end - halfSize * RingBlendFraction;
  vec2 d = abs(w - u_cameraOnChart);
  return clamp((max(d.x, d.y) - start) / (end - start), 0.0, 1.0);
}

// Bilinear in ring 'ring' at w; 'gradient': the land's rise per metre along the chart's axes.
vec4 ringSample(int ring, vec2 w, out vec2 gradient) {
  vec4 grid = u_heightRings[ring];
  vec2 g = (w - grid.xy) / grid.z;
  vec2 cell = clamp(floor(g), vec2(0.0), vec2(${(Side - 2).toFixed(1)}));
  vec2 f = clamp(g - cell, 0.0, 1.0);
  ivec2 t = ivec2(cell);
  vec4 a = ringTexel(ring, t), b = ringTexel(ring, t + ivec2(1, 0)), c = ringTexel(ring, t + ivec2(0, 1)), d = ringTexel(ring, t + ivec2(1, 1));
  gradient = vec2(mix(b.x - a.x, d.x - c.x, f.y), mix(c.x - a.x, d.x - b.x, f.x)) / grid.z;
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

// The ground at chart point w (land height, relief, variety, and the land's
// gradient), if the heights are ready and a drawn ring covers it.
bool groundAt(vec2 w, out vec4 ground, out vec2 gradient) {
  if (!u_heightsReady)
    return false;
  for (int ring = u_heightRange.x; ring <= u_heightRange.y; ring++) {
    vec4 grid = u_heightRings[ring];
    vec2 d = abs(w - (grid.xy + RingHalfCells * grid.z));
    if (max(d.x, d.y) > (RingHalfCells - 1.0) * grid.z)
      continue;
    ground = ringSample(ring, w, gradient);
    float blend = ringBlend(ring, w);
    if (blend > 0.0) {
      vec2 coarseGradient;
      ground = mix(ground, ringSample(ring + 1, w, coarseGradient), blend);
      gradient = mix(gradient, coarseGradient, blend);
    }
    return true;
  }
  return false;
}`;
