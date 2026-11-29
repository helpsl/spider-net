import { mat4, quat, vec2, vec3, type ReadonlyVec2, type ReadonlyVec3 } from "gl-matrix";
import { GroundHeight } from "./TerrainNoise";

export const MinSpeed = 15;
export const MaxSpeed = 220;
/** Closest the ship's centre may get to the ground, in metres. */
const Clearance = 3.5;
const Ceiling = 1800;
const TurnRate = 1.1;       // radians per second at full stick
const PitchRate = 0.7;
const MaxPitch = 0.9;
const MaxBank = 0.75;
const Acceleration = 70;    // metres per second², with full throttle

export interface ShipInput {
  /** Stick: X turns (right positive), Y climbs (up positive); -1..1. */
  Steer: ReadonlyVec2;
  /** -1 brakes, +1 accelerates. */
  Throttle: number;
}

/**
 * An arcade flight model: the ship flies where it points, turning with a
 * banked lean, and can't go below the ground or above the ceiling. The
 * camera follows from behind and above, with some lag.
 */
export default class Ship {
  readonly Position = vec3.create();
  Yaw = 0;
  Pitch = 0;
  /** Visual lean into turns. */
  Bank = 0;
  Speed = 60;
  /**
   * On the ground, stopped (landing mode): stays put until the throttle
   * opens, then takes off. Part of the flight state, so other players'
   * predictions of a landed ship keep it still too.
   */
  Landed = false;
  /** Whether the last Update had to hold the ship up off the ground (it touched down). */
  TouchedGround = false;

  readonly CameraPosition = vec3.create();
  readonly CameraTarget = vec3.create();
  private readonly orientation = quat.create();
  /** The stick after easing (see Update): part of the ship's state, as it lags the input. */
  readonly SmoothedSteer = vec2.create();

  constructor() {
    this.Reset();
  }

  /**
   * Back to the start, flying level above land near the origin.
   * @param slot Which starting place: players in a session each get their
   * own (their join order), side by side, so they don't start inside each other.
   */
  Reset(slot = 0) {
    const [landX, z] = Ship.FindLandNear(0, 0);
    // Slots alternate right and left of the first: 0, +40 m, -40 m, +80 m...
    const x = landX + Math.ceil(slot / 2) * (slot % 2 ? 40 : -40);
    // Start a little behind the land, heading towards it.
    vec3.set(this.Position, x, Math.max(GroundHeight(x, z + 300), GroundHeight(x, z)) + 70, z + 300);
    this.Yaw = 0;
    this.Pitch = 0;
    this.Bank = 0;
    this.Speed = 60;
    this.Landed = false;
    this.updateOrientation();
    this.moveChaseCamera(1);
  }

  /** Moves the ship to `position` and sets it down there, the camera with it. */
  LandAt(position: ReadonlyVec3) {
    vec3.copy(this.Position, position);
    this.Land();
    this.moveChaseCamera(1);
  }

  /** Sets the ship down where it is: stopped, level, on the ground. */
  Land() {
    this.Landed = true;
    this.Speed = 0;
    this.Pitch = 0;
    this.Bank = 0;
    vec2.zero(this.SmoothedSteer);
    this.Position[1] = GroundHeight(this.Position[0], this.Position[2]) + Clearance;
    this.updateOrientation();
  }

  /**
   * Moves the ship to fly in formation with another, on the same heading
   * and speed: `side` metres to its right (negative for left) and 60 m
   * behind, where the camera shows the other ship ahead. Used to bring a
   * player who joins a session to the host.
   */
  PlaceBeside(position: ReadonlyVec3, yaw: number, speed: number, side: number) {
    const right = vec3.fromValues(Math.cos(yaw), 0, -Math.sin(yaw));
    const back = vec3.fromValues(Math.sin(yaw), 0, Math.cos(yaw));
    vec3.scaleAndAdd(this.Position, position, right, side);
    vec3.scaleAndAdd(this.Position, this.Position, back, 60);
    this.Position[1] = Math.max(this.Position[1], GroundHeight(this.Position[0], this.Position[2]) + 20);
    this.Yaw = yaw;
    this.Pitch = 0;
    this.Bank = 0;
    this.Speed = speed;
    this.Landed = false;
    vec2.zero(this.SmoothedSteer);
    this.updateOrientation();
    this.moveChaseCamera(1);
  }

  /**
   * The closest point to (x, z) that's land with some height to it, found by
   * walking outwards in a spiral; (x, z) itself if none is near.
   */
  static FindLandNear(x: number, z: number): [number, number] {
    for (let radius = 0; radius < 8000; radius += 150) {
      const steps = Math.max(1, Math.round(radius / 100));
      for (let i = 0; i < steps; i++) {
        const angle = (i / steps) * Math.PI * 2;
        const px = x + Math.cos(angle) * radius, pz = z + Math.sin(angle) * radius;
        if (GroundHeight(px, pz) > 60)
          return [px, pz];
      }
    }
    return [x, z];
  }

