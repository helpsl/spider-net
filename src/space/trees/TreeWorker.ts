/// <reference lib="webworker" />
import type { InstanceSet, MeshStream } from "../../verdant/package/Verdant";
import type { Plant, PlantTemplate as Template } from "../../verdant/VerdantGenerator";
import { DecodeInstances, InstanceFloats as LeafInstanceStride } from "../../verdant/Instances";
import { ColourAt, CropWeightAt, GrowSeason, TimelineAt } from "../../verdant/Season";
import { CrossSection, DecodeTubes, ProfileSides, TubeTexels, type TubePiece } from "./Tubes";
import { BuildTreeWind, TubePositions } from "./Wind";
import { ShadeCells, type TreeShade, ChunksACluster, NoCluster, DetailedChunks, LeafChunks, DetailedInstanceBytes, MaxClusters, DetailedRank, DetailedTemplateBytes, ThinBands, ThinGrowth, TreeFloatsPerVertex, TreeInstanceFloats, TwigSides, type TreeSet, type TreeTemplate, type DetailedReply, type DetailedTemplate, type DetailedTree, type TreeMesh, type TreeTubes, type TreeSpecies, type TreeReply, type TreeRequest } from "./TreeTypes";

/**
 * Prepares trees grown by Verdant (in its own worker: VerdantGenerator) for
 * drawing, off the main thread: each tree's whole mesh, interleaved, with
 * its size, and its triangles sorted into trunk and limbs and clusters of
 * leaves (for NearTrees); the buffers transferred.
 *
 * Verdant keeps a tree's leaves (and needle shoots, twig clusters, flowers
 * and fruit) as instances of a few templates; they're baked in here at each
 * template's coarsest level of detail (a few triangles a leaf: they're a few
 * pixels in the pictures), bent as Verdant bends them, leaves and needles
 * scaled up (TreeSpecies.leafScale).
 *
 * The plants are sent once and kept; each request names a season, and the
 * trees come back as they are then: leaves in its colours, those fallen (or
 * not out yet) left out, flowers and fruit at their size and ripeness. The
 * same tree at any season has the same vertices, size and clusters (worked
 * out from the whole tree): only colours, sizes and which triangles are
 * drawn change, so pictures from one season to the next line up.
 */
/** The trees by slot, and what each is. */
const plants: Plant[] = [], species: TreeSpecies[] = [];
self.onmessage = (event: MessageEvent<TreeRequest>) => {
  const message = event.data;
  if ('plant' in message) {
    plants[message.index] = message.plant;
    species[message.index] = message.species;
    return;
  }
  if ('detailedSeason' in message) {
    const templates = new Map<string, DetailedTemplate>();
    const detailed = (s: number) => Detailed(plants[s], message.detailedSeason, species[s].tint, species[s].leafScale, species[s].trunkOrders, templates);
    const only = message.only;
    const trees = only !== undefined ? [detailed(only)] : plants.map((_, s) => detailed(s));
    const reply: DetailedReply = { detailedSeason: message.detailedSeason, only, trees, templates: [...templates.values()] };
    (self as unknown as DedicatedWorkerGlobalScope).postMessage(reply, [
      ...trees.flatMap((t) => [t.Vertices.buffer, t.Indices.buffer, ...t.Sets.flatMap((set) => [set.Instances.buffer, set.Ranges.buffer]), t.Chunks.buffer, t.ChunkClusters.buffer, t.ClusterIndices.buffer, t.ClusterIndexRanges.buffer, t.ClusterSegmentRanges.buffer, t.ClusterTipRanges.buffer, t.WoodChunks.buffer, t.WoodRanges.buffer, t.TubeRings.buffer, t.TubeSegments.buffer, t.TubeRanges.buffer, t.TubeTips.buffer, t.TipRanges.buffer, t.TubeRadii.buffer, t.SegmentRadii.buffer, t.TipRadii.buffer]),
      ...reply.templates.flatMap((t) => t.Parts.flatMap((part) => [part.Vertices.buffer, part.Indices.buffer])),
    ]);
    return;
  }
  const only = message.only;
  const templates = new Map<string, TreeTemplate>();
  const merge = (s: number) => Merge(plants[s], message.season, species[s].leafScale, species[s].tint, species[s].trunkOrders, templates);
  const trees = only !== undefined ? [merge(only)] : plants.map((_, s) => merge(s));
  const reply: TreeReply = { season: message.season, only, trees, templates: [...templates.values()] };
  (self as unknown as DedicatedWorkerGlobalScope).postMessage(reply, [
    ...trees.flatMap((t) => [t.Vertices.buffer, t.Indices.buffer, t.Clusters.buffer, ...t.Sets.flatMap((set) => [set.Instances.buffer, set.Runs.buffer]),
      t.TubeRings.buffer, t.TubeSegments.buffer, t.TubeTips.buffer, t.SegmentRuns.buffer, t.TipRuns.buffer, t.WoodRadii[0].buffer, t.WoodRadii[1].buffer]),
    ...reply.templates.flatMap((t) => [t.Vertices.buffer, t.Indices.buffer]),
  ]);
};


/**
 * How far (metres) a tube's rings may be from where they'd be without them
 * (see DecodeTubes) to be left out: in a tree drawn whole (Detailed), seen
 * close up; and in the other trees' wood and pictures (Merge). A tree
 * changes from one to the other a few metres off, so the second is within
 * a thin branch's width of the first (at 3 cm their twigs stood straight
 * where the whole tree's curve); as fine as the first, the other trees'
 * wood was four times the triangles.
 */
const TubeTolerance = 0.005, MergedTolerance = 0.012;
/**
 * A stretch of a branch finer than the trunk and limbs (TreeSpecies.trunkOrders)
 * at least this thick (its radius, metres at the tree's size 1) is wood of
 * its own in 3D on the trees whose leaves are pictures, as the limbs are:
 * a picture of a cluster is flat and turned to the eye, and a branch in it
 * that's wide enough to be seen as one stands somewhere else than it does
 * on the tree drawn whole. (Thickest first, they're left out further off
 * as the limbs are: NearTrees' WoodBand.)
 */
const BranchRadius = 0.006;

/**
 * A tree as it is in `season` (see TreeMesh): its own meshes, its wood as
 * tubes, and its instances of templates (leaves, needle shoots, twig
 * clusters) as they are, for drawing instanced; the templates added
 * to `templates` (TreeTemplate: each part at its coarsest level, as it
 * looks in the season), once each. Copies whose colour ripens one by one
 * (fruit) are copied into the own meshes instead.
 */
/** Each plant's TreeMesh.CrownArea, worked out the first season it's merged. */
const CrownAreas = new WeakMap<Plant, number>();

