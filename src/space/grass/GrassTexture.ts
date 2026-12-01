import GraphicsDevice from "../../core/GraphicsDevice";

/**
 * A tileable picture of grass seen from above, for the terrain's grassy
 * ground (see GrassDetailWGSL in TerrainRenderer): thousands of thin blades
 * drawn in layers, the lower ones darker (shaded by those above), the top
 * ones lighter, in greens with a little straw, over dark ground. It's made
 * once at load on a 2D canvas, with mipmaps (and anisotropic filtering: see
 * DetailSampler) so it fades to its average colour with distance instead of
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
  Texture: GPUTexture;
  /** The tile's average colour (linear 0..1 of the sRGB values), to turn samples into a tint about 1. */
  Mean: [number, number, number];
}

export default function CreateGrassTexture(gpu: GraphicsDevice): GrassTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = Size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = 'rgb(34, 46, 20)';
  ctx.fillRect(0, 0, Size, Size);
  ctx.lineCap = 'round';

  const random = SeededRandom(0x9e3779b9);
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

  return Upload(gpu, canvas);
}

/** Uploads a tile drawn on `canvas` as a mipmapped texture (sample it with DetailSampler, which repeats it), with its average colour. */
export function Upload(gpu: GraphicsDevice, canvas: HTMLCanvasElement): GrassTexture {
  const ctx = canvas.getContext('2d')!;
  const { width, height } = canvas;
  const pixels = ctx.getImageData(0, 0, width, height).data;
  const sum = [0, 0, 0];
  for (let i = 0; i < pixels.length; i += 4)
    for (let c = 0; c < 3; c++)
      sum[c] += pixels[i + c];
  const count = pixels.length / 4;
  const mean = sum.map((s) => s / count / 255) as [number, number, number];

  // Plain rgba8 (not sRGB), as before: the shader divides by Mean, worked out from these bytes.
  // The canvas's first row is the texture's first (v 0).
  const texture = gpu.Device.createTexture({
    label: 'terrain detail',
    size: [width, height],
    format: 'rgba8unorm',
    mipLevelCount: GraphicsDevice.MipLevels(width, height),
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
  });
  gpu.Device.queue.writeTexture({ texture }, pixels, { bytesPerRow: width * 4 }, [width, height]);
  gpu.GenerateMipmaps(texture);
  return { Texture: texture, Mean: mean };
}

/** The sampler for the detail textures: repeating, mipmapped, anisotropic. */
export function DetailSampler(gpu: GraphicsDevice): GPUSampler {
  return gpu.Sampler({
    addressModeU: 'repeat', addressModeV: 'repeat',
    magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear',
    maxAnisotropy: 8,
  });
}

/** A seeded random number generator (mulberry32), 0..1. */
export function SeededRandom(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The ground the meadow tile covers, metres (a power of two: see GrassPeriod). */
export const MeadowTileMetres = 4;
const MeadowSize = 1024;
/** Tussocks per side of the meadow tile: on a jittered grid, as GrassRenderer places them (about 0.9 m apart). */
const MeadowCells = 5;

/**
 * The meadow from further off: what the field of 3D tussocks (GrassRenderer)
 * looks like when its blades are too small to see one by one, matched
 * against renders of the field drawn entirely in 3D. Overlapping tussocks
 * on the same jittered grid, each a crown of blades leaning out from its
 * centre: dark at the base and in the gaps, lightest where the blades
 * arch over, each tussock its own shade from fresh green to straw (as the
 * 3D tussocks' tips are).
 */
export function CreateMeadowTexture(gpu: GraphicsDevice): GrassTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = MeadowSize;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = 'rgb(40, 58, 24)';
  ctx.fillRect(0, 0, MeadowSize, MeadowSize);
  ctx.lineCap = 'round';
  const random = SeededRandom(0x51ed27);
  const metre = MeadowSize / MeadowTileMetres;
  const cell = MeadowSize / MeadowCells;

  // The tussocks, in a random order so none is always on top.
  const tussocks: { x: number, y: number, radius: number, hue: number }[] = [];
  for (let j = 0; j < MeadowCells; j++)
    for (let i = 0; i < MeadowCells; i++) {
      if (random() < 0.12)
        continue;   // the odd gap, as on the terrain's patchy grass
      tussocks.push({
        x: (i + 0.15 + 0.7 * random()) * cell,
        y: (j + 0.15 + 0.7 * random()) * cell,
        radius: (0.42 + 0.18 * random()) * metre,
        hue: random(),
      });
    }
  tussocks.sort(() => random() - 0.5);

  const green: [number, number, number] = [72, 116, 38], tipGreen: [number, number, number] = [108, 158, 56], straw: [number, number, number] = [174, 168, 78];
  const rgb = (c: number[], k: number) => `rgb(${Math.min(255, c[0] * k)}, ${Math.min(255, c[1] * k)}, ${Math.min(255, c[2] * k)})`;
  for (const t of tussocks) {
    const tip = tipGreen.map((c, k) => c + (straw[k] - c) * t.hue * 0.6);
    // Blades from the crown, the lower (darker) ones first.
    const blades = 120;
    for (let b = 0; b < blades; b++) {
      const layer = b / blades;
      const angle = random() * Math.PI * 2;
      // From anywhere in the crown, so the tussock is a mound, not a star.
      const crown = t.radius * 0.3 * Math.sqrt(random()), crownAngle = random() * Math.PI * 2;
      const cx = t.x + Math.cos(crownAngle) * crown, cy = t.y + Math.sin(crownAngle) * crown;
      const reach = t.radius * (0.35 + 0.6 * random());
      const bend = (random() - 0.5) * 0.9;
      const width = (0.006 + 0.008 * random()) * metre;
      const shade = 0.7 + 0.4 * layer;
      const point = (f: number) => [cx + Math.cos(angle + bend * f) * reach * f, cy + Math.sin(angle + bend * f) * reach * f];
      const [p0, p1, p2, p3] = [point(0.05), point(0.4), point(0.75), point(1)];
      const span = reach + width;
      const xs = [0, ...(t.x < span ? [MeadowSize] : []), ...(t.x > MeadowSize - span ? [-MeadowSize] : [])];
      const ys = [0, ...(t.y < span ? [MeadowSize] : []), ...(t.y > MeadowSize - span ? [-MeadowSize] : [])];
      // Base (in the crown's shade), the arch (lit), the tip.
      const segments: [number[], number[], string, number][] = [
        [p0, p1, rgb(green, shade * 0.75), width],
        [p1, p2, rgb(tip, shade * 0.95), width],
        [p2, p3, rgb(tip, shade * 0.85), width * 0.7],
      ];
      for (const dx of xs)
        for (const dy of ys)
          for (const [a, z, colour, w] of segments) {
            ctx.strokeStyle = colour;
            ctx.lineWidth = w;
            ctx.beginPath();
            ctx.moveTo(a[0] + dx, a[1] + dy);
            ctx.lineTo(z[0] + dx, z[1] + dy);
            ctx.stroke();
          }
    }
  }
  return Upload(gpu, canvas);
}

