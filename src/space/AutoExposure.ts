import { vec3, type ReadonlyVec3 } from "gl-matrix";
import { Exposure } from "./Atmosphere";
import type DayNight from "./DayNight";
import { Radius } from "./Planet";

/** How much brighter the sky looks than the ground, by day in the air (in space the sky is black: see Update). */
const SkyOverGround = 1.8;
/** How bright crowns look against the open ground. */
const Leaves = 0.5;
/** The view everything is normalised to: open ground, the horizon across the middle. */
const Reference = 0.5 * SkyOverGround + 0.5;
/** How far the eyes make up for a brighter or darker view (1 fully, 0 not at all): partly, so the woods still look shady. */
const Adaptation = 0.5;
/** The most the view opens or closes the exposure beyond the time of day's. */
const MinScale = 0.7, MaxScale = 1.6;
/** Seconds to adapt (about two thirds of the way): quicker to brighter light than to darker, as eyes are. */
const ToBrighter = 0.35, ToDarker = 1.4;
/** The same for the eyes opening up to the dark (DayNight.Adaptation, many times over: each third of the way that's left takes this long). */
const ToDark = 2.5;
/** A camera moving further than this in a frame has been moved (a reset, boarding): no adapting, straight there. */
const Jump = 300;

/**
 * Exposure that follows what the camera sees, the way eyes (or a camera's
 * auto exposure) adapt, worked out on the CPU from what the game already
 * knows, never by reading the picture back from the GPU (which stalls it).
 *
 * The time of day sets a baseline (Atmosphere.Exposure: wider open as the
 * light fades). On top of it, the view: how much of it is sky (from the
 * camera's pitch, and the horizon's dip with height), the crowns over the
 * camera (darker below them, and they hide the sky), and the sun itself
 * in view. A darker view opens the exposure up, a brighter one closes it,
 * eased over time. The same factor scales the sky's tone mapping and the
 * light on every surface (DayNight.SetExposure), so they stay in step.
 * Open ground with the horizon ahead is exactly the baseline: daytime there
 * looks as it always has. As the light fails the eyes open up further
 * (DayNight.Adaptation), so twilight and moonlight are dim, not black.
 */
export default class AutoExposure {
  /** The view's factor now (eased), and where the camera was. */
  private scale = 1;
  /** DayNight.Adaptation and the time of day's exposure, as far as the eyes have got (eased). */
  private adapted = 1;
  private baseline = 1.6;
  private readonly last = new Float64Array(3);
  private started = false;

  /**
   * @param eye The camera (world position), `forward` its view direction (unit).
   * @param verticalFieldOfView Radians, top to bottom.
   * @param height The camera's height above the sea.
   * @param crowns The crowns of the trees close by: spheres, 4 numbers each (centre relative to the camera, radius: TreeCards.Crowns).
   * @param sunVisible Whether the sun can be seen (not behind a hill or the planet).
   * @param space How far the sky is space (0..1: SkyRenderer.SpaceFactor).
   */
  Update(dayNight: DayNight, eye: ReadonlyVec3, forward: ReadonlyVec3, up: ReadonlyVec3, verticalFieldOfView: number,
    height: number, crowns: readonly number[], sunVisible: boolean, space: number, dt: number) {
    const half = verticalFieldOfView / 2;
    // The horizon dips below level the higher the camera is.
    const dip = Math.acos(Math.min(1, Radius / (Radius + Math.max(0, height))));
    const pitch = Math.asin(Math.max(-1, Math.min(1, vec3.dot(forward, up)))) + dip;
    const sky = Math.max(0, Math.min(1, (pitch + half) / (2 * half)));
    // How much of the view the crowns fill (all round, inside one): their
    // leaves, gappy and darker than the ground, and the ground in their shade.
    const canopy = CrownsInView(crowns, forward, half * 1.3);
    const ground = 1 - 0.5 * canopy;
    // Out in space the sky is black: let it count as the ground does, so
    // the sunlit planet doesn't blow out.
    const skyBrightness = SkyOverGround + (1 - SkyOverGround) * space;
    // The sun in view: its glare, by day.
    const towardsSun = vec3.dot(forward, dayNight.ToSun);
    const glare = sunVisible ? 1.5 * smoothstep(Math.cos(half * 1.2), 1, towardsSun) * dayNight.Daylight : 0;
    const view = (1 - canopy) * (sky * skyBrightness + (1 - sky) * ground + glare) + canopy * Leaves;
    const target = Math.max(MinScale, Math.min(MaxScale, (Reference / Math.max(view, 1e-3)) ** Adaptation));

    const moved = !this.started || Math.hypot(eye[0] - this.last[0], eye[1] - this.last[1], eye[2] - this.last[2]) > Jump;
    this.last.set(eye);
    this.started = true;
    // Eyes open up as the light on surfaces fails (DayNight.Adaptation);
    // the sunlit sky keeps the time of day's baseline, whose twilight
    // fades as the scattering does (the moonlit sky: SkyRenderer). Both
    // over a few seconds too: flying into the planet's shadow, the light
    // goes at once but the eyes take their time.
    const baseline = Exposure(dayNight.SunColor);
    if (moved) {
      this.scale = target;
      this.adapted = dayNight.Adaptation;
      this.baseline = baseline;
    } else {
      // Eased in log terms: an exposure step looks the same at any brightness.
      const ease = (from: number, to: number, opening: number, closing: number) =>
        from * (to / from) ** (1 - Math.exp(-dt / (to > from ? opening : closing)));
      this.scale = ease(this.scale, target, ToDarker, ToBrighter);
      this.adapted = ease(this.adapted, dayNight.Adaptation, ToDark, ToBrighter);
      this.baseline = ease(this.baseline, baseline, ToDark, ToBrighter);
    }
    dayNight.SetExposure(this.baseline * this.scale, this.scale * this.adapted, this.scale);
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