function Merge(plant: Plant, season: number, leafScale: number, tint: number, trunkOrders: number, templates: Map<string, TreeTemplate>): TreeMesh {
  // (The leaves' material: as DetailedTemplateOf's.)
  const leaves = plant.materials.leaves;
  const vertices: number[] = [];
  /** The rest of the own meshes' triangles, each with where it is (its centroid, or its leaf's base), for clustering, and whether it's there this season. */
  const rest: number[] = [];
  const restAt: number[] = [];
  const restThere: boolean[] = [];
  /** The shadow its leaves cast seen from any side, on average, all it grows (TreeMesh.CrownArea: see TemplateShadow): the same every season. */
  const known = CrownAreas.get(plant);
  let crownArea = known ?? 0;
  /** Where leaves (and cones) grow: the points the clusters are fitted to. */
  const foliage: number[] = [];
  let height = 0, radius = 0;
  const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  /** A point where the tree is when everything's out (its size is from these, the same all year). */
  const reachTo = (x: number, y: number, z: number) => {
    height = Math.max(height, y);
    radius = Math.max(radius, Math.hypot(x, z));
    if (x < box[0]) box[0] = x;
    if (y < box[1]) box[1] = y;
    if (z < box[2]) box[2] = z;
    if (x > box[3]) box[3] = x;
    if (y > box[4]) box[4] = y;
    if (z > box[5]) box[5] = z;
  };
  /** A vertex of the own meshes; `full` where it is when everything's out. */
  const add = (p: number[], full: number[], r: number, g: number, b: number, ao: number) => {
    vertices.push(p[0], p[1], p[2], r * tint, g * tint, b * tint, ao);
    reachTo(full[0], full[1], full[2]);
  };
  const centroid = (i: number, j: number, k: number) => [0, 1, 2].map((a) => (vertices[i * TreeFloatsPerVertex + a] + vertices[j * TreeFloatsPerVertex + a] + vertices[k * TreeFloatsPerVertex + a]) / 3);
  const { seasonKeys } = plant;
  // Branches bend under the fruit hanging now (Verdant's loadOffset × the crop's weight).
  const crop = CropWeightAt(plant.cropLoad, season);
  const addMesh = (mesh: MeshStream | undefined) => {
    if (!mesh || !mesh.vertexCount)
      return;
    const base = vertices.length / TreeFloatsPerVertex, p = mesh.position, index = mesh.index;
    // Meshed leaves and stalks may have timelines of their own (leaves come
    // out and fall, unfolding from their bases; stalks grow from where
    // they're attached): their size in this season.
    const sizes = mesh.timeline && Float32Array.from({ length: mesh.vertexCount },
      (_, v) => TimelineAt(mesh.timeline!, v * 4, 'organ', season).size);
    const load = crop && mesh.loadOffset;
    for (let v = 0; v < mesh.vertexCount; v++) {
      const size = sizes && sizes[v] > 0 ? sizes[v] : 1, o = mesh.origin;
      const full = [p[v * 3], p[v * 3 + 1], p[v * 3 + 2]];
      const grown = o ? full.map((x, a) => o[v * 3 + a] + (x - o[v * 3 + a]) * size) : full;
      const at = load ? grown.map((x, a) => x + load[v * 3 + a] * crop) : grown;
      add(at, full, ColourAt(mesh, v, 0, season, seasonKeys), ColourAt(mesh, v, 1, season, seasonKeys), ColourAt(mesh, v, 2, season, seasonKeys), mesh.ao ? mesh.ao[v] : 1);
    }
    for (let t = 0; t < index.length; t += 3) {
      const [i, j, k] = [index[t] + base, index[t + 1] + base, index[t + 2] + base];
      const at = centroid(i, j, k);
      rest.push(i, j, k);
      restAt.push(...at);
      restThere.push(!sizes || (sizes[index[t]] > 0 && sizes[index[t + 1]] > 0 && sizes[index[t + 2]] > 0));
      if (t % 9 === 0)
        foliage.push(...at);
    }
  };
  /** Copies of a template's part whose colour ripens one by one (fruit), copied into the own meshes, placed and bent. */
  const addCopies = (set: InstanceSet, template: Template, mesh: MeshStream, scale: number) => {
    const { instances: I, timeline, loadOffset } = DecodeInstances(set), tp = mesh.position, ti = mesh.index;
    const load = crop && loadOffset;
    const vertexThere = mesh.timeline && Uint8Array.from({ length: mesh.vertexCount },
      (_, v) => TimelineAt(mesh.timeline!, v * 4, 'organ', season).size > 0 ? 1 : 0);
    for (let j = 0; j < set.count; j++) {
      let size = 1, ripeness = 0;
      if (timeline && template.timeline)
        ({ size, ripeness } = TimelineAt(timeline, j * 4, template.timeline, season));
      const there = size > 0;
      const o = j * LeafInstanceStride, base = vertices.length / TreeFloatsPerVertex;
      const [bx, by, th] = [I[o + 12], I[o + 13], I[o + 14]];
      const k = I[o + 16];
      const tinted = (v: number, c: number) => Math.min(1, ColourAt(mesh, v, c, season, seasonKeys, ripeness) * k);
      for (let v = 0; v < mesh.vertexCount; v++) {
        const [px, py, pz] = Bend(tp[v * 3], tp[v * 3 + 1], tp[v * 3 + 2], bx, by, th);
        const place = (s: number) => [0, 1, 2].map((a) => I[o + a] + (load ? load[j * 3 + a] * crop : 0) + (I[o + 3 + a] * px + I[o + 6 + a] * py + I[o + 9 + a] * pz) * s);
        add(place(scale * (there ? size : 1)), place(scale), tinted(v, 0), tinted(v, 1), tinted(v, 2), I[o + 18] * (mesh.ao ? mesh.ao[v] : 1));
      }
      const leafAt = [I[o], I[o + 1], I[o + 2]];
      foliage.push(...leafAt);
      for (let t = 0; t < ti.length; t += 3) {
        rest.push(base + ti[t], base + ti[t + 1], base + ti[t + 2]);
        restAt.push(...leafAt);
        restThere.push(there && (!vertexThere || (vertexThere[ti[t]] && vertexThere[ti[t + 1]] && vertexThere[ti[t + 2]]) === 1));
      }
    }
  };
  /** Each instanced template part's copies: placed, sized for the season (only those there), and where each grows (for the clusters). */
  const instanced: { key: string, leaf: boolean, normalUp: number, triangles: number, instances: Float32Array, there: Uint8Array, at: Float32Array, reach: number }[] = [];
  const addInstanced = (set: InstanceSet, template: Template, mesh: MeshStream, scale: number, key: string, leaf: boolean, wood: boolean) => {
    const { instances: I, timeline, loadOffset } = DecodeInstances(set), tp = mesh.position;
    const load = crop && loadOffset;
    if (!templates.has(key)) {
      // The part as it looks in the season: its colours, and only the
      // triangles out (a twig cluster's leaves come and go one by one).
      const vertexThere = mesh.timeline && Uint8Array.from({ length: mesh.vertexCount },
        (_, v) => TimelineAt(mesh.timeline!, v * 4, 'organ', season).size > 0 ? 1 : 0);
      const templateVertices = new Float32Array(mesh.vertexCount * TreeFloatsPerVertex);
      for (let v = 0; v < mesh.vertexCount; v++)
        templateVertices.set([tp[v * 3], tp[v * 3 + 1], tp[v * 3 + 2], ColourAt(mesh, v, 0, season, seasonKeys), ColourAt(mesh, v, 1, season, seasonKeys), ColourAt(mesh, v, 2, season, seasonKeys), mesh.ao ? mesh.ao[v] : 1], v * TreeFloatsPerVertex);
      const kept: number[] = [];
      for (let t = 0; t < mesh.index.length; t += 3)
        if (!vertexThere || (vertexThere[mesh.index[t]] && vertexThere[mesh.index[t + 1]] && vertexThere[mesh.index[t + 2]]))
          kept.push(mesh.index[t], mesh.index[t + 1], mesh.index[t + 2]);
      templates.set(key, { Id: key, Vertices: templateVertices, Indices: Uint32Array.from(kept) });
    }
    const instances = new Float32Array(set.count * TreeInstanceFloats), there = new Uint8Array(set.count), at = new Float32Array(set.count * 3);
    // (How far the widest copy reaches: the template's farthest vertex, times the copy's longest axis.)
    let templateReach = 0, reach = 0;
    for (let v = 0; v < tp.length; v += 3)
      templateReach = Math.max(templateReach, Math.hypot(tp[v], tp[v + 1], tp[v + 2]));
    for (let j = 0; j < set.count; j++) {
      let size = 1;
      if (timeline && template.timeline)
        ({ size } = TimelineAt(timeline, j * 4, template.timeline, season));
      const o = j * LeafInstanceStride, out = j * TreeInstanceFloats;
      const [bx, by, th] = [I[o + 12], I[o + 13], I[o + 14]];
      // The tree's size: every vertex of every copy at full size, there or not.
      for (let v = 0; v < tp.length; v += 3) {
        const [px, py, pz] = Bend(tp[v], tp[v + 1], tp[v + 2], bx, by, th);
        reachTo(I[o] + (load ? load[j * 3] * crop : 0) + (I[o + 3] * px + I[o + 6] * py + I[o + 9] * pz) * scale,
          I[o + 1] + (load ? load[j * 3 + 1] * crop : 0) + (I[o + 4] * px + I[o + 7] * py + I[o + 10] * pz) * scale,
          I[o + 2] + (load ? load[j * 3 + 2] * crop : 0) + (I[o + 5] * px + I[o + 8] * py + I[o + 11] * pz) * scale);
      }
      at.set([I[o], I[o + 1], I[o + 2]], j * 3);
      foliage.push(I[o], I[o + 1], I[o + 2]);
      there[j] = size > 0 ? 1 : 0;
      const s = scale * (size > 0 ? size : 1);
      reach = Math.max(reach, templateReach * s * Math.max(Math.hypot(I[o + 3], I[o + 4], I[o + 5]), Math.hypot(I[o + 6], I[o + 7], I[o + 8]), Math.hypot(I[o + 9], I[o + 10], I[o + 11])));
      instances.set([
        I[o] + (load ? load[j * 3] * crop : 0), I[o + 1] + (load ? load[j * 3 + 1] * crop : 0), I[o + 2] + (load ? load[j * 3 + 2] * crop : 0), I[o + 16],
        I[o + 3] * s, I[o + 4] * s, I[o + 5] * s, I[o + 18],
        I[o + 6] * s, I[o + 7] * s, I[o + 8] * s, bx,
        I[o + 9] * s, I[o + 10] * s, I[o + 11] * s, by,
        th, tint, 0, 0,
      ], out);
    }
    // (Only wood's, for SubPixel: leaves, flowers and fruit are never left out of a picture for being small.)
    instanced.push({ key, leaf, normalUp: set.normalUp ?? 0, triangles: mesh.index.length / 3, instances, there, at, reach: wood ? reach : Infinity });
  };
  // The recorded organ sets' meshes (meshed leaves, stalks) as foliage.
  for (const { mesh } of plant.recordedMeshes)
    addMesh(mesh);
  // The wood: Verdant's tubes (built on the GPU: see TreeTubes); the
  // tree's size from them as they are without the crop (as the rest), roots
  // below the ground left out of it.
  // (In the wind, as the trunk's and limbs' sway points carry them: the kind's rig is the tree drawn whole's, see Detailed.)
  const rig = plant.windRig ? BuildTreeWind(plant.tubes, plant.windRig, TubePositions(plant.tubes, crop), trunkOrders) : null;
  const tubes = DecodeTubes(plant.tubes, crop, tint, MergedTolerance, 0, Infinity, rig && rig.Count > 0 && rig.Count < 0xffff ? rig.LimbCarrier : undefined);
  const unloaded = crop && plant.tubes.loadOffset ? DecodeTubes(plant.tubes, 0, tint, MergedTolerance) : tubes;
  for (const segment of unloaded.Segments)
    if (!segment.root)
      for (const ring of [segment.ring, segment.ring + 1]) {
        const o = ring * TubeTexels * 4, R = unloaded.Rings, r = R[o + 3];
        for (const [dx, dy, dz] of [[r, 0, 0], [-r, 0, 0], [0, r, 0], [0, -r, 0], [0, 0, r], [0, 0, -r]])
          reachTo(R[o] + dx, R[o + 1] + dy, R[o + 2] + dz);
      }
  // (What's wood of its own in 3D: the trunk and limbs, and of the finer branches the stretches thick enough to be seen as branches; the rest go in the clusters' pictures.)
  const inWood = (segment: TubePiece) => segment.order <= trunkOrders || segment.radius >= BranchRadius;
  const twigIndices = tubes.Segments.flatMap((segment, k) => inWood(segment) ? [] : [k]);
  const twigs = twigIndices.map((k) => tubes.Segments[k]);
  plant.instanceSets.forEach((set) => {
    const template = plant.templates.get(set.template);
    // (Fallen leaves and fruit lying under the tree are no part of its crown: see Litter.)
    if (!template || set.litter)
      return;
    const scale = FoliageScale(template, leafScale);
    // (Every copy it grows, whatever the season: the crown at its leafiest. Once a plant.)
    if (known === undefined && template.parts.some((part) => part.material === 'leaves')) {
      const { instances: I } = DecodeInstances(set), area = TemplateShadow(template);
      for (let j = 0; j < set.count; j++) {
        const o = j * LeafInstanceStride;
        crownArea += area * (Math.hypot(I[o + 3], I[o + 4], I[o + 5]) * scale) ** 2;
      }
    }
    template.parts.forEach((part, p) => {
      // The coarsest level there is (a level is null where it wouldn't be coarser).
      const mesh = [...part.lods].reverse().find((lod): lod is MeshStream => !!lod && lod.vertexCount > 0);
      if (!mesh)
        return;
      // (Colours that ripen copy by copy: copied, each its own colour.)
      if (template.timeline === 'fruit' || (mesh.color2 && !mesh.color3))
        addCopies(set, template, mesh, scale);
      else
        // (Keyed by the plant's season keys too: Verdant's templates are shared
        // by every plant that uses one, but the colours here are baked with the
        // plant's keys, so two plants that turn at different times can't share.)
        addInstanced(set, template, mesh, scale, `${set.template}/${p}/${seasonKeys.join(',')}`, part.material === 'leaves', part.material === 'wood');
    });
  });

  // Clusters: k-means on where the foliage is (fine twigs go with the
  // nearest), all of it whatever the season, so they stay put all year.
  const points = foliage.length >= MaxClusters * 3 ? foliage : restAt.length ? restAt : instanced.length ? instanced.flatMap((i) => [...i.at])
    : twigs.length ? twigs.flatMap((segment) => segment.at) : [0, 0, 0];
  const count = Math.max(1, Math.min(MaxClusters, Math.floor(points.length / 3)));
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
  // Each own triangle's cluster, and each copy's (whole: all its triangles go where it grows).
  const members: number[][] = Array.from({ length: count }, () => []);
  for (let t = 0; t < rest.length / 3; t++)
    members[nearest(restAt[t * 3], restAt[t * 3 + 1], restAt[t * 3 + 2])].push(t);
  const copyCluster = instanced.map(({ at }) => Int32Array.from({ length: at.length / 3 }, (_, j) => nearest(at[j * 3], at[j * 3 + 1], at[j * 3 + 2])));
  const copiesIn = Array.from({ length: count }, () => 0);
  copyCluster.forEach((clusters) => clusters.forEach((c) => copiesIn[c]++));
  // Each fine branch's segments' (and its tip's) cluster.
  const twigCluster = twigs.map((segment) => nearest(segment.at[0], segment.at[1], segment.at[2]));
  const twigsIn = Array.from({ length: count }, () => 0);
  twigCluster.forEach((c) => twigsIn[c]++);

  const indices: number[] = [];
  const clusters: number[] = [];
  /** The clusters drawn (in Clusters' order): the ones with anything in them at all, whatever the season. */
  const kept: number[] = [];
  centres.forEach((centre, c) => {
    if (!members[c].length && !copiesIn[c] && !twigsIn[c])
      return;
    kept.push(c);
    // How far its triangles reach from its centre (a little past nine in ten
    // of them; a copy counts for each of its triangles).
    const distances: [number, number][] = members[c].map((t) => [Math.hypot(restAt[t * 3] - centre[0], restAt[t * 3 + 1] - centre[1], restAt[t * 3 + 2] - centre[2]), 1]);
    instanced.forEach(({ at, triangles }, i) => copyCluster[i].forEach((cluster, j) => {
      if (cluster === c)
        distances.push([Math.hypot(at[j * 3] - centre[0], at[j * 3 + 1] - centre[1], at[j * 3 + 2] - centre[2]), triangles]);
    }));
    twigs.forEach((segment, t) => {
      if (twigCluster[t] === c)
        distances.push([Math.hypot(segment.at[0] - centre[0], segment.at[1] - centre[1], segment.at[2] - centre[2]) + segment.radius, TwigSides * 2]);
    });
    distances.sort((a, b) => a[0] - b[0]);
    const total = distances.reduce((n, [, w]) => n + w, 0), wanted = Math.floor(total * 0.9);
    let passed = 0, at90 = distances[distances.length - 1][0];
    for (const [d, w] of distances) {
      if (passed + w > wanted) { at90 = d; break; }
      passed += w;
    }
    const reach = at90 * 1.25 + 0.15;
    const out = Math.hypot(centre[0], centre[2]);
    const first = indices.length;
    // Only what's there this season (a bare cluster draws nothing).
    for (const t of members[c])
      if (restThere[t])
        indices.push(rest[t * 3], rest[t * 3 + 1], rest[t * 3 + 2]);
    // (The limb's sway point that carries most of its twigs: its picture moves with it in the wind.)
    const carried = new Map<number, number>();
    twigs.forEach((segment, t) => {
      const carrier = tubes.Rings[(segment.ring * TubeTexels + 3) * 4 + 2];
      if (twigCluster[t] === c && carrier > 0)
        carried.set(carrier, (carried.get(carrier) ?? 0) + 1);
    });
    const carrier = [...carried].reduce((best, entry) => entry[1] > best[1] ? entry : best, [0, 0])[0];
    clusters.push(...centre, reach, out > 1e-3 ? centre[0] / out : 0, out > 1e-3 ? centre[2] / out : 1, first, indices.length - first, carrier);
  });
  // (Where they are and which are drawn, for the tree drawn whole: see Detailed's ChunkClusters.)
  pictureClusters.set(plant, { centres: centres.map((centre) => [...centre]), drawn: Int32Array.from(centres, (_, c) => kept.indexOf(c)) });
  // Each part's copies there now, sorted by cluster (each cluster a run).
  const sets: TreeSet[] = instanced.map(({ key, leaf, normalUp, instances, there, reach }, i) => {
    const runs = new Uint32Array(kept.length * 2);
    const sorted: number[] = [];
    kept.forEach((c, k) => {
      runs[k * 2] = sorted.length;
      copyCluster[i].forEach((cluster, j) => {
        if (cluster === c && there[j])
          sorted.push(j);
      });
      runs[k * 2 + 1] = sorted.length - runs[k * 2];
    });
    const out = new Float32Array(sorted.length * TreeInstanceFloats);
    sorted.forEach((j, n) => out.set(instances.subarray(j * TreeInstanceFloats, (j + 1) * TreeInstanceFloats), n * TreeInstanceFloats));
    return { Template: key, Leaf: leaf, NormalUp: normalUp, Instances: out, Runs: runs, Reach: reach };
  }).filter((set) => set.Instances.length > 0);
  // The tubes' segments and tips in runs: the trunk and limbs, then each cluster's.
  const keptAt = new Map(kept.map((c, k) => [c, k + 1]));
  const segmentGroups = tubes.Segments.map((segment): number => inWood(segment) ? 0 : -1);
  twigIndices.forEach((k, t) => segmentGroups[k] = keptAt.get(twigCluster[t]) ?? -1);
  // (A tip in its tube's last segment's group: the segment whose far ring is the tip's.)
  const groupByEnd = new Map(tubes.Segments.map((segment, k) => [segment.ring + 1, segmentGroups[k]]));
  const tipGroups = tubes.Tips.map((tip) => groupByEnd.get(tip.ring & 0x7fffffff) ?? -1);
  const runs = (pieces: TubePiece[], groups: number[]) => {
    // (The wood in 3D: the trunk's pieces first, then the limbs' thickest first, then the finer branches' thick stretches thickest first,
    // so the thinnest of either can be left off its end: see TreeTubes.TrunkPieces and LimbPieces.)
    const limb = (k: number) => pieces[k].order > trunkOrders ? 2 : pieces[k].order > 0 ? 1 : 0;
    const order = pieces.map((_, k) => k).filter((k) => groups[k] >= 0)
      .sort((a, b) => groups[a] - groups[b] || (groups[a] === 0 ? limb(a) - limb(b) || (limb(a) ? pieces[b].radius - pieces[a].radius : 0) : 0) || a - b);
    const runs = new Uint32Array((kept.length + 1) * 2);
    order.forEach((k, n) => {
      const g = groups[k];
      if (!runs[g * 2 + 1])
        runs[g * 2] = n;
      runs[g * 2 + 1]++;
    });
    const wood = order.filter((k) => groups[k] === 0);
    return { rings: Uint32Array.from(order, (k) => pieces[k].ring), runs, trunk: wood.filter((k) => !limb(k)).length, limbs: wood.filter((k) => limb(k) < 2).length, radii: Float32Array.from(wood, (k) => pieces[k].radius) };
  };
  const segmentRuns = runs(tubes.Segments, segmentGroups), tipRuns = runs(tubes.Tips, tipGroups);
  const { rib, pad } = CrossSection(plant.tubes);
  const wood: TreeTubes = {
    TubeRings: tubes.Rings, TubeSegments: segmentRuns.rings, TubeTips: tipRuns.rings, SegmentRuns: segmentRuns.runs, TipRuns: tipRuns.runs,
    WoodSides: Math.max(8, Math.min(16, ProfileSides(plant.tubes))), Rib: rib, Pad: pad,
    TrunkPieces: [segmentRuns.trunk, tipRuns.trunk], LimbPieces: [segmentRuns.limbs, tipRuns.limbs], WoodRadii: [segmentRuns.radii, tipRuns.radii],
  };
  return {
    Vertices: Float32Array.from(vertices), Indices: Uint32Array.from(indices), Height: height, Radius: radius,
    Box: [box[0], box[1], box[2], box[3], box[4], box[5]], Clusters: Float32Array.from(clusters), Sets: sets, ...wood, CrownArea: (CrownAreas.set(plant, crownArea), crownArea),
    LeafThrough: LeafThroughAt(plant, season),
    LeafUnder: [...plant.leafUnder, leaves.doubleSided ? 1 : 0] as [number, number, number, number],
    LeafRough: leaves.pbrMetallicRoughness.roughnessFactor,
  };
}

