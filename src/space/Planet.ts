import { quat, vec3, type ReadonlyVec3 } from "gl-matrix";
import { SeaLevel, TerrainHeight } from "./TerrainNoise";
import { SurfaceHeight } from "./MoonSurface";
import { Bodies, EarthIndex, Ground, MoonIndex, PlaceBodies, PoleEquatorial, Reach } from "./Bodies";
import { OpticsOf } from "./Atmosphere";

/**
 * The planet: an Earth-sized sphere whose surface is the terrain; its
 * moon; and the other planets and their moons (Bodies.ts), all of which
 * can be flown to, and landed on but for the giants.
 *
 * World coordinates are metres, as doubles (Float64Array or plain numbers:
 * float32 would only hold positions to about half a metre out here). The
 * planet's centre is straight down from the origin, so the origin is on the
 * surface and near it "up" is +y, as it was on the old flat world.
 * Directions on the planet are radial: up at a point is away from the centre.
 *
 * The planet stays put in world coordinates; the sky turns round it (see
 * DayNight), and the moon and the planets with it, a long way out
 * (BodyCentres, set each frame by SetMoonFrame and SetBodyFrames). Most of
 * the helpers here go by whichever body a point is near (BodyAt): up is
 * away from the moon's centre near the moon,
 * and so on, so the ship and the walker work the same on either. The
 * planet's own renderers use the Earth* versions, which never do.
 */
export const Radius = 6_371_000;
export const Centre: ReadonlyVec3 = [0, -Radius, 0];
/** Gravity at the planet's surface, metres per second². */
export const EarthGravity = 9.8;

/** A vec3 of doubles, for positions. */
export function Position(x = 0, y = 0, z = 0): vec3 {
  const v = new Float64Array(3) as unknown as vec3;
  v[0] = x; v[1] = y; v[2] = z;
  return v;
}

/** A body: its index in Bodies (Bodies.ts): the planet 0, its moon 1. */
export type Body = number;
export const Body = { Earth: EarthIndex, Moon: MoonIndex } as const;

/**
 * Each body's centre, world coordinates (doubles), as Bodies: the planet's
 * is Centre; the others are set each frame (SetMoonFrame, SetBodyFrames),
 * far off and apart until then.
 */
export const BodyCentres: vec3[] = Bodies.map((_, i) => i === EarthIndex ? Position(Centre[0], Centre[1], Centre[2]) : Position(0, 0, 1e15 + i * 1e14));
/**
 * Each body's turn, world from its own frame (doubles): a moon's +x faces
 * its planet and +y is its north (its planet's pole), as the surfaces'
 * points (MoonSurface); a planet's +y is its north pole. The planet's own
 * is unused (it has its own frame: up is +y at the origin).
 */
export const BodyRotations: quat[] = Bodies.map(() => Attitude());
/** The sun's centre, world coordinates (doubles): SetBodyFrames. */
export const SunCentre = Position(0, 0, 1e18);
/** The moon's centre and turn (BodyCentres, BodyRotations). */
export const MoonCentre = BodyCentres[MoonIndex];
export const MoonRotation = BodyRotations[MoonIndex];
/** Within this distance of the moon's centre, the moon is the body that counts (Bodies.Reach: about 60,000 km, where its pull outdoes the planet's). */
export const MoonReach = Reach[MoonIndex];
/** Within this far of a body's centre, things go round with it (they're held still on it), easing off out to its Reach. */
const Hold = Reach.map((r) => r / 3);

/** Which body `p` is near: the innermost whose Reach it's within (a moon before its planet), otherwise the planet. */
export function BodyAt(p: ReadonlyVec3) {
  return bodyAmong(p, BodyCentres);
}

function bodyAmong(p: ReadonlyVec3, centres: readonly ReadonlyVec3[]) {
  let best = EarthIndex, bestReach = Infinity;
  for (let i = 1; i < centres.length; i++) {
    const r = Reach[i];
    if (r >= bestReach)
      continue;
    const c = centres[i];
    const dx = p[0] - c[0], dy = p[1] - c[1], dz = p[2] - c[2];
    if (dx * dx + dy * dy + dz * dz < r * r) {
      best = i;
      bestReach = r;
    }
  }
  return best;
}

