/**
 * The moon's surface: its height and how dark it is at each point, for the
 * CPU (MoonRenderer builds its mesh from these; the ship and the walker
 * stand on them). A point is a unit direction from the moon's centre, in
 * the moon's own frame (see Planet.MoonRotation): +x faces the planet.
 *
 * The landscape: dark, low, smooth seas (maria), mostly on the side facing
 * the planet, as the real moon's are; bright, rough highlands; and craters
 * of every size from a few hundred kilometres across down to a metre, each
 * size twice as many as the next larger, as on the real moon. Big craters
 * are shallow for their size, with flat floors; small ones are bowls a
 * fifth as deep as they are wide. Each has a raised rim and ejecta round
 * it. The seas, younger, have fewer large craters.
 */

/** The moon's radius, metres (its mean). */
export const LunarRadius = 1_737_400;
/** How far the moon is from the planet's centre, metres (its mean). */
export const LunarDistance = 384_400_000;
/** Gravity at the moon's surface, metres per second². */
export const LunarGravity = 1.62;

/** The largest craters' lattice cell, as a fraction of the radius (about 520 km): each cell holds at most one crater. */
const LargestCell = 0.3;
/** Crater sizes: each octave's cells half the last's, down to about 2 m. */
const CraterOctaves = 18;

// lowbias32 integer hash by Chris Wellons (public domain), as TerrainNoise's.
function hash32(x: number) {
  x ^= x >>> 16;
  x = Math.imul(x, 0x7feb352d);
  x ^= x >>> 15;
  x = Math.imul(x, 0x846ca68b);
  x ^= x >>> 16;
  return x >>> 0;
}

function cellHash(ix: number, iy: number, iz: number, seed: number) {
  const h = hash32((iz | 0) + Math.imul(seed, 0x9e3779b9));
  return hash32((ix | 0) + Math.imul(hash32((iy | 0) + Math.imul(h, 0x85ebca6b)), 0x27d4eb2d));
}

/** Another random number in [0, 1) from a hash. */
function next(h: number) {
  return hash32(h + 0x6a09e667);
}

const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Smooth 3D value noise in [0, 1). */
function valueNoise(x: number, y: number, z: number, seed: number) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = fade(x - ix), fy = fade(y - iy), fz = fade(z - iz);
  const v = (dx: number, dy: number, dz: number) => cellHash(ix + dx, iy + dy, iz + dz, seed) / 4294967296;
  return lerp(
    lerp(lerp(v(0, 0, 0), v(1, 0, 0), fx), lerp(v(0, 1, 0), v(1, 1, 0), fx), fy),
    lerp(lerp(v(0, 0, 1), v(1, 0, 1), fx), lerp(v(0, 1, 1), v(1, 1, 1), fx), fy),
    fz);
}

/** Fractal value noise in about [0, 1): `octaves` layers from `frequency` up. */
function fractal(x: number, y: number, z: number, frequency: number, octaves: number, seed: number) {
  let sum = 0, amplitude = 0.5, total = 0;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise(x * frequency, y * frequency, z * frequency, seed + i) * amplitude;
    total += amplitude;
    amplitude *= 0.5;
    frequency *= 2;
  }
  return sum / total;
}

function smoothstep(edge0: number, edge1: number, x: number) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * How much of a sea (0 highland .. 1 sea) the point is in: big dark
 * patches, mostly on the side facing the planet (+x). Their dark edges are
 * sharp (`soft` 0); the ground falls to them gently (`soft` 1), over tens
 * of kilometres, not down a cliff.
 */
export function MariaAt(x: number, y: number, z: number, soft = 0) {
  const n = fractal(x, y, z, 1.6, 4, 401) + 0.16 * x - 0.03;
  return smoothstep(0.5 - 0.1 * soft, 0.58 + 0.1 * soft, n);
}

/**
 * Height of the surface above LunarRadius at unit direction (x, y, z), in
 * metres. Craters smaller than `finest` metres across are left out (a
 * mesh that can't show them needn't work them out).
 */
export function MoonHeight(x: number, y: number, z: number, finest = 0) {
  const maria = MariaAt(x, y, z, 1);
  // The highlands roll; the seas are low and flat.
  let height = (fractal(x, y, z, 3, 5, 77) - 0.5) * 4000 * (1 - maria) - 1800 * maria;
  let cell = LargestCell;
  for (let octave = 0; octave < CraterOctaves; octave++, cell *= 0.5) {
    const metres = cell * LunarRadius;
    if (metres * 0.9 < finest)
      break;
    // The seas came later than the big craters: fewer of them there.
    const amount = octave < 9 ? 1 - 0.85 * maria : 1;
    height += cratersAt(x, y, z, cell, metres, octave, amount);
  }
  return height;
}

