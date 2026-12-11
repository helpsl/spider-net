import type { Aerosol, Atmosphere } from "./Bodies";
import { Bodies, EarthIndex, GroundColour } from "./Bodies";
import { Gases as GasTable, MolarGasConstant, Boltzmann, Loschmidt, OzoneAbsorption, DobsonUnit, type Gas, type GasProperties } from "./Gases";

const Gases: Record<Gas, GasProperties> = GasTable;

/**
 * Light in a body's air, from what its air is (Bodies.ts's Atmosphere:
 * pressure, temperature, the gases in it and its aerosol), and nothing
 * else: the gas's Rayleigh scattering (the blue sky, red sunsets) from each
 * gas's refractivity, what the gas absorbs (methane: the ice giants' blue),
 * and the aerosol's (dust, haze, cloud) scattering and absorbing from its
 * measured optical depth, single-scattering albedo and asymmetry.
 *
 * Seen along a view ray, marched in a few steps, light is scattered towards
 * the camera twice over:
 * - Once, straight from the sun: through the air between the sun and each
 *   step (the Chapman approximation: an analytic optical depth, no inner
 *   march), then turned with the gas's and the aerosol's phase functions.
 * - More than once: the diffuse light the sky and the ground make, worked
 *   out for the whole column at once with the delta-Eddington two-stream
 *   approximation (Joseph, Wiscombe & Weinman 1976): closed form, from the
 *   column's optical depth, single-scattering albedo and asymmetry and the
 *   ground's albedo. This is what lights a thick air's sky and ground (Venus's,
 *   Titan's) where hardly any sunlight comes straight through.
 *
 * Colours are three wavelengths (Wavelengths). Everything is camera-relative:
 * the camera at the origin, the body's centre at u_centreFromCamera.
 * Radiance is in units of the sunlight above the planet's air (Display).
 */

type Colour = [number, number, number];

/** The wavelengths the red, green and blue channels stand for, metres. */
export const Wavelengths: Colour = [680e-9, 550e-9, 440e-9];
/** The wavelength aerosols' optical depths are measured at (Aerosol.opticalDepth), metres. */
const AerosolWavelength = 550e-9;
/**
 * Earth's low haze (mist, dust, smoke in the boundary layer) lying in the
 * lowlands and valleys: aerosol like the rest of Earth's, thinning out with
 * height above the sea faster (its scale height, metres). How much there
 * is varies through the day (DayNight.HazeOpticalDepth: thickest just after dawn).
 */
const HazeScaleHeight = 300;
/** The sunlight going in, above the planet's air: its irradiance across the beam, the unit all light here is in (Display). */
const SunIntensity = 1;
/** How far up the air is drawn: this many scale heights (the gas's, or the aerosol's above its densest), where what's left is a twenty-thousandth. */
const ScaleHeightsDrawn = 10;

/** A body's air as the shaders take it: scattering and absorbing coefficients per metre, heights in metres (OpticsOf works them out). */
export interface Optics {
  /** The gas's Rayleigh scattering at the ground, per colour. */
  readonly rayleighScattering: Colour;
  /** What the gas absorbs at the ground, per colour. */
  readonly gasAbsorption: Colour;
  /** The aerosol's scattering where it's densest, per colour. */
  readonly aerosolScattering: Colour;
  /** The aerosol's extinction (scattering and absorbing) there. */
  readonly aerosolExtinction: Colour;
  /** Its asymmetry parameter (the mean cosine it scatters through). */
  readonly aerosolAsymmetry: number;
  readonly gasScaleHeight: number;
  readonly aerosolScaleHeight: number;
  /** Height of the aerosol's densest above the ground (0: at the ground). */
  readonly aerosolPeak: number;
  /** What its ozone layer absorbs where it's densest, per colour; the height of that above the ground; and how far either side of it the layer thins to none (0: no layer). */
  readonly ozoneAbsorption: Colour;
  readonly ozonePeak: number;
  readonly ozoneHalfWidth: number;
  /** Top of the air drawn, above the ground. */
  readonly top: number;
  /** The ground's albedo, per colour: the light it sends back up into the air. */
  readonly groundAlbedo: Colour;
  /** The body's radius, metres. */
  readonly radius: number;
  /**
   * The height splitting the air in two for the diffuse light (the shaders'
   * diffuseLight): half the column's optical depth (at 550 nm) above it,
   * half below. Its light worked out layer by layer: two are enough to be
   * within a few per cent of it worked out height by height (on Titan, the
   * haze above the methane makes it orange; one layer would mix them).
   */
  readonly layerSplit: number;
  /** The layers above and below it. */
  readonly upper: DiffuseLayer;
  readonly lower: DiffuseLayer;
}

/** A layer of the air, for the diffuse light: its optical depth, single-scattering albedo and asymmetry, per colour, delta-Eddington scaled. */
export interface DiffuseLayer {
  readonly depth: Colour;
  readonly albedo: Colour;
  readonly asymmetry: Colour;
  /** How the scaling shrinks optical depth in it (1 − ω g²), per colour: a depth in the air times this is one in the scaled layer. */
  readonly depthScale: Colour;
}

/** The optical depth of an aerosol, from the ground to space, at a wavelength: its measured one at 550 nm, by its Ångström exponent. */
function AerosolOpticalDepth(aerosol: Aerosol, wavelength: number) {
  return aerosol.opticalDepth * (wavelength / AerosolWavelength) ** -aerosol.angstromExponent;
}

/** How much of an aerosol is above `height` (in metres of it as densest, so a scale height for one lying on the ground). */
function AerosolColumn(height: number, peak: number, scaleHeight: number) {
  return height >= peak ? scaleHeight * Math.exp(-(height - peak) / scaleHeight) : scaleHeight * (2 - Math.exp(-(peak - height) / scaleHeight));
}

/** How much of a layer (densest at `peak`, thinning evenly to none `halfWidth` above and below it; no layer at 0) is above `height`, in metres of it as densest. The shaders' ozoneColumn. */
function LayerColumn(height: number, peak: number, halfWidth: number) {
  if (halfWidth <= 0) return 0;
  const t = Math.max(-1, Math.min(1, (height - peak) / halfWidth));
  return halfWidth * (t >= 0 ? 0.5 * (1 - t) * (1 - t) : 1 - 0.5 * (1 + t) * (1 + t));
}

/**
 * How much of such a layer a ray meets from `x` (a height) out to space,
 * over the square root of how far above its lowest point (at height
 * `lowest`) it is at each height: what's along it, but for a factor
 * (LayerToLight). The shaders' ozoneBeyond.
 */
function LayerBeyond(x: number, lowest: number, peak: number, halfWidth: number) {
  const lo = peak - halfWidth, hi = peak + halfWidth;
  const a = Math.max(lo, Math.min(peak, Math.max(x, lowest))), b = Math.max(peak, Math.min(hi, Math.max(x, lowest)));
  const root = (h: number) => Math.sqrt(Math.max(h - lowest, 0));
  const ua = root(a), up = root(peak), ub = root(b), uh = root(hi);
  const rising = (peak - a) / Math.max(ua + up, 1e-3) * ((lowest - lo) + (ua * ua + ua * up + up * up) / 3);
  const falling = (hi - b) / Math.max(ub + uh, 1e-3) * ((hi - lowest) - (ub * ub + ub * uh + uh * uh) / 3);
  return 2 * (rising + falling) / halfWidth;
}

