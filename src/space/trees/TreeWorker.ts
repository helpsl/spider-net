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
  const trees = event.data.species.map(({ preset, settings, leafScale, tint, trunkOrders }) => {
    const plant = generatePlant({ ...DEFAULTS, ...PRESETS[preset], ...settings });
    return Merge(plant, leafScale, tint, trunkOrders);
  });
  const reply: TreeReply = { trees };
  (self as unknown as DedicatedWorkerGlobalScope).postMessage(reply, trees.flatMap((t) => [t.Vertices.buffer, t.Indices.buffer, t.Clusters.buffer]));
};

/** Floats per leaf instance in Verdant's leaf sets: a basis (position, three axes), bend, colour, order, ambient occlusion, wind. */
const LeafInstanceStride = 22;

/** Clusters of leaves per tree, for drawing it close up (see NearTrees). */
const ClusterCount = 22;

function Merge(plant: VerdantPlant, leafScale: number, tint: number, trunkOrders: number): TreeMesh {
  const vertices: number[] = [];
  /** Triangles kept as real geometry (trunk and limbs). */
  const wood: number[] = [];
  /** The rest, each with where it is (its centroid, or its leaf's base), for clustering. */
  const rest: number[] = [];
  const restAt: number[] = [];
  /** Where leaves (and cones) grow: the points the clusters are fitted to. */
  const foliage: number[] = [];
  let height = 0, radius = 0;
  const add = (x: number, y: number, z: number, r: number, g: number, b: number, ao: number) => {
    vertices.push(x, y, z, r * tint, g * tint, b * tint, ao);
    height = Math.max(height, y);
    radius = Math.max(radius, Math.hypot(x, z));
  };
  const centroid = (i: number, j: number, k: number) => [0, 1, 2].map((a) => (vertices[i * TreeFloatsPerVertex + a] + vertices[j * TreeFloatsPerVertex + a] + vertices[k * TreeFloatsPerVertex + a]) / 3);
  const addMesh = (mesh: VerdantMesh | undefined, kind: 'wood' | 'foliage') => {
    if (!mesh)
      return;
    const base = vertices.length / TreeFloatsPerVertex;
    for (let v = 0; v < mesh.count; v++)
      add(mesh.pos[v * 3], mesh.pos[v * 3 + 1], mesh.pos[v * 3 + 2], mesh.col[v * 3], mesh.col[v * 3 + 1], mesh.col[v * 3 + 2], mesh.ao[v]);
    for (let t = 0; t < mesh.idx.length; t += 3) {
      const [i, j, k] = [mesh.idx[t] + base, mesh.idx[t + 1] + base, mesh.idx[t + 2] + base];
      if (kind === 'wood' && (mesh.order?.[mesh.idx[t]] ?? 99) <= trunkOrders) {
        wood.push(i, j, k);
        continue;
      }
      const at = centroid(i, j, k);
      rest.push(i, j, k);
      restAt.push(...at);
      if (kind === 'foliage' && t % 9 === 0)
        foliage.push(...at);
    }
  };
  addMesh(plant.wood, 'wood');
  addMesh(plant.repro, 'foliage');
  addMesh(plant.leaves, 'foliage');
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
      const leafAt = [I[o], I[o + 1], I[o + 2]];
      foliage.push(...leafAt);
      for (let t = 0; t < template.idx.length; t += 3) {
        rest.push(base + template.idx[t], base + template.idx[t + 1], base + template.idx[t + 2]);
        restAt.push(...leafAt);
      }
    }
  }

  // Clusters: k-means on where the foliage is (fine twigs go with the nearest).
  const points = foliage.length >= ClusterCount * 3 ? foliage : restAt;
  const count = Math.max(1, Math.min(ClusterCount, Math.floor(points.length / 3)));
  const centres = Array.from({ length: count }, (_, c) => points.slice(Math.floor(c * points.length / 3 / count) * 3, Math.floor(c * points.length / 3 / count) * 3 + 3));
  const nearest = (x: number, y: number, z: number) => {
    let best = 0, bestDistance = Infinity;
    for (let c = 0; c < count; c++) {
      const d = (x - centres[c][0]) ** 2 + (y - centres[c][1]) ** 2 + (z - centres[c][2]) ** 2;
      if (d < bestDistance) { bestDistance = d; best = c; }
    }
    return best;
  };
  for (let iteration = 0; iteration < 10; iteration++) {
    const sums = Array.from({ length: count }, () => [0, 0, 0, 0]);
    for (let p = 0; p < points.length; p += 3) {
      const c = nearest(points[p], points[p + 1], points[p + 2]);
      sums[c][0] += points[p]; sums[c][1] += points[p + 1]; sums[c][2] += points[p + 2]; sums[c][3]++;
    }
    sums.forEach((s, c) => { if (s[3]) centres[c] = [s[0] / s[3], s[1] / s[3], s[2] / s[3]]; });
  }
  const members: number[][] = Array.from({ length: count }, () => []);
  for (let t = 0; t < rest.length / 3; t++)
    members[nearest(restAt[t * 3], restAt[t * 3 + 1], restAt[t * 3 + 2])].push(t);

  const indices = [...wood];
  const clusters: number[] = [];
  members.forEach((list, c) => {
    if (!list.length)
      return;
    // How far its triangles reach from its centre (a little past nine in ten of them).
    const distances = list.map((t) => Math.hypot(restAt[t * 3] - centres[c][0], restAt[t * 3 + 1] - centres[c][1], restAt[t * 3 + 2] - centres[c][2])).sort((a, b) => a - b);
    const reach = distances[Math.floor(distances.length * 0.9)] * 1.25 + 0.15;
    const out = Math.hypot(centres[c][0], centres[c][2]);
    const first = indices.length;
    for (const t of list)
      indices.push(rest[t * 3], rest[t * 3 + 1], rest[t * 3 + 2]);
    clusters.push(...centres[c], reach, out > 1e-3 ? centres[c][0] / out : 0, out > 1e-3 ? centres[c][2] / out : 1, first, indices.length - first);
  });
  return {
    Vertices: Float32Array.from(vertices), Indices: Uint32Array.from(indices), Height: height, Radius: radius,
    WoodIndexCount: wood.length, Clusters: Float32Array.from(clusters),
  };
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
