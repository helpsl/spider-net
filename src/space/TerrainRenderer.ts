import { mat4, vec3, type ReadonlyMat4, type ReadonlyVec3 } from "gl-matrix";
import CreateBuffer from "../utils/CreateBuffer";
import CreateShaderProgram from "../utils/CreateShaderProgram";
import CreateVertexArray from "../utils/CreateVertexArray";
import GetUniformLocation from "../utils/GetUniformLocation";
import { AtmosphereGLSL } from "./Atmosphere";
import { NightGLSL, SeasonGLSL, SkyLightGLSL, SkyShapeGLSL, type default as DayNight } from "./DayNight";
import { DisplayGLSL } from "./Display";
import {
  Centre, EarthHeightAboveGround as HeightAboveGround, EarthLocalFrame as LocalFrame, Position, Radius, EarthUpAt as UpAt,
} from "./Planet";
import { FarDistance } from "./BodySizes";
import { ChartGLSL, SetChartUniforms } from "./Chart";
import { ClimateGLSL, TerrainNoiseGLSL } from "./TerrainNoise";
import TerrainHeights, { BlendFraction, RingCells, RingGrid, RingsFor } from "./TerrainHeights";
import TerrainAir, { AirGLSL } from "./TerrainAir";
import WoodsMap from "./trees/WoodsMap";
import WoodsWorkerUrl from "./trees/WoodsWorker.ts?worker";
import { BedrockGLSL, CanopyGLSL, CanopySize, CoverGLSL, CoverSize, KindsGLSL, LinesGLSL, StandsGLSL, SiteGLSL, TreeSpacing } from "./trees/Woods";
import { OpenColourOf, OpenGLSL } from "./open/OpenLand";
import OpenMap, { CrownFloorGLSL } from "./open/OpenMap";
import { StandGLSL, type Stand } from "./trees/Stand";
import { LocalLightsGLSL, LocalLightsUniforms, type default as LocalLights } from "./LocalLights";
import { CreateRockTexture, CreateSandTexture, CreateSnowTexture, RockTileMetres, SandTileMetres, SnowTileMetres, type DetailTexture } from "./TerrainTextures";
import CreateGrassTexture, { CreateMeadowTexture, CreateSoilTexture, MeadowTileMetres, SoilTileMetres, TileMetres as GrassTileMetres, type GrassTexture } from "./grass/GrassTexture";

/**
 * The share of a thick wood's ground its crowns hide seen from straight
 * above: the trees' pictures hide 0.9 of it from 55 degrees up, which is
 * this seen through 1/sin(55 degrees) as many crowns (see litSurface).
 */
const NadirCover = 0.85;
/** The texture unit the woods' colour table (CanopyTable) is bound to: past the air's (TerrainAir, from 9). */
const CanopyUnit = 13;
/** ...and the woods' map (WoodsMap). */
const WoodsMapUnit = 14;
/** ...and the grass's share under the trees' crowns (OpenMap's crown floor): the last of the 16 every WebGL 2 has. */
const CrownFloorUnit = 15;
/** Over how many metres beyond the trees the ground's woods go from the drawn trees' colour (StandsGLSL) to the woods' further off. */
const StandsBand = 1500;
/** From how far (metres from where the trees' census was taken) the woods' colour goes from theirs there to the climate's (CanopyTable), and by how far it's that. */
const LocalWoodsReach = [3000, 15000] as const;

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

/** Each ring is split into blocks this many cells across, and blocks off screen aren't drawn. */
const BlockCells = 16;
const BlocksPerSide = RingCells / BlockCells;
/** The land's height is within this range (water is drawn at sea level): bounds for the blocks. */
const LowestLand = -5;
const HighestLand = 3200;
/** How far (as an angle at the planet's centre) the camera may get from the anchor before it moves. */
const MaxAnchorAngle = 0.02;
/** Above this height the coarse globe is drawn too, for the parts of the planet the rings don't reach. */
const GlobeHeight = 1_500_000;
/** Higher than this, the rings' detail can't be seen: only the globe is drawn (and the rings aren't kept up). */
const OnlyGlobeHeight = 20_000_000;

export { ChartGLSL, ChartUniformNames, SetChartUniforms } from "./Chart";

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
uniform vec3 u_soilMean;            // its average colour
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

// The same noise and its gradient (per metre): (value, d/dx, d/dy, d/dz).
vec4 grassNoiseGrad(vec3 p, float size, int seed) {
  vec3 q = p / size;
  vec3 i = floor(q);
  vec3 u = q - i;
  vec3 f = u * u * (3.0 - 2.0 * u);
  vec3 df = 6.0 * u * (1.0 - u);
  int cells = int(GrassPeriod / size);
  ivec3 c = ivec3(i);
  #define CORNER(x, y, z) grassHash((c + ivec3(x, y, z)) & (cells - 1), seed)
  float c000 = CORNER(0, 0, 0), c100 = CORNER(1, 0, 0), c010 = CORNER(0, 1, 0), c110 = CORNER(1, 1, 0);
  float c001 = CORNER(0, 0, 1), c101 = CORNER(1, 0, 1), c011 = CORNER(0, 1, 1), c111 = CORNER(1, 1, 1);
  #undef CORNER
  // The trilinear blend as a polynomial in f, so it differentiates easily.
  float k1 = c100 - c000, k2 = c010 - c000, k3 = c001 - c000;
  float k4 = c000 - c100 - c010 + c110, k5 = c000 - c010 - c001 + c011, k6 = c000 - c100 - c001 + c101;
  float k7 = -c000 + c100 + c010 - c110 + c001 - c101 - c011 + c111;
  float value = c000 + k1 * f.x + k2 * f.y + k3 * f.z + k4 * f.x * f.y + k5 * f.y * f.z + k6 * f.z * f.x + k7 * f.x * f.y * f.z;
  vec3 gradient = df * vec3(
    k1 + k4 * f.y + k6 * f.z + k7 * f.y * f.z,
    k2 + k5 * f.z + k4 * f.x + k7 * f.z * f.x,
    k3 + k6 * f.x + k5 * f.y + k7 * f.x * f.y) / size;
  return vec4(value, gradient);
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
// tile doesn't show (see hexSample); dx, dy: how q changes across a
// pixel (it's sampled inside branches); turns: whether the texture can be
// turned (it has no direction, as ripples do).
vec3 scaledSample(sampler2D tex, vec2 q, vec2 dx, vec2 dy, float tile, bool turns) {
  float pixel = sqrt(length(dx) * length(dy));
  float level = clamp(log2(pixel * MinTilePixels / tile), 0.0, log2(GrassPeriod / tile) - 1.0);
  float n = floor(level), f = level - n;
  float size = tile * exp2(n);
  // Each size shifted its own way, the same whichever side of the blend it's on.
  // The two sizes cross over in the middle of the step only, so most pixels sample one.
  f = smoothstep(0.3, 0.7, f);
  vec3 a = vec3(0.0), b = vec3(0.0);
  if (f < 0.99)
    a = hexSample(tex, q / size + fract(vec2(0.618, 0.382) * n), dx / size, dy / size, int(GrassPeriod / size), turns);
  if (f > 0.01)
    b = hexSample(tex, q / (size * 2.0) + fract(vec2(0.618, 0.382) * (n + 1.0)), dx / (size * 2.0), dy / (size * 2.0), int(GrassPeriod / size / 2.0), turns);
  return mix(a, b, f);
}

// The soil under the 3D tussocks (a colour).
vec3 soilDetail(vec3 p, vec3 dpdx, vec3 dpdy, vec3 up) {
  vec2 q, dx, dy;
  groundPlane(p, dpdx, dpdy, up, q, dx, dy);
  return scaledSample(u_soilTexture, q, dx, dy, SoilTile, true);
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
      near = scaledSample(u_grassTexture, q, dx, dy, GrassTile, true) / u_grassMean;
    // The field of tussocks fades out from pixels half a metre across: seen
    // from the air, its tiles (however varied) repeat into a visible
    // pattern; the patches below vary the colour there instead.
    float fieldShows = 1.0 - smoothstep(0.3, 1.2, across);
    if (far > 0.0 && fieldShows > 0.0)
      field = mix(vec3(1.0), scaledSample(u_meadowTexture, q, dx, dy, MeadowTile, true) / u_meadowMean, fieldShows);
    blades = mix(vec3(1.0), mix(near, field, far), shows);
  }

  // Each octave's lattice is skewed differently (whole-number mixes of the
  // axes, which keep the GrassPeriod repeat), so their cells don't line up
  // into squares.
  float patches = 1.0 - smoothstep(4.0, 8.0, pixel);
  // Each fades out once a pixel spans its cells (further off it would only
  // shimmer), which saves working it out there.
  float broadPatches = 1.0 - smoothstep(16.0, 32.0, pixel);
  float dryPatches = 1.0 - smoothstep(8.0, 16.0, pixel);
  float shade = 0.0;
  if (broadPatches > 0.0) shade = (grassNoise(vec3(p.x + p.y, p.y + p.z, p.z + p.x), 32.0, 4) - 0.5) * 0.3 * broadPatches;
  if (patches > 0.0) shade += (grassNoise(vec3(p.x + p.z, p.y - p.x, p.z + p.y), 8.0, 3) - 0.5) * 0.35 * patches;
  // Drier, yellower grass in some patches: fading to their average (0.16) further off.
  float dry = 0.16;
  if (dryPatches > 0.0) dry = mix(0.16, smoothstep(0.55, 0.85, grassNoise(vec3(p.x - p.y, p.y - p.z, p.x + p.y + p.z), 16.0, 5)), dryPatches);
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
  return scaledSample(tex, q, dx, dy, tile, turns) / mean * broad;
}

