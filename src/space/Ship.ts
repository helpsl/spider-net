import { mat4, quat, vec2, vec3, type ReadonlyQuat, type ReadonlyVec2, type ReadonlyVec3 } from "gl-matrix";
import { GroundHeight } from "./TerrainNoise";

export const MinSpeed = 15;
/** Top speed near the ground; thinner air higher up allows more (see TopSpeedAt). */
export const MaxSpeed = 220;
/** Closest the ship's centre may get to the ground, in metres. */
const Clearance = 3.5;
const TurnRate = 1.1;       // radians per second at full stick
const PitchRate = 1.0;
const MaxBank = 0.75;
const Acceleration = 70;    // metres per second², with full throttle, near the ground
/** How quickly the ship rolls back upright when the stick is let go, radians per second. */
const LevelRate = 1.2;

/** Top speed out in space: about orbital speed, metres per second. */
const SpaceSpeed = 8000;

/**
 * Top speed at a height: thinner air, so faster, the higher the ship
 * flies, from MaxSpeed near the ground up to SpaceSpeed (by about 55 km).
 */
export function TopSpeedAt(height: number) {
  return Math.min(SpaceSpeed, MaxSpeed * (1 + Math.max(0, height - 1500) / 1500));
}

export interface ShipInput {
  /** Stick: X turns (right positive), Y pitches the nose up (up positive); -1..1. */
  Steer: ReadonlyVec2;
  /** -1 brakes, +1 accelerates. */
  Throttle: number;
}

const Up: ReadonlyVec3 = [0, 1, 0];

/**
 * An arcade flight model: the ship flies where it points. The stick turns
 * it about its own axes, so there are no angle limits: loops, rolls over the
 * top and straight up are all possible, and there's no ceiling. Let go and
 * it rolls back upright. It can't go below the ground. The camera follows
 * from behind and above, turning with the ship.
 */
export default class Ship {
  readonly Position = vec3.create();
  /** Which way the ship points, without the visual lean (Bank). */
  readonly Attitude = quat.create();
  /** Visual lean into turns, about the ship's own forward axis. */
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
  /** The camera's up direction: the ship's, eased, so it rolls with loops. */
  readonly CameraUp = vec3.fromValues(0, 1, 0);
  /**
   * Where the camera sits relative to the ship, eased: easing the offset,
   * not the camera's position, keeps it the same distance behind at any
   * speed (easing the position left it kilometres behind at orbital speed).
   */
  private readonly cameraOffset = vec3.fromValues(0, 6, 20);
  private readonly orientation = quat.create();
  /** The stick after easing (see Update): part of the ship's state, as it lags the input. */
  readonly SmoothedSteer = vec2.create();

  constructor() {
    this.Reset();
  }

  /** Points the ship level along a compass heading (radians; 0 flies towards -z). */
  private setHeading(yaw: number) {
    quat.setAxisAngle(this.Attitude, Up, yaw);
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
    this.setHeading(0);
    this.Bank = 0;
    this.Speed = 60;
    this.Landed = false;
    vec2.zero(this.SmoothedSteer);
    this.updateOrientation();
    this.moveChaseCamera(1);
  }

  /** Moves the ship to `position` and sets it down there, the camera with it. */
  LandAt(position: ReadonlyVec3) {
    vec3.copy(this.Position, position);
    this.Land();
    this.moveChaseCamera(1);
  }

  /** Sets the ship down where it is: stopped, level on its heading, on the ground. */
  Land() {
    this.Landed = true;
    this.Speed = 0;
    this.setHeading(this.Yaw);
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
    this.setHeading(yaw);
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
    return vec3.transformQuat(vec3.create(), [0, 0, -1], this.Attitude);
  }

  /** The ship's own up direction (not counting the visual lean). */
  get ShipUp(): vec3 {
    return vec3.transformQuat(vec3.create(), Up, this.Attitude);
  }

  get ShipRight(): vec3 {
    return vec3.transformQuat(vec3.create(), [1, 0, 0], this.Attitude);
  }

  /** Compass heading of the nose, radians (0 towards -z). */
  get Yaw() {
    const f = this.Forward;
    return Math.atan2(-f[0], -f[2]);
  }

