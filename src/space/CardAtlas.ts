/**
 * Uploads an atlas of cut-out pictures (cards: see GrassCards, TreeCards),
 * drawn into `pixels` (RGBA, rows bottom first) as `columns` x `rows` cells
 * of `cellPixels`, with mipmaps made here: each level averaged from the one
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
export default function UploadCardAtlas(gl: WebGL2RenderingContext, pixels: Uint8Array, width: number, height: number,
  columns: number, rows: number, cellPixels: number, maxLevel: number, background: readonly [number, number, number], fill = 0) {
  const texture = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, maxLevel);

  // Premultiplied colour and alpha, 0..1, for averaging.
  let w = width, h = height;
  let level = new Float32Array(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const a = pixels[i * 4 + 3] / 255;
    for (let c = 0; c < 3; c++)
      level[i * 4 + c] = pixels[i * 4 + c] / 255 * a;
    level[i * 4 + 3] = a;
  }
  // Each cell's coverage at full size: the share of it the cut-out keeps.
  const coverage = (data: Float32Array, lw: number, cell: number, cx: number, cy: number, scale: number) => {
    let kept = 0;
    for (let y = 0; y < cell; y++)
      for (let x = 0; x < cell; x++)
        if (data[((cy * cell + y) * lw + cx * cell + x) * 4 + 3] * scale >= 0.5)
          kept++;
    return kept / (cell * cell);
  };
  const target: number[] = [];
  for (let cy = 0; cy < rows; cy++)
    for (let cx = 0; cx < columns; cx++)
      target.push(coverage(level, w, cellPixels, cx, cy, 1));

  for (let l = 0; l <= maxLevel; l++) {
    const cell = cellPixels >> l;
    // Each cell's alpha scale: found by bisection to keep its coverage.
    const scales = target.map((kept, k) => {
      if (l === 0)
        return 1;
      const cx = k % columns, cy = Math.floor(k / columns);
      // Towards covering the whole outline (any texel with something in it), more at each smaller level.
      let wanted = kept;
      if (fill > 0) {
        const outline = coverage(level, w, cell, cx, cy, 25);
        wanted = kept + Math.max(0, outline - kept) * fill * (1 - 0.3 ** l);
      }
      let lo = 0.5, hi = 30;
      for (let step = 0; step < 14; step++) {
        const mid = (lo + hi) / 2;
        if (coverage(level, w, cell, cx, cy, mid) < wanted) lo = mid; else hi = mid;
      }
      return (lo + hi) / 2;
    });
    const out = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const a = level[i + 3];
        const scale = scales[Math.floor(y / cell) * columns + Math.floor(x / cell)];
        for (let c = 0; c < 3; c++)
          out[i + c] = a > 1e-4 ? Math.min(255, Math.round(level[i + c] / a * 255)) : Math.round(background[c] * 255);
        out[i + 3] = Math.min(255, Math.round(a * scale * 255));
      }
    gl.texImage2D(gl.TEXTURE_2D, l, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, out);
    if (l === maxLevel)
      break;
    // The next level: 2x2 averages (of premultiplied values).
    const nw = w >> 1, nh = h >> 1;
    const next = new Float32Array(nw * nh * 4);
    for (let y = 0; y < nh; y++)
      for (let x = 0; x < nw; x++)
        for (let c = 0; c < 4; c++)
          next[(y * nw + x) * 4 + c] = (level[((2 * y) * w + 2 * x) * 4 + c] + level[((2 * y) * w + 2 * x + 1) * 4 + c]
            + level[((2 * y + 1) * w + 2 * x) * 4 + c] + level[((2 * y + 1) * w + 2 * x + 1) * 4 + c]) / 4;
    level = next;
    w = nw;
    h = nh;
  }
  gl.bindTexture(gl.TEXTURE_2D, null);
  return texture;
}