// Rock as a tint about 1, projected from all three axes and blended by the
// surface's normal n (triplanar), so cliffs don't smear it.
vec3 rockTint(vec3 p, vec3 dpdx, vec3 dpdy, vec3 n) {
  vec3 w = pow(abs(n), vec3(4.0));
  w /= w.x + w.y + w.z;
  vec3 tint = vec3(0.0);
  if (w.x > 0.02) tint += w.x * scaledSample(u_rockTexture, p.yz, dpdx.yz, dpdy.yz, RockTile, true);
  if (w.y > 0.02) tint += w.y * scaledSample(u_rockTexture, p.zx, dpdx.zx, dpdy.zx, RockTile, true);
  if (w.z > 0.02) tint += w.z * scaledSample(u_rockTexture, p.xy, dpdx.xy, dpdy.xy, RockTile, true);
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
// The rings' heights, worked out ahead (TerrainHeights): when ready, this
// ring's layer, and where this ring's grid points are in the next ring's.
uniform highp sampler2DArray u_heights;
uniform bool u_heightsReady;
uniform int u_ring;
uniform ivec2 u_coarseOffset;

out vec3 v_fromCamera;
out vec3 v_normal;
out vec3 v_up;
out vec2 v_chart;
out float v_land;
out float v_relief;    // about how far above (+) or below (-) the land around: ridges and hollows (see terrainHeightWith)
out float v_variety;   // broad patches of lusher and drier land, about -0.5..0.5
out float v_climate;   // regions tens of kilometres across, drier (+) or wetter (-), about -0.5..0.5
out float v_treeCover; // how thick the woods are on this site, 0 (none) .. 1 (Woods' CoverTable)
out vec4 v_woodsColour; // how the woods look from above here in this season (Woods' CanopyTable): rgb, and a the share in leaf
out vec4 v_stands;      // how the trees drawn round here look from above (StandsGLSL), and how much they're what's seen here (a: 0 none)
out vec3 v_openTint;    // the open land here over the grass (OpenLand's openTint)
// The air between the camera and this point: light it scatters towards the
// camera, and how much of the point's own light gets through; and the
// sunlight reaching the point (reddened by the air it came through).
out vec3 v_inscatter;
out vec3 v_transmittance;
out vec3 v_sunLight;
out vec3 v_moonLight;   // the moon's light reaching here, through the air (as v_sunLight)
out vec3 v_skyLight;    // the sky's light on level ground here: the sun's and the moon's through the air, and the stars'
uniform vec3 u_toMoon;
uniform float u_moonStrength;   // DayNight.MoonStrength
uniform float u_exposure;       // DayNight.Exposure
// The point from the planet's centre, less a whole number of GrassPeriods:
// the grass detail repeats every GrassPeriod, so it's the same pattern
// whichever anchor the chart has; and it's measured from the camera's own
// (u_eyeGrassPoint), so it's precise close up, where the blades show.
out vec3 v_grassPoint;

${ChartGLSL}
${LogDepthGLSL}
${AtmosphereGLSL}
${NightGLSL}
${SkyLightGLSL}
const float GrassPeriod = ${GrassPeriod.toFixed(1)};

// The surface's normal at chart point w from the land there and at the next
// points along the chart's axes, 'spacing' away (forward differences).
vec3 gridNormal(vec2 w, float spacing, float land, float landX, float landZ) {
  vec3 offset, up, offsetX, upX, offsetZ, upZ;
  surfaceFromChart(w, offset, up);
  surfaceFromChart(w + vec2(spacing, 0.0), offsetX, upX);
  surfaceFromChart(w + vec2(0.0, spacing), offsetZ, upZ);
  vec3 p = offset + up * land;
  return normalize(cross((offsetZ + upZ * landZ) - p, (offsetX + upX * landX) - p));
}

${SiteGLSL}
${CoverGLSL}
${SeasonGLSL}
${CanopyGLSL}
// How the woods look from above, the planet over (WoodsMap; till it's baked, CanopyGLSL's).
uniform samplerCube u_woodsMap;
uniform bool u_woodsMapReady;
${KindsGLSL}
${StandsGLSL}
${BedrockGLSL}
${ClimateGLSL}
uniform vec3 u_grassSeason;   // (as the fragment shader's)
${OpenGLSL}
// The trees drawn round u_standsAround (from the camera): the ground's woods
// look like them (standsColour) within u_standsReach.x, going over to
// the woods further off by .y (0: no trees drawn).
uniform vec3 u_standsAround;
uniform vec2 u_standsReach;
${AirGLSL}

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

  vec3 offset, up;
  float land, relief, variety, climate;
  vec3 normal;
  surfaceFromChart(w, offset, up);
  if (u_heightsReady) {
    // This ring's heights at its grid point and the next two (the normal's
    // forward differences), and, blending, the coarser ring's at the point
    // the vertex slides to: the mesh becomes the coarser ring's, as below.
    ivec2 t = ivec2(a_index);
    vec2 grid = u_ringOrigin + a_index * u_ringSpacing;
    vec4 here = texelFetch(u_heights, ivec3(t, u_ring), 0);
    normal = gridNormal(grid, u_ringSpacing, here.x, texelFetch(u_heights, ivec3(t + ivec2(1, 0), u_ring), 0).x,
      texelFetch(u_heights, ivec3(t + ivec2(0, 1), u_ring), 0).x);
    if (blend > 0.0) {
      ivec2 c = u_coarseOffset + (t - (t & 1)) / 2;
      vec4 coarse = texelFetch(u_heights, ivec3(c, u_ring + 1), 0);
      vec2 coarseGrid = u_ringOrigin + vec2(t - (t & 1)) * u_ringSpacing;
      vec3 coarseNormal = gridNormal(coarseGrid, 2.0 * u_ringSpacing, coarse.x, texelFetch(u_heights, ivec3(c + ivec2(1, 0), u_ring + 1), 0).x,
        texelFetch(u_heights, ivec3(c + ivec2(0, 1), u_ring + 1), 0).x);
      here = mix(here, coarse, blend);
      normal = normalize(mix(normal, coarseNormal, blend));
    }
    land = here.x;
    relief = here.y;
    variety = here.z;
    climate = here.w;
  } else {
    // (Without them: the noise here. The broad parts of the height once,
    // shared by the point and its neighbours.)
    vec3 offsetX, upX, offsetZ, upZ;
    TerrainBroad broad = terrainBroad(u_anchorBase, u_anchorFraction + offset, detail);
    land = terrainHeightWith(broad, u_anchorBase, u_anchorFraction + offset, detail, relief);
    float landX = landAtWith(broad, w + vec2(detail, 0.0), detail, offsetX, upX);
    float landZ = landAtWith(broad, w + vec2(0.0, detail), detail, offsetZ, upZ);
    // The normal from the neighbours (forward differences).
    vec3 alongX = (offsetX + upX * landX) - (offset + up * land);
    vec3 alongZ = (offsetZ + upZ * landZ) - (offset + up * land);
    normal = normalize(cross(alongZ, alongX));
    variety = fractalNoise(u_anchorBase, u_anchorFraction + offset, 1024.0, 1, 81, detail);
    climate = climateAt(u_anchorBase, u_anchorFraction + offset, detail);
  }
  if (dot(normal, up) < 0.0)
    normal = -normal;

  bool water = land < SeaLevel;
  float height = max(land, SeaLevel);
  vec3 position = offset + up * height;

  v_land = land;
  v_relief = relief;
  v_variety = variety;
  v_climate = climate;
  // (The bedrock's soil on land only.)
  vec2 bedrock = water ? vec2(0.0) : bedrockAt(u_anchorBase, u_anchorFraction + offset, detail);
  Site site = siteSeen(up, land, climate, w, bedrock, detail);
  v_treeCover = treeCover(site, land);
  v_woodsColour = u_woodsMapReady ? textureLod(u_woodsMap, up, 0.0) : canopyColour(site, seasonAt(up));
  v_up = up;
  v_normal = water ? up : normal;
  v_chart = w;
  v_grassPoint = u_eyeGrassPoint + u_anchorFromCamera + position;
  v_fromCamera = u_anchorFromCamera + position;
  // (Near and far alike: the grass drawn near grows only as far as the grass does here, OpenMap.)
  v_openTint = water ? vec3(1.0) : openTint(up, land, climate, w, bedrock, detail, seasonAt(up), climateTintNow(climate, u_grassSeason));
  // Near the trees drawn, the woods are the same trees: the species they're drawn as here.
  v_stands = vec4(0.0);
  float fromTrees = length(v_fromCamera - u_standsAround);
  if (u_standsReach.y > 0.0 && fromTrees < u_standsReach.y && v_treeCover > 0.0) {
    vec4 stands = standsColour(site, w);
    // (Their share in leaf: the woods' here, near enough.)
    if (stands.a >= 0.0)
      v_stands = vec4(stands.rgb, 1.0 - smoothstep(u_standsReach.x, u_standsReach.y, fromTrees));
  }
  if (u_airReady) {

    // The air and the light here, from the points round it they were worked
    // out at this frame (TerrainAir); blending into the next ring's as the mesh does.
    vec2 at = airAt(u_ring, u_ringOrigin, u_ringSpacing, w);
    vec4 air = texture(u_air[0], at), through = texture(u_air[1], at), sun = texture(u_air[2], at), sky = texture(u_air[3], at);
    if (blend > 0.0) {
      vec2 coarse = airAt(u_ring + 1, u_ringOrigin - vec2(u_coarseOffset) * (2.0 * u_ringSpacing), 2.0 * u_ringSpacing, w);
      air = mix(air, texture(u_air[0], coarse), blend);
      through = mix(through, texture(u_air[1], coarse), blend);
      sun = mix(sun, texture(u_air[2], coarse), blend);
      sky = mix(sky, texture(u_air[3], coarse), blend);
    }
    v_inscatter = air.rgb;
    v_transmittance = through.rgb;
    v_sunLight = sun.rgb;
    v_moonLight = vec3(air.a, through.a, sun.a);
    v_skyLight = sky.rgb;
  } else {
    // (Without them: here. Per vertex, not per pixel: the air changes slowly across the land.)
    float distance = length(v_fromCamera);
    v_inscatter = scattering(v_fromCamera / distance, distance, 5, v_transmittance) * u_exposure;
    // Light on the land, as the radiance a white surface sends back, exposed (irradiance over pi).
    float sentBack = u_exposure / 3.14159265;
    v_sunLight = sunTransmittance(u_radius + height, up) * sentBack;
    v_moonLight = lightTransmittance(u_radius + height, up, u_toMoon) * (u_moonStrength * sentBack);
    v_skyLight = (skyIrradiance(dot(up, u_toSun)) + skyIrradiance(dot(up, u_toMoon)) * u_moonStrength + starLight()) * sentBack;
  }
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
in float v_climate;
in float v_treeCover;
in vec4 v_woodsColour;
in vec4 v_stands;
in vec3 v_openTint;
in vec3 v_inscatter;
in vec3 v_transmittance;
in vec3 v_sunLight;
in vec3 v_grassPoint;

uniform vec3 u_toSun;
uniform mat3 u_chart;   // (ChartGLSL's: the chart's axes, and up at the anchor)
// Soil under the 3D tussocks: round the player (relative to the camera),
// fully within u_soilReach.x, none past u_soilReach.y (0: no soil).
uniform vec3 u_soilCentre;
uniform vec2 u_soilReach;
// How many of the trees are drawn round u_treesAround (from the camera), by
// the distance from it (TreeCards.DrawnReach): all of them within
// u_treesReach.x, u_treesShare of them from .y, none from .w (linear
// between, from .z); none anywhere where .w is 0.
uniform vec3 u_treesAround;
uniform vec4 u_treesReach;
uniform float u_treesShare;
float treesDrawn(float distance) {
  if (u_treesReach.w <= 0.0)
    return 0.0;
  vec4 r = u_treesReach;
  return mix(1.0, u_treesShare, clamp((distance - r.x) / (r.y - r.x), 0.0, 1.0)) * (1.0 - clamp((distance - r.z) / (r.w - r.z), 0.0, 1.0));
}
uniform float u_waterTime;   // seconds, for the waves (wrapped now and then: see TerrainRenderer.Draw)

out vec4 outColor;

${SiteGLSL}
${DisplayGLSL}
${SkyShapeGLSL}
${LandColourGLSL()}
${LocalLightsGLSL}
${StandGLSL}
${CrownFloorGLSL}
// The near trees' shade on the ground at chart point w: each tree that
// stands in the cells round it (u_stand: which, and its size, as the trees
// are placed and drawn: see NearTrees.Stand), its crown a ball (u_crowns:
// how high its middle and how wide, by its kind) casting a shadow along
// the sun (s: the sun's direction in the chart's axes, up last), lighter
// than black as leaves let some through; and the ground right round its
// foot a little darker (less of the sky reaches it). Returns the sun's
// share (x) and the sky's (y).
// The shade of the crowns whose middles are from 'low' to 'high' up, found
// in the 'span' by 'span' cells round where the sun's ray from w is 'level'
// up: far enough round for a crown 'widest' across at most (wider ones
// shade as that). Where the sun is so low that a crown off 'level' would
// fall outside those cells, its shadow is drawn nearer the level's (it
// slides a little, rather than being cut off square).
float crownShade(vec2 w, vec3 s, float low, float high, float level, int span, float widest) {
  vec2 along = s.xy / s.z;
  // (Its stretch along the sun held to what the cells cover, and fading
  // out as the sun gets low.)
  vec2 sh = s.xy * min(1.0, 0.78 / max(length(s.xy), 1e-3));
  float strength = 0.72 * smoothstep(0.08, 0.3, s.z);
  // (The cells' reach round the ray's point: a tree stands at least 0.1 of a cell in from its cell's edge.)
  float reach = (span == 2 ? 0.6 : 1.1) * ${TreeSpacing.toFixed(1)};
  float slide = max(0.0, reach - 1.05 * widest) / max(length(along), 1e-3);
  ivec2 c0 = ivec2(floor((w + along * level) / ${TreeSpacing.toFixed(1)} - (span == 2 ? 0.5 : 1.0)));
  float shade = 1.0;
  for (int k = 0; k < span * span; k++) {
    vec2 at, crown;
    if (!standing(c0 + ivec2(k % span, k / span), at, crown) || crown.x < low || crown.x >= high)
      continue;
    vec2 d = w + along * (level + clamp(crown.x - level, -slide, slide)) - at;
    // (Across the ray, the ball's shadow stretched out along the sun as it gets low.)
    float across2 = dot(d, d) - dot(d, sh) * dot(d, sh);
    float r = min(crown.y, widest);
    shade *= 1.0 - strength * (1.0 - smoothstep(0.55 * r * r, 1.1 * r * r, across2));
  }
  return shade;
}
vec2 treeShade(vec2 w, vec3 s, float footReach) {
  vec2 shade = vec2(1.0);
  // Shrubs, small trees and tall ones, each where the sun's ray is at their crowns' height.
  if (s.z > 0.08)
    shade.x = crownShade(w, s, 0.0, 2.6, 1.3, 2, 2.2) * crownShade(w, s, 2.6, 6.5, 4.5, 3, 4.5) * crownShade(w, s, 6.5, 1e9, 9.0, 3, 6.0);
  if (footReach > 0.0) {
    ivec2 c0 = ivec2(floor(w / ${TreeSpacing.toFixed(1)} - 0.5));
    for (int k = 0; k < 4; k++) {
      vec2 at, crown;
      if (standing(c0 + ivec2(k & 1, k >> 1), at, crown))
        shade.y *= 1.0 - 0.45 * footReach * exp(-dot(w - at, w - at) / max(0.6 * crown.y * crown.y, 0.3));
    }
  }
  return shade;
}

void main() {
  vec3 n = normalize(v_normal);
  vec3 up = normalize(v_up);
  vec3 toEye = normalize(-v_fromCamera);
  // (Half: between the 3D tussocks, thatch and the sward's low growth, half the ground's grass.)
  float soil = u_soilReach.y > 0.0 ? 0.5 - 0.5 * smoothstep(u_soilReach.x, u_soilReach.y, length(v_fromCamera - u_soilCentre)) : 0.0;
  // Under the trees' crowns, the forest floor where the grass is thin (as the grass drawn: OpenMap's crown floor).
  soil = max(soil, 1.0 - crownFloorNear(v_chart, v_fromCamera));
  float distance = length(v_fromCamera);
  // The woods' shade on the ground under them (where TreeCards puts trees: see SiteGLSL).
  // Beyond where trees are drawn (TreeCards.Reach), the woods are only this
  // ground: in the same places as the trees, so nothing moves as they hand over.
  // The regions' drier and wetter land (the 3D grass takes the same tint: see ClimateTint).
  float climate = v_climate;
  // The same woods as the trees stand in, at every distance: averaged where a pixel spans their clearings (woodedSeen).
  float canopy = woodedSeen(v_chart, max(length(dFdx(v_chart)), length(dFdy(v_chart))));
  float woods = v_treeCover;
  // Near, each tree's own shadow and the shade round its foot (where the
  // trees stand: none beyond where they're drawn, nor in the open); further
  // off, the woods' shade as a whole.
  float near = 1.0 - smoothstep(180.0, 260.0, distance);
  vec2 shade = vec2(1.0);
  if (near > 0.0 && canopy > 0.0) {
    shade = mix(vec2(1.0), treeShade(v_chart, transpose(u_chart) * u_toSun, 1.0 - smoothstep(50.0, 80.0, distance)), near);
  }
  canopy *= woods;
  float drawn = treesDrawn(length(v_fromCamera - u_treesAround));
  // The player's ship's shadow, and its engines' light near the ground.
  shade.x *= shipShadow(v_fromCamera, u_toSun);
  vec3 extra = u_engineLight.r > 0.0 ? engineLight(v_fromCamera, n) : vec3(0.0);
  vec4 woodsColour = woodsSeen(v_woodsColour, v_fromCamera);
  woodsColour.rgb = mix(woodsColour.rgb, v_stands.rgb, v_stands.a);
  vec3 lit = litSurface(v_land, n, up, toEye, v_sunLight, true, v_grassPoint, dFdx(v_grassPoint), dFdy(v_grassPoint), soil, litterNear(v_chart, v_fromCamera), canopy, woodsColour, v_openTint, drawn, u_waterTime, v_relief, v_variety, climate,
    shade.x, shade.y, canopy * 0.6 * (1.0 - near) * (0.4 + 0.6 * woodsColour.a), extra);
  // Seen through the air: dimmed, and with the air's own light added.
  outColor = vec4(display(lit * v_transmittance + v_inscatter), 1.0);
}`;

/** Colours and lighting of the land and sea, shared by the rings and the globe. */
function LandColourGLSL() {
  return `
// The woods round the player as their census has them (TreeCards.LocalWoods:
// u_localWoods, a < 0 for none, about u_localAround from the camera), going
// over to the climate's (CanopyTable: 'table') further off; so the trees not
// drawn look like the ones that are.
uniform vec4 u_localWoods;
uniform vec3 u_localAround;
vec4 woodsSeen(vec4 table, vec3 fromCamera) {
  if (u_localWoods.a < 0.0)
    return table;
  return mix(u_localWoods, table, smoothstep(${LocalWoodsReach[0].toFixed(1)}, ${LocalWoodsReach[1].toFixed(1)}, length(fromCamera - u_localAround)));
}

${ClimateGLSL}
${LinesGLSL}
${GrassDetailGLSL}
uniform vec3 u_grassSeason;   // the grass's colour now over its colour as grown (GrassRenderer.SeasonTint)
uniform vec3 u_toMoon;         // DayNight.ToMoon
in vec3 v_moonLight;           // the moon's light here, through the air (as sunLight)
in vec3 v_skyLight;            // the sky's light on level ground here

// The sky as the water mirrors it, in direction 'dir': the sky's mean
// radiance (what lights level ground, 'sky'), brighter towards the horizon
// and less overhead, as a clear sky is.
vec3 skyMirrored(vec3 dir, vec3 up, vec3 sky) {
  return sky * skyShape(dot(dir, up));
}

// The waves at p (metres from the planet's centre, wrapped by
// GrassPeriod): value noise at three sizes, each in two layers drifting
// different ways (shifting by whole GrassPeriods, so the wrap is exact), so
// the crests cross and change. Sizes too small for the pixel are left out;
// 'calm' says how much of the waves that is (0 all there, 1 none). Returns
// the height's gradient (per metre).
vec3 waves(vec3 p, float t, float pixel, out float calm) {
  vec3 gradient = vec3(0.0);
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
      vec3 n = grassNoiseGrad(p + a, size, 40 + i).yzw + grassNoiseGrad(p - b, size, 43 + i).yzw;
      gradient += n * size * 0.05 * shows;
    }
    size *= 0.25;
  }
  return gradient;
}

