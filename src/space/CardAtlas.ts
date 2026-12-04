import type { CardMipsRequest } from "./CardMipsWorker";
import CardMipsWorkerUrl from "./CardMipsWorker.ts?worker";

/**
 * Uploads an atlas of cut-out pictures (cards: see GrassCards, TreeCards),
 * drawn into `pixels` (RGBA, rows bottom first) as `columns` x `rows` cells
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
export default async function UploadCardAtlas(gl: WebGL2RenderingContext, pixels: Uint8Array, width: number, height: number,
  columns: number, rows: number, cellPixels: number, maxLevel: number, background: readonly [number, number, number], fill = 0): Promise<WebGLTexture> {
  const levels = await CardMipsAsync(pixels, width, height, columns, rows, cellPixels, maxLevel, background, fill);
  const texture = CreateCardAtlas(gl, width, height, levels.length);
  await UploadCardLevels(gl, texture, levels, 0, 0, width, height);
  return texture;
}

/** CardMips for `pixels` (as UploadCardAtlas takes them), in a worker: each level, the full size first. */
export async function CardMipsAsync(pixels: Uint8Array, width: number, height: number, columns: number, rows: number, cellPixels: number,
  maxLevel: number, background: readonly [number, number, number], fill = 0): Promise<Uint8Array[]> {
  const worker = new Worker(CardMipsWorkerUrl);
  return new Promise<Uint8Array[]>((resolve, reject) => {
    worker.onmessage = (event: MessageEvent<Uint8Array[]>) => resolve(event.data);
    worker.onerror = (event) => reject(new Error(event.message));
    const request: CardMipsRequest = { pixels, width, height, columns, rows, cellPixels, maxLevel, background: [...background], fill };
    worker.postMessage(request, [pixels.buffer]);
  }).finally(() => worker.terminate());
}

/** An atlas's texture, `levels` mip levels, nothing in it yet (all clear: every card cut out). */
export function CreateCardAtlas(gl: WebGL2RenderingContext, width: number, height: number, levels: number): WebGLTexture {
  const texture = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texStorage2D(gl.TEXTURE_2D, levels, gl.RGBA8, width, height);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, levels - 1);
  gl.bindTexture(gl.TEXTURE_2D, null);
  return texture;
}

/**
 * Uploads `levels` (a picture `width` x `height` and its mipmaps: see
 * CardMipsAsync) into `texture` at (x, y) (in full-size texels; each level
 * at that, halved), a band of rows at a time, UploadBudget bytes a frame.
 */
export async function UploadCardLevels(gl: WebGL2RenderingContext, texture: WebGLTexture, levels: Uint8Array[], x: number, y: number, width: number, height: number) {
  let budget = UploadBudget;
  for (let l = 0; l < levels.length; l++) {
    const w = Math.max(1, width >> l), h = Math.max(1, height >> l);
    const rowsAtOnce = Math.max(1, Math.floor(UploadBudget / (w * 4)));
    for (let row = 0; row < h; row += rowsAtOnce) {
      if (budget <= 0) {
        await NextFrame();
        budget = UploadBudget;
      }
      const n = Math.min(rowsAtOnce, h - row);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texSubImage2D(gl.TEXTURE_2D, l, x >> l, (y >> l) + row, w, n, gl.RGBA, gl.UNSIGNED_BYTE, levels[l].subarray(row * w * 4, (row + n) * w * 4));
      gl.bindTexture(gl.TEXTURE_2D, null);
      budget -= w * n * 4;
    }
  }
}

/** Most bytes of texture uploaded in a frame. */
const UploadBudget = 4 * 1024 * 1024;

/**
 * A buffer holding `data`, uploaded UploadBudget bytes a frame (a big
 * tree's vertices are tens of megabytes: all at once held up a frame):
 * vertices (Float32Array) for ARRAY_BUFFER, indices (Uint32Array) for
 * ELEMENT_ARRAY_BUFFER. (WebGL fixes a buffer's kind when it's first bound,
 * so each is uploaded through its own target; indices with no vertex array
 * bound, the one that was put back after.)
 */
export async function UploadBufferAsync(gl: WebGL2RenderingContext, data: Float32Array | Uint32Array): Promise<WebGLBuffer> {
  const buffer = gl.createBuffer()!;
  const target = data instanceof Uint32Array ? gl.ELEMENT_ARRAY_BUFFER : gl.ARRAY_BUFFER;
  const step = UploadBudget / data.BYTES_PER_ELEMENT;
  for (let first = 0; first < data.length || first === 0; first += step) {
    if (first > 0)
      await NextFrame();
    const vertexArray = target === gl.ELEMENT_ARRAY_BUFFER ? gl.getParameter(gl.VERTEX_ARRAY_BINDING) as WebGLVertexArrayObject | null : null;
    if (target === gl.ELEMENT_ARRAY_BUFFER)
      gl.bindVertexArray(null);
    gl.bindBuffer(target, buffer);
    if (first === 0)
      gl.bufferData(target, data.byteLength, gl.STATIC_DRAW);
    if (data.length)
      gl.bufferSubData(target, first * data.BYTES_PER_ELEMENT, data, first, Math.min(step, data.length - first));
    gl.bindBuffer(target, null);
    if (target === gl.ELEMENT_ARRAY_BUFFER)
      gl.bindVertexArray(vertexArray);
  }
  return buffer;
}

/** Resolves at the next animation frame: for spreading work out so no frame stalls. */
export function NextFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

/**
 * Reads `framebuffer`'s colour attachments back (RGBA bytes, rows bottom
 * first) without stalling: copied into buffers on the GPU, then fetched
 * once a fence says the copy's done, a frame or more later.
 */
export async function ReadPixelsAsync(gl: WebGL2RenderingContext, framebuffer: WebGLFramebuffer, attachments: number,
  width: number, height: number): Promise<Uint8Array[]> {
  const size = width * height * 4;
  gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
  const buffers = Array.from({ length: attachments }, (_, i) => {
    const buffer = gl.createBuffer()!;
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
    gl.bufferData(gl.PIXEL_PACK_BUFFER, size, gl.STREAM_READ);
    gl.readBuffer(gl.COLOR_ATTACHMENT0 + i);
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, 0);
    return buffer;
  });
  gl.readBuffer(gl.COLOR_ATTACHMENT0);
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)!;
  gl.flush();
  while (gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED)
    await NextFrame();
  gl.deleteSync(fence);
  return buffers.map((buffer) => {
    const data = new Uint8Array(size);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
    gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, data);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    gl.deleteBuffer(buffer);
    return data;
  });
}