/** The ground the soil tile covers, metres (a power of two: see GrassPeriod). */
export const SoilTileMetres = 1;
const SoilSize = 512;

/**
 * The ground under the 3D tussocks, close to the player, where they hide
 * most of it and the gaps between them should show what's really there:
 * earth in blotchy browns, small stones, and a thatch of dead, flattened
 * grass, with the odd green shoot. Colours, not a tint (see GrassDetailWGSL).
 */
export function CreateSoilTexture(gpu: GraphicsDevice): GrassTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SoilSize;
  const ctx = canvas.getContext('2d')!;
  const random = SeededRandom(0x5011);
  ctx.fillStyle = 'rgb(72, 56, 38)';
  ctx.fillRect(0, 0, SoilSize, SoilSize);
  // Draws `draw` at (x, y) and again across each edge it's within `reach` of, so the tile repeats seamlessly.
  const wrapped = (x: number, y: number, reach: number, draw: (x: number, y: number) => void) => {
    const xs = [0, ...(x < reach ? [SoilSize] : []), ...(x > SoilSize - reach ? [-SoilSize] : [])];
    const ys = [0, ...(y < reach ? [SoilSize] : []), ...(y > SoilSize - reach ? [-SoilSize] : [])];
    for (const dx of xs)
      for (const dy of ys)
        draw(x + dx, y + dy);
  };

  // Earth: soft blotches, darker and lighter.
  for (let i = 0; i < 500; i++) {
    const x = random() * SoilSize, y = random() * SoilSize, r = 4 + 26 * random() * random();
    const k = random();
    ctx.fillStyle = `rgba(${48 + 54 * k}, ${36 + 44 * k}, ${24 + 32 * k}, 0.35)`;
    wrapped(x, y, r, (px, py) => { ctx.beginPath(); ctx.arc(px, py, r, 0, Math.PI * 2); ctx.fill(); });
  }
  // Small stones.
  for (let i = 0; i < 140; i++) {
    const x = random() * SoilSize, y = random() * SoilSize, r = 1.2 + 2.8 * random();
    const k = 0.8 + 0.4 * random();
    ctx.fillStyle = `rgb(${108 * k}, ${100 * k}, ${88 * k})`;
    wrapped(x, y, r * 1.5, (px, py) => { ctx.beginPath(); ctx.ellipse(px, py, r * 1.4, r, random() * Math.PI, 0, Math.PI * 2); ctx.fill(); });
  }
  // Thatch: dead blades lying every which way, straw to dark brown, and a few green shoots.
  ctx.lineCap = 'round';
  const blades: [number, number, number, number, number][] = [
    [1400, 150, 132, 82], [900, 118, 98, 60], [700, 84, 68, 44], [260, 88, 128, 44],
  ].map(([n, r, g, b]) => [n, r, g, b, 0]);
  for (const [count, r, g, b] of blades)
    for (let i = 0; i < count; i++) {
      const x = random() * SoilSize, y = random() * SoilSize;
      const angle = random() * Math.PI * 2, length = 12 + 40 * random();
      const k = 0.8 + 0.4 * random();
      ctx.strokeStyle = `rgb(${r * k}, ${g * k}, ${b * k})`;
      ctx.lineWidth = 1 + 1.4 * random();
      const ex = Math.cos(angle) * length, ey = Math.sin(angle) * length;
      wrapped(x, y, length + 2, (px, py) => { ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + ex, py + ey); ctx.stroke(); });
    }
  return Upload(gpu, canvas);
}
