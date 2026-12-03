import { mat4, quat, vec3, type ReadonlyVec3 } from "gl-matrix";
import type PacketReader from "../core/PacketReader";
import type PacketWriter from "../core/PacketWriter";
import type Color from "../types/Color";
import { CarryWithSky, Position, SharedFrameAt, ToSharedFrame, type SharedFrame, type SkyFrame } from "./Planet";
import Ship from "./Ship";
import { PredictedShip, ReadShipSnapshot } from "./ShipSync";

/** How quickly a correction fades out, per second (about 1/10 s to mostly settle). */
const CorrectionRate = 10;
/** Corrections bigger than this (a reset, or a teleport) jump instead of fading, in metres. */
const SnapDistance = 30;
/**
 * How fast the estimate of the clock difference may loosen, in ms per
 * second, so it follows clocks that drift apart over a long session.
 */
const ClockDriftAllowance = 0.05;
const Identity = quat.create();

/** Hull colours for other players' ships, by join order. */
const PlayerColors: Color[] = [
  [0.95, 0.75, 0.2, 1],
  [0.3, 0.65, 0.95, 1],
  [0.45, 0.85, 0.4, 1],
  [0.9, 0.4, 0.75, 1],
  [0.6, 0.45, 0.95, 1],
  [0.3, 0.85, 0.8, 1],
];

/**
 * Another player's ship, as seen on this machine.
 *
 * Packets are snapshots: the ship's state, the controls being held, and
 * when (see ShipSync). This machine flies its own copy of the ship from
 * the latest snapshot with those controls, so the ship moves exactly as
 * it would for its owner, however rarely packets come.
 *
 * A snapshot is first flown forward by its age, so it's current. Ages need
 * the two machines' clocks compared: a packet's (arrival time - send time)
 * is the clock difference plus how long it took, so the smallest seen is
 * the clock difference plus the fastest delivery, and anything above that
 * is how much this packet was delayed.
 *
 * When a snapshot corrects the copy, the gap between where the ship was
 * drawn and where it should be becomes an offset that fades away over a
 * fraction of a second, so the ship never jumps.
 */
/** How quickly a walker's drawn position catches up with its last packet, per second. */
const WalkerEaseRate = 10;

/** Writes a walker packet (see RemoteShip.ReadWalkerPacket): on foot or not, and if so where (doubles) and the heading. */
export function WriteWalker(writer: PacketWriter, onFoot: boolean, position: ReadonlyVec3, heading: number) {
  writer.WriteBoolean(onFoot);
  if (!onFoot)
    return;
  // On the moon, in its frame (see Planet.SharedFrame); the heading is from its north already.
  const frame = SharedFrameAt(position);
  const shared = vec3.copy(Position(), position);
  ToSharedFrame(frame, shared, null);
  writer.WriteByte(frame);
  writer.WriteDouble(shared[0]);
  writer.WriteDouble(shared[1]);
  writer.WriteDouble(shared[2]);
  writer.WriteSingle(heading);
}

export default class RemoteShip {
  /** Where the ship is drawn, and its attitude and lean. */
  readonly Position = Position();
  readonly Attitude = quat.create();
  Bank = 0;
  /** Hull colour for this player. */
  readonly Color: Color;
  /** False until the first packet arrives (nothing to draw yet). */
  HasState = false;
  /** The pilot, out of the ship on foot (see ReadWalkerPacket): where their feet are (drawn), and their heading. */
  OnFoot = false;
  readonly WalkerPosition = Position();
  WalkerHeading = 0;
  /** Where the latest walker packet put them: the drawn position eases towards it. */
  private readonly walkerTarget = Position();

  /** This machine's copy of the ship, flown with the owner's controls. */
  private readonly simulated = new PredictedShip();
  /** Where packets are read into. */
  private readonly received = new Ship();
  /** Smallest (arrival - send) time seen, in ms; see the class notes. */
  private fastestDelivery = Infinity;
  private lastPacketAt = 0;

  // What's left of the last correction: drawn = simulated + offset.
  private readonly positionOffset = Position();
  /** Rotation from the simulated attitude to the drawn one. */
  private readonly attitudeOffset = quat.create();
  private bankOffset = 0;

  private readonly orientation = quat.create();

  constructor(joinOrder: number) {
    this.Color = PlayerColors[Math.max(0, joinOrder) % PlayerColors.length];
  }

  /** Compass heading, radians (0 towards -z). */
  get Yaw() {
    return this.simulated.Ship.Yaw;
  }

  get Speed() {
    return this.simulated.Ship.Speed;
  }

  /** Direction the ship is flying (unit length), from its owner's latest state. */
  /** Its pilot's throttle (as sent with its state: for its engine's glow). */
  get Throttle() {
    return this.simulated.Input.Throttle;
  }

