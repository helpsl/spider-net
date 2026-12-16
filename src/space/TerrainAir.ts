import type { ReadonlyVec3 } from "gl-matrix";
import CreateShaderProgram from "../utils/CreateShaderProgram";
import { AtmosphereGLSL } from "./Atmosphere";
import { ChartGLSL, ChartUniformNames, SetChartUniforms } from "./Chart";
import { NightGLSL, SkyLightGLSL, type default as DayNight } from "./DayNight";
import { Centre } from "./Planet";
import type TerrainHeights from "./TerrainHeights";
import { MaxRings, RingCells, RingGrid } from "./TerrainHeights";

/** Grid points of a ring between one air point and the next, each way. */
const AirStep = 4;
/** Air points across a ring. */
const AirSide = RingCells / AirStep + 1;
/** The textures: the air's own light and the moon's red; what gets through the air and the moon's green; the sun's light and the moon's blue; the sky's light. */
const Textures = 4;

/**
 * The air between the camera and the land, and the light reaching the
 * land, at every AirStep-th grid point of each ring, worked out once a
 * frame (before its drawing begins) instead of in every vertex of the
 * terrain: they change slowly across the land, and were most of what a
 * terrain vertex cost. The terrain's vertices read them between the points
 * (AirGLSL), blending into the next ring's as the mesh does.
 *
 * Kept in half-float textures, the rings side by side, as exposed for the
 * frame. Needs TerrainHeights' heights (and so float render targets);
 * without them Ready stays false and the vertices work it out themselves.
 */
export default class TerrainAir {
  private readonly textures: WebGLTexture[] = [];
  private readonly framebuffer: WebGLFramebuffer | null = null;
  private readonly program: WebGLProgram | null = null;
  private readonly vao: WebGLVertexArrayObject | null = null;
  private readonly u: Record<string, WebGLUniformLocation> = {};
  /** Whether it holds this frame's (Update since the last Used). */
  Ready = false;

  constructor(private readonly gl: WebGL2RenderingContext) {
    if (!gl.getExtension('EXT_color_buffer_float'))
      return;
    this.framebuffer = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.framebuffer);
    for (let k = 0; k < Textures; k++) {
      const texture = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, MaxRings * AirSide, AirSide);
      for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]])
        gl.texParameteri(gl.TEXTURE_2D, name, value);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + k, gl.TEXTURE_2D, texture, 0);
      this.textures.push(texture);
    }
    gl.drawBuffers(this.textures.map((_, k) => gl.COLOR_ATTACHMENT0 + k));
    const complete = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    if (!complete)
      return;
    this.program = CreateShaderProgram(gl, fillVertexShader, fillFragmentShader);
    for (const name of [...ChartUniformNames, 'u_toMoon', 'u_moonStrength', 'u_scotopic', 'u_origin', 'u_spacing', 'u_ring', 'u_tile', 'u_heights', 'u_centreFromCamera', 'u_toSun', 'u_haze', 'u_exposure'])
      this.u[name] = gl.getUniformLocation(this.program, name)!;   // (some may be unused: null is ignored)
    this.vao = gl.createVertexArray();
  }

  /**
   * Works out rings [first, last] for a camera at `camera` on the chart
   * (`eye` its world position, doubles), from their heights (up to date for
   * the same). Binds the default framebuffer and the whole canvas's viewport after.
   */
  Update(eye: ReadonlyVec3, chart: { Anchor: ReadonlyVec3, AxisX: ReadonlyVec3, AxisZ: ReadonlyVec3, Version: number }, heights: TerrainHeights,
    camera: readonly number[], first: number, last: number, dayNight: DayNight) {
    const { gl, u } = this;
    if (!this.program || !heights.Ready)
      return;
    const blend = gl.isEnabled(gl.BLEND), scissor = gl.isEnabled(gl.SCISSOR_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.framebuffer);
    gl.disable(gl.BLEND);   // (float targets can't blend without EXT_float_blend)
    gl.disable(gl.SCISSOR_TEST);
    // (All of it drawn over or unused: nothing of the last frame's to keep.)
    gl.invalidateFramebuffer(gl.FRAMEBUFFER, this.textures.map((_, k) => gl.COLOR_ATTACHMENT0 + k));
    gl.useProgram(this.program);
    gl.bindVertexArray(this.vao);
    SetChartUniforms(gl, u, eye, chart);
    gl.uniform3fv(u.u_toMoon, dayNight.ToMoon);
    gl.uniform1f(u.u_moonStrength, dayNight.MoonStrength);
    gl.uniform1f(u.u_scotopic, dayNight.Scotopic);
    gl.uniform3f(u.u_centreFromCamera, Centre[0] - eye[0], Centre[1] - eye[1], Centre[2] - eye[2]);
    gl.uniform3fv(u.u_toSun, dayNight.ToSun);
    gl.uniform1f(u.u_haze, dayNight.Haze);
    gl.uniform1f(u.u_exposure, dayNight.Exposure);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, heights.Texture);
    gl.uniform1i(u.u_heights, 0);
    for (let ring = first; ring <= last; ring++) {
      const { spacing, halfSize, cx, cz } = RingGrid(ring, camera);
      gl.viewport(ring * AirSide, 0, AirSide, AirSide);
      gl.uniform2f(u.u_origin, cx - halfSize, cz - halfSize);
      gl.uniform1f(u.u_spacing, spacing * AirStep);
      gl.uniform1i(u.u_ring, ring);
      gl.uniform1f(u.u_tile, ring * AirSide);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    if (blend)
      gl.enable(gl.BLEND);
    if (scissor)
      gl.enable(gl.SCISSOR_TEST);
    this.Ready = true;
  }

  /** AirGLSL's uniform names. */
  static readonly UniformNames = ['u_air', 'u_airReady'] as const;

  /** Sets AirGLSL's uniforms (in the current program), its textures on texture units from `unit`; this frame's are used up by it. */
  Bind(u: Record<string, WebGLUniformLocation | null>, unit: number) {
    const { gl } = this;
    this.textures.forEach((texture, k) => {
      gl.activeTexture(gl.TEXTURE0 + unit + k);
      gl.bindTexture(gl.TEXTURE_2D, texture);
    });
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1iv(u.u_air, Array.from({ length: Textures }, (_, k) => unit + k));
    gl.uniform1i(u.u_airReady, this.Ready ? 1 : 0);
    this.Ready = false;
  }
}

