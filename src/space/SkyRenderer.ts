import { mat4, vec3, vec4, type ReadonlyMat4, type ReadonlyVec3 } from "gl-matrix";
import CreateShaderProgram from "../utils/CreateShaderProgram";
import GetUniformLocation from "../utils/GetUniformLocation";
import { AirUniforms, BodyAirGLSL, OpticsOf } from "./Atmosphere";
import { DisplayGLSL } from "./Display";
import { Bodies, EarthIndex } from "./Bodies";
import { BodyCentre, SunlightOn } from "./Planet";
import { PlanetAxis, StarLight } from "./DayNight";
import type DayNight from "./DayNight";

/**
 * The sky behind everything: gradient, sun disc and stars, worked out per
 * pixel but only where nothing else was drawn. It's drawn after the scene,
 * at the far plane with the depth test, so terrain-covered pixels cost
 * nothing. A few dozen instructions per sky pixel, no textures, no extra
 * buffers: cheap on phones.
 *
 * Then the glare: a soft additive glow around the sun's position on screen,
 * over the scene too, faded out when terrain hides the sun.
 */

/** The sun's angular radius as drawn, radians: about twice the real one. */
export const SunDisc = 0.017;
/** How wide the eye focuses a point of light (radians): about a minute of arc. */
const EyeBlur = Math.PI / 180 / 60;

const skyVertexShader = `#version 300 es
in vec2 a_position;
out vec2 v_ndc;
void main() {
  v_ndc = a_position;
  // At the far plane: drawn only where the depth buffer is still clear.
  gl_Position = vec4(a_position, 1.0, 1.0);
}`;

const skyFragmentShader = `#version 300 es
precision highp float;
in vec2 v_ndc;
uniform mat4 u_inverseViewProjection;   // camera-relative: the camera at the origin
uniform vec3 u_axis;                     // the planet's axis: the stars turn about it
uniform float u_stars;
uniform float u_skyAngle;
uniform float u_pixelAngle;   // radians per pixel, for star and sun edges
uniform vec3 u_toMoon;        // DayNight.ToMoon
uniform float u_moonSky;      // the moon's light, as a fraction of sunlight (DayNight.MoonStrength); 0 when it's too faint to show
uniform vec3 u_nightGlow;     // the night sky's own radiance (stars too faint to draw, airglow)
uniform float u_exposure;     // DayNight.Exposure
uniform float u_sunDisc;      // the sun's radiance above the air, as drawn (its light over the disc's size)
uniform float u_star;         // a first-magnitude star's radiance, spread over a pixel
out vec4 outColor;
${BodyAirGLSL()}
${DisplayGLSL}

float hash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

void main() {
  // The ray through this pixel, from the camera (at the origin) through the
  // near plane: the far plane's point is lost to rounding when far / near is
  // huge (on foot, with a close near plane).
  vec4 near = u_inverseViewProjection * vec4(v_ndc, -1.0, 1.0);
  vec3 dir = normalize(near.xyz / near.w);

  // The air's light along this direction, and what gets through from beyond it.
  vec3 transmittance;
  vec3 radiance = scattering(dir, 1e12, 10, transmittance);
  // The night sky's own faint glow, brighter towards the horizon (more air), so hills stand out against it.
  float glowAir = 1.0 - transmittance.g;
  radiance += u_nightGlow * (0.4 + 0.6 * glowAir);
  // The moon's light scattered too, as the sun's but far fainter: only
  // worth working out at night, when the eyes have opened up for it.
  if (u_moonSky > 0.0) {
    vec3 through;
    radiance += scatteringFrom(dir, 1e12, 6, u_toMoon, through) * u_moonSky;
  }

  // (The moon itself is drawn in 3D, before the sky: MoonRenderer.)

  // Sun disc, about 2 degrees across, with a soft edge one pixel wide;
  // seen through the air (red and dim at the horizon, white from space).
  float sunAngle = acos(clamp(dot(dir, u_toSun), -1.0, 1.0));
  float disc = 1.0 - smoothstep(${SunDisc}, ${SunDisc} + u_pixelAngle, sunAngle);
  radiance += transmittance * (u_sunDisc * disc);

  // Stars: one possible star per cell of a grid over directions, turning
  // with the planet. A few cells in a hundred hold one. Each is a point, as
  // real stars are (far smaller than a pixel): it lights about a pixel, and
  // only its brightness differs, many faint and a few bright (as the
  // magnitudes go, three times as many for each step fainter). They show
  // through the air as everything does; by day the exposure leaves them
  // far too faint to see (u_stars: not worth working out then).
  if (u_stars > 0.0) {
    // Turned back by the planet's turn about its axis, so the stars stay fixed in space.
    float c = cos(u_skyAngle), s = sin(u_skyAngle);
    vec3 d = dir * c + cross(u_axis, dir) * s + u_axis * dot(u_axis, dir) * (1.0 - c);
    float scale = 1.0 / (u_pixelAngle * 8.0);
    vec3 p = d * scale;
    vec3 cell = floor(p);
    float h = hash(cell);
    if (h > 0.955) {
      vec3 centre = cell + 0.5 + (vec3(hash(cell + 1.7), hash(cell + 3.1), hash(cell + 5.3)) - 0.5) * 0.5;
      float dist = length(p - centre);
      float brightness = (h - 0.955) / 0.045;
      float pixels = dist * 8.0;
      float star = exp(-pixels * pixels * 2.0) * (0.25 + 2.2 * pow(brightness, 6.0));
      radiance += vec3(0.9, 0.93, 1.0) * transmittance * (star * u_star);
    }
  }
  outColor = vec4(display(radiance * u_exposure), 1.0);
}`;

