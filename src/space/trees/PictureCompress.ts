/**
 * Pictures made on the GPU (NearTrees' leaf clusters' atlases) kept
 * compressed in the GPU's own format, about a quarter of the memory: each
 * read back once it's made (every mip level, by a pixel pack buffer and a
 * fence, so nothing waits on the GPU; then a few megabytes a frame),
 * compressed on a worker (PictureCompressWorker: Basis Universal), and
 * uploaded as a texture of its own, which takes the picture's place. Till
 * then the picture is drawn as it was made.
 *
 * ASTC (phones), else BC7 (desktops), else ETC2: whichever the GPU takes
 * first. None: the pictures stay as made, and the worker's never started.
 */
import { NextFrame } from "../CardAtlas";
import PictureCompressWorkerUrl from './PictureCompressWorker.ts?worker';

/** Sent to the worker: a picture's levels, read back (RGBA, rows from the bottom), and the format wanted (Basis's transcoder_texture_format). */
export interface CompressRequest { job: number, format: number, levels: { pixels: Uint8Array, width: number, height: number }[] }
/** Its reply: each level's blocks, or what went wrong. */
export type CompressReply = { job: number, levels: Uint8Array[] } | { job: number, error: string };

/** The GPU formats taken, by preference: the extension, its format, and Basis's transcoder_texture_format for it. */
const Formats: [string, number, number, string][] = [
  ['WEBGL_compressed_texture_astc', 0x93B0 /* COMPRESSED_RGBA_ASTC_4x4_KHR */, 10 /* cTFASTC_4x4_RGBA */, 'ASTC 4x4'],
  ['EXT_texture_compression_bptc', 0x8E8C /* COMPRESSED_RGBA_BPTC_UNORM_EXT */, 6 /* cTFBC7_RGBA */, 'BC7'],
  ['WEBGL_compressed_texture_etc', 0x9278 /* COMPRESSED_RGBA8_ETC2_EAC */, 1 /* cTFETC2_RGBA */, 'ETC2'],
];

/**
 * Most bytes a frame: read into the pixel pack buffer (a copy on the GPU,
 * in the frame's own work), copied out of it once it's finished (on the
 * page's thread), and uploaded compressed. More than this a frame, on a
 * phone, is a frame late.
 */
const ReadBudget = 1024 * 1024, UploadBudget = 512 * 1024;

interface Job {
  texture: WebGLTexture, width: number, height: number, levels: number,
  /** Whether the picture is still wanted (not let go of or replaced meanwhile). */
  current: () => boolean,
  /** Takes the compressed texture in the picture's place (or, if it isn't current any more, lets go of it). */
  done: (compressed: WebGLTexture) => void,
}

export default class PictureCompress {
  /** The format used (its name), or none. */
  readonly Format: string | null;
  /** Pictures compressed, waiting, and those that failed (for the diagnosis). */
  Done = 0;
  Failed = 0;
  get Waiting() { return this.queue.length + (this.running ? 1 : 0); }
  /** Bytes the compressed pictures take, and what they'd take as made. */
  BytesCompressed = 0;
  BytesMade = 0;

  private readonly format: [number, number] | null = null;
  private worker: Worker | null = null;
  private readonly queue: Job[] = [];
  private running = false;
  private nextJob = 0;
  private replies = new Map<number, (reply: CompressReply) => void>();

  constructor(private readonly gl: WebGL2RenderingContext, on: boolean) {
    const found = on ? Formats.find(([extension]) => gl.getExtension(extension)) : undefined;
    this.format = found ? [found[1], found[2]] : null;
    this.Format = found ? found[3] : null;
  }

  /** Compresses `texture` (RGBA8, `levels` mip levels from `width` x `height`) when its turn comes; nothing if there's no format. */
  Compress(texture: WebGLTexture, width: number, height: number, levels: number, current: Job['current'], done: Job['done']) {
    if (!this.format)
      return;
    this.queue.push({ texture, width, height, levels, current, done });
    if (!this.running)
      void this.run();
  }

  private async run() {
    this.running = true;
    while (this.queue.length) {
      const job = this.queue.shift()!;
      if (!job.current())
        continue;
      try {
        const compressed = await this.compress(job);
        if (compressed)
          job.done(compressed);
      } catch (error) {
        this.Failed++;
        console.warn('Leaf pictures not compressed:', error);
      }
    }
    this.running = false;
  }

