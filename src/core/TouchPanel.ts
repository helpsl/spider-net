/** One finger on the screen, in canvas pixels (the drawing buffer). */
export interface TouchLocation {
  readonly Id: number;
  X: number;
  Y: number;
  /** Went down since the previous GetState. */
  Pressed: boolean;
  /** Lifted since the previous GetState; this is its last report. */
  Released: boolean;
}

const touches = new Map<number, TouchLocation>();
/** Phones and tablets count as touch from the start, before the first tap. */
let everTouched = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

function toCanvasPixels(canvas: HTMLCanvasElement, e: PointerEvent) {
  const rect = canvas.getBoundingClientRect();
  return {
    X: (e.clientX - rect.left) * (Number(canvas.dataset.screenWidth) || canvas.width) / rect.width,
    Y: (e.clientY - rect.top) * (Number(canvas.dataset.screenHeight) || canvas.height) / rect.height,
  };
}

/**
 * Multi-touch input, in the spirit of XNA's TouchPanel. The page forwards
 * touch pointer events; the game polls GetState once per update. A tap
 * shorter than one update is still reported, as Pressed and Released.
 */
const TouchPanel = {
  /** Whether this is a touch device, or a touch has been seen: games show touch controls. */
  get IsTouchActive() {
    return everTouched;
  },

  /** Called by the page with touch (or pen) pointer events on the canvas. */
  HandlePointerEvent(canvas: HTMLCanvasElement, e: PointerEvent) {
    const at = toCanvasPixels(canvas, e);
    switch (e.type) {
      case 'pointerdown':
        everTouched = true;
        touches.set(e.pointerId, { Id: e.pointerId, ...at, Pressed: true, Released: false });
        break;
      case 'pointermove': {
        const touch = touches.get(e.pointerId);
        if (touch && !touch.Released)
          Object.assign(touch, at);
        break;
      }
      case 'pointerup':
      case 'pointercancel': {
        const touch = touches.get(e.pointerId);
        if (touch)
          Object.assign(touch, at, { Released: true });
        break;
      }
    }
  },

  ClearState() {
    for (const touch of touches.values())
      touch.Released = true;
  },

  /** The current touches. Released ones are reported once, then forgotten. */
  GetState(): TouchLocation[] {
    const state = [...touches.values()].map((t) => ({ ...t }));
    for (const [id, touch] of touches) {
      if (touch.Released)
        touches.delete(id);
      else
        touch.Pressed = false;
    }
    return state;
  },
};

export default TouchPanel;
