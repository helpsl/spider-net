import { mat4, vec3, type ReadonlyMat4, type ReadonlyVec3 } from "gl-matrix";
import type GraphicsDevice from "../core/GraphicsDevice";
import { UniformRing } from "../core/GraphicsDevice";
import UniformStruct from "../core/UniformStruct";
import { AtmosphereWGSL, ToneMapWGSL } from "./Atmosphere";
import type DayNight from "./DayNight";
import { Centre, DistanceFromCentre, HeightAboveGround, LocalFrame, Position, Radius, UpAt } from "./Planet";
import { ChartWGSL, LogDepthWGSL, SceneLayout, SceneWGSL, type Chart, type SceneBinding } from "./Scene";
import { TerrainNoiseWGSL } from "./TerrainNoise";
import { WoodsWGSL } from "./trees/Woods";
import { CreateRockTexture, CreateSandTexture, CreateSnowTexture, RockTileMetres, SandTileMetres, SnowTileMetres, type DetailTexture } from "./TerrainTextures";
import CreateGrassTexture, { CreateMeadowTexture, CreateSoilTexture, DetailSampler, MeadowTileMetres, SoilTileMetres, TileMetres as GrassTileMetres, type GrassTexture } from "./grass/GrassTexture";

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
 *   positions (see TerrainNoise). Depth is logarithmic (LogDepthWGSL), so near and
 *   far (metres to thousands of kilometres) both keep precision.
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
/** Each ring is split into blocks this many cells across, and blocks off screen aren't drawn. */
const BlockCells = 16;
const BlocksPerSide = RingCells / BlockCells;
/** The land's height is within this range (water is drawn at sea level): bounds for the blocks. */
const LowestLand = -5;
const HighestLand = 1000;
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


/**
 * The grass detail repeats every this many metres (a power of two, so every
 * layer's tile fits it exactly): too far to notice, small enough for floats.
 */
const GrassPeriod = 256;
/** The grassy ground's overall colour (a tint on its texture), matched to renders of the field drawn all in 3D. */
const GrassTint = [0.94, 0.94, 0.88];

/**
 * The terrain's own uniforms, one set per draw (each ring, and the globe),
 * in group 1 with the detail textures. The scene's (camera, sun, chart) are
 * in group 0 (see Scene).
 */
const Terrain = new UniformStruct(`struct Terrain {
  camera: vec2f,          // the camera's position on the chart
  ringOrigin: vec2f,      // chart position of grid index (0, 0)
  ringSpacing: f32,
  blendStart: f32,        // chart distance from the camera where blending into the next ring begins
  blendEnd: f32,          // ... and where it's complete
  waterTime: f32,         // seconds, for the waves (wrapped now and then: see TerrainRenderer.Draw)
  eyeGrassPoint: vec3f,   // the camera from the planet's centre, less whole GrassPeriods (see grassPoint)
  pad0: f32,
  // Soil under the 3D tussocks: round the player (relative to the camera),
  // fully within soilReach.x, none past soilReach.y (0: no soil).
  soilCentre: vec3f,
  pad1: f32,
  soilReach: vec2f,
  pad2: vec2f,
  grassSeason: vec3f,     // the grass's colour now over its colour as grown (GrassRenderer.SeasonTint)
  pad3: f32,
  // The detail textures' average colours: dividing by them gives a tint about 1.
  grassMean: vec3f,
  pad4: f32,
  meadowMean: vec3f,
  pad5: f32,
  sandMean: vec3f,
  pad6: f32,
  rockMean: vec3f,
  pad7: f32,
  snowMean: vec3f,
  pad8: f32,
}`);

/** Group 1: the terrain's uniforms, its detail textures and their sampler. */
const TerrainBindingsWGSL = `
${Terrain.WGSL}
@group(1) @binding(0) var<uniform> t: Terrain;
@group(1) @binding(1) var grassTexture: texture_2d<f32>;    // blades, close up
@group(1) @binding(2) var meadowTexture: texture_2d<f32>;   // the field of tussocks, further off
@group(1) @binding(3) var soilTexture: texture_2d<f32>;     // the ground between the 3D tussocks, close to the player
@group(1) @binding(4) var sandTexture: texture_2d<f32>;
@group(1) @binding(5) var rockTexture: texture_2d<f32>;
@group(1) @binding(6) var snowTexture: texture_2d<f32>;
@group(1) @binding(7) var detailSampler: sampler;           // repeating, mipmapped
`;

/**
 * Grass seen from above, in the terrain's own shading: the blades of
 * GrassTexture, sampled twice at different angles and blended by a slow
 * noise so the 1 m tile doesn't show as a repeat, with a coarser sample
 * for clumps; then patches of lighter and drier grass (value noise at 8 to
 * 32 m). The texture's mipmaps fade it to its average colour with distance,
 * so it never shimmers. Close up, the 3D tussocks (GrassRenderer) grow on top.
 * Everything is sampled with explicit gradients (textureSampleGrad), since
 * it's sampled inside branches.
 */
