/**
 * Terrain height on the planet, defined twice with the same maths: as
 * TypeScript for the CPU (the ground under the ship) and as GLSL for the GPU
 * (which draws the land). Both hash integer lattice points with a 32-bit
 * integer hash (identical in GLSL's uint and JavaScript's Math.imul).
 *
 * Height is a function of the point on the planet's surface, in metres from
 * the planet's centre: 3D noise, so it wraps the sphere with no seams.
 *
 * Precision: the surface is millions of metres from the centre, beyond what
 * a GPU float can hold to the metre. So every noise scale is a power of two
 * metres, and the GLSL takes the point as a whole number of metres (`base`,
 * exact in a float below 2^24) plus a small `offset`: scaling the whole
 * metres by a power of two is exact, so lattice cells and the position
 * within them come out exact too, on any part of the planet.
 *
 * The landscape: continents and oceans at the planet's scale; broad rolling
 * hills; ridged mountain ranges where the land is high, winding (their
 * lattice bent by coarser noise) and higher in some places than others;
 * sea level at 0.
 */

/** Height of the sea surface. Terrain below it is drawn as water. */
export const SeaLevel = 0;

/** Cell sizes of the noise layers' first octaves, in metres (powers of two; see above). */
const PlanetScale = 2 ** 21;    // continents and oceans, ~2,000 km
/** Seed of the continents: chosen so the start (the origin) is on land, near a coast. */
const PlanetSeed = 17;
const RegionScale = 2 ** 11;    // ~2 km: lowlands and highlands
const HillScale = 2 ** 9;
const RidgeScale = 2 ** 10;
/** The mountains' ridges are bent by noise this coarse, up to WarpMetres each way, so they wind instead of lining up with the lattice. */
const WarpScale = 2 ** 12;
const WarpMetres = 900;
/** Ranges rise and fall over this distance: some low and rounded, some high and jagged. */
const RangeScale = 2 ** 13;
/**
 * The great ranges: in belts some tens of kilometres across (where a noise
 * this coarse is high), massifs of broad ridges this wide rise up to
 * MassifMetres above the hills, kilometres high, snow-capped.
 */
const BeltScale = 2 ** 16;
const MassifScale = 2 ** 12;
const MassifMetres = 2400;
/** Seed of the great ranges: chosen so the start is in gentle country, with a range in sight (some tens of kilometres off). */
const BeltSeed = 153;

// lowbias32 integer hash by Chris Wellons (public domain).
function hash32(x: number) {
  x ^= x >>> 16;
  x = Math.imul(x, 0x7feb352d);
  x ^= x >>> 15;
  x = Math.imul(x, 0x846ca68b);
  x ^= x >>> 16;
  return x >>> 0;
}

/** Pseudo-random value in [0, 1) for an integer lattice point and seed. */
function latticeValue(ix: number, iy: number, iz: number, seed: number) {
  const h = hash32((iz | 0) + Math.imul(seed, 0x9e3779b9));
  return hash32((ix | 0) + Math.imul(hash32((iy | 0) + Math.imul(h, 0x85ebca6b)), 0x27d4eb2d)) / 4294967296;
}

const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Smooth 3D value noise in [0, 1), quintic-interpolated between lattice points. */
function valueNoise(x: number, y: number, z: number, seed: number) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const u = fade(x - ix), v = fade(y - iy), w = fade(z - iz);
  const c = (dx: number, dy: number, dz: number) => latticeValue(ix + dx, iy + dy, iz + dz, seed);
  return lerp(
    lerp(lerp(c(0, 0, 0), c(1, 0, 0), u), lerp(c(0, 1, 0), c(1, 1, 0), u), v),
    lerp(lerp(c(0, 0, 1), c(1, 0, 1), u), lerp(c(0, 1, 1), c(1, 1, 1), u), v), w);
}

/** Each octave's lattice is shifted by this many cells times its index, so octaves don't line up. */
const OctaveShift = [0.37, 0.61, 0.13];

/** How much of an octave whose cells are `cell` metres shows when sampled every `spacing` metres (0: all of every octave). As the shaders' octaveFade. */
const octaveFade = (cell: number, spacing: number) => {
  const t = Math.min(Math.max((spacing / cell - 0.25) / 0.25, 0), 1);
  return 1 - t * t * (3 - 2 * t);
};