/**
 * Verdant's leaf bend (its bendLeafVertex, positions only; package/Verdant.d.ts InstanceSet): in template
 * space the centre line turns towards (bx, by, 0) by th radians per unit
 * along +z, a circular arc (a blade is 1 long, so th is its whole angle).
 */
function Bend(px: number, py: number, pz: number, bx: number, by: number, th: number): [number, number, number] {
  if (th < 1e-6)
    return [px, py, pz];
  const ph = th * pz, c = Math.cos(ph), s = Math.sin(ph);
  const h = px * bx + py * by, rx = px - h * bx, ry = py - h * by;
  const zP = s / th - h * s, hP = (1 - c) / th + h * c;
  return [rx + hP * bx, ry + hP * by, zP];
}

/**
 * A tree whole in `season`, as Verdant keeps it (see DetailedTree): its own
 * meshes as they are then, and its instances of templates (those there
 * then: grown to their size, the crop's bend added); the templates it uses
 * added to `templates` (once each, at their coarsest level of detail).
 * Leaves and needles are scaled up by `leafScale`, as in the pictures
 * (TreeSpecies.leafScale): true to size, a tree switching to 3D thinned
 * out as if into another season.
 */
/**
 * Each plant's picture clusters (see Merge): their centres (in the tree's
 * frame, as Verdant's instances are, without the crop's bend), and each's
 * place among those drawn (TreeMesh.Clusters; -1: not drawn). The same
 * all year, so the tree drawn whole sorts its leaves, twigs and own meshes
 * by them too: those of the clusters nearest the camera are drawn in 3D in
 * place of their pictures (NearTrees' near clusters).
 */
