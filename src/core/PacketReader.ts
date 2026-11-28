import { vec2 } from "gl-matrix";

const textDecoder = new TextDecoder();

/**
 * Reads a binary packet received from the network, in the order its values
 * were written by a PacketWriter.
 */
export default class PacketReader {
  private view = new DataView(new ArrayBuffer(0));
  private position = 0;

  /** Total bytes in the current packet. */
  get Length() {
    return this.view.byteLength;
  }

  /** Bytes read so far. */
  get Position() {
    return this.position;
  }

  /** Called by the session to load the next received packet. */
  LoadPacket(data: ArrayBuffer) {
    this.view = new DataView(data);
    this.position = 0;
  }

  private claimBytes(bytes: number) {
    const at = this.position;
    if (at + bytes > this.view.byteLength)
      throw new RangeError("PacketReader: read past the end of the packet");
    this.position += bytes;
    return at;
  }

  ReadSingle(): number {
    return this.view.getFloat32(this.claimBytes(4), true);
  }

  ReadDouble(): number {
    return this.view.getFloat64(this.claimBytes(8), true);
  }

  ReadInt32(): number {
    return this.view.getInt32(this.claimBytes(4), true);
  }

  ReadByte(): number {
    return this.view.getUint8(this.claimBytes(1));
  }

  ReadBoolean(): boolean {
    return this.ReadByte() !== 0;
  }

  ReadString(): string {
    const length = this.ReadInt32();
    const at = this.claimBytes(length);
    return textDecoder.decode(new Uint8Array(this.view.buffer, this.view.byteOffset + at, length));
  }

  ReadVector2(): vec2 {
    const x = this.ReadSingle();
    const y = this.ReadSingle();
    return vec2.fromValues(x, y);
  }
}
