/**
 * The viewer's daylight in physical units: the sun through the atmosphere (spectral, per
 * linear sRGB primary, in lux), the clear sky's radiance (Preetham, Shirley & Smits 1999,
 * in cd/m²), the ground's, the irradiance the sky gives a surface of any facing (as
 * spherical harmonics), and the exposure a camera metering that light would take.
 *
 * The picture is a linear sensor's: radiance × exposure, clipped at 1 and encoded sRGB,
 * with no tone curve. Exposure is set as an incident-light meter sets it, from the light
 * falling on level ground (reported as EV100, the meter's constant C = 250), so that a
 * surface lit as that ground is shows its own albedo: an 18% grey card 0.18, a white one
 * just saturating. A compensation (EV) moves it.
 */

/** The ground's albedo (linear sRGB): a mixed soil and litter surface (soils measure about 0.1 .. 0.3). */
export const GroundAlbedo: readonly [number, number, number] = [0.13, 0.11, 0.08];
/** The sun's illuminance outside the atmosphere (lux) and its angular radius (rad). */
const SolarIlluminance = 128000, SunRadius = 0.004654;
/** Ångström's exponent for the aerosol; ozone in atm-cm. */
const AerosolAlpha = 1.3, OzoneAtmCm = 0.35;

export interface Daylight {
  /** Toward the sun. */
  sunDir: [number, number, number];
  /** The sun's illuminance on a surface facing it, per primary (lux; 0 below the horizon). */
  sun: [number, number, number];
  /** Perez's coefficients A..E, each for (Y, x, y). */
  perez: number[];
  /** The zenith's luminance (cd/m²) and chromaticity, each over Perez's value at the zenith. */
  zenith: [number, number, number];
  /** The ground's radiance per primary (cd/m²). */
  ground: [number, number, number];
  /** The sky's irradiance (lux) on a surface facing n: Σ sh[k] · Y_k(n), nine RGB coefficients
   * (the ground's, a level plane's below, is π ground (1 - n_y) / 2: LightGlsl's groundIrradiance). */
  sh: number[];
  /** The illuminance on level ground (lux) and the exposure metered from it. */
  horizontal: number;
  ev100: number;
  /** Radiance (cd/m²) to the picture's linear value: 2^compensation · π / horizontal. */
  exposure: number;
  /** The sun's radiance (cd/m² per primary) across its disc. */
  sunDisc: [number, number, number];
}

// CIE 1931 colour matching (Wyman, Sloan & Shirley's fit), λ in nm
const lobe = (x: number, mu: number, s1: number, s2: number) => { const t = (x - mu) * (x < mu ? s1 : s2); return Math.exp(-0.5 * t * t); };
const xBar = (l: number) => 1.056 * lobe(l, 599.8, 0.0264, 0.0323) + 0.362 * lobe(l, 442.0, 0.0624, 0.0374) - 0.065 * lobe(l, 501.1, 0.049, 0.0382);
const yBar = (l: number) => 0.821 * lobe(l, 568.8, 0.0213, 0.0247) + 0.286 * lobe(l, 530.9, 0.0613, 0.0322);
const zBar = (l: number) => 1.217 * lobe(l, 437.0, 0.0845, 0.0278) + 0.681 * lobe(l, 459.0, 0.0385, 0.0725);
const XyzToRgb = (X: number, Y: number, Z: number): [number, number, number] =>
  [3.2406 * X - 1.5372 * Y - 0.4986 * Z, -0.9689 * X + 1.8758 * Y + 0.0415 * Z, 0.0557 * X - 0.204 * Y + 1.057 * Z];
const xyYToRgb = (x: number, y: number, Y: number) => XyzToRgb(x / y * Y, Y, (1 - x - y) / y * Y);
// the sun's spectrum outside the atmosphere: a 5778 K black body
const planck = (l: number) => { const m = l * 1e-9; return 1 / (m ** 5 * (Math.exp(0.014388 / (m * 5778)) - 1)); };

/** Air mass toward a zenith angle (Kasten & Young 1989). */
function AirMass(zenith: number): number {
  const deg = Math.min(zenith * 180 / Math.PI, 90);
  return 1 / (Math.cos(zenith) + 0.50572 * (96.07995 - deg) ** -1.6364);
}