/** Fractal sum of value noise at surface point (x, y, z), roughly in [-1, 1]; without detail finer than `spacing` metres can show (as the shaders'). */
function fractalNoise(x: number, y: number, z: number, scale: number, octaves: number, seed: number, spacing = 0) {
  let sum = 0, amplitude = 0.5, f = 1 / scale, cell = scale;
  for (let i = 0; i < octaves && spacing < cell * 0.5; i++) {
    sum += (valueNoise(x * f + OctaveShift[0] * i, y * f + OctaveShift[1] * i, z * f + OctaveShift[2] * i, seed + i) * 2 - 1) * amplitude * octaveFade(cell, spacing);
    amplitude *= 0.5;
    f *= 2;
    cell *= 0.5;
  }
  return sum / (1 - 2 ** -octaves);
}

/**
 * What a ridged octave comes to on average, `m` octaves after one whose
 * weight was `weight` (m = 0: that octave itself): measured (Monte Carlo
 * over valueNoise), at weight 1 and at 0.25, and between them by weight.
 * The octaves too fine for the spacing stand in at that: so the land seen
 * from afar is as high as the land it stands for is on average, not only
 * its broad shape (the ridges are all above 0: leaving them out would
 * sink the mountains, and the land round them, from afar).
 */
const RidgedMeans = [[0.5, 0.5], [0.3358, 0.3754], [0.2355, 0.2814], [0.1687, 0.2111], [0.1221, 0.1587], [0.0893, 0.119], [0.0652, 0.089], [0.048, 0.0665]];
const ridgedMean = (m: number, weight: number) => weight * (RidgedMeans[m][0] + (RidgedMeans[m][1] - RidgedMeans[m][0]) * (1 - weight) / 0.75);

/** valueNoise's variance (as -1..1): measured. */
const NoiseVariance = 0.1607;
/**
 * How much (a standard deviation) of fractalNoise(…, scale, octaves, …)
 * sampled every `spacing` metres doesn't show: its octaves too fine for
 * that (octaveFade), each about 0 on average but some way either side.
 */
function unshownSpread(scale: number, octaves: number, spacing: number) {
  let variance = 0, amplitude = 0.5, cell = scale;
  for (let i = 0; i < octaves; i++) {
    const hidden = (1 - (spacing < cell * 0.5 ? octaveFade(cell, spacing) : 0)) * amplitude;
    variance += hidden * hidden;
    amplitude *= 0.5;
    cell *= 0.5;
  }
  return Math.sqrt(variance * NoiseVariance) / (1 - 2 ** -octaves);
}
/**
 * How much of the mountains show where the land is `land` (the continents
 * and regions: about -1..1), squared; on average over what of it doesn't
 * show (`spread`, as unshownSpread: three points, Gauss–Hermite), so the
 * mountains from afar are as much as they are on average there, not only
 * where the broad land alone would have them.
 */
function mountainMask(land: number, spread: number) {
  const at = (l: number) => { const t = Math.min(Math.max((l - 0.05) * 3, 0), 1); return t * t; };
  if (spread <= 0)
    return at(land);
  const d = Math.sqrt(3) * spread;
  return (4 * at(land) + at(land - d) + at(land + d)) / 6;
}

/** Ridged noise in [0, 1]: sharp crests where the noise crosses zero. (Sampled every `spacing` metres: the octaves finer than that as they are on average, ridgedMean.) */
function ridgedNoise(x: number, y: number, z: number, scale: number, octaves: number, seed: number, spacing = 0) {
  let sum = 0, amplitude = 0.5, weight = 1, f = 1 / scale, cell = scale, i = 0;
  for (; i < octaves && spacing < cell * 0.5; i++) {
    let n = 1 - Math.abs(valueNoise(x * f + OctaveShift[0] * i, y * f + OctaveShift[1] * i, z * f + OctaveShift[2] * i, seed + i) * 2 - 1);
    n *= n * weight;
    const shown = octaveFade(cell, spacing);
    sum += (n * shown + ridgedMean(0, weight) * (1 - shown)) * amplitude;
    weight = Math.min(Math.max(n * 1.5, 0), 1);
    amplitude *= 0.5;
    f *= 2;
    cell *= 0.5;
  }
  for (let m = 0; i < octaves; i++, m++) {
    sum += ridgedMean(m, weight) * amplitude;
    amplitude *= 0.5;
  }
  return sum / (1 - 2 ** -octaves);
}

