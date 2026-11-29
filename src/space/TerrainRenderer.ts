import { mat4, vec3, type ReadonlyMat4, type ReadonlyVec3 } from "gl-matrix";
import CreateBuffer from "../utils/CreateBuffer";
import CreateShaderProgram from "../utils/CreateShaderProgram";
import CreateVertexArray from "../utils/CreateVertexArray";
import GetUniformLocation from "../utils/GetUniformLocation";
import { SkyGLSL } from "./DayNight";
import type DayNight from "./DayNight";
import { Centre, DistanceFromCentre, HeightAboveGround, LocalFrame, Position, Radius, UpAt } from "./Planet";
import { TerrainNoiseGLSL } from "./TerrainNoise";

/**
 * The planet's land and sea, with level of detail that doesn't pop
 * (continuous LOD with geomorphing, as in CDLOD), wrapped onto the sphere.
 *
 * - The land is drawn as nested square rings on a flat "chart": the plane
 *   touching the planet at an anchor point near the camera. Each grid point
 *   is projected straight onto the sphere (towards the centre) and raised by
 *   the terrain height there. Ring L is a grid with spacing FinestSpacing ·
 *   2^L, and each ring covers the area outside the one inside it.
 * - Every ring is locked to its own fixed grid on the chart (its centre
 *   snaps to twice its spacing), so moving it reuses the same points.
 * - Towards its outer edge each ring blends, by distance from the camera,
 *   into the next ring: odd vertices slide onto the coarser grid and the
 *   noise detail fades to the coarser ring's. By the edge the two rings are
 *   identical, so the hand-over is seamless.
 * - The anchor only moves when the camera is far from it (MaxAnchorAngle),
 *   so the grid stays put while flying; when it does move, the land is
 *   re-sampled once.
 * - Precision: positions are worked out relative to the anchor with small
 *   numbers (the sphere's drop from the chart is computed without
 *   subtracting large ones), then made relative to the camera with a
 *   double-precision offset from the CPU; noise is sampled at exact
 *   positions (see TerrainNoise). Depth is logarithmic, so near and far
 *   (metres to thousands of kilometres) both keep precision.
 * - From high up, rings are added (coarser) and the finest skipped; from
 *   far out in space a coarse globe fills in what the chart can't reach.
 */

/** Cells across each ring's grid (a multiple of 4). */
const RingCells = 64;
/** Grid spacing of the innermost ring, in metres. */
const FinestSpacing = 2;
/** Rings near the ground; more (coarser) are added higher up, up to MaxRings. */
const Rings = 7;
const MaxRings = 18;
/** Fraction of each ring, at its outside, over which it blends into the next. */
const BlendFraction = 0.3;
/** How far (as an angle at the planet's centre) the camera may get from the anchor before it moves. */
const MaxAnchorAngle = 0.02;
/** Above this height the coarse globe is drawn too, for the parts of the planet the rings don't reach. */
const GlobeHeight = 1_500_000;

/** Half the width of ring L, in metres (on the chart). */
const RingHalfSize = (ring: number) => (RingCells / 2) * FinestSpacing * 2 ** ring;

/** The rings to draw for a camera `height` metres above the ground: [first, last]. */
function RingsFor(height: number): [number, number] {
  const last = Math.min(MaxRings - 1, Rings - 1 + Math.max(0, Math.ceil(Math.log2(Math.max(1, height / 400)))));
  const first = Math.max(0, Math.min(last - 3, Math.floor(Math.log2(Math.max(1, height / 64))) - 1));
  return [first, last];
}

/** Distance at which the land has faded into the haze, from `height` metres up. */
export function ViewDistance(height = 0) {
  // From high up, as far as the horizon (and a little beyond).
  const horizon = Math.sqrt(Math.max(0, height) * (2 * Radius + height));
  return Math.max(RingHalfSize(RingsFor(height)[1]) * 0.88, horizon * 1.1);
}

