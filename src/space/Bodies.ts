import type { ReadonlyVec3 } from "gl-matrix";
import type { Gas } from "./Gases";

/**
 * The solar system's bodies the game has, as the solar system explorer has
 * them (src/solar-system/common.glsl: its elements, orbits, poles, radii and
 * colours are copied from there): the planet (Earth), its moon, the other
 * seven planets and the moons the explorer has of theirs. The explorer's
 * dwarf planets, asteroids, comet and Charon aren't here.
 *
 * Pure data and maths (no WebGL), so the surface worker can use it too.
 * Positions here are equatorial (J2000: x towards the March equinox, z the
 * planet's north pole), in metres from the planet's centre; Planet.ts turns
 * them into the game's world with the turning sky (SetBodyFrames).
 */

/** What a body's ground is like, for its surface (BodySurface) and whether it can be landed on. */
export const enum Ground {
  /** The planet: its own terrain, sea, air, grass and trees. */
  Earth,
  /** Grey, cratered rock, with dark seas: the moon, Mercury, Callisto. */
  Cratered,
  /** Rock with plains and fewer craters, its own colours: Mars, Venus. */
  Rocky,
  /** Ice: bright, smoother, cracked, fewer craters. */
  Icy,
  /** Io: sulphur plains and volcanic pits, no impact craters. */
  Volcanic,
  /** A giant: no ground, only cloud tops in bands. Can't be landed on. */
  Giant,
}

/**
 * A body's aerosol (dust, haze or cloud) as measured: how much light it
 * puts out, how much of that it scatters rather than absorbs, which way it
 * scatters, and where it lies. One layer, the one that sets what's seen.
 */
export interface Aerosol {
  /** Vertical optical depth at 550 nm, from the ground (a giant's 1 bar level) to space. */
  readonly opticalDepth: number;
  /** Ångström exponent α: the optical depth goes as wavelength^−α (0 for grey). */
  readonly angstromExponent: number;
  /** Single-scattering albedo ω₀ at 680, 550 and 440 nm: the share of what it puts out that it scatters. */
  readonly singleScatteringAlbedo: readonly [number, number, number];
  /** Asymmetry parameter g: the mean cosine of the angle it scatters through. */
  readonly asymmetry: number;
  /** Height of its densest above the ground, metres (0: at the ground, thinning upwards). */
  readonly peakAltitude: number;
  /** How fast it thins away from there (either way), metres. */
  readonly scaleHeight: number;
}

/**
 * A gas that isn't mixed evenly through the air but lies in a layer of
 * its own (Earth's ozone, made and broken by sunlight in the stratosphere):
 * how much of it there is, and where.
 */
export interface GasLayer {
  /** How much is in a column from the ground to space, in Dobson units (a hundredth of a millimetre of it at 0 °C and 1 atm). */
  readonly column: number;
  /** Height of its densest above the ground, metres. */
  readonly peakAltitude: number;
  /** How far above and below that it thins away to none (evenly), metres. */
  readonly halfWidth: number;
}

/**
 * A body's air as measured (Atmosphere.ts works out its light from this
 * alone): its pressure and temperature at the ground (a giant's at its
 * 1 bar level, which its radius is), the gases in it and its aerosol.
 */
export interface Atmosphere {
  /** Pa. */
  readonly surfacePressure: number;
  /** K. */
  readonly surfaceTemperature: number;
  /** Mole fractions of its gases (Gases.ts). */
  readonly composition: Partial<Record<Gas, number>>;
  readonly aerosol?: Aerosol;
  /** Its ozone layer (Gases.ts' OzoneAbsorption), if it has one. */
  readonly ozone?: GasLayer;
}

