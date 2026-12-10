import { vec3, type ReadonlyVec3 } from "gl-matrix";
import { EarthOptics } from "./Atmosphere";
import { SkyShape } from "./DayNight";
import type DayNight from "./DayNight";
import { Radius } from "./Planet";

/** How bright crowns look against the open ground. */
const Leaves = 0.5;
/**
 * What the view's mean luminance is shown as (linear, 0..1) once the eyes
 * have adapted to it: photography's middle grey.
 */
const Key = 0.18;
/**
 * The luminance (in sunlight's units: Display) the eyes are adapted at by
 * day: about the open land's and the sky's under an overcast afternoon.
 * Brighter than this they close down, though not all the way (Closing: a
 * bright noon looks brighter than a dull one); darker, they open up
 * (LooksDimmer).
 */
const AdaptedAt = 0.03;
const Closing = 0.85;
/**
 * How much dimmer light looks once the eyes have adapted to the dark, in
 * powers of ten per power of ten the view's luminance falls below
 * AdaptedAt: hardly any down to full moonlight (FullMoonDepth, shown
 * at about four tenths of the day's light); past it, more, so a thin moon looks
 * dimmer still and a moonless night darker (about a thirtieth), though the
 * land still reads, as it does to eyes used to the dark.
 */
const LooksDimmer = 0.075, LooksDimmerPastMoon = 0.4;
const FullMoonDepth = 5.3;
/** How gradually the one gives way to the other, in powers of ten. */
const Knee = 0.3;
/** Seconds for the eyes to adapt (about two thirds of the way): quicker to brighter light than to darker, as eyes are. */
const ToBrighter = 0.35, ToDarker = 2.5;
/** A camera moving further than this in a frame has been moved (a reset, boarding): no adapting, straight there. */
const Jump = 300;
/** The air's extinction at the sea (green light, per metre), and about how deep the air is (its scale height). */
const AirExtinction = EarthOptics.rayleighScattering[1] + EarthOptics.gasAbsorption[1] + EarthOptics.aerosolExtinction[1];
const AirDepth = EarthOptics.gasScaleHeight;
/** How much of the view the player's own craft takes up, about. */
const CraftShare = 0.06;
/** Where in the view its luminance is sampled: across and up it, as fractions of half the field of view. */
const Samples = [-0.8, 0, 0.8];

/**
 * The exposure: the eyes (or a camera's auto exposure) adapting to what's
 * in view, worked out on the CPU from what the game already knows, never
 * by reading the picture back from the GPU (which stalls it).
 *
 * What's in view is sampled along a few rays: where one meets the ground,
 * the ground's luminance in the light at that place (DayNight.GroundLuminance:
 * day there or night, wherever the camera is); where it misses, the sky's
 * (black in space). The crowns over the camera hide some of it (darker
 * below them), and the sun itself in view dazzles. The exposure shows
 * their mean as middle grey (Key), less what dim light loses to the eye
 * (LooksDimmer), eased over time. Everything drawn takes this one
 * exposure (DayNight.SetExposure, Display), so the sky and the land keep
 * the brightness they really have against each other: at dusk the eyes
 * follow the sky's glow and the land is dusky under it; as the glow goes
 * they open up to the moon's light and the stars'.
 */
export default class AutoExposure {
  /** The luminance the eyes are adapted to (eased), and where the camera was. */
  private adapted = AdaptedAt;
  private readonly last = new Float64Array(3);
  private started = false;

