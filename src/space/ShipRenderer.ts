import { mat3, vec3, type ReadonlyMat4, type ReadonlyVec3 } from "gl-matrix";
import CreateShaderProgram from "../utils/CreateShaderProgram";
import type Color from "../types/Color";
import type DayNight from "./DayNight";
import { LogDepthGLSL } from "./TerrainRenderer";
import { ShipLights, type ShipMaterial, type ShipPart, type ShipState } from "./ShipModel";

const vertexShader = `#version 300 es
layout (location = 0) in vec3 a_position;
layout (location = 1) in vec3 a_normal;
uniform mat4 u_world;            // relative to the camera
uniform mat4 u_viewProjection;   // camera-relative
uniform mat3 u_normalMatrix;
out vec3 v_fromCamera;
out vec3 v_normal;
${LogDepthGLSL}
void main() {
  vec4 world = u_world * vec4(a_position, 1.0);
  v_fromCamera = world.xyz;
  v_normal = u_normalMatrix * a_normal;
  gl_Position = logDepth(u_viewProjection * world);
}`;

/**
 * Physically based shading (the usual metal and roughness model: GGX
 * highlights, Smith shadowing, Schlick's Fresnel), in the game's units:
 * colours as the other surfaces have them, lit as the terrain is.
 * - The main light: the sun, or the moon at night (DayNight).
 * - The sky above and the ground below: diffuse light from each half, and
 *   what a surface mirrors, blurred by its roughness (a dielectric mirrors
 *   them most at grazing angles: the canopy's glass). In space the sky is
 *   black, so only the lit planet below shows.
 * - Light of its own (emission), as bright as the exposure makes it.
 */
const fragmentShader = `#version 300 es
precision highp float;
in vec3 v_fromCamera;
in vec3 v_normal;
uniform vec3 u_base;           // as the game's colours (sRGB values, lit as they are elsewhere)
uniform float u_metalness;
uniform float u_roughness;
uniform vec3 u_emission;       // exposed
uniform vec3 u_toLight;        // the sun or the moon
uniform vec3 u_light;          // its light, exposed
uniform vec3 u_up;
uniform vec3 u_sky;            // the sky's light from straight up, exposed
uniform vec3 u_horizon;        // and at the horizon
uniform vec3 u_ground;         // the ground's, from below
out vec4 outColor;

const float PI = 3.14159265;

// What's seen in a direction: the ground below, the sky above (brighter at the horizon).
vec3 surroundings(vec3 d, float blur) {
  float h = dot(d, u_up);
  vec3 sky = mix(u_horizon, u_sky, pow(clamp(h, 0.0, 1.0), mix(0.5, 1.0, blur)));
  return mix(u_ground, sky, smoothstep(-0.05 - 0.6 * blur, 0.05 + 0.6 * blur, h));
}

void main() {
  vec3 n = normalize(gl_FrontFacing ? v_normal : -v_normal);
  vec3 v = normalize(-v_fromCamera);
  float nv = max(dot(n, v), 1e-3);
  float rough = max(u_roughness, 0.03), a = rough * rough, a2 = a * a;
  vec3 f0 = mix(vec3(0.04), u_base, u_metalness);
  vec3 albedo = u_base * (1.0 - u_metalness);

  // The main light.
  vec3 l = u_toLight, hv = normalize(l + v);
  float nl = max(dot(n, l), 0.0), nh = max(dot(n, hv), 0.0), vh = max(dot(v, hv), 0.0);
  float dd = nh * nh * (a2 - 1.0) + 1.0;
  float distribution = a2 / (PI * dd * dd);
  float k = (rough + 1.0) * (rough + 1.0) / 8.0;
  float visibility = 1.0 / ((nl * (1.0 - k) + k) * (nv * (1.0 - k) + k) * 4.0);
  vec3 fresnel = f0 + (1.0 - f0) * pow(1.0 - vh, 5.0);
  // (Diffuse in the game's units, Lambert without the 1/pi; the highlight to match.)
  vec3 lit = (albedo * (1.0 - fresnel) + PI * distribution * visibility * fresnel) * u_light * nl;

  // The sky and the ground: diffuse from each half, and mirrored.
  float up = dot(n, u_up) * 0.5 + 0.5;
  vec3 irradiance = mix(u_ground, mix(u_horizon, u_sky, 0.5), up);
  vec3 r = reflect(-v, n);
  vec3 fresnelView = f0 + (max(vec3(1.0 - rough), f0) - f0) * pow(1.0 - nv, 5.0);
  // (Rough surfaces mirror a blur of everything round them: towards the irradiance.)
  vec3 mirrored = mix(surroundings(r, rough), irradiance, rough * rough);
  vec3 ambient = albedo * (1.0 - fresnelView) * irradiance + fresnelView * mirrored;

  outColor = vec4(min(lit + ambient + u_emission, vec3(1.0)), 1.0);
}`;