  /** Its stick, and how much of its turning its thrusters do: for drawing them firing. */
  get Steer() {
    return this.simulated.Ship.SmoothedSteer;
  }

  get ThrusterShare() {
    return this.simulated.Ship.ThrusterShare;
  }

  get Landed() {
    return this.simulated.Ship.Landed;
  }

  get Forward(): vec3 {
    return this.simulated.Ship.Forward;
  }

  /** Metres per second. */
  get Velocity(): vec3 {
    return vec3.scale(vec3.create(), this.Forward, this.Speed);
  }

  /** Reads a ship packet and catches the copy up to now. */
  ReadShipPacket(reader: PacketReader) {
    const now = performance.now();
    const snapshot = ReadShipSnapshot(reader, this.received);
    this.simulated.Start(snapshot.Ship, snapshot.Input);

    const delivery = now - snapshot.Time;
    this.fastestDelivery = Math.min(this.fastestDelivery + (now - this.lastPacketAt) / 1000 * ClockDriftAllowance, delivery);
    this.lastPacketAt = now;
    this.simulated.Advance((delivery - this.fastestDelivery) / 1000);

    if (this.HasState && vec3.distance(this.Position, this.simulated.Position) < SnapDistance) {
      // Keep the ship where it's drawn for now; the offset fades in Update.
      vec3.subtract(this.positionOffset, this.Position, this.simulated.Position);
      quat.multiply(this.attitudeOffset, this.Attitude, quat.invert(quat.create(), this.simulated.Ship.Attitude));
      this.bankOffset = this.Bank - this.simulated.Ship.Bank;
    } else {
      // First sighting, or a jump: appear exactly where it is.
      vec3.zero(this.positionOffset);
      quat.identity(this.attitudeOffset);
      this.bankOffset = 0;
    }
    this.HasState = true;
    this.placeAtSimulatedShip();
  }

  /**
   * Reads a walker packet (WriteWalker): whether the pilot is on foot, and
   * if so where and facing which way.
   */
  ReadWalkerPacket(reader: PacketReader) {
    const onFoot = reader.ReadBoolean();
    if (onFoot) {
      const frame = reader.ReadByte() as SharedFrame;
      this.walkerTarget[0] = reader.ReadDouble();
      this.walkerTarget[1] = reader.ReadDouble();
      this.walkerTarget[2] = reader.ReadDouble();
      ToSharedFrame(frame, this.walkerTarget, null, true);
      this.WalkerHeading = reader.ReadSingle();
      // Just stepped out, or a jump: appear there.
      if (!this.OnFoot || vec3.distance(this.WalkerPosition, this.walkerTarget) > 20)
        vec3.copy(this.WalkerPosition, this.walkerTarget);
    }
    this.OnFoot = onFoot;
  }

  /**
   * Carries the ship (and its pilot, on foot) round with the sky far out,
   * or with the moon near it, as the local ship is (Planet.CarryWithSky).
   */
  CarryWithSky(before: SkyFrame, skyAngle: number) {
    this.simulated.Ship.CarryWithSky(before, skyAngle);
    CarryWithSky(this.Position, null, before, skyAngle);
    CarryWithSky(this.WalkerPosition, null, before, skyAngle);
    CarryWithSky(this.walkerTarget, null, before, skyAngle);
  }

  /** Flies the ship on with its owner's controls; call every update. */
  Update(deltaTime: number) {
    // The walker eases towards where they were last seen (packets come a few times a second).
    if (this.OnFoot)
      vec3.lerp(this.WalkerPosition, this.WalkerPosition, this.walkerTarget, 1 - Math.exp(-WalkerEaseRate * deltaTime));
    if (!this.HasState)
      return;
    this.simulated.Advance(deltaTime);
    const fade = Math.exp(-CorrectionRate * deltaTime);
    vec3.scale(this.positionOffset, this.positionOffset, fade);
    quat.slerp(this.attitudeOffset, Identity, this.attitudeOffset, fade);
    this.bankOffset *= fade;
    this.placeAtSimulatedShip();
  }

  /** Sets the drawn state to the simulated ship plus what's left of the offsets. */
  private placeAtSimulatedShip() {
    vec3.add(this.Position, this.simulated.Position, this.positionOffset);
    quat.multiply(this.Attitude, this.attitudeOffset, this.simulated.Ship.Attitude);
    this.Bank = this.simulated.Ship.Bank + this.bankOffset;
  }

  /** The ship's model matrix relative to `eye` (the camera), built the same way as Ship's. */
  GetWorldMatrix(out: mat4, eye: ReadonlyVec3) {
    quat.rotateZ(this.orientation, this.Attitude, this.Bank);
    mat4.fromQuat(out, this.orientation);
    out[12] = this.Position[0] - eye[0];
    out[13] = this.Position[1] - eye[1];
    out[14] = this.Position[2] - eye[2];
    return out;
  }
}
