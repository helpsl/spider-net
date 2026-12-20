import { mat4, vec2, vec3, type quat, type ReadonlyVec3 } from "gl-matrix";
import BasicEffect from "./core/BasicEffect";
import Game from "./core/Game";
import type NetworkSession from "./core/NetworkSession";
import type { LocalNetworkGamer } from "./core/NetworkSession";
import OnScreenControls, { type OnScreenButton } from "./core/OnScreenControls";
import PacketReader from "./core/PacketReader";
import SendDataOptions from "./core/net/SendDataOptions";
import PacketWriter from "./core/PacketWriter";
import SessionLobby from "./core/SessionLobby";
import SpriteBatch from "./core/SpriteBatch";
import PageButtons from "./core/PageButtons";
import SpriteFont from "./core/SpriteFont";
import TouchPanel from "./core/TouchPanel";
import PrimitiveMesh from "./core/PrimitiveMesh";
import CubePrimitive from "./core/primitives/CubePrimitive";
import CylinderPrimitive from "./core/primitives/CylinderPrimitive";
import SpherePrimitive from "./core/primitives/SpherePrimitive";
import TorusPrimitive from "./core/primitives/TorusPrimitive";
import GrassRenderer from "./space/grass/GrassRenderer";
import GrassCards from "./space/grass/GrassCards";
import { OpenCoverAt } from "./space/open/OpenLand";
import HerbRenderer from "./space/herbs/HerbRenderer";
import TreeCards from "./space/trees/TreeCards";
import HudMarkers from "./space/HudMarkers";
import FreeFlightMode from "./space/modes/FreeFlightMode";
import { ModeCount, ModeId, ModeNames, type GameMode, type ModeContext } from "./space/modes/GameMode";
import DogfightMode from "./space/modes/DogfightMode";
import LandingMode from "./space/modes/LandingMode";
import RaceMode from "./space/modes/RaceMode";
import RemoteShip, { WriteWalker } from "./space/RemoteShip";
import Ship, { ReentryHeat, type ShipInput } from "./space/Ship";
import TargetingHud from "./space/TargetingHud";
import TargetingSystem, { type Contact } from "./space/TargetingSystem";
import { ShipSender, WriteShipSnapshot } from "./space/ShipSync";
import ShipModel, { type ShipState } from "./space/ShipModel";
import ShipRenderer from "./space/ShipRenderer";
import LocalLights from "./space/LocalLights";
import { ThinAir } from "./space/Atmosphere";
import { Display } from "./space/Display";
import AutoExposure from "./space/AutoExposure";
import DayNight, { LandAlbedo, OffPlanetAt, PlanetAxis } from "./space/DayNight";
import SkyRenderer from "./space/SkyRenderer";
import {
  BodyAt, BodyCentre, BodyRotations, CarryWithSky, Centre, CrushDepth, EarthHeightAboveSea, HasGround, HeightAboveGround, HeightAboveSea, LandHeightBelow, LocalFrame,
  Position, Radius, SaveSkyFrame, SetBodyFrames, SetMoonFrame, SetSkyAngle, SkyAirAt, SkyFrame, SunCentre, UpAt,
} from "./space/Planet";
import MoonRenderer from "./space/MoonRenderer";
import { Bodies, DaysSinceJ2000, EarthIndex, MoonIndex, MoonsOf } from "./space/Bodies";
import { FarDistance } from "./space/BodySizes";
import { LunarDistance, SurfaceBounds } from "./space/MoonSurface";
import { SeaLevel } from "./space/TerrainNoise";
import TerrainRenderer, { FieldOfView, TerrainProjection } from "./space/TerrainRenderer";
import { SunDisc } from "./space/SkyRenderer";
import Walker, { BoardingReach, type WalkInput } from "./space/Walker";
import InputState from "./core/InputState";
import Buttons from "./types/Buttons";
import Color from "./types/Color";
import type GameTime from "./types/GameTime";

/** The first byte of every packet: what it carries. */
/** Most walker packets sent a second while moving. */
const WalkerSendRate = 10;
/** How far the throttle keys move the lever each second (the whole way in two). */
const ThrottleLeverRate = 0.5;

const enum PacketKind {
  /** A ship snapshot (ShipSync). */
  Ship = 0,
  /** The host's day (DayNight.DayOfYear), sent once to each player who joins, so everyone shares the host's sky. */
  TimeOfDay = 1,
  /** The host's game mode: sent to each player who joins, and to everyone when it changes. */
  Mode = 2,
  /** A message for the current game mode: the mode's id, then whatever it wrote. */
  ModeMessage = 3,
  /** The pilot on foot, or back aboard (RemoteShip.WriteWalker). */
  Walker = 4,
}

/**
 * Fly a small spaceship over endless procedural terrain.
 *
 * Steer with W A S D / arrow keys, the left gamepad stick, or the left
 * on-screen stick; throttle with Space / Shift, the gamepad triggers, or
 * the right on-screen stick.
 *
 * Multiplayer: host a session and send invite links, as in the tank game.
 * A ship is only sent when it does something the others couldn't predict:
 * its controls change, or it drifts from their prediction (see ShipSync),
 * plus a heartbeat. Packets go with SendLatest, so a slow connection only
 * ever carries the newest, and are read the moment they arrive
 * (PacketReceived) rather than at the next update.
 *
 * Other players show on a fighter-style targeting HUD (TargetingHud): T,
 * gamepad Y or the Next target button picks which one to track; keep it
 * near the nose to lock on.
 */
export default class SpaceGame extends Game {
  static readonly screenWidth = 1280;
  static readonly screenHeight = 720;

  private spriteBatch!: SpriteBatch;
  private readonly font: SpriteFont;
  private effect!: BasicEffect;
  private terrain!: TerrainRenderer;
  private sky!: SkyRenderer;
  private bodies!: MoonRenderer;
  /** The moon and the sky as they were last update, for carrying things with them (Planet.CarryWithSky); null before the first. */
  private skyBefore: SkyFrame | null = null;
  private grass!: GrassRenderer;
  private herbs!: HerbRenderer;
  private trees!: TreeCards;
  /** Time of day: from the real clock, so everyone in a session shares it. */
  private readonly dayNight = new DayNight();
  private readonly exposure = new AutoExposure();
  /** Whether the sun can be seen from the camera this frame (worked out in PrepareDraw). */
  private sunVisible = true;
  private lastDrawDelta = 1 / 60;
  private markers!: HudMarkers;
  /** One of each mode, kept so switching back keeps e.g. best times. */
  private readonly modes: GameMode[] = [new FreeFlightMode(), new RaceMode(), new DogfightMode(), new LandingMode()];
  private modeId = ModeId.Free;
  private modeContext!: ModeContext;
  private shipRenderer!: ShipRenderer;
  /** The player's ship's shadow and engines' light on the ground and grass this frame. */
  private readonly localLights = new LocalLights();
  /** This frame's camera and sky, for drawing ships (set in Draw: see DrawShip). */
  private readonly frameUp = vec3.create();
  private frameSpace = 0;
  /** How many of ShipRenderer.Bright's numbers are the player's own ship's. */
  private ownBright = 0;
  private frameLogDepthFar = 0;
  private controls!: OnScreenControls;
  private readonly ship = new Ship();
  /** The last walker packet sent (see UpdateNetworkSession). */
  private readonly walkerSent = { onFoot: false, at: -Infinity, position: Position(), heading: 0, requested: false };
  /** The pilot on foot, out of the landed ship (see LeaveShip); null when aboard. */
  private walker: Walker | null = null;
  private readonly onFoot = new Walker();
  /** What modes see while the pilot is out walking: no controls held, so the parked ship doesn't fire. */
  private readonly idleInput = new InputState();
  private readonly targeting = new TargetingSystem();
  private targetingHud!: TargetingHud;

