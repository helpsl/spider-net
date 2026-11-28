import StartGame from '../../src/core/StartGame';
import Primitives3DGame from '../../src/primitives-game';

// This is the only script on the page: it drives the canvas.
// The rest of the page is static HTML/CSS prerendered from index.page.server.tsx.
StartGame((gl) => new Primitives3DGame(gl));
