import { vec3, type ReadonlyVec3 } from "gl-matrix";
import { SunTransmittance } from "./Atmosphere";

/** Real seconds per day: a whole turn of the planet. */
export const DaySeconds = 12 * 60;

/** Latitude of the start (the origin), radians: the sun climbs to 60 degrees there at noon. */
const StartLatitude = 30 * Math.PI / 180;
/**
 * The planet's axis (it turns about it once a day; the stars turn with
 * it). Tilted so that at the start, where up is +y, the sun rises in the
 * east (+x), crosses the southern sky (+z) and sets in the west.
 */
export const PlanetAxis: ReadonlyVec3 = [0, Math.sin(StartLatitude), -Math.cos(StartLatitude)];

/**
 * The time of day: the planet turning under a sun fixed in space, so the
 * sun's direction is the same everywhere but its height in the sky depends
 * on where you are. Night falls on one side of the planet while it's day on
 * the other. The day runs from the real clock (Date.now); a player joining a
 * session is sent the host's time of day once (SyncTo), so a phone whose
 * clock is off still shares the host's sky.
 *
 * Update(up, height) also works out the light where the camera is, for
 * things lit as a whole (ships): the sun (its colour after the air, see
 * Atmosphere), or a faint moon at night, and sky ambient.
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
  /** 0..1: how strongly stars show, where the camera is. */
  Stars = 0;
  /** How far the planet has turned, radians: the stars turn with it about PlanetAxis. */
  SkyAngle = 0;

  /** Fraction of a day added to the clock, to match the host's. */
  Offset = 0;

  constructor() {
    this.Update([0, 1, 0], 0);
  }

  /** Time of day at the start, 0..1: 0.25 sunrise, 0.5 noon, 0.75 sunset. */
  get TimeOfDay() {
    return ((Date.now() / 1000 / DaySeconds + this.Offset) % 1 + 1) % 1;
  }

  /**
   * Takes on another machine's time of day (0..1), e.g. the host's, as of
   * when its message arrived. It's behind by the message's time in transit,
   * tens of milliseconds: the sun moves under 0.05 degrees in that time.
   */
  SyncTo(timeOfDay: number) {
    // The shortest way round the day, so a difference across midnight is small.
    this.Offset += ((timeOfDay - this.TimeOfDay) % 1 + 1.5) % 1 - 0.5;
  }

  /** Moves the sun on, and works out the light for a place whose up is `up`, `height` metres above the sea (the camera's). */
  Update(up: ReadonlyVec3, height: number) {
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
  }
}

function smoothstep(edge0: number, edge1: number, x: number) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}
