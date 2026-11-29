/**
 * A tileable picture of grass seen from above, for the terrain's grassy
 * ground (see GrassDetailGLSL in TerrainRenderer): thousands of thin blades
 * drawn in layers, the lower ones darker (shaded by those above), the top
 * ones lighter, in greens with a little straw, over dark ground. It's made
 * once at load on a 2D canvas, with mipmaps (and anisotropic filtering where
 * the GPU has it) so it fades to its average colour with distance instead of
 * shimmering.
 *
 * The same blades every time (a seeded random), so every player sees the
 * same grass.
 */

/** Pixels across; the tile covers TileMetres on the ground. */
const Size = 512;
/** The ground one tile covers, metres (a power of two: see GrassPeriod). */
export const TileMetres = 1;

/** Blade colours (sRGB), and how often each comes up. */
const Palette: [number, number, number, number][] = [
  [48, 84, 28, 3],     // deep green
  [72, 116, 38, 4],    // green
  [98, 144, 48, 3],    // fresh green
  [132, 156, 58, 1.5], // yellow-green
  [168, 158, 92, 0.5], // straw
];
/** Blades per layer, bottom to top, and each layer's brightness. */
const Layers: [number, number][] = [[3200, 0.5], [2800, 0.68], [2400, 0.85], [1800, 1.05]];

export interface GrassTexture {
  Texture: WebGLTexture;
  /** The tile's average colour (linear 0..1 of the sRGB values), to turn samples into a tint about 1. */
  Mean: [number, number, number];
}

export default function CreateGrassTexture(gl: WebGL2RenderingContext): GrassTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = Size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = 'rgb(34, 46, 20)';
  ctx.fillRect(0, 0, Size, Size);
  ctx.lineCap = 'round';

  let seed = 0x9e3779b9;
  const random = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const totalWeight = Palette.reduce((sum, [, , , w]) => sum + w, 0);
  const pickColour = () => {
    let r = random() * totalWeight;
    for (const colour of Palette) {
      r -= colour[3];
      if (r <= 0)
        return colour;
    }
    return Palette[0];
  };

  for (const [count, brightness] of Layers) {
    for (let i = 0; i < count; i++) {
      // A blade seen from above: a short, slightly curved stroke from its
      // root, falling any which way, lighter towards the tip.
      const x = random() * Size, y = random() * Size;
      const angle = random() * Math.PI * 2;
      const length = (0.015 + 0.06 * random() * random()) * Size / TileMetres;
      const bend = (random() - 0.5) * 0.8;
      const width = 1 + random() * 1.8;
      const [r, g, b] = pickColour();
      const shade = brightness * (0.85 + 0.3 * random());
      const mid = [x + Math.cos(angle) * length * 0.5, y + Math.sin(angle) * length * 0.5];
      const tip = [x + Math.cos(angle + bend) * length, y + Math.sin(angle + bend) * length];
      const colour = (k: number) => `rgb(${Math.min(255, r * shade * k)}, ${Math.min(255, g * shade * k)}, ${Math.min(255, b * shade * k)})`;
      // Drawn again across each edge it crosses, so the tile repeats seamlessly.
      const reach = length + width;
      const xs = [0, ...(x < reach ? [Size] : []), ...(x > Size - reach ? [-Size] : [])];
      const ys = [0, ...(y < reach ? [Size] : []), ...(y > Size - reach ? [-Size] : [])];
      for (const dx of xs)
        for (const dy of ys) {
          ctx.lineWidth = width;
          ctx.strokeStyle = colour(0.8);
          ctx.beginPath();
          ctx.moveTo(x + dx, y + dy);
          ctx.lineTo(mid[0] + dx, mid[1] + dy);
          ctx.stroke();
          ctx.lineWidth = width * 0.75;
          ctx.strokeStyle = colour(1.15);
          ctx.beginPath();
          ctx.moveTo(mid[0] + dx, mid[1] + dy);
          ctx.lineTo(tip[0] + dx, tip[1] + dy);
          ctx.stroke();
        }
    }
  }

  // The average colour, for normalising.
  const pixels = ctx.getImageData(0, 0, Size, Size).data;
  const sum = [0, 0, 0];
  for (let i = 0; i < pixels.length; i += 4)
    for (let c = 0; c < 3; c++)
      sum[c] += pixels[i + c];
  const count = pixels.length / 4;
  const mean = sum.map((s) => s / count / 255) as [number, number, number];

  const texture = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  const anisotropic = gl.getExtension('EXT_texture_filter_anisotropic');
  if (anisotropic)
    gl.texParameterf(gl.TEXTURE_2D, anisotropic.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(anisotropic.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.bindTexture(gl.TEXTURE_2D, null);
  return { Texture: texture, Mean: mean };
}
