import type { MeshStream, PlantOutput, PlantParams, Template, TemplateId } from './package/Verdant';
import type { FlatParams } from './package/params';
import { VerdantClient } from './package/client';
import { load } from './package/core';
import { supportMesh } from './package/mesh';
import { DEFAULTS, DEFAULT_PARAMS, mergeParams, paramsToFlat } from './package/params';
import ModuleUrl from './package/verdant-core.wasm?url';
import VerdantWorkerUrl from './VerdantWorker.ts?worker';
import { UploadMesh, type MeshGl } from './Gl';
import { DeletePick, UploadInstanced, type InstMesh, type InstSet } from './Instances';
import { BuildLines } from './Lines';
import { DeleteFronds, DeleteOrgans, DeleteRecorded, UploadFronds, UploadLinearOrgans, UploadOrgans, UploadRecorded } from './Organs';
import { PresetParams } from './Preset';
import { scene, state } from './Scene';
import { PlaybackOn } from './Time';
import { DeleteTubes, UploadTubes } from './Tubes';
import { RefreshApplies, SetStat, ShowError } from './Ui';

/**
 * The plant shown: asked of Verdant's worker (or built on the page where no
 * worker runs) as the controls change, and put on the GPU.
 */

// Plants are built by the worker. Without workers (an old browser) the page builds on its own
// thread.
let verdant: VerdantClient | false | null = null, lastRequested = '';
// A worker that fails before saying anything can't load here (a sandbox, a host without the
// file): build on the page from then on, and hand the client inert workers so it stops
// making new ones
let workerBroken = false;
function makeVerdantWorker(): Worker {
  // (inert: only what the client touches of a worker)
  if (workerBroken) return { postMessage() { /* inert */ }, terminate() { /* inert */ }, onmessage: null, onerror: null } as unknown as Worker;
  const w = new Worker(VerdantWorkerUrl);
  let heard = false;
  w.addEventListener('message', () => { heard = true; });
  w.addEventListener('error', () => {
    if (heard || workerBroken) return;
    workerBroken = true;
    console.warn('the generator worker did not load; building on the page');
    setTimeout(() => {
      verdant = false;
      lastRequested = '';
      Regenerate();
    }, 0);
  });
  return w;
}
function verdantClient() {
  if (verdant === null) {
    try {
      verdant = new VerdantClient(makeVerdantWorker);
    } catch (err) {
      verdant = false;
      console.warn('no generator worker; building on the page:', (err as Error).message);
    }
  }
  return verdant;
}
/** The worker is building a plant (false where the page builds on its own thread). */
export const ClientBusy = () => !!(verdant && verdant.busy);
// Everything a build depends on. Not the season, which is drawn live, so moving Time within
// a year never rebuilds; and when playing growth back, not the age either.
const buildKey = () => JSON.stringify({ ...state, season: 0, ...(PlaybackOn() ? { ontogenyAge: 1, clusterSizeRatio: 0 } : {}) });
/** A control moved: builds unless its value was already asked for. */
export function RegenerateLive() { if (buildKey() !== lastRequested) Regenerate(); }
/** A control let go: build only if its last value wasn't already asked for. */
export function RegenerateIfPending() { if (buildKey() !== lastRequested) Regenerate(); }
/** Builds the plant of the shown parameters and shows it (ApplyPlant) when it is built. */
export function Regenerate() {
  lastRequested = buildKey();
  RefreshApplies();
  const params = PresetParams();
  // growth playback: the plant at full age, played back to the Time (no rebuild as it moves)
  // (and no twig clusters: each twig plays back on its own, leaf by leaf; drawn, clusters
  // saved nothing here: the oak 5.4M triangles without, 5.6M with)
  const pb = PlaybackOn();
  if (pb) {
    params.age01 = 1;
    params.habit = { ...(params.habit || {}), clusterMaxSizeRatio: 0 };
  }
  const client = verdantClient();
  if (!client) {
    try {
      ApplyPlant(localPlant(params), pb);
    } catch (err) {
      ShowError('Generation Error: ' + (err as Error).message);
    }
    return;
  }
  SetStat('ms', 'building');
  client.generate({ params, onProgress: (pass, f) => { SetStat('ms', pass + ' ' + Math.round(f * 100) + '%'); } })
    .then((p) => ApplyPlant(p, pb), (err: Error) => { if (err.name !== 'VerdantCancelled' && !workerBroken) ShowError('Generation Error: ' + err.message); });
}
// the page's own build (no worker): packed as the worker packs it, its templates
// kept here as the client keeps them
const localTemplates = new Map<TemplateId, Template>(), localSent = new Set<TemplateId>();
/** Parameter structs (a request's) as the core's flat parameters, onto the defaults. */
export const FlatOf = (params: PlantParams): FlatParams => ({ ...DEFAULTS, ...paramsToFlat(mergeParams(DEFAULT_PARAMS, params)) });
function localPlant(params: PlantParams) {
  if (!scene.pageCore) throw new Error('the core\'s module did not load');
  const { plant, templates } = scene.pageCore.generate(FlatOf(params), localSent);
  for (const t of templates) localTemplates.set(t.id, t);
  return plant;
}
/** Where the templates live: the client's, or the page's own. */
export const TemplateOf = (id: TemplateId) => (verdant ? verdant.template(id) : localTemplates.get(id));
// templates the shown plant doesn't use are dropped (each build of a changed leaf
// makes new ones)
function forgetUnused(plant: PlantOutput) {
  const used = new Set(plant.instanceSets.map(s => s.template));
  if (verdant) verdant.forget([...verdant.templates.keys()].filter(id => !used.has(id)));
  else {
    for (const id of [...localTemplates.keys()]) {
      if (!used.has(id)) {
        localTemplates.delete(id);
        localSent.delete(id);
      }
    }
  }
}
/** A built plant put on the GPU in place of the one shown (`playback`: built at full age, to play back). */
export function ApplyPlant(plant: PlantOutput, playback = false) {
  const gl = scene.gl;
  try {
    scene.curPlayback = playback && !!(plant.tubes && plant.tubes.tubeCount);
    scene.curTop = plant.age;
    scene.curYears = plant.years;
    for (const im of scene.instMeshes) if (im && im.lod) DeletePick(im);
    for (const m of [scene.supportGL, ...scene.instMeshes.flatMap<MeshGl | null>(im => (im && im.lod ? im.lods : [im]))]) {
      if (!m) continue;
      gl.deleteVertexArray(m.vao);
      m.vbos.forEach(b => gl.deleteBuffer(b));
    }
    // (the streams' form at runtime, though mesh.d.ts says PlainMesh)
    scene.supportGL = UploadMesh(supportMesh(plant.supports) as unknown as MeshStream);
    if (scene.supportGL) scene.supportGL.mat = 'support';
    DeleteTubes(scene.tubeGL);
    scene.tubeGL = UploadTubes(plant.tubes);
    DeleteOrgans(scene.organGL);
    scene.organGL = UploadOrgans(plant.organSets);
    DeleteFronds(scene.frondGL);
    scene.frondGL = UploadFronds(plant.organSets);
    for (const m of scene.linearGL) {
      gl.deleteVertexArray(m.vao);
      m.vbos.forEach(b => gl.deleteBuffer(b));
    }
    scene.linearGL = UploadLinearOrgans(plant.organSets);
    DeleteRecorded(scene.recGL);
    scene.recGL = UploadRecorded(plant.organSets, scene.pageCore);
    const tagged = (im: InstMesh | null, mat: string) => {
      if (im) im.mat = mat;
      return im;
    };
    // each set with its template's levels and settings (the renderer's form)
    // (a twig cluster: its foliage at the level its leaves or needles read at, lodSize
    // times the instance's scale, and its wood at the same level)
    scene.instMeshes = plant.instanceSets.flatMap(set0 => {
      const t = TemplateOf(set0.template);
      const set = { ...set0, tkind: t ? t.kind : null, tubes: plant.tubes };
      if (!t) throw new Error('template ' + set.template + ' missing');
      if (t.kind === 'cluster') {
        return t.parts.map(part => tagged(UploadInstanced({ ...set, lods: part.lods, lodKind: t.lodKind, lodRows: t.lodRows, needleWidth: t.lodSize, lodSize: t.lodSize, perScale: true }), part.material));
      }
      if (t.kind === 'flower' || t.kind === 'fruit') {
        return [tagged(UploadInstanced({ ...set, lods: t.parts[0].lods, lodKind: t.lodKind, lodSize: t.lodSize, timelineKind: t.timeline }), t.parts[0].material)];
      }
      const leaf: InstSet = { ...set, lods: t.parts[0].lods, lodKind: t.lodKind, lodRows: t.lodRows, needleWidth: t.needleWidth, lodSize: t.lodSize, perScale: t.lodSize != null, timelineKind: t.timeline ? 'leaf' : null };
      return [tagged(UploadInstanced(leaf), t.parts[0].material)];
    });
    forgetUnused(plant);
    scene.curLightDir = plant.lightDir;
    scene.curSeasonKeys = plant.seasonKeys;
    scene.curMaterials = plant.materials;
    scene.curCropLoad = plant.cropLoad || null;
    BuildLines(plant.lightDir, plant.collider);
    SetStat('tris', Math.round(plant.stats.triangles).toLocaleString());
    SetStat('br', String(plant.stats.branches));
    SetStat('lf', String(plant.stats.leaves));
    SetStat('vg', plant.site.vigor.toFixed(2) + (plant.site.limitedBy ? ' (' + plant.site.limitedBy + (plant.site.dead ? ', dead' : '') + ')' : ''));
    SetStat('ms', plant.stats.ms.toFixed(1) + 'ms');
  } catch (err) {
    ShowError('Display Error: ' + (err as Error).message);
  }
}

/** The surface sliders change only how the plant is drawn: no rebuild (false). */
export function LiveMaterials() {
  if (scene.pageCore) scene.curMaterials = scene.pageCore.materials(FlatOf(PresetParams()));
  return false;
}

/**
 * A module on the page's thread too (scene.pageCore): it evaluates recorded organ sets as their time
 * moves, gives materials as their controls move, and builds when there is no worker. Fetched from
 * where the build put it; where the build inlined it (a data URL), its bytes handed over as they
 * are, since a page's content security policy may not let it fetch a data URL.
 */
export async function LoadPageCore(): Promise<void> {
  try {
    const inlined = /^data:[^,]*;base64,/.exec(ModuleUrl);
    scene.pageCore = await load(inlined ? Uint8Array.from(atob(ModuleUrl.slice(inlined[0].length)), (c) => c.charCodeAt(0)) : fetch(ModuleUrl));
  } catch (err) {
    console.warn('the core\'s module did not load on the page:', (err as Error).message);
  }
}
