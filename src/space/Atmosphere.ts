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
 * centre at the scene's centreFromCamera. Radiance is in arbitrary units, made
 * displayable with ToneMap.
 */

/** Rayleigh and Mie scattering coefficients (per metre) and scale heights (metres): Earth's. */
const BetaRayleigh = [5.8e-6, 13.5e-6, 33.1e-6];
const BetaMie = 21e-6;
const RayleighHeight = 8000;
const MieHeight = 1200;
/** Top of the atmosphere above sea level. */
export const AtmosphereHeight = 100_000;
/** Brightness of the sunlight going in. */
const SunIntensity = 20;
/** The wide lobe's strength, standing in for multiple scattering. */
const MultipleScattering = 0.35;

const f = (v: number) => v.toExponential(4);

/** The air, in WGSL; uses the scene's centreFromCamera and toSun (see SceneWGSL). */
export const AtmosphereWGSL = `
const BetaRayleigh = vec3f(${BetaRayleigh.map(f).join(', ')});
const BetaMie = ${f(BetaMie)};
const RayleighHeight = ${RayleighHeight.toFixed(1)};
const MieHeight = ${MieHeight.toFixed(1)};
const GroundRadius = ${Radius.toFixed(1)};
const AtmosphereRadius = ${(Radius + AtmosphereHeight).toFixed(1)};
const SunIntensity = ${SunIntensity.toFixed(1)};
const MultipleScattering = ${MultipleScattering.toFixed(2)};

// Distances along the ray (from origin \`ro\`, unit direction \`rd\`) where it
// enters and leaves a sphere; (-1, -1) if it misses.
fn raySphere(ro: vec3f, rd: vec3f, centre: vec3f, radius: f32) -> vec2f {
  let oc = ro - centre;
  let b = dot(oc, rd);
  let c = dot(oc, oc) - radius * radius;
  var h = b * b - c;
  if (h < 0.0) {
    return vec2f(-1.0);
  }
  h = sqrt(h);
  return vec2f(-b - h, -b + h);
}

// Chapman approximation: optical depth from radius r to space, at cosine mu
// from the vertical, for density 'density' there (exp(-height/H)).
fn opticalDepthToSpace(density: f32, r: f32, mu: f32, H: f32) -> f32 {
  let ch = sqrt(mu * mu + H / (GroundRadius * 1.570796));
  let depth = density * H / ch;
  if (mu >= 0.0) {
    return depth;
  }
  // Below the horizontal: reflected through the lowest point of the ray.
  let lowest = max(r * sqrt(max(1.0 - mu * mu, 0.0)) - GroundRadius, 0.0);
  return 2.0 * exp(-lowest / H) * H / sqrt(H / (GroundRadius * 1.570796)) - depth;
}

// The fraction of sunlight (per colour) reaching a point at radius r whose
// up is 'up': through the air above, fading out below the horizon.
fn sunTransmittance(r: f32, up: vec3f) -> vec3f {
  let height = max(r - GroundRadius, 0.0);
  let mu = dot(up, scene.toSun);
  let horizon = -sqrt(max(1.0 - (GroundRadius * GroundRadius) / (r * r), 0.0));
  let visible = smoothstep(horizon - 0.01, horizon + 0.02, mu);
  let depthR = opticalDepthToSpace(exp(-height / RayleighHeight), r, mu, RayleighHeight);
  let depthM = opticalDepthToSpace(exp(-height / MieHeight), r, mu, MieHeight);
  return exp(-(BetaRayleigh * depthR + BetaMie * 1.1 * depthM)) * visible;
}

fn rayleighPhase(mu: f32) -> f32 { return 0.0596831 * (1.0 + mu * mu); }
fn miePhase(mu: f32) -> f32 {
  let g = 0.76;
  let g2 = g * g;
  return 0.1193662 * (1.0 - g2) * (1.0 + mu * mu) / ((2.0 + g2) * pow(1.0 + g2 - 2.0 * g * mu, 1.5));
}

// Light scattered towards the camera along direction rd, up to distance
// maxDistance (or the ground), in 'steps' steps (at most 16); and how much
// of what's behind gets through.
struct Scattering {
  inscatter: vec3f,
  transmittance: vec3f,
};

fn scattering(rd: vec3f, maxDistance: f32, steps: i32) -> Scattering {
  let air = raySphere(vec3f(0.0), rd, scene.centreFromCamera, AtmosphereRadius);
  if (air.y <= 0.0) {
    return Scattering(vec3f(0.0), vec3f(1.0));
  }
  let start = max(air.x, 0.0);
  var end = min(air.y, maxDistance);
  let ground = raySphere(vec3f(0.0), rd, scene.centreFromCamera, GroundRadius);
  if (ground.x > 0.0) {
    end = min(end, ground.x);
  }
  if (end <= start) {
    return Scattering(vec3f(0.0), vec3f(1.0));
  }

  let stepLength = (end - start) / f32(steps);
  let mu = dot(rd, scene.toSun);
  let phaseR = rayleighPhase(mu);
  let phaseM = miePhase(mu);
  var depthR = 0.0;
  var depthM = 0.0;
  var total = vec3f(0.0);
  for (var i = 0; i < 16; i++) {
    if (i >= steps) {
      break;
    }
    let position = rd * (start + stepLength * (f32(i) + 0.5)) - scene.centreFromCamera;
    let r = length(position);
    let height = max(r - GroundRadius, 0.0);
    let densityR = exp(-height / RayleighHeight) * stepLength;
    let densityM = exp(-height / MieHeight) * stepLength;
    depthR += densityR;
    depthM += densityM;
    let up = position / r;
    let muSun = dot(up, scene.toSun);
    let horizon = -sqrt(max(1.0 - (GroundRadius * GroundRadius) / (r * r), 0.0));
    let visible = smoothstep(horizon, horizon + 0.03, muSun);
    if (visible <= 0.0) {
      continue;
    }
    let sunR = opticalDepthToSpace(densityR / stepLength, r, muSun, RayleighHeight);
    let sunM = opticalDepthToSpace(densityM / stepLength, r, muSun, MieHeight);
    let tau = BetaRayleigh * (depthR + sunR) + BetaMie * 1.1 * (depthM + sunM);
    // The direct light, plus a wide, dim lobe for light scattered more than once.
    let wide = exp(-tau * 0.25);
    let attenuation = (exp(-tau) + MultipleScattering * wide) * (visible / (1.0 + MultipleScattering));
    total += (BetaRayleigh * densityR * phaseR + BetaMie * densityM * phaseM) * attenuation;
  }
  return Scattering(total * SunIntensity, exp(-(BetaRayleigh * depthR + BetaMie * 1.1 * depthM)));
}
`;