  /**
   * @param eye The camera (world position), `forward` its view direction (unit).
   * @param verticalFieldOfView Radians, top to bottom; `aspect`: the view's width over its height.
   * @param height The camera's height above the sea.
   * @param crowns The crowns of the trees close by: spheres, 4 numbers each (centre relative to the camera, radius: TreeCards.Crowns).
   * @param sunVisible Whether the sun can be seen (not behind a hill or the planet).
   * @param space How far the sky is space (0..1: SkyRenderer.SpaceFactor).
   */
  Update(dayNight: DayNight, eye: ReadonlyVec3, forward: ReadonlyVec3, up: ReadonlyVec3, verticalFieldOfView: number, aspect: number,
    height: number, crowns: readonly number[], sunVisible: boolean, space: number, lights: number, dt: number) {
    const half = verticalFieldOfView / 2;
    // The view's axes: across it and up it.
    const across = vec3.cross(vec3.create(), forward, up);
    if (vec3.length(across) < 1e-6)
      vec3.set(across, 1, 0, 0);
    vec3.normalize(across, across);
    const over = vec3.cross(vec3.create(), across, forward);
    // The planet from the camera: its centre is `up` times how far out the camera is, back.
    const r = Radius + Math.max(0, height);
    const horizon = dayNight.SkyLuminance * (1 - space) * SkyShape(0);
    const here = dayNight.GroundLuminance(up);
    const ray = vec3.create(), at = vec3.create();
    let seen = 0;
    for (const x of Samples)
      for (const y of Samples) {
        const tx = Math.tan(half) * aspect * x, ty = Math.tan(half) * y;
        vec3.set(ray, forward[0] + across[0] * tx + over[0] * ty, forward[1] + across[1] * tx + over[1] * ty, forward[2] + across[2] * tx + over[2] * ty);
        vec3.normalize(ray, ray);
        // Where the ray meets the planet's sphere (the nearer root), if it does.
        const b = r * vec3.dot(ray, up), c = r * r - Radius * Radius;
        const d = b * b - c;
        if (b < 0 && d >= 0) {
          const t = -b - Math.sqrt(d);
          vec3.set(at, up[0] * r + ray[0] * t, up[1] * r + ray[1] * t, up[2] * r + ray[2] * t);
          vec3.normalize(at, at);
          // (Close to the ground it's the ground here: the same light, and no need to work it out again.)
          const ground = t < 20000 ? here : dayNight.GroundLuminance(at);
          // Through the air between: its light takes the ground's place with distance (the horizon's sky).
          const through = Math.exp(-AirExtinction * Math.min(t, AirDepth / Math.max(0.02, -vec3.dot(ray, at))));
          seen += ground * through + horizon * (1 - through);
        } else
          seen += dayNight.SkyLuminanceAlong(ray, up, height, 1 - space);
      }
    seen /= Samples.length * Samples.length;
    // The player's own craft in view, in the light where the camera is: a part of what the eyes adapt to wherever they look
    // (so they don't open up for black space with the sunlit hull in front of them).
    seen += (dayNight.CraftLuminance - seen) * CraftShare;
    // The crowns over the camera (all round, inside one): their leaves, gappy and darker than the ground.
    const canopy = CrownsInView(crowns, forward, half * 1.3);
    // The sun in view: its glare, as much again as the ground it lights.
    const towardsSun = vec3.dot(forward, dayNight.ToSun);
    const glare = sunVisible ? 1.5 * smoothstep(Math.cos(half * 1.2), 1, towardsSun) * dayNight.Daylight * here : 0;
    const target = Math.max((1 - canopy) * (seen + glare) + lights + canopy * Leaves * here, 1e-12);

    const moved = !this.started || Math.hypot(eye[0] - this.last[0], eye[1] - this.last[1], eye[2] - this.last[2]) > Jump;
    this.last.set(eye);
    this.started = true;
    if (moved)
      this.adapted = target;
    else
      // Eased in log terms: an exposure step looks the same at any brightness.
      this.adapted *= (target / this.adapted) ** (1 - Math.exp(-dt / (target > this.adapted ? ToBrighter : ToDarker)));

    const depth = Math.log10(AdaptedAt / this.adapted);
    let shown = Key;
    if (depth > 0)
      shown *= 10 ** -(LooksDimmer * depth + (LooksDimmerPastMoon - LooksDimmer) * Knee * Math.log10(1 + 10 ** ((depth - FullMoonDepth) / Knee)));
    else
      shown *= 10 ** (-depth * (1 - Closing));
    // Sight goes over to the rods as the light fails: from about the end of twilight to a moonlit night.
    const scotopic = 0.85 * smoothstep(-4.8, -6.9, Math.log10(this.adapted));
    dayNight.SetExposure(shown / this.adapted, scotopic);
  }
}

/**
 * How much of a view (a cone `half` radians round `forward`) the crowns
 * fill, 0..1: each sphere's share of it (as discs on the view: the part of
 * the cone it covers), with gaps between the leaves.
 */
function CrownsInView(crowns: readonly number[], forward: ReadonlyVec3, half: number) {
  let open = 1;
  for (let i = 0; i < crowns.length; i += 4) {
    const x = crowns[i], y = crowns[i + 1], z = crowns[i + 2], r = crowns[i + 3];
    const d = Math.hypot(x, y, z);
    let share: number;
    if (d <= r)
      share = 1;
    else {
      const size = Math.asin(r / d);
      const off = Math.acos(Math.max(-1, Math.min(1, (x * forward[0] + y * forward[1] + z * forward[2]) / d)));
      if (off >= half + size)
        continue;
      const smaller = Math.min(size, half);
      share = (smaller / half) ** 2 * Math.min(1, (half + size - off) / (2 * smaller));
    }
    open *= 1 - 0.85 * share;
  }
  return 1 - open;
}

function smoothstep(edge0: number, edge1: number, x: number) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}
