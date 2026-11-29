import { vec3, type ReadonlyVec3 } from "gl-matrix";
import { UpAt } from "./Planet";

/** Another aircraft the targeting system can see. */
export interface Contact {
  /** Stable for as long as the contact exists (the gamer's id). */
  Id: string;
  Name: string;
  Position: ReadonlyVec3;
  /** Metres per second. */
  Velocity: ReadonlyVec3;
  /** Direction its nose points (unit length). */
  Forward: ReadonlyVec3;
}

/** Our own aircraft, as the targeting system needs it. */
export interface Ownship {
  Position: ReadonlyVec3;
  Velocity: ReadonlyVec3;
  Forward: ReadonlyVec3;
}

/** What the system knows about a contact, relative to us. */
export interface TargetData {
  contact: Contact;
  /** Distance, metres. */
  range: number;
  /** How fast the range is shrinking, m/s: positive closing, negative opening. */
  closureRate: number;
  /** Angle between our nose and the line to the target, radians (0 = dead ahead). */
  angleOff: number;
  /**
   * Aspect angle, radians: 0 when we're straight behind the target (tail
   * aspect), π when it's flying straight at us (head-on).
   */
  aspect: number;
  /** Which side of the target we're on, as it flies: -1 its left, 1 its right. */
  aspectSide: number;
}

/** Within this angle of the nose, a target starts to lock. */
export const LockConeRadians = 12 * Math.PI / 180;
/** A lock holds until the target leaves this wider cone. */
export const BreakLockConeRadians = 25 * Math.PI / 180;
/** Furthest a target can be locked, and held, metres. */
export const LockRange = 3000;
export const BreakLockRange = 4000;
/** Seconds the target must stay in the lock cone to lock. */
const SecondsToLock = 1;
/** How much faster a lock in progress decays than it builds. */
const LockDecayRate = 2;

/** Works out a contact's range, closure and angles from our position and motion. */
export function MeasureTarget(own: Ownship, contact: Contact): TargetData {
  const lineOfSight = vec3.subtract(vec3.create(), contact.Position, own.Position);
  const range = vec3.length(lineOfSight);
  const towardsTarget = range > 1e-6 ? vec3.scale(vec3.create(), lineOfSight, 1 / range) : vec3.fromValues(0, 0, -1);
  // Our velocity relative to the target, along the line of sight.
  const relativeVelocity = vec3.subtract(vec3.create(), own.Velocity, contact.Velocity);
  const closureRate = vec3.dot(relativeVelocity, towardsTarget);
  const angleOff = Math.acos(Math.min(1, Math.max(-1, vec3.dot(own.Forward, towardsTarget))));

  // Aspect: where we sit as seen from the target. Behind it, the line from
  // it to us points opposite its nose.
  const towardsUs = vec3.negate(vec3.create(), towardsTarget);
  const aspect = Math.PI - Math.acos(Math.min(1, Math.max(-1, vec3.dot(contact.Forward, towardsUs))));
  // The target's right, level with its horizon: forward × up there.
  const targetRight = vec3.cross(vec3.create(), contact.Forward, UpAt(contact.Position));
  const aspectSide = vec3.dot(targetRight, towardsUs) >= 0 ? 1 : -1;
  return { contact, range, closureRate, angleOff, aspect, aspectSide };
}

/**
 * A fighter's air-to-air targeting, for tracking other players:
 * - one contact at a time is the target; it's picked automatically (the
 *   one nearest the nose) and can be cycled through, nearest the nose first;
 * - holding the target within LockConeRadians of the nose and LockRange for
 *   SecondsToLock locks it, and the lock holds until it leaves the wider
 *   break-lock cone or range.
 */
export default class TargetingSystem {
  /** The current target's contact id, or null with no contacts. */
  TargetId: string | null = null;
  /** 0 to 1 while locking; 1 when locked. */
  LockProgress = 0;
  IsLocked = false;
  /** The target's latest measurements, or null with no target. */
  Target: TargetData | null = null;
  /** Every contact's measurements, nearest the nose first. */
  Contacts: TargetData[] = [];

  /** Picks the next contact as target, in order of angle off the nose. */
  CycleTarget() {
    if (!this.Contacts.length)
      return;
    const index = this.Contacts.findIndex((c) => c.contact.Id === this.TargetId);
    this.selectTarget(this.Contacts[(index + 1) % this.Contacts.length].contact.Id);
  }

  /** Updates measurements, target choice and lock; call every update. */
  Update(own: Ownship, contacts: Contact[], deltaTime: number) {
    this.Contacts = contacts.map((c) => MeasureTarget(own, c)).sort((a, b) => a.angleOff - b.angleOff);

    // Keep the target while it exists; otherwise take the one nearest the nose.
    if (!this.Contacts.some((c) => c.contact.Id === this.TargetId))
      this.selectTarget(this.Contacts[0]?.contact.Id ?? null);
    this.Target = this.Contacts.find((c) => c.contact.Id === this.TargetId) ?? null;

    const target = this.Target;
    if (!target) {
      this.LockProgress = 0;
      this.IsLocked = false;
      return;
    }
    if (this.IsLocked) {
      if (target.angleOff > BreakLockConeRadians || target.range > BreakLockRange) {
        this.IsLocked = false;
        this.LockProgress = 0;
      }
      return;
    }
    const inCone = target.angleOff <= LockConeRadians && target.range <= LockRange;
    this.LockProgress = inCone
      ? Math.min(1, this.LockProgress + deltaTime / SecondsToLock)
      : Math.max(0, this.LockProgress - deltaTime * LockDecayRate / SecondsToLock);
    this.IsLocked = this.LockProgress >= 1;
  }

  private selectTarget(id: string | null) {
    if (id === this.TargetId)
      return;
    this.TargetId = id;
    // A new target starts its lock from scratch.
    this.LockProgress = 0;
    this.IsLocked = false;
  }
}
