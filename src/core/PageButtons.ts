import type { OnScreenButton } from "./OnScreenControls";

/**
 * Buttons in the page, by the canvas's full screen and settings buttons
 * (CanvasControls' `canvas-page-buttons`), for what doesn't need to be on
 * the canvas itself: hosting and joining a game, invites. Call Update with
 * the buttons wanted each update; the page's only changes when they do.
 */
export default class PageButtons {
  private readonly row: HTMLElement | null;
  private shown = '';
  private current: OnScreenButton[] = [];

  /** @param focus What to give the keyboard back to once pressed (the game's canvas, whose keys fly it). */
  constructor(private readonly focus: HTMLElement | null = null, id = 'canvas-page-buttons') {
    this.row = typeof document === 'undefined' ? null : document.getElementById(id);
  }

  /** Whether the page has a place for them in sight (otherwise they go on the canvas): not while the canvas is full screen. */
  get Available() {
    return this.row !== null && !document.fullscreenElement;
  }

  Update(buttons: OnScreenButton[]) {
    // (The latest presses, though the labels are the same.)
    this.current = buttons;
    const labels = buttons.map((b) => b.label).join('\n');
    if (!this.row || labels === this.shown)
      return;
    this.shown = labels;
    this.row.replaceChildren(...buttons.map((button, i) => {
      const element = document.createElement('button');
      element.type = 'button';
      element.textContent = button.label;
      element.addEventListener('click', () => {
        this.current[i]?.onPress();
        this.focus?.focus({ preventScroll: true });
      });
      return element;
    }));
  }
}