const pictureClusters = new WeakMap<Plant, { centres: number[][], drawn: Int32Array }>();

/** A plant's picture clusters (pictureClusters), worked out by Merge if it hasn't been yet. */
function PictureClustersOf(plant: Plant, season: number, leafScale: number, tint: number, trunkOrders: number) {
  if (!pictureClusters.has(plant))
    Merge(plant, season, leafScale, tint, trunkOrders, new Map());
  const { centres, drawn } = pictureClusters.get(plant)!;
  /** The drawn cluster nearest a point (as Merge's nearest), or -1. */
  return (x: number, y: number, z: number) => {
    let best = 0, bestDistance = Infinity;
    for (let c = 0; c < centres.length; c++) {
      const d = (x - centres[c][0]) ** 2 + (y - centres[c][1]) ** 2 + (z - centres[c][2]) ** 2;
      if (d < bestDistance) { bestDistance = d; best = c; }
    }
    return drawn[best];
  };
}

/** For each of a plant's own meshes (recordedMeshes), the tube point each vertex rides: see MeshTubePoints. */
const meshTubePoints = new WeakMap<Plant, Uint32Array[]>();

/**
 * The tube point that carries each vertex of a plant's own meshes (meshed
 * leaves, stalks) in the wind: Verdant gives them none (a mesh has only
 * weights for a sway from the plant's base), so each connected piece of a
 * mesh rides the tube point nearest to where it grows from (its vertices'
 * origins, or without them the vertex of it nearest the wood). A piece
 * whole, not vertex by vertex: its vertices on different points would be
 * moved apart. Worked out once a plant (the season moves nothing far).
 */
function MeshTubePoints(plant: Plant): Uint32Array[] {
  let found = meshTubePoints.get(plant);
  if (found)
    return found;
  const points = TubePositions(plant.tubes, 0), count = plant.tubes.pointCount;
  // The points in a grid of cells, and the nearest to a place: the cells round it, further out until one is found.
  const cell = 0.25, cells = new Map<string, number[]>();
  const at = (v: number) => Math.floor(v / cell);
  for (let q = 0; q < count; q++) {
    const key = `${at(points[q * 3])},${at(points[q * 3 + 1])},${at(points[q * 3 + 2])}`;
    const list = cells.get(key);
    if (list) list.push(q); else cells.set(key, [q]);
  }
  const nearest = (x: number, y: number, z: number): [number, number] => {
    let best = -1, least = Infinity;
    const cx = at(x), cy = at(y), cz = at(z);
    for (let reach = 1; reach <= 64; reach *= 2) {
      for (let i = cx - reach; i <= cx + reach; i++)
        for (let j = cy - reach; j <= cy + reach; j++)
          for (let k = cz - reach; k <= cz + reach; k++)
            for (const q of cells.get(`${i},${j},${k}`) ?? []) {
              const d = (points[q * 3] - x) ** 2 + (points[q * 3 + 1] - y) ** 2 + (points[q * 3 + 2] - z) ** 2;
              if (d < least) { least = d; best = q; }
            }
      // (One found within the cells searched whole: none outside them is nearer.)
      if (best >= 0 && least <= (reach * cell) ** 2)
        break;
    }
    return [best, least];
  };
  found = plant.recordedMeshes.map(({ mesh }) => {
    const out = new Uint32Array(mesh.vertexCount).fill(0xffffffff);
    if (!count)
      return out;
    // Its connected pieces (vertices its triangles join).
    const piece = Int32Array.from({ length: mesh.vertexCount }, (_, v) => v);
    const top = (v: number) => {
      while (piece[v] !== v)
        v = piece[v] = piece[piece[v]];
      return v;
    };
    for (let t = 0; t < mesh.index.length; t += 3) {
      const a = top(mesh.index[t]);
      piece[top(mesh.index[t + 1])] = a;
      piece[top(mesh.index[t + 2])] = a;
    }
    const from = mesh.origin ?? mesh.position, seen = new Map<string, [number, number]>();
    const best = new Map<number, [number, number]>();
    for (let v = 0; v < mesh.vertexCount; v++) {
      const key = `${from[v * 3]},${from[v * 3 + 1]},${from[v * 3 + 2]}`;
      let near = seen.get(key);
      if (!near)
        seen.set(key, near = nearest(from[v * 3], from[v * 3 + 1], from[v * 3 + 2]));
      const of = top(v), had = best.get(of);
      if (near[0] >= 0 && (!had || near[1] < had[1]))
        best.set(of, near);
    }
    for (let v = 0; v < mesh.vertexCount; v++)
      out[v] = best.get(top(v))?.[0] ?? 0xffffffff;
    return out;
  });
  meshTubePoints.set(plant, found);
  return found;
}