// The sea or a lake at a point 'depth' metres deep: its body darker the
// deeper (the sand showing through in the shallows), mirroring the sky more
// at a slant (Fresnel), with the sun glinting off the waves, and surf
// breaking along the shore. 'bottom': the lit sand under it.
vec3 waterSurface(float depth, vec3 up, vec3 toEye, vec3 sunColor, vec3 ambient, vec3 moonColor, vec3 toMoon,
    vec3 bottom, bool detail, vec3 p, float pixel, float t) {
  vec3 n = up;
  float calm = 1.0;
  if (detail) {
    // Tilted by the waves' slope: their height's gradient along the surface.
    vec3 gradient = waves(p, t, pixel, calm);
    n = normalize(up - (gradient - up * dot(gradient, up)));
  }
  // Clear water over sand: the bottom fades into the deep colour.
  vec3 deep = albedo(mix(vec3(0.05, 0.20, 0.26), vec3(0.015, 0.06, 0.13), clamp(depth / 40.0, 0.0, 1.0)));
  vec3 lightOn = ambient + sunColor * max(dot(up, u_toSun), 0.0) + moonColor * max(dot(up, toMoon), 0.0);
  vec3 body = mix(deep * lightOn, bottom * albedo(vec3(0.7, 0.85, 0.85)), exp(-depth / 1.6));
  // Mirroring the sky: little looking down into it, nearly all at a slant.
  float facing = max(dot(n, toEye), 0.0);
  float fresnel = 0.02 + 0.98 * pow(1.0 - facing, 5.0);
  vec3 mirrored = reflect(-toEye, n);
  vec3 colour = mix(body, skyMirrored(mirrored, up, ambient), fresnel);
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
    colour = mix(colour, albedo(vec3(0.9)) * lightOn, foam * 0.8);
  }
  return colour;
}

