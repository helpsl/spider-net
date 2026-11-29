import { mat4, type ReadonlyMat4, type ReadonlyVec3 } from "gl-matrix";
import CreateBuffer from "../utils/CreateBuffer";
import CreateShaderProgram from "../utils/CreateShaderProgram";
import CreateVertexArray from "../utils/CreateVertexArray";
import GetUniformLocation from "../utils/GetUniformLocation";
import { SkyGLSL } from "./DayNight";
import type DayNight from "./DayNight";
import { TerrainNoiseGLSL } from "./TerrainNoise";

/**
 * Terrain level of detail without popping (continuous LOD with geomorphing,
 * as in CDLOD):
 *
 * - The landscape is drawn as nested square rings. Ring L is a regular grid
 *   with spacing FinestSpacing · 2^L, and each ring covers the area outside
 *   the one inside it.
 * - Every ring is locked to its own fixed world grid (its centre snaps to
 *   twice its spacing), so moving it never changes which landscape points
 *   are sampled: it just reuses the same points.
 * - Towards its outer edge each ring blends, by the exact camera distance,
 *   into the next ring: odd vertices slide onto the coarser grid and the
 *   noise detail fades to the coarser ring's. By the edge the two rings are
 *   identical, so the hand-over is seamless, and nothing changes in jumps.
 */

/** Cells across each ring's grid (a multiple of 4). */
const RingCells = 64;
/** Grid spacing of the innermost ring, in metres. */
const FinestSpacing = 2;
/**
 * Rings near the ground; the outermost reaches RingHalfSize(Rings - 1) from
 * the camera. Higher up, more (coarser) rings are added so the land reaches
 * further, up to MaxRings, and the finest are skipped (see RingsFor).
 */
const Rings = 7;
const MaxRings = 14;
/** Fraction of each ring, at its outside, over which it blends into the next. */
const BlendFraction = 0.3;

/** Half the width of ring L, in metres. */
const RingHalfSize = (ring: number) => (RingCells / 2) * FinestSpacing * 2 ** ring;
/** The rings to draw for a camera `height` metres above the ground: [first, last]. */
function RingsFor(height: number): [number, number] {
  const last = Math.min(MaxRings - 1, Rings - 1 + Math.max(0, Math.ceil(Math.log2(Math.max(1, height / 400)))));
  const first = Math.max(0, Math.min(last - 3, Math.floor(Math.log2(Math.max(1, height / 64))) - 1));
  return [first, last];
}

/** Distance at which the terrain has fully faded into the fog, from `height` metres up. */
export function ViewDistance(height = 0) {
  return RingHalfSize(RingsFor(height)[1]) * 0.88;
}

const vertexShader = `#version 300 es
precision highp float;
precision highp int;

// Grid index of this vertex within a ring, 0..RingCells on each axis.
layout (location = 0) in vec2 a_index;

uniform mat4 u_viewProjection;
uniform vec2 u_camera;
uniform vec2 u_ringOrigin;   // world position of grid index (0, 0)
uniform float u_ringSpacing;
uniform float u_blendStart;  // camera distance where blending into the next ring begins
uniform float u_blendEnd;    // ... and where it's complete

out vec3 v_world;
out vec3 v_normal;
out float v_land;

${TerrainNoiseGLSL}

void main() {
  vec2 p = u_ringOrigin + a_index * u_ringSpacing;

  // How far this vertex has blended into the next, coarser ring (0..1), by
  // its square distance from the camera: continuous as the camera moves.
  vec2 fromCamera = abs(p - u_camera);
  float blend = clamp((max(fromCamera.x, fromCamera.y) - u_blendStart) / (u_blendEnd - u_blendStart), 0.0, 1.0);

  // Odd vertices slide onto their even neighbour, which is a vertex of the
  // coarser ring; at blend 1 this ring's surface is the coarser ring's.
  p -= fract(a_index * 0.5) * 2.0 * u_ringSpacing * blend;
  // Detail fades towards the coarser ring's level too.
  float detail = u_ringSpacing * (1.0 + blend);

  float land = terrainHeight(p, detail);
  float hx = terrainHeight(p + vec2(detail, 0.0), detail) - terrainHeight(p - vec2(detail, 0.0), detail);
  float hz = terrainHeight(p + vec2(0.0, detail), detail) - terrainHeight(p - vec2(0.0, detail), detail);
  vec3 normal = normalize(vec3(-hx, 2.0 * detail, -hz));

  bool water = land < SeaLevel;
  v_land = land;
  v_normal = water ? vec3(0.0, 1.0, 0.0) : normal;
  v_world = vec3(p.x, water ? SeaLevel : land, p.y);
  gl_Position = u_viewProjection * vec4(v_world, 1.0);
}`;