  /** Nose above (+) or below (-) the horizon, radians. */
  get Pitch() {
    return Math.asin(Math.max(-1, Math.min(1, this.Forward[1])));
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
        quat.rotateX(this.Attitude, this.Attitude, 0.35);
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

    // Turn about the ship's own axes: no limits.
    quat.rotateY(this.Attitude, this.Attitude, -turn * TurnRate * dt);
    quat.rotateX(this.Attitude, this.Attitude, climb * PitchRate * dt);
    // Stick let go: roll back upright (unless pointing nearly straight up or down).
    if (Math.abs(climb) < 0.05)
      this.rollTowardsUpright(LevelRate * dt);
    quat.normalize(this.Attitude, this.Attitude);
    this.Bank += (-turn * MaxBank - this.Bank) * Math.min(dt * 4, 1);

    const top = TopSpeedAt(this.Position[1]);
    // Quicker in thin air, but less so than top speed grows: about 20 s to full speed in space.
    const acceleration = Acceleration * Math.sqrt(top / MaxSpeed);
    this.Speed = Math.max(MinSpeed, Math.min(top, this.Speed + input.Throttle * acceleration * dt));

    this.updateOrientation();
    vec3.scaleAndAdd(this.Position, this.Position, this.Forward, this.Speed * dt);

    // Stay above the ground: pull up instead of crashing.
    const floor = GroundHeight(this.Position[0], this.Position[2]) + Clearance;
    if (this.Position[1] < floor) {
      this.Position[1] = floor;
      this.TouchedGround = true;
      this.pullUpTo(0.1);
    }

    if (followCamera)
      this.moveChaseCamera(Math.min(dt * 4, 1));
  }

  /** Rolls about the nose by up to `maxAngle` towards the ship's up being the sky's. */
  private rollTowardsUpright(maxAngle: number) {
    const forward = this.Forward;
    if (Math.abs(forward[1]) > 0.9)
      return;
    // Upright: up is the world's up, made square to the nose.
    const wantedUp = vec3.normalize(vec3.create(), vec3.scaleAndAdd(vec3.create(), Up, forward, -forward[1]));
    const up = this.ShipUp;
    const angle = Math.atan2(vec3.dot(vec3.cross(vec3.create(), up, wantedUp), forward), vec3.dot(up, wantedUp));
    const step = Math.max(-maxAngle, Math.min(maxAngle, angle));
    // About the world-space nose axis.
    const roll = quat.setAxisAngle(quat.create(), forward, step);
    quat.multiply(this.Attitude, roll, this.Attitude);
  }

  /** If the nose is below `minClimb` (sine of the angle), turns it up to that, the shortest way. */
  private pullUpTo(minClimb: number) {
    const forward = this.Forward;
    if (forward[1] >= minClimb)
      return;
    const axis = vec3.cross(vec3.create(), forward, Up);
    if (vec3.length(axis) < 1e-6)
      vec3.copy(axis, this.ShipRight);
    vec3.normalize(axis, axis);
    const angle = Math.asin(minClimb) - Math.asin(Math.max(-1, forward[1]));
    quat.multiply(this.Attitude, quat.setAxisAngle(quat.create(), axis, angle), this.Attitude);
    quat.normalize(this.Attitude, this.Attitude);
    this.updateOrientation();
  }

  /** Copies another ship's flight state (not its camera). */
  CopyFlightStateFrom(other: Ship) {
    this.SetFlightState(other.Position, other.Attitude, other.Bank, other.Speed, other.SmoothedSteer, other.Landed);
  }

  /** Sets everything Update depends on, e.g. from a network packet. */
  SetFlightState(position: ReadonlyVec3, attitude: ReadonlyQuat, bank: number, speed: number, smoothedSteer: ReadonlyVec2, landed = false) {
    vec3.copy(this.Position, position);
    quat.normalize(this.Attitude, attitude);
    this.Landed = landed;
    this.Bank = bank;
    this.Speed = speed;
    vec2.copy(this.SmoothedSteer, smoothedSteer);
    this.updateOrientation();
  }

  /** Sets the flight state for a ship flying level on a heading (yaw), e.g. a newly placed drone. */
  SetLevelFlight(position: ReadonlyVec3, yaw: number, speed: number) {
    vec3.copy(this.Position, position);
    this.setHeading(yaw);
    this.Bank = 0;
    this.Speed = speed;
    this.Landed = false;
    vec2.zero(this.SmoothedSteer);
    this.updateOrientation();
  }

  private updateOrientation() {
    quat.rotateZ(this.orientation, this.Attitude, this.Bank);
  }

  /** Moves the chase camera towards its spot behind the ship (blend 0..1). */
  private moveChaseCamera(blend: number) {
    // Behind the nose and above the ship, in the ship's own frame, so loops
    // and inverted flight look right.
    const forward = this.Forward;
    vec3.lerp(this.CameraUp, this.CameraUp, this.ShipUp, blend);
    vec3.normalize(this.CameraUp, this.CameraUp);
    const desired = vec3.scale(vec3.create(), forward, -20);
    vec3.scaleAndAdd(desired, desired, this.CameraUp, 6);
    vec3.lerp(this.cameraOffset, this.cameraOffset, desired, blend);
    vec3.add(this.CameraPosition, this.Position, this.cameraOffset);
    // Never below the ground.
    const ground = GroundHeight(this.CameraPosition[0], this.CameraPosition[2]) + 2;
    this.CameraPosition[1] = Math.max(this.CameraPosition[1], ground);
    vec3.scaleAndAdd(this.CameraTarget, this.Position, forward, 12);
  }

  /** The ship's model matrix. */
  GetWorldMatrix(out: mat4) {
    return mat4.fromRotationTranslation(out, this.orientation, this.Position);
  }
}