  static readonly maxGamers = 8;
  /** Creating, joining and inviting: shared with the other networked games. */
  private readonly lobby = new SessionLobby({
    MaxGamers: SpaceGame.maxGamers,
    MaxLocalGamers: 1,
    OnSessionStarted: (session) => this.HookSessionEvents(session),
  });
  private readonly packetWriter = new PacketWriter();
  private readonly packetReader = new PacketReader();
  /** Decides when our ship needs sending. */
  private shipSender = new ShipSender();
  /** The controls used for this update's flying. */
  private shipInput: ShipInput = { Steer: [0, 0], Throttle: 0 };
  /**
   * Where the throttle lever is, 0 (idle) to 1 (full): the throttle keys,
   * triggers and touch stick move it, and it stays put when let go.
   */
  private throttleLever = 0.3;
  /** Hosting and joining, in the page by the canvas (see ButtonsForCurrentState). */
  private readonly pageButtons = new PageButtons(typeof HTMLCanvasElement !== 'undefined' && this.gl.canvas instanceof HTMLCanvasElement ? this.gl.canvas : null);
  /** Whether the travel list (N) is showing, in place of the other buttons. */
  private travelling = false;
  /** Whether the ship was on the ground last update: touching down closes the throttle. */
  private wasLanded = false;
  /** Joining: move alongside the host when its first packet arrives. */
  private meetHostOnFirstPacket = false;

  private readonly view = mat4.create();
  private readonly projection = mat4.create();
  /** Camera-relative (the camera at the origin): what's sent to the GPU. */
  private readonly viewProjection = mat4.create();
  /**
   * The same for world positions (doubles), including the camera offset:
   * for projecting things onto the HUD. Doubles, as world positions are millions of metres.
   */
  private readonly worldViewProjection = new Float64Array(16) as unknown as mat4;
  private readonly world = mat4.create();
  private readonly meshMatrix = mat4.create();
  /** A walker's parts' matrices, in doubles (world positions). */
  private readonly walkerMatrix = new Float64Array(16) as unknown as mat4;

  constructor(gl: WebGL2RenderingContext) {
    super(gl, SpaceGame.screenWidth, SpaceGame.screenHeight);
    // The ship scales everything by deltaTime, so update with the real time between updates.
    this.IsFixedTimeStep = false;
    this.font = new SpriteFont(gl);
  }

  protected override async LoadContent() {
    const { gl } = this;
    this.spriteBatch = new SpriteBatch(gl, SpaceGame.screenWidth, SpaceGame.screenHeight);
    this.effect = new BasicEffect(gl);
    this.terrain = new TerrainRenderer(gl);
    this.sky = new SkyRenderer(gl);
    this.bodies = new MoonRenderer(gl);
    this.grass = new GrassRenderer(gl);
    // The open land's own colours past the grass drawn (to the cards' reach), over as far again.
    this.terrain.OpenFrom[0] = GrassCards.Reach;
    this.terrain.OpenFrom[1] = 2 * GrassCards.Reach;
    this.herbs = new HerbRenderer(gl);
    this.trees = new TreeCards(gl);
    this.markers = new HudMarkers(this.Content, this.font, SpaceGame.screenWidth, SpaceGame.screenHeight);
    this.modeContext = this.CreateModeContext();
    this.shipRenderer = new ShipRenderer(gl, ShipModel(gl));
    this.controls = new OnScreenControls(this.Content, this.font, SpaceGame.screenWidth, SpaceGame.screenHeight);
    this.targetingHud = new TargetingHud(this.Content, this.font, SpaceGame.screenWidth, SpaceGame.screenHeight);

    // Opened from an invite link: join straight away.
    if (this.lobby.JoinFromInviteInAddress())
      this.Canvas.focus();
  }

  get Mode(): GameMode {
    return this.modes[this.modeId] ?? this.modes[ModeId.Free];
  }

  /** What modes get to work with: the ship, drawing, the session and messages. */
  CreateModeContext(): ModeContext {
    const game = this;
    const meshes = {
      Torus: new PrimitiveMesh(this.gl, TorusPrimitive(1, 0.07, 48)),
      Cube: new PrimitiveMesh(this.gl, CubePrimitive()),
      Sphere: new PrimitiveMesh(this.gl, SpherePrimitive(1, 16)),
      Cylinder: new PrimitiveMesh(this.gl, CylinderPrimitive(1, 1, 16)),
    };
    return {
      gl: this.gl,
      Ship: this.ship,
      Effect: this.effect,
      Meshes: meshes,
      View: this.view,
      Projection: this.projection,
      ViewProjection: this.worldViewProjection,
      SpriteBatch: this.spriteBatch,
      Font: this.font,
      Markers: this.markers,
      ScreenWidth: SpaceGame.screenWidth,
      ScreenHeight: SpaceGame.screenHeight,
      get Session() { return game.lobby.Session; },
      get Seed() { return game.lobby.Session?.Id ?? 'solo'; },
      get IsTouch() { return TouchPanel.IsTouchActive; },
      Targeting: this.targeting,
      get MyId() { return game.lobby.Session?.LocalGamers[0]?.Id ?? 'me'; },
      PlayerContacts: () => this.Contacts(),
      DrawMesh: (mesh, world, color, emissive) => {
        const { effect, gl } = this;
        effect.World = this.RelativeToCamera(world);
        effect.View = this.view;
        effect.Projection = this.projection;
        effect.DiffuseColor = color;
        effect.LightingEnabled = !emissive;
        effect.Apply();
        mesh.Draw(gl);
      },
      DrawText: (text, position, scale, color) => this.DrawShadowedString(text, position, scale, color),
      DrawShip: (world, paint, state) => this.DrawShip(this.RelativeToCamera(world), paint, state ?? { throttle: 0.6, landed: false }),
      Send: (write, recipient) => {
        const session = this.lobby.Session;
        const me = session?.LocalGamers[0];
        if (!session?.IsConnected || !me)
          return;
        this.packetWriter.WriteByte(PacketKind.ModeMessage);
        this.packetWriter.WriteByte(this.modeId);
        write(this.packetWriter);
        me.SendData(this.packetWriter, SendDataOptions.ReliableInOrder, recipient);
      },
      ResetShip: () => this.ResetShip(),
    };
  }

  /** Where the camera is: behind the ship, or the walker's eyes (world positions, doubles). */
  get Eye(): vec3 {
    return this.walker?.Eye ?? this.ship.CameraPosition;
  }

  /** A world matrix (world positions, doubles) made relative to the camera, for drawing. */
  RelativeToCamera(world: mat4) {
    const eye = this.Eye;
    const relative = this.meshMatrix;
    for (let i = 0; i < 16; i++)
      relative[i] = world[i];
    relative[12] = world[12] - eye[0];
    relative[13] = world[13] - eye[1];
    relative[14] = world[14] - eye[2];
    return relative;
  }

  /** Changes the game mode; the host's change goes to everyone. */
  SetMode(id: ModeId) {
    this.modeId = id;
    this.Mode.OnReset?.(this.modeContext);
    const session = this.lobby.Session;
    const me = session?.LocalGamers[0];
    if (session?.IsHost && me) {
      this.packetWriter.WriteByte(PacketKind.Mode);
      this.packetWriter.WriteByte(id);
      me.SendData(this.packetWriter, SendDataOptions.ReliableInOrder);
    }
  }