/** Log depth: shared by every shader that draws into the scene's depth buffer. */
export const LogDepthGLSL = `
uniform float u_logDepthFar;   // farthest distance drawn; 0 for ordinary depth
// Rewrites a clip-space position's depth as log2 of its distance, so precision
// is spread evenly from a metre to thousands of kilometres.
vec4 logDepth(vec4 clip) {
  if (u_logDepthFar > 0.0)
    clip.z = (2.0 * log2(max(1e-6, 1.0 + clip.w)) / log2(1.0 + u_logDepthFar) - 1.0) * clip.w;
  return clip;
}`;

const vertexShader = `#version 300 es
precision highp float;
precision highp int;

// Grid index of this vertex within a ring, 0..RingCells on each axis.
layout (location = 0) in vec2 a_index;

uniform mat4 u_viewProjection;   // camera-relative
uniform vec2 u_camera;           // the camera's position on the chart
uniform vec2 u_ringOrigin;       // chart position of grid index (0, 0)
uniform float u_ringSpacing;
uniform float u_blendStart;      // chart distance from the camera where blending into the next ring begins
uniform float u_blendEnd;        // ... and where it's complete
uniform mat3 u_chart;            // columns: the chart's two axes, and up at the anchor
uniform vec3 u_anchorFromCamera; // the anchor's surface point, relative to the camera
uniform vec3 u_anchorBase;       // the anchor's surface point from the planet's centre: whole metres...
uniform vec3 u_anchorFraction;   // ... and the rest
uniform float u_radius;

out vec3 v_fromCamera;
out vec3 v_normal;
out vec3 v_up;
out vec2 v_chart;
out float v_land;

${TerrainNoiseGLSL}
${LogDepthGLSL}

// The sphere's surface point under chart point w, relative to the anchor's
// surface point (in the chart's axes), and the up direction there. Worked
// out with small numbers only: q - 1 is computed without subtracting.
void surfaceFromChart(vec2 w, out vec3 offset, out vec3 up) {
  float r2 = dot(w, w) / (u_radius * u_radius);
  float root = sqrt(1.0 + r2);
  float q = 1.0 / root;
  float qMinusOne = -r2 / (root * (1.0 + root));
  offset = u_chart * vec3(w * q, u_radius * qMinusOne);
  up = u_chart * vec3(w / u_radius * q, q);
}

// Land height and the surface point (relative to the anchor) at chart point w.
float landAt(vec2 w, float detail, out vec3 offset, out vec3 up) {
  surfaceFromChart(w, offset, up);
  return terrainHeight(u_anchorBase, u_anchorFraction + offset, detail);
}

void main() {
  vec2 w = u_ringOrigin + a_index * u_ringSpacing;

  // How far this vertex has blended into the next, coarser ring (0..1), by
  // its square distance from the camera on the chart: continuous as it moves.
  vec2 fromCamera = abs(w - u_camera);
  float blend = clamp((max(fromCamera.x, fromCamera.y) - u_blendStart) / (u_blendEnd - u_blendStart), 0.0, 1.0);

  // Odd vertices slide onto their even neighbour, which is a vertex of the
  // coarser ring; at blend 1 this ring's surface is the coarser ring's.
  w -= fract(a_index * 0.5) * 2.0 * u_ringSpacing * blend;
  // Detail fades towards the coarser ring's level too.
  float detail = u_ringSpacing * (1.0 + blend);

  vec3 offset, up, offsetX, upX, offsetZ, upZ;
  float land = landAt(w, detail, offset, up);
  float landX = landAt(w + vec2(detail, 0.0), detail, offsetX, upX);
  float landZ = landAt(w + vec2(0.0, detail), detail, offsetZ, upZ);

  bool water = land < SeaLevel;
  float height = max(land, SeaLevel);
  vec3 position = offset + up * height;
  // The normal from the neighbours (forward differences).
  vec3 alongX = (offsetX + upX * landX) - (offset + up * land);
  vec3 alongZ = (offsetZ + upZ * landZ) - (offset + up * land);
  vec3 normal = normalize(cross(alongZ, alongX));
  if (dot(normal, up) < 0.0)
    normal = -normal;

  v_land = land;
  v_up = up;
  v_normal = water ? up : normal;
  v_chart = w;
  v_fromCamera = u_anchorFromCamera + position;
  gl_Position = logDepth(u_viewProjection * vec4(v_fromCamera, 1.0));
}`;

