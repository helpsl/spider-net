import { UploadBufferAsync } from "../CardAtlas";
import GetUniformLocation from "../../utils/GetUniformLocation";
import { BindTreeInstances, TreeFloatsPerVertex, TreeInstanceFloats, TwigSides, type TreeMesh, type TreeTemplate, type TreeTubes } from "./TreeTypes";
import { TipBands, TubeGrid, UploadRings } from "./Tubes";

/**
 * A tree (TreeMesh) on the GPU, for rendering pictures of it (TreeCards'
 * and NearTrees' bakes): its own meshes, and its copies of templates drawn
 * instanced (TreeInstanceGLSL), each template's mesh uploaded once
 * (UploadTreeTemplates) for every tree that uses it.
 */
export interface TreeOnGPU {
  own: WebGLVertexArrayObject;
  tubes: TubesOnGPU;
  sets: { array: WebGLVertexArrayObject, instances: WebGLBuffer, indexCount: number, count: number, runs: Uint32Array, leaf: boolean, normalUp: number, reach: number }[];
  buffers: WebGLBuffer[];
}

/** The template parts' meshes (TreeTemplate), by id. */
export type TemplatesOnGPU = Map<string, { vertices: WebGLBuffer, indices: WebGLBuffer, indexCount: number }>;

/** Vertex array locations 0 to 2 at `vertices` (TreeFloatsPerVertex: position, colour, ambient occlusion), with `indices`; in the bound vertex array. */
function bindVertices(gl: WebGL2RenderingContext, vertices: WebGLBuffer, indices: WebGLBuffer) {
  gl.bindBuffer(gl.ARRAY_BUFFER, vertices);
  const stride = TreeFloatsPerVertex * 4;
  [[0, 3, 0], [1, 3, 3], [2, 1, 6]].forEach(([location, size, offset]) => {
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, size, gl.FLOAT, false, stride, offset * 4);
  });
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
}

/** Uploads template parts (adding to `into` those not in it yet). */
export async function UploadTreeTemplates(gl: WebGL2RenderingContext, templates: TreeTemplate[], into: TemplatesOnGPU = new Map()) {
  for (const template of templates)
    if (!into.has(template.Id))
      into.set(template.Id, {
        vertices: await UploadBufferAsync(gl, template.Vertices), indices: await UploadBufferAsync(gl, template.Indices),
        indexCount: template.Indices.length,
      });
  return into;
}

export function ReleaseTreeTemplates(gl: WebGL2RenderingContext, templates: TemplatesOnGPU) {
  for (const t of templates.values()) {
    gl.deleteBuffer(t.vertices);
    gl.deleteBuffer(t.indices);
  }
  templates.clear();
}

/** Uploads a tree (its templates already: UploadTreeTemplates). */
export async function UploadTree(gl: WebGL2RenderingContext, tree: TreeMesh, templates: TemplatesOnGPU): Promise<TreeOnGPU> {
  const vertices = await UploadBufferAsync(gl, tree.Vertices), indices = await UploadBufferAsync(gl, tree.Indices);
  const buffers = [vertices, indices];
  const own = gl.createVertexArray()!;
  gl.bindVertexArray(own);
  bindVertices(gl, vertices, indices);
  gl.bindVertexArray(null);
  const sets: TreeOnGPU['sets'] = [];
  for (const set of tree.Sets) {
    const template = templates.get(set.Template);
    if (!template || !template.indexCount)
      continue;
    const instances = await UploadBufferAsync(gl, set.Instances);
    buffers.push(instances);
    const array = gl.createVertexArray()!;
    gl.bindVertexArray(array);
    bindVertices(gl, template.vertices, template.indices);
    BindTreeInstances(gl, instances);
    gl.bindVertexArray(null);
    sets.push({ array, instances, indexCount: template.indexCount, count: set.Instances.length / TreeInstanceFloats, runs: set.Runs, leaf: set.Leaf, normalUp: set.NormalUp, reach: set.Reach });
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, null);
  return { own, sets, buffers, tubes: UploadTreeTubes(gl, tree) };
}

export function ReleaseTree(gl: WebGL2RenderingContext, tree: TreeOnGPU) {
  ReleaseTreeTubes(gl, tree.tubes);
  gl.deleteVertexArray(tree.own);
  tree.sets.forEach((set) => gl.deleteVertexArray(set.array));
  tree.buffers.forEach((buffer) => gl.deleteBuffer(buffer));
}

/**
 * Draws a set's copies `first` to `first + count` (in its vertex array,
 * pointed there for the draw), with `instanced` (u_instanced) on; and back
 * off after. (WebGL 2 has no first instance to draw from.)
 */