/** A triangle over the whole viewport. */
const fillVertexShader = `#version 300 es
void main() {
  vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  gl_Position = vec4(p, 0.0, 1.0);
}`;

/** Each texel: its point's air and light, as the terrain's vertex shader worked them out. */
const fillFragmentShader = `#version 300 es
precision highp float;
precision highp int;
uniform vec2 u_origin;     // the ring's grid point (0, 0) on the chart
uniform float u_spacing;   // between air points
uniform int u_ring;
uniform float u_tile;      // where the ring's points begin in the texture
uniform highp sampler2DArray u_heights;
uniform float u_exposure;
uniform vec3 u_toMoon;
uniform float u_moonStrength;
layout (location = 0) out vec4 outInscatter;
layout (location = 1) out vec4 outTransmittance;
layout (location = 2) out vec4 outSun;
layout (location = 3) out vec4 outSky;
${ChartGLSL}
${AtmosphereGLSL}
${NightGLSL}
${SkyLightGLSL}

void main() {
  ivec2 t = ivec2(gl_FragCoord.xy - vec2(u_tile, 0.0));
  vec2 w = u_origin + vec2(t) * u_spacing;
  vec3 offset, up;
  surfaceFromChart(w, offset, up);
  float height = max(texelFetch(u_heights, ivec3(t * ${AirStep}, u_ring), 0).x, SeaLevel);
  vec3 fromCamera = u_anchorFromCamera + offset + up * height;
  float distance = length(fromCamera);
  vec3 transmittance;
  vec3 inscatter = scattering(fromCamera / distance, distance, 5, transmittance) * u_exposure;
  // Light on the land, as the radiance a white surface sends back, exposed (irradiance over pi).
  float sentBack = u_exposure / 3.14159265;
  vec3 moon = lightTransmittance(u_radius + height, up, u_toMoon) * (u_moonStrength * sentBack);
  outInscatter = vec4(inscatter, moon.r);
  outTransmittance = vec4(transmittance, moon.g);
  outSun = vec4(sunTransmittance(u_radius + height, up) * sentBack, moon.b);
  outSky = vec4((skyIrradiance(dot(up, u_toSun)) + skyIrradiance(dot(up, u_toMoon)) * u_moonStrength + starLight()) * sentBack, 1.0);
}`;

/**
 * Reading TerrainAir in the terrain's vertex shader: the air and light at
 * chart point w of a ring whose grid begins at `origin`, `spacing` between
 * its points (between the air points round it).
 */
export const AirGLSL = `
uniform highp sampler2D u_air[${Textures}];
uniform bool u_airReady;
vec2 airAt(int ring, vec2 origin, float spacing, vec2 w) {
  vec2 at = clamp((w - origin) / (spacing * ${AirStep.toFixed(1)}), 0.0, ${(AirSide - 1).toFixed(1)});
  return (vec2(float(ring * ${AirSide}), 0.0) + 0.5 + at) / vec2(${(MaxRings * AirSide).toFixed(1)}, ${AirSide.toFixed(1)});
}`;
