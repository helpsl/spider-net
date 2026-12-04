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

/**
 * The finest detail the surface has, metres: about the spacing of the
 * finest mesh drawn (MoonRenderer), so the ground stood on is the ground
 * seen.
 */
export const FinestDetail = 1.3;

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
 * metres. Detail less than a few `finest` metres across is left out (a
 * mesh with points that far apart can't show it; it would only flicker),
 * and none finer than FinestDetail ever.
 */
export function MoonHeight(x: number, y: number, z: number, finest = FinestDetail) {
  finest = Math.max(finest, FinestDetail);
  const maria = MariaAt(x, y, z, 1);
  // The highlands roll; the seas are low and flat.
  let height = (fractal(x, y, z, 3, 5, 77) - 0.5) * 4000 * (1 - maria) - 1800 * maria;
  // Between the craters the ground is rough at every size, a little over
  // a hundredth as high as it is across (less in the smooth seas): from
  // ridges kilometres long to knobs a few metres across. Only sizes at
  // least a few mesh cells across (`finest`), fading in, so none flickers.
  const rough = 0.012 * (1 - 0.5 * maria);
  for (let wavelength = 16_000, octave = 0; wavelength > finest * 4; wavelength *= 0.5, octave++) {
    const f = LunarRadius / wavelength;
    const fadeIn = smoothstep(finest * 4, finest * 8, wavelength);
    height += (valueNoise(x * f, y * f, z * f, 500 + octave) - 0.5) * 2 * rough * wavelength * fadeIn;
  }
  let cell = LargestCell;
  for (let octave = 0; octave < CraterOctaves; octave++, cell *= 0.5) {
    const metres = cell * LunarRadius;
    // A crater is about a third of its cell across: only those a few mesh cells across, fading in.
    if (metres < finest * 10)
      break;
    // The seas came later than the big craters: fewer of them there.
    const amount = (octave < 9 ? 1 - 0.85 * maria : 1) * smoothstep(finest * 10, finest * 20, metres);
    height += cratersAt(x, y, z, cell, metres, octave, amount);
  }
  return height;
}

/**
 * The craters of one size round (x, y, z): each lattice cell of size `cell`
 * that the surface passes through holds at most one, centred on the
 * surface inside it, reaching (with its ejecta) under half a cell, so only
 * the cells next to the point's can reach it. `amount` scales them all
 * (where there are fewer, or they're fading in).
 */
function cratersAt(x: number, y: number, z: number, cell: number, metres: number, octave: number, amount: number) {
  const px = x / cell, py = y / cell, pz = z / cell;
  const ix = Math.floor(px), iy = Math.floor(py), iz = Math.floor(pz);
  // The point's place in its cell: craters reach at most half a cell (with their ejecta), so only the nearer neighbours on each axis count.
  const sx = px - ix < 0.5 ? -1 : 1, sy = py - iy < 0.5 ? -1 : 1, sz = pz - iz < 0.5 ? -1 : 1;
  // Bigger craters are rarer; at small sizes nearly every cell the surface crosses holds one.
  const chance = octave < 4 ? 0.5 : 0.9;
  if (amount <= 0)
    return 0;
  // Big craters are shallow for their size, small ones a fifth as deep as wide.
  let height = 0;
  for (let a = 0; a < 2; a++)
    for (let b = 0; b < 2; b++)
      for (let c = 0; c < 2; c++) {
        const cx = ix + a * sx, cy = iy + b * sy, cz = iz + c * sz;
        let h = cellHash(cx, cy, cz, 1000 + octave);
        if (h / 4294967296 >= chance)
          continue;
        h = next(h); const ox = h / 4294967296;
        h = next(h); const oy = h / 4294967296;
        h = next(h); const oz = h / 4294967296;
        h = next(h); const size = h / 4294967296;
        // Most craters are old, worn shallow by the ones that came after; a few are fresh and deep.
        h = next(h); const fresh = h / 4294967296; const age = 0.15 + 0.85 * fresh * fresh * fresh;
        // Radius as a fraction of the cell; the ejecta reaches EjectaReach
        // radii, under half a cell, so within the next cell whatever the centre.
        const radius = 0.1 + 0.2 * size;
        // Centred on the surface, straight below or above a point in the
        // cell: if that's still in the cell (the surface passes through it there).
        const ex0 = cx + ox, ey0 = cy + oy, ez0 = cz + oz;
        const down = 1 / cell / Math.sqrt(ex0 * ex0 + ey0 * ey0 + ez0 * ez0);
        const ex = ex0 * down, ey = ey0 * down, ez = ez0 * down;
        if (Math.floor(ex) !== cx || Math.floor(ey) !== cy || Math.floor(ez) !== cz)
          continue;
        const dx = px - ex, dy = py - ey, dz = pz - ez;
        const t = Math.sqrt(dx * dx + dy * dy + dz * dz) / radius;
        if (t >= EjectaReach)
          continue;
        const r = radius * metres;
        const depth = r * 0.4 / (1 + r / 8000) * age;
        const rim = depth * 0.25;
        height += CraterProfile(t, depth * amount, rim * amount, Math.min(1.5, r / 15000));
      }
  return height;
}

/** How far a crater's ejecta reaches, in its radii. */
const EjectaReach = 1.6;

/**
 * A crater's height at `t` radii from its centre: a bowl `depth` deep
 * (with a flat floor as `flat` grows, for big ones), a rim `rim` high, and
 * the ejecta falling away outside to nothing at EjectaReach radii.
 */
function CraterProfile(t: number, depth: number, rim: number, flat: number) {
  if (t < 1) {
    const bowl = Math.min(1, (1 - t * t) * (1 + flat));
    return -depth * bowl + rim * t ** 6;
  }
  const out = (EjectaReach - t) / (EjectaReach - 1);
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
