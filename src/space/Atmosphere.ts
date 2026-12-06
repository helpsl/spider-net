import type { Air } from "./Bodies";
import { Radius } from "./Planet";

/**
 * The planet's air: Rayleigh scattering (the blue sky, red sunsets) and Mie
 * scattering (haze, the glow round the sun), after the Shadertoy's model.
 * Single scattering marched along the view ray in a few steps; the
 * sunlight reaching each step uses the Chapman approximation (an analytic
 * optical depth to the sun), so there's no inner march; a wide, dim lobe
 * stands in for multiple scattering, which carries twilight.
 *
 * Everything is camera-relative: the camera at the origin, the planet's
 * centre at u_centreFromCamera. Radiance is in arbitrary units, made
 * displayable with ToneMap.
 */

/** Rayleigh and Mie scattering coefficients (per metre) and scale heights (metres): Earth's. */
const BetaRayleigh = [5.8e-6, 13.5e-6, 33.1e-6];
const BetaMie = 21e-6;
const RayleighHeight = 8000;
const MieHeight = 1200;
/**
 * A low haze (mist, dust, smoke) lying in the lowlands and valleys: more
 * Mie scattering, thinning out with height above the sea faster than the
 * air's (its scale height, metres); how much of it there is varies through
 * the day (DayNight.Haze: thickest just after dawn).
 */
const HazeHeight = 300;
/** Top of the atmosphere above sea level. */
export const AtmosphereHeight = 100_000;
/** Brightness of the sunlight going in. */
const SunIntensity = 20;
/** The wide lobe's strength, standing in for multiple scattering. */
const MultipleScattering = 0.35;

/** The planet's air, as the other bodies' (Bodies.ts's Air). */
export const EarthAir: Air = {
  rayleigh: BetaRayleigh as [number, number, number], mie: [BetaMie, BetaMie, BetaMie],
  rayleighHeight: RayleighHeight, mieHeight: MieHeight, top: AtmosphereHeight,
};

const f = (v: number) => v.toExponential(4);

/** How much the haze of an air puts light out per metre at the ground, per colour: scattering (a tenth more, as the planet's always has) and absorbing. */
function MieExtinction(air: Air): [number, number, number] {
  return [0, 1, 2].map((i) => air.mie[i] * 1.1 + (air.absorb?.[i] ?? 0)) as [number, number, number];
}

/**
 * The scattering GLSL for an air: the planet's, its numbers built in
 * (AtmosphereGLSL); or any body's, from uniforms (AirUniforms sets them).
 * `suffix` is added to every name it declares (bar u_toSun, which it
 * leaves to the shader when there is one), so a shader can have two: the
 * planet's and a body's.
 */