/**
 * Radiance (from scattering) to a displayable colour, with an exposure
 * (Exposure, in the scene's uniforms) that opens up as the sun gets low,
 * the way eyes adapt, so twilight isn't black.
 */
export const ToneMapWGSL = `
fn toneMap(radiance: vec3f) -> vec3f {
  return 1.0 - exp(-radiance * scene.exposure);
}
`;

/**
 * Exposure for ToneMapWGSL, from the sunlight reaching the camera (per
 * colour, as DayNight.SunColor): 1.6 in full sun, opening up to 6 times that
 * as the light fades towards sunset.
 */
export function Exposure(sunColor: ArrayLike<number>) {
  const luminance = 0.3 * sunColor[0] + 0.55 * sunColor[1] + 0.15 * sunColor[2];
  return 1.6 * Math.min(6, Math.max(1, 1 / Math.sqrt(Math.max(luminance, 1e-4))));
}

/** CPU version of sunTransmittance, for lighting ships: the sunlight's colour after the air above `height`. */
export function SunTransmittance(height: number, sunHeightCosine: number): [number, number, number] {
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
  const depthM = chapman(Math.exp(-Math.max(height, 0) / MieHeight), sunHeightCosine, MieHeight);
  return BetaRayleigh.map((beta) => Math.exp(-(beta * depthR + BetaMie * 1.1 * depthM)) * visible) as [number, number, number];
}