  /** Whether this player chooses the mode: alone, or hosting. */
  get ChoosesMode() {
    return !this.lobby.Session || this.lobby.Session.IsHost;
  }

  protected override UnloadContent() {
    this.lobby.LeaveSession();
  }

  protected override Update(gameTime: GameTime) {
    const { Input: input, lobby } = this;

    const shortcutHint = (key: string) => TouchPanel.IsTouchActive ? '' : ` (${key})`;
    // The mode's buttons (Missile, Restart race) go along the bottom, away
    // from the menu row and its mode switch.
    this.controls.Update(this.ButtonsForCurrentState(), 'top-right', input, TouchPanel.IsTouchActive,
      [...this.FootButtons(shortcutHint), ...(this.walker ? [] : this.Mode.Buttons(this.modeContext, shortcutHint))]);
    if (input.IsNewPress('KeyE', Buttons.X)) {
      if (this.CanBoard)
        this.Board();
      else if (this.CanLeaveShip)
        this.LeaveShip();
    }
    if (input.IsNewPress('KeyR', Buttons.Start))
      this.Reset();
    if (input.IsNewKeyPress('KeyN'))
      this.travelling = !this.travelling;
    if (input.IsNewKeyPress('KeyM') && this.ChoosesMode)
      this.SetMode((this.modeId + 1) % ModeCount);
    if (lobby.Session)
      lobby.UpdateSessionShortcuts(input);
    else if (!lobby.BusyMessage) {
      if (input.IsNewKeyPress('KeyH'))
        lobby.CreateSession();
      else if (input.IsNewKeyPress('KeyJ'))
        lobby.JoinSession();
    }
    // Errors show like other messages, then fade, as play carries on alone.
    if (lobby.ErrorMessage) {
      lobby.ShowStatusMessage(lobby.ErrorMessage);
      lobby.ErrorMessage = "";
    }

    this.UpdateSky();
    this.lastDrawDelta = gameTime.deltaTime;
    // On foot, the parked ship gets no controls; the walker does.
    if (this.ship.Landed && !this.wasLanded)
      this.throttleLever = 0;
    this.shipInput = this.walker ? { Steer: [0, 0], Throttle: 0 } : this.ReadShipInput(gameTime.deltaTime);
    this.shipInput = this.Mode.FilterInput?.(this.modeContext, this.shipInput) ?? this.shipInput;
    this.ship.Update(this.shipInput, gameTime.deltaTime);
    if (this.ship.Crushed) {
      // Too deep in a giant's clouds: lost; a new ship above them.
      this.ship.Crushed = false;
      const giant = BodyAt(this.ship.Position);
      this.lobby.ShowStatusMessage(`Crushed ${Math.round(CrushDepth / 1000)} km down in ${Bodies[giant].name}'s clouds`);
      this.TravelTo(giant);
    }
    this.wasLanded = this.ship.Landed;
    // Anything that moves the ship (a reset, a respawn, joining a session) puts the pilot back aboard.
    if (this.walker && !this.ship.Landed)
      this.walker = null;
    this.walker?.Update(this.ReadWalkInput(gameTime.deltaTime), gameTime.deltaTime, this.ship.Position);
    this.Mode.Update(this.modeContext, this.walker ? this.idleInput : input, gameTime.deltaTime);
    this.UpdateNetworkSession(gameTime.deltaTime);

    if (input.IsNewPress('KeyT', Buttons.Y))
      this.targeting.CycleTarget();
    const { ship } = this;
    this.targeting.Update(
      { Position: ship.Position, Forward: ship.Forward, Velocity: ship.Velocity },
      [...this.Contacts(), ...this.Mode.ExtraContacts?.(this.modeContext) ?? []],
      gameTime.deltaTime);
  }

  /**
   * Moves the sun and the moon on, works out the light where the camera is
   * (on the moon: no air, earthshine), and carries the ship (and the
   * walker) along with the sky far out, or with the moon near it.
   */
  private UpdateSky() {
    const { dayNight } = this;
    const eye = this.Eye;
    // (Off the planet, the sun from where the bodies were last frame: it turns with the sky a hundredth of a degree a frame.)
    dayNight.Update(UpAt(eye), EarthHeightAboveSea(eye), OffPlanetAt(eye));
    SetMoonFrame(dayNight.MoonFromCentre, LunarDistance, PlanetAxis);
    SetBodyFrames(dayNight.EquatorialToWorld, DaysSinceJ2000(Date.now()));
    SetSkyAngle(dayNight.SkyAngle);
    if (!this.skyBefore)
      this.skyBefore = SkyFrame();
    else {
      this.ship.CarryWithSky(this.skyBefore, dayNight.SkyAngle);
      this.shipSender.CarryWithSky(this.skyBefore, dayNight.SkyAngle);
      if (this.walker)
        CarryWithSky(this.walker.Position, null, this.skyBefore, dayNight.SkyAngle);
      for (const gamer of this.lobby.Session?.RemoteGamers ?? [])
        (gamer.Tag as RemoteShip | null)?.CarryWithSky(this.skyBefore, dayNight.SkyAngle);
    }
    SaveSkyFrame(this.skyBefore, dayNight.SkyAngle);
  }

  /** Reset, plus hosting and joining when alone or the session's buttons when not. */
  ButtonsForCurrentState(): OnScreenButton[] {
    const { lobby } = this;
    const shortcutHint = (key: string) => TouchPanel.IsTouchActive ? '' : ` (${key})`;
    const reset: OnScreenButton = { label: `Reset${shortcutHint('R')}`, onPress: () => this.Reset() };
    if (this.travelling) {
      // The travel list, in place of the rest.
      const here = this.NearBody;
      return [
        { label: `Back${shortcutHint('N')}`, onPress: () => { this.travelling = false; } },
        ...SpaceGame.Destinations.map((body): OnScreenButton => ({
          label: body === here ? `[${Bodies[body].name}]` : Bodies[body].name, onPress: () => this.TravelTo(body),
        })),
      ];
    }
    const teleport: OnScreenButton = { label: `Travel${shortcutHint('N')}`, onPress: () => { this.travelling = true; } };
    const modeButtons: OnScreenButton[] = [
      ...this.ChoosesMode ? [{ label: `${ModeNames[this.modeId]}${shortcutHint('M')}`, onPress: () => this.SetMode((this.modeId + 1) % ModeCount) }] : [],
      teleport,
    ];
    // With several players, a button to step through them as targets.
    const nextTarget: OnScreenButton[] = lobby.Session && this.targeting.Contacts.length > 1
      ? [{ label: `Next target${shortcutHint('T')}`, onPress: () => this.targeting.CycleTarget() }]
      : [];
    const canvas = [reset, ...modeButtons, ...nextTarget];
    // Hosting and joining: by the page's full screen and settings buttons, if it has a place for them.
    const session = this.SessionButtons(shortcutHint);
    this.pageButtons.Update(this.pageButtons.Available ? session : []);
    return this.pageButtons.Available ? canvas : [...canvas, ...session];
  }

