import { quat, vec2, vec3 } from "gl-matrix";
import type PacketReader from "../core/PacketReader";
import type PacketWriter from "../core/PacketWriter";
import { Attitude, Position, SharedFrameAt, ToSharedFrame, type SharedFrame, type SkyFrame } from "./Planet";
import Ship, { type ShipInput } from "./Ship";

/**
 * Keeping ships in step across the network while sending as little as
 * possible.
 *
 * A packet is a snapshot: where the ship is, its angles and speed (its
 * velocity), the controls being held, and the sender's clock time. Ship's
 * flight model is deterministic, so a receiver can fly the ship onwards
 * from a snapshot by itself, for as long as the controls stay the same.
 * So the sender only needs to send a new snapshot when:
 * - the controls change noticeably;
 * - the receivers' prediction has drifted from the real ship (the ship
 *   itself is flown at the display's frame rate, which comes out very
 *   slightly different, and a reset or teleport jumps it);
 * - nothing has been sent for HeartbeatSeconds (packets can be lost, and
 *   new players need a first snapshot).
 * The sender knows when receivers have drifted by running the same
 * prediction itself, from what it last sent. Predictions are flown in fixed
 * steps (PredictionStepSeconds) counted from the snapshot, so every machine
 * predicts exactly the same path whatever its frame rate.
 */

/**
 * Controls changing by more than this (a key press, a flick of the stick)
 * send straight away. Smaller changes, like a thumb drifting on a touch
 * stick, wait until the prediction has drifted past the error thresholds.
 */
const InputChangeThreshold = 0.1;
/** Prediction errors beyond these send a correction: metres, radians. */
const PositionErrorThreshold = 0.5;
const AngleErrorThreshold = 0.01;
/** Longest to go without sending, in seconds. */
const HeartbeatSeconds = 1;
/** Longest a ship is flown forward to catch up with a delayed packet. */
const MaxCatchUpSeconds = 1;
/** Fixed step for predictions, identical on every machine. */
const PredictionStepSeconds = 1 / 120;

/** What a ship packet holds. */
export interface ShipSnapshot {
  /** Sender's performance.now() when it was taken, in ms. */
  Time: number;
  Ship: Ship;
  Input: ShipInput;
}

/** Writes a snapshot: 8 + 1 + 24 + 52 + 1 bytes. */
export function WriteShipSnapshot(writer: PacketWriter, time: number, ship: Ship, input: ShipInput) {
  writer.WriteDouble(time);
  // Far out, in the sky's or the moon's frame (see Planet.SharedFrame).
  const frame = SharedFrameAt(ship.Position);
  const position = vec3.copy(Position(), ship.Position), attitude = quat.copy(Attitude(), ship.Attitude);
  ToSharedFrame(frame, position, attitude);
  writer.WriteByte(frame);
  // Positions as doubles: a float would only hold them to half a metre on this planet.
  writer.WriteDouble(position[0]);
  writer.WriteDouble(position[1]);
  writer.WriteDouble(position[2]);
  // The way it's going in the ship's own frame (so the same in every frame).
  const moving = vec3.transformQuat(vec3.create(), ship.Moving, quat.conjugate(quat.create(), ship.Attitude));
  for (const value of [
    attitude[0], attitude[1], attitude[2], attitude[3], ship.Bank, ship.Speed, moving[0], moving[1], moving[2],
    ship.SmoothedSteer[0], ship.SmoothedSteer[1],
    input.Steer[0], input.Steer[1], input.Throttle,
  ])
    writer.WriteSingle(value);
  writer.WriteBoolean(ship.Landed);
}

/** Reads a snapshot written by WriteShipSnapshot into `into`. */
export function ReadShipSnapshot(reader: PacketReader, into: Ship): ShipSnapshot {
  const time = reader.ReadDouble();
  const frame = reader.ReadByte() as SharedFrame;
  const position = Position(reader.ReadDouble(), reader.ReadDouble(), reader.ReadDouble());
  const attitude = Attitude();
  quat.set(attitude, reader.ReadSingle(), reader.ReadSingle(), reader.ReadSingle(), reader.ReadSingle());
  ToSharedFrame(frame, position, attitude, true);
  const bank = reader.ReadSingle(), speed = reader.ReadSingle();
  const moving = vec3.transformQuat(vec3.create(), [reader.ReadSingle(), reader.ReadSingle(), reader.ReadSingle()], quat.normalize(quat.create(), attitude));
  const smoothedSteer = vec2.fromValues(reader.ReadSingle(), reader.ReadSingle());
  const steer = vec2.fromValues(reader.ReadSingle(), reader.ReadSingle());
  const throttle = reader.ReadSingle();
  const landed = reader.ReadBoolean();
  into.SetFlightState(position, attitude, bank, speed, smoothedSteer, landed, moving);
  return { Time: time, Ship: into, Input: { Steer: steer, Throttle: throttle } };
}

