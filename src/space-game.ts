import { mat4, vec2, vec3, vec4 } from "gl-matrix";
import BasicEffect from "./core/BasicEffect";
import Game from "./core/Game";
import type NetworkSession from "./core/NetworkSession";
import type { LocalNetworkGamer } from "./core/NetworkSession";
import OnScreenControls, { type OnScreenButton } from "./core/OnScreenControls";
import PacketReader from "./core/PacketReader";
import PacketWriter from "./core/PacketWriter";
import SessionLobby from "./core/SessionLobby";
import SpriteBatch from "./core/SpriteBatch";
import SpriteFont from "./core/SpriteFont";
import TouchPanel from "./core/TouchPanel";
import RemoteShip from "./space/RemoteShip";
import Ship, { type ShipInput } from "./space/Ship";
import { ShipSender, WriteShipSnapshot } from "./space/ShipSync";
import ShipModel, { type ShipPart } from "./space/ShipModel";
import TerrainRenderer, { TerrainProjection } from "./space/TerrainRenderer";
import Buttons from "./types/Buttons";
import Color from "./types/Color";
import type GameTime from "./types/GameTime";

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
 */
export default class SpaceGame extends Game {
  static readonly screenWidth = 1280;
  static readonly screenHeight = 720;

  private spriteBatch!: SpriteBatch;
  private readonly font: SpriteFont;
  private effect!: BasicEffect;
  private terrain!: TerrainRenderer;
  private shipParts: ShipPart[] = [];
  private controls!: OnScreenControls;
  private readonly ship = new Ship();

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
  /** Joining: move alongside the host when its first packet arrives. */
  private meetHostOnFirstPacket = false;

  private readonly view = mat4.create();
  private readonly projection = mat4.create();
  private readonly viewProjection = mat4.create();
  private readonly world = mat4.create();
  private readonly clipPosition = vec4.create();

  constructor(gl: WebGL2RenderingContext) {
    super(gl, SpaceGame.screenWidth, SpaceGame.screenHeight);
    // The ship scales everything by deltaTime, so update with the real time between updates.
    this.IsFixedTimeStep = false;
    this.font = new SpriteFont(gl);
  }

  protected override async LoadContent() {
    const { gl } = this;
    this.spriteBatch = new SpriteBatch(gl);
    this.effect = new BasicEffect(gl);
    this.terrain = new TerrainRenderer(gl);
    this.shipParts = ShipModel(gl);
    this.controls = new OnScreenControls(this.Content, this.font, SpaceGame.screenWidth, SpaceGame.screenHeight);
    // Sunlight for the ship matches the terrain's.
    this.effect.DirectionalLights[0].Direction = vec3.clone(this.terrain.SunDirection);

    // Opened from an invite link: join straight away.
    if (this.lobby.JoinFromInviteInAddress())
      this.Canvas.focus();
  }

  protected override UnloadContent() {
    this.lobby.LeaveSession();
  }

  protected override Update(gameTime: GameTime) {
    const { Input: input, lobby } = this;

    this.controls.Update(this.ButtonsForCurrentState(), 'top-right', input, TouchPanel.IsTouchActive);
    if (input.IsNewPress('KeyR', Buttons.Start))
      this.ResetShip();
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

    this.shipInput = this.ReadShipInput();
    this.ship.Update(this.shipInput, gameTime.deltaTime);
    this.UpdateNetworkSession(gameTime.deltaTime);
  }