const fragmentShader = `#version 300 es
precision highp float;

in vec3 v_fromCamera;
in vec3 v_normal;
in vec3 v_up;
in vec2 v_chart;
in float v_land;

uniform vec3 u_cameraUp;
uniform float u_viewDistance;
// The square the next ring in draws (none for the innermost: half size 0),
// and how far inside its edge to start leaving pixels to it.
uniform vec2 u_holeCentre;
uniform float u_holeHalfSize;
uniform float u_holeMargin;

out vec4 outColor;
${SkyGLSL}

${LandColourGLSL()}

void main() {
  // Leave the middle to the finer ring inside this one. Stop a little inside
  // its edge: right at the edge, rounding could otherwise discard pixels on
  // both sides and leave cracks. In the overlap both rings draw the same
  // fully blended surface, so it doesn't show.
  vec2 fromHole = abs(v_chart - u_holeCentre);
  if (max(fromHole.x, fromHole.y) < u_holeHalfSize - u_holeMargin)
    discard;

  vec3 n = normalize(v_normal);
  vec3 up = normalize(v_up);
  vec3 toEye = normalize(-v_fromCamera);
  vec3 lit = litSurface(v_land, n, up, toEye);

  // Haze into the sky behind, complete before the outermost edge; its
  // colour is the sky's near the horizon that way (orange towards a low sun).
  float distance = length(v_fromCamera);
  float fog = clamp(1.0 - exp(-distance * 3.0 / u_viewDistance), 0.0, 1.0);
  fog = max(fog, smoothstep(u_viewDistance * 0.7, u_viewDistance * 0.95, distance));
  // Seen from space, the air above the land is thinner: less haze.
  fog *= 1.0 - 0.8 * u_space;
  vec3 away = -toEye;
  float awayUp = dot(away, u_cameraUp);
  vec3 haze = skyColor(normalize(away - u_cameraUp * (awayUp - max(awayUp, 0.0) * 0.3)), u_cameraUp);
  outColor = vec4(mix(lit, haze, fog), 1.0);
}`;

/** Colours and lighting of the land and sea, shared by the rings and the globe. */
function LandColourGLSL() {
  return `
vec3 litSurface(float h, vec3 n, vec3 up, vec3 toEye) {
  float slope = 1.0 - dot(n, up);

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

  // Lit by the sun where it's up here; by a faint moon (opposite) where it's night.
  float sunHeight = dot(up, u_toSun);
  float sunLight = smoothstep(-0.05, 0.1, sunHeight);
  float warm = 1.0 - smoothstep(0.05, 0.45, sunHeight);
  vec3 sunColor = vec3(1.0, 0.95 - 0.35 * warm, 0.85 - 0.6 * warm) * sunLight;
  vec3 toMoon = normalize(-u_toSun + up * max(0.0, 0.4 + sunHeight));
  vec3 moonColor = vec3(0.4, 0.48, 0.68) * (1.0 - sunLight);
  float daylight = daylightAt(up);
  vec3 ambient = vec3(0.15 + 0.17 * daylight, 0.18 + 0.2 * daylight, 0.29 + 0.21 * daylight);

  vec3 light = ambient + 0.78 * (sunColor * max(dot(n, u_toSun), 0.0) + moonColor * max(dot(n, toMoon), 0.0));
  vec3 litLand = land * light;
  float glint = pow(max(dot(reflect(-u_toSun, up), toEye), 0.0), 60.0) * sunLight;
  vec3 litWater = water * (ambient + 0.78 * (sunColor * max(sunHeight, 0.0) + moonColor * max(dot(up, toMoon), 0.0))) + 0.9 * sunColor * glint;

  // A soft shoreline over a fraction of a metre, so the coast doesn't
  // flicker between water and land colours as it shifts by part of a pixel.
  return mix(litWater, litLand, smoothstep(-0.4, 0.4, h));
}`;
}