const GrassDetailWGSL = `
const GrassPeriod = ${GrassPeriod.toFixed(1)};
const GrassTile = ${GrassTileMetres.toFixed(1)};
const MeadowTile = ${MeadowTileMetres.toFixed(1)};
const SoilTile = ${SoilTileMetres.toFixed(1)};
// The meadow's colour overall, against the field drawn all in 3D (matched to renders of it).
const GrassTint = vec3f(${GrassTint.map((c) => c.toFixed(3)).join(', ')});

fn grassHash(c: vec3i, seed: i32) -> f32 {
  let u = vec3u(c);
  var h = (u.x * 73856093u) ^ (u.y * 19349663u) ^ (u.z * 83492791u) ^ (u32(seed) * 2654435761u);
  h ^= h >> 13u;
  h *= 0x5bd1e995u;
  h ^= h >> 15u;
  return f32(h & 0xffffu) / 65535.0;
}

// Value noise with cells 'size' metres across, repeating every GrassPeriod.
fn grassNoise(p: vec3f, size: f32, seed: i32) -> f32 {
  let q = p / size;
  let i = floor(q);
  var f = q - i;
  f = f * f * (3.0 - 2.0 * f);
  let c = vec3i(i);
  let m = vec3i(i32(GrassPeriod / size) - 1);
  let c000 = grassHash(c & m, seed);
  let c100 = grassHash((c + vec3i(1, 0, 0)) & m, seed);
  let c010 = grassHash((c + vec3i(0, 1, 0)) & m, seed);
  let c110 = grassHash((c + vec3i(1, 1, 0)) & m, seed);
  let c001 = grassHash((c + vec3i(0, 0, 1)) & m, seed);
  let c101 = grassHash((c + vec3i(1, 0, 1)) & m, seed);
  let c011 = grassHash((c + vec3i(0, 1, 1)) & m, seed);
  let c111 = grassHash((c + vec3i(1, 1, 1)) & m, seed);
  return mix(
    mix(mix(c000, c100, f.x), mix(c010, c110, f.x), f.y),
    mix(mix(c001, c101, f.x), mix(c011, c111, f.x), f.y), f.z);
}

// The same noise and its gradient (per metre): (value, d/dx, d/dy, d/dz).
fn grassNoiseGrad(p: vec3f, size: f32, seed: i32) -> vec4f {
  let q = p / size;
  let i = floor(q);
  let u = q - i;
  let f = u * u * (3.0 - 2.0 * u);
  let df = 6.0 * u * (1.0 - u);
  let c = vec3i(i);
  let m = vec3i(i32(GrassPeriod / size) - 1);
  let c000 = grassHash(c & m, seed);
  let c100 = grassHash((c + vec3i(1, 0, 0)) & m, seed);
  let c010 = grassHash((c + vec3i(0, 1, 0)) & m, seed);
  let c110 = grassHash((c + vec3i(1, 1, 0)) & m, seed);
  let c001 = grassHash((c + vec3i(0, 0, 1)) & m, seed);
  let c101 = grassHash((c + vec3i(1, 0, 1)) & m, seed);
  let c011 = grassHash((c + vec3i(0, 1, 1)) & m, seed);
  let c111 = grassHash((c + vec3i(1, 1, 1)) & m, seed);
  // The trilinear blend as a polynomial in f, so it differentiates easily.
  let k1 = c100 - c000;
  let k2 = c010 - c000;
  let k3 = c001 - c000;
  let k4 = c000 - c100 - c010 + c110;
  let k5 = c000 - c010 - c001 + c011;
  let k6 = c000 - c100 - c001 + c101;
  let k7 = -c000 + c100 + c010 - c110 + c001 - c101 - c011 + c111;
  let value = c000 + k1 * f.x + k2 * f.y + k3 * f.z + k4 * f.x * f.y + k5 * f.y * f.z + k6 * f.z * f.x + k7 * f.x * f.y * f.z;
  let gradient = df * vec3f(
    k1 + k4 * f.y + k6 * f.z + k7 * f.y * f.z,
    k2 + k5 * f.z + k4 * f.x + k7 * f.z * f.x,
    k3 + k6 * f.x + k5 * f.y + k7 * f.x * f.y) / size;
  return vec4f(value, gradient);
}

// The textures are 2D, on whichever axis plane the ground faces most (the
// planet is big: the plane changes thousands of kilometres apart): the
// point p, and how it changes across a pixel, on that plane.
struct GroundPlane {
  q: vec2f,
  dx: vec2f,
  dy: vec2f,
};

fn groundPlane(p: vec3f, dpdx: vec3f, dpdy: vec3f, up: vec3f) -> GroundPlane {
  let a = abs(up);
  let alongY = a.y >= a.x && a.y >= a.z;
  let alongX = !alongY && a.x >= a.z;
  if (alongY) {
    return GroundPlane(p.xz, dpdx.xz, dpdy.xz);
  }
  if (alongX) {
    return GroundPlane(p.yz, dpdx.yz, dpdy.yz);
  }
  return GroundPlane(p.xy, dpdx.xy, dpdy.xy);
}

// A tile is never drawn smaller than this many pixels across: further off,
// its size doubles (blending smoothly from one size to the next by the mip
// level), so the repeats never get small enough to line up into a grid.
const MinTilePixels = 96.0;

// Value noise on a 2D grid repeating every 'period' cells (a power of two).
fn tileNoise(x: vec2f, period: i32, seed: i32) -> f32 {
  let i = floor(x);
  var f = x - i;
  f = f * f * (3.0 - 2.0 * f);
  let c = vec2i(i);
  let m = vec2i(period - 1);
  let c00 = grassHash(vec3i(c & m, 0), seed);
  let c10 = grassHash(vec3i((c + vec2i(1, 0)) & m, 0), seed);
  let c01 = grassHash(vec3i((c + vec2i(0, 1)) & m, 0), seed);
  let c11 = grassHash(vec3i((c + vec2i(1, 1)) & m, 0), seed);
  return mix(mix(c00, c10, f.x), mix(c01, c11, f.x), f.y);
}

// One corner's sample for hexSample: its colour (rgb) and brightness (a).
fn hexCorner(tex: texture_2d<f32>, corner: vec2i, cells: i32, uv: vec2f, dx: vec2f, dy: vec2f, turns: bool) -> vec4f {
  let cell = vec3i(corner & vec2i(cells - 1), 0);
  let offset = vec2f(grassHash(cell, 35), grassHash(cell, 36));
  var u = uv;
  var ux = dx;
  var uy = dy;
  if (turns) {
    let angle = grassHash(cell, 37) * 6.2831853;
    let turn = mat2x2f(cos(angle), sin(angle), -sin(angle), cos(angle));
    u = turn * u;
    ux = turn * ux;
    uy = turn * uy;
  }
  let colour = textureSampleGrad(tex, detailSampler, u + offset, ux, uy).rgb;
  return vec4f(colour, dot(colour, vec3f(0.3, 0.59, 0.11)));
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
fn hexSample(tex: texture_2d<f32>, uv: vec2f, dx: vec2f, dy: vec2f, repeat: i32, turns: bool) -> vec3f {
  let cells = repeat / 2;
  if (cells < 2) {
    return textureSampleGrad(tex, detailSampler, uv, dx, dy).rgb;
  }
  let g = uv * 0.5;
  let i = floor(g);
  let f = g - i;
  let upper = f.x + f.y > 1.0;
  let ci = vec2i(i);
  let c0 = ci + select(vec2i(0, 0), vec2i(1, 1), upper);
  let c1 = ci + vec2i(1, 0);
  let c2 = ci + vec2i(0, 1);
  let weights = select(vec3f(1.0 - f.x - f.y, f.x, f.y), vec3f(f.x + f.y - 1.0, 1.0 - f.y, 1.0 - f.x), upper);
  // Sharpened, so mostly one corner's sample shows. Only the two strongest
  // are read: less the weakest's weight from both, which goes to nothing
  // just where the weakest changes, so there's no seam.
  var sharp = pow(max(weights, vec3f(0.0)), vec3f(7.0));
  sharp /= sharp.x + sharp.y + sharp.z;
  var weakest = 2;
  if (sharp.x <= sharp.y && sharp.x <= sharp.z) {
    weakest = 0;
  } else if (sharp.y <= sharp.z) {
    weakest = 1;
  }
  let pair0 = select(c0, c1, weakest == 0);
  let pair1 = select(c2, c1, weakest == 2);
  let least = sharp[weakest];
  var strength = sharp.xy;
  if (weakest == 0) {
    strength = sharp.yz;
  } else if (weakest == 1) {
    strength = sharp.xz;
  }
  strength -= least;
  let a = hexCorner(tex, pair0, cells, uv, dx, dy, turns);
  let b = hexCorner(tex, pair1, cells, uv, dx, dy, turns);
  // Leaning to the brighter detail, so the blend keeps the texture's contrast.
  let w = strength * mix(vec2f(1.0), vec2f(a.a, b.a), 0.6);
  return (a.rgb * w.x + b.rgb * w.y) / max(w.x + w.y, 1e-6);
}

// A texture tiled every 'tile' metres (or 2, 4, 8... times that, further
// off: see MinTilePixels) at ground point q (2D, metres), varied so the
// tile doesn't show (see hexSample); dx, dy: how q changes across a
// pixel (it's sampled inside branches); turns: whether the texture can be
// turned (it has no direction, as ripples do).
fn scaledSample(tex: texture_2d<f32>, q: vec2f, dx: vec2f, dy: vec2f, tile: f32, turns: bool) -> vec3f {
  let pixel = sqrt(length(dx) * length(dy));
  let level = clamp(log2(pixel * MinTilePixels / tile), 0.0, log2(GrassPeriod / tile) - 1.0);
  let n = floor(level);
  let size = tile * exp2(n);
  // Each size shifted its own way, the same whichever side of the blend it's on.
  // The two sizes cross over in the middle of the step only, so most pixels sample one.
  let f = smoothstep(0.3, 0.7, level - n);
  var a = vec3f(0.0);
  var b = vec3f(0.0);
  if (f < 0.99) {
    a = hexSample(tex, q / size + fract(vec2f(0.618, 0.382) * n), dx / size, dy / size, i32(GrassPeriod / size), turns);
  }
  if (f > 0.01) {
    b = hexSample(tex, q / (size * 2.0) + fract(vec2f(0.618, 0.382) * (n + 1.0)), dx / (size * 2.0), dy / (size * 2.0), i32(GrassPeriod / size / 2.0), turns);
  }
  return mix(a, b, f);
}

// The soil under the 3D tussocks (a colour).
fn soilDetail(p: vec3f, dpdx: vec3f, dpdy: vec3f, up: vec3f) -> vec3f {
  let g = groundPlane(p, dpdx, dpdy, up);
  return scaledSample(soilTexture, g.q, g.dx, g.dy, SoilTile, true);
}

// The tint for grass at p (from the centre, wrapped by GrassPeriod); dpdx,
// dpdy: how p changes across a pixel, worked out by the caller (so this can
// sit in a branch); up: the ground's.
fn grassDetail(p: vec3f, dpdx: vec3f, dpdy: vec3f, up: vec3f) -> vec3f {
  let pixel = max(length(dpdx), length(dpdy));
  let g = groundPlane(p, dpdx, dpdy, up);

  var blades = vec3f(1.0);
  let shows = 1.0 - smoothstep(4.0, 12.0, pixel);
  if (shows > 0.0) {
    // Blades close up (pixels of a few millimetres); the field of tussocks
    // further off. By the pixel's narrower side: looking along the ground,
    // its long side stretches far beyond how far off the ground is.
    let across = min(length(dpdx), length(dpdy));
    // (Over a narrow band, so most pixels read only one of the two.)
    let far = smoothstep(0.012, 0.022, across);
    var near = vec3f(1.0);
    var field = vec3f(1.0);
    if (far < 1.0) {
      near = scaledSample(grassTexture, g.q, g.dx, g.dy, GrassTile, true) / t.grassMean;
    }
    if (far > 0.0) {
      field = scaledSample(meadowTexture, g.q, g.dx, g.dy, MeadowTile, true) / t.meadowMean;
    }
    blades = mix(vec3f(1.0), mix(near, field, far), shows);
  }

  // Each octave's lattice is skewed differently (whole-number mixes of the
  // axes, which keep the GrassPeriod repeat), so their cells don't line up
  // into squares.
  let patches = 1.0 - smoothstep(4.0, 8.0, pixel);
  // Each fades out once a pixel spans its cells (further off it would only
  // shimmer), which saves working it out there.
  let broadPatches = 1.0 - smoothstep(16.0, 32.0, pixel);
  let dryPatches = 1.0 - smoothstep(8.0, 16.0, pixel);
  var shade = 0.0;
  if (broadPatches > 0.0) {
    shade = (grassNoise(vec3f(p.x + p.y, p.y + p.z, p.z + p.x), 32.0, 4) - 0.5) * 0.3 * broadPatches;
  }
  if (patches > 0.0) {
    shade += (grassNoise(vec3f(p.x + p.z, p.y - p.x, p.z + p.y), 8.0, 3) - 0.5) * 0.35 * patches;
  }
  // Drier, yellower grass in some patches: fading to their average (0.16) further off.
  var dry = 0.16;
  if (dryPatches > 0.0) {
    dry = mix(0.16, smoothstep(0.55, 0.85, grassNoise(vec3f(p.x - p.y, p.y - p.z, p.x + p.y + p.z), 16.0, 5)), dryPatches);
  }
  return GrassTint * blades * (1.0 + shade) * mix(vec3f(1.0), vec3f(1.2, 1.08, 0.7), dry * 0.7);
}

// ---- Sand, rock and snow (see TerrainTextures) ----
const SandTile = ${SandTileMetres.toFixed(1)};
const RockTile = ${RockTileMetres.toFixed(1)};
const SnowTile = ${SnowTileMetres.toFixed(1)};

// A detail texture on the ground's plane, as a tint about 1.
// Large-scale variation too: a little lighter or darker over tens of metres.
fn groundTint(tex: texture_2d<f32>, mean: vec3f, tile: f32, p: vec3f, dpdx: vec3f, dpdy: vec3f, up: vec3f, turns: bool) -> vec3f {
  let g = groundPlane(p, dpdx, dpdy, up);
  let broad = 1.0 + (tileNoise(g.q / 32.0, i32(GrassPeriod / 32.0), 34) - 0.5) * 0.16;
  return scaledSample(tex, g.q, g.dx, g.dy, tile, turns) / mean * broad;
}

// Rock as a tint about 1, projected from all three axes and blended by the
// surface's normal n (triplanar), so cliffs don't smear it.
fn rockTint(p: vec3f, dpdx: vec3f, dpdy: vec3f, n: vec3f) -> vec3f {
  var w = pow(abs(n), vec3f(4.0));
  w /= w.x + w.y + w.z;
  var tint = vec3f(0.0);
  var skipped = 0.0;
  if (w.x > 0.02) {
    tint += w.x * scaledSample(rockTexture, p.yz, dpdx.yz, dpdy.yz, RockTile, true);
  } else {
    skipped += w.x;
  }
  if (w.y > 0.02) {
    tint += w.y * scaledSample(rockTexture, p.zx, dpdx.zx, dpdy.zx, RockTile, true);
  } else {
    skipped += w.y;
  }
  if (w.z > 0.02) {
    tint += w.z * scaledSample(rockTexture, p.xy, dpdx.xy, dpdy.xy, RockTile, true);
  } else {
    skipped += w.z;
  }
  return tint / (t.rockMean * (1.0 - skipped));
}

// Snow sparkle: tiny ice facets (one cell in four, 3 cm across, each tilted
// at random) catching the sun towards the eye; gone once the cells are
// smaller than a pixel.
fn snowSparkle(p: vec3f, n: vec3f, toEye: vec3f, pixel: f32) -> f32 {
  let shows = 1.0 - smoothstep(0.008, 0.025, pixel);
  if (shows <= 0.0) {
    return 0.0;
  }
  let c = vec3i(floor(p * 32.0)) & vec3i(8191);
  if (grassHash(c, 21) < 0.75) {
    return 0.0;
  }
  let facet = normalize(n + (vec3f(grassHash(c, 22), grassHash(c, 23), grassHash(c, 24)) - 0.5) * 0.7);
  return pow(max(dot(reflect(-scene.toSun, facet), toEye), 0.0), 300.0) * 4.0 * shows;
}`;