/**
 * How much of such a layer is along the way from radius `r` to space at
 * cosine `mu` from the vertical (below the horizontal: down through the
 * ray's lowest point and out again), in metres of it as densest, on a
 * body of `radius`. A layer well off the ground isn't met as the air low
 * down is (Chapman's factor): a ray that grazes the ground goes through it
 * at a slant of only fifteen or so, and one that passes through the layer
 * itself, sideways, far longer. The shaders' ozoneToLight.
 */
function LayerToLight(r: number, mu: number, radius: number, peak: number, halfWidth: number) {
  if (halfWidth <= 0) return 0;
  const nearest = r * Math.sqrt(Math.max(1 - mu * mu, 0)), lowest = nearest - radius, gap = Math.max(peak - lowest, 0);
  // (A step dh up the layer is this much of the ray, over the root of its height above the lowest point: taken as where the layer's densest.)
  const along = (gap + nearest) / Math.sqrt(Math.max(gap + 2 * nearest, 1e-6));
  const beyond = LayerBeyond(r - radius, lowest, peak, halfWidth);
  return along * (mu >= 0 ? beyond : 2 * LayerBeyond(lowest, lowest, peak, halfWidth) - beyond);
}

/** A body's air (Bodies.ts) as the shaders take it; null for an airless body. */
export function OpticsOf(body: number): Optics | null {
  return optics[body];
}

function OpticsFrom(atmosphere: Atmosphere, gravity: number, radius: number, groundAlbedo: Colour): Optics {
  const { surfacePressure, surfaceTemperature, composition, aerosol, ozone } = atmosphere;
  const species = Object.entries(composition) as [Gas, number][];
  // The gas: its mean molar mass sets how fast it thins (an isothermal
  // scale height, RT/Mg); its number density at the ground, how much there is.
  const molarMass = species.reduce((sum, [gas, fraction]) => sum + fraction * Gases[gas].molarMass, 0);
  const gasScaleHeight = MolarGasConstant * surfaceTemperature / (molarMass * gravity);
  const numberDensity = surfacePressure / (Boltzmann * surfaceTemperature);
  // Each molecule's Rayleigh cross-section, 32π³(n−1)²/(3N²λ⁴) times its
  // King factor, from its refractivity n−1 at N, Loschmidt's number.
  const rayleighScattering = Wavelengths.map((wavelength, i) => numberDensity * species.reduce((sum, [gas, fraction]) =>
    sum + fraction * 32 * Math.PI ** 3 * Gases[gas].refractivity[i] ** 2 / (3 * Loschmidt ** 2 * wavelength ** 4) * Gases[gas].kingFactor, 0)) as Colour;
  const gasAbsorption = [0, 1, 2].map((i) => numberDensity * species.reduce((sum, [gas, fraction]) =>
    sum + fraction * (Gases[gas].absorption?.[i] ?? 0), 0)) as Colour;
  // The aerosol: its optical depth over how much of it there is above the
  // ground is its extinction where it's densest; its albedo splits that.
  const peak = aerosol?.peakAltitude ?? 0, aerosolScaleHeight = aerosol?.scaleHeight ?? 1000;
  const column = AerosolColumn(0, peak, aerosolScaleHeight);
  const aerosolExtinction = Wavelengths.map((wavelength) => aerosol ? AerosolOpticalDepth(aerosol, wavelength) / column : 0) as Colour;
  const aerosolScattering = aerosolExtinction.map((extinction, i) => extinction * (aerosol?.singleScatteringAlbedo[i] ?? 1)) as Colour;
  const aerosolAsymmetry = aerosol?.asymmetry ?? 0;
  // The ozone: its column over the layer's depth (its half-width, for one thinning evenly either side) is how much there is where it's densest.
  const ozonePeak = ozone?.peakAltitude ?? 0, ozoneHalfWidth = ozone?.halfWidth ?? 0;
  const ozoneAbsorption = OzoneAbsorption.map((crossSection) => ozone ? crossSection * ozone.column * DobsonUnit / ozone.halfWidth : 0) as Colour;
  const ozoneAbove = (height: number) => LayerColumn(height, ozonePeak, ozoneHalfWidth);
  const top = Math.max(peak + ScaleHeightsDrawn * aerosolScaleHeight * (aerosol ? 1 : 0), ScaleHeightsDrawn * gasScaleHeight);
  // How much gas and aerosol is above a height (as GLSL's gasColumn, aerosolColumn).
  const gasAbove = (height: number) => gasScaleHeight * Math.exp(-height / gasScaleHeight);
  const aerosolAbove = (height: number) => AerosolColumn(height, peak, aerosolScaleHeight);
  const depthAbove = (height: number, i: number) => (rayleighScattering[i] + gasAbsorption[i]) * gasAbove(height) + aerosolExtinction[i] * aerosolAbove(height)
    + ozoneAbsorption[i] * ozoneAbove(height);
  // The layers: split where half the column's optical depth is above (at 550 nm).
  let low = 0, high = top;
  for (let n = 0; n < 60; n++) {
    const middle = (low + high) / 2;
    if (depthAbove(middle, 1) > depthAbove(0, 1) / 2) low = middle; else high = middle;
  }
  const layerSplit = (low + high) / 2;
  // A layer between two heights: what's scattered over what's put out, and the mean cosine of the scattering (the gas's is 0).
  const layer = (bottom: number, top: number): DiffuseLayer => {
    const depth: number[] = [], albedo: number[] = [], asymmetry: number[] = [], depthScale: number[] = [];
    for (let i = 0; i < 3; i++) {
      const gas = gasAbove(bottom) - gasAbove(top), aerosolAmount = aerosolAbove(bottom) - aerosolAbove(top);
      const gasScattered = rayleighScattering[i] * gas, aerosolScattered = aerosolScattering[i] * aerosolAmount;
      const extinction = (rayleighScattering[i] + gasAbsorption[i]) * gas + aerosolExtinction[i] * aerosolAmount
        + ozoneAbsorption[i] * (ozoneAbove(bottom) - ozoneAbove(top));
      const w = extinction > 0 ? (gasScattered + aerosolScattered) / extinction : 0;
      const g = gasScattered + aerosolScattered > 0 ? aerosolScattered * aerosolAsymmetry / (gasScattered + aerosolScattered) : 0;
      // Delta-Eddington: the forward peak (a g² share of what's scattered) counted as not scattered at all.
      const forward = g * g;
      depthScale.push(1 - w * forward);
      depth.push(extinction * (1 - w * forward));
      albedo.push(w * (1 - forward) / (1 - w * forward));
      asymmetry.push(g / (1 + g));
    }
    return { depth: depth as Colour, albedo: albedo as Colour, asymmetry: asymmetry as Colour, depthScale: depthScale as Colour };
  };
  return {
    rayleighScattering, gasAbsorption, aerosolScattering, aerosolExtinction, aerosolAsymmetry, gasScaleHeight, aerosolScaleHeight,
    aerosolPeak: peak, ozoneAbsorption, ozonePeak, ozoneHalfWidth, top, groundAlbedo, radius, layerSplit, upper: layer(layerSplit, Infinity), lower: layer(0, layerSplit),
  };
}