export interface BodyInfo {
  readonly name: string;
  /** The explorer's index for it (common.glsl's bodyRad, bodyPole...). */
  readonly explorer: number;
  /** Equatorial radius, metres (the giants are drawn round). */
  readonly radius: number;
  /** Gravity at its surface (the cloud tops, on a giant), metres per second². */
  readonly gravity: number;
  /** The body it goes round (an index here), or -1 for the sun. */
  readonly parent: number;
  /** Its surface's colour (albedo), as the explorer's `col`. */
  readonly colour: ReadonlyVec3;
  /** Its ground's colour (albedo) under its air, where that's not how it looks from space (colour): Titan's, under its haze. */
  readonly groundColour?: ReadonlyVec3;
  readonly ground: Ground;
  /** A moon's orbit about its parent's equator (circular): radius (metres), turns a day (negative: backwards), and phase (turns) at MoonEpoch. */
  readonly orbit?: { radius: number, turnsPerDay: number, phase: number };
  /** Its rings' inner and outer radii, in its radii; and colour and how much light they block (0..1). */
  readonly rings?: { inner: number, outer: number, colour: ReadonlyVec3, opacity: number };
  /** Its air, if it has any (Atmosphere). */
  readonly atmosphere?: Atmosphere;
}

// Surface gravities (not in the explorer), and the air's pressures, temperatures and
// compositions, are NASA's planetary fact sheets' (NSSDC) unless a body's says otherwise.
export const Bodies: readonly BodyInfo[] = [
  { name: 'Earth', explorer: 3, radius: 6_371_000, gravity: 9.8, parent: -1, colour: [0.04, 0.08, 0.06], ground: Ground.Earth,
    // Aerosol: the global mean at 550 nm (MACv2: Kinne 2019, Tellus B): optical depth 0.12, ω₀ 0.94, g 0.70.
    // Not found, and taken as the common choices: its Ångström exponent (1.3, continental) and scale height (1.2 km).
    // Ozone: 300 Dobson units (the global mean), densest at 25 km and thinning evenly to none 15 km either side (the fit
    // to its mid-latitude profile that Bruneton 2017 and Hillaire 2020 use).
    atmosphere: { surfacePressure: 101_400, surfaceTemperature: 288, composition: { N2: 0.7808, O2: 0.2095, Ar: 0.00934, CO2: 0.00042 },
      aerosol: { opticalDepth: 0.12, angstromExponent: 1.3, singleScatteringAlbedo: [0.94, 0.94, 0.94], asymmetry: 0.70, peakAltitude: 0, scaleHeight: 1200 },
      ozone: { column: 300, peakAltitude: 25_000, halfWidth: 15_000 } } },
  { name: 'Moon', explorer: 17, radius: 1_737_400, gravity: 1.62, parent: 0, colour: [0.115, 0.113, 0.106], ground: Ground.Cratered },
  { name: 'Mercury', explorer: 1, radius: 2_439_000, gravity: 3.7, parent: -1, colour: [0.068, 0.065, 0.06], ground: Ground.Cratered },
  // (The explorer's Venus colour is its cloud deck; this is its ground's, dark basalt, under its air.)
  { name: 'Venus', explorer: 2, radius: 6_051_000, gravity: 8.87, parent: -1, colour: [0.16, 0.12, 0.08], ground: Ground.Rocky,
    // Cloud: optical depth 20–31 at 630 nm (Esposito 1983, in Titov 2018, SSRv 214:126; 29 and 38 at the Venera 11/12
    // sites), near-grey; "almost conservative" scattering (ω₀ ≈ 0.999; the upper cloud's unknown blue absorber's ω₀ not
    // found); g from Mie theory for its mode-2 droplets (1.0 µm, 75% H₂SO₄, n 1.44); densest at 50 km, a 6 km scale
    // height fitting its base at 48 km, top at 70 km and haze above (0.2–1).
    atmosphere: { surfacePressure: 9.2e6, surfaceTemperature: 737, composition: { CO2: 0.965, N2: 0.035 },
      aerosol: { opticalDepth: 30, angstromExponent: 0, singleScatteringAlbedo: [0.999, 0.999, 0.999], asymmetry: 0.74, peakAltitude: 50_000, scaleHeight: 6000 } } },
  { name: 'Mars', explorer: 4, radius: 3_389_500, gravity: 3.71, parent: -1, colour: [0.15, 0.05, 0.02], ground: Ground.Rocky,
    // Dust outside the storm season: optical depth 0.5, near-grey (1.5 µm grains; Appelbaum & Flood 1990, NASA TM-103623);
    // ω₀ 0.97 in the red and about 0.76 near 450 nm (after Wolff 2009, JGR 114, E00D04; 550 nm between), g 0.673 (MSL sky
    // radiance); mixed through the gas (Conrath 1975): its scale height.
    atmosphere: { surfacePressure: 636, surfaceTemperature: 214, composition: { CO2: 0.951, N2: 0.0259, Ar: 0.0194, O2: 0.0016 },
      aerosol: { opticalDepth: 0.5, angstromExponent: 0, singleScatteringAlbedo: [0.97, 0.90, 0.76], asymmetry: 0.673, peakAltitude: 0, scaleHeight: 11_000 } } },
  { name: 'Jupiter', explorer: 5, radius: 69_000_000, gravity: 24.79, parent: -1, colour: [0.45, 0.38, 0.32], ground: Ground.Giant,
    // (The giants' hazes above their clouds are measured near 1 µm only: their gas and methane alone here; the cloud deck is the ground's albedo.)
    atmosphere: { surfacePressure: 1e5, surfaceTemperature: 165, composition: { H2: 0.898, He: 0.102, CH4: 0.003 } } },
  { name: 'Saturn', explorer: 6, radius: 58_000_000, gravity: 10.44, parent: -1, colour: [0.55, 0.50, 0.35], ground: Ground.Giant,
    atmosphere: { surfacePressure: 1e5, surfaceTemperature: 134, composition: { H2: 0.963, He: 0.0325, CH4: 0.0045 } },
    // The C ring's inner edge to the A ring's outer (common.glsl's RING_C0, RING_A1), and their colour.
    rings: { inner: 1.2872, outer: 2.3582, colour: [0.62, 0.58, 0.50], opacity: 0.7 } },
  { name: 'Uranus', explorer: 7, radius: 25_000_000, gravity: 8.69, parent: -1, colour: [0.3, 0.6, 0.7], ground: Ground.Giant,
    // Methane below its cloud: 0.03 (Irwin 2022, arXiv:2201.04516).
    atmosphere: { surfacePressure: 1e5, surfaceTemperature: 76, composition: { H2: 0.825, He: 0.152, CH4: 0.03 } } },
  { name: 'Neptune', explorer: 8, radius: 24_000_000, gravity: 11.15, parent: -1, colour: [0.1, 0.25, 0.7], ground: Ground.Giant,
    // Methane below its cloud: about 0.04 at the equator (Karkoschka & Tomasko 2011).
    atmosphere: { surfacePressure: 1e5, surfaceTemperature: 72, composition: { H2: 0.80, He: 0.19, CH4: 0.04 } } },
  { name: 'Phobos', explorer: 18, radius: 11_080, gravity: 0.0057, parent: 4, colour: [0.075, 0.068, 0.060], ground: Ground.Cratered,
    orbit: { radius: 9.37600e6, turnsPerDay: 1 / 0.318910, phase: 0.41 } },
  { name: 'Deimos', explorer: 19, radius: 6_270, gravity: 0.003, parent: 4, colour: [0.078, 0.071, 0.063], ground: Ground.Cratered,
    orbit: { radius: 2.34632e7, turnsPerDay: 1 / 1.262441, phase: 0.86 } },
  { name: 'Io', explorer: 20, radius: 1_821_600, gravity: 1.796, parent: 5, colour: [0.62, 0.53, 0.30], ground: Ground.Volcanic,
    orbit: { radius: 4.21700e8, turnsPerDay: 1 / 1.769138, phase: 0.28 },
    // Patchy sulphur dioxide, 0.4–4 mPa (Lellouch 2015, arXiv:1502.05620), gas at 170 K: far too thin to see.
    atmosphere: { surfacePressure: 1e-3, surfaceTemperature: 170, composition: { SO2: 1 } } },
  { name: 'Europa', explorer: 21, radius: 1_560_800, gravity: 1.314, parent: 5, colour: [0.62, 0.60, 0.55], ground: Ground.Icy,
    orbit: { radius: 6.71034e8, turnsPerDay: 1 / 3.551181, phase: 0.49 } },
  { name: 'Ganymede', explorer: 22, radius: 2_634_100, gravity: 1.428, parent: 5, colour: [0.40, 0.36, 0.31], ground: Ground.Icy,
    orbit: { radius: 1.070412e9, turnsPerDay: 1 / 7.154553, phase: 0.77 } },
  { name: 'Callisto', explorer: 23, radius: 2_410_300, gravity: 1.235, parent: 5, colour: [0.21, 0.19, 0.16], ground: Ground.Cratered,
    orbit: { radius: 1.882709e9, turnsPerDay: 1 / 16.689018, phase: 0.12 } },
  { name: 'Enceladus', explorer: 24, radius: 252_100, gravity: 0.113, parent: 6, colour: [0.93, 0.95, 0.97], ground: Ground.Icy,
    orbit: { radius: 2.37948e8, turnsPerDay: 1 / 1.370218, phase: 0.55 } },
  { name: 'Rhea', explorer: 25, radius: 763_800, gravity: 0.264, parent: 6, colour: [0.72, 0.71, 0.68], ground: Ground.Icy,
    orbit: { radius: 5.27108e8, turnsPerDay: 1 / 4.518212, phase: 0.19 } },
  { name: 'Titan', explorer: 26, radius: 2_574_700, gravity: 1.352, parent: 6, colour: [0.45, 0.32, 0.16], ground: Ground.Rocky,
    orbit: { radius: 1.221870e9, turnsPerDay: 1 / 15.945000, phase: 0.63 },
    // Its ground at the Huygens site: dark, reddening, its albedo peaking at 0.18 near 830 nm (DISR: Tomasko 2005,
    // Karkoschka 2012); read off that slope at 680, 550 and 440 nm.
    groundColour: [0.15, 0.10, 0.06],
    // Huygens: 1467 hPa, 93.65 K (Fulchignoni 2005, Nature 438); methane 0.0565 near the ground (Niemann 2010, JGR 115).
    // Haze (Huygens DISR, Tomasko 2008, PSS 56, 669): optical depth 8.1 at 550 nm (5.6 at 680, 12.2 at 440: Ångström
    // 1.79), ω₀ 0.99, 0.965, 0.93 (30–80 km); from the ground up, thinning to half its depth by 80 km (a 112 km scale
    // height). Its asymmetry wasn't found: 0.65 is taken, as for fractal aggregates like its.
    atmosphere: { surfacePressure: 146_700, surfaceTemperature: 93.65, composition: { N2: 0.9425, CH4: 0.0565, H2: 0.001 },
      aerosol: { opticalDepth: 8.1, angstromExponent: 1.79, singleScatteringAlbedo: [0.99, 0.965, 0.93], asymmetry: 0.65, peakAltitude: 0, scaleHeight: 112_000 } } },
  { name: 'Iapetus', explorer: 27, radius: 734_500, gravity: 0.223, parent: 6, colour: [0.25, 0.23, 0.20], ground: Ground.Icy,
    orbit: { radius: 3.56082e9, turnsPerDay: 1 / 79.321500, phase: 0.94 } },
  { name: 'Miranda', explorer: 28, radius: 235_800, gravity: 0.079, parent: 7, colour: [0.33, 0.33, 0.32], ground: Ground.Icy,
    orbit: { radius: 1.29390e8, turnsPerDay: 1 / 1.413479, phase: 0.07 } },
  { name: 'Titania', explorer: 29, radius: 788_400, gravity: 0.379, parent: 7, colour: [0.36, 0.33, 0.30], ground: Ground.Icy,
    orbit: { radius: 4.35910e8, turnsPerDay: 1 / 8.705872, phase: 0.72 } },
  { name: 'Oberon', explorer: 30, radius: 761_400, gravity: 0.346, parent: 7, colour: [0.32, 0.29, 0.26], ground: Ground.Icy,
    orbit: { radius: 5.83520e8, turnsPerDay: 1 / 13.463239, phase: 0.33 } },
  { name: 'Triton', explorer: 31, radius: 1_353_400, gravity: 0.779, parent: 8, colour: [0.78, 0.74, 0.70], ground: Ground.Icy,
    orbit: { radius: 3.54759e8, turnsPerDay: -1 / 5.876854, phase: 0.58 },
    // Voyager's radio occultation: 1.4 Pa, 37.5 K, nearly all nitrogen (Zhang 2024, arXiv:2410.04595): too thin to see.
    atmosphere: { surfacePressure: 1.4, surfaceTemperature: 37.5, composition: { N2: 0.9997, CH4: 0.0002 } } },
];

