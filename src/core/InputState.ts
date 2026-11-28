import { vec2 } from "gl-matrix";
import type Buttons from "../types/Buttons";
import type KeyboardState from "../types/KeyboardState";
import GamePad from "./GamePad";
import Keyboard from "./Keyboard";
import Mouse, { type MouseState } from "./Mouse";
import TouchPanel, { type TouchLocation } from "./TouchPanel";

/** Thumbstick movement smaller than this reads as zero (sticks rarely rest exactly at 0). */
const DeadZone = 0.15;

/**
 * Every input device, polled once per update, with this update's and the
 * previous update's state, in the spirit of the InputState class from
 * XNA's Game State Management sample. Game updates it before each Update;
 * games read it as `this.Input`.
 */
export default class InputState {
  Keyboard: KeyboardState = {};
  LastKeyboard: KeyboardState = {};
  Mouse: MouseState = { X: 0, Y: 0, LeftButton: false };
  LastMouse: MouseState = { X: 0, Y: 0, LeftButton: false };
  /** Touches this update, including ones that began or ended since the last. */
  Touches: TouchLocation[] = [];
  GamePad: Gamepad | null = null;
  private buttons: boolean[] = [];
  private lastButtons: boolean[] = [];

  /**
   * Polls every device. While the game isn't focused the keyboard reads as
   * idle, so typing elsewhere on the page doesn't steer the game.
   */
  Update(isActive: boolean) {
    this.LastKeyboard = this.Keyboard;
    this.LastMouse = this.Mouse;
    this.lastButtons = this.buttons;

    const keyboard = Keyboard.GetState();
    this.Keyboard = isActive ? keyboard : {};
    this.Mouse = Mouse.GetState();
    this.Touches = TouchPanel.GetState();
    this.GamePad = GamePad.GetState();
    this.buttons = this.GamePad?.buttons.map((b) => b.pressed) ?? [];
  }

  IsKeyDown(code: string) {
    return !!this.Keyboard[code];
  }

  /** The key (a KeyboardEvent.code) went down this update. */
  IsNewKeyPress(code: string) {
    return !!this.Keyboard[code] && !this.LastKeyboard[code];
  }

  IsButtonDown(button: Buttons) {
    return !!this.buttons[button];
  }

  /** The gamepad button went down this update. */
  IsNewButtonPress(button: Buttons) {
    return !!this.buttons[button] && !this.lastButtons[button];
  }

  /** The key or (if given) the gamepad button went down this update. */
  IsNewPress(code: string, button?: Buttons) {
    return this.IsNewKeyPress(code) || (button !== undefined && this.IsNewButtonPress(button));
  }

  /**
   * A mouse click or a touch began inside the rectangle this update
   * (canvas pixels).
   */
  IsNewTap(x: number, y: number, width: number, height: number) {
    const isInsideArea = (px: number, py: number) => px >= x && px < x + width && py >= y && py < y + height;
    if (this.Mouse.LeftButton && !this.LastMouse.LeftButton && isInsideArea(this.Mouse.X, this.Mouse.Y))
      return true;
    return this.Touches.some((t) => t.Pressed && isInsideArea(t.X, t.Y));
  }

  /** A thumbstick's position, -1..1 on each axis with Y up (as in XNA), after the dead zone. */
  ThumbStick(stick: 'Left' | 'Right'): vec2 {
    const axes = this.GamePad?.axes ?? [];
    const i = stick === 'Left' ? 0 : 2;
    const value = vec2.fromValues(axes[i] ?? 0, -(axes[i + 1] ?? 0));
    return vec2.length(value) < DeadZone ? vec2.create() : value;
  }
}
