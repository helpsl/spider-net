import type { Described, FromWorker, GenerateOptions, MeshStream, ParamsPatch, PlantOutput, Preset, Template, TemplateId, ToWorker } from "./api/verdant";
import VerdantWorkerUrl from "./VerdantWorker.ts?worker";

/**
 * Parameters for a plant: only what differs from Verdant's defaults (its
 * structs: api/plant-params.d.ts). Plus bladeLod, this site's patch to
 * Verdant's core (see BladeLod): every blade's level of detail (0 full, 2
 * about 14 triangles a blade, 3 six).
 */
export type GenerateParams = ParamsPatch & { bladeLod?: number };

/**
 * A plant from Verdant, with the templates its instance sets place (Verdant
 * sends each template once and refers to it by id; these are this site's
 * copies, shared between plants: don't transfer their buffers).
 */
export interface Plant extends PlantOutput {
  templates: Map<TemplateId, Template>;
}

/**
 * A preset with settings on top: objects merged field by field, and the
 * orders array order by order (as Verdant merges a request onto its
 * defaults); the preset's view (how Verdant's page frames it) left out.
 */
export function WithSettings(preset: Preset, settings: ParamsPatch): ParamsPatch {
  const merge = (a: unknown, b: unknown): unknown => {
    if (b === undefined)
      return a;
    if (Array.isArray(a) || Array.isArray(b)) {
      const out = Array.isArray(a) ? [...a] : [];
      (Array.isArray(b) ? b : []).forEach((value, i) => { if (value != null) out[i] = merge(out[i], value); });
      return out;
    }
    if (a && b && typeof a === 'object' && typeof b === 'object') {
      const out: Record<string, unknown> = { ...a };
      for (const [key, value] of Object.entries(b))
        out[key] = merge(out[key], value);
      return out;
    }
    return b;
  };
  const { view: _, ...patch } = preset;
  return merge(patch, settings) as ParamsPatch;
}

/**
 * Builds plants with Verdant's generator, in Verdant's own worker
 * (VerdantWorker: its messages are api/verdant.d.ts's). One worker for the
 * whole site, started when first needed and stopped when idle: it builds
 * one plant at a time and, given several, would drop all but the newest
 * waiting, so requests are sent one after another, most urgent first
 * (see Generate's priority). Results come as
 * Verdant's PlantOutput, typed arrays transferred from the worker.
 */
class VerdantGenerator {
  private worker: Worker | null = null;
  private nextId = 1;
  private readonly replies = new Map<number, (message: FromWorker) => void>();
  /** Requests waiting to be sent, and whether one is with the worker. */
  private readonly waiting: { priority: number, order: number, send: () => void }[] = [];
  private sending = false;
  private order = 0;
  private described: Promise<Described> | null = null;
  private idleTimer = 0;
  private busy = 0;
  /** Every template the worker has sent (a new worker sends them again). */
  private readonly templates = new Map<TemplateId, Template>();
  /**
   * The last few twig-cluster pools the worker built (habit.clusterMaxSizeRatio:
   * small branches shared by every seed of the same settings), handed to the
   * next worker (this one stops when idle) so it needn't grow them again.
   */
  private readonly clusterPools = new Map<string, unknown>();

  /** Verdant's defaults and example presets (fetched from the worker once). */
  Describe(): Promise<Described> {
    return this.described ??= this.request<Described>((id) => ({ type: 'describe', id }), (message) =>
      message.type === 'described' ? message : null);
  }

  /**
   * A plant from parameters (filled from Verdant's defaults). Lower
   * `priority` goes first: cheap plants the player sees first (grass) needn't
   * wait behind slow ones (trees).
   */
  Generate(params: GenerateParams, options: GenerateOptions = { progress: false }, priority = 0): Promise<Plant> {
    return this.request<Plant>((id) => ({ type: 'generate', id, params, options }), (message) => {
      if (message.type !== 'result')
        return null;
      for (const template of message.templates)
        this.templates.set(template.id, template);
      const templates = new Map<TemplateId, Template>();
      for (const set of message.plant.instanceSets) {
        const template = this.templates.get(set.template);
        if (!template)
          throw new Error(`Verdant: template ${set.template} was never sent`);
        templates.set(set.template, template);
      }
      return { ...message.plant, templates };
    }, priority);
  }

