import { mat4, quat, vec2, vec3, type ReadonlyQuat, type ReadonlyVec2, type ReadonlyVec3 } from "gl-matrix";
import {
  Attitude, AttitudeFrom, Body, BodyRadius, CarryWithSky, HasGround, type SkyFrame, BodyAt, DistanceFrom, EarthHeightAboveSea, GravityAt, HeadingAt, HeightAboveGround, HeightAboveSea,
  IsUnderWater, LandHeightBelow, LevelAttitude, LocalFrame, MoveOverPlanet, PointOnMap, Position, SetHeightAboveGround,
  TurnBetween, UpAt, UpFrom,
} from "./Planet";
import { AirDensity as AirDensityOn } from "./Atmosphere";
import { Bodies, EarthIndex } from "./Bodies";

/** Speed below which steering on the ground starts to lose bite, metres per second. */
export const MinSpeed = 15;
/** Top speed in air as dense as Earth's at the sea; thinner air allows more, thicker less (see AirTopSpeed). */
export const MaxSpeed = 220;
/** Closest the ship's centre may get to the ground in flight, in metres (room for a fin's tip, banked). */
const Clearance = 3.5;
/** How far the skids reach below the ship's centre (ShipModel's), metres: landed, it stands on them. */
const SkidDepth = 0.93;
/** Where the skids touch the ground: across (towards the right) and along (towards the nose) from the centre, metres. */
const SkidPoints: [number, number][] = [[0, 2.6], [-1, -1.9], [1, -1.9]];
/** How fast a ship that's touched down settles onto its skids, metres per second. */
const SettleRate = 3;
/** How fast the lowest it may fly rises back to Clearance after lifting off, metres per second. */
const LiftOffClimb = 2;
/** Fastest the nose can swing at full stick, radians per second, by the air over the body (its flaps and fins): see MaxLoad. */
const TurnRate = 0.95;
/** Most the hull's lift may pull, in g: the turn's limit at speed (a small, stiff craft's). */
const MaxLoad = 8;
/**
 * Swinging the nose with the thrusters (the reaction control quads),
 * radians per second at full stick: wherever the air is too thin for the
 * hull to push on (see ThrusterAir). Brisk: a small, light craft.
 */
const ThrusterRate = 0.8;
/**
 * Swinging the nose by swivelling the engines (thrust vectoring), radians
 * per second at full stick and full throttle (less with less): it works at
 * any speed, in the air or out of it, as long as the engines are pushing.
 */
const GimbalRate = 0.55;
/** The air's density (against Earth's at the sea) below which the thrusters start to take over: on Earth, about 33 km up; on Mars, at its ground. */
const ThrusterAir = 0.02;
/** Steepest the ship banks into a turn, radians (it banks as a turn that tight needs: see Update). */
const MaxBank = 1.4;
/**
 * How much speed pulling g costs (induced drag): a lifting body's lift
 * costs it far more drag than wings would (a lift to drag ratio of about
 * 3.6, as NASA's HL-20, against a fighter's 8 or more), so hard turns in
 * the air bleed speed fast: at corner speed and MaxLoad, about 45 m/s².
 */
const InducedDrag = 5500;
/** Thrust at full throttle near the ground, metres per second²; drag balances it at top speed. */
const Acceleration = 32;
/** Pulls the nose down and the ship back along a climb, metres per second². */
const Gravity = 9.8;
/** Below this speed the hull's lift stops holding the nose up: it sinks, and the ship dives to gather speed (a lifting body needs more speed than wings). */
export const StallSpeed = 38;
/** How fast a fully stalled ship drops, metres per second (the wings' lift falls with speed squared below the stall). */
const StallSink = 15;
/** How fast the nose drops at a full stall, radians per second. */
const StallPitchRate = 0.9;
/** Airbrakes fully out multiply drag by this much more. */
const AirBrakeDrag = 3;
/**
 * Flying sideways or tail first through the air (the nose off the way the
 * ship's going) multiplies drag by up to this much more (times the angle's
 * sine squared): the hull's side and back, broad and blunt, against its
 * streamlined nose.
 */
const BroadsideDrag = 6;
/**
 * The angle between the nose and the way the ship's going (radians, as its
 * sine) at which the hull's lift turns its path as hard as it can: less
 * off the nose, less lift; flying sideways or backwards, none either.
 */
const FullLiftAngle = 0.05;
/** How quickly the ship rolls back upright when the stick is let go, radians per second. */
const LevelRate = 1.2;
/** Touching down at or below this speed (m/s) lands; faster is a bounce (or, landing for fuel, a crash). */
export const SafeLandingSpeed = 48;
/** Steepest ground (1 - normal's up part) a ship can land on. */
export const MaxLandingSlope = 0.12;
/**
 * Coming down faster than this (metres per second) at touchdown is a
 * dive, not a landing: whichever way the nose points (with no air to hold
 * it up, the ship comes down where it's pointed).
 */
const MaxTouchdownSink = 15;
/** Rolling resistance on the ground, metres per second² (as well as the air's drag). */
const RollingResistance = 0.5;
/** With the throttle closed on the ground, the brakes come on this hard by themselves (released as soon as it opens), metres per second². */
const AutoBrake = 5;
/** The wheel brakes, fully on (the airbrake pulled all the way back), metres per second². */
const WheelBrake = 14;
/** On the takeoff roll, the ship lifts off at this many times the stall speed there (StallSpeedAt): comfortably above it. */
const RotateMargin = 1.15;
/** For this long after lifting off, meeting the ground (rising ahead) pulls the ship up instead of landing it again, seconds. */
const LiftOffGrace = 2;
/** Below the stall, the stick's pitch and turn are this fraction of full at the least, with the engines idle (none of the hull's bite: the thrusters' little). */
const MinControl = 0.15;
/** Steering while rolling, radians per second at full stick. */
const TaxiTurnRate = 0.6;

