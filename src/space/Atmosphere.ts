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

const f = (v: number) => v.toExponential(4);

export const AtmosphereGLSL = `
const vec3 BetaRayleigh = vec3(${BetaRayleigh.map(f).join(', ')});
const float BetaMie = ${f(BetaMie)};
const float RayleighHeight = ${RayleighHeight.toFixed(1)};
const float MieHeight = ${MieHeight.toFixed(1)};
const float GroundRadius = ${Radius.toFixed(1)};
const float AtmosphereRadius = ${(Radius + AtmosphereHeight).toFixed(1)};
const float SunIntensity = ${SunIntensity.toFixed(1)};
const float MultipleScattering = ${MultipleScattering.toFixed(2)};
const float HazeHeight = ${HazeHeight.toFixed(1)};

uniform vec3 u_centreFromCamera;   // the planet's centre, relative to the camera
uniform vec3 u_toSun;              // unit vector towards the sun
uniform float u_haze;              // the low haze at the sea, over the air's own Mie scattering there (DayNight.Haze)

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
  return exp(-(BetaRayleigh * depthR + BetaMie * 1.1 * depthM)) * visible;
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
    vec3 tau = BetaRayleigh * (depthR + sunR) + BetaMie * 1.1 * (depthM + sunM);
    // The direct light, plus a wide, dim lobe for light scattered more than once.
    vec3 wide = exp(-tau * 0.25);
    vec3 attenuation = (exp(-tau) + MultipleScattering * wide) * (visible / (1.0 + MultipleScattering));
    total += (BetaRayleigh * densityR * phaseR + BetaMie * densityM * phaseM) * attenuation;
  }
  transmittance = exp(-(BetaRayleigh * depthR + BetaMie * 1.1 * depthM));
  return total * SunIntensity;
}

// The sun's light scattered (scatteringFrom).
vec3 scattering(vec3 rd, float maxDistance, int steps, out vec3 transmittance) {
  return scatteringFrom(rd, maxDistance, steps, u_toSun, transmittance);
}
`;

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

/**
 * Exposure for ToneMapGLSL, from the sunlight reaching the camera (per
 * colour, as DayNight.SunColor): 1.6 in full sun, opening up to 6 times that
 * as the light fades towards sunset.
 */
export function Exposure(sunColor: ArrayLike<number>) {
  const luminance = 0.3 * sunColor[0] + 0.55 * sunColor[1] + 0.15 * sunColor[2];
  return 1.6 * Math.min(6, Math.max(1, 1 / Math.sqrt(Math.max(luminance, 1e-4))));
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
  return BetaRayleigh.map((beta) => Math.exp(-(beta * depthR + BetaMie * 1.1 * depthM)) * visible) as [number, number, number];
}