/** A body's centre (world) and radius. */
export function BodyCentre(body: Body): ReadonlyVec3 {
  return body === EarthIndex ? Centre : BodyCentres[body];
}
export function BodyRadius(body: Body) {
  return Bodies[body].radius;
}
/** Whether a body has ground to land and walk on: not a giant, which has only cloud tops. */
export function HasGround(body: Body) {
  return Bodies[body].ground !== Ground.Giant;
}

/** The sunlight on a body, against the planet's (as the square of the distance from the sun). */
export function SunlightOn(body: Body) {
  if (body === EarthIndex)
    return 1;
  const c = BodyCentre(body);
  const earthSun = Math.hypot(SunCentre[0] - Centre[0], SunCentre[1] - Centre[1], SunCentre[2] - Centre[2]);
  return (earthSun / Math.hypot(SunCentre[0] - c[0], SunCentre[1] - c[1], SunCentre[2] - c[2])) ** 2;
}

/**
 * Whose air the sky's drawn with, for a camera at `eye` (only one's): the
 * body it's by, if that has any; else its planet's (Mars's, over Phobos),
 * if that has; else the planet's (its glow round the edge from the moon,
 * and from out in space).
 */
export function SkyAirAt(eye: ReadonlyVec3): Body {
  const body = BodyAt(eye);
  if (OpticsOf(body))
    return body;
  const parent = Bodies[body].parent;
  return parent >= 0 && OpticsOf(parent) ? parent : EarthIndex;
}

/**
 * How far below a giant's cloud tops a ship can go, metres, before the
 * weight of the air above crushes it: the giants' "ground", for what
 * flies (nothing stands on it). Above it the ship flies on in the haze.
 */
export const CrushDepth = 20_000;

/**
 * Places the moon (MoonCentre, MoonRotation) from its direction from the
 * planet's centre (`toMoon`, unit, doubles: DayNight.MoonFromCentre), its
 * distance and the planet's axis (`axis`): it keeps the same face to the
 * planet, as the real one does.
 */
export function SetMoonFrame(toMoon: ReadonlyVec3, distance: number, axis: ReadonlyVec3) {
  for (let i = 0; i < 3; i++)
    MoonCentre[i] = Centre[i] + toMoon[i] * distance;
  lockedFrame(MoonRotation, Position(-toMoon[0], -toMoon[1], -toMoon[2]), axis);
}

/** A tidally locked moon's turn: +x towards its planet (`x`, unit), +y its planet's pole (`pole`) made square to it, +z across. */
function lockedFrame(out: quat, x: ReadonlyVec3, pole: ReadonlyVec3) {
  const along = vec3.dot(pole, x);
  const y = Position(pole[0] - x[0] * along, pole[1] - x[1] * along, pole[2] - x[2] * along);
  vec3.normalize(y, y);
  const z = vec3.cross(Position(), x, y);
  fromAxes(out, x, y, z);
}

/** The turn taking the x, y and z axes to `x`, `y` and `z`. */
function fromAxes(out: quat, x: ReadonlyVec3, y: ReadonlyVec3, z: ReadonlyVec3) {
  const m = new Float64Array([x[0], x[1], x[2], y[0], y[1], y[2], z[0], z[1], z[2]]);
  quat.fromMat3(out, m as unknown as Parameters<typeof quat.fromMat3>[1]);
  quat.normalize(out, out);
}

const equatorial = Bodies.map(() => new Float64Array(3));
const sunEquatorial = new Float64Array(3);
const poles: vec3[] = Bodies.map(() => Position());

/**
 * Places the sun, the other planets and their moons (BodyCentres,
 * BodyRotations, SunCentre) for `days` after J2000 (Bodies.ts), through the
 * turning sky: `toWorld` takes the equatorial frame's axes to the world's
 * (DayNight.EquatorialToWorld: its columns, the images of x, y and z). The
 * planets don't turn against the stars (nor do they in the solar system
 * explorer); the moons keep a face to their planet.
 */