/** Top speed out in space: about orbital speed, metres per second. */
const SpaceSpeed = 8000;
/**
 * Far out, top speed is the distance to the nearest surface (any body's)
 * over this many seconds, so the 384,000 km to the moon takes a few
 * minutes, and the billions of kilometres to the other planets not many
 * more: the ship speeds up as it leaves one and slows as it nears the
 * other, all by itself.
 */
const CruiseTime = 10;
/** Past SpaceSpeed, the engines gain this much push per metre per second of top speed: about this many seconds to reach it. */
const CruiseAcceleration = 8;
/**
 * The fastest the ship ever goes, metres per second: about the most it
 * reaches halfway to Neptune (a hundred times light's speed: this is a
 * game), and a limit for a ship that misses where it was going.
 */
const CruiseSpeed = 30_000_000_000;
/**
 * Up to this high above the body it's near (metres), level flight follows
 * the curve of the ground, as in the air; fading out by five times as high,
 * where the ship flies straight on, as in space.
 */
const FollowCurveTo = 40_000;

/** Earth's air at the sea, kg/m³: the air the ship's flying is set for (MaxSpeed, StallSpeed). */
const SeaLevelAir = AirDensityOn(EarthIndex, 0);

/**
 * The air's density where the ship is, against Earth's at the sea: the air
 * of the body it's by (Bodies.ts's atmosphere: as thick as it is there,
 * thinning with height as it does), none where there's none. What drag, the
 * hull's lift and the heat coming in go by.
 */
function AirDensity(position: ReadonlyVec3) {
  const body = BodyAt(position);
  const height = body === Body.Earth ? EarthHeightAboveSea(position) : HeightAboveSea(position);
  return AirDensityOn(body, height) / SeaLevelAir;
}

/**
 * Top speed in the air where the ship is: drag goes as the air's density
 * and speed squared, so MaxSpeed in air as dense as Earth's at the sea,
 * faster as it thins, up to SpaceSpeed (on Earth, by about 55 km; with no
 * air at all, anywhere).
 */
export function AirTopSpeed(position: ReadonlyVec3) {
  const air = AirDensity(position);
  return air * SpaceSpeed * SpaceSpeed > MaxSpeed * MaxSpeed ? MaxSpeed / Math.sqrt(air) : SpaceSpeed;
}

/**
 * Top speed where the ship is: in a body's air, AirTopSpeed; out of it,
 * SpaceSpeed, and far from every body, faster the further from the nearest
 * surface (CruiseTime).
 */
export function TopSpeedHere(position: ReadonlyVec3) {
  // (In air, the air's: it holds the ship back however far the ground is. It's SpaceSpeed where the air ends, as far out the cruise takes over.)
  const air = AirTopSpeed(position);
  if (air < SpaceSpeed)
    return air;
  const body = BodyAt(position);
  const earth = EarthHeightAboveSea(position);
  // (By the body it's near, from its ground: its hills and craters go kilometres either side of its radius.)
  // (A giant's from its cloud tops: what's below them is only for crushing ships.)
  let nearest = body === Body.Earth ? earth : Math.min(earth, Math.max(0, HasGround(body) ? HeightAboveGround(position) : HeightAboveSea(position)));
  for (let i = 1; i < Bodies.length; i++)
    if (i !== body)
      nearest = Math.min(nearest, DistanceFrom(i, position) - BodyRadius(i));
  return Math.max(SpaceSpeed, Math.min(CruiseSpeed, nearest / CruiseTime));
}

/**
 * The speed below which the hull's lift can't hold the ship up where it
 * is: lift goes as the air's density and speed squared, against the body's
 * gravity, so StallSpeed in Earth's air at the sea, slower in thicker air
 * or weaker gravity. Where the air's too thin for that to be any slower,
 * StallSpeed still: the engines and thrusters hold the ship up the rest
 * of the way (StallAir).
 */
function StallSpeedAt(position: ReadonlyVec3) {
  const gravity = GravityAt(position) / Gravity;
  return StallSpeed * Math.sqrt(gravity / Math.max(AirDensity(position), gravity));
}

/**
 * How hot the air flowing over the ship makes its nose and belly (0 none,
 * about 1 coming in from space): as convective heating goes, with the
 * square root of the air's density and the speed cubed. Nothing near the
 * ground at the speeds flown there; only fast in thin air, coming back in.
 */
export function ReentryHeat(position: ReadonlyVec3, speed: number) {
  return Math.min(1.5, Math.sqrt(AirDensity(position)) * (speed / 2500) ** 3);
}

/** How much the air holds the ship up when it's too slow (0..1): fully in thick air; where there's too little for the hull to bite, the thrusters hold it. */
function StallAir(position: ReadonlyVec3) {
  return Math.min(1, AirDensity(position) / ThrusterAir);
}

export interface ShipInput {
  /** Stick: X turns (right positive), Y pitches the nose up (up positive); -1..1. */
  Steer: ReadonlyVec2;
  /**
   * Engine power, 0 (idle) to 1 (full); below 0, idle with the airbrakes
   * out (-1 fully). Power is held against drag and gravity, so throttling
   * back slows the ship down, quicker the faster it's going.
   */
  Throttle: number;
}

/**
 * A flight model on the planet: the ship has a velocity (Moving at Speed).
 * The engines push along the nose, drag holds it back against the way it's
 * going, and in the air the hull's lift turns its path towards the nose,
 * as hard as the air over it allows (Ship.SwingRates' wingRate): so in
 * thick air it flies where it points, and out of it, only the engines
 * change where it goes (turned round, they slow it). The stick turns it
 * about its own axes, so there are no angle limits: loops,
 * rolls over the top and straight up are all possible, and there's no
 * ceiling. "Up" is away from the planet's centre, and the ship's attitude is
 * carried round with it as it travels, so level flight follows the curve of
 * the planet. Let go and it rolls back upright. It can't go below the ground.
 * The camera follows from behind and above, turning with the ship.
 *
 * Positions are doubles (see Planet).
 */