/**
 * Each body's air for flying through (Ship.ts): its density at the surface
 * (its radius; a giant's at 1 bar), kg/m³, an ideal gas, P M / (R T), and
 * the scale height it thins over, RT / (M g), as OpticsFrom's gas.
 */
const AirMass = Bodies.map((body) => {
  const atmosphere = body.atmosphere;
  if (!atmosphere)
    return null;
  const { surfacePressure, surfaceTemperature, composition } = atmosphere;
  const molarMass = (Object.entries(composition) as [Gas, number][]).reduce((sum, [gas, fraction]) => sum + fraction * Gases[gas].molarMass, 0);
  return {
    surfaceDensity: surfacePressure * molarMass / (MolarGasConstant * surfaceTemperature),
    scaleHeight: MolarGasConstant * surfaceTemperature / (molarMass * body.gravity),
  };
});

/** The density of a body's air `height` above its surface (its radius), kg/m³ (none for an airless body). */
export function AirDensity(body: number, height: number) {
  const air = AirMass[body];
  return air ? air.surfaceDensity * Math.exp(-height / air.scaleHeight) : 0;
}

/**
 * How far the air `height` above a body is as good as none (0 in air as
 * thick as Earth's low down, 1 where it's as thin as Earth's 40 km up or
 * thinner, or there's none): for what goes by the air round a ship, its
 * flame's shape and the sky's light on it.
 */
export function ThinAir(body: number, height: number) {
  const ratio = AirDensity(body, height) / AirMass[EarthIndex]!.surfaceDensity;
  if (ratio <= 0)
    return 1;
  // (As thin as Earth's this high up.)
  const t = Math.max(0, Math.min(1, (-AirMass[EarthIndex]!.scaleHeight * Math.log(ratio) - 4000) / 36000));
  return t * t * (3 - 2 * t);
}

/** An air whose whole column puts out less than this much light (optical depth, every colour) can't be seen: not drawn (Io's, Triton's). */
const Visible = 0.01;

const optics = Bodies.map((body, index) => {
  const o = body.atmosphere ? OpticsFrom(body.atmosphere, body.gravity, body.radius, [...GroundColour(index)] as Colour) : null;
  return o && Math.max(...[0, 1, 2].map((i) => o.upper.depth[i] / o.upper.depthScale[i] + o.lower.depth[i] / o.lower.depthScale[i])) >= Visible ? o : null;
});
/** Earth's air (OpticsOf(EarthIndex)): the one built into AtmosphereGLSL. */
export const EarthOptics = optics[EarthIndex]!;
/** Top of Earth's air above the sea, metres. */
export const AtmosphereHeight = EarthOptics.top;

/**
 * Earth's low haze as AtmosphereGLSL's u_haze: from its optical depth (at
 * 550 nm, DayNight.HazeOpticalDepth) to how dense it is at the sea against
 * Earth's aerosol where that's densest.
 */
export function HazeDensity(opticalDepth: number) {
  return opticalDepth / (HazeScaleHeight * EarthOptics.aerosolExtinction[1] || 1);
}

/**
 * The light on level ground under a clear sky by the sun's height, as
 * measured (Seidelmann, Explanatory Supplement to the Astronomical
 * Almanac, 1992, after Brown 1952): the log (base 10) of its lux is
 * c0 + c1 x + c2 x² + c3 x³, x the sun's height in degrees over 90; each
 * row the height (degrees) it holds down to, then c0 to c3. 759 lux with
 * the sun on the horizon, 3.4 at the end of civil twilight (-6 degrees),
 * 0.008 at the end of nautical (-12), 0.0006 at the end of astronomical
 * (-18): the night sky's own, which is counted apart (DayNight).
 */
const TwilightFit: readonly (readonly number[])[] = [
  [-0.8, 2.88, 22.26, -207.64, 1034.30],
  [-5, 2.88, 21.81, -258.11, -858.36],
  [-12, 2.70, 12.17, -431.69, -1899.83],
  [-18, 13.84, 262.72, 1447.42, 2797.93],
];
const TwilightLog = (degrees: number) => {
  const [, c0, c1, c2, c3] = TwilightFit.find(([from]) => degrees >= from!) ?? TwilightFit[3]!;
  const x = degrees / 90;
  return c0! + x * (c1! + x * (c2! + x * c3!));
};
/** The night sky's own light on the ground there (the fit's at -18 degrees), against the light with the sun on the horizon. */
const TwilightNight = 10 ** (TwilightLog(-18) - TwilightLog(0));

/**
 * How much of the sky's diffuse light is left with the light below the
 * horizon, against it on the horizon (`height`: the sine of its height,
 * below 0): as twilight really fades (TwilightFit), to none at -18
 * degrees. The shaders' twilight().
 */
export function Twilight(height: number) {
  if (height >= 0)
    return 1;
  const degrees = Math.asin(Math.max(-1, height)) * 180 / Math.PI;
  return degrees <= -18 ? 0 : Math.max(10 ** (TwilightLog(degrees) - TwilightLog(0)) - TwilightNight, 0);
}

const f = (v: number) => v.toExponential(5);
const v3 = (c: readonly number[]) => `vec3(${c.map(f).join(', ')})`;
/** Every name OpticsGLSL declares, as uniforms (AirUniforms) or constants. */
const OpticsNames = ['RayleighScattering', 'GasAbsorption', 'AerosolScattering', 'AerosolExtinction', 'AerosolAsymmetry', 'GasScaleHeight',
  'AerosolScaleHeight', 'AerosolPeak', 'OzoneAbsorption', 'OzonePeak', 'OzoneHalfWidth', 'GroundRadius', 'AtmosphereRadius', 'SunIntensity', 'GroundAlbedo', 'LayerSplit', 'UpperDepth',
  'UpperAlbedo', 'UpperAsymmetry', 'UpperDepthScale', 'LowerDepth', 'LowerAlbedo', 'LowerAsymmetry', 'LowerDepthScale'];

/**
 * The scattering GLSL for an air: Earth's, its numbers built in
 * (AtmosphereGLSL); or any body's, from uniforms (AirUniforms sets them).
 * `suffix` is added to every name it declares (bar u_toSun, which it
 * leaves to the shader when there is one), so a shader can have two: Earth's and a body's.
 */