  private async compress(job: Job): Promise<WebGLTexture | null> {
    const { gl } = this;
    const [internalFormat, transcodeTo] = this.format!;
    // Every level into one pixel pack buffer, a band of rows at a time, and a fence after.
    const sizes = Array.from({ length: job.levels }, (_, level) => [Math.max(job.width >> level, 1), Math.max(job.height >> level, 1)]);
    const offsets: number[] = [];
    let bytes = 0;
    for (const [w, h] of sizes) {
      offsets.push(bytes);
      bytes += w * h * 4;
    }
    const buffer = gl.createBuffer()!;
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
    gl.bufferData(gl.PIXEL_PACK_BUFFER, bytes, gl.STREAM_READ);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    const framebuffer = gl.createFramebuffer()!;
    let fence: WebGLSync | null = null;
    try {
      let read = 0;
      for (const [level, [w, h]] of sizes.entries()) {
        const rows = Math.max(1, Math.floor(ReadBudget / (w * 4)));
        for (let y = 0; y < h; y += rows) {
          if (read >= ReadBudget) {
            await NextFrame();
            read = 0;
          }
          if (!job.current())
            return null;
          const band = Math.min(rows, h - y);
          gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
          gl.bindFramebuffer(gl.READ_FRAMEBUFFER, framebuffer);
          gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, job.texture, level);
          gl.readPixels(0, y, w, band, gl.RGBA, gl.UNSIGNED_BYTE, offsets[level] + y * w * 4);
          gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
          gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
          read += band * w * 4;
        }
      }
      fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)!;
      gl.flush();
      // (Never waited on: looked at once a frame, till the GPU's done.)
      for (;;) {
        await NextFrame();
        const status = gl.clientWaitSync(fence, 0, 0);
        if (status === gl.WAIT_FAILED)
          throw new Error('the GPU lost the read back');
        if (status !== gl.TIMEOUT_EXPIRED)
          break;
      }
      const pixels = new Uint8Array(bytes);
      for (let from = 0; from < bytes; from += ReadBudget) {
        if (from > 0)
          await NextFrame();
        if (!job.current())
          return null;
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
        gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, from, pixels, from, Math.min(ReadBudget, bytes - from));
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      }
      const levels = sizes.map(([width, height], level) => ({ pixels: pixels.subarray(offsets[level], offsets[level] + width * height * 4), width, height }));
      const reply = await this.ask({ job: this.nextJob++, format: transcodeTo, levels }, [pixels.buffer]);
      if ('error' in reply)
        throw new Error(reply.error);
      if (!job.current())
        return null;
      // The compressed texture, UploadBudget a frame.
      const texture = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texStorage2D(gl.TEXTURE_2D, job.levels, internalFormat, job.width, job.height);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, job.levels - 1);
      gl.bindTexture(gl.TEXTURE_2D, null);
      let compressedBytes = 0, sent = 0;
      for (let level = 0; level < job.levels; level++) {
        // (In bands of whole rows of 4 x 4 blocks; the smallest levels, of less than a block, at once.)
        const [w, h] = sizes[level], data = reply.levels[level], blockRows = Math.ceil(h / 4), rowBytes = data.byteLength / blockRows;
        const band = Math.max(1, Math.floor(UploadBudget / rowBytes));
        for (let row = 0; row < blockRows; row += band) {
          if (sent >= UploadBudget) {
            await NextFrame();
            sent = 0;
          }
          if (!job.current()) {
            gl.deleteTexture(texture);
            return null;
          }
          const rows = Math.min(band, blockRows - row);
          gl.bindTexture(gl.TEXTURE_2D, texture);
          gl.compressedTexSubImage2D(gl.TEXTURE_2D, level, 0, row * 4, w, Math.min(rows * 4, h - row * 4), internalFormat,
            data.subarray(row * rowBytes, (row + rows) * rowBytes));
          gl.bindTexture(gl.TEXTURE_2D, null);
          sent += rows * rowBytes;
        }
        compressedBytes += data.byteLength;
      }
      this.Done++;
      this.BytesCompressed += compressedBytes;
      this.BytesMade += bytes;
      return texture;
    } finally {
      if (fence)
        gl.deleteSync(fence);
      gl.deleteFramebuffer(framebuffer);
      gl.deleteBuffer(buffer);
    }
  }

  private ask(request: CompressRequest, transfer: Transferable[]) {
    if (!this.worker) {
      this.worker = new Worker(PictureCompressWorkerUrl);
      this.worker.onmessage = ({ data }: MessageEvent<CompressReply>) => {
        this.replies.get(data.job)?.(data);
        this.replies.delete(data.job);
      };
      // (If it can't start, or Basis can't load: the pictures stay as made.)
      this.worker.onerror = (event) => {
        for (const [job, reply] of this.replies)
          reply({ job, error: event.message || 'the worker failed' });
        this.replies.clear();
      };
    }
    return new Promise<CompressReply>((resolve) => {
      this.replies.set(request.job, resolve);
      this.worker!.postMessage(request, transfer);
    });
  }
}
