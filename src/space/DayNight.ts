import { vec3, type ReadonlyVec3 } from "gl-matrix";
import { AirTransmittance, EarthOptics, HazeDensity, OpticsOf, SkyIrradiance, type Optics } from "./Atmosphere";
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

/**
 * Light from the sky, as a fraction of the daylight sky's, from a light
 * (the sun, or the moon as if it were the sun) at `height` (the sine of
 * its height): all of it once the light is a few degrees up (as the day
 * has always looked), a thirtieth with it on the horizon, then ten times less for every 2.5 degrees below (3 lux at the
 * end of civil twilight, -6 degrees; a hundredth of a lux at -12), as
 * twilight really fades.
 */
export function SkyShare(height: number) {
  if (height >= 0)
    return 1 / 30 + (1 - 1 / 30) * smoothstep(0, 0.12, height);
  const degrees = Math.max(Math.asin(Math.max(-1, height)) * 180 / Math.PI, -25);
  return 10 ** (0.4 * degrees) / 30;
}

/** The night sky's own light (stars and airglow) with no moon, as a fraction of the daylight sky's: a thousandth of a lux. */
export const StarLight = 1e-7;
/** Its colour (times StarLight). */
const StarColor = [0.8, 0.9, 1.2];
/**
 * The sunlight above the air, across its beam, in the display's units
 * (SunColor's): what the air's light (SkyLight) is scaled by too.
 */
const SunBrightness = 1.15;

/**
 * The light from a body's sky (`air`) on level ground, per colour, for a
 * light as bright as the sun above the air at `height` (the sine of its
 * height): the air's diffuse light (Atmosphere.SkyIrradiance) while it's
 * up; below the horizon, fading as twilight really does (SkyShare's fall
 * from its value on the horizon).
 */
function SkyLight(air: Optics, height: number) {
  const light = SkyIrradiance(air, Math.max(height, 0));
  const twilight = height >= 0 ? 1 : SkyShare(height) / SkyShare(0);
  return light.map((value) => SunBrightness * value * twilight);
}
/** The clear daylight sky's light: Earth's, the sun overhead, as luminance (for SkyAmount). */
const ClearSky = Luminance(SkyLight(EarthOptics, 1));

/**
 * SkyShare and the night's light for shaders (as here), and what dim light
 * does to colour (DayNight.Scotopic).
 */
export const NightGLSL = `
const float StarLight = ${StarLight.toExponential(3)};
float skyShare(float height) {
  if (height >= 0.0)
    return 1.0 / 30.0 + (1.0 - 1.0 / 30.0) * smoothstep(0.0, 0.12, height);
  float degrees = max(degrees(asin(max(height, -1.0))), -25.0);
  return pow(10.0, 0.4 * degrees) / 30.0;
}
// How much of the daylight sky's light the sky gives: from the sun at
// sunHeight, the moon at moonHeight (moon: its light, as a fraction of
// sunlight), and the stars.
float skyAmount(float sunHeight, float moonHeight, float moon) {
  return skyShare(sunHeight) + moon * skyShare(moonHeight);
}
vec3 starLight() {
  return vec3(${StarColor.join(', ')}) * StarLight;
}
// Light this dim to the eye: the colour fading to a blue-grey as rods take
// over from cones, by 'amount' (DayNight.Scotopic).
vec3 scotopic(vec3 light, float amount) {
  float grey = dot(light, vec3(0.3, 0.55, 0.15));
  return mix(light, grey * vec3(0.8, 0.95, 1.3), amount);
}
`;

/** The light (DayNight's total) below which eyes start to open up: about an overcast afternoon's. */
const AdaptedAbove = 0.6;
/** The light above which they close down (nearer the sun than the planet, on Mercury or Venus): brighter than any noon here. */
const AdaptedBelow = 1.3;
/**
 * How much dimmer light looks once the eyes have adapted (DayNight.Adaptation),
 * in powers of ten per power of ten the light itself falls below
 * AdaptedAbove: hardly any down to full moonlight (FullMoonDepth, which
 * looks about a third as bright as day); past it, more, so a thin moon
 * looks dimmer still and a moonless night darker (about a fifth), though
 * the land still reads, as it does to eyes used to the dark.
 */
const LooksDimmer = 0.034, LooksDimmerPastMoon = 0.18;
const FullMoonDepth = 5.3;
/** How gradually the one gives way to the other, in powers of ten. */
const Knee = 0.3;