export default class Ship {
  readonly Position = Position();
  /** Which way the ship points, without the visual lean (Bank). */
  readonly Attitude = Attitude();
  /** Visual lean into turns, about the ship's own forward axis. */
  Bank = 0;
  /** How fast it's going, metres per second (along Moving). */
  Speed = 60;
  /** Which way it's going (a unit vector): along the nose in the air (see Update), not always out of it. */
  readonly Moving = vec3.fromValues(0, 0, -1);
  /**
   * On the ground: rolling to a stop after touching down (Speed falls to 0),
   * then staying put until the throttle opens to take off. Part of the
   * flight state, so other players' predictions of a landed ship match.
   */
  Landed = false;
  /** How far the hull's sunk onto its skids' springs, metres (drawn only: see springSkids). */
  Compression = 0;
  private compressionRate = 0;
  /** Whether a gentle touchdown lands it (see CanLandHere); drones don't. */
  CanLand = true;
  /** Whether the last Update had to hold the ship up off the ground (it touched down). */
  TouchedGround = false;
  /** Whether it's gone down through a giant's clouds to CrushDepth: for the game to deal with (and clear). */
  Crushed = false;
  /** How fast it came down in the last Update, metres per second (up: negative). */
  private sinkRate = 0;
  /** Seconds since the ship last lifted off the ground. */
  private sinceLiftOff = Infinity;
  /** The ship's height above the ground when it last lifted off (see flightFloor). */
  private liftOffHeight = Clearance;
  /** The throttle of the last Update's input. */
  Throttle = 0;
  /** How much of the last Update's turning the thrusters did (0..1): for drawing them firing (with SmoothedSteer). */
  ThrusterShare = 0;

  readonly CameraPosition = Position();
  readonly CameraTarget = Position();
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

  /**
   * Back to the start, flying level above land near the origin, heading north.
   * @param slot Which starting place: players in a session each get their
   * own (their join order), side by side, so they don't start inside each other.
   */
  Reset(slot = 0) {
    const [landX, z] = Ship.FindLandNear(0, 0);
    // Slots alternate right and left of the first: 0, +40 m, -40 m, +80 m...
    const x = landX + Math.ceil(slot / 2) * (slot % 2 ? 40 : -40);
    // Start a little south of the land, heading towards it, 70 m above the higher of the two.
    const start = PointOnMap(x, z + 300, 0);
    const climb = Math.max(0, LandHeightBelow(PointOnMap(x, z, 0)) - LandHeightBelow(start));
    SetHeightAboveGround(start, 70 + climb);
    vec3.copy(this.Position, start);
    LevelAttitude(this.Position, 0, this.Attitude);
    this.goAlongNose();
    this.Bank = 0;
    this.Speed = 60;
    this.Landed = false;
    vec2.zero(this.SmoothedSteer);
    this.updateOrientation();
    this.snapCamera();
  }

  /** Moves the ship to `position` and sets it down there, the camera with it. */
  LandAt(position: ReadonlyVec3) {
    vec3.copy(this.Position, position);
    this.Land();
    this.snapCamera();
  }

  /** Sets the ship down where it is: stopped, on its heading, standing on its skids on the ground. */
  Land() {
    this.Landed = true;
    this.Speed = 0;
    const heading = this.Yaw;
    this.Bank = 0;
    vec2.zero(this.SmoothedSteer);
    const { attitude, centre } = this.onSkids(heading);
    quat.copy(this.Attitude, attitude);
    this.goAlongNose();
    vec3.copy(this.Position, centre);
    this.updateOrientation();
  }

  /**
   * Moves the ship to fly in formation with another, on the same heading
   * and speed: `side` metres to its right (negative for left) and 60 m
   * behind, where the camera shows the other ship ahead. Used to bring a
   * player who joins a session to the host.
   */
  PlaceBeside(position: ReadonlyVec3, heading: number, speed: number, side: number) {
    const { up, north, east } = LocalFrame(position);
    const forward = vec3.scale(vec3.create(), north, Math.cos(heading));
    vec3.scaleAndAdd(forward, forward, east, -Math.sin(heading));
    const right = vec3.cross(vec3.create(), forward, up);
    vec3.copy(this.Position, position);
    vec3.scaleAndAdd(this.Position, this.Position, right, side);
    vec3.scaleAndAdd(this.Position, this.Position, forward, -60);
    if (HeightAboveGround(this.Position) < 20)
      SetHeightAboveGround(this.Position, 20);
    LevelAttitude(this.Position, heading, this.Attitude);
    this.goAlongNose();
    this.Bank = 0;
    this.Speed = speed;
    this.Landed = false;
    vec2.zero(this.SmoothedSteer);
    this.updateOrientation();
    this.snapCamera();
  }

  /**
   * The closest map point (see Planet.PointOnMap) to (x, z) that's land with
   * some height to it, found by walking outwards in a spiral; (x, z) itself
   * if none is near.
   */
  static FindLandNear(x: number, z: number): [number, number] {
    for (let radius = 0; radius < 20000; radius += 150) {
      const steps = Math.max(1, Math.round(radius / 100));
      for (let i = 0; i < steps; i++) {
        const angle = (i / steps) * Math.PI * 2;
        const px = x + Math.cos(angle) * radius, pz = z + Math.sin(angle) * radius;
        if (LandHeightBelow(PointOnMap(px, pz, 0)) > 60)
          return [px, pz];
      }
    }
    return [x, z];
  }

