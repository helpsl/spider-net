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
const frame = document.getElementById('verdant-frame') as HTMLElement;

AttachFullscreenButton(document.getElementById('canvas-fullscreen') as HTMLButtonElement, frame, canvas);

OnLiveMaterials(LiveMaterials);
ApplyPreset(scene.activePreset);
InitUi(document.getElementById('verdant-controls') as HTMLElement);
SyncUi();
void LoadPageCore().then(() => StartViewer(canvas));
