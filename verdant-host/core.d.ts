// The package's ./core: the generator on the caller's own thread (what the worker runs), for
// what a page asks of it between builds: the materials of changed colours, a recorded organ
// set at another age, a plant as one mesh to export.
import type { BladeOrganSet, FrondOrganSet, MeshStream, PlantOutput, SiteVigor, Template, TemplateId } from './Verdant';
import type { FlatParams } from './VerdantFlatParams';

/** A RecordedOrganSet's form, loaded to evaluate at any age fraction x. */
export interface RecordedForm {
  /** The set as a mesh at x. */
  evaluate(x: number): MeshStream | null;
  /** One BladeOrganSet, or null when the organ shader can't draw them. */
  axis(): BladeOrganSet | null;
  /** Rows (ORGAN_STRIDE floats each) of the leaves alive at x: a view of module memory, to read before the next call. */
  axisPlace(x: number): Float32Array;
  /** FrondOrganSets (one per layout), or null when the frond shader can't draw them. */
  crown(): FrondOrganSet[] | null;
  /** Group g's frond rows at x (CROWN_PLACE_STRIDE floats each): a view of module memory. */
  crownPlace(g: number, x: number): Float32Array;
  free(): void;
}

export interface VerdantCore {
  /**
   * The plant of these flat parameters, the templates `sent` doesn't hold yet (added to it)
   * and the buffers to transfer.
   */
  generate(flat: FlatParams & { organsAsMesh?: boolean }, sent: Set<TemplateId>,
    hooks?: { onPass?: (pass: string, fraction: number) => void, onClusterPool?: (key: string, pool: ArrayBuffer) => void },
    select?: { playback?: boolean }): { plant: PlantOutput, templates: Template[], transfer: ArrayBuffer[] };
  /** Adopts a pool onClusterPool gave (this module's or another's). */
  adoptPool(key: string, pool: ArrayBuffer | ArrayBufferView): boolean;
  /** Null if the bytes are another build's. */
  form(bytes: Uint8Array): RecordedForm | null;
  /** PlantOutput.materials of these flat parameters. */
  materials(flat: FlatParams): PlantOutput['materials'];
  /** PlantOutput.site of these flat parameters, without growing the plant. */
  site(flat: FlatParams): SiteVigor;
  /** The module's packed form of these flat parameters (it reads them as JSON); throws with its message when it refuses them. */
  packParams(flat: FlatParams & { organsAsMesh?: boolean, bladeLod?: number }): Float64Array;
}

/** The module (verdant-core.wasm: its bytes, or a fetch of it), ready to build. */
export function load(source: BufferSource | Response | Promise<Response>): Promise<VerdantCore>;
export function loadSync(bytes: BufferSource): VerdantCore;