  /** Reset, plus hosting and joining when alone or the session's buttons when not. */
  ButtonsForCurrentState(): OnScreenButton[] {
    const { lobby } = this;
    const shortcutHint = (key: string) => TouchPanel.IsTouchActive ? '' : ` (${key})`;
    const reset: OnScreenButton = { label: `Reset${shortcutHint('R')}`, onPress: () => this.ResetShip() };
    if (lobby.Session)
      return [reset, ...lobby.SessionButtons(shortcutHint)];
    if (lobby.BusyMessage)
      return [reset];
    return [
      reset,
      { label: `Host a game${shortcutHint('H')}`, onPress: () => lobby.CreateSession() },
      { label: `Join in this browser${shortcutHint('J')}`, onPress: () => lobby.JoinSession() },
      { label: `Paste an invite link${shortcutHint('Ctrl+V')}`, onPress: () => lobby.PasteFromClipboard() },
    ];
  }

  /** Back to the start; in a session, each player has their own starting place. */
  ResetShip() {
    this.ship.Reset(this.LocalJoinOrder());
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
      if (!e.Gamer.IsLocal)
        this.shipSender.RequestSend();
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
      WriteShipSnapshot(this.packetWriter, now, this.ship, this.shipInput);
      gamer.SendLatest(this.packetWriter, 'ship');
      this.shipSender.Sent(this.ship, this.shipInput, now);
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
      let remote = sender.Tag as RemoteShip | null;
      if (!remote)
        sender.Tag = remote = new RemoteShip(sender.JoinOrder);
      remote.ReadShipPacket(reader);

      if (this.meetHostOnFirstPacket && sender.IsHost) {
        // Just joined: fly in formation with the host, on alternate sides.
        this.meetHostOnFirstPacket = false;
        const order = this.LocalJoinOrder();
        const side = Math.ceil(order / 2) * (order % 2 ? 20 : -20) || 20;
        this.ship.PlaceBeside(remote.Position, remote.Yaw, remote.Speed, side);
      }
    }
  }

  /** Combines keyboard, gamepad and on-screen sticks into one set of controls. */
  ReadShipInput(): ShipInput {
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

    let throttle = (input.GamePad?.buttons[Buttons.RightTrigger]?.value ?? 0) - (input.GamePad?.buttons[Buttons.LeftTrigger]?.value ?? 0);
    if (input.IsKeyDown('Space'))
      throttle = 1;
    else if (input.IsKeyDown('ShiftLeft') || input.IsKeyDown('ShiftRight'))
      throttle = -1;

    // On-screen sticks: left steers, right's vertical axis is the throttle.
    if (this.controls.LeftStick.touchId !== null)
      vec2.copy(steer, this.controls.LeftStick.Value);
    if (this.controls.RightStick.touchId !== null)
      throttle = this.controls.RightStick.Value[1];

    if (vec2.length(steer) > 1)
      vec2.normalize(steer, steer);
    return { Steer: steer, Throttle: throttle };
  }

  protected override Draw() {
    const { gl, ship } = this;
    const [r, g, b] = this.terrain.FogColor;
    gl.clearColor(r, g, b, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    TerrainProjection(this.projection, this.BackBufferWidth / this.BackBufferHeight);
    mat4.lookAt(this.view, ship.CameraPosition, ship.CameraTarget, [0, 1, 0]);
    mat4.multiply(this.viewProjection, this.projection, this.view);

    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    this.terrain.Draw(this.viewProjection, ship.CameraPosition, ship.CameraPosition);

    this.DrawShip(ship.GetWorldMatrix(this.world), null);
    for (const remote of this.VisibleRemoteShips())
      this.DrawShip(remote.ship.GetWorldMatrix(this.world), remote.ship.Color);
    gl.disable(gl.DEPTH_TEST);

    this.DrawHud();
  }

  /** Other players' ships that have reported where they are, with their gamertags. */
  VisibleRemoteShips() {
    const session = this.lobby.Session;
    const result: { ship: RemoteShip, name: string }[] = [];
    for (const gamer of session?.RemoteGamers ?? []) {
      const remote = gamer.Tag as RemoteShip | null;
      if (remote?.HasState && !gamer.HasLeftSession)
        result.push({ ship: remote, name: gamer.Gamertag });
    }
    return result;
  }

  /**
   * Draws a ship, one part at a time (each has its own colour).
   * @param paint Hull colour for another player's ship; null for ours.
   */
  DrawShip(world: mat4, paint: Color | null) {
    const { effect, gl } = this;
    effect.World = world;
    effect.View = this.view;
    effect.Projection = this.projection;
    for (const part of this.shipParts) {
      effect.DiffuseColor = paint && part.painted ? paint : part.color;
      effect.LightingEnabled = !part.emissive;
      effect.Apply();
      part.mesh.Draw(gl);
    }
  }

  /**
   * Names and distances of other ships, above each ship, or at the edge of
   * the screen in its direction when it's out of view.
   */
  DrawRemoteShipLabels() {
    const width = SpaceGame.screenWidth, height = SpaceGame.screenHeight, margin = 40;
    for (const { ship: remote, name } of this.VisibleRemoteShips()) {
      const clip = vec4.transformMat4(this.clipPosition, [remote.Position[0], remote.Position[1], remote.Position[2], 1], this.viewProjection);
      const distance = vec3.distance(remote.Position, this.ship.Position);
      const text = `${name}  ${distance < 1000 ? `${Math.round(distance)} m` : `${(distance / 1000).toFixed(1)} km`}`;
      const size = this.font.MeasureString(text);
      const scale = 0.55;

      // Screen position, measured from the centre.
      let x: number, y: number;
      if (clip[3] > 0) {
        x = clip[0] / clip[3] * width / 2;
        y = -clip[1] / clip[3] * height / 2 - 28;
      } else {
        // Behind the camera: point the way to turn.
        x = -clip[0] * 1e4;
        y = height;
      }
      const limitX = width / 2 - margin - size[0] * scale / 2, limitY = height / 2 - margin;
      const outOfView = clip[3] <= 0 || Math.abs(x) > limitX || Math.abs(y) > limitY;
      if (outOfView) {
        // Slide to the edge along the line from the centre.
        const shrink = Math.min(limitX / Math.max(Math.abs(x), 1e-6), limitY / Math.max(Math.abs(y), 1e-6), 1);
        x *= shrink;
        y *= shrink;
      }
      this.DrawShadowedString(text, [width / 2 + x - size[0] * scale / 2, height / 2 + y - size[1] * scale / 2], scale);
    }
  }

  /** Speed and altitude, plus controls help until the player has used touch. */
  DrawHud() {
    const { spriteBatch, ship } = this;
    spriteBatch.Begin();
    const readout = `${Math.round(ship.Speed * 3.6)} km/h    ${Math.round(ship.Altitude)} m`;
    this.DrawShadowedString(readout, [24, 20], 0.9);
    this.DrawRemoteShipLabels();
    const sessionLine = this.SessionSummary();
    if (sessionLine)
      this.DrawShadowedString(sessionLine, [24, 62], 0.6);
    if (this.lobby.StatusMessage)
      this.DrawShadowedString(this.lobby.StatusMessage, [24, SpaceGame.screenHeight - 90], 0.6);
    if (!TouchPanel.IsTouchActive)
      this.DrawShadowedString('W A S D / arrows: steer    Space: faster    Shift: slower    R: reset', [24, SpaceGame.screenHeight - 44], 0.65);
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
    if (!session.IsConnected)
      return "Waiting for the host to accept you.\nCopy your reply code and send it to the host.";
    const count = session.AllGamers.length;
    const others = count - 1;
    const players = others === 0 ? "No one else here yet" : `${others} other ${others === 1 ? "player" : "players"}`;
    return session.IsHost ? `Hosting: ${players}` : players;
  }

  DrawShadowedString(text: string, position: vec2, scale: number) {
    this.spriteBatch.DrawString(this.font, text, [position[0] + 1, position[1] + 1], Color.Black, 0, [0, 0], scale);
    this.spriteBatch.DrawString(this.font, text, position, Color.White, 0, [0, 0], scale);
  }
}