  private request<T>(make: (id: number) => ToWorker, read: (message: FromWorker) => T | null, priority = -1): Promise<T> {
    clearTimeout(this.idleTimer);
    this.busy++;
    return new Promise<T>((resolve, reject) => {
      const send = () => {
        const worker = this.start();
        const id = this.nextId++;
        this.replies.set(id, (message) => {
          if (message.type === 'progress')
            return;
          this.replies.delete(id);
          this.sending = false;
          this.done();
          try {
            const value = read(message);
            if (value !== null)
              resolve(value);
            else
              reject(new Error(message.type === 'error' ? `Verdant: ${message.message}` : `Verdant: ${message.type}`));
          } catch (e) {
            reject(e);
          }
          this.sendNext();
        });
        worker.postMessage(make(id));
      };
      this.waiting.push({ priority, order: this.order++, send });
      this.sendNext();
    });
  }

  /** Sends the most urgent waiting request, if the worker is free. */
  private sendNext() {
    if (this.sending || !this.waiting.length)
      return;
    this.waiting.sort((a, b) => a.priority - b.priority || a.order - b.order);
    this.sending = true;
    this.waiting.shift()!.send();
  }

  private start() {
    if (this.worker)
      return this.worker;
    const worker = this.worker = new Worker(VerdantWorkerUrl);
    if (this.clusterPools.size)
      worker.postMessage({ type: 'clusterPools', pools: [...this.clusterPools].map(([key, pool]) => ({ key, pool })) } satisfies ToWorker);
    worker.onmessage = (event: MessageEvent<FromWorker>) => {
      const message = event.data;
      if (message.type === 'clusterPool') {
        this.clusterPools.delete(message.key);
        this.clusterPools.set(message.key, message.pool);
        while (this.clusterPools.size > 4)
          this.clusterPools.delete(this.clusterPools.keys().next().value!);
        return;
      }
      if ('id' in message)
        this.replies.get(message.id)?.(message);
    };
    worker.onerror = (event) => {
      console.warn('Verdant worker:', event.message);
      // Started afresh for the next request.
      worker.terminate();
      if (this.worker === worker)
        this.worker = null;
      for (const reply of [...this.replies.values()])
        reply({ type: 'error', id: 0, message: event.message || 'the worker failed' });
    };
    return worker;
  }

  /** Stops the worker a little after the last request (its memory is the generator's). */
  private done() {
    if (--this.busy > 0)
      return;
    this.idleTimer = window.setTimeout(() => {
      if (this.busy === 0) {
        this.worker?.terminate();
        this.worker = null;
      }
    }, 3000);
  }
}

/** The site's one generator. */
const Verdant = new VerdantGenerator();
export default Verdant;

/**
 * The plant's own buffers, for transferring it on (to another worker): not
 * its templates', which are shared with other plants (copied instead).
 */
export function PlantBuffers(plant: PlantOutput): ArrayBuffer[] {
  const buffers = new Set<ArrayBuffer>();
  const add = (mesh: MeshStream | null) => {
    if (!mesh)
      return;
    for (const value of Object.values(mesh))
      if (ArrayBuffer.isView(value))
        buffers.add(value.buffer as ArrayBuffer);
  };
  Object.values(plant.meshes).forEach(add);
  for (const set of plant.instanceSets) {
    buffers.add(set.instances.buffer as ArrayBuffer);
    for (const stream of [set.timeline, set.bend, set.loadOffset])
      if (stream)
        buffers.add(stream.buffer as ArrayBuffer);
  }
  return [...buffers];
}
