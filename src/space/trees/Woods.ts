import { PlanetAxis } from "../DayNight";
import { BedrockScale, BedrockSeeds } from "../TerrainNoise";
import { Plants, type PlantName } from "../../verdant/Plants";
import { PoorSoilStress, SiteRamps, ToleranceOf, Vigor, type Site, type Tolerance } from "../../verdant/Site";

/** Trees stand on a grid this many metres apart (one tree a cell, if the ground suits): TreeCards and NearTrees. */
export const TreeSpacing = 7;

/**
 * The species grown (TreeCards.Trees, in this order). Which grows where
 * comes from the place (its site: SiteAt) and what each species tolerates
 * of it (Verdant's ecology.*, in its plants' parameters: ToleranceOf), not
 * from a table kept here:
 *
 * - A species' vigor at a site (Verdant's: Vigor) is how well it does
 *   there, 0..1. Where no species does well there are no trees (the tree
 *   line is where the summers get too cool, not a height), and where the
 *   best does poorly the woods are thin.
 * - Woods are stands: each species has its own patches about StandSize
 *   across where it does best of all, so a wood is mostly one or two
 *   species with a few of the others that live there.
 */
export enum Tree { Oak, Birch, Pine, Spruce, Willow, Baobab }
const TreePlants: PlantName[] = ['oak', 'birch', 'pine', 'spruce', 'willow', 'baobab'];
export const Tolerances: Tolerance[] = TreePlants.map((name) => ToleranceOf(Plants[name]));

/**
 * The planet's climate, as far as plants go. Its heights are compressed
 * (mountains a few hundred metres high stand for ranges), so the air cools
 * with height much faster than on Earth: the tree line at the start's
 * latitude is about 500 m up, the snow about 1,100 m.
 */
/** Mean temperature of the warmest month at the sea, °C: at the equator, and how much less at the poles. */
const WarmestAtEquator = 30, WarmestFall = 18;
/** ...and of the coldest month. */
const ColdestAtEquator = 22, ColdestFall = 72;
/** °C cooler a metre up. */
const Lapse = 0.03;
/** Summers this much hotter (°C) in the driest regions than the wettest (Climate: about -0.5..0.5). */
const DrySummer = 8;
/**
 * Soil moisture in a region neither dry nor wet, and how much less in the driest (Climate 0.5);
 * and the most a wet region's rain alone gives the ground (wetter only by water: low ground, hollows).
 */
const Moist = 0.45, DryFall = 0.4, WetUplands = 0.5;
/** Wetter ground low down, by the sea and the rivers: this much, up to these heights. */
const LowWet = 0.2, LowWetHeights = [45, 110];
/** Hollows and rises about this wide (metres) are wetter and drier, by this much either way. */
const HollowSize = 90, HollowWet = 0.1;
/** Soil's depth, metres, and on the rocky patches (about RockySize wide, this share of the ground's noise); thinner high up (to this share, over these heights). */
const DeepSoil = 1.8, ThinSoil = 0.35, RockySize = 60, Rocky = [0.6, 0.85], HighSoil = 0.45, HighSoilHeights = [250, 600];
/** Fertility and pH on middling bedrock, and how far Bedrock's two values (about ±0.5) move them. */
const Fertility = 0.55, FertilityRange = 0.9, SoilPH = 5.9, SoilPHRange = 2.2;
/** Each species' stands are about this wide (metres). */
const StandSize = 150;
/** No trees where the best species' vigor is below the first; woods at their thickest from the second. */
const CoverVigor = [0.2, 0.55];
/** Trees stand no nearer the sea than this (metres up): the shore's sand and salt. */
const ShoreHeights = [45, 70];
/** A tree's size at no vigor, over its size where it thrives: a stand-in for how Verdant grows a stressed plant (smaller), until the trees are grown for their sites. */
const StuntedSize = 0.55;

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

/**
 * The site at a point: `up` there (the planet's frame), its height above
 * the sea, its region's Climate, where it is on the chart (u, v: the
 * hollows and rocky patches) and its Bedrock. As WoodsGLSL's siteAt.
 * (Not by the ground's slope: the cards' shader and PlaceTrees work that
 * out at different detail, and must agree on each cell's tree.)
 */
