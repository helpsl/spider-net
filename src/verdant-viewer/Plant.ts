import { CancelledError, VerdantClient, load, type MeshStream, type PlantOutput, type PlantParams, type PlantResult, type LeafCards, type Template, type TemplateId, type TemplatePart } from '@helpsl/verdant';
import { supportMesh } from './host/mesh';
import ModuleUrl from './package/verdant-core.wasm?url';
import VerdantWorkerUrl from './VerdantWorker.ts?moduleworker';
import { UploadMesh } from './Gl';
import { DeletePick, InstanceBatchEnd, InstanceBatchStart, UploadCardMasks, UploadInstanced, type InstMesh, type InstSet } from './Instances';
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

/** A build that a newer request is waiting behind is abandoned after this long (the worker restarted). */
const ABANDON_AFTER_MS = 300;
/** Cluster pools kept for a restarted worker (the newest). */
const POOLS_KEPT = 3;
/**
 * A worker that built a plant this large (its output's bytes) is let go as the plant
 * arrives, unless another build waits: a module's memory grows to its build's peak and
 * never shrinks, so it would hold that (beech: 3 GB) beside the page's copy of the plant
 * and its upload (a tab of 6.3 GB, not 3.4). The next build starts a new one.
 */
const RELEASE_BYTES = 128 << 20;

// Plants are built by the worker, one at a time: the newest request waits (replacing any
// other waiting), and a build it waits behind for ABANDON_AFTER_MS is abandoned. Without a
// worker (an old browser, a worker that can't load) the page builds on its own thread.
let client: VerdantClient | null = null, pageOnly = false, lastRequested = '';
let building: { started: number, cancel: () => void } | null = null;
let waiting: { params: PlantParams, playback: boolean } | null = null;
let abandonTimer: ReturnType<typeof setTimeout> | null = null;
/** How long the shown plant took to build, as the page waited for it. */
let buildMs = 0;
/** Every template the shown plant uses (the worker sends each once: knownTemplates). */
const templates = new Map<TemplateId, Template>();
/** The pools of twig clusters the worker baked, for a new worker to adopt. */
const pools = new Map<string, ArrayBuffer>();

