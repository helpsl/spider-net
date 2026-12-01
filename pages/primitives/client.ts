import AttachFrameRateReadout from '../../src/core/FrameRateReadout';
import AttachFullscreenButton from '../../src/core/FullscreenButton';
import StartGame from '../../src/core/StartGame';
import Primitives3DGame from '../../src/primitives-game';

// This is the only script on the page: it drives the canvas.
// The rest of the page is static HTML/CSS prerendered from page.tsx.
const game = StartGame((gpu) => new Primitives3DGame(gpu));
AttachFullscreenButton(document.getElementById('canvas-fullscreen') as HTMLButtonElement,
  document.getElementById('game-frame') as HTMLElement, game.Canvas);
AttachFrameRateReadout(document.getElementById('canvas-fps') as HTMLElement);
