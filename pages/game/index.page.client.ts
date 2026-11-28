import StartGame from '../../src/core/StartGame';
import SpaceGame from '../../src/space-game';

// This is the only script on the page: it drives the canvas.
// The rest of the page is static HTML/CSS prerendered from index.page.server.tsx.
StartGame((gl) => new SpaceGame(gl));
