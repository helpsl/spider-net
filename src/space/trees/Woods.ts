import { PlanetAxis } from "../DayNight";
import { BedrockScale, BedrockSeeds, Climate, RegionNoise } from "../TerrainNoise";
import { Plants } from "../../verdant/Plants";
import { LeafYearOf, LeavesAt } from "../../verdant/Season";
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
/**
 * Summers this much hotter (°C) in the driest regions than the wettest
 * (Climate: about -0.5..0.5), and winters this much colder: the dry
 * regions are the continents' hearts, far from the sea's mild air (their
 * steppes), the wet ones its coasts.
 */
const DrySummer = 8, DryWinter = 12;
/**
 * Soil moisture in a region neither dry nor wet, and how much less in the driest (Climate 0.5);
 * and the most a wet region's rain alone gives the ground (wetter only by water: low ground, hollows).
 */
const Moist = 0.45, DryFall = 0.4, WetUplands = 0.5;
/** Wetter ground low down, by the sea and the rivers: this much, up to these heights. */
const LowWet = 0.2, LowWetHeights = [45, 110];
/** Hollows and rises about this wide (metres) are wetter and drier, by this much either way. */
const HollowSize = 90, HollowWet = 0.1;
/**
 * Where the ground can't drain, it's waterlogged: in the wet regions'
 * hollows (Climate from the first to the second: mires, their rain-fed
 * peat acid, by up to MireAcid of pH), and on the flats lowest down by the
 * sea and the rivers (to these heights: marsh and fen, fed by the rivers'
 * water, not acid); this much wetter in the deepest of the hollows (their
 * noise to Waterlogged[0]; none from Waterlogged[1]).
 */
const MireClimate = [-0.15, -0.4], MarshHeights = [4, 20], Waterlogged = [0.2, 0.45], WaterloggedWet = 0.35, MireAcid = 1.5;
/** Soil's depth, metres, and on the rocky patches (about RockySize wide, this share of the ground's noise); thinner high up (to this share, over these heights). */
const DeepSoil = 1.8, ThinSoil = 0.35, RockySize = 60, Rocky = [0.6, 0.85], HighSoil = 0.45, HighSoilHeights = [250, 600];
/**
 * Fertility and pH on middling bedrock, and how far Bedrock's two values
 * (about ±0.5) move them; acid soils are mostly the poor ones (sands,
 * granite's), lime-rich the richer: this share of the pH's from the
 * fertility's value.
 */
const Fertility = 0.55, FertilityRange = 0.9, SoilPH = 6.3, SoilPHRange = 1.8, AcidPoor = 0.4;
/** The rain leaches the soil: this much more acid a unit wetter a region (Climate), more lime-rich drier. */
const ClimatePH = 2;
/** (The two noises' mix has less spread than either: this much less.) */
const AcidPoorSpread = Math.hypot(1 - AcidPoor, AcidPoor);
/** Waterlogged ground (see Waterlogged): how much of a mire and how much of a marsh it is, by the hollows' noise, the region's Climate and the height (0..1 each). */
const waterlogged = (hollow: number, climate: number, land: number) => {
  const deep = 1 - smoothstep(Waterlogged[0], Waterlogged[1], hollow);
  return { mire: deep * smoothstep(MireClimate[0], MireClimate[1], climate), marsh: deep * (1 - smoothstep(MarshHeights[0], MarshHeights[1], land)) };
};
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
  return SiteWith(up, land, climate, woodsNoise(u, v, HollowSize, 47), woodsNoise(u, v, RockySize, 48), bedrock);
}
/** SiteAt with its hollows' and rocky patches' noise given (0.5 for either: the site as it is on average round there). As SiteGLSL's siteWith. */
export function SiteWith(up: ArrayLike<number>, land: number, climate: number, hollow: number, rocky: number, bedrock: [number, number]): Site {
  const sin = up[0] * PlanetAxis[0] + up[1] * PlanetAxis[1] + up[2] * PlanetAxis[2], s2 = sin * sin;
  const { mire, marsh } = waterlogged(hollow, climate, land);
  return {
    warmestMonthC: WarmestAtEquator - WarmestFall * s2 - Lapse * land + DrySummer * climate,
    coldestMonthC: ColdestAtEquator - ColdestFall * s2 - Lapse * land - DryWinter * climate,
    moisture: clamp01(Math.min(Moist - 2 * DryFall * climate, WetUplands) + LowWet * (1 - smoothstep(LowWetHeights[0], LowWetHeights[1], land)) + HollowWet * (1 - 2 * hollow)
      + WaterloggedWet * Math.max(mire, marsh)),
    depth: (DeepSoil + (ThinSoil - DeepSoil) * smoothstep(Rocky[0], Rocky[1], rocky)) * (1 - (1 - HighSoil) * smoothstep(HighSoilHeights[0], HighSoilHeights[1], land)),
    fertility: clamp01(Fertility + FertilityRange * bedrock[0]),
    pH: SoilPH + SoilPHRange * (bedrock[1] + (bedrock[0] - bedrock[1]) * AcidPoor) / AcidPoorSpread - MireAcid * mire + ClimatePH * climate,
  };
}

