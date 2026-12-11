/**
 * From light to the screen, the same for everything drawn.
 *
 * Light is worked out as radiance, in units of the sunlight above the
 * planet's air (its irradiance across the beam is 1), linear: a surface
 * of albedo a lit by irradiance E sends a E / pi every way; the sky's
 * radiance comes from the air's scattering (Atmosphere), the same units.
 * One exposure (AutoExposure: the eyes' adapting to what's in view) scales
 * all of it alike, so the sky and the land keep the brightness they really
 * have against each other. Then display(): what dim light does to colour,
 * a tone curve for what's too bright to show, and the screen's encoding
 * (sRGB), once.
 *
 * Colours picked by eye (the land's, the ship's: as they look in white
 * light on a screen) are albedos once decoded: albedo().
 */
/**
 * Lights (the ships' lamps, engines and glows) are radiances too: 1 as
 * their brightnesses are written is this much (a third as bright as white
 * paper in full sun), so they show by day as they were made to, and at
 * night as much brighter against the dark as they are.
 */
export const LightUnit = 0.1;
/** The sunlight above the air (Display's 1), in lux: for lights given in candela. */
export const SunLux = 128000;

/**
 * The precision the trees' pixel shaders light and tone their colours in.
 * Half floats ('mediump') are what a phone's GPU does fastest, and are
 * enough here: albedos and directions are within 1, and light arrives
 * already times the exposure (capped at ShadeMost, well short of what a
 * half float holds). 'highp' puts it back as it was.
 */
export const ShadePrecision: 'mediump' | 'highp' = 'mediump';
/** The most an exposed light is taken as where colours are worked out in ShadePrecision (far past white on the screen). */
export const ShadeMost = '2000.0';

const displayGLSL = (p: string) => `
uniform float u_scotopic;   // DayNight.Scotopic
// A colour as picked for the screen, as an albedo (linear).
${p}vec3 albedo(${p}vec3 shown) {
  return pow(max(shown, 0.0), vec3(2.2));
}
// Radiance, times the exposure, to the screen's colour.
${p}vec3 display(${p}vec3 exposed) {
  // Light this dim to the eye: the colour fading to a blue-grey as rods take over from cones.
  ${p}float scotopic = u_scotopic;
  ${p}float grey = dot(exposed, vec3(0.3, 0.55, 0.15));
  exposed = mix(exposed, grey * vec3(0.8, 0.95, 1.3), scotopic);
  // What's brighter than the screen can show rolls off towards white, as film's does.
  // (At full precision whatever the rest is in: near black, 1 - exp is the small difference of two numbers near 1.)
  highp vec3 whole = max(exposed, 0.0);
  ${p}vec3 c = 1.0 - exp(-whole);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}
`;
export const DisplayGLSL = displayGLSL('');
/** DisplayGLSL worked out in ShadePrecision: for pixel shaders whose exposed light is within ShadeMost. */
export const ShadeDisplayGLSL = displayGLSL(ShadePrecision + ' ');

/** display() on the CPU: radiance times the exposure (per colour) to the screen's colour, `scotopic` as DayNight.Scotopic. */
export function Display(exposed: readonly number[], scotopic: number): [number, number, number] {
  const grey = 0.3 * exposed[0] + 0.55 * exposed[1] + 0.15 * exposed[2];
  return [0.8, 0.95, 1.3].map((rod, k) => {
    const c = 1 - Math.exp(-Math.max(0, exposed[k] + (grey * rod - exposed[k]) * scotopic));
    return c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055;
  }) as [number, number, number];
}
