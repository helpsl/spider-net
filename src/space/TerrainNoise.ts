/**
 * Terrain height, defined twice with the same maths: as GLSL for the GPU,
 * which draws the landscape, and as TypeScript for the CPU, which needs the
 * ground height under the ship. Both hash integer lattice points with a
 * 32-bit integer hash (identical in GLSL's uint and JavaScript's Math.imul),
 * so they agree apart from float rounding.
 *
 * The landscape: broad rolling hills, ridged mountain ranges that rise where
 * a low-frequency "continent" mask is high, and a sea level at height 0.
 */

/** Height of the sea surface. Terrain below it is drawn as water. */
export const SeaLevel = 0;

/** World size of the largest features, in metres. */
const ContinentScale = 2600;
const HillScale = 420;
const RidgeScale = 900;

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
function latticeValue(ix: number, iy: number, seed: number) {
  return hash32((ix | 0) + Math.imul(hash32((iy | 0) + Math.imul(seed, 0x9e3779b9)), 0x27d4eb2d)) / 4294967296;
}

/** Smooth value noise in [0, 1), quintic-interpolated between lattice points. */
function valueNoise(x: number, y: number, seed: number) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const uy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const a = latticeValue(ix, iy, seed), b = latticeValue(ix + 1, iy, seed);
  const c = latticeValue(ix, iy + 1, seed), d = latticeValue(ix + 1, iy + 1, seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

/** Fractal sum of value noise, roughly in [-1, 1]. */
function fractalNoise(x: number, y: number, octaves: number, seed: number) {
  let sum = 0, amplitude = 0.5, total = 0;
  for (let i = 0; i < octaves; i++) {
    sum += (valueNoise(x, y, seed + i) * 2 - 1) * amplitude;
    total += amplitude;
    // Rotate and scale each octave so lattice artefacts don't line up.
    const nx = x * 1.6 - y * 1.2, ny = x * 1.2 + y * 1.6;
    x = nx; y = ny;
    amplitude *= 0.5;
  }
  return sum / total;
}

/** Ridged noise in [0, 1]: sharp crests where the noise crosses zero. */
function ridgedNoise(x: number, y: number, octaves: number, seed: number) {
  let sum = 0, amplitude = 0.5, total = 0, weight = 1;
  for (let i = 0; i < octaves; i++) {
    let n = 1 - Math.abs(valueNoise(x, y, seed + i) * 2 - 1);
    n *= n * weight;
    weight = Math.min(Math.max(n * 1.5, 0), 1);
    sum += n * amplitude;
    total += amplitude;
    const nx = x * 1.6 - y * 1.2, ny = x * 1.2 + y * 1.6;
    x = nx; y = ny;
    amplitude *= 0.5;
  }
  return sum / total;
}

/** Height of the land (before sea level) at world position (x, z), in metres. */
export function TerrainHeight(x: number, z: number): number {
  const continent = fractalNoise(x / ContinentScale, z / ContinentScale, 3, 11);
  const hills = fractalNoise(x / HillScale, z / HillScale, 6, 23);
  const mountainMask = Math.min(Math.max((continent - 0.05) * 3, 0), 1);
  const mountains = ridgedNoise(x / RidgeScale, z / RidgeScale, 6, 41);
  return continent * 90 + hills * 28 + mountainMask * mountainMask * mountains * 340 - 12;
}

/** Height of the surface (land, or the sea above sunken land) at (x, z). */
export function GroundHeight(x: number, z: number): number {
  return Math.max(TerrainHeight(x, z), SeaLevel);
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

float latticeValue(int ix, int iy, int seed) {
  uint h = hash32(uint(iy) + uint(seed) * 0x9e3779b9u);
  return float(hash32(uint(ix) + h * 0x27d4eb2du)) / 4294967296.0;
}

float valueNoise(vec2 p, int seed) {
  vec2 i = floor(p);
  vec2 f = p - i;
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  int ix = int(i.x), iy = int(i.y);
  float a = latticeValue(ix, iy, seed), b = latticeValue(ix + 1, iy, seed);
  float c = latticeValue(ix, iy + 1, seed), d = latticeValue(ix + 1, iy + 1, seed);
  return a + (b - a) * u.x + (c - a) * u.y + (a - b - c + d) * u.x * u.y;
}

// Fade for an octave whose lattice cells are \`cell\` metres, sampled every
// \`spacing\` metres: 1 when well sampled, 0 when cells are smaller than two
// samples (which would only alias into spikes). spacing 0 keeps every octave.
float octaveFade(float cell, float spacing) {
  return 1.0 - smoothstep(0.25, 0.5, spacing / cell);
}

float fractalNoise(vec2 p, int octaves, int seed, float cell, float spacing) {
  float sum = 0.0, amplitude = 0.5, total = 0.0;
  for (int i = 0; i < octaves; i++) {
    sum += (valueNoise(p, seed + i) * 2.0 - 1.0) * amplitude * octaveFade(cell, spacing);
    total += amplitude;
    p = vec2(p.x * 1.6 - p.y * 1.2, p.x * 1.2 + p.y * 1.6);
    amplitude *= 0.5;
    cell *= 0.5;
  }
  return sum / total;
}

float ridgedNoise(vec2 p, int octaves, int seed, float cell, float spacing) {
  float sum = 0.0, amplitude = 0.5, total = 0.0, weight = 1.0;
  for (int i = 0; i < octaves; i++) {
    float n = 1.0 - abs(valueNoise(p, seed + i) * 2.0 - 1.0);
    n *= n * weight;
    weight = clamp(n * 1.5, 0.0, 1.0);
    sum += n * amplitude * octaveFade(cell, spacing);
    total += amplitude;
    p = vec2(p.x * 1.6 - p.y * 1.2, p.x * 1.2 + p.y * 1.6);
    amplitude *= 0.5;
    cell *= 0.5;
  }
  return sum / total;
}

// Terrain height at p, without detail finer than \`spacing\` metres can show.
// With spacing 0 this equals TerrainHeight in TypeScript.
float terrainHeight(vec2 p, float spacing) {
  float continent = fractalNoise(p / ${ContinentScale.toFixed(1)}, 3, 11, ${ContinentScale.toFixed(1)}, spacing);
  float hills = fractalNoise(p / ${HillScale.toFixed(1)}, 6, 23, ${HillScale.toFixed(1)}, spacing);
  float mountainMask = clamp((continent - 0.05) * 3.0, 0.0, 1.0);
  float mountains = ridgedNoise(p / ${RidgeScale.toFixed(1)}, 6, 41, ${RidgeScale.toFixed(1)}, spacing);
  return continent * 90.0 + hills * 28.0 + mountainMask * mountainMask * mountains * 340.0 - 12.0;
}
`;
