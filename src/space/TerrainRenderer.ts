import { mat4, vec3, type ReadonlyMat4, type ReadonlyVec3 } from "gl-matrix";
import CreateBuffer from "../utils/CreateBuffer";
import CreateShaderProgram from "../utils/CreateShaderProgram";
import CreateVertexArray from "../utils/CreateVertexArray";
import GetUniformLocation from "../utils/GetUniformLocation";
import { AtmosphereGLSL, Exposure, ToneMapGLSL } from "./Atmosphere";
import type DayNight from "./DayNight";
import { Centre, DistanceFromCentre, HeightAboveGround, LocalFrame, Position, Radius, UpAt } from "./Planet";
import { TerrainNoiseGLSL } from "./TerrainNoise";
import { WoodsGLSL } from "./trees/Woods";
import { CreateRockTexture, CreateSandTexture, CreateSnowTexture, RockTileMetres, SandTileMetres, SnowTileMetres, type DetailTexture } from "./TerrainTextures";
import CreateGrassTexture, { CreateMeadowTexture, CreateSoilTexture, MeadowTileMetres, SoilTileMetres, TileMetres as GrassTileMetres, type GrassTexture } from "./grass/GrassTexture";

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
function RingsFor(height: number): [number, number] {
  const reach = Math.max(HorizonDistance(height + 400) * 1.25, 4000);
  const last = Math.min(MaxRings - 1, Math.max(Rings - 1, Math.ceil(Math.log2(reach / (0.88 * RingHalfSize(0))))));
  const first = Math.max(0, Math.min(last - 3, Math.floor(Math.log2(Math.max(1, height / 64))) - 1));
  return [first, last];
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

/**
 * The grass detail repeats every this many metres (a power of two, so every
 * layer's tile fits it exactly): too far to notice, small enough for floats.
 */
const GrassPeriod = 256;
/** The grassy ground's overall colour (a tint on its texture), matched to renders of the field drawn all in 3D. */
const GrassTint = [0.94, 0.94, 0.88];

/**
 * Grass seen from above, in the terrain's own shading: the blades of
 * GrassTexture, sampled twice at different angles and blended by a slow
 * noise so the 1 m tile doesn't show as a repeat, with a coarser sample
 * for clumps; then patches of lighter and drier grass (value noise at 8 to
 * 32 m). The texture's mipmaps fade it to its average colour with distance,
 * so it never shimmers. Close up, the 3D tussocks (GrassRenderer) grow on top.
 */
const GrassDetailGLSL = `
const float GrassPeriod = ${GrassPeriod.toFixed(1)};
const float GrassTile = ${GrassTileMetres.toFixed(1)};
const float MeadowTile = ${MeadowTileMetres.toFixed(1)};
uniform sampler2D u_grassTexture;   // blades, close up
uniform vec3 u_grassMean;           // its average colour: dividing by it gives a tint about 1
uniform sampler2D u_meadowTexture;  // the field of tussocks, further off
uniform sampler2D u_soilTexture;    // the ground between the 3D tussocks, close to the player
const float SoilTile = ${SoilTileMetres.toFixed(1)};
uniform vec3 u_meadowMean;
// The meadow's colour overall, against the field drawn all in 3D (matched to renders of it).
const vec3 GrassTint = vec3(${GrassTint.map((c) => c.toFixed(3)).join(', ')});

float grassHash(ivec3 c, int seed) {
  uvec3 u = uvec3(c);
  uint h = u.x * 73856093u ^ u.y * 19349663u ^ u.z * 83492791u ^ uint(seed) * 2654435761u;
  h ^= h >> 13; h *= 0x5bd1e995u; h ^= h >> 15;
  return float(h & 0xffffu) / 65535.0;
}

// Value noise with cells 'size' metres across, repeating every GrassPeriod.
float grassNoise(vec3 p, float size, int seed) {
  vec3 q = p / size;
  vec3 i = floor(q);
  vec3 f = q - i;
  f = f * f * (3.0 - 2.0 * f);
  int cells = int(GrassPeriod / size);
  ivec3 c = ivec3(i);
  #define CORNER(x, y, z) grassHash((c + ivec3(x, y, z)) & (cells - 1), seed)
  return mix(
    mix(mix(CORNER(0, 0, 0), CORNER(1, 0, 0), f.x), mix(CORNER(0, 1, 0), CORNER(1, 1, 0), f.x), f.y),
    mix(mix(CORNER(0, 0, 1), CORNER(1, 0, 1), f.x), mix(CORNER(0, 1, 1), CORNER(1, 1, 1), f.x), f.y), f.z);
  #undef CORNER
}

// The textures are 2D, on whichever axis plane the ground faces most (the
// planet is big: the plane changes thousands of kilometres apart): the
// point p, and how it changes across a pixel, on that plane.
void groundPlane(vec3 p, vec3 dpdx, vec3 dpdy, vec3 up, out vec2 q, out vec2 dx, out vec2 dy) {
  vec3 a = abs(up);
  bool alongY = a.y >= a.x && a.y >= a.z, alongX = !alongY && a.x >= a.z;
  q = alongY ? p.xz : alongX ? p.yz : p.xy;
  dx = alongY ? dpdx.xz : alongX ? dpdx.yz : dpdx.xy;
  dy = alongY ? dpdy.xz : alongX ? dpdy.yz : dpdy.xy;
}

// A tile is never drawn smaller than this many pixels across: further off,
// its size doubles (blending smoothly from one size to the next by the mip
// level), so the repeats never get small enough to line up into a grid.
const float MinTilePixels = 96.0;

// Value noise on a 2D grid repeating every 'period' cells (a power of two).
float tileNoise(vec2 x, int period, int seed) {
  vec2 i = floor(x), f = x - i;
  f = f * f * (3.0 - 2.0 * f);
  ivec2 c = ivec2(i);
  #define CORNER(a, b) grassHash(ivec3((c + ivec2(a, b)) & (period - 1), 0), seed)
  return mix(mix(CORNER(0, 0), CORNER(1, 0), f.x), mix(CORNER(0, 1), CORNER(1, 1), f.x), f.y);
  #undef CORNER
}

// A tile of 'tiles' (texture coordinates uv: 1 a tile; they repeat every
// 'repeat' tiles), varied cheaply (two texture reads): a slow noise picks one
// of eight random offsets (and, for textures with no direction, quarter
// turns), and where it moves from one to the next the two blend over a narrow
// seam, the darker detail winning so the seam doesn't wash out. Good enough
// for the rock, sand and snow; the grass, whose tussocks are easy to spot
// repeating, gets hexSample.
vec3 bombedSample(sampler2D tex, vec2 uv, vec2 dx, vec2 dy, int repeat, bool turns) {
  int regions = repeat / 4;   // regions about four tiles across
  if (regions < 1)
    return textureGrad(tex, uv, dx, dy).rgb;
  float k = tileNoise(uv / 4.0, regions, 33) * 8.0;
  float i = floor(k), f = k - i;
  vec3 colour[2];
  for (int side = 0; side < 2; side++) {
    float index = i + float(side);
    vec2 offset = fract(sin(vec2(12.9898, 78.233) * (index + 1.0)) * 43758.5453);
    vec2 u = uv, ux = dx, uy = dy;
    int quarter = turns ? int(mod(index * 3.0, 4.0)) : 0;
    // Quarter turns keep the tile seamless.
    if (quarter == 1) { u = vec2(-u.y, u.x); ux = vec2(-ux.y, ux.x); uy = vec2(-uy.y, uy.x); }
    else if (quarter == 2) { u = -u; ux = -ux; uy = -uy; }
    else if (quarter == 3) { u = vec2(u.y, -u.x); ux = vec2(ux.y, -ux.x); uy = vec2(uy.y, -uy.x); }
    colour[side] = textureGrad(tex, u + offset, ux, uy).rgb;
  }
  float blend = smoothstep(0.2, 0.8, f - 0.2 * dot(colour[0] - colour[1], vec3(1.0)));
  return mix(colour[0], colour[1], blend);
}

// A tiled texture (texture coordinates uv: 1 a tile; the variation repeats
// every 'repeat' tiles, so it fits GrassPeriod), varied so it doesn't look
// tiled: hex tiling (Mikkelsen, "Practical Real-Time Hex-Tiling", JCGT
// 2022, after Heitz and Neyret's by-example noise). The ground is split into
// triangles two tiles across; each corner has its own random offset into the
// texture and, for textures with no direction ('turns'), its own random turn.
// A point blends the samples of its triangle's corners by how near it is to
// each, sharpened (so mostly one shows; and only the two that show most are
// read) and leaning to the brighter detail (so the blend keeps the
// texture's contrast instead of washing out).
// (Square cells split corner to corner, rather than true hexagons, so the
// corners' random values repeat exactly with the texture's period.)
vec3 hexSample(sampler2D tex, vec2 uv, vec2 dx, vec2 dy, int repeat, bool turns) {
  int cells = repeat / 2;
  if (cells < 2)
    return textureGrad(tex, uv, dx, dy).rgb;
  vec2 g = uv * 0.5;
  vec2 i = floor(g), f = g - i;
  bool upper = f.x + f.y > 1.0;
  ivec2 c0 = ivec2(i) + (upper ? ivec2(1, 1) : ivec2(0, 0));
  ivec2 c1 = ivec2(i) + ivec2(1, 0), c2 = ivec2(i) + ivec2(0, 1);
  vec3 weights = upper ? vec3(f.x + f.y - 1.0, 1.0 - f.y, 1.0 - f.x) : vec3(1.0 - f.x - f.y, f.x, f.y);
  // Sharpened, so mostly one corner's sample shows. Only the two strongest
  // are read: less the weakest's weight from both, which goes to nothing
  // just where the weakest changes, so there's no seam.
  vec3 sharp = pow(max(weights, 0.0), vec3(7.0));
  sharp /= sharp.x + sharp.y + sharp.z;
  int weakest = sharp.x <= sharp.y && sharp.x <= sharp.z ? 0 : sharp.y <= sharp.z ? 1 : 2;
  ivec2 pair[2];
  pair[0] = weakest == 0 ? c1 : c0;
  pair[1] = weakest == 2 ? c1 : c2;
  float least = sharp[weakest];
  vec2 strength = (weakest == 0 ? sharp.yz : weakest == 1 ? sharp.xz : sharp.xy) - least;
  vec3 colour[2];
  vec2 brightness;
  for (int k = 0; k < 2; k++) {
    ivec3 cell = ivec3(pair[k] & (cells - 1), 0);
    vec2 offset = vec2(grassHash(cell, 35), grassHash(cell, 36));
    vec2 u = uv, ux = dx, uy = dy;
    if (turns) {
      float angle = grassHash(cell, 37) * 6.2831853;
      mat2 turn = mat2(cos(angle), sin(angle), -sin(angle), cos(angle));
      u = turn * u; ux = turn * ux; uy = turn * uy;
    }
    colour[k] = textureGrad(tex, u + offset, ux, uy).rgb;
    brightness[k] = dot(colour[k], vec3(0.3, 0.59, 0.11));
  }
  // Leaning to the brighter detail, so the blend keeps the texture's contrast.
  vec2 w = strength * mix(vec2(1.0), brightness, 0.6);
  return (colour[0] * w.x + colour[1] * w.y) / max(w.x + w.y, 1e-6);
}

// A texture tiled every 'tile' metres (or 2, 4, 8... times that, further
// off: see MinTilePixels) at ground point q (2D, metres), varied so the
// tile doesn't show (hexSample, or the cheaper bombedSample); dx, dy: how q changes across a
// pixel (it's sampled inside branches); turns: whether the texture can be
// turned (it has no direction, as ripples do).
vec3 scaledSample(sampler2D tex, vec2 q, vec2 dx, vec2 dy, float tile, bool turns, bool hex) {
  float pixel = sqrt(length(dx) * length(dy));
  float level = clamp(log2(pixel * MinTilePixels / tile), 0.0, log2(GrassPeriod / tile) - 1.0);
  float n = floor(level), f = level - n;
  float size = tile * exp2(n);
  // Each size shifted its own way, the same whichever side of the blend it's on.
  // The two sizes cross over in the middle of the step only, so most pixels sample one.
  f = smoothstep(0.3, 0.7, f);
  vec3 a = vec3(0.0), b = vec3(0.0);
  if (f < 0.99)
    a = hex ? hexSample(tex, q / size + fract(vec2(0.618, 0.382) * n), dx / size, dy / size, int(GrassPeriod / size), turns)
      : bombedSample(tex, q / size + fract(vec2(0.618, 0.382) * n), dx / size, dy / size, int(GrassPeriod / size), turns);
  if (f > 0.01)
    b = hex ? hexSample(tex, q / (size * 2.0) + fract(vec2(0.618, 0.382) * (n + 1.0)), dx / (size * 2.0), dy / (size * 2.0), int(GrassPeriod / size / 2.0), turns)
      : bombedSample(tex, q / (size * 2.0) + fract(vec2(0.618, 0.382) * (n + 1.0)), dx / (size * 2.0), dy / (size * 2.0), int(GrassPeriod / size / 2.0), turns);
  return mix(a, b, f);
}

// The soil under the 3D tussocks (a colour).
vec3 soilDetail(vec3 p, vec3 dpdx, vec3 dpdy, vec3 up) {
  vec2 q, dx, dy;
  groundPlane(p, dpdx, dpdy, up, q, dx, dy);
  return scaledSample(u_soilTexture, q, dx, dy, SoilTile, true, true);
}

// The tint for grass at p (from the centre, wrapped by GrassPeriod); dpdx,
// dpdy: how p changes across a pixel, worked out by the caller (so this can
// sit in a branch); up: the ground's.
vec3 grassDetail(vec3 p, vec3 dpdx, vec3 dpdy, vec3 up) {
  float pixel = max(length(dpdx), length(dpdy));
  vec2 q, dx, dy;
  groundPlane(p, dpdx, dpdy, up, q, dx, dy);

  vec3 blades = vec3(1.0);
  float shows = 1.0 - smoothstep(4.0, 12.0, pixel);
  if (shows > 0.0) {
    // Blades close up (pixels of a few millimetres); the field of tussocks
    // further off. By the pixel's narrower side: looking along the ground,
    // its long side stretches far beyond how far off the ground is.
    float across = min(length(dpdx), length(dpdy));
    // (Over a narrow band, so most pixels read only one of the two.)
    float far = smoothstep(0.012, 0.022, across);
    vec3 near = vec3(1.0), field = vec3(1.0);
    if (far < 1.0)
      near = scaledSample(u_grassTexture, q, dx, dy, GrassTile, true, true) / u_grassMean;
    if (far > 0.0)
      field = scaledSample(u_meadowTexture, q, dx, dy, MeadowTile, true, true) / u_meadowMean;
    blades = mix(vec3(1.0), mix(near, field, far), shows);
  }

  // Each octave's lattice is skewed differently (whole-number mixes of the
  // axes, which keep the GrassPeriod repeat), so their cells don't line up
  // into squares.
  float patches = 1.0 - smoothstep(4.0, 8.0, pixel);
  float shade = (grassNoise(vec3(p.x + p.y, p.y + p.z, p.z + p.x), 32.0, 4) - 0.5) * 0.3;
  if (patches > 0.0) shade += (grassNoise(vec3(p.x + p.z, p.y - p.x, p.z + p.y), 8.0, 3) - 0.5) * 0.35 * patches;
  // Drier, yellower grass in some patches.
  float dry = smoothstep(0.55, 0.85, grassNoise(vec3(p.x - p.y, p.y - p.z, p.x + p.y + p.z), 16.0, 5));
  return GrassTint * blades * (1.0 + shade) * mix(vec3(1.0), vec3(1.2, 1.08, 0.7), dry * 0.7);
}

// ---- Sand, rock and snow (see TerrainTextures) ----
uniform sampler2D u_sandTexture;
uniform vec3 u_sandMean;
uniform sampler2D u_rockTexture;
uniform vec3 u_rockMean;
uniform sampler2D u_snowTexture;
uniform vec3 u_snowMean;
const float SandTile = ${SandTileMetres.toFixed(1)};
const float RockTile = ${RockTileMetres.toFixed(1)};
const float SnowTile = ${SnowTileMetres.toFixed(1)};

// A detail texture on the ground's plane, as a tint about 1.
// Large-scale variation too: a little lighter or darker over tens of metres.
vec3 groundTint(sampler2D tex, vec3 mean, float tile, vec3 p, vec3 dpdx, vec3 dpdy, vec3 up, bool turns) {
  vec2 q, dx, dy;
  groundPlane(p, dpdx, dpdy, up, q, dx, dy);
  float broad = 1.0 + (tileNoise(q / 32.0, int(GrassPeriod / 32.0), 34) - 0.5) * 0.16;
  return scaledSample(tex, q, dx, dy, tile, turns, false) / mean * broad;
}

// Rock as a tint about 1, projected from all three axes and blended by the
// surface's normal n (triplanar), so cliffs don't smear it.
vec3 rockTint(vec3 p, vec3 dpdx, vec3 dpdy, vec3 n) {
  vec3 w = pow(abs(n), vec3(4.0));
  w /= w.x + w.y + w.z;
  vec3 tint = vec3(0.0);
  if (w.x > 0.02) tint += w.x * scaledSample(u_rockTexture, p.yz, dpdx.yz, dpdy.yz, RockTile, true, false);
  if (w.y > 0.02) tint += w.y * scaledSample(u_rockTexture, p.zx, dpdx.zx, dpdy.zx, RockTile, true, false);
  if (w.z > 0.02) tint += w.z * scaledSample(u_rockTexture, p.xy, dpdx.xy, dpdy.xy, RockTile, true, false);
  return tint / (u_rockMean * (1.0 - (w.x <= 0.02 ? w.x : 0.0) - (w.y <= 0.02 ? w.y : 0.0) - (w.z <= 0.02 ? w.z : 0.0)));
}

// Snow sparkle: tiny ice facets (one cell in four, 3 cm across, each tilted
// at random) catching the sun towards the eye; gone once the cells are
// smaller than a pixel.
float snowSparkle(vec3 p, vec3 n, vec3 toEye, float pixel) {
  float shows = 1.0 - smoothstep(0.008, 0.025, pixel);
  if (shows <= 0.0)
    return 0.0;
  ivec3 c = ivec3(floor(p * 32.0)) & 8191;
  if (grassHash(c, 21) < 0.75)
    return 0.0;
  vec3 facet = normalize(n + (vec3(grassHash(c, 22), grassHash(c, 23), grassHash(c, 24)) - 0.5) * 0.7);
  return pow(max(dot(reflect(-u_toSun, facet), toEye), 0.0), 300.0) * 4.0 * shows;
}`;

/**
 * The chart in GLSL: a plane tangent to the planet at the anchor, where
 * the terrain (and things laid out on it, like grass cards) are placed;
 * land heights on it. Set its uniforms with SetChartUniforms.
 */
export const ChartGLSL = `
uniform mat3 u_chart;            // columns: the chart's two axes, and up at the anchor
uniform vec3 u_anchorFromCamera; // the anchor's surface point, relative to the camera
uniform vec3 u_anchorBase;       // the anchor's surface point from the planet's centre: whole metres...
uniform vec3 u_anchorFraction;   // ... and the rest
uniform float u_radius;
${TerrainNoiseGLSL}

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

// The same, given the land's broad parts (terrainBroad) from a point close by.
float landAtWith(TerrainBroad broad, vec2 w, float detail, out vec3 offset, out vec3 up) {
  surfaceFromChart(w, offset, up);
  return terrainHeightWith(broad, u_anchorBase, u_anchorFraction + offset, detail);
}`;

/** ChartGLSL's uniforms. */
export const ChartUniformNames = ['u_chart', 'u_anchorFromCamera', 'u_anchorBase', 'u_anchorFraction', 'u_radius'] as const;

/** Sets ChartGLSL's uniforms (in the current program) for a camera at `eye` (world position, doubles). */
export function SetChartUniforms(gl: WebGL2RenderingContext, u: Record<string, WebGLUniformLocation>, eye: ReadonlyVec3,
  chart: { Anchor: ReadonlyVec3, AxisX: ReadonlyVec3, AxisZ: ReadonlyVec3 }) {
  const a = chart.Anchor;
  // The anchor's surface point: from the centre (split into whole metres
  // and the rest, for exact noise) and from the camera (doubles, then small).
  const anchorFromCentre = [a[0] * Radius, a[1] * Radius, a[2] * Radius];
  const base = anchorFromCentre.map(Math.round);
  gl.uniformMatrix3fv(u.u_chart, false, [...chart.AxisX, ...chart.AxisZ, ...a]);
  gl.uniform3f(u.u_anchorFromCamera, Centre[0] + anchorFromCentre[0] - eye[0], Centre[1] + anchorFromCentre[1] - eye[1], Centre[2] + anchorFromCentre[2] - eye[2]);
  gl.uniform3f(u.u_anchorBase, base[0], base[1], base[2]);
  gl.uniform3f(u.u_anchorFraction, anchorFromCentre[0] - base[0], anchorFromCentre[1] - base[1], anchorFromCentre[2] - base[2]);
  gl.uniform1f(u.u_radius, Radius);
}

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
uniform vec3 u_eyeGrassPoint;    // the camera from the planet's centre, less whole GrassPeriods (see v_grassPoint)

out vec3 v_fromCamera;
out vec3 v_normal;
out vec3 v_up;
out vec2 v_chart;
out float v_land;
out float v_relief;    // about how far above (+) or below (-) the land around: ridges and hollows (see terrainHeightWith)
out float v_variety;   // broad patches of lusher and drier land, about -0.5..0.5
// The air between the camera and this point: light it scatters towards the
// camera, and how much of the point's own light gets through; and the
// sunlight reaching the point (reddened by the air it came through).
out vec3 v_inscatter;
out vec3 v_transmittance;
out vec3 v_sunLight;
// The point from the planet's centre, less a whole number of GrassPeriods:
// the grass detail repeats every GrassPeriod, so it's the same pattern
// whichever anchor the chart has; and it's measured from the camera's own
// (u_eyeGrassPoint), so it's precise close up, where the blades show.
out vec3 v_grassPoint;

${ChartGLSL}
${LogDepthGLSL}
${AtmosphereGLSL}
const float GrassPeriod = ${GrassPeriod.toFixed(1)};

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

  // The broad parts of the height once, shared by the point and its neighbours.
  vec3 offset, up, offsetX, upX, offsetZ, upZ;
  surfaceFromChart(w, offset, up);
  TerrainBroad broad = terrainBroad(u_anchorBase, u_anchorFraction + offset, detail);
  float relief;
  float land = terrainHeightWith(broad, u_anchorBase, u_anchorFraction + offset, detail, relief);
  float landX = landAtWith(broad, w + vec2(detail, 0.0), detail, offsetX, upX);
  float landZ = landAtWith(broad, w + vec2(0.0, detail), detail, offsetZ, upZ);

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
  v_relief = relief;
  v_variety = fractalNoise(u_anchorBase, u_anchorFraction + offset, 1024.0, 1, 81, detail);
  v_up = up;
  v_normal = water ? up : normal;
  v_chart = w;
  v_grassPoint = u_eyeGrassPoint + u_anchorFromCamera + position;
  v_fromCamera = u_anchorFromCamera + position;
  // Per vertex, not per pixel: the air changes slowly across the land.
  float distance = length(v_fromCamera);
  v_inscatter = scattering(v_fromCamera / distance, distance, 5, v_transmittance);
  v_sunLight = sunTransmittance(u_radius + height, up);
  gl_Position = logDepth(u_viewProjection * vec4(v_fromCamera, 1.0));
}`;

const fragmentShader = `#version 300 es
precision highp float;
precision highp int;   // the grass detail's hash needs 32-bit integers

