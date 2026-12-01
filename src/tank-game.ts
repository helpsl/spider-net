// Ported from PeerToPeerGame.cs in the XNA Game Studio 4.0 sample
// "Network Architecture: Peer-to-Peer".
// Microsoft XNA Community Game Platform
// Copyright (C) Microsoft Corporation. All rights reserved.
// This file is a derivative of that sample and is licensed under the
// Microsoft Permissive License (Ms-PL); see LICENSES/Ms-PL.txt.

import { vec2 } from "gl-matrix";
import Game from "./core/Game";
import type GraphicsDevice from "./core/GraphicsDevice";
import OnScreenControls, { type ButtonLayout, type OnScreenButton } from "./core/OnScreenControls";
import TouchPanel from "./core/TouchPanel";
import type NetworkSession from "./core/NetworkSession";
import type { GamerJoinedEventArgs, LocalNetworkGamer } from "./core/NetworkSession";
import SessionLobby from "./core/SessionLobby";
import SendDataOptions from "./core/net/SendDataOptions";
import PacketReader from "./core/PacketReader";
import PacketWriter from "./core/PacketWriter";
import SpriteBatch, { SpriteEffects } from "./core/SpriteBatch";
import SpriteFont from "./core/SpriteFont";
import Tank from "./tank";
import Buttons from "./types/Buttons";
import Color from "./types/Color";

/// <summary>
/// Sample showing how to implement a simple multiplayer
/// network session, using a peer-to-peer network topology.
/// </summary>
export default class TankGame extends Game {
  static readonly screenWidth = 1067;
  static readonly screenHeight = 600;

  static readonly maxGamers = 16;
  static readonly maxLocalGamers = 1;

  spriteBatch!: SpriteBatch;
  readonly font: SpriteFont;

  /** Thumbsticks and buttons for touch screens (buttons work with a mouse too). */
  controls!: OnScreenControls;

  /** Creating, joining and inviting: shared with the other networked games. */
  readonly lobby = new SessionLobby({
    MaxGamers: TankGame.maxGamers,
    MaxLocalGamers: TankGame.maxLocalGamers,
    OnSessionStarted: (session) => this.HookSessionEvents(session),
  });

  get networkSession(): NetworkSession | null {
    return this.lobby.Session;
  }

  packetWriter = new PacketWriter();
  packetReader = new PacketReader();

  constructor(gpu: GraphicsDevice) {
    super(gpu, TankGame.screenWidth, TankGame.screenHeight);
    this.font = new SpriteFont(gpu);
  }


  /// <summary>
  /// Load your content.
  /// </summary>
  protected override async LoadContent() {
    this.spriteBatch = new SpriteBatch(this.gpu, this.BackBufferWidth, this.BackBufferHeight);
    this.Content.RootDirectory = SITE_BASE_PATH;
    await Promise.all([this.Content.Load("Tank"), this.Content.Load("Turret")]);
    this.controls = new OnScreenControls(this.Content, this.font, TankGame.screenWidth, TankGame.screenHeight);

    // Opened from an invite link: join straight away, and drop the code from
    // the address so reloading doesn't reuse the (single-use) invite.
    if (this.lobby.JoinFromInviteInAddress())
      this.Canvas.focus();
  }

  protected override UnloadContent() {
    this.lobby.LeaveSession();
  }

  /// <summary>
  /// Allows the game to run logic.
  /// </summary>
  protected override Update() {
    const [buttons, layout] = this.ButtonsForCurrentScreen();
    this.controls.Update(buttons, layout, this.Input,
      !!this.networkSession?.IsConnected && TouchPanel.IsTouchActive);

    if (!this.networkSession) {
      // If we are not in a network session, update the
      // menu screen that will let us create or join one.
      this.UpdateMenuScreen();
    }
    else {
      // If we are in a network session, update it.
      this.UpdateNetworkSession();
    }
  }


  /// <summary>
  /// The on-screen buttons for the current state. Each mirrors a keyboard
  /// shortcut, shown in brackets unless the player is using touch.
  /// </summary>
  ButtonsForCurrentScreen(): [OnScreenButton[], ButtonLayout] {
    const shortcutHint = (k: string) => TouchPanel.IsTouchActive ? '' : ` (${k})`;
    const { lobby } = this;
    if (!lobby.Session) {
      if (lobby.BusyMessage)
        return [[], 'center'];
      return [[
        { label: `Host a game${shortcutHint('A')}`, onPress: () => lobby.CreateSession() },
        { label: `Join a game in this browser${shortcutHint('B')}`, onPress: () => lobby.JoinSession() },
        { label: `Paste an invite link${shortcutHint('Ctrl+V')}`, onPress: () => lobby.PasteFromClipboard() },
      ], 'center'];
    }
    return [lobby.SessionButtons(shortcutHint), 'top-right'];
  }