/** Colours and lighting of the land and sea, shared by the rings and the globe. */
const LandColourWGSL = `
${GrassDetailWGSL}

// The sky as the water mirrors it, in direction 'dir': paler towards the
// horizon, coloured like the sunlight (orange when it's low), dark at night.
fn skyMirrored(dir: vec3f, up: vec3f, sunColor: vec3f, daylight: f32) -> vec3f {
  let rise = max(dot(dir, up), 0.0);
  let day = mix(vec3f(0.60, 0.72, 0.86), vec3f(0.20, 0.38, 0.74), sqrt(rise));
  return day * mix(vec3f(1.0), sunColor, 0.6) * daylight + vec3f(0.01, 0.015, 0.03);
}

// The waves at p (metres from the planet's centre, wrapped by
// GrassPeriod): value noise at three sizes, each in two layers drifting
// different ways (shifting by whole GrassPeriods, so the wrap is exact), so
// the crests cross and change. Sizes too small for the pixel are left out.
// Returns the height's gradient (xyz, per metre) and how much of the waves
// are left out (w: 'calm', 0 all there, 1 none).
fn waves(p: vec3f, time: f32, pixel: f32) -> vec4f {
  var gradient = vec3f(0.0);
  var calm = 0.0;
  var size = 16.0;
  for (var i = 0; i < 3; i++) {
    let shows = 1.0 - smoothstep(0.15 * size, 0.4 * size, pixel);
    let share = select(select(0.15, 0.35, i == 1), 0.5, i == 0);
    calm += share * (1.0 - shows);
    if (shows > 0.0) {
      let speed = 0.6 * sqrt(size);   // bigger waves travel faster
      let a = vec3f(1.0, 0.0, 1.0) * fract(time * speed / GrassPeriod) * GrassPeriod;
      let b = vec3f(0.0, 1.0, -1.0) * fract(time * speed * 0.8 / GrassPeriod) * GrassPeriod;
      let n = grassNoiseGrad(p + a, size, 40 + i).yzw + grassNoiseGrad(p - b, size, 43 + i).yzw;
      gradient += n * size * 0.05 * shows;
    }
    size *= 0.25;
  }
  return vec4f(gradient, calm);
}

// The sea or a lake at a point 'depth' metres deep: its body darker the
// deeper (the sand showing through in the shallows), mirroring the sky more
// at a slant (Fresnel), with the sun glinting off the waves, and surf
// breaking along the shore. 'bottom': the lit sand under it.
fn waterSurface(depth: f32, up: vec3f, toEye: vec3f, sunColor: vec3f, ambient: vec3f, moonColor: vec3f, toMoon: vec3f, daylight: f32,
    bottom: vec3f, detail: bool, p: vec3f, pixel: f32, time: f32) -> vec3f {
  var n = up;
  var calm = 1.0;
  if (detail) {
    // Tilted by the waves' slope: their height's gradient along the surface.
    let w = waves(p, time, pixel);
    calm = w.w;
    n = normalize(up - (w.xyz - up * dot(w.xyz, up)));
  }
  // Clear water over sand: the bottom fades into the deep colour.
  let deep = mix(vec3f(0.05, 0.20, 0.26), vec3f(0.015, 0.06, 0.13), clamp(depth / 40.0, 0.0, 1.0));
  let lightOn = ambient + 0.78 * (sunColor * max(dot(up, scene.toSun), 0.0) + moonColor * max(dot(up, toMoon), 0.0));
  let body = mix(deep * lightOn, bottom * vec3f(0.7, 0.85, 0.85), exp(-depth / 1.6));
  // Mirroring the sky: little looking down into it, nearly all at a slant.
  let facing = max(dot(n, toEye), 0.0);
  let fresnel = 0.02 + 0.98 * pow(1.0 - facing, 5.0);
  let mirrored = reflect(-toEye, n);
  var colour = mix(body, skyMirrored(mirrored, up, sunColor, daylight), fresnel);
  // The sun on the waves: a tight glint on calm water close up, a broad
  // glitter where the waves are too small to see.
  let shininess = mix(600.0, 60.0, calm);
  let glint = pow(max(dot(mirrored, scene.toSun), 0.0), shininess) * shininess * 0.012;
  colour += sunColor * glint * (0.3 + 0.7 * fresnel) * step(0.0, dot(up, scene.toSun));
  // Surf: lines of foam running in to the shore, breaking up in patches.
  if (detail && depth < 1.6) {
    let patches = grassNoise(p, 4.0, 47);
    let lines = sin(depth * 7.0 - time * 1.6 + patches * 5.0);
    var foam = smoothstep(0.55, 0.95, lines) * (1.0 - smoothstep(0.3, 1.6, depth)) * smoothstep(0.3, 0.6, patches + 0.2);
    foam = max(foam, 1.0 - smoothstep(0.0, 0.25, depth)) * (1.0 - smoothstep(0.5, 2.0, pixel));
    colour = mix(colour, vec3f(0.9) * lightOn, foam * 0.8);
  }
  return colour;
}

// sunLight: the sun's light reaching this point, after the air (per colour).
// detail, grassPoint, dpdx, dpdy: whether to draw the grass detail
// (GrassDetailWGSL), where the point is for it, and how that changes across a pixel.
// soil: how much the ground shows soil instead of grass (under the 3D tussocks, near the player).
// canopyIn: how wooded it is here (0..1): the forest floor, shaded by the trees.
// waterTime: seconds, for the waves (see waterSurface).
// relief: about how far above the land around, metres (ridges +, hollows -);
// variety: broad patches of drier (+) and lusher (-) land, about -0.5..0.5.
fn litSurface(h: f32, n: vec3f, up: vec3f, toEye: vec3f, sunLight: vec3f, detail: bool, grassPoint: vec3f, dpdx: vec3f, dpdy: vec3f, soil: f32, canopyIn: f32, waterTime: f32,
    relief: f32, variety: f32) -> vec3f {
  let slope = 1.0 - dot(n, up);

  var sand = vec3f(0.76, 0.70, 0.50);
  // Drier on ridges and in some broad patches (yellower), lusher in hollows (deeper green).
  let dryness = clamp(variety * 1.4 + relief / 50.0, -0.6, 0.8);
  var meadow = mix(vec3f(0.27, 0.45, 0.20), select(vec3f(0.17, 0.38, 0.15), vec3f(0.42, 0.47, 0.22), dryness > 0.0), abs(dryness));
  let forest = vec3f(0.16, 0.30, 0.14) * (1.0 - 0.25 * variety);
  var rock = vec3f(0.42, 0.38, 0.35);
  var snow = vec3f(0.94, 0.95, 0.98);
  // Grass wherever the land is green, as GrassRenderer grows tussocks:
  // above the beach, below the snow, not so steep it's rock.
  let grassy = smoothstep(1.5, 3.0, h) * (1.0 - smoothstep(185.0, 215.0, h)) * (1.0 - smoothstep(0.3, 0.42, slope));
  if (grassy > 0.0 && detail) {
    meadow *= mix(vec3f(1.0), grassDetail(grassPoint, dpdx, dpdy, up), grassy);
  }
  // The season's colour, near and far, as the 3D grass and its cards.
  meadow *= mix(vec3f(1.0), t.grassSeason, grassy);
  let pixel = max(length(dpdx), length(dpdy));
  let sandy = 1.0 - smoothstep(0.6, 2.5, h);
  let rocky = smoothstep(0.25, 0.45, slope);
  // The snow line: higher or lower from place to place, and lower on flat
  // ground (where snow settles) than on slopes; never below 210 m, so it
  // doesn't bury the 3D grass (which stops at 200 m).
  var snowLine = 215.0;
  // (It's never below 210 m, less the blend: no need to work it out lower down.)
  if (detail && h > 180.0) {
    snowLine = max(210.0, 230.0 + (grassNoise(grassPoint, 64.0, 7) - 0.5) * 60.0 + (slope - 0.12) * 80.0);
  }
  let snowy = smoothstep(snowLine - 25.0, snowLine + 25.0, h) * (1.0 - smoothstep(0.35, 0.6, slope));
  if (detail) {
    // Sand: ripples and grains; darker where the sea has just left it wet.
    if (sandy > 0.0) {
      sand *= mix(vec3f(1.0), groundTint(sandTexture, t.sandMean, SandTile, grassPoint, dpdx, dpdy, up, false), 0.85);
    }
    sand = mix(sand, sand * vec3f(0.66, 0.62, 0.6), 1.0 - smoothstep(0.15, 1.1, h));
    // Rock: weathered stone, cracks and lichen; in strata, bands of
    // slightly different stone a few metres deep.
    if (rocky > 0.0) {
      rock *= rockTint(grassPoint, dpdx, dpdy, n);
      let strata = sin(h * 0.7 + grassNoise(grassPoint, 32.0, 8) * 6.0) * sin(h * 0.23 + 1.7);
      rock *= mix(vec3f(0.93, 0.93, 0.95), vec3f(1.07, 1.01, 0.93), 0.5 + 0.5 * strata);
    }
    if (snowy > 0.0) {
      snow *= groundTint(snowTexture, t.snowMean, SnowTile, grassPoint, dpdx, dpdy, up, false);
    }
  }
  var land = mix(sand, meadow, 1.0 - sandy);
  land = mix(land, forest, smoothstep(40.0, 90.0, h) * 0.8);
  // Close to the player, the 3D tussocks are the grass: between them, soil and thatch.
  if (soil > 0.0 && grassy > 0.0) {
    land = mix(land, soilDetail(grassPoint, dpdx, dpdy, up), soil * grassy);
  }
  // Under the woods: leaf litter and moss, darker and browner than the open grass.
  let canopy = canopyIn * (1.0 - rocky);
  land = mix(land, vec3f(0.16, 0.2, 0.1), canopy * 0.45);
  land = mix(land, rock, rocky);
  land = mix(land, snow, snowy);
  // Hollows get less of the sky (darker), ridges more.
  land *= 1.0 + clamp(relief / 70.0, -0.3, 0.12);

  // Lit by the sun where it's up here (coloured by the air: orange when
  // low); by a faint moon (opposite) where it's night; and by the sky.
  let sunHeight = dot(up, scene.toSun);
  let sunColor = sunLight * 1.15;
  let night = 1.0 - smoothstep(-0.05, 0.1, sunHeight);
  let toMoon = normalize(-scene.toSun + up * max(0.0, 0.4 + sunHeight));
  let moonColor = vec3f(0.4, 0.48, 0.68) * night;
  let daylight = smoothstep(-0.12, 0.12, sunHeight);
  let ambient = vec3f(0.12 + 0.14 * daylight, 0.15 + 0.18 * daylight, 0.25 + 0.24 * daylight);

  let light = ambient + 0.78 * (sunColor * max(dot(n, scene.toSun), 0.0) + moonColor * max(dot(n, toMoon), 0.0));
  // ... and in the trees' shade: less sun reaches it.
  var litLand = land * mix(light, ambient + 0.78 * 0.35 * sunColor * max(dot(n, scene.toSun), 0.0), canopy * 0.6);
  // Snow sparkles in the sun.
  if (detail && snowy > 0.0) {
    litLand += sunColor * snowSparkle(grassPoint, n, toEye, pixel) * snowy * daylight;
  }
  var litWater = vec3f(0.0);
  if (h < 0.4) {
    litWater = waterSurface(-h, up, toEye, sunColor, ambient, moonColor, toMoon, daylight, sand * light, detail, grassPoint, pixel, waterTime);
  }

  // A soft shoreline over a fraction of a metre, so the coast doesn't
  // flicker between water and land colours as it shifts by part of a pixel.
  return mix(litWater, litLand, smoothstep(-0.4, 0.4, h));
}`;