function Detailed(plant: Plant, season: number, tint: number, leafScale: number, trunkOrders: number, templates: Map<string, DetailedTemplate>): DetailedTree {
  const { seasonKeys } = plant;
  const crop = CropWeightAt(plant.cropLoad, season);
  const clusterOf = PictureClustersOf(plant, season, leafScale, tint, trunkOrders);
  // The wood as Verdant's tubes (the GPU builds them, with as many sides
  // as each needs: see NearTrees).
  // Its rig for the wind (Wind.ts), and with it which sway point carries each ring.
  const rig = plant.windRig ? BuildTreeWind(plant.tubes, plant.windRig, TubePositions(plant.tubes, crop), trunkOrders) : null;
  const wind = rig && rig.Count > 0 && rig.Count < 0xffff ? rig : null;
  const tubes = DecodeTubes(plant.tubes, crop, tint, TubeTolerance, 0, Infinity, wind?.Carrier);
  const vertices: number[] = [];
  /** Triangles by branch order (see DetailedTree.OrderCounts): the plant's own meshes (meshed leaves, stalks) all with the trunk's. */
  const byOrder: number[][] = [];
  // (And the sway point that carries each of their vertices in the wind + 1, and its limb's: as the sets' Carriers.)
  const meshCarriers: number[] = [], meshLimbCarriers: number[] = [];
  const rides = wind ? MeshTubePoints(plant) : null;
  for (const [m, { mesh }] of plant.recordedMeshes.entries()) {
    if (!mesh.vertexCount)
      continue;
    const base = vertices.length / TreeFloatsPerVertex, p = mesh.position, o = mesh.origin, load = crop && mesh.loadOffset;
    for (let v = 0; v < mesh.vertexCount; v++) {
      const q = rides ? rides[m][v] : 0xffffffff;
      meshCarriers.push(wind && q !== 0xffffffff ? wind.Carrier[q] + 1 : 0);
      meshLimbCarriers.push(wind && q !== 0xffffffff ? wind.LimbCarrier[q] + 1 : 0);
    }
    const sizes = mesh.timeline && Float32Array.from({ length: mesh.vertexCount }, (_, v) => TimelineAt(mesh.timeline!, v * 4, 'organ', season).size);
    for (let v = 0; v < mesh.vertexCount; v++) {
      const size = sizes && sizes[v] > 0 ? sizes[v] : 1;
      for (let a = 0; a < 3; a++) {
        const full = p[v * 3 + a];
        vertices.push((o ? o[v * 3 + a] + (full - o[v * 3 + a]) * size : full) + (load ? load[v * 3 + a] * crop : 0));
      }
      for (let c = 0; c < 3; c++)
        vertices.push(ColourAt(mesh, v, c, season, seasonKeys) * tint);
      vertices.push(mesh.ao ? mesh.ao[v] : 1);
    }
    for (let t = 0; t < mesh.index.length; t += 3) {
      const [i, j, k] = [mesh.index[t], mesh.index[t + 1], mesh.index[t + 2]];
      if (!sizes || (sizes[i] > 0 && sizes[j] > 0 && sizes[k] > 0))
        (byOrder[0] ??= []).push(base + i, base + j, base + k);
    }
  }
  // Each set's instances there now, where they are and how far they reach.
  const found: { set: InstanceSet, template: Template, kept: { j: number, size: number, ripeness: number, at: number[], reach: number, area: number, cluster: number }[], scale: number }[] = [];
  for (const set of plant.instanceSets) {
    const template = plant.templates.get(set.template);
    if (!template || set.litter)
      continue;
    if (!templates.has(set.template))
      templates.set(set.template, DetailedTemplateOf(template, season, plant));
    const scale = FoliageScale(template, leafScale);
    const reach = TemplateReach(template), area = TemplateArea(template);
    const { instances: I, timeline, loadOffset } = DecodeInstances(set), load = crop && loadOffset;
    const kept: typeof found[number]['kept'] = [];
    for (let j = 0; j < set.count; j++) {
      let size = 1, ripeness = 0;
      if (timeline && template.timeline)
        ({ size, ripeness } = TimelineAt(timeline, j * 4, template.timeline, season));
      if (size > 0) {
        const o = j * LeafInstanceStride;
        kept.push({
          j, size, ripeness, at: [0, 1, 2].map((a) => I[o + a] + (load ? load[j * 3 + a] * crop : 0)),
          reach: reach * Math.hypot(I[o + 3], I[o + 4], I[o + 5]) * Math.min(1, size) * scale,
          area: area * (Math.hypot(I[o + 3], I[o + 4], I[o + 5]) * Math.min(1, size) * scale) ** 2,
          // (Its picture's cluster: as Merge's, by where it grows without the crop's bend.)
          cluster: clusterOf(I[o], I[o + 1], I[o + 2]),
        });
      }
    }
    if (kept.length)
      found.push({ set, template, kept, scale });
  }
  // The crown split into parts (LeafChunks), each instance in one: each
  // picture cluster's in ChunksACluster of their own (so a cluster's can be
  // drawn in 3D in place of its picture), those in none after them.
  const all = found.flatMap(({ kept }) => kept);
  const chunkOf = new Map<object, number>();
  const chunkClusters = new Uint8Array(LeafChunks).fill(NoCluster);
  for (let cluster = -1; cluster < MaxClusters; cluster++) {
    const block = cluster < 0 ? MaxClusters : cluster, mine = all.filter((k) => k.cluster === cluster);
    if (!mine.length)
      continue;
    Partition(mine, 0, mine.length, block * ChunksACluster, ChunksACluster, chunkOf);
    if (cluster >= 0)
      chunkClusters.fill(cluster, block * ChunksACluster, (block + 1) * ChunksACluster);
  }
  const chunks = new Float32Array(LeafChunks * 4), chunkSpread = new Float32Array(LeafChunks);
  const low = Array.from({ length: LeafChunks }, () => [Infinity, Infinity, Infinity]);
  const high = Array.from({ length: LeafChunks }, () => [-Infinity, -Infinity, -Infinity]);
  for (const k of all) {
    const c = chunkOf.get(k)!;
    for (let a = 0; a < 3; a++) {
      low[c][a] = Math.min(low[c][a], k.at[a]);
      high[c][a] = Math.max(high[c][a], k.at[a]);
    }
  }
  chunks.fill(-1);
  for (let c = 0; c < LeafChunks; c++)
    if (low[c][0] <= high[c][0])
      chunks.set([0, 1, 2].map((a) => (low[c][a] + high[c][a]) / 2), c * 4);
  for (const k of all) {
    const c = chunkOf.get(k)!, o = c * 4;
    const far = Math.hypot(k.at[0] - chunks[o], k.at[1] - chunks[o + 1], k.at[2] - chunks[o + 2]);
    chunks[o + 3] = Math.max(chunks[o + 3], far + k.reach * ThinGrowth);
    chunkSpread[c] = Math.max(chunkSpread[c], far);
  }
  const sets: DetailedTree['Sets'] = [];
  for (const { set, template, kept, scale } of found) {
    const reach = TemplateReach(template);
    // Verdant's instances as they are (see DetailedInstanceBytes): their
    // positions encoded again over a box that holds them with the crop's
    // bend, and the season's size and ripeness and the bend in the bytes
    // the game doesn't draw (wind, order). Sorted by band (their rank:
    // ThinBands) and part of the crown.
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (const { at } of kept)
      for (let a = 0; a < 3; a++) {
        min[a] = Math.min(min[a], at[a]);
        max[a] = Math.max(max[a], at[a]);
      }
    const range = [0, 1, 2].map((a) => max[a] - min[a]);
    const codes = kept.map(({ at }) => [0, 1, 2].map((a) => range[a] > 0 ? Math.round((at[a] - min[a]) / range[a] * 65535) : 0));
    const ranks = codes.map((code) => DetailedRank(code[0], code[1], code[2]));
    const slots = kept.map((k, i) => ThinBands.findIndex((top) => ranks[i] < top) * LeafChunks + chunkOf.get(k)!);
    // (In each slot by rank, so those a part keeps are its first so many: see NearTrees' detailedRuns.)
    const order = kept.map((_, i) => i).sort((a, b) => slots[a] - slots[b] || ranks[a] - ranks[b] || a - b);
    const ranges = new Uint32Array(ThinBands.length * LeafChunks + 1);
    for (const slot of slots)
      ranges[slot + 1]++;
    for (let r = 1; r < ranges.length; r++)
      ranges[r] += ranges[r - 1];
    const out = new Uint8Array(kept.length * DetailedInstanceBytes), view = new DataView(out.buffer);
    const carriers = new Uint16Array(kept.length), limbCarriers = new Uint16Array(kept.length), attached = wind && set.attachPoint;
    const bend = set.bend;
    order.forEach((k, i) => {
      const { j, size, ripeness } = kept[k];
      if (attached && attached[j] !== 0xffffffff) {
        carriers[i] = wind.Carrier[attached[j]] + 1;
        limbCarriers[i] = wind.LimbCarrier[attached[j]] + 1;
      }
      const b = i * DetailedInstanceBytes;
      out.set(set.instances.subarray(j * 24, j * 24 + 24), b);
      for (let a = 0; a < 3; a++)
        view.setUint16(b + a * 2, codes[k][a], true);
      out[b + 18] = Math.round(Math.min(1, size) * 255);
      out[b + 19] = Math.round(Math.min(1, Math.max(0, ripeness)) * 255);
      if (bend)
        out.set(bend.subarray(j * 4, j * 4 + 4), b + 20);
      else
        out.fill(0, b + 20, b + 24);
    });
    sets.push({
      Template: set.template, Instances: out, Carriers: carriers, LimbCarriers: limbCarriers, Count: kept.length, Ranges: ranges,
      Decode: {
        positionMin: [min[0], min[1], min[2]], positionRange: [range[0], range[1], range[2]], colorRange: [...set.colorRange],
        scale, bendMax: bend ? set.bendMax ?? 0 : 0, normalUp: set.normalUp ?? 0,
        leafSize: kept.reduce((sum, k) => sum + k.reach, 0) / Math.max(1, kept.length) * (reach > 0 && template.lodKind === 'rows' && template.lodSize ? Math.min(1, template.lodSize / reach) : 1),
      },
    });
  }
  // The wood's triangles by order, and within each by part of the crown
  // (its own, DetailedChunks of them, by where the triangles are).
  const triangles: { at: number[], order: number, first: number }[] = [];
  byOrder.forEach((list, order) => {
    for (let t = 0; t < (list?.length ?? 0); t += 3) {
      const at = [0, 1, 2].map((a) => (vertices[list[t] * TreeFloatsPerVertex + a] + vertices[list[t + 1] * TreeFloatsPerVertex + a] + vertices[list[t + 2] * TreeFloatsPerVertex + a]) / 3);
      triangles.push({ at, order, first: t });
    }
  });
  // (The parts of the crown from the tubes' segments too.)
  const woodChunkOf = new Map<object, number>();
  const pieces: { at: number[] }[] = [...triangles, ...tubes.Segments];
  Partition(pieces, 0, pieces.length, 0, DetailedChunks, woodChunkOf);
  const woodChunks = new Float32Array(DetailedChunks * 4).fill(-1);
  const woodLow = Array.from({ length: DetailedChunks }, () => [Infinity, Infinity, Infinity]);
  const woodHigh = Array.from({ length: DetailedChunks }, () => [-Infinity, -Infinity, -Infinity]);
  for (const triangle of triangles) {
    const c = woodChunkOf.get(triangle)!;
    for (let a = 0; a < 3; a++) {
      woodLow[c][a] = Math.min(woodLow[c][a], triangle.at[a]);
      woodHigh[c][a] = Math.max(woodHigh[c][a], triangle.at[a]);
    }
  }
  for (const segment of tubes.Segments) {
    const c = woodChunkOf.get(segment)!;
    for (let a = 0; a < 3; a++) {
      woodLow[c][a] = Math.min(woodLow[c][a], segment.at[a]);
      woodHigh[c][a] = Math.max(woodHigh[c][a], segment.at[a]);
    }
  }
  for (let c = 0; c < DetailedChunks; c++)
    if (woodLow[c][0] <= woodHigh[c][0])
      woodChunks.set([0, 1, 2].map((a) => (woodLow[c][a] + woodHigh[c][a]) / 2), c * 4);
  for (const triangle of triangles) {
    const c = woodChunkOf.get(triangle)!, o = c * 4, list = byOrder[triangle.order];
    for (let k = 0; k < 3; k++) {
      const v = list[triangle.first + k] * TreeFloatsPerVertex;
      woodChunks[o + 3] = Math.max(woodChunks[o + 3], Math.hypot(vertices[v] - woodChunks[o], vertices[v + 1] - woodChunks[o + 1], vertices[v + 2] - woodChunks[o + 2]));
    }
  }
  // (A segment reaches half its length and its radius from its middle: within a few centimetres for twigs.)
  for (const segment of tubes.Segments) {
    const o = woodChunkOf.get(segment)! * 4;
    woodChunks[o + 3] = Math.max(woodChunks[o + 3], Math.hypot(segment.at[0] - woodChunks[o], segment.at[1] - woodChunks[o + 1], segment.at[2] - woodChunks[o + 2]) + 0.2 + segment.radius);
  }
  // The tubes' segments and tips sorted by order and part of the crown (a
  // tip in its tube's last segment's part), as the mesh's triangles: each
  // a run, thickest first (so the thinnest can be left off its end); with
  // the thickest radius in each.
  // (Not by spreading them into Math.max: a tree has more segments than a call takes arguments.)
  const tubeOrders = tubes.Segments.reduce((most, segment) => Math.max(most, segment.order + 1), 0);
  const tubeSlot = (order: number, chunk: number) => order * DetailedChunks + chunk;
  const tipChunk = new Map<number, number>();
  tubes.Segments.forEach((segment) => tipChunk.set(segment.ring + 1, woodChunkOf.get(segment)!));
  const sorted = <T extends { order: number, radius: number }>(list: T[], slot: (item: T) => number, ring: (item: T) => number) => {
    const ranges = new Uint32Array(tubeOrders * DetailedChunks + 1);
    const order = list.slice().sort((a, b) => slot(a) - slot(b) || b.radius - a.radius);
    order.forEach((item) => ranges[slot(item) + 1]++);
    for (let r = 1; r < ranges.length; r++)
      ranges[r] += ranges[r - 1];
    return { rings: Uint32Array.from(order, ring), ranges, radii: Float32Array.from(order, (item) => item.radius) };
  };
  const segmentsSorted = sorted(tubes.Segments, (segment) => tubeSlot(segment.order, woodChunkOf.get(segment)!), (segment) => segment.ring);
  const tips = tubes.Tips.filter((tip) => tipChunk.has(tip.ring & 0x7fffffff) && tip.order < tubeOrders);
  const tipsSorted = sorted(tips, (tip) => tubeSlot(tip.order, tipChunk.get(tip.ring & 0x7fffffff)!), (tip) => tip.ring);
  const tubeRadii = new Float32Array(tubeOrders * DetailedChunks);
  for (const segment of tubes.Segments) {
    const slot = tubeSlot(segment.order, woodChunkOf.get(segment)!);
    tubeRadii[slot] = Math.max(tubeRadii[slot], segment.radius);
  }
  const slotOf = (triangle: typeof triangles[number]) => triangle.order * DetailedChunks + woodChunkOf.get(triangle)!;
  triangles.sort((a, b) => slotOf(a) - slotOf(b));
  const woodRanges = new Uint32Array(byOrder.length * DetailedChunks + 1);
  const indices: number[] = [];
  for (const triangle of triangles) {
    const list = byOrder[triangle.order];
    indices.push(list[triangle.first], list[triangle.first + 1], list[triangle.first + 2]);
    woodRanges[slotOf(triangle) + 1] += 3;
  }
  for (let r = 1; r < woodRanges.length; r++)
    woodRanges[r] += woodRanges[r - 1];
  const orderCounts = byOrder.map((_, order) => woodRanges[(order + 1) * DetailedChunks]);
  // What else is in each picture cluster (see DetailedTree.ChunkClusters), as
  // Merge puts it there: the own meshes' triangles by where they are, and
  // the finer branches (but for the stretches thick enough to be wood of
  // their own: as Merge's inWood) by their segments' middles, each tip
  // with its segment. (Thickest first in each, as the others.)
  const byCluster = <T>(list: T[], cluster: (item: T) => number, radius: (item: T) => number) => {
    const order = list.map((item) => ({ item, cluster: cluster(item), radius: radius(item) })).filter((entry) => entry.cluster >= 0)
      .sort((a, b) => a.cluster - b.cluster || b.radius - a.radius);
    const ranges = new Uint32Array(MaxClusters + 1);
    order.forEach((entry) => ranges[entry.cluster + 1]++);
    for (let r = 1; r < ranges.length; r++)
      ranges[r] += ranges[r - 1];
    return { order, ranges };
  };
  const ownByCluster = byCluster(triangles, (triangle) => clusterOf(triangle.at[0], triangle.at[1], triangle.at[2]), () => 0);
  const clusterIndices = new Uint32Array(ownByCluster.order.length * 3);
  ownByCluster.order.forEach(({ item }, t) => clusterIndices.set(byOrder[item.order].slice(item.first, item.first + 3), t * 3));
  const twigClusterOf = new Map<number, number>();
  const twigSegments = byCluster(tubes.Segments.filter((segment) => !(segment.order <= trunkOrders || segment.radius >= BranchRadius)), (segment) => {
    const cluster = clusterOf(segment.at[0], segment.at[1], segment.at[2]);
    twigClusterOf.set(segment.ring + 1, cluster);
    return cluster;
  }, (segment) => segment.radius);
  const twigTips = byCluster(tips, (tip) => twigClusterOf.get(tip.ring & 0x7fffffff) ?? -1, (tip) => tip.radius);
  const joined = <A extends Uint32Array | Float32Array>(first: A, more: ArrayLike<number>): A => {
    const out = new (first.constructor as { new(length: number): A })(first.length + more.length);
    out.set(first);
    out.set(more, first.length);
    return out;
  };
  const after = (ranges: Uint32Array, first: number) => ranges.map((r) => r + first);
  return {
    Vertices: Float32Array.from(vertices), Indices: Uint32Array.from(indices), Carriers: Uint16Array.from(meshCarriers), LimbCarriers: Uint16Array.from(meshLimbCarriers), OrderCounts: orderCounts, WoodChunks: woodChunks, WoodRanges: woodRanges, Sets: sets, Chunks: chunks, ChunkSpread: chunkSpread,
    Shade: ShadeOf(all, tubes), SeasonKeys: [...seasonKeys], Tint: tint,
    TubeRings: tubes.Rings, Wind: wind && { Data: wind.Data, Count: wind.Count, Limbs: wind.Limbs, Reach: wind.Reach, ReferenceSpeed: wind.ReferenceSpeed },
    TubeSegments: joined(segmentsSorted.rings, twigSegments.order.map(({ item }) => item.ring)), TubeRanges: segmentsSorted.ranges,
    TubeTips: joined(tipsSorted.rings, twigTips.order.map(({ item }) => item.ring)), TipRanges: tipsSorted.ranges, TubeRadii: tubeRadii,
    SegmentRadii: joined(segmentsSorted.radii, twigSegments.order.map(({ radius }) => radius)), TipRadii: joined(tipsSorted.radii, twigTips.order.map(({ radius }) => radius)),
    ChunkClusters: chunkClusters, ClusterIndices: clusterIndices, ClusterIndexRanges: ownByCluster.ranges.map((r) => r * 3),
    ClusterSegmentRanges: after(twigSegments.ranges, segmentsSorted.rings.length), ClusterTipRanges: after(twigTips.ranges, tipsSorted.rings.length),
    TrunkOrders: trunkOrders, ProfileSides: ProfileSides(plant.tubes), ...(({ rib, pad }) => ({ Rib: rib, Pad: pad }))(CrossSection(plant.tubes)),
  };
}