export function SetBodyFrames(toWorld: ArrayLike<number>, days: number) {
  PlaceBodies(days, equatorial, sunEquatorial);
  const map = (v: ArrayLike<number>, out: vec3, from: ReadonlyVec3 | null) => {
    for (let k = 0; k < 3; k++)
      out[k] = (from ? from[k] : 0) + toWorld[k] * v[0] + toWorld[3 + k] * v[1] + toWorld[6 + k] * v[2];
    return out;
  };
  map(sunEquatorial, SunCentre, Centre);
  for (let i = 0; i < Bodies.length; i++) {
    if (i === EarthIndex || i === MoonIndex)
      continue;
    map(equatorial[i], BodyCentres[i], Centre);
    if (Bodies[i].parent >= 0)
      continue;
    // A planet: +y its pole; +x square to it and the equator's pole, fixed against the stars.
    const pole = PoleEquatorial(i) as unknown as vec3;
    const x = vec3.cross(Position(), pole, [0, 0, 1]);
    if (vec3.length(x) < 1e-6)
      vec3.set(x, 1, 0, 0);
    vec3.normalize(x, x);
    const z = vec3.cross(Position(), x, pole);
    map(pole, poles[i], null);
    fromAxes(BodyRotations[i], map(x, Position(), null), poles[i], map(z, Position(), null));
  }
  for (let i = 0; i < Bodies.length; i++) {
    const parent = Bodies[i].parent;
    if (i === MoonIndex || parent <= 0)
      continue;
    const c = BodyCentres[i], pc = BodyCentres[parent];
    const toPlanet = vec3.normalize(Position(), Position(pc[0] - c[0], pc[1] - c[1], pc[2] - c[2]));
    lockedFrame(BodyRotations[i], toPlanet, poles[parent]);
  }
}

/** `p` (world) in a body's own frame, relative to its centre (doubles). */
export function ToBodyFrame(body: Body, p: ReadonlyVec3, out: vec3 = Position()) {
  vec3.sub(out, p, BodyCentres[body]);
  const inverse = Attitude();
  quat.conjugate(inverse, BodyRotations[body]);
  return vec3.transformQuat(out, out, inverse);
}

/** `p` (world) in the moon's own frame, relative to its centre (doubles). */
export function ToMoonFrame(p: ReadonlyVec3, out: vec3 = Position()) {
  return ToBodyFrame(MoonIndex, p, out);
}

/**
 * Unit vector up (away from the centre of the body it's near) at `p`, as
 * doubles: from one frame to the next it turns by less than a float can
 * tell (see TurnBetween).
 */
export function UpAt(p: ReadonlyVec3, out: vec3 = Position()) {
  return UpFrom(BodyAt(p), p, out);
}

/** Up at `p` from a given body's centre. */
export function UpFrom(body: Body, p: ReadonlyVec3, out: vec3 = Position()) {
  const centre = BodyCentre(body);
  out[0] = p[0] - centre[0];
  out[1] = p[1] - centre[1];
  out[2] = p[2] - centre[2];
  return vec3.normalize(out, out);
}

/** Up at `p` from the planet, wherever `p` is. */
export function EarthUpAt(p: ReadonlyVec3, out: vec3 = Position()) {
  return UpFrom(Body.Earth, p, out);
}

/** Distance of `p` from the planet's centre. */
export function DistanceFromCentre(p: ReadonlyVec3) {
  return Math.hypot(p[0] - Centre[0], p[1] - Centre[1], p[2] - Centre[2]);
}

/** Distance of `p` from a body's centre. */
export function DistanceFrom(body: Body, p: ReadonlyVec3) {
  const centre = BodyCentre(body);
  return Math.hypot(p[0] - centre[0], p[1] - centre[1], p[2] - centre[2]);
}

/** The planet's land height (may be below the sea) at the surface point straight below or above `p`. */
export function EarthLandHeightBelow(p: ReadonlyVec3) {
  const d = DistanceFromCentre(p);
  const s = Radius / d;
  return TerrainHeight((p[0] - Centre[0]) * s, (p[1] - Centre[1]) * s, (p[2] - Centre[2]) * s);
}