const ringShader = `
${SceneWGSL}
${TerrainBindingsWGSL}
${ChartWGSL}
${LogDepthWGSL}
${AtmosphereWGSL}
${ToneMapWGSL}
${WoodsWGSL}
${LandColourWGSL}

struct RingOut {
  @builtin(position) position: vec4f,
  @location(0) fromCamera: vec3f,
  @location(1) normal: vec3f,
  @location(2) up: vec3f,
  @location(3) chart: vec2f,
  @location(4) land: f32,
  @location(5) relief: f32,    // about how far above (+) or below (-) the land around: ridges and hollows (see terrainHeightAndRelief)
  @location(6) variety: f32,   // broad patches of lusher and drier land, about -0.5..0.5
  // The air between the camera and this point: light it scatters towards the
  // camera, and how much of the point's own light gets through; and the
  // sunlight reaching the point (reddened by the air it came through).
  @location(7) inscatter: vec3f,
  @location(8) transmittance: vec3f,
  @location(9) sunLight: vec3f,
  // The point from the planet's centre, less a whole number of GrassPeriods:
  // the grass detail repeats every GrassPeriod, so it's the same pattern
  // whichever anchor the chart has; and it's measured from the camera's own
  // (t.eyeGrassPoint), so it's precise close up, where the blades show.
  @location(10) grassPoint: vec3f,
};

// index: grid index of this vertex within a ring, 0..RingCells on each axis.
@vertex fn vs(@location(0) index: vec2f) -> RingOut {
  var w = t.ringOrigin + index * t.ringSpacing;

  // How far this vertex has blended into the next, coarser ring (0..1), by
  // its square distance from the camera on the chart: continuous as it moves.
  let fromCamera = abs(w - t.camera);
  let blend = clamp((max(fromCamera.x, fromCamera.y) - t.blendStart) / (t.blendEnd - t.blendStart), 0.0, 1.0);

  // Odd vertices slide onto their even neighbour, which is a vertex of the
  // coarser ring; at blend 1 this ring's surface is the coarser ring's.
  w -= fract(index * 0.5) * 2.0 * t.ringSpacing * blend;
  // Detail fades towards the coarser ring's level too.
  let detail = t.ringSpacing * (1.0 + blend);

  // The broad parts of the height once, shared by the point and its neighbours.
  let s = surfaceFromChart(w);
  let broad = terrainBroad(scene.anchorBase, scene.anchorFraction + s.offset, detail);
  let here = terrainHeightAndRelief(broad, scene.anchorBase, scene.anchorFraction + s.offset, detail);
  let land = here.height;
  let x = landAtWith(broad, w + vec2f(detail, 0.0), detail);
  let z = landAtWith(broad, w + vec2f(0.0, detail), detail);

  let water = land < SeaLevel;
  let height = max(land, SeaLevel);
  let position = s.offset + s.up * height;
  // The normal from the neighbours (forward differences).
  let alongX = (x.offset + x.up * x.height) - (s.offset + s.up * land);
  let alongZ = (z.offset + z.up * z.height) - (s.offset + s.up * land);
  var normal = normalize(cross(alongZ, alongX));
  if (dot(normal, s.up) < 0.0) {
    normal = -normal;
  }

  var out: RingOut;
  out.land = land;
  out.relief = here.relief;
  out.variety = fractalNoise(scene.anchorBase, scene.anchorFraction + s.offset, 1024.0, 1, 81, detail);
  out.up = s.up;
  out.normal = select(normal, s.up, water);
  out.chart = w;
  out.grassPoint = t.eyeGrassPoint + scene.anchorFromCamera + position;
  out.fromCamera = scene.anchorFromCamera + position;
  // Per vertex, not per pixel: the air changes slowly across the land.
  let dist = length(out.fromCamera);
  let air = scattering(out.fromCamera / dist, dist, 5);
  out.inscatter = air.inscatter;
  out.transmittance = air.transmittance;
  out.sunLight = sunTransmittance(scene.radius + height, s.up);
  out.position = logDepth(scene.viewProjection * vec4f(out.fromCamera, 1.0));
  return out;
}

@fragment fn fs(in: RingOut) -> @location(0) vec4f {
  // Derivatives first, while every pixel of the quad is still running.
  let dpdxGrass = dpdx(in.grassPoint);
  let dpdyGrass = dpdy(in.grassPoint);

  let n = normalize(in.normal);
  let up = normalize(in.up);
  let toEye = normalize(-in.fromCamera);
  var soil = 0.0;
  if (t.soilReach.y > 0.0) {
    soil = 1.0 - smoothstep(t.soilReach.x, t.soilReach.y, length(in.fromCamera - t.soilCentre));
  }
  // The woods' shade on the ground under them (where TreeCards puts trees: see WoodsWGSL).
  let canopy = wooded(in.chart) * forestLand(in.land);
  let lit = litSurface(in.land, n, up, toEye, in.sunLight, true, in.grassPoint, dpdxGrass, dpdyGrass, soil, canopy, t.waterTime, in.relief, in.variety);
  // Seen through the air: dimmed, and with the air's own light added.
  return vec4f(lit * in.transmittance + toneMap(in.inscatter), 1.0);
}`;