in vec3 v_fromCamera;
in vec3 v_normal;
in vec3 v_up;
in vec2 v_chart;
in float v_land;
in float v_relief;
in float v_variety;
in vec3 v_inscatter;
in vec3 v_transmittance;
in vec3 v_sunLight;
in vec3 v_grassPoint;

uniform vec3 u_toSun;
// The square the next ring in draws (none for the innermost: half size 0),
// and how far inside its edge to start leaving pixels to it.
uniform vec2 u_holeCentre;
uniform float u_holeHalfSize;
uniform float u_holeMargin;
// Soil under the 3D tussocks: round the player (relative to the camera),
// fully within u_soilReach.x, none past u_soilReach.y (0: no soil).
uniform vec3 u_soilCentre;
uniform vec2 u_soilReach;
uniform float u_waterTime;   // seconds, for the waves (wrapped now and then: see TerrainRenderer.Draw)

out vec4 outColor;

${WoodsGLSL}
${LandColourGLSL()}
${ToneMapGLSL}

void main() {
  // Leave the middle to the finer ring inside this one. Stop a little inside
  // its edge: right at the edge, rounding could otherwise discard pixels on
  // both sides and leave cracks. In the overlap both rings draw the same
  // fully blended surface, so it doesn't show.
  // With multisampling, a pixel the finer ring only partly covers is still
  // shaded (or discarded) as a whole, at its centre: so stop at least a
  // pixel's width inside, or seen at a slant, where a pixel spans metres,
  // the edge shows gaps (through to the sky).
  vec2 fromHole = abs(v_chart - u_holeCentre);
  vec2 pixel = fwidth(v_chart);
  float margin = clamp(max(pixel.x, pixel.y), u_holeMargin, u_holeMargin * 8.0);
  if (max(fromHole.x, fromHole.y) < u_holeHalfSize - margin)
    discard;

  vec3 n = normalize(v_normal);
  vec3 up = normalize(v_up);
  vec3 toEye = normalize(-v_fromCamera);
  float soil = u_soilReach.y > 0.0 ? 1.0 - smoothstep(u_soilReach.x, u_soilReach.y, length(v_fromCamera - u_soilCentre)) : 0.0;
  // The woods' shade on the ground under them (where TreeCards puts trees: see WoodsGLSL).
  float canopy = wooded(v_chart) * forestLand(v_land);
  vec3 lit = litSurface(v_land, n, up, toEye, v_sunLight, true, v_grassPoint, dFdx(v_grassPoint), dFdy(v_grassPoint), soil, canopy, u_waterTime, v_relief, v_variety);
  // Seen through the air: dimmed, and with the air's own light added.
  outColor = vec4(lit * v_transmittance + toneMap(v_inscatter), 1.0);
}`;

/** Colours and lighting of the land and sea, shared by the rings and the globe. */
function LandColourGLSL() {
  return `
