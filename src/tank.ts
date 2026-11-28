// Ported from Tank.cs in the XNA Game Studio 4.0 sample
// "Network Architecture: Peer-to-Peer".
// Microsoft XNA Community Game Platform
// Copyright (C) Microsoft Corporation. All rights reserved.
// This file is a derivative of that sample and is licensed under the
// Microsoft Permissive License (Ms-PL); see LICENSES/Ms-PL.txt.

import { type ReadonlyVec2, vec2 } from "gl-matrix";
import type ContentManager from "./core/ContentManager";
import SpriteBatch, { SpriteEffects } from "./core/SpriteBatch";
import Color from "./types/Color";
import type Texture2D from "./types/Texture2D";

/// <summary>
/// Each player controls a tank, which they can drive around the screen.
/// This class implements the logic for moving and drawing the tank, and
/// responds to input that is passed in from outside. The Tank class does
/// not implement any networking functionality, however: that is all
/// handled by the main game class.
/// </summary>
export default class Tank {
  // Constants control how fast the tank moves and turns.
  private static readonly TankTurnRate = 0.01;
  private static readonly TurretTurnRate = 0.03;
  private static readonly TankSpeed = 0.3;
  private static readonly TankFriction = 0.9;

  // The current position and rotation of the tank.
  public Position: vec2;
  public Velocity: vec2 = [0, 0];
  public TankRotation: number;
  public TurretRotation: number;

  // Input controls can be read from keyboard, gamepad, or the network.
  public TankInput: vec2 = [0, 0];
  public TurretInput: vec2 = [0, 0];

  // Textures used to draw the tank.
  private readonly tankTexture: Texture2D;
  private readonly turretTexture: Texture2D;

  screenSize: vec2;

  /// <summary>
  /// Constructs a new Tank instance.
  /// </summary>
  constructor(gamerIndex: number, content: ContentManager, screenWidth: number, screenHeight: number) {
    // Use the gamer index to compute a starting position, so each player
    // starts in a different place as opposed to all on top of each other.
    this.Position = [
      screenWidth / 4 + (gamerIndex % 5) * screenWidth / 8,
      // Lower than the original's quarter-height row, clear of the on-screen buttons.
      screenHeight * 0.4 + Math.floor(gamerIndex / 5) * screenHeight / 5
    ];

    this.TankRotation = -Math.PI / 2.0;
    this.TurretRotation = -Math.PI / 2.0;

    this.tankTexture = content.Get("Tank");
    this.turretTexture = content.Get("Turret");

    this.screenSize = [screenWidth, screenHeight];
  }


  /// <summary>
  /// Moves the tank in response to the current input settings.
  /// </summary>
  Update() {
    // Gradually turn the tank and turret to face the requested direction.
    this.TankRotation = Tank.TurnToFace(this.TankRotation, this.TankInput, Tank.TankTurnRate);
    this.TurretRotation = Tank.TurnToFace(this.TurretRotation, this.TurretInput, Tank.TurretTurnRate);

    // How close the desired direction is the tank facing?
    const tankForward: vec2 = [
      Math.cos(this.TankRotation),
      Math.sin(this.TankRotation)
    ];

    const targetForward: vec2 = [
      this.TankInput[0],
      -this.TankInput[1]
    ];

    const facingForward = vec2.dot(tankForward, targetForward);

    // If we have finished turning, also start moving forward.
    if (facingForward > 0)
      vec2.scaleAndAdd(
        this.Velocity,
        this.Velocity,
        tankForward,
        facingForward * facingForward * Tank.TankSpeed
      );

    // Update the position and velocity.
    vec2.add(this.Position, this.Position, this.Velocity);
    vec2.scale(this.Velocity, this.Velocity, Tank.TankFriction);

    // Clamp so the tank cannot drive off the edge of the screen.
    vec2.min(this.Position, this.Position, this.screenSize);
    vec2.max(this.Position, this.Position, [0, 0]);
  }


  /// <summary>
  /// Gradually rotates the tank to face the specified direction.
  /// </summary>
  static TurnToFace(rotation: number, target: ReadonlyVec2, turnRate: number) {
    if (vec2.exactEquals(target, [0, 0]))
      return rotation;

    const angle = Math.atan2(-target[1], target[0]);

    let difference = rotation - angle;

    while (difference > Math.PI)
      difference -= Math.PI * 2.0;

    while (difference < -Math.PI)
      difference += Math.PI * 2.0;

    turnRate *= Math.abs(difference);

    if (difference < 0)
      return rotation + Math.min(turnRate, -difference);
    else
      return rotation - Math.min(turnRate, difference);
  }


  /// <summary>
  /// Draws the tank and turret.
  /// </summary>
  Draw(spriteBatch: SpriteBatch) {
    const origin: vec2 = [
      this.tankTexture.Width / 2,
      this.tankTexture.Height / 2
    ];

    spriteBatch.Draw(this.tankTexture, this.Position, null, Color.White,
      this.TankRotation, origin, 1, SpriteEffects.None, 0);

    spriteBatch.Draw(this.turretTexture, this.Position, null, Color.White,
      this.TurretRotation, origin, 1, SpriteEffects.None, 0);
  }
}