// The globe: a coarse sphere for the view from far out, coloured from the
// terrain noise per vertex (cheap: under twenty thousand vertices).
const globeShader = `
${SceneWGSL}
${TerrainBindingsWGSL}
${TerrainNoiseWGSL}
${LogDepthWGSL}
${AtmosphereWGSL}
${ToneMapWGSL}
${LandColourWGSL}

struct GlobeOut {
  @builtin(position) position: vec4f,
  @location(0) fromCamera: vec3f,
  @location(1) up: vec3f,
  @location(2) land: f32,
  @location(3) inscatter: vec3f,
  @location(4) transmittance: vec3f,
  @location(5) sunLight: vec3f,
};

// direction: unit vector from the centre.
@vertex fn vs(@location(0) direction: vec3f) -> GlobeOut {
  let surface = direction * scene.radius;
  let base = floor(surface + 0.5);
  let land = terrainHeight(base, surface - base, 60000.0);
  var out: GlobeOut;
  out.land = land;
  out.up = direction;
  // A little below sea level, so the rings (on top) always win where both are drawn.
  out.fromCamera = scene.centreFromCamera + direction * (scene.radius + max(land, 0.0) * 30.0 - 4000.0);
  // The air on the way, measured to the surface (just above the globe's lowered sphere).
  let dist = length(out.fromCamera);
  let air = scattering(out.fromCamera / dist, dist, 6);
  out.inscatter = air.inscatter;
  out.transmittance = air.transmittance;
  out.sunLight = sunTransmittance(scene.radius, direction);
  out.position = logDepth(scene.viewProjection * vec4f(out.fromCamera, 1.0));
  return out;
}

@fragment fn fs(in: GlobeOut) -> @location(0) vec4f {
  let up = normalize(in.up);
  let toEye = normalize(-in.fromCamera);
  let lit = litSurface(in.land, up, up, toEye, in.sunLight, false, vec3f(0.0), vec3f(0.0), vec3f(0.0), 0.0, 0.0, 0.0, 0.0, 0.0);
  return vec4f(lit * in.transmittance + toneMap(in.inscatter), 1.0);
}`;