/** The season the tropics keep (Verdant's GrowSeason: summer, all in leaf): no winter there to drop leaves for. */
const TropicalSeason = 0.35;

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
  const temperateness = smoothstep(Math.sin(10 * Math.PI / 180), Math.sin(25 * Math.PI / 180), Math.abs(sinLatitude));
  // (the shorter way round the year from the tropics' season)
  const away = (temperate - TropicalSeason + 1.5) % 1 - 0.5;
  return (TropicalSeason + away * temperateness + 1) % 1;
}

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
 * it reflects, far fainter), and the sky's light (SkyShare: through the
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
  /** How much light the sky gives where the camera is, against Earth's clear sky with the sun overhead (the twilight's, the moon's, another air's; the ground's round about where there's none). */
  SkyAmount = 1;
  /**
   * How far eyes have opened up for the dark where the camera is: 1 by
   * day; as the light fails (twilight, moonlight, starlight) they open up
   * most of the way, though not all (LooksDimmer), so a full-moon night
   * looks dim and a moonless one dark. Part of LightScale (AutoExposure);
   * the sky's own exposure follows the sun as it always has (Exposure).
   */
  Adaptation = 1;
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
   * Exposure for ToneMapGLSL (the sky, the air's light), and how much the
   * light on surfaces is scaled to match (1: as for open ground in daylight
   * with the horizon ahead): set each frame by AutoExposure, from what the
   * camera sees.
   */
  Exposure = 1.6;
  LightScale = 1;
  private viewScale = 1;
  /** SunColor, Ambient, LightColor and MoonColor times LightScale (and, but for the sun, as dim light looks: Scotopic): what lights surfaces. */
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
    this.SkyAmount = Luminance(sky) / ClearSky;
    for (let i = 0; i < 3; i++)
      this.Ambient[i] = sky[i] + StarColor[i] * StarLight;

    // Eyes adapting to it all.
    const total = Luminance(this.Ambient) + 0.78 * (sunLuminance + moonLuminance);
    const depth = Math.max(0, Math.log10(AdaptedAbove / Math.max(total, 1e-12)));
    const dimmer = LooksDimmer * depth + (LooksDimmerPastMoon - LooksDimmer) * Knee * Math.log10(1 + 10 ** ((depth - FullMoonDepth) / Knee));
    // (In fiercer sunlight than the planet's, they close down: it looks only a little brighter.)
    const closed = Math.min(1, (AdaptedBelow / Math.max(total, 1e-12)) ** 0.85);
    this.Adaptation = 10 ** (depth - dimmer) * closed;
    this.Scotopic = 0.85 * smoothstep(-3.5, -5.6, Math.log10(Math.max(total, 1e-12)));
    this.SetExposure(this.Exposure, this.LightScale, this.viewScale);
  }

  /**
   * How bright lights (the ships', their engines' light on what's round
   * them) are shown: the exposure without the eyes' adapting to the dark
   * (that's for reflected light; lights don't dim at night), opening up a
   * little at night as the glows were made for.
   */
  get LightsExposure() {
    return this.viewScale * (1 + 1.5 * (1 - this.Daylight));
  }

  /**
   * How far sunlit ground on a body, lit `sunlight` (against the planet's),
   * is opened up: as the rest (LightScale), but at most SunlitScale
   * however dark it is round about (MoonRenderer's u_sunScale).
   */
  SunlitScale(sunlight: number) {
    return Math.min(this.LightScale, SunlitScale / sunlight);
  }

  /**
   * Sets the exposure and the light on surfaces (see Exposure): AutoExposure's.
   * @param view The part of lightScale that's the view's (AutoExposure's factor), without the eyes' adapting to the dark.
   */
  SetExposure(exposure: number, lightScale: number, view: number) {
    this.Exposure = exposure;
    this.LightScale = lightScale;
    this.viewScale = view;
    vec3.scale(this.LitSun, this.SunColor, lightScale);
    Scotopic(vec3.scale(this.LitAmbient, this.Ambient, lightScale), this.Scotopic);
    Scotopic(vec3.scale(this.LitLight, this.LightColor, lightScale), this.Scotopic);
    Scotopic(vec3.scale(this.LitMoon, this.MoonColor, lightScale), this.Scotopic);
  }
}

/** The most sunlit ground is opened up by when you're on a body in the dark (DayNight.LightScale is about 1.2 by day). */
const SunlitScale = 3;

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
