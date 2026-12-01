/**
 * A WGSL uniform struct's layout, worked out from its declaration, so its
 * values can be written by name without counting padding by hand:
 *
 *   const Globals = new UniformStruct(`struct Globals {
 *     viewProjection: mat4x4f,
 *     toSun: vec3f,
 *     time: f32,
 *     lights: array<vec4f, 3>,
 *   }`);
 *   const { offset, data } = gpu.Uniforms.Alloc(Globals.Size);
 *   Globals.Write(data, { viewProjection: m, toSun: v, time: t });
 *
 * Put the same text in the shader (`${Globals.WGSL}`). Supports f32, i32,
 * u32, vecNf/i/u, mat3x3f, mat4x4f and arrays of those, with WGSL's uniform
 * address space alignment (vec3 aligns to 16; array elements to 16).
 * Fields not given keep whatever was in the view (Alloc's views are reused
 * from frame to frame, so give every field each time).
 */
export default class UniformStruct {
  /** The declaration, for the shader. */
  readonly WGSL: string;
  /** The struct's size in bytes, rounded up to 16. */
  readonly Size: number;
  /** The struct's name. */
  readonly Name: string;
  private readonly fields = new Map<string, Field>();

  constructor(declaration: string) {
    this.WGSL = declaration.trim();
    const match = /struct\s+(\w+)\s*\{([\s\S]*)\}/.exec(this.WGSL);
    if (!match)
      throw new Error(`UniformStruct: not a struct: ${declaration}`);
    this.Name = match[1];
    let offset = 0, structAlign = 16;
    // Fields: "name: type," — comments stripped first.
    const body = match[2].replace(/\/\/[^\n]*/g, '');
    for (const part of body.split(/,(?![^<]*>)/)) {
      const m = /^\s*(\w+)\s*:\s*([\w<>, ]+?)\s*$/.exec(part);
      if (!m)
        continue;
      const [, name, typeText] = m;
      const type = parseType(typeText.replace(/\s+/g, ''));
      offset = Math.ceil(offset / type.align) * type.align;
      this.fields.set(name, { offset: offset / 4, type });
      offset += type.size;
      structAlign = Math.max(structAlign, type.align);
    }
    this.Size = Math.ceil(offset / structAlign) * structAlign;
  }

  /** Writes `values` (numbers, arrays or gl-matrix vectors/matrices) into `data` (from UniformRing.Alloc). */
  Write(data: Float32Array, values: Record<string, number | boolean | ArrayLike<number>>) {
    for (const name in values) {
      const field = this.fields.get(name);
      if (!field)
        throw new Error(`UniformStruct ${this.Name}: no field ${name}`);
      writeValue(data, field.offset, field.type, values[name]);
    }
  }

  /** The offset of a field in floats (for writing it yourself). */
  OffsetOf(name: string) {
    const field = this.fields.get(name);
    if (!field)
      throw new Error(`UniformStruct ${this.Name}: no field ${name}`);
    return field.offset;
  }
}

interface FieldType {
  kind: 'f' | 'i' | 'u';
  /** Components per column (1..4), columns (1, or 3/4 for matrices). */
  rows: number;
  columns: number;
  /** Array length (0: not an array). */
  count: number;
  size: number;
  align: number;
  /** Bytes from one array element (or matrix column) to the next. */
  stride: number;
}

interface Field {
  offset: number;
  type: FieldType;
}

function parseType(text: string): FieldType {
  const array = /^array<(.+),(\d+)>$/.exec(text);
  if (array) {
    const element = parseType(array[1]);
    const stride = Math.ceil(element.size / 16) * 16;
    const count = Number(array[2]);
    return { ...element, count, size: stride * count, align: 16, stride };
  }
  const scalar = /^(f32|i32|u32)$/.exec(text);
  if (scalar)
    return { kind: text[0] as 'f', rows: 1, columns: 1, count: 0, size: 4, align: 4, stride: 4 };
  const vector = /^vec([234])([fiu])$/.exec(text) ?? /^vec([234])<(f|i|u)32>$/.exec(text);
  if (vector) {
    const n = Number(vector[1]);
    return { kind: vector[2] as 'f', rows: n, columns: 1, count: 0, size: n * 4, align: n === 2 ? 8 : 16, stride: n * 4 };
  }
  const matrix = /^mat([34])x([34])f$/.exec(text);
  if (matrix) {
    const columns = Number(matrix[1]), rows = Number(matrix[2]);
    const columnBytes = rows === 3 ? 16 : rows * 4;
    return { kind: 'f', rows, columns, count: 0, size: columnBytes * columns, align: 16, stride: columnBytes };
  }
  throw new Error(`UniformStruct: unsupported type ${text}`);
}

function writeValue(data: Float32Array, offset: number, type: FieldType, value: number | boolean | ArrayLike<number>) {
  const ints = type.kind === 'f' ? null : type.kind === 'i' ? new Int32Array(data.buffer, data.byteOffset) : new Uint32Array(data.buffer, data.byteOffset);
  const target = ints ?? data;
  if (typeof value === 'number' || typeof value === 'boolean') {
    target[offset] = Number(value);
    return;
  }
  // Matrices: columns of `rows` values, each padded to its stride; arrays: elements padded to 16 bytes.
  const elementValues = type.rows * type.columns;
  const elements = type.count || 1;
  const elementStride = type.count ? Math.ceil((type.columns > 1 ? (type.rows === 3 ? 16 : type.rows * 4) * type.columns : type.rows * 4) / 16) * 4 : 0;
  for (let e = 0; e < elements; e++) {
    const base = offset + e * elementStride;
    for (let c = 0; c < type.columns; c++) {
      const columnFloats = type.columns > 1 ? (type.rows === 3 ? 4 : type.rows) : type.rows;
      for (let r = 0; r < type.rows; r++) {
        const index = e * elementValues + c * type.rows + r;
        if (index < value.length)
          target[base + c * columnFloats + r] = value[index];
      }
    }
  }
}