// The globe: a coarse sphere for the view from far out, coloured from the
// terrain noise per vertex (cheap: under twenty thousand vertices).
const globeVertexShader = `#version 300 es
precision highp float;
precision highp int;
layout (location = 0) in vec3 a_direction;   // unit vector from the centre
uniform mat4 u_viewProjection;
uniform vec3 u_centreFromCamera;
uniform float u_radius;
out vec3 v_fromCamera;
out vec3 v_up;
out float v_land;
${TerrainNoiseGLSL}
${LogDepthGLSL}
void main() {
  vec3 surface = a_direction * u_radius;
  vec3 base = floor(surface + 0.5);
  float land = terrainHeight(base, surface - base, 60000.0);
  v_land = land;
  v_up = a_direction;
  // A little below sea level, so the rings (on top) always win where both are drawn.
  v_fromCamera = u_centreFromCamera + a_direction * (u_radius + max(land, 0.0) * 30.0 - 4000.0);
  gl_Position = logDepth(u_viewProjection * vec4(v_fromCamera, 1.0));
}`;

const globeFragmentShader = `#version 300 es
precision highp float;
in vec3 v_fromCamera;
in vec3 v_up;
in float v_land;
out vec4 outColor;
${SkyGLSL}
${LandColourGLSL()}
void main() {
  vec3 up = normalize(v_up);
  vec3 toEye = normalize(-v_fromCamera);
  vec3 lit = litSurface(v_land, up, up, toEye);
  // The atmosphere's glow towards the edge of the disc.
  float edge = 1.0 - max(dot(up, toEye), 0.0);
  vec3 air = vec3(0.35, 0.55, 0.95) * daylightAt(up);
  outColor = vec4(mix(lit, air, pow(edge, 3.0) * 0.6), 1.0);
}`;

/**
 * The planet's surface around the camera, drawn as rings on a chart (see
 * the notes at the top of this file), plus a coarse globe from far out.
 * Heights and colours are computed on the GPU from TerrainNoise.
 */
export default class TerrainRenderer {
  private readonly gl;
  private readonly program;
  private readonly vao;
  private readonly indexCount;
  private readonly uniforms;
  private readonly globeProgram;
  private readonly globeVao;
  private readonly globeIndexCount;
  private readonly globeUniforms;

  // The chart: anchor (unit vector from the centre, doubles) and its axes.
  private readonly anchor = Position(0, 1, 0);
  private readonly axisX = Position(1, 0, 0);
  private readonly axisZ = Position(0, 0, 1);
  private anchored = false;

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.program = CreateShaderProgram(gl, vertexShader, fragmentShader);
    const uniformLocation = (name: string) => GetUniformLocation(gl, this.program, name);
    this.uniforms = Object.fromEntries([
      'u_viewProjection', 'u_camera', 'u_ringOrigin', 'u_ringSpacing', 'u_blendStart', 'u_blendEnd', 'u_chart',
      'u_anchorFromCamera', 'u_anchorBase', 'u_anchorFraction', 'u_radius', 'u_cameraUp', 'u_viewDistance',
      'u_holeCentre', 'u_holeHalfSize', 'u_holeMargin', 'u_toSun', 'u_space', 'u_logDepthFar',
    ].map((name) => [name, uniformLocation(name)]));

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
        // Counter-clockwise seen from above (the chart's axes are east and south).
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