  /** Hosting and joining when alone, or the session's buttons (invites, leaving) when not. */
  private SessionButtons(shortcutHint: (key: string) => string): OnScreenButton[] {
    const { lobby } = this;
    if (lobby.Session)
      return lobby.SessionButtons(shortcutHint);
    if (lobby.BusyMessage)
      return [];
    return [
      { label: `Host a game${shortcutHint('H')}`, onPress: () => lobby.CreateSession() },
      { label: `Join in this browser${shortcutHint('J')}`, onPress: () => lobby.JoinSession() },
      { label: `Paste an invite link${shortcutHint('Ctrl+V')}`, onPress: () => lobby.PasteFromClipboard() },
    ];
  }

  /** R: the mode's restart if it has one, else back to the start. */
  Reset() {
    if (this.Mode.OnReset)
      this.Mode.OnReset(this.modeContext);
    else
      this.ResetShip();
  }

  /** Which body the ship is by (within its reach). */
  get NearBody() {
    return BodyAt(this.ship.Position);
  }

  /** The destinations in the travel list (N): each planet, then its moons, in order out from the sun. */
  private static readonly Destinations = (() => {
    const order: number[] = [];
    const planets = Bodies.map((_, i) => i).filter((i) => Bodies[i].parent < 0)
      .sort((a, b) => Bodies[a].explorer - Bodies[b].explorer);
    for (const planet of planets)
      order.push(planet, ...MoonsOf(planet));
    return order;
  })();

  /**
   * Off to `body`: the planet, back to the start; anywhere with ground,
   * landed on it with the sun low (25° up), so its shading and shadows show
   * the ground's shape, round towards its planet (a moon: keeping the
   * planet in the sky) or its pole (a planet); a giant, flying high over its cloud tops on the day
   * side, heading for the night.
   */
  TravelTo(body: number) {
    this.travelling = false;
    if (body === EarthIndex) {
      this.ResetShip();
      return;
    }
    this.walker = null;
    this.throttleLever = 0;
    const centre = BodyCentre(body), radius = Bodies[body].radius;
    const toSun = vec3.normalize(vec3.create(), [SunCentre[0] - centre[0], SunCentre[1] - centre[1], SunCentre[2] - centre[2]]);
    // Square to the sun: towards the planet (a moon), else its pole.
    const parent = Bodies[body].parent;
    const aside = parent >= 0
      ? vec3.sub(vec3.create(), BodyCentre(parent), centre)
      : vec3.transformQuat(vec3.create(), [0, 1, 0], BodyRotations[body] as unknown as quat);
    vec3.normalize(aside, aside);
    const out = vec3.create();
    if (!HasGround(body)) {
      // 40° from where the sun's overhead, the ship's nose towards the night.
      vec3.scaleAndAdd(aside, aside, toSun, -vec3.dot(aside, toSun));
      if (vec3.length(aside) < 1e-3)
        vec3.set(aside, toSun[1], -toSun[0], 0);
      vec3.normalize(aside, aside);
      const angle = 40 * Math.PI / 180;
      vec3.scale(out, toSun, Math.cos(angle));
      vec3.scaleAndAdd(out, out, aside, Math.sin(angle));
      const height = radius * (1 + Math.max(0.12, 3 * SurfaceBounds(body).highest / radius));
      const spot = Position(centre[0] + out[0] * height, centre[1] + out[1] * height, centre[2] + out[2] * height);
      // Nose down by most of how far the horizon dips, so the cloud tops fill the lower part of the view.
      const across = vec3.scaleAndAdd(vec3.create(), aside, out, -vec3.dot(aside, out));
      vec3.normalize(across, across);
      const dip = 0.8 * Math.acos(radius / height);
      const forward = vec3.scale(vec3.create(), across, Math.cos(dip));
      vec3.scaleAndAdd(forward, forward, out, -Math.sin(dip));
      this.ship.FlyAt(spot, forward, 0);
      return;
    }
    // 65° round from where the sun's overhead (it's 25° up: low enough for
    // the ground's shape to show in its shading and shadows), towards the
    // planet (a moon: keeping it in the sky) or the pole.
    const across = vec3.scaleAndAdd(vec3.create(), aside, toSun, -vec3.dot(aside, toSun));
    if (vec3.length(across) < 1e-3)
      vec3.set(across, toSun[1], -toSun[0], 0);
    vec3.normalize(across, across);
    const round = 65 * Math.PI / 180;
    vec3.scale(out, toSun, Math.cos(round));
    vec3.scaleAndAdd(out, out, across, Math.sin(round));
    // (The planet behind it, at full: as near it as keeps it in the sky.)
    if (parent >= 0 && vec3.dot(out, aside) < 0.15)
      vec3.scaleAndAdd(out, aside, toSun, 0.5);
    vec3.normalize(out, out);
    const above = radius + SurfaceBounds(body).highest + 1000;
    this.ship.LandAt(Position(centre[0] + out[0] * above, centre[1] + out[1] * above, centre[2] + out[2] * above));
  }

  /** How far the air at `eye` is as good as none (Atmosphere.ThinAir), by the body it's by. */
  ThinAirAt(eye: ReadonlyVec3) {
    const body = BodyAt(eye);
    return ThinAir(body, body === EarthIndex ? EarthHeightAboveSea(eye) : HeightAboveSea(eye));
  }

  /** Whether the pilot can climb out: landed and stopped (and the ship not wrecked). */
  get CanLeaveShip() {
    return !this.walker && this.ship.Landed && this.ship.Speed === 0 && !this.Mode.IsShipHidden?.(this.modeContext.MyId);
  }

  /** Whether the pilot, on foot, is close enough to the ship to climb back in. */
  get CanBoard() {
    return !!this.walker && this.walker.DistanceAcross(this.ship.Position) < BoardingReach;
  }

  /** Out of the ship, onto dry ground by its left wing (else its right, else behind), facing the way it points. */
  LeaveShip() {
    const ship = this.ship;
    const spots = [vec3.scale(vec3.create(), ship.ShipRight, -5.5), vec3.scale(vec3.create(), ship.ShipRight, 5.5), vec3.scale(vec3.create(), ship.Forward, -6)]
      .map((offset) => vec3.add(Position(), ship.Position, offset));
    const spot = spots.find((p) => LandHeightBelow(p) > SeaLevel) ?? spots[0];
    this.onFoot.Place(spot, ship.Yaw);
    this.walker = this.onFoot;
  }

  Board() {
    this.walker = null;
  }

  /** Leave ship / Board ship (and Jump, on touch screens). */
  FootButtons(shortcutHint: (key: string) => string): OnScreenButton[] {
    if (this.walker) {
      const buttons: OnScreenButton[] = TouchPanel.IsTouchActive ? [{ label: 'Jump', onPress: () => { this.jumpPressed = true; } }] : [];
      if (this.CanBoard)
        buttons.push({ label: `Board ship${shortcutHint('E')}`, onPress: () => this.Board() });
      return buttons;
    }
    return this.CanLeaveShip ? [{ label: `Leave ship${shortcutHint('E')}`, onPress: () => this.LeaveShip() }] : [];
  }

  /** Back to the start; in a session, each player has their own starting place. */
  ResetShip() {
    this.walker = null;
    this.ship.Reset(this.LocalJoinOrder());
    this.throttleLever = Ship.CruiseThrottle(this.ship.Position, this.ship.Speed);
  }

  /** This player's place in the session's join order (0 when alone or the host). */
  LocalJoinOrder() {
    return Math.max(0, this.lobby.Session?.LocalGamers[0]?.JoinOrder ?? 0);
  }

  override OnPaste(text: string) {
    this.lobby.OnPaste(text);
  }