// sunLight: the sun's light reaching this point, after the air (per colour).
// detail, grassPoint, dpdx, dpdy: whether to draw the grass detail
// (GrassDetailGLSL), where the point is for it, and how that changes across a pixel.
// litter: the fallen leaves there (colour, cover: OpenMap's litterNear).
// soil: how much the ground shows soil instead of grass (between the 3D tussocks near the player, and the forest floor under the trees' crowns).
// canopy: how wooded it is here (0..1): the forest floor, shaded by the trees.
// woodsColour: how the woods look from above here (CanopyGLSL's canopyColour: rgb, a the share in leaf).
// drawn: how far the trees themselves are drawn here (0 none .. 1 all): beyond them, the woods are their crowns.
// waterTime: seconds, for the waves (see waterSurface).
// relief: about how far above the land around, metres (ridges +, hollows -);
// variety: broad patches of drier (+) and lusher (-) land, about -0.5..0.5.
// sunShade, skyShade: the share of the sun's and the sky's light reaching
// it past what's nearby (trees' and the ship's shadows); woodsShade: how
// much the woods as a whole shade it (where the trees aren't near enough
// to shade it themselves); extraLight: light from nearby (the engines').
vec3 litSurface(float h, vec3 n, vec3 up, vec3 toEye, vec3 sunLight, bool detail, vec3 grassPoint, vec3 dpdx, vec3 dpdy, float soil, vec4 litter, float canopy, vec4 woodsColour, vec3 openTint, float drawn, float waterTime,
    float relief, float variety, float climate, float sunShade, float skyShade, float woodsShade, vec3 extraLight) {
  float slope = 1.0 - dot(n, up);


  vec3 sand = vec3(0.76, 0.70, 0.50);
  // Drier on ridges and in some broad patches (yellower), lusher in hollows (deeper green).
  // (Matched to the grass's cards as they render beside it, in summer and
  // autumn alike: the field's colour where they hand over to it.)
  float dryness = clamp(variety * 1.4 + relief / 50.0, -0.6, 0.8);
  vec3 meadow = mix(vec3(0.38, 0.51, 0.26), dryness > 0.0 ? vec3(0.59, 0.54, 0.29) : vec3(0.24, 0.43, 0.20), abs(dryness));
  // Regions tens of kilometres across: drier ones steppe, the grass gone
  // to straw and the soil showing; wetter ones lusher and darker.
  // (The straw is straw whatever the grass was: so the drier patches above
  // go over to it as the rest do, as the 3D grass does from its own colour,
  // ClimateTint's base; not tinted by as much, which would take them past it.)
  float arid = clamp(climate * 5.0, -1.0, 1.0);
  meadow = arid > 0.0 ? mix(meadow, Straw, strawShare(climate)) : meadow * climateTint(climate);
  // The ground in the woods: the understorey, darker than the open meadows.
  vec3 understorey = vec3(0.16, 0.30, 0.14) * (1.0 - 0.25 * variety) * mix(vec3(1.0), vec3(1.35, 1.15, 0.85), max(arid, 0.0) * 0.6);
  // The woods from above: their trees' crowns (Woods' CanopyTable), a little varied.
  vec3 crowns = woodsColour.rgb * (1.0 - 0.25 * variety);
  vec3 rock = vec3(0.42, 0.38, 0.35);
  vec3 snow = vec3(0.94, 0.95, 0.98);
  // Grass wherever the land is green, as GrassRenderer grows tussocks:
  // above the beach, up to the high pastures (as high as the summers are
  // warm enough for it here: Woods' grassTop), not so steep it's rock.
  float top = grassTop(up, climate);
  float grassy = smoothstep(1.5, 3.0, h) * (1.0 - smoothstep(top - 40.0, top, h)) * (1.0 - smoothstep(0.3, 0.42, slope));
  if (grassy > 0.0 && detail)
    meadow *= mix(vec3(1.0), grassDetail(grassPoint, dpdx, dpdy, up), grassy);
  // The season's colour, near and far: turned as far as the 3D grass and its cards are.
  // (The meadow's colour is the cards': the same tint turns it as far.)
  // (Only its live grass: a dry region's straw is straw all year. See TerrainNoise's StrawShare.)
  meadow *= mix(vec3(1.0), u_grassSeason, grassy * (1.0 - strawShare(climate)));
  // What grows there: the open land's own plants, in their colours now (openTint: 1 where it's the grass).
  meadow *= mix(vec3(1.0), openTint, grassy);
  float pixel = max(length(dpdx), length(dpdy));
  float sandy = 1.0 - smoothstep(0.6, 2.5, h);
  float rocky = smoothstep(0.25, 0.45, slope);
  // The snow line, where the summers are too cool to melt it (Woods'
  // snowLine): higher or lower from place to place, and lower on flat
  // ground (where snow settles) than on slopes; never within 80 m of
  // where the grass stops.
  float snowFrom = snowLine(up, climate);
  // (It's at most 168 m lower than that, less the blend: no need to work it out lower down.)
  if (detail && h > snowFrom - 230.0)
    snowFrom = max(top + 80.0, snowFrom + (grassNoise(grassPoint, 64.0, 7) - 0.5) * 240.0 + (slope - 0.12) * 400.0);
  float snowy = smoothstep(snowFrom - 60.0, snowFrom + 60.0, h) * (1.0 - smoothstep(0.35, 0.6, slope));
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
  // Darker in the woods (where the trees are: canopy); open meadows keep the grass's colour.
  land = mix(land, understorey, canopy * 0.6);
  // Above the trees and the grass, thin alpine turf and scree, browner and greyer up to the snow.
  land = mix(land, vec3(0.42, 0.40, 0.33), smoothstep(top - 100.0, top + 400.0, h) * 0.8);
  // Close to the player, the 3D tussocks are the grass: between them, thatch and the sward's low growth (half soil, half the ground's grass).
  if (soil > 0.0 && grassy > 0.0)
    land = mix(land, soilDetail(grassPoint, dpdx, dpdy, up), soil * grassy);
  // The fallen leaves under the trees near (Settings.FallenLeaves: OpenMap's crown floor), as Verdant lays them.
  canopy *= 1.0 - rocky;
  float fallen = litter.a * (1.0 - rocky);
  if (detail && fallen > 0.0) {
    // Close up: in drifts and gaps (about the same cover on the whole, the
    // noise's mean a half), and with the ground's grain (the soil's, about 1).
    float drifts = grassNoise(grassPoint, 0.8, 41) * 0.65 + grassNoise(grassPoint, 0.25, 43) * 0.35;
    fallen = clamp(fallen * (0.3 + 1.4 * drifts), 0.0, 1.0);
    vec3 grain = clamp(soilDetail(grassPoint, dpdx, dpdy, up) / u_soilMean, 0.5, 1.6);
    litter.rgb *= mix(vec3(1.0), grain, 0.7);
  }
  land = mix(land, litter.rgb, fallen);
  // Under the woods: leaf litter and moss, darker and browner than the open grass (less where the fallen leaves are drawn).
  land = mix(land, vec3(0.16, 0.2, 0.1), canopy * 0.45 * (1.0 - fallen));
  // Where the trees aren't drawn, the woods are their crowns. Seen from
  // straight above they hide most of the ground (NadirCover; bare crowns,
  // where their leaves are down, less); at a slant, more, as the gaps
  // between them close up (a gap seen at elevation e is the chance of
  // seeing through 1/sin e as many crowns). Brighter seen with the sun
  // behind (their lit sides), darker against it (their shadowed ones).
  float elevation = max(dot(toEye, up), 0.05);
  float seen = 1.0 - pow(1.0 - canopy * ${NadirCover} * (0.4 + 0.6 * woodsColour.a), 1.0 / elevation);
  crowns *= 1.0 + 0.25 * dot(toEye, u_toSun) * (1.0 - elevation);
  float crownsSeen = seen * (1.0 - drawn);
  land = mix(land, crowns, crownsSeen);
  land = mix(land, rock, rocky);
  land = mix(land, snow, snowy);
  // (All these are colours as picked for the screen: as albedos from here.)
  land = albedo(land);
  sand = albedo(sand);
  // Hollows get less of the sky (darker), ridges more.
  float open = 1.0 + clamp(relief / 70.0, -0.3, 0.12);

  // Lit by the sun where it's up here (coloured by the air: orange when
  // low); by the moon, far fainter, where it's up; and by the sky, which
  // the twilight, the moon and the stars light at night (NightGLSL). Light
  // this dim looks blue-grey (scotopic).
  vec3 sunColor = sunLight * sunShade;
  vec3 toMoon = u_toMoon;
  vec3 moonColor = v_moonLight;
  vec3 ambient = v_skyLight * skyShade;

  vec3 light = ambient * open + sunColor * max(dot(n, u_toSun), 0.0) + moonColor * max(dot(n, toMoon), 0.0) + extraLight;
  // ... and in the woods' shade: less sun reaches it (the floor's; the crowns over it are in the sun).
  woodsShade *= 1.0 - crownsSeen;
  vec3 litLand = land * mix(light, ambient * open + 0.35 * sunColor * max(dot(n, u_toSun), 0.0) + extraLight, woodsShade);
  // Snow sparkles in the sun.
  if (detail && snowy > 0.0)
    litLand += sunColor * snowSparkle(grassPoint, n, toEye, pixel) * snowy;
  vec3 litWater = h < 0.4 ? waterSurface(-h, up, toEye, sunColor, ambient, moonColor, toMoon, sand * light, detail, grassPoint, pixel, waterTime) : vec3(0.0);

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
out vec3 v_moonLight;   // the moon's light reaching here, through the air (as v_sunLight)
out vec3 v_skyLight;    // the sky's light on level ground here: the sun's and the moon's through the air, and the stars'
out float v_climate;    // the region's drier or wetter land (as the rings')
out float v_canopy;     // how much of the ground the woods cover, on average round here (as the rings' far off: woodedSeen x treeCover)
out vec4 v_woodsColour; // how they look from above (as the rings')
out vec3 v_openTint;    // the open land here over the grass (as the rings', its patches' and soils' average round here)
uniform vec3 u_toMoon;
uniform float u_moonStrength;   // DayNight.MoonStrength
uniform float u_exposure;       // DayNight.Exposure
${TerrainNoiseGLSL}
${LogDepthGLSL}
${AtmosphereGLSL}
${NightGLSL}
${SkyLightGLSL}
${SiteGLSL}
${CoverGLSL}
${SeasonGLSL}
${CanopyGLSL}
// How the woods look from above, the planet over (WoodsMap; till it's baked, CanopyGLSL's).
uniform samplerCube u_woodsMap;
uniform bool u_woodsMapReady;
${ClimateGLSL}
uniform vec3 u_grassSeason;   // (as the fragment shader's)
${OpenGLSL}
void main() {
  vec3 surface = a_direction * u_radius;
  vec3 base = floor(surface + 0.5);
  float land = terrainHeight(base, surface - base, 60000.0);
  v_land = land;
  // (Its broadest octave as the woods' map has it, WoodsMapGLSL: the regions show from orbit, the mean of the finer.)
  v_climate = climateAt(base, surface - base, 20000.0);
  Site site = siteAround(a_direction, land, v_climate);
  // (Its points are tens of kilometres apart: the mean of the land round there.)
  v_openTint = land > 0.0 ? openTint(a_direction, land, v_climate, vec2(0.0), vec2(0.0), 60000.0, seasonAt(a_direction), climateTintNow(v_climate, u_grassSeason)) : vec3(1.0);
  v_canopy = woodedSeen(vec2(0.0), 1e9) * treeCover(site, land);
  v_woodsColour = u_woodsMapReady ? textureLod(u_woodsMap, a_direction, 0.0) : canopyColour(site, seasonAt(a_direction));
  v_up = a_direction;
  // A little below sea level, so the rings (on top) always win where both are drawn.
  v_fromCamera = u_centreFromCamera + a_direction * (u_radius + max(land, 0.0) * 30.0 - 4000.0);
  // The air on the way, measured to the surface (just above the globe's lowered sphere).
  float distance = length(v_fromCamera);
  v_inscatter = scattering(v_fromCamera / distance, distance, 6, v_transmittance) * u_exposure;
  float sentBack = u_exposure / 3.14159265;
  v_sunLight = sunTransmittance(u_radius, a_direction) * sentBack;
  v_moonLight = lightTransmittance(u_radius, a_direction, u_toMoon) * (u_moonStrength * sentBack);
  v_skyLight = (skyIrradiance(dot(a_direction, u_toSun)) + skyIrradiance(dot(a_direction, u_toMoon)) * u_moonStrength + starLight()) * sentBack;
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
in float v_climate;
in float v_canopy;
in vec4 v_woodsColour;
in vec3 v_openTint;
uniform vec3 u_toSun;
out vec4 outColor;
${DisplayGLSL}
${SkyShapeGLSL}
${LandColourGLSL()}
void main() {
  vec3 up = normalize(v_up);
  vec3 toEye = normalize(-v_fromCamera);
  vec4 woodsColour = woodsSeen(v_woodsColour, v_fromCamera);
  vec3 lit = litSurface(v_land, up, up, toEye, v_sunLight, false, vec3(0.0), vec3(0.0), vec3(0.0), 0.0, vec4(0.0), v_canopy, woodsColour, v_openTint, 0.0, 0.0, 0.0, 0.0, v_climate, 1.0, 1.0, v_canopy * 0.6 * (0.4 + 0.6 * woodsColour.a), vec3(0.0));
  outColor = vec4(display(lit * v_transmittance + v_inscatter), 1.0);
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
  private readonly coverTexture: WebGLTexture;
  private readonly canopyTexture: WebGLTexture;
  private readonly woodsMap: WoodsMap;
  private readonly vao;
  /**
   * Where each ring's triangles are in the index buffer, block by block (see
   * BlockCells): for the whole grid, then for each of the nine places the
   * hole can be (see the constructor). Blocks in row order, so a run of
   * blocks on screen is one draw.
   */
  private readonly ringTriangles: { first: number, count: number }[][] = [];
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
    return { Anchor: this.anchor as ReadonlyVec3, AxisX: this.axisX as ReadonlyVec3, AxisZ: this.axisZ as ReadonlyVec3, Version: this.ChartVersion, Heights: this.heights };
  }
  /** The land's heights at the rings' grid points (see TerrainHeights). */
  private readonly heights: TerrainHeights;
  /** The air and light over the rings, a frame at a time (see TerrainAir). */
  private readonly air: TerrainAir;

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.program = CreateShaderProgram(gl, vertexShader, fragmentShader);
    this.grassTexture = CreateGrassTexture(gl);
    this.meadowTexture = CreateMeadowTexture(gl);
    this.soilTexture = CreateSoilTexture(gl);
    this.sandTexture = CreateSandTexture(gl);
    this.rockTexture = CreateRockTexture(gl);
    this.snowTexture = CreateSnowTexture(gl);
    // How thick the woods are by site (Woods' CoverTable), for the shade
    // under them; and how they look from above by site and season
    // (CanopyTable). Worked out on a worker (WoodsWorker) as the game loads:
    // no woods on the ground for the moment till then.
    this.coverTexture = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_3D, this.coverTexture);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RG8, CoverSize[0], CoverSize[1], CoverSize[2], 0, gl.RG, gl.UNSIGNED_BYTE, null);
    for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE]])
      gl.texParameteri(gl.TEXTURE_3D, name, value);
    this.canopyTexture = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_3D, this.canopyTexture);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, CanopySize[0], CanopySize[1], CanopySize[2], 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE]])
      gl.texParameteri(gl.TEXTURE_3D, name, value);
    gl.bindTexture(gl.TEXTURE_3D, null);
    const woods = new Worker(WoodsWorkerUrl);
    woods.onmessage = (event: MessageEvent<{ cover: Uint8Array, canopy: Uint8Array }>) => {
      const { cover, canopy } = event.data;
      gl.bindTexture(gl.TEXTURE_3D, this.coverTexture);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texSubImage3D(gl.TEXTURE_3D, 0, 0, 0, 0, CoverSize[0], CoverSize[1], CoverSize[2], gl.RG, gl.UNSIGNED_BYTE, cover);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      gl.bindTexture(gl.TEXTURE_3D, this.canopyTexture);
      gl.texSubImage3D(gl.TEXTURE_3D, 0, 0, 0, 0, CanopySize[0], CanopySize[1], CanopySize[2], gl.RGBA, gl.UNSIGNED_BYTE, canopy);
      gl.bindTexture(gl.TEXTURE_3D, null);
      woods.terminate();
    };
    woods.postMessage(null);
    this.woodsMap = new WoodsMap(gl);
    const uniformLocation = (name: string) => GetUniformLocation(gl, this.program, name);
    this.uniforms = Object.fromEntries([
      'u_viewProjection', 'u_camera', 'u_ringOrigin', 'u_ringSpacing', 'u_blendStart', 'u_blendEnd', 'u_chart',
      'u_anchorFromCamera', 'u_anchorBase', 'u_anchorFraction', 'u_radius', 'u_centreFromCamera',
      'u_toSun', 'u_haze', 'u_logDepthFar', 'u_exposure', ...MoonUniformNames, ...LocalLightsUniforms,
      'u_eyeGrassPoint', 'u_grassTexture', 'u_grassMean', 'u_grassSeason', 'u_openGrass', 'u_meadowTexture', 'u_meadowMean', 'u_soilTexture', 'u_soilMean',
      'u_soilCentre', 'u_soilReach', 'u_treesAround', 'u_treesReach', 'u_treesShare', 'u_woodsMap', 'u_woodsMapReady', 'u_standsAround', 'u_standsReach', 'u_slotSpecies', 'u_slotWoods', 'u_localWoods', 'u_localAround', 'u_sandTexture', 'u_sandMean', 'u_rockTexture', 'u_rockMean', 'u_snowTexture', 'u_snowMean',
      'u_waterTime', 'u_ring', 'u_coarseOffset', 'u_cover', 'u_canopy', 'u_year', 'u_stand', 'u_crowns', ...OpenMap.FloorUniformNames,
    ].map((name) => [name, uniformLocation(name)]));
    this.heights = new TerrainHeights(gl);
    this.air = new TerrainAir(gl);
    for (const name of ['u_heights', 'u_heightsReady', ...TerrainAir.UniformNames])
      this.uniforms[name] = gl.getUniformLocation(this.program, name)!;

    // One grid shared by every ring: integer indices, positioned per ring.
    const side = RingCells + 1;
    const indices2d = new Float32Array(side * side * 2);
    for (let j = 0; j < side; j++)
      for (let i = 0; i < side; i++)
        indices2d.set([i, j], (j * side + i) * 2);
    // Each ring leaves a hole where the next ring in draws (a real hole,
    // not discarded pixels, so the depth test can skip hidden pixels before
    // they're shaded). The ring inside is half the size, and its edge lies
    // on this ring's grid lines (see Draw), but its centre snaps to a finer
    // step: the hole can sit a cell either way of the middle. So: the whole
    // grid (for the innermost ring), then the grid with a hole at each of
    // the nine places.
    const cellsHole = RingCells / 2;
    const indexList: number[] = [];
    const addGrid = (holeI: number, holeJ: number, hole: boolean) => {
      const blocks: { first: number, count: number }[] = [];
      for (let bj = 0; bj < BlocksPerSide; bj++)
        for (let bi = 0; bi < BlocksPerSide; bi++) {
          const first = indexList.length;
          for (let j = bj * BlockCells; j < (bj + 1) * BlockCells; j++)
            for (let i = bi * BlockCells; i < (bi + 1) * BlockCells; i++) {
              if (hole && i >= holeI && i < holeI + cellsHole && j >= holeJ && j < holeJ + cellsHole)
                continue;
              const a = j * side + i, b = a + 1, c = a + side, d = c + 1;
              // Counter-clockwise seen from above (the chart's axes are east and south).
              indexList.push(a, c, b, b, c, d);
            }
          blocks.push({ first, count: indexList.length - first });
        }
      this.ringTriangles.push(blocks);
    };
    addGrid(0, 0, false);
    for (let dj = -1; dj <= 1; dj++)
      for (let di = -1; di <= 1; di++)
        addGrid(RingCells / 4 + di, RingCells / 4 + dj, true);
    const triangles = new Uint16Array(indexList);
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
    this.globeUniforms = Object.fromEntries(['u_viewProjection', 'u_centreFromCamera', 'u_radius', 'u_toSun', 'u_haze', 'u_logDepthFar', 'u_exposure', 'u_grassSeason', 'u_openGrass', 'u_cover', 'u_canopy', 'u_year', 'u_woodsMap', 'u_woodsMapReady', 'u_localWoods', 'u_localAround', ...MoonUniformNames]
      .map((name) => [name, g(name)]));
    const rows = 96, columns = 192;
    const directions = new Float32Array((rows + 1) * (columns + 1) * 3);
    for (let r = 0; r <= rows; r++)
      for (let c = 0; c <= columns; c++) {
        const lat = Math.PI * (r / rows - 0.5), lon = 2 * Math.PI * c / columns;
        directions.set([Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon)], (r * (columns + 1) + c) * 3);
      }
    const globeTriangles = new Uint16Array(rows * columns * 6);
    let k = 0;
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
    // (Far out, only the globe is drawn: no rings to keep up.)
    if (HeightAboveGround(eye) > OnlyGlobeHeight)
      return;
    this.updateAnchor(eye);
    const [firstRing, lastRing] = RingsFor(Math.max(0, HeightAboveGround(eye)));
    this.heights.Update(eye, this.Chart, this.cameraOnChart(eye), firstRing, lastRing);
  }

  /**
   * Works out the air and the light over the land for this frame's Draw
   * from `eye`: before the frame's drawing begins (see Game.PrepareDraw),
   * after UpdateChart and once the frame's exposure is set.
   */
  PrepareAir(eye: ReadonlyVec3, dayNight: DayNight) {
    const height = HeightAboveGround(eye);
    if (height > OnlyGlobeHeight)
      return;
    const [firstRing, lastRing] = RingsFor(Math.max(0, height));
    this.air.Update(eye, this.Chart, this.heights, this.cameraOnChart(eye), firstRing, lastRing, dayNight);
  }

  /** Where the line from the planet's centre through `eye` meets the chart. */
  private cameraOnChart(eye: ReadonlyVec3) {
    const cameraUp = UpAt(eye), a = this.anchor;
    const along = vec3.dot(cameraUp, a);
    return [Radius * vec3.dot(cameraUp, this.axisX) / along, Radius * vec3.dot(cameraUp, this.axisZ) / along];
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
   * @param stand The trees standing round the player, to shade the ground under (NearTrees.Stand).
   */
  Draw(viewProjection: ReadonlyMat4, eye: ReadonlyVec3, dayNight: DayNight, logDepthFar: number,
    soil: { Centre: ReadonlyVec3, Reach: readonly [number, number] } | null, local: LocalLights, stand: Stand, grassMap: OpenMap,
    trees: { Around: ReadonlyVec3, Drawn: { thin: readonly [number, number], share: number, out: readonly [number, number] }, Stands: { species: Int32Array, woods: Float32Array } | null } | null,
    woods: { at: ReadonlyVec3, colour: readonly [number, number, number, number] } | null) {
    const { gl, uniforms: u } = this;
    // The woods' map a few rows on (see WoodsMap).
    this.woodsMap.Update(dayNight.Year);
    // (The rings' heights brought up to date too, if they weren't this frame.)
    this.UpdateChart(eye);
    const height = Math.max(0, HeightAboveGround(eye));
    const [firstRing, lastRing] = RingsFor(height);
    const camera = this.cameraOnChart(eye);


    // Draw the globe first when far out; the rings go over it.
    if (height > GlobeHeight)
      this.drawGlobe(viewProjection, eye, dayNight, logDepthFar, woods);
    if (height > OnlyGlobeHeight)
      return;

    gl.useProgram(this.program);
    gl.uniformMatrix4fv(u.u_viewProjection, false, viewProjection);
    gl.uniform2f(u.u_camera, camera[0], camera[1]);
    SetChartUniforms(gl, u, eye, this.Chart);
    gl.uniform3f(u.u_centreFromCamera, Centre[0] - eye[0], Centre[1] - eye[1], Centre[2] - eye[2]);
    gl.uniform3fv(u.u_toSun, dayNight.ToSun);
    gl.uniform1f(u.u_haze, dayNight.Haze);
    gl.uniform1f(u.u_logDepthFar, logDepthFar);
    gl.uniform1f(u.u_exposure, dayNight.Exposure);
    local.Set(gl, u, dayNight.Exposure / Math.PI);
    SetMoonUniforms(gl, u, dayNight);
    // The camera from the centre, less whole GrassPeriods (in doubles, so exact).
    const wrap = (x: number) => ((x % GrassPeriod) + GrassPeriod) % GrassPeriod;
    gl.uniform3f(u.u_eyeGrassPoint, wrap(eye[0] - Centre[0]), wrap(eye[1] - Centre[1]), wrap(eye[2] - Centre[2]));
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.grassTexture.Texture);
    gl.uniform1i(u.u_grassTexture, 0);
    gl.uniform3fv(u.u_grassMean, this.grassTexture.Mean);
    gl.uniform3fv(u.u_grassSeason, this.GrassSeason);
    gl.uniform3fv(u.u_openGrass, OpenColourOf(0, dayNight.Season));
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.meadowTexture.Texture);
    gl.uniform1i(u.u_meadowTexture, 1);
    gl.uniform3fv(u.u_meadowMean, this.meadowTexture.Mean);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.soilTexture.Texture);
    gl.uniform1i(u.u_soilTexture, 2);
    gl.uniform3fv(u.u_soilMean, this.soilTexture.Mean);
    ([[this.sandTexture, u.u_sandTexture, u.u_sandMean], [this.rockTexture, u.u_rockTexture, u.u_rockMean], [this.snowTexture, u.u_snowTexture, u.u_snowMean]] as const)
      .forEach(([texture, sampler, mean], i) => {
        gl.activeTexture(gl.TEXTURE3 + i);
        gl.bindTexture(gl.TEXTURE_2D, texture.Texture);
        gl.uniform1i(sampler, 3 + i);
        gl.uniform3fv(mean, texture.Mean);
      });
    gl.activeTexture(gl.TEXTURE7);
    gl.bindTexture(gl.TEXTURE_3D, this.coverTexture);
    gl.uniform1i(u.u_cover, 7);
    gl.activeTexture(gl.TEXTURE0 + CanopyUnit);
    gl.bindTexture(gl.TEXTURE_3D, this.canopyTexture);
    gl.uniform1i(u.u_canopy, CanopyUnit);
    gl.uniform1f(u.u_year, dayNight.Year);
    SetLocalWoods(gl, u, eye, woods);
    gl.activeTexture(gl.TEXTURE0 + WoodsMapUnit);
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, this.woodsMap.Texture);
    gl.uniform1i(u.u_woodsMap, WoodsMapUnit);
    gl.uniform1i(u.u_woodsMapReady, this.woodsMap.Ready ? 1 : 0);
    gl.activeTexture(gl.TEXTURE8);
    gl.bindTexture(gl.TEXTURE_2D, stand.Texture);
    gl.uniform1i(u.u_stand, 8);
    gl.uniform2fv(u.u_crowns, stand.Crowns);
    grassMap.BindFloor(u, CrownFloorUnit, eye);
    gl.activeTexture(gl.TEXTURE0);
    if (soil) {
      gl.uniform3f(u.u_soilCentre, soil.Centre[0] - eye[0], soil.Centre[1] - eye[1], soil.Centre[2] - eye[2]);
      gl.uniform2f(u.u_soilReach, soil.Reach[0], soil.Reach[1]);
    } else
      gl.uniform2f(u.u_soilReach, 0, 0);
    if (trees) {
      gl.uniform3f(u.u_treesAround, trees.Around[0] - eye[0], trees.Around[1] - eye[1], trees.Around[2] - eye[2]);
      gl.uniform4f(u.u_treesReach, trees.Drawn.thin[0], trees.Drawn.thin[1], trees.Drawn.out[0], trees.Drawn.out[1]);
      gl.uniform1f(u.u_treesShare, trees.Drawn.share);
    } else
      gl.uniform4f(u.u_treesReach, 0, 0, 0, 0);
    if (trees?.Stands) {
      gl.uniform3f(u.u_standsAround, trees.Around[0] - eye[0], trees.Around[1] - eye[1], trees.Around[2] - eye[2]);
      gl.uniform2f(u.u_standsReach, trees.Drawn.out[1], trees.Drawn.out[1] + StandsBand);
      gl.uniform1iv(u.u_slotSpecies, trees.Stands.species);
      gl.uniform4fv(u.u_slotWoods, trees.Stands.woods);
    } else
      gl.uniform2f(u.u_standsReach, 0, 0);
    // Wrapped every few hours (the waves jump once then), so it keeps a float's precision.
    gl.uniform1f(u.u_waterTime, (performance.now() / 1000) % 10000);
    gl.activeTexture(gl.TEXTURE6);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.heights.Texture);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(u.u_heights, 6);
    gl.uniform1i(u.u_heightsReady, this.heights.Ready ? 1 : 0);
    this.air.Bind(u, 9);
    gl.bindVertexArray(this.vao);

    // The centre of the ring just drawn: the hole in the next.
    let inner: [number, number] | null = null;
    for (let ring = firstRing; ring <= lastRing; ring++) {
      // (Snapped to twice the spacing: see RingGrid.)
      const { spacing, halfSize, cx, cz } = RingGrid(ring, camera);
      gl.uniform1i(u.u_ring, ring);
      if (ring < lastRing) {
        // Where this ring's grid point (0, 0) is in the next ring's.
        const next = RingGrid(ring + 1, camera);
        gl.uniform2i(u.u_coarseOffset, Math.round((cx - halfSize - (next.cx - next.halfSize)) / (2 * spacing)),
          Math.round((cz - halfSize - (next.cz - next.halfSize)) / (2 * spacing)));
      }
      const blendEnd = halfSize - spacing * 1.5;
      const blendStart = ring < lastRing ? blendEnd - halfSize * BlendFraction : 1e12;
      gl.uniform2f(u.u_ringOrigin, cx - halfSize, cz - halfSize);
      gl.uniform1f(u.u_ringSpacing, spacing);
      gl.uniform1f(u.u_blendStart, blendStart);
      gl.uniform1f(u.u_blendEnd, ring < lastRing ? blendEnd : 2e12);
      // The ring inside snaps to this ring's spacing, so its edges are on
      // this ring's grid lines, and its centre is at most a cell from this
      // one's. By its edge it has blended fully into this ring's grid (the
      // blend ends 1.5 cells of its own inside its edge, and the camera is
      // within a cell of its centre), so the two meet without a crack.
      let blocks = this.ringTriangles[0];
      if (inner) {
        const di = Math.round((inner[0] - cx) / spacing), dj = Math.round((inner[1] - cz) / spacing);
        blocks = this.ringTriangles[1 + (dj + 1) * 3 + (di + 1)];
      }
      // Only the blocks on screen: runs of them (in row order) as one draw each.
      const blockSize = BlockCells * spacing;
      let first = 0, count = 0;
      for (let b = 0; b < blocks.length; b++) {
        const x0 = cx - halfSize + (b % BlocksPerSide) * blockSize, z0 = cz - halfSize + Math.floor(b / BlocksPerSide) * blockSize;
        // A cell's margin: blending slides vertices up to a cell.
        if (blocks[b].count && this.blockOnScreen(viewProjection, eye, x0 - spacing, z0 - spacing, x0 + blockSize + spacing, z0 + blockSize + spacing)) {
          if (count && first + count !== blocks[b].first) {
            gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, first * 2);
            count = 0;
          }
          if (!count)
            first = blocks[b].first;
          count += blocks[b].count;
        }
      }
      if (count)
        gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, first * 2);
      inner = [cx, cz];
    }
    gl.bindVertexArray(null);
  }

  /** Whether the land over a rectangle of the chart can be on screen (see blockOnScreenImpl). */
  private blockOnScreen(viewProjection: ReadonlyMat4, eye: ReadonlyVec3, x0: number, z0: number, x1: number, z1: number) {
    const a = this.anchor;
    const anchorFromCamera = this.anchorFromCamera;
    for (let c = 0; c < 3; c++)
      anchorFromCamera[c] = Centre[c] + a[c] * Radius - eye[c];
    return blockOnScreenImpl(viewProjection, anchorFromCamera, this.axisX, this.axisZ, a, x0, z0, x1, z1);
  }
  private readonly anchorFromCamera = new Float64Array(3);

  private drawGlobe(viewProjection: ReadonlyMat4, eye: ReadonlyVec3, dayNight: DayNight, logDepthFar: number,
    woods: { at: ReadonlyVec3, colour: readonly [number, number, number, number] } | null) {
    const { gl, globeUniforms: u } = this;
    gl.useProgram(this.globeProgram);
    gl.uniformMatrix4fv(u.u_viewProjection, false, viewProjection);
    gl.uniform3f(u.u_centreFromCamera, Centre[0] - eye[0], Centre[1] - eye[1], Centre[2] - eye[2]);
    gl.uniform1f(u.u_radius, Radius);
    gl.uniform3fv(u.u_toSun, dayNight.ToSun);
    gl.uniform1f(u.u_haze, dayNight.Haze);
    gl.uniform1f(u.u_logDepthFar, logDepthFar);
    gl.uniform1f(u.u_exposure, dayNight.Exposure);
    SetMoonUniforms(gl, u, dayNight);
    gl.uniform3fv(u.u_grassSeason, this.GrassSeason);
    gl.uniform3fv(u.u_openGrass, OpenColourOf(0, dayNight.Season));
    // The woods' cover by site (as the rings'), for the woods seen from far out.
    gl.activeTexture(gl.TEXTURE7);
    gl.bindTexture(gl.TEXTURE_3D, this.coverTexture);
    gl.uniform1i(u.u_cover, 7);
    gl.activeTexture(gl.TEXTURE0 + CanopyUnit);
    gl.bindTexture(gl.TEXTURE_3D, this.canopyTexture);
    gl.uniform1i(u.u_canopy, CanopyUnit);
    gl.uniform1f(u.u_year, dayNight.Year);
    SetLocalWoods(gl, u, eye, woods);
    gl.activeTexture(gl.TEXTURE0 + WoodsMapUnit);
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, this.woodsMap.Texture);
    gl.uniform1i(u.u_woodsMap, WoodsMapUnit);
    gl.uniform1i(u.u_woodsMapReady, this.woodsMap.Ready ? 1 : 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindVertexArray(this.globeVao);
    gl.drawElements(gl.TRIANGLES, this.globeIndexCount, gl.UNSIGNED_SHORT, 0);
    gl.bindVertexArray(null);
  }
}

