export interface MouseState {
  /** Position in canvas pixels (the drawing buffer, not CSS pixels). */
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
      X: (e.clientX - rect.left) * canvas.width / rect.width,
      Y: (e.clientY - rect.top) * canvas.height / rect.height,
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