function workerFailed(why: string) {
  if (pageOnly) return;
  pageOnly = true;
  console.warn('the generator worker did not load (' + why + '); building on the page');
  dropClient();
  lastRequested = '';
  Regenerate();
}
function dropClient() {
  if (abandonTimer) clearTimeout(abandonTimer);
  abandonTimer = null;
  if (building) building.cancel();
  building = null;
  if (client) client.terminate();
  client = null;
}
function verdantClient(): VerdantClient | null {
  if (pageOnly) return null;
  if (!client) {
    try {
      const wasm = new URL(ModuleUrl, self.location.href).href;
      const worker = new Worker(VerdantWorkerUrl + '?wasm=' + encodeURIComponent(wasm), { type: 'module' });
      const made = client = new VerdantClient(worker);
      made.ready.catch((err: Error) => { if (client === made) workerFailed(err.message); });
      for (const [key, pool] of pools) void made.adoptPool(key, pool.slice(0)).catch(() => { /* (its build will bake it again) */ });
    } catch (err) {
      workerFailed((err as Error).message);
      return null;
    }
  }
  return client;
}
/** The worker is building a plant (false where the page builds on its own thread). */
export const ClientBusy = () => !!(building || waiting);
// Everything a build depends on. Not the season, which is drawn live, so moving Time within
// a year never rebuilds; and when playing growth back, not the age either.
const buildKey = () => JSON.stringify({ ...state, season: 0, ...(PlaybackOn() ? { ontogenyAge: 1, clusterSizeRatio: 0 } : {}) });
/** A control moved: builds unless its value was already asked for. */
export function RegenerateLive() { if (buildKey() !== lastRequested) Regenerate(); }
/** A control let go: build only if its last value wasn't already asked for. */
export function RegenerateIfPending() { if (buildKey() !== lastRequested) Regenerate(); }
/** Builds the plant of the shown parameters and shows it (ApplyPlant) when it is built. */
/** The parameters the core is sent: the preset's, with the page's host options. */
const BuildParams = (): PlantParams => ({ ...PresetParams(), ...(state.leafCards ? { leafCards: true } : {}) });
export function Regenerate() {
  lastRequested = buildKey();
  RefreshApplies();
  const params = BuildParams();
  // growth playback: the plant at full age, played back to the Time (no rebuild as it moves)
  // (and no twig clusters: each twig plays back on its own, leaf by leaf; drawn, clusters
  // saved nothing here: the oak 5.4M triangles without, 5.6M with)
  const playback = PlaybackOn();
  if (playback) {
    params.age01 = 1;
    params.habit = { ...(params.habit || {}), clusterMaxSizeRatio: 0 };
  }
  if (!verdantClient()) {
    try {
      if (!scene.pageCore) throw new Error('the core\'s module did not load');
      const started = performance.now(), result = scene.pageCore.generate(params, true, [...templates.keys()]);
      buildMs = performance.now() - started;
      ApplyPlant(kept(result), playback);
    } catch (err) {
      ShowError('Generation Error: ' + (err as Error).message);
    }
    return;
  }
  waiting = { params, playback };
  if (!building) startWaiting();
  else scheduleAbandon();
}
function startWaiting() {
  const c = verdantClient();
  if (!c || !waiting) return;
  const { params, playback } = waiting;
  waiting = null;
  SetStat('ms', 'building');
  const call = c.generate(params, true, [...templates.keys()], {
    progress: (pass, f) => { SetStat('ms', pass + ' ' + Math.round(f * 100) + '%'); },
    clusterPool: (key, pool) => {
      pools.delete(key);
      pools.set(key, pool);
      while (pools.size > POOLS_KEPT) pools.delete(pools.keys().next().value as string);
    },
  });
  let done = false;
  const ended = () => {
    if (done) return false;
    done = true;
    building = null;
    if (abandonTimer) clearTimeout(abandonTimer);
    abandonTimer = null;
    return true;
  };
  const started = performance.now();
  building = { started, cancel: ended };
  call.then((result) => {
    if (!ended()) return;
    buildMs = performance.now() - started;
    if (!waiting && outputBytes(result.plant) > RELEASE_BYTES) dropClient();
    ApplyPlant(kept(result), playback);
    startWaiting();
  }, (err: Error) => {
    if (!ended()) return;
    if (!(err instanceof CancelledError) && !pageOnly) ShowError('Generation Error: ' + err.message);
    startWaiting();
  });
}
// a build a newer request waits behind, running too long: abandoned (the worker restarted,
// its pools adopted again)
function scheduleAbandon() {
  if (abandonTimer || !building) return;
  abandonTimer = setTimeout(() => {
    abandonTimer = null;
    if (!building || !waiting) return;
    dropClient();
    startWaiting();
  }, Math.max(0, building.started + ABANDON_AFTER_MS - performance.now()));
}
/** A plant's output's bytes: its arrays are views of one block. */
function outputBytes(plant: PlantOutput): number {
  const views = [plant.tubes?.points, ...plant.instanceSets.map(s => s.instances)];
  for (const v of views) if (v && ArrayBuffer.isView(v)) return v.buffer.byteLength;
  return 0;
}
/** A result's templates kept (with those it reuses), its plant given. */
function kept(result: PlantResult): PlantOutput {
  for (const t of result.templates) templates.set(t.id, t);
  return result.plant;
}
/** A template the shown plant's instance sets place. */
export const TemplateOf = (id: TemplateId) => templates.get(id);
// templates the shown plant doesn't use are dropped (each build of a changed leaf
// makes new ones; a later plant that uses one again gets it again)
function forgetUnused(plant: PlantOutput) {
  const used = new Set(plant.instanceSets.map(s => s.template));
  for (const id of [...templates.keys()]) if (!used.has(id)) templates.delete(id);
}
/** A built plant put on the GPU in place of the one shown (`playback`: built at full age, to play back). */
export function ApplyPlant(plant: PlantOutput, playback = false) {
  const gl = scene.gl;
  try {
    scene.curPlayback = playback && !!(plant.tubes && plant.tubes.tubeCount);
    scene.curTop = plant.age;
    scene.curYears = plant.years;
    for (const im of scene.instMeshes) if (im && im.lod) DeletePick(im);
    if (scene.supportGL) {
      gl.deleteVertexArray(scene.supportGL.vao);
      scene.supportGL.vbos.forEach(b => gl.deleteBuffer(b));
    }
    // (the streams' form at runtime, though mesh.d.ts says PlainMesh)
    scene.supportGL = UploadMesh(supportMesh(plant.supports, plant.medium) as unknown as MeshStream);
    if (scene.supportGL) scene.supportGL.mat = 'support';
    DeleteTubes(scene.tubeGL);
    scene.tubeGL = UploadTubes(plant.tubes, plant.windRig);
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
    InstanceBatchStart();
    // (each carded part's mask in CardMaskTexture, its set's card levels' uv put in its place there)
    const masks = new Set<LeafCards>();
    for (const set of plant.instanceSets) {
      const t = TemplateOf(set.template);
      if (t) for (const part of t.parts) if (part.cards) masks.add(part.cards);
    }
    const places = UploadCardMasks([...masks], plant.materials.leafCards?.alphaCutoff ?? 0.5);
    const carded = (part: TemplatePart) => (part.cards ? { cards: part.cards, cardPlace: places.get(part.cards) } : { cards: null });
    scene.instMeshes = plant.instanceSets.flatMap(set0 => {
      const t = TemplateOf(set0.template);
      const set = { ...set0, tkind: t ? t.kind : null, tubes: plant.tubes };
      if (!t) throw new Error('template ' + set.template + ' missing');
      if (t.kind === 'cluster') {
        return t.parts.map(part => tagged(UploadInstanced({ ...set, lods: part.lods, lodKind: t.lodKind, lodRows: t.lodRows, needleWidth: t.lodSize, lodSize: t.lodSize, perScale: true, ...carded(part) }), part.material));
      }
      if (t.kind === 'flower' || t.kind === 'fruit') {
        // (a patterned fruit skin's and petals: parts of their own, PartMaterial fruitSkin and petals)
        return t.parts.map(part => tagged(UploadInstanced({ ...set, lods: part.lods, lodKind: t.lodKind, lodSize: t.lodSize, timelineKind: t.timeline }), part.material));
      }
      const leaf: InstSet = { ...set, lods: t.parts[0].lods, lodKind: t.lodKind, lodRows: t.lodRows, needleWidth: t.needleWidth, lodSize: t.lodSize, perScale: t.lodSize != null, timelineKind: t.timeline ? 'leaf' : null, ...carded(t.parts[0]) };
      return [tagged(UploadInstanced(leaf), t.parts[0].material)];
    });
    InstanceBatchEnd(scene.instMeshes);
    scene.shadowVer++;
    forgetUnused(plant);
    scene.curLightDir = plant.lightDir;
    scene.curBounds = plant.bounds;
    scene.curSeasonKeys = plant.seasonKeys;
    scene.curMaterials = plant.materials;
    scene.curCropLoad = plant.cropLoad || null;
    BuildLines(plant.lightDir, plant.collider);
    SetStat('tris', Math.round(plant.stats.triangles).toLocaleString());
    SetStat('br', String(plant.stats.branches));
    SetStat('lf', String(plant.stats.leaves));
    SetStat('vg', plant.site.vigor.toFixed(2) + (plant.site.limitedBy ? ' (' + plant.site.limitedBy + (plant.site.dead ? ', dead' : '') + ')' : ''));
    SetStat('ms', buildMs.toFixed(1) + 'ms');
  } catch (err) {
    ShowError('Display Error: ' + (err as Error).message);
  }
}

/** The surface sliders change only how the plant is drawn: no rebuild (false). */
export function LiveMaterials() {
  if (scene.pageCore) scene.curMaterials = scene.pageCore.materials(BuildParams());
  return false;
}

/**
 * The module on the page's thread too (scene.pageCore): it evaluates recorded organ sets as
 * their time moves, gives materials as their controls move, and builds when there is no
 * worker. Fetched from where the build put it.
 */
export async function LoadPageCore(): Promise<void> {
  try {
    scene.pageCore = await load(fetch(ModuleUrl));
  } catch (err) {
    console.warn('the core\'s module did not load on the page:', (err as Error).message);
  }
}