export function SiteAt(up: ArrayLike<number>, land: number, climate: number, u: number, v: number, bedrock: [number, number]): Site {
  const sin = up[0] * PlanetAxis[0] + up[1] * PlanetAxis[1] + up[2] * PlanetAxis[2], s2 = sin * sin;
  return {
    warmestMonthC: WarmestAtEquator - WarmestFall * s2 - Lapse * land + DrySummer * climate,
    coldestMonthC: ColdestAtEquator - ColdestFall * s2 - Lapse * land,
    moisture: clamp01(Math.min(Moist - 2 * DryFall * climate, WetUplands) + LowWet * (1 - smoothstep(LowWetHeights[0], LowWetHeights[1], land)) + HollowWet * (1 - 2 * woodsNoise(u, v, HollowSize, 47))),
    depth: (DeepSoil + (ThinSoil - DeepSoil) * smoothstep(Rocky[0], Rocky[1], woodsNoise(u, v, RockySize, 48))) * (1 - (1 - HighSoil) * smoothstep(HighSoilHeights[0], HighSoilHeights[1], land)),
    fertility: clamp01(Fertility + FertilityRange * bedrock[0]),
    pH: SoilPH + SoilPHRange * bedrock[1],
  };
}

/** `site` with middling bedrock: what the woods' cover goes by (TreeCover), so the terrain needn't work the bedrock out. */
const onMiddlingBedrock = (site: Site): Site => ({ ...site, fertility: Fertility, pH: SoilPH });

/** How thick the woods are at a site, 0 (none: no species lives there) .. 1: by how well the best species does on middling bedrock. As SiteGLSL's treeCover. */
export function TreeCover(site: Site, land: number) {
  const middling = onMiddlingBedrock(site);
  const best = Math.max(...Tolerances.map((tolerance) => Vigor(middling, tolerance)));
  return smoothstep(CoverVigor[0], CoverVigor[1], best) * smoothstep(ShoreHeights[0], ShoreHeights[1], land);
}

/**
 * Which species stands at chart point (u, v) of a site, and its vigor
 * there; or none (nothing lives on this bedrock). `pick`: the cell's hash.
 * Each species' weight is its vigor times its stand's noise, sharpened so
 * the best there takes most of the cells. As SiteGLSL's treeSpecies.
 */
export function TreeSpecies(site: Site, u: number, v: number, pick: number): { species: Tree, vigor: number } | null {
  const vigors = Tolerances.map((tolerance) => Vigor(site, tolerance));
  const weights = vigors.map((vigor, s) => vigor > CoverVigor[0] ? Math.pow(vigor * (0.35 + woodsNoise(u, v, StandSize, 50 + s)), 4) : 0);
  const total = weights.reduce((a, b) => a + b, 0);
  if (!(total > 0))
    return null;
  let at = pick * total, species = 0;
  for (let s = 0; s < weights.length; s++) {
    species = s;
    if (weights[s] > 0 && at < weights[s])
      break;
    at -= weights[s];
  }
  // (Rounding at the top of the range: the last species that lives here.)
  while (!weights[species])
    species--;
  return { species, vigor: vigors[species] };
}

/** A tree's size by its vigor (see StuntedSize). */
export const SizeByVigor = (vigor: number) => StuntedSize + (1 - StuntedSize) * vigor;

const glsl = (x: number) => Number.isFinite(x) ? (Number.isInteger(x) ? x.toFixed(1) : String(x)) : x > 0 ? '1e9' : '-1e9';
const list = (values: number[]) => `float[${values.length}](${values.map(glsl).join(', ')})`;

/**
 * Where the woods are and what grows in them, in GLSL: shared by the tree
 * cards (TreeCards: which cells have a tree, and which) and the terrain
 * (shade on the forest floor under them), so they agree; the same on the
 * CPU (for NearTrees: PlaceTrees). On the terrain's chart (metres; see
 * ChartGLSL). The species' tolerances are written in from Tolerances.
 */
