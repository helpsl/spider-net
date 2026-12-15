import { PlanetAxis } from "../DayNight";
import { BedrockScale, BedrockSeeds, Climate, RegionNoise } from "../TerrainNoise";
import { Plants } from "../../verdant/Plants";
import { PoorSoilStress, SiteRamps, ToleranceOf, Vigor, type Site, type Tolerance } from "../../verdant/Site";
import { Flora } from "./Flora";
import { Slots } from "./TreeTypes";

/** Trees stand on a grid this many metres apart (one tree a cell, if the ground suits): TreeCards and NearTrees. */
export const TreeSpacing = 7;

/**
 * Which species (of Flora; a species' number is its place there) grows
 * where comes from the place and what each species tolerates of it
 * (Verdant's ecology.*, in its plants' parameters: ToleranceOf), not from
 * a table kept here:
 *
 * - A species' vigor at a site (SiteAt; Verdant's vigor: Vigor) is how
 *   well it does there, 0..1. Where none does well there are no trees (the
 *   tree line is where the summers get too cool, not a height).
 * - Each species has its range: the regions of the planet it's reached
 *   (RangeSize across), rare outside them. So woods on like ground differ
 *   from region to region, and no place has every species that could live
 *   there.
 * - Woods are stands: each species has its own patches about StandSize
 *   across where it does best of all, so a wood is mostly one or two
 *   species with a few of the others that live there.
 * - A cell's tree is the species that wins it: each draws a lot weighted
 *   by all of these (KindAt), so the more it's favoured the more cells it
 *   takes. The cell then has a tree or not by how well that species does
 *   there and how thick it stands at best (TreeSpecies.density).
 *
 * Only some species are grown at a time (Slots: the ones that win most
 * cells round the player, TreeCards), so a cell is won among those: where
 * its real winner isn't grown yet, the next best stands there till it is.
 */
export const Tolerances: Tolerance[] = Flora.map((species) => ToleranceOf(Plants[species.preset]));

/**
 * The planet's climate, as far as plants go. Its heights are compressed
 * (mountains a few hundred metres high stand for ranges), so the air cools
 * with height much faster than on Earth. Nothing stops at a height of its
 * own: the trees stop where the summers get too cool for the hardiest of
 * them, the grass a little above (where they're too cool for it:
 * GrassWarmest), the snow lies from higher still (SnowWarmest); all lower
 * towards the poles and in the wetter regions (cooler summers), higher in
 * the dry ones. At the start's latitude: trees to about 900 m, grass to
 * about 1,000 m, snow from about 1,250 m.
 */
/** Mean temperature of the warmest month at the sea, °C: at the equator, and how much less at the poles. */
const WarmestAtEquator = 30, WarmestFall = 18;
/** ...and of the coldest month. */
const ColdestAtEquator = 22, ColdestFall = 72;
/** °C cooler a metre up. */
const Lapse = 0.02;
/** Grass grows where the warmest month is at least this warm, °C: the grass's own limit (Verdant's ecology, as the trees'). */
const GrassWarmest = ToleranceOf(Plants.grass).warmest[0];
/** Snow lies all year where the warmest month is cooler than this, °C (flat ground; see the terrain's shader for how it varies about that). */
const SnowWarmest = 1;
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
const Fertility = 0.55, FertilityRange = 0.9, SoilPH = 6.3, SoilPHRange = 1.8;
/** Each species' stands are about this wide (metres). */
const StandSize = 150;
/** The hashes' salts for a species' stands and its lots (plus its number: room for a thousand species). */
const StandSalt = 1000, LotSalt = 2000;
/**
 * A species' range: regions about this wide (metres), where its noise (RegionNoise, of this seed plus its number: chosen so the
 * start is in a mixed wood, oak, pines and holm oak) is above the first (wholly in it from the second); and how it does outside one, over inside.
 */
const RangeSize = 2 ** 15, RangeSeed = 1701, RangeNoise = [0.02, 0.2], OutOfRange = 0.04;
/** A species doesn't grow where its vigor is below the first; it stands at its thickest from the second. */
const CoverVigor = [0.2, 0.55];
/**
 * No tree where the ground rises more than SteepRise metres a metre, over
 * SlopeSpan metres of the ground without its detail finer than
 * SlopeDetail metres (TerrainHeight's spacing): the same wherever the
 * player is, so the cards' shader and PlaceTrees agree on each cell.
 */
