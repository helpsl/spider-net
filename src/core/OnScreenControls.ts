import { vec2, type ReadonlyVec2 } from "gl-matrix";
import type Color from "../types/Color";
import type ContentManager from "./ContentManager";
import type InputState from "./InputState";
import type SpriteBatch from "./SpriteBatch";
import type SpriteFont from "./SpriteFont";

export interface OnScreenButton {
  label: string;
  onPress: () => void;
}

/** Where a set of buttons is laid out. */
export type ButtonLayout = 'top-right' | 'center' | 'bottom-center';

interface Rect { x: number, y: number, w: number, h: number }

/** A floating thumbstick: it centres wherever the finger lands in its half of the screen. */
class VirtualStick {
  touchId: number | null = null;
  origin = vec2.create();
  /** -1..1 on each axis, Y up (like a gamepad thumbstick in XNA). */
  readonly Value = vec2.create();
}

const ButtonHeight = 64;
const ButtonGap = 12;
const ButtonPadding = 26;
const ButtonTextScale = 0.75;
const StickRadius = 110;

/**
 * Touch and mouse controls drawn in the canvas: two virtual thumbsticks
 * (left half of the screen and right half) and a set of tappable buttons.
 * Call Update once per game update and Draw inside a SpriteBatch.
 */
export default class OnScreenControls {
  readonly LeftStick = new VirtualStick();
  readonly RightStick = new VirtualStick();

  private readonly font: SpriteFont;
  private readonly circle;
  private readonly pixel;
  private readonly width: number;
  private readonly height: number;
  private buttons: { button: OnScreenButton, rect: Rect }[] = [];
  /** Where the top-right buttons end, pixels down (more when they wrap onto more rows): for what's drawn below them. */
  TopBottom = 80;
  private sticksVisible = false;

  constructor(content: ContentManager, font: SpriteFont, width: number, height: number) {
    this.font = font;
    this.width = width;
    this.height = height;
    this.circle = content.CreateFromImage('OnScreenControls/circle', OnScreenControls.drawCircleImage(128));
    this.pixel = content.CreateFromImage('OnScreenControls/pixel', OnScreenControls.drawWhitePixelImage());
  }