function airGLSL(air: Air | null, suffix: string) {
  const declarations = air ? `
const vec3 BetaRayleigh = vec3(${air.rayleigh.map(f).join(', ')});
const vec3 BetaMie = vec3(${air.mie.map(f).join(', ')});
const vec3 MieExtinction = vec3(${MieExtinction(air).map(f).join(', ')});
const float RayleighHeight = ${air.rayleighHeight.toFixed(1)};
const float MieHeight = ${air.mieHeight.toFixed(1)};
const float GroundRadius = ${Radius.toFixed(1)};
const float AtmosphereRadius = ${(Radius + air.top).toFixed(1)};
const float SunIntensity = ${SunIntensity.toFixed(1)};
` : `
uniform vec3 BetaRayleigh, BetaMie;
uniform vec3 MieExtinction;        // the haze's scattering and absorbing (MieExtinction)
uniform float RayleighHeight, MieHeight, GroundRadius, AtmosphereRadius;
uniform float SunIntensity;        // the sunlight going in, as bright as it is there
`;
  const glsl = `${declarations}
const float MultipleScattering = ${MultipleScattering.toFixed(2)};
const float HazeHeight = ${HazeHeight.toFixed(1)};

uniform vec3 u_centreFromCamera;   // the body's centre, relative to the camera
${suffix ? '' : 'uniform vec3 u_toSun;              // unit vector towards the sun'}
uniform float u_haze;              // the low haze at the sea, over the air's own Mie scattering there (DayNight.Haze; the planet's only)
${AtmosphereFunctions}`;
  if (!suffix)
    return glsl;
  const names = ['BetaRayleigh', 'BetaMie', 'MieExtinction', 'RayleighHeight', 'MieHeight', 'GroundRadius', 'AtmosphereRadius', 'SunIntensity', 'MultipleScattering',
    'HazeHeight', 'u_centreFromCamera', 'u_haze', 'raySphere', 'opticalDepthToSpace', 'lightTransmittance', 'sunTransmittance', 'rayleighPhase',
    'miePhase', 'scatteringFrom', 'scattering'];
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

// Chapman approximation: optical depth from radius r to space, at cosine mu
// from the vertical, for density 'density' there (exp(-height/H)).
float opticalDepthToSpace(float density, float r, float mu, float H) {
  float ch = sqrt(mu * mu + H / (GroundRadius * 1.570796));
  float depth = density * H / ch;
  if (mu >= 0.0) return depth;
  // Below the horizontal: reflected through the lowest point of the ray.
  float lowest = max(r * sqrt(max(1.0 - mu * mu, 0.0)) - GroundRadius, 0.0);
  return 2.0 * exp(-lowest / H) * H / sqrt(H / (GroundRadius * 1.570796)) - depth;
}

// The fraction of the light from direction toLight (the sun's, the
// moon's), per colour, reaching a point at radius r whose up is 'up':
// through the air above, fading out below the horizon.
vec3 lightTransmittance(float r, vec3 up, vec3 toLight) {
  float height = max(r - GroundRadius, 0.0);
  float mu = dot(up, toLight);
  float horizon = -sqrt(max(1.0 - (GroundRadius * GroundRadius) / (r * r), 0.0));
  float visible = smoothstep(horizon - 0.01, horizon + 0.02, mu);
  float depthR = opticalDepthToSpace(exp(-height / RayleighHeight), r, mu, RayleighHeight);
  float depthM = opticalDepthToSpace(exp(-height / MieHeight), r, mu, MieHeight)
    + u_haze * opticalDepthToSpace(exp(-height / HazeHeight), r, mu, HazeHeight);
  return exp(-(BetaRayleigh * depthR + MieExtinction * depthM)) * visible;
}

// ... the sun's.
vec3 sunTransmittance(float r, vec3 up) {
  return lightTransmittance(r, up, u_toSun);
}

float rayleighPhase(float mu) { return 0.0596831 * (1.0 + mu * mu); }
float miePhase(float mu) {
  const float g = 0.76;
  float g2 = g * g;
  return 0.1193662 * (1.0 - g2) * (1.0 + mu * mu) / ((2.0 + g2) * pow(1.0 + g2 - 2.0 * g * mu, 1.5));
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
  float phaseR = rayleighPhase(mu), phaseM = miePhase(mu);
  float depthR = 0.0, depthM = 0.0;
  vec3 total = vec3(0.0);
  for (int i = 0; i < 16; i++) {
    if (i >= steps) break;
    vec3 position = rd * (start + stepLength * (float(i) + 0.5)) - u_centreFromCamera;
    float r = length(position);
    float height = max(r - GroundRadius, 0.0);
    float densityR = exp(-height / RayleighHeight) * stepLength;
    // (The haze is more of the same: Mie scattering, lower down; nothing to add high up.)
    float hazeDensity = height < 4000.0 ? u_haze * exp(-height / HazeHeight) : 0.0;
    float densityM = (exp(-height / MieHeight) + hazeDensity) * stepLength;
    // The view ray's optical depth to the step's start, and across it.
    vec3 before = BetaRayleigh * depthR + MieExtinction * depthM;
    vec3 across = BetaRayleigh * densityR + MieExtinction * densityM;
    depthR += densityR;
    depthM += densityM;
    vec3 up = position / r;
    float muSun = dot(up, toLight);
    float horizon = -sqrt(max(1.0 - (GroundRadius * GroundRadius) / (r * r), 0.0));
    float visible = smoothstep(horizon, horizon + 0.03, muSun);
    if (visible <= 0.0) continue;
    float sunR = opticalDepthToSpace(densityR / stepLength, r, muSun, RayleighHeight);
    // (The sunlight's way out through the haze taken as through the air's
    // own Mie layer, which is deeper: a little more dimmed when the sun's
    // low, for one sum less a step, a step a pixel in the sky.)
    float sunM = opticalDepthToSpace(densityM / stepLength, r, muSun, MieHeight);
    vec3 tau = before + BetaRayleigh * sunR + MieExtinction * sunM;
    // The light scattered across the step, as much of it as gets out of the
    // step (its mean transmittance: all of it in thin air, one over its
    // depth in thick, so a long step through dense air doesn't put itself
    // out); the direct light, plus a wide, dim lobe for light scattered
    // more than once.
    vec3 direct = exp(-tau) * (1.0 - exp(-across)) / max(across, vec3(1e-6));
    vec3 wide = exp(-tau * 0.25) * (1.0 - exp(-across * 0.25)) / max(across * 0.25, vec3(1e-6));
    vec3 attenuation = (direct + MultipleScattering * wide) * (visible / (1.0 + MultipleScattering));
    total += (BetaRayleigh * densityR * phaseR + BetaMie * densityM * phaseM) * attenuation;
  }
  transmittance = exp(-(BetaRayleigh * depthR + MieExtinction * depthM));
  return total * SunIntensity;
}

// The sun's light scattered (scatteringFrom).
vec3 scattering(vec3 rd, float maxDistance, int steps, out vec3 transmittance) {
  return scatteringFrom(rd, maxDistance, steps, u_toSun, transmittance);
}
`;

/** The planet's air, its numbers built in. */
export const AtmosphereGLSL = airGLSL(EarthAir, '');

/** Any body's air, from uniforms (AirUniforms): as AtmosphereGLSL, or with `suffix` on its names, beside it. */
export function BodyAirGLSL(suffix = '') {
  return airGLSL(null, suffix);
}

/**
 * Sets a shader's BodyAirGLSL uniforms (with `suffix`) for a body's air:
 * `air` (null for none), the body's `radius` and centre from the camera,
 * the sunlight there (against the planet's) and the low haze (the planet's only).
 */
export class AirUniforms {
  private readonly at: Record<string, WebGLUniformLocation | null>;
  constructor(private readonly gl: WebGL2RenderingContext, program: WebGLProgram, suffix = '') {
    this.at = Object.fromEntries(['BetaRayleigh', 'BetaMie', 'MieExtinction', 'RayleighHeight', 'MieHeight', 'GroundRadius', 'AtmosphereRadius', 'SunIntensity',
      'u_centreFromCamera', 'u_haze'].map((name) => [name, gl.getUniformLocation(program, name + suffix)]));
  }

  Set(air: Air | null, radius: number, centreFromCamera: ArrayLike<number>, sunlight: number, haze = 0) {
    const { gl, at } = this;
    // (No air: none to pass through, the ray never meets it.)
    const a = air ?? EarthAir;
    gl.uniform3fv(at.BetaRayleigh, a.rayleigh);
    gl.uniform3fv(at.BetaMie, a.mie);
    gl.uniform3fv(at.MieExtinction, MieExtinction(a));
    gl.uniform1f(at.RayleighHeight, a.rayleighHeight);
    gl.uniform1f(at.MieHeight, a.mieHeight);
    gl.uniform1f(at.GroundRadius, radius);
    gl.uniform1f(at.AtmosphereRadius, air ? radius + air.top : 0);
    gl.uniform1f(at.SunIntensity, SunIntensity * sunlight);
    gl.uniform3f(at.u_centreFromCamera, centreFromCamera[0], centreFromCamera[1], centreFromCamera[2]);
    gl.uniform1f(at.u_haze, haze);
  }
}

/**
 * Radiance (from scattering) to a displayable colour, with an exposure
 * (Exposure) that opens up as the sun gets low, the way eyes adapt, so
 * twilight isn't black. Separate, for shaders that only show what a vertex
 * worked out.
 */
export const ToneMapGLSL = `
uniform float u_exposure;
vec3 toneMap(vec3 radiance) {
  return 1.0 - exp(-radiance * u_exposure);
}
`;

/** Exposure's in full sun. */
export const DayExposure = 1.6;

/**
 * The sunlight to give a body's air (AirUniforms.Set's `sunlight`) so its
 * scattering is as bright, shown with `exposure` (Exposure, AutoExposure's),
 * as the sunlit ground it lies over, lit `sunlight` (against the planet's)
 * and shown at `sunScale` (MoonRenderer's u_sunScale): its sky is
 * then as bright against its ground as the planet's is by day, however
 * far the eyes have opened up for a faint sun.
 */
export function AirSunlight(sunlight: number, sunScale: number, exposure: number) {
  return sunlight * sunScale * DayExposure / exposure;
}

/**
 * Exposure for ToneMapGLSL, from the sunlight reaching the camera (per
 * colour, as DayNight.SunColor): 1.6 in full sun, opening up to 6 times that
 * as the light fades towards sunset.
 */
export function Exposure(sunColor: ArrayLike<number>) {
  const luminance = 0.3 * sunColor[0] + 0.55 * sunColor[1] + 0.15 * sunColor[2];
  return DayExposure * Math.min(6, Math.max(1, 1 / Math.sqrt(Math.max(luminance, 1e-4))));
}

/** CPU version of sunTransmittance, for lighting ships: the sunlight's colour after the air above `height`. */
export function SunTransmittance(height: number, sunHeightCosine: number, haze = 0): [number, number, number] {
  const r = Radius + Math.max(height, 0);
  const chapman = (density: number, mu: number, H: number) => {
    const ch = Math.sqrt(mu * mu + H / (Radius * 1.570796));
    const depth = density * H / ch;
    if (mu >= 0) return depth;
    const lowest = Math.max(r * Math.sqrt(Math.max(1 - mu * mu, 0)) - Radius, 0);
    return 2 * Math.exp(-lowest / H) * H / Math.sqrt(H / (Radius * 1.570796)) - depth;
  };
  const horizon = -Math.sqrt(Math.max(1 - (Radius * Radius) / (r * r), 0));
  const t = Math.max(0, Math.min(1, (sunHeightCosine - (horizon - 0.01)) / 0.03));
  const visible = t * t * (3 - 2 * t);
  const depthR = chapman(Math.exp(-Math.max(height, 0) / RayleighHeight), sunHeightCosine, RayleighHeight);
  const depthM = chapman(Math.exp(-Math.max(height, 0) / MieHeight), sunHeightCosine, MieHeight)
    + haze * chapman(Math.exp(-Math.max(height, 0) / HazeHeight), sunHeightCosine, HazeHeight);
  return BetaRayleigh.map((beta, i) => Math.exp(-(beta * depthR + MieExtinction(EarthAir)[i] * depthM)) * visible) as [number, number, number];
}

/**
 * The sunlight's colour (0..1 per colour) after a body's air (`air`, over
 * a body of `radius`), at `height` above its ground, the sun `sunHeightCosine`
 * up from overhead: for lighting there (DayNight). As SunTransmittance, the
 * planet's.
 */
export function AirTransmittance(air: Air, radius: number, height: number, sunHeightCosine: number): [number, number, number] {
  const r = radius + Math.max(height, 0);
  const chapman = (density: number, mu: number, H: number) => {
    const ch = Math.sqrt(mu * mu + H / (radius * 1.570796));
    const depth = density * H / ch;
    if (mu >= 0) return depth;
    const lowest = Math.max(r * Math.sqrt(Math.max(1 - mu * mu, 0)) - radius, 0);
    return 2 * Math.exp(-lowest / H) * H / Math.sqrt(H / (radius * 1.570796)) - depth;
  };
  const depthR = chapman(Math.exp(-Math.max(height, 0) / air.rayleighHeight), sunHeightCosine, air.rayleighHeight);
  const depthM = chapman(Math.exp(-Math.max(height, 0) / air.mieHeight), sunHeightCosine, air.mieHeight);
  return [0, 1, 2].map((i) => Math.exp(-(air.rayleigh[i] * depthR + MieExtinction(air)[i] * depthM))) as [number, number, number];
}

/**
 * How much sky light a body's air gives, against the planet's (straight up,
 * how much its column scatters, green), and its colour (luminance 1): for
 * the light from the sky on the ground and on ships there (DayNight).
 */
export function SkyLight(air: Air): { amount: number, colour: [number, number, number] } {
  const column = (a: Air, i: number) => a.rayleigh[i] * a.rayleighHeight + a.mie[i] * a.mieHeight;
  const absorbed = (a: Air, i: number) => (a.absorb?.[i] ?? 0) * a.mieHeight;
  // What a column scatters, and lets out of it on the way down: in thick air
  // the blue is scattered high and lost again (or soaked up) before it
  // reaches the ground.
  const down = (a: Air, i: number) => (1 - Math.exp(-column(a, i))) * Math.exp(-(column(a, i) + absorbed(a, i)) / 2);
  const amount = down(air, 1) / down(EarthAir, 1);
  const colour = [0, 1, 2].map((i) => down(air, i)) as [number, number, number];
  const luminance = 0.2126 * colour[0] + 0.7152 * colour[1] + 0.0722 * colour[2];
  return { amount: Math.min(1.5, amount), colour: colour.map((c) => c / luminance) as [number, number, number] };
}