const glareVertexShader = `#version 300 es
in vec2 a_position;
uniform vec2 u_centre;   // the sun on screen, in clip space
uniform vec2 u_size;     // the glow's half size, in clip space
out vec2 v_offset;
void main() {
  v_offset = a_position;
  // At the far plane: depth tested against the scene (LEQUAL), only the sky (left at the far plane) takes it.
  gl_Position = vec4(u_centre + a_position * u_size, 1.0, 1.0);
}`;

const glareFragmentShader = `#version 300 es
precision mediump float;
in vec2 v_offset;
uniform vec3 u_color;
out vec4 outColor;
void main() {
  float r = length(v_offset);
  // A bright core and a wide, faint halo.
  float glow = exp(-r * r * 60.0) * 0.6 + exp(-r * 5.0) * 0.18;
  glow *= 1.0 - smoothstep(0.8, 1.0, r);
  outColor = vec4(u_color * glow, 0.0);
}`;

export default class SkyRenderer {
  private readonly gl;
  private readonly sky;
  private readonly glare;
  private readonly skyUniforms;
  private readonly air;
  private readonly glareUniforms;
  private readonly triangle;
  private readonly quad;
  private readonly inverseViewProjection = mat4.create();
  /** How much of the sun is visible (0..1), eased so glare doesn't flicker. */
  private sunVisibility = 1;

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.sky = CreateShaderProgram(gl, skyVertexShader, skyFragmentShader);
    this.glare = CreateShaderProgram(gl, glareVertexShader, glareFragmentShader);
    const s = (name: string) => GetUniformLocation(gl, this.sky, name);
    this.skyUniforms = {
      inverseViewProjection: s('u_inverseViewProjection'), axis: s('u_axis'),
      stars: s('u_stars'), skyAngle: s('u_skyAngle'), pixelAngle: s('u_pixelAngle'), toSun: s('u_toSun'), exposure: s('u_exposure'),
      toMoon: s('u_toMoon'), moonSky: s('u_moonSky'), nightGlow: s('u_nightGlow'), scotopic: s('u_scotopic'), sunDisc: s('u_sunDisc'), star: s('u_star'),
    };
    this.air = new AirUniforms(gl, this.sky);
    const g = (name: string) => GetUniformLocation(gl, this.glare, name);
    this.glareUniforms = { centre: g('u_centre'), size: g('u_size'), color: g('u_color') };