/**
 * Splits items[from, to) into `count` parts of about the same number (a
 * power of two), each time across the widest way of those left, and
 * numbers them from `first`: parts next to each other in space mostly
 * next to each other in number.
 */
function Partition(items: { at: number[] }[], from: number, to: number, first: number, count: number, into: Map<object, number>) {
  if (count <= 1 || to - from <= 1) {
    for (let i = from; i < to; i++)
      into.set(items[i], first);
    return;
  }
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = from; i < to; i++)
    for (let a = 0; a < 3; a++) {
      lo[a] = Math.min(lo[a], items[i].at[a]);
      hi[a] = Math.max(hi[a], items[i].at[a]);
    }
  const axis = [0, 1, 2].reduce((best, a) => hi[a] - lo[a] > hi[best] - lo[best] ? a : best, 0);
  const part = items.slice(from, to).sort((p, q) => p.at[axis] - q.at[axis]);
  part.forEach((item, i) => items[from + i] = item);
  const middle = (from + to) >> 1;
  Partition(items, from, middle, first, count / 2, into);
  Partition(items, middle, to, first + count / 2, count / 2, into);
}

/**
 * Verdant's litter (InstanceSet.litter: growth.leafLitterYears, fruit.groundYears): the
 * fallen leaves and fruit lying on the ground under a plant, as sets of their own: about
 * 650k under a full-grown oak, too many to draw one by one. No part of a crown: left out of
 * the trees (their clusters and pictures, the cards, the trees drawn whole) and the herbs.
 */

