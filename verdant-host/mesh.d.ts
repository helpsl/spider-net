// The package's ./mesh: a plant as triangles, for export and for the supports.
import type { PlantOutput, Supports, Template } from '@helpsl/verdant';

/** A mesh's streams, as the meshers return them. */
export interface PlainMesh { pos: number[] | Float32Array, norm: number[] | Float32Array, col: number[] | Float32Array, ao: number[] | Float32Array, idx: number[] | Uint32Array, [stream: string]: unknown }
/** The supports as one mesh: each capsule a tube with round ends, each box six faces. */
export function supportMesh(supports: Supports): PlainMesh;
/** The plant as shown at its age, as a glTF binary (its materials PlantOutput.materials). */
export function plantGlb(plant: PlantOutput, templates: Map<string, Template>, name: string): Uint8Array<ArrayBuffer>;