/** The sun's illuminance per primary on a surface facing it, through the atmosphere at this zenith angle. */
function SunThrough(zenith: number, turbidity: number): [number, number, number] {
  const m = AirMass(zenith), beta = Math.max(0, 0.04608 * turbidity - 0.04586);
  let X = 0, Y = 0, Z = 0, Y0 = 0;
  for (let l = 380; l <= 780; l += 5) {
    const um = l / 1000, e = planck(l);
    const rayleigh = 0.008735 * um ** -4.08, aerosol = beta * um ** -AerosolAlpha;
    const ozone = OzoneAtmCm * 0.12 * Math.exp(-(((l - 600) / 55) ** 2));   // (the Chappuis band)
    const t = Math.exp(-(rayleigh + aerosol + ozone) * m);
    X += e * t * xBar(l); Y += e * t * yBar(l); Z += e * t * zBar(l); Y0 += e * yBar(l);
  }
  const k = SolarIlluminance / Y0;
  return XyzToRgb(X * k, Y * k, Z * k);
}

const perezF = (A: number, B: number, C: number, D: number, E: number, cosTheta: number, gamma: number) =>
  (1 + A * Math.exp(B / Math.max(cosTheta, 0.01))) * (1 + C * Math.exp(D * gamma) + E * Math.cos(gamma) ** 2);

/** The nine real spherical harmonics at a unit direction. */
function ShBasis(x: number, y: number, z: number): number[] {
  return [0.282095, 0.488603 * y, 0.488603 * z, 0.488603 * x, 1.092548 * x * y, 1.092548 * y * z, 0.315392 * (3 * z * z - 1), 1.092548 * x * z, 0.546274 * (x * x - y * y)];
}

