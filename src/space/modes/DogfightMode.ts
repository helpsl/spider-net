import { mat4, vec2, vec3, type ReadonlyVec3 } from "gl-matrix";
import type InputState from "../../core/InputState";
import type { NetworkGamer } from "../../core/NetworkSession";
import type { OnScreenButton } from "../../core/OnScreenControls";
import type PacketReader from "../../core/PacketReader";
import Buttons from "../../types/Buttons";
import type Color from "../../types/Color";
import Ship, { TopSpeedAt } from "../Ship";
import type { Contact } from "../TargetingSystem";
import { HeightAboveGround, HeightAboveSea, LocalFrame, Position, SetHeightAboveGround, UpAt } from "../Planet";
import { ModeId, type GameMode, type ModeContext } from "./GameMode";

const MaxHealth = 100;
const RespawnSeconds = 3;
/** After respawning, hits don't count for this long. */
const SpawnShieldSeconds = 2;
/** A ship is hit within this distance of its centre, metres. */
const HitRadius = 6;

const GunRate = 8;            // rounds per second
const GunSpeed = 750;         // metres per second, on top of the ship's
const GunLife = 1.2;          // seconds
const GunDamage = 7;
/** On touch screens the guns fire by themselves when a target is this close to the nose. */
const AutoFireCone = 4 * Math.PI / 180;
const AutoFireRange = 900;

const MissileCapacity = 4;
const MissileReloadSeconds = 6;
const MissileSpeed = 300;
const MissileTurnRate = 1.7;  // radians per second
const MissileLife = 8;
const MissileHitRadius = 9;
const MissileDamage = 60;

const DroneCount = 3;
const DroneHealth = 40;
const DroneGunDamage = 2;
/** Seconds between a drone's shots, and how close to its nose (radians) the player must be. */
const DroneGunInterval = 0.45;
const DroneAimCone = 0.05;
const DroneRespawnSeconds = 5;
/**
 * What makes drones beatable (they fly the player's own ship): they react to
 * where the player was this long ago, so hard turns and sudden speed
 * changes throw them off...
 */
const DroneReactionSeconds = 0.5;
/** ...they turn at most this fraction of full stick, so a tight turn out-turns them... */
const DroneMaxSteer = 0.65;
/** ...their top speed is this fraction of the player's, so full throttle outruns them... */
const DroneSpeedFraction = 0.85;
/** ...they never throttle back below matching the player's speed, so slowing sharply makes one overshoot... */
/** ...and after attacking this long, or getting this close, they break off for a while. */
const DroneAttackSeconds = 12;
const DroneBreakOffDistance = 150;
const DroneExtendSeconds = 4;
const MaxSparks = 160;

/** Message types, the first byte of each dogfight message. */
const enum Message { Guns = 0, Missile = 1, Hit = 2, Died = 3 }

interface Bullet {
  Position: vec3;
  Velocity: vec3;
  Life: number;
  /** Who fired it: a gamer id, a drone's id, or '' for another player's (shown, not hit-tested). */
  Owner: string;
}

interface Missile {
  Position: vec3;
  Velocity: vec3;
  Life: number;
  Owner: string;
  TargetId: string;
  /** Another player's missile: shown here, but its owner decides what it hits. */
  Visual: boolean;
}

interface Spark { Position: vec3; Velocity: vec3; Age: number; Life: number; Size: number; Color: Color }

interface Drone {
  Id: string;
  Ship: Ship;
  Health: number;
  /** Seconds until it reappears, while destroyed. */
  Respawn: number;
  GunCooldown: number;
  /** Seconds spent attacking since it last broke off. */
  Attacking: number;
  /** Seconds left flying away after breaking off (0 while attacking). */
  Extending: number;
}

/** Where the player was, for the drones' late reactions. */
interface PlayerSample { Time: number; Position: vec3; Velocity: vec3 }

