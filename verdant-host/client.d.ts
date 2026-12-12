// The package's ./client: the page's side of the worker, as an ES module.
import type { Described, GenerateOptions, ParamsPatch, PlantOutput, SiteVigor, Template, TemplateId } from './Verdant';

/** A plant to build: only what differs from the defaults is needed. */
export interface GenerateRequest { params: ParamsPatch, options?: GenerateOptions, onProgress?: (pass: string, fraction: number) => void }

/** Rejection of a request that a newer one replaced (or that cancelAll dropped). */
export class VerdantCancelled extends Error { name: 'VerdantCancelled'; }

/**
 * At most one build in the worker and one (the newest) waiting. A replaced build is abandoned
 * after abandonAfterMs by restarting the worker. Templates arrive once, with the first plant
 * that uses them, and are kept until forget(ids).
 */
export class VerdantClient {
  /** `makeWorker` returns a worker running VerdantWorker.js. */
  constructor(makeWorker: () => Worker, opts?: { abandonAfterMs?: number });
  readonly busy: boolean;
  readonly templates: Map<TemplateId, Template>;
  /** The plant's vigor on its site and in its rooting medium, without growing it. */
  site(params: ParamsPatch): Promise<SiteVigor>;
  /** The engine and its defaults. */
  describe(): Promise<Described>;
  /** Builds a plant; rejects with VerdantCancelled if a newer request replaces it. */
  generate(req: GenerateRequest): Promise<PlantOutput>;
  /** A template a plant's instance sets refer to (kept until forget). */
  template(id: TemplateId): Template | undefined;
  /** Drops templates the page no longer needs; a later plant that uses one gets it again. */
  forget(ids: TemplateId[]): void;
  /** Drops the waiting request and abandons the running build. */
  cancelAll(): void;
  terminate(): void;
}