  /// <summary>
  /// Menu screen provides options to create or join network sessions.
  /// </summary>
  UpdateMenuScreen() {
    if (this.lobby.BusyMessage)
      return;

    if (this.Input.IsNewPress('KeyA', Buttons.A)) {
      // Create a new session?
      this.lobby.CreateSession();
    }
    else if (this.Input.IsNewPress('KeyB', Buttons.B)) {
      // Join an existing session?
      this.lobby.JoinSession();
    }
  }

  /// <summary>
  /// After creating or joining a network session, we must subscribe to
  /// some events so we will be notified when the session changes state.
  /// (The lobby handles SessionEnded, returning to the menu with the reason.)
  /// </summary>
  HookSessionEvents(session: NetworkSession) {
    session.GamerJoined = this.GamerJoinedEventHandler.bind(this);
  }

  /// <summary>
  /// This event handler will be called whenever a new gamer joins the session.
  /// We use it to allocate a Tank object, and associate it with the new gamer.
  /// </summary>
  GamerJoinedEventHandler(e: GamerJoinedEventArgs) {
    if (!this.networkSession)
      throw new Error("GamerJoined but there's no active network session!");
    const gamerIndex = this.networkSession.AllGamers.indexOf(e.Gamer);

    e.Gamer.Tag = new Tank(gamerIndex, this.Content, TankGame.screenWidth, TankGame.screenHeight);
    console.info(`Gamer joined: ${e.Gamer.Gamertag}${e.Gamer.IsLocal ? ' (local)' : ''}`);
  }

  /// <summary>
  /// Handles text pasted into the game: an invite link on the menu, or a
  /// reply code while hosting.
  /// </summary>
  override OnPaste(text: string) {
    this.lobby.OnPaste(text);
  }

  /// <summary>
  /// Updates the state of the network session, moving the tanks
  /// around and synchronizing their state over the network.
  /// </summary>
  UpdateNetworkSession() {
    if (!this.networkSession)
      throw new Error("UpdateNetworkSession but there's no active network session!");

    // Invite, reply-code and leave shortcuts.
    if (!this.lobby.UpdateSessionShortcuts(this.Input))
      return;

    // Update our locally controlled tanks, and send their
    // latest position data to everyone in the session.
    if (!this.networkSession)
      return;
    for (const gamer of this.networkSession.LocalGamers) {
      this.UpdateLocalGamer(gamer);
    }

    // Pump the underlying session object.
    this.networkSession.Update();

    // Make sure the session has not ended.
    if (!this.networkSession)
      return;

    // Read any packets telling us the positions of remotely controlled tanks.
    for (const gamer of this.networkSession.LocalGamers) {
      this.ReadIncomingPackets(gamer);
    }
  }

  /// <summary>
  /// Helper for updating a locally controlled gamer.
  /// </summary>
  UpdateLocalGamer(gamer: LocalNetworkGamer) {
    // Look up what tank is associated with this local player.
    const localTank = gamer.Tag as Tank | null;
    if (!localTank)
      return;

    // Update the tank.
    this.ReadTankInputs(localTank, gamer.SignedInGamer.PlayerIndex);

    localTank.Update();

    // Write the tank state into a network packet.
    this.packetWriter.Write(localTank.Position);
    this.packetWriter.Write(localTank.TankRotation);
    this.packetWriter.Write(localTank.TurretRotation);

    // Send the data to everyone in the session.
    gamer.SendData(this.packetWriter, SendDataOptions.InOrder);
  }

  /// <summary>
  /// Helper for reading incoming network packets.
  /// </summary>
  ReadIncomingPackets(gamer: LocalNetworkGamer) {
    // Keep reading as long as incoming packets are available.
    while (gamer.IsDataAvailable) {
      // Read a single packet from the network.
      const sender = gamer.ReceiveData(this.packetReader);

      // Discard packets sent by local gamers: we already know their state!
      if (sender.IsLocal || sender.HasLeftSession)
        continue;

      // Look up the tank associated with whoever sent this packet.
      const remoteTank = sender.Tag as Tank | null;
      if (!remoteTank)
        continue;

      // Read the state of this tank from the network packet.
      remoteTank.Position = this.packetReader.ReadVector2();
      remoteTank.TankRotation = this.packetReader.ReadSingle();
      remoteTank.TurretRotation = this.packetReader.ReadSingle();
    }
  }

  /// <summary>
  /// This is called when the game should draw itself.
  /// </summary>
  protected override Draw() {
    if (!this.networkSession) {
      // If we are not in a network session, draw the
      // menu screen that will let us create or join one.
      this.DrawMenuScreen();
    }
    else {
      // If we are in a network session, draw it.
      this.DrawNetworkSession();
    }
    this.DrawStatusAndPrompts();
  }


