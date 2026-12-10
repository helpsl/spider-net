// The package's ./output: readers of a PlantOutput (the reference decoders).
import type { InstanceSet, MeshStream, TemplateMesh, TubeSet } from './Verdant';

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
/** Tube i's record, and point j of it. */
export function decodeTube(set: TubeSet, i: number): { first: number, count: number, parent: number, parentPoint: number, death: number, order: number, flags: number } & Record<string, unknown>;
export function decodeTubePoint(set: TubeSet, tube: { death: number }, j: number): Record<string, unknown>;
/** A radius at time t from a point's keys: linear between, held outside. */
export function tubeRadius(times: number[], radii: number[], t: number): number;
