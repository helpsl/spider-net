import type { ReadonlyVec3 } from "gl-matrix";
import { Bodies, Ground, GroundColour, MoonIndex } from "./Bodies";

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

/**
 * How a body's ground differs from the moon's (Bodies.ts: its Ground kind),
 * for SurfaceHeight and SurfaceAlbedo. The moon's style gives exactly the
 * moon as it was.
 */
interface SurfaceStyle {
  /** Its radius, metres. */
  readonly radius: number;
  /** Added to every noise seed, so no two bodies are alike (0 for the moon). */
  readonly seed: number;
  /** How much of it is dark, low seas (plains), 0..1 about the moon's; and how much they lean to its +x side (the moon's face its planet). */
  readonly seas: number;
  readonly seasLean: number;
  /** How high its hills roll, metres (the moon's: 4000), and how far its seas sink below (1800). */
  readonly relief: number;
  readonly seaDepth: number;
  /** How rough its ground is between craters (the moon's 0.012: a little over a hundredth as high as across). */
  readonly rough: number;
  /** How many craters it has, against the moon (0: none, as on Io). */
  readonly craters: number;
  /** Its seas' and highlands' albedo (the moon's 0.15 and 0.3: twice real, as the land's are). */
  readonly seaAlbedo: number;
  readonly highAlbedo: number;
  /** Dark cracks across its ice (Europa's lines), 0..1. */
  readonly cracks: number;
  /** A giant's cloud bands (common.glsl's Material.bands): how many, how strong, and its darker polar hood. 0 bands: it has ground. */
  readonly bands: number;
  readonly bandStrength: number;
  readonly polarHood: number;
}

/** The moon's surface style: SurfaceStyle's numbers are against it. */
const MoonStyle: SurfaceStyle = {
  radius: LunarRadius, seed: 0, seas: 1, seasLean: 0.16, relief: 4000, seaDepth: 1800, rough: 0.012, craters: 1,
  seaAlbedo: 0.15, highAlbedo: 0.3, cracks: 0, bands: 0, bandStrength: 0, polarHood: 0,
};

/**
 * Albedo as drawn for a body's colour (Bodies.ts). The explorer's colours
 * are for show: this brings them near the moon's as drawn (0.15 to 0.3),
 * Mars's and Mercury's about 0.18, so they don't glare in their brighter
 * sunlight; the brightest, the icy moons, held to 0.8 so their sunlit
 * ground still shows its shape.
 */
export function DrawnAlbedo(colour: ReadonlyVec3) {
  return Math.min(0.8, 1.6 * (0.2126 * colour[0] + 0.7152 * colour[1] + 0.0722 * colour[2]) ** 0.8);
}

/** A body's style, from its kind of ground and size (Bodies.ts). */
function styleFor(body: number): SurfaceStyle {
  const b = Bodies[body];
  if (body === MoonIndex)
    return MoonStyle;
  // Hills no higher than a twentieth of a small body's radius.
  const relief = (metres: number) => Math.min(metres, b.radius * 0.05);
  const albedo = DrawnAlbedo(GroundColour(body));
  const base = { ...MoonStyle, radius: b.radius, seed: body * 7919, seasLean: 0 };
  switch (b.ground) {
    case Ground.Cratered:
      return { ...base, seas: 0.6, relief: relief(4000), seaDepth: relief(1500), craters: 1.1, seaAlbedo: albedo * 0.7, highAlbedo: albedo * 1.2 };
    case Ground.Rocky:
      return { ...base, seas: 1.2, relief: relief(7000), seaDepth: relief(2500), rough: 0.014, craters: 0.6, seaAlbedo: albedo * 0.7, highAlbedo: albedo * 1.25 };
    case Ground.Icy:
      return { ...base, seas: 0.7, relief: relief(2000), seaDepth: relief(600), rough: 0.006, craters: 0.45, seaAlbedo: albedo * 0.75, highAlbedo: albedo * 1.15, cracks: 0.5 };
    case Ground.Volcanic:
      return { ...base, seas: 1.4, relief: relief(5000), seaDepth: relief(800), rough: 0.008, craters: 0, seaAlbedo: albedo * 0.55, highAlbedo: albedo * 1.2 };
    case Ground.Giant: {
      const bands = body === 5 ? [24, 0.45, 0.2] : body === 6 ? [16, 0.18, 0.1] : body === 8 ? [10, 0.1, 0] : [3, 0.04, 0];
      return { ...base, seas: 0, relief: 0, seaDepth: 0, rough: 0, craters: 0, seaAlbedo: albedo, highAlbedo: albedo,
        bands: bands[0], bandStrength: bands[1], polarHood: bands[2] };
    }
    default:
      return base;
  }
}