const fragmentShader = `#version 300 es
precision highp float;

in vec3 v_world;
in vec3 v_normal;
in float v_land;

uniform vec3 u_eye;
uniform vec3 u_lightDirection;   // the sun's light, or the moon's at night
uniform vec3 u_lightColor;
uniform vec3 u_ambient;
uniform float u_viewDistance;
// The square the next ring in draws (none for the innermost: half size 0),
// and how far inside its edge to start leaving pixels to it.
uniform vec2 u_holeCentre;
uniform float u_holeHalfSize;
uniform float u_holeMargin;

out vec4 outColor;
${SkyGLSL}

void main() {
  // Leave the middle to the finer ring inside this one. Stop a little inside
  // its edge: right at the edge, rounding could otherwise discard pixels on
  // both sides and leave cracks. In the overlap both rings draw the same
  // fully blended surface, so it doesn't show.
  vec2 fromHole = abs(v_world.xz - u_holeCentre);
  if (max(fromHole.x, fromHole.y) < u_holeHalfSize - u_holeMargin)
    discard;

  vec3 n = normalize(v_normal);
  float slope = 1.0 - n.y;
  float h = v_land;

  // Water: deeper is darker.
  vec3 water = mix(vec3(0.10, 0.36, 0.48), vec3(0.03, 0.12, 0.25), clamp(-h / 40.0, 0.0, 1.0));

  vec3 sand = vec3(0.76, 0.70, 0.50);
  vec3 grass = vec3(0.27, 0.45, 0.20);
  vec3 forest = vec3(0.16, 0.30, 0.14);
  vec3 rock = vec3(0.42, 0.38, 0.35);
  vec3 snow = vec3(0.94, 0.95, 0.98);
  vec3 land = mix(sand, grass, smoothstep(0.6, 2.5, h));
  land = mix(land, forest, smoothstep(40.0, 90.0, h) * 0.8);
  land = mix(land, rock, smoothstep(0.25, 0.45, slope));
  land = mix(land, snow, smoothstep(190.0, 240.0, h) * (1.0 - smoothstep(0.35, 0.6, slope)));

  float diffuse = max(dot(n, -u_lightDirection), 0.0);
  vec3 litLand = land * (u_ambient + 0.78 * u_lightColor * diffuse);
  vec3 toEye = normalize(u_eye - v_world);
  float glint = pow(max(dot(reflect(u_lightDirection, vec3(0.0, 1.0, 0.0)), toEye), 0.0), 60.0);
  vec3 litWater = water * (u_ambient + 0.78 * u_lightColor * max(-u_lightDirection.y, 0.0)) + 0.9 * u_lightColor * glint;

  // A soft shoreline over a fraction of a metre, so the coast doesn't
  // flicker between water and land colours as it shifts by part of a pixel.
  vec3 lit = mix(litWater, litLand, smoothstep(-0.4, 0.4, h));

  // Haze into the sky behind, complete before the outermost edge; its
  // colour is the sky's near the horizon that way (orange towards a low sun).
  float distance = length(u_eye - v_world);
  float fog = clamp(1.0 - exp(-distance * 3.0 / u_viewDistance), 0.0, 1.0);
  fog = max(fog, smoothstep(u_viewDistance * 0.7, u_viewDistance * 0.95, distance));
  vec3 away = -toEye;
  vec3 haze = skyColor(normalize(vec3(away.x, max(away.y, 0.0) * 0.3, away.z)));
  outColor = vec4(mix(lit, haze, fog), 1.0);
}`;

/**
 * Endless procedural terrain around the camera, drawn as nested rings that
 * blend into each other (see the notes at the top of this file). Heights and
 * colours are computed on the GPU from TerrainNoise.
 */
export default class TerrainRenderer {

  private readonly gl;
  private readonly program;
  private readonly vao;
  private readonly indexCount;
  private readonly uniforms;

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.program = CreateShaderProgram(gl, vertexShader, fragmentShader);
    const uniformLocation = (name: string) => GetUniformLocation(gl, this.program, name);
    this.uniforms = {
      viewProjection: uniformLocation('u_viewProjection'),
      camera: uniformLocation('u_camera'),
      ringOrigin: uniformLocation('u_ringOrigin'),
      ringSpacing: uniformLocation('u_ringSpacing'),
      blendStart: uniformLocation('u_blendStart'),
      blendEnd: uniformLocation('u_blendEnd'),
      eye: uniformLocation('u_eye'),
      lightDirection: uniformLocation('u_lightDirection'),
      lightColor: uniformLocation('u_lightColor'),
      ambient: uniformLocation('u_ambient'),
      toSun: uniformLocation('u_toSun'),
      daylight: uniformLocation('u_daylight'),
      space: uniformLocation('u_space'),
      viewDistance: uniformLocation('u_viewDistance'),
      holeCentre: uniformLocation('u_holeCentre'),
      holeHalfSize: uniformLocation('u_holeHalfSize'),
      holeMargin: uniformLocation('u_holeMargin'),
    };

