import { vec3, type ReadonlyVec3 } from "gl-matrix";
import { AirTransmittance, EarthOptics, HazeDensity, OpticsOf, SkyIrradiance, SkyLuminanceAlong, Twilight, type Optics } from "./Atmosphere";
import { Bodies, EarthIndex, GroundColour } from "./Bodies";
import { BodyAt, BodyCentre, BodyCentres, BodyRadius, Centre, DistanceFrom, Position, Radius, SunCentre } from "./Planet";

/**
 * Where the camera is when it's by any body but the planet (DayNight.Update):
 * the body's radius and the height above it; the direction of the sun from
 * there (unit) and its light against at the planet (1/r²); and, for a moon,
 * the direction from its planet to the camera (unit), and that planet's
 * light on it with all its face lit (as a fraction of the planet's
 * sunlight: FullEarth for the planet's on the moon), and colour.
 */
export interface OffPlanet {
  /** Which body (Bodies.ts). */
  body: number;
  radius: number;
  height: number;
  toSun: ReadonlyVec3;
  sunlight: number;
  fromPlanet: ReadonlyVec3 | null;
  planetShine: number;
  planetColour: ReadonlyVec3;
  /** Its air, if it has any to see (OpticsOf). */
  air: Optics | null;
}

/** Real seconds per day: a whole turn of the planet. */
export const DaySeconds = 12 * 60;
/** Days the game's clock counts before it starts again (DayOfYear, SyncTo); the year is the real one (SunOnDate). */
export const DaysPerYear = 8;

/** Latitude of the start (the origin), radians: the sun climbs to 60 degrees there at noon at the equinoxes (36.6 at midwinter, 83.4 at midsummer). */
const StartLatitude = 30 * Math.PI / 180;
/**
 * The planet's axis (it turns about it once a day; the stars turn with
 * it). Tilted so that at the start, where up is +y, the sun rises in the
 * east (+x), crosses the southern sky (+z) and sets in the west.
 */
export const PlanetAxis: ReadonlyVec3 = [0, Math.sin(StartLatitude), -Math.cos(StartLatitude)];

/**
 * The sun's place in the sky for a date (`ms`, as Date.now()): its
 * ecliptic longitude (radians from the March equinox) and declination
 * (radians north of the equator), by the Astronomical Almanac's
 * low-precision formulas (good to about 0.01 degrees this century).
 */