/**
 * Whether any of the land over the chart's rectangle (x0, z0)-(x1, z1) can
 * be on screen: its bounds (the corners on the sphere, from the lowest land
 * to the highest, plus the sphere's bulge between them) against the sides
 * and near plane of the view. A block too big for corners to bound it (a
 * good part of the planet) always is.
 */
const blockPoint = new Float64Array(3);
function blockOnScreenImpl(viewProjection: ReadonlyMat4, anchorFromCamera: ArrayLike<number>, axisX: ReadonlyVec3, axisZ: ReadonlyVec3, anchor: ReadonlyVec3,
  x0: number, z0: number, x1: number, z1: number) {
  const diagonal = Math.hypot(x1 - x0, z1 - z0);
  if (diagonal > 0.05 * Radius)
    return true;
  const bulge = diagonal * diagonal / (8 * Radius);
  const m = viewProjection;
  // Bits for each plane every corner is outside so far.
  let outside = 0b11111;
  for (let k = 0; k < 8; k++) {
    const x = k & 1 ? x1 : x0, z = k & 2 ? z1 : z0, h = k & 4 ? HighestLand + bulge : LowestLand;
    // As surfaceFromChart: the sphere's point under chart point (x, z), and up there.
    const q = 1 / Math.sqrt(1 + (x * x + z * z) / (Radius * Radius));
    for (let c = 0; c < 3; c++) {
      const up = (axisX[c] * x / Radius + axisZ[c] * z / Radius + anchor[c]) * q;
      blockPoint[c] = anchorFromCamera[c] + (axisX[c] * x + axisZ[c] * z) * q + anchor[c] * Radius * (q - 1) + up * h;
    }
    const [px, py, pz] = blockPoint;
    const cx = m[0] * px + m[4] * py + m[8] * pz + m[12];
    const cy = m[1] * px + m[5] * py + m[9] * pz + m[13];
    const cz = m[2] * px + m[6] * py + m[10] * pz + m[14];
    const cw = m[3] * px + m[7] * py + m[11] * pz + m[15];
    let out = 0;
    if (cx < -cw) out |= 1;
    if (cx > cw) out |= 2;
    if (cy < -cw) out |= 4;
    if (cy > cw) out |= 8;
    // (WebGL's clip depth is -w..w.)
    if (cz < -cw) out |= 16;
    outside &= out;
    if (!outside)
      return true;
  }
  return false;
}

