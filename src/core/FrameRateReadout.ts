/**
 * Shows the page's frame rate in `element`, counted from animation frames
 * every half second, and the longest wait between two of them in that time
 * (a steady rate has the two agree: 120 fps with a slowest of 8 ms; stutters
 * show as a slowest frame well over the average's). A game draws once per
 * animation frame, so these are the game's too; frames the browser drops
 * after they're drawn aren't seen here.
 */
export default function AttachFrameRateReadout(element: HTMLElement) {
  let frames = 0, since = performance.now(), last = since, slowest = 0;
  const tick = (now: number) => {
    frames++;
    slowest = Math.max(slowest, now - last);
    last = now;
    if (now - since >= 500) {
      element.textContent = `${Math.round(frames * 1000 / (now - since))} fps, slowest ${Math.round(slowest)} ms`;
      frames = 0;
      slowest = 0;
      since = now;
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