const glowVertexShader = `#version 300 es
layout (location = 0) in vec2 a_corner;
layout (location = 1) in vec3 a_centre;      // relative to the camera
layout (location = 2) in vec4 a_light;       // colour (exposed, over the distance squared), core size (radians)
uniform mat4 u_viewProjection;
uniform vec2 u_pixel;                        // a pixel in clip space (x, y)
uniform float u_pixelAngle;                  // radians a pixel
out vec2 v_pixels;                           // from the centre, in pixels
out vec4 v_light;
out float v_reach;
${LogDepthGLSL}
// The quad: out to where the glow's halo is too faint to see.
const float Reach = 48.0;
void main() {
  vec4 clip = u_viewProjection * vec4(a_centre, 1.0);
  float bright = max(a_light.r, max(a_light.g, a_light.b));
  float reach = clamp(Reach * sqrt(bright), 3.0, Reach);
  v_pixels = a_corner * reach;
  v_reach = reach;
  v_light = a_light;
  clip = logDepth(clip);
  clip.xy += a_corner * reach * u_pixel * clip.w;
  gl_Position = clip;
}`;

/**
 * A light's glow, worked out per pixel as the solar system's are
 * (analytic, no extra render target or blur): its core, a point spread to
 * at least a pixel or so (smaller lights, further off, only dimmer, as
 * stars are), and a faint halo round it, as light scattered in the eye
 * and the air. Added on top of the scene.
 */
const glowFragmentShader = `#version 300 es
precision highp float;
in vec2 v_pixels;
in vec4 v_light;
in float v_reach;
uniform float u_pixelAngle;
out vec4 outColor;
void main() {
  float r2 = dot(v_pixels, v_pixels);
  // The core: the light's own size, or 0.8 pixels if smaller, its light kept the same.
  float size = max(v_light.a / u_pixelAngle, 0.8);
  float core = exp(-0.5 * r2 / (size * size)) / (size * size);
  // (Faded out before the quad's edge, so it never shows as a square.)
  float halo = (0.02 / (1.0 + r2 / 16.0) + 0.002 / (1.0 + r2 / 400.0)) * (1.0 - smoothstep(0.4, 1.0, sqrt(r2) / v_reach));
  vec3 c = v_light.rgb * (core + halo);
  outColor = vec4(1.0 - exp(-c), 1.0);
}`;

/** The engine's hot core: no glow parked, a dull red idling, to orange and yellow-white at full throttle (as hot metal and exhaust glow). */
function EngineColour(throttle: number): [number, number, number] {
  const t = Math.max(0, Math.min(1, throttle));
  if (t <= 0)
    return [0, 0, 0];
  const heat = 0.25 + 0.75 * t;
  return [heat * 1.6, heat * heat * 0.75, heat ** 4 * 0.35];
}

/**
 * Draws ships (ShipModel) in their materials, and their lights as glows:
 * Draw for each ship (lit, with the scene), then DrawGlows once, after the
 * sky (added on top, behind nearer things).
 */