  get Forward(): vec3 {
    return vec3.transformQuat(Position(), [0, 0, -1], this.Attitude);
  }

  /** Its velocity, metres per second. */
  get Velocity(): vec3 {
    return vec3.scale(vec3.create(), this.Moving, this.Speed);
  }

  /** Going the way the nose points (placed, or on the ground). */
  private goAlongNose() {
    vec3.transformQuat(this.Moving, [0, 0, -1], this.Attitude);
  }

  /** The ship's own up direction (not counting the visual lean). */
  get ShipUp(): vec3 {
    return vec3.transformQuat(Position(), [0, 1, 0], this.Attitude);
  }

  get ShipRight(): vec3 {
    return vec3.transformQuat(Position(), [1, 0, 0], this.Attitude);
  }

  /** Compass heading of the nose, radians (0 north, positive towards west). */
  get Yaw() {
    return HeadingAt(this.Position, this.Forward);
  }

  /** Nose above (+) or below (-) the horizon, radians. */
  get Pitch() {
    return Math.asin(Math.max(-1, Math.min(1, vec3.dot(this.Forward, UpAt(this.Position)))));
  }

  /** Height of the ship above the ground (or sea) below it. */
  /** How hot the air flowing over it makes it (ReentryHeat). */
  get Heat() {
    return ReentryHeat(this.Position, this.Speed);
  }

  get Altitude() {
    return HeightAboveGround(this.Position);
  }

  /**
   * Flies the ship for `dt` seconds with `input` held.
   * @param followCamera Whether to move the chase camera too; ships that are
   * only simulated (other players', network predictions) don't need it.
   */
  Update(input: ShipInput, dt: number, followCamera = true) {
    this.TouchedGround = false;
    this.springSkids(dt);
    this.Throttle = input.Throttle;
    if (this.Landed) {
      // On the ground: the throttle drives the takeoff roll; fast enough, the ship lifts off.
      this.rollOn(input, dt);
      if (this.Speed >= RotateMargin * StallSpeedAt(this.Position) && input.Throttle > 0) {
        this.Landed = false;
        this.sinceLiftOff = 0;
        quat.rotateX(this.Attitude, this.Attitude, 0.15);
        // Up off the skids (clear of the tail as the nose rises), then climbing on to flying height (flightFloor).
        this.liftOffHeight = HeightAboveGround(this.Position) + 0.6;
        SetHeightAboveGround(this.Position, this.liftOffHeight);
        this.updateOrientation();
      } else {
        if (followCamera)
          this.moveChaseCamera(Math.min(dt * 4, 1));
        return;
      }
    }
    // Ease the stick a little so digital keys don't jerk the ship.
    vec2.lerp(this.SmoothedSteer, this.SmoothedSteer, input.Steer, Math.min(dt * 8, 1));
    const [turn, climb] = this.SmoothedSteer;
    // How fast the nose can swing (full stick), and how many g that pulls.
    const { rate, wingRate, thrusterShare } = Ship.SwingRates(this.Position, this.Speed, input.Throttle);
    this.ThrusterShare = thrusterShare;

    // Turn about the ship's own axes: no limits on the angles, only on how fast.
    quat.rotateY(this.Attitude, this.Attitude, -turn * rate * dt);
    quat.rotateX(this.Attitude, this.Attitude, climb * rate * dt);
    // Stick let go: roll back upright (unless pointing nearly straight up or down).
    // (Far out, where nothing pulls, there's no upright to roll back to.)
    if (Math.abs(climb) < 0.05)
      this.rollTowardsUpright(LevelRate * Math.min(1, GravityAt(this.Position) / 0.5) * dt);
    quat.normalize(this.Attitude, this.Attitude);
    // Banked as a level turn that tight is (tan(bank) = the turn's g), eased.
    const bank = Math.max(-MaxBank, Math.min(MaxBank, Math.atan(turn * rate * this.Speed / Gravity)));
    this.Bank += (-bank - this.Bank) * Math.min(dt * 4, 1);

    // No floor on the speed: with the throttle closed and the airbrakes out
    // the ship slows until it stalls, then dives to gather speed again.
    const turned = this.flyOn(input.Throttle, wingRate, dt);
    // Pulling g costs speed (the hull's induced drag grows with the lift's
    // square, more so in thinner air): as hard as the lift turned the path.
    if (this.Speed > 1 && turned > 0) {
      const pull = turned / dt * this.Speed / Gravity;
      this.Speed = Math.max(0, this.Speed - InducedDrag * pull * pull / (AirDensity(this.Position) * this.Speed * this.Speed) * dt);
    }
    // Too slow to fly: the hull's lift (as speed squared) no longer holds the
    // nose up and it sinks below the horizon. Only just under the stall can
    // the stick (losing bite too) still hold it.
    const stallAir = StallAir(this.Position), stallSpeed = StallSpeedAt(this.Position);
    if (this.Speed < stallSpeed && stallAir > 0)
      this.sinkNose((1 - (this.Speed / stallSpeed) ** 2) * StallPitchRate * stallAir * dt);

    // Fly forward; then carry the attitude round by however much "up" has
    // turned on the way, so level flight stays level over the curve.
    // (Up from the same body both times: crossing from the planet's pull to
    // the moon's isn't a turn.) Out in space there's no level to keep: the
    // ship flies straight, and holds its attitude, so it goes where it points.
    const body = BodyAt(this.Position);
    const upBefore = UpFrom(body, this.Position);
    const heightBefore = DistanceFrom(body, this.Position);
    const follow = 1 - smoothstep(FollowCurveTo, FollowCurveTo * 5, DistanceFrom(body, this.Position) - BodyRadius(body));
    const straight = vec3.scaleAndAdd(Position(), this.Position, this.Moving, this.Speed * dt);
    MoveOverPlanet(this.Position, this.Moving, this.Speed * dt);
    if (follow < 1)
      vec3.lerp(this.Position, straight, this.Position, follow);
    // Stalled, the hull doesn't hold the ship up: it sinks below where the
    // nose points. With no air at all (by the other bodies), as slow, the
    // thrusters let it settle under the body's gravity, as a lander does:
    // gently, so it comes down by itself, more gently where that's weaker.
    const lift = Math.min(1, (this.Speed / stallSpeed) ** 2);
    const settle = AirDensity(this.Position) > 0 ? stallAir : Math.sqrt(GravityAt(this.Position) / Gravity);
    if (lift < 1)
      vec3.scaleAndAdd(this.Position, this.Position, upBefore, -(1 - lift) * StallSink * settle * dt);
    this.sinkRate = dt > 0 ? (heightBefore - DistanceFrom(body, this.Position)) / dt : 0;
    const upTurn = TurnBetween(upBefore, UpFrom(body, this.Position));
    if (follow < 1)
      quat.slerp(upTurn, Attitude(), upTurn, follow);
    quat.multiply(this.Attitude, upTurn, this.Attitude);
    quat.normalize(this.Attitude, this.Attitude);
    vec3.normalize(this.Moving, vec3.transformQuat(this.Moving, this.Moving, upTurn));
    this.updateOrientation();

    // Stay above the ground: land if this is a gentle touchdown on level,
    // dry ground; otherwise pull up instead of crashing. (Just after lifting
    // off, ground rising ahead only pulls the ship up: it isn't a touchdown.)
    this.sinceLiftOff += dt;
    const floor = this.flightFloor;
    if (HeightAboveGround(this.Position) < floor) {
      // Down through a giant's clouds to its crushing depth: lost (the game sends it back up).
      if (!HasGround(BodyAt(this.Position)))
        this.Crushed = true;
      SetHeightAboveGround(this.Position, floor);
      const liftingOff = this.sinceLiftOff < LiftOffGrace;
      this.TouchedGround = !liftingOff;
      if (!liftingOff && this.CanLandHere())
        this.touchDown();
      else
        this.pullUpTo(0.1);
    }

    if (followCamera)
      this.moveChaseCamera(Math.min(dt * 4, 1));
  }

