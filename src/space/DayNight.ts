import { vec3, type ReadonlyVec3 } from "gl-matrix";
import { SunTransmittance } from "./Atmosphere";

/** Real seconds per day: a whole turn of the planet. */
export const DaySeconds = 12 * 60;
/** Days the clock counts before it starts again (DayOfYear, SyncTo); the season doesn't follow it (see SeasonAt). */
export const DaysPerYear = 8;

/** Latitude of the start (the origin), radians: the sun climbs to 60 degrees there at noon. */
const StartLatitude = 30 * Math.PI / 180;
/**
 * The planet's axis (it turns about it once a day; the stars turn with
 * it). Tilted so that at the start, where up is +y, the sun rises in the
 * east (+x), crosses the southern sky (+z) and sets in the west.
 */
export const PlanetAxis: ReadonlyVec3 = [0, Math.sin(StartLatitude), -Math.cos(StartLatitude)];

/** The season at the start (Verdant's terms, verdant/Season): mid autumn, the leaves turned and a few fallen. */
const StartSeason = 0.66;
/** How far the season moves from the equator's to the start's, a hemisphere's mid latitudes. */
const SeasonSwing = 0.25;

/**
 * The season at a place (0..1, Verdant's: 0 the start of spring, 1 the end
 * of winter), by its `up`. The year stands still at the autumn equinox (the
 * sun's path has no tilt over the year: see PlanetAxis), so the season is
 * the place's, not the time's: autumn in the start's hemisphere, deeper
 * towards its pole; spring in the other; late summer at the equator.
 */
export function SeasonAt(up: ReadonlyVec3) {
  const sinLatitude = vec3.dot(up, PlanetAxis);
  const swing = Math.max(-1.4, Math.min(1.4, sinLatitude / Math.sin(StartLatitude))) * SeasonSwing;
  return (StartSeason - SeasonSwing + swing + 1) % 1;
}

/**
 * The time of day: the planet turning under a sun fixed in space, so the
 * sun's direction is the same everywhere but its height in the sky depends
 * on where you are. Night falls on one side of the planet while it's day on
 * the other. The day runs from the real clock (Date.now); a player joining
 * a session is sent the host's day once (SyncTo), so a phone whose clock
 * is off still shares the host's sky. The season is the place's (SeasonAt),
 * so every player at the same place sees the same one.
 *
 * Update(up, height) also works out the light where the camera is, for
 * things lit as a whole (ships): the sun (its colour after the air, see
 * Atmosphere), or a faint moon at night, and sky ambient; and the season
 * there.
 */
export default class DayNight {
  /** Unit vector towards the sun. */
  readonly ToSun = vec3.create();
  /** 0 at night .. 1 in daylight, where the camera is. */
  Daylight = 1;
  /** Direction the main light travels where the camera is: the sun's, or the moon's at night. */
  readonly LightDirection = vec3.create();
  readonly LightColor = vec3.create();
  /** The sunlight reaching the camera, per colour, after the air above it (0 when the sun is down). */
  readonly SunColor = vec3.create();
  /** Light from the whole sky, where the camera is. */
  readonly Ambient = vec3.create();
  /**
   * Exposure for ToneMapGLSL (the sky, the air's light), and how much the
   * light on surfaces is scaled to match (1: as for open ground in daylight
   * with the horizon ahead): set each frame by AutoExposure, from what the
   * camera sees.
   */
  Exposure = 1.6;
  LightScale = 1;
  /** SunColor, Ambient and LightColor times LightScale: what lights surfaces. */
  readonly LitSun = vec3.create();
  readonly LitAmbient = vec3.create();
  readonly LitLight = vec3.create();
  /** 0..1: how strongly stars show, where the camera is. */
  Stars = 0;
  /** How far the planet has turned, radians: the stars turn with it about PlanetAxis. */
  SkyAngle = 0;

  /** Days added to the clock, to match the host's. */
  Offset = 0;