/** A body's (not the planet's) surface height, above its radius, straight below or above `p`. */
export function SurfaceHeightBelow(body: Body, p: ReadonlyVec3) {
  const local = ToBodyFrame(body, p);
  const d = Math.hypot(local[0], local[1], local[2]);
  return SurfaceHeight(body, local[0] / d, local[1] / d, local[2] / d);
}

/** Land height (may be below the sea) at the surface point straight below or above `p`, on whichever body it's near. */
export function LandHeightBelow(p: ReadonlyVec3) {
  const body = BodyAt(p);
  return body === EarthIndex ? EarthLandHeightBelow(p) : HasGround(body) ? SurfaceHeightBelow(body, p) : -CrushDepth;
}

/** Whether the ground below `p` is under water (the sea's at least `depth` deep): only on the planet. */
export function IsUnderWater(p: ReadonlyVec3, depth = 0) {
  return BodyAt(p) === Body.Earth && EarthLandHeightBelow(p) < SeaLevel - depth;
}

/** Height of the surface (land, or the sea above sunken land) below `p`, above the body's radius (sea level on the planet; a giant's cloud tops, its "ground" CrushDepth below them). */
export function GroundHeightBelow(p: ReadonlyVec3) {
  const body = BodyAt(p);
  return body === EarthIndex ? Math.max(EarthLandHeightBelow(p), SeaLevel) : HasGround(body) ? SurfaceHeightBelow(body, p) : -CrushDepth;
}

/** Height of `p` above sea level (above the radius, on the moon). */
export function HeightAboveSea(p: ReadonlyVec3) {
  const body = BodyAt(p);
  return DistanceFrom(body, p) - BodyRadius(body);
}

/** Height of `p` above the planet's sea level, wherever it is: for the planet's air. */
export function EarthHeightAboveSea(p: ReadonlyVec3) {
  return DistanceFromCentre(p) - Radius;
}

/** Height of `p` above the planet's ground (or sea) below it, wherever it is. */
export function EarthHeightAboveGround(p: ReadonlyVec3) {
  return EarthHeightAboveSea(p) - Math.max(EarthLandHeightBelow(p), SeaLevel);
}

/** Gravity at `p`, metres per second²: the body it's near's, falling off with the square of the distance. */
export function GravityAt(p: ReadonlyVec3) {
  const body = BodyAt(p);
  const surface = body === EarthIndex ? EarthGravity : Bodies[body].gravity;
  return surface * (BodyRadius(body) / Math.max(BodyRadius(body), DistanceFrom(body, p))) ** 2;
}

/** Height of `p` above the ground (or sea) below it, on whichever body it's near. */
export function HeightAboveGround(p: ReadonlyVec3) {
  return HeightAboveSea(p) - GroundHeightBelow(p);
}

/** Moves `p` along its up direction to `height` metres above the ground below it. */
export function SetHeightAboveGround(p: vec3, height: number) {
  const body = BodyAt(p);
  const centre = BodyCentre(body);
  const up = UpFrom(body, p);
  const r = BodyRadius(body) + GroundHeightBelow(p) + height;
  p[0] = centre[0] + up[0] * r;
  p[1] = centre[1] + up[1] * r;
  p[2] = centre[2] + up[2] * r;
  return p;
}

/**
 * The point `height` metres above the ground at map position (x, z): a map
 * of the planet around the origin, as if it were flat there (distances along
 * the ground from the origin are kept). For laying out things near the
 * start, like a race course.
 */
export function PointOnMap(x: number, z: number, height: number, out: vec3 = Position()) {
  const distance = Math.hypot(x, z);
  const angle = distance / Radius;
  // Round from the origin's up (+y) towards (x, z) by the angle.
  const s = distance > 0 ? Math.sin(angle) / distance : 1 / Radius;
  out[0] = Centre[0] + x * s * Radius;
  out[1] = Centre[1] + Math.cos(angle) * Radius;
  out[2] = Centre[2] + z * s * Radius;
  return SetHeightAboveGround(out, height);
}