/** The planet's and its moon's indices in Bodies. */
export const EarthIndex = 0, MoonIndex = 1;

/** A body's moons (indices), nearest first. */
export function MoonsOf(body: number) {
  return Bodies.map((_, i) => i).filter((i) => Bodies[i].parent === body);
}

/** Metres in an astronomical unit. */
export const AU = 149_597_870_700;
/** The moons' orbital phases (BodyInfo.orbit.phase) are at this many days after J2000 (common.glsl's MOON_EPOCH). */
const MoonEpoch = 9000;
/** The ecliptic's tilt to the equator, radians. */
const Obliquity = 23.439 * Math.PI / 180;

/** Days since J2000.0 for a date (`ms`, as Date.now()). */
export function DaysSinceJ2000(ms: number) {
  return ms / 86_400_000 - 10_957.5;
}

/** E - e sin E = M, by Newton's method (common.glsl's solveKepler). */
function solveKepler(M: number, e: number) {
  let E = e > 0.5 ? Math.PI : M;
  for (let k = 0; k < 10; k++)
    E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
  return E;
}

/** Orbital elements (AU, radians) to a heliocentric ecliptic position, metres. */
function keplerToEcliptic(a: number, e: number, inc: number, N: number, w: number, M: number): [number, number, number] {
  const E = solveKepler(M, e);
  const xv = a * (Math.cos(E) - e), yv = a * Math.sqrt(1 - e * e) * Math.sin(E);
  const v = Math.atan2(yv, xv), r = Math.hypot(xv, yv);
  const vw = v + w;
  return [
    r * (Math.cos(N) * Math.cos(vw) - Math.sin(N) * Math.sin(vw) * Math.cos(inc)) * AU,
    r * (Math.sin(N) * Math.cos(vw) + Math.cos(N) * Math.sin(vw) * Math.cos(inc)) * AU,
    r * Math.sin(vw) * Math.sin(inc) * AU,
  ];
}