function airGLSL(earth: boolean, suffix: string) {
  const o = EarthOptics;
  const declarations = earth ? `
const vec3 RayleighScattering = ${v3(o.rayleighScattering)};
const vec3 GasAbsorption = ${v3(o.gasAbsorption)};
const vec3 AerosolScattering = ${v3(o.aerosolScattering)};
const vec3 AerosolExtinction = ${v3(o.aerosolExtinction)};
const float AerosolAsymmetry = ${o.aerosolAsymmetry.toFixed(4)};
const float GasScaleHeight = ${o.gasScaleHeight.toFixed(1)};
const float AerosolScaleHeight = ${o.aerosolScaleHeight.toFixed(1)};
const float AerosolPeak = ${o.aerosolPeak.toFixed(1)};
const vec3 OzoneAbsorption = ${v3(o.ozoneAbsorption)};
const float OzonePeak = ${o.ozonePeak.toFixed(1)};
const float OzoneHalfWidth = ${o.ozoneHalfWidth.toFixed(1)};
const float GroundRadius = ${Bodies[EarthIndex].radius.toFixed(1)};
const float AtmosphereRadius = ${(Bodies[EarthIndex].radius + o.top).toFixed(1)};
const float SunIntensity = ${SunIntensity.toFixed(1)};
const vec3 GroundAlbedo = ${v3(o.groundAlbedo)};
const float LayerSplit = ${o.layerSplit.toFixed(1)};
const vec3 UpperDepth = ${v3(o.upper.depth)};
const vec3 UpperAlbedo = ${v3(o.upper.albedo)};
const vec3 UpperAsymmetry = ${v3(o.upper.asymmetry)};
const vec3 UpperDepthScale = ${v3(o.upper.depthScale)};
const vec3 LowerDepth = ${v3(o.lower.depth)};
const vec3 LowerAlbedo = ${v3(o.lower.albedo)};
const vec3 LowerAsymmetry = ${v3(o.lower.asymmetry)};
const vec3 LowerDepthScale = ${v3(o.lower.depthScale)};
` : `
uniform vec3 RayleighScattering, GasAbsorption;   // the gas's, per metre at the ground
uniform vec3 AerosolScattering, AerosolExtinction; // the aerosol's, per metre where densest
uniform float AerosolAsymmetry;
uniform vec3 OzoneAbsorption;      // its ozone layer's, per metre where densest
uniform float OzonePeak, OzoneHalfWidth;           // that height, and how far either side it thins to none (0: no layer)
uniform float GasScaleHeight, AerosolScaleHeight, AerosolPeak, GroundRadius, AtmosphereRadius;
uniform float SunIntensity;        // the sunlight going in, as bright as it is there
uniform vec3 GroundAlbedo;         // for the diffuse light (Optics)
uniform float LayerSplit;
uniform vec3 UpperDepth, UpperAlbedo, UpperAsymmetry, UpperDepthScale, LowerDepth, LowerAlbedo, LowerAsymmetry, LowerDepthScale;
`;
  const glsl = `${declarations}
const float HazeScaleHeight = ${HazeScaleHeight.toFixed(1)};

uniform vec3 u_centreFromCamera;   // the body's centre, relative to the camera
${suffix ? '' : 'uniform vec3 u_toSun;              // unit vector towards the sun'}
uniform float u_haze;              // Earth's low haze at the sea, against its aerosol where densest (HazeDensity; Earth's only)
${AtmosphereFunctions}`;
  if (!suffix)
    return glsl;
  const names = [...OpticsNames, 'HazeScaleHeight', 'u_centreFromCamera', 'u_haze', 'raySphere', 'gasColumn', 'aerosolColumn', 'aerosolDensity',
    'ozoneDensity', 'ozoneColumn', 'ozoneBeyond', 'ozoneToLight', 'chapman', 'opticalDepthToLight', 'lightTransmittance', 'sunTransmittance', 'twilight', 'rayleighPhase', 'aerosolPhase', 'Diffuse', 'beamCosine', 'layerSolution', 'diffuseLight',
    'meanDiffuse', 'scatteringFrom', 'scattering'];
  return glsl.replace(new RegExp(`\\b(${names.join('|')})\\b`, 'g'), `$1${suffix}`);
}