export const WoodsGLSL = `
float cellHash(ivec2 c, int salt) {
  uint h = uint(c.x) * 0x27d4eb2du ^ uint(c.y) * 0x165667b1u ^ uint(salt) * 0x9e3779b9u;
  h ^= h >> 15; h *= 0x85ebca6bu; h ^= h >> 13; h *= 0xc2b2ae35u; h ^= h >> 16;
  return float(h) / 4294967296.0;
}

// Value noise over the chart (metres), on cells 'size' across.
float woodsNoise(vec2 w, float size, int salt) {
  vec2 g = w / size, i = floor(g), f = g - i;
  f = f * f * (3.0 - 2.0 * f);
  ivec2 c = ivec2(i);
  return mix(mix(cellHash(c, salt), cellHash(c + ivec2(1, 0), salt), f.x), mix(cellHash(c + ivec2(0, 1), salt), cellHash(c + ivec2(1, 1), salt), f.x), f.y);
}
float woodsNoise(vec2 w, float size) { return woodsNoise(w, size, 41); }

// How wooded chart point w is (0 a clearing, 1 thick woods), wherever trees can grow.
float wooded(vec2 w) {
  return smoothstep(0.2, 0.36, woodsNoise(w, 160.0)) * (0.85 + 0.15 * smoothstep(0.3, 0.7, woodsNoise(w, 45.0)));
}

// A site (Woods' SiteAt): its warmest and coldest months, soil moisture and depth; and its soil's fertility and pH.
struct Site { float warmest, coldest, moisture, depth, fertility, pH; };
Site siteAt(vec3 up, float land, float climate, vec2 w, vec2 bedrock) {
  float s = dot(up, vec3(${Array.from(PlanetAxis).map(glsl).join(', ')})), s2 = s * s;
  return Site(
    ${glsl(WarmestAtEquator)} - ${glsl(WarmestFall)} * s2 - ${glsl(Lapse)} * land + ${glsl(DrySummer)} * climate,
    ${glsl(ColdestAtEquator)} - ${glsl(ColdestFall)} * s2 - ${glsl(Lapse)} * land,
    clamp(min(${glsl(Moist)} - ${glsl(2 * DryFall)} * climate, ${glsl(WetUplands)}) + ${glsl(LowWet)} * (1.0 - smoothstep(${glsl(LowWetHeights[0])}, ${glsl(LowWetHeights[1])}, land)) + ${glsl(HollowWet)} * (1.0 - 2.0 * woodsNoise(w, ${glsl(HollowSize)}, 47)), 0.0, 1.0),
    mix(${glsl(DeepSoil)}, ${glsl(ThinSoil)}, smoothstep(${glsl(Rocky[0])}, ${glsl(Rocky[1])}, woodsNoise(w, ${glsl(RockySize)}, 48))) * (1.0 - ${glsl(1 - HighSoil)} * smoothstep(${glsl(HighSoilHeights[0])}, ${glsl(HighSoilHeights[1])}, land)),
    clamp(${glsl(Fertility)} + ${glsl(FertilityRange)} * bedrock.x, 0.0, 1.0),
    ${glsl(SoilPH)} + ${glsl(SoilPHRange)} * bedrock.y);
}
// The species' tolerances (Verdant's ecology.*: Woods' Tolerances), in Tree's order.
const int TreeKinds = ${Tolerances.length};
const float WarmestMin[TreeKinds] = ${list(Tolerances.map((t) => t.warmest[0]))};
const float WarmestMax[TreeKinds] = ${list(Tolerances.map((t) => t.warmest[1]))};
const float ColdestMin[TreeKinds] = ${list(Tolerances.map((t) => t.coldest[0]))};
const float ColdestMax[TreeKinds] = ${list(Tolerances.map((t) => t.coldest[1]))};
const float MoistureMin[TreeKinds] = ${list(Tolerances.map((t) => t.moisture[0]))};
const float MoistureMax[TreeKinds] = ${list(Tolerances.map((t) => t.moisture[1]))};
const float PHMin[TreeKinds] = ${list(Tolerances.map((t) => t.pH[0]))};
const float PHMax[TreeKinds] = ${list(Tolerances.map((t) => t.pH[1]))};
const float DepthNeeded[TreeKinds] = ${list(Tolerances.map((t) => t.depthNeeded))};
const float FertilityNeeded[TreeKinds] = ${list(Tolerances.map((t) => t.fertilityNeeded))};

// A factor's stress within [low, high]: 0 from 'ramp' inside each limit, 1 at it and beyond.
float siteStress(float value, float low, float high, float ramp) {
  return clamp(1.0 - min(value - low, high - value) / ramp, 0.0, 1.0);
}
// How well species k does at a site, 0..1 (Verdant's vigor: Site.ts's Vigor).
float vigor(Site site, int k) {
  float stress = max(max(siteStress(site.warmest, WarmestMin[k], WarmestMax[k], ${glsl(SiteRamps.warmest)}), siteStress(site.coldest, ColdestMin[k], ColdestMax[k], ${glsl(SiteRamps.coldest)})),
    max(siteStress(site.moisture, MoistureMin[k], MoistureMax[k], ${glsl(SiteRamps.moisture)}), siteStress(site.pH, PHMin[k], PHMax[k], ${glsl(SiteRamps.pH)})));
  if (DepthNeeded[k] > 0.0)
    stress = max(stress, clamp(1.0 - site.depth / DepthNeeded[k], 0.0, 1.0));
  if (FertilityNeeded[k] > 0.0)
    stress = max(stress, ${glsl(PoorSoilStress)} * clamp(1.0 - site.fertility / FertilityNeeded[k], 0.0, 1.0));
  return 1.0 - stress;
}

// How thick the woods are at a site of land height 'land', 0 (none) .. 1: by
// how well the best species does there on middling bedrock (Woods' TreeCover).
float treeCover(Site site, float land) {
  site.fertility = ${glsl(Fertility)};
  site.pH = ${glsl(SoilPH)};
  float best = 0.0;
  for (int k = 0; k < TreeKinds; k++)
    best = max(best, vigor(site, k));
  return smoothstep(${glsl(CoverVigor[0])}, ${glsl(CoverVigor[1])}, best) * smoothstep(${glsl(ShoreHeights[0])}, ${glsl(ShoreHeights[1])}, land);
}

// Which species (see Tree) stands at chart point w of a site, and its vigor
// there ('grows'); -1 if none lives there. pick: the cell's hash. (Woods' TreeSpecies.)
int treeSpecies(Site site, vec2 w, float pick, out float grows) {
  float vigors[TreeKinds], weights[TreeKinds];
  float total = 0.0;
  for (int k = 0; k < TreeKinds; k++) {
    vigors[k] = vigor(site, k);
    float weight = vigors[k] * (0.35 + woodsNoise(w, ${glsl(StandSize)}, 50 + k));
    weights[k] = vigors[k] > ${glsl(CoverVigor[0])} ? weight * weight * weight * weight : 0.0;
    total += weights[k];
  }
  grows = 0.0;
  if (!(total > 0.0))
    return -1;
  float at = pick * total;
  int species = 0;
  for (int k = 0; k < TreeKinds; k++) {
    species = k;
    if (weights[k] > 0.0 && at < weights[k])
      break;
    at -= weights[k];
  }
  for (int k = 0; k < TreeKinds && weights[species] <= 0.0; k++)
    species--;
  grows = vigors[species];
  return species;
}
float sizeByVigor(float grows) { return ${glsl(StuntedSize)} + ${glsl(1 - StuntedSize)} * grows; }
`;