  /// <summary>
  /// Draws the startup screen used to create and join network sessions.
  /// </summary>
  DrawMenuScreen() {
    let message = "";

    if (this.lobby.ErrorMessage)
      message += "Error:\n" + this.lobby.ErrorMessage + "\n\n";

    // The options themselves are on-screen buttons (see CurrentButtons).
    if (this.lobby.BusyMessage)
      message += this.lobby.BusyMessage;

    this.spriteBatch.Begin();
    this.DrawShadowedString(message, [160, 60], 1);
    this.spriteBatch.End();
  }


  /// <summary>
  /// Draws the state of an active network session.
  /// </summary>
  DrawNetworkSession() {
    const session = this.networkSession;
    if (!session)
      throw new Error("DrawNetworkSession but there's no active network session!");
    const { spriteBatch } = this;
    spriteBatch.Begin();

    // For each person in the session...
    for (const gamer of session.AllGamers) {
      // Look up the tank object belonging to this network gamer.
      const tank = gamer.Tag as Tank | null;
      if (!tank)
        continue;

      // Draw the tank.
      tank.Draw(spriteBatch);

      // Draw a gamertag label.
      let label = gamer.Gamertag;
      let labelColor = Color.Black;
      const labelOffset: vec2 = [100, 150];

      if (gamer.IsHost)
        label += " (host)";

      // Flash the gamertag to yellow when the player is talking.
      if (gamer.IsTalking)
        labelColor = Color.Yellow;

      spriteBatch.DrawString(this.font, label, tank.Position, labelColor, 0,
        labelOffset, vec2.fromValues(0.6, 0.6), SpriteEffects.None, 0);
    }

    // Session help along the top.
    let help = `${session.AllGamers.length} of ${session.MaxGamers} players`;
    if (!session.IsHost && !session.IsConnected)
      help = session.ReplyCode
        ? "Connecting to the host...\nIf nothing happens, copy your reply code and send it to the host."
        : "Connecting to the host...";
    this.DrawShadowedString(help, [16, 12], 0.6);

    spriteBatch.End();
  }

  /// <summary>
  /// Draws status messages, and a prompt when the game doesn't have focus.
  /// </summary>
  DrawStatusAndPrompts() {
    const { spriteBatch } = this;
    spriteBatch.Begin();
    if (this.lobby.StatusMessage)
      this.DrawShadowedString(this.lobby.StatusMessage, [16, TankGame.screenHeight - 36], 0.6);
    // Keyboard players need the canvas focused; touch and buttons don't.
    if (!this.IsActive && !TouchPanel.IsTouchActive) {
      const text = "Click to play";
      const size = this.font.MeasureString(text);
      this.DrawShadowedString(text, [(TankGame.screenWidth - size[0]) / 2, TankGame.screenHeight - 110], 1);
    }
    this.controls.Draw(spriteBatch);
    spriteBatch.End();
  }

  DrawShadowedString(text: string, position: vec2, scale: number) {
    this.spriteBatch.DrawString(this.font, text, [position[0] + 1, position[1] + 1], Color.Black, 0, [0, 0], scale);
    this.spriteBatch.DrawString(this.font, text, position, Color.White, 0, [0, 0], scale);
  }



  /// <summary>
  /// Reads input data from keyboard and gamepad, and stores
  /// it into the specified tank object.
  /// </summary>
  ReadTankInputs(tank: Tank, _playerIndex: number) {
    // Read the gamepad. There's one local player per browser, so this is
    // always the first gamepad whatever the player index.
    const input = this.Input;
    const tankInput = input.ThumbStick('Left');
    const turretInput = input.ThumbStick('Right');

    // Read the keyboard.
    if (input.IsKeyDown('ArrowLeft'))
      tankInput[0] = -1;
    else if (input.IsKeyDown('ArrowRight'))
      tankInput[0] = 1;

    if (input.IsKeyDown('ArrowUp'))
      tankInput[1] = 1;
    else if (input.IsKeyDown('ArrowDown'))
      tankInput[1] = -1;

    if (input.IsKeyDown('KeyA'))
      turretInput[0] = -1;
    else if (input.IsKeyDown('KeyD'))
      turretInput[0] = 1;

    if (input.IsKeyDown('KeyW'))
      turretInput[1] = 1;
    else if (input.IsKeyDown('KeyS'))
      turretInput[1] = -1;


    // On-screen thumbsticks (touch), when in use.
    if (this.controls.LeftStick.touchId !== null)
      vec2.copy(tankInput, this.controls.LeftStick.Value);
    if (this.controls.RightStick.touchId !== null)
      vec2.copy(turretInput, this.controls.RightStick.Value);

    // Normalize the input vectors.
    if (vec2.length(tankInput) > 1)
      vec2.normalize(tankInput, tankInput);

    if (vec2.length(turretInput) > 1)
      vec2.normalize(turretInput, turretInput);

    // Store these input values into the tank object.
    tank.TankInput = tankInput;
    tank.TurretInput = turretInput;
  }
}