const AtmosphereFunctions = `
// Distances along the ray (from origin \`ro\`, unit direction \`rd\`) where it
// enters and leaves a sphere; (-1, -1) if it misses.
vec2 raySphere(vec3 ro, vec3 rd, vec3 centre, float radius) {
  vec3 oc = ro - centre;
  float b = dot(oc, rd);
  float c = dot(oc, oc) - radius * radius;
  float h = b * b - c;
  if (h < 0.0) return vec2(-1.0);
  h = sqrt(h);
  return vec2(-b - h, -b + h);
}

// How much gas, and aerosol, is above a height (in metres of it as at the
// ground, or as where the aerosol is densest), and how dense the aerosol is
// there (against its densest; with Earth's low haze).
float gasColumn(float height) { return GasScaleHeight * exp(-height / GasScaleHeight); }
float aerosolColumn(float height) {
  return height >= AerosolPeak ? AerosolScaleHeight * exp(-(height - AerosolPeak) / AerosolScaleHeight)
    : AerosolScaleHeight * (2.0 - exp(-(AerosolPeak - height) / AerosolScaleHeight));
}
float aerosolDensity(float height) {
  float haze = height < 4000.0 ? u_haze * exp(-height / HazeScaleHeight) : 0.0;
  return exp(-abs(height - AerosolPeak) / AerosolScaleHeight) + haze;
}

// The ozone layer: how dense it is at a height (against its densest), and
// how much of it is above (in metres of it as densest). None with no layer.
float ozoneDensity(float height) {
  return OzoneHalfWidth > 0.0 ? max(1.0 - abs(height - OzonePeak) / OzoneHalfWidth, 0.0) : 0.0;
}
float ozoneColumn(float height) {
  if (OzoneHalfWidth <= 0.0) return 0.0;
  float t = clamp((height - OzonePeak) / OzoneHalfWidth, -1.0, 1.0);
  return OzoneHalfWidth * (t >= 0.0 ? 0.5 * (1.0 - t) * (1.0 - t) : 1.0 - 0.5 * (1.0 + t) * (1.0 + t));
}
// How much of it a ray meets from height x out to space, over the square
// root of how far above the ray's lowest point (at height 'lowest') it is
// at each height (LayerBeyond).
float ozoneBeyond(float x, float lowest) {
  float lo = OzonePeak - OzoneHalfWidth, hi = OzonePeak + OzoneHalfWidth, from = max(x, lowest);
  float a = clamp(from, lo, OzonePeak), b = clamp(from, OzonePeak, hi);
  vec4 u = sqrt(max(vec4(a, OzonePeak, b, hi) - lowest, 0.0));
  float rising = (OzonePeak - a) / max(u.x + u.y, 1e-3) * ((lowest - lo) + (u.x * u.x + u.x * u.y + u.y * u.y) / 3.0);
  float falling = (hi - b) / max(u.z + u.w, 1e-3) * ((hi - lowest) - (u.z * u.z + u.z * u.w + u.w * u.w) / 3.0);
  return 2.0 * (rising + falling) / OzoneHalfWidth;
}
// How much of it is along the way from radius r to space at cosine mu
// from the vertical (below the horizontal: through the ray's lowest point
// and out again). A layer well off the ground isn't met as the air low
// down is: this follows the ray through it (LayerToLight).
float ozoneToLight(float r, float mu) {
  if (OzoneHalfWidth <= 0.0) return 0.0;
  float nearest = r * sqrt(max(1.0 - mu * mu, 0.0)), lowest = nearest - GroundRadius, gap = max(OzonePeak - lowest, 0.0);
  float along = (gap + nearest) / sqrt(max(gap + 2.0 * nearest, 1e-6));
  float beyond = ozoneBeyond(r - GroundRadius, lowest);
  return along * (mu >= 0.0 ? beyond : 2.0 * ozoneBeyond(lowest, lowest) - beyond);
}

// Chapman's grazing factor: how much longer a path at cosine mu from the
// vertical is through a layer of scale height H, than straight up.
float chapman(float mu, float H) { return sqrt(mu * mu + H / (GroundRadius * 1.570796)); }

// Optical depth, per colour, from radius r to space at cosine mu from the
// vertical (below the horizontal: reflected through the ray's lowest point).
vec3 opticalDepthToLight(float r, float mu) {
  float height = max(r - GroundRadius, 0.0);
  float gas = gasColumn(height) / chapman(mu, GasScaleHeight);
  float aerosol = aerosolColumn(height) / chapman(mu, AerosolScaleHeight);
  float haze = u_haze * HazeScaleHeight * exp(-height / HazeScaleHeight) / chapman(mu, HazeScaleHeight);
  if (mu < 0.0) {
    float lowest = max(r * sqrt(max(1.0 - mu * mu, 0.0)) - GroundRadius, 0.0);
    gas = 2.0 * gasColumn(lowest) / chapman(0.0, GasScaleHeight) - gas;
    aerosol = 2.0 * aerosolColumn(lowest) / chapman(0.0, AerosolScaleHeight) - aerosol;
    haze = 2.0 * u_haze * HazeScaleHeight * exp(-lowest / HazeScaleHeight) / chapman(0.0, HazeScaleHeight) - haze;
  }
  return (RayleighScattering + GasAbsorption) * gas + AerosolExtinction * (aerosol + haze) + OzoneAbsorption * ozoneToLight(r, mu);
}

// The fraction of the light from direction toLight (the sun's, the
// moon's), per colour, reaching a point at radius r whose up is 'up':
// through the air above, fading out below the horizon.
vec3 lightTransmittance(float r, vec3 up, vec3 toLight) {
  float mu = dot(up, toLight);
  float horizon = -sqrt(max(1.0 - (GroundRadius * GroundRadius) / (r * r), 0.0));
  float visible = smoothstep(horizon - 0.01, horizon + 0.02, mu);
  return exp(-opticalDepthToLight(r, mu)) * visible;
}

// ... the sun's.
vec3 sunTransmittance(float r, vec3 up) {
  return lightTransmittance(r, up, u_toSun);
}

float rayleighPhase(float mu) { return 0.0596831 * (1.0 + mu * mu); }
// Cornette and Shanks' (Henyey-Greenstein's, made to match Rayleigh's at g = 0), with the aerosol's asymmetry.
float aerosolPhase(float mu) {
  float g = AerosolAsymmetry, g2 = g * g;
  return 0.1193662 * (1.0 - g2) * (1.0 + mu * mu) / ((2.0 + g2) * pow(max(1.0 + g2 - 2.0 * g * mu, 1e-4), 1.5));
}

// The cosine the sunlight at cosine mu from the vertical is thinned by
// going down the column (per colour): the vertical optical depth over the
// slant one, Chapman's on a round body (where the sun's low the path's
// shorter than a flat air's 1 / mu, and still finite at the horizon).
vec3 beamCosine(float mu) {
  vec3 gas = (RayleighScattering + GasAbsorption) * GasScaleHeight, aerosol = AerosolExtinction * aerosolColumn(0.0);
  vec3 ozone = OzoneAbsorption * ozoneColumn(0.0);
  float m = max(mu, 0.0), gasPath = 1.0 / chapman(m, GasScaleHeight);
  return (gas + aerosol + ozone + 1e-12) / (gas * gasPath + aerosol / chapman(m, AerosolScaleHeight) + OzoneAbsorption * ozoneToLight(GroundRadius, m) + 1e-12 * gasPath);
}

// A layer's part of the diffuse light (delta-Eddington, scaled albedo w and
// asymmetry g), lit by sunlight at cosine mu, thinned at cosine beam: its
// mean radiance and flux go as C1 e^(-k s) + C2 e^(-k (T - s)) - a E and
// P (-C1 e^(-k s) + C2 e^(-k (T - s))) - b E at a depth s into it, E the
// sunlight left there.
void layerSolution(vec3 w, vec3 g, vec3 beam, float mu, out vec3 k, out vec3 a, out vec3 b, out vec3 P) {
  k = sqrt(3.0 * (1.0 - w) * (1.0 - w * g));
  // (Off the one cosine where the particular solution's singular.)
  vec3 singular = 1.0 - k * k * beam * beam;
  singular = sign(singular) * max(abs(singular), vec3(1e-3)) + vec3(1e-6);
  vec3 s = w * 0.0795775;   // ω / 4π
  a = 3.0 * s * beam * (g * mu + beam * (1.0 - w * g)) / singular;
  b = (3.0 * g * mu * s - a / beam) / (1.0 - w * g);
  P = k / (1.0 - w * g);
}

// How much of the diffuse light there'd be with the light on the horizon
// is left with it below (mu: the sine of its height): Twilight.
float twilight(float mu) {
  if (mu >= 0.0) return 1.0;
  float x = degrees(asin(max(mu, -1.0))) / 90.0;
  if (x <= ${f(TwilightFit[3]![0] / 90)}) return 0.0;
  vec4 c = ${TwilightFit.map(([from, ...c], i) => (i < 3 ? `x >= ${f(from! / 90)} ? ` : '') + `vec4(${c.map(f).join(', ')})`).join(' : ')};
  return max(pow(10.0, c.x + x * (c.y + x * (c.z + x * c.w)) - ${f(TwilightFit[0]![1])}) - ${f(TwilightNight)}, 0.0);
}

// The diffuse light in the air (delta-Eddington, in two layers: Optics),
// for light coming in at cosine mu0 from the vertical, as bright as 1
// across its beam.
struct Diffuse { vec3 C1u, C2u, au, ku, C1l, C2l, al, kl, beam; };
Diffuse diffuseLight(float mu0) {
  Diffuse d;
  float mu = max(mu0, 0.0);
  d.beam = beamCosine(mu0);
  vec3 bu, Pu, bl, Pl;
  layerSolution(min(UpperAlbedo, vec3(0.99999)), UpperAsymmetry, d.beam, mu, d.ku, d.au, bu, Pu);
  layerSolution(min(LowerAlbedo, vec3(0.99999)), LowerAsymmetry, d.beam, mu, d.kl, d.al, bl, Pl);
  vec3 eu = exp(-d.ku * UpperDepth), el = exp(-d.kl * LowerDepth);
  vec3 E = exp(-UpperDepth / d.beam), EB = exp(-(UpperDepth + LowerDepth) / d.beam);
  // At the top, nothing coming down: C1u = (R1 - C2u eu qu) / pu.
  vec3 pu = 1.0 + 2.0 * Pu / 3.0, qu = 1.0 - 2.0 * Pu / 3.0, R1 = d.au - 2.0 * bu / 3.0;
  // At the ground, up what it sends back of what comes down (the diffuse
  // light and the sun's): C2l = alpha - beta C1l.
  vec3 c = 1.0 - GroundAlbedo, e = 2.0 * (1.0 + GroundAlbedo) / 3.0;
  vec3 alpha = (GroundAlbedo * mu * EB * 0.3183099 + (c * d.al + e * bl) * EB) / (c + e * Pl);
  vec3 beta = el * (c - e * Pl) / (c + e * Pl);
  // Between them, the mean radiance and flux the same either side.
  vec3 x0 = R1 * eu / pu - d.au * E, y0 = 1.0 - eu * eu * qu / pu;
  vec3 x1 = -Pu * R1 * eu / pu - bu * E, y1 = Pu * (1.0 + eu * eu * qu / pu);
  vec3 u0 = alpha * el - d.al * E, v0 = 1.0 - beta * el;
  vec3 u1 = Pl * alpha * el - bl * E, v1 = -Pl * (1.0 + beta * el);
  vec3 det = v0 * y1 - y0 * v1;
  d.C2u = (v0 * (u1 - x1) - v1 * (u0 - x0)) / det;
  d.C1l = (y0 * (u1 - x1) - y1 * (u0 - x0)) / det;
  d.C1u = (R1 - d.C2u * eu * qu) / pu;
  d.C2l = alpha - beta * d.C1l;
  return d;
}
// Its mean radiance at a height (the air above it, scaled).
vec3 meanDiffuse(Diffuse d, float height) {
  vec3 above = (RayleighScattering + GasAbsorption) * gasColumn(height) + AerosolExtinction * aerosolColumn(height) + OzoneAbsorption * ozoneColumn(height);
  if (height >= LayerSplit) {
    vec3 t = above * UpperDepthScale;
    return max(d.C1u * exp(-d.ku * t) + d.C2u * exp(-d.ku * (UpperDepth - t)) - d.au * exp(-t / d.beam), vec3(0.0));
  }
  vec3 s = clamp((above - UpperDepth / UpperDepthScale) * LowerDepthScale, vec3(0.0), LowerDepth);
  return max(d.C1l * exp(-d.kl * s) + d.C2l * exp(-d.kl * (LowerDepth - s)) - d.al * exp(-(UpperDepth + s) / d.beam), vec3(0.0));
}

// Light scattered towards the camera along direction rd, up to distance
// maxDistance (or the ground), in 'steps' steps, from a light as bright as
// the sun in direction toLight; and how much of what's behind gets through
// (transmittance).
vec3 scatteringFrom(vec3 rd, float maxDistance, int steps, vec3 toLight, out vec3 transmittance) {
  transmittance = vec3(1.0);
  vec2 air = raySphere(vec3(0.0), rd, u_centreFromCamera, AtmosphereRadius);
  if (air.y <= 0.0)
    return vec3(0.0);
  float start = max(air.x, 0.0);
  float end = min(air.y, maxDistance);
  vec2 ground = raySphere(vec3(0.0), rd, u_centreFromCamera, GroundRadius);
  if (ground.x > 0.0)
    end = min(end, ground.x);
  if (end <= start)
    return vec3(0.0);

  float stepLength = (end - start) / float(steps);
  float mu = dot(rd, toLight);
  float phaseR = rayleighPhase(mu), phaseA = aerosolPhase(mu);
  // The diffuse light, for the light's height where the ray's seen (it
  // changes little along one ray, and this way it's worked out once):
  // halfway along through thin air; in thick, a mean free path out (on a
  // small body a long ray's far half can be round in the night).
  float startHeight = max(length(rd * start - u_centreFromCamera) - GroundRadius, 0.0);
  vec3 startExtinction = (RayleighScattering + GasAbsorption) * exp(-startHeight / GasScaleHeight) + AerosolExtinction * aerosolDensity(startHeight);
  float freePath = 1.0 / max(max(startExtinction.r, max(startExtinction.g, startExtinction.b)), 1e-12);
  vec3 middle = rd * (start + min((end - start) * 0.5, freePath)) - u_centreFromCamera;
  float middleSun = dot(normalize(middle), toLight);
  Diffuse diffuse = diffuseLight(max(middleSun, 0.0));
  vec3 depth = vec3(0.0);
  vec3 total = vec3(0.0);
  for (int i = 0; i < 16; i++) {
    if (i >= steps) break;
    vec3 position = rd * (start + stepLength * (float(i) + 0.5)) - u_centreFromCamera;
    float height = max(length(position) - GroundRadius, 0.0);
    float gas = exp(-height / GasScaleHeight) * stepLength, aerosol = aerosolDensity(height) * stepLength;
    // The view ray's optical depth to the step's start, and across it.
    vec3 before = depth;
    vec3 across = (RayleighScattering + GasAbsorption) * gas + AerosolExtinction * aerosol + OzoneAbsorption * (ozoneDensity(height) * stepLength);
    depth += across;
    // As much of what's scattered across the step as gets out of it (its
    // mean transmittance: all of it in thin air, one over its depth in
    // thick, so a long step through dense air doesn't put itself out).
    vec3 out_ = exp(-before) * (1.0 - exp(-across)) / max(across, vec3(1e-6));
    // What's seen of the step is scattered where it is on average, weighed
    // by how much of it gets out: halfway along in thin air, about one
    // optical depth in in thick (the light deep in thick air isn't what's
    // seen of it). The light there.
    float x = max(across.r, max(across.g, across.b));
    float into = x < 1e-3 ? 0.5 : 1.0 / x - exp(-x) / (1.0 - exp(-x));
    vec3 seen = rd * (start + stepLength * (float(i) + into)) - u_centreFromCamera;
    float r = length(seen);
    height = max(r - GroundRadius, 0.0);
    // (Its scattering per metre there, over the step: the step's light is out_ of it.)
    float gasSeen = exp(-height / GasScaleHeight) * stepLength, aerosolSeen = aerosolDensity(height) * stepLength;
    vec3 scatterAcross = RayleighScattering * gas + AerosolScattering * aerosol;
    vec3 scatterSeen = RayleighScattering * gasSeen + AerosolScattering * aerosolSeen;
    vec3 share = scatterAcross / max(scatterSeen, vec3(1e-12));
    vec3 up = seen / r;
    float muSun = dot(up, toLight);
    float horizon = -sqrt(max(1.0 - (GroundRadius * GroundRadius) / (r * r), 0.0));
    float visible = smoothstep(horizon, horizon + 0.03, muSun);
    // Straight from the light, through the air between,
    vec3 direct = visible > 0.0 ? (RayleighScattering * gasSeen * phaseR + AerosolScattering * aerosolSeen * phaseA) * exp(-opticalDepthToLight(r, muSun)) * visible : vec3(0.0);
    // and the diffuse light, scattered every way alike (below the
    // horizon, what twilight leaves of it where the step is).
    vec3 scattered = scatterSeen * meanDiffuse(diffuse, height) * twilight(muSun);
    total += (direct + scattered) * share * out_;
  }
  transmittance = exp(-depth);
  return total * SunIntensity;
}

// The sun's light scattered (scatteringFrom).
vec3 scattering(vec3 rd, float maxDistance, int steps, out vec3 transmittance) {
  return scatteringFrom(rd, maxDistance, steps, u_toSun, transmittance);
}
`;

