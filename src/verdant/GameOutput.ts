/// <reference lib="webworker" />
import type { BladeOrganSet, InstanceSet, MeshStream, PlantOutput, Template } from "./api/Verdant";

/**
 * What this site takes of Verdant's output, in Verdant's worker (see
 * VerdantWorker): its module's generate (VerdantWasm.load's) wrapped, so the
 * plants the game gets are drawn as before.
 *
 * - The plant as it stands. Since API 11 an instance set holds every leaf
 *   and needle shoot the plant ever carried, those gone by its age too (for
 *   growth playback; a pine's sets are twenty times their living count):
 *   only those still there are kept (InstanceSet.life: gone 65535), their
 *   other streams with them.
 * - Colours as the game's lighting was tuned for: since API 15 Verdant's
 *   colours are linear RGB, where they were the sRGB values / 255, as the
 *   game's own (terrain, grass textures) still are. Turned back here, once.
 * - Blade organ sets (a plant asked for without organsAsMesh: see
 *   OrgansAsMesh), the grass's: the game's shader builds the blades from
 *   them (GrassRenderer). Other kinds left out (the game has no evaluator
 *   for them: plants that have them are asked for as a mesh).
 * - The wood as tubes (TubeSet), for the trees drawn whole (their finer
 *   branches: see TreeWorker's Detailed), their colour stops as the other
 *   colours; without the growth playback's AO keys.
 * - No growth streams otherwise (left out, so they aren't copied across to
 *   the page).
 */
interface Generator {
  generate: (...args: unknown[]) => { plant: PlantOutput, templates: Template[], transfer: Transferable[] };
}
const wasm = (self as unknown as { VerdantWasm: { load: (src: unknown) => Promise<Generator> } }).VerdantWasm;
const load = wasm.load;
wasm.load = async (src) => {
  const generator = await load(src);
  const generate = generator.generate;
  generator.generate = (...args) => Kept(generate(...args));
  return generator;
};

function Kept({ plant, templates }: ReturnType<Generator['generate']>) {
  const done = new Set<Float32Array>();
  for (const mesh of Object.values(plant.meshes))
    ToSrgb(mesh, done);
  for (const template of templates)
    for (const part of template.parts)
      for (const mesh of part.lods)
        if (mesh)
          ToSrgb(mesh, done);
  const kept: PlantOutput = {
    ...plant,
    instanceSets: plant.instanceSets.map(Living).filter((set) => set.count > 0),
    organSets: plant.organSets.filter((set): set is BladeOrganSet => set.kind === 'blade').map(OrgansToSrgb),
    tubes: { ...plant.tubes, tintColors: plant.tubes.tintColors.map((c) => c.map(Srgb) as [number, number, number]), aoKeys: undefined },
  };
  return { plant: kept, templates, transfer: Buffers(kept, templates) };
}

/** A set's instances there at the plant's age (InstanceSet.life), without the growth playback streams. */
function Living(set: InstanceSet): InstanceSet {
  const { life, lifeMax: _, anchorTube: __, ...rest } = set;
  if (!life)
    return rest;
  const keep: number[] = [];
  for (let i = 0; i < set.count; i++)
    if (life[i * 2 + 1] === 65535)
      keep.push(i);
  if (keep.length === set.count)
    return rest;
  /** Each kept instance's `size` elements of `from`. */
  const pick = <T extends Uint8Array | Int16Array>(from: T, size: number): T => {
    const to = new (from.constructor as new (n: number) => T)(keep.length * size);
    keep.forEach((i, j) => to.set(from.subarray(i * size, (i + 1) * size), j * size));
    return to;
  };
  return {
    ...rest,
    count: keep.length,
    instances: pick(set.instances, 24),
    timeline: set.timeline && pick(set.timeline, 4),
    bend: set.bend && pick(set.bend, 4),
    loadOffset: set.loadOffset && pick(set.loadOffset, 3),
  };
}

/** Linear RGB to the sRGB curve's values (Verdant's srgbLin undone). */
function ToSrgb(mesh: MeshStream, done: Set<Float32Array>) {
  for (const colours of [mesh.color, mesh.color2, mesh.color3]) {
    if (!colours || done.has(colours))
      continue;
    done.add(colours);
    for (let i = 0; i < colours.length; i++) {
      colours[i] = Srgb(colours[i]);
    }
  }
}

/** A blade set's organs' colour keys (floats 32 to 40 of each: three RGB keys) as ToSrgb's. */
function OrgansToSrgb(set: BladeOrganSet): BladeOrganSet {
  const stride = set.organs.length / set.organCount;
  for (let o = 0; o < set.organCount; o++)
    for (let k = 32; k < 41; k++)
      set.organs[o * stride + k] = Srgb(set.organs[o * stride + k]);
  return set;
}

/** Every typed array's buffer, to transfer. */
function Buffers(plant: PlantOutput, templates: Template[]) {
  const buffers = new Set<ArrayBuffer>();
  const add = (value: unknown) => {
    if (ArrayBuffer.isView(value))
      buffers.add(value.buffer as ArrayBuffer);
    else if (value && typeof value === 'object')
      Object.values(value).forEach(add);
  };
  add(plant);
  add(templates);
  return [...buffers];
}

/** A linear RGB value on the sRGB curve. */
function Srgb(c: number) {
  return c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055;
}
