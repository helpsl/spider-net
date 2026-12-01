// Ported from GeometricPrimitive.cs in the XNA Game Studio 4.0 sample "Primitives3D".
// Microsoft XNA Community Game Platform
// Copyright (C) Microsoft Corporation. All rights reserved.
// This file is a derivative of that sample and is licensed under the
// Microsoft Permissive License (Ms-PL); see LICENSES/Ms-PL.txt.

import type { ReadonlyVec2, ReadonlyVec3, ReadonlyVec4 } from 'gl-matrix';

type PrimitiveMode = 'TRIANGLES' | 'TRIANGLE_STRIP' | 'LINES' | 'LINE_STRIP' | 'POINTS';
type DataType = 'BYTE' | 'SHORT' | 'UNSIGNED_BYTE' | 'UNSIGNED_SHORT' | 'FLOAT' | 'HALF_FLOAT';

function GetTypeByteLength(type: DataType) {
  switch (type) {
    case 'BYTE':
    case 'UNSIGNED_BYTE':
      return 1;
    case 'SHORT':
    case 'UNSIGNED_SHORT':
    case 'HALF_FLOAT':
      return 2;
    case 'FLOAT':
      return 4;
    default:
      throw new Error('Unknown data type passed to GetTypeByteLength');
  }
}

interface VertexAttribute {
  // the number of components per vertex attribute.
  size: 1 | 2 | 3 | 4;
  // the data type of each component in the array.
  type: DataType;
  // specifies whether integer data values should be normalized into a certain range when being cast to a float.
  normalized?: true;
  // specifies the offset in bytes between the beginning of consecutive vertex attributes.
  // Cannot be larger than 255.
  // If stride is 0 or undefined, the attribute is assumed to be tightly packed,
  // that is, the attributes are not interleaved but each attribute is in a separate block,
  // and the next vertex' attribute follows immediately after the current vertex.
  stride?: number;
  // specifies an offset in bytes of the first component in the vertex attribute array.
  // Must be a multiple of the byte length of type.;
  offset?: number;
  // specifies the index of the vertex attribute that is to be modified.
  index: number;
}

type DefaultAttributes = 'pos' | 'nrm' | 'uv0';
type ExtendedAttributes = DefaultAttributes | (string & Record<never, never>);

type VertexDecleration<Attributes extends ExtendedAttributes> =
  Record<Extract<Attributes, DefaultAttributes>, Omit<VertexAttribute, 'stride' | 'offset' | 'index'>> &
  Record<Exclude<Attributes, DefaultAttributes>, Omit<VertexAttribute, 'stride' | 'offset'>>;

interface VertexData {
  attributes: Map<number, Omit<VertexAttribute, 'stride' | 'index'>>;
  vertexBuffer: ArrayBuffer;
  stride: number;
}

export interface Geometry extends VertexData {
  indexBuffer?: Uint16Array;
  mode: PrimitiveMode;
}

const Topologies: Record<PrimitiveMode, GPUPrimitiveTopology> = {
  TRIANGLES: 'triangle-list', TRIANGLE_STRIP: 'triangle-strip', LINES: 'line-list', LINE_STRIP: 'line-strip', POINTS: 'point-list',
};

function VertexFormat(attribute: Omit<VertexAttribute, 'stride' | 'index'>): GPUVertexFormat {
  const n = attribute.size;
  const suffix = n === 1 ? '' : `x${n}`;
  switch (attribute.type) {
    case 'FLOAT': return `float32${suffix}` as GPUVertexFormat;
    case 'HALF_FLOAT': return `float16${suffix}` as GPUVertexFormat;
    case 'BYTE': return `${attribute.normalized ? 'snorm8' : 'sint8'}${suffix}` as GPUVertexFormat;
    case 'UNSIGNED_BYTE': return `${attribute.normalized ? 'unorm8' : 'uint8'}${suffix}` as GPUVertexFormat;
    case 'SHORT': return `${attribute.normalized ? 'snorm16' : 'sint16'}${suffix}` as GPUVertexFormat;
    case 'UNSIGNED_SHORT': return `${attribute.normalized ? 'unorm16' : 'uint16'}${suffix}` as GPUVertexFormat;
  }
}

/** Geometry on the GPU: its buffers, how to read its vertices, and how many to draw. */
export interface GpuGeometry {
  vertexBuffer: GPUBuffer;
  indexBuffer: GPUBuffer | null;
  count: number;
  layout: GPUVertexBufferLayout;
  topology: GPUPrimitiveTopology;
}