export const SteepRise = 0.6, SlopeSpan = 6, SlopeDetail = 8;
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
 * hollows and rocky patches) and its Bedrock. As SiteGLSL's siteAt.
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

/** A species' range at a surface point (metres from the planet's centre): 1 inside it, OutOfRange outside. As KindsGLSL's. */
export function InRange(species: number, x: number, y: number, z: number) {
  return OutOfRange + (1 - OutOfRange) * smoothstep(RangeNoise[0], RangeNoise[1], RegionNoise(x, y, z, RangeSize, RangeSeed + species));
}

/**
 * Which of `kinds` (species' numbers by slot; -1 an empty slot) stands in
 * cell (i, j), at chart point (u, v) of `site`, surface point (x, y, z):
 * its slot and vigor there, and how thick it stands (0..1: the cell has a
 * tree if its own chance, with the woods' clearings, is within that); or
 * none (nothing of these lives here). As KindsGLSL's kindAt.
 */
export function KindAt(site: Site, land: number, x: number, y: number, z: number, u: number, v: number, i: number, j: number, kinds: ArrayLike<number>):
  { slot: number, vigor: number, cover: number } | null {
  let slot = -1, best = Infinity, grows = 0;
  for (let k = 0; k < kinds.length; k++) {
    const species = kinds[k];
    if (species < 0)
      continue;
    const vigor = Vigor(site, Tolerances[species]);
    if (!(vigor > CoverVigor[0]))
      continue;
    const weight = vigor * (0.35 + woodsNoise(u, v, StandSize, StandSalt + species)) * InRange(species, x, y, z);
    // The lot: an exponential's draw over its weight, the least winning: each then wins in proportion to its weight, whichever others are drawn with it.
    const lot = -Math.log(Math.max(cellHash(i, j, LotSalt + species), 1e-7)) / (weight * weight * weight * weight);
    if (lot < best)
      [slot, best, grows] = [k, lot, vigor];
  }
  if (slot < 0)
    return null;
  return { slot, vigor: grows, cover: Flora[kinds[slot]].density * smoothstep(CoverVigor[0], CoverVigor[1], grows) * smoothstep(ShoreHeights[0], ShoreHeights[1], land) };
}

/**
 * How thick the woods are on a site, 0..1, whatever its bedrock and
 * whichever species have reached it: every species' cover there on
 * middling bedrock, each counted by how well it does (as its lot's
 * weight). What the terrain shades its ground by (CoverTable), near and
 * from orbit.
 */
function ExpectedCover(site: Site) {
  let cover = 0, total = 0;
  for (let species = 0; species < Flora.length; species++) {
    const vigor = Vigor(site, Tolerances[species]);
    if (vigor > CoverVigor[0]) {
      const weight = vigor ** 4;
      cover += weight * Flora[species].density * smoothstep(CoverVigor[0], CoverVigor[1], vigor);
      total += weight;
    }
  }
  return total > 0 ? cover / total : 0;
}

/**
 * ExpectedCover as a table for the terrain's shader (CoverGLSL's
 * treeCover): by the warmest month, the coldest and the soil's moisture
 * (CoverSize texels over CoverRanges), on deep soil (red) and on thin
 * (green), a byte each.
 */
export const CoverSize = [32, 32, 16] as const;
const CoverRanges = [[-10, 40], [-50, 30], [0, 1]] as const;
export function CoverTable() {
  const [nx, ny, nz] = CoverSize, table = new Uint8Array(nx * ny * nz * 2);
  const at = (axis: 0 | 1 | 2, index: number) => CoverRanges[axis][0] + (CoverRanges[axis][1] - CoverRanges[axis][0]) * index / (CoverSize[axis] - 1);
  for (let k = 0; k < nz; k++)
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const site = { warmestMonthC: at(0, i), coldestMonthC: at(1, j), moisture: at(2, k), depth: DeepSoil, fertility: Fertility, pH: SoilPH };
        const o = ((k * ny + j) * nx + i) * 2;
        table[o] = Math.round(255 * ExpectedCover(site));
        table[o + 1] = Math.round(255 * ExpectedCover({ ...site, depth: ThinSoil }));
      }
  return table;
}