/**
 * Height of the land (before sea level), in metres, at a point on the
 * planet's surface given in metres from the planet's centre; with
 * `spacing`, without the detail finer than that many metres can show (as
 * the shaders' terrainHeight).
 */
export function TerrainHeight(x: number, y: number, z: number, spacing = 0): number {
  const planet = fractalNoise(x, y, z, PlanetScale, 6, PlanetSeed, spacing);
  const region = fractalNoise(x, y, z, RegionScale, 3, 11, spacing);
  const hills = fractalNoise(x, y, z, HillScale, 6, 23, spacing);
  const land = planet * 2.2 + region * 0.5;
  const mask = mountainMask(land, Math.hypot(2.2 * unshownSpread(PlanetScale, 6, spacing), 0.5 * unshownSpread(RegionScale, 3, spacing)));
  const range = mountainRange(fractalNoise(x, y, z, RangeScale, 1, 71, spacing));
  const belt = meanBelt(fractalNoise(x, y, z, BeltScale, 2, BeltSeed, spacing), unshownSpread(BeltScale, 2, spacing));
  let mountains = 0, massif = 0;
  if (mask > 0) {
    const wx = fractalNoise(x, y, z, WarpScale, 1, 61, spacing) * WarpMetres;
    const wy = fractalNoise(x, y, z, WarpScale, 1, 64, spacing) * WarpMetres;
    const wz = fractalNoise(x, y, z, WarpScale, 1, 67, spacing) * WarpMetres;
    mountains = ridgedNoise(x + wx, y + wy, z + wz, RidgeScale, 6, 41, spacing);
    if (belt > 0)
      massif = ridgedNoise(x + wx * 2, y + wy * 2, z + wz * 2, MassifScale, 7, 141, spacing);
  }
  return land * 120 + hills * 28 * (0.6 + 0.4 * range) + mask * mountains * 340 * range + mask * belt * massif * MassifMetres - 12;
}

/** Regions this wide are drier or wetter (Climate). */
const ClimateScale = 2 ** 16;
/**
 * The regions' bounds bent by this much, metres, over this wide (as the
 * mountains' ridges are): value noise's own lattice would otherwise show,
 * its regions' edges running square with it (the more as their colours
 * go over quickly from one to the next: ClimateTint).
 */
const ClimateWarpScale = 2 ** 17, ClimateWarp = 30000;

/**
 * How dry (+) or wet (-) the region round a surface point is, about -0.5..0.5:
 * the land's colour from afar and the grass's near (ClimateTint) go by it.
 * (TerrainHeights works out the same for the GPU, its fourth channel.)
 */
export function Climate(x: number, y: number, z: number, spacing = 0) {
  const wx = fractalNoise(x, y, z, ClimateWarpScale, 1, 95, spacing) * ClimateWarp;
  const wy = fractalNoise(x, y, z, ClimateWarpScale, 1, 96, spacing) * ClimateWarp;
  const wz = fractalNoise(x, y, z, ClimateWarpScale, 1, 97, spacing) * ClimateWarp;
  return fractalNoise(x + wx, y + wy, z + wz, ClimateScale, 3, 91, spacing);
}

/**
 * A smooth value about -1..1 over regions `scale` metres wide, at a
 * surface point: one of as many as wanted, by `seed` (Woods: each
 * species' range). (As the shaders' fractalNoise with one octave.)
 */
export function RegionNoise(x: number, y: number, z: number, scale: number, seed: number) {
  return fractalNoise(x, y, z, scale, 1, seed);
}

/** The bedrock varies over regions this wide (Bedrock). */
export const BedrockScale = 2 ** 13;
export const BedrockSeeds = [151, 157];

/**
 * The ground a surface point's soil comes from, two values about -0.5..0.5:
 * poorer (-) or richer (+), and more acid (-) or more lime-rich (+). (As the
 * shaders' fractalNoise with BedrockScale and BedrockSeeds: see Woods' SiteGLSL.)
 */
