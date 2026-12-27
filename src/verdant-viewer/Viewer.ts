import type { TubeSet } from '@helpsl/verdant';
import { plantGlb } from './host/mesh';
import { cropWeightAt } from './host/output';
import { InitCamera } from './Camera';
import { BindBlock, Loc, MakeProg } from './Gl';
import { BucketLods, CardMaskTexture, DrawInstances, HairBlend, HairShellsOver, MoveAnchored, PickLods, PickMin, SlotsBusy, SortBudgetMs, type HairPass } from './Instances';
import { Clamp, M4 } from './Math';
import { hexToRgb } from './host/params';
import { AimSunVolume, MakeSunVolume, SunDepthEnd, SunDepthStart, SunView } from './SunVolume';
import { AimSkyVolume, MakeSkyVolume, SkyDepthStart, SkyDirs, SkyDirsPerFrame, SkyGather } from './SkyVolume';
import { DaylightNow, GroundAlbedo } from './Sky';
import { BladeUniforms, EvalRecorded, FrondUniforms, OrganNow, PlaceAxisBlades, PlaceCrownFronds, RecX, type AxisBladesGl, type CrownFrondGl } from './Organs';
import { ClientBusy, Regenerate, RegenerateLive } from './Plant';
import { ActivePresetName, PresetParams } from './Preset';
import { cam, scene, state } from './Scene';
import { FsInstShadow, CardUnit, FrameBinding, FrameFloats, FsLine, FsMain, FsMainOf, FsNone, FsSky, FsTubeBake, FsTubeSel, BarkLutUnit, VsTubeWind, WindUnit, WindUnitRest, VeinUnit, UndersideUnit, SkinUnit, SkinNormalUnit, PetalUnit, DrawsBinding, DrawVec4s, ShadowUnit, SkyUnit, VsFrond, VsInstOf, VsInstPick, VsLine, VsMain, VsOrgan, VsSky, VsTube, VsTubeBake, FsWater } from './Shaders';
import { CamTarget, GrowNow, LeafMul, SetTime, TimeFromState, TimeMax } from './Time';
import { BakeTubes, CompactTubes, LodPxPerRad, PickTubes, TubeFarSides, TubeRanges, TubeThinPx, ViewFov, ViewFrustum, ViewOf, type TubeGl } from './Tubes';
import { BindWind, WindFitError, WindTubes, type WindStep } from './Wind';
import { SetPlaying, SetStat, ShowError, ShowToast, SyncTimeUi, SyncUi } from './Ui';

// The materials' images on the GPU (PlantMaterials.images), for the materials they came with
let veinImages: unknown = null;
const veinTextures: (WebGLTexture | null)[] = [];
/** The materials' image `index` as a texture: mipmapped, repeating or clamped at its edges (Image.repeat), linear values. */
function VeinTexture(index: number): WebGLTexture | null {
  const gl = scene.gl, images = scene.curMaterials ? scene.curMaterials.images : null;
  if (!images || index >= images.length) return null;
  if (veinImages !== images) {
    for (const t of veinTextures) if (t) gl.deleteTexture(t);
    veinTextures.length = 0;
    veinImages = images;
  }
  if (!veinTextures[index]) {
    const image = images[index], t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, image.width, image.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(image.pixels.buffer, image.pixels.byteOffset, image.pixels.byteLength));
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    const wrap = image.repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    veinTextures[index] = t;
  }
  return veinTextures[index];
}

// The bark's maps as Heitz and Neyret's (2018) stochastic tiling reads them: each channel
// carried to a Gaussian of its histogram (byte 128 + 32 × the deviate, ±4σ), and a table
// per image back (BarkLutUnit: row the image's index, 256 deviates over ±4σ to the channel)
const barkGauss: (WebGLTexture | null)[] = [];
let barkGaussImages: unknown = null, barkLut: WebGLTexture | null = null;
/** The standard normal's quantile (Acklam's rational approximation, |error| < 1.2e-9). */
function NormalQuantile(p: number): number {
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const tail = (q: number) => (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  if (p < 0.02425) return tail(Math.sqrt(-2 * Math.log(p)));
  if (p > 1 - 0.02425) return -tail(Math.sqrt(-2 * Math.log(1 - p)));
  const q = p - 0.5, r = q * q;
  return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}
/** The standard normal's distribution (Abramowitz and Stegun 7.1.26 on erf, |error| < 1.5e-7). */
function NormalCdf(x: number): number {
  const z = Math.abs(x) / Math.SQRT2, t = 1 / (1 + 0.3275911 * z);
  const erf = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-z * z);
  return x >= 0 ? 0.5 * (1 + erf) : 0.5 * (1 - erf);
}
/** The bark image `index` carried to Gaussians, mipmapped and repeating, its row of the table back written. */
function BarkGaussTexture(index: number): WebGLTexture | null {
  const gl = scene.gl, images = scene.curMaterials ? scene.curMaterials.images : null;
  if (!images || index >= images.length) return null;
  if (barkGaussImages !== images) {
    for (const t of barkGauss) if (t) gl.deleteTexture(t);
    barkGauss.length = 0;
    barkGaussImages = images;
    if (barkLut) gl.deleteTexture(barkLut);
    barkLut = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, barkLut);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 256, images.length, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }
  if (!barkGauss[index]) {
    const image = images[index], px = new Uint8Array(image.pixels.buffer, image.pixels.byteOffset, image.pixels.byteLength);
    const texels = image.width * image.height, out = new Uint8Array(px.length), lut = new Uint8Array(256 * 4);
    for (let ch = 0; ch < 4; ch++) {
      const count = new Float64Array(256);
      for (let i = ch; i < px.length; i += 4) count[px[i]]++;
      // each value to the deviate at the middle of its share of the histogram
      const toGauss = new Uint8Array(256);
      let below = 0;
      for (let v = 0; v < 256; v++) {
        const g = count[v] > 0 ? NormalQuantile(Math.min(1 - 1e-6, Math.max(1e-6, (below + count[v] / 2) / texels))) : 0;
        toGauss[v] = Math.round(Math.min(255, Math.max(0, 128 + 32 * g)));
        below += count[v];
      }
      for (let i = ch; i < px.length; i += 4) out[i] = toGauss[px[i]];
      // and back: each deviate to the value at its quantile, between the values' shares
      for (let k = 0; k < 256; k++) {
        const target = NormalCdf((k - 128) / 32) * texels;
        let v = 0, cum = 0;
        while (v < 255 && cum + count[v] < target) cum += count[v++];
        const share = count[v] > 0 ? Math.min(1, Math.max(0, (target - cum) / count[v])) : 0.5;
        lut[k * 4 + ch] = Math.round(Math.min(255, Math.max(0, v + share - 0.5)));
      }
    }
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, image.width, image.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, out);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    gl.bindTexture(gl.TEXTURE_2D, barkLut);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, index, 256, 1, gl.RGBA, gl.UNSIGNED_BYTE, lut);
    barkGauss[index] = t;
  }
  return barkGauss[index];
}

/** A measurement of the GPU's time under way (gpuTime): a part of the frame drawn alone, a few times. */
interface GpuJob {
  only: WebGLProgram | null | undefined;
  /** Instead of passes: the wind (WindTubes) or a step of it, or the sun's volume drawn again. */
  part?: 'sun' | 'wind' | `wind-${WindStep}`;
  scale: number;
  noBark: boolean;
  times: number[];
  done: (ms: number) => void;
}

/**
 * Starts the viewer on its canvas: the programs, the canvas at the screen's resolution, the
 * page's buttons (copy the preset, export, the performance report), the camera, the first
 * plant, and the frame loop that draws it. The page's controls are built before it, and
 * the core's module loaded (LoadPageCore).
 */