/** A quaternion of doubles (identity). */
export function Attitude(): quat {
  const q = new Float64Array(4) as unknown as quat;
  q[3] = 1;
  return q;
}

/**
 * The rotation taking unit vector `from` to `to`, accurate for the tiny
 * turns of "up" between frames (gl-matrix's rotationTo works in floats,
 * where they vanish).
 */
export function TurnBetween(from: ReadonlyVec3, to: ReadonlyVec3, out: quat = Attitude()) {
  // (from × to, 1 + from · to), normalised: half the angle, without trigonometry.
  out[0] = from[1] * to[2] - from[2] * to[1];
  out[1] = from[2] * to[0] - from[0] * to[2];
  out[2] = from[0] * to[1] - from[1] * to[0];
  out[3] = 1 + from[0] * to[0] + from[1] * to[1] + from[2] * to[2];
  const length = Math.hypot(out[0], out[1], out[2], out[3]);
  for (let i = 0; i < 4; i++)
    out[i] /= length;
  return out;
}

/**
 * Moves `p` by `distance` along `direction`, following the planet's curve:
 * the part along the ground goes round the planet at the same height (a
 * straight step would rise a little off the curve each frame, adding up to
 * hundreds of metres a lap), the rest goes up or down.
 */
export function MoveOverPlanet(p: vec3, direction: ReadonlyVec3, distance: number) {
  const body = BodyAt(p);
  const Centre = BodyCentre(body);
  const up = UpFrom(body, p);
  const radius = DistanceFrom(body, p);
  const vertical = (direction[0] * up[0] + direction[1] * up[1] + direction[2] * up[2]) * distance;
  const along = Position(direction[0] * distance - up[0] * vertical, direction[1] * distance - up[1] * vertical, direction[2] * distance - up[2] * vertical);
  const alongLength = Math.hypot(along[0], along[1], along[2]);
  const angle = alongLength / radius;
  const c = Math.cos(angle), s = alongLength > 0 ? Math.sin(angle) / alongLength : 0;
  const newRadius = radius + vertical;
  for (let i = 0; i < 3; i++)
    p[i] = Centre[i] + (up[i] * c + along[i] * s) * newRadius;
  return p;
}

/** Unit vectors at `p`: up, and north and east along the surface (north towards -z at the origin). */
export function LocalFrame(p: ReadonlyVec3) {
  return LocalFrameOn(BodyAt(p), p);
}

/** LocalFrame on the planet, wherever `p` is. */
export function EarthLocalFrame(p: ReadonlyVec3) {
  return LocalFrameOn(Body.Earth, p);
}

/** LocalFrame on a given body. */
export function LocalFrameOn(body: Body, p: ReadonlyVec3) {
  const up = UpFrom(body, p);
  // "North" is towards the planet's -z pole, as -z is ahead at the start;
  // on other bodies, towards their own north (+y in their frames).
  const pole: ReadonlyVec3 = body !== EarthIndex ? vec3.transformQuat(Position(), [0, 1, 0], BodyRotations[body]) : [0, 0, -1];
  let north = vec3.scaleAndAdd(vec3.create(), pole, up, -vec3.dot(pole, up));
  if (vec3.length(north) < 1e-6)
    north = vec3.fromValues(1, 0, 0);
  vec3.normalize(north, north);
  const east = vec3.cross(vec3.create(), north, up);
  return { up, north, east };
}

/** An attitude flying level at `p` on a compass heading (radians: 0 north, positive towards west, like the old yaw). */
export function LevelAttitude(p: ReadonlyVec3, heading: number, out: quat = quat.create()) {
  const { up, north, east } = LocalFrame(p);
  // Forward = north turned by the heading; the ship's local -z is forward, +y up.
  const forward = vec3.create();
  vec3.scale(forward, north, Math.cos(heading));
  vec3.scaleAndAdd(forward, forward, east, -Math.sin(heading));
  return AttitudeFrom(forward, up, out);
}

