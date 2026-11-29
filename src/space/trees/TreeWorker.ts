/// <reference lib="webworker" />
import { DEFAULTS, generatePlant, PRESETS, type VerdantMesh, type VerdantPlant } from "../../verdant/VerdantCore.js";
import { TreeFloatsPerVertex, type TreeMesh, type TreeReply, type TreeRequest } from "./TreeTypes";

/**
 * Grows trees with Verdant's generator, off the main thread, for the tree
 * cards' pictures (TreeCards): each request is a list of species (preset and
 * settings); the reply is each tree's whole mesh, interleaved, with its
 * size, the buffers transferred.
 *
 * Verdant keeps a tree's leaves as instances of a few leaf templates; they're
 * baked in here at each template's coarsest level of detail (a few triangles
 * a leaf: they're a few pixels in the pictures), bent as Verdant bends them,
 * and scaled up (TreeSpecies.leafScale).
 */
self.onmessage = (event: MessageEvent<TreeRequest>) => {
  const trees = event.data.species.map(({ preset, settings, leafScale, tint }) => {
    const plant = generatePlant({ ...DEFAULTS, ...PRESETS[preset], ...settings });
    return Merge(plant, leafScale, tint);
  });
  const reply: TreeReply = { trees };
  (self as unknown as DedicatedWorkerGlobalScope).postMessage(reply, trees.flatMap((t) => [t.Vertices.buffer, t.Indices.buffer]));
};

/** Floats per leaf instance in Verdant's leaf sets: a basis (position, three axes), bend, colour, order, ambient occlusion, wind. */
const LeafInstanceStride = 22;

function Merge(plant: VerdantPlant, leafScale: number, tint: number): TreeMesh {
  const vertices: number[] = [];
  const indices: number[] = [];
  let height = 0, radius = 0;
  const add = (x: number, y: number, z: number, r: number, g: number, b: number, ao: number) => {
    vertices.push(x, y, z, r * tint, g * tint, b * tint, ao);
    height = Math.max(height, y);
    radius = Math.max(radius, Math.hypot(x, z));
  };
  const addMesh = (mesh: VerdantMesh | undefined) => {
    if (!mesh)
      return;
    const base = vertices.length / TreeFloatsPerVertex;
    for (let v = 0; v < mesh.count; v++)
      add(mesh.pos[v * 3], mesh.pos[v * 3 + 1], mesh.pos[v * 3 + 2], mesh.col[v * 3], mesh.col[v * 3 + 1], mesh.col[v * 3 + 2], mesh.ao[v]);
    for (const i of mesh.idx)
      indices.push(base + i);
  };
  addMesh(plant.wood);
  addMesh(plant.repro);
  addMesh(plant.leaves);
  for (const set of plant.leafSets ?? []) {
    const template = set.lods?.[set.lods.length - 1] ?? set.tmpl;
    const I = set.inst;
    for (let j = 0; j < set.n; j++) {
      const o = j * LeafInstanceStride, base = vertices.length / TreeFloatsPerVertex;
      const [bx, by, th] = [I[o + 12], I[o + 13], I[o + 14]];
      for (let v = 0; v < template.count; v++) {
        const [px, py, pz] = Bend(template.pos[v * 3], template.pos[v * 3 + 1], template.pos[v * 3 + 2], bx, by, th);
        const p = [0, 1, 2].map((a) => I[o + a] + (I[o + 3 + a] * px + I[o + 6 + a] * py + I[o + 9 + a] * pz) * leafScale);
        const k = I[o + 16];
        add(p[0], p[1], p[2], Math.min(1, template.col[v * 3] * k), Math.min(1, template.col[v * 3 + 1] * k), Math.min(1, template.col[v * 3 + 2] * k), I[o + 18] * template.ao[v]);
      }
      for (const i of template.idx)
        indices.push(base + i);
    }
  }
  return { Vertices: Float32Array.from(vertices), Indices: Uint32Array.from(indices), Height: height, Radius: radius };
}

/**
 * Verdant's leaf bend (its bendLeafVertex, positions only): in template
 * space, where the blade is 1 long along +z, the centre line turns towards
 * (bx, by, 0) through th radians over its length, a circular arc.
 */
function Bend(px: number, py: number, pz: number, bx: number, by: number, th: number): [number, number, number] {
  if (th < 1e-6)
    return [px, py, pz];
  const ph = th * pz, c = Math.cos(ph), s = Math.sin(ph);
  const h = px * bx + py * by, rx = px - h * bx, ry = py - h * by;
  const zP = s / th - h * s, hP = (1 - c) / th + h * c;
  return [rx + hP * bx, ry + hP * by, zP];
}
