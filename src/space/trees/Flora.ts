import type { PlantName } from "../../verdant/Plants";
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

/** How a species is grown unless it says otherwise: as Verdant's preset has it. */
function grown(_preset: PlantName): ParamsPatch {
  return {};
}

/** A species: grown the usual way, its leaves scaled as broad leaves or needles need at picture size, unless `over` says. */
function tree(preset: PlantName, over: Partial<TreeSpecies> = {}): TreeSpecies {
  return { preset, settings: grown(preset), leafScale: 1, tint: 1, trunkOrders: 1, density: 1, ...over };
}
/** Fronds, pads and rosettes are big enough to show as they are. */
const AsGrown = 1;
/** How thick they stand where they thrive: savanna and dry woodland's trees stand apart, scrub and desert plants further. */
const OpenWoodland = 0.7, Savanna = 0.35, Desert = 0.3;

export const Flora: TreeSpecies[] = [
  tree('oak'),
  tree('birch', { tint: 0.72 }),
  // (Verdant's pine preset leaves its needles' abscission at the default, 1:
  // they'd all fall in autumn. Pines keep theirs, as its spruce does.)
  tree('pine', { settings: { orders: [{ leaf: { abscission01: 0 } }] } }),
  tree('spruce', { trunkOrders: 0 }),
  // (All four orders: the last is its hanging whips.)
  tree('willow'),
  tree('baobab', { density: Savanna }),
  tree('palm', { leafScale: AsGrown }),
  tree('banyan'),
  tree('bamboo'),
  tree('elder'),
  tree('dragon', { leafScale: AsGrown, density: Savanna }),
  tree('poplar'),
  // (All its orders: its leaves are on the last.)
  tree('maple'),
  tree('araucaria'),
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