  /** Hooks the events of a session that's just been created or joined. */
  HookSessionEvents(session: NetworkSession) {
    // Read ships' positions the moment they arrive, not at the next update.
    session.PacketReceived = (e) => this.ReadIncomingPackets(e.Gamer);
    // Someone new needs to know where we are now, not at the next heartbeat.
    session.GamerJoined = (e) => {
      if (e.Gamer.IsLocal)
        return;
      this.shipSender.RequestSend();
      this.walkerSent.requested = true;
      // The host tells each newcomer its day (and so time of day) and game mode, once.
      const me = session.LocalGamers[0];
      if (session.IsHost && me) {
        this.packetWriter.WriteByte(PacketKind.TimeOfDay);
        this.packetWriter.WriteDouble(this.dayNight.DayOfYear);
        me.SendData(this.packetWriter, SendDataOptions.ReliableInOrder, e.Gamer);
        this.packetWriter.WriteByte(PacketKind.Mode);
        this.packetWriter.WriteByte(this.modeId);
        me.SendData(this.packetWriter, SendDataOptions.ReliableInOrder, e.Gamer);
      }
      this.Mode.OnGamerJoined?.(this.modeContext, e.Gamer);
    };
    this.meetHostOnFirstPacket = !session.IsHost;
    this.shipSender = new ShipSender();
  }

  /** Sends this ship's state, raises session events and moves the other ships. */
  UpdateNetworkSession(deltaTime: number) {
    const session = this.lobby.Session;
    if (!session)
      return;

    // Send our ship when the others' prediction of it needs correcting.
    // SendLatest replaces any older snapshot still waiting to go, so a
    // backed-up connection never falls behind.
    const gamer = session.LocalGamers[0];
    const now = performance.now();
    if (this.shipSender.Update(this.ship, this.shipInput, deltaTime, now) && session.IsConnected && gamer) {
      this.packetWriter.WriteByte(PacketKind.Ship);
      WriteShipSnapshot(this.packetWriter, now, this.ship, this.shipInput);
      gamer.SendLatest(this.packetWriter, 'ship');
      this.shipSender.Sent(this.ship, this.shipInput, now);
    }
    // And the pilot, when on foot: when they step out or back in, as they
    // move (up to WalkerSendRate times a second), and now and then anyway.
    if (session.IsConnected && gamer) {
      const walker = this.walker;
      const sent = this.walkerSent;
      const moved = walker && (!sent.onFoot || vec3.distance(walker.Position, sent.position) > 0.05 || Math.abs(walker.Heading - sent.heading) > 0.05);
      const due = (!!walker !== sent.onFoot) || sent.requested || now - sent.at > 1000 || (moved && now - sent.at > 1000 / WalkerSendRate);
      if (due && (walker || sent.onFoot || sent.requested)) {
        this.packetWriter.WriteByte(PacketKind.Walker);
        WriteWalker(this.packetWriter, !!walker, walker?.Position ?? this.ship.Position, walker?.Heading ?? 0);
        gamer.SendLatest(this.packetWriter, 'walker');
        sent.onFoot = !!walker;
        sent.at = now;
        sent.requested = false;
        if (walker) {
          vec3.copy(sent.position, walker.Position);
          sent.heading = walker.Heading;
        }
      }
    }

    // Raise joins, leaves and the session ending.
    session.Update();
    if (this.lobby.Session !== session)
      return;

    // Anything that arrived without an event (e.g. our own packet, looped back).
    for (const localGamer of session.LocalGamers)
      this.ReadIncomingPackets(localGamer);

    for (const other of session.RemoteGamers)
      (other.Tag as RemoteShip | null)?.Update(deltaTime);
  }

  /** Reads every packet waiting for `gamer`: other ships' latest states. */
  ReadIncomingPackets(gamer: LocalNetworkGamer) {
    const reader = this.packetReader;
    while (gamer.IsDataAvailable) {
      const sender = gamer.ReceiveData(reader);
      // We already know where our own ship is.
      if (sender.IsLocal || sender.HasLeftSession)
        continue;
      const kind = reader.ReadByte();
      if (kind === PacketKind.TimeOfDay) {
        const dayOfYear = reader.ReadDouble();
        if (sender.IsHost)
          this.dayNight.SyncTo(dayOfYear);
        continue;
      }
      if (kind === PacketKind.Mode) {
        const id = reader.ReadByte();
        if (sender.IsHost && id < ModeCount && id !== this.modeId) {
          this.modeId = id;
          // Just joined: we're about to be placed beside the host, so don't
          // send the ship back to the start as a change of mode would.
          if (!this.meetHostOnFirstPacket)
            this.Mode.OnReset?.(this.modeContext);
        }
        continue;
      }
      if (kind === PacketKind.ModeMessage) {
        if (reader.ReadByte() === this.modeId)
          this.Mode.OnMessage(this.modeContext, reader, sender);
        continue;
      }
      if (kind !== PacketKind.Ship && kind !== PacketKind.Walker)
        continue;
      let remote = sender.Tag as RemoteShip | null;
      if (!remote)
        sender.Tag = remote = new RemoteShip(sender.JoinOrder);
      if (kind === PacketKind.Walker) {
        remote.ReadWalkerPacket(reader);
        continue;
      }
      remote.ReadShipPacket(reader);

      if (this.meetHostOnFirstPacket && sender.IsHost) {
        // Just joined: fly in formation with the host, on alternate sides.
        this.meetHostOnFirstPacket = false;
        const order = this.LocalJoinOrder();
        const side = Math.ceil(order / 2) * (order % 2 ? 20 : -20) || 20;
        this.ship.PlaceBeside(remote.Position, remote.Yaw, remote.Speed, side);
        this.throttleLever = Ship.CruiseThrottle(this.ship.Position, this.ship.Speed);
      }
    }
  }

  /** The on-screen Jump button was pressed since the last update. */
  private jumpPressed = false;

  /**
   * Walking: W A S D, the left stick or the on-screen left stick move;
   * arrows, the right stick, the on-screen right stick or dragging with
   * the mouse look; Shift (or the left stick pressed) runs; Space or A jumps.
   */
  ReadWalkInput(dt: number): WalkInput {
    const input = this.Input;
    const move = input.ThumbStick('Left');
    if (input.IsKeyDown('KeyA')) move[0] = -1;
    else if (input.IsKeyDown('KeyD')) move[0] = 1;
    if (input.IsKeyDown('KeyW')) move[1] = 1;
    else if (input.IsKeyDown('KeyS')) move[1] = -1;
    if (this.controls.LeftStick.touchId !== null)
      vec2.copy(move, this.controls.LeftStick.Value);

    // Turning rates in radians per second.
    const look = vec2.scale(vec2.create(), input.ThumbStick('Right'), 2.6);
    if (input.IsKeyDown('ArrowLeft')) look[0] = -2;
    else if (input.IsKeyDown('ArrowRight')) look[0] = 2;
    if (input.IsKeyDown('ArrowUp')) look[1] = 1.5;
    else if (input.IsKeyDown('ArrowDown')) look[1] = -1.5;
    if (this.controls.RightStick.touchId !== null)
      vec2.scale(look, this.controls.RightStick.Value, 2.4);
    vec2.scale(look, look, dt);
    // Dragging with the mouse turns by how far it moved (screen pixels).
    if (input.Mouse.LeftButton && input.LastMouse.LeftButton && !TouchPanel.IsTouchActive) {
      look[0] += (input.Mouse.X - input.LastMouse.X) * 0.004;
      look[1] -= (input.Mouse.Y - input.LastMouse.Y) * 0.004;
    }

    const jump = input.IsNewPress('Space', Buttons.A) || this.jumpPressed;
    this.jumpPressed = false;
    return {
      Move: move,
      Look: look,
      Run: input.IsKeyDown('ShiftLeft') || input.IsKeyDown('ShiftRight') || input.IsButtonDown(Buttons.LeftStick),
      Jump: jump,
    };
  }