const rad = Math.PI / 180;
const wrap = (degrees: number) => ((degrees % 360) + 360) % 360 * rad;

/**
 * A planet's position from the sun (the explorer's index: 1 to 8, 3 the
 * planet), ecliptic, metres, `days` after J2000: Schlyter's elements, as
 * the explorer's planetElements.
 */
export function HeliocentricEcliptic(explorer: number, days: number): [number, number, number] {
  // (Schlyter's day 0 is 1999 December 31.0, a day and a half before J2000.0.)
  const d = days + 1.5;
  let a: number, e: number, inc: number, N: number, w: number, M: number;
  switch (explorer) {
    case 1: a = 0.387098; e = 0.205635 + 5.59e-10 * d; inc = 7.0047 + 5.00e-8 * d; N = 48.3313 + 3.24587e-5 * d; w = 29.1241 + 1.01444e-5 * d; M = 168.6562 + 4.0923344368 * d; break;
    case 2: a = 0.723330; e = 0.006773 - 1.302e-9 * d; inc = 3.3946 + 2.75e-8 * d; N = 76.6799 + 2.46590e-5 * d; w = 54.8910 + 1.38374e-5 * d; M = 48.0052 + 1.6021302244 * d; break;
    case 3: {
      // The set gives the sun's orbit seen from the planet; the planet's is its negation.
      const sun = keplerToEcliptic(1, 0.016709 - 1.151e-9 * d, 0, 0, wrap(282.9404 + 4.70935e-5 * d), wrap(356.0470 + 0.9856002585 * d));
      return [-sun[0], -sun[1], -sun[2]];
    }
    case 4: a = 1.523688; e = 0.093405 + 2.516e-9 * d; inc = 1.8497 - 1.78e-8 * d; N = 49.5574 + 2.11081e-5 * d; w = 286.5016 + 2.92961e-5 * d; M = 18.6021 + 0.5240207766 * d; break;
    case 5: a = 5.20256; e = 0.048498 + 4.469e-9 * d; inc = 1.3030 - 1.557e-7 * d; N = 100.4542 + 2.76854e-5 * d; w = 273.8777 + 1.64505e-5 * d; M = 19.8950 + 0.0830853001 * d; break;
    case 6: a = 9.55475; e = 0.055546 - 9.499e-9 * d; inc = 2.4886 - 1.081e-7 * d; N = 113.6634 + 2.38980e-5 * d; w = 339.3939 + 2.97661e-5 * d; M = 316.9670 + 0.0334442282 * d; break;
    case 7: a = 19.18171 - 1.55e-8 * d; e = 0.047318 + 7.45e-9 * d; inc = 0.7733 + 1.9e-8 * d; N = 74.0005 + 1.3978e-5 * d; w = 96.6612 + 3.0565e-5 * d; M = 142.5905 + 0.011725806 * d; break;
    case 8: a = 30.05826 + 3.313e-8 * d; e = 0.008606 + 2.15e-9 * d; inc = 1.7700 - 2.55e-7 * d; N = 131.7806 + 3.0173e-5 * d; w = 272.8461 - 6.027e-6 * d; M = 260.2471 + 0.005995147 * d; break;
    default: throw new Error(`No orbit for the explorer's body ${explorer}`);
  }
  return keplerToEcliptic(a, e, inc * rad, wrap(N), wrap(w), wrap(M));
}

