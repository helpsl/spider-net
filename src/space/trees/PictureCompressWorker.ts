/// <reference lib="webworker" />
/**
 * Compresses pictures (NearTrees' leaf clusters' atlases: see
 * PictureCompress) for the GPU, off the page's thread: each mip level, as
 * it is, encoded with Basis Universal (UASTC: its 4x4 blocks carry colour
 * and alpha at nearly the quality they had) and transcoded at once into the
 * format the GPU takes. One job at a time, as they come.
 */
import BasisScriptUrl from '../../basisu/basis_encoder.js?url';
import BasisModuleUrl from '../../basisu/basis_encoder.wasm?url';
import type { CompressReply, CompressRequest } from './PictureCompress';

/** What of Basis Universal's module (its webgl/encoder build) is used here. */
interface BasisModule {
  initializeBasis(): void;
  BasisEncoder: new () => {
    setCreateKTX2File(on: boolean): void; setFormatMode(format: number): void; setPackUASTCFlags(level: number): void;
    setRDOUASTC(on: boolean): void; setKTX2UASTCSupercompression(on: boolean): void; setMipGen(on: boolean): void;
    setPerceptual(on: boolean): void; setKTX2AndBasisSRGBTransferFunc(on: boolean): void; setCheckForAlpha(on: boolean): void;
    setForceAlpha(on: boolean): void; setTexType(type: number): void;
    setSliceSourceImage(slice: number, pixels: Uint8Array, width: number, height: number, kind: number): boolean;
    encode(out: Uint8Array): number; delete(): void;
  };
  KTX2File: new (data: Uint8Array) => {
    isValid(): boolean; startTranscoding(): boolean; getImageTranscodedSizeInBytes(level: number, layer: number, face: number, format: number): number;
    transcodeImage(out: Uint8Array, level: number, layer: number, face: number, format: number, flags: number, channel0: number, channel1: number): number;
    close(): void; delete(): void;
  };
  basis_tex_format: { cUASTC_LDR_4x4: { value: number } };
}

/** The bytes a data URL holds (as a preview inlines a file), else null. */
function Inlined(url: string) {
  const inlined = /^data:[^,]*;base64,/.exec(url);
  return inlined ? Uint8Array.from(atob(url.slice(inlined[0].length)), (c) => c.charCodeAt(0)) : null;
}

let basis: Promise<BasisModule> | null = null;
/** Basis Universal, loaded the first time it's wanted. */
function Basis() {
  basis ??= (async () => {
    // (Inlined, the script as a blob's URL, and the module's bytes as they
    // are: a page's content security policy may not let a worker fetch a
    // data URL. See WasmUrl.)
    const script = Inlined(BasisScriptUrl);
    importScripts(script ? URL.createObjectURL(new Blob([script], { type: 'text/javascript' })) : new URL(BasisScriptUrl, self.location.href).href);
    const module = Inlined(BasisModuleUrl);
    const wasmBinary = module ? module.buffer : await (await fetch(new URL(BasisModuleUrl, self.location.href))).arrayBuffer();
    // (This build takes no wasmBinary: its instantiateWasm hook is how it's handed the module.)
    type Instantiate = (imports: WebAssembly.Imports, receive: (instance: WebAssembly.Instance) => void) => object;
    let fail: (reason: unknown) => void = () => {};
    const failed = new Promise<never>((_, reject) => { fail = reject; });
    const instantiateWasm: Instantiate = (imports, receive) => {
      WebAssembly.instantiate(wasmBinary, imports).then(({ instance }) => receive(instance), fail);
      return {};
    };
    const made = await Promise.race([(self as unknown as { BASIS: (options: { instantiateWasm: Instantiate }) => Promise<BasisModule> }).BASIS({ instantiateWasm }), failed]);
    made.initializeBasis();
    return made;
  })();
  return basis;
}

/** A level's RGBA pixels (rows from the bottom, as read back) as blocks of `format` (Basis's transcoder_texture_format). */
function Compress(module: BasisModule, pixels: Uint8Array, width: number, height: number, format: number) {
  const encoder = new module.BasisEncoder();
  let ktx2: Uint8Array;
  try {
    encoder.setTexType(0);   // 2D
    encoder.setCreateKTX2File(true);
    encoder.setFormatMode(module.basis_tex_format.cUASTC_LDR_4x4.value);
    // Its quickest: about a second for a 64-pixel atlas's first level on a
    // desktop, and nearly as good as its best for these (and no RDO, no
    // supercompression: it's transcoded straight away, never stored).
    encoder.setPackUASTCFlags(0);
    encoder.setRDOUASTC(false);
    encoder.setKTX2UASTCSupercompression(false);
    // Its levels as they are (MipCardAtlas's), not made again; the values as numbers, not sRGB colours.
    encoder.setMipGen(false);
    encoder.setPerceptual(false);
    encoder.setKTX2AndBasisSRGBTransferFunc(false);
    encoder.setCheckForAlpha(false);
    encoder.setForceAlpha(true);
    if (!encoder.setSliceSourceImage(0, pixels, width, height, 0))
      throw new Error('Basis: the picture was not taken');
    const out = new Uint8Array(Math.ceil(width / 4) * Math.ceil(height / 4) * 16 + 65536);
    const length = encoder.encode(out);
    if (!length)
      throw new Error('Basis: encoding failed');
    ktx2 = out.subarray(0, length);
  } finally {
    encoder.delete();
  }
  const file = new module.KTX2File(ktx2);
  try {
    if (!file.isValid() || !file.startTranscoding())
      throw new Error('Basis: not a picture it could transcode');
    const blocks = new Uint8Array(file.getImageTranscodedSizeInBytes(0, 0, 0, format));
    if (!file.transcodeImage(blocks, 0, 0, 0, format, 0, -1, -1))
      throw new Error('Basis: transcoding failed');
    return blocks;
  } finally {
    file.close();
    file.delete();
  }
}

self.onmessage = async ({ data }: MessageEvent<CompressRequest>) => {
  try {
    const module = await Basis();
    const levels = data.levels.map((level) => Compress(module, level.pixels, level.width, level.height, data.format));
    self.postMessage({ job: data.job, levels } satisfies CompressReply, levels.map((level) => level.buffer));
  } catch (error) {
    self.postMessage({ job: data.job, error: String(error) } satisfies CompressReply);
  }
};