/** The attitude whose forward (-z) is `forward` and up (+y) is as near `up` as can be. */
export function AttitudeFrom(forward: ReadonlyVec3, up: ReadonlyVec3, out: quat = quat.create()) {
  const back = vec3.negate(vec3.create(), forward);
  vec3.normalize(back, back);
  const right = vec3.cross(vec3.create(), up, back);
  vec3.normalize(right, right);
  const trueUp = vec3.cross(vec3.create(), back, right);
  // Rows of the rotation's columns: right (x), up (y), back (z).
  const m = [right[0], right[1], right[2], trueUp[0], trueUp[1], trueUp[2], back[0], back[1], back[2]];
  return quat.normalize(out, quat.fromMat3(out, m as unknown as Parameters<typeof quat.fromMat3>[1]));
}

/** Compass heading of `forward` at `p` (0 north, positive towards west), as LevelAttitude takes. */
export function HeadingAt(p: ReadonlyVec3, forward: ReadonlyVec3) {
  const { north, east } = LocalFrame(p);
  return Math.atan2(-vec3.dot(forward, east), vec3.dot(forward, north));
}

/** Where the bodies were (BodyCentres, BodyRotations) at some moment, and how far the sky had turned (DayNight.SkyAngle): for CarryWithSky. */
export interface SkyFrame {
  readonly Centres: vec3[];
  readonly Rotations: quat[];
  SkyAngle: number;
}

export function SkyFrame(): SkyFrame {
  return { Centres: Bodies.map(() => Position()), Rotations: Bodies.map(() => Attitude()), SkyAngle: 0 };
}

/** Records the bodies' places now, and the sky's angle, into `out`. */
export function SaveSkyFrame(out: SkyFrame, skyAngle: number) {
  for (let i = 0; i < Bodies.length; i++) {
    vec3.copy(out.Centres[i], BodyCentres[i]);
    quat.copy(out.Rotations[i], BodyRotations[i]);
  }
  out.SkyAngle = skyAngle;
}

/** Near the planet, out to this far from its centre, things stay put as it turns: the sky turns past them. */
const SkyHoldFrom = 2 * Radius;
/** Beyond this, things are held still against the stars (the sky): the planet turns under them. */
const SkyHoldTo = 12 * Radius;

/**
 * Carries a ship (or anything: `attitude` may be null) along with the sky
 * between two frames (`before`, then the bodies where they are now, after
 * the sky has turned to `skyAngle`). The planet stays put while the sky
 * turns round it, once in DaySeconds (see DayNight): fine near the planet,
 * but out towards the moon, 384,000 km away, the moon sweeps past at over
 * 3,000 km a second, too fast for any ship (the planets, further out,
 * faster still). So far out, ships are carried round with the sky (held
 * still against the stars, as they really would be: the planet turns
 * under them), and near a body they go round with it (a moon, then its
 * planet as the moon's hold eases off), so it stays still under them and
 * they can land on it. Near the planet nothing changes.
 */
export function CarryWithSky(position: vec3, attitude: quat | null, before: SkyFrame, skyAngle: number) {
  const { carriers, withSky } = carriedBy(position, before.Centres);
  if (carriers.length === 0 && withSky <= 0)
    return;
  const moved = Position();
  const turn = Attitude();
  for (const [body, weight] of carriers) {
    // Into the body's frame as it was, and back out as it is now.
    const inverse = quat.conjugate(Attitude(), before.Rotations[body]);
    const local = vec3.transformQuat(Position(), vec3.sub(Position(), position, before.Centres[body]), inverse);
    const after = vec3.add(Position(), vec3.transformQuat(local, local, BodyRotations[body]), BodyCentres[body]);
    vec3.scaleAndAdd(moved, moved, vec3.sub(after, after, position), weight);
    const bodyTurn = quat.multiply(Attitude(), BodyRotations[body], inverse);
    quat.multiply(turn, quat.slerp(Attitude(), Attitude(), bodyTurn, weight), turn);
  }
  if (withSky > 0) {
    // The sky turns about the planet's axis, the other way round (DayNight): about -axis.
    const skyTurn = quat.setAxisAngle(Attitude(), SkyAxis, skyAngle - before.SkyAngle);
    const fromCentre = vec3.sub(Position(), position, Centre);
    const after = vec3.transformQuat(Position(), fromCentre, skyTurn);
    vec3.scaleAndAdd(moved, moved, vec3.sub(after, after, fromCentre), withSky);
    quat.multiply(turn, quat.slerp(Attitude(), Attitude(), skyTurn, withSky), turn);
  }
  vec3.add(position, position, moved);
  if (attitude) {
    quat.multiply(attitude, turn, attitude);
    quat.normalize(attitude, attitude);
  }
}

