import type { TubeSet } from '@helpsl/verdant';
import { plantGlb } from './host/mesh';
import { cropWeightAt } from './host/output';
import { InitCamera } from './Camera';
import { MakeProg } from './Gl';
import { BindInstanceStreams, BucketLods, DrawRanges, MoveAnchored, PickLods, PickMin, SortMs } from './Instances';
import { Clamp, M4 } from './Math';
import { hexToRgb } from './host/params';
import { AimShadowMap, MakeShadowMap } from './Shadow';
import { DaylightNow, GroundAlbedo } from './Sky';
import { BladeUniforms, EvalRecorded, FrondUniforms, OrganNow, PlaceAxisBlades, PlaceCrownFronds, RecX, type AxisBladesGl, type CrownFrondGl } from './Organs';
import { ClientBusy, Regenerate, RegenerateLive } from './Plant';
import { ActivePresetName, PresetParams } from './Preset';
import { cam, scene, state } from './Scene';
import { BarkPatterns, FsLine, FsMain, FsMainOf, FsNone, FsSky, FsTubeBake, FsTubeSel, ShadowUnit, VsFrond, VsInst, VsInstPick, VsLine, VsMain, VsOrgan, VsSky, VsTube, VsTubeBake } from './Shaders';
import { CamTarget, GrowNow, LeafMul, SetTime, TimeFromState, TimeMax } from './Time';
import { BakeTubes, LodPxPerRad, PickTubes, TubeFarSides, TubeRanges, TubeThinPx, ViewFov, ViewFrustum, ViewOf, type TubeGl } from './Tubes';
import { SetPlaying, SetStat, ShowError, ShowToast, SyncTimeUi, SyncUi } from './Ui';

/** A measurement of the GPU's time under way (gpuTime): a part of the frame drawn alone, a few times. */
interface GpuJob {
  only: WebGLProgram | null | undefined;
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