export function Bedrock(x: number, y: number, z: number): [number, number] {
  return [fractalNoise(x, y, z, BedrockScale, 2, BedrockSeeds[0]), fractalNoise(x, y, z, BedrockScale, 2, BedrockSeeds[1])];
}

/** The grass's colour in a region of `climate` (Climate), over its own: straw in dry regions, deeper green in wet. As ClimateGLSL's climateTint. */
export function ClimateTint(climate: number): [number, number, number] {
  const arid = Math.max(-1, Math.min(1, climate * 5));
  return [0, 1, 2].map((i) => {
    const base = GrassBase[i];
    const towards = arid > 0 ? base + (Steppe[i] - base) * arid * StrawShare : base + (Lush[i] - base) * -arid * 0.55;
    return towards / base;
  }) as [number, number, number];
}
/**
 * How much of a dry region's grass is straw (dead, and so the same all
 * year): the share its colour goes over to the straw's (ClimateTint).
 * Only the rest, the live grass, turns with the season; so its tint over
 * the grass as grown, given the season's (the grass's colour now over as
 * grown, GrassRenderer.SeasonTint), and ClimateTint's: ClimateTintNow.
 */
export const StrawShare = 0.75;
export function ClimateTintNow(climate: number, season: ArrayLike<number>): [number, number, number] {
  const straw = Math.max(0, Math.min(1, climate * 5)) * StrawShare, tint = ClimateTint(climate);
  return tint.map((t, i) => t * (1 + (1 / Math.max(1e-4, season[i]) - 1) * straw)) as [number, number, number];
}
/** ClimateTintNow at `p` (world, from Planet's frame: the planet's centre at `centre`), for the grass round there, the season's tint `season`. */
export function ClimateTintAt(p: ArrayLike<number>, season: ArrayLike<number> = [1, 1, 1], centre: ArrayLike<number> = [0, -6_371_000, 0]) {
  const x = p[0] - centre[0], y = p[1] - centre[1], z = p[2] - centre[2];
  const s = 6_371_000 / Math.hypot(x, y, z);
  return ClimateTintNow(Climate(x * s, y * s, z * s), season);
}
const GrassBase = [0.27, 0.45, 0.20], Steppe = [0.52, 0.47, 0.29], Lush = [0.14, 0.31, 0.12];
const glslVec = (v: number[]) => `vec3(${v.map((x) => x.toFixed(2)).join(', ')})`;
/** ClimateTint in GLSL. */
export const ClimateGLSL = `
// The straw a dry region's grass goes over to (TerrainNoise's Steppe).
const vec3 Straw = ${glslVec(Steppe)};
vec3 climateTint(float climate) {
  float arid = clamp(climate * 5.0, -1.0, 1.0);
  vec3 base = ${glslVec(GrassBase)};
  return (arid > 0.0 ? mix(base, ${glslVec(Steppe)}, arid * ${StrawShare}) : mix(base, ${glslVec(Lush)}, -arid * 0.55)) / base;
}
// How much of a region's grass is straw (TerrainNoise's StrawShare): only the rest turns with the season.
float strawShare(float climate) { return clamp(climate * 5.0, 0.0, 1.0) * ${StrawShare}; }
// TerrainNoise's ClimateTintNow: the tint in a season whose own tint (the grass's, GrassRenderer.SeasonTint) is 'season'.
vec3 climateTintNow(float climate, vec3 season) {
  return climateTint(climate) * mix(vec3(1.0), 1.0 / max(season, vec3(1e-4)), strawShare(climate));
}`;

/** How much of a great range's belt a point is in (0..1), from a coarse noise value. */
function mountainBelt(n: number) {
  const t = Math.min(Math.max((n - 0.05) / 0.25, 0), 1);
  return t * t * (3 - 2 * t);
}

/** mountainBelt on average over what of the noise doesn't show (`spread`, as unshownSpread: as mountainMask). */
function meanBelt(n: number, spread: number) {
  if (spread <= 0)
    return mountainBelt(n);
  const d = Math.sqrt(3) * spread;
  return (4 * mountainBelt(n) + mountainBelt(n - d) + mountainBelt(n + d)) / 6;
}

/** How high the mountains are here (about 0.35 to 1.8), from a coarse noise value. */
function mountainRange(n: number) {
  return Math.min(Math.max(1.05 + n * 1.6, 0.35), 1.8);
}