  /**
   * The speed along the nose after `dt` seconds: thrust, less drag (which
   * grows with the square of speed and thins with height, so full throttle
   * in level flight just reaches TopSpeedHere), less gravity on a climb.
   */
  static SpeedAfter(position: ReadonlyVec3, forward: ReadonlyVec3, speed: number, throttle: number, dt: number) {
    const { thrust, drag } = Ship.Engines(position, throttle);
    const push = thrust - GravityAt(position) * vec3.dot(forward, UpAt(position));
    // Drag taken implicitly, so it's steady even when it's huge (dropping out of space into thick air).
    return Math.max(0, (speed + push * dt) / (1 + drag * speed * dt));
  }

  /**
   * At `position` with `throttle`: the engines' push (metres per second²)
   * and drag's factor (times speed squared: so full throttle along the nose
   * just reaches TopSpeedHere).
   */
  private static Engines(position: ReadonlyVec3, throttle: number) {
    const top = TopSpeedHere(position);
    // More push in thin air, but less than top speed grows: about 30 s to
    // full speed in space; and far out, enough to keep up as it grows.
    const full = Acceleration * Math.sqrt(Math.min(top, SpaceSpeed) / MaxSpeed) + Math.max(0, top - SpaceSpeed) / CruiseAcceleration;
    const brakes = Math.max(0, -throttle);
    return { thrust: full * Math.max(0, Math.min(1, throttle)), drag: full * (1 + brakes * AirBrakeDrag) / (top * top) };
  }

  /**
   * The velocity after `dt` seconds (Moving and Speed): the engines push
   * along the nose; drag holds it back (more flying sideways or tail first
   * through the air: BroadsideDrag); gravity slows a climb; and the hull's
   * lift turns the path towards the nose, by up to `wingRate` (radians per
   * second: none out of the air). How far the lift turned it, radians.
   */
  private flyOn(throttle: number, wingRate: number, dt: number) {
    const forward = this.Forward, moving = this.Moving;
    const { thrust, drag } = Ship.Engines(this.Position, throttle);
    const off = 1 - vec3.dot(forward, moving) ** 2;   // (the sine squared of the nose's angle off the path)
    const broadside = 1 + BroadsideDrag * off * Math.min(1, AirDensity(this.Position) / ThrusterAir);
    const climb = vec3.dot(moving, UpAt(this.Position));
    const velocity = vec3.scale(vec3.create(), moving, this.Speed - GravityAt(this.Position) * climb * dt);
    vec3.scaleAndAdd(velocity, velocity, forward, thrust * dt);
    const speed = vec3.length(velocity);
    if (speed < 1e-6) {
      vec3.copy(moving, forward);
      this.Speed = 0;
      return 0;
    }
    vec3.scale(moving, velocity, 1 / speed);
    // Drag taken implicitly, so it's steady even when it's huge (dropping out of space into thick air).
    this.Speed = speed / (1 + drag * broadside * speed * dt);
    // The lift: most just off the nose, none flying sideways or tail first.
    const axis = vec3.cross(vec3.create(), moving, forward), sine = vec3.length(axis);
    const angle = Math.atan2(sine, vec3.dot(moving, forward));
    const turned = Math.min(angle, wingRate * Math.min(1, sine / FullLiftAngle) * dt);
    if (turned <= 0 || sine < 1e-9)
      return 0;
    vec3.transformQuat(moving, moving, quat.setAxisAngle(quat.create(), vec3.scale(axis, axis, 1 / sine), turned));
    vec3.normalize(moving, moving);
    return turned;
  }