  /** Combines keyboard, gamepad and on-screen sticks into one set of controls. */
  ReadShipInput(dt: number): ShipInput {
    const input = this.Input;
    const steer = input.ThumbStick('Left');

    if (input.IsKeyDown('KeyA') || input.IsKeyDown('ArrowLeft'))
      steer[0] = -1;
    else if (input.IsKeyDown('KeyD') || input.IsKeyDown('ArrowRight'))
      steer[0] = 1;
    if (input.IsKeyDown('KeyW') || input.IsKeyDown('ArrowUp'))
      steer[1] = 1;
    else if (input.IsKeyDown('KeyS') || input.IsKeyDown('ArrowDown'))
      steer[1] = -1;

    // Throttle up or down, -1..1: the lever moves while it's held.
    let push = (input.GamePad?.buttons[Buttons.RightTrigger]?.value ?? 0) - (input.GamePad?.buttons[Buttons.LeftTrigger]?.value ?? 0);
    if (input.IsKeyDown('Space'))
      push = 1;
    else if (input.IsKeyDown('ShiftLeft') || input.IsKeyDown('ShiftRight'))
      push = -1;

    // On-screen sticks: left steers, right's vertical axis moves the throttle.
    if (this.controls.LeftStick.touchId !== null)
      vec2.copy(steer, this.controls.LeftStick.Value);
    if (this.controls.RightStick.touchId !== null)
      push = this.controls.RightStick.Value[1];

    const closed = this.throttleLever === 0;
    this.throttleLever = Math.max(0, Math.min(1, this.throttleLever + push * ThrottleLeverRate * dt));
    // Pulling back on a closed throttle puts the airbrakes out (and brakes on the ground).
    const throttle = closed && push < 0 ? push : this.throttleLever;

    if (vec2.length(steer) > 1)
      vec2.normalize(steer, steer);
    return { Steer: steer, Throttle: throttle };
  }

  /** Gathers the grass and places the trees round the player for this frame (see Game.PrepareDraw). */
  protected override PrepareDraw() {
    const eye = this.Eye;
    const around = this.walker?.Position ?? this.ship.Position;
    this.updateCamera(eye);
    this.terrain.UpdateChart(eye);
    this.grass.Prepare(around, this.dayNight.Season, eye, this.terrain.Chart);
    this.trees.Prepare(this.viewProjection, eye, this.terrain.Chart, around, this.dayNight);
    // (After the trees: the small plants grow in the open, or under their crowns.)
    this.herbs.Prepare(around, this.terrain.Chart, this.trees);
    // The exposure for what the camera sees (after the trees: it needs the crowns over the camera).
    this.sunVisible = this.IsSunVisibleFrom(eye as vec3);
    const height = HeightAboveSea(eye);
    const forward = vec3.sub(vec3.create(), this.walker?.Target ?? this.ship.CameraTarget, eye);
    vec3.normalize(forward, forward);
    // The eyes rest on the craft flown (the chase camera's there for it); on foot, straight ahead.
    const gaze = vec3.clone(forward);
    const onCraft = !this.walker && vec3.squaredDistance(this.ship.Position, eye) > 1;
    if (onCraft)
      vec3.normalize(gaze, vec3.sub(gaze, this.ship.Position, eye));
    this.exposure.Update(this.dayNight, eye, forward, gaze, onCraft ? 1 : 0, UpAt(eye), FieldOfView, this.gl.drawingBufferWidth / Math.max(1, this.gl.drawingBufferHeight), height, Bodies[BodyAt(eye)].radius, this.trees.Crowns,
      this.sunVisible, SunDisc, this.ThinAirAt(eye),
      // The other bodies, the ships' own lights and flames (the last frame's), and the ground in the engines' light.
      this.bodies.Bright(eye, [...this.shipRenderer.Bright]), this.ownBright, LandAlbedo / Math.PI * this.localLights.OnGround, this.lastDrawDelta);
    // (The air over the land: with that exposure.)
    this.terrain.PrepareAir(eye, this.dayNight);
  }

  /** The camera's matrices this frame, for a camera at `eye` (Draw's, and Prepare's for culling). */
  private updateCamera(eye: ReadonlyVec3) {
    const { ship, walker } = this;
    // On foot, grass is right in front of the eyes: a nearer near plane.
    TerrainProjection(this.projection, this.BackBufferWidth / this.BackBufferHeight, eye, FieldOfView / this.gl.drawingBufferHeight, walker ? 0.05 : 0.5);
    const target = vec3.sub(vec3.create(), walker?.Target ?? ship.CameraTarget, eye);
    if (!walker) {
      // The hull buffeted by the air (and the engines' rumble): the chase camera shakes a little with it.
      const [across, up] = ship.CameraShake(performance.now() / 1000);
      if (across || up) {
        const distance = vec3.length(target);
        const right = vec3.normalize(vec3.create(), vec3.cross(vec3.create(), target, ship.CameraUp));
        vec3.scaleAndAdd(target, target, right, across * distance);
        vec3.scaleAndAdd(target, target, ship.CameraUp, up * distance);
      }
    }
    mat4.lookAt(this.view, [0, 0, 0], target, walker?.Up ?? ship.CameraUp);
    mat4.multiply(this.viewProjection, this.projection, this.view);
    const toCamera = new Float64Array(16) as unknown as mat4;
    mat4.fromTranslation(toCamera, [-eye[0], -eye[1], -eye[2]]);
    mat4.multiply(this.worldViewProjection, this.viewProjection, toCamera);
  }

