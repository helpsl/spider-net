import { mat4, vec3, vec4, type ReadonlyMat4, type ReadonlyVec3 } from "gl-matrix";
import CreateShaderProgram from "../utils/CreateShaderProgram";
import GetUniformLocation from "../utils/GetUniformLocation";
import { SkyGLSL } from "./DayNight";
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
uniform mat4 u_inverseViewProjection;
uniform vec3 u_eye;
uniform float u_stars;
uniform float u_skyAngle;
uniform float u_pixelAngle;   // radians per pixel, for star and sun edges
out vec4 outColor;
${SkyGLSL}

float hash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

void main() {
  vec4 far = u_inverseViewProjection * vec4(v_ndc, 1.0, 1.0);
  vec3 dir = normalize(far.xyz / far.w - u_eye);
  vec3 color = skyColor(dir);

  // Sun disc, about 2 degrees across, with a soft edge one pixel wide.
  float cosSun = dot(dir, u_toSun);
  float sunAngle = acos(clamp(cosSun, -1.0, 1.0));
  float disc = 1.0 - smoothstep(0.017, 0.017 + u_pixelAngle, sunAngle);
  vec3 sunColor = mix(vec3(1.0, 0.55, 0.25), vec3(1.0, 0.97, 0.9), smoothstep(0.0, 0.3, u_toSun.y));
  color = mix(color, sunColor * 1.2, disc * smoothstep(-0.03, 0.02, u_toSun.y));

  // Stars: one possible star per cell of a grid over directions, turning
  // with the sky. A few cells in a hundred hold one; each is a dot a few
  // pixels wide, so it survives the canvas being scaled down to fit a page.
  if (u_stars > 0.0 && dir.y > -0.05) {
    float c = cos(u_skyAngle), s = sin(u_skyAngle);
    vec3 d = vec3(c * dir.x + s * dir.y, -s * dir.x + c * dir.y, dir.z);
    float scale = 1.0 / (u_pixelAngle * 8.0);
    vec3 p = d * scale;
    vec3 cell = floor(p);
    float h = hash(cell);
    if (h > 0.955) {
      vec3 centre = cell + 0.5 + (vec3(hash(cell + 1.7), hash(cell + 3.1), hash(cell + 5.3)) - 0.5) * 0.5;
      float dist = length(p - centre);
      float brightness = (h - 0.955) / 0.045;
      float star = (1.0 - smoothstep(0.06 + 0.1 * brightness, 0.2 + 0.12 * brightness, dist)) * (0.55 + 0.75 * brightness * brightness);
      color += vec3(0.9, 0.93, 1.0) * star * u_stars * smoothstep(-0.05, 0.15, dir.y);
    }
  }
  outColor = vec4(color, 1.0);
}`;

const glareVertexShader = `#version 300 es
in vec2 a_position;
uniform vec2 u_centre;   // the sun on screen, in clip space
uniform vec2 u_size;     // the glow's half size, in clip space
out vec2 v_offset;
void main() {
  v_offset = a_position;
  gl_Position = vec4(u_centre + a_position * u_size, 0.0, 1.0);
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
      inverseViewProjection: s('u_inverseViewProjection'), eye: s('u_eye'), stars: s('u_stars'),
      skyAngle: s('u_skyAngle'), pixelAngle: s('u_pixelAngle'), toSun: s('u_toSun'), daylight: s('u_daylight'), space: s('u_space'),
    };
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
   * @param fieldOfView Vertical field of view, radians.
   */
  DrawSky(viewProjection: ReadonlyMat4, eye: ReadonlyVec3, dayNight: DayNight, fieldOfView: number) {
    const { gl, skyUniforms: u } = this;
    mat4.invert(this.inverseViewProjection, viewProjection);
    gl.useProgram(this.sky);
    gl.uniformMatrix4fv(u.inverseViewProjection, false, this.inverseViewProjection);
    gl.uniform3fv(u.eye, eye);
    gl.uniform3fv(u.toSun, dayNight.ToSun);
    gl.uniform1f(u.daylight, dayNight.Daylight);
    // Above the air the sky is black and the stars are out, day or night.
    const space = SpaceFactor(eye[1]);
    gl.uniform1f(u.space, space);
    gl.uniform1f(u.stars, Math.max(dayNight.Stars, space));
    gl.uniform1f(u.skyAngle, dayNight.SkyAngle);
    gl.uniform1f(u.pixelAngle, fieldOfView / gl.drawingBufferHeight);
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
  DrawGlare(viewProjection: ReadonlyMat4, eye: ReadonlyVec3, dayNight: DayNight, sunVisible: boolean, deltaTime: number) {
    const { gl, glareUniforms: u } = this;
    this.sunVisibility += ((sunVisible ? 1 : 0) - this.sunVisibility) * Math.min(deltaTime * 8, 1);
    const strength = this.sunVisibility * smoothstep(-0.04, 0.05, dayNight.ToSun[1]);
    if (strength < 0.01)
      return;
    // The sun's position on screen: a point far away in its direction.
    const far = vec3.scaleAndAdd(vec3.create(), eye, dayNight.ToSun, 10000);
    const clip = vec4.transformMat4(vec4.create(), [far[0], far[1], far[2], 1], viewProjection);
    if (clip[3] <= 0)
      return;
    const aspect = gl.drawingBufferWidth / gl.drawingBufferHeight;
    const warm = 1 - smoothstep(0.05, 0.4, dayNight.ToSun[1]);
    gl.useProgram(this.glare);
    gl.uniform2f(u.centre, clip[0] / clip[3], clip[1] / clip[3]);
    gl.uniform2f(u.size, 0.9 / aspect, 0.9);
    gl.uniform3f(u.color, strength, strength * (0.92 - 0.3 * warm), strength * (0.8 - 0.5 * warm));
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.bindVertexArray(this.quad);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.bindVertexArray(null);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.disable(gl.BLEND);
  }
}

/** 0 in the atmosphere, rising to 1 by 40 km up: how much of the sky is space. */
export function SpaceFactor(height: number) {
  return smoothstep(4000, 40000, height);
}

function smoothstep(edge0: number, edge1: number, x: number) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}
