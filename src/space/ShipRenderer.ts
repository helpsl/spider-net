import { DisplayGLSL, LightUnit, SunLux } from "./Display";
import { Veil } from "./AutoExposure";
import { EngineStrength } from "./LocalLights";
import { mat3, mat4, vec3, type ReadonlyMat4, type ReadonlyVec3 } from "gl-matrix";
import CreateShaderProgram from "../utils/CreateShaderProgram";
import type Color from "../types/Color";
import type DayNight from "./DayNight";
import { LogDepthGLSL } from "./TerrainRenderer";
import { Nozzles, RcsJets, ShipLights, type ShipMaterial, type ShipPart, type ShipState } from "./ShipModel";

const vertexShader = `#version 300 es
layout (location = 0) in vec3 a_position;
layout (location = 1) in vec3 a_normal;
uniform mat4 u_world;            // relative to the camera
uniform mat4 u_viewProjection;   // camera-relative
uniform mat3 u_normalMatrix;
out vec3 v_fromCamera;
out vec3 v_normal;
out vec3 v_local;        // in the ship's own frame (ShipModel's), for the detail drawn on it
out vec3 v_localNormal;
${LogDepthGLSL}
void main() {
  vec4 world = u_world * vec4(a_position, 1.0);
  v_fromCamera = world.xyz;
  v_normal = u_normalMatrix * a_normal;
  v_local = a_position;
  v_localNormal = a_normal;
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
 * - The engines' light on the base and flaps round them.
 * - Detail worked out per pixel in the ship's own frame (no textures): the
 *   paint's panel lines and soot towards the base, the heat shield's tiles
 *   (each a little different in shade and sheen, a few newer and greyer),
 *   soot round the engines, their bells tinted straw to blue by the heat.
 *   Lines fade out as they get thinner than a pixel, so they don't shimmer.
 * - Coming in from space, the nose and belly glowing with the heat of the
 *   air (ShipState.heat), hottest where they face into the flow.
 */
const fragmentShader = `#version 300 es
precision highp float;
in vec3 v_fromCamera;
in vec3 v_normal;
in vec3 v_local;
in vec3 v_localNormal;
uniform int u_surface;         // ShipMaterial.surface: 0 none, 1 paint, 2 tiles, 3 the base, 4 an engine's bell
uniform float u_heat;          // ShipState.heat
uniform vec3 u_heatLight;      // the glow at full heat, exposed
uniform vec3 u_plumeLight;     // the engines' light (colour times strength, exposed), from PlumeAt
uniform vec3 u_base;           // as the game's colours (sRGB values, lit as they are elsewhere)
uniform float u_metalness;
uniform float u_roughness;
uniform vec3 u_emission;       // exposed
uniform vec3 u_toLight;        // the sun or the moon
uniform vec3 u_light;          // its light, exposed
${DisplayGLSL}
uniform vec3 u_up;
uniform vec3 u_sky;            // the sky's light from straight up, exposed
uniform vec3 u_horizon;        // and at the horizon
uniform vec3 u_ground;         // the ground's, from below
out vec4 outColor;

const float PI = 3.14159265;
const vec3 PlumeAt = vec3(0.0, -0.1, 4.6);

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

// Value noise along a line: a random value at each whole number, eased between.
float smoothNoise(float x) {
  float i = floor(x), f = fract(x);
  return mix(hash(vec2(i, 1.0)), hash(vec2(i + 1.0, 1.0)), f * f * (3.0 - 2.0 * f));
}

// How much of a line at each whole value of c covers the pixel (0..1),
// 'width' wide (in c's units); faded out as the lines close up to a pixel
// or two apart, where they'd only shimmer.
float lines(vec2 c, float width) {
  vec2 fw = fwidth(c);
  vec2 e = abs(fract(c + 0.5) - 0.5);
  vec2 cover = (1.0 - smoothstep(width - fw * 0.5, width + fw * 0.5, e)) * (1.0 - smoothstep(0.12, 0.35, fw));
  return max(cover.x, cover.y);
}