  /**
   * How fast the nose can swing at full stick at `speed` (radians per
   * second), and the part of that the hull's lift gives (`wingRate`).
   * The hull can pull as many g as the air over it allows (the lift goes
   * as speed squared and the air's density: 1 g at the stall, at sea
   * level), up to MaxLoad, so the turn is tightest at corner speed (where
   * those meet) and wider the faster the ship goes. Below the stall a
   * little bite is left. At any speed the engines, swivelling, turn it with
   * the throttle (`throttle`) open; in thin air the thrusters add to them;
   * `thrusterShare` is how much of the turn the thrusters give.
   */
  static SwingRates(position: ReadonlyVec3, speed: number, throttle = 0) {
    const air = AirDensity(position);
    const load = Math.min(MaxLoad, air * (speed / StallSpeed) ** 2);
    const wingRate = speed > 1 ? Math.min(TurnRate, load * Gravity / speed) : 0;
    // (The little bite left below the stall is within MaxLoad too: it's for slow flight.)
    const least = Math.min(MinControl * TurnRate, speed > 1 ? MaxLoad * Gravity / speed : Infinity);
    const gimbalRate = GimbalRate * Math.max(0, Math.min(1, throttle));
    const thrusterRate = ThrusterRate * Math.max(0, 1 - air / ThrusterAir);
    const powered = gimbalRate + thrusterRate;
    const rate = Math.max(wingRate, least, powered);
    const thrusterShare = powered > Math.max(wingRate, least) ? thrusterRate / powered : 0;
    return { rate, wingRate, thrusterShare };
  }

  /** The throttle that holds `speed` in level flight at `position`. */
  static CruiseThrottle(position: ReadonlyVec3, speed: number) {
    return Math.min(1, (speed / TopSpeedHere(position)) ** 2);
  }

  /**
   * Whether touching down now would be a landing: slow, not diving, on
   * dry ground level enough (as the ground under its three skids lies).
   */
  CanLandHere() {
    return this.CanLand && this.Speed <= SafeLandingSpeed
      && this.sinkRate <= MaxTouchdownSink
      && !IsUnderWater(this.Position, -0.5)
      && this.SkidSlope() <= MaxLandingSlope
      // (A giant's cloud tops hold the ship up, but aren't ground to land on.)
      && HasGround(BodyAt(this.Position));
  }

  /** How steep the ground under the ship's three skids is (1 - its plane's up part: see onSkids), on its heading. */
  SkidSlope() {
    return 1 - vec3.dot(this.onSkids(this.Yaw).up, UpAt(this.Position));
  }

  /** On the ground at speed: on its skids, on its heading, rolling on (see rollOn). */
  private touchDown() {
    // The skids take the landing: the hull sinks onto them and springs
    // back, more the faster it was coming down.
    const sink = Math.max(0, -vec3.dot(this.Moving, UpAt(this.Position))) * this.Speed;
    this.compressionRate = Math.min(2, 0.5 + sink);
    this.Landed = true;
    quat.copy(this.Attitude, this.onSkids(this.Yaw).attitude);
    this.goAlongNose();
    this.Bank = 0;
    vec2.zero(this.SmoothedSteer);
    this.updateOrientation();
  }

  /**
   * The ship standing on its skids, on a compass `heading`: the ground
   * under each of its three skids (SkidPoints), the plane through them
   * (three points always make one: so all three touch), and the ship lying
   * on it, nose along the heading, its centre SkidDepth above it. `up` is
   * the plane's (as the ship's up then is), `attitude` and `centre` the
   * ship's. (The ground's worked out under the skids where the last guess
   * put them, twice: tilted, they move a little across it.)
   */
  private onSkids(heading: number) {
    const level = LevelAttitude(this.Position, heading, quat.create());
    const forward = vec3.transformQuat(vec3.create(), [0, 0, -1], level);
    const up = UpAt(this.Position, vec3.create());
    const ground = SkidPoints.map(() => Position());
    const centre = Position();
    for (let pass = 0; pass < 2; pass++) {
      const right = vec3.normalize(vec3.create(), vec3.cross(vec3.create(), forward, up));
      SkidPoints.forEach(([across, along], k) => {
        const p = ground[k];
        vec3.copy(p, this.Position);
        vec3.scaleAndAdd(p, p, right, across);
        vec3.scaleAndAdd(p, p, forward, along);
        SetHeightAboveGround(p, 0);
      });
      const a = vec3.sub(vec3.create(), ground[1], ground[0]), b = vec3.sub(vec3.create(), ground[2], ground[0]);
      const normal = vec3.normalize(vec3.create(), vec3.cross(vec3.create(), a, b));
      const sky = UpAt(this.Position);
      if (vec3.dot(normal, sky) < 0)
        vec3.negate(normal, normal);
      vec3.copy(up, normal);
      // The nose along the heading, made to lie in the plane.
      const level = LevelAttitude(this.Position, heading, quat.create());
      vec3.transformQuat(forward, [0, 0, -1], level);
      vec3.normalize(forward, vec3.scaleAndAdd(forward, forward, up, -vec3.dot(forward, up)));
    }
    // The centre: from the skids' feet (their middle, less where it sits
    // from the centre), SkidDepth up from the plane.
    const right = vec3.normalize(vec3.create(), vec3.cross(vec3.create(), forward, up));
    const middle = [0, 1].map((k) => SkidPoints.reduce((sum, point) => sum + point[k], 0) / SkidPoints.length);
    for (let k = 0; k < 3; k++)
      centre[k] = (ground[0][k] + ground[1][k] + ground[2][k]) / 3 - right[k] * middle[0] - forward[k] * middle[1] + up[k] * SkidDepth;
    return { up, centre, attitude: AttitudeFrom(forward, up) };
  }