/**
 * A ship flown on from a snapshot with the snapshot's controls held, in
 * fixed steps, the same way on every machine. Between steps its position
 * is carried on along its heading, so it still moves smoothly.
 */
export class PredictedShip {
  /** The ship as of its last whole step. */
  readonly Ship = new Ship();
  private input: ShipInput = { Steer: vec2.create(), Throttle: 0 };
  /** Time since the last whole step, in seconds (less than one step). */
  private partialStep = 0;
  private readonly position = Position();

  /** Starts predicting from `ship`'s state (copied) with `input` held. */
  Start(ship: Ship, input: ShipInput) {
    this.Ship.CopyFlightStateFrom(ship);
    this.input = { Steer: vec2.clone(input.Steer), Throttle: input.Throttle };
    this.partialStep = 0;
  }

  /** Flies on by `seconds` (at most MaxCatchUpSeconds at once). */
  Advance(seconds: number) {
    this.partialStep += Math.min(Math.max(seconds, 0), MaxCatchUpSeconds);
    while (this.partialStep >= PredictionStepSeconds) {
      this.Ship.Update(this.input, PredictionStepSeconds, false);
      this.partialStep -= PredictionStepSeconds;
    }
  }

  get Input(): ShipInput {
    return this.input;
  }

  /** Where the ship is predicted to be now, including the partial step. */
  get Position(): vec3 {
    return vec3.scaleAndAdd(this.position, this.Ship.Position, this.Ship.Moving, this.Ship.Speed * this.partialStep);
  }
}

function inputsDiffer(a: ShipInput, b: ShipInput) {
  return Math.abs(a.Steer[0] - b.Steer[0]) > InputChangeThreshold
    || Math.abs(a.Steer[1] - b.Steer[1]) > InputChangeThreshold
    || Math.abs(a.Throttle - b.Throttle) > InputChangeThreshold;
}

/** Difference between two angles, the short way round, in radians. */
export function AngleBetween(a: number, b: number) {
  return Math.atan2(Math.sin(a - b), Math.cos(a - b));
}

/** Decides when the local ship needs sending (see the notes above). */
export class ShipSender {
  /** What receivers are predicting: the last snapshot sent, flown onwards. */
  private readonly predicted = new PredictedShip();
  private lastSentAt = -Infinity;
  private sendRequested = true;
  /** Packets sent so far, for measuring. */
  PacketsSent = 0;

  /** Carries the receivers' prediction round with the sky or the moon, as they do (Planet.CarryWithSky). */
  CarryWithSky(before: SkyFrame, skyAngle: number) {
    this.predicted.Ship.CarryWithSky(before, skyAngle);
  }

  /** Sends at the next check whatever has changed, e.g. for a player who just joined. */
  RequestSend() {
    this.sendRequested = true;
  }

  /**
   * Call every update after flying the ship: advances the receivers'
   * prediction by the same time, then returns whether a snapshot is due.
   */
  Update(ship: Ship, input: ShipInput, deltaTime: number, now: number) {
    this.predicted.Advance(deltaTime);
    return this.sendRequested
      || now - this.lastSentAt >= HeartbeatSeconds * 1000
      || inputsDiffer(input, this.predicted.Input)
      || vec3.distance(ship.Position, this.predicted.Position) > PositionErrorThreshold
      || quat.getAngle(ship.Attitude, this.predicted.Ship.Attitude) > AngleErrorThreshold
      || ship.Landed !== this.predicted.Ship.Landed;
  }

  /** Records that a snapshot of `ship` and `input` was just sent. */
  Sent(ship: Ship, input: ShipInput, now: number) {
    this.predicted.Start(ship, input);
    this.lastSentAt = now;
    this.sendRequested = false;
    this.PacketsSent++;
  }
}
