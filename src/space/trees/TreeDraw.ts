import { UploadBufferAsync } from "../CardAtlas";
import { BindTreeInstances, TreeFloatsPerVertex, TreeInstanceFloats, type TreeMesh, type TreeTemplate } from "./TreeTypes";

/**
 * A tree (TreeMesh) on the GPU, for rendering pictures of it (TreeCards'
 * and NearTrees' bakes): its own meshes, and its copies of templates drawn
 * instanced (TreeInstanceGLSL), each template's mesh uploaded once
 * (UploadTreeTemplates) for every tree that uses it.
 */
export interface TreeOnGPU {
  own: WebGLVertexArrayObject;
  sets: { array: WebGLVertexArrayObject, instances: WebGLBuffer, indexCount: number, count: number, runs: Uint32Array }[];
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
    sets.push({ array, instances, indexCount: template.indexCount, count: set.Instances.length / TreeInstanceFloats, runs: set.Runs });
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, null);
  return { own, sets, buffers };
}

export function ReleaseTree(gl: WebGL2RenderingContext, tree: TreeOnGPU) {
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
 * be drawn a few pieces a frame; each piece's draw, and its triangles.
 */
export function TreePieces(gl: WebGL2RenderingContext, tree: TreeOnGPU, indexCount: number, budget: number, instanced: WebGLUniformLocation | null) {
  const pieces: { draw: () => void, triangles: number }[] = [];
  const perOwn = Math.max(3, Math.floor(budget) * 3);
  for (let first = 0; first < indexCount; first += perOwn) {
    const count = Math.min(perOwn, indexCount - first);
    pieces.push({ draw: () => DrawTreeOwn(gl, tree, first, count), triangles: count / 3 });
  }
  for (const set of tree.sets) {
    const triangles = set.indexCount / 3;
    const perRun = Math.max(1, Math.floor(budget / Math.max(1, triangles)));
    for (let first = 0; first < set.count; first += perRun) {
      const count = Math.min(perRun, set.count - first);
      pieces.push({ draw: () => DrawTreeCopies(gl, set, first, count, instanced), triangles: count * triangles });
    }
  }
  return pieces;
}