    // The globe: a latitude-longitude sphere of unit directions.
    this.globeProgram = CreateShaderProgram(gl, globeVertexShader, globeFragmentShader);
    const g = (name: string) => GetUniformLocation(gl, this.globeProgram, name);
    this.globeUniforms = Object.fromEntries(['u_viewProjection', 'u_centreFromCamera', 'u_radius', 'u_toSun', 'u_logDepthFar']
      .map((name) => [name, g(name)]));
    const rows = 96, columns = 192;
    const directions = new Float32Array((rows + 1) * (columns + 1) * 3);
    for (let r = 0; r <= rows; r++)
      for (let c = 0; c <= columns; c++) {
        const lat = Math.PI * (r / rows - 0.5), lon = 2 * Math.PI * c / columns;
        directions.set([Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon)], (r * (columns + 1) + c) * 3);
      }
    const globeTriangles = new Uint16Array(rows * columns * 6);
    k = 0;
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < columns; c++) {
        const a = r * (columns + 1) + c, b = a + 1, d = a + columns + 1, e = d + 1;
        // Counter-clockwise seen from outside.
        globeTriangles.set([a, d, b, b, d, e], k);
        k += 6;
      }
    this.globeIndexCount = globeTriangles.length;
    this.globeVao = CreateVertexArray(gl);
    gl.bindVertexArray(this.globeVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, CreateBuffer(gl));
    gl.bufferData(gl.ARRAY_BUFFER, directions, gl.STATIC_DRAW);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.enableVertexAttribArray(0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, CreateBuffer(gl));
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, globeTriangles, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
  }

  /** Moves the chart's anchor to the point below `eye` if it's strayed too far (or not set yet). */
  private updateAnchor(eye: ReadonlyVec3) {
    const below = UpAt(eye);
    if (this.anchored && vec3.dot(below, this.anchor) > Math.cos(MaxAnchorAngle))
      return;
    this.anchored = true;
    vec3.copy(this.anchor, below);
    // Axes: east and south at the anchor, so the grid's winding matches the old flat world.
    const { east, north } = LocalFrame(vec3.scaleAndAdd(Position(), Centre, below, Radius));
    vec3.copy(this.axisX, east);
    vec3.negate(this.axisZ, north);
  }

  /**
   * Draws the planet's surface for a camera at `eye` (world position, doubles).
   * @param viewProjection Camera-relative: the camera at the origin.
   * @param logDepthFar Farthest distance drawn, for logarithmic depth.
   */
  Draw(viewProjection: ReadonlyMat4, eye: ReadonlyVec3, dayNight: DayNight, space: number, logDepthFar: number) {
    const { gl, uniforms: u } = this;
    this.updateAnchor(eye);
    const height = Math.max(0, HeightAboveGround(eye));
    const [firstRing, lastRing] = RingsFor(height);
    const viewDistance = ViewDistance(height);
    const cameraUp = UpAt(eye);

    // The camera on the chart: where the line from the centre through it meets the plane.
    const a = this.anchor;
    const along = vec3.dot(cameraUp, a);
    const camera = [Radius * vec3.dot(cameraUp, this.axisX) / along, Radius * vec3.dot(cameraUp, this.axisZ) / along];

    // The anchor's surface point: from the centre (split into whole metres
    // and the rest, for exact noise) and from the camera (doubles, then small).
    const anchorFromCentre = [a[0] * Radius, a[1] * Radius, a[2] * Radius];
    const base = anchorFromCentre.map(Math.round);

    // Draw the globe first when far out; the rings go over it.
    if (height > GlobeHeight)
      this.drawGlobe(viewProjection, eye, dayNight, logDepthFar);

    gl.useProgram(this.program);
    gl.uniformMatrix4fv(u.u_viewProjection, false, viewProjection);
    gl.uniform2f(u.u_camera, camera[0], camera[1]);
    gl.uniformMatrix3fv(u.u_chart, false, [...this.axisX, ...this.axisZ, ...a]);
    gl.uniform3f(u.u_anchorFromCamera, Centre[0] + anchorFromCentre[0] - eye[0], Centre[1] + anchorFromCentre[1] - eye[1], Centre[2] + anchorFromCentre[2] - eye[2]);
    gl.uniform3f(u.u_anchorBase, base[0], base[1], base[2]);
    gl.uniform3f(u.u_anchorFraction, anchorFromCentre[0] - base[0], anchorFromCentre[1] - base[1], anchorFromCentre[2] - base[2]);
    gl.uniform1f(u.u_radius, Radius);
    gl.uniform3fv(u.u_cameraUp, cameraUp);
    gl.uniform3fv(u.u_toSun, dayNight.ToSun);
    gl.uniform1f(u.u_space, space);
    gl.uniform1f(u.u_viewDistance, viewDistance);
    gl.uniform1f(u.u_logDepthFar, logDepthFar);
    gl.bindVertexArray(this.vao);

    // Centre, half size and spacing of the ring just drawn (the hole in the next).
    let hole: [number, number, number, number] = [0, 0, 0, 0];
    for (let ring = firstRing; ring <= lastRing; ring++) {
      const spacing = FinestSpacing * 2 ** ring;
      const halfSize = RingHalfSize(ring);
      // Snap to twice the spacing, so even indices sit on the coarser
      // ring's grid and the ring always samples the same chart points.
      const snap = spacing * 2;
      const cx = Math.round(camera[0] / snap) * snap;
      const cz = Math.round(camera[1] / snap) * snap;
      const blendEnd = halfSize - spacing * 1.5;
      const blendStart = ring < lastRing ? blendEnd - halfSize * BlendFraction : 1e12;
      gl.uniform2f(u.u_ringOrigin, cx - halfSize, cz - halfSize);
      gl.uniform1f(u.u_ringSpacing, spacing);
      gl.uniform1f(u.u_blendStart, blendStart);
      gl.uniform1f(u.u_blendEnd, ring < lastRing ? blendEnd : 2e12);
      gl.uniform2f(u.u_holeCentre, hole[0], hole[1]);
      gl.uniform1f(u.u_holeHalfSize, hole[2]);
      gl.uniform1f(u.u_holeMargin, hole[3] * 0.25);
      gl.drawElements(gl.TRIANGLES, this.indexCount, gl.UNSIGNED_SHORT, 0);
      hole = [cx, cz, halfSize, spacing];
    }
    gl.bindVertexArray(null);
  }

  private drawGlobe(viewProjection: ReadonlyMat4, eye: ReadonlyVec3, dayNight: DayNight, logDepthFar: number) {
    const { gl, globeUniforms: u } = this;
    gl.useProgram(this.globeProgram);
    gl.uniformMatrix4fv(u.u_viewProjection, false, viewProjection);
    gl.uniform3f(u.u_centreFromCamera, Centre[0] - eye[0], Centre[1] - eye[1], Centre[2] - eye[2]);
    gl.uniform1f(u.u_radius, Radius);
    gl.uniform3fv(u.u_toSun, dayNight.ToSun);
    gl.uniform1f(u.u_logDepthFar, logDepthFar);
    gl.bindVertexArray(this.globeVao);
    gl.drawElements(gl.TRIANGLES, this.globeIndexCount, gl.UNSIGNED_SHORT, 0);
    gl.bindVertexArray(null);
  }
}

/** Vertical field of view, radians. */
export const FieldOfView = Math.PI / 3.2;

/** The farthest anything is drawn from `eye`: past the planet's far side. */
export function FarDistance(eye: ReadonlyVec3) {
  return DistanceFromCentre(eye) + Radius * 1.1;
}

/**
 * A camera-relative perspective projection. Depth is logarithmic in the
 * shaders (LogDepthGLSL), so the near and far planes only bound what's
 * drawn: near is small enough for the ship 20 m away, far reaches past
 * the planet.
 */
export function TerrainProjection(out: mat4, aspect: number, eye: ReadonlyVec3) {
  return mat4.perspective(out, FieldOfView, aspect, 0.5, FarDistance(eye));
}

