/**
 * Terrain height on the planet, defined twice with the same maths: as
 * TypeScript for the CPU (the ground under the ship) and as WGSL for the GPU
 * (which draws the land). Both hash integer lattice points with a 32-bit
 * integer hash (identical in WGSL's u32 and JavaScript's Math.imul).
 *
 * Height is a function of the point on the planet's surface, in metres from
 * the planet's centre: 3D noise, so it wraps the sphere with no seams.
 *
 * Precision: the surface is millions of metres from the centre, beyond what
 * a GPU float can hold to the metre. So every noise scale is a power of two
 * metres, and the WGSL takes the point as a whole number of metres (`base`,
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

/** Fractal sum of value noise at surface point (x, y, z), roughly in [-1, 1]. */
function fractalNoise(x: number, y: number, z: number, scale: number, octaves: number, seed: number) {
  let sum = 0, amplitude = 0.5, total = 0, f = 1 / scale;
  for (let i = 0; i < octaves; i++) {
    sum += (valueNoise(x * f + OctaveShift[0] * i, y * f + OctaveShift[1] * i, z * f + OctaveShift[2] * i, seed + i) * 2 - 1) * amplitude;
    total += amplitude;
    amplitude *= 0.5;
    f *= 2;
  }
  return sum / total;
}

/** Ridged noise in [0, 1]: sharp crests where the noise crosses zero. */
function ridgedNoise(x: number, y: number, z: number, scale: number, octaves: number, seed: number) {
  let sum = 0, amplitude = 0.5, total = 0, weight = 1, f = 1 / scale;
  for (let i = 0; i < octaves; i++) {
    let n = 1 - Math.abs(valueNoise(x * f + OctaveShift[0] * i, y * f + OctaveShift[1] * i, z * f + OctaveShift[2] * i, seed + i) * 2 - 1);
    n *= n * weight;
    weight = Math.min(Math.max(n * 1.5, 0), 1);
    sum += n * amplitude;
    total += amplitude;
    amplitude *= 0.5;
    f *= 2;
  }
  return sum / total;
}

/**
 * Height of the land (before sea level), in metres, at a point on the
 * planet's surface given in metres from the planet's centre.
 */
export function TerrainHeight(x: number, y: number, z: number): number {
  const planet = fractalNoise(x, y, z, PlanetScale, 6, PlanetSeed);
  const region = fractalNoise(x, y, z, RegionScale, 3, 11);
  const hills = fractalNoise(x, y, z, HillScale, 6, 23);
  const land = planet * 2.2 + region * 0.5;
  const mountainMask = Math.min(Math.max((land - 0.05) * 3, 0), 1);
  const range = mountainRange(fractalNoise(x, y, z, RangeScale, 1, 71));
  let mountains = 0;
  if (mountainMask > 0) {
    const wx = fractalNoise(x, y, z, WarpScale, 1, 61) * WarpMetres;
    const wy = fractalNoise(x, y, z, WarpScale, 1, 64) * WarpMetres;
    const wz = fractalNoise(x, y, z, WarpScale, 1, 67) * WarpMetres;
    mountains = ridgedNoise(x + wx, y + wy, z + wz, RidgeScale, 6, 41);
  }
  return land * 120 + hills * 28 * (0.6 + 0.4 * range) + mountainMask * mountainMask * mountains * 340 * range - 12;
}

/** How high the mountains are here (about 0.35 to 1.8), from a coarse noise value. */
function mountainRange(n: number) {
  return Math.min(Math.max(1.05 + n * 1.6, 0.35), 1.8);
}