/** The explorer's world (x, y = the ecliptic's north, z) to ecliptic (common.glsl's worldToEcliptic). */
function explorerToEcliptic(v: ReadonlyVec3): [number, number, number] {
  return [v[0], -v[2], v[1]];
}

/** Ecliptic to equatorial (J2000), in place. */
export function EclipticToEquatorial(v: [number, number, number]) {
  const c = Math.cos(Obliquity), s = Math.sin(Obliquity);
  const y = v[1] * c - v[2] * s, z = v[1] * s + v[2] * c;
  v[1] = y; v[2] = z;
  return v;
}

/** A planet's north pole (the explorer's index), as the explorer's bodyPole: in its world. */
function explorerPole(explorer: number): ReadonlyVec3 {
  switch (explorer) {
    case 1: return [0.091378, 0.992467, 0.081600];
    case 2: return [0.018691, 0.999766, -0.010873];
    case 3: return [0.000000, 0.917482, -0.397777];
    case 4: return [0.446151, 0.893235, 0.055508];
    case 5: return [-0.014599, 0.999252, 0.035818];
    case 6: return [0.085479, 0.882520, -0.462442];
    case 7: return [-0.212000, 0.134363, 0.967989];
    case 8: return [0.355883, 0.882731, 0.306810];
    default: return [0, 1, 0];
  }
}