/**
 * The species that win most cells round chart point (u, v), out to
 * `reach` metres (more counted near than far), of all there are: what's
 * worth growing there, the most first, each with its share of the cells
 * that have a tree. `landAt`: the surface point and land height at a
 * chart point. (Each cell's winner among every species, as KindAt.)
 */
export function Census(u: number, v: number, reach: number, samples: number, landAt: (u: number, v: number) => { up: [number, number, number], land: number },
  siteAt: (up: [number, number, number], land: number, u: number, v: number) => Site, radius: number): { species: number, share: number }[] {
  const every = Flora.map((_, species) => species), counts = Flora.map(() => 0);
  let total = 0;
  for (let n = 0; n < samples; n++) {
    // (Spread evenly by angle and by distance: so denser near the middle.)
    const r = reach * (n + 0.5) / samples, a = n * 2.399963;
    const i = Math.floor((u + r * Math.cos(a)) / TreeSpacing), j = Math.floor((v + r * Math.sin(a)) / TreeSpacing);
    const cu = (i + 0.5) * TreeSpacing, cv = (j + 0.5) * TreeSpacing;
    const { up, land } = landAt(cu, cv);
    const kind = KindAt(siteAt(up, land, cu, cv), land, up[0] * radius, up[1] * radius, up[2] * radius, cu, cv, i, j, every);
    if (kind) {
      counts[kind.slot] += kind.cover;
      total += kind.cover;
    }
  }
  return counts.map((count, species) => ({ species, share: total > 0 ? count / total : 0 })).filter((entry) => entry.share > 0).sort((a, b) => b.share - a.share);
}

/** A tree's size by its vigor (see StuntedSize). */
export const SizeByVigor = (vigor: number) => StuntedSize + (1 - StuntedSize) * vigor;

const glsl = (x: number) => Number.isInteger(x) ? x.toFixed(1) : String(x);
/** Beyond any site's values: a limit a species doesn't have. */
const NoLimit = 1e9;

/**
 * The sites, in GLSL (SiteAt, and the woods' clearings): shared by the
 * tree cards (TreeCards: which cells have a tree, and which) and the
 * terrain (shade on the forest floor under them), so they agree; the same
 * on the CPU (for NearTrees: PlaceTrees). On the terrain's chart (metres;
 * see ChartGLSL).
 */
export const SiteGLSL = `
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
`;

/** The warmest month at the sea at a point (`up` there, its region's Climate), °C: SiteAt's, less the height's part. */
const SeaWarmest = (up: ArrayLike<number>, climate: number) => {
  const sin = up[0] * PlanetAxis[0] + up[1] * PlanetAxis[1] + up[2] * PlanetAxis[2];
  return WarmestAtEquator - WarmestFall * sin * sin + DrySummer * climate;
};
/** How high the grass grows at a point (`up` there, its region's Climate), metres above the sea: to where the summers are too cool for it. As LinesGLSL's grassTop. */
export const GrassTop = (up: ArrayLike<number>, climate: number) => (SeaWarmest(up, climate) - GrassWarmest) / Lapse;
/** ...and where the snow lies from (on flat ground). As LinesGLSL's snowLine. */
export const SnowLine = (up: ArrayLike<number>, climate: number) => (SeaWarmest(up, climate) - SnowWarmest) / Lapse;
/** GrassTop round `p` (world, from Planet's frame: the planet's centre at `centre`), for the grass drawn round there (it barely changes within the grass's reach). */
export function GrassTopAt(p: ArrayLike<number>, centre: ArrayLike<number> = [0, -6_371_000, 0]) {
  const x = p[0] - centre[0], y = p[1] - centre[1], z = p[2] - centre[2], l = Math.hypot(x, y, z), s = 6_371_000 / l;
  return GrassTop([x / l, y / l, z / l], Climate(x * s, y * s, z * s));
}
/** The grass's and the snow's lines in GLSL (GrassTop, SnowLine): `up` in the planet's frame, as siteAt's. */
export const LinesGLSL = `
float seaWarmest(vec3 up, float climate) {
  float s = dot(up, vec3(${Array.from(PlanetAxis).map(glsl).join(', ')}));
  return ${glsl(WarmestAtEquator)} - ${glsl(WarmestFall)} * s * s + ${glsl(DrySummer)} * climate;
}
float grassTop(vec3 up, float climate) { return (seaWarmest(up, climate) - ${glsl(GrassWarmest)}) / ${glsl(Lapse)}; }
float snowLine(vec3 up, float climate) { return (seaWarmest(up, climate) - ${glsl(SnowWarmest)}) / ${glsl(Lapse)}; }
`;