    // One grid shared by every ring: integer indices, positioned per ring.
    const side = RingCells + 1;
    const indices2d = new Float32Array(side * side * 2);
    for (let j = 0; j < side; j++)
      for (let i = 0; i < side; i++)
        indices2d.set([i, j], (j * side + i) * 2);

    const triangles = new Uint16Array(RingCells * RingCells * 6);
    let k = 0;
    for (let j = 0; j < RingCells; j++)
      for (let i = 0; i < RingCells; i++) {
        const a = j * side + i, b = a + 1, c = a + side, d = c + 1;
        // Counter-clockwise seen from above.
        triangles.set([a, c, b, b, c, d], k);
        k += 6;
      }
    this.indexCount = triangles.length;

    this.vao = CreateVertexArray(gl);
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, CreateBuffer(gl));
    gl.bufferData(gl.ARRAY_BUFFER, indices2d, gl.STATIC_DRAW);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.enableVertexAttribArray(0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, CreateBuffer(gl));
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, triangles, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
  }

  /**
   * Draws the terrain, with detail centred on `centre` (usually the camera),
   * lit for the time of day. `height` is the camera's height above the
   * ground: higher up, the land reaches further and less of the fine detail
   * is drawn.
   */
  Draw(viewProjection: ReadonlyMat4, eye: ReadonlyVec3, centre: ReadonlyVec3, dayNight: DayNight, height: number) {
    const [firstRing, lastRing] = RingsFor(height);
    const viewDistance = ViewDistance(height);
    const { gl, uniforms: u } = this;
    gl.useProgram(this.program);
    gl.uniformMatrix4fv(u.viewProjection, false, viewProjection);
    gl.uniform2f(u.camera, centre[0], centre[2]);
    gl.uniform3fv(u.eye, eye);
    gl.uniform3fv(u.lightDirection, dayNight.LightDirection);
    gl.uniform3fv(u.lightColor, dayNight.LightColor);
    gl.uniform3fv(u.ambient, dayNight.Ambient);
    gl.uniform3fv(u.toSun, dayNight.ToSun);
    gl.uniform1f(u.daylight, dayNight.Daylight);
    gl.uniform1f(u.viewDistance, viewDistance);
    gl.uniform1f(u.space, 0);
    gl.bindVertexArray(this.vao);

    // Centre, half size and spacing of the ring just drawn (the hole in the next).
    let hole: [number, number, number, number] = [0, 0, 0, 0];
    for (let ring = firstRing; ring <= lastRing; ring++) {
      const spacing = FinestSpacing * 2 ** ring;
      const halfSize = RingHalfSize(ring);
      // Snap to twice the spacing, so even indices sit on the coarser
      // ring's grid and the ring always samples the same world points.
      const snap = spacing * 2;
      const cx = Math.round(centre[0] / snap) * snap;
      const cz = Math.round(centre[2] / snap) * snap;

      // Blend into the next ring before this ring's edge, wherever the
      // snapping has put it (the edge is at least halfSize - spacing away).
      const blendEnd = halfSize - spacing * 1.5;
      const blendStart = ring < lastRing ? blendEnd - halfSize * BlendFraction : 1e9;
      gl.uniform2f(u.ringOrigin, cx - halfSize, cz - halfSize);
      gl.uniform1f(u.ringSpacing, spacing);
      gl.uniform1f(u.blendStart, blendStart);
      gl.uniform1f(u.blendEnd, ring < lastRing ? blendEnd : 2e9);
      gl.uniform2f(u.holeCentre, hole[0], hole[1]);
      gl.uniform1f(u.holeHalfSize, hole[2]);
      // Inside the inner ring's fully blended band (it blends 1.5 of its
      // steps from its edge, and its edge is at most 1 step closer).
      gl.uniform1f(u.holeMargin, hole[3] * 0.25);
      gl.drawElements(gl.TRIANGLES, this.indexCount, gl.UNSIGNED_SHORT, 0);

      hole = [cx, cz, halfSize, spacing];
    }
    gl.bindVertexArray(null);
  }
}

/** Vertical field of view, radians. */
export const FieldOfView = Math.PI / 3.2;

/**
 * A perspective projection whose far plane reaches the edge of the terrain
 * seen from `height` metres up; the near plane moves out a little with
 * height, to keep depth precision for the far-off land.
 */
export function TerrainProjection(out: mat4, aspect: number, height = 0) {
  const near = Math.min(5, Math.max(0.5, height * 0.002));
  return mat4.perspective(out, FieldOfView, aspect, near, ViewDistance(height) * 1.2);
}