/** A species' range at a surface point (metres from the planet's centre): 1 inside it, OutOfRange outside. As KindsGLSL's. */
export function InRange(species: number, x: number, y: number, z: number) {
  return OutOfRange + (1 - OutOfRange) * smoothstep(RangeNoise[0], RangeNoise[1], RegionNoise(x, y, z, RangeSize, RangeSeed + species));
}

/**
 * Which species stands in cell (i, j), at chart point (u, v) of `site`,
 * surface point (x, y, z): of every species (Flora), by a lot among those
 * that grow there, so the same wherever the player is and whichever kinds
 * are grown. `kinds` are the species grown, by slot (-1 an empty slot):
 * `slot` is the winner's, -1 where it isn't grown (yet): the cell's tree
 * waits for its own species, and is never drawn as another first (it would
 * turn into its own as that came in). The cell's tree, its size (`vigor`)
 * and how thick it stands (`cover`, 0..1: the cell has a tree if its own
 * chance, with the woods' clearings, is within that) are the winner's.
 * Null where nothing lives. As KindsGLSL's kindAt.
 */
export function KindAt(site: Site, land: number, x: number, y: number, z: number, u: number, v: number, i: number, j: number, kinds: ArrayLike<number>):
  { slot: number, species: number, vigor: number, cover: number } | null {
  let winner = -1, best = Infinity, grows = 0;
  for (let species = 0; species < Flora.length; species++) {
    const vigor = Vigor(site, Tolerances[species]);
    if (!(vigor > CoverVigor[0]))
      continue;
    const weight = vigor * (0.35 + woodsNoise(u, v, StandSize, StandSalt + species)) * InRange(species, x, y, z);
    // The lot: an exponential's draw over its weight, the least winning: each then wins in proportion to its weight, whichever others are drawn with it.
    const lot = -Math.log(Math.max(cellHash(i, j, LotSalt + species), 1e-7)) / (weight * weight * weight * weight);
    if (lot < best)
      [winner, best, grows] = [species, lot, vigor];
  }
  if (winner < 0)
    return null;
  return { slot: Array.prototype.indexOf.call(kinds, winner) as number, species: winner, vigor: grows,
    cover: Flora[winner].density * smoothstep(CoverVigor[0], CoverVigor[1], grows) * smoothstep(ShoreHeights[0], ShoreHeights[1], land) };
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
 * How the woods look from above, by site and season: every species' crown
 * there (LeavesAt: its leaves, or its bark where they're down), counted as
 * ExpectedCover counts it, by how well it does there and how much ground it
 * covers. What the terrain colours the woods by beyond the trees, and from
 * orbit (CanopyGLSL), so a wood is the colour its trees are: autumn's where
 * they've turned, bare where they've fallen.
 *
 * By the warmest month and the coldest (CoverRanges), the soil's moisture
 * (CanopyMoistures steps over its range) and the season (SeasonSteps, as
 * the trees' pictures are rendered at: TreeCards), in one 3D texture, the
 * seasons of a moisture one after the other in depth. Red, green, blue:
 * the crowns' albedo as the terrain's colours are picked (Display's albedo
 * inverted); alpha: the share of them in leaf.
 */
export const CanopyMoistures = 8;
/** Steps of the year the trees' pictures are rendered again at (TreeCards), as the season changes with the place (DayNight.SeasonAt); the woods' colour (CanopyTable) as they are. */
export const SeasonSteps = 32;
export const CanopySize = [CoverSize[0], CoverSize[1], CanopyMoistures * SeasonSteps] as const;
/** A crown's albedo seen from above, over its leaves' (or bark's) own: the light lost among them, in each other's shade. */
const CrownShade = 0.5;
/** Each species' crown at each step of the year (CanopyTable): its albedo (tinted as it's grown: TreeSpecies.tint) and the share in leaf, four a step. */
const CrownYears = Flora.map((species) => {
  const year = LeafYearOf(Plants[species.preset], species.settings), steps = new Float32Array(SeasonSteps * 4);
  for (let step = 0; step < SeasonSteps; step++) {
    const leaves = LeavesAt(year, (step + 0.5) / SeasonSteps);
    for (let c = 0; c < 3; c++)
      steps[step * 4 + c] = species.tint * (leaves.leafy * leaves.leaf[c] + (1 - leaves.leafy) * year.bark[c]);
    steps[step * 4 + 3] = leaves.leafy;
  }
  return steps;
});
export function CanopyTable() {
  const [nx, ny] = CanopySize, table = new Uint8Array(nx * ny * CanopySize[2] * 4);
  const at = (axis: 0 | 1 | 2, index: number, count: number) => CoverRanges[axis][0] + (CoverRanges[axis][1] - CoverRanges[axis][0]) * index / (count - 1);
  const shown = (albedo: number) => Math.round(255 * Math.min(1, Math.max(0, CrownShade * albedo) ** (1 / 2.2)));
  const weights = new Float64Array(Flora.length), grows = new Int32Array(Flora.length);
  for (let k = 0; k < CanopyMoistures; k++)
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const site = { warmestMonthC: at(0, i, nx), coldestMonthC: at(1, j, ny), moisture: at(2, k, CanopyMoistures), depth: DeepSoil, fertility: Fertility, pH: SoilPH };
        // The species that grow here, and their shares.
        let total = 0, growing = 0;
        for (let species = 0; species < Flora.length; species++) {
          const vigor = Vigor(site, Tolerances[species]);
          if (vigor > CoverVigor[0]) {
            grows[growing] = species;
            weights[growing] = vigor ** 4 * Flora[species].density * smoothstep(CoverVigor[0], CoverVigor[1], vigor);
            total += weights[growing++];
          }
        }
        for (let n = 0; n < growing; n++)
          weights[n] /= total;
        // (Where nothing grows, the first species' colour: never shown.)
        if (!(total > 0))
          [grows[0], weights[0], growing] = [0, 1, 1];
        for (let step = 0; step < SeasonSteps; step++) {
          const crown = [0, 0, 0, 0], at = step * 4;
          for (let n = 0; n < growing; n++) {
            const years = CrownYears[grows[n]], weight = weights[n];
            for (let c = 0; c < 4; c++)
              crown[c] += weight * years[at + c];
          }
          const o = (((k * SeasonSteps + step) * ny + j) * nx + i) * 4;
          table[o] = shown(crown[0]);
          table[o + 1] = shown(crown[1]);
          table[o + 2] = shown(crown[2]);
          table[o + 3] = Math.round(255 * crown[3]);
        }
      }
  return table;
}

/**
 * Every species' crown at each step of the year (CrownYears) as a texture's
 * texels: SeasonSteps across, a row a species; rgb its albedo from above
 * (CrownShade times its own) as the terrain's colours are picked, alpha the
 * share in leaf. For the woods' map (WoodsMapGLSL's u_crownYears).
 */
export function CrownYearTexels() {
  const texels = new Uint8Array(SeasonSteps * Flora.length * 4);
  CrownYears.forEach((years, species) => {
    for (let i = 0; i < SeasonSteps * 4; i++)
      texels[species * SeasonSteps * 4 + i] = Math.round(255 * (i % 4 === 3 ? years[i] : Math.min(1, CrownShade * years[i]) ** (1 / 2.2)));
  });
  return texels;
}

/**
 * How a wood of these species looks from above in `season` (as a texel of
 * CanopyTable, 0..1: rgb the colour, a the share in leaf): `species` with
 * their shares of its trees (a Census's). Null for none.
 */
export function WoodsOf(species: readonly { species: number, share: number }[], season: number): [number, number, number, number] | null {
  const step = Math.min(SeasonSteps - 1, Math.floor((((season % 1) + 1) % 1) * SeasonSteps)) * 4;
  const crown = [0, 0, 0, 0];
  let total = 0;
  for (const { species: s, share } of species) {
    for (let c = 0; c < 4; c++)
      crown[c] += share * CrownYears[s][step + c];
    total += share;
  }
  if (!(total > 0))
    return null;
  const shown = (albedo: number) => Math.min(1, Math.max(0, CrownShade * albedo / total) ** (1 / 2.2));
  return [shown(crown[0]), shown(crown[1]), shown(crown[2]), crown[3] / total];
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
      counts[kind.species] += kind.cover;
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
const LimitOf = (x: number) => Math.max(-NoLimit, Math.min(NoLimit, x));

/**
 * The sites, in GLSL (SiteAt, and the woods' clearings): shared by the
 * tree cards (TreeCards: which cells have a tree, and which) and the
 * terrain (shade on the forest floor under them), so they agree; the same
 * on the CPU (for NearTrees: PlaceTrees). On the terrain's chart (metres;
 * see ChartGLSL).
 */
/**
 * How wooded the land is on average (SiteGLSL's wooded, over a wide area):
 * what the woods come to where a pixel spans many of their clearings (see
 * woodedSeen), out to the view from orbit.
 */
export const WoodedMean = (() => {
  let sum = 0, n = 0;
  for (let j = 0; j < 400; j++)
    for (let i = 0; i < 400; i++, n++) {
      const u = i * 37.3 + j * 0.61, v = j * 41.7 + i * 0.37;
      sum += smoothstep(0.2, 0.36, woodsNoise(u, v, 160)) * (0.85 + 0.15 * smoothstep(0.3, 0.7, woodsNoise(u, v, 45)));
    }
  return sum / n;
})();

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
// ...as seen where a pixel spans 'pixel' metres: the woods themselves while
// their clearings show, their average (WoodedMean) where a pixel spans many
// (the output faded, not the noise: the smoothstep's average isn't the
// smoothstep of the noise's).
float woodedSeen(vec2 w, float pixel) {
  float far = smoothstep(40.0, 320.0, pixel);
  return far >= 1.0 ? ${glsl(Math.round(WoodedMean * 1e4) / 1e4)} : mix(wooded(w), ${glsl(Math.round(WoodedMean * 1e4) / 1e4)}, far);
}

// A site (Woods' SiteAt): its warmest and coldest months, soil moisture and depth; and its soil's fertility and pH.
struct Site { float warmest, coldest, moisture, depth, fertility, pH; };
// (hollow, rocky: the woods' noise there that makes hollows wetter and patches rocky.)
Site siteWith(vec3 up, float land, float climate, float hollow, float rocky, vec2 bedrock) {
  float s = dot(up, vec3(${Array.from(PlanetAxis).map(glsl).join(', ')})), s2 = s * s;
  // (Waterlogged: how much of a mire and of a marsh it is.)
  float deep = 1.0 - smoothstep(${glsl(Waterlogged[0])}, ${glsl(Waterlogged[1])}, hollow);
  float mire = deep * smoothstep(${glsl(MireClimate[0])}, ${glsl(MireClimate[1])}, climate), marsh = deep * (1.0 - smoothstep(${glsl(MarshHeights[0])}, ${glsl(MarshHeights[1])}, land));
  return Site(
    ${glsl(WarmestAtEquator)} - ${glsl(WarmestFall)} * s2 - ${glsl(Lapse)} * land + ${glsl(DrySummer)} * climate,
    ${glsl(ColdestAtEquator)} - ${glsl(ColdestFall)} * s2 - ${glsl(Lapse)} * land - ${glsl(DryWinter)} * climate,
    clamp(min(${glsl(Moist)} - ${glsl(2 * DryFall)} * climate, ${glsl(WetUplands)}) + ${glsl(LowWet)} * (1.0 - smoothstep(${glsl(LowWetHeights[0])}, ${glsl(LowWetHeights[1])}, land)) + ${glsl(HollowWet)} * (1.0 - 2.0 * hollow)
      + ${glsl(WaterloggedWet)} * max(mire, marsh), 0.0, 1.0),
    mix(${glsl(DeepSoil)}, ${glsl(ThinSoil)}, smoothstep(${glsl(Rocky[0])}, ${glsl(Rocky[1])}, rocky)) * (1.0 - ${glsl(1 - HighSoil)} * smoothstep(${glsl(HighSoilHeights[0])}, ${glsl(HighSoilHeights[1])}, land)),
    clamp(${glsl(Fertility)} + ${glsl(FertilityRange)} * bedrock.x, 0.0, 1.0),
    ${glsl(SoilPH)} + ${glsl(SoilPHRange / AcidPoorSpread)} * mix(bedrock.y, bedrock.x, ${glsl(AcidPoor)}) - ${glsl(MireAcid)} * mire + ${glsl(ClimatePH)} * climate);
}
// A factor's stress within [low, high]: 0 from 'ramp' inside each limit, 1 at it and beyond.
float siteStress(float value, vec2 limits, float ramp) {
  return clamp(1.0 - min(value - limits.x, limits.y - value) / ramp, 0.0, 1.0);
}
Site siteAt(vec3 up, float land, float climate, vec2 w, vec2 bedrock) {
  return siteWith(up, land, climate, woodsNoise(w, ${glsl(HollowSize)}, 47), woodsNoise(w, ${glsl(RockySize)}, 48), bedrock);
}
// How far the hollows' (x) and the bedrock's (y) patches are finer than points 'spacing' apart (0: they show; 1: many to a point).
vec2 siteFine(float spacing) {
  return vec2(smoothstep(${glsl(HollowSize / 4)}, ${glsl(HollowSize)}, spacing), smoothstep(${glsl(BedrockScale / 8)}, ${glsl(BedrockScale / 2)}, spacing));
}
// The site as seen where points are 'spacing' apart: the hollows' and rocky patches' noise going over to its middle where they're finer than that (so they don't alias).
Site siteSeen(vec3 up, float land, float climate, vec2 w, vec2 bedrock, float spacing) {
  float fine = siteFine(spacing).x;
  return siteWith(up, land, climate, fine >= 1.0 ? 0.5 : mix(woodsNoise(w, ${glsl(HollowSize)}, 47), 0.5, fine), fine >= 1.0 ? 0.5 : mix(woodsNoise(w, ${glsl(RockySize)}, 48), 0.5, fine), bedrock);
}
// The site as it is on average round there, wherever on the chart (the globe, from far out): the hollows' and rocky patches' noise at its middle.
Site siteAround(vec3 up, float land, float climate) {
  return siteWith(up, land, climate, 0.5, 0.5, vec2(0.0));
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

/**
 * How the woods look from above on a site in a season (Woods' CanopyTable,
 * u_canopy: a 3D texture, linear, clamped): rgb the colour, a the share of
 * the crowns in leaf. The season's step as the trees' pictures take it (so
 * the two change together); between moistures, blended. After SiteGLSL.
 */
export const CanopyGLSL = `
uniform highp sampler3D u_canopy;
vec4 canopyColour(Site site, float season) {
  vec2 at = (vec2(site.warmest, site.coldest) - vec2(${glsl(CoverRanges[0][0])}, ${glsl(CoverRanges[1][0])}))
    / vec2(${glsl(CoverRanges[0][1] - CoverRanges[0][0])}, ${glsl(CoverRanges[1][1] - CoverRanges[1][0])});
  vec2 size = vec2(${glsl(CanopySize[0])}, ${glsl(CanopySize[1])});
  vec2 st = (clamp(at, 0.0, 1.0) * (size - 1.0) + 0.5) / size;
  float m = clamp((site.moisture - ${glsl(CoverRanges[2][0])}) / ${glsl(CoverRanges[2][1] - CoverRanges[2][0])}, 0.0, 1.0) * ${glsl(CanopyMoistures - 1)};
  float m0 = min(floor(m), ${glsl(CanopyMoistures - 2)});
  float yearStep = min(floor(fract(season) * ${glsl(SeasonSteps)}), ${glsl(SeasonSteps - 1)}) + 0.5;
  vec4 a = textureLod(u_canopy, vec3(st, (m0 * ${glsl(SeasonSteps)} + yearStep) / ${glsl(CanopySize[2])}), 0.0);
  vec4 b = textureLod(u_canopy, vec3(st, ((m0 + 1.0) * ${glsl(SeasonSteps)} + yearStep) / ${glsl(CanopySize[2])}), 0.0);
  return mix(a, b, m - m0);
}
`;

/** The uniform KindsGLSL takes: each species' slot (`kinds`: the species by slot; -1 an empty slot), -1 where it isn't grown, four a vector. */
export const KindUniformNames = ['u_slotOf'] as const;
const SlotVectors = Math.ceil(Flora.length / 4);
export function KindUniforms(kinds: ArrayLike<number>): Record<typeof KindUniformNames[number], Int32Array> {
  const slotOf = new Int32Array(SlotVectors * 4).fill(-1);
  for (let k = 0; k < Math.min(kinds.length, Slots); k++)
    if (kinds[k] >= 0)
      slotOf[kinds[k]] = k;
  return { u_slotOf: slotOf };
}

/**
 * Which species stands in a cell, in GLSL (Woods' KindAt), of the ones in
 * the slots (KindUniforms). After SiteGLSL and the terrain's noise
 * (TerrainNoiseGLSL's fractalNoise: the species' ranges).
 */
export const KindsGLSL = `
const int Species = ${Flora.length};
// Per species (Flora): its warmest month's least and most, its coldest's;
// soil moisture's least and most, pH's; soil depth and fertility needed,
// and how thick it stands.
const vec4 SpeciesTemperatures[Species] = vec4[](${Tolerances.map((t) => `vec4(${[...t.warmest, ...t.coldest].map((x) => glsl(LimitOf(x))).join(', ')})`).join(', ')});
const vec4 SpeciesSoil[Species] = vec4[](${Tolerances.map((t) => `vec4(${[...t.moisture, ...t.pH].map((x) => glsl(LimitOf(x))).join(', ')})`).join(', ')});
const vec3 SpeciesNeeds[Species] = vec3[](${Tolerances.map((t, s) => `vec3(${[t.depthNeeded, t.fertilityNeeded, Flora[s].density].map(glsl).join(', ')})`).join(', ')});
uniform ivec4 u_slotOf[${SlotVectors}];   // each species' slot, four a vector (-1: not grown)
int slotOf(int species) { return u_slotOf[species / 4][species % 4]; }

// How well species s does at a site, 0..1 (Verdant's vigor: Site.ts's Vigor).
float vigor(Site site, int s) {
  float stress = max(max(siteStress(site.warmest, SpeciesTemperatures[s].xy, ${glsl(SiteRamps.warmest)}), siteStress(site.coldest, SpeciesTemperatures[s].zw, ${glsl(SiteRamps.coldest)})),
    max(siteStress(site.moisture, SpeciesSoil[s].xy, ${glsl(SiteRamps.moisture)}), siteStress(site.pH, SpeciesSoil[s].zw, ${glsl(SiteRamps.pH)})));
  vec2 needs = SpeciesNeeds[s].xy;
  if (needs.x > 0.0)
    stress = max(stress, clamp(1.0 - site.depth / needs.x, 0.0, 1.0));
  if (needs.y > 0.0)
    stress = max(stress, ${glsl(PoorSoilStress)} * clamp(1.0 - site.fertility / needs.y, 0.0, 1.0));
  return 1.0 - stress;
}

// Which species stands in cell c, at chart point w of a site (its surface
// point: base + offset, sampled every 'spacing' metres), of every species:
// the slot it's drawn from, -1 if it isn't grown (yet: never drawn as
// another meanwhile) or nothing lives there. 'grows': the winner's vigor;
// 'cover': how thick it stands there, 0..1. (Woods' KindAt.)
int kindAt(Site site, float land, vec3 base, vec3 offset, float spacing, vec2 w, ivec2 c, out float grows, out float cover) {
  int winner = -1;
  float best = 1e30;
  grows = 0.0;
  cover = 0.0;
  for (int s = 0; s < Species; s++) {
    float v = vigor(site, s);
    if (!(v > ${glsl(CoverVigor[0])}))
      continue;
    float inRange = ${glsl(OutOfRange)} + ${glsl(1 - OutOfRange)} * smoothstep(${glsl(RangeNoise[0])}, ${glsl(RangeNoise[1])}, fractalNoise(base, offset, ${glsl(RangeSize)}, 1, ${RangeSeed} + s, spacing));
    float weight = v * (0.35 + woodsNoise(w, ${glsl(StandSize)}, ${StandSalt} + s)) * inRange;
    float lot = -log(max(cellHash(c, ${LotSalt} + s), 1e-7)) / (weight * weight * weight * weight);
    if (lot < best) {
      winner = s;
      best = lot;
      grows = v;
    }
  }
  if (winner < 0)
    return -1;
  cover = SpeciesNeeds[winner].z * smoothstep(${glsl(CoverVigor[0])}, ${glsl(CoverVigor[1])}, grows) * smoothstep(${glsl(ShoreHeights[0])}, ${glsl(ShoreHeights[1])}, land);
  return slotOf(winner);
}
float sizeByVigor(float grows) { return ${glsl(StuntedSize)} + ${glsl(1 - StuntedSize)} * grows; }
`;

/**
 * How the trees drawn round a point look on average from above (for the
 * terrain's woods where they aren't drawn, so they look like the ones that
 * are): standsColour(site, w) (as kindAt takes them),
 * with u_slotSpecies each slot's species (-1 an empty slot) and
 * u_slotWoods how its trees look now (rgb, as WoodsOf's) and how far it's
 * in its range round the player (a: InRange there; ranges are tens of
 * kilometres across, so the same throughout the trees' reach); a < 0 where
 * none of them grows. A cell's tree is its winner's, drawn only once that's
 * grown (kindAt); each species wins in proportion to its lot's weight to
 * the fourth, so the trees drawn are the grown ones in those proportions:
 * only the grown ones are counted. After KindsGLSL.
 */
export const StandsGLSL = `
uniform int u_slotSpecies[${Slots}];
uniform vec4 u_slotWoods[${Slots}];
vec4 standsColour(Site site, vec2 w) {
  vec4 sum = vec4(0.0);
  float total = 0.0;
  for (int k = 0; k < ${Slots}; k++) {
    int s = u_slotSpecies[k];
    if (s < 0)
      continue;
    float v = vigor(site, s);
    if (!(v > ${glsl(CoverVigor[0])}))
      continue;
    float weight = v * (0.35 + woodsNoise(w, ${glsl(StandSize)}, ${StandSalt} + s)) * u_slotWoods[k].a;
    float share = weight * weight * weight * weight * SpeciesNeeds[s].z * smoothstep(${glsl(CoverVigor[0])}, ${glsl(CoverVigor[1])}, v);
    sum += share * vec4(u_slotWoods[k].rgb, 1.0);
    total += share;
  }
  return total > 0.0 ? sum / total : vec4(0.0, 0.0, 0.0, -1.0);
}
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

/**
 * The woods' map, for the planet as a whole (TerrainRenderer's WoodsMap,
 * baked on the GPU): woodsAt(up), how the woods look from above round
 * surface direction `up` (rgb, as CanopyTable's; a the share in leaf), as
 * CanopyTable's but with each species counted only where its range reaches
 * (Range*: regions tens of kilometres across), so a region's woods are its
 * own species' colour, from orbit too. At the place's own season
 * (SeasonGLSL's seasonAt, stepped as the trees' pictures are). Every
 * species' crowns by the year: u_crownYears (CrownYearTexels). After
 * TerrainNoiseGLSL, SiteGLSL, KindsGLSL and SeasonGLSL. (A stand's own
 * noise counts all species alike, on average: left out.)
 */
export const WoodsMapGLSL = `
uniform highp sampler2D u_crownYears;
vec4 woodsAt(vec3 up, float radius) {
  vec3 surface = up * radius;
  vec3 base = floor(surface + 0.5);
  float land = terrainHeight(base, surface - base, 20000.0);
  float climate = fractalNoise(base, surface - base, 65536.0, 3, 91, 20000.0);
  Site site = siteAround(up, land, climate);
  int yearStep = int(min(floor(fract(seasonAt(up)) * ${glsl(SeasonSteps)}), ${glsl(SeasonSteps - 1)}));
  vec4 sum = vec4(0.0);
  float total = 0.0;
  for (int s = 0; s < Species; s++) {
    float v = vigor(site, s);
    if (!(v > ${glsl(CoverVigor[0])}))
      continue;
    float inRange = ${glsl(OutOfRange)} + ${glsl(1 - OutOfRange)} * smoothstep(${glsl(RangeNoise[0])}, ${glsl(RangeNoise[1])}, fractalNoise(base, surface - base, ${glsl(RangeSize)}, 1, ${RangeSeed} + s, 20000.0));
    float weight = v * inRange;
    float share = weight * weight * weight * weight * SpeciesNeeds[s].z * smoothstep(${glsl(CoverVigor[0])}, ${glsl(CoverVigor[1])}, v);
    vec4 crown = texelFetch(u_crownYears, ivec2(yearStep, s), 0);
    sum += share * vec4(pow(crown.rgb, vec3(2.2)), crown.a);
    total += share;
  }
  if (!(total > 0.0))
    return texelFetch(u_crownYears, ivec2(yearStep, 0), 0);
  sum /= total;
  return vec4(pow(sum.rgb, vec3(1.0 / 2.2)), sum.a);
}
`;
