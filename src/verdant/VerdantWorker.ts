/// <reference lib="webworker" />
// The site's worker for Verdant's generator: Verdant's module (package/Verdant.mjs:
// its functions as Verdant.h's) loaded from where this site serves it (WasmUrl),
// answering the game's few messages (ToWorker below). A plant goes back as
// Verdant's block of bytes (its module's arrays are views of the one block:
// read again by the package's readPlantResult on the page, see
// VerdantGenerator), with each of its recorded organ sets' meshes at the
// plant's age as a block of its own (readMeshStream), which only the module
// can work out. Bundled into one
// worker script by the build's ?worker import. Verdant's package is copied
// by scripts/update-verdant.ts.
import { WasmSource } from './WasmUrl';
import { load, type ParamsPatch, type TemplateId } from './package/Verdant';

/** Page → worker. */
export type ToWorker =
  /** Grows a plant as it stands at its age (no growth playback), leaving out the templates the page holds. */
  | { type: 'generate', id: number, params: ParamsPatch, knownTemplates: TemplateId[] }
  /** Twig-cluster pools an earlier worker built (see FromWorker's clusterPool), kept for this one's plants: handed over, and each handed back as a clusterPool. */
  | { type: 'adoptPools', pools: { key: string, pool: ArrayBuffer }[] };

/** Worker → page. */
export type FromWorker =
  /** A plant: Verdant's PlantResult as its block, and its recorded organ sets' meshes (MeshStream blocks), each with the set's material. */
  | { type: 'plant', id: number, block: ArrayBuffer, recorded: { material: 'leaves' | 'reproductive', block: ArrayBuffer }[], leafUnder: [number, number, number], leafThroughGiven: boolean }
  | { type: 'error', id: number, message: string }
  /** A twig-cluster pool baked (Verdant's ClusterPoolHandler). */
  | { type: 'clusterPool', key: string, pool: ArrayBuffer };

const scope = self as unknown as DedicatedWorkerGlobalScope;
const post = (message: FromWorker, transfer: Transferable[] = []) => scope.postMessage(message, transfer);
const loading = load(WasmSource());

scope.onmessage = (event: MessageEvent<ToWorker>) => {
  const message = event.data;
  // (One after another, in the order sent: each waits for the module.)
  void loading.then((module) => {
    if (message.type === 'adoptPools') {
      // (Each copied into the module, and handed back: the page keeps them for the next worker.)
      for (const { key, pool } of message.pools) {
        module.adoptPool(key, pool);
        post({ type: 'clusterPool', key, pool }, [pool]);
      }
      return;
    }
    const { plant } = module.generate(message.params, false, message.knownTemplates,
      { clusterPool: (key, pool) => post({ type: 'clusterPool', key, pool }, [pool]) });
    // (Every array of a result is a view of its block.)
    const block = plant.tubes.tubes.buffer as ArrayBuffer;
    const recorded: { material: 'leaves' | 'reproductive', block: ArrayBuffer }[] = [];
    for (const set of plant.organSets) {
      if (set.kind !== 'recorded')
        continue;
      const form = module.formLoad(set.form);
      if (!form)
        throw new Error('a recorded organ set its module does not read');
      // At the plant's age: its age fraction, as Verdant's page takes it.
      const mesh = module.formEvaluate(form, Math.min(1, Math.max(0.08, plant.age / Math.max(0.05, set.years))));
      module.formFree(form);
      if (mesh?.vertexCount)
        recorded.push({ material: set.material, block: mesh.position.buffer as ArrayBuffer });
    }
    // The leaves' underside: its albedo over the upper side's, from the parameters (as Verdant's page takes it).
    const leaf = module.defaults().orders[0].leaf, asked = message.params.orders?.[0]?.leaf;
    const under = asked?.abaxialAlbedo ?? leaf.abaxialAlbedo, upper = asked?.summerAlbedo ?? leaf.summerAlbedo;
    const leafUnder = under.map((v, c) => v / Math.max(1e-4, upper[c])) as [number, number, number];
    // Whether the light through a leaf is given outright (material.leafTransmittance), not its albedo at the season times a ratio (see Season's LeafThroughAt).
    const given = message.params.material?.leafTransmittance !== undefined ? message.params.material.leafTransmittance : module.defaults().material.leafTransmittance;
    post({ type: 'plant', id: message.id, block, recorded, leafUnder, leafThroughGiven: given !== null && given !== undefined }, [block, ...recorded.map((r) => r.block)]);
  }).catch((e: unknown) => {
    if (message.type === 'generate')
      post({ type: 'error', id: message.id, message: e instanceof Error ? e.message : String(e) });
  });
};