${GrassDetailGLSL}
uniform vec3 u_grassSeason;   // the grass's colour now over its colour as grown (GrassRenderer.SeasonTint)

// The sky as the water mirrors it, in direction 'dir': paler towards the
// horizon, coloured like the sunlight (orange when it's low), dark at night.
vec3 skyMirrored(vec3 dir, vec3 up, vec3 sunColor, float daylight) {
  float rise = max(dot(dir, up), 0.0);
  vec3 day = mix(vec3(0.60, 0.72, 0.86), vec3(0.20, 0.38, 0.74), sqrt(rise));
  return day * mix(vec3(1.0), sunColor, 0.6) * daylight + vec3(0.01, 0.015, 0.03);
}

// The waves' height at p (metres from the planet's centre, wrapped by
// GrassPeriod): value noise at three sizes, each in two layers drifting
// different ways (shifting by whole GrassPeriods, so the wrap is exact), so
// the crests cross and change. Sizes too small for the pixel are left out;
// 'calm' says how much of the waves that is (0 all there, 1 none).
float waveHeight(vec3 p, float t, float pixel, out float calm) {
  float height = 0.0;
  calm = 0.0;
  float size = 16.0;
  for (int i = 0; i < 3; i++) {
    float shows = 1.0 - smoothstep(0.15 * size, 0.4 * size, pixel);
    float share = i == 0 ? 0.5 : i == 1 ? 0.35 : 0.15;
    calm += share * (1.0 - shows);
    if (shows > 0.0) {
      float speed = 0.6 * sqrt(size);   // bigger waves travel faster
      vec3 a = vec3(1.0, 0.0, 1.0) * fract(t * speed / GrassPeriod) * GrassPeriod;
      vec3 b = vec3(0.0, 1.0, -1.0) * fract(t * speed * 0.8 / GrassPeriod) * GrassPeriod;
      float n = grassNoise(p + a, size, 40 + i) + grassNoise(p - b, size, 43 + i) - 1.0;
      height += n * size * 0.05 * shows;
    }
    size *= 0.25;
  }
  return height;
}

