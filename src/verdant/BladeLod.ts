/// <reference lib="webworker" />
import type { ParamsPatch } from "./api/Verdant";

/**
 * This site's bladeLod, in Verdant's worker (see VerdantWorker): every
 * blade's level of detail (0 full, 2 about 14 triangles a blade, 3 six;
 * Verdant itself only uses levels for its leaf templates). The module is
 * built with it as an option of its flat parameters (scripts/update-verdant.ts),
 * but a request's parameters are Verdant's structs, which have no such
 * field (an unknown field is answered `error`). So a request may carry
 * `bladeLod` beside them: it's taken off as the worker merges the request
 * onto the defaults, and put into the flat parameters it makes of them (the
 * worker does both in one go, for one request at a time).
 */
interface Params {
  mergeParams: (base: unknown, over: ParamsPatch) => unknown;
  paramsToFlat: (params: unknown) => Record<string, unknown>;
}
const params = (self as unknown as { VerdantParams: Params }).VerdantParams;
const mergeParams = params.mergeParams, paramsToFlat = params.paramsToFlat;
let bladeLod: number | null = null;
params.mergeParams = (base, over) => {
  const { bladeLod: lod, ...rest } = over as ParamsPatch & { bladeLod?: number };
  bladeLod = lod ?? null;
  return mergeParams(base, rest);
};
// (organsAsMesh: since API 12 Verdant sends flat blades as parametric organs,
// their inputs over the growth time; the game draws them as a mesh, as built)
params.paramsToFlat = (p) => ({ ...paramsToFlat(p), bladeLod, organsAsMesh: true });
