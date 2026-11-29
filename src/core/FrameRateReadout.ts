/**
 * Shows the page's frame rate in `element`, counted from animation frames
 * every half second. A game draws once per animation frame, so this is the
 * game's frame rate too.
 */
export default function AttachFrameRateReadout(element: HTMLElement) {
  let frames = 0, since = performance.now();
  const tick = (now: number) => {
    frames++;
    if (now - since >= 500) {
      element.textContent = `${Math.round(frames * 1000 / (now - since))} fps`;
      frames = 0;
      since = now;
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
