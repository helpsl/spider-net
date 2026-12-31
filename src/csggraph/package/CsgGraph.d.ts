/**
 * CsgGraph in JavaScript: parts described as a graph of solid-modelling
 * operations, evaluated into meshes by a WebAssembly module. CsgGraph's README
 * says what a graph can hold.
 *
 *   const csg = await CsgGraph.load(fetch(new URL('./csggraph.wasm', import.meta.url)));
 *   const { mesh, messages } = csg.evaluate({ operation: { type: 'MakeBox', width: 2, height: 1, depth: 1 } });
 *
 * All but load answers at once, and an evaluation takes a while: best in a worker.
 */

/** A graph as an object, or its JSON. It holds values only: a formula is for the page to work out first. */
export type Graph = string | object;

/** The part's triangles, counter-clockwise from outside. Patina's `bake` takes it as it is. */
export interface Mesh {
  /** x, y, z of each vertex, in the graph's units. */
  positions: Float32Array;
  normals: Float32Array;
  /** Distance over the face, in the graph's units: u, v of each vertex. */
  uvs: Float32Array;
  /** x, y, z and the bitangent's sign. */
  tangents: Float32Array;
  indices: Uint32Array;
  /** Where each face's indices start and how many it has. */
  faces: Uint32Array;
  /** Each face's tags. */
  faceTags: string[][];
  /** The solid's edges, as lines through vertices. */
  edges: { indices: Uint32Array, tags: string[] }[];
  min: [number, number, number];
  max: [number, number, number];
}

export interface EvaluateOptions {
  /** What messages call the graph. */
  name?: string;
  /** How far a triangle may be from the surface, in the graph's units. 0.05 if not given. */
  linear?: number;
  /** The most a curve turns between two vertices, in radians. 0.25 if not given. */
  angular?: number;
  /** The shortest edge made; 0: a tenth of `linear`. */
  minSize?: number;
  /** Merge faces that lie on one surface before meshing. */
  unifyFaces?: boolean;
}

export interface Evaluated {
  /** null if the graph failed: `messages` says why. */
  mesh: Mesh | null;
  /** Those that begin with "Warning:" are about a mesh that was made all the same. */
  messages: string[];
  ms: number;
}

/** A simple solid. A hull has `points` (x, y, z each) in the graph's frame; the others their own frame, and `size`. */
export interface Piece {
  kind: 'box' | 'cylinder' | 'capsule' | 'sphere' | 'hull';
  position: [number, number, number];
  /** x, y, z, w */
  rotation: [number, number, number, number];
  /** Box: half extents. Cylinder and capsule: radius, half the (straight) height along y. Sphere: radius. */
  size: [number, number, number];
  points: number[];
}

/** What a property holds: numbers (a point), rows (points, an outline), texts (tags), shape and shapes (operations). */
export type PropertyKind = 'number' | 'integer' | 'bool' | 'text' | 'numbers' | 'rows' | 'texts' | 'curves' | 'shape' | 'shapes' | 'transform' | 'tagMap' | 'tagRules';
export interface Property {
  name: string;
  kind: PropertyKind;
  required?: true;
  /** What leaving it out means. */
  default?: unknown;
  /** The texts allowed; of tagRules, the names of its two fields. */
  choices?: string[];
  description?: string;
  /** A number's limit: `least` itself is allowed, `above` isn't. */
  least?: number;
  above?: number;
  /** How many entries a list has, and numbers a row. */
  minCount?: number;
  maxCount?: number;
  minWidth?: number;
  maxWidth?: number;
}
export interface Operation {
  name: string;
  description: string;
  properties: Property[];
  /** The names it gives its own faces and edges: what its faceTags and edgeTags rename. */
  faceTags: string[];
  edgeTags: string[];
  /** Properties of which at least one, or exactly one, must be given. */
  choices: { names: string[], exactlyOne: boolean }[];
}

export class CsgGraph {
  /** `source`: the module's bytes, a response with them, or the module compiled. */
  static load(source: BufferSource | Response | WebAssembly.Module | Promise<BufferSource | Response | WebAssembly.Module>, options?: { log?: (line: string) => void }): Promise<CsgGraph>;
  /** Never throws for what is wrong with a graph. If it does throw, load the module anew. */
  evaluate(graph: Graph, options?: EvaluateOptions): Evaluated;
  /** The graph as simple solids to collide with, without making the solid. Lengths are taken to be millimetres. */
  pieces(graph: Graph, options?: { name?: string }): { pieces: Piece[], coarse: boolean, messages: string[] };
  /** Every operation with its properties, for an editor, and those any of them may have. */
  operations(): { operations: Operation[], common: Property[] };
  /** The JSON Schema of graphs. */
  schema(): object;
}