  protected override Draw() {
    const { gl, ship, dayNight } = this;
    // Everything is drawn relative to the camera, so the GPU only sees small
    // numbers (world positions are millions of metres: see Planet).
    const walker = this.walker;
    const eye = this.Eye;
    // Down in a giant's clouds, all round is their haze: the sky and
    // everything out in it are hidden.
    const haze = this.bodies.CloudHaze(eye, dayNight);
    gl.clearColor(haze?.[0] ?? 0, haze?.[1] ?? 0, haze?.[2] ?? 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    this.LightShips();

    const up = UpAt(eye);
    const logDepthFar = FarDistance(eye, FieldOfView / gl.drawingBufferHeight);
    // (The camera's matrices: worked out in PrepareDraw, for this same eye.)
    this.effect.LogDepthFar = logDepthFar;

    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    // Roughly front to back, so the depth test discards hidden pixels before
    // they're shaded: the ships (nearest, in front of the chase camera), then
    // the grass (itself nearest first) and trees, then the terrain behind it all.
    vec3.copy(this.frameUp, up);
    // (For the ships: by the air of the body they're by, not only the planet's.)
    this.frameSpace = this.ThinAirAt(eye);
    this.frameLogDepthFar = logDepthFar;
    this.shipRenderer.BeginFrame();
    this.ownBright = 0;
    this.localLights.Update(null, 0, 0);
    if (!this.Mode.IsShipHidden?.(this.modeContext.MyId)) {
      const world = ship.GetWorldMatrix(this.world, eye), throttle = walker ? 0 : ship.Throttle;
      // Its shadow on the ground and the grass, and its engines' light there.
      this.localLights.Update(world, throttle, ship.Altitude);
      this.DrawShip(world, null, { throttle, landed: ship.Landed, steer: ship.SmoothedSteer, thrusters: walker ? 0 : ship.ThrusterShare, heat: ship.Heat,
        compression: ship.Compression });
      // (Its lamps and flames are the player's own, for the exposure: the first of ShipRenderer.Bright.)
      this.ownBright = this.shipRenderer.Bright.length;
    }
    for (const remote of this.VisibleRemoteShips())
      if (!this.Mode.IsShipHidden?.(remote.id))
        this.DrawShip(remote.ship.GetWorldMatrix(this.world, eye), remote.ship.Color,
          { throttle: remote.ship.OnFoot ? 0 : remote.ship.Throttle, landed: remote.ship.Landed, steer: remote.ship.Steer, thrusters: remote.ship.OnFoot ? 0 : remote.ship.ThrusterShare,
            heat: ReentryHeat(remote.ship.Position, remote.ship.Speed) });
    // Grass round whoever the player is; flattened below the ship while it flies.
    // Its colour follows the season, on the terrain's grassy ground too.
    this.grass.UpdateSeason(dayNight.Season);
    vec3.copy(this.terrain.GrassSeason, this.grass.SeasonTint);
    this.grass.OpenCover = OpenCoverAt(walker?.Position ?? ship.Position);
    this.terrain.UpdateChart(eye);
    this.grass.Draw(this.viewProjection, eye, this.terrain.Chart, walker?.Position ?? ship.Position,
      ship.Position, ship.Landed ? 0 : 1, dayNight, logDepthFar, this.lastDrawDelta, this.localLights, this.herbs);
    // The small plants among it (the grass gives way round each).
    this.herbs.Draw(this.viewProjection, eye, this.terrain.Chart, walker?.Position ?? ship.Position,
      ship.Position, ship.Landed ? 0 : 1, dayNight, logDepthFar, this.lastDrawDelta, this.localLights);
    this.trees.Draw(this.viewProjection, eye, this.terrain.Chart, walker?.Position ?? ship.Position, dayNight, logDepthFar, this.lastDrawDelta);
    // On foot, among the grass, the ground between the tussocks is soil. (Not
    // from the chase camera: from there they're too small to hide it, and
    // it shows as a bare patch round the ship.)
    const soilReach = walker && this.grass.SoilReach;
    // Beyond the trees, the ground's woods are their crowns.
    const around = walker?.Position ?? ship.Position, treesReach = this.trees.DrawnReach(around);
    this.terrain.Draw(this.viewProjection, eye, dayNight, logDepthFar,
      walker && soilReach ? { Centre: walker.Position, Reach: soilReach } : null, this.localLights, this.trees.Stand,
      treesReach && { Around: around, Drawn: treesReach, Stands: this.trees.Stands(around) }, this.trees.LocalWoods(dayNight.Season));
    // Other players out on foot.
    for (const remote of this.VisibleRemoteShips())
      if (remote.ship.OnFoot)
        this.DrawWalker(remote.ship.WalkerPosition, remote.ship.Color);
    this.Mode.Draw3D(this.modeContext);
    // The moon, the other planets and theirs, where they are (out in the sky, or all round on one).
    const pixelAngle = FieldOfView / gl.drawingBufferHeight;
    if (!haze) {
      this.bodies.Draw(this.viewProjection, eye, dayNight, logDepthFar, pixelAngle);
      // The sky last, only where nothing else has been drawn.
      this.sky.DrawSky(this.viewProjection, SkyAirAt(eye), eye, dayNight, FieldOfView);
      // Those too small to make out, as points of light; Saturn's rings, over what's behind them.
      this.bodies.DrawPoints(this.viewProjection, eye, dayNight, pixelAngle);
      this.bodies.DrawRings(this.viewProjection, eye, dayNight, logDepthFar);
      // The sun's glare, on the sky only (behind anything in front of it).
      this.sky.DrawGlare(this.viewProjection, dayNight, this.sunVisible, this.lastDrawDelta);
    }
    // The ships' lights, on top (behind anything nearer).
    this.shipRenderer.DrawGlows(this.viewProjection, logDepthFar, FieldOfView / gl.drawingBufferHeight);
    gl.disable(gl.DEPTH_TEST);

    this.DrawHud();
  }

  /**
   * Draws a player on foot: for now a capsule (a cylinder and two spheres)
   * in their colour, 1.8 m tall, standing at `feet` (world position, doubles).
   */
  DrawWalker(feet: ReadonlyVec3, color: Color) {
    const { up, north, east } = LocalFrame(feet);
    const radius = 0.3, height = 1.8;
    const part = (mesh: PrimitiveMesh, centre: number, across: number, along: number) => {
      const world = this.walkerMatrix;
      for (let k = 0; k < 3; k++) {
        world[k] = east[k] * across;
        world[4 + k] = up[k] * along;
        world[8 + k] = north[k] * across;
        world[12 + k] = feet[k] + up[k] * centre;
      }
      world[3] = world[7] = world[11] = 0;
      world[15] = 1;
      this.modeContext.DrawMesh(mesh, world, color, false);
    };
    const { Cylinder, Sphere } = this.modeContext.Meshes;
    part(Cylinder, height / 2, radius * 2, height - radius * 2);
    part(Sphere, radius, radius * 2, radius * 2);
    part(Sphere, height - radius, radius * 2, radius * 2);
  }

  /** Lights the ships like the terrain: the sun (or moon), a fill light from the sky, and ambient. */
  LightShips() {
    const { effect, dayNight } = this;
    const [key, fill, back] = effect.DirectionalLights;
    vec3.copy(key.Direction, dayNight.LightDirection);
    // (The effect's colours are the screen's, its lights times them what's
    // shown: each light as it would show a mid grey, over that grey, so mid
    // tones come out as the rest of the scene's and the others near.)
    const shown = (light: ReadonlyVec3, share: number) => {
      const c = Display([light[0] * 0.18, light[1] * 0.18, light[2] * 0.18], dayNight.Scotopic);
      return vec3.fromValues(c[0] * share / 0.46, c[1] * share / 0.46, c[2] * share / 0.46);
    };
    vec3.copy(key.DiffuseColor, shown(dayNight.LitLight, 1));
    vec3.copy(key.SpecularColor, key.DiffuseColor);
    // The fill and back lights are the sky's.
    vec3.copy(fill.DiffuseColor, shown(dayNight.LitAmbient, 0.5));
    vec3.copy(back.DiffuseColor, shown(dayNight.LitAmbient, 0.3));
    vec3.copy(effect.AmbientLightColor, shown(dayNight.LitAmbient, 0.5));
  }

  /**
   * Where the bodies are, and how far, until you're there: the moon by the
   * planet (an arrow at the edge when it's out of sight); and in sight, the
   * planets, and the moons of the one you're by.
   */
  private DrawBodyMarkers(spriteBatch: SpriteBatch) {
    const { ship } = this;
    const here = this.NearBody;
    const system = Bodies[here].parent >= 0 ? Bodies[here].parent : here;
    for (let body = 0; body < Bodies.length; body++) {
      if (body === here || (Bodies[body].parent >= 0 && Bodies[body].parent !== system))
        continue;
      const c = BodyCentre(body);
      const distance = Math.hypot(ship.Position[0] - c[0], ship.Position[1] - c[1], ship.Position[2] - c[2]) - Bodies[body].radius;
      if (distance < 20_000_000)
        continue;
      const point = this.markers.Project(c, this.worldViewProjection);
      if (!(body === MoonIndex && here === EarthIndex) && !this.markers.IsOnScreen(point))
        continue;
      const km = distance / 1000;
      const far = km < 1e6 ? `${Math.round(km).toLocaleString()} km` : `${(km / 1e6).toLocaleString(undefined, { maximumFractionDigits: km < 1e8 ? 1 : 0 })} million km`;
      this.markers.DrawMarker(spriteBatch, c, this.worldViewProjection, `${Bodies[body].name}  ${far}`, Color.White, 6);
    }
  }

  /** Whether the sun can be seen from `eye`: not behind the planet, nor a nearby hill. */
  IsSunVisibleFrom(eye: vec3) {
    const toSun = this.dayNight.ToSun;
    // Behind the planet: the line to the sun meets the sphere at sea level.
    const fromCentre = vec3.sub(vec3.create(), eye, Centre);
    const along = vec3.dot(fromCentre, toSun);
    const closest = vec3.dot(fromCentre, fromCentre) - along * along;
    if (along < 0 && closest < Radius * Radius)
      return false;
    // Behind the moon or another body, likewise.
    for (let body = 1; body < Bodies.length; body++) {
      const from = vec3.sub(Position(), eye, BodyCentre(body));
      const along = vec3.dot(from, toSun), radius = Bodies[body].radius;
      if (along < 0 && vec3.dot(from, from) - along * along < radius * radius)
        return false;
    }
    // A hill in the way: step along the line to the sun, a few kilometres.
    const point = new Float64Array(3) as unknown as vec3;
    for (let distance = 20; distance < 6000; distance *= 1.35) {
      vec3.scaleAndAdd(point, eye, toSun, distance);
      if (HeightAboveGround(point) < 0)
        return false;
    }
    return true;
  }

  /** Other players' ships that have reported where they are, with their gamertags. */
  VisibleRemoteShips() {
    const session = this.lobby.Session;
    const result: { ship: RemoteShip, name: string, id: string }[] = [];
    for (const gamer of session?.RemoteGamers ?? []) {
      const remote = gamer.Tag as RemoteShip | null;
      if (remote?.HasState && !gamer.HasLeftSession)
        result.push({ ship: remote, name: gamer.Gamertag, id: gamer.Id });
    }
    return result;
  }

  /** The other players' ships, as contacts for the targeting system. */
  Contacts(): Contact[] {
    return this.VisibleRemoteShips().map(({ ship, name, id }) => ({
      Id: id,
      Name: name,
      Position: ship.Position,
      Velocity: ship.Velocity,
      Forward: ship.Forward,
    }));
  }

  /**
   * Draws a ship in its materials (ShipRenderer), its lights kept to glow
   * after the sky.
   * @param world Relative to the camera.
   * @param paint Hull colour for another player's ship; null for ours.
   */
  DrawShip(world: mat4, paint: Color | null, state: Omit<ShipState, 'time'>) {
    this.shipRenderer.Draw(world, this.viewProjection, this.frameLogDepthFar, this.frameUp, this.frameSpace, this.dayNight, paint,
      { ...state, time: performance.now() / 1000 });
  }

  /** Speed and altitude, plus controls help until the player has used touch. */
  DrawHud() {
    const { spriteBatch, ship } = this;
    spriteBatch.Begin();
    const walker = this.walker;
    const power = ship.Throttle < 0 ? 'Airbrakes' : `Throttle ${Math.round(ship.Throttle * 100)}%`;
    // (Out in space, in kilometres: a second, and up.)
    const speed = ship.Speed < 3000 ? `${Math.round(ship.Speed * 3.6)} km/h` : `${Math.round(ship.Speed / 1000).toLocaleString()} km/s`;
    // (Over a giant, from its cloud tops: below them, how deep in.)
    const height = HasGround(BodyAt(ship.Position)) ? ship.Altitude : HeightAboveSea(ship.Position);
    const altitude = Math.abs(height) < 10_000 ? `${Math.round(height)} m` : `${Math.round(height / 1000).toLocaleString()} km`;
    const readout = walker ? 'On foot' : `${speed}    ${altitude}    ${power}`;
    const below = this.controls.TopBottom;
    this.DrawShadowedString(readout, [24, below + 12], 0.9);
    if (!walker) {
      this.Mode.DrawHud(this.modeContext);
      this.targetingHud.Draw(spriteBatch, this.targeting, this.worldViewProjection, this.projection, ship.Position, ship.Forward);
    } else if (!this.CanBoard)
      this.markers.DrawMarker(spriteBatch, ship.Position, this.worldViewProjection, 'Your ship', Color.White);
    if (!walker)
      this.DrawBodyMarkers(spriteBatch);
    const sessionLine = this.SessionSummary();
    if (sessionLine)
      this.DrawShadowedString(sessionLine, [24, below + 54], 0.6);
    if (this.lobby.StatusMessage)
      this.DrawShadowedString(this.lobby.StatusMessage, [24, SpaceGame.screenHeight - 90], 0.6);
    if (!TouchPanel.IsTouchActive && walker)
      this.DrawShadowedString(`W A S D: walk    Arrows / drag: look    Shift: run    Space: jump    ${this.CanBoard ? 'E: board ship' : 'Walk back to the ship to board'}    R: reset    N: travel`, [24, SpaceGame.screenHeight - 44], 0.65);
    else if (!TouchPanel.IsTouchActive)
      this.DrawShadowedString(`${this.CanLeaveShip ? 'E: leave ship    ' : ''}W A S D / arrows: steer    Space / Shift: throttle up / down    ${this.Mode.HelpText || 'R: reset'}${this.ChoosesMode ? '    M: mode' : ''}${this.targeting.Contacts.length > 1 ? '    T: next target' : ''}`, [24, SpaceGame.screenHeight - 44], 0.65);
    if (!this.IsActive && !TouchPanel.IsTouchActive) {
      const text = "Click to fly";
      const size = this.font.MeasureString(text);
      this.DrawShadowedString(text, [(SpaceGame.screenWidth - size[0]) / 2, SpaceGame.screenHeight * 0.68], 1);
    }
    this.controls.Draw(spriteBatch);
    spriteBatch.End();
  }

  /** One line about the session, or the lobby's progress; "" when flying alone. */
  SessionSummary() {
    const { lobby } = this;
    const session = lobby.Session;
    if (!session)
      return lobby.BusyMessage;
    // How connecting is going, small, for reporting when it fails.
    const details = session.Diagnostics ? `\n${session.Diagnostics}` : '';
    if (!session.IsConnected)
      return (session.ReplyCode
        ? "Connecting to the host...\nIf nothing happens, copy your reply code and send it to the host."
        : "Connecting to the host...") + details;
    const count = session.AllGamers.length;
    const others = count - 1;
    const players = others === 0 ? "No one else here yet" : `${others} other ${others === 1 ? "player" : "players"}`;
    return (session.IsHost ? `Hosting: ${players}` : players) + details;
  }

  DrawShadowedString(text: string, position: vec2 | [number, number], scale: number, color: Color = Color.White) {
    this.spriteBatch.DrawString(this.font, text, [position[0] + 1, position[1] + 1], Color.Black, 0, [0, 0], scale);
    this.spriteBatch.DrawString(this.font, text, position, color, 0, [0, 0], scale);
  }
}