/** The shaders' text, for checking they compile. */
export const TerrainShaders = { ring: ringShader, globe: globeShader };

/**
 * The planet's surface around the camera, drawn as rings on a chart (see
 * the notes at the top of this file), plus a coarse globe from far out.
 * Heights and colours are computed on the GPU from TerrainNoise.
 */
export default class TerrainRenderer {
  private readonly gpu: GraphicsDevice;
  private readonly ringPipeline: GPURenderPipeline;
  private readonly globePipeline: GPURenderPipeline;
  /** Group 1: the terrain's uniforms (dynamic offset), textures and sampler. */
  private readonly bindGroup: GPUBindGroup;
  /** Blades for the grassy ground (see GrassDetailWGSL). */
  private readonly grassTexture: GrassTexture;
  private readonly meadowTexture: GrassTexture;
  private readonly soilTexture: GrassTexture;
  /** Detail for the sand, rock and snow (see TerrainTextures). */
  private readonly sandTexture: DetailTexture;
  private readonly rockTexture: DetailTexture;
  private readonly snowTexture: DetailTexture;
  private readonly gridVertices: GPUBuffer;
  private readonly gridIndices: GPUBuffer;
  /**
   * Where each ring's triangles are in gridIndices, block by block (see
   * BlockCells): for the whole grid, then for each of the nine places the
   * hole can be (see the constructor). Blocks in row order, so a run of
   * blocks on screen is one draw.
   */
  private readonly ringTriangles: { first: number, count: number }[][];
  private readonly globeVertices: GPUBuffer;
  private readonly globeIndices: GPUBuffer;
  private readonly globeIndexCount: number;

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
  get Chart(): Chart {
    return { Anchor: this.anchor as ReadonlyVec3, AxisX: this.axisX as ReadonlyVec3, AxisZ: this.axisZ as ReadonlyVec3, Version: this.ChartVersion };
  }

