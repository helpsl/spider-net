export interface MouseState {
  /** Position in the game's screen coordinates (Game.BackBufferWidth/Height), not CSS pixels. */
  X: number;
  Y: number;
  LeftButton: boolean;
}

let current: MouseState = { X: 0, Y: 0, LeftButton: false };
/** A click shorter than one update still reads as pressed once. */
let pressedSincePoll = false;

const Mouse = {
  /** Called by the page with a pointer event on the game's canvas. */
  UpdateFromPointerEvent(canvas: HTMLCanvasElement, e: PointerEvent) {
    const rect = canvas.getBoundingClientRect();
    current = {
      X: (e.clientX - rect.left) * (Number(canvas.dataset.screenWidth) || canvas.width) / rect.width,
      Y: (e.clientY - rect.top) * (Number(canvas.dataset.screenHeight) || canvas.height) / rect.height,
      LeftButton: (e.buttons & 1) !== 0,
    };
    if (current.LeftButton)
      pressedSincePoll = true;
  },
  ClearState() {
    current = { ...current, LeftButton: false };
    pressedSincePoll = false;
  },
  GetState(): MouseState {
    const state = { ...current, LeftButton: current.LeftButton || pressedSincePoll };
    pressedSincePoll = false;
    return state;
  },
};

export default Mouse;
