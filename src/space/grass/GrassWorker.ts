/// <reference lib="webworker" />
import { DEFAULTS, generatePlant, PRESETS, type VerdantMesh } from "../../verdant/VerdantCore.js";
import { FloatsPerVertex, type GrassRequest, type GrassTussock } from "./GrassTypes";

/**
 * Grows grass tussocks with Verdant's generator, off the main thread: each
 * request is a list of variants (seed, blades, level of detail); the reply is
 * their meshes, interleaved for the GPU, their buffers transferred.
 */
self.onmessage = (event: MessageEvent<GrassRequest>) => {
  const tussocks: GrassTussock[] = event.data.variants.map((variant) => {
    const plant = generatePlant({
      ...DEFAULTS, ...PRESETS.grass,
      // A meadow grass: a small crown, no seed heads, blades wider and more
      // upright than Verdant's, so tussocks read from the chase camera.
      seed: variant.seed,
      leafSize: variant.bladeLength,
      leafDensity: variant.density,
      laminaAspect: variant.aspect,
      bladeArch: variant.arch,
      crownRadius: 0.08,
      inflorescenceType: 'none',
      bladeLod: variant.lod,
    });
    return Interleave(plant.leaves);
  });
  const transfer = tussocks.flatMap((t) => [t.Vertices.buffer, t.Indices.buffer]);
  (self as unknown as DedicatedWorkerGlobalScope).postMessage({ tussocks }, transfer);
};

/** Position, normal, colour, wind (sway, flutter, phase), ambient occlusion: FloatsPerVertex floats a vertex. */
function Interleave(mesh: VerdantMesh): GrassTussock {
  const vertices = new Float32Array(mesh.count * FloatsPerVertex);
  for (let i = 0; i < mesh.count; i++) {
    const o = i * FloatsPerVertex;
    vertices.set(mesh.pos.slice(i * 3, i * 3 + 3), o);
    vertices.set(mesh.norm.slice(i * 3, i * 3 + 3), o + 3);
    vertices.set(mesh.col.slice(i * 3, i * 3 + 3), o + 6);
    vertices.set(mesh.wind.slice(i * 3, i * 3 + 3), o + 9);
    vertices[o + 12] = mesh.ao[i];
  }
  return { Vertices: vertices, Indices: Uint16Array.from(mesh.idx) };
}
