import { Plants, type PlantName } from "../../verdant/Plants";
import type { ParamsPatch } from "../../verdant/package/Verdant";
import { ToleranceOf, type Tolerance } from "../../verdant/Site";

/**
 * The small plants that grow among the grass (Verdant's example presets:
 * src/verdant/Plants.ts): flowers in the meadows, ferns on the woods'
 * floor, succulents on dry ground. Which grows where comes from each
 * place's site and what each species tolerates of it (Verdant's ecology.*,
 * as the trees': Woods), and from the light: in the open, or under the
 * trees' crowns.
 *
 * Each stands (or not) in a cell of a grid HerbSpacing apart on the
 * terrain's chart, worked out a cell at a time as the player moves
 * (HerbMap) and kept in a small texture (HerbCellGLSL), which the plants'
 * own shaders place them by (HerbRenderer) and the grass's makes room for
 * them by (GrassRenderer): so the two always agree, and a plant stays put.
 *
 * A species' number is its place here (the texture holds it): a new one
 * goes at the end.
 */
export interface HerbSpecies {
  preset: PlantName;
  /** Verdant settings on top of its preset. */
  settings: ParamsPatch;
  /** Where it grows: out in the open, or under the trees' crowns. */
  light: 'open' | 'shade';
  /** The share of cells it stands in where it does best, 0..1. */
  cover: number;
  /** It grows in drifts about this far across, metres. */
  drift: number;
  /** The grass gives way within this far of it (at size 1), metres. */
  clear: number;
}

export const Herbs: HerbSpecies[] = [
  { preset: 'tulip', settings: {}, light: 'open', cover: 0.55, drift: 22, clear: 0.2 },
  { preset: 'aloe', settings: {}, light: 'open', cover: 0.22, drift: 40, clear: 0.5 },
  { preset: 'echeveria', settings: {}, light: 'open', cover: 0.4, drift: 12, clear: 0.14 },
  // (The ferns stand thinly: a frond is many small leaves, and on a phone a wood floor full of them cost a third of the frame.)
  // (A wood fern knee high, with fewer fronds and pinnae than the preset's: there are many of them under the trees.)
  { preset: 'fern', settings: { orders: [{ leaf: { sizeM: 0.6, pinnaPairCount: 14, leafDensity: 0.7 } }] }, light: 'shade', cover: 0.18, drift: 18, clear: 0.3 },
  // Bracken, the fern of drier, more acid woods (an oak wood's floor): Verdant's fern again, taller, with bracken's wider
  // tolerance of dry and acid soil and of heat in place of the preset's (a fern of damp ground). Its fronds stay once
  // divided, as the preset's: bracken's own are divided twice or more.
  {
    preset: 'fern', light: 'shade', cover: 0.16, drift: 26, clear: 0.4,
    settings: { ecology: { soilMoistureMin01: 0.25, soilPHMin: 3.5, warmestMonthMaxC: 32 }, orders: [{ leaf: { sizeM: 0.95, pinnaPairCount: 16, leafDensity: 0.6, bladeArch: 0.4 } }] },
  },
];

/** Each species' tolerance: its preset's, with what its settings change of it. */
export const HerbTolerances: Tolerance[] = Herbs.map((herb) => ToleranceOf({
  ...Plants[herb.preset], ecology: { ...(Plants[herb.preset].ecology as object), ...(herb.settings.ecology as object | undefined) },
}));

/** The grid's spacing, metres: three of the grass's cells (GrassRenderer's Tiers), so a tussock's cell is in one of these. */
export const HerbSpacing = 1.35;
/** The texture's cells across (they wrap); the plants are drawn out to HerbReach metres from the player, well inside it. */
export const HerbCells = 64;
export const HerbReach = 30;
/** A plant's size, by its texel's last number (0..1). */
export const HerbSizes = [0.75, 1.25];
/** Where in its cell a plant can stand (the share of the cell from its corner, and across): the grass that gives way to it is then all in its own cell. */
export const HerbInset = [0.25, 0.5];
/** Most species (the grass's shader holds each one's clearing). */
export const MaxHerbs = 8;

/**
 * The plant in a cell of the herbs' grid (HerbMap's texture, u_herbs): its
 * species' number (-1: none), where it stands on the chart (metres) and
 * its size.
 */
export const HerbCellGLSL = `
uniform lowp sampler2D u_herbs;
int herbIn(ivec2 c, out vec2 at, out float size) {
  vec4 texel = texelFetch(u_herbs, c & ${HerbCells - 1}, 0);
  at = (vec2(c) + ${HerbInset[0].toFixed(2)} + ${HerbInset[1].toFixed(2)} * texel.gb) * ${HerbSpacing.toFixed(2)};
  size = mix(${HerbSizes[0].toFixed(2)}, ${HerbSizes[1].toFixed(2)}, texel.a);
  return int(texel.r * 255.0 + 0.5) - 1;
}
`;