export function StartViewer(canvas: HTMLCanvasElement): void {
  try {
    // (an element of the page's own HTML)
    const el = (id: string) => {
      const e = document.getElementById(id);
      if (!e) throw new Error('the page has no #' + id);
      return e;
    };
    const context = canvas.getContext('webgl2', { antialias: true, alpha: false });
    if (!context) throw new Error('WebGL2 is not supported in this browser.');
    const gl = scene.gl = context;
    // (a lost context draws nothing, the page otherwise as it was: say so)
    canvas.addEventListener('webglcontextlost', () => ShowError('The GPU dropped the view (out of its memory, or reset): reload the page.'));

    const progMain = scene.progMain = MakeProg(VsMain, FsMainOf(false, false, true));
    // the instances' draws (VsInstOf): the draw table's entries a binding, and a multi-draw where there is one
    {
      const B = scene.instBatchGpu, align = gl.getParameter(gl.UNIFORM_BUFFER_OFFSET_ALIGNMENT) as number;
      B.cap = Math.max(1, Math.min(256, Math.floor((gl.getParameter(gl.MAX_UNIFORM_BLOCK_SIZE) as number) / (DrawVec4s * 16))));
      B.chunkBytes = Math.ceil(B.cap * DrawVec4s * 16 / align) * align;
      B.multi = gl.getExtension('WEBGL_multi_draw');
    }
    const vsInst = VsInstOf(scene.instBatchGpu.cap, !!scene.instBatchGpu.multi);
    const progInst = scene.progInst = MakeProg(vsInst, FsMainOf(false, true));
    const progLine = scene.progLine = MakeProg(VsLine, FsLine);
    const progTube = scene.progTube = MakeProg(VsTube, FsMainOf(true));
    const progTubeFar = scene.progTubeFar = MakeProg(VsTube, FsMainOf('far'));   // (tubes of TubeFarSides or fewer)
    scene.progTubeBake = MakeProg(VsTubeBake, FsTubeBake);
    scene.progTubeWind = MakeProg(VsTubeWind, FsNone, ['oW'], true);
    scene.progTubeSel = MakeProg(VsTubeBake, FsTubeSel);
    try { scene.progInstPick = MakeProg(VsInstPick, FsNone, ['vLevel']); } catch { scene.progInstPick = null; }
    const progOrgan = scene.progOrgan = MakeProg(VsOrgan, FsMain);
    const progFrond = scene.progFrond = MakeProg(VsFrond, FsMain);
    // the sun's volume (SunVolume): each pass's vertex shader with no colour, its depth from the sun
    const sunVol = MakeSunVolume();
    // the sky the plant leaves each place (SkyVolume): the same draws from over the sky
    const skyVol = MakeSkyVolume();
    const shadowProgs = new Map<WebGLProgram, WebGLProgram>([
      [progMain, MakeProg(VsMain, FsNone)], [progInst, MakeProg(vsInst, FsInstShadow)], [progTube, MakeProg(VsTube, FsNone)],
      [progTubeFar, MakeProg(VsTube, FsNone)], [progOrgan, MakeProg(VsOrgan, FsNone)], [progFrond, MakeProg(VsFrond, FsNone)],
    ]);
    const progSky = MakeProg(VsSky, FsSky);
    const progWater = MakeProg(VsSky, FsWater);
    // the frame's shared uniforms (FrameGlsl): one buffer for the view, one for the sun's
    for (const p of [progMain, progInst, progLine, progTube, progTubeFar, progOrgan, progFrond, progSky, progWater, ...shadowProgs.values()]) {
      BindBlock(p, 'Frame', FrameBinding);
      BindBlock(p, 'Draws', DrawsBinding);
      gl.useProgram(p);
      gl.uniform1i(Loc(p, 'uShadow'), ShadowUnit);
      gl.uniform1i(Loc(p, 'uSkyVis'), SkyUnit);
      gl.uniform1i(Loc(p, 'uWindBent'), WindUnit);
      gl.uniform1i(Loc(p, 'uWindRest'), WindUnitRest);
    }
    const frameBufs = [gl.createBuffer()!, gl.createBuffer()!];
    for (const b of frameBufs) {
      gl.bindBuffer(gl.UNIFORM_BUFFER, b);
      gl.bufferData(gl.UNIFORM_BUFFER, FrameFloats * 4, gl.DYNAMIC_DRAW);
    }
    gl.bindBuffer(gl.UNIFORM_BUFFER, null);
    const frameData = new Float32Array(FrameFloats), frameInts = new Int32Array(frameData.buffer);
    gl.enable(gl.DEPTH_TEST);

    // The canvas draws at the screen's own resolution: one drawn pixel for each device
    // pixel of its box in the page (devicePixelRatio of them to a CSS pixel), whatever
    // frames cost. Levels of detail don't change with it (they are picked by CSS pixels)
    const resize = () => {
      const scale = window.devicePixelRatio || 1;
      canvas.width = Math.max(1, Math.round(canvas.clientWidth * scale));
      canvas.height = Math.max(1, Math.round(canvas.clientHeight * scale));
      gl.viewport(0, 0, canvas.width, canvas.height);
    };
    // frames a second, over the last second
    const fpsEl = el('st-fps');
    let fT: number[] = [], fpsShown = '';
    const showFps = (ms: number) => {
      fT.push(ms);
      let sum = 0;
      for (const x of fT) sum += x;
      if (sum < 1000) return;
      const txt = String(Math.round(1000 * fT.length / sum));
      fT = [];
      if (txt !== fpsShown) {
        fpsShown = txt;
        fpsEl.textContent = txt;
      }
    };
    window.addEventListener('resize', resize);
    new ResizeObserver(resize).observe(canvas);
    resize();

    // text to the clipboard; `old`: the way without the Clipboard API (a selection copied)
    const copyText = (text: string, old: () => void) => {
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).catch(old);
      else old();
    };
    el('copy-json').addEventListener('click', () => {
      const text = JSON.stringify(PresetParams(), null, 2);
      copyText(text, () => {
        const ta = document.createElement('textarea');
        ta.value = text;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      });
      ShowToast('Copied generalized preset JSON');
    });
    // the plant as shown, built again with its organs as one mesh, as a glTF binary
    el('export-glb').addEventListener('click', () => {
      try {
        if (!scene.pageCore) throw new Error('the core\'s module did not load');
        const { plant, templates } = scene.pageCore.generate({ ...PresetParams(), organsAsMesh: true });
        const glb = plantGlb(plant, new Map(templates.map((t) => [t.id, t])), scene.activePreset);
        const name = ActivePresetName() + '.glb';
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([glb], { type: 'model/gltf-binary' }));
        a.download = name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 0);
      } catch (err) {
        ShowError('Export Error: ' + (err as Error).message);
      }
    });

    TimeFromState();
    SyncUi();
    InitCamera(canvas);
    Regenerate();

    let lastT = performance.now(), ageAcc = 0;
    let drawnShown = -1;
    // The GPU's time for a part of a frame: drawn alone a few times and waited for (a
    // pixel read back), then the frame drawn as ever over it. `only`: a pass's program,
    // null for none of them, undefined for all; `scale`: the picture's side as a share of
    // the canvas's (the same triangles over fewer pixels); `noBark`: without bark's pattern
    const GPU_SAMPLES = 5, GPU_SETTLE_FRAMES = 90;
    const gpuEl = document.getElementById('st-gpu'), pixel = new Uint8Array(4);
    const gpuJobs: GpuJob[] = [];
    const gpuTime = (only: WebGLProgram | null | undefined, scale = 1, noBark = false, part?: GpuJob['part']) => new Promise<number>((done) => { gpuJobs.push({ only, scale, noBark, part, times: [], done }); });
    const median = (a: number[]) => a.slice().sort((x, y) => x - y)[a.length >> 1];
    // (in the stats bar: once for each plant shown, and again on a click)
    let gpuFor: TubeGl | null = null, gpuWait = 0, reporting = false;
    let sunDrawn: string | null = null, sunRedraws = 0;   // (what the sun's volume shows: sunKey; how often it was drawn)
    // (what the sky's volume shows, and what it is being drawn for, through its next direction)
    let skyDrawn: string | null = null, skyDrawing: string | null = null, skyNext = 0;
    // (the report's tries of the wind: bent each frame but the plant drawn at rest; or bent once, held)
    let windTry: '' | 'rest' | 'hold' = '', windHeldT = 0;
    const showGpu = async () => {
      const none = await gpuTime(null), leaves = await gpuTime(progInst), wood = await gpuTime(progTube), all = await gpuTime(undefined);
      if (gpuEl) gpuEl.textContent = 'leaves ' + Math.max(0, leaves - none).toFixed(1) + ', wood ' + Math.max(0, wood - none).toFixed(1) + ', frame ' + all.toFixed(1) + ' ms';
    };
    if (gpuEl && gpuEl.parentElement) gpuEl.parentElement.addEventListener('click', () => { gpuFor = null; });
    let cpuTimes: number[] = [];   // the frame callback's own time, the last frames'

    // The performance report: the machine, the plant, and at three views the frame rate,
    // what is drawn and each part's time on the GPU
    const framesPass = (n: number) => new Promise<void>((done) => {
      const f = () => {
        if (--n <= 0) done(undefined);
        else requestAnimationFrame(f);
      };
      requestAnimationFrame(f);
    });
    const settled = async () => {
      for (let i = 0; i < 600; i++) {
        await framesPass(1);
        if (i > 30 && !scene.instMeshes.some(m => m && m.lod && m.slots.some(sl => sl.job))) break;
      }
      await framesPass(10);
    };
    const fpsOver = (ms: number) => new Promise<number>((done) => {
      let n = 0;
      const t0 = performance.now();
      const f = () => {
        n++;
        const t = performance.now() - t0;
        if (t >= ms) done(n * 1000 / t);
        else requestAnimationFrame(f);
      };
      requestAnimationFrame(f);
    });
    const perfReport = async (say: (msg: string) => void) => {
      const L: string[] = [], f1 = (x: number) => x.toFixed(1), text = (id: string) => el(id).textContent;
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      L.push('Verdant performance report');
      L.push('browser: ' + navigator.userAgent);
      L.push('gpu: ' + gl.getParameter(dbg ? dbg.UNMASKED_RENDERER_WEBGL : gl.RENDERER) + '; cores ' + (navigator.hardwareConcurrency || '?'));
      L.push('canvas ' + canvas.clientWidth + ' x ' + canvas.clientHeight + ' css px, device pixel ratio ' + (window.devicePixelRatio || 1) + ', canvas ' + canvas.width + ' x ' + canvas.height + ', samples ' + gl.getParameter(gl.SAMPLES));
      L.push('plant: ' + scene.activePreset + '; tris ' + text('st-tris') + ', branches ' + text('st-br') + ', leaves ' + text('st-lf') + ', generated in ' + text('st-ms') + '; season ' + state.season + ', wind ' + state.wind);
      if (scene.tubeGL) L.push('tubes ' + scene.tubeGL.set.tubeCount + ', points ' + scene.tubeGL.set.pointCount + '; instance sets ' + scene.instMeshes.filter(Boolean).length);
      const fit = scene.tubeGL && scene.tubeGL.wind && state.wind > 0 ? WindFitError(scene.tubeGL) : null;
      if (fit) L.push("wind: each point's bend a cubic in its tube's factor, up to " + fit.reach + '; off the bend walked by at most ' + (fit.worst * 1000).toFixed(2) + ' mm, where points move up to ' + (fit.most * 1000).toFixed(0) + ' mm');
      const keep = { ...cam };
      const views: [string, Partial<typeof cam>][] = [['as shown', {}], ['half the distance', { dist: keep.dist * 0.5 }], ['trunk close-up', { dist: 1.6, targetY: 1.0, pitch: 0.05 }]];
      for (const [label, change] of views) {
        say('Measuring: ' + label + ' …');
        Object.assign(cam, keep, change);
        await settled();
        cpuTimes = [];
        const redraws0 = sunRedraws, fps = await fpsOver(2500), cpu = cpuTimes.slice(), redraws = sunRedraws - redraws0;
        L.push('', '== ' + label + ' (distance ' + f1(cam.dist) + ' m) ==');
        L.push('fps ' + f1(fps) + ' (shown: ' + text('st-fps') + '), canvas ' + canvas.width + ' x ' + canvas.height + '; frame callback cpu median ' + (cpu.length ? median(cpu).toFixed(2) : '?') + ' ms, max ' + (cpu.length ? Math.max(...cpu).toFixed(2) : '?') + ' ms');
        L.push('sun volume drawn again ' + redraws + ' times in those ' + Math.round(fps * 2.5) + ' frames');
        if (state.wind > 0) {
          const wind = state.wind;
          state.wind = 0;
          await framesPass(5);
          const still = await fpsOver(1500);
          state.wind = wind;
          L.push('fps with the wind off: ' + f1(still));
          for (const [name, how] of [['bent each frame, the plant drawn at rest', 'rest'], ['the plant bent once and held', 'hold']] as const) {
            windTry = how;
            await framesPass(5);
            const ms = await fpsOver(1500);
            windTry = '';
            L.push('fps with the wind on, ' + name + ': ' + f1(ms));
          }
        }
        L.push('drawn triangles ' + text('st-drawn'));
        const tubeGL = scene.tubeGL;
        if (tubeGL) {
          const sent = (k: number) => tubeGL.slots[0].count[k] || 0;
          L.push('wood pieces sent, picked on the GPU from these (sides/tip/class: count): ' + tubeGL.draws.map((d, k) => [d, k] as const).filter(([, k]) => sent(k)).map(([d, k]) => d.sides + '/' + d.tip + '/' + d.cls + ': ' + sent(k)).join(', '));
        }
        L.push('leaf and other instance levels picked on the GPU: ' + (scene.progInstPick ? 'yes, sets of ' + PickMin + ' instances or more' : 'no (not there, or its read back failed)'));
        const byTris = new Map<number, number>();
        for (const im of scene.instMeshes) {
          if (!im) continue;
          const levels = im.lod ? im.lods.map((m, L) => [m, im.slots[0].shares[L].instances] as const) : [[im, im.instances] as const];
          for (const [m, n] of levels) if (m && n) byTris.set(m.count / 3, (byTris.get(m.count / 3) || 0) + n);
        }
        L.push('instances in their levels (triangles each: count, before any not yet grown are left out): ' + [...byTris].sort((a, b) => a[0] - b[0]).map(([t, n]) => t + ': ' + n).join(', '));
        const none = await gpuTime(null);
        const row = async (name: string, only: WebGLProgram | undefined, scale: number, noBark: boolean) => {
          const ms = await gpuTime(only, scale, noBark);
          L.push('gpu ' + name + ': ' + f1(ms) + ' ms' + (only === undefined ? '' : ' (less the empty frame: ' + f1(Math.max(0, ms - none)) + ')'));
        };
        L.push('gpu empty frame (clear, read back): ' + f1(none) + ' ms');
        for (const [name, part] of [['wind (frames on the cpu, points on the gpu)', 'wind'], ['wind, its frames on the cpu and their upload alone', 'wind-frames'],
          ['wind, its frames on the cpu alone (not uploaded)', 'wind-walk'], ['wind, its point pass reading nothing (output written, not copied)', 'wind-bare'],
          ['wind, its points alone (not copied)', 'wind-points'], ['wind, without the parent\'s bend at each point (copied)', 'wind-own'],
          ['wind, its copy into the textures alone', 'wind-copy'], ['sun volume drawn again', 'sun']] as const) {
          const ms = await gpuTime(null, 1, false, part);
          L.push('gpu ' + name + ': ' + f1(ms) + ' ms (less the empty frame: ' + f1(Math.max(0, ms - none)) + ')');
        }
        await row('whole frame', undefined, 1, false);
        await row('whole frame over a quarter of the pixels', undefined, 0.5, false);
        await row('whole frame without bark pattern', undefined, 1, true);
        await row('leaves and other instances', progInst, 1, false);
        await row('leaves over a quarter of the pixels', progInst, 0.5, false);
        await row('wood', progTube, 1, false);
        await row('wood over a quarter of the pixels', progTube, 0.5, false);
        await row('wood without bark pattern', progTube, 1, true);
        await row('meshes', progMain, 1, false);
        await row('organs', progOrgan, 1, false);
        await row('fronds', progFrond, 1, false);
      }
      Object.assign(cam, keep);
      return L.join('\n');
    };
    const reportBtn = el('perf-report'), reportPanel = el('perf-panel');
    const reportText = el('perf-text') as HTMLTextAreaElement;
    reportBtn.addEventListener('click', async () => {
      if (reporting) return;
      reporting = true;
      const label = reportBtn.textContent;
      try {
        reportText.value = await perfReport((msg) => { reportBtn.textContent = msg; });
        reportPanel.classList.add('show');
        reportText.select();
      } finally {
        reporting = false;
        reportBtn.textContent = label;
      }
    });
    el('perf-copy').addEventListener('click', () => {
      reportText.select();
      copyText(reportText.value, () => {
        reportText.select();
        document.execCommand('copy');
      });
      ShowToast('Copied the report');
    });
    el('perf-close').addEventListener('click', () => reportPanel.classList.remove('show'));
    let frameMs = 0;   // the last frame's time (SortBudgetMs)
    const loop = (now: number) => {
      const cpuFrom = performance.now();
      const dt = Math.min(0.05, (now - lastT) * 0.001);
      if (now > lastT && now - lastT < 2000) showFps(now - lastT);   // (not a hidden tab's gap)
      frameMs = now > lastT ? Math.min(2000, now - lastT) : 0;
      lastT = now;
      let drawnTris = 0;
      if (scene.ontogenyPlaying) {
        // a one-year plant in about 8 s, a long-lived one in about 30
        SetTime(scene.timeYears + dt * Math.max(0.125, TimeMax() / 30));
        if (scene.timeYears >= TimeMax()) {
          scene.ontogenyPlaying = false;
          SetPlaying(false);
        }
        ageAcc += dt;
        const idle = !ClientBusy();   // the next age once the last is built
        if ((idle && ageAcc > 0.045) || !scene.ontogenyPlaying) {
          ageAcc = 0;
          (scene.ontogenyPlaying ? SyncTimeUi : SyncUi)();   // (stopped: every control once)
          RegenerateLive();
        }
      }

      // (the plant as it is on the GPU from here to the frame's end: nothing below builds one)
      const { tubeGL, organGL, frondGL, linearGL, recGL, supportGL, instMeshes, lineVAO, lineCount } = scene;
      const { curLightDir, curSeasonKeys, curMaterials, curCropLoad, curPlayback, curTop, curYears } = scene;
      if (tubeGL) BakeTubes(tubeGL, GrowNow(), curCropLoad ? cropWeightAt(curCropLoad, state.season) : 0);
      if (windTry !== 'hold') windHeldT = now * 0.001;
      WindTubes(tubeGL, windHeldT, state.wind * state.windRefSpeed);
      if (windTry === 'rest') BindWind(tubeGL, false);

      const target = CamTarget();
      const eye = [
        target[0] + Math.cos(cam.pitch) * Math.sin(cam.yaw) * cam.dist,
        target[1] + Math.sin(cam.pitch) * cam.dist,
        target[2] + Math.cos(cam.pitch) * Math.cos(cam.yaw) * cam.dist,
      ];
      // (80 m deep, or 3 × the zoom past 26 m: its near plane moved with it, so the depth's precision holds)
      const far = Math.max(80, 3 * cam.dist);
      const proj = M4.persp(ViewFov, canvas.width / canvas.height, Math.max(0.05, far / 1600), far);
      proj[8] = scene.viewShift[0];   // (clip x and y gain these × -z: the picture moves by them, in half-screens)
      proj[9] = -scene.viewShift[1];
      const vp = M4.mul(proj, M4.lookAt(eye, target, [0, 1, 0]));
      const view = ViewOf(eye, target, canvas.width / canvas.height, cam.dist);
      // the daylight, × the exposure (Sky.ts), for the lit passes and the sky
      const day = DaylightNow(curLightDir), k = day.exposure;
      // the sun's volume, drawn by the passes from the sun when what it shows changes (below),
      // its levels of detail picked for its own pixels (SunView)
      const shadowsOn = day.sun[1] > 0 && state.debugMode === 0;
      if (shadowsOn) AimSunVolume(sunVol, day.sunDir, scene.curBounds.min, scene.curBounds.max);
      AimSkyVolume(skyVol, scene.curBounds.min, scene.curBounds.max);
      const pxPerRad = LodPxPerRad(canvas);
      const sunView = SunView(sunVol);
      // the tubes' sides by size on screen (and in the sun's volume), and what's in view: picked on the GPU
      if (tubeGL) {
        PickTubes(tubeGL, tubeGL.slots[0], view, pxPerRad, GrowNow());
        TubeRanges(tubeGL, tubeGL.slots[0], view, pxPerRad, GrowNow() < curTop);
        if (shadowsOn) {
          PickTubes(tubeGL, tubeGL.slots[1], sunView, sunView.pxPerRad, GrowNow());
          TubeRanges(tubeGL, tubeGL.slots[1], sunView, sunView.pxPerRad, GrowNow() < curTop);
        }
      }
      const ex = (v: readonly number[]) => v.map(x => x * k);
      // the leaves' underside: its albedo over the upper side's (the parameters')
      let abaxial = [1, 1, 1];
      try {
        const under = hexToRgb(state.abaxialAlbedo), upper = hexToRgb(state.leafSummerAlbedo);
        abaxial = under.map((v, c) => v / Math.max(1e-4, upper[c]));
      } catch { /* (a colour not given: the upper side's) */ }
      // the frame's shared uniforms (FrameGlsl's order)
      const cropW = curCropLoad ? cropWeightAt(curCropLoad, state.season) : 0;
      {
        const F = frameData, put = (at: number, v: ArrayLike<number>) => F.set(v, at);
        const at = [day.sunDir[0], Math.max(day.sunDir[1], 0.01), day.sunDir[2]], al = Math.hypot(at[0], at[1], at[2]);
        put(16, sunVol.vp);
        put(32, eye); F[35] = now * 0.001;
        put(36, day.sunDir); F[39] = state.wind;
        put(40, ex(day.sun)); F[43] = cropW;
        put(44, at.map(v => v / al)); F[47] = state.season;
        put(48, curSeasonKeys);
        put(52, [day.zenith[0] * k, day.zenith[1], day.zenith[2]]); frameInts[55] = state.debugMode;
        put(56, ex(day.ground));
        put(60, [shadowsOn ? 1 : 0, sunVol.layers, 0]);
        put(64, curLightDir);
        const sh = ex(day.sh);
        for (let q = 0; q < 9; q++) put(68 + q * 4, sh.slice(q * 3, q * 3 + 3));
        for (let q = 0; q < 5; q++) put(104 + q * 4, day.perez.slice(q * 3, q * 3 + 3));
        put(FrameFloats - 8, [...skyVol.shown.min, shadowsOn && skyVol.filled ? 1 : 0]);
        put(FrameFloats - 4, [...skyVol.shown.size, skyVol.shown.cell]);
        [vp, sunVol.vp].forEach((m, q) => {
          put(0, m);
          put(32, q ? sunView.eye : eye);
          F[39] = q ? 0 : state.wind;   // (the sun's volume: at rest)
          gl.bindBuffer(gl.UNIFORM_BUFFER, frameBufs[q]);
          gl.bufferSubData(gl.UNIFORM_BUFFER, 0, F);
        });
        gl.bindBuffer(gl.UNIFORM_BUFFER, null);
      }


      // (only: one pass alone, or none of them; else all)
      const drawPasses = (only?: WebGLProgram | null, shadow = false) => {
        gl.bindBufferBase(gl.UNIFORM_BUFFER, FrameBinding, frameBufs[shadow ? 1 : 0]);
        if (!shadow && only === undefined) {
          // the sky behind it all, and the ground (its depth written: the roots stay under it)
          gl.depthFunc(gl.ALWAYS);
          gl.useProgram(progSky);
          gl.uniformMatrix4fv(Loc(progSky, 'uInvVP'), false, M4.invert(vp));
          gl.uniform3fv(Loc(progSky, 'uGroundAlbedo'), GroundAlbedo);
          gl.uniform1f(Loc(progSky, 'uGround'), state.rootMedium === 'soil' ? 1 : 0);
          gl.uniform3fv(Loc(progSky, 'uSunDisc'), ex(day.sunDisc));
          gl.uniform1f(Loc(progSky, 'uSunCos'), Math.cos(0.004654));
          gl.drawArrays(gl.TRIANGLES, 0, 3);
          gl.depthFunc(gl.LESS);
        }
        if (!shadow && only === undefined && lineVAO && lineCount > 0) {
          gl.useProgram(progLine);
          gl.bindVertexArray(lineVAO);
          gl.drawArrays(gl.LINES, 0, lineCount);
        }
        // (the camera's pass: hairs close up, Material.hairs; a fruit's skin and petals the reproductive material's)
        const hairs: HairPass | undefined = shadow || only !== undefined || !curMaterials ? undefined : {
          of: (name: string) => curMaterials?.[name === 'fruitSkin' || name === 'petals' ? 'reproductive' : name as 'wood' | 'leaves' | 'reproductive' | 'support']?.hairs,
          pxPerRad: LodPxPerRad(canvas), eye,
        };
        // a mesh's hairs over the plant's bounds: drawn again by `draw` a shell at a time
        const drawHairs = (prog: WebGLProgram, mat: string | undefined, draw: () => void) => {
          const h = hairs && mat ? hairs.of(mat) : undefined, uShell = Loc(prog, 'uShell'), uHair = Loc(prog, 'uHair');
          if (!hairs || !h || !uShell || !uHair) return;
          const lo = scene.curBounds.min, hi = scene.curBounds.max;
          const most = HairShellsOver(h.lengthM, hairs, lo, [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]]);
          if (!most) return;
          gl.uniform4f(uHair, h.color[0], h.color[1], h.color[2], h.cover01);
          HairBlend(true);
          for (let k = 1; k <= most; k++) {
            gl.uniform4f(uShell, k / most, h.lengthM, hairs.pxPerRad, most);
            draw();
          }
          gl.uniform4f(uShell, 0, 0, 0, 0);
          HairBlend(false);
        };
        for (const base of [progMain, progInst, progTube, progTubeFar, progOrgan, progFrond]) {
          const prog = shadow ? shadowProgs.get(base)! : base;
          const tubePass = base === progTube || base === progTubeFar;
          if (only !== undefined && (tubePass ? progTube : base) !== only) continue;
          if (tubePass && !tubeGL) continue;
          if (base === progOrgan && !organGL.length && !recGL.some(e => e.blades)) continue;
          if (base === progFrond && !frondGL.length && !recGL.some(e => e.gpu)) continue;
          gl.useProgram(prog);
          const uKeysLoc = Loc(prog, 'uKeys'), uVTimeLoc = Loc(prog, 'uVTime');
          const uMatLoc = Loc(prog, 'uMat'), uSSSLoc = Loc(prog, 'uSSS');
          const uSheenLoc = Loc(prog, 'uSheen'), uCoatLoc = Loc(prog, 'uCoat');
          const uAbaxialLoc = Loc(prog, 'uAbaxial');
          const uVeinLoc = Loc(prog, 'uVein'), uVeinOnLoc = Loc(prog, 'uVeinOn');
          if (uVeinLoc) gl.uniform1i(uVeinLoc, VeinUnit);
          const uUnderLoc = Loc(prog, 'uUnder'), uUnderOnLoc = Loc(prog, 'uUnderOn');
          if (uUnderLoc) gl.uniform1i(uUnderLoc, UndersideUnit);
          const uSkinOnLoc = Loc(prog, 'uSkinOn'), uPetalOnLoc = Loc(prog, 'uPetalOn');
          ([['uSkin', SkinUnit], ['uSkinN', SkinNormalUnit], ['uPetal', PetalUnit]] as const).forEach(([name, unit]) => { const l = Loc(prog, name); if (l) gl.uniform1i(l, unit); });
          const uCardMaskLoc = Loc(prog, 'uCardMask'), uCardCutLoc = Loc(prog, 'uCardCut');
          if (uCardMaskLoc) {
            gl.uniform1i(uCardMaskLoc, CardUnit);
            gl.activeTexture(gl.TEXTURE0 + CardUnit);
            gl.bindTexture(gl.TEXTURE_2D_ARRAY, CardMaskTexture());
            gl.activeTexture(gl.TEXTURE0);
          }
          const setMat = (name: string | undefined) => {
            // (a mesh without a material's name: drawn as without materials; a fruit's skin and
            // petals, PartMaterial fruitSkin and petals: the reproductive material's light, their
            // pattern drawn below from PlantMaterials.fruitSkin and petals)
            const surface = name === 'fruitSkin' || name === 'petals';
            const q = curMaterials && name && name !== 'images' ? curMaterials[surface ? 'reproductive' : name as 'wood' | 'leaves' | 'reproductive' | 'support' | 'leafCards'] : undefined;
            // (the cards' alpha test: PlantMaterials.leafCards, alphaMode MASK)
            if (uCardCutLoc) gl.uniform1f(uCardCutLoc, q && q.alphaMode === 'MASK' && q.alphaCutoff != null ? q.alphaCutoff : 0.5);
            const dt = q && q.extensions && q.extensions.KHR_materials_diffuse_transmission;
            gl.uniform4f(uMatLoc, q ? q.pbrMetallicRoughness.roughnessFactor : 0.7, dt ? dt.diffuseTransmissionFactor || 0 : 0, !q || q.doubleSided ? 1 : 0, 0);
            gl.uniform3fv(uSSSLoc, dt && dt.diffuseTransmissionColorFactor ? dt.diffuseTransmissionColorFactor : [1, 1, 1]);
            const sh = q && q.extensions && q.extensions.KHR_materials_sheen, cc = q && q.extensions && q.extensions.KHR_materials_clearcoat;
            const sheen: readonly [number, number, number] = sh ? sh.sheenColorFactor : [0, 0, 0];
            gl.uniform4f(uSheenLoc, ...sheen, sh ? sh.sheenRoughnessFactor : 0);
            gl.uniform2f(uCoatLoc, cc ? cc.clearcoatFactor : 0, cc ? cc.clearcoatRoughnessFactor : 0);
            gl.uniform4f(uAbaxialLoc, abaxial[0], abaxial[1], abaxial[2], (name === 'leaves' || name === 'leafCards') && (!q || q.doubleSided) ? 1 : 0);
            // the leaves' veins (normalTexture; its image's A the transmission's)
            const vein = q && q.normalTexture ? VeinTexture(q.normalTexture.index) : null;
            if (uVeinOnLoc) gl.uniform2f(uVeinOnLoc, vein ? 1 : 0, vein && dt && dt.diffuseTransmissionTexture ? 1 : 0);
            if (vein) {
              gl.activeTexture(gl.TEXTURE0 + VeinUnit);
              gl.bindTexture(gl.TEXTURE_2D, vein);
            }
            // the leaves' underside (its sori): its own image on back faces
            const under = vein && q && q.underside && q.underside.texture ? VeinTexture(q.underside.texture.index) : null;
            if (uUnderOnLoc) gl.uniform4f(uUnderOnLoc, ...(q && q.underside ? q.underside.soriColor : [0, 0, 0]) as [number, number, number], under ? 1 : 0);
            if (under) {
              gl.activeTexture(gl.TEXTURE0 + UndersideUnit);
              gl.bindTexture(gl.TEXTURE_2D, under);
            }
            // a fruit's skin and the petals (PlantMaterials.fruitSkin, petals)
            if (uSkinOnLoc || uPetalOnLoc) {
              const skin = name === 'fruitSkin' && curMaterials ? curMaterials.fruitSkin : undefined;
              const petals = name === 'petals' && curMaterials ? curMaterials.petals : undefined;
              gl.uniform4f(uSkinOnLoc, skin && skin.pattern !== undefined ? 1 : 0, skin && skin.normal !== undefined ? 1 : 0, skin ? skin.blush01 : 0, skin ? skin.stripeContrast01 : 0);
              if (skin) {
                gl.uniform4f(Loc(prog, 'uBlush'), skin.blushColor[0], skin.blushColor[1], skin.blushColor[2], skin.blushStreaks01);
                gl.uniform3fv(Loc(prog, 'uBlushToward'), skin.blushToward);
                gl.uniform3fv(Loc(prog, 'uRusset'), skin.russetColor);
                gl.uniform3fv(Loc(prog, 'uLenticel'), skin.lenticelColor);
                gl.uniform3fv(Loc(prog, 'uNetting'), skin.nettingColor);
              }
              gl.uniform4f(uPetalOnLoc, petals ? 1 : 0, petals ? petals.edgeTranslucency01 : 0, petals ? petals.lobeCount : 1, 0);
              if (petals) {
                gl.uniform3fv(Loc(prog, 'uPetalVein'), petals.veinColor);
                gl.uniform3fv(Loc(prog, 'uPetalEye'), petals.eyeColor);
                gl.uniform3fv(Loc(prog, 'uPetalSpot'), petals.spotColor);
              }
              ([[skin && skin.pattern, SkinUnit], [skin && skin.normal, SkinNormalUnit], [petals && petals.texture, PetalUnit]] as const).forEach(([index, unit]) => {
                gl.activeTexture(gl.TEXTURE0 + unit);
                gl.bindTexture(gl.TEXTURE_2D, index !== undefined ? VeinTexture(index) : null);
              });
              gl.activeTexture(gl.TEXTURE0);
            }
          };
          if (tubePass && tubeGL) {
            const ts = tubeGL.set, u = (k: string) => Loc(prog, k);
            setMat('wood');
            const bk = tubeGL.bake;
            const slot = tubeGL.slots[shadow ? 1 : 0];
            CompactTubes(tubeGL, slot);
            [tubeGL.ptsTex, tubeGL.tubesTex, slot.selTex, tubeGL.borneTex, null, bk.a, bk.b, tubeGL.lenTex].forEach((t, i) => {
              gl.activeTexture(gl.TEXTURE0 + i);
              gl.bindTexture(gl.TEXTURE_2D, t);
            });
            // (lobes of limbs shed, in growth playback: unit 11)
            gl.activeTexture(gl.TEXTURE11);
            gl.bindTexture(gl.TEXTURE_2D, tubeGL.shedTex);
            gl.uniform1i(u('uShed'), 11);
            gl.uniform3f(u('uShedT'), bk.t, ts.growth ? ts.growth.age : 0, tubeGL.shedTex ? 1 : 0);
            const bark = curMaterials && curMaterials.wood && curMaterials.wood.extras && curMaterials.wood.extras.bark;
            gl.uniform1i(u('uLen'), 7);
            gl.uniform1f(u('uThin'), TubeThinPx / (shadow ? sunView.pxPerRad : LodPxPerRad(canvas)));
            // the bark's maps (BarkExtras.texture, OldBark.texture) on units 8 .. 10 and 4 (free in the tube pass)
            const maps = bark && bark.texture && !scene.perfNoBark ? bark.texture : undefined;
            const oldMaps = bark && bark.old && bark.old.texture && !scene.perfNoBark ? bark.old.texture : undefined;
            const tile = maps || oldMaps;
            gl.uniform3f(u('uBark'), maps ? 1 : 0, bark ? bark.scaleM : 1, bark ? bark.relief01 : 0);
            gl.uniform2f(u('uBarkTile'), tile ? tile.tileM[0] : 1, tile ? tile.tileM[1] : 1);
            ([[maps && maps.normal, 8, 'uBarkN'], [maps && maps.detail, 9, 'uBarkD'], [oldMaps && oldMaps.normal, 10, 'uBarkOldN'], [oldMaps && oldMaps.detail, 4, 'uBarkOldD']] as const).forEach(([index, unit, name]) => {
              gl.uniform1i(u(name), unit);
              gl.activeTexture(gl.TEXTURE0 + unit);
              gl.bindTexture(gl.TEXTURE_2D, index !== undefined ? BarkGaussTexture(index) : null);
            });
            const lutRows = scene.curMaterials ? scene.curMaterials.images.length : 1, row = (index: number | undefined) => ((index || 0) + 0.5) / lutRows;
            gl.uniform4f(u('uBarkLutRow'), row(maps && maps.normal), row(maps && maps.detail), row(oldMaps && oldMaps.normal), row(oldMaps && oldMaps.detail));
            gl.uniform1i(u('uBarkLut'), BarkLutUnit);
            gl.activeTexture(gl.TEXTURE0 + BarkLutUnit);
            gl.bindTexture(gl.TEXTURE_2D, maps || oldMaps ? barkLut : null);
            gl.uniform3fv(u('uBark2'), bark ? bark.secondaryColor : [0, 0, 0]);
            const outer = bark ? bark.outer : undefined;
            gl.uniform4f(u('uBarkOuter'), outer ? outer.color[0] : 0, outer ? outer.color[1] : 0, outer ? outer.color[2] : 0, outer && !scene.perfNoBark ? 1 : 0);
            const oldBark = bark ? bark.old : undefined;
            gl.uniform4f(u('uBarkOld'), oldBark ? oldBark.color[0] : 0, oldBark ? oldBark.color[1] : 0, oldBark ? oldBark.color[2] : 0, oldBark && !scene.perfNoBark ? oldBark.fromRadiusM : 0);
            gl.uniform1f(u('uBarkOldKind'), oldMaps ? 1 : 0);
            const youngBark = bark ? bark.young : undefined;
            gl.uniform4f(u('uBarkYoung'), youngBark ? youngBark.color[0] : 0, youngBark ? youngBark.color[1] : 0, youngBark ? youngBark.color[2] : 0, youngBark && !scene.perfNoBark ? youngBark.toRadiusM : 0);
            // moss and lichen over the bark (BarkExtras.moss, lichen)
            ([[bark && bark.moss, 'uMoss', 'uMossAt', 'uMossForm'], [bark && bark.lichen, 'uLichen', 'uLichenAt', 'uLichenForm']] as const).forEach(([layer, colorName, atName, formName]) => {
              const on = layer && !scene.perfNoBark;
              gl.uniform4f(u(colorName), on ? layer.color[0] : 0, on ? layer.color[1] : 0, on ? layer.color[2] : 0, on ? layer.cover01 : 0);
              gl.uniform4f(u(atName), on ? layer.upward01 : 0, on ? layer.shade01 : 0, on ? layer.fullFromRadiusM : 1, on ? layer.patchM : 1);
              gl.uniform4f(u(formName), on ? layer.furrowToRidgeRatio : 1, on ? layer.halfHeightM : 0, on ? layer.patchiness01 : 1, 0);
            });
            gl.uniform1i(u('uBakeA'), 5);
            gl.uniform1i(u('uBakeB'), 6);
            gl.uniform1i(u('uPts'), 0);
            gl.uniform1i(u('uTubes'), 1);
            gl.uniform1i(u('uSel'), 2);
            gl.uniform1i(u('uBorne'), 3);
            gl.uniform3fv(u('uTint'), ts.tintColors.flat());
            gl.uniform2fv(u('uDieDown'), ts.dieDown || [2, 3]);
            gl.uniform1f(u('uJunction'), ts.junctionSwell || 0);
            gl.uniform1f(u('uRootJunction'), ts.rootJunctionSwell || 0);
            gl.uniform2f(u('uJointBark'), ts.barkRidge || 0, ts.collarWrinkles || 0);
            // (an older build's set may have none)
            const cs: Partial<TubeSet['crossSection']> = ts.crossSection || {};
            gl.uniform4f(u('uRib'), cs.ribCount || 0, cs.ribDepth || 0, cs.buttressCount || 0, cs.buttressReach || 0);
            gl.uniform3f(u('uPad'), cs.padWidth || 1, cs.padThickness || 1, cs.padRadius || 0);
            gl.uniform3f(u('uCorner'), cs.cornerRounding || 0, (cs.cornerRoundRadius || [0, 0])[0], (cs.cornerRoundRadius || [0, 0])[1]);
            const oldWood = cs.oldWoodRadius || [0, 0];
            gl.uniform4f(u('uFlute'), cs.fluteCount || 0, cs.fluteDepth || 0, cs.fluteTwist || 0, cs.lumpDepth || 0);
            gl.uniform4f(u('uOld'), cs.lumpLength || 1, cs.lobeMax || 0, oldWood[0], oldWood[1]);
            tubeGL.draws.forEach((d, k) => {
              const n = slot.count[k];
              if (!n || (d.sides <= TubeFarSides) !== (base === progTubeFar)) return;
              gl.uniform1i(u('uSides'), d.sides);
              gl.uniform1i(u('uTip'), d.tip);
              gl.uniform1i(u('uClass'), d.cls + 1);
              gl.uniform1i(u('uCone'), d.cone ? 1 : 0);
              gl.uniform1i(u('uRings'), d.rings);
              gl.bindVertexArray(d.vao);
              gl.bindBuffer(gl.ARRAY_BUFFER, slot.compact[k]);
              gl.vertexAttribIPointer(0, 2, gl.UNSIGNED_INT, 8, 0);
              gl.drawElementsInstanced(gl.TRIANGLES, d.count, gl.UNSIGNED_SHORT, 0, n);
              drawnTris += d.count / 3 * n;
            });
            gl.activeTexture(gl.TEXTURE0);
          } else if (base === progOrgan) {
            const u = (k: string) => Loc(prog, k);
            setMat('leaves');
            gl.uniform1f(uKeysLoc, 3);
            gl.activeTexture(gl.TEXTURE0);
            gl.uniform1i(u('uOrg'), 0);
            for (const e of recGL) if (e.blades) PlaceAxisBlades(e.blades, RecX(e.os));
            const blades = () => {
              for (const o of [...organGL, ...recGL.filter(e => e.blades && e.blades.n).map(e => e.blades as AxisBladesGl)]) {
                const os = o.set, B = os.blade;
                gl.bindTexture(gl.TEXTURE_2D, o.tex);
                gl.uniform1i(u('uRows'), os.rows);
                gl.uniform1i(u('uCols'), os.cols);
                gl.uniform1f(u('uX'), Clamp(OrganNow() / Math.max(0.05, os.years), 0.08, 1));
                BladeUniforms(prog, B);
                gl.bindVertexArray(o.vao);
                gl.drawElementsInstanced(gl.TRIANGLES, o.count, gl.UNSIGNED_SHORT, 0, o.n);
                drawnTris += o.count / 3 * o.n;
              }
            };
            blades();
            drawHairs(prog, 'leaves', blades);
            gl.bindTexture(gl.TEXTURE_2D, null);
          } else if (base === progFrond) {
            const u = (k: string) => Loc(prog, k);
            setMat('leaves');
            gl.uniform1f(uKeysLoc, 3);
            gl.uniform1i(u('uOrg'), 0);
            gl.uniform1i(u('uLay'), 1);
            // (with the crowns' fronds the CPU mesh isn't drawn for: their time moved since)
            const crownNow = recGL.filter(e => e.gpu && Math.abs(RecX(e.os) - e.x) > 1e-7);
            const crowns = (e: typeof recGL[number]) => e.gpu as CrownFrondGl[];   // (crownNow's: each has them)
            for (const e of crownNow) for (const c of crowns(e)) PlaceCrownFronds(c, RecX(e.os));
            for (const o of [...frondGL, ...crownNow.flatMap(crowns)]) {
              const os = o.set;
              gl.activeTexture(gl.TEXTURE0);
              gl.bindTexture(gl.TEXTURE_2D, o.tex);
              gl.activeTexture(gl.TEXTURE1);
              gl.bindTexture(gl.TEXTURE_2D, o.lay);
              gl.uniform1f(u('uX'), Clamp(OrganNow() / Math.max(0.05, os.years), 0.08, 1));
              BladeUniforms(prog, os.blade);
              FrondUniforms(prog, os.frond);
              gl.uniform1i(u('uEntries'), o.entries);
              gl.bindVertexArray(o.vao);
              gl.drawElementsInstanced(gl.TRIANGLES, o.count, gl.UNSIGNED_INT, 0, o.n);
              drawnTris += o.count / 3 * o.n;
            }
            gl.activeTexture(gl.TEXTURE1);
            gl.bindTexture(gl.TEXTURE_2D, null);
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, null);
          } else if (base === progMain) {
            if (supportGL) {
              const m = supportGL;
              setMat(m.mat);
              gl.uniform1f(uKeysLoc, m.keys);
              gl.uniform1f(uVTimeLoc, m.vtime);
              gl.uniform1f(Loc(prog, 'uOrigin'), m.origin);
              gl.bindVertexArray(m.vao);
              gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_INT, 0);
              drawnTris += m.count / 3;
            }
            // linear organ sets: at the organs' growth time
            const uRateXLoc = Loc(prog, 'uRateX');
            for (const m of linearGL) {
              setMat(m.mat);
              gl.uniform1f(uKeysLoc, m.keys);
              gl.uniform1f(uVTimeLoc, m.vtime);
              gl.uniform1f(Loc(prog, 'uOrigin'), m.origin);
              gl.uniform1f(uRateXLoc, Clamp(OrganNow() / Math.max(0.05, m.years), 0.08, 1) - 1);
              gl.bindVertexArray(m.vao);
              const mesh = () => {
                gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_INT, 0);
                drawnTris += m.count / 3;
              };
              mesh();
              drawHairs(prog, m.mat, mesh);
            }
            gl.uniform1f(uRateXLoc, 0);
            // recorded organ sets: re-evaluated at the organs' time where cheap
            for (const e of recGL) {
              if (e.blades) continue;   // (drawn by VsOrgan)
              const x = RecX(e.os);
              if (Math.abs(x - e.x) > 1e-7 && !e.gpu && (e.ms < 25 || now - e.at > 4 * e.ms)) EvalRecorded(e, x);
              const m = e.m;
              if (!m || (e.gpu && Math.abs(x - e.x) > 1e-7)) continue;
              setMat(m.mat);
              gl.uniform1f(uKeysLoc, m.keys);
              gl.uniform1f(uVTimeLoc, m.vtime);
              gl.uniform1f(Loc(prog, 'uOrigin'), m.origin);
              gl.bindVertexArray(m.vao);
              const mesh = () => {
                gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_INT, 0);
                drawnTris += m.count / 3;
              };
              mesh();
              drawHairs(prog, m.mat, mesh);
            }
          } else {
            const pxPerRad = LodPxPerRad(canvas);
            const g = GrowNow();
            gl.uniform1f(Loc(prog, 'uGrow'), g);
            const VF = ViewFrustum(view);
            if (VF) {
              gl.uniform3fv(Loc(prog, 'uCullO'), VF.o);
              gl.uniform3fv(Loc(prog, 'uCullF'), VF.f);
              gl.uniform3fv(Loc(prog, 'uCullR'), VF.rt);
              gl.uniform3fv(Loc(prog, 'uCullU'), VF.up);
              gl.uniform4f(Loc(prog, 'uCullC'), VF.cV, VF.sV, VF.cH, VF.sH);
            }
            scene.jobUntil = performance.now() + SortBudgetMs(frameMs);
            // (the shadow's pass: the levels picked for the sun's view, sorted on the GPU too)
            const slot = shadow ? 1 : 0, at = shadow ? sunView : view, px = shadow ? sunView.pxPerRad : pxPerRad;
            if (scene.progInstPick) {
              for (const im of instMeshes) if (im && im.lod) PickLods(im, im.slots[slot], at, px, 0.12);
              gl.useProgram(prog);
            }
            for (const im of instMeshes) if (im && im.lod) BucketLods(im, im.slots[slot], at, px, 0.12);
            for (const im of instMeshes) if (im && !im.lod && im.anch) MoveAnchored(im, curPlayback ? g : curTop);
            const pass = { g, leafK: LeafMul(g) / LeafMul(curTop), growIn: Math.max(0.5, 0.1 * curYears), years: curYears, playback: curPlayback, cull: !!VF && !shadow };
            const tris = DrawInstances(prog, instMeshes, pass, slot, setMat, hairs);
            if (!shadow) drawnTris += tris;
          }
        }
        if (!shadow && only === undefined && state.waterLevel > 0.02) {
          // the water's surface over all that is under it (FsWater)
          gl.useProgram(progWater);
          gl.uniformMatrix4fv(Loc(progWater, 'uInvVP'), false, M4.invert(vp));
          gl.uniform3fv(Loc(progWater, 'uSunDisc'), ex(day.sunDisc));
          gl.uniform1f(Loc(progWater, 'uSunCos'), Math.cos(0.004654));
          gl.uniform1f(Loc(progWater, 'uWaterY'), state.waterLevel);
          gl.bindVertexArray(null);
          gl.enable(gl.BLEND);
          gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
          gl.depthMask(false);
          gl.depthFunc(gl.LEQUAL);   // (past the far plane the ground's depth and its are both 1)
          gl.drawArrays(gl.TRIANGLES, 0, 3);
          gl.depthFunc(gl.LESS);
          gl.depthMask(true);
          gl.disable(gl.BLEND);
        }
      };
      // the sun's view of the plant into its volume when what it shows has changed (not the wind:
      // drawn at rest), and while its levels are still being picked; then bound for the frame's passes
      const shownKey = shadowsOn ? JSON.stringify([scene.shadowVer, GrowNow(), OrganNow(), cropW, { ...state, wind: 0 },
        tubeGL?.bake.key, tubeGL?.slots[1].selKey, tubeGL?.slots[1].ver]) : null;
      const sunKey = shadowsOn ? JSON.stringify(Array.from(sunVol.vp)) + shownKey : null;
      const drawSun = () => {
        sunRedraws++;
        const shown = drawnTris;
        BindWind(tubeGL, false);
        SunDepthStart(sunVol);
        drawPasses(undefined, true);
        SunDepthEnd(sunVol);
        BindWind(tubeGL, true);
        gl.viewport(0, 0, canvas.width, canvas.height);
        drawnTris = shown;
      };
      if (shadowsOn && (sunKey !== sunDrawn || SlotsBusy(instMeshes, 1))) {
        sunDrawn = sunKey;
        drawSun();
      }
      // the sky's view of the plant from each of its directions, once the sun's levels are picked
      // (its draws take them), when what it shows has changed but for the sun: SkyDirsPerFrame
      // of them a frame, the volume drawn before shown until all are (a change meanwhile: begun again)
      const skyKey = shadowsOn ? JSON.stringify([skyVol.min, skyVol.size]) + shownKey : null;
      if (shadowsOn && skyKey !== skyDrawn && !SlotsBusy(instMeshes, 1)) {
        if (skyKey !== skyDrawing) { skyDrawing = skyKey; skyNext = 0; }
        const shown = drawnTris, r = Math.hypot(...skyVol.size);
        BindWind(tubeGL, false);
        skyVol.dirs.slice(skyNext, skyNext + SkyDirsPerFrame).forEach((d, j) => {
          const k = skyNext + j;
          gl.bindBuffer(gl.UNIFORM_BUFFER, frameBufs[1]);
          gl.bufferSubData(gl.UNIFORM_BUFFER, 0, skyVol.vps[k]);
          gl.bufferSubData(gl.UNIFORM_BUFFER, 32 * 4, new Float32Array([skyVol.min[0] + skyVol.size[0] / 2 + d[0] * 1000 * r, skyVol.min[1] + skyVol.size[1] / 2 + d[1] * 1000 * r, skyVol.min[2] + skyVol.size[2] / 2 + d[2] * 1000 * r]));
          SkyDepthStart(skyVol, k);
          drawPasses(undefined, true);
        });
        skyNext += SkyDirsPerFrame;
        gl.bindBuffer(gl.UNIFORM_BUFFER, frameBufs[1]);
        gl.bufferSubData(gl.UNIFORM_BUFFER, 0, sunVol.vp);
        gl.bufferSubData(gl.UNIFORM_BUFFER, 32 * 4, new Float32Array(sunView.eye));
        gl.bindBuffer(gl.UNIFORM_BUFFER, null);
        if (skyNext >= SkyDirs) {
          SkyGather(skyVol);
          skyDrawn = skyKey;
          const box = new Float32Array([...skyVol.shown.min, 1, ...skyVol.shown.size, skyVol.shown.cell]);
          for (const buf of frameBufs) {
            gl.bindBuffer(gl.UNIFORM_BUFFER, buf);
            gl.bufferSubData(gl.UNIFORM_BUFFER, (FrameFloats - 8) * 4, box);
          }
          gl.bindBuffer(gl.UNIFORM_BUFFER, null);
        }
        BindWind(tubeGL, true);
        gl.viewport(0, 0, canvas.width, canvas.height);
        drawnTris = shown;
      }
      gl.activeTexture(gl.TEXTURE0 + ShadowUnit);
      gl.bindTexture(gl.TEXTURE_3D, shadowsOn ? sunVol.tex : null);
      gl.activeTexture(gl.TEXTURE0 + SkyUnit);
      gl.bindTexture(gl.TEXTURE_3D, shadowsOn && skyVol.filled ? skyVol.tex : null);
      gl.activeTexture(gl.TEXTURE0);
      // a plant new on screen, once it stands still: measured over the next frames
      if (tubeGL !== gpuFor) {
        gpuFor = tubeGL;
        gpuWait = GPU_SETTLE_FRAMES;
      }
      if (gpuWait > 0 && tubeGL && !reporting && !scene.ontogenyPlaying && !ClientBusy() && --gpuWait === 0) showGpu();
      const job = gpuJobs[0];
      if (job) {
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);   // (what was under way: done)
        const t0 = performance.now();
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        const jw = Math.max(1, Math.floor(canvas.width * job.scale)), jh = Math.max(1, Math.floor(canvas.height * job.scale));
        gl.viewport(0, 0, jw, jh);
        scene.perfNoBark = job.noBark;
        if (job.part === 'sun') {
          if (shadowsOn) drawSun();
          gl.viewport(0, 0, jw, jh);
        } else if (job.part && job.part.startsWith('wind')) {
          if (tubeGL && tubeGL.wind) tubeGL.wind.key = '';
          WindTubes(tubeGL, now * 0.001, Math.max(state.wind, 0.25) * state.windRefSpeed, job.part === 'wind' ? 'all' : job.part.slice(5) as WindStep);
        } else drawPasses(job.only);
        scene.perfNoBark = false;
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
        job.times.push(performance.now() - t0);
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        drawnTris = 0;
        if (job.times.length === GPU_SAMPLES) {
          gpuJobs.shift();
          job.done(median(job.times));
        }
      }
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      drawPasses();
      gl.bindVertexArray(null);
      if (!gpuJobs.length && cpuTimes.push(performance.now() - cpuFrom) > 600) cpuTimes = [];
      if (drawnTris !== drawnShown) {
        drawnShown = drawnTris;
        SetStat('drawn', Math.round(drawnTris).toLocaleString());
      }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  } catch (err) {
    ShowError('Initialization Error: ' + (err as Error).message);
  }
}
