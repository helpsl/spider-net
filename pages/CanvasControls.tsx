/**
 * The row under a game's canvas: a full screen button, a settings button
 * (for games that have settings), the game's own buttons that needn't be
 * on the canvas (PageButtons: hosting and joining), and a frame rate
 * readout (wired up by AttachFullscreenButton, the game's settings, the
 * game and AttachFrameRateReadout in the page's client script).
 */
export function CanvasControls({ settings = false }: { settings?: boolean } = {}) {
  return <p style={{ maxWidth: 800, margin: '0 auto', display: 'flex', flexWrap: 'wrap', gap: 8 }}>
    <button id="canvas-fullscreen" type="button">Full screen</button>
    {settings && <button id="canvas-settings" type="button" aria-expanded="false">Settings</button>}
    <span id="canvas-page-buttons" style={{ display: 'contents' }}></span>
    <span id="canvas-fps" style={{ marginLeft: 'auto', alignSelf: 'center', fontVariantNumeric: 'tabular-nums' }}></span>
  </p>;
}