export default class ShipRenderer {
  private readonly program: WebGLProgram;
  private readonly u: Record<string, WebGLUniformLocation | null>;
  private readonly glowProgram: WebGLProgram;
  private readonly glowU: Record<string, WebGLUniformLocation | null>;
  private readonly glowArray: WebGLVertexArrayObject;
  private readonly glowBuffer: WebGLBuffer;
  /** The glows to draw this frame: centre (3), light (4) each. */
  private glows: number[] = [];
  private readonly normalMatrix = mat3.create();

  constructor(private readonly gl: WebGL2RenderingContext, private readonly parts: ShipPart[]) {
    this.program = CreateShaderProgram(gl, vertexShader, fragmentShader);
    this.u = Object.fromEntries(['u_world', 'u_viewProjection', 'u_normalMatrix', 'u_logDepthFar', 'u_base', 'u_metalness', 'u_roughness', 'u_emission',
      'u_toLight', 'u_light', 'u_up', 'u_sky', 'u_horizon', 'u_ground'].map((name) => [name, gl.getUniformLocation(this.program, name)]));
    this.glowProgram = CreateShaderProgram(gl, glowVertexShader, glowFragmentShader);
    this.glowU = Object.fromEntries(['u_viewProjection', 'u_pixel', 'u_pixelAngle', 'u_logDepthFar']
      .map((name) => [name, gl.getUniformLocation(this.glowProgram, name)]));
    this.glowArray = gl.createVertexArray()!;
    gl.bindVertexArray(this.glowArray);
    const corners = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, corners);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    this.glowBuffer = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.glowBuffer);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 28, 0);
    gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 28, 12);
    gl.vertexAttribDivisor(2, 1);
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
  }

  /** Forgets last frame's glows: call once a frame before drawing the ships. */
  BeginFrame() {
    this.glows.length = 0;
  }

  /**
   * Draws a ship, and keeps its lights for DrawGlows.
   * @param world The ship's matrix relative to the camera; `viewProjection` camera-relative.
   * @param up Up where the camera is; `space` how far the sky is space (0..1: SkyRenderer.SpaceFactor).
   * @param paint Hull colour for another player's ship; null for ours.
   */
  Draw(world: ReadonlyMat4, viewProjection: ReadonlyMat4, logDepthFar: number, up: ReadonlyVec3, space: number,
    dayNight: DayNight, paint: Color | null, state: ShipState) {
    const { gl, u } = this;
    gl.useProgram(this.program);
    gl.uniformMatrix4fv(u.u_world, false, world);
    gl.uniformMatrix4fv(u.u_viewProjection, false, viewProjection);
    gl.uniformMatrix3fv(u.u_normalMatrix, false, mat3.normalFromMat4(this.normalMatrix, world));
    gl.uniform1f(u.u_logDepthFar, logDepthFar);
    // The light it's lit by, and the surroundings: the sky (none in space)
    // and the ground lit by the same light (its colour about a fifth of it).
    const toLight = vec3.negate(vec3.create(), dayNight.LightDirection);
    gl.uniform3fv(u.u_toLight, toLight);
    gl.uniform3fv(u.u_light, dayNight.LitLight);
    gl.uniform3fv(u.u_up, up);
    const air = 1 - space, ambient = dayNight.LitAmbient;
    gl.uniform3f(u.u_sky, ambient[0] * air, ambient[1] * air, ambient[2] * air);
    gl.uniform3f(u.u_horizon, ambient[0] * 1.5 * air, ambient[1] * 1.45 * air, ambient[2] * 1.3 * air);
    const sunOnGround = Math.max(0, vec3.dot(toLight, up)) * 0.18;
    gl.uniform3f(u.u_ground, dayNight.LitLight[0] * sunOnGround + ambient[0] * 0.25, dayNight.LitLight[1] * sunOnGround + ambient[1] * 0.25,
      dayNight.LitLight[2] * sunOnGround + ambient[2] * 0.25);
    // Light of its own, as exposed: the view's exposure without the eyes'
    // adapting to the dark (DayNight.Adaptation, up to 1e5 or so: that's
    // for reflected light; lights don't dim at night), opening up a little
    // at night as the glows were made for.
    const exposure = dayNight.LightScale / dayNight.Adaptation * (1 + 1.5 * (1 - dayNight.Daylight));
    for (const part of this.parts) {
      const m: ShipMaterial = part.material;
      const base = paint && part.painted ? paint : m.base;
      gl.uniform3f(u.u_base, base[0], base[1], base[2]);
      gl.uniform1f(u.u_metalness, m.metalness);
      gl.uniform1f(u.u_roughness, m.roughness);
      const glow = m.emission === 'engine' ? EngineColour(state.throttle)
        // Instruments: dim, green and amber, seen through tinted glass.
        : m.emission === 'instruments' ? [0.02, 0.045, 0.03] : [0, 0, 0];
      gl.uniform3f(u.u_emission, glow[0] * exposure, glow[1] * exposure, glow[2] * exposure);
      part.mesh.Draw(gl);
    }

    // Its lights, for DrawGlows: each faded by how far round from where it
    // shines the camera is (so a light behind the hull doesn't show through).
    const toCamera = vec3.create(), at = vec3.create(), facing = vec3.create();
    const flash = Beacon(state.time);
    for (const light of ShipLights) {
      let strength = 1;
      if (light.kind === 'beacon')
        strength = state.landed ? 0 : flash;
      else if (light.kind === 'engine' && state.throttle <= 0)
        continue;
      if (strength <= 0)
        continue;
      vec3.transformMat4(at, light.position, world);
      vec3.normalize(toCamera, vec3.negate(toCamera, at));
      vec3.transformMat3(facing, light.facing, this.normalMatrix);
      vec3.normalize(facing, facing);
      const angle = vec3.dot(facing, toCamera);
      const seen = Math.max(0, Math.min(1, (angle - light.gone) / (light.full - light.gone))) * strength;
      if (seen <= 0)
        continue;
      const distance2 = Math.max(vec3.dot(at, at), 1);
      const colour = light.kind === 'engine' ? EngineColour(state.throttle).map((c) => c * 0.4) : light.color;
      // Its light reaching the camera: intensity over the distance squared,
      // as exposed (a navigation light's core still full a hundred metres
      // off at night, and a bright point by day close by, as they are).
      // (Close up, no brighter than the light itself: its lens a small bright disc.)
      const k = seen * exposure * Math.min(2000 / distance2, 40);
      // Nudged towards the camera, so the light's own housing doesn't hide it.
      const nudge = Math.min(0.3, Math.sqrt(distance2) * 0.5) / Math.sqrt(distance2);
      this.glows.push(at[0] * (1 - nudge), at[1] * (1 - nudge), at[2] * (1 - nudge), colour[0] * k, colour[1] * k, colour[2] * k,
        (light.kind === 'engine' ? 0.4 : 0.06) / Math.sqrt(distance2));
    }
  }

  /**
   * Adds the frame's ship lights on top of the scene (after the sky): each
   * behind whatever's nearer (depth tested, not written).
   */
  DrawGlows(viewProjection: ReadonlyMat4, logDepthFar: number, pixelAngle: number) {
    const count = this.glows.length / 7;
    if (!count)
      return;
    const { gl, glowU: u } = this;
    gl.useProgram(this.glowProgram);
    gl.uniformMatrix4fv(u.u_viewProjection, false, viewProjection);
    gl.uniform2f(u.u_pixel, 2 / gl.drawingBufferWidth, 2 / gl.drawingBufferHeight);
    gl.uniform1f(u.u_pixelAngle, pixelAngle);
    gl.uniform1f(u.u_logDepthFar, logDepthFar);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.glowBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(this.glows), gl.STREAM_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    gl.bindVertexArray(this.glowArray);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, count);
    gl.bindVertexArray(null);
    gl.enable(gl.CULL_FACE);
    gl.depthMask(true);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.disable(gl.BLEND);
  }
}

/** The anti-collision beacon: a double flash a second and a quarter, as aircraft strobes go. */
function Beacon(time: number) {
  const t = time % 1.25;
  const pulse = (at: number) => Math.exp(-(((t - at) / 0.03) ** 2));
  return pulse(0.05) + pulse(0.25);
}