/** Earth's air, its numbers built in. */
export const AtmosphereGLSL = airGLSL(true, '');

/** Any body's air, from uniforms (AirUniforms): as AtmosphereGLSL, or with `suffix` on its names, beside it. */
export function BodyAirGLSL(suffix = '') {
  return airGLSL(false, suffix);
}

/**
 * Sets a shader's BodyAirGLSL uniforms (with `suffix`) for a body's air:
 * its optics (OpticsOf; null for none), the body's `radius` and centre from
 * the camera, the sunlight there (against Earth's) and Earth's low haze (HazeDensity; Earth's only).
 */
export class AirUniforms {
  private readonly at: Record<string, WebGLUniformLocation | null>;
  constructor(private readonly gl: WebGL2RenderingContext, program: WebGLProgram, suffix = '') {
    this.at = Object.fromEntries([...OpticsNames, 'u_centreFromCamera', 'u_haze'].map((name) => [name, gl.getUniformLocation(program, name + suffix)]));
  }

  Set(optics: Optics | null, radius: number, centreFromCamera: ArrayLike<number>, sunlight: number, haze = 0) {
    const { gl, at } = this;
    // (No air: none to pass through, the ray never meets it.)
    const o = optics ?? EarthOptics;
    gl.uniform3fv(at.RayleighScattering, o.rayleighScattering);
    gl.uniform3fv(at.GasAbsorption, o.gasAbsorption);
    gl.uniform3fv(at.AerosolScattering, o.aerosolScattering);
    gl.uniform3fv(at.AerosolExtinction, o.aerosolExtinction);
    gl.uniform1f(at.AerosolAsymmetry, o.aerosolAsymmetry);
    gl.uniform1f(at.GasScaleHeight, o.gasScaleHeight);
    gl.uniform1f(at.AerosolScaleHeight, o.aerosolScaleHeight);
    gl.uniform1f(at.AerosolPeak, o.aerosolPeak);
    gl.uniform3fv(at.OzoneAbsorption, o.ozoneAbsorption);
    gl.uniform1f(at.OzonePeak, o.ozonePeak);
    gl.uniform1f(at.OzoneHalfWidth, o.ozoneHalfWidth);
    gl.uniform1f(at.GroundRadius, radius);
    gl.uniform1f(at.AtmosphereRadius, optics ? radius + o.top : 0);
    gl.uniform1f(at.SunIntensity, SunIntensity * sunlight);
    gl.uniform3fv(at.GroundAlbedo, o.groundAlbedo);
    gl.uniform1f(at.LayerSplit, o.layerSplit);
    gl.uniform3fv(at.UpperDepth, o.upper.depth);
    gl.uniform3fv(at.UpperAlbedo, o.upper.albedo);
    gl.uniform3fv(at.UpperAsymmetry, o.upper.asymmetry);
    gl.uniform3fv(at.UpperDepthScale, o.upper.depthScale);
    gl.uniform3fv(at.LowerDepth, o.lower.depth);
    gl.uniform3fv(at.LowerAlbedo, o.lower.albedo);
    gl.uniform3fv(at.LowerAsymmetry, o.lower.asymmetry);
    gl.uniform3fv(at.LowerDepthScale, o.lower.depthScale);
    gl.uniform3f(at.u_centreFromCamera, centreFromCamera[0], centreFromCamera[1], centreFromCamera[2]);
    gl.uniform1f(at.u_haze, haze);
  }
}


