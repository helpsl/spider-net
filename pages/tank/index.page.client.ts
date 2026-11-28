import StartGame from '../../src/core/StartGame';
import TankGame from '../../src/tank-game';

// This is the only script on the page: it drives the canvas.
// The rest of the page is static HTML/CSS prerendered from index.page.server.tsx.
StartGame((gl) => new TankGame(gl));