    const progMain = scene.progMain = MakeProg(VsMain, FsMain);
    const progInst = scene.progInst = MakeProg(VsInst, FsMain);
    const progLine = scene.progLine = MakeProg(VsLine, FsLine);
    const progTube = scene.progTube = MakeProg(VsTube, FsMainOf(true));
    const progTubeFar = scene.progTubeFar = MakeProg(VsTube, FsMainOf('far'));   // (tubes of TubeFarSides or fewer)
    scene.progTubeBake = MakeProg(VsTubeBake, FsTubeBake);
    scene.progTubeSel = MakeProg(VsTubeBake, FsTubeSel);
    try { scene.progInstPick = MakeProg(VsInstPick, FsNone, ['vLevel']); } catch { scene.progInstPick = null; }
    const progOrgan = scene.progOrgan = MakeProg(VsOrgan, FsMain);
    const progFrond = scene.progFrond = MakeProg(VsFrond, FsMain);
    // the sun's shadow map: each pass's vertex shader with no colour
    const shadowProgs = new Map<WebGLProgram, WebGLProgram>([
      [progMain, MakeProg(VsMain, FsNone)], [progInst, MakeProg(VsInst, FsNone)], [progTube, MakeProg(VsTube, FsNone)],
      [progTubeFar, MakeProg(VsTube, FsNone)], [progOrgan, MakeProg(VsOrgan, FsNone)], [progFrond, MakeProg(VsFrond, FsNone)],
    ]);
    const shadowMap = MakeShadowMap();
    const progSky = MakeProg(VsSky, FsSky);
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
    const gpuTime = (only: WebGLProgram | null | undefined, scale = 1, noBark = false) => new Promise<number>((done) => { gpuJobs.push({ only, scale, noBark, times: [], done }); });
    const median = (a: number[]) => a.slice().sort((x, y) => x - y)[a.length >> 1];
    // (in the stats bar: once for each plant shown, and again on a click)
    let gpuFor: TubeGl | null = null, gpuWait = 0, reporting = false;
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
        if (i > 30 && !scene.instMeshes.some(m => m && m.lod && m.job)) break;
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
      const keep = { ...cam };
      const views: [string, Partial<typeof cam>][] = [['as shown', {}], ['half the distance', { dist: keep.dist * 0.5 }], ['trunk close-up', { dist: 1.6, targetY: 1.0, pitch: 0.05 }]];
      for (const [label, change] of views) {
        say('Measuring: ' + label + ' …');
        Object.assign(cam, keep, change);
        await settled();
        cpuTimes = [];
        const fps = await fpsOver(2500), cpu = cpuTimes.slice();
        L.push('', '== ' + label + ' (distance ' + f1(cam.dist) + ' m) ==');
        L.push('fps ' + f1(fps) + ' (shown: ' + text('st-fps') + '), canvas ' + canvas.width + ' x ' + canvas.height + '; frame callback cpu median ' + (cpu.length ? median(cpu).toFixed(2) : '?') + ' ms, max ' + (cpu.length ? Math.max(...cpu).toFixed(2) : '?') + ' ms');
        L.push('drawn triangles ' + text('st-drawn'));
        const tubeGL = scene.tubeGL;
        if (tubeGL) {
          const sent = (d: (typeof tubeGL.draws)[number]) => d.ranges.reduce((sum, v, q) => sum + (q & 1 ? v : 0), 0);
          L.push('wood pieces sent, picked on the GPU from these (sides/tip/class: count): ' + tubeGL.draws.filter(sent).map(d => d.sides + '/' + d.tip + '/' + d.cls + ': ' + sent(d)).join(', '));
        }
        L.push('leaf and other instance levels picked on the GPU: ' + (scene.progInstPick ? 'yes, sets of ' + PickMin + ' instances or more' : 'no (not there, or its read back failed)'));
        const byTris = new Map<number, number>();
        for (const im of scene.instMeshes) {
          for (const m of im ? (im.lod ? im.lods : [im]) : []) {
            if (m && m.instances) byTris.set(m.count / 3, (byTris.get(m.count / 3) || 0) + m.instances);
          }
        }
        L.push('instances in their levels (triangles each: count, before any not yet grown are left out): ' + [...byTris].sort((a, b) => a[0] - b[0]).map(([t, n]) => t + ': ' + n).join(', '));
        const none = await gpuTime(null);
        const row = async (name: string, only: WebGLProgram | undefined, scale: number, noBark: boolean) => {
          const ms = await gpuTime(only, scale, noBark);
          L.push('gpu ' + name + ': ' + f1(ms) + ' ms' + (only === undefined ? '' : ' (less the empty frame: ' + f1(Math.max(0, ms - none)) + ')'));
        };
        L.push('gpu empty frame (clear, read back): ' + f1(none) + ' ms');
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
    const loop = (now: number) => {
      const cpuFrom = performance.now();
      const dt = Math.min(0.05, (now - lastT) * 0.001);
      if (now > lastT && now - lastT < 250) showFps(now - lastT);   // (not a hidden tab's gap)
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

      const target = CamTarget();
      const eye = [
        target[0] + Math.cos(cam.pitch) * Math.sin(cam.yaw) * cam.dist,
        target[1] + Math.sin(cam.pitch) * cam.dist,
        target[2] + Math.cos(cam.pitch) * Math.cos(cam.yaw) * cam.dist,
      ];
      const proj = M4.persp(ViewFov, canvas.width / canvas.height, 0.05, 80);
      proj[8] = scene.viewShift[0];   // (clip x and y gain these × -z: the picture moves by them, in half-screens)
      proj[9] = -scene.viewShift[1];
      const vp = M4.mul(proj, M4.lookAt(eye, target, [0, 1, 0]));
      const view = ViewOf(eye, target, canvas.width / canvas.height, cam.dist);
      // the tubes' sides by size on screen, and what's in view: picked on the GPU
      if (tubeGL) {
        const pxPerRad = LodPxPerRad(canvas);
        PickTubes(tubeGL, view, pxPerRad, GrowNow());
        TubeRanges(tubeGL, view, pxPerRad, GrowNow() < curTop);
      }
      // the daylight, × the exposure (Sky.ts), for the lit passes and the sky
      const day = DaylightNow(curLightDir), k = day.exposure;
      const ex = (v: readonly number[]) => v.map(x => x * k);
      const daylightUniforms = (prog: WebGLProgram, shadowed: boolean) => {
        const u = (name: string) => gl.getUniformLocation(prog, name);
        gl.uniform3fv(u('uSunDir'), day.sunDir);
        gl.uniform3fv(u('uSunE'), ex(day.sun));
        const at = [day.sunDir[0], Math.max(day.sunDir[1], 0.01), day.sunDir[2]], al = Math.hypot(at[0], at[1], at[2]);
        gl.uniform3fv(u('uSunAt'), at.map(v => v / al));
        gl.uniform3fv(u('uSH[0]'), ex(day.sh));
        gl.uniform3fv(u('uPerez[0]'), day.perez);
        gl.uniform3f(u('uZenith'), day.zenith[0] * k, day.zenith[1], day.zenith[2]);
        gl.uniform3fv(u('uGroundL'), ex(day.ground));
        gl.uniform1i(u('uShadow'), ShadowUnit);
        gl.uniformMatrix4fv(u('uShadowVP'), false, shadowMap.vp);
        gl.uniform3f(u('uShadowTexel'), shadowed ? 1 : 0, shadowMap.texelM, 1 / shadowMap.size);
      };
      // the leaves' underside: its albedo over the upper side's (the parameters')
      let abaxial = [1, 1, 1];
      try {
        const under = hexToRgb(state.abaxialAlbedo), upper = hexToRgb(state.leafSummerAlbedo);
        abaxial = under.map((v, c) => v / Math.max(1e-4, upper[c]));
      } catch { /* (a colour not given: the upper side's) */ }
      // the sun's shadow map, drawn by the passes from the sun (its own pass below, the frame's after)
      const shadowsOn = day.sun[1] > 0 && state.debugMode === 0;
      if (shadowsOn) AimShadowMap(shadowMap, day.sunDir, scene.curBounds.min, scene.curBounds.max);


      // (only: one pass alone, or none of them; else all)
      const drawPasses = (only?: WebGLProgram | null, shadow = false) => {
        if (!shadow && only === undefined) {
          // the sky behind it all, and the ground (its depth written: the roots stay under it)
          gl.depthFunc(gl.ALWAYS);
          gl.useProgram(progSky);
          daylightUniforms(progSky, shadowsOn);
          gl.uniformMatrix4fv(gl.getUniformLocation(progSky, 'uInvVP'), false, M4.invert(vp));
          gl.uniformMatrix4fv(gl.getUniformLocation(progSky, 'uVP'), false, vp);
          gl.uniform3fv(gl.getUniformLocation(progSky, 'uGroundAlbedo'), GroundAlbedo);
          gl.uniform1f(gl.getUniformLocation(progSky, 'uGround'), state.rootMedium === 'soil' ? 1 : 0);
          gl.uniform3fv(gl.getUniformLocation(progSky, 'uEye'), eye);
          gl.uniform3fv(gl.getUniformLocation(progSky, 'uSunDisc'), ex(day.sunDisc));
          gl.uniform1f(gl.getUniformLocation(progSky, 'uSunCos'), Math.cos(0.004654));
          gl.drawArrays(gl.TRIANGLES, 0, 3);
          gl.depthFunc(gl.LESS);
        }
        if (!shadow && only === undefined && lineVAO && lineCount > 0) {
          gl.useProgram(progLine);
          gl.uniformMatrix4fv(gl.getUniformLocation(progLine, 'uVP'), false, vp);
          gl.bindVertexArray(lineVAO);
          gl.drawArrays(gl.LINES, 0, lineCount);
        }
        for (const base of [progMain, progInst, progTube, progTubeFar, progOrgan, progFrond]) {
          const prog = shadow ? shadowProgs.get(base)! : base;
          const tubePass = base === progTube || base === progTubeFar;
          if (only !== undefined && (tubePass ? progTube : base) !== only) continue;
          if (tubePass && !tubeGL) continue;
          if (base === progOrgan && !organGL.length && !recGL.some(e => e.blades)) continue;
          if (base === progFrond && !frondGL.length && !recGL.some(e => e.gpu)) continue;
          gl.useProgram(prog);
          gl.uniformMatrix4fv(gl.getUniformLocation(prog, 'uVP'), false, shadow ? shadowMap.vp : vp);
          if (!shadow) daylightUniforms(prog, shadowsOn);
          gl.uniform1f(gl.getUniformLocation(prog, 'uTime'), now * 0.001);
          gl.uniform1f(gl.getUniformLocation(prog, 'uWind'), state.wind);
          gl.uniform3fv(gl.getUniformLocation(prog, 'uLightDir'), curLightDir);
          gl.uniform1i(gl.getUniformLocation(prog, 'uDebug'), state.debugMode);
          gl.uniform1f(gl.getUniformLocation(prog, 'uSeason'), state.season);
          const cropW = curCropLoad ? cropWeightAt(curCropLoad, state.season) : 0;
          gl.uniform1f(gl.getUniformLocation(prog, 'uCrop'), cropW);
          gl.uniform4fv(gl.getUniformLocation(prog, 'uSeasonKeys'), curSeasonKeys);
          const uKeysLoc = gl.getUniformLocation(prog, 'uKeys'), uVTimeLoc = gl.getUniformLocation(prog, 'uVTime');
          gl.uniform3fv(gl.getUniformLocation(prog, 'uEye'), eye);
          const uMatLoc = gl.getUniformLocation(prog, 'uMat'), uSSSLoc = gl.getUniformLocation(prog, 'uSSS');
          const uSheenLoc = gl.getUniformLocation(prog, 'uSheen'), uCoatLoc = gl.getUniformLocation(prog, 'uCoat');
          const uAbaxialLoc = gl.getUniformLocation(prog, 'uAbaxial'), uVaryLoc = gl.getUniformLocation(prog, 'uVary');
          const setMat = (name: string | undefined) => {
            // (a mesh without a material's name: drawn as without materials)
            const q = curMaterials && curMaterials[name as keyof typeof curMaterials];
            const dt = q && q.extensions && q.extensions.KHR_materials_diffuse_transmission;
            gl.uniform4f(uMatLoc, q ? q.pbrMetallicRoughness.roughnessFactor : 0.7, dt ? dt.diffuseTransmissionFactor || 0 : 0, !q || q.doubleSided ? 1 : 0, 0);
            gl.uniform3fv(uSSSLoc, dt && dt.diffuseTransmissionColorFactor ? dt.diffuseTransmissionColorFactor : [1, 1, 1]);
            const sh = q && q.extensions && q.extensions.KHR_materials_sheen, cc = q && q.extensions && q.extensions.KHR_materials_clearcoat;
            const sheen: readonly [number, number, number] = sh ? sh.sheenColorFactor : [0, 0, 0];
            gl.uniform4f(uSheenLoc, ...sheen, sh ? sh.sheenRoughnessFactor : 0);
            gl.uniform2f(uCoatLoc, cc ? cc.clearcoatFactor : 0, cc ? cc.clearcoatRoughnessFactor : 0);
            gl.uniform4f(uAbaxialLoc, abaxial[0], abaxial[1], abaxial[2], name === 'leaves' && (!q || q.doubleSided) ? 1 : 0);
            gl.uniform1f(uVaryLoc, name === 'leaves' ? 1 : 0);
          };
          if (tubePass && tubeGL) {
            const ts = tubeGL.set, u = (k: string) => gl.getUniformLocation(prog, k);
            setMat('wood');
            const bk = tubeGL.bake;
            [tubeGL.ptsTex, tubeGL.tubesTex, tubeGL.selTex, tubeGL.borneTex, null, bk.a, bk.b, tubeGL.lenTex].forEach((t, i) => {
              gl.activeTexture(gl.TEXTURE0 + i);
              gl.bindTexture(gl.TEXTURE_2D, t);
            });
            const bark = curMaterials && curMaterials.wood && curMaterials.wood.extras && curMaterials.wood.extras.bark;
            gl.uniform1i(u('uLen'), 7);
            gl.uniform1f(u('uThin'), TubeThinPx / LodPxPerRad(canvas));
            gl.uniform3f(u('uBark'), bark && !scene.perfNoBark ? BarkPatterns.indexOf(bark.pattern) : 0, bark ? bark.scaleM : 1, bark ? bark.relief01 : 0);
            gl.uniform3fv(u('uBark2'), bark ? bark.secondaryColor : [0, 0, 0]);
            const oldBark = bark ? bark.old : undefined;
            gl.uniform4f(u('uBarkOld'), oldBark ? oldBark.color[0] : 0, oldBark ? oldBark.color[1] : 0, oldBark ? oldBark.color[2] : 0, oldBark && !scene.perfNoBark ? oldBark.fromRadiusM : 0);
            gl.uniform1f(u('uBarkOldKind'), oldBark ? BarkPatterns.indexOf(oldBark.pattern) : 0);
            gl.uniform1i(u('uBakeA'), 5);
            gl.uniform1i(u('uBakeB'), 6);
            gl.uniform1i(u('uPts'), 0);
            gl.uniform1i(u('uTubes'), 1);
            gl.uniform1i(u('uSel'), 2);
            gl.uniform1i(u('uBorne'), 3);
            gl.uniform3fv(u('uTint'), ts.tintColors.flat());
            gl.uniform2fv(u('uDieDown'), ts.dieDown || [2, 3]);
            gl.uniform1f(u('uSeason'), state.season);
            gl.uniform2fv(u('uPhRange'), ts.phaseRange);
            gl.uniform1f(u('uSwayMax'), ts.swayMax);
            gl.uniform1f(u('uJunction'), ts.junctionSwell || 0);
            gl.uniform1f(u('uRootJunction'), ts.rootJunctionSwell || 0);
            // (an older build's set may have none)
            const cs: Partial<TubeSet['crossSection']> = ts.crossSection || {};
            gl.uniform4f(u('uRib'), cs.ribCount || 0, cs.ribDepth || 0, cs.buttressCount || 0, cs.buttressReach || 0);
            gl.uniform3f(u('uPad'), cs.padWidth || 1, cs.padThickness || 1, cs.padRadius || 0);
            for (const d of tubeGL.draws) {
              if (!d.ranges.length || (d.sides <= TubeFarSides) !== (base === progTubeFar)) continue;
              gl.uniform1i(u('uSides'), d.sides);
              gl.uniform1i(u('uTip'), d.tip);
              gl.uniform1i(u('uClass'), d.cls + 1);
              gl.uniform1i(u('uCone'), d.cone ? 1 : 0);
              gl.uniform1i(u('uRings'), d.rings);
              gl.bindVertexArray(d.vao);
              gl.bindBuffer(gl.ARRAY_BUFFER, d.lists[d.use].buf);
              // (a stretch of the list: WebGL has no first instance, so the attribute starts there)
              for (let q = 0; q < d.ranges.length; q += 2) {
                gl.vertexAttribIPointer(0, 2, gl.UNSIGNED_INT, 8, d.ranges[q] * 8);
                gl.drawElementsInstanced(gl.TRIANGLES, d.count, gl.UNSIGNED_SHORT, 0, d.ranges[q + 1]);
                drawnTris += d.count / 3 * d.ranges[q + 1];
              }
            }
            gl.activeTexture(gl.TEXTURE0);
          } else if (base === progOrgan) {
            const u = (k: string) => gl.getUniformLocation(prog, k);
            setMat('leaves');
            gl.uniform1f(uKeysLoc, 3);
            gl.activeTexture(gl.TEXTURE0);
            gl.uniform1i(u('uOrg'), 0);
            for (const e of recGL) if (e.blades) PlaceAxisBlades(e.blades, RecX(e.os));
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
            gl.bindTexture(gl.TEXTURE_2D, null);
          } else if (base === progFrond) {
            const u = (k: string) => gl.getUniformLocation(prog, k);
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
              gl.uniform1f(gl.getUniformLocation(prog, 'uOrigin'), m.origin);
              gl.bindVertexArray(m.vao);
              gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_INT, 0);
              drawnTris += m.count / 3;
            }
            // linear organ sets: at the organs' growth time
            const uRateXLoc = gl.getUniformLocation(prog, 'uRateX');
            for (const m of linearGL) {
              setMat(m.mat);
              gl.uniform1f(uKeysLoc, m.keys);
              gl.uniform1f(uVTimeLoc, m.vtime);
              gl.uniform1f(gl.getUniformLocation(prog, 'uOrigin'), m.origin);
              gl.uniform1f(uRateXLoc, Clamp(OrganNow() / Math.max(0.05, m.years), 0.08, 1) - 1);
              gl.bindVertexArray(m.vao);
              gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_INT, 0);
              drawnTris += m.count / 3;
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
              gl.uniform1f(gl.getUniformLocation(prog, 'uOrigin'), m.origin);
              gl.bindVertexArray(m.vao);
              gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_INT, 0);
              drawnTris += m.count / 3;
            }
          } else {
            const pxPerRad = LodPxPerRad(canvas);
            const uKindLoc = gl.getUniformLocation(prog, 'uKind');
            const U: Record<string, WebGLUniformLocation | null> = {};
            for (const k of ['uPosMin', 'uPosRange', 'uColRange', 'uPhRange', 'uSwayMax', 'uNormalUp', 'uBendMax', 'uLoadMax', 'uTMin', 'uTRange', 'uTStream', 'uLifeMode', 'uLifeMax', 'uLeafScale', 'uGrowIn', 'uSwellUntil', 'uTplMin', 'uTplRange', 'uTplFlutter', 'uTplColMax', 'uTplTMin', 'uTplTRange']) U[k] = gl.getUniformLocation(prog, k);
            const g = GrowNow();
            const leafK = LeafMul(g) / LeafMul(curTop), growIn = Math.max(0.5, 0.1 * curYears);
            gl.uniform1f(gl.getUniformLocation(prog, 'uGrow'), g);
            const VF = ViewFrustum(view), uCullBound = gl.getUniformLocation(prog, 'uCullBound');
            if (VF) {
              gl.uniform3fv(gl.getUniformLocation(prog, 'uCullO'), VF.o);
              gl.uniform3fv(gl.getUniformLocation(prog, 'uCullF'), VF.f);
              gl.uniform3fv(gl.getUniformLocation(prog, 'uCullR'), VF.rt);
              gl.uniform3fv(gl.getUniformLocation(prog, 'uCullU'), VF.up);
              gl.uniform4f(gl.getUniformLocation(prog, 'uCullC'), VF.cV, VF.sV, VF.cH, VF.sH);
            }
            scene.jobUntil = performance.now() + SortMs;
            // (the shadow's pass: the levels the view picked)
            if (scene.progInstPick && !shadow) {
              for (const im of instMeshes) if (im && im.lod) PickLods(im, view, pxPerRad, 0.12);
              gl.useProgram(prog);
            }
            for (const im of instMeshes) {
              if (!im) continue;
              if (im.lod && !shadow) BucketLods(im, view, pxPerRad, 0.12);
              setMat(im.mat);
              const u = im.u;
              if (!u) continue;
              gl.uniform3fv(U.uPosMin, u.posMin);
              gl.uniform3fv(U.uPosRange, u.posRange);
              gl.uniform2fv(U.uColRange, u.colRange);
              gl.uniform2fv(U.uPhRange, u.phRange);
              gl.uniform1f(U.uSwayMax, u.swayMax);
              gl.uniform1f(U.uNormalUp, u.normalUp);
              gl.uniform1f(U.uBendMax, u.bendMax);
              gl.uniform1f(U.uLoadMax, u.loadMax);
              gl.uniform4fv(U.uTMin, u.tMin);
              gl.uniform4fv(U.uTRange, u.tRange);
              gl.uniform1f(U.uTStream, u.tStream);
              gl.uniform1f(U.uLifeMode, u.lifeMode);
              gl.uniform1f(U.uLifeMax, u.lifeMax);
              gl.uniform1f(U.uLeafScale, u.foliage && curPlayback ? leafK : 1);
              gl.uniform1f(U.uGrowIn, u.cluster && curPlayback ? growIn : 0);
              gl.uniform1f(U.uSwellUntil, u.swells && curPlayback ? curYears : 0);
              for (const m of im.lod ? im.lods : [im]) {
                if (!m || !m.instances) continue;
                gl.uniform1f(U.uLeafScale, (u.foliage && curPlayback ? leafK : 1) * (m.prune || 1));
                // (its reach at the scale it is drawn at; the sets without levels are few: not tested)
                gl.uniform2f(uCullBound, VF && im.lod && !shadow ? im.reach * Math.max(1, (u.foliage && curPlayback ? leafK : 1) * (m.prune || 1)) : -1, im.lod ? im.give : 0);
                let nI = m.instances;
                const first = 0;
                if (m.anch) MoveAnchored(m, curPlayback ? g : curTop);
                if (m.appear) {
                  let lo = 0, hi = nI;
                  while (lo < hi) {
                    const mid = (lo + hi) >> 1;
                    if (m.appear[mid] <= g) lo = mid + 1;
                    else hi = mid;
                  }
                  nI = lo;
                  if (!nI) continue;
                }
                const ranges: [number, number][] = m.parts ? DrawRanges(m, g) : [[first, nI]];
                if (!ranges.length) continue;
                gl.uniform1f(uKindLoc, m.kind || 0);
                gl.uniform1f(uKeysLoc, m.keys);
                gl.uniform1f(uVTimeLoc, m.vtime);
                const tpl = m.tpl;
                if (tpl) {
                  gl.uniform3fv(U.uTplMin, tpl.posMin);
                  gl.uniform3fv(U.uTplRange, tpl.posRange);
                  gl.uniform2fv(U.uTplFlutter, tpl.flutter);
                  gl.uniform1f(U.uTplColMax, tpl.colorMax);
                  gl.uniform4fv(U.uTplTMin, tpl.tMin);
                  gl.uniform4fv(U.uTplTRange, tpl.tRange);
                }
                gl.bindVertexArray(m.vao);
                for (const [r0, r1] of ranges) {
                  if (m.parts && m.first !== r0) {
                    BindInstanceStreams(m.ib, r0);
                    m.first = r0;
                  }
                  gl.drawElementsInstanced(gl.TRIANGLES, m.count, m.indexType || gl.UNSIGNED_INT, 0, r1 - r0);
                  drawnTris += (m.count / 3) * (r1 - r0);
                }
              }
            }
          }
        }
      };
      // the sun's view of the plant into the shadow map, then the map bound for the frame's passes
      const shadowPass = (w: number, h: number) => {
        gl.activeTexture(gl.TEXTURE0 + ShadowUnit);
        gl.bindTexture(gl.TEXTURE_2D, null);
        if (shadowsOn) {
          gl.bindFramebuffer(gl.FRAMEBUFFER, shadowMap.fbo);
          gl.viewport(0, 0, shadowMap.size, shadowMap.size);
          gl.clear(gl.DEPTH_BUFFER_BIT);
          gl.enable(gl.POLYGON_OFFSET_FILL);
          gl.polygonOffset(1.5, 2);
          drawPasses(undefined, true);
          gl.disable(gl.POLYGON_OFFSET_FILL);
          gl.bindFramebuffer(gl.FRAMEBUFFER, null);
          gl.viewport(0, 0, w, h);
          gl.activeTexture(gl.TEXTURE0 + ShadowUnit);   // (the passes leave another unit active)
          gl.bindTexture(gl.TEXTURE_2D, shadowMap.tex);
        }
        gl.activeTexture(gl.TEXTURE0);
      };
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
        if (job.only === undefined) shadowPass(jw, jh);
        drawPasses(job.only);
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
      shadowPass(canvas.width, canvas.height);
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
