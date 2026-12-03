/// <reference lib="webworker" />
import type { Core } from "./src/verdant-core-types";
import type { ParamsPatch } from "./api/verdant";

/**
 * This site's bladeLod, in Verdant's worker (see VerdantWorker): every
 * blade's level of detail (0 full, 2 about 14 triangles a blade, 3 six;
 * Verdant itself only uses levels for its leaf templates). The core is
 * patched to read it from its flat parameters (scripts/update-verdant.ts),
 * but a request's parameters are Verdant's structs, which have no such
 * field (an unknown field is answered `error`). So a request may carry
 * `bladeLod` beside them: it's taken off as the worker merges the request
 * onto the defaults, and put into the flat parameters the core builds from
 * (the worker does both in one go, for one request at a time).
 */
const core = (self as unknown as { VerdantCore: Core }).VerdantCore;
const mergeParams = core.mergeParams, generatePlant = core.generatePlant;
let bladeLod = 0;
core.mergeParams = (base, over) => {
  const { bladeLod: lod, ...rest } = over as ParamsPatch & { bladeLod?: number };
  bladeLod = lod ?? 0;
  return mergeParams(base, rest);
};
// (organsAsMesh: since API 12 Verdant sends flat blades as parametric organs,
// their inputs over the growth time; the game draws them as a mesh, as built)
core.generatePlant = (params, hooks) => generatePlant({ ...params, bladeLod, organsAsMesh: true } as typeof params, hooks);