  get Forward(): vec3 {
    return vec3.transformQuat(vec3.create(), [0, 0, -1], this.orientation);
  }

  /** Height of the ship above the ground (or sea) below it. */
  get Altitude() {
    return this.Position[1] - GroundHeight(this.Position[0], this.Position[2]);
  }

  /**
   * Flies the ship for `dt` seconds with `input` held.
   * @param followCamera Whether to move the chase camera too; ships that are
   * only simulated (other players', network predictions) don't need it.
   */
  Update(input: ShipInput, dt: number, followCamera = true) {
    this.TouchedGround = false;
    if (this.Landed) {
      // Sitting on the ground; open the throttle to lift off, nose up.
      if (input.Throttle > 0.3) {
        this.Landed = false;
        this.Speed = MinSpeed + 10;
        this.Pitch = 0.35;
        this.Position[1] += 1;
      } else {
        if (followCamera)
          this.moveChaseCamera(Math.min(dt * 4, 1));
        return;
      }
    }
    // Ease the stick a little so digital keys don't jerk the ship.
    vec2.lerp(this.SmoothedSteer, this.SmoothedSteer, input.Steer, Math.min(dt * 8, 1));
    const [turn, climb] = this.SmoothedSteer;

    this.Yaw -= turn * TurnRate * dt;
    this.Pitch = Math.max(-MaxPitch, Math.min(MaxPitch, this.Pitch + climb * PitchRate * dt));
    // Without input, slowly level out the nose.
    if (Math.abs(climb) < 0.05)
      this.Pitch -= this.Pitch * Math.min(dt * 0.6, 1);
    this.Bank += (-turn * MaxBank - this.Bank) * Math.min(dt * 4, 1);

    this.Speed = Math.max(MinSpeed, Math.min(MaxSpeed, this.Speed + input.Throttle * Acceleration * dt));

    this.updateOrientation();
    vec3.scaleAndAdd(this.Position, this.Position, this.Forward, this.Speed * dt);

    // Stay above the ground: pull up instead of crashing.
    const floor = GroundHeight(this.Position[0], this.Position[2]) + Clearance;
    if (this.Position[1] < floor) {
      this.Position[1] = floor;
      this.TouchedGround = true;
      if (this.Pitch < 0.1)
        this.Pitch = 0.1;
    }
    if (this.Position[1] > Ceiling) {
      this.Position[1] = Ceiling;
      this.Pitch = Math.min(this.Pitch, 0);
    }

    if (followCamera)
      this.moveChaseCamera(Math.min(dt * 4, 1));
  }

  /** Copies another ship's flight state (not its camera). */
  CopyFlightStateFrom(other: Ship) {
    this.SetFlightState(other.Position, other.Yaw, other.Pitch, other.Bank, other.Speed, other.SmoothedSteer, other.Landed);
  }

  /** Sets everything Update depends on, e.g. from a network packet. */
  SetFlightState(position: ReadonlyVec3, yaw: number, pitch: number, bank: number, speed: number, smoothedSteer: ReadonlyVec2, landed = false) {
    vec3.copy(this.Position, position);
    this.Landed = landed;
    this.Yaw = yaw;
    this.Pitch = pitch;
    this.Bank = bank;
    this.Speed = speed;
    vec2.copy(this.SmoothedSteer, smoothedSteer);
    this.updateOrientation();
  }

  private updateOrientation() {
    quat.identity(this.orientation);
    quat.rotateY(this.orientation, this.orientation, this.Yaw);
    quat.rotateX(this.orientation, this.orientation, this.Pitch);
    quat.rotateZ(this.orientation, this.orientation, this.Bank);
  }

  /** Moves the chase camera towards its spot behind the ship (blend 0..1). */
  private moveChaseCamera(blend: number) {
    // Behind along the ship's heading, ignoring pitch so climbs feel steep.
    const flat = vec3.fromValues(-Math.sin(this.Yaw), 0, -Math.cos(this.Yaw));
    const desired = vec3.scaleAndAdd(vec3.create(), this.Position, flat, -20);
    desired[1] += 6 - this.Forward[1] * 8;
    vec3.lerp(this.CameraPosition, this.CameraPosition, desired, blend);
    // Never below the ground.
    const ground = GroundHeight(this.CameraPosition[0], this.CameraPosition[2]) + 2;
    this.CameraPosition[1] = Math.max(this.CameraPosition[1], ground);
    vec3.scaleAndAdd(this.CameraTarget, this.Position, this.Forward, 12);
  }

  /** The ship's model matrix. */
  GetWorldMatrix(out: mat4) {
    return mat4.fromRotationTranslation(out, this.orientation, this.Position);
  }
}