/** The same functions in GLSL ES 3.0, for shaders that include this text. */
export const TerrainNoiseGLSL = `
const float SeaLevel = ${SeaLevel.toFixed(1)};

uint hash32(uint x) {
  x ^= x >> 16u;
  x *= 0x7feb352du;
  x ^= x >> 15u;
  x *= 0x846ca68bu;
  x ^= x >> 16u;
  return x;
}

float latticeValue(ivec3 i, int seed) {
  uint h = hash32(uint(i.z) + uint(seed) * 0x9e3779b9u);
  return float(hash32(uint(i.x) + hash32(uint(i.y) + h * 0x85ebca6bu) * 0x27d4eb2du)) / 4294967296.0;
}

// Value noise at lattice cell \`cell\` (whole numbers), position \`f\` (0..1) within it.
float valueNoise(vec3 cell, vec3 f, int seed) {
  ivec3 i = ivec3(cell);
  vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float c000 = latticeValue(i, seed), c100 = latticeValue(i + ivec3(1, 0, 0), seed);
  float c010 = latticeValue(i + ivec3(0, 1, 0), seed), c110 = latticeValue(i + ivec3(1, 1, 0), seed);
  float c001 = latticeValue(i + ivec3(0, 0, 1), seed), c101 = latticeValue(i + ivec3(1, 0, 1), seed);
  float c011 = latticeValue(i + ivec3(0, 1, 1), seed), c111 = latticeValue(i + ivec3(1, 1, 1), seed);
  return mix(mix(mix(c000, c100, u.x), mix(c010, c110, u.x), u.y),
             mix(mix(c001, c101, u.x), mix(c011, c111, u.x), u.y), u.z);
}

// The lattice position of (base + offset) metres at \`frequency\` (a power of
// two) cells per metre, shifted by \`shift\` cells, split exactly into a
// whole cell and the position within it (see the notes in TerrainNoise.ts).
void latticePoint(vec3 base, vec3 offset, float frequency, vec3 shift, out vec3 cell, out vec3 f) {
  vec3 a = base * frequency;         // exact: whole metres times a power of two
  vec3 whole = floor(a);
  vec3 t = (a - whole) + offset * frequency + shift;
  vec3 more = floor(t);
  cell = whole + more;
  f = t - more;
}

const vec3 OctaveShift = vec3(${OctaveShiftGLSL()});

// Fade for an octave whose lattice cells are \`cell\` metres, sampled every
// \`spacing\` metres: 1 when well sampled, 0 when cells are smaller than two
// samples (which would only alias into spikes). spacing 0 keeps every octave.
float octaveFade(float cell, float spacing) {
  return 1.0 - smoothstep(0.25, 0.5, spacing / cell);
}

// Octaves come coarse to fine, so once one is too fine to show (faded to
// nothing), so are all the rest: stop there. The normalising total is the
// sum of every octave's amplitude (0.5 + 0.25 + ...), as if all had run.
float fractalNoise(vec3 base, vec3 offset, float scale, int octaves, int seed, float spacing) {
  float sum = 0.0, amplitude = 0.5, frequency = 1.0 / scale, cellSize = scale;
  float total = 1.0 - exp2(-float(octaves));
  for (int i = 0; i < octaves; i++) {
    if (spacing >= cellSize * 0.5)
      break;
    vec3 cell, f;
    latticePoint(base, offset, frequency, OctaveShift * float(i), cell, f);
    sum += (valueNoise(cell, f, seed + i) * 2.0 - 1.0) * amplitude * octaveFade(cellSize, spacing);
    amplitude *= 0.5;
    frequency *= 2.0;
    cellSize *= 0.5;
  }
  return sum / total;
}

// How dry (+) or wet (-) the region round a point is (TerrainNoise's Climate), sampled every 'spacing' metres.
float climateAt(vec3 base, vec3 offset, float spacing) {
  vec3 warp = vec3(
    fractalNoise(base, offset, ${ClimateWarpScale.toFixed(1)}, 1, 95, spacing),
    fractalNoise(base, offset, ${ClimateWarpScale.toFixed(1)}, 1, 96, spacing),
    fractalNoise(base, offset, ${ClimateWarpScale.toFixed(1)}, 1, 97, spacing)) * ${ClimateWarp.toFixed(1)};
  return fractalNoise(base, offset + warp, ${ClimateScale.toFixed(1)}, 3, 91, spacing);
}

// (TerrainNoise's unshownSpread and mountainMask.)
float unshownSpread(float scale, int octaves, float spacing) {
  float variance = 0.0, amplitude = 0.5, cellSize = scale;
  for (int i = 0; i < octaves; i++) {
    float hidden = (1.0 - (spacing < cellSize * 0.5 ? octaveFade(cellSize, spacing) : 0.0)) * amplitude;
    variance += hidden * hidden;
    amplitude *= 0.5;
    cellSize *= 0.5;
  }
  return sqrt(variance * ${NoiseVariance}) / (1.0 - exp2(-float(octaves)));
}
float mountainMaskAt(float land) {
  float t = clamp((land - 0.05) * 3.0, 0.0, 1.0);
  return t * t;
}
float mountainMask(float land, float spread) {
  if (spread <= 0.0)
    return mountainMaskAt(land);
  float d = sqrt(3.0) * spread;
  return (4.0 * mountainMaskAt(land) + mountainMaskAt(land - d) + mountainMaskAt(land + d)) / 6.0;
}
// (TerrainNoise's RidgedMeans and ridgedMean: what a ridged octave comes to on average.)
const vec2 RidgedMeans[${RidgedMeans.length}] = vec2[${RidgedMeans.length}](${RidgedMeans.map(([a, b]) => `vec2(${a}, ${b})`).join(', ')});
float ridgedMean(int m, float weight) {
  vec2 r = RidgedMeans[m];
  return weight * (r.x + (r.y - r.x) * (1.0 - weight) / 0.75);
}
float ridgedNoise(vec3 base, vec3 offset, float scale, int octaves, int seed, float spacing) {
  float sum = 0.0, amplitude = 0.5, weight = 1.0, frequency = 1.0 / scale, cellSize = scale;
  float total = 1.0 - exp2(-float(octaves));
  // (m: how many octaves are too fine to show, past the last that does; -1 while they show.)
  int m = -1;
  for (int i = 0; i < octaves; i++) {
    if (m >= 0 || spacing >= cellSize * 0.5) {
      m++;
      sum += ridgedMean(m, weight) * amplitude;
      amplitude *= 0.5;
      continue;
    }
    vec3 cell, f;
    latticePoint(base, offset, frequency, OctaveShift * float(i), cell, f);
    float n = 1.0 - abs(valueNoise(cell, f, seed + i) * 2.0 - 1.0);
    n *= n * weight;
    float shown = octaveFade(cellSize, spacing);
    sum += (n * shown + ridgedMean(0, weight) * (1.0 - shown)) * amplitude;
    weight = clamp(n * 1.5, 0.0, 1.0);
    amplitude *= 0.5;
    frequency *= 2.0;
    cellSize *= 0.5;
  }
  return sum / total;
}

// The parts of the land's height that change only over kilometres: the
// continents, how high the mountains are, and how their ridges are bent.
// A shader working out heights a few metres apart (for a normal) can work
// these out once and share them (terrainHeightWith).
struct TerrainBroad {
  float planet;
  float range;
  float belt;   // how much of a great range's belt (mountainBelt)
  vec3 warp;
};

// How the mountains' ridges are bent at a point (TerrainBroad.warp).
vec3 terrainWarp(vec3 base, vec3 offset, float spacing) {
  return vec3(
    fractalNoise(base, offset, ${WarpScale.toFixed(1)}, 1, 61, spacing),
    fractalNoise(base, offset, ${WarpScale.toFixed(1)}, 1, 64, spacing),
    fractalNoise(base, offset, ${WarpScale.toFixed(1)}, 1, 67, spacing)) * ${WarpMetres.toFixed(1)};
}

// A point's broad parts other than the continents (broad.planet, set already): how high its mountains are, their belts and their ridges' bend.
void terrainRanges(inout TerrainBroad broad, vec3 base, vec3 offset, float spacing) {
  broad.range = clamp(1.05 + fractalNoise(base, offset, ${RangeScale.toFixed(1)}, 1, 71, spacing) * 1.6, 0.35, 1.8);
  float belt = fractalNoise(base, offset, ${BeltScale.toFixed(1)}, 2, ${BeltSeed}, spacing), spread = unshownSpread(${BeltScale.toFixed(1)}, 2, spacing);
  // (On average over what of it doesn't show: TerrainNoise's meanBelt.)
  broad.belt = spread <= 0.0 ? smoothstep(0.05, 0.3, belt)
    : (4.0 * smoothstep(0.05, 0.3, belt) + smoothstep(0.05, 0.3, belt - sqrt(3.0) * spread) + smoothstep(0.05, 0.3, belt + sqrt(3.0) * spread)) / 6.0;
  broad.warp = vec3(0.0);
  // Only where there can be mountains (whatever the region adds).
  if (broad.planet * 2.2 + 0.5 > 0.05)
    broad.warp = terrainWarp(base, offset, spacing);
}

TerrainBroad terrainBroad(vec3 base, vec3 offset, float spacing) {
  TerrainBroad broad;
  broad.planet = fractalNoise(base, offset, ${PlanetScale.toFixed(1)}, 6, ${PlanetSeed}, spacing);
  terrainRanges(broad, base, offset, spacing);
  return broad;
}

// The broad parts at a point a few metres from where \`broad\` was worked
// out, for a height there that has to be the land's own (a slope to be
// judged, not only shaded): all but the continents worked out there (the
// ridges' bend changes by metres within metres, enough to move a ridge;
// the ranges' height and belts by enough to tell on a slope), as
// TerrainHeight in TypeScript.
TerrainBroad terrainBroadBeside(TerrainBroad broad, vec3 base, vec3 offset, float spacing) {
  terrainRanges(broad, base, offset, spacing);
  return broad;
}

// Land height at the surface point (base + offset), given its broad parts
// (terrainBroad, at that point or one close by); and, in relief, about how
// far it stands above (+) or below (-) the land around it, from the hills
// and ridges alone (for shading ridges and hollows).
float terrainHeightWith(TerrainBroad broad, vec3 base, vec3 offset, float spacing, out float relief) {
  float region = fractalNoise(base, offset, ${RegionScale.toFixed(1)}, 3, 11, spacing);
  float hills = fractalNoise(base, offset, ${HillScale.toFixed(1)}, 6, 23, spacing);
  float land = broad.planet * 2.2 + region * 0.5;
  float mask = mountainMask(land, length(vec2(2.2 * unshownSpread(${PlanetScale.toFixed(1)}, 6, spacing), 0.5 * unshownSpread(${RegionScale.toFixed(1)}, 3, spacing))));
  float mountains = 0.0, massif = 0.0;
  if (mask > 0.0) {
    mountains = ridgedNoise(base, offset + broad.warp, ${RidgeScale.toFixed(1)}, 6, 41, spacing);
    if (broad.belt > 0.0)
      massif = ridgedNoise(base, offset + broad.warp * 2.0, ${MassifScale.toFixed(1)}, 7, 141, spacing);
  }
  float hillHeight = hills * 28.0 * (0.6 + 0.4 * broad.range);
  float mountainHeight = mask * mountains * 340.0 * broad.range + mask * broad.belt * massif * ${MassifMetres.toFixed(1)};
  relief = hillHeight + (mask > 0.0 ? mask * ((mountains - 0.35) * 340.0 * broad.range * 0.4 + broad.belt * (massif - 0.35) * ${MassifMetres.toFixed(1)} * 0.1) : 0.0);
  return land * 120.0 + hillHeight + mountainHeight - 12.0;
}

float terrainHeightWith(TerrainBroad broad, vec3 base, vec3 offset, float spacing) {
  float relief;
  return terrainHeightWith(broad, base, offset, spacing, relief);
}

// Land height at the surface point (base + offset) metres from the planet's
// centre, \`base\` whole metres; without detail finer than \`spacing\` metres
// can show. With spacing 0 this equals TerrainHeight in TypeScript.
float terrainHeight(vec3 base, vec3 offset, float spacing) {
  return terrainHeightWith(terrainBroad(base, offset, spacing), base, offset, spacing);
}
`;

function OctaveShiftGLSL() {
  return OctaveShift.map((v) => v.toFixed(2)).join(', ');
}