/**
 * How much a template's copies are scaled (TreeSpecies.leafScale, fewer and bigger
 * leaves on Low): leaves and needles (a needle shoot with its stem too). Not twig
 * clusters (rigid, already full), and not Verdant's buds and leaf scars, needles-kind
 * templates all of wood.
 */
function FoliageScale(template: Template, leafScale: number) {
  return (template.kind === 'leaf' || template.kind === 'needles') && template.parts.some((part) => part.material === 'leaves') ? leafScale : 1;
}

/**
 * The level a part of a tree drawn whole takes: its coarsest (a level is
 * null where it wouldn't be coarser), but of a flower or fruit no coarser
 * than its hull. Verdant's level after the hull is an octahedron, for one
 * under four pixels across, and these trees are the ones beside the player.
 */
function WholeLevel(template: Template, part: Template['parts'][number]) {
  const lods = template.lodKind === 'hull' ? part.lods.slice(0, 2) : part.lods;
  return [...lods].reverse().find((lod): lod is MeshStream => !!lod && lod.vertexCount > 0);
}

/** How far a template's parts, as drawn whole, reach from its origin (before its instance's scale). */
/**
 * The area a template shows to a ray from any side, on average: half its
 * triangles' (a sheet's, from either side; its instance's size squared
 * times it is an instance's).
 */
function TemplateArea(template: Template) {
  let area = 0;
  for (const part of template.parts) {
    const mesh = WholeLevel(template, part);
    if (!mesh)
      continue;
    const p = mesh.position;
    for (let t = 0; t + 2 < mesh.index.length; t += 3) {
      const a = mesh.index[t] * 3, b = mesh.index[t + 1] * 3, c = mesh.index[t + 2] * 3;
      const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
      area += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 4;
    }
  }
  return area;
}

/** Directions a template's shadow is taken along (TemplateShadow): its axes and the diagonals between them (one of each opposite pair: a shadow's the same from either side). */
const ShadowDirections = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 1, 1], [-1, 1, 1], [1, -1, 1], [1, 1, -1]].map((d) => d.map((x) => x / Math.hypot(...d)));
/** Cells a side of the grid a template's shadow is gathered on (TemplateShadow). */
const ShadowCells = 24;

/**
 * The shadow a template casts, on average over the directions round it
 * (ShadowDirections), square metres at its instance's size 1: all its
 * parts at their finest, wood and leaves, as they hide each other. Each
 * triangle as seen along a direction is cut to the cells of a grid across
 * the template it lies in (ClippedArea), and in each cell the triangles
 * there cover it as leaves fall over each other at random (each its share
 * of the cell, 1 - the product of what each leaves open), so a leaf
 * thinner than a cell (a needle) still counts, and leaves on top of each
 * other (a twig cluster's, a needle's own sides) don't count twice. For the light through a crown
 * (TreeMesh.CrownArea): what its triangles' area alone (TemplateArea) makes
 * of a dense twig cluster is far more than it hides.
 */
function TemplateShadow(template: Template) {
  const meshes = template.parts.map((part) => part.lods.find((lod): lod is MeshStream => !!lod && lod.vertexCount > 0)).filter((mesh) => !!mesh);
  if (!meshes.length)
    return 0;
  let total = 0;
  const cells = new Float64Array(ShadowCells * ShadowCells);
  for (const d of ShadowDirections) {
    // Two axes square to the direction, and everything's place along them.
    const a = Math.abs(d[0]) < 0.9 ? [0, d[2], -d[1]] : [-d[2], 0, d[0]], al = Math.hypot(a[0], a[1], a[2]);
    for (let k = 0; k < 3; k++) a[k] /= al;
    const b = [d[1] * a[2] - d[2] * a[1], d[2] * a[0] - d[0] * a[2], d[0] * a[1] - d[1] * a[0]];
    const flat = meshes.map((mesh) => {
      const p = mesh.position, out = new Float64Array(mesh.vertexCount * 2);
      for (let v = 0; v < mesh.vertexCount; v++) {
        out[v * 2] = p[v * 3] * a[0] + p[v * 3 + 1] * a[1] + p[v * 3 + 2] * a[2];
        out[v * 2 + 1] = p[v * 3] * b[0] + p[v * 3 + 1] * b[1] + p[v * 3 + 2] * b[2];
      }
      return out;
    });
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const f of flat)
      for (let v = 0; v < f.length; v += 2) {
        x0 = Math.min(x0, f[v]); x1 = Math.max(x1, f[v]);
        y0 = Math.min(y0, f[v + 1]); y1 = Math.max(y1, f[v + 1]);
      }
    const cell = Math.max(x1 - x0, y1 - y0, 1e-6) / ShadowCells, cellArea = cell * cell;
    cells.fill(0);
    const at = (x: number, lo: number) => Math.min(ShadowCells - 1, Math.max(0, Math.floor((x - lo) / cell)));
    meshes.forEach((mesh, m) => {
      const f = flat[m], index = mesh.index;
      for (let t = 0; t + 2 < index.length; t += 3) {
        const i = index[t] * 2, j = index[t + 1] * 2, k = index[t + 2] * 2;
        const area = Math.abs((f[j] - f[i]) * (f[k + 1] - f[i + 1]) - (f[k] - f[i]) * (f[j + 1] - f[i + 1])) / 2;
        if (!(area > 0))
          continue;
        const ci0 = at(Math.min(f[i], f[j], f[k]), x0), ci1 = at(Math.max(f[i], f[j], f[k]), x0);
        const cj0 = at(Math.min(f[i + 1], f[j + 1], f[k + 1]), y0), cj1 = at(Math.max(f[i + 1], f[j + 1], f[k + 1]), y0);
        const triangle = [f[i], f[i + 1], f[j], f[j + 1], f[k], f[k + 1]];
        for (let cj = cj0; cj <= cj1; cj++)
          for (let ci = ci0; ci <= ci1; ci++) {
            const inside = ci0 === ci1 && cj0 === cj1 ? area : ClippedArea(triangle, x0 + ci * cell, y0 + cj * cell, cell);
            // (What it leaves open of the cell, as a log: one it covers whole is covered whatever else is there.)
            if (inside > 0)
              cells[cj * ShadowCells + ci] += Math.log(Math.max(1e-9, 1 - Math.min(1, inside / cellArea)));
          }
      }
    });
    for (const c of cells)
      total += cellArea * (1 - Math.exp(c));
  }
  return total / ShadowDirections.length;
}

/** The area of a triangle (x, y three times) inside the square from (x0, y0), `side` a side: the triangle cut to each of its edges in turn. */
function ClippedArea(triangle: number[], x0: number, y0: number, side: number) {
  let poly = triangle;
  const cut = (inside: (x: number, y: number) => number) => {
    const out: number[] = [];
    for (let v = 0; v < poly.length; v += 2) {
      const w = (v + 2) % poly.length;
      const ax = poly[v], ay = poly[v + 1], bx = poly[w], by = poly[w + 1], da = inside(ax, ay), db = inside(bx, by);
      if (da >= 0)
        out.push(ax, ay);
      if ((da >= 0) !== (db >= 0)) {
        const t = da / (da - db);
        out.push(ax + (bx - ax) * t, ay + (by - ay) * t);
      }
    }
    poly = out;
  };
  cut((x) => x - x0);
  cut((x) => x0 + side - x);
  cut((_, y) => y - y0);
  cut((_, y) => y0 + side - y);
  let twice = 0;
  for (let v = 0; v < poly.length; v += 2) {
    const w = (v + 2) % poly.length;
    twice += poly[v] * poly[w + 1] - poly[w] * poly[v + 1];
  }
  return Math.abs(twice) / 2;
}

/**
 * What a tree has in the way of the sun (TreeShade): its leaves' and the
 * rest of its instances' areas and its wood's (a tube's segment: its
 * length by its width, pi / 4 of it seen from any side on average), each
 * shared among the cells round where it is.
 */
function ShadeOf(leaves: { at: number[], reach: number, area: number }[], tubes: { Rings: Float32Array, Segments: TubePiece[] }): TreeShade {
  const N = ShadeCells, min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  const pieces: { at: ArrayLike<number>, area: number }[] = leaves.slice();
  for (const leaf of leaves)
    for (let a = 0; a < 3; a++) {
      min[a] = Math.min(min[a], leaf.at[a] - leaf.reach);
      max[a] = Math.max(max[a], leaf.at[a] + leaf.reach);
    }
  for (const segment of tubes.Segments) {
    // (Its two rings' places: each ring's first texel.)
    const a = segment.ring * TubeTexels * 4, b = a + TubeTexels * 4, R = tubes.Rings;
    const length = Math.hypot(R[b] - R[a], R[b + 1] - R[a + 1], R[b + 2] - R[a + 2]);
    pieces.push({ at: segment.at, area: length * 2 * segment.radius * Math.PI / 4 });
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k], segment.at[k] - segment.radius);
      max[k] = Math.max(max[k], segment.at[k] + segment.radius);
    }
  }
  const area = new Float32Array(N * N * N);
  if (!pieces.length)
    return { Min: [0, 0, 0], Size: [1, 1, 1], Area: area };
  const size = [0, 1, 2].map((a) => Math.max(max[a] - min[a], 1e-3));
  for (const piece of pieces) {
    // (Among the eight cells whose middles are round it.)
    const c = [0, 1, 2].map((a) => Math.min(N - 1, Math.max(0, (piece.at[a] - min[a]) / size[a] * N - 0.5)));
    const i = c.map(Math.floor), f = c.map((v, a) => v - i[a]);
    for (let n = 0; n < 8; n++) {
      const x = Math.min(N - 1, i[0] + (n & 1)), y = Math.min(N - 1, i[1] + (n >> 1 & 1)), z = Math.min(N - 1, i[2] + (n >> 2));
      area[x + N * (y + N * z)] += piece.area * (n & 1 ? f[0] : 1 - f[0]) * (n & 2 ? f[1] : 1 - f[1]) * (n & 4 ? f[2] : 1 - f[2]);
    }
  }
  return { Min: [min[0], min[1], min[2]], Size: [size[0], size[1], size[2]], Area: area };
}