/** A matrix that stretches a unit mesh along `direction` (its local Z), `length` long and `width` across. */
function Stretched(out: mat4, position: ReadonlyVec3, direction: ReadonlyVec3, width: number, length: number) {
  const z = vec3.normalize(vec3.create(), direction);
  const x = vec3.normalize(vec3.create(), vec3.cross(vec3.create(), Math.abs(z[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0], z));
  const y = vec3.cross(vec3.create(), z, x);
  return mat4.set(out,
    x[0] * width, x[1] * width, x[2] * width, 0,
    y[0] * width, y[1] * width, y[2] * width, 0,
    z[0] * length, z[1] * length, z[2] * length, 0,
    position[0], position[1], position[2], 1);
}

/**
 * Dogfighting: guns and homing missiles, health, respawning and a score.
 * - Guns: F or gamepad A while held; on touch screens they fire by
 *   themselves when a target is right in front.
 * - Missiles: G, gamepad B or the Missile button, once the targeting
 *   system has a lock; they home in on the locked target.
 * - Alone, there are AI drones to fight; in a session, the other players.
 *
 * Over the network each player's own shots are theirs to judge: the
 * shooter checks hits against where it sees the others and tells everyone
 * (Hit); the player hit takes the damage, and announces it when destroyed
 * (Died), which everyone scores. Others' bullets and missiles are shown
 * from Guns and Missile messages, for show only.
 */
export default class DogfightMode implements GameMode {
  readonly Id = ModeId.Dogfight;
  readonly HelpText = 'F: guns    G: missile (when locked)';

  private health = MaxHealth;
  private respawn = 0;
  private shield = 0;
  private gunCooldown = 0;
  private firing = false;
  private missiles = MissileCapacity;
  private reload = 0;
  private readonly bullets: Bullet[] = [];
  private readonly missileList: Missile[] = [];
  private readonly sparks: Spark[] = [];
  private readonly drones: Drone[] = [];
  /** Recent player positions, for the drones' late reactions. */
  private readonly playerHistory: PlayerSample[] = [];
  /** Game time for the drones, seconds. */
  private droneClock = 0;
  /** Other players firing their guns right now, by id. */
  private readonly remoteFiring = new Map<string, number>();
  /** Destroyed players waiting to respawn: id → seconds left (for hiding their ship). */
  private readonly destroyed = new Map<string, number>();
  private readonly kills = new Map<string, number>();
  private readonly deaths = new Map<string, number>();
  private readonly names = new Map<string, string>();
  private message = '';
  private messageUntil = 0;
  private hitFlash = 0;
  /** Doubles: world positions are millions of metres (see Planet). */
  private readonly matrix = new Float64Array(16) as unknown as mat4;

  Update(ctx: ModeContext, input: InputState, dt: number) {
    const ship = ctx.Ship;
    const alone = !ctx.Session;
    this.names.set(ctx.MyId, ctx.Session?.LocalGamers[0]?.Gamertag ?? 'You');
    for (const contact of ctx.PlayerContacts())
      this.names.set(contact.Id, contact.Name);

    // Drones only when playing alone: nothing about them needs sending.
    if (alone && this.drones.length === 0)
      this.spawnDrones(ship);
    if (!alone && this.drones.length)
      this.drones.length = 0;

    this.shield = Math.max(0, this.shield - dt);
    this.hitFlash = Math.max(0, this.hitFlash - dt);
    for (const [id, left] of this.destroyed)
      if (left - dt <= 0) this.destroyed.delete(id); else this.destroyed.set(id, left - dt);

    if (this.respawn > 0) {
      this.respawn -= dt;
      if (this.respawn <= 0) {
        ctx.ResetShip();
        this.health = MaxHealth;
        this.shield = SpawnShieldSeconds;
      }
    } else {
      this.updateWeapons(ctx, input, dt);
    }

    // Missiles reload one at a time.
    if (this.missiles < MissileCapacity) {
      this.reload += dt;
      if (this.reload >= MissileReloadSeconds) {
        this.reload = 0;
        this.missiles++;
      }
    }

    // Other players' gunfire, for show.
    for (const [id, cooldown] of this.remoteFiring) {
      const shooter = ctx.PlayerContacts().find((c) => c.Id === id);
      let left = cooldown - dt;
      while (shooter && left <= 0) {
        this.addBullet(shooter.Position, shooter.Forward, shooter.Velocity, '');
        left += 1 / GunRate;
      }
      this.remoteFiring.set(id, left);
    }

    this.updateDrones(ctx, dt);
    this.updateBullets(ctx, dt);
    this.updateMissiles(ctx, dt);
    this.updateSparks(dt);
  }

  OnReset(ctx: ModeContext) {
    if (this.respawn > 0)
      return;
    ctx.ResetShip();
    this.health = MaxHealth;
    this.shield = SpawnShieldSeconds;
    this.bullets.length = 0;
    this.missileList.length = 0;
  }

  ExtraContacts(): Contact[] {
    return this.drones.filter((d) => d.Respawn <= 0).map((d) => ({
      Id: d.Id,
      Name: 'Drone',
      Position: d.Ship.Position,
      Velocity: vec3.scale(vec3.create(), d.Ship.Forward, d.Ship.Speed),
      Forward: d.Ship.Forward,
    }));
  }

  IsShipHidden(id: string) {
    return this.destroyed.has(id);
  }

  Buttons(ctx: ModeContext, hint: (key: string) => string): OnScreenButton[] {
    if (this.respawn > 0 || !ctx.Targeting.IsLocked || this.missiles === 0)
      return [];
    return [{ label: `Missile${hint('G')}`, onPress: () => this.launchMissile(ctx) }];
  }

  // ---- Weapons ----

  private updateWeapons(ctx: ModeContext, input: InputState, dt: number) {
    const ship = ctx.Ship;
    let wantFire = input.IsKeyDown('KeyF') || !!input.GamePad?.buttons[Buttons.A]?.pressed;
    if (ctx.IsTouch && !wantFire) {
      // No button to hold on a touch screen: fire at whatever is right in front.
      const target = ctx.Targeting.Contacts[0];
      wantFire = !!target && target.angleOff < AutoFireCone && target.range < AutoFireRange;
    }
    if (wantFire !== this.firing) {
      this.firing = wantFire;
      ctx.Send((w) => { w.WriteByte(Message.Guns); w.WriteBoolean(wantFire); });
    }
    this.gunCooldown -= dt;
    if (this.firing && this.gunCooldown <= 0) {
      this.gunCooldown += 1 / GunRate;
      const velocity = vec3.scale(vec3.create(), ship.Forward, ship.Speed);
      this.addBullet(ship.Position, ship.Forward, velocity, ctx.MyId);
    }
    if (this.gunCooldown < 0)
      this.gunCooldown = 0;

    if (input.IsNewPress('KeyG', Buttons.B))
      this.launchMissile(ctx);
  }

  private launchMissile(ctx: ModeContext) {
    const target = ctx.Targeting.Target;
    if (this.respawn > 0 || !ctx.Targeting.IsLocked || !target || this.missiles === 0)
      return;
    this.missiles--;
    const ship = ctx.Ship;
    this.missileList.push({
      Position: vec3.scaleAndAdd(Position(), ship.Position, ship.ShipUp, -1.5),
      Velocity: vec3.scale(vec3.create(), ship.Forward, ship.Speed + 40),
      Life: MissileLife, Owner: ctx.MyId, TargetId: target.contact.Id, Visual: false,
    });
    const targetId = target.contact.Id;
    ctx.Send((w) => { w.WriteByte(Message.Missile); w.WriteString(targetId); });
    this.flash('Fox two');
  }

  private addBullet(position: ReadonlyVec3, forward: ReadonlyVec3, shipVelocity: ReadonlyVec3, owner: string) {
    const velocity = vec3.scaleAndAdd(vec3.create(), shipVelocity, forward, GunSpeed);
    this.bullets.push({ Position: vec3.scaleAndAdd(Position(), position, forward, 6), Velocity: velocity, Life: GunLife, Owner: owner });
  }

  /** Where everything that can be hit is: other players and drones (not destroyed ones). */
  private targets(ctx: ModeContext) {
    const list: { Id: string, Position: ReadonlyVec3 }[] = [];
    for (const c of ctx.PlayerContacts())
      if (!this.destroyed.has(c.Id))
        list.push({ Id: c.Id, Position: c.Position });
    for (const d of this.drones)
      if (d.Respawn <= 0)
        list.push({ Id: d.Id, Position: d.Ship.Position });
    return list;
  }

  private updateBullets(ctx: ModeContext, dt: number) {
    const myId = ctx.MyId;
    const targets = this.targets(ctx);
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      const from = Position(b.Position[0], b.Position[1], b.Position[2]);
      vec3.scaleAndAdd(b.Position, b.Position, b.Velocity, dt);
      b.Life -= dt;
      let gone = b.Life <= 0 || HeightAboveGround(b.Position) < 0;
      if (!gone && b.Owner === myId) {
        // Our own rounds: check them against everyone else.
        const hit = targets.find((t) => SegmentDistance(from, b.Position, t.Position) < HitRadius);
        if (hit) {
          gone = true;
          this.dealDamage(ctx, hit.Id, GunDamage, hit.Position);
        }
      } else if (!gone && b.Owner.startsWith('drone') && this.respawn <= 0) {
        // A drone's rounds against us.
        if (SegmentDistance(from, b.Position, ctx.Ship.Position) < HitRadius) {
          gone = true;
          this.takeDamage(ctx, DroneGunDamage, b.Owner);
        }
      }
      if (gone)
        this.bullets.splice(i, 1);
    }
  }

  private updateMissiles(ctx: ModeContext, dt: number) {
    const targets = this.targets(ctx);
    for (let i = this.missileList.length - 1; i >= 0; i--) {
      const m = this.missileList[i];
      const targetPosition = m.TargetId === ctx.MyId ? ctx.Ship.Position : targets.find((t) => t.Id === m.TargetId)?.Position;
      // Pursuit: turn towards the target at a limited rate.
      const speed = Math.min(vec3.length(m.Velocity) + 120 * dt, MissileSpeed + 80);
      const heading = vec3.normalize(vec3.create(), m.Velocity);
      if (targetPosition) {
        const wanted = vec3.normalize(vec3.create(), vec3.sub(vec3.create(), targetPosition, m.Position));
        const angle = Math.acos(Math.min(1, Math.max(-1, vec3.dot(heading, wanted))));
        const t = angle > 1e-4 ? Math.min(1, MissileTurnRate * dt / angle) : 1;
        vec3.normalize(heading, vec3.lerp(heading, heading, wanted, t));
      }
      vec3.scale(m.Velocity, heading, speed);
      const from = Position(m.Position[0], m.Position[1], m.Position[2]);
      vec3.scaleAndAdd(m.Position, m.Position, m.Velocity, dt);
      m.Life -= dt;
      // Smoke trail.
      if (Math.random() < 0.35)
        this.sparks.push({ Position: Position(m.Position[0], m.Position[1], m.Position[2]), Velocity: vec3.create(), Age: 0, Life: 1.2, Size: 1.4, Color: [0.75, 0.75, 0.78, 1] });

      let gone = m.Life <= 0 || HeightAboveGround(m.Position) < 0;
      if (!gone && targetPosition && SegmentDistance(from, m.Position, targetPosition) < MissileHitRadius) {
        gone = true;
        if (!m.Visual)
          this.dealDamage(ctx, m.TargetId, MissileDamage, targetPosition);
        else
          this.explode(targetPosition, 0.6);
      }
      if (gone) {
        if (m.Life <= 0 || !targetPosition)
          this.explode(m.Position, 0.4);
        this.missileList.splice(i, 1);
      }
    }
  }

  /** Our shot hit `id`: drones take it here, players are told. */
  private dealDamage(ctx: ModeContext, id: string, damage: number, at: ReadonlyVec3) {
    this.explode(at, damage > 20 ? 1 : 0.25);
    const drone = this.drones.find((d) => d.Id === id);
    if (drone) {
      drone.Health -= damage;
      if (drone.Health <= 0) {
        drone.Respawn = DroneRespawnSeconds;
        this.explode(drone.Ship.Position, 1.5);
        this.score(ctx.MyId, drone.Id);
        this.flash('Drone destroyed');
      }
      return;
    }
    ctx.Send((w) => { w.WriteByte(Message.Hit); w.WriteString(id); w.WriteByte(damage); });
  }

  private takeDamage(ctx: ModeContext, damage: number, from: string) {
    if (this.respawn > 0 || this.shield > 0)
      return;
    this.health -= damage;
    this.hitFlash = 0.3;
    this.explode(ctx.Ship.Position, 0.2);
    if (this.health > 0)
      return;
    this.health = 0;
    this.respawn = RespawnSeconds;
    this.destroyed.set(ctx.MyId, RespawnSeconds);
    this.explode(ctx.Ship.Position, 1.6);
    this.score(from, ctx.MyId);
    this.flash(`Shot down by ${this.names.get(from) ?? 'a drone'}`);
    ctx.Send((w) => { w.WriteByte(Message.Died); w.WriteString(from); });
  }

  private score(killer: string, victim: string) {
    this.kills.set(killer, (this.kills.get(killer) ?? 0) + 1);
    this.deaths.set(victim, (this.deaths.get(victim) ?? 0) + 1);
  }

  OnMessage(ctx: ModeContext, reader: PacketReader, sender: NetworkGamer) {
    const shooter = ctx.PlayerContacts().find((c) => c.Id === sender.Id);
    switch (reader.ReadByte()) {
      case Message.Guns:
        if (reader.ReadBoolean()) this.remoteFiring.set(sender.Id, 0); else this.remoteFiring.delete(sender.Id);
        break;
      case Message.Missile: {
        const targetId = reader.ReadString();
        if (!shooter)
          break;
        this.missileList.push({
          Position: Position(shooter.Position[0], shooter.Position[1], shooter.Position[2]),
          Velocity: vec3.scaleAndAdd(vec3.create(), shooter.Velocity, shooter.Forward, 40),
          Life: MissileLife, Owner: sender.Id, TargetId: targetId, Visual: true,
        });
        if (targetId === ctx.MyId)
          this.flash('Missile!');
        break;
      }
      case Message.Hit: {
        const victim = reader.ReadString();
        const damage = reader.ReadByte();
        if (victim === ctx.MyId)
          this.takeDamage(ctx, damage, sender.Id);
        else {
          const position = ctx.PlayerContacts().find((c) => c.Id === victim)?.Position;
          if (position)
            this.explode(position, 0.25);
        }
        break;
      }
      case Message.Died: {
        const killer = reader.ReadString();
        this.score(killer, sender.Id);
        this.destroyed.set(sender.Id, RespawnSeconds);
        if (shooter)
          this.explode(shooter.Position, 1.6);
        if (killer === ctx.MyId)
          this.flash(`You shot down ${sender.Gamertag}`);
        break;
      }
    }
  }

  // ---- Drones ----

  private spawnDrones(player: Ship) {
    for (let i = 0; i < DroneCount; i++) {
      const drone: Drone = { Id: `drone-${i}`, Ship: new Ship(), Health: DroneHealth, Respawn: 0, GunCooldown: 4, Attacking: 0, Extending: 0 };
      // Drones never land: a slow pass over flat ground just skims it.
      drone.Ship.CanLand = false;
      this.placeDrone(drone, player, i);
      this.drones.push(drone);
    }
  }

  /** Somewhere ahead of the player, at a distance, heading back across its path. */
  private placeDrone(drone: Drone, player: Ship, index: number) {
    // Ahead of the player, on headings spread either side, at its height or 80 m up.
    const angle = player.Yaw + (index - 1) * 0.7 + (Math.random() - 0.5) * 0.4;
    const distance = 2000 + Math.random() * 800;
    const { north, east } = LocalFrame(player.Position);
    const position = Position(player.Position[0], player.Position[1], player.Position[2]);
    vec3.scaleAndAdd(position, position, north, Math.cos(angle) * distance);
    vec3.scaleAndAdd(position, position, east, -Math.sin(angle) * distance);
    SetHeightAboveGround(position, Math.max(player.Altitude, 80));
    drone.Ship.SetLevelFlight(position, angle + Math.PI + (Math.random() - 0.5), 90);
    drone.Health = DroneHealth;
    drone.GunCooldown = 4;
    drone.Attacking = 0;
    drone.Extending = 0;
  }

  /** Where the player was DroneReactionSeconds ago (the drones' view of it), from recent samples. */
  private playerAsSeenByDrones(player: Ship): PlayerSample {
    const now = this.droneClock;
    this.playerHistory.push({ Time: now, Position: Position(player.Position[0], player.Position[1], player.Position[2]), Velocity: vec3.scale(vec3.create(), player.Forward, player.Speed) });
    while (this.playerHistory.length > 2 && this.playerHistory[1].Time <= now - DroneReactionSeconds)
      this.playerHistory.shift();
    const seen = this.playerHistory[0];
    // Carried on along its old heading to now: what a drone would guess.
    const age = Math.max(0, now - seen.Time);
    return { Time: now, Position: vec3.scaleAndAdd(Position(), seen.Position, seen.Velocity, age), Velocity: seen.Velocity };
  }

  private updateDrones(ctx: ModeContext, dt: number) {
    const player = ctx.Ship;
    if (this.drones.length === 0)
      return;
    this.droneClock += dt;
    const seen = this.playerAsSeenByDrones(player);
    for (const drone of this.drones) {
      if (drone.Respawn > 0) {
        drone.Respawn -= dt;
        if (drone.Respawn <= 0)
          this.placeDrone(drone, player, Number(drone.Id.slice(6)));
        continue;
      }
      const ship = drone.Ship;
      const toPlayer = vec3.sub(vec3.create(), seen.Position, ship.Position);
      const distance = vec3.length(toPlayer);

      // Break off after a long chase or when about to collide; then come round again.
      if (drone.Extending > 0) {
        drone.Extending -= dt;
        if (drone.Extending <= 0)
          drone.Attacking = 0;
      } else {
        drone.Attacking += dt;
        if (drone.Attacking > DroneAttackSeconds || distance < DroneBreakOffDistance)
          drone.Extending = DroneExtendSeconds;
      }

      // Attacking: aim where the player will be when the rounds get there
      // (as far as the drone knows). Extending: fly away from the player.
      const aim = vec3.scaleAndAdd(Position(), seen.Position, seen.Velocity, distance / (GunSpeed + ship.Speed));
      const toAim = vec3.normalize(vec3.create(), vec3.sub(vec3.create(), aim, ship.Position));
      if (drone.Extending > 0)
        vec3.negate(toAim, toAim);
      // Steer in the drone's own frame (it can be upside down): turn towards
      // the aim point's side, pitch towards its height; never at full stick.
      const sideways = vec3.dot(toAim, ship.ShipRight), upwards = vec3.dot(toAim, ship.ShipUp);
      const behind = vec3.dot(toAim, ship.Forward) < 0;
      const limit = (v: number) => Math.max(-DroneMaxSteer, Math.min(DroneMaxSteer, v));
      const steer = vec2.fromValues(limit(behind ? Math.sign(sideways) || 1 : sideways * 3), limit(upwards * 3));
      // Don't fly into hills: climb.
      if (ship.Altitude < 50) {
        steer[1] = vec3.dot(ship.ShipUp, UpAt(ship.Position)) >= 0 ? 1 : -1;
        steer[0] = 0;
      }
      // Close in: hold the player's speed (as last seen), a little more further off.
      const matching = Ship.CruiseThrottle(ship.Position, vec3.length(seen.Velocity));
      const throttle = drone.Extending > 0 || distance > 600 ? 1 : Math.min(1, distance < 250 ? matching : matching * 1.5 + 0.05);
      ship.Update({ Steer: steer, Throttle: throttle }, dt, false);
      // Slower than the player can go, so it can be outrun.
      ship.Speed = Math.min(ship.Speed, TopSpeedAt(HeightAboveSea(ship.Position)) * DroneSpeedFraction);

      // Fire when the player (as it sees it) is near the nose and in range; a little wild.
      drone.GunCooldown -= dt;
      const angleOff = Math.acos(Math.min(1, Math.max(-1, vec3.dot(ship.Forward, toAim))));
      if (drone.Extending <= 0 && drone.GunCooldown <= 0 && angleOff < DroneAimCone && distance < 600 && this.respawn <= 0 && this.shield <= 0) {
        drone.GunCooldown = DroneGunInterval;
        const spread = vec3.fromValues((Math.random() - 0.5) * 0.04, (Math.random() - 0.5) * 0.04, (Math.random() - 0.5) * 0.04);
        const forward = vec3.normalize(vec3.create(), vec3.add(vec3.create(), ship.Forward, spread));
        this.addBullet(ship.Position, forward, vec3.scale(vec3.create(), ship.Forward, ship.Speed), drone.Id);
      }
    }
  }

  // ---- Effects ----

  private explode(at: ReadonlyVec3, size: number) {
    const count = Math.round(4 + size * 12);
    for (let i = 0; i < count; i++) {
      const direction = vec3.normalize(vec3.create(), [Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5]);
      const hot = Math.random();
      this.sparks.push({
        Position: Position(at[0], at[1], at[2]),
        Velocity: vec3.scale(direction, direction, (10 + Math.random() * 30) * size),
        Age: 0, Life: 0.5 + Math.random() * size,
        Size: (1 + Math.random() * 2) * size,
        Color: hot > 0.4 ? [1, 0.6 + hot * 0.3, 0.2, 1] : [0.35, 0.33, 0.32, 1],
      });
    }
  }

  private updateSparks(dt: number) {
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.Age += dt;
      if (s.Age >= s.Life) {
        this.sparks.splice(i, 1);
        continue;
      }
      vec3.scaleAndAdd(s.Position, s.Position, s.Velocity, dt);
      vec3.scale(s.Velocity, s.Velocity, Math.max(0, 1 - dt * 2));
    }
    // Each spark is a draw call: keep it cheap however much is going on.
    if (this.sparks.length > MaxSparks)
      this.sparks.splice(0, this.sparks.length - MaxSparks);
  }

  private flash(text: string) {
    this.message = text;
    this.messageUntil = performance.now() + 2500;
  }

  // ---- Drawing ----

  Draw3D(ctx: ModeContext) {
    const m = this.matrix;
    for (const drone of this.drones)
      if (drone.Respawn <= 0)
        ctx.DrawShip(drone.Ship.GetWorldMatrix(m, [0, 0, 0]), [0.75, 0.2, 0.2, 1], { throttle: drone.Ship.Throttle, landed: drone.Ship.Landed, steer: drone.Ship.SmoothedSteer, thrusters: drone.Ship.ThrusterShare });
    for (const b of this.bullets)
      ctx.DrawMesh(ctx.Meshes.Cube, Stretched(m, b.Position, b.Velocity, 0.35, 9), [1, 0.9, 0.45, 1], true);
    for (const missile of this.missileList) {
      ctx.DrawMesh(ctx.Meshes.Cube, Stretched(m, missile.Position, missile.Velocity, 0.5, 3), [0.9, 0.9, 0.92, 1], false);
      const tail = vec3.scaleAndAdd(Position(), missile.Position, vec3.normalize(vec3.create(), missile.Velocity), -1.8);
      ctx.DrawMesh(ctx.Meshes.Sphere, mat4.fromRotationTranslationScale(m, [0, 0, 0, 1], tail, [0.9, 0.9, 0.9]), [1, 0.7, 0.3, 1], true);
    }
    for (const s of this.sparks) {
      const fade = 1 - s.Age / s.Life;
      const size = s.Size * (0.6 + 0.4 * fade);
      const color: Color = [s.Color[0] * fade, s.Color[1] * fade, s.Color[2] * fade, 1];
      ctx.DrawMesh(ctx.Meshes.Sphere, mat4.fromRotationTranslationScale(m, [0, 0, 0, 1], s.Position, [size, size, size]), color, true);
    }
  }

  DrawHud(ctx: ModeContext) {
    const right = ctx.ScreenWidth - 330;
    // Health bar, in text blocks so it needs no textures.
    const bars = Math.ceil(this.health / 10);
    const healthColor: Color = this.health > 50 ? [0.4, 1, 0.5, 1] : this.health > 25 ? [1, 0.85, 0.2, 1] : [1, 0.3, 0.25, 1];
    ctx.DrawText(`HULL ${'|'.repeat(bars)}${'.'.repeat(10 - bars)}`, [right, 100], 0.65, healthColor);
    ctx.DrawText(`MSL ${'*'.repeat(this.missiles)}${'-'.repeat(MissileCapacity - this.missiles)}`, [right, 130], 0.65);
    // Scores, best first.
    const ids = new Set([...this.kills.keys(), ...this.deaths.keys(), ctx.MyId, ...ctx.PlayerContacts().map((c) => c.Id)]);
    const rows = [...ids].filter((id) => !id.startsWith('drone'))
      .map((id) => ({ id, kills: this.kills.get(id) ?? 0, deaths: this.deaths.get(id) ?? 0 }))
      .sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
    let y = 168;
    for (const row of rows) {
      const name = row.id === ctx.MyId ? 'You' : this.names.get(row.id) ?? 'Player';
      ctx.DrawText(`${row.kills} / ${row.deaths}  ${name}`, [right, y], 0.5, row.id === ctx.MyId ? [1, 1, 0.6, 1] : undefined);
      y += 24;
    }

    // Missiles coming for us.
    if (this.missileList.some((m) => m.TargetId === ctx.MyId) && Math.floor(performance.now() / 250) % 2 === 0)
      this.centreText(ctx, 'MISSILE', ctx.ScreenHeight * 0.22, 1, [1, 0.25, 0.2, 1]);
    if (this.respawn > 0)
      this.centreText(ctx, `Respawning in ${Math.ceil(this.respawn)}`, ctx.ScreenHeight * 0.42, 1);
    else if (this.hitFlash > 0)
      this.centreText(ctx, 'HIT', ctx.ScreenHeight * 0.42, 0.9, [1, 0.35, 0.3, 1]);
    if (performance.now() < this.messageUntil)
      this.centreText(ctx, this.message, ctx.ScreenHeight * 0.3, 0.9);
  }

  private centreText(ctx: ModeContext, text: string, y: number, scale: number, color?: Color) {
    const width = ctx.Font.MeasureString(text)[0] * scale;
    ctx.DrawText(text, [(ctx.ScreenWidth - width) / 2, y], scale, color);
  }
}

/** Closest distance from `point` to the segment `a`–`b`. */
function SegmentDistance(a: ReadonlyVec3, b: ReadonlyVec3, point: ReadonlyVec3) {
  const ab = vec3.sub(vec3.create(), b, a);
  const lengthSquared = vec3.dot(ab, ab);
  const t = lengthSquared > 0 ? Math.max(0, Math.min(1, vec3.dot(vec3.sub(vec3.create(), point, a), ab) / lengthSquared)) : 0;
  return vec3.distance(vec3.scaleAndAdd(Position(), a, ab, t), point);
}
