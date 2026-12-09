import { Plants, type PlantName } from "../../verdant/Plants";
import type { ParamsPatch } from "../../verdant/package/Verdant";
import type { TreeSpecies } from "./TreeTypes";

/**
 * Every species of tree and shrub the planet has (Verdant's example
 * presets: src/verdant/Plants.ts). Which grows where comes from each
 * place's site and what each species tolerates of it (Woods); only the
 * ones that grow round the player are grown and drawn (TreeCards).
 *
 * A species' number is its place here: the woods' noise goes by it, so a
 * new one goes at the end (elsewhere, every wood changes).
 */

/** How a species is grown unless it says otherwise: lighter than Verdant's own (its trees are for looking at one at a time). */
function grown(preset: PlantName): ParamsPatch {
  const plant = Plants[preset] as { orderCount?: number };
  return { ...((plant.orderCount ?? 0) > 4 ? { orderCount: 4 } : {}), maxAxes: 1500, orders: [{ segmentsPerM: 2 }] };
}
const hasNeedles = (preset: PlantName) => !!(Plants[preset] as { orders?: ({ needles?: unknown } | null)[] }).orders?.some((order) => order?.needles);

/** A species: grown the usual way, its leaves scaled as broad leaves or needles need at picture size, unless `over` says. */
function tree(preset: PlantName, over: Partial<TreeSpecies> = {}): TreeSpecies {
  return { preset, settings: grown(preset), leafScale: hasNeedles(preset) ? 2.6 : 2, tint: 1, trunkOrders: 1, density: 1, ...over };
}
/** Fronds, pads and rosettes are big enough to show as they are. */
const AsGrown = 1.2;
/** How thick they stand where they thrive: savanna and dry woodland's trees stand apart, scrub and desert plants further. */
const OpenWoodland = 0.7, Savanna = 0.35, Desert = 0.3;

export const Flora: TreeSpecies[] = [
  tree('oak', { leafScale: 1.7 }),
  tree('birch', { leafScale: 2.2, tint: 0.72 }),
  // (Verdant's pine preset leaves its needles' abscission at the default, 1:
  // they'd all fall in autumn. Pines keep theirs, as its spruce does.)
  tree('pine', { settings: { orderCount: 4, orders: [{ segmentsPerM: 2, needles: { perM: 1200 }, leaf: { abscission01: 0 } }] }, leafScale: 2.4 }),
  tree('spruce', { settings: { orderCount: 3, orders: [{ segmentsPerM: 2, needles: { perM: 800 } }] }, leafScale: 2.9, trunkOrders: 0 }),
  // (All four orders: the last is its hanging whips.)
  tree('willow', { settings: { maxAxes: 1500, orders: [{ segmentsPerM: 2 }, null, { internodeLengthM: 0.08 }, { internodeLengthM: 0.08 }] }, leafScale: 2.6 }),
  tree('baobab', { leafScale: 1.6, density: Savanna }),
  tree('palm', { leafScale: AsGrown }),
  tree('banyan'),
  tree('bamboo'),
  tree('elder'),
  tree('dragon', { leafScale: AsGrown, density: Savanna }),
  tree('poplar'),
  // (All its orders: its leaves are on the last.)
  tree('maple', { settings: { maxAxes: 2500, orders: [{ segmentsPerM: 2 }] } }),
  tree('araucaria', { leafScale: 2 }),
  tree('acacia', { density: Savanna }),
  tree('aspen'),
  tree('rowan'),
  tree('juniper', { density: OpenWoodland }),
  tree('beech'),
  tree('hornbeam'),
  tree('lime'),
  tree('hazel'),
  tree('holly'),
  tree('silverfir'),
  tree('mountainpine'),
  tree('greenalder'),
  tree('alder'),
  tree('holmoak'),
  tree('corkoak', { density: OpenWoodland }),
  tree('stonepine', { density: OpenWoodland }),
  tree('olive', { density: OpenWoodland }),
  tree('cypress', { density: OpenWoodland }),
  tree('lentisk', { density: OpenWoodland }),
  tree('marula', { density: Savanna }),
  tree('fevertree', { density: Savanna }),
  tree('doumpalm', { leafScale: AsGrown, density: Savanna }),
  tree('kapok'),
  tree('canopytree'),
  tree('treefern', { leafScale: AsGrown }),
  tree('datepalm', { leafScale: AsGrown, density: Savanna }),
  tree('tamarisk', { density: OpenWoodland }),
  tree('cherry'),
  tree('fig'),
  tree('mango'),
  tree('avocado'),
  tree('cocoa'),
  tree('cactus', { leafScale: AsGrown, density: Desert }),
  tree('bush', { density: OpenWoodland }),
  tree('gorse', { density: OpenWoodland }),
];
