import type Game from "./Game";
import GraphicsDevice from "./GraphicsDevice";
import Keyboard from "./Keyboard";
import Mouse from "./Mouse";
import TouchPanel from "./TouchPanel";

/** Keys games commonly use that would otherwise scroll the page. */
const ScrollKeys = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'PageUp', 'PageDown']);

/**
 * Starts a game on the page's `#game-canvas`: opens WebGPU on it (see
 * GraphicsDevice), routes keyboard, mouse, touch and paste events to the
 * framework, and runs the game. This is all a game page's script needs to
 * call. Returns the canvas at once, and the game once WebGPU is ready;
 * where WebGPU can't run, says so in place of the canvas.
 *
 * Give the canvas `tabindex="0"` (so it can take keyboard focus) and
 * `touch-action: none` (so touches drive the game instead of scrolling).
 */
export default function StartGame<T extends Game>(create: (gpu: GraphicsDevice) => T): { Canvas: HTMLCanvasElement, Game: Promise<T> } {
  const canvas = document.getElementById('game-canvas');
  if (!(canvas instanceof HTMLCanvasElement))
    throw new Error('StartGame: no <canvas id="game-canvas"> on the page');
  const game = GraphicsDevice.Create(canvas).then((gpu) => start(canvas, create(gpu)), (e: unknown) => {
    ShowUnsupported(canvas, e instanceof Error ? e.message : String(e));
    throw e;
  });
  return { Canvas: canvas, Game: game };
}

/** In place of a canvas that can't draw: why. */
export function ShowUnsupported(canvas: HTMLCanvasElement, reason: string) {
  const message = document.createElement('p');
  message.className = 'canvas-unsupported';
  message.textContent = `${reason} This needs a browser with WebGPU (recent Chrome, Edge, Safari or Firefox).`;
  Object.assign(message.style, { display: 'grid', placeItems: 'center', textAlign: 'center', padding: '24px', margin: '0', aspectRatio: `${canvas.width} / ${canvas.height}`, background: '#111', color: '#eee' });
  canvas.replaceWith(message);
}

function start<T extends Game>(canvas: HTMLCanvasElement, game: T): T {
  canvas.addEventListener('keydown', (e) => {
    // Leave shortcuts such as Ctrl+V to the browser.
    if (e.ctrlKey || e.metaKey || e.altKey)
      return;
    Keyboard.SetState(e.code, true);
    if (ScrollKeys.has(e.code))
      e.preventDefault();
  });
  canvas.addEventListener('keyup', (e) => Keyboard.SetState(e.code, false));
  canvas.addEventListener('blur', () => {
    Keyboard.ClearState();
    Mouse.ClearState();
    TouchPanel.ClearState();
  });

  // The mouse feeds Mouse; fingers and pens feed TouchPanel.
  const forwardPointerEvent = (e: PointerEvent) => {
    if (e.pointerType === 'mouse')
      Mouse.UpdateFromPointerEvent(canvas, e);
    else
      TouchPanel.HandlePointerEvent(canvas, e);
  };
  canvas.addEventListener('pointerdown', (e) => {
    // Take keyboard focus without the page jumping to bring the canvas into view.
    canvas.focus({ preventScroll: true });
    // Keep following this pointer even if it slides off the canvas.
    canvas.setPointerCapture(e.pointerId);
    forwardPointerEvent(e);
  });
  for (const type of ['pointermove', 'pointerup', 'pointercancel'] as const)
    canvas.addEventListener(type, forwardPointerEvent);
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  // Paste events go to the document when the focused element isn't editable.
  if (game.OnPaste) {
    document.addEventListener('paste', (e) => {
      const text = e.clipboardData?.getData('text/plain');
      if (document.activeElement === canvas && text) {
        e.preventDefault();
        game.OnPaste?.(text);
      }
    });
  }

  void game.Run();
  return game;
}
