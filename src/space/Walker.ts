import { vec3, type ReadonlyVec2, type ReadonlyVec3 } from "gl-matrix";
import {
  Body, BodyAt, GravityAt, HeightAboveGround, IsUnderWater, LandHeightBelow, LocalFrame, MoveOverPlanet, Position, SetHeightAboveGround, UpAt,
} from "./Planet";
import { SeaLevel } from "./TerrainNoise";

/** Eye height above the feet, metres: an adult of average height, about 1.7 m tall. */
const EyeHeight = 1.6;
const WalkSpeed = 4;
const RunSpeed = 9;
const JumpSpeed = 4.5;
/** Deepest water you can wade into, metres. */
const MaxWadeDepth = 0.6;
/** Closest you can get to the parked ship's centre, across the ground: it's solid. */
const ShipRadius = 3.6;
/** Within this distance of the ship (across the ground) you can board it. */
export const BoardingReach = 7;
/** Look up or down at most this far, radians. */
const MaxLookPitch = 1.45;

export interface WalkInput {
  /** X strafes (right positive), Y walks forward (forward positive); -1..1. */
  Move: ReadonlyVec2;
  /** How far to turn this update, radians: X turns right, Y looks up. */
  Look: ReadonlyVec2;
  Run: boolean;
  Jump: boolean;
}

/**
 * The pilot out of the ship, on foot, seen in first person: walks over the
 * planet's surface (following the ground, wading into shallow water but
 * no further), runs, jumps, and can't walk through the parked ship.
 * Positions are doubles (see Planet).
 */
export default class Walker {
  /** The feet: on the ground, or above it mid-jump. */
  readonly Position = Position();
  /** Compass heading (0 north, positive towards west, as Planet.LevelAttitude). */
  Heading = 0;
  /** Looking above (+) or below (-) the horizon, radians. */
  LookPitch = 0;
  readonly Eye = Position();
  readonly Target = Position();
  readonly Up = vec3.fromValues(0, 1, 0);
  /** Height of the feet above the ground, and how fast it's changing (jumping). */
  private height = 0;
  private verticalSpeed = 0;
  /** Distance walked, for a gentle head bob. */
  private stride = 0;

  /** Stands at the ground below `position`, facing `heading`. */
  Place(position: ReadonlyVec3, heading: number) {
    vec3.copy(this.Position, position);
    SetHeightAboveGround(this.Position, 0);
    this.Heading = heading;
    this.LookPitch = 0;
    this.height = 0;
    this.verticalSpeed = 0;
    this.updateCamera();
  }

  /** The way the walker faces, along the ground. */
  get Forward(): vec3 {
    const { north, east } = LocalFrame(this.Position);
    const forward = vec3.scale(Position(), north, Math.cos(this.Heading));
    return vec3.scaleAndAdd(forward, forward, east, -Math.sin(this.Heading));
  }

  /** Distance from `p` across the ground (ignoring height), for nearby things. */
  DistanceAcross(p: ReadonlyVec3) {
    const up = UpAt(this.Position);
    const d = vec3.sub(Position(), p, this.Position);
    vec3.scaleAndAdd(d, d, up, -vec3.dot(d, up));
    return vec3.length(d);
  }

  /** Walks for `dt` seconds; `shipPosition` is the parked ship's centre, which is in the way. */
  Update(input: WalkInput, dt: number, shipPosition: ReadonlyVec3) {
    this.Heading -= input.Look[0];
    this.LookPitch = Math.max(-MaxLookPitch, Math.min(MaxLookPitch, this.LookPitch + input.Look[1]));

    const { up } = LocalFrame(this.Position);
    const forward = this.Forward;
    const right = vec3.cross(Position(), forward, up);
    const move = vec3.scale(Position(), forward, input.Move[1]);
    vec3.scaleAndAdd(move, move, right, input.Move[0]);
    const amount = Math.min(1, vec3.length(move));
    if (amount > 0.01) {
      vec3.normalize(move, move);
      const distance = amount * (input.Run ? RunSpeed : WalkSpeed) * dt;
      const before = vec3.copy(Position(), this.Position);  // doubles: vec3.clone would round to floats
      MoveOverPlanet(this.Position, move, distance);
      // Not into deep water: stay at the edge.
      if (IsUnderWater(this.Position, MaxWadeDepth))
        vec3.copy(this.Position, before);
      else if (this.height <= 0)
        this.stride += distance;
    }

    // The ship is solid: step back out round it.
    const fromShip = vec3.sub(Position(), this.Position, shipPosition);
    vec3.scaleAndAdd(fromShip, fromShip, up, -vec3.dot(fromShip, up));
    const across = vec3.length(fromShip);
    if (across < ShipRadius && across > 1e-6)
      MoveOverPlanet(this.Position, vec3.scale(fromShip, fromShip, 1 / across), ShipRadius - across);

    // Jumping and falling; otherwise on the ground (the sea floor when wading).
    if (this.height <= 0 && input.Jump)
      this.verticalSpeed = JumpSpeed;
    // (On the moon, a sixth of the planet's pull: the same jump goes six times as high.)
    this.verticalSpeed -= GravityAt(this.Position) * dt;
    this.height = Math.max(0, this.height + this.verticalSpeed * dt);
    if (this.height === 0)
      this.verticalSpeed = 0;
    const floor = BodyAt(this.Position) === Body.Earth ? Math.min(0, LandHeightBelow(this.Position) - SeaLevel) : 0;
    SetHeightAboveGround(this.Position, floor + this.height);
    this.updateCamera();
  }

  /** Height of the eye above the ground (or the sea). */
  get Altitude() {
    return HeightAboveGround(this.Eye);
  }

  private updateCamera() {
    UpAt(this.Position, this.Up as vec3);
    const bob = Math.sin(this.stride * 2.2) * 0.035;
    vec3.scaleAndAdd(this.Eye, this.Position, this.Up, EyeHeight + bob);
    const forward = this.Forward;
    const look = vec3.scale(Position(), forward, Math.cos(this.LookPitch));
    vec3.scaleAndAdd(look, look, this.Up, Math.sin(this.LookPitch));
    vec3.scaleAndAdd(this.Target, this.Eye, look, 10);
  }
}