/** The daylight for a sun toward `toSun` and a sky of this turbidity (2 very clear .. 10 hazy), metered and compensated by `compensationEv`. */
export function DaylightFor(toSun: readonly number[], turbidity: number, compensationEv: number): Daylight {
  const len = Math.hypot(toSun[0], toSun[1], toSun[2]) || 1;
  const sunDir: [number, number, number] = [toSun[0] / len, toSun[1] / len, toSun[2] / len];
  const T = turbidity;
  // (the model holds for a sun at the horizon or above)
  const thetaS = Math.min(Math.acos(Math.max(-1, Math.min(1, sunDir[1]))), Math.PI / 2 - 0.01);
  const sun = (sunDir[1] > 0 ? SunThrough(Math.acos(sunDir[1]), T) : [0, 0, 0]).map(v => Math.max(0, v)) as [number, number, number];
  const coefY = [0.1787 * T - 1.463, -0.3554 * T + 0.4275, -0.0227 * T + 5.3251, 0.1206 * T - 2.5771, -0.067 * T + 0.3703];
  const coefX = [-0.0193 * T - 0.2592, -0.0665 * T + 0.0008, -0.0004 * T + 0.2125, -0.0641 * T - 0.8989, -0.0033 * T + 0.0452];
  const coefYc = [-0.0167 * T - 0.2608, -0.095 * T + 0.0092, -0.0079 * T + 0.2102, -0.0441 * T - 1.6537, -0.0109 * T + 0.0529];
  const chi = (4 / 9 - T / 120) * (Math.PI - 2 * thetaS);
  const Yz = Math.max(0.05, (4.0453 * T - 4.971) * Math.tan(chi) - 0.2155 * T + 2.4192) * 1000;
  const t2 = thetaS * thetaS, t3 = t2 * thetaS;
  const xz = T * T * (0.00166 * t3 - 0.00375 * t2 + 0.00209 * thetaS) + T * (-0.02903 * t3 + 0.06377 * t2 - 0.03202 * thetaS + 0.00394) + (0.11693 * t3 - 0.21196 * t2 + 0.06052 * thetaS + 0.25886);
  const yz = T * T * (0.00275 * t3 - 0.0061 * t2 + 0.00317 * thetaS) + T * (-0.04214 * t3 + 0.0897 * t2 - 0.04153 * thetaS + 0.00516) + (0.15346 * t3 - 0.26756 * t2 + 0.0667 * thetaS + 0.26688);
  const atZenith = (c: number[]) => perezF(c[0], c[1], c[2], c[3], c[4], 1, thetaS);
  const zenith: [number, number, number] = [Yz / atZenith(coefY), xz / atZenith(coefX), yz / atZenith(coefYc)];
  const perez: number[] = [];
  for (let k = 0; k < 5; k++) perez.push(coefY[k], coefX[k], coefYc[k]);
  const sunAt: [number, number, number] = [Math.sin(thetaS) * sunDir[0] / Math.max(1e-6, Math.hypot(sunDir[0], sunDir[2])), Math.cos(thetaS), Math.sin(thetaS) * sunDir[2] / Math.max(1e-6, Math.hypot(sunDir[0], sunDir[2]))];
  const skyAt = (d: readonly number[]): [number, number, number] => {
    const cosG = Math.max(-1, Math.min(1, d[0] * sunAt[0] + d[1] * sunAt[1] + d[2] * sunAt[2])), g = Math.acos(cosG);
    const Y = zenith[0] * perezF(coefY[0], coefY[1], coefY[2], coefY[3], coefY[4], d[1], g);
    const x = zenith[1] * perezF(coefX[0], coefX[1], coefX[2], coefX[3], coefX[4], d[1], g);
    const y = zenith[2] * perezF(coefYc[0], coefYc[1], coefYc[2], coefYc[3], coefYc[4], d[1], g);
    return xyYToRgb(x, y, Y).map(v => Math.max(0, v)) as [number, number, number];
  };
  // the sky's light on level ground, then the ground's radiance from all the light on it
  const N_THETA = 32, N_PHI = 64, sky: [number, number, number][] = [], dirs: [number, number, number][] = [], weights: number[] = [];
  let skyH = [0, 0, 0];
  for (let i = 0; i < N_THETA; i++) {
    const theta = (i + 0.5) / N_THETA * Math.PI, dOmega = Math.sin(theta) * (Math.PI / N_THETA) * (2 * Math.PI / N_PHI);
    for (let j = 0; j < N_PHI; j++) {
      const phi = (j + 0.5) / N_PHI * 2 * Math.PI;
      const d: [number, number, number] = [Math.sin(theta) * Math.cos(phi), Math.cos(theta), Math.sin(theta) * Math.sin(phi)];
      dirs.push(d); weights.push(dOmega);
      const L = d[1] > 0 ? skyAt(d) : [0, 0, 0] as [number, number, number];
      sky.push(L);
      if (d[1] > 0) skyH = skyH.map((v, c) => v + L[c] * d[1] * dOmega);
    }
  }
  const sunH = sun.map(v => v * Math.max(0, sunDir[1]));
  const ground = GroundAlbedo.map((a, c) => a * (sunH[c] + skyH[c]) / Math.PI) as [number, number, number];
  const sh = new Array(27).fill(0);
  const band = [Math.PI, 2 * Math.PI / 3, 2 * Math.PI / 3, 2 * Math.PI / 3, Math.PI / 4, Math.PI / 4, Math.PI / 4, Math.PI / 4, Math.PI / 4];
  dirs.forEach((d, s) => {
    const L = sky[s], Y = ShBasis(d[0], d[1], d[2]);
    for (let k = 0; k < 9; k++) for (let c = 0; c < 3; c++) sh[k * 3 + c] += L[c] * Y[k] * weights[s] * band[k];
  });
  const lum = (v: readonly number[]) => 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
  const horizontal = Math.max(1, lum(sunH) + lum(skyH));
  const ev100 = Math.log2(horizontal * 100 / 250);
  const exposure = 2 ** compensationEv * Math.PI / horizontal;
  const discArea = Math.PI * SunRadius * SunRadius;
  return { sunDir, sun, perez, zenith, ground, sh, horizontal, ev100, exposure, sunDisc: sun.map(v => v / discArea) as [number, number, number] };
}

/** The sky and the camera the viewer draws with: its settings, and the daylight they give. */
export const sky = {
  /** The atmosphere's turbidity (Linke's): 2 very clear, 3 clear, 6 hazy. */
  turbidity: 3,
  /** Exposure compensation (EV) on the metered exposure. */
  compensation: 0,
  /** The sun's direction the daylight was worked out for, and the daylight. */
  key: '',
  light: null as Daylight | null,
};

/** The daylight for the plant's light direction and the sky's settings (worked out again when they change). */
export function DaylightNow(toSun: readonly number[]): Daylight {
  const key = toSun.join(',') + '|' + sky.turbidity + '|' + sky.compensation;
  if (sky.key !== key || !sky.light) {
    sky.light = DaylightFor(toSun, sky.turbidity, sky.compensation);
    sky.key = key;
  }
  return sky.light;
}