/** A body's north pole, equatorial, unit. Moons keep their planet's (tidally locked, in its equator). */
export function PoleEquatorial(body: number): [number, number, number] {
  const b = Bodies[body];
  const owner = b.parent > 0 ? Bodies[b.parent] : b;
  return EclipticToEquatorial(explorerToEcliptic(explorerPole(owner.explorer)));
}

/**
 * A moon's offset from its planet (not the moon's: DayNight places that),
 * equatorial, metres, `days` after J2000: round its planet's equator,
 * starting from the explorer's frame (common.glsl's moonOffset and
 * buildFrame). Sizes, distances, periods and planes are real; where along
 * its orbit isn't (the explorer's choice too).
 */
export function MoonOffsetEquatorial(body: number, days: number): [number, number, number] {
  const b = Bodies[body];
  const orbit = b.orbit!;
  const up = explorerPole(Bodies[b.parent].explorer);
  const ref: ReadonlyVec3 = Math.abs(up[2]) < 0.98 ? [0, 0, 1] : [1, 0, 0];
  // bx = normalize(up × ref), bz = bx × up, as buildFrame.
  const bx = [up[1] * ref[2] - up[2] * ref[1], up[2] * ref[0] - up[0] * ref[2], up[0] * ref[1] - up[1] * ref[0]];
  const length = Math.hypot(bx[0], bx[1], bx[2]);
  for (let k = 0; k < 3; k++) bx[k] /= length;
  const bz = [bx[1] * up[2] - bx[2] * up[1], bx[2] * up[0] - bx[0] * up[2], bx[0] * up[1] - bx[1] * up[0]];
  const turns = orbit.turnsPerDay * (days - MoonEpoch) + orbit.phase;
  const th = 2 * Math.PI * (turns - Math.floor(turns));
  const c = Math.cos(th), s = Math.sin(th);
  const explorerWorld: ReadonlyVec3 = [(c * bx[0] + s * bz[0]) * orbit.radius, (c * bx[1] + s * bz[1]) * orbit.radius, (c * bx[2] + s * bz[2]) * orbit.radius];
  return EclipticToEquatorial(explorerToEcliptic(explorerWorld));
}

