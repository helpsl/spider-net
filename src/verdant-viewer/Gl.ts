import type { MeshStream, TemplateMesh } from '@helpsl/verdant';
import { scene } from './Scene';

/** The Verdant viewer's WebGL helpers: shaders compiled and linked, a mesh's streams put in buffers. */

/** A mesh on the GPU (UploadMesh): its vertex array, the buffers to delete with it, and how it is drawn. */
export interface MeshGl {
  vao: WebGLVertexArrayObject;
  /** Every buffer of the vertex array (its index buffer among them). */
  vbos: WebGLBuffer[];
  /** Indices to draw. */
  count: number;
  /** Its colour keys (1..3). */
  keys: number;
  /** 1: the mesh has per-vertex timelines. */
  vtime: number;
  /** 1: the mesh has per-vertex growth origins. */
  origin: number;
  /** The material it is drawn with (set by whoever uploads it). */
  mat?: string;
  /** A template's level (UploadTemplateMesh): the ranges its integer streams decode with (VsInst). */
  tpl?: TemplateRanges;
  /** Its indices' type where not 32-bit (a template's level of at most 65,536 vertices). */
  indexType?: number;
}

/** A TemplateMesh's ranges as VsInst's uniforms. */
export interface TemplateRanges {
  posMin: number[];
  posRange: number[];
  colorMax: number;
  /** The flutter's least and range (wind's second number). */
  flutter: [number, number];
  tMin: number[];
  tRange: number[];
}

/** A shader of `type` compiled from `src`; throws with the compiler's log. */
export function Compile(type: number, src: string): WebGLShader {
  const gl = scene.gl;
  const s = gl.createShader(type)!;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(String(gl.getShaderInfoLog(s)));
  return s;
}

/**
 * A program linked from a vertex and a fragment shader's source; throws with the linker's log.
 * `feedback`: the vertex shader's outputs it records (transform feedback, one buffer).
 */
export function MakeProg(vs: string, fs: string, feedback?: string[]): WebGLProgram {
  const gl = scene.gl;
  const p = gl.createProgram()!;
  gl.attachShader(p, Compile(gl.VERTEX_SHADER, vs));
  gl.attachShader(p, Compile(gl.FRAGMENT_SHADER, fs));
  if (feedback) gl.transformFeedbackVaryings(p, feedback, gl.INTERLEAVED_ATTRIBS);
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(String(gl.getProgramInfoLog(p)));
  return p;
}

/** A mesh's streams as a vertex array (null for no mesh, or one without triangles). */
export function UploadMesh(buf: MeshStream | null | undefined): MeshGl | null {
  const gl = scene.gl;
  if (!buf || buf.index.length === 0) return null;
  const vao = gl.createVertexArray()!;
  gl.bindVertexArray(vao);
  const vbos: WebGLBuffer[] = [];
  const addAttr = (loc: number, arr: Float32Array, size: number) => {
    const b = gl.createBuffer()!;
    vbos.push(b);
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
  };
  const n = buf.vertexCount, ones = (k: number) => new Float32Array(n * k).fill(1);
  addAttr(0, buf.position, 3);
  addAttr(1, buf.normal, 3);
  addAttr(3, buf.color || ones(3), 3);
  addAttr(4, buf.wind || new Float32Array(n * 3), 3);
  // uv, order and AO share a slot (WebGL2 guarantees 16), freeing slots for the colour
  // keys and the per-vertex timeline
  const uo = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    uo[i * 4] = buf.uv[i * 2];
    uo[i * 4 + 1] = buf.uv[i * 2 + 1];
    uo[i * 4 + 2] = buf.order ? buf.order[i] : 0;
    uo[i * 4 + 3] = buf.ao ? buf.ao[i] : 1;
  }
  addAttr(2, uo, 4);
  if (buf.timeline) addAttr(5, buf.timeline, 4);
  if (buf.origin) addAttr(7, buf.origin, 3);   // (meshes only: instances use 7 and up)
  if (buf.loadOffset) addAttr(8, buf.loadOffset, 3);   // (meshes only, as origin)
  if (buf.color2) addAttr(6, buf.color2, 3);
  if (buf.color3) addAttr(15, buf.color3, 3);
  const ibo = gl.createBuffer()!;
  vbos.push(ibo);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, buf.index, gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  return { vao, vbos, count: buf.index.length, keys: buf.color3 ? 3 : (buf.color2 ? 2 : 1), vtime: buf.timeline ? 1 : 0, origin: buf.origin ? 1 : 0 };
}

/**
 * A template's level as a vertex array: its integer streams as they come, normalised
 * attributes that VsInst decodes with the level's ranges (MeshGl.tpl). Its uv and order
 * are not drawn by VsInst and stay off the GPU.
 */
export function UploadTemplateMesh(level: TemplateMesh | null | undefined): MeshGl | null {
  const gl = scene.gl;
  if (!level || level.index.length === 0) return null;
  const vao = gl.createVertexArray()!;
  gl.bindVertexArray(vao);
  const vbos: WebGLBuffer[] = [];
  const addAttr = (loc: number, arr: ArrayBufferView, size: number, type: number) => {
    const b = gl.createBuffer()!;
    vbos.push(b);
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, size, type, true, 0, 0);
  };
  addAttr(0, level.position, 3, gl.UNSIGNED_SHORT);
  addAttr(1, level.normal, 2, gl.BYTE);
  addAttr(2, level.ao, 1, gl.UNSIGNED_BYTE);
  addAttr(3, level.color, 3, gl.UNSIGNED_BYTE);
  addAttr(4, level.wind, 3, gl.UNSIGNED_BYTE);
  if (level.timeline) addAttr(5, level.timeline, 4, gl.UNSIGNED_BYTE);
  if (level.color2) addAttr(6, level.color2, 3, gl.UNSIGNED_BYTE);
  if (level.color3) addAttr(15, level.color3, 3, gl.UNSIGNED_BYTE);
  const ibo = gl.createBuffer()!;
  vbos.push(ibo);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, level.index, gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  return {
    vao, vbos, count: level.index.length, keys: level.color3 ? 3 : (level.color2 ? 2 : 1), vtime: level.timeline ? 1 : 0, origin: 0,
    indexType: level.index instanceof Uint16Array ? gl.UNSIGNED_SHORT : gl.UNSIGNED_INT,
    tpl: {
      posMin: level.positionMin, posRange: level.positionRange, colorMax: level.colorMax, flutter: [level.windMin[1], level.windRange[1]],
      tMin: level.timelineMin || [0, 0, 0, 0], tRange: level.timelineRange || [0, 0, 0, 0],
    },
  };
}

const locs = new WeakMap<WebGLProgram, Map<string, WebGLUniformLocation | null>>();
/** A uniform's location in a program, looked up once. */
export function Loc(prog: WebGLProgram, name: string): WebGLUniformLocation | null {
  let m = locs.get(prog);
  if (!m) locs.set(prog, m = new Map());
  let l = m.get(name);
  if (l === undefined) m.set(name, l = scene.gl.getUniformLocation(prog, name));
  return l;
}

/** A program's uniform block `name` read from binding point `binding` (nothing where it has none). */
export function BindBlock(prog: WebGLProgram, name: string, binding: number) {
  const gl = scene.gl, i = gl.getUniformBlockIndex(prog, name);
  if (i !== gl.INVALID_INDEX) gl.uniformBlockBinding(prog, i, binding);
}
