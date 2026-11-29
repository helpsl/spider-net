import { quat, vec3, type ReadonlyVec3 } from "gl-matrix";
import { SeaLevel, TerrainHeight } from "./TerrainNoise";

/**
 * The planet: an Earth-sized sphere whose surface is the terrain.
 *
 * World coordinates are metres, as doubles (Float64Array or plain numbers:
 * float32 would only hold positions to about half a metre out here). The
 * planet's centre is straight down from the origin, so the origin is on the
 * surface and near it "up" is +y, as it was on the old flat world.
 * Directions on the planet are radial: up at a point is away from the centre.
 */
export const Radius = 6_371_000;
export const Centre: ReadonlyVec3 = [0, -Radius, 0];

/** A vec3 of doubles, for positions. */
export function Position(x = 0, y = 0, z = 0): vec3 {
  const v = new Float64Array(3) as unknown as vec3;
  v[0] = x; v[1] = y; v[2] = z;
  return v;
}

/**
 * Unit vector up (away from the centre) at `p`, as doubles: from one frame
 * to the next it turns by less than a float can tell (see TurnBetween).
 */
export function UpAt(p: ReadonlyVec3, out: vec3 = Position()) {
  out[0] = p[0] - Centre[0];
  out[1] = p[1] - Centre[1];
  out[2] = p[2] - Centre[2];
  return vec3.normalize(out, out);
}

/** Distance of `p` from the planet's centre. */
export function DistanceFromCentre(p: ReadonlyVec3) {
  return Math.hypot(p[0] - Centre[0], p[1] - Centre[1], p[2] - Centre[2]);
}

/** Land height (may be below the sea) at the surface point straight below or above `p`. */
export function LandHeightBelow(p: ReadonlyVec3) {
  const d = DistanceFromCentre(p);
  const s = Radius / d;
  return TerrainHeight((p[0] - Centre[0]) * s, (p[1] - Centre[1]) * s, (p[2] - Centre[2]) * s);
}

/** Height of the surface (land, or the sea above sunken land) below `p`, above sea level. */
export function GroundHeightBelow(p: ReadonlyVec3) {
  return Math.max(LandHeightBelow(p), SeaLevel);
}

/** Height of `p` above sea level. */
export function HeightAboveSea(p: ReadonlyVec3) {
  return DistanceFromCentre(p) - Radius;
}

/** Height of `p` above the ground (or sea) below it. */
export function HeightAboveGround(p: ReadonlyVec3) {
  return HeightAboveSea(p) - GroundHeightBelow(p);
}

/** Moves `p` along its up direction to `height` metres above the ground below it. */
export function SetHeightAboveGround(p: vec3, height: number) {
  const up = UpAt(p);
  const r = Radius + GroundHeightBelow(p) + height;
  p[0] = Centre[0] + up[0] * r;
  p[1] = Centre[1] + up[1] * r;
  p[2] = Centre[2] + up[2] * r;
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
  const up = UpAt(p);
  const radius = DistanceFromCentre(p);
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
  const up = UpAt(p);
  // "North" is towards the planet's -z pole, as -z is ahead at the start.
  const pole: ReadonlyVec3 = [0, 0, -1];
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