/** How thick the woods are on a site, for the terrain's shading: from CoverTable, a 3D texture (u_cover; red and green, linear, clamped). After SiteGLSL. */
export const CoverGLSL = `
uniform highp sampler3D u_cover;
float treeCover(Site site, float land) {
  vec3 at = (vec3(site.warmest, site.coldest, site.moisture) - vec3(${CoverRanges.map((range) => glsl(range[0])).join(', ')}))
    / vec3(${CoverRanges.map((range) => glsl(range[1] - range[0])).join(', ')});
  vec3 size = vec3(${CoverSize.map(glsl).join(', ')});
  vec2 cover = textureLod(u_cover, (clamp(at, 0.0, 1.0) * (size - 1.0) + 0.5) / size, 0.0).rg;
  return mix(cover.g, cover.r, clamp((site.depth - ${glsl(ThinSoil)}) / ${glsl(DeepSoil - ThinSoil)}, 0.0, 1.0)) * smoothstep(${glsl(ShoreHeights[0])}, ${glsl(ShoreHeights[1])}, land);
}
`;

/** The uniforms KindsGLSL takes: for the species in each slot (`kinds`: their numbers; -1 an empty slot), what each tolerates and how thick it stands. */
export const KindUniformNames = ['u_kindTemperatures', 'u_kindSoil', 'u_kindNeeds'] as const;
export function KindUniforms(kinds: ArrayLike<number>): Record<typeof KindUniformNames[number], Float32Array> {
  const temperatures = new Float32Array(Slots * 4), soil = new Float32Array(Slots * 4), needs = new Float32Array(Slots * 4);
  const limit = (x: number) => Math.max(-NoLimit, Math.min(NoLimit, x));
  for (let k = 0; k < Slots; k++) {
    const species = k < kinds.length ? kinds[k] : -1;
    needs[k * 4 + 3] = species;
    if (species < 0)
      continue;
    const t = Tolerances[species];
    temperatures.set([...t.warmest, ...t.coldest].map(limit), k * 4);
    soil.set([...t.moisture, ...t.pH].map(limit), k * 4);
    needs.set([t.depthNeeded, t.fertilityNeeded, Flora[species].density], k * 4);
  }
  return { u_kindTemperatures: temperatures, u_kindSoil: soil, u_kindNeeds: needs };
}

/**
 * Which species stands in a cell, in GLSL (Woods' KindAt), of the ones in
 * the slots (KindUniforms). After SiteGLSL and the terrain's noise
 * (TerrainNoiseGLSL's fractalNoise: the species' ranges).
 */
