import type { ReadonlyVec2 } from "gl-matrix";

const textEncoder = new TextEncoder();

/**
 * Builds a binary network packet. Values are little-endian; numbers are
 * written as 32-bit floats unless a specific Write* method is used.
 * Sending a packet resets the writer for the next one.
 */
export default class PacketWriter {
  private buffer: ArrayBuffer;
  private view: DataView;
  private length = 0;

  /**
   * @param capacity Bytes to set aside up front. The writer is reused for
   * every packet, so this is allocated once; the default (about one network
   * datagram) holds any packet the games send. A bigger packet still works:
   * the buffer grows, once.
   */
  constructor(capacity = 1200) {
    this.buffer = new ArrayBuffer(capacity);
    this.view = new DataView(this.buffer);
  }

  /** Bytes written so far. */
  get Length() {
    return this.length;
  }

  /**
   * Grows the buffer if `bytes` more won't fit (rare: see the constructor); returns where to write them.
   * Call it before reading this.view: growing replaces the view (in
   * `this.view.setX(this.ensureCapacityFor(n), ...)` the old view would
   * already have been read, and the write would land outside it).
   */
  private ensureCapacityFor(bytes: number) {
    const needed = this.length + bytes;
    if (needed <= this.buffer.byteLength)
      return this.length;
    let size = this.buffer.byteLength * 2;
    while (size < needed)
      size *= 2;
    const grown = new ArrayBuffer(size);
    new Uint8Array(grown).set(new Uint8Array(this.buffer, 0, this.length));
    this.buffer = grown;
    this.view = new DataView(grown);
    return this.length;
  }

  WriteSingle(value: number) {
    const offset = this.ensureCapacityFor(4);
    this.view.setFloat32(offset, value, true);
    this.length += 4;
  }

  WriteDouble(value: number) {
    const offset = this.ensureCapacityFor(8);
    this.view.setFloat64(offset, value, true);
    this.length += 8;
  }

  WriteInt32(value: number) {
    const offset = this.ensureCapacityFor(4);
    this.view.setInt32(offset, value, true);
    this.length += 4;
  }

  WriteByte(value: number) {
    const offset = this.ensureCapacityFor(1);
    this.view.setUint8(offset, value);
    this.length += 1;
  }

  WriteBoolean(value: boolean) {
    this.WriteByte(value ? 1 : 0);
  }

  /** UTF-8 string, prefixed with its byte length. */
  WriteString(value: string) {
    const bytes = textEncoder.encode(value);
    this.WriteInt32(bytes.length);
    const offset = this.ensureCapacityFor(bytes.length);
    new Uint8Array(this.buffer, offset, bytes.length).set(bytes);
    this.length += bytes.length;
  }

  /** A number (as a float32) or a 2D vector (two float32s). */
  Write(value: number | ReadonlyVec2) {
    if (typeof value === 'number') {
      this.WriteSingle(value);
    } else {
      this.WriteSingle(value[0]);
      this.WriteSingle(value[1]);
    }
  }

  /** Copies out the packet and resets the writer. */
  TakePacket(): ArrayBuffer {
    const result = this.buffer.slice(0, this.length);
    this.length = 0;
    return result;
  }
}