/**
 * What carries `position` (the bodies centred at `centres`), and how much
 * (0..1 each, adding up to at most 1): the body it's near, fully within
 * its Hold, easing off out to its Reach; then that body's planet the same
 * way, for what's left; then the sky, for what's left of that, far enough
 * from the planet.
 */
function carriedBy(position: ReadonlyVec3, centres: readonly ReadonlyVec3[]) {
  const carriers: [number, number][] = [];
  let left = 1;
  for (let body = bodyAmong(position, centres); body > EarthIndex && left > 0; body = Bodies[body].parent) {
    const c = centres[body];
    const d = Math.hypot(position[0] - c[0], position[1] - c[1], position[2] - c[2]);
    const weight = left * (1 - smoothstep(Hold[body], Reach[body], d));
    if (weight > 0)
      carriers.push([body, weight]);
    left -= weight;
  }
  const withSky = left * smoothstep(SkyHoldFrom, SkyHoldTo, DistanceFromCentre(position));
  return { carriers, withSky };
}

/** How far the sky has turned now (DayNight.SkyAngle): SetMoonFrame's. */
let skyAngleNow = 0;
export function SetSkyAngle(angle: number) {
  skyAngleNow = angle;
}

/**
 * The frame a position is sent across the network in. Each machine's sky
 * and bodies are where its own clock puts them, and the clocks agree only
 * to within a message's time in transit; out where things are carried
 * round with the sky or a body (CarryWithSky), that's hundreds of
 * kilometres. So there positions go in the sky's frame or the body's,
 * which every machine agrees on, and each turns them back into its own
 * world. The world 0, the sky 1, a body 1 + its index (the moon 2).
 */
export type SharedFrame = number;
export const SharedFrame = { World: 0, Sky: 1, Moon: 1 + MoonIndex } as const;

/** Which frame to send `p` in: whichever mostly carries it. */
export function SharedFrameAt(p: ReadonlyVec3): SharedFrame {
  const { carriers, withSky } = carriedBy(p, BodyCentres);
  for (const [body, weight] of carriers)
    if (weight >= 0.5)
      return 1 + body;
  return withSky >= 0.5 ? SharedFrame.Sky : SharedFrame.World;
}

/** Turns a world position (and attitude, if given) into `frame`'s, in place; `back` turns it back. */
export function ToSharedFrame(frame: SharedFrame, p: vec3, attitude: quat | null, back = false) {
  if (frame === SharedFrame.World || frame > Bodies.length)
    return;
  const onBody = frame !== SharedFrame.Sky;
  const turn = onBody ? quat.copy(Attitude(), BodyRotations[frame - 1]) : quat.setAxisAngle(Attitude(), SkyAxis, skyAngleNow);
  const centre = onBody ? BodyCentres[frame - 1] : Centre;
  if (back) {
    vec3.add(p, vec3.transformQuat(p, p, turn), centre);
    if (attitude)
      quat.multiply(attitude, turn, attitude);
  } else {
    const inverse = quat.conjugate(Attitude(), turn);
    vec3.transformQuat(p, vec3.sub(p, p, centre), inverse);
    if (attitude)
      quat.multiply(attitude, inverse, attitude);
  }
}

/** What the sky turns about (as its angle grows): DayNight.PlanetAxis reversed (the planet at 30 degrees north at the start). */
const SkyAxis: ReadonlyVec3 = [0, -Math.sin(Math.PI / 6), Math.cos(Math.PI / 6)];

function smoothstep(edge0: number, edge1: number, x: number) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}