/** Every body's style, as Bodies (the planet's is unused). */
const Styles = Bodies.map((_, i) => styleFor(i));

/** The lowest and highest a body's ground goes, metres from its radius: what a horizon can hide (MoonRenderer). */
export function SurfaceBounds(body: number) {
  const s = Styles[body];
  const crater = LargestCell * s.radius * 0.3;
  const deepest = s.craters > 0 ? crater * 0.4 / (1 + crater / 8000) : 0;
  const rough = s.rough * 16_000 * 2;
  return { lowest: -1.25 * (0.5 * s.relief + s.seaDepth + deepest + rough), highest: 1.25 * (0.5 * s.relief + 0.3 * deepest + rough) };
}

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
function seasAt(s: SurfaceStyle, x: number, y: number, z: number, soft = 0) {
  if (s.seas <= 0)
    return 0;
  const n = fractal(x, y, z, 1.6, 4, 401 + s.seed) + s.seasLean * x - 0.03 - 0.12 * (s.seas - 1);
  return smoothstep(0.5 - 0.1 * soft, 0.58 + 0.1 * soft, n);
}

/**
 * Height of a body's surface above its radius at unit direction (x, y, z)
 * in its own frame (Planet.ToBodyFrame), in metres. Detail less than a few
 * `finest` metres across is left out (a mesh with points that far apart
 * can't show it; it would only flicker), and none finer than FinestDetail
 * ever. A giant's is its cloud tops: 0.
 */
export function SurfaceHeight(body: number, x: number, y: number, z: number, finest = FinestDetail) {
  const s = Styles[body];
  if (s.bands > 0)
    return 0;
  finest = Math.max(finest, FinestDetail);
  const maria = seasAt(s, x, y, z, 1);
  // The highlands roll; the seas are low and flat.
  let height = (fractal(x, y, z, 3, 5, 77 + s.seed) - 0.5) * s.relief * (1 - maria) - s.seaDepth * maria;
  // Between the craters the ground is rough at every size, a little over
  // a hundredth as high as it is across (less in the smooth seas): from
  // ridges kilometres long to knobs a few metres across. Only sizes at
  // least a few mesh cells across (`finest`), fading in, so none flickers.
  const rough = s.rough * (1 - 0.5 * maria);
  for (let wavelength = Math.min(16_000, s.radius * 0.1), octave = 0; wavelength > finest * 4; wavelength *= 0.5, octave++) {
    const f = s.radius / wavelength;
    const fadeIn = smoothstep(finest * 4, finest * 8, wavelength);
    height += (valueNoise(x * f, y * f, z * f, 500 + octave + s.seed) - 0.5) * 2 * rough * wavelength * fadeIn;
  }
  if (s.craters <= 0)
    return height;
  let cell = LargestCell;
  for (let octave = 0; octave < CraterOctaves; octave++, cell *= 0.5) {
    const metres = cell * s.radius;
    // A crater is about a third of its cell across: only those a few mesh cells across, fading in.
    if (metres < finest * 10)
      break;
    // The seas came later than the big craters: fewer of them there.
    const amount = s.craters * (octave < 9 ? 1 - 0.85 * maria : 1) * smoothstep(finest * 10, finest * 20, metres);
    height += cratersAt(x, y, z, cell, metres, octave, Math.min(1, amount), s.seed, Math.min(0.9, s.craters));
  }
  return height;
}