  /** A 2D canvas to draw a generated texture on. */
  private static createDrawingCanvas(size: number) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx)
      throw new Error("OnScreenControls: failed to create a 2D canvas");
    return { canvas, ctx };
  }

  private static drawCircleImage(size: number) {
    const { canvas, ctx } = OnScreenControls.createDrawingCanvas(size);
    ctx.fillStyle = 'white';
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size / 2 - 1, 0, Math.PI * 2);
    ctx.fill();
    return canvas;
  }

  private static drawWhitePixelImage() {
    const { canvas, ctx } = OnScreenControls.createDrawingCanvas(1);
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, 1, 1);
    return canvas;
  }

  /**
   * Lays out `buttons`, fires any pressed by a new touch or click, and moves
   * the sticks. Touches that start on a button don't move a stick.
   * @param actionButtons A second row, along the bottom between the sticks:
   * for actions in play (fire, restart), kept apart from menu buttons so a
   * tap meant for one can't land on the other.
   */
  Update(buttons: OnScreenButton[], layout: ButtonLayout, input: InputState, sticksEnabled: boolean, actionButtons: OnScreenButton[] = []) {
    const { Touches: touches, Mouse: mouse, LastMouse: lastMouse } = input;
    this.buttons = [...this.layOutButtons(buttons, layout), ...this.layOutButtons(actionButtons, 'bottom-center')];
    this.sticksVisible = sticksEnabled;

    const findButtonAt = (x: number, y: number) => this.buttons.find(({ rect: r }) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h);
    const pressed: OnScreenButton[] = [];

    if (mouse.LeftButton && !lastMouse.LeftButton) {
      const target = findButtonAt(mouse.X, mouse.Y);
      if (target)
        pressed.push(target.button);
    }

    for (const touch of touches) {
      const onButton = touch.Pressed ? findButtonAt(touch.X, touch.Y) : undefined;
      if (onButton) {
        pressed.push(onButton.button);
        continue;
      }
      if (!sticksEnabled)
        continue;
      if (touch.Pressed) {
        const stick = touch.X < this.width / 2 ? this.LeftStick : this.RightStick;
        if (stick.touchId === null) {
          stick.touchId = touch.Id;
          vec2.set(stick.origin, touch.X, touch.Y);
        }
      }
      for (const stick of [this.LeftStick, this.RightStick]) {
        if (stick.touchId !== touch.Id)
          continue;
        const dx = (touch.X - stick.origin[0]) / StickRadius;
        const dy = (stick.origin[1] - touch.Y) / StickRadius;
        vec2.set(stick.Value, dx, dy);
        if (vec2.length(stick.Value) > 1)
          vec2.normalize(stick.Value, stick.Value);
        if (touch.Released) {
          stick.touchId = null;
          vec2.zero(stick.Value);
        }
      }
    }

    // A stick whose finger vanished (e.g. focus lost) lets go.
    for (const stick of [this.LeftStick, this.RightStick]) {
      if (stick.touchId !== null && !touches.some((t) => t.Id === stick.touchId)) {
        stick.touchId = null;
        vec2.zero(stick.Value);
      }
    }

    for (const button of pressed)
      button.onPress();
  }

  private layOutButtons(buttons: OnScreenButton[], layout: ButtonLayout): { button: OnScreenButton, rect: Rect }[] {
    const sizes = buttons.map((b) => this.font.MeasureString(b.label)[0] * ButtonTextScale + ButtonPadding * 2);
    if (layout === 'top-right' || layout === 'bottom-center') {
      // A row, reading left to right in the given order: against the right
      // edge at the top, or centred at the bottom; more rows, below the
      // top one or above the bottom one, when they don't fit across.
      const rows: number[][] = [[]];
      let across = 0;
      sizes.forEach((w, i) => {
        const row = rows[rows.length - 1];
        if (row.length > 0 && across + ButtonGap + w > this.width - 32) {
          rows.push([i]);
          across = w;
        } else {
          row.push(i);
          across += (row.length > 1 ? ButtonGap : 0) + w;
        }
      });
      const laid: { button: OnScreenButton, rect: Rect }[] = [];
      rows.forEach((row, r) => {
        const total = row.reduce((sum, i) => sum + sizes[i], 0) + Math.max(row.length - 1, 0) * ButtonGap;
        let x = layout === 'top-right' ? this.width - 16 - total : (this.width - total) / 2;
        const y = layout === 'top-right'
          ? 16 + r * (ButtonHeight + ButtonGap)
          : this.height - 16 - ButtonHeight - 70 - (rows.length - 1 - r) * (ButtonHeight + ButtonGap);
        for (const i of row) {
          laid.push({ button: buttons[i], rect: { x, y, w: sizes[i], h: ButtonHeight } });
          x += sizes[i] + ButtonGap;
        }
      });
      if (layout === 'top-right')
        this.TopBottom = Math.max(80, ...laid.map(({ rect }) => rect.y + rect.h));
      return laid;
    }
    const w = Math.max(...sizes, 0);
    const total = buttons.length * ButtonHeight + (buttons.length - 1) * ButtonGap;
    let y = (this.height - total) / 2 + 40;
    return buttons.map((button) => {
      const rect = { x: (this.width - w) / 2, y, w, h: ButtonHeight };
      y += ButtonHeight + ButtonGap;
      return { button, rect };
    });
  }

  Draw(spriteBatch: SpriteBatch) {
    const background: Color = [0.08, 0.1, 0.2, 0.72];
    for (const { button, rect } of this.buttons) {
      spriteBatch.Draw(this.pixel, [rect.x, rect.y], null, background, 0, [0, 0], [rect.w, rect.h]);
      const size = this.font.MeasureString(button.label);
      spriteBatch.DrawString(this.font, button.label,
        [rect.x + (rect.w - size[0] * ButtonTextScale) / 2, rect.y + (rect.h - size[1] * ButtonTextScale) / 2],
        [1, 1, 1, 1], 0, [0, 0], ButtonTextScale);
    }

    if (!this.sticksVisible)
      return;
    const rest: [ReadonlyVec2, ReadonlyVec2] = [[170, this.height - 150], [this.width - 170, this.height - 150]];
    [this.LeftStick, this.RightStick].forEach((stick, i) => {
      const active = stick.touchId !== null;
      const centre = active ? stick.origin : rest[i];
      this.drawCircleSprite(spriteBatch, centre, StickRadius, [1, 1, 1, active ? 0.22 : 0.12]);
      const knob: vec2 = [centre[0] + stick.Value[0] * StickRadius, centre[1] - stick.Value[1] * StickRadius];
      this.drawCircleSprite(spriteBatch, knob, StickRadius * 0.42, [1, 1, 1, active ? 0.6 : 0.3]);
    });
  }

  private drawCircleSprite(spriteBatch: SpriteBatch, centre: ReadonlyVec2, radius: number, color: Color) {
    const scale = (radius * 2) / this.circle.Width;
    spriteBatch.Draw(this.circle, centre, null, color, 0, [this.circle.Width / 2, this.circle.Height / 2], scale);
  }
}
