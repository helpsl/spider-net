// Ported from Primitives3DGame.cs in the XNA Game Studio 4.0 sample
// "Primitives3D".
// Microsoft XNA Community Game Platform
// Copyright (C) Microsoft Corporation. All rights reserved.
// This file is a derivative of that sample and is licensed under the
// Microsoft Permissive License (Ms-PL); see LICENSES/Ms-PL.txt.

import { mat4 } from "gl-matrix";
import BasicEffect from "./core/BasicEffect";
import Game from "./core/Game";
import PrimitiveMesh from "./core/PrimitiveMesh";
import SpriteBatch from "./core/SpriteBatch";
import SpriteFont from "./core/SpriteFont";
import CubePrimitive from "./core/primitives/CubePrimitive";
import CylinderPrimitive from "./core/primitives/CylinderPrimitive";
import SpherePrimitive from "./core/primitives/SpherePrimitive";
import TeapotPrimitive from "./core/primitives/TeapotPrimitive";
import TorusPrimitive from "./core/primitives/TorusPrimitive";
import Buttons from "./types/Buttons";
import Color from "./types/Color";
import type GameTime from "./types/GameTime";

/// <summary>
/// This sample shows how to draw 3D geometric primitives
/// such as cubes, spheres, and cylinders.
/// </summary>
export default class Primitives3DGame extends Game {
  static readonly screenWidth = 1067;
  static readonly screenHeight = 600;

  spriteBatch!: SpriteBatch;
  readonly spriteFont: SpriteFont;
  effect!: BasicEffect;

  // Store a list of primitive models, plus which one is currently selected.
  // Open models (the teapot: you can see inside past its lid) are drawn two-sided.
  primitives: { mesh: PrimitiveMesh, twoSided: boolean }[] = [];
  currentPrimitiveIndex = 0;

  // Store a list of tint colors, plus which one is currently selected.
  colors: Color[] = [
    Color.Red,
    Color.Green,
    Color.Blue,
    Color.White,
    Color.Black,
  ];
  currentColorIndex = 0;

  // Are we rendering in wireframe mode?
  isWireframe = false;

  private readonly world = mat4.create();
  private readonly view = mat4.create();
  private readonly projection = mat4.create();

  constructor(gl: WebGL2RenderingContext) {
    super(gl, Primitives3DGame.screenWidth, Primitives3DGame.screenHeight);
    this.spriteFont = new SpriteFont(gl);
  }

  /// <summary>
  /// Load your graphics content.
  /// </summary>
  protected override async LoadContent() {
    const { gl } = this;
    this.spriteBatch = new SpriteBatch(gl, this.BackBufferWidth, this.BackBufferHeight);
    this.effect = new BasicEffect(gl);

    this.primitives.push({ mesh: new PrimitiveMesh(gl, CubePrimitive()), twoSided: false });
    this.primitives.push({ mesh: new PrimitiveMesh(gl, SpherePrimitive()), twoSided: false });
    this.primitives.push({ mesh: new PrimitiveMesh(gl, CylinderPrimitive()), twoSided: false });
    this.primitives.push({ mesh: new PrimitiveMesh(gl, TorusPrimitive()), twoSided: false });
    this.primitives.push({ mesh: new PrimitiveMesh(gl, TeapotPrimitive()), twoSided: true });
  }

  /// <summary>
  /// Allows the game to run logic.
  /// </summary>
  protected override Update() {
    this.HandleInput();
  }

  /// <summary>
  /// This is called when the game should draw itself.
  /// </summary>
  protected override Draw(gameTime: GameTime) {
    const { gl, effect } = this;

    // Create camera matrices, making the object spin.
    const time = gameTime.elapsedTime;
    const yaw = time * 0.4;
    const pitch = time * 0.7;
    const roll = time * 1.1;

    const aspect = gl.drawingBufferWidth / gl.drawingBufferHeight;
    mat4.fromYRotation(this.world, yaw);
    mat4.rotateX(this.world, this.world, pitch);
    mat4.rotateZ(this.world, this.world, roll);
    mat4.lookAt(this.view, [0, 0, 2.5], [0, 0, 0], [0, 1, 0]);
    mat4.perspective(this.projection, 1, aspect, 1, 10);

    // The ported primitives wind front faces counter-clockwise, WebGL's default.
    const current = this.primitives[this.currentPrimitiveIndex];
    gl.enable(gl.DEPTH_TEST);
    if (this.isWireframe || current.twoSided)
      gl.disable(gl.CULL_FACE);
    else
      gl.enable(gl.CULL_FACE);

    // Draw the current primitive.
    effect.World = this.world;
    effect.View = this.view;
    effect.Projection = this.projection;
    effect.DiffuseColor = this.colors[this.currentColorIndex];
    effect.Apply();
    current.mesh.Draw(gl, this.isWireframe);

    // Reset the render state for 2D drawing.
    gl.enable(gl.CULL_FACE);
    gl.disable(gl.DEPTH_TEST);

    // Draw overlay text.
    const text = "A or click the top half = Change primitive\n" +
      "B or click bottom left = Change color\n" +
      "Y or click bottom right = Toggle wireframe";

    this.spriteBatch.Begin();
    this.spriteBatch.DrawString(this.spriteFont, text, [48, 48], Color.White, 0, [0, 0], 0.8);
    this.spriteBatch.End();
  }

  /// <summary>
  /// Handles input for changing settings: keys, gamepad buttons, or a click
  /// or tap on part of the screen.
  /// </summary>
  HandleInput() {
    const input = this.Input;
    const width = this.BackBufferWidth;
    const height = this.BackBufferHeight;
    const halfWidth = width / 2;
    const halfHeight = height / 2;

    // Change primitive?
    if (input.IsNewPress('KeyA', Buttons.A) || input.IsNewTap(0, 0, width, halfHeight))
      this.currentPrimitiveIndex = (this.currentPrimitiveIndex + 1) % this.primitives.length;

    // Change color?
    if (input.IsNewPress('KeyB', Buttons.B) || input.IsNewTap(0, halfHeight, halfWidth, halfHeight))
      this.currentColorIndex = (this.currentColorIndex + 1) % this.colors.length;

    // Toggle wireframe?
    if (input.IsNewPress('KeyY', Buttons.Y) || input.IsNewTap(halfWidth, halfHeight, halfWidth, halfHeight))
      this.isWireframe = !this.isWireframe;
  }
}
