/**
 * Card atlases (cut-out pictures: see GrassCards, TreeCards): their
 * textures (their mipmaps made on the GPU: CardMipsGpu), and spreading
 * uploads over frames.
 */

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

/** Most bytes uploaded in a frame. */
const UploadBudget = 4 * 1024 * 1024;

/**
 * A buffer holding `data`, uploaded UploadBudget bytes a frame (a big
 * tree's vertices are tens of megabytes: all at once held up a frame):
 * vertices (Float32Array) for ARRAY_BUFFER, indices (Uint32Array) for
 * ELEMENT_ARRAY_BUFFER. (WebGL fixes a buffer's kind when it's first bound,
 * so each is uploaded through its own target; indices with no vertex array
 * bound, and none bound after: as everywhere, between draws none is.)
 */
export async function UploadBufferAsync(gl: WebGL2RenderingContext, data: Float32Array | Uint32Array): Promise<WebGLBuffer> {
  const buffer = gl.createBuffer()!;
  const target = data instanceof Uint32Array ? gl.ELEMENT_ARRAY_BUFFER : gl.ARRAY_BUFFER;
  const step = UploadBudget / data.BYTES_PER_ELEMENT;
  for (let first = 0; first < data.length || first === 0; first += step) {
    if (first > 0)
      await NextFrame();
    if (target === gl.ELEMENT_ARRAY_BUFFER)
      gl.bindVertexArray(null);
    gl.bindBuffer(target, buffer);
    if (first === 0)
      gl.bufferData(target, data.byteLength, gl.STATIC_DRAW);
    if (data.length)
      gl.bufferSubData(target, first * data.BYTES_PER_ELEMENT, data, first, Math.min(step, data.length - first));
    gl.bindBuffer(target, null);
  }
  return buffer;
}

/** Resolves at the next animation frame: for spreading work out so no frame stalls. */
export function NextFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}