export const KindsGLSL = `
const int Slots = ${Slots};
uniform vec4 u_kindTemperatures[Slots];   // per slot: its species' warmest month's least and most, its coldest's
uniform vec4 u_kindSoil[Slots];           // soil moisture's least and most, pH's
uniform vec4 u_kindNeeds[Slots];          // soil depth and fertility needed, how thick it stands, its number in Flora (-1: an empty slot)

// A factor's stress within [low, high]: 0 from 'ramp' inside each limit, 1 at it and beyond.
float siteStress(float value, vec2 limits, float ramp) {
  return clamp(1.0 - min(value - limits.x, limits.y - value) / ramp, 0.0, 1.0);
}
// How well slot k's species does at a site, 0..1 (Verdant's vigor: Site.ts's Vigor).
float vigor(Site site, int k) {
  float stress = max(max(siteStress(site.warmest, u_kindTemperatures[k].xy, ${glsl(SiteRamps.warmest)}), siteStress(site.coldest, u_kindTemperatures[k].zw, ${glsl(SiteRamps.coldest)})),
    max(siteStress(site.moisture, u_kindSoil[k].xy, ${glsl(SiteRamps.moisture)}), siteStress(site.pH, u_kindSoil[k].zw, ${glsl(SiteRamps.pH)})));
  vec2 needs = u_kindNeeds[k].xy;
  if (needs.x > 0.0)
    stress = max(stress, clamp(1.0 - site.depth / needs.x, 0.0, 1.0));
  if (needs.y > 0.0)
    stress = max(stress, ${glsl(PoorSoilStress)} * clamp(1.0 - site.fertility / needs.y, 0.0, 1.0));
  return 1.0 - stress;
}

// Which slot's species stands in cell c, at chart point w of a site (its
// surface point: base + offset, sampled every 'spacing' metres); -1 if none
// of them lives there. 'grows': its vigor; 'cover': how thick it stands
// there, 0..1. (Woods' KindAt.)
int kindAt(Site site, float land, vec3 base, vec3 offset, float spacing, vec2 w, ivec2 c, out float grows, out float cover) {
  int slot = -1;
  float best = 1e30;
  grows = 0.0;
  cover = 0.0;
  for (int k = 0; k < Slots; k++) {
    int species = int(u_kindNeeds[k].w);
    if (species < 0)
      continue;
    float v = vigor(site, k);
    if (!(v > ${glsl(CoverVigor[0])}))
      continue;
    float inRange = ${glsl(OutOfRange)} + ${glsl(1 - OutOfRange)} * smoothstep(${glsl(RangeNoise[0])}, ${glsl(RangeNoise[1])}, fractalNoise(base, offset, ${glsl(RangeSize)}, 1, ${RangeSeed} + species, spacing));
    float weight = v * (0.35 + woodsNoise(w, ${glsl(StandSize)}, ${StandSalt} + species)) * inRange;
    float lot = -log(max(cellHash(c, ${LotSalt} + species), 1e-7)) / (weight * weight * weight * weight);
    if (lot < best) {
      slot = k;
      best = lot;
      grows = v;
    }
  }
  if (slot >= 0)
    cover = u_kindNeeds[slot].z * smoothstep(${glsl(CoverVigor[0])}, ${glsl(CoverVigor[1])}, grows) * smoothstep(${glsl(ShoreHeights[0])}, ${glsl(ShoreHeights[1])}, land);
  return slot;
}
float sizeByVigor(float grows) { return ${glsl(StuntedSize)} + ${glsl(1 - StuntedSize)} * grows; }
`;

/** The bedrock at a surface point (TerrainNoise's Bedrock), for SiteGLSL's siteAt: where TerrainNoiseGLSL's fractalNoise is. */
export const BedrockGLSL = `
vec2 bedrockAt(vec3 base, vec3 offset, float spacing) {
  return vec2(fractalNoise(base, offset, ${glsl(BedrockScale)}, 2, ${BedrockSeeds[0]}, spacing), fractalNoise(base, offset, ${glsl(BedrockScale)}, 2, ${BedrockSeeds[1]}, spacing));
}
`;

/** SiteGLSL's cellHash on the CPU. */
export function cellHash(i: number, j: number, salt: number) {
  let h = Math.imul(i | 0, 0x27d4eb2d) ^ Math.imul(j | 0, 0x165667b1) ^ Math.imul(salt, 0x9e3779b9);
  h ^= h >>> 15; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
/** SiteGLSL's woodsNoise and wooded, on the CPU. */
export function woodsNoise(u: number, v: number, size: number, salt = 41) {
  const gu = u / size, gv = v / size, i = Math.floor(gu), j = Math.floor(gv);
  let fu = gu - i, fv = gv - j;
  fu = fu * fu * (3 - 2 * fu);
  fv = fv * fv * (3 - 2 * fv);
  const a = cellHash(i, j, salt), b = cellHash(i + 1, j, salt), c = cellHash(i, j + 1, salt), d = cellHash(i + 1, j + 1, salt);
  return (a + (b - a) * fu) + ((c + (d - c) * fu) - (a + (b - a) * fu)) * fv;
}
export const wooded = (u: number, v: number) => smoothstep(0.2, 0.36, woodsNoise(u, v, 160)) * (0.85 + 0.15 * smoothstep(0.3, 0.7, woodsNoise(u, v, 45)));
