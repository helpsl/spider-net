/** Atlas size and cell size: 16 × 16 cells of 64 pixels, like Shadertoy's "Font 1". */
const Size = 1024;
const Cell = Size / 16;
/** Pixels of distance from the outline to alpha 0 (outside) or 1 (inside). */
const Spread = 12;
/** Stands in for infinity in the distance transform (squared pixels). */
const Far = 1e20;

/**
 * A font atlas laid out like Shadertoy's "Font 1" texture, drawn here from
 * the system's monospace font: 16 × 16 cells in ASCII order, row 0 at the
 * top, white glyphs whose alpha is a signed distance field (0.5 on the
 * outline, rising inside), so shaders that read Font 1's .w work unchanged.
 */
export default function CreateFontAtlas(): ImageData {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = Size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx)
    throw new Error('FontAtlas: 2D canvas unavailable');
  ctx.fillStyle = 'white';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.font = `bold ${Cell * 0.8}px ui-monospace, Menlo, Consolas, "DejaVu Sans Mono", "Droid Sans Mono", monospace`;
  for (let c = 33; c < 127; c++) {
    const x = (c % 16) * Cell, y = Math.floor(c / 16) * Cell;
    // Widened to fill more of the cell: shaders space text a whole cell per character.
    ctx.setTransform(1.3, 0, 0, 1, x + Cell / 2, y + Cell * 0.78);
    ctx.fillText(String.fromCharCode(c), 0, 0);
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);

  const image = ctx.getImageData(0, 0, Size, Size);
  const data = image.data;
  const inside = new Float64Array(Cell * Cell), outside = new Float64Array(Cell * Cell);
  for (let cy = 0; cy < 16; cy++) {
    for (let cx = 0; cx < 16; cx++) {
      // Per cell: distances never reach a neighbouring glyph.
      for (let y = 0; y < Cell; y++) {
        for (let x = 0; x < Cell; x++) {
          const coverage = data[((cy * Cell + y) * Size + cx * Cell + x) * 4 + 3] / 255;
          inside[y * Cell + x] = coverage > 0.5 ? Far : 0;
          outside[y * Cell + x] = coverage > 0.5 ? 0 : Far;
        }
      }
      distanceTransform(inside, Cell);
      distanceTransform(outside, Cell);
      for (let y = 0; y < Cell; y++) {
        for (let x = 0; x < Cell; x++) {
          const i = y * Cell + x;
          // Positive inside the glyph; the half-pixel puts 0 on the outline.
          const d = inside[i] > 0 ? Math.sqrt(inside[i]) - 0.5 : 0.5 - Math.sqrt(outside[i]);
          const p = ((cy * Cell + y) * Size + cx * Cell + x) * 4;
          data[p] = data[p + 1] = data[p + 2] = 255;
          data[p + 3] = Math.round(Math.min(1, Math.max(0, 0.5 + d / (2 * Spread))) * 255);
        }
      }
    }
  }
  return image;
}

/**
 * Squared Euclidean distance to the nearest zero, in place, on an n × n grid
 * (Felzenszwalb and Huttenlocher's separable transform).
 */
function distanceTransform(grid: Float64Array, n: number) {
  const f = new Float64Array(n), d = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
  const pass = (get: (i: number) => number, set: (i: number, value: number) => void) => {
    for (let i = 0; i < n; i++)
      f[i] = get(i);
    let k = 0;
    v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
    for (let q = 1; q < n; q++) {
      let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      while (s <= z[k]) {
        k--;
        s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      }
      k++;
      v[k] = q; z[k] = s; z[k + 1] = Infinity;
    }
    k = 0;
    for (let q = 0; q < n; q++) {
      while (z[k + 1] < q)
        k++;
      d[q] = (q - v[k]) * (q - v[k]) + f[v[k]];
    }
    for (let i = 0; i < n; i++)
      set(i, d[i]);
  };
  for (let x = 0; x < n; x++)
    pass((i) => grid[i * n + x], (i, value) => { grid[i * n + x] = value; });
  for (let y = 0; y < n; y++)
    pass((i) => grid[y * n + i], (i, value) => { grid[y * n + i] = value; });
}
