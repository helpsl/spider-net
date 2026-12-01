import type GraphicsDevice from "../core/GraphicsDevice";
import type { CardMipsRequest } from "./CardMipsWorker";
import CardMipsWorkerUrl from "./CardMipsWorker.ts?worker";

/**
 * Uploads an atlas of cut-out pictures (cards: see GrassCards, TreeCards),
 * drawn into `pixels` (RGBA, rows in texture order: the first is v = 0) as `columns` x `rows` cells
 * of `cellPixels`; resolves with the texture once it's all uploaded.
 *
 * None of it holds up a frame: the mipmaps (CardMips) are made in a
 * worker, and the levels uploaded a few megabytes a frame (UploadBudget),
 * into storage allocated up front.
 *
 * The mipmaps: each level averaged from the one
 * above (colour weighted by coverage), then each cell's alpha scaled so that
 * as much of it passes the cut-out test (0.5) as at full size. Plain
 * mipmaps would average the alpha down until the pictures thin away with
 * distance. Texels with nothing in them get `background`, so edges blend to
 * it, not black.
 *
 * `fill` (0..1): how far each smaller level closes the gaps inside a
 * picture's outline, towards covering all of it: leafy crowns are mostly
 * gaps close up, but seen from afar, layers of leaves behind each other
 * look solid; kept as they were, the gaps show as holes. Never beyond the
 * outline (texels with nothing in them stay empty).
 */
export default async function UploadCardAtlas(gpu: GraphicsDevice, pixels: Uint8Array, width: number, height: number,
  columns: number, rows: number, cellPixels: number, maxLevel: number, background: readonly [number, number, number], fill = 0): Promise<GPUTexture> {
  const worker = new Worker(CardMipsWorkerUrl);
  const levels = await new Promise<Uint8Array[]>((resolve, reject) => {
    worker.onmessage = (event: MessageEvent<Uint8Array[]>) => resolve(event.data);
    worker.onerror = (event) => reject(new Error(event.message));
    const request: CardMipsRequest = { pixels, width, height, columns, rows, cellPixels, maxLevel, background: [...background], fill };
    worker.postMessage(request, [pixels.buffer]);
  }).finally(() => worker.terminate());

  const texture = gpu.Device.createTexture({
    label: 'card atlas',
    size: [width, height],
    format: 'rgba8unorm',
    mipLevelCount: levels.length,
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.COPY_SRC,
  });
  // A band of rows at a time, UploadBudget bytes a frame.
  let budget = UploadBudget;
  for (let l = 0; l < levels.length; l++) {
    const w = Math.max(1, width >> l), h = Math.max(1, height >> l);
    const rowsAtOnce = Math.max(1, Math.floor(UploadBudget / (w * 4)));
    for (let y = 0; y < h; y += rowsAtOnce) {
      if (budget <= 0) {
        await NextFrame();
        budget = UploadBudget;
      }
      const n = Math.min(rowsAtOnce, h - y);
      gpu.Device.queue.writeTexture({ texture, mipLevel: l, origin: [0, y] }, levels[l], { offset: y * w * 4, bytesPerRow: w * 4, rowsPerImage: n }, [w, n]);
      budget -= w * n * 4;
    }
  }
  return texture;
}

/** Most bytes of texture uploaded in a frame. */
const UploadBudget = 4 * 1024 * 1024;

/**
 * A buffer holding `data`, uploaded UploadBudget bytes a frame (a big
 * tree's vertices are tens of megabytes: all at once held up a frame).
 * `usage`: what it's for (GPUBufferUsage.VERTEX, INDEX, STORAGE...).
 */
export async function UploadBufferAsync(gpu: GraphicsDevice, data: Float32Array | Uint32Array, usage: number): Promise<GPUBuffer> {
  const buffer = gpu.Device.createBuffer({ size: Math.max(4, data.byteLength), usage: usage | GPUBufferUsage.COPY_DST });
  const step = UploadBudget / data.BYTES_PER_ELEMENT;
  for (let first = 0; first < data.length; first += step) {
    if (first > 0)
      await NextFrame();
    gpu.Device.queue.writeBuffer(buffer, first * data.BYTES_PER_ELEMENT, data, first, Math.min(step, data.length - first));
  }
  return buffer;
}

/** Resolves at the next animation frame: for spreading work out so no frame stalls. */
export function NextFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

/**
 * Reads textures back (RGBA bytes; rows top first, as drawn: the first row
 * is clip y = +1, which samples at v = 0) without stalling: copied on the
 * GPU, then mapped once done, a frame or more later. Each texture needs
 * COPY_SRC usage and an rgba8unorm format.
 */
export async function ReadPixelsAsync(gpu: GraphicsDevice, textures: GPUTexture[]): Promise<Uint8Array[]> {
  return Promise.all(textures.map((texture) => gpu.ReadTexture(texture)));
}