/**
 * Where every body other than the planet and its moon is, `days` after
 * J2000: equatorial, metres from the planet's centre, into `out` (indexed
 * as Bodies; the planet's and the moon's left alone). And the sun's.
 */
export function PlaceBodies(days: number, out: Float64Array[], sun: Float64Array) {
  const earth = HeliocentricEcliptic(3, days);
  const s = EclipticToEquatorial([-earth[0], -earth[1], -earth[2]]);
  sun.set(s);
  for (let i = 0; i < Bodies.length; i++) {
    const b = Bodies[i];
    if (i === EarthIndex || i === MoonIndex || b.parent >= 0)
      continue;
    const h = HeliocentricEcliptic(b.explorer, days);
    out[i].set(EclipticToEquatorial([h[0] - earth[0], h[1] - earth[1], h[2] - earth[2]]));
  }
  for (let i = 0; i < Bodies.length; i++) {
    const b = Bodies[i];
    if (i === MoonIndex || b.parent <= 0)
      continue;
    const offset = MoonOffsetEquatorial(i, days);
    const parent = out[b.parent];
    out[i].set([parent[0] + offset[0], parent[1] + offset[1], parent[2] + offset[2]]);
  }
}

/**
 * Within this far of its centre, metres, a body is the one that counts
 * (gravity, up, the ground): the planets' spheres of influence against the
 * sun, the moons' Hill spheres against their planet (the moon's comes to
 * about 60,000 km, where its pull outdoes the planet's). At least four
 * radii, so tiny moons (Phobos's Hill sphere barely clears its ground) can
 * still be flown round.
 */
export const Reach: readonly number[] = Bodies.map((b, i) => {
  const SunGM = 1.32712e20;
  const gm = (body: BodyInfo) => body.gravity * body.radius * body.radius;
  if (i === EarthIndex)
    return Infinity;
  if (b.parent < 0) {
    return Math.max(4 * b.radius, Math.hypot(...HeliocentricEcliptic(b.explorer, 0)) * (gm(b) / SunGM) ** 0.4);
  }
  const parent = Bodies[b.parent];
  const distance = i === MoonIndex ? 384_400_000 : b.orbit!.radius;
  return Math.max(4 * b.radius, distance * Math.cbrt(gm(b) / (3 * gm(parent))));
});

/** A body's ground's colour (albedo): under its air (groundColour) where that's not how it looks from space. */
export function GroundColour(body: number) {
  return Bodies[body].groundColour ?? Bodies[body].colour;
}
