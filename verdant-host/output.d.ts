// The package's ./output: readers of a PlantOutput (the reference decoders).
import type { InstanceSet, MeshStream, TemplateMesh, TubeSet } from '@helpsl/verdant';

/** Floats per organ (OrganSet.organs) and per frond (FrondOrganSet.organs). */
export const ORGAN_STRIDE: number;
export const FROND_STRIDE: number;
/** A year that never comes (an instance never shed, a tube never dead). */
export const YEARS_NEVER: number;
/** The crop's weight (0..1) at season s (0..1) from PlantOutput.cropLoad; 0 without one. */
export function cropWeightAt(cropLoad: Float32Array | number[] | null | undefined, s: number): number;
/** Instance i's years of appearing and going (InstanceSet.life). */
export function lifeYears(set: InstanceSet, i: number): [number, number];
/** Instance i decoded: position, axes, scale, colour and the rest of its record. */
export function decodeInstance(set: InstanceSet, i: number): Record<string, unknown>;
/** A template's level as floats: what a viewer's shader makes of it. Kept while the level is. */
export function decodeTemplateMesh(level: TemplateMesh): MeshStream;
/** Tube i's record (`points`: all it has, `death`: from the growth stream), and point j as drawn. */
export function decodeTube(set: TubeSet, i: number): { first: number, count: number, points: number, parent: number, parentPoint: number, death: number, order: number, flags: number } & Record<string, unknown>;
export function decodeTubePoint(set: TubeSet, j: number): { pos: number[], normal: number[], radius: number, ao: number, tint: number, sway: number, flutter: number, phase: number, loadOffset: number[] };
/** Point j's history from the set's growth stream (TubeGrowth). */
export function decodeTubeGrowthPoint(set: TubeSet, tube: { death: number }, j: number): { formed: number, times: number[], radii: number[], aoKeys: number[] | null };
/** The set as it stood at growth time t (years), from its growth stream; without one, the set. */
export function tubesAt(set: TubeSet, t: number): TubeSet;
export function tubeRadius(times: number[], radii: number[], t: number): number;