  constructor(gpu: GraphicsDevice) {
    this.gpu = gpu;
    const device = gpu.Device;
    this.grassTexture = CreateGrassTexture(gpu);
    this.meadowTexture = CreateMeadowTexture(gpu);
    this.soilTexture = CreateSoilTexture(gpu);
    this.sandTexture = CreateSandTexture(gpu);
    this.rockTexture = CreateRockTexture(gpu);
    this.snowTexture = CreateSnowTexture(gpu);

    const texture = (binding: number): GPUBindGroupLayoutEntry => ({ binding, visibility: GPUShaderStage.FRAGMENT, texture: {} });
    const layout = device.createBindGroupLayout({
      label: 'terrain',
      entries: [
        UniformRing.LayoutEntry(0, GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT),
        texture(1), texture(2), texture(3), texture(4), texture(5), texture(6),
        { binding: 7, visibility: GPUShaderStage.FRAGMENT, sampler: {} },
      ],
    });
    this.bindGroup = device.createBindGroup({
      label: 'terrain',
      layout,
      entries: [
        gpu.Uniforms.Binding(0, Terrain.Size),
        ...[this.grassTexture, this.meadowTexture, this.soilTexture, this.sandTexture, this.rockTexture, this.snowTexture]
          .map((t, i) => ({ binding: i + 1, resource: t.Texture.createView() })),
        { binding: 7, resource: DetailSampler(gpu) },
      ],
    });
    const pipelineLayout = device.createPipelineLayout({ label: 'terrain', bindGroupLayouts: [SceneLayout(gpu), layout] });
    const targets = gpu.FrameTargets();
    const pipeline = (label: string, code: string, buffer: GPUVertexBufferLayout) => {
      const module = gpu.CreateShaderModule(code, label);
      return device.createRenderPipeline({
        label,
        layout: pipelineLayout,
        vertex: { module, entryPoint: 'vs', buffers: [buffer] },
        fragment: { module, entryPoint: 'fs', targets: targets.targets },
        // Both are wound counter-clockwise seen from outside the planet.
        primitive: { topology: 'triangle-list', cullMode: 'back', frontFace: 'ccw' },
        depthStencil: targets.depthStencil,
        multisample: targets.multisample,
      });
    };
    this.ringPipeline = pipeline('terrain rings', ringShader, { arrayStride: 8, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x2' }] });
    this.globePipeline = pipeline('terrain globe', globeShader, { arrayStride: 12, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }] });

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
    const triangles: number[] = [];
    this.ringTriangles = [];
    const addGrid = (holeI: number, holeJ: number, hole: boolean) => {
      const blocks: { first: number, count: number }[] = [];
      for (let bj = 0; bj < BlocksPerSide; bj++)
        for (let bi = 0; bi < BlocksPerSide; bi++) {
          const first = triangles.length;
          for (let j = bj * BlockCells; j < (bj + 1) * BlockCells; j++)
            for (let i = bi * BlockCells; i < (bi + 1) * BlockCells; i++) {
              if (hole && i >= holeI && i < holeI + cellsHole && j >= holeJ && j < holeJ + cellsHole)
                continue;
              const a = j * side + i, b = a + 1, c = a + side, d = c + 1;
              // Counter-clockwise seen from above (the chart's axes are east and south).
              triangles.push(a, c, b, b, c, d);
            }
          blocks.push({ first, count: triangles.length - first });
        }
      this.ringTriangles.push(blocks);
    };
    addGrid(0, 0, false);
    for (let dj = -1; dj <= 1; dj++)
      for (let di = -1; di <= 1; di++)
        addGrid(RingCells / 4 + di, RingCells / 4 + dj, true);
    this.gridVertices = gpu.CreateBuffer(indices2d, GPUBufferUsage.VERTEX, 'terrain grid');
    this.gridIndices = gpu.CreateBuffer(new Uint16Array(triangles), GPUBufferUsage.INDEX, 'terrain grid indices');

    // The globe: a latitude-longitude sphere of unit directions.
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
    this.globeVertices = gpu.CreateBuffer(directions, GPUBufferUsage.VERTEX, 'terrain globe');
    this.globeIndices = gpu.CreateBuffer(globeTriangles, GPUBufferUsage.INDEX, 'terrain globe indices');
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

  /**
   * Keeps the chart (see Chart) up to date for a camera at `eye`. Call it
   * each frame before WriteScene (which puts the chart in the scene's
   * uniforms), with the same eye.
   */
  UpdateChart(eye: ReadonlyVec3) {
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
   * Draws the planet's surface for a camera at `eye` (world position,
   * doubles), into the frame pass. The chart must already be up to date
   * for this eye (UpdateChart, before the scene was written): the scene's
   * uniforms carry it, so it can't move here.
   * @param scene This frame's scene uniforms (camera, sun, chart: see Scene).
   * @param _dayNight The time of day (its light is in the scene's uniforms).
   * @param soil Where the ground shows soil instead of grass (under the 3D
   *   tussocks round the player: see GrassRenderer.SoilReach), if anywhere.
   */
  Draw(scene: SceneBinding, eye: ReadonlyVec3, _dayNight: DayNight,
    soil: { Centre: ReadonlyVec3, Reach: readonly [number, number] } | null = null) {
    const height = Math.max(0, HeightAboveGround(eye));
    const [firstRing, lastRing] = RingsFor(height);
    const cameraUp = UpAt(eye);

    // The camera on the chart: where the line from the centre through it meets the plane.
    const a = this.anchor;
    const along = vec3.dot(cameraUp, a);
    const camera = [Radius * vec3.dot(cameraUp, this.axisX) / along, Radius * vec3.dot(cameraUp, this.axisZ) / along];

    // What every draw shares: written into each one's uniforms (all of them, every time).
    // The camera from the centre, less whole GrassPeriods (in doubles, so exact).
    const wrap = (x: number) => ((x % GrassPeriod) + GrassPeriod) % GrassPeriod;
    const shared = {
      camera,
      eyeGrassPoint: [wrap(eye[0] - Centre[0]), wrap(eye[1] - Centre[1]), wrap(eye[2] - Centre[2])],
      soilCentre: soil ? [soil.Centre[0] - eye[0], soil.Centre[1] - eye[1], soil.Centre[2] - eye[2]] : [0, 0, 0],
      soilReach: soil ? soil.Reach : [0, 0],
      // Wrapped every few hours (the waves jump once then), so it keeps a float's precision.
      waterTime: (performance.now() / 1000) % 10000,
      grassSeason: this.GrassSeason,
      grassMean: this.grassTexture.Mean,
      meadowMean: this.meadowTexture.Mean,
      sandMean: this.sandTexture.Mean,
      rockMean: this.rockTexture.Mean,
      snowMean: this.snowTexture.Mean,
    };
    const uniforms = (ring: { ringOrigin: number[], ringSpacing: number, blendStart: number, blendEnd: number }) => {
      const { offset, data } = this.gpu.Uniforms.Alloc(Terrain.Size);
      Terrain.Write(data, { ...shared, ...ring });
      return offset;
    };

    const pass = this.gpu.Pass;
    pass.setBindGroup(0, scene.group, [scene.offset]);

    // Draw the globe first when far out; the rings go over it.
    if (height > GlobeHeight) {
      pass.setPipeline(this.globePipeline);
      pass.setBindGroup(1, this.bindGroup, [uniforms({ ringOrigin: [0, 0], ringSpacing: 0, blendStart: 0, blendEnd: 0 })]);
      pass.setVertexBuffer(0, this.globeVertices);
      pass.setIndexBuffer(this.globeIndices, 'uint16');
      pass.drawIndexed(this.globeIndexCount);
    }

    pass.setPipeline(this.ringPipeline);
    pass.setVertexBuffer(0, this.gridVertices);
    pass.setIndexBuffer(this.gridIndices, 'uint16');
    // The centre of the ring just drawn: the hole in the next.
    let inner: [number, number] | null = null;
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
      pass.setBindGroup(1, this.bindGroup, [uniforms({
        ringOrigin: [cx - halfSize, cz - halfSize],
        ringSpacing: spacing,
        blendStart,
        blendEnd: ring < lastRing ? blendEnd : 2e12,
      })]);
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
        if (blocks[b].count && this.blockOnScreen(scene.viewProjection, eye, x0 - spacing, z0 - spacing, x0 + blockSize + spacing, z0 + blockSize + spacing)) {
          if (count && first + count !== blocks[b].first) {
            pass.drawIndexed(count, 1, first);
            count = 0;
          }
          if (!count)
            first = blocks[b].first;
          count += blocks[b].count;
        }
      }
      if (count)
        pass.drawIndexed(count, 1, first);
      inner = [cx, cz];
    }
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
    if (cz < 0) out |= 16;
    outside &= out;
    if (!outside)
      return true;
  }
  return false;
}

/** Vertical field of view, radians. */
export const FieldOfView = Math.PI / 3.2;

/** The farthest anything is drawn from `eye`: past the planet's far side. */
export function FarDistance(eye: ReadonlyVec3) {
  return DistanceFromCentre(eye) + Radius * 1.1;
}

/**
 * A camera-relative perspective projection, with WebGPU's clip depth 0..1.
 * Depth is logarithmic in the shaders (LogDepthWGSL), so the near and far
 * planes only bound what's drawn: near is small enough for the ship 20 m
 * away (closer on foot), far reaches past the planet.
 */
export function TerrainProjection(out: mat4, aspect: number, eye: ReadonlyVec3, near = 0.5) {
  return mat4.perspectiveZO(out, FieldOfView, aspect, near, FarDistance(eye));
}
