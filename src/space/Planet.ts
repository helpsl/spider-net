import { quat, vec3, type ReadonlyVec3 } from "gl-matrix";
import { SeaLevel, TerrainHeight } from "./TerrainNoise";
import { LunarGravity, LunarRadius, MoonHeight } from "./MoonSurface";

/**
 * The planet: an Earth-sized sphere whose surface is the terrain; and its
 * moon, which can be flown to and landed on.
 *
 * World coordinates are metres, as doubles (Float64Array or plain numbers:
 * float32 would only hold positions to about half a metre out here). The
 * planet's centre is straight down from the origin, so the origin is on the
 * surface and near it "up" is +y, as it was on the old flat world.
 * Directions on the planet are radial: up at a point is away from the centre.
 *
 * The planet stays put in world coordinates; the sky turns round it (see
 * DayNight), and the moon with it, a long way out (MoonCentre, set each
 * frame by SetMoonFrame). Most of the helpers here go by whichever body a
 * point is near (BodyAt): up is away from the moon's centre near the moon,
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

/** The moon's centre, world coordinates (doubles): SetMoonFrame. Far off until it's set. */
export const MoonCentre = Position(0, 0, 1e15);
/**
 * The moon's turn, world from its own frame (doubles): its +x faces the
 * planet, +y is its north (towards the planet's axis), as MoonSurface's points.
 */
export const MoonRotation = Attitude();
/** Within this distance of the moon's centre, the moon is the body that counts (its gravity outpulls the planet's at about 60,000 km). */
export const MoonReach = 60_000_000;

/** A body: the planet or the moon. */
export const enum Body { Earth, Moon }

/** Which body `p` is near: the moon within MoonReach of it, otherwise the planet. */
export function BodyAt(p: ReadonlyVec3) {
  const dx = p[0] - MoonCentre[0], dy = p[1] - MoonCentre[1], dz = p[2] - MoonCentre[2];
  return dx * dx + dy * dy + dz * dz < MoonReach * MoonReach ? Body.Moon : Body.Earth;
}

/** A body's centre (world) and radius. */
export function BodyCentre(body: Body): ReadonlyVec3 {
  return body === Body.Moon ? MoonCentre : Centre;
}
export function BodyRadius(body: Body) {
  return body === Body.Moon ? LunarRadius : Radius;
}

/**
 * Places the moon (MoonCentre, MoonRotation) from its direction from the
 * planet's centre (`toMoon`, unit, doubles: DayNight.MoonFromCentre), its
 * distance and the planet's axis (`axis`): it keeps the same face to the
 * planet, as the real one does.
 */
export function SetMoonFrame(toMoon: ReadonlyVec3, distance: number, axis: ReadonlyVec3) {
  for (let i = 0; i < 3; i++)
    MoonCentre[i] = Centre[i] + toMoon[i] * distance;
  // +x towards the planet, +y the axis made square to it, +z across.
  const x = Position(-toMoon[0], -toMoon[1], -toMoon[2]);
  const along = vec3.dot(axis, x);
  const y = Position(axis[0] - x[0] * along, axis[1] - x[1] * along, axis[2] - x[2] * along);
  vec3.normalize(y, y);
  const z = vec3.cross(Position(), x, y);
  const m = new Float64Array([x[0], x[1], x[2], y[0], y[1], y[2], z[0], z[1], z[2]]);
  quat.fromMat3(MoonRotation, m as unknown as Parameters<typeof quat.fromMat3>[1]);
  quat.normalize(MoonRotation, MoonRotation);
}