  constructor() {
    this.Update([0, 1, 0], 0);
  }

  /** Days into the year, 0..DaysPerYear: its fraction is the time of day. */
  get DayOfYear() {
    return ((Date.now() / 1000 / DaySeconds + this.Offset) % DaysPerYear + DaysPerYear) % DaysPerYear;
  }

  /** Time of day at the start, 0..1: 0.25 sunrise, 0.5 noon, 0.75 sunset. */
  get TimeOfDay() {
    return this.DayOfYear % 1;
  }

  /** The season where the camera is (SeasonAt), 0..1 in Verdant's terms (see verdant/Season): 0 the start of spring, 1 the end of winter. */
  Season = StartSeason;

  /**
   * Takes on another machine's day of the year (0..DaysPerYear), e.g. the
   * host's, as of when its message arrived. It's behind by the message's
   * time in transit, tens of milliseconds: the sun moves under 0.05 degrees
   * in that time. (A machine that sends only its time of day, 0..1, moves
   * this one's year to its first day.)
   */
  SyncTo(dayOfYear: number) {
    // The shortest way round the year, so a difference across its end is small.
    const half = DaysPerYear / 2;
    this.Offset += ((dayOfYear - this.DayOfYear) % DaysPerYear + DaysPerYear + half) % DaysPerYear - half;
  }

  /** Moves the sun on, and works out the light for a place whose up is `up`, `height` metres above the sea (the camera's). */
  Update(up: ReadonlyVec3, height: number) {
    this.Season = SeasonAt(up);
    const angle = (this.TimeOfDay - 0.25) * Math.PI * 2;
    this.SkyAngle = angle;
    // The sun goes round the axis: east (+x) at sunrise, high in the south at noon.
    const c = Math.cos(angle), s = Math.sin(angle);
    vec3.set(this.ToSun, c, s * Math.cos(StartLatitude), s * Math.sin(StartLatitude));

    const sunUp = vec3.dot(this.ToSun, up);
    this.Daylight = smoothstep(-0.12, 0.12, sunUp);
    this.Stars = 1 - smoothstep(-0.2, 0.02, sunUp);

    // By day the sun lights the scene: warmer and dimmer near the horizon.
    // At night a moon opposite it does, faint and blue, so things stay
    // readable (there's always some light: this is a game).
    const sunLight = smoothstep(-0.05, 0.1, sunUp);
    const sunColor = vec3.scale(this.SunColor, SunTransmittance(height, sunUp), 1.15);
    const moonLight = 1 - sunLight;
    if (sunLight > 0.25) {
      vec3.negate(this.LightDirection, this.ToSun);
      vec3.copy(this.LightColor, sunColor);
    } else {
      // The moon: opposite the sun, so its light travels the way the sun's
      // direction points; kept well above the horizon (light heading down).
      const down = Math.min(sunUp, -0.4) - sunUp;
      vec3.scaleAndAdd(this.LightDirection, this.ToSun, up, down);
      vec3.normalize(this.LightDirection, this.LightDirection);
      vec3.set(this.LightColor, 0.4 * moonLight + sunColor[0], 0.48 * moonLight + sunColor[1], 0.68 * moonLight + sunColor[2]);
    }
    const d = this.Daylight;
    vec3.set(this.Ambient, 0.15 + 0.17 * d, 0.18 + 0.2 * d, 0.29 + 0.21 * d);
    this.SetExposure(this.Exposure, this.LightScale);
  }

  /** Sets the exposure and the light on surfaces (see Exposure): AutoExposure's. */
  SetExposure(exposure: number, lightScale: number) {
    this.Exposure = exposure;
    this.LightScale = lightScale;
    vec3.scale(this.LitSun, this.SunColor, lightScale);
    vec3.scale(this.LitAmbient, this.Ambient, lightScale);
    vec3.scale(this.LitLight, this.LightColor, lightScale);
  }
}

function smoothstep(edge0: number, edge1: number, x: number) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}