/** Vertical field of view, radians. */
export const FieldOfView = Math.PI / 3.2;

/**
 * A camera-relative perspective projection. Depth is logarithmic in the
 * shaders (LogDepthGLSL), so the near and far planes only bound what's
 * drawn: near is small enough for the ship 20 m away (closer on foot),
 * far reaches past everything drawn in 3D (BodySizes.FarDistance).
 */
export function TerrainProjection(out: mat4, aspect: number, eye: ReadonlyVec3, pixelAngle: number, near = 0.5) {
  return mat4.perspective(out, FieldOfView, aspect, near, FarDistance(eye, pixelAngle));
}

const MoonUniformNames = ['u_toMoon', 'u_moonStrength', 'u_scotopic'];

/** The woods round the player for LandColourGLSL's woodsSeen (TreeCards.LocalWoods), or none. */
function SetLocalWoods(gl: WebGL2RenderingContext, u: Record<string, WebGLUniformLocation | null>, eye: ReadonlyVec3,
  woods: { at: ReadonlyVec3, colour: readonly [number, number, number, number] } | null) {
  if (!woods) {
    gl.uniform4f(u.u_localWoods, 0, 0, 0, -1);
    return;
  }
  gl.uniform4fv(u.u_localWoods, woods.colour);
  gl.uniform3f(u.u_localAround, woods.at[0] - eye[0], woods.at[1] - eye[1], woods.at[2] - eye[2]);
}

/** The moon and the night's light, for LandColourGLSL. */
function SetMoonUniforms(gl: WebGL2RenderingContext, u: Record<string, WebGLUniformLocation | null>, dayNight: DayNight) {
  gl.uniform3fv(u.u_toMoon, dayNight.ToMoon);
  gl.uniform1f(u.u_moonStrength, dayNight.MoonStrength);
  gl.uniform1f(u.u_scotopic, dayNight.Scotopic);
}
