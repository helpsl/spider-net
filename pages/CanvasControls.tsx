/**
 * The row under a game's canvas: a full screen button and a frame rate
 * readout (wired up by AttachFullscreenButton and AttachFrameRateReadout in
 * the page's client script).
 */
export function CanvasControls() {
  return <p style={{ maxWidth: 800, margin: '0 auto', display: 'flex', gap: 8 }}>
    <button id="canvas-fullscreen" type="button">Full screen</button>
    <span id="canvas-fps" style={{ marginLeft: 'auto', alignSelf: 'center', fontVariantNumeric: 'tabular-nums' }}></span>
  </p>;
}