  /**
   * Landed: rolls along the ground, steered by the stick. The throttle
   * pushes it along (the takeoff roll); the air's drag and the wheels slow
   * it. With the throttle closed the brakes come on by themselves, and
   * pulling the airbrake back puts them on hard.
   */
  private rollOn(input: ShipInput, dt: number) {
    // (Landed, the attitude is level on the ground: Forward is along it.)
    const brakes = input.Throttle > 0 ? 0 : AutoBrake + Math.max(0, -input.Throttle) * WheelBrake;
    const speed = Ship.SpeedAfter(this.Position, this.Forward, this.Speed, input.Throttle, dt);
    this.Speed = Math.max(0, speed - (RollingResistance + brakes) * dt);
    if (this.Speed <= 0) {
      this.settle(dt);
      return;
    }
    // Steering bites less as the ship slows.
    const heading = this.Yaw - input.Steer[0] * TaxiTurnRate * Math.min(1, this.Speed / MinSpeed) * dt;
    const before = vec3.copy(Position(), this.Position);  // doubles: vec3.clone would round to floats
    MoveOverPlanet(this.Position, this.Forward, this.Speed * dt);
    // Stop at the water's edge.
    if (IsUnderWater(this.Position, -0.5)) {
      vec3.copy(this.Position, before);
      this.Speed = 0;
    }
    // As high above the ground as before the move, then settling onto the skids there.
    SetHeightAboveGround(this.Position, HeightAboveGround(before));
    quat.copy(this.Attitude, this.onSkids(heading).attitude);
    this.goAlongNose();
    this.updateOrientation();
    this.settle(dt);
  }

  /**
   * The lowest the ship may fly: Clearance, but just after lifting off from
   * its skids, lower, rising to it at LiftOffClimb (so it doesn't jump up).
   */
  private get flightFloor() {
    return Math.min(Clearance, this.liftOffHeight + this.sinceLiftOff * LiftOffClimb);
  }

  /** Landed: how high the ship's centre stands above the ground under it, on its skids (see onSkids). */
  private restHeight() {
    return HeightAboveGround(this.onSkids(this.Yaw).centre);
  }

  /**
   * The skids' springs: how far the hull's sunk onto them (Compression),
   * a damped spring (about 2 Hz, settling in half a second or so). Only
   * what's drawn: the ship's own position doesn't move.
   */
  private springSkids(dt: number) {
    if (!this.Landed) {
      this.Compression = this.compressionRate = 0;
      return;
    }
    const omega = 14, damping = 0.35;
    // (In small steps: stable at any frame time.)
    for (let left = Math.min(dt, 0.1); left > 0; left -= 0.01) {
      const step = Math.min(left, 0.01);
      this.compressionRate += (-omega * omega * this.Compression - 2 * damping * omega * this.compressionRate) * step;
      this.Compression = Math.max(-0.03, Math.min(0.15, this.Compression + this.compressionRate * step));
    }
  }

  /**
   * The chase camera's shake this frame, radians across and up: the hull
   * buffeted by the air, more the harder it's pushing through it (speed
   * squared and the air's density: at its fastest in the air, and pulling
   * hard), and shaking coming in from space; the engines rumbling on the
   * ground at full throttle. Smooth, random-looking (sums of sines).
   */
  CameraShake(time: number): [number, number] {
    const air = AirDensity(this.Position);
    const push = Math.min(1.5, air * (this.Speed / MaxSpeed) ** 2);
    const amount = (this.Landed ? 0.0008 * Math.max(0, this.Throttle) * Math.min(1, this.Speed / 20 + 0.5) : 0.0025 * push * push) + 0.006 * Math.min(1, this.Heat);
    if (amount < 1e-5)
      return [0, 0];
    const wave = (a: number, b: number, c: number) => (Math.sin(time * a) + 0.6 * Math.sin(time * b + 1.3) + 0.4 * Math.sin(time * c + 2.1)) / 2;
    return [amount * wave(37, 53.3, 91.7), amount * wave(43.1, 61.7, 83.3)];
  }

  /** Landed: down onto the skids (at SettleRate, after touching down), or up if the ground under them rises. */
  private settle(dt: number) {
    const rest = this.restHeight(), height = HeightAboveGround(this.Position);
    SetHeightAboveGround(this.Position, height > rest ? Math.max(rest, height - SettleRate * dt) : rest);
  }

  /** Rolls about the nose by up to `maxAngle` towards the ship's up being the sky's. */
  private rollTowardsUpright(maxAngle: number) {
    const forward = this.Forward;
    const skyUp = UpAt(this.Position);
    const climb = vec3.dot(forward, skyUp);
    if (Math.abs(climb) > 0.9)
      return;
    // Upright: up is the sky's up, made square to the nose.
    const wantedUp = vec3.normalize(vec3.create(), vec3.scaleAndAdd(vec3.create(), skyUp, forward, -climb));
    const up = this.ShipUp;
    const angle = Math.atan2(vec3.dot(vec3.cross(vec3.create(), up, wantedUp), forward), vec3.dot(up, wantedUp));
    const step = Math.max(-maxAngle, Math.min(maxAngle, angle));
    // About the world-space nose axis.
    quat.multiply(this.Attitude, quat.setAxisAngle(quat.create(), forward, step), this.Attitude);
  }

  /** Pitches the nose down towards 30° below the horizon by up to `maxAngle`. */
  private sinkNose(maxAngle: number) {
    const forward = this.Forward;
    const skyUp = UpAt(this.Position);
    const climb = vec3.dot(forward, skyUp);
    const target = -0.5;
    if (climb <= target)
      return;
    const axis = vec3.cross(vec3.create(), forward, skyUp);
    if (vec3.length(axis) < 1e-6)
      vec3.copy(axis, this.ShipRight);
    vec3.normalize(axis, axis);
    const angle = -Math.min(maxAngle, Math.asin(Math.min(1, climb)) - Math.asin(target));
    quat.multiply(this.Attitude, quat.setAxisAngle(quat.create(), axis, angle), this.Attitude);
    quat.normalize(this.Attitude, this.Attitude);
  }