/** The same functions in WGSL, for shaders that include this text. */
export const TerrainNoiseWGSL = `
const SeaLevel = ${SeaLevel.toFixed(1)};

fn hash32(v: u32) -> u32 {
  var x = v;
  x ^= x >> 16u;
  x *= 0x7feb352du;
  x ^= x >> 15u;
  x *= 0x846ca68bu;
  x ^= x >> 16u;
  return x;
}

fn latticeValue(i: vec3i, seed: i32) -> f32 {
  let h = hash32(u32(i.z) + u32(seed) * 0x9e3779b9u);
  return f32(hash32(u32(i.x) + hash32(u32(i.y) + h * 0x85ebca6bu) * 0x27d4eb2du)) / 4294967296.0;
}

// Value noise at lattice cell \`cell\` (whole numbers), position \`f\` (0..1) within it.
fn valueNoise(cell: vec3f, f: vec3f, seed: i32) -> f32 {
  let i = vec3i(cell);
  let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  let c000 = latticeValue(i, seed);
  let c100 = latticeValue(i + vec3i(1, 0, 0), seed);
  let c010 = latticeValue(i + vec3i(0, 1, 0), seed);
  let c110 = latticeValue(i + vec3i(1, 1, 0), seed);
  let c001 = latticeValue(i + vec3i(0, 0, 1), seed);
  let c101 = latticeValue(i + vec3i(1, 0, 1), seed);
  let c011 = latticeValue(i + vec3i(0, 1, 1), seed);
  let c111 = latticeValue(i + vec3i(1, 1, 1), seed);
  return mix(mix(mix(c000, c100, u.x), mix(c010, c110, u.x), u.y),
             mix(mix(c001, c101, u.x), mix(c011, c111, u.x), u.y), u.z);
}

// A point on a noise lattice: the whole cell and the position within it.
struct LatticePoint {
  cell: vec3f,
  f: vec3f,
};

// The lattice position of (base + offset) metres at \`frequency\` (a power of
// two) cells per metre, shifted by \`shift\` cells, split exactly into a
// whole cell and the position within it (see the notes in TerrainNoise.ts).
fn latticePoint(base: vec3f, offset: vec3f, frequency: f32, shift: vec3f) -> LatticePoint {
  let a = base * frequency;         // exact: whole metres times a power of two
  let whole = floor(a);
  let t = (a - whole) + offset * frequency + shift;
  let more = floor(t);
  return LatticePoint(whole + more, t - more);
}

const OctaveShift = vec3f(${OctaveShiftWGSL()});

// Fade for an octave whose lattice cells are \`cell\` metres, sampled every
// \`spacing\` metres: 1 when well sampled, 0 when cells are smaller than two
// samples (which would only alias into spikes). spacing 0 keeps every octave.
fn octaveFade(cell: f32, spacing: f32) -> f32 {
  return 1.0 - smoothstep(0.25, 0.5, spacing / cell);
}

// Octaves come coarse to fine, so once one is too fine to show (faded to
// nothing), so are all the rest: stop there. The normalising total is the
// sum of every octave's amplitude (0.5 + 0.25 + ...), as if all had run.
fn fractalNoise(base: vec3f, offset: vec3f, scale: f32, octaves: i32, seed: i32, spacing: f32) -> f32 {
  var sum = 0.0;
  var amplitude = 0.5;
  var frequency = 1.0 / scale;
  var cellSize = scale;
  let total = 1.0 - exp2(-f32(octaves));
  for (var i = 0; i < octaves; i++) {
    if (spacing >= cellSize * 0.5) {
      break;
    }
    let p = latticePoint(base, offset, frequency, OctaveShift * f32(i));
    sum += (valueNoise(p.cell, p.f, seed + i) * 2.0 - 1.0) * amplitude * octaveFade(cellSize, spacing);
    amplitude *= 0.5;
    frequency *= 2.0;
    cellSize *= 0.5;
  }
  return sum / total;
}

fn ridgedNoise(base: vec3f, offset: vec3f, scale: f32, octaves: i32, seed: i32, spacing: f32) -> f32 {
  var sum = 0.0;
  var amplitude = 0.5;
  var weight = 1.0;
  var frequency = 1.0 / scale;
  var cellSize = scale;
  let total = 1.0 - exp2(-f32(octaves));
  for (var i = 0; i < octaves; i++) {
    if (spacing >= cellSize * 0.5) {
      break;
    }
    let p = latticePoint(base, offset, frequency, OctaveShift * f32(i));
    var n = 1.0 - abs(valueNoise(p.cell, p.f, seed + i) * 2.0 - 1.0);
    n *= n * weight;
    weight = clamp(n * 1.5, 0.0, 1.0);
    sum += n * amplitude * octaveFade(cellSize, spacing);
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
  planet: f32,
  range: f32,
  warp: vec3f,
};

fn terrainBroad(base: vec3f, offset: vec3f, spacing: f32) -> TerrainBroad {
  var broad: TerrainBroad;
  broad.planet = fractalNoise(base, offset, ${PlanetScale.toFixed(1)}, 6, ${PlanetSeed}, spacing);
  broad.range = clamp(1.05 + fractalNoise(base, offset, ${RangeScale.toFixed(1)}, 1, 71, spacing) * 1.6, 0.35, 1.8);
  broad.warp = vec3f(0.0);
  // Only where there can be mountains (whatever the region adds).
  if (broad.planet * 2.2 + 0.5 > 0.05) {
    broad.warp = vec3f(
      fractalNoise(base, offset, ${WarpScale.toFixed(1)}, 1, 61, spacing),
      fractalNoise(base, offset, ${WarpScale.toFixed(1)}, 1, 64, spacing),
      fractalNoise(base, offset, ${WarpScale.toFixed(1)}, 1, 67, spacing)) * ${WarpMetres.toFixed(1)};
  }
  return broad;
}

// Land height at the surface point (base + offset), given its broad parts
// (terrainBroad, at that point or one close by); and about how far it stands
// above (+) or below (-) the land around it, from the hills and ridges alone
// (for shading ridges and hollows).
struct TerrainHeight {
  height: f32,
  relief: f32,
};

fn terrainHeightAndRelief(broad: TerrainBroad, base: vec3f, offset: vec3f, spacing: f32) -> TerrainHeight {
  let region = fractalNoise(base, offset, ${RegionScale.toFixed(1)}, 3, 11, spacing);
  let hills = fractalNoise(base, offset, ${HillScale.toFixed(1)}, 6, 23, spacing);
  let land = broad.planet * 2.2 + region * 0.5;
  let mountainMask = clamp((land - 0.05) * 3.0, 0.0, 1.0);
  var mountains = 0.0;
  if (mountainMask > 0.0) {
    mountains = ridgedNoise(base, offset + broad.warp, ${RidgeScale.toFixed(1)}, 6, 41, spacing);
  }
  let hillHeight = hills * 28.0 * (0.6 + 0.4 * broad.range);
  let mountainHeight = mountainMask * mountainMask * mountains * 340.0 * broad.range;
  var relief = hillHeight;
  if (mountainMask > 0.0) {
    relief += mountainMask * mountainMask * (mountains - 0.35) * 340.0 * broad.range * 0.4;
  }
  return TerrainHeight(land * 120.0 + hillHeight + mountainHeight - 12.0, relief);
}

fn terrainHeightWith(broad: TerrainBroad, base: vec3f, offset: vec3f, spacing: f32) -> f32 {
  return terrainHeightAndRelief(broad, base, offset, spacing).height;
}

// Land height at the surface point (base + offset) metres from the planet's
// centre, \`base\` whole metres; without detail finer than \`spacing\` metres
// can show. With spacing 0 this equals TerrainHeight in TypeScript.
fn terrainHeight(base: vec3f, offset: vec3f, spacing: f32) -> f32 {
  return terrainHeightWith(terrainBroad(base, offset, spacing), base, offset, spacing);
}
`;

function OctaveShiftWGSL() {
  return OctaveShift.map((v) => v.toFixed(2)).join(', ');
}