/** The moon's surface height (SurfaceHeight for the moon). */
export function MoonHeight(x: number, y: number, z: number, finest = FinestDetail) {
  return SurfaceHeight(MoonIndex, x, y, z, finest);
}

/**
 * The craters of one size round (x, y, z): each lattice cell of size `cell`
 * that the surface passes through holds at most one, centred on the
 * surface inside it, reaching (with its ejecta) under half a cell, so only
 * the cells next to the point's can reach it. `amount` scales them all
 * (where there are fewer, or they're fading in).
 */
function cratersAt(x: number, y: number, z: number, cell: number, metres: number, octave: number, amount: number, seed: number, density: number) {
  const px = x / cell, py = y / cell, pz = z / cell;
  const ix = Math.floor(px), iy = Math.floor(py), iz = Math.floor(pz);
  // The point's place in its cell: craters reach at most half a cell (with their ejecta), so only the nearer neighbours on each axis count.
  const sx = px - ix < 0.5 ? -1 : 1, sy = py - iy < 0.5 ? -1 : 1, sz = pz - iz < 0.5 ? -1 : 1;
  // Bigger craters are rarer; at small sizes nearly every cell the surface crosses holds one.
  const chance = (octave < 4 ? 0.5 : 0.9) * (density >= 0.9 ? 1 : density / 0.9);
  if (amount <= 0)
    return 0;
  // Big craters are shallow for their size, small ones a fifth as deep as wide.
  let height = 0;
  for (let a = 0; a < 2; a++)
    for (let b = 0; b < 2; b++)
      for (let c = 0; c < 2; c++) {
        const cx = ix + a * sx, cy = iy + b * sy, cz = iz + c * sz;
        let h = cellHash(cx, cy, cz, 1000 + octave + seed);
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

/**
 * How much light a body's surface reflects at (x, y, z) (its albedo): the
 * seas dark, the highlands bright, mottled; cracks across ice; a giant's
 * clouds in bands, darker towards its poles (+y is its north).
 */
export function SurfaceAlbedo(body: number, x: number, y: number, z: number) {
  const s = Styles[body];
  if (s.bands > 0) {
    // Bands by latitude, their edges wavy with turbulence.
    const wave = (fractal(x, y, z, 6, 4, 911 + s.seed) - 0.5) * 0.6 / s.bands;
    const band = Math.sin((y + wave) * s.bands * Math.PI);
    const hood = 1 - s.polarHood * smoothstep(0.6, 0.95, Math.abs(y));
    return Math.min(0.95, s.highAlbedo * (1 + s.bandStrength * band * 0.8) * hood);
  }
  const maria = seasAt(s, x, y, z);
  const mottle = fractal(x, y, z, 24, 4, 902 + s.seed);
  // (Twice the real albedo, as the land's colours are lighter than real
  // too: the moon in sunlight looks as bright as dry ground does here.)
  let albedo = (s.highAlbedo + (s.seaAlbedo - s.highAlbedo) * maria) * (0.8 + 0.4 * mottle);
  if (s.cracks > 0) {
    // Lines: where noise crosses its middle, narrow and dark.
    const n = fractal(x, y, z, 5, 4, 931 + s.seed);
    albedo *= 1 - s.cracks * (1 - smoothstep(0.0, 0.012, Math.abs(n - 0.5)));
  }
  return Math.min(0.95, albedo);
}

/** The moon's albedo (SurfaceAlbedo for the moon). */
export function MoonAlbedo(x: number, y: number, z: number) {
  return SurfaceAlbedo(MoonIndex, x, y, z);
}
