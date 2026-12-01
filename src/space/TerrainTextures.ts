import type GraphicsDevice from "../core/GraphicsDevice";
import { SeededRandom, Upload, type GrassTexture } from "./grass/GrassTexture";

/**
 * Detail textures for the terrain's sand, rock and snow (see
 * GrassDetailWGSL in TerrainRenderer), made once at load on a 2D canvas
 * like the grass's: tileable, mipmapped (so they fade to their average with
 * distance, without shimmer), and the same for every player (seeded). The
 * shader uses them as tints about 1 (dividing by their average colour) on
 * each material's own colour, so the terrain's colours stay as they were
 * from afar.
 */

export type DetailTexture = GrassTexture;

/** The ground each tile covers, metres (powers of two, dividing TerrainRenderer's GrassPeriod). */
export const SandTileMetres = 1;
export const RockTileMetres = 4;
export const SnowTileMetres = 4;
const Size = 512;

/** A canvas to draw a tile on, filled with `fill`, and a way to draw things so the tile repeats seamlessly. */
function Tile(fill: string) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = Size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = fill;
  ctx.fillRect(0, 0, Size, Size);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  /** Draws `draw` at (x, y), and again across each edge it's within `reach` of. */
  const wrapped = (x: number, y: number, reach: number, draw: (x: number, y: number) => void) => {
    const xs = [0, ...(x < reach ? [Size] : []), ...(x > Size - reach ? [-Size] : [])];
    const ys = [0, ...(y < reach ? [Size] : []), ...(y > Size - reach ? [-Size] : [])];
    for (const dx of xs)
      for (const dy of ys)
        draw(x + dx, y + dy);
  };
  const blot = (x: number, y: number, r: number, colour: string) => {
    ctx.fillStyle = colour;
    wrapped(x, y, r, (px, py) => { ctx.beginPath(); ctx.arc(px, py, r, 0, Math.PI * 2); ctx.fill(); });
  };
  return { canvas, ctx, wrapped, blot };
}

/**
 * Sand: wind ripples about 8 cm apart (wavy, each a lit crest and a shaded
 * trough), over grains of mixed tones, with the odd shell fragment.
 */
export function CreateSandTexture(gpu: GraphicsDevice): DetailTexture {
  const { canvas, ctx, wrapped, blot } = Tile('rgb(196, 180, 132)');
  const random = SeededRandom(0x5a4d);
  // Patches a little lighter and darker.
  for (let i = 0; i < 160; i++)
    blot(random() * Size, random() * Size, 10 + 40 * random(), random() < 0.5 ? 'rgba(160, 142, 100, 0.12)' : 'rgba(224, 210, 166, 0.12)');
  // Ripples: across the tile, wavy with whole numbers of waves (so they tile).
  const ripples = 12;
  for (let r = 0; r < ripples; r++) {
    const y0 = (r + random() * 0.3) * Size / ripples;
    const waves = [1, 2, 3].map((k) => ({ k, a: (2 + 6 * random()) / k, phase: random() * Math.PI * 2 }));
    const yAt = (x: number) => y0 + waves.reduce((sum, w) => sum + w.a * Math.sin(w.k * x / Size * Math.PI * 2 + w.phase), 0);
    const band = (offset: number, colour: string, width: number) => {
      ctx.strokeStyle = colour;
      ctx.lineWidth = width;
      for (const dy of [-Size, 0, Size]) {
        ctx.beginPath();
        for (let x = 0; x <= Size; x += 8)
          (x === 0 ? ctx.moveTo : ctx.lineTo).call(ctx, x, yAt(x) + offset + dy);
        ctx.stroke();
      }
    };
    band(3, 'rgba(150, 132, 92, 0.45)', 7);    // the trough, in the crest's shade
    band(-3, 'rgba(232, 220, 180, 0.4)', 5);   // the lit crest
  }
  // Grains.
  for (let i = 0; i < 24000; i++) {
    const k = random();
    ctx.fillStyle = k < 0.15 ? 'rgba(110, 96, 70, 0.7)' : k > 0.9 ? 'rgba(245, 238, 215, 0.7)' : `rgba(${170 + 50 * random()}, ${155 + 45 * random()}, ${110 + 40 * random()}, 0.5)`;
    ctx.fillRect(random() * Size, random() * Size, 1, 1);
  }
  // Shell fragments.
  for (let i = 0; i < 25; i++) {
    const x = random() * Size, y = random() * Size, r = 1.5 + 2.5 * random();
    wrapped(x, y, r * 2, (px, py) => {
      ctx.fillStyle = 'rgba(240, 232, 220, 0.9)';
      ctx.beginPath(); ctx.ellipse(px, py, r * 1.6, r, random() * Math.PI, 0, Math.PI * 2); ctx.fill();
    });
  }
  return Upload(gpu, canvas);
}

/**
 * Rock: weathered stone in blotchy greys and browns, cracks (dark, with a
 * lit edge), grit, and patches of pale lichen.
 */