    const vao = (points: number[]) => {
      const array = gl.createVertexArray();
      gl.bindVertexArray(array);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(points), gl.STATIC_DRAW);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.enableVertexAttribArray(0);
      gl.bindVertexArray(null);
      return array;
    };
    this.triangle = vao([-1, -1, 3, -1, -1, 3]);
    this.quad = vao([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]);
  }

  /**
   * Draws the sky where the depth buffer is still clear. Call after the
   * opaque scene, with the depth test on.
   * @param viewProjection Camera-relative (the camera at the origin).
   * @param airBody Whose air (Planet.SkyAirAt): the planet's, or another body's.
   * @param eye The camera (world, doubles).
   * @param fieldOfView Vertical field of view, radians.
   */
  DrawSky(viewProjection: ReadonlyMat4, airBody: number, eye: ReadonlyVec3, dayNight: DayNight, fieldOfView: number) {
    const { gl, skyUniforms: u } = this;
    mat4.invert(this.inverseViewProjection, viewProjection);
    gl.useProgram(this.sky);
    gl.uniformMatrix4fv(u.inverseViewProjection, false, this.inverseViewProjection);
    const planet = airBody === EarthIndex, centre = BodyCentre(airBody);
    this.air.Set(OpticsOf(airBody), Bodies[airBody].radius,
      [centre[0] - eye[0], centre[1] - eye[1], centre[2] - eye[2]],
      SunlightOn(airBody), planet ? dayNight.Haze : 0);
    gl.uniform3fv(u.axis, PlanetAxis);
    gl.uniform3fv(u.toSun, dayNight.ToSun);
    gl.uniform1f(u.exposure, dayNight.Exposure);
    const pixelAngle = fieldOfView / gl.drawingBufferHeight;
    // A star of magnitude 1 lights the ground 1e-6 lux, to the sun's 128,000 above the air. As bright as the spot
    // the eye focuses it to (EyeBlur), though it's drawn over about a pixel, which is bigger: a point's seen by how
    // bright its spot is, and spread over the pixel it would be lost when the eye would still see it.
    const spot = Math.min(pixelAngle, EyeBlur);
    const star = 1e-6 / 128000 / (spot * spot * Math.PI / 2);
    gl.uniform1f(u.star, star);
    gl.uniform1f(u.stars, star * dayNight.Exposure > 0.02 ? 1 : 0);
    // The sun's radiance: its light (1, by the planet) over the disc it's drawn as (SunDisc: larger than life, so it reads on a phone).
    gl.uniform1f(u.sunDisc, SunlightOn(airBody) / (Math.PI * SunDisc * SunDisc));
    gl.uniform1f(u.skyAngle, dayNight.SkyAngle);
    gl.uniform1f(u.pixelAngle, pixelAngle);
    gl.uniform3fv(u.toMoon, dayNight.ToMoon);
    // The moonlit sky: the moon's light scattered as the sun's is; only
    // worked out once the eyes have opened up enough for it to show (the
    // sky's radiance is of order 0.05 for a light of 1).
    // (The moon's light only in the planet's sky: by the other bodies, nothing of it to see.)
    gl.uniform1f(u.moonSky, planet && dayNight.MoonStrength * dayNight.Exposure * 0.05 > 2e-3 ? dayNight.MoonStrength : 0);
    gl.uniform1f(u.scotopic, dayNight.Scotopic);
    // The night sky's own glow: its light on the ground (StarLight), over pi.
    const glow = StarLight / Math.PI;
    gl.uniform3f(u.nightGlow, 0.8 * glow, 0.9 * glow, 1.2 * glow);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(false);
    gl.bindVertexArray(this.triangle);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
    gl.depthMask(true);
    gl.depthFunc(gl.LESS);
  }

  /**
   * Adds the sun's glare over the scene. `sunVisible` says whether the sun
   * can be seen from the eye (not behind terrain); the glare eases towards it.
   */
  DrawGlare(viewProjection: ReadonlyMat4, up: ReadonlyVec3, dayNight: DayNight, space: number, sunVisible: boolean, deltaTime: number) {
    const { gl, glareUniforms: u } = this;
    this.sunVisibility += ((sunVisible ? 1 : 0) - this.sunVisibility) * Math.min(deltaTime * 8, 1);
    const sunHeight = vec3.dot(dayNight.ToSun, up);
    const strength = this.sunVisibility * Math.max(smoothstep(-0.04, 0.05, sunHeight), space);
    if (strength < 0.01)
      return;
    // The sun's position on screen (camera-relative): a point far away in its direction.
    const far = vec3.scale(vec3.create(), dayNight.ToSun, 10000);
    const clip = vec4.transformMat4(vec4.create(), [far[0], far[1], far[2], 1], viewProjection);
    if (clip[3] <= 0)
      return;
    const aspect = gl.drawingBufferWidth / gl.drawingBufferHeight;
    // The glare is the colour of the sunlight reaching the camera (orange through thick air).
    const sun = dayNight.SunColor;
    const brightest = Math.max(sun[0], sun[1], sun[2], 1e-6);
    gl.useProgram(this.glare);
    gl.uniform2f(u.centre, clip[0] / clip[3], clip[1] / clip[3]);
    gl.uniform2f(u.size, 0.9 / aspect, 0.9);
    const glow = strength * Math.min(1, brightest);
    gl.uniform3f(u.color, glow * sun[0] / brightest, glow * sun[1] / brightest, glow * sun[2] / brightest);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_COLOR);
    // Only where the sky shows: anything in front of the sun (the ship, a
    // tree, a hill) hides its glare, read from the depth buffer the scene's
    // just been drawn into (no resolve or copy).
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(false);
    gl.bindVertexArray(this.quad);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.bindVertexArray(null);
    gl.depthMask(true);
    gl.depthFunc(gl.LESS);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.disable(gl.BLEND);
  }
}

/** 0 in the atmosphere, rising to 1 by 40 km above the sea: how much of the sky is space. */
export function SpaceFactor(height: number) {
  return smoothstep(4000, 40000, height);
}

function smoothstep(edge0: number, edge1: number, x: number) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}
