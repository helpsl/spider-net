import type Game from "./Game";
import Keyboard from "./Keyboard";
import Mouse from "./Mouse";
import TouchPanel from "./TouchPanel";

/** Keys games commonly use that would otherwise scroll the page. */
const ScrollKeys = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'PageUp', 'PageDown']);

/**
 * Starts a game on the page's `#game-canvas`: creates the WebGL 2 context,
 * routes keyboard, mouse, touch and paste events to the framework, and runs
 * the game. This is all a game page's script needs to call.
 *
 * Give the canvas `tabindex="0"` (so it can take keyboard focus) and
 * `touch-action: none` (so touches drive the game instead of scrolling).
 */
export default function StartGame<T extends Game>(create: (gl: WebGL2RenderingContext) => T): T {
  const canvas = document.getElementById('game-canvas');
  if (!(canvas instanceof HTMLCanvasElement))
    throw new Error('StartGame: no <canvas id="game-canvas"> on the page');

  const gl = canvas.getContext('webgl2');
  if (!gl)
    throw new Error('StartGame: WebGL 2 is not available');

  const game = create(gl);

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