/**
 * The sunlight's colour (0..1 per colour) after a body's air (`optics`,
 * OpticsOf), over a body of `radius`, at `height` above its ground, the
 * light `sunHeightCosine` up from overhead (with Earth's low haze, `haze`:
 * HazeDensity): what reaches a point there straight from the sun, fading out
 * below the horizon. The CPU's lightTransmittance, for lighting (DayNight).
 */
export function AirTransmittance(optics: Optics, radius: number, height: number, sunHeightCosine: number, haze = 0): Colour {
  const r = radius + Math.max(height, 0), mu = sunHeightCosine;
  const chapman = (cosine: number, H: number) => Math.sqrt(cosine * cosine + H / (radius * 1.570796));
  const gasColumn = (h: number) => optics.gasScaleHeight * Math.exp(-h / optics.gasScaleHeight);
  const aerosolColumn = (h: number) => AerosolColumn(h, optics.aerosolPeak, optics.aerosolScaleHeight);
  const hazeColumn = (h: number) => haze * HazeScaleHeight * Math.exp(-h / HazeScaleHeight);
  const slant = (column: (h: number) => number, H: number) => {
    const depth = column(Math.max(height, 0)) / chapman(mu, H);
    if (mu >= 0) return depth;
    const lowest = Math.max(r * Math.sqrt(Math.max(1 - mu * mu, 0)) - radius, 0);
    return 2 * column(lowest) / chapman(0, H) - depth;
  };
  const gas = slant(gasColumn, optics.gasScaleHeight);
  const aerosol = slant(aerosolColumn, optics.aerosolScaleHeight) + slant(hazeColumn, HazeScaleHeight);
  const horizon = -Math.sqrt(Math.max(1 - (radius * radius) / (r * r), 0));
  const t = Math.max(0, Math.min(1, (mu - (horizon - 0.01)) / 0.03));
  const visible = t * t * (3 - 2 * t);
  const ozone = LayerToLight(r, mu, radius, optics.ozonePeak, optics.ozoneHalfWidth);
  return [0, 1, 2].map((i) => Math.exp(-((optics.rayleighScattering[i] + optics.gasAbsorption[i]) * gas + optics.aerosolExtinction[i] * aerosol
    + optics.ozoneAbsorption[i] * ozone)) * visible) as Colour;
}

/**
 * The sky's luminance looking along `ray` (unit) from `height` above a
 * body of `radius` where up is `up` (unit), from light as bright as 1
 * across its beam coming from `toLight`: the light the air scatters once
 * towards the eye (as the shaders' scatteringFrom does, in a few steps;
 * not the diffuse light). For a ray that misses the ground. What the eyes
 * adapt to where the view is sky (AutoExposure): at dusk the sky towards
 * the sun is a hundred times the rest.
 */