export function UploadGeometryToGpu(device: GPUDevice, src: Geometry): GpuGeometry {
  const upload = (data: ArrayBuffer | Uint16Array, usage: number) => {
    const bytes = data instanceof ArrayBuffer ? new Uint8Array(data) : new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    const buffer = device.createBuffer({ size: Math.max(4, Math.ceil(bytes.byteLength / 4) * 4), usage: usage | GPUBufferUsage.COPY_DST, mappedAtCreation: true });
    new Uint8Array(buffer.getMappedRange()).set(bytes);
    buffer.unmap();
    return buffer;
  };
  return {
    vertexBuffer: upload(src.vertexBuffer, GPUBufferUsage.VERTEX),
    indexBuffer: src.indexBuffer ? upload(src.indexBuffer, GPUBufferUsage.INDEX) : null,
    count: src.indexBuffer ? src.indexBuffer.length : (src.vertexBuffer.byteLength / src.stride),
    layout: {
      arrayStride: src.stride,
      attributes: [...src.attributes].map(([index, attribute]) => ({ shaderLocation: index, offset: attribute.offset ?? 0, format: VertexFormat(attribute) })),
    },
    topology: Topologies[src.mode],
  };
}

/// <summary>
/// Base class for simple geometric primitive models. This provides a vertex
/// buffer, an index buffer, plus methods for drawing the model. Classes for
/// specific types of primitive (CubePrimitive, SpherePrimitive, etc.) are
/// derived from this common base, and use the AddVertex and AddIndex methods
/// to specify their geometry.
/// </summary>
export default class GeometricPrimitive<Attributes extends ExtendedAttributes> {
  // During the process of constructing a primitive model, vertex
  // and index data is stored on the CPU in these managed lists.
  // Once all the geometry has been specified, the InitializePrimitive
  // method copies the vertex and index data into buffers, which are
  // stored on the GPU ready for efficient rendering.
  #vertices: Record<Attributes, (readonly [number]) | ReadonlyVec2 | ReadonlyVec3 | ReadonlyVec4>[] = [];
  #indices: number[] = [];

  readonly stride: number;
  readonly attributes: Map<number, Omit<VertexAttribute, 'stride' | 'index'> & { name: Attributes; }>;
  readonly mode: PrimitiveMode;

  constructor(mode: PrimitiveMode, attributes: VertexDecleration<Attributes>) {

    let stride = 0;
    const sortedAttributes = new Map<number, Omit<VertexAttribute, 'stride' | 'index'> & { name: Attributes; }>();
    let key: keyof typeof attributes;
    for (key in attributes) {
      const attribute = attributes[key];

      const index = 'index' in attribute ? attribute.index : (() => {
        switch (key) {
          case 'pos': return 0;
          case 'nrm': return 1;
          case 'uv0': return 2;
          default: throw new Error(`Failed to find index for attribute ${key}`);
        }
      })();

      sortedAttributes.set(index, {
        ...attribute,
        name: key
      });
    }

    for (const [, attrib] of sortedAttributes) {
      attrib.offset = stride;
      stride += GetTypeByteLength(attrib.type) * attrib.size;
    }

    this.stride = stride;
    this.attributes = sortedAttributes;
    this.mode = mode;
  }

  get CurrentVertex() { return this.#vertices.length; }
  get CurrentIndex() { return this.#indices.length; }

  // Once all the geometry has been specified by calling AddVertex and AddIndex,
  // this method copies the vertex and index data into GPU format buffers, ready
  // for efficient rendering.
  InitializePrimitive(): Readonly<Geometry> {

    const buf = new ArrayBuffer(this.stride * this.CurrentVertex);
    const view = new DataView(buf);
    for (let index = 0; index < this.#vertices.length; index++) {
      const vert = this.#vertices[index];
      for (const attrib of this.attributes.values()) {
        for (let i = 0; i < attrib.size; i++) {
          const byteOffset = this.stride * index + (attrib.offset ?? 0);
          switch (attrib.type) {
            case 'FLOAT':
              view.setFloat32(byteOffset + i * 4, vert[attrib.name][i], true);
              break;
            default:
              throw new Error(`TODO implement ${attrib.type} type for primitive conversion`);
          }
        }
      }
    }

    return {
      attributes: this.attributes,
      stride: this.stride,
      mode: this.mode,
      vertexBuffer: buf,
      indexBuffer: new Uint16Array(this.#indices)
    };
  }

  /// <summary>
  /// Adds a new vertex to the primitive model. This should only be called
  /// during the initialization process, before InitializePrimitive.
  /// </summary>
  AddVertex(vertex: Record<Attributes, (readonly [number]) | ReadonlyVec2 | ReadonlyVec3 | ReadonlyVec4>) {
    // Copy each attribute, as callers often reuse the same vectors.
    const copy = {} as typeof vertex;
    for (const name in vertex)
      copy[name] = Array.from(vertex[name]) as unknown as typeof vertex[typeof name];
    this.#vertices.push(copy);
  }

  /// <summary>
  /// Adds a new index to the primitive model. This should only be called
  /// during the initialization process, before InitializePrimitive.
  /// </summary>
  AddIndex(index: number) {
    if (index > 0xffff)
      throw new RangeError("indice is out of the 16bit range");

    this.#indices.push(index);
  }
}
