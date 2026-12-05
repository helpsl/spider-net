/// <reference lib="webworker" />
import type { ParamsPatch } from "./api/Verdant";

/**
 * Whether a plant's parametric organs (api/Verdant.d.ts: OrganSet) come as
 * Verdant's organ sets, for the game's shaders to build (the grass: see
 * GrassRenderer), or built into the leaves mesh at the plant's age (the
 * trees, the grass cards' pictures). In Verdant's worker (see
 * VerdantWorker). It's an option of Verdant's flat parameters, but a
 * request's parameters are its structs, which have no such field (an
 * unknown field is answered `error`). So a request may carry
 * `organsAsMesh` beside them (default true): it's taken off as the worker
 * merges the request onto the defaults, and put into the flat parameters it
 * makes of them (the worker does both in one go, for one request at a time).
 */
interface Params {
  mergeParams: (base: unknown, over: ParamsPatch) => unknown;
  paramsToFlat: (params: unknown) => Record<string, unknown>;
}
const params = (self as unknown as { VerdantParams: Params }).VerdantParams;
const mergeParams = params.mergeParams, paramsToFlat = params.paramsToFlat;
let organsAsMesh = true;
params.mergeParams = (base, over) => {
  const { organsAsMesh: asMesh, ...rest } = over as ParamsPatch & { organsAsMesh?: boolean };
  organsAsMesh = asMesh ?? true;
  return mergeParams(base, rest);
};
params.paramsToFlat = (p) => ({ ...paramsToFlat(p), organsAsMesh });