/** `p` (world) in the moon's own frame, relative to its centre (doubles). */
export function ToMoonFrame(p: ReadonlyVec3, out: vec3 = Position()) {
  vec3.sub(out, p, MoonCentre);
  const inverse = Attitude();
  quat.conjugate(inverse, MoonRotation);
  return vec3.transformQuat(out, out, inverse);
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

/** The moon's surface height (above LunarRadius) straight below or above `p`. */
export function MoonHeightBelow(p: ReadonlyVec3) {
  const local = ToMoonFrame(p);
  const d = Math.hypot(local[0], local[1], local[2]);
  return MoonHeight(local[0] / d, local[1] / d, local[2] / d);
}

/** Land height (may be below the sea) at the surface point straight below or above `p`, on whichever body it's near. */
export function LandHeightBelow(p: ReadonlyVec3) {
  return BodyAt(p) === Body.Moon ? MoonHeightBelow(p) : EarthLandHeightBelow(p);
}

/** Whether the ground below `p` is under water (the sea's at least `depth` deep): never on the moon. */
export function IsUnderWater(p: ReadonlyVec3, depth = 0) {
  return BodyAt(p) === Body.Earth && EarthLandHeightBelow(p) < SeaLevel - depth;
}

/** Height of the surface (land, or the sea above sunken land) below `p`, above the body's radius (sea level on the planet). */
export function GroundHeightBelow(p: ReadonlyVec3) {
  return BodyAt(p) === Body.Moon ? MoonHeightBelow(p) : Math.max(EarthLandHeightBelow(p), SeaLevel);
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
  const surface = body === Body.Moon ? LunarGravity : EarthGravity;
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

/**
 * How steep the land is below `p`: 1 minus the up part of its normal (0
 * flat, 1 a cliff), from heights 3 m either side.
 */
export function SlopeAt(p: ReadonlyVec3) {
  const d = 3;
  const { north, east } = LocalFrame(p);
  const height = (de: number, dn: number) => LandHeightBelow(vec3.scaleAndAdd(Position(), vec3.scaleAndAdd(Position(), p, east, de), north, dn));
  const he = height(d, 0) - height(-d, 0), hn = height(0, d) - height(0, -d);
  // The normal in the local frame is (-he, 2d, -hn); one minus its up part, normalised:
  return 1 - 2 * d / Math.hypot(he, 2 * d, hn);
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
  // on the moon, towards its own north (+y in its frame).
  const pole: ReadonlyVec3 = body === Body.Moon ? vec3.transformQuat(Position(), [0, 1, 0], MoonRotation) : [0, 0, -1];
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

/** Where the moon was (MoonCentre, MoonRotation) at some moment, and how far the sky had turned (DayNight.SkyAngle): for CarryWithSky. */
export interface SkyFrame {
  readonly MoonCentre: vec3;
  readonly MoonRotation: quat;
  SkyAngle: number;
}

export function SkyFrame(): SkyFrame {
  return { MoonCentre: Position(), MoonRotation: Attitude(), SkyAngle: 0 };
}

/** Records the moon's place now, and the sky's angle, into `out`. */
export function SaveSkyFrame(out: SkyFrame, skyAngle: number) {
  vec3.copy(out.MoonCentre, MoonCentre);
  quat.copy(out.MoonRotation, MoonRotation);
  out.SkyAngle = skyAngle;
}

/** Near the planet, out to this far from its centre, things stay put as it turns: the sky turns past them. */
const SkyHoldFrom = 2 * Radius;
/** Beyond this, things are held still against the stars (the sky): the planet turns under them. */
const SkyHoldTo = 12 * Radius;
/** Within this distance of the moon's centre, things go round with the moon (they're held still on it), easing off out to MoonReach. */
const MoonHold = 20_000_000;

/**
 * Carries a ship (or anything: `attitude` may be null) along with the sky
 * between two frames (`before`, then the moon where it is now, after the
 * sky has turned to `skyAngle`). The planet stays put while the sky turns
 * round it, once in DaySeconds (see DayNight): fine near the planet, but
 * out towards the moon, 384,000 km away, the moon sweeps past at over
 * 3,000 km a second, too fast for any ship. So far out, ships are carried
 * round with the sky (held still against the stars, as they really would
 * be: the planet turns under them), and near the moon they go round with
 * the moon itself, so it stays still under them and they can land on it.
 * Near the planet nothing changes.
 */
export function CarryWithSky(position: vec3, attitude: quat | null, before: SkyFrame, skyAngle: number) {
  const { onMoon, withSky } = carriedBy(position, before.MoonCentre);
  if (onMoon <= 0 && withSky <= 0)
    return;
  const moved = Position();
  const turn = Attitude();
  if (onMoon > 0) {
    // Into the moon's frame as it was, and back out as it is now.
    const inverse = quat.conjugate(Attitude(), before.MoonRotation);
    const local = vec3.transformQuat(Position(), vec3.sub(Position(), position, before.MoonCentre), inverse);
    const after = vec3.add(Position(), vec3.transformQuat(local, local, MoonRotation), MoonCentre);
    vec3.scaleAndAdd(moved, moved, vec3.sub(after, after, position), onMoon);
    const moonTurn = quat.multiply(Attitude(), MoonRotation, inverse);
    quat.slerp(turn, turn, moonTurn, onMoon);
  }
  if (withSky > 0) {
    // The sky turns about the planet's axis, the other way round (DayNight): about -axis.
    const skyTurn = quat.setAxisAngle(Attitude(), SkyAxis, skyAngle - before.SkyAngle);
    const fromCentre = vec3.sub(Position(), position, Centre);
    const after = vec3.transformQuat(Position(), fromCentre, skyTurn);
    vec3.scaleAndAdd(moved, moved, vec3.sub(after, after, fromCentre), withSky);
    const partTurn = quat.slerp(Attitude(), Attitude(), skyTurn, withSky);
    quat.multiply(turn, partTurn, turn);
  }
  vec3.add(position, position, moved);
  if (attitude) {
    quat.multiply(attitude, turn, attitude);
    quat.normalize(attitude, attitude);
  }
}

/** How much `position` is carried with the moon (centred at `moonCentre`), and how much with the sky (0..1 each). */
function carriedBy(position: ReadonlyVec3, moonCentre: ReadonlyVec3) {
  const toMoon = Math.hypot(position[0] - moonCentre[0], position[1] - moonCentre[1], position[2] - moonCentre[2]);
  const onMoon = 1 - smoothstep(MoonHold, MoonReach, toMoon);
  const withSky = (1 - onMoon) * smoothstep(SkyHoldFrom, SkyHoldTo, DistanceFromCentre(position));
  return { onMoon, withSky };
}

/** How far the sky has turned now (DayNight.SkyAngle): SetMoonFrame's. */
let skyAngleNow = 0;
export function SetSkyAngle(angle: number) {
  skyAngleNow = angle;
}

/**
 * The frame a position is sent across the network in. Each machine's sky
 * and moon are where its own clock puts them, and the clocks agree only to
 * within a message's time in transit; out where things are carried round
 * with the sky or the moon (CarryWithSky), that's hundreds of kilometres.
 * So there positions go in the sky's frame or the moon's, which every
 * machine agrees on, and each turns them back into its own world.
 */
export const enum SharedFrame { World = 0, Sky = 1, Moon = 2 }

/** Which frame to send `p` in: whichever mostly carries it. */
export function SharedFrameAt(p: ReadonlyVec3): SharedFrame {
  const { onMoon, withSky } = carriedBy(p, MoonCentre);
  return onMoon >= 0.5 ? SharedFrame.Moon : withSky >= 0.5 ? SharedFrame.Sky : SharedFrame.World;
}

/** Turns a world position (and attitude, if given) into `frame`'s, in place; `back` turns it back. */
export function ToSharedFrame(frame: SharedFrame, p: vec3, attitude: quat | null, back = false) {
  if (frame === SharedFrame.World)
    return;
  const turn = frame === SharedFrame.Moon ? quat.copy(Attitude(), MoonRotation) : quat.setAxisAngle(Attitude(), SkyAxis, skyAngleNow);
  const centre = frame === SharedFrame.Moon ? MoonCentre : Centre;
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