// Coordinates across a surface facing local normal n at local point p: on
// the plane it faces most nearly.
vec2 across(vec3 p, vec3 n) {
  vec3 a = abs(n);
  return a.y >= a.x && a.y >= a.z ? p.xz : a.x >= a.z ? p.zy : p.xy;
}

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
  vec3 base = u_base;
  float roughness = u_roughness;
  vec3 ln = normalize(v_localNormal);
  if (u_surface == 1) {
    // Painted panels, about 1.2 m by 0.9, each a shade different; dark
    // seams between; soot and grime streaking back towards the base.
    vec2 c = across(v_local, ln) / vec2(0.9, 1.2);
    float panel = hash(floor(c) + 3.0);
    base *= 0.97 + 0.06 * panel;
    roughness += (panel - 0.5) * 0.1;
    base *= 1.0 - 0.45 * lines(c, 0.008);
    // (Streaks run back with the flow: they vary across it, softly, at two
    // widths. Hard-edged bands read as facets, up close.)
    vec3 an = abs(ln);
    float side = an.x > an.y && an.x >= an.z ? v_local.y : v_local.x;
    float streaks = 0.55 + 0.25 * smoothNoise(side * 9.0) + 0.2 * smoothNoise(side * 23.0 + 7.0);
    base *= 1.0 - 0.45 * smoothstep(1.6, 3.25, v_local.z) * streaks;
  } else if (u_surface == 2) {
    // Heat-shield tiles, 0.2 m square, rows staggered; each tile's shade
    // and sheen a little different; a few newer ones, greyer; gaps dark.
    vec2 c = across(v_local, ln) / 0.2;
    c.x += 0.5 * mod(floor(c.y), 2.0);
    vec2 id = floor(c);
    float tile = hash(id), newer = step(0.93, hash(id + 17.0));
    base *= 0.8 + 0.45 * tile;
    base = mix(base, vec3(0.11, 0.105, 0.1), newer * 0.8);
    roughness = clamp(roughness + (tile - 0.5) * 0.3 - newer * 0.15, 0.2, 1.0);
    base *= 1.0 - 0.7 * lines(c, 0.03);
  } else if (u_surface == 3) {
    // The base round the engines: sootier the closer to an exit.
    float soot = 1.0 - smoothstep(0.3, 0.75, min(length(v_local.xy - vec2(0.0, 0.25)), min(length(v_local.xy - vec2(-0.78, -0.4)), length(v_local.xy - vec2(0.78, -0.4)))));
    base *= 1.0 - 0.6 * soot;
    roughness = min(1.0, roughness + 0.3 * soot);
  } else if (u_surface == 4) {
    // A bell, its titanium tinted by the heat: straw, then blue, towards the exit.
    float t = clamp((v_local.z - 3.2) / 0.55, 0.0, 1.0);
    base = mix(base, vec3(0.62, 0.5, 0.34), smoothstep(0.2, 0.55, t));
    base = mix(base, vec3(0.3, 0.33, 0.5), smoothstep(0.6, 0.95, t));
  }
  // (The colours are as picked for the screen: an albedo from here.)
  base = albedo(base);
  float rough = max(roughness, 0.03), a = rough * rough, a2 = a * a;
  vec3 f0 = mix(vec3(0.04), base, u_metalness);
  vec3 albedo = base * (1.0 - u_metalness);

  // The main light.
  vec3 l = u_toLight, hv = normalize(l + v);
  float nl = max(dot(n, l), 0.0), nh = max(dot(n, hv), 0.0), vh = max(dot(v, hv), 0.0);
  float dd = nh * nh * (a2 - 1.0) + 1.0;
  float distribution = a2 / (PI * dd * dd);
  float k = (rough + 1.0) * (rough + 1.0) / 8.0;
  float visibility = 1.0 / ((nl * (1.0 - k) + k) * (nv * (1.0 - k) + k) * 4.0);
  vec3 fresnel = f0 + (1.0 - f0) * pow(1.0 - vh, 5.0);
  // (u_light is the light's irradiance over pi, exposed: Lambert's diffuse is the albedo times it; the highlight to match.)
  vec3 lit = (albedo * (1.0 - fresnel) + PI * distribution * visibility * fresnel) * u_light * nl;

  // The sky and the ground: diffuse from each half, and mirrored.
  float up = dot(n, u_up) * 0.5 + 0.5;
  vec3 irradiance = mix(u_ground, mix(u_horizon, u_sky, 0.5), up);
  vec3 r = reflect(-v, n);
  vec3 fresnelView = f0 + (max(vec3(1.0 - rough), f0) - f0) * pow(1.0 - nv, 5.0);
  // (Rough surfaces mirror a blur of everything round them: towards the irradiance.)
  vec3 mirrored = mix(surroundings(r, rough), irradiance, rough * rough);
  vec3 ambient = albedo * (1.0 - fresnelView) * irradiance + fresnelView * mirrored;

  // The engines' light, on what faces it (the base, the flaps, the fins' insides).
  vec3 toPlume = PlumeAt - v_local;
  float d2 = dot(toPlume, toPlume);
  vec3 plume = albedo * u_plumeLight * max(dot(ln, toPlume), 0.0) * inversesqrt(d2) / (d2 + 1.0);

  // The heat of the air coming in from space: hottest facing into the
  // flow (the nose and, nose a little up, the belly), dull red to
  // yellow-white with it.
  vec3 glow = vec3(0.0);
  if (u_heat > 0.0) {
    float facing = max(dot(ln, normalize(vec3(0.0, -0.35, -1.0))), 0.0);
    float t = u_heat * facing * facing;
    glow = u_heatLight * vec3(t, t * t * 0.55, t * t * t * 0.25);
  }

  outColor = vec4(display(lit + ambient + plume + u_emission + glow), 1.0);
}`;

const glowVertexShader = `#version 300 es
layout (location = 0) in vec2 a_corner;
layout (location = 1) in vec3 a_centre;      // relative to the camera
layout (location = 2) in vec4 a_light;       // its light at the eye (irradiance, exposed, by colour), core size (radians)
uniform mat4 u_viewProjection;
uniform vec2 u_pixel;                        // a pixel in clip space (x, y)
uniform float u_pixelAngle;                  // radians a pixel
out vec2 v_pixels;                           // from the centre, in pixels
out vec4 v_light;
out float v_reach;
${LogDepthGLSL}
// The quad: out to where the glow's halo is too faint to see, and no further than this (radians) from it.
const float Reach = radians(8.0);
void main() {
  vec4 clip = u_viewProjection * vec4(a_centre, 1.0);
  float bright = max(a_light.r, max(a_light.g, a_light.b));
  // (The halo's ${Veil}.0 times the light over the angle, in degrees, squared: out to where it's a few thousandths.)
  float reach = clamp(sqrt(${Veil}.0 * bright / 0.003) / degrees(u_pixelAngle), 3.0, max(Reach / u_pixelAngle, 3.0));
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
/** How fast the plume widens (per metre along it), by the air (1 at the sea): wider as the air thins (an underexpanded jet). */
const PlumeSpreadGLSL = `
float PlumeSpread(float air) {
  return 0.06 + 0.5 * (1.0 - air) * (1.0 - air);
}
// A thruster's jet: small, short, and spreading wide (they fire where there's next to no air).
const float ThrusterSpread = 0.5;
// The glowing air streaming back from the hull coming in from space: a sheath round it, widening slowly.
const float SheathSpread = 0.12;`;

/**
 * The engine's exhaust plume, worked out per pixel: a ray marched through
 * an analytic, round plume (no textures, no particles), on a quad facing
 * the camera round it, so it looks right from any side, end on included.
 *
 * As a real one: hottest and brightest just out of the nozzle; in thick
 * air at high thrust a train of shock diamonds (Mach disks), spaced by the
 * jet's width and its pressure over the air's, fading downstream; a faint
 * blue body of burning gas round them; at low thrust only that. As the air
 * thins the jet spreads wider, its diamonds stretch out and go, and in
 * space it's a wide, faint fan. A little flicker.
 */
const plumeVertexShader = `#version 300 es
layout (location = 0) in vec2 a_corner;
layout (location = 1) in vec3 a_origin;      // the nozzle's exit, relative to the camera
layout (location = 2) in vec3 a_axis;        // the way the exhaust goes (unit)
layout (location = 3) in vec4 a_plume;       // exit radius, length, throttle (0..1), air (1 at the sea, 0 in space)
layout (location = 4) in vec2 a_style;      // how bright (as exposed); 0 an engine's exhaust, 1 a thruster's jet, 2 heated air (ShipState.heat)
uniform mat4 u_viewProjection;
out vec3 v_ray;
flat out vec3 v_origin;
flat out vec3 v_axis;
flat out vec4 v_plume;
flat out vec2 v_style;
flat out vec4 v_bound;
${LogDepthGLSL}
${PlumeSpreadGLSL}
void main() {
  float r0 = a_plume.x, length_ = a_plume.y;
  float widest = r0 + (a_style.y > 1.5 ? SheathSpread : a_style.y > 0.5 ? ThrusterSpread : PlumeSpread(a_plume.w)) * length_;
  vec3 centre = a_origin + a_axis * (length_ * 0.5);
  float radius = sqrt(length_ * length_ * 0.25 + widest * widest * 2.25);
  vec3 toCamera = normalize(-centre);
  vec3 side = normalize(cross(toCamera, abs(toCamera.y) < 0.99 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
  vec3 up = cross(side, toCamera);
  vec3 corner = centre + (side * a_corner.x + up * a_corner.y) * radius;
  v_ray = corner;
  v_origin = a_origin;
  v_axis = a_axis;
  v_plume = a_plume;
  v_style = a_style;
  v_bound = vec4(centre, radius);
  gl_Position = logDepth(u_viewProjection * vec4(corner, 1.0));
}`;

const plumeFragmentShader = `#version 300 es
precision highp float;
in vec3 v_ray;
flat in vec3 v_origin;
flat in vec3 v_axis;
flat in vec4 v_plume;
flat in vec2 v_style;
flat in vec4 v_bound;
uniform float u_time;
out vec4 outColor;
${DisplayGLSL}
${PlumeSpreadGLSL}
const int Steps = 28;
void main() {
  vec3 rd = normalize(v_ray);
  // Where the ray crosses the bounding sphere.
  vec3 oc = -v_bound.xyz;
  float b = dot(oc, rd);
  float h = b * b - (dot(oc, oc) - v_bound.w * v_bound.w);
  if (h <= 0.0) discard;
  h = sqrt(h);
  float t0 = max(-b - h, 0.0), t1 = -b + h;
  if (t1 <= t0) discard;
  float r0 = v_plume.x, length_ = v_plume.y, throttle = v_plume.z, air = v_plume.w;
  bool sheath = v_style.y > 1.5, thruster = !sheath && v_style.y > 0.5;
  float spread = sheath ? SheathSpread : thruster ? ThrusterSpread : PlumeSpread(air);
  // Shock diamonds: spaced by about the jet's width, further apart as the
  // jet's pressure over the air's grows (more thrust, thinner air); there
  // only with enough of both.
  float spacing = 2.0 * r0 * (0.8 + 0.7 * throttle) / max(air, 0.3);
  float diamonds = smoothstep(0.35, 0.85, throttle) * smoothstep(0.25, 0.7, air);
  float coreLength = spacing * (1.2 + 1.8 * throttle);
  float bodyLength = r0 * (3.0 + 10.0 * throttle) * (1.0 + 2.0 * (1.0 - air));
  float dt = (t1 - t0) / float(Steps);
  // Jittered per pixel, so the steps don't band.
  float jitter = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  vec3 sum = vec3(0.0);
  for (int i = 0; i < Steps; i++) {
    vec3 p = rd * (t0 + dt * (float(i) + jitter)) - v_origin;
    float s = dot(p, v_axis);
    if (s < 0.0 || s > length_) continue;
    float rho = length(p - v_axis * s);
    float radius = r0 + spread * s;
    if (rho > radius * 1.5) continue;
    float across = rho / radius;
    float flicker = 0.9 + 0.1 * sin(u_time * 61.0 - s * 7.0) * sin(u_time * 23.0 + s * 3.0);
    if (sheath) {
      // Hottest at the shock just ahead of the nose, orange-pink, a hollow
      // sheath round the hull (the air's pushed out round it), fading back
      // into a violet wake.
      float shell = exp(-pow((across - 0.75) / 0.3, 2.0)) + 0.3 * exp(-across * across * 3.0);
      float fade = exp(-s / (0.3 * length_));
      sum += mix(vec3(0.55, 0.3, 1.0), vec3(1.0, 0.5, 0.3), fade) * fade * shell * 0.5 * flicker;
      continue;
    }
    if (thruster) {
      // A thruster's puff: pale, brightest at its little nozzle, gone within a metre or two.
      sum += vec3(1.0, 0.92, 0.8) * exp(-s / (0.3 * length_)) * exp(-across * across * 2.0) * 0.8 * flicker;
      continue;
    }
    // Just out of the nozzle: the hottest gas, a short white-yellow cone.
    float hot = exp(-s / (0.7 * r0)) * exp(-across * across * 2.5);
    // The diamonds: the jet's core pinches in and out between shocks, a
    // train of rhombi (widest halfway along each cell), glowing where the
    // gas is squeezed, brightest at the Mach disk that ends each one.
    float phase = fract(s / spacing);
    float fade = exp(-s / coreLength) * diamonds;
    float cell = 0.75 * r0 * (1.0 - abs(phase * 2.0 - 1.0)) * (1.0 - 0.3 * s / (coreLength * 3.0)) + 0.06 * r0;
    float inCell = 1.0 - smoothstep(cell * 0.6, cell, rho);
    float shell = smoothstep(cell * 0.35, cell * 0.9, rho) * inCell;
    float disk = exp(-pow((phase - 0.97) / 0.05, 2.0) - pow(rho / (0.45 * r0), 2.0));
    float knot = (0.25 * inCell + 0.5 * shell + 1.6 * disk) * fade;
    // The body: burning gas round them, faint and blue, fading downstream.
    float body = exp(-s / bodyLength) * exp(-across * across * 3.0) * (1.0 - s / length_);
    // (Deep colours: they're added to what's behind, a blue sky by day.)
    sum += (vec3(1.0, 0.72, 0.4) * hot * 1.2 + vec3(1.0, 0.38, 0.08) * knot * 0.9 + vec3(0.25, 0.3, 1.0) * body * 0.18) * flicker;
  }
  vec3 c = sum * (dt / r0) * v_style.x;
  // Its light, over a little of what's behind: a hot jet hides some of it
  // (the shimmer, and soot), so it keeps its colour against a bright sky
  // rather than only adding to it, which would wash it out to white.
  vec3 light = display(c);
  float hides = 0.6 * (1.0 - exp(-dot(c, vec3(0.3, 0.55, 0.15)) * 2.0));
  outColor = vec4(light, hides);
}`;

const glowFragmentShader = `#version 300 es
precision highp float;
in vec2 v_pixels;
in vec4 v_light;
in float v_reach;
uniform float u_pixelAngle;
out vec4 outColor;
// (Lights are bright enough for colour whatever the eyes' adapting: u_scotopic's left at 0.)
${DisplayGLSL}
void main() {
  float r2 = dot(v_pixels, v_pixels);
  // The core: the light's own size, or 0.8 pixels if smaller, its light kept the same.
  float size = max(v_light.a / u_pixelAngle, 0.8);
  float core = exp(-0.5 * r2 / (size * size)) / (6.2832 * size * size * u_pixelAngle * u_pixelAngle);
  // Its glare in the eye (Veil, as AutoExposure's): the light over the angle from it squared.
  // (Faded out before the quad's edge, so it never shows as a square.)
  float off = degrees(sqrt(r2) * u_pixelAngle);
  float halo = ${Veil}.0 / (off * off + 0.1) * (1.0 - smoothstep(0.4, 1.0, sqrt(r2) / v_reach));
  vec3 c = v_light.rgb * (core + halo);
  outColor = vec4(display(c), 1.0);
}`;

/** A glow's light at the eye (irradiance), for one of 1 at its core's pixel: the core's about 2 pi pixels of it, a pixel's angle that of a view 900 pixels high (what the glows' brightnesses were written for). */
const GlowLight = 2 * Math.PI * (1.05 / 900) ** 2;
/** The size a lamp is counted as (steradians): a point. */
const LampSize = 1e-6;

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
  private readonly plumeProgram: WebGLProgram;
  private readonly plumeU: Record<string, WebGLUniformLocation | null>;
  private readonly plumeArray: WebGLVertexArrayObject;
  private readonly plumeBuffer: WebGLBuffer;
  /** The exhaust plumes and thruster jets to draw this frame: origin (3), axis (3), plume (4), style (2) each. */
  private plumes: number[] = [];
  private readonly bright: number[] = [];

  /**
   * The lamps and flames drawn this frame, for AutoExposure's glare:
   * 5 numbers each, the way to it (unit), its size (steradians), its
   * luminance (Display's units).
   */
  get Bright(): readonly number[] {
    return this.bright;
  }
  private readonly normalMatrix = mat3.create();
  private readonly skidWorld = mat4.create();

  constructor(private readonly gl: WebGL2RenderingContext, private readonly parts: ShipPart[]) {
    this.program = CreateShaderProgram(gl, vertexShader, fragmentShader);
    this.u = Object.fromEntries(['u_world', 'u_viewProjection', 'u_normalMatrix', 'u_logDepthFar', 'u_base', 'u_metalness', 'u_roughness', 'u_emission',
      'u_toLight', 'u_light', 'u_up', 'u_sky', 'u_horizon', 'u_ground', 'u_surface', 'u_heat', 'u_heatLight', 'u_plumeLight', 'u_scotopic'].map((name) => [name, gl.getUniformLocation(this.program, name)]));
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

    this.plumeProgram = CreateShaderProgram(gl, plumeVertexShader, plumeFragmentShader);
    this.plumeU = Object.fromEntries(['u_viewProjection', 'u_logDepthFar', 'u_time']
      .map((name) => [name, gl.getUniformLocation(this.plumeProgram, name)]));
    this.plumeArray = gl.createVertexArray()!;
    gl.bindVertexArray(this.plumeArray);
    gl.bindBuffer(gl.ARRAY_BUFFER, corners);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    this.plumeBuffer = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.plumeBuffer);
    const sizes = [3, 3, 4, 2];
    let offset = 0;
    sizes.forEach((size, i) => {
      gl.enableVertexAttribArray(i + 1);
      gl.vertexAttribPointer(i + 1, size, gl.FLOAT, false, 48, offset);
      gl.vertexAttribDivisor(i + 1, 1);
      offset += size * 4;
    });
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
  }

  /** Forgets last frame's glows: call once a frame before drawing the ships. */
  BeginFrame() {
    this.glows.length = 0;
    this.plumes.length = 0;
    this.bright.length = 0;
  }

  /**
   * Draws a ship, and keeps its lights for DrawGlows.
   * @param world The ship's matrix relative to the camera; `viewProjection` camera-relative.
   * @param up Up where the camera is; `space` how far the sky is space (0..1: Atmosphere's ThinAir).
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
    gl.uniform1f(u.u_scotopic, dayNight.Scotopic);
    gl.uniform3fv(u.u_up, up);
    const air = 1 - space, ambient = dayNight.LitAmbient;
    gl.uniform3f(u.u_sky, ambient[0] * air, ambient[1] * air, ambient[2] * air);
    gl.uniform3f(u.u_horizon, ambient[0] * 1.5 * air, ambient[1] * 1.45 * air, ambient[2] * 1.3 * air);
    const sunOnGround = Math.max(0, vec3.dot(toLight, up)) * 0.18;
    gl.uniform3f(u.u_ground, dayNight.LitLight[0] * sunOnGround + ambient[0] * 0.25, dayNight.LitLight[1] * sunOnGround + ambient[1] * 0.25,
      dayNight.LitLight[2] * sunOnGround + ambient[2] * 0.25);
    // Light of its own, as exposed (LightUnit: what 1 of it is).
    const exposure = dayNight.Exposure * LightUnit;
    // Heating's glow: as bright as the engines' at full throttle.
    const heat = Math.max(0, (state.heat ?? 0) - 0.02);
    gl.uniform1f(u.u_heat, heat);
    gl.uniform3f(u.u_heatLight, 1.8 * exposure, 1.4 * exposure, 1.2 * exposure);
    // The engines' light on the hull round them (as LocalLights' on the ground).
    const plumeLight = EngineStrength * Math.max(0, Math.min(1, state.throttle)) * dayNight.Exposure / Math.PI;
    gl.uniform3f(u.u_plumeLight, plumeLight, plumeLight * 0.62, plumeLight * 0.32);
    const surfaces = { paint: 1, tiles: 2, base: 3, bell: 4 };
    for (const part of this.parts) {
      const m: ShipMaterial = part.material;
      const base = paint && part.painted ? paint : m.base;
      gl.uniform3f(u.u_base, base[0], base[1], base[2]);
      gl.uniform1f(u.u_metalness, m.metalness);
      gl.uniform1f(u.u_roughness, m.roughness);
      gl.uniform1i(u.u_surface, m.surface ? surfaces[m.surface] : 0);
      const glow = m.emission === 'engine' ? EngineColour(state.throttle)
        // Instruments: dim, green and amber, seen through tinted glass.
        : m.emission === 'instruments' ? [0.02, 0.045, 0.03] : [0, 0, 0];
      gl.uniform3f(u.u_emission, glow[0] * exposure, glow[1] * exposure, glow[2] * exposure);
      if (part.skids && state.compression) {
        // Up the ship's own up by as much as the hull's sunk: on the ground still.
        mat4.translate(this.skidWorld, world, [0, state.compression, 0]);
        gl.uniformMatrix4fv(u.u_world, false, this.skidWorld);
        part.mesh.Draw(gl);
        gl.uniformMatrix4fv(u.u_world, false, world);
        continue;
      }
      part.mesh.Draw(gl);
    }

    // Its exhausts, for DrawGlows: from each nozzle's exit, backwards,
    // longer with the throttle; as bright as the engines' light, exposed.
    const point = vec3.create(), ahead = vec3.create(), axis = vec3.create();
    const along = (from: ReadonlyVec3, direction: ReadonlyVec3) => {
      vec3.transformMat4(point, from, world);
      vec3.sub(axis, vec3.transformMat4(ahead, [from[0] + direction[0], from[1] + direction[1], from[2] + direction[2]], world), point);
      const scale = vec3.length(axis);
      vec3.scale(axis, axis, 1 / scale);
      return scale;
    };
    if (state.throttle > 0.02) {
      const throttle = Math.min(1, state.throttle);
      for (const { exit, radius } of Nozzles) {
        const r0 = radius * along(exit, [0, 0, 1]);
        const strength = (0.35 + 0.65 * throttle) * (1 - 0.6 * space);
        this.plumes.push(point[0], point[1], point[2], axis[0], axis[1], axis[2],
          r0, r0 * (6 + 16 * throttle) * (1 + 1.5 * space), throttle, 1 - space, exposure * strength, 0);
        // Its bright part (the hot gas and the diamonds: a few widths long, at its brightest) as seen, for the glare.
        const far = Math.max(Math.sqrt(vec3.dot(point, point)), 1);
        this.bright.push(point[0] / far, point[1] / far, point[2] / far, Math.min(2 * r0 * r0 * (3 + 10 * throttle) / (far * far), 1), strength * LightUnit);
      }
    }
    // Its thrusters, firing as they turn it: each for its way of turning,
    // by the stick and how much of the turning they're doing.
    const thrusters = state.thrusters ?? 0;
    if (thrusters > 0.02 && state.steer) {
      const [turn, pitch] = state.steer;
      for (const jet of RcsJets) {
        const firing = thrusters * Math.max(0, pitch * jet.pitch + turn * jet.yaw);
        if (firing < 0.05)
          continue;
        const r0 = 0.05 * along(jet.position, jet.direction);
        this.plumes.push(point[0], point[1], point[2], axis[0], axis[1], axis[2], r0, 1.6 * Math.min(1, firing) * r0 / 0.05, 0, 0,
          exposure * Math.min(1, firing) * 0.25, 1);
      }
    }

    // The air heated coming in from space: a sheath of glowing air from just
    // ahead of the nose back round the hull, longer the hotter: no more than
    // 12 m, so it stays well clear of the chase camera (20 m back) and only
    // covers a little of the screen.
    const sheathHeat = Math.max(0, (state.heat ?? 0) - 0.05);
    if (sheathHeat > 0) {
      along([0, -0.35, -6.1], [0, 0.12, 1]);
      this.plumes.push(point[0], point[1], point[2], axis[0], axis[1], axis[2], 1.6, 6 + 6 * Math.min(sheathHeat, 1), 0, 1,
        exposure * Math.min(sheathHeat, 1) * 0.7, 2);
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
      const grey = 0.3 * light.color[0] + 0.55 * light.color[1] + 0.15 * light.color[2];
      const colour = light.kind === 'engine' ? EngineColour(state.throttle).map((c) => c * 0.25) : light.color.map((c) => c / grey);
      // Its light reaching the camera, as exposed: a lamp's candela over the
      // distance squared (lux, against the sunlight's); an engine's glow as
      // the glows were written.
      // (Close up, no brighter than the light itself: its lens a small bright disc.)
      const k = light.candela !== undefined ? seen * dayNight.Exposure * light.candela / (Math.max(distance2, 50) * SunLux)
        : seen * exposure * Math.min(2000 / distance2, 40) * GlowLight;
      // (A flashing light counted at its mean.)
      const mean = (0.3 * colour[0] + 0.55 * colour[1] + 0.15 * colour[2]) * (light.kind === 'beacon' ? k / Math.max(flash, 1e-3) * 0.085 : k) / dayNight.Exposure;
      const far = Math.sqrt(vec3.dot(at, at));
      this.bright.push(at[0] / far, at[1] / far, at[2] / far, LampSize, mean / LampSize);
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
    if (!count && !this.plumes.length)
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
    // (Added to what's behind as light adds, under display()'s curve: neither past white.)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_COLOR);
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    gl.bindVertexArray(this.glowArray);
    if (count)
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, count);
    const plumes = this.plumes.length / 12;
    if (plumes) {
      const p = this.plumeU;
      gl.useProgram(this.plumeProgram);
      gl.uniformMatrix4fv(p.u_viewProjection, false, viewProjection);
      gl.uniform1f(p.u_logDepthFar, logDepthFar);
      gl.uniform1f(p.u_time, (performance.now() / 1000) % 1000);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.plumeBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(this.plumes), gl.STREAM_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, null);
      gl.bindVertexArray(this.plumeArray);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, plumes);
    }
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
