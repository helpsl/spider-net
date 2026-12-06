/// <reference lib="webworker" />
import type { FromWorker, MeshStream, PlantOutput } from "./package/Verdant";

/**
 * A recorded organ set (package/Verdant.d.ts RecordedOrganSet: leaves on
 * axes, a crown's fronds, flower and fruit stalks) as it stands at the
 * plant's age: its mesh, which only Verdant's module can work out (its
 * VerdantWasm's form(bytes).evaluate(x), as Verdant's own page does).
 */
export interface RecordedMesh {
  material: 'leaves' | 'reproductive';
  mesh: MeshStream;
}

/** A plant as the worker sends it, with its recorded organ sets' meshes (RecordedMeshes). */
export type PlantWithRecorded = PlantOutput & { recordedMeshes?: RecordedMesh[] };

/** What Verdant's worker script leaves on the worker's global scope: its module's loader. */
interface VerdantScope {
  VerdantWasm: { load(source: BufferSource | Promise<Response>): Promise<VerdantCore> };
  VERDANT_WASM_URL?: string;
  VERDANT_WASM_BASE64?: string;
}
interface VerdantCore {
  form(bytes: Uint8Array): { evaluate(x: number): MeshStream | null, free(): void } | null;
}

/**
 * Gives each plant Verdant's worker sends its recorded organ sets' meshes
 * (PlantWithRecorded.recordedMeshes), at the plant's age. A second instance
 * of Verdant's module, in this worker beside the worker's own (which it
 * doesn't share), loaded the first time a plant has such a set. Each
 * result waits for its meshes; other messages go straight on.
 */
export function RecordedMeshes(scope: DedicatedWorkerGlobalScope) {
  const verdant = scope as unknown as VerdantScope;
  let core: Promise<VerdantCore> | null = null;
  const post = scope.postMessage.bind(scope) as (message: FromWorker, transfer: Transferable[]) => void;
  scope.postMessage = ((message: FromWorker, transfer: Transferable[] = []) => {
    if (message.type !== 'result' || !message.plant.organSets.some((set) => set.kind === 'recorded')) {
      post(message, transfer);
      return;
    }
    core ??= verdant.VerdantWasm.load(verdant.VERDANT_WASM_BASE64
      ? Uint8Array.from(atob(verdant.VERDANT_WASM_BASE64), (c) => c.charCodeAt(0))
      : fetch(verdant.VERDANT_WASM_URL!));
    core.then((module) => {
      const plant = message.plant as PlantWithRecorded, meshes: RecordedMesh[] = [], buffers: Transferable[] = [];
      for (const set of plant.organSets) {
        if (set.kind !== 'recorded')
          continue;
        const form = module.form(set.form);
        if (!form)
          throw new Error('a recorded organ set its module does not read');
        // At the plant's age: its age fraction, as Verdant's page takes it.
        const evaluated = form.evaluate(Math.min(1, Math.max(0.08, plant.tubes.age / Math.max(0.05, set.years))));
        form.free();
        if (!evaluated || !evaluated.vertexCount)
          continue;
        // (Copied out of the module's memory, to be transferred.)
        const mesh = Object.fromEntries(Object.entries(evaluated).map(([key, value]) =>
          [key, ArrayBuffer.isView(value) ? (value as Float32Array).slice() : value])) as unknown as MeshStream;
        for (const value of Object.values(mesh))
          if (ArrayBuffer.isView(value))
            buffers.push(value.buffer);
        meshes.push({ material: set.material, mesh });
      }
      plant.recordedMeshes = meshes;
      post(message, [...transfer, ...buffers]);
    }).catch((e: unknown) => post({ type: 'error', id: message.id, message: e instanceof Error ? e.message : String(e) }, []));
  }) as typeof scope.postMessage;
}