export function SkyLuminanceAlong(optics: Optics, radius: number, up: ArrayLike<number>, height: number, ray: ArrayLike<number>, toLight: ArrayLike<number>, haze = 0, Steps = 8) {
  const r0 = radius + Math.max(0, height), top = radius + optics.top;
  // Where the ray is in the air: from the eye (or where it comes in, from outside) to where it leaves.
  const b = r0 * (ray[0] * up[0] + ray[1] * up[1] + ray[2] * up[2]);
  const d = b * b - (r0 * r0 - top * top);
  if (d <= 0)
    return 0;
  const start = Math.max(0, -b - Math.sqrt(d)), end = -b + Math.sqrt(d);
  if (end <= start)
    return 0;
  const cosine = ray[0] * toLight[0] + ray[1] * toLight[1] + ray[2] * toLight[2];
  const g = optics.aerosolAsymmetry, g2 = g * g;
  const phaseR = 0.0596831 * (1 + cosine * cosine);
  const phaseA = 0.1193662 * (1 - g2) * (1 + cosine * cosine) / ((2 + g2) * Math.max(1 + g2 - 2 * g * cosine, 1e-4) ** 1.5);
  const step = (end - start) / Steps;
  const depth = [0, 0, 0];
  let total = 0;
  for (let i = 0; i < Steps; i++) {
    const t = start + step * (i + 0.5);
    const x = up[0] * r0 + ray[0] * t, y = up[1] * r0 + ray[1] * t, z = up[2] * r0 + ray[2] * t;
    const r = Math.hypot(x, y, z), h = Math.max(0, r - radius);
    const gas = Math.exp(-h / optics.gasScaleHeight) * step;
    const aerosol = (Math.exp(-Math.abs(h - optics.aerosolPeak) / optics.aerosolScaleHeight) + (h < 4000 ? haze * Math.exp(-h / HazeScaleHeight) : 0)) * step;
    const ozone = optics.ozoneHalfWidth > 0 ? Math.max(1 - Math.abs(h - optics.ozonePeak) / optics.ozoneHalfWidth, 0) * step : 0;
    const light = AirTransmittance(optics, radius, h, (x * toLight[0] + y * toLight[1] + z * toLight[2]) / r, haze);
    let luminance = 0;
    for (let c = 0; c < 3; c++) {
      const across = (optics.rayleighScattering[c] + optics.gasAbsorption[c]) * gas + optics.aerosolExtinction[c] * aerosol + optics.ozoneAbsorption[c] * ozone;
      // (As much of the step's light as gets out of it and through the air before it.)
      const out = Math.exp(-depth[c]) * (across > 1e-6 ? (1 - Math.exp(-across)) / across : 1);
      depth[c] += across;
      luminance += [0.3, 0.55, 0.15][c] * (optics.rayleighScattering[c] * gas * phaseR + optics.aerosolScattering[c] * aerosol * phaseA) * light[c] * out;
    }
    total += luminance;
  }
  return total;
}

/**
 * The sky's light on level ground (its irradiance, per colour), for sunlight
 * as bright as 1 across its beam at `sunHeightCosine` up from overhead: the
 * diffuse light at the bottom of the air (delta-Eddington in two layers, as
 * the shaders' diffuseLight; twilight is DayNight's). For the light from
 * the sky on the ground and on ships there (DayNight).
 */
export function SkyIrradiance(optics: Optics, sunHeightCosine: number): Colour {
  const { upper, lower, groundAlbedo, radius } = optics;
  const mu = Math.max(sunHeightCosine, 0);
  const chapman = (cosine: number, H: number) => Math.sqrt(cosine * cosine + H / (radius * 1.570796));
  return [0, 1, 2].map((i) => {
    // The cosine the sunlight's thinned by (beamCosine).
    const gas = (optics.rayleighScattering[i] + optics.gasAbsorption[i]) * optics.gasScaleHeight;
    const aerosol = optics.aerosolExtinction[i] * AerosolColumn(0, optics.aerosolPeak, optics.aerosolScaleHeight);
    const ozone = optics.ozoneAbsorption[i] * LayerColumn(0, optics.ozonePeak, optics.ozoneHalfWidth);
    const ozoneSlant = optics.ozoneAbsorption[i] * LayerToLight(radius, mu, radius, optics.ozonePeak, optics.ozoneHalfWidth);
    const gasPath = 1 / chapman(mu, optics.gasScaleHeight);
    const beam = (gas + aerosol + ozone + 1e-12) / (gas * gasPath + aerosol / chapman(mu, optics.aerosolScaleHeight) + ozoneSlant + 1e-12 * gasPath);
    // Each layer's solution (layerSolution).
    const solution = (layer: DiffuseLayer) => {
      const w = Math.min(layer.albedo[i], 0.99999), g = layer.asymmetry[i];
      const k = Math.sqrt(3 * (1 - w) * (1 - w * g));
      let singular = 1 - k * k * beam * beam;
      singular = Math.sign(singular) * Math.max(Math.abs(singular), 1e-3) + 1e-6;
      const s = w / (4 * Math.PI);
      const a = 3 * s * beam * (g * mu + beam * (1 - w * g)) / singular;
      const b = (3 * g * mu * s - a / beam) / (1 - w * g);
      return { k, a, b, P: k / (1 - w * g), T: layer.depth[i] };
    };
    const u = solution(upper), l = solution(lower), A = groundAlbedo[i];
    const eu = Math.exp(-u.k * u.T), el = Math.exp(-l.k * l.T);
    const E = Math.exp(-u.T / beam), EB = Math.exp(-(u.T + l.T) / beam);
    const pu = 1 + 2 * u.P / 3, qu = 1 - 2 * u.P / 3, R1 = u.a - 2 * u.b / 3;
    const c = 1 - A, e = 2 * (1 + A) / 3;
    const alpha = (A * mu * EB / Math.PI + (c * l.a + e * l.b) * EB) / (c + e * l.P);
    const beta = el * (c - e * l.P) / (c + e * l.P);
    const x0 = R1 * eu / pu - u.a * E, y0 = 1 - eu * eu * qu / pu;
    const x1 = -u.P * R1 * eu / pu - u.b * E, y1 = u.P * (1 + eu * eu * qu / pu);
    const u0 = alpha * el - l.a * E, v0 = 1 - beta * el;
    const u1 = l.P * alpha * el - l.b * E, v1 = -l.P * (1 + beta * el);
    const C1 = (y0 * (u1 - x1) - y1 * (u0 - x0)) / (v0 * y1 - y0 * v1), C2 = alpha - beta * C1;
    // At the ground: I0 and I1 there, and what comes down, π(I0 − 2/3 I1).
    const I0 = C1 * el + C2 - l.a * EB, I1 = l.P * (-C1 * el + C2) - l.b * EB;
    return Math.max(0, Math.PI * (I0 - 2 / 3 * I1));
  }) as Colour;
}