/** The bedrock at a surface point (TerrainNoise's Bedrock), for WoodsGLSL's siteAt: where TerrainNoiseGLSL's fractalNoise is. */
export const BedrockGLSL = `
vec2 bedrockAt(vec3 base, vec3 offset, float spacing) {
  return vec2(fractalNoise(base, offset, ${glsl(BedrockScale)}, 2, ${BedrockSeeds[0]}, spacing), fractalNoise(base, offset, ${glsl(BedrockScale)}, 2, ${BedrockSeeds[1]}, spacing));
}
`;

/** WoodsGLSL's cellHash on the CPU. */
export function cellHash(i: number, j: number, salt: number) {
  let h = Math.imul(i | 0, 0x27d4eb2d) ^ Math.imul(j | 0, 0x165667b1) ^ Math.imul(salt, 0x9e3779b9);
  h ^= h >>> 15; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
/** WoodsGLSL's woodsNoise and wooded, on the CPU. */
function woodsNoise(u: number, v: number, size: number, salt = 41) {
  const gu = u / size, gv = v / size, i = Math.floor(gu), j = Math.floor(gv);
  let fu = gu - i, fv = gv - j;
  fu = fu * fu * (3 - 2 * fu);
  fv = fv * fv * (3 - 2 * fv);
  const a = cellHash(i, j, salt), b = cellHash(i + 1, j, salt), c = cellHash(i, j + 1, salt), d = cellHash(i + 1, j + 1, salt);
  return (a + (b - a) * fu) + ((c + (d - c) * fu) - (a + (b - a) * fu)) * fv;
}
export const wooded = (u: number, v: number) => smoothstep(0.2, 0.36, woodsNoise(u, v, 160)) * (0.85 + 0.15 * smoothstep(0.3, 0.7, woodsNoise(u, v, 45)));