/**
 * The craters of one size round (x, y, z): each lattice cell of size `cell`
 * holds at most one, somewhere inside it, its radius under half the cell,
 * so only the cells next to the point's can reach it.
 */
function cratersAt(x: number, y: number, z: number, cell: number, metres: number, octave: number, amount: number) {
  const px = x / cell, py = y / cell, pz = z / cell;
  const ix = Math.floor(px), iy = Math.floor(py), iz = Math.floor(pz);
  // The point's place in its cell: craters reach at most half a cell (with their ejecta), so only the nearer neighbours on each axis count.
  const sx = px - ix < 0.5 ? -1 : 1, sy = py - iy < 0.5 ? -1 : 1, sz = pz - iz < 0.5 ? -1 : 1;
  // Bigger craters are rarer per cell; at small sizes most cells near the surface hold one.
  const chance = (octave < 4 ? 0.5 : 0.9) * amount;
  // Big craters are shallow for their size, small ones a fifth as deep as wide.
  let height = 0;
  for (let a = 0; a < 2; a++)
    for (let b = 0; b < 2; b++)
      for (let c = 0; c < 2; c++) {
        const cx = ix + a * sx, cy = iy + b * sy, cz = iz + c * sz;
        let h = cellHash(cx, cy, cz, 1000 + octave);
        if (h / 4294967296 >= chance)
          continue;
        h = next(h); const ox = 0.3 + 0.4 * h / 4294967296;
        h = next(h); const oy = 0.3 + 0.4 * h / 4294967296;
        h = next(h); const oz = 0.3 + 0.4 * h / 4294967296;
        h = next(h); const size = h / 4294967296;
        h = next(h); const age = 0.35 + 0.65 * h / 4294967296;
        // Radius as a fraction of the cell; the ejecta reaches 2.2 radii, within the next cell.
        const ball = 0.08 + 0.14 * size;
        // The crater is where a ball round its centre meets the surface:
        // a circle, centred on the surface under the ball's centre, smaller
        // the further the centre is off the surface. (Measured straight
        // from that centre on the surface, so each is a whole bowl, not a
        // ring cut out of the side of one.) Too far off, there's none.
        const ex = cx + ox, ey = cy + oy, ez = cz + oz;
        const off = Math.sqrt(ex * ex + ey * ey + ez * ez) - 1 / cell;
        if (Math.abs(off) > ball * 0.8)
          continue;
        const radius = Math.sqrt(ball * ball - off * off);
        const dx = px - ex, dy = py - ey, dz = pz - ez;
        const along = Math.max(0, dx * dx + dy * dy + dz * dz - off * off);
        const t = Math.sqrt(along) / radius;
        if (t >= 2.2)
          continue;
        const r = radius * metres;
        const depth = r * 0.4 / (1 + r / 8000) * age;
        const rim = depth * 0.25;
        height += CraterProfile(t, depth, rim, Math.min(1.5, r / 15000));
      }
  return height;
}

/**
 * A crater's height at `t` radii from its centre: a bowl `depth` deep
 * (with a flat floor as `flat` grows, for big ones), a rim `rim` high, and
 * the ejecta falling away outside to nothing at 2.2 radii.
 */
function CraterProfile(t: number, depth: number, rim: number, flat: number) {
  if (t < 1) {
    const bowl = Math.min(1, (1 - t * t) * (1 + flat));
    return -depth * bowl + rim * t ** 6;
  }
  const out = (2.2 - t) / 1.2;
  return rim * out * out * out;
}

/** How much light the surface reflects at (x, y, z) (its albedo): the seas dark, the highlands bright, mottled. */
export function MoonAlbedo(x: number, y: number, z: number) {
  const maria = MariaAt(x, y, z);
  const mottle = fractal(x, y, z, 24, 4, 902);
  // (Twice the real albedo, as the land's colours are lighter than real
  // too: the moon in sunlight looks as bright as dry ground does here.)
  return (0.3 + (0.15 - 0.3) * maria) * (0.8 + 0.4 * mottle);
}
