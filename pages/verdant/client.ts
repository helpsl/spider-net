import AttachFullscreenButton from '../../src/core/FullscreenButton';
import { OnLiveMaterials } from '../../src/verdant-viewer/Controls';
import { LiveMaterials, LoadPageCore } from '../../src/verdant-viewer/Plant';
import { ApplyPreset } from '../../src/verdant-viewer/Preset';
import { scene } from '../../src/verdant-viewer/Scene';
import { InitUi, SyncUi } from '../../src/verdant-viewer/Ui';
import { StartViewer } from '../../src/verdant-viewer/Viewer';

// This is the only script on the page: it draws the plant on the canvas and
// carries the controls' values to it. The controls themselves are static
// HTML prerendered from page.tsx.
const canvas = document.getElementById('verdant-canvas') as HTMLCanvasElement;
const root = document.getElementById('verdant-root') as HTMLElement;
const panel = document.getElementById('verdant-panel') as HTMLElement;

AttachFullscreenButton(document.getElementById('canvas-fullscreen') as HTMLButtonElement, root, canvas);

// The plant is drawn in the middle of what the controls leave uncovered: beside them
// where they stand at the side, above them where they lie along the bottom.
function ShiftView() {
  const all = root.getBoundingClientRect(), over = panel.getBoundingClientRect();
  const atSide = over.width < all.width * 0.6;
  scene.viewShift = [atSide ? (all.right - over.left) / all.width : 0, atSide ? 0 : (all.bottom - over.top) / all.height];
}
new ResizeObserver(ShiftView).observe(root);
new ResizeObserver(ShiftView).observe(panel);
// (narrow: the controls start closed, the plant first)
if (matchMedia('(max-width: 699px)').matches) panel.removeAttribute('open');

OnLiveMaterials(LiveMaterials);
ApplyPreset(scene.activePreset);
InitUi(document.getElementById('verdant-controls') as HTMLElement);
SyncUi();
void LoadPageCore().then(() => StartViewer(canvas));