// The sea or a lake at a point 'depth' metres deep: its body darker the
// deeper (the sand showing through in the shallows), mirroring the sky more
// at a slant (Fresnel), with the sun glinting off the waves, and surf
// breaking along the shore. 'bottom': the lit sand under it.
vec3 waterSurface(float depth, vec3 up, vec3 toEye, vec3 sunColor, vec3 ambient, vec3 moonColor, vec3 toMoon, float daylight,
    vec3 bottom, bool detail, vec3 p, float pixel, float t) {
  vec3 n = up;
  float calm = 1.0;
  if (detail) {
    // The waves' slope, by differences along two directions across the surface.
    vec3 across = normalize(cross(up, abs(up.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
    vec3 along = cross(across, up);
    float step_ = 0.08, c0, c1, c2;
    float h0 = waveHeight(p, t, pixel, c0);
    float h1 = waveHeight(p + across * step_, t, pixel, c1);
    float h2 = waveHeight(p + along * step_, t, pixel, c2);
    calm = c0;
    n = normalize(up - across * (h1 - h0) / step_ - along * (h2 - h0) / step_);
  }
  // Clear water over sand: the bottom fades into the deep colour.
  vec3 deep = mix(vec3(0.05, 0.20, 0.26), vec3(0.015, 0.06, 0.13), clamp(depth / 40.0, 0.0, 1.0));
  vec3 lightOn = ambient + 0.78 * (sunColor * max(dot(up, u_toSun), 0.0) + moonColor * max(dot(up, toMoon), 0.0));
  vec3 body = mix(deep * lightOn, bottom * vec3(0.7, 0.85, 0.85), exp(-depth / 1.6));
  // Mirroring the sky: little looking down into it, nearly all at a slant.
  float facing = max(dot(n, toEye), 0.0);
  float fresnel = 0.02 + 0.98 * pow(1.0 - facing, 5.0);
  vec3 mirrored = reflect(-toEye, n);
  vec3 colour = mix(body, skyMirrored(mirrored, up, sunColor, daylight), fresnel);
  // The sun on the waves: a tight glint on calm water close up, a broad
  // glitter where the waves are too small to see.
  float shininess = mix(600.0, 60.0, calm);
  float glint = pow(max(dot(mirrored, u_toSun), 0.0), shininess) * shininess * 0.012;
  colour += sunColor * glint * (0.3 + 0.7 * fresnel) * step(0.0, dot(up, u_toSun));
  // Surf: lines of foam running in to the shore, breaking up in patches.
  if (detail && depth < 1.6) {
    float patches = grassNoise(p, 4.0, 47);
    float lines = sin(depth * 7.0 - t * 1.6 + patches * 5.0);
    float foam = smoothstep(0.55, 0.95, lines) * (1.0 - smoothstep(0.3, 1.6, depth)) * smoothstep(0.3, 0.6, patches + 0.2);
    foam = max(foam, 1.0 - smoothstep(0.0, 0.25, depth)) * (1.0 - smoothstep(0.5, 2.0, pixel));
    colour = mix(colour, vec3(0.9) * lightOn, foam * 0.8);
  }
  return colour;
}

// sunLight: the sun's light reaching this point, after the air (per colour).
// detail, grassPoint, dpdx, dpdy: whether to draw the grass detail
// (GrassDetailGLSL), where the point is for it, and how that changes across a pixel.
// soil: how much the ground shows soil instead of grass (under the 3D tussocks, near the player).
// canopy: how wooded it is here (0..1): the forest floor, shaded by the trees.
// waterTime: seconds, for the waves (see waterSurface).
// relief: about how far above the land around, metres (ridges +, hollows -);
// variety: broad patches of drier (+) and lusher (-) land, about -0.5..0.5.
vec3 litSurface(float h, vec3 n, vec3 up, vec3 toEye, vec3 sunLight, bool detail, vec3 grassPoint, vec3 dpdx, vec3 dpdy, float soil, float canopy, float waterTime,
    float relief, float variety) {
  float slope = 1.0 - dot(n, up);


  vec3 sand = vec3(0.76, 0.70, 0.50);
  // Drier on ridges and in some broad patches (yellower), lusher in hollows (deeper green).
  float dryness = clamp(variety * 1.4 + relief / 50.0, -0.6, 0.8);
  vec3 meadow = mix(vec3(0.27, 0.45, 0.20), dryness > 0.0 ? vec3(0.42, 0.47, 0.22) : vec3(0.17, 0.38, 0.15), abs(dryness));
  vec3 forest = vec3(0.16, 0.30, 0.14) * (1.0 - 0.25 * variety);
  vec3 rock = vec3(0.42, 0.38, 0.35);
  vec3 snow = vec3(0.94, 0.95, 0.98);
  // Grass wherever the land is green, as GrassRenderer grows tussocks:
  // above the beach, below the snow, not so steep it's rock.
  float grassy = smoothstep(1.5, 3.0, h) * (1.0 - smoothstep(185.0, 215.0, h)) * (1.0 - smoothstep(0.3, 0.42, slope));
  if (grassy > 0.0 && detail)
    meadow *= mix(vec3(1.0), grassDetail(grassPoint, dpdx, dpdy, up), grassy);
  // The season's colour, near and far, as the 3D grass and its cards.
  meadow *= mix(vec3(1.0), u_grassSeason, grassy);
  float pixel = max(length(dpdx), length(dpdy));
  float sandy = 1.0 - smoothstep(0.6, 2.5, h);
  float rocky = smoothstep(0.25, 0.45, slope);
  // The snow line: higher or lower from place to place, and lower on flat
  // ground (where snow settles) than on slopes; never below 210 m, so it
  // doesn't bury the 3D grass (which stops at 200 m).
  float snowLine = 215.0;
  if (detail)
    snowLine = max(210.0, 230.0 + (grassNoise(grassPoint, 64.0, 7) - 0.5) * 60.0 + (slope - 0.12) * 80.0);
  float snowy = smoothstep(snowLine - 25.0, snowLine + 25.0, h) * (1.0 - smoothstep(0.35, 0.6, slope));
  if (detail) {
    // Sand: ripples and grains; darker where the sea has just left it wet.
    if (sandy > 0.0)
      sand *= mix(vec3(1.0), groundTint(u_sandTexture, u_sandMean, SandTile, grassPoint, dpdx, dpdy, up, false), 0.85);
    sand = mix(sand, sand * vec3(0.66, 0.62, 0.6), 1.0 - smoothstep(0.15, 1.1, h));
    // Rock: weathered stone, cracks and lichen; in strata, bands of
    // slightly different stone a few metres deep.
    if (rocky > 0.0) {
      rock *= rockTint(grassPoint, dpdx, dpdy, n);
      float strata = sin(h * 0.7 + grassNoise(grassPoint, 32.0, 8) * 6.0) * sin(h * 0.23 + 1.7);
      rock *= mix(vec3(0.93, 0.93, 0.95), vec3(1.07, 1.01, 0.93), 0.5 + 0.5 * strata);
    }
    if (snowy > 0.0)
      snow *= groundTint(u_snowTexture, u_snowMean, SnowTile, grassPoint, dpdx, dpdy, up, false);
  }
  vec3 land = mix(sand, meadow, 1.0 - sandy);
  land = mix(land, forest, smoothstep(40.0, 90.0, h) * 0.8);
  // Close to the player, the 3D tussocks are the grass: between them, soil and thatch.
  if (soil > 0.0 && grassy > 0.0)
    land = mix(land, soilDetail(grassPoint, dpdx, dpdy, up), soil * grassy);
  // Under the woods: leaf litter and moss, darker and browner than the open grass.
  canopy *= 1.0 - rocky;
  land = mix(land, vec3(0.16, 0.2, 0.1), canopy * 0.45);
  land = mix(land, rock, rocky);
  land = mix(land, snow, snowy);
  // Hollows get less of the sky (darker), ridges more.
  land *= 1.0 + clamp(relief / 70.0, -0.3, 0.12);

  // Lit by the sun where it's up here (coloured by the air: orange when
  // low); by a faint moon (opposite) where it's night; and by the sky.
  float sunHeight = dot(up, u_toSun);
  vec3 sunColor = sunLight * 1.15;
  float night = 1.0 - smoothstep(-0.05, 0.1, sunHeight);
  vec3 toMoon = normalize(-u_toSun + up * max(0.0, 0.4 + sunHeight));
  vec3 moonColor = vec3(0.4, 0.48, 0.68) * night;
  float daylight = smoothstep(-0.12, 0.12, sunHeight);
  vec3 ambient = vec3(0.12 + 0.14 * daylight, 0.15 + 0.18 * daylight, 0.25 + 0.24 * daylight);

  vec3 light = ambient + 0.78 * (sunColor * max(dot(n, u_toSun), 0.0) + moonColor * max(dot(n, toMoon), 0.0));
  // ... and in the trees' shade: less sun reaches it.
  vec3 litLand = land * mix(light, ambient + 0.78 * 0.35 * sunColor * max(dot(n, u_toSun), 0.0), canopy * 0.6);
  // Snow sparkles in the sun.
  if (detail && snowy > 0.0)
    litLand += sunColor * snowSparkle(grassPoint, n, toEye, pixel) * snowy * daylight;
  vec3 litWater = h < 0.4 ? waterSurface(-h, up, toEye, sunColor, ambient, moonColor, toMoon, daylight, sand * light, detail, grassPoint, pixel, waterTime) : vec3(0.0);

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
uniform float u_radius;   // (the centre, u_centreFromCamera, comes with AtmosphereGLSL)
out vec3 v_fromCamera;
out vec3 v_up;
out float v_land;
out vec3 v_inscatter;
out vec3 v_transmittance;
out vec3 v_sunLight;
${TerrainNoiseGLSL}
${LogDepthGLSL}
${AtmosphereGLSL}
void main() {
  vec3 surface = a_direction * u_radius;
  vec3 base = floor(surface + 0.5);
  float land = terrainHeight(base, surface - base, 60000.0);
  v_land = land;
  v_up = a_direction;
  // A little below sea level, so the rings (on top) always win where both are drawn.
  v_fromCamera = u_centreFromCamera + a_direction * (u_radius + max(land, 0.0) * 30.0 - 4000.0);
  // The air on the way, measured to the surface (just above the globe's lowered sphere).
  float distance = length(v_fromCamera);
  v_inscatter = scattering(v_fromCamera / distance, distance, 6, v_transmittance);
  v_sunLight = sunTransmittance(u_radius, a_direction);
  gl_Position = logDepth(u_viewProjection * vec4(v_fromCamera, 1.0));
}`;

const globeFragmentShader = `#version 300 es
precision highp float;
in vec3 v_fromCamera;
in vec3 v_up;
in float v_land;
in vec3 v_inscatter;
in vec3 v_transmittance;
in vec3 v_sunLight;
uniform vec3 u_toSun;
out vec4 outColor;
${LandColourGLSL()}
${ToneMapGLSL}
void main() {
  vec3 up = normalize(v_up);
  vec3 toEye = normalize(-v_fromCamera);
  vec3 lit = litSurface(v_land, up, up, toEye, v_sunLight, false, vec3(0.0), vec3(0.0), vec3(0.0), 0.0, 0.0, 0.0, 0.0, 0.0);
  outColor = vec4(lit * v_transmittance + toneMap(v_inscatter), 1.0);
}`;

/**
 * The planet's surface around the camera, drawn as rings on a chart (see
 * the notes at the top of this file), plus a coarse globe from far out.
 * Heights and colours are computed on the GPU from TerrainNoise.
 */
export default class TerrainRenderer {
  private readonly gl;
  private readonly program;
  /** Blades for the grassy ground (see GrassDetailGLSL). */
  private readonly grassTexture: GrassTexture;
  private readonly meadowTexture: GrassTexture;
  private readonly soilTexture: GrassTexture;
  /** Detail for the sand, rock and snow (see TerrainTextures). */
  private readonly sandTexture: DetailTexture;
  private readonly rockTexture: DetailTexture;
  private readonly snowTexture: DetailTexture;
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
  /** Goes up by one each time the anchor moves (so anything laid out on the chart knows to start again). */
  ChartVersion = 0;
  /** The grass's colour now over its colour as grown (GrassRenderer.SeasonTint), for the grassy ground. */
  readonly GrassSeason = vec3.fromValues(1, 1, 1);

  /** The chart (see the notes at the top): its anchor (a unit vector from the planet's centre) and axes, doubles. */
  get Chart() {
    return { Anchor: this.anchor as ReadonlyVec3, AxisX: this.axisX as ReadonlyVec3, AxisZ: this.axisZ as ReadonlyVec3, Version: this.ChartVersion };
  }

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.program = CreateShaderProgram(gl, vertexShader, fragmentShader);
    this.grassTexture = CreateGrassTexture(gl);
    this.meadowTexture = CreateMeadowTexture(gl);
    this.soilTexture = CreateSoilTexture(gl);
    this.sandTexture = CreateSandTexture(gl);
    this.rockTexture = CreateRockTexture(gl);
    this.snowTexture = CreateSnowTexture(gl);
    const uniformLocation = (name: string) => GetUniformLocation(gl, this.program, name);
    this.uniforms = Object.fromEntries([
      'u_viewProjection', 'u_camera', 'u_ringOrigin', 'u_ringSpacing', 'u_blendStart', 'u_blendEnd', 'u_chart',
      'u_anchorFromCamera', 'u_anchorBase', 'u_anchorFraction', 'u_radius', 'u_centreFromCamera',
      'u_holeCentre', 'u_holeHalfSize', 'u_holeMargin', 'u_toSun', 'u_logDepthFar', 'u_exposure',
      'u_eyeGrassPoint', 'u_grassTexture', 'u_grassMean', 'u_grassSeason', 'u_meadowTexture', 'u_meadowMean', 'u_soilTexture',
      'u_soilCentre', 'u_soilReach', 'u_sandTexture', 'u_sandMean', 'u_rockTexture', 'u_rockMean', 'u_snowTexture', 'u_snowMean',
      'u_waterTime',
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
    this.globeUniforms = Object.fromEntries(['u_viewProjection', 'u_centreFromCamera', 'u_radius', 'u_toSun', 'u_logDepthFar', 'u_exposure', 'u_grassSeason']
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

  /**
   * Keeps the chart (see Chart) up to date for a camera at `eye`. Draw does
   * this too; call it first to draw things laid out on the chart (grass)
   * before the terrain.
   */
  UpdateChart(eye: ReadonlyVec3) {
    this.updateAnchor(eye);
  }

  /** Moves the chart's anchor to the point below `eye` if it's strayed too far (or not set yet). */
  private updateAnchor(eye: ReadonlyVec3) {
    const below = UpAt(eye);
    if (this.anchored && vec3.dot(below, this.anchor) > Math.cos(MaxAnchorAngle))
      return;
    this.anchored = true;
    this.ChartVersion++;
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
   * @param soil Where the ground shows soil instead of grass (under the 3D
   *   tussocks round the player: see GrassRenderer.SoilReach), if anywhere.
   */
  Draw(viewProjection: ReadonlyMat4, eye: ReadonlyVec3, dayNight: DayNight, logDepthFar: number,
    soil: { Centre: ReadonlyVec3, Reach: readonly [number, number] } | null = null) {
    const { gl, uniforms: u } = this;
    this.updateAnchor(eye);
    const height = Math.max(0, HeightAboveGround(eye));
    const [firstRing, lastRing] = RingsFor(height);
    const cameraUp = UpAt(eye);

    // The camera on the chart: where the line from the centre through it meets the plane.
    const a = this.anchor;
    const along = vec3.dot(cameraUp, a);
    const camera = [Radius * vec3.dot(cameraUp, this.axisX) / along, Radius * vec3.dot(cameraUp, this.axisZ) / along];


    // Draw the globe first when far out; the rings go over it.
    if (height > GlobeHeight)
      this.drawGlobe(viewProjection, eye, dayNight, logDepthFar);

    gl.useProgram(this.program);
    gl.uniformMatrix4fv(u.u_viewProjection, false, viewProjection);
    gl.uniform2f(u.u_camera, camera[0], camera[1]);
    SetChartUniforms(gl, u, eye, this.Chart);
    gl.uniform3f(u.u_centreFromCamera, Centre[0] - eye[0], Centre[1] - eye[1], Centre[2] - eye[2]);
    gl.uniform3fv(u.u_toSun, dayNight.ToSun);
    gl.uniform1f(u.u_logDepthFar, logDepthFar);
    gl.uniform1f(u.u_exposure, Exposure(dayNight.SunColor));
    // The camera from the centre, less whole GrassPeriods (in doubles, so exact).
    const wrap = (x: number) => ((x % GrassPeriod) + GrassPeriod) % GrassPeriod;
    gl.uniform3f(u.u_eyeGrassPoint, wrap(eye[0] - Centre[0]), wrap(eye[1] - Centre[1]), wrap(eye[2] - Centre[2]));
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.grassTexture.Texture);
    gl.uniform1i(u.u_grassTexture, 0);
    gl.uniform3fv(u.u_grassMean, this.grassTexture.Mean);
    gl.uniform3fv(u.u_grassSeason, this.GrassSeason);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.meadowTexture.Texture);
    gl.uniform1i(u.u_meadowTexture, 1);
    gl.uniform3fv(u.u_meadowMean, this.meadowTexture.Mean);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.soilTexture.Texture);
    gl.uniform1i(u.u_soilTexture, 2);
    ([[this.sandTexture, u.u_sandTexture, u.u_sandMean], [this.rockTexture, u.u_rockTexture, u.u_rockMean], [this.snowTexture, u.u_snowTexture, u.u_snowMean]] as const)
      .forEach(([texture, sampler, mean], i) => {
        gl.activeTexture(gl.TEXTURE3 + i);
        gl.bindTexture(gl.TEXTURE_2D, texture.Texture);
        gl.uniform1i(sampler, 3 + i);
        gl.uniform3fv(mean, texture.Mean);
      });
    gl.activeTexture(gl.TEXTURE0);
    if (soil) {
      gl.uniform3f(u.u_soilCentre, soil.Centre[0] - eye[0], soil.Centre[1] - eye[1], soil.Centre[2] - eye[2]);
      gl.uniform2f(u.u_soilReach, soil.Reach[0], soil.Reach[1]);
    } else
      gl.uniform2f(u.u_soilReach, 0, 0);
    // Wrapped every few hours (the waves jump once then), so it keeps a float's precision.
    gl.uniform1f(u.u_waterTime, (performance.now() / 1000) % 10000);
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
    gl.uniform1f(u.u_exposure, Exposure(dayNight.SunColor));
    gl.uniform3fv(u.u_grassSeason, this.GrassSeason);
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
 * drawn: near is small enough for the ship 20 m away (closer on foot),
 * far reaches past the planet.
 */
export function TerrainProjection(out: mat4, aspect: number, eye: ReadonlyVec3, near = 0.5) {
  return mat4.perspective(out, FieldOfView, aspect, near, FarDistance(eye));
}