export function DrawTreeCopies(gl: WebGL2RenderingContext, set: TreeOnGPU['sets'][number], first: number, count: number, instanced: WebGLUniformLocation | null) {
  if (count <= 0)
    return;
  gl.bindVertexArray(set.array);
  BindTreeInstances(gl, set.instances, first);
  gl.uniform1i(instanced, 1);
  gl.drawElementsInstanced(gl.TRIANGLES, set.indexCount, gl.UNSIGNED_INT, 0, count);
  gl.uniform1i(instanced, 0);
  gl.bindVertexArray(null);
}

/** Draws the own meshes' indices `first` to `first + count`. */
export function DrawTreeOwn(gl: WebGL2RenderingContext, tree: TreeOnGPU, first: number, count: number) {
  if (count <= 0)
    return;
  gl.bindVertexArray(tree.own);
  gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, first * 4);
  gl.bindVertexArray(null);
}

/**
 * The whole tree as pieces of at most about `budget` triangles each (its
 * own meshes by ranges of indices, its sets by runs of copies), so it can
 * be drawn a few pieces a frame; each piece's draw, and its triangles. Wood
 * sets reaching less than `subPixel` are left out (SubPixel).
 */
export function TreePieces(gl: WebGL2RenderingContext, tree: TreeOnGPU, indexCount: number, budget: number, instanced: WebGLUniformLocation | null, tubeUniforms: TubeUniforms, subPixel = 0) {
  const pieces: { draw: () => void, triangles: number }[] = [];
  for (let group = 0; group < tree.tubes.segmentRuns.length / 2; group++)
    pieces.push({ draw: () => DrawTreeTubes(gl, tree.tubes, group, tubeUniforms), triangles: TubeTriangles(tree.tubes, group) });
  const perOwn = Math.max(3, Math.floor(budget) * 3);
  for (let first = 0; first < indexCount; first += perOwn) {
    const count = Math.min(perOwn, indexCount - first);
    pieces.push({ draw: () => DrawTreeOwn(gl, tree, first, count), triangles: count / 3 });
  }
  for (const set of tree.sets) {
    // (Wood too fine to show in the picture: see SubPixel.)
    if (!set.leaf && set.reach < subPixel)
      continue;
    const triangles = set.indexCount / 3;
    const perRun = Math.max(1, Math.floor(budget / Math.max(1, triangles)));
    for (let first = 0; first < set.count; first += perRun) {
      const count = Math.min(perRun, set.count - first);
      pieces.push({ draw: () => DrawTreeCopies(gl, set, first, count, instanced), triangles: count * triangles });
    }
  }
  return pieces;
}

/** A tree's tubes on the GPU (TreeTubes), for its pictures: the rings' texture, the segments' and tips' instances, and each side count's grids. */
export interface TubesOnGPU {
  rings: WebGLTexture;
  segments: { array: WebGLVertexArrayObject, buffer: WebGLBuffer };
  tips: { array: WebGLVertexArrayObject, buffer: WebGLBuffer };
  grids: Map<number, ReturnType<typeof TubeGrids>>;
  segmentRuns: Uint32Array;
  tipRuns: Uint32Array;
  woodSides: number;
  rib: number[];
  pad: number[];
}

/** The uniforms a picture program's tubes take (TubeVertexGLSL's, and u_tube: whether the draw is tubes). */
export interface TubeUniforms {
  u_tube: WebGLUniformLocation | null;
  u_rings: WebGLUniformLocation | null;
  u_sides: WebGLUniformLocation | null;
  u_tip: WebGLUniformLocation | null;
  u_crossSection: WebGLUniformLocation | null;
  u_pad: WebGLUniformLocation | null;
}

export function TubeUniformsOf(gl: WebGL2RenderingContext, program: WebGLProgram): TubeUniforms {
  const at = (name: string) => GetUniformLocation(gl, program, name);
  // (Location 8 unsigned while it's off too, for the program's other draws:
  // a disabled input reads this value, whose type must match.)
  gl.vertexAttribI4ui(8, 0, 0, 0, 0);
  return { u_tube: at('u_tube'), u_rings: at('u_rings'), u_sides: at('u_sides'), u_tip: at('u_tip'), u_crossSection: at('u_crossSection'), u_pad: at('u_pad') };
}

/** A picture program's tube input (TubeVertexGLSL's ring: location 8), for TreeInstanceGLSL's programs, which draw tubes when u_tube is set. */
export const TubeInputGLSL = `
layout (location = 8) in uint a_ring;
uniform int u_tube;
`;