function TemplateReach(template: Template) {
  let reach = 0;
  for (const part of template.parts) {
    const mesh = WholeLevel(template, part);
    if (mesh)
      for (let v = 0; v < mesh.position.length; v += 3)
        reach = Math.max(reach, Math.hypot(mesh.position[v], mesh.position[v + 1], mesh.position[v + 2]));
  }
  return reach;
}

/** An sRGB channel (the meshes' colours: VerdantGenerator's ToSrgb) back to linear. */
const FromSrgb = (c: number) => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;

const throughs = new WeakMap<Plant, Map<number, [number, number, number]>>();
/**
 * The light through the plant's leaves in `season` (its glTF diffuse
 * transmission: factor × colour, linear). Verdant works it out as the
 * leaves' albedo at the season they're grown for times a ratio
 * (LeafTransmittance), so a red maple glows red against the sun and an
 * autumn crown orange; but the game grows each plant once, at GrowSeason,
 * and shows it in every season. So: the grown plant's, times its leaves'
 * albedo now over then (each channel, linear, over all its leaves), as
 * Verdant would have it grown for now. Given outright (leafTransmittance),
 * it's the same all year.
 */
function LeafThroughAt(plant: Plant, season: number): [number, number, number] {
  const through = plant.materials.leaves.extensions?.KHR_materials_diffuse_transmission;
  const grown = (through?.diffuseTransmissionColorFactor ?? [1, 1, 1]).map((c) => c * (through?.diffuseTransmissionFactor ?? 0)) as [number, number, number];
  if (plant.leafThroughGiven || !through)
    return grown;
  let byPlant = throughs.get(plant);
  if (!byPlant)
    throughs.set(plant, byPlant = new Map());
  const known = byPlant.get(season);
  if (known)
    return known;
  const now = [0, 0, 0], then = [0, 0, 0];
  const add = (mesh: MeshStream | null | undefined) => {
    if (!mesh || !mesh.color)
      return;
    for (let v = 0; v < mesh.vertexCount; v++)
      for (let c = 0; c < 3; c++) {
        now[c] += FromSrgb(ColourAt(mesh, v, c, season, plant.seasonKeys));
        then[c] += FromSrgb(ColourAt(mesh, v, c, GrowSeason, plant.seasonKeys));
      }
  };
  for (const template of plant.templates.values())
    for (const part of template.parts)
      if (part.material === 'leaves')
        add([...part.lods].reverse().find((lod): lod is MeshStream => !!lod && lod.vertexCount > 0));
  for (const { material, mesh } of plant.recordedMeshes)
    if (material === 'leaves')
      add(mesh);
  const at = grown.map((g, c) => then[c] > 1e-9 ? Math.min(1, g * now[c] / then[c]) : g) as [number, number, number];
  byPlant.set(season, at);
  return at;
}

/**
 * A template for drawing whole (DetailedTemplate) in `season`: each part at
 * its coarsest level of detail, without the triangles that aren't there
 * then (by its vertices' own timelines, as the shader reads them: a
 * conifer's pollen cones, shed for most of the year, are half a twig
 * cluster's vertices).
 */
function DetailedTemplateOf(template: Template, season: number, plant: Plant): DetailedTemplate {
  // The leaves' material: the light through a leaf (in the season), and its underside.
  const leaves = plant.materials.leaves;
  const leafThrough = LeafThroughAt(plant, season);
  const leafUnder: [number, number, number, number] = [...plant.leafUnder, leaves.doubleSided ? 1 : 0];
  const fruit = template.timeline === 'fruit';
  const parts: DetailedTemplate['Parts'] = [];
  type Level = Omit<DetailedTemplate['Parts'][number], 'Finer' | 'Rows'>;
  const levelOf = (part: Template['parts'][number], mesh: MeshStream): Level | undefined => {
    // The triangles there in the season (all three corners: the shader no
    // longer reads timelines), and the vertices they use, renumbered.
    const timeline = mesh.timeline;
    const ramp = (a: number, b: number) => b <= a ? (season >= a ? 1 : 0) : Math.min(1, Math.max(0, (season - a) / (b - a)));
    const there = (v: number) => !timeline || (season < timeline[v * 4 + 2] ? ramp(timeline[v * 4], timeline[v * 4 + 1]) : 1 - ramp(timeline[v * 4 + 2], timeline[v * 4 + 3])) > 0;
    const kept: number[] = [], renumbered = new Map<number, number>(), triangles: number[] = [];
    for (let t = 0; t + 2 < mesh.index.length; t += 3) {
      const corners = [mesh.index[t], mesh.index[t + 1], mesh.index[t + 2]];
      if (!corners.every(there))
        continue;
      for (const v of corners) {
        if (!renumbered.has(v)) {
          renumbered.set(v, kept.length);
          kept.push(v);
        }
        triangles.push(renumbered.get(v)!);
      }
    }
    if (!triangles.length)
      return undefined;
    const grey = new Float32Array(mesh.vertexCount * 3).fill(0.3);
    const first = mesh.color ?? grey, second = mesh.color2 ?? first, third = fruit ? second : mesh.color3 ?? second;
    const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
    let colorMax = 1e-6;
    for (const v of kept)
      for (let a = 0; a < 3; a++) {
        low[a] = Math.min(low[a], mesh.position[v * 3 + a]);
        high[a] = Math.max(high[a], mesh.position[v * 3 + a]);
        colorMax = Math.max(colorMax, first[v * 3 + a], second[v * 3 + a], third[v * 3 + a]);
      }
    const range = high.map((h, a) => Math.max(h - low[a], 1e-9));
    const vertices = new ArrayBuffer(kept.length * DetailedTemplateBytes), view = new DataView(vertices);
    kept.forEach((v, n) => {
      const o = n * DetailedTemplateBytes;
      for (let a = 0; a < 3; a++) {
        view.setUint16(o + a * 2, Math.round((mesh.position[v * 3 + a] - low[a]) / range[a] * 65535), true);
        [first, second, third].forEach((colours, c) => view.setUint8(o + 8 + c * 4 + a, Math.round(Math.max(0, colours[v * 3 + a]) / colorMax * 255)));
      }
      view.setUint16(o + 6, Math.round(Math.min(1, Math.max(0, mesh.ao ? mesh.ao[v] : 1)) * 65535), true);
      // The normal, folded onto an octahedron (as Verdant's TemplateMesh.normal), in the first two colours' spare bytes.
      const nx = mesh.normal[v * 3], ny = mesh.normal[v * 3 + 1], nz = mesh.normal[v * 3 + 2], sum = Math.abs(nx) + Math.abs(ny) + Math.abs(nz) || 1;
      let ex = nx / sum, ey = ny / sum;
      if (nz < 0)
        [ex, ey] = [(1 - Math.abs(ey)) * (ex >= 0 ? 1 : -1), (1 - Math.abs(ex)) * (ey >= 0 ? 1 : -1)];
      view.setUint8(o + 11, Math.round((ex * 0.5 + 0.5) * 255));
      view.setUint8(o + 15, Math.round((ey * 0.5 + 0.5) * 255));
    });
    return {
      Vertices: new Uint8Array(vertices), Indices: kept.length > 0x10000 ? Uint32Array.from(triangles) : Uint16Array.from(triangles),
      PositionMin: low as [number, number, number], PositionRange: range as [number, number, number], ColorMax: colorMax,
      Through: part.material === 'leaves' ? leafThrough : [0, 0, 0], Under: part.material === 'leaves' ? leafUnder : [1, 1, 1, 0], Rough: part.material === 'leaves' ? leaves.pbrMetallicRoughness.roughnessFactor : 0, Leaf: part.material === 'leaves',
    };
  };
  for (const part of template.parts) {
    const mesh = WholeLevel(template, part), coarsest = mesh && levelOf(part, mesh);
    if (!mesh || !coarsest)
      continue;
    // A template of blades: its finer levels too, each with its rows (Verdant's Template.lodRows; 0, all its rows: no number is as many).
    const rows = template.lodKind === 'rows' ? template.lodRows : undefined, last = part.lods.lastIndexOf(mesh);
    const finer: DetailedTemplate['Parts'][number]['Finer'] = [];
    if (rows)
      for (let l = 0; l < last; l++) {
        const lod = part.lods[l], level = lod && lod.vertexCount > 0 ? levelOf(part, lod) : undefined;
        if (level)
          finer.push({ ...level, Rows: rows[l] || Infinity });
      }
    parts.push({ ...coarsest, Rows: rows ? rows[last] || Infinity : Infinity, Finer: finer });
  }
  return { Id: template.id, Fruit: fruit, Parts: parts };
}