export function SunOnDate(ms: number) {
  const days = ms / 86_400_000 - 10_957.5;   // since 2000 January 1.5 (J2000.0)
  const rad = Math.PI / 180;
  const meanAnomaly = (357.528 + 0.9856003 * days) * rad;
  const meanLongitude = 280.46 + 0.9856474 * days;
  const longitude = (meanLongitude + 1.915 * Math.sin(meanAnomaly) + 0.02 * Math.sin(2 * meanAnomaly)) * rad;
  const obliquity = (23.439 - 0.0000004 * days) * rad;
  return {
    longitude: ((longitude % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI),
    declination: Math.asin(Math.sin(obliquity) * Math.sin(longitude)),
  };
}

/**
 * The moon's place in the sky for a date (`ms`, as Date.now()), by the
 * Astronomical Almanac's low-precision formulas (good to a few tenths of a
 * degree): its right ascension and declination (radians), and its phase
 * angle (0 at full moon, pi at new) from its elongation from the sun.
 */
export function MoonOnDate(ms: number) {
  const days = ms / 86_400_000 - 10_957.5;
  const rad = Math.PI / 180;
  const meanAnomaly = (134.963 + 13.064993 * days) * rad;
  const fromNode = (93.272 + 13.22935 * days) * rad;
  const longitude = (218.316 + 13.176396 * days) * rad + 6.289 * rad * Math.sin(meanAnomaly);
  const latitude = 5.128 * rad * Math.sin(fromNode);
  const obliquity = 23.439 * rad;
  const x = Math.cos(latitude) * Math.cos(longitude);
  const y = Math.cos(obliquity) * Math.cos(latitude) * Math.sin(longitude) - Math.sin(obliquity) * Math.sin(latitude);
  const z = Math.sin(obliquity) * Math.cos(latitude) * Math.sin(longitude) + Math.cos(obliquity) * Math.sin(latitude);
  const sun = SunOnDate(ms);
  const elongation = Math.acos(Math.max(-1, Math.min(1, Math.cos(latitude) * Math.cos(longitude - sun.longitude))));
  return { rightAscension: Math.atan2(y, x), declination: Math.asin(z), phaseAngle: Math.PI - elongation };
}

/** The sun's right ascension (radians) for its ecliptic longitude (SunOnDate's). */
function SunRightAscension(longitude: number) {
  const obliquity = 23.439 * Math.PI / 180;
  return Math.atan2(Math.cos(obliquity) * Math.sin(longitude), Math.cos(longitude));
}

/**
 * Moonlight at full moon, as a fraction of sunlight: about 0.25 lux to the
 * sun's 100,000 (the moon reflects about 12% of the light on it, from a
 * disc the sun's size in the sky).
 */
export const FullMoon = 2.6e-6;

/** The moon's angular radius as drawn (SkyRenderer): twice the real one, as the sun is drawn larger too, so it reads on a phone. */
export const MoonRadius = 0.009;

/** The planet's light on the moon when all its face we see is lit (earthshine), as a fraction of sunlight: about 10 lux, forty times a full moon's. */
export const FullEarth = 1e-4;

/**
 * The moon's brightness at a phase angle (radians: 0 full), as a fraction
 * of full: its magnitude goes as 0.026|i| + 4e-9 i^4 (i in degrees), so it
 * falls faster than its lit part does (a half moon is a tenth of full).
 */
export function MoonBrightness(phaseAngle: number) {
  const i = Math.abs(phaseAngle) * 180 / Math.PI;
  return 10 ** (-0.4 * (0.026 * i + 4e-9 * i ** 4));
}

/** The night sky's own light (stars and airglow) with no moon, as a fraction of the daylight sky's: a thousandth of a lux. */
export const StarLight = 1e-7;
/** Its colour (times StarLight). */
const StarColor = [0.8, 0.9, 1.2];
/**
 * The sunlight above the air, across its beam, in the display's units
 * (SunColor's): what the air's light (SkyLight) is scaled by too.
 */
const SunBrightness = 1;

/**
 * The light from a body's sky (`air`) on level ground, per colour, for a
 * light as bright as the sun above the air at `height` (the sine of its
 * height): the air's diffuse light (Atmosphere.SkyIrradiance) while it's
 * up; below the horizon, fading as twilight really does (Atmosphere's
 * Twilight).
 */
function SkyLight(air: Optics, height: number) {
  const light = SkyIrradiance(air, Math.max(height, 0));
  return light.map((value) => SunBrightness * value * Twilight(height));
}

/** The stars' light for shaders (as here). */
export const NightGLSL = `
const float StarLight = ${StarLight.toExponential(3)};
vec3 starLight() {
  return vec3(${StarColor.join(', ')}) * StarLight;
}
`;

/** The season the tropics keep (Verdant's GrowSeason: summer, all in leaf): no winter there to drop leaves for. */
const TropicalSeason = 0.35;
/** Latitudes (degrees) from which the seasons start to show, and from which they're wholly the temperate ones. */
const TemperateFrom = 10, TemperateBy = 25;

/**
 * The season at a place (0..1, Verdant's: 0 the start of spring, 1 the end
 * of winter) on a date, by its `up` and the sun's ecliptic longitude
 * (SunOnDate): the astronomical seasons, spring from the March equinox in
 * the north and from the September one in the south. Towards the equator
 * (below 25 degrees, wholly below 10) it eases to a lasting summer.
 */
export function SeasonAt(up: ReadonlyVec3, sunLongitude: number) {
  const sinLatitude = vec3.dot(up, PlanetAxis);
  const north = sunLongitude / (2 * Math.PI);
  const temperate = sinLatitude >= 0 ? north : (north + 0.5) % 1;
  const temperateness = smoothstep(Math.sin(TemperateFrom * Math.PI / 180), Math.sin(TemperateBy * Math.PI / 180), Math.abs(sinLatitude));
  // (the shorter way round the year from the tropics' season)
  const away = (temperate - TropicalSeason + 1.5) % 1 - 0.5;
  return (TropicalSeason + away * temperateness + 1) % 1;
}

/** SeasonAt for a shader: seasonAt(up), with u_year the north's season (DayNight.Year). */
export const SeasonGLSL = `
uniform float u_year;
float seasonAt(vec3 up) {
  float sinLatitude = dot(up, vec3(${Array.from(PlanetAxis).join(', ')}));
  float temperate = sinLatitude >= 0.0 ? u_year : fract(u_year + 0.5);
  float temperateness = smoothstep(${Math.sin(TemperateFrom * Math.PI / 180)}, ${Math.sin(TemperateBy * Math.PI / 180)}, abs(sinLatitude));
  float away = fract(temperate - ${TropicalSeason} + 1.5) - 0.5;
  return fract(${TropicalSeason} + away * temperateness + 1.0);
}
`;

/**
 * The time of day: the planet turning under a sun fixed in space, so the
 * sun's direction is the same everywhere but its height in the sky depends
 * on where you are. Night falls on one side of the planet while it's day on
 * the other. The day runs from the real clock (Date.now); a player joining
 * a session is sent the host's day once (SyncTo), so a phone whose clock
 * is off still shares the host's sky. The year is the real one: the sun's
 * declination and the season (SeasonAt, the place's: autumn in one
 * hemisphere is spring in the other) follow today's date (SunOnDate).
 *
 * Update(up, height) also works out the light where the camera is, for
 * things lit as a whole (ships): the sun (its colour after the air, see
 * Atmosphere), the moon (in its real place and phase, MoonOnDate: sunlight
 * it reflects, far fainter), and the sky's light (SkyLight: through the
 * twilight, then the moon's and the stars'); how far eyes have adapted to
 * it; and the season there.
 */
export default class DayNight {
  /** Unit vector towards the sun. */
  readonly ToSun = vec3.create();
  /** Unit vector towards the moon (MoonOnDate); the direction its light travels. */
  readonly ToMoon = vec3.create();
  /**
   * The turn from the equatorial frame (J2000: x towards the March
   * equinox, z the planet's north pole) to the world as the sky now
   * stands: its columns, the images of x, y and z (doubles). Where the
   * other planets go (Planet.SetBodyFrames).
   */
  readonly EquatorialToWorld = new Float64Array(9);
  /** ToMoon as doubles: where the moon is (Planet.SetMoonFrame) needs them, 384,000 km out. */
  readonly MoonFromCentre = new Float64Array(3) as unknown as vec3;
  readonly MoonDirection = vec3.create();
  /** The moon's phase angle (0 full, pi new), and its light above the air as a fraction of sunlight (FullMoon, by its phase). */
  MoonPhaseAngle = 0;
  MoonStrength = 0;
  /** The moonlight reaching the camera, per colour, after the air (0 when the moon is down): as SunColor, so tiny. */
  readonly MoonColor = vec3.create();
  /** 0..1: how far sight has gone over to the rods (colour fading to blue-grey: NightGLSL's scotopic), by the light. */
  Scotopic = 0;
  /** 0 at night .. 1 in daylight, where the camera is. */
  Daylight = 1;
  /** Direction the main light travels where the camera is: the sun's, or the moon's when it's the brighter; and the two lights together. */
  readonly LightDirection = vec3.create();
  readonly LightColor = vec3.create();
  /** The sunlight reaching the camera, per colour, after the air above it (0 when the sun is down). */
  readonly SunColor = vec3.create();
  /** Light from the whole sky, where the camera is. */
  readonly Ambient = vec3.create();
  /**
   * What radiance is multiplied by before it's shown (Display's display()):
   * set each frame by AutoExposure, from what the camera sees.
   */
  Exposure = 4.5;
  /** The sun's and the moon's height where the camera is (sines), the sky's mean luminance there, and the body it's by (null: the planet). */
  private sunUp = 1;
  private moonUp = 0;
  private skyLuminance = 0;
  private offPlanet: OffPlanet | null = null;
  /** SunColor, Ambient, LightColor and MoonColor (irradiances) times Exposure / pi: times a surface's albedo, the light it sends back, exposed. */
  readonly LitSun = vec3.create();
  readonly LitMoon = vec3.create();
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
  Season = TropicalSeason;
  /** The season in the north's temperate lands (the sun's ecliptic longitude over a whole turn): SeasonGLSL's u_year. */
  Year = 0;
  /** The low haze's optical depth at 550 nm (mist, dust in the boundary layer, over Earth's aerosol), and how dense it is at the sea for the shaders (AtmosphereGLSL's u_haze: HazeDensity). */
  HazeOpticalDepth = 0.01;
  Haze = HazeDensity(0.01);
  private lastSunUp = 0;
  private sunRising = true;
  /** The sun's declination today (SunOnDate), radians north of the planet's equator. */
  Declination = 0;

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

  /**
   * Moves the sun on, and works out the light for a place whose up is
   * `up`, `height` metres above the sea (the camera's). On the moon,
   * `onMoon` (by any body but the planet: OffPlanet) says where: there's
   * no air drawn, the sun is where it is from there and as bright as it
   * is that far out, the body's own horizon hides it, and the light off
   * the planet it goes round (earthshine on the moon) takes the moon's
   * place.
   */
  Update(up: ReadonlyVec3, height: number, onMoon: OffPlanet | null = null) {
    const sun = SunOnDate(Date.now());
    this.Declination = sun.declination;
    this.Season = SeasonAt(up, sun.longitude);
    this.Year = sun.longitude / (2 * Math.PI);
    const angle = (this.TimeOfDay - 0.25) * Math.PI * 2;
    this.SkyAngle = angle;
    // The sun goes round the axis: east (+x) at sunrise (on the equinoxes),
    // high in the south at noon; north of the equator by its declination.
    const c = Math.cos(angle), s = Math.sin(angle);
    const across = Math.cos(this.Declination), along = Math.sin(this.Declination);
    vec3.set(this.ToSun, c * across, s * Math.cos(StartLatitude) * across, s * Math.sin(StartLatitude) * across);
    vec3.scaleAndAdd(this.ToSun, this.ToSun, PlanetAxis, along);
    // The same turn for anything in the equatorial frame: a body at right
    // ascension a goes round as the sun does, lagging it by a less the
    // sun's (as the moon, below). Across (east at sunrise), and the axis.
    const turned = angle + SunRightAscension(sun.longitude);
    const tc = Math.cos(turned), ts = Math.sin(turned);
    const yAcross = [0, Math.cos(StartLatitude), Math.sin(StartLatitude)];
    for (let k = 0; k < 3; k++) {
      const x = k === 0 ? 1 : 0;
      this.EquatorialToWorld[k] = tc * x + ts * yAcross[k];
      this.EquatorialToWorld[3 + k] = ts * x - tc * yAcross[k];
      this.EquatorialToWorld[6 + k] = PlanetAxis[k];
    }
    // Off the planet, the sun is where it is from there.
    if (onMoon)
      vec3.copy(this.ToSun, onMoon.toSun);

    const sunUp = vec3.dot(this.ToSun, up);
    this.Daylight = smoothstep(-0.12, 0.12, sunUp);
    this.Stars = 1 - smoothstep(-0.2, 0.02, sunUp);

    // The moon: lagging the sun by the difference in right ascension.
    const moon = MoonOnDate(Date.now());
    const moonAngle = angle - (moon.rightAscension - SunRightAscension(sun.longitude));
    const mc = Math.cos(moonAngle), ms = Math.sin(moonAngle);
    const moonAcross = Math.cos(moon.declination), moonAlong = Math.sin(moon.declination);
    const toMoon = this.MoonFromCentre;
    toMoon[0] = mc * moonAcross;
    toMoon[1] = ms * Math.cos(StartLatitude) * moonAcross + PlanetAxis[1] * moonAlong;
    toMoon[2] = ms * Math.sin(StartLatitude) * moonAcross + PlanetAxis[2] * moonAlong;
    const length = Math.hypot(toMoon[0], toMoon[1], toMoon[2]);
    for (let i = 0; i < 3; i++)
      toMoon[i] /= length;
    vec3.set(this.ToMoon, toMoon[0], toMoon[1], toMoon[2]);
    vec3.negate(this.MoonDirection, this.ToMoon);
    this.MoonPhaseAngle = moon.phaseAngle;
    this.MoonStrength = FullMoon * MoonBrightness(moon.phaseAngle);
    const moonUp = vec3.dot(this.ToMoon, up);

    // Sunlight and moonlight, through the air; the brighter leads.
    // The low haze: some all day, thickest in the cool hour or two after
    // dawn (mist in the valleys), a little more again at dusk; by the sun
    // where the camera is (rising or setting: how its height is changing).
    if (sunUp !== this.lastSunUp)
      this.sunRising = sunUp > this.lastSunUp;
    this.lastSunUp = sunUp;
    const near = (height: number, width: number) => Math.exp(-(((sunUp - height) / width) ** 2));
    this.HazeOpticalDepth = onMoon ? 0 : 0.01 + (this.sunRising ? 0.045 * near(0.12, 0.12) : 0.01 * near(0.0, 0.08));
    this.Haze = HazeDensity(this.HazeOpticalDepth);
    vec3.scale(this.SunColor, AirTransmittance(EarthOptics, Radius, height, sunUp, this.Haze), SunBrightness);
    vec3.scale(this.MoonColor, AirTransmittance(EarthOptics, Radius, height, moonUp, this.Haze), SunBrightness * this.MoonStrength);
    // The sky's light: the sun's and the moon's, through the air.
    const sky = [0, 0, 0];
    const addSky = (air: Optics, lightHeight: number, strength: number) =>
      SkyLight(air, lightHeight).forEach((value, i) => { sky[i] += value * strength; });
    if (onMoon) {
      // No air: the sun shines white (as bright as it is this far out)
      // until the body's own horizon hides it.
      const r = onMoon.radius + Math.max(0, onMoon.height);
      const horizon = -Math.sqrt(Math.max(0, 1 - (onMoon.radius / r) ** 2));
      const visible = smoothstep(horizon - 0.01, horizon + 0.02, sunUp);
      const sun = SunBrightness * visible * onMoon.sunlight;
      // (Through its air, if it has any: dimmer and redder, the lower the sun.)
      const through = onMoon.air ? AirTransmittance(onMoon.air, onMoon.radius, onMoon.height, sunUp) : [1, 1, 1];
      vec3.set(this.SunColor, sun * through[0], sun * through[1], sun * through[2]);
      this.Daylight = visible;
      this.Stars = 1;
      // The light off the planet it goes round (earthshine, on the moon)
      // instead of the moon's: as much of its face as is lit from here
      // (its phase), from where it hangs. None on a planet.
      let shine = 0;
      const fromPlanet = onMoon.fromPlanet;
      if (fromPlanet) {
        const lit = (1 + vec3.dot(fromPlanet, this.ToSun)) / 2;
        const planetUp = -vec3.dot(fromPlanet, up);
        shine = onMoon.planetShine * lit * smoothstep(horizon - 0.02, horizon + 0.02, planetUp);
        vec3.scale(this.MoonColor, onMoon.planetColour, shine);
        vec3.set(this.MoonDirection, fromPlanet[0], fromPlanet[1], fromPlanet[2]);
      } else
        vec3.zero(this.MoonColor);
      // Its sky's light, if it has air.
      if (onMoon.air)
        addSky(onMoon.air, sunUp, onMoon.sunlight);
      // The light thrown back off the ground round about (its shadows aren't
      // black: the sunlit ground lights them): what lights the ground, sun
      // and sky, times its albedo, from the half of the view that's ground.
      const albedo = GroundColour(onMoon.body);
      const onGround = SunBrightness * onMoon.sunlight * Math.max(sunUp, 0) * visible;
      for (let i = 0; i < 3; i++)
        sky[i] += 0.5 * albedo[i] * (onGround * through[i] + sky[i]) + 0.5 * albedo[i] * shine;
    } else {
      addSky(EarthOptics, sunUp, 1);
      addSky(EarthOptics, moonUp, this.MoonStrength);
      const albedo = GroundColour(EarthIndex);
      for (let i = 0; i < 3; i++)
        sky[i] += 0.5 * albedo[i] * (this.SunColor[i] * Math.max(sunUp, 0) + this.MoonColor[i] * Math.max(moonUp, 0) + sky[i]);
    }
    const sunLuminance = Luminance(this.SunColor), moonLuminance = Luminance(this.MoonColor);
    if (sunLuminance >= moonLuminance)
      vec3.negate(this.LightDirection, this.ToSun);
    else
      vec3.copy(this.LightDirection, this.MoonDirection);
    vec3.add(this.LightColor, this.SunColor, this.MoonColor);

    // The sky's light, and the stars'.
    this.skyLuminance = (Luminance(sky) + Luminance(StarColor) * StarLight) / Math.PI;
    for (let i = 0; i < 3; i++)
      this.Ambient[i] = sky[i] + StarColor[i] * StarLight;

    this.sunUp = sunUp;
    this.moonUp = moonUp;
    this.offPlanet = onMoon;
    this.SetExposure(this.Exposure, this.Scotopic);
  }

  /**
   * The luminance of level ground at the place whose up is `up`, in the
   * light there now (the sun's and the moon's through the air, the sky's,
   * the stars'): what the eyes adapt to where the view meets the ground
   * (AutoExposure), wherever the camera itself is. By another body, its
   * ground where the camera is.
   */
  GroundLuminance(up: ReadonlyVec3) {
    const off = this.offPlanet;
    if (off)
      return Luminance(GroundColour(off.body)) / Math.PI * (Luminance(this.SunColor) * Math.max(this.sunUp, 0) + Luminance(this.MoonColor) * Math.max(this.moonUp, 0) + Luminance(this.Ambient));
    const sunUp = vec3.dot(up, this.ToSun), moonUp = vec3.dot(up, this.ToMoon);
    const sun = Luminance(AirTransmittance(EarthOptics, Radius, 0, sunUp, this.Haze)) * Math.max(sunUp, 0);
    const moon = Luminance(AirTransmittance(EarthOptics, Radius, 0, moonUp, this.Haze)) * Math.max(moonUp, 0) * this.MoonStrength;
    const sky = Luminance(SkyLight(EarthOptics, sunUp)) + Luminance(SkyLight(EarthOptics, moonUp)) * this.MoonStrength + Luminance(StarColor) * StarLight;
    return LandAlbedo / Math.PI * (sun + moon + sky);
  }

  /**
   * The sky's luminance along `ray` (unit), from where the camera is (`up`,
   * `height` above the sea): the brighter of its mean with a clear sky's
   * shape (SkyShape) and the sunlight the air scatters that way
   * (Atmosphere.SkyLuminanceAlong: at dusk, the glow towards the sun).
   * `air`: how much of the sky overhead is air (0 out in space, where its mean is black).
   */
  SkyLuminanceAlong(ray: ReadonlyVec3, up: ReadonlyVec3, height: number, air: number) {
    const mean = this.skyLuminance * SkyShape(vec3.dot(ray, up)) * air;
    if (this.offPlanet)
      return mean;
    return Math.max(mean, SkyLuminanceAlong(EarthOptics, Radius, up, height, ray, this.ToSun, this.Haze));
  }

  /** The luminance of a craft where the camera is: a pale hull (albedo a half) in the sun, half turned to it, and the sky's light. */
  get CraftLuminance() {
    return 0.5 / Math.PI * (0.5 * (Luminance(this.SunColor) + Luminance(this.MoonColor)) + Luminance(this.Ambient));
  }

  /** The sky's mean luminance from the ground where the camera is (what lights level ground there, over pi). */
  get SkyLuminance() {
    return this.skyLuminance;
  }

  /**
   * Sets the exposure (what radiance is multiplied by before Display's
   * display()) and how far sight has gone over to the rods: AutoExposure's,
   * from what's in view.
   */
  SetExposure(exposure: number, scotopic: number) {
    this.Exposure = exposure;
    this.Scotopic = scotopic;
    // On a surface: irradiance to the radiance it sends back, exposed (times its albedo).
    const surface = exposure / Math.PI;
    vec3.scale(this.LitSun, this.SunColor, surface);
    vec3.scale(this.LitAmbient, this.Ambient, surface);
    vec3.scale(this.LitLight, this.LightColor, surface);
    vec3.scale(this.LitMoon, this.MoonColor, surface);
  }
}

/**
 * A clear sky's radiance `rise` up from the horizon (the sine of the
 * height), against its mean (what lights level ground, over pi): brighter
 * towards the horizon, less overhead. (The shaders' skyShape.)
 */
export function SkyShape(rise: number) {
  return 1.7 + (0.6 - 1.7) * Math.sqrt(Math.max(0, Math.min(1, rise)));
}

/** SkyLight for shaders (with Atmosphere's GLSL, for twilight()). */
export const SkyLightGLSL = `
// The sky's light on level ground (its irradiance, sunlight 1 above the
// air) from a light at 'height' (the sine of its height): the air's diffuse
// light by day (Atmosphere.SkyIrradiance, tabled), fading below the horizon
// as twilight does. DayNight's SkyLight.
const vec3 SkyTable[9] = vec3[9](${Array.from({ length: 9 }, (_, i) => `vec3(${SkyIrradiance(EarthOptics, (i / 8) ** 2).map((x) => x.toExponential(4)).join(', ')})`).join(', ')});
vec3 skyIrradiance(float height) {
  float at = sqrt(clamp(height, 0.0, 1.0)) * 8.0;   // (tabled by the root: it changes fastest with the light low)
  int i = min(int(at), 7);
  vec3 day = mix(SkyTable[i], SkyTable[i + 1], at - float(i));
  return day * twilight(height);   // (Atmosphere's)
}
`;

/** SkyShape for shaders. */
export const SkyShapeGLSL = `
float skyShape(float rise) {
  return mix(1.7, 0.6, sqrt(clamp(rise, 0.0, 1.0)));
}
`;

/** The land's albedo, about: grass, rock and sand as they're drawn (TerrainRenderer), for what the eyes adapt to (GroundLuminance). */
export const LandAlbedo = 0.13;


function Luminance(color: ArrayLike<number>) {
  return 0.3 * color[0] + 0.55 * color[1] + 0.15 * color[2];
}

/** NightGLSL's scotopic, in place. */
export function Scotopic(light: vec3, amount: number) {
  const grey = Luminance(light);
  light[0] += (grey * 0.8 - light[0]) * amount;
  light[1] += (grey * 0.95 - light[1]) * amount;
  light[2] += (grey * 1.3 - light[2]) * amount;
  return light;
}

function smoothstep(edge0: number, edge1: number, x: number) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** The planet's light on the moon (FullEarth) is for this much of the moon's sky filled by it: (its radius over the moon's distance)². */
const EarthFromMoon = (6_371_000 / 384_400_000) ** 2;
/** The planet's albedo (all its face lit) as FullEarth assumes it. */
const EarthAlbedo = 0.3;

/**
 * Where `eye` is, for the light (DayNight.Update), when it's by a body
 * other than the planet (null by the planet): the sun from that body and
 * its light there; and, by a moon, its planet's light on it, as bright as
 * its albedo and how big it looks from there make it.
 */
export function OffPlanetAt(eye: ReadonlyVec3): OffPlanet | null {
  const body = BodyAt(eye);
  if (body === EarthIndex)
    return null;
  const c = BodyCentres[body];
  const toSun = Position(SunCentre[0] - c[0], SunCentre[1] - c[1], SunCentre[2] - c[2]);
  const sunDistance = vec3.length(toSun);
  vec3.scale(toSun, toSun, 1 / sunDistance);
  const earthSunDistance = Math.hypot(SunCentre[0] - Centre[0], SunCentre[1] - Centre[1], SunCentre[2] - Centre[2]);
  const sunlight = (earthSunDistance / sunDistance) ** 2;
  const parent = Bodies[body].parent;
  let fromPlanet: vec3 | null = null, planetShine = 0;
  const planetColour = vec3.fromValues(1.0, 1.1, 1.3);
  if (parent >= 0) {
    const pc = BodyCentre(parent);
    fromPlanet = Position(eye[0] - pc[0], eye[1] - pc[1], eye[2] - pc[2]);
    const distance = vec3.length(fromPlanet);
    vec3.scale(fromPlanet, fromPlanet, 1 / distance);
    const size = (BodyRadius(parent) / distance) ** 2 / EarthFromMoon;
    if (parent === EarthIndex)
      planetShine = FullEarth * size * sunlight;
    else {
      const colour = Bodies[parent].colour;
      const albedo = 0.2126 * colour[0] + 0.7152 * colour[1] + 0.0722 * colour[2];
      planetShine = FullEarth * size * albedo / EarthAlbedo * sunlight;
      vec3.scale(planetColour, colour, 1 / albedo);
    }
  }
  return { body, radius: BodyRadius(body), height: DistanceFrom(body, eye) - BodyRadius(body), toSun, sunlight, fromPlanet, planetShine, planetColour,
    air: OpticsOf(body) };
}