/** Index buffers of TubeGrid (a segment's and a tip's, TipBands up it) with `sides`. */
export function TubeGrids(gl: WebGL2RenderingContext, sides: number) {
  const buffer = (data: Uint16Array) => {
    const b = gl.createBuffer()!;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, data, gl.STATIC_DRAW);
    return b;
  };
  const tipBands = TipBands(sides), segment = TubeGrid(sides, 0), tip = TubeGrid(sides, tipBands);
  return { segment: buffer(segment), segmentCount: segment.length, tip: buffer(tip), tipCount: tip.length, tipBands };
}

/** A vertex array of one ring a instance (location 8) from `data`. */
function RingInstances(gl: WebGL2RenderingContext, data: Uint32Array) {
  const buffer = gl.createBuffer()!;
  gl.bindVertexArray(null);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, data.length ? data : new Uint32Array(1), gl.STATIC_DRAW);
  const array = gl.createVertexArray()!;
  gl.bindVertexArray(array);
  gl.enableVertexAttribArray(8);
  gl.vertexAttribIPointer(8, 1, gl.UNSIGNED_INT, 4, 0);
  gl.vertexAttribDivisor(8, 1);
  gl.bindVertexArray(null);
  return { array, buffer };
}

export function UploadTreeTubes(gl: WebGL2RenderingContext, tree: TreeTubes): TubesOnGPU {
  gl.bindVertexArray(null);
  const grids = new Map([tree.WoodSides, TwigSides].map((sides) => [sides, TubeGrids(gl, sides)]));
  return {
    rings: UploadRings(gl, tree.TubeRings), segments: RingInstances(gl, tree.TubeSegments), tips: RingInstances(gl, tree.TubeTips), grids,
    segmentRuns: tree.SegmentRuns, tipRuns: tree.TipRuns, woodSides: tree.WoodSides, rib: tree.Rib, pad: tree.Pad,
  };
}

export function ReleaseTreeTubes(gl: WebGL2RenderingContext, tubes: TubesOnGPU) {
  gl.deleteTexture(tubes.rings);
  for (const { array, buffer } of [tubes.segments, tubes.tips]) {
    gl.deleteVertexArray(array);
    gl.deleteBuffer(buffer);
  }
  for (const grid of tubes.grids.values()) {
    gl.deleteBuffer(grid.segment);
    gl.deleteBuffer(grid.tip);
  }
}

/** Triangles a group's (TreeTubes' runs: 0 the trunk and limbs, then each cluster's) segments and tips take. */
export function TubeTriangles(tubes: TubesOnGPU, group: number) {
  const grid = tubes.grids.get(group ? TwigSides : tubes.woodSides)!;
  return (tubes.segmentRuns[group * 2 + 1] * grid.segmentCount + tubes.tipRuns[group * 2 + 1] * grid.tipCount) / 3;
}

/**
 * Draws a group of a tree's tubes (TreeTubes' runs: 0 the trunk and limbs,
 * with TreeTubes.WoodSides; then each cluster's, with TwigSides), with u_tube
 * on (the rings' texture in unit 1); and back off after.
 */
export function DrawTreeTubes(gl: WebGL2RenderingContext, tubes: TubesOnGPU, group: number, u: TubeUniforms) {
  const sides = group ? TwigSides : tubes.woodSides, grid = tubes.grids.get(sides)!;
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, tubes.rings);
  gl.activeTexture(gl.TEXTURE0);
  gl.uniform1i(u.u_rings, 1);
  gl.uniform1i(u.u_tube, 1);
  gl.uniform1i(u.u_sides, sides);
  gl.uniform4fv(u.u_crossSection, tubes.rib);
  gl.uniform3fv(u.u_pad, tubes.pad);
  for (const tip of [0, 1]) {
    const runs = tip ? tubes.tipRuns : tubes.segmentRuns, { array, buffer } = tip ? tubes.tips : tubes.segments;
    const first = runs[group * 2], count = runs[group * 2 + 1];
    if (!count)
      continue;
    gl.uniform1i(u.u_tip, tip ? grid.tipBands : 0);
    gl.bindVertexArray(array);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    // (No base instance in WebGL 2: the instances are pointed at from the run's first.)
    gl.vertexAttribIPointer(8, 1, gl.UNSIGNED_INT, 4, first * 4);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, tip ? grid.tip : grid.segment);
    gl.drawElementsInstanced(gl.TRIANGLES, tip ? grid.tipCount : grid.segmentCount, gl.UNSIGNED_SHORT, 0, count);
  }
  gl.uniform1i(u.u_tube, 0);
  gl.bindVertexArray(null);
}