  /** If the nose is below `minClimb` (sine of the angle above the horizon), turns it up to that, the shortest way. */
  private pullUpTo(minClimb: number) {
    const forward = this.Forward;
    const skyUp = UpAt(this.Position);
    const climb = vec3.dot(forward, skyUp);
    if (climb >= minClimb)
      return;
    const axis = vec3.cross(vec3.create(), forward, skyUp);
    if (vec3.length(axis) < 1e-6)
      vec3.copy(axis, this.ShipRight);
    vec3.normalize(axis, axis);
    const angle = Math.asin(minClimb) - Math.asin(Math.max(-1, climb));
    quat.multiply(this.Attitude, quat.setAxisAngle(quat.create(), axis, angle), this.Attitude);
    quat.normalize(this.Attitude, this.Attitude);
    // (And the path: not on into the ground.)
    const going = vec3.dot(this.Moving, skyUp);
    if (going < minClimb) {
      const pathAxis = vec3.cross(vec3.create(), this.Moving, skyUp);
      if (vec3.length(pathAxis) < 1e-6)
        vec3.copy(pathAxis, this.ShipRight);
      vec3.normalize(pathAxis, pathAxis);
      vec3.transformQuat(this.Moving, this.Moving, quat.setAxisAngle(quat.create(), pathAxis, Math.asin(minClimb) - Math.asin(Math.max(-1, going))));
      vec3.normalize(this.Moving, this.Moving);
    }
    this.updateOrientation();
  }

  /** Carries the ship round with the sky, far out, or with the moon, near it (Planet.CarryWithSky). */
  CarryWithSky(before: SkyFrame, skyAngle: number) {
    const from = vec3.copy(Position(), this.Position), was = quat.copy(Attitude(), this.Attitude);
    CarryWithSky(this.Position, this.Attitude, before, skyAngle);
    // (The path turned with the attitude.)
    const turn = quat.multiply(Attitude(), this.Attitude, quat.conjugate(was, was));
    vec3.normalize(this.Moving, vec3.transformQuat(this.Moving, this.Moving, turn));
    this.updateOrientation();
    // The camera with it (it only follows in Update).
    const moved = vec3.sub(from, this.Position, from);
    vec3.add(this.CameraPosition, this.CameraPosition, moved);
    vec3.add(this.CameraTarget, this.CameraTarget, moved);
  }

  /** Copies another ship's flight state (not its camera). */
  CopyFlightStateFrom(other: Ship) {
    this.SetFlightState(other.Position, other.Attitude, other.Bank, other.Speed, other.SmoothedSteer, other.Landed, other.Moving);
  }

  /** Sets everything Update depends on, e.g. from a network packet; `moving` (unit) the way it's going, if not along the nose. */
  SetFlightState(position: ReadonlyVec3, attitude: ReadonlyQuat, bank: number, speed: number, smoothedSteer: ReadonlyVec2, landed = false, moving?: ReadonlyVec3) {
    vec3.copy(this.Position, position);
    quat.normalize(this.Attitude, attitude);
    if (moving)
      vec3.normalize(this.Moving, moving);
    else
      this.goAlongNose();
    this.Landed = landed;
    this.Bank = bank;
    this.Speed = speed;
    vec2.copy(this.SmoothedSteer, smoothedSteer);
    this.updateOrientation();
  }

  /** Sets the ship flying level at `position` on a compass heading, e.g. a newly placed drone. */
  SetLevelFlight(position: ReadonlyVec3, heading: number, speed: number) {
    vec3.copy(this.Position, position);
    LevelAttitude(this.Position, heading, this.Attitude);
    this.goAlongNose();
    this.Bank = 0;
    this.Speed = speed;
    this.Landed = false;
    vec2.zero(this.SmoothedSteer);
    this.updateOrientation();
  }

  /** Moves the ship to `position`, flying level along `forward` at `speed`, the camera with it. */
  FlyAt(position: ReadonlyVec3, forward: ReadonlyVec3, speed: number) {
    this.SetLevelFlight(position, 0, speed);
    this.PointAlong(forward);
    this.snapCamera();
  }

  /** Points the ship along `forward`, keeping it upright. */
  PointAlong(forward: ReadonlyVec3) {
    AttitudeFrom(forward, UpAt(this.Position), this.Attitude);
    this.goAlongNose();
    this.updateOrientation();
  }

  private updateOrientation() {
    quat.rotateZ(this.orientation, this.Attitude, this.Bank);
  }

  /** The camera straight to its place behind the ship (after a teleport). */
  private snapCamera() {
    vec3.copy(this.CameraUp, this.ShipUp);
    this.moveChaseCamera(1);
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
    if (HeightAboveGround(this.CameraPosition) < 2)
      SetHeightAboveGround(this.CameraPosition, 2);
    vec3.scaleAndAdd(this.CameraTarget, this.Position, forward, 12);
  }

  /**
   * The ship's model matrix, relative to `eye` (the camera): drawing is
   * camera-relative, so the GPU only ever sees small numbers.
   */
  GetWorldMatrix(out: mat4, eye: ReadonlyVec3) {
    mat4.fromQuat(out, this.orientation);
    // (Sunk onto its skids' springs: down its own up. The skids themselves stay on the ground: ShipState.compression.)
    out[12] = this.Position[0] - eye[0] - out[4] * this.Compression;
    out[13] = this.Position[1] - eye[1] - out[5] * this.Compression;
    out[14] = this.Position[2] - eye[2] - out[6] * this.Compression;
    return out;
  }
}

function smoothstep(edge0: number, edge1: number, x: number) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}