export function CreateRockTexture(gpu: GraphicsDevice): DetailTexture {
  const { canvas, ctx, blot } = Tile('rgb(108, 100, 92)');
  const random = SeededRandom(0x40c4);
  // Weathering: soft blotches, big to small.
  for (let i = 0; i < 900; i++) {
    const r = 3 + 50 * random() * random(), k = random();
    blot(random() * Size, random() * Size, r, `rgba(${70 + 80 * k}, ${64 + 74 * k}, ${58 + 66 * k}, 0.18)`);
  }
  // Cracks: wandering lines, branching now and then.
  const crack = (x: number, y: number, angle: number, length: number, width: number) => {
    const points: [number, number][] = [[x, y]];
    for (let s = 0; s < length; s += 6) {
      angle += (random() - 0.5) * 0.7;
      x += Math.cos(angle) * 6;
      y += Math.sin(angle) * 6;
      points.push([x, y]);
      if (random() < 0.04 && width > 1)
        crack(x, y, angle + (random() < 0.5 ? 1 : -1) * (0.5 + random()), length * 0.4, width * 0.6);
    }
    for (const [offset, colour, w] of [[1.2, 'rgba(170, 162, 150, 0.5)', width], [0, 'rgba(38, 34, 30, 0.85)', width]] as const)
      for (const dx of [-Size, 0, Size])
        for (const dy of [-Size, 0, Size]) {
          ctx.strokeStyle = colour;
          ctx.lineWidth = w;
          ctx.beginPath();
          points.forEach(([px, py], i) => (i ? ctx.lineTo : ctx.moveTo).call(ctx, px + dx + offset, py + dy + offset));
          ctx.stroke();
        }
  };
  for (let i = 0; i < 14; i++)
    crack(random() * Size, random() * Size, random() * Math.PI * 2, 60 + 200 * random(), 1 + 2 * random());
  // Grit.
  for (let i = 0; i < 16000; i++) {
    const k = random();
    ctx.fillStyle = `rgba(${60 + 120 * k}, ${56 + 112 * k}, ${50 + 100 * k}, 0.35)`;
    ctx.fillRect(random() * Size, random() * Size, 1 + random(), 1 + random());
  }
  // Lichen: clusters of small pale spots.
  for (let i = 0; i < 18; i++) {
    const cx = random() * Size, cy = random() * Size;
    const colour = random() < 0.7 ? 'rgba(180, 186, 140, 0.5)' : 'rgba(196, 150, 80, 0.45)';
    for (let j = 0; j < 20; j++) {
      const a = random() * Math.PI * 2, d = 14 * Math.sqrt(random());
      blot(cx + Math.cos(a) * d, cy + Math.sin(a) * d, 1 + 3 * random(), colour);
    }
  }
  return Upload(gpu, canvas);
}

/**
 * Snow: soft drifts (bluish where they dip into shade) and long, low wind
 * ridges, with a faint grain. Its sparkle is in the shader.
 */
export function CreateSnowTexture(gpu: GraphicsDevice): DetailTexture {
  const { canvas, ctx, blot } = Tile('rgb(236, 240, 246)');
  const random = SeededRandom(0x5e0f);
  // Drifts: soft hollows (shaded, bluish) and mounds (bright).
  for (let i = 0; i < 260; i++) {
    const r = 10 + 60 * random();
    blot(random() * Size, random() * Size, r, random() < 0.5 ? 'rgba(196, 210, 232, 0.12)' : 'rgba(255, 255, 255, 0.14)');
  }
  // Wind ridges: long gentle curves, a shaded and a lit side.
  const ridges = 9;
  for (let r = 0; r < ridges; r++) {
    const y0 = (r + random()) * Size / ridges;
    const waves = [1, 2].map((k) => ({ k, a: (6 + 14 * random()) / k, phase: random() * Math.PI * 2 }));
    const yAt = (x: number) => y0 + waves.reduce((sum, w) => sum + w.a * Math.sin(w.k * x / Size * Math.PI * 2 + w.phase), 0);
    for (const [offset, colour, width] of [[4, 'rgba(178, 196, 222, 0.28)', 9], [-3, 'rgba(255, 255, 255, 0.5)', 5]] as const)
      for (const dy of [-Size, 0, Size]) {
        ctx.strokeStyle = colour;
        ctx.lineWidth = width;
        ctx.beginPath();
        for (let x = 0; x <= Size; x += 8)
          (x === 0 ? ctx.moveTo : ctx.lineTo).call(ctx, x, yAt(x) + offset + dy);
        ctx.stroke();
      }
  }
  // Grain.
  for (let i = 0; i < 10000; i++) {
    ctx.fillStyle = random() < 0.5 ? 'rgba(210, 220, 236, 0.4)' : 'rgba(255, 255, 255, 0.6)';
    ctx.fillRect(random() * Size, random() * Size, 1, 1);
  }
  return Upload(gpu, canvas);
}
