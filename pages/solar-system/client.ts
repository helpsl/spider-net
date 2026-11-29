import ShadertoyPlayer, { UnsupportedError } from '../../src/shadertoy/ShadertoyPlayer';
import SolarSystem, { StateRowWidth } from '../../src/solar-system/project';

// This is the only script on the page: it runs the shader on the canvas.
// The rest of the page is static HTML/CSS prerendered from page.tsx.
const canvas = document.getElementById('shader-canvas') as HTMLCanvasElement;
const frame = document.getElementById('shader-frame') as HTMLElement;
const playButton = document.getElementById('shader-play') as HTMLButtonElement;
const fullscreenButton = document.getElementById('shader-fullscreen') as HTMLButtonElement;
const fps = document.getElementById('shader-fps') as HTMLElement;
const message = document.getElementById('shader-message') as HTMLElement;

function start() {
  let player: ShadertoyPlayer;
  try {
    // About 1280 × 720 at most: the shader is heavy, and phones' screens have
    // several times that many pixels.
    player = new ShadertoyPlayer(canvas, SolarSystem, { maxPixels: 1280 * 720, minWidth: StateRowWidth });
  } catch (e) {
    message.textContent = e instanceof UnsupportedError ? e.message : 'The shader could not start here.';
    message.hidden = false;
    message.style.display = 'grid';
    playButton.disabled = fullscreenButton.disabled = true;
    if (!(e instanceof UnsupportedError))
      console.error(e);
    return;
  }

  // Runs while on screen, unless paused with the button.
  let wanted = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  let visible = false;
  const update = () => {
    if (wanted && visible) player.Play(); else player.Pause();
    playButton.textContent = wanted ? 'Pause' : 'Play';
    playButton.setAttribute('aria-pressed', String(!wanted));
  };
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; update(); }).observe(canvas);
  playButton.addEventListener('click', () => { wanted = !wanted; update(); });
  update();

  setInterval(() => { fps.textContent = player.IsRunning ? `${Math.round(player.FrameRate)} fps` : ''; }, 500);
}

fullscreenButton.addEventListener('click', () => {
  if (document.fullscreenElement)
    void document.exitFullscreen();
  else
    void frame.requestFullscreen?.().then(() => canvas.focus()).catch(() => {});
});
if (!frame.requestFullscreen)
  fullscreenButton.hidden = true;

start();
