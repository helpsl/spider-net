import type { ParamsPatch } from "../../verdant/package/Verdant";
import { Plants, type PlantName } from "../../verdant/Plants";
import { Falling, LeafYearOf, LeavesAt, Ramp, Turning, Unfolding, type LeafYear } from "../../verdant/Season";
import { PoorSoilStress, SiteRamps, ToleranceOf, Vigor, type Site, type Tolerance } from "../../verdant/Site";
import { woodsNoise } from "../trees/Woods";

/**
 * The open land: what grows where there are no woods, as it grows on its
 * own (no farms, no mowing). Grassland where it's neither too dry nor too
 * wet nor too poor, the tall steppe grasses where the summers are hot and
 * dry, savanna's where it's hot all year; cotton grass on bogs and reed in
 * marsh; heather and bilberry on poor acid heath and moor; sagebrush and
 * creosote bush in the dry scrub and desert; dwarf birch and willow on
 * the tundra; bulrush at the water's edge. Each is one of Verdant's
 * example plants, and grows where its ecology.* says it does (as the
 * trees: Woods), on the same sites (Woods' SiteAt), in patches of its own
 * (Patch), so the land is the same whenever and wherever it's seen from.
 *
 * Seen from afar (the terrain near and far, the globe from orbit), each
 * place's land is the mix of what grows there, each in its own colour in
 * the season there: its leaves (spring, summer, autumn: LeafYearOf), its
 * flowers in bloom (heather's purple in late summer, creosote's yellow in
 * spring), its seed heads as they ripen (the steppe's grasses gold, cotton
 * grass's white). As OpenGLSL's openTint, which the terrain puts on its
 * meadow: the meadow's colour is the grass's (matched to the grass drawn
 * near it), so the open land is the meadow times its colour over the
 * grass's. Where only the grass grows, that's 1: the meadow as it is.
 */
interface OpenSpecies {
  preset: PlantName;
  /** Settings on top of its preset (as it's grown here). */
  settings?: ParamsPatch;
  /** The share of what's seen of it that's its flowers, in full bloom. */
  flowers: number;
  /** The share of what's seen of it that's its seed heads (or berries), once set. */
  seeds: number;
}

/** The species (the first the grass, which the meadow's colour is: the reference). A species' number is its place here. */
export const OpenFlora: OpenSpecies[] = [
  { preset: 'grass', flowers: 0.04, seeds: 0.12 },
  // (A sward of tall needle grass: its long awns silver, then gold, through the summer.)
  { preset: 'feathergrass', flowers: 0.1, seeds: 0.45 },
  { preset: 'savannagrass', flowers: 0.05, seeds: 0.35 },
  // (A bog in summer: white with the cotton grass's tufts.)
  { preset: 'cottongrass', flowers: 0.05, seeds: 0.4 },
  { preset: 'reed', flowers: 0.3, seeds: 0 },
  { preset: 'bulrush', flowers: 0.05, seeds: 0.2 },
  // (A heath in bloom is purple from afar; its seed capsules don't show.)
  { preset: 'heather', flowers: 0.55, seeds: 0.05 },
  { preset: 'bilberry', flowers: 0.08, seeds: 0.08 },
  // (The tundra: knee-high birch and willow, gold and red in autumn, bare over the winter.)
  { preset: 'dwarfbirch', flowers: 0.03, seeds: 0.03 },
  { preset: 'dwarfwillow', flowers: 0.1, seeds: 0.05 },
  { preset: 'sagebrush', flowers: 0.12, seeds: 0.05 },
  { preset: 'creosote', flowers: 0.25, seeds: 0.1 },
];

/** Each species' tolerance of a site (its preset's ecology.*, with its settings'). */
const OpenTolerances: Tolerance[] = OpenFlora.map((species) => ToleranceOf({
  ...Plants[species.preset], ecology: { ...(Plants[species.preset].ecology as object), ...(species.settings?.ecology as object | undefined) },
}));

/** A species grows where its vigor is past the first, as thick as it gets from the second (as the woods' CoverVigor). */
const CoverVigor = [0.2, 0.55];
/**
 * Bare ground, where nothing grows (or as far as the plants don't cover
 * it: OpenCover): its albedo dry (dust, gravel) and wet (mud), linear.
 */
const BareDry: Rgb = [0.28, 0.22, 0.15], BareWet: Rgb = [0.1, 0.08, 0.06];
/** The species grow in patches about this far across, metres (as the woods' stands). */
const PatchSize = 240;
const PatchSalt = 5000;

type Rgb = [number, number, number];

/** A species' year as seen from afar: its leaves', flowers' and seed heads' colours, and when each shows. */
interface OpenYear {
  leaf: LeafYear;
  petal: Rgb;
  fruit: [Rgb, Rgb];
  /** Full bloom, how long its flowering takes (its flowers out a little before it and over a little after), when its fruit's ripe. */
  bloom: number; flowering: number; ripe: number;
  flowers: number; seeds: number;
}

/** Verdant's defaults (package/PlantParams.d.ts). */
const PetalDefault: Rgb = [0.85, 0.717, 0.76], FruitDefaults: [Rgb, Rgb] = [[0.09, 0.2, 0.04], [0.716, 0.019, 0.019]];
const BloomDefault = 0.25, FloweringDefault = 0.06, RipeDefault = 0.55, SetDefault = 0.6;

function OpenYearOf(species: OpenSpecies): OpenYear {
  type Loose = { flower?: Record<string, unknown>, fruit?: Record<string, unknown>, growth?: Record<string, unknown> };
  const layers = [(species.settings ?? {}) as Loose, Plants[species.preset] as Loose];
  const pick = <T>(read: (p: Loose) => unknown, otherwise: T): T => {
    for (const layer of layers) {
      const value = read(layer);
      if (value !== undefined && value !== null)
        return value as T;
    }
    return otherwise;
  };
  const bloom = pick((p) => p.growth?.bloomTimeYears, BloomDefault), flowering = pick((p) => p.growth?.floweringTimeYears, FloweringDefault);
  const set = pick((p) => p.fruit?.setFraction01, SetDefault);
  return {
    leaf: LeafYearOf(Plants[species.preset], species.settings),
    petal: pick((p) => p.flower?.petalAlbedo, PetalDefault),
    fruit: [pick((p) => p.fruit?.immatureAlbedo, FruitDefaults[0]), pick((p) => p.fruit?.matureAlbedo, FruitDefaults[1])],
    bloom, flowering,
    ripe: pick((p) => p.growth?.ripeTimeYears, RipeDefault),
    flowers: species.flowers, seeds: species.seeds * Math.min(1, set / SetDefault),
  };
}
const OpenYears = OpenFlora.map(OpenYearOf);

/** How far apart two times of the year are, either way round (0..0.5). */
const yearsApart = (a: number, b: number) => Math.abs(((a - b) % 1 + 1.5) % 1 - 0.5);

/**
 * A species' colour seen from afar in `season` (linear albedo): its leaves
 * (bare stems where they've fallen: its bark), then its flowers over them
 * as far as they're out (from a flowering before full bloom to one after),
 * then its seed heads, from green as they set after bloom to their colour
 * when ripe, till its leaves fall (or all year where they stay).
 */
export function OpenColourOf(s: number, season: number): Rgb {
  const y = OpenYears[s];
  const { leafy, leaf } = LeavesAt(y.leaf, season);
  const out = (c: number) => leaf[c] * leafy + y.leaf.bark[c] * (1 - leafy);
  const bloomed = y.flowers * Math.max(0, 1 - yearsApart(season, y.bloom) / (1.5 * y.flowering));
  const after = ((season - y.bloom) % 1 + 1) % 1, ripening = Math.max(1e-3, ((y.ripe - y.bloom) % 1 + 1) % 1);
  const seedsOut = y.seeds * Ramp(after, 0, y.flowering) * (after < ripening + 0.25 ? 1 : 0) * leafy;
  const ripeness = Ramp(after, y.flowering, ripening);
  return [0, 1, 2].map((c) => {
    const seed = y.fruit[0][c] + (y.fruit[1][c] - y.fruit[0][c]) * ripeness;
    const base = out(c) + (y.petal[c] - out(c)) * bloomed;
    return base + (seed - base) * seedsOut;
  }) as Rgb;
}

/** Each species' share of the open land at a site (none where nothing does: all 0), `patch(s)` its patches' noise there (0..1; 0.5 where they're too small to see). */
export function OpenShares(site: Site, patch: (s: number) => number): number[] {
  const shares = OpenTolerances.map((tolerance, s) => {
    const vigor = Vigor(site, tolerance);
    if (!(vigor > CoverVigor[0]))
      return 0;
    const weight = vigor * (0.35 + patch(s));
    return weight ** 4 * smoothstep(CoverVigor[0], CoverVigor[1], vigor);
  });
  const total = shares.reduce((a, b) => a + b, 0);
  return total > 0 ? shares.map((share) => share / total) : shares;
}

/**
 * How much of the ground the open land's plants cover at a site, 0 (bare)
 * .. 1: as thick as the best of them grows there (by its vigor, as the
 * woods' cover).
 */
export function OpenCover(site: Site) {
  return Math.max(0, ...OpenTolerances.map((tolerance) => smoothstep(CoverVigor[0], CoverVigor[1], Vigor(site, tolerance))));
}
/** The grass's share of the ground at a site (its share of the open land there, times OpenCover): as much of the 3D grass and its cards grows there (OpenMap). */
export function OpenGrassShare(site: Site, patch: (s: number) => number) {
  return OpenShares(site, patch)[0] * OpenCover(site);
}

/** OpenShares' patches at chart point (u, v). */
export const OpenPatch = (u: number, v: number) => (s: number) => woodsNoise(u, v, PatchSize, PatchSalt + s);

/**
 * The open land's colour at a site in `season` over the grass's there
 * (linear): the grass's own colour then (`grass`: OpenColourOf(0, the
 * season the grass is drawn in)) times `grassHere`, its region's tint
 * (the terrain's ClimateTint, linear: the grass drawn there has it too),
 * which the other species haven't. 1 where nothing grows (the ground's
 * grass as it is). OpenGLSL's openRatio; on the sRGB curve (as the
 * terrain's colours are) its openTint.
 */
export function OpenRatio(site: Site, season: number, grass: Rgb, grassHere: Rgb = [1, 1, 1], patch: (s: number) => number = () => 0.5): Rgb {
  const shares = OpenShares(site, patch), cover = OpenCover(site);
  const mix = shares.some((share) => share > 0) ? [0, 0, 0] : [1, 1, 1];
  shares.forEach((share, s) => {
    if (share > 0) {
      const colour = OpenColourOf(s, season);
      for (let c = 0; c < 3; c++)
        mix[c] += share * (s === 0 ? colour[c] / grass[c] : colour[c] / (grass[c] * grassHere[c]));
    }
  });
  return mix.map((m, c) => {
    const bare = (BareDry[c] + (BareWet[c] - BareDry[c]) * site.moisture) / (grass[c] * grassHere[c]);
    return bare + (m - bare) * cover;
  }) as Rgb;
}
export const OpenTint = (site: Site, season: number, grass: Rgb, grassHere: Rgb = [1, 1, 1], patch: (s: number) => number = () => 0.5) =>
  OpenRatio(site, season, grass, grassHere, patch).map((r) => r ** (1 / 2.2)) as Rgb;

function smoothstep(a: number, b: number, x: number) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** The two sites openTint takes the mean of where the hollows and bedrock are finer than the points: their hollows' noise this far either side of its middle, their Bedrock's values this far (about the noise's spread). */
const SpreadOf = { hollow: 0.2, bedrock: 0.2 };

const glsl = (x: number) => Number.isInteger(x) ? x.toFixed(1) : String(x);
const NoLimit = 1e9;
const limit = (x: number) => glsl(Math.max(-NoLimit, Math.min(NoLimit, x)));
const vec3Of = (v: readonly number[]) => `vec3(${v.map(glsl).join(', ')})`;
const arrayOf = (type: string, items: string[]) => `${type}[](${items.join(', ')})`;

/**
 * OpenRatio in GLSL, openRatio(site, season, w, patchy, grassHere), over
 * u_openGrass (the grass's colour now: OpenColourOf(0, DayNight.Season),
 * linear), its patches at chart point w as far as `patchy` (1: as they
 * are; 0: their middle, where a vertex spans many); and openTint, the
 * open land on the sRGB curve as seen where the points are `spacing`
 * apart (see there). After SiteGLSL (siteWith, siteFine, siteStress,
 * woodsNoise).
 */
export const OpenGLSL = `
const int OpenSpecies = ${OpenFlora.length};
const vec4 OpenTemperatures[OpenSpecies] = ${arrayOf('vec4', OpenTolerances.map((t) => `vec4(${[...t.warmest, ...t.coldest].map(limit).join(', ')})`))};
const vec4 OpenSoil[OpenSpecies] = ${arrayOf('vec4', OpenTolerances.map((t) => `vec4(${[...t.moisture, ...t.pH].map(limit).join(', ')})`))};
const vec2 OpenNeeds[OpenSpecies] = ${arrayOf('vec2', OpenTolerances.map((t) => `vec2(${glsl(t.depthNeeded)}, ${glsl(t.fertilityNeeded)})`))};
// Each species' leaves (spring, summer, autumn), bark, petals, fruit unripe and ripe (linear albedos).
const vec3 OpenSpring[OpenSpecies] = ${arrayOf('vec3', OpenYears.map((y) => vec3Of(y.leaf.spring)))};
const vec3 OpenSummer[OpenSpecies] = ${arrayOf('vec3', OpenYears.map((y) => vec3Of(y.leaf.summer)))};
const vec3 OpenAutumn[OpenSpecies] = ${arrayOf('vec3', OpenYears.map((y) => vec3Of(y.leaf.autumn)))};
const vec3 OpenBark[OpenSpecies] = ${arrayOf('vec3', OpenYears.map((y) => vec3Of(y.leaf.bark)))};
const vec3 OpenPetal[OpenSpecies] = ${arrayOf('vec3', OpenYears.map((y) => vec3Of(y.petal)))};
const vec3 OpenUnripe[OpenSpecies] = ${arrayOf('vec3', OpenYears.map((y) => vec3Of(y.fruit[0])))};
const vec3 OpenRipe[OpenSpecies] = ${arrayOf('vec3', OpenYears.map((y) => vec3Of(y.fruit[1])))};
// Its leaves' year (out, turn, fall, the share that falls); its flowers' and fruit's (bloom, flowering, ripe); how much of it its flowers and seeds are.
const vec4 OpenLeafYear[OpenSpecies] = ${arrayOf('vec4', OpenYears.map((y) => `vec4(${[y.leaf.out, y.leaf.turn, y.leaf.fall, y.leaf.shed].map(glsl).join(', ')})`))};
const vec3 OpenBloom[OpenSpecies] = ${arrayOf('vec3', OpenYears.map((y) => vec3Of([y.bloom, y.flowering, y.ripe])))};
const vec2 OpenShows[OpenSpecies] = ${arrayOf('vec2', OpenYears.map((y) => `vec2(${glsl(y.flowers)}, ${glsl(y.seeds)})`))};
uniform vec3 u_openGrass;   // the grass's colour now (OpenLand's OpenColourOf(0, DayNight.Season))

float openRamp(float t, float a, float b) { return b <= a ? step(a, t) : clamp((t - a) / (b - a), 0.0, 1.0); }
float openApart(float a, float b) { return abs(fract(a - b + 1.5) - 0.5); }
// How well open species s does at a site, 0..1 (as KindsGLSL's vigor).
float openVigor(Site site, int s) {
  float stress = max(max(siteStress(site.warmest, OpenTemperatures[s].xy, ${glsl(SiteRamps.warmest)}), siteStress(site.coldest, OpenTemperatures[s].zw, ${glsl(SiteRamps.coldest)})),
    max(siteStress(site.moisture, OpenSoil[s].xy, ${glsl(SiteRamps.moisture)}), siteStress(site.pH, OpenSoil[s].zw, ${glsl(SiteRamps.pH)})));
  if (OpenNeeds[s].x > 0.0)
    stress = max(stress, clamp(1.0 - site.depth / OpenNeeds[s].x, 0.0, 1.0));
  if (OpenNeeds[s].y > 0.0)
    stress = max(stress, ${glsl(PoorSoilStress)} * clamp(1.0 - site.fertility / OpenNeeds[s].y, 0.0, 1.0));
  return 1.0 - stress;
}
// Species s seen from afar in 'season' (OpenLand's OpenColourOf).
vec3 openColour(int s, float season) {
  vec4 y = OpenLeafYear[s];
  float unfolding = ${glsl(Unfolding)}, turning = ${glsl(Turning)}, falling = ${glsl(Falling)};
  float leafOut = openRamp(season, y.x, y.x + unfolding) * (1.0 - openRamp(season, y.z, y.z + falling));
  float leafy = 1.0 - y.w + y.w * leafOut;
  vec3 leaf = season < y.y ? mix(OpenSpring[s], OpenSummer[s], openRamp(season, 0.0, y.y)) : mix(OpenSummer[s], OpenAutumn[s], openRamp(season, y.y, y.y + turning) * y.w);
  vec3 seen = mix(OpenBark[s], leaf, leafy);
  vec3 b = OpenBloom[s];
  seen = mix(seen, OpenPetal[s], OpenShows[s].x * max(0.0, 1.0 - openApart(season, b.x) / (1.5 * b.y)));
  float after = fract(season - b.x + 1.0), ripening = max(1e-3, fract(b.z - b.x + 1.0));
  float seeds = OpenShows[s].y * openRamp(after, 0.0, b.y) * step(after, ripening + 0.25) * leafy;
  return mix(seen, mix(OpenUnripe[s], OpenRipe[s], openRamp(after, b.y, ripening)), seeds);
}
// The open land at a site in 'season' over the grass's colour there, linear (OpenLand's OpenRatio): its plants
// over the bare ground as far as they cover it.
vec3 openRatio(Site site, float season, vec2 w, float patchy, vec3 grassHere) {
  vec3 sum = vec3(0.0);
  float total = 0.0, cover = 0.0;
  vec3 grass = max(u_openGrass, vec3(1e-4));
  for (int s = 0; s < OpenSpecies; s++) {
    float v = openVigor(site, s);
    if (!(v > ${glsl(CoverVigor[0])}))
      continue;
    cover = max(cover, smoothstep(${glsl(CoverVigor[0])}, ${glsl(CoverVigor[1])}, v));
    float weight = v * (0.35 + mix(0.5, woodsNoise(w, ${glsl(PatchSize)}, ${PatchSalt} + s), patchy));
    float share = weight * weight * weight * weight * smoothstep(${glsl(CoverVigor[0])}, ${glsl(CoverVigor[1])}, v);
    sum += share * openColour(s, season) / (s == 0 ? grass : grass * grassHere);
    total += share;
  }
  vec3 plants = total > 0.0 ? sum / total : vec3(1.0);
  return mix(mix(${vec3Of(BareDry)}, ${vec3Of(BareWet)}, site.moisture) / (grass * grassHere), plants, cover);
}
// The grass's share of the ground at a site (OpenLand's OpenGrassShare): its share of the open land, times how much of the ground plants cover.
float openGrassShare(Site site, vec2 w) {
  float grass = 0.0, total = 0.0, cover = 0.0;
  for (int s = 0; s < OpenSpecies; s++) {
    float v = openVigor(site, s);
    if (!(v > ${glsl(CoverVigor[0])}))
      continue;
    float grows = smoothstep(${glsl(CoverVigor[0])}, ${glsl(CoverVigor[1])}, v);
    cover = max(cover, grows);
    float weight = v * (0.35 + woodsNoise(w, ${glsl(PatchSize)}, ${PatchSalt} + s));
    float share = weight * weight * weight * weight * grows;
    total += share;
    if (s == 0)
      grass = share;
  }
  return total > 0.0 ? grass / total * cover : 0.0;
}
// The open land at a point (its site's: Woods' siteAt), on the sRGB curve,
// as seen where the points are 'spacing' apart: where the hollows' and the
// bedrock's patches are finer than that (siteFine), the mean of two sites
// in place of the noise there, a wet hollow on poorer, more acid ground
// and a dry rise on richer (the bogs and heaths among the rest; the
// mean of their colours, not the colour of their mean); its own patches'
// middle too where they're finer. grassHere: its region's grass's tint
// (ClimateGLSL's climateTint).
vec3 openTint(vec3 up, float land, float climate, vec2 w, vec2 bedrock, float spacing, float season, vec3 grassHere) {
  vec2 fine = siteFine(spacing);
  float patchy = 1.0 - smoothstep(${glsl(PatchSize / 4)}, ${glsl(PatchSize)}, spacing);
  vec3 ratio = vec3(1.0);
  grassHere = pow(grassHere, vec3(2.2));
  if (fine.x < 1.0)
    ratio = openRatio(siteAt(up, land, climate, w, bedrock), season, w, patchy, grassHere);
  if (fine.x > 0.0) {
    vec2 apart = vec2(${glsl(SpreadOf.bedrock)}) * fine.y;
    vec3 mean = 0.5 * (openRatio(siteWith(up, land, climate, ${glsl(0.5 - SpreadOf.hollow)}, 0.5, bedrock - apart), season, w, patchy, grassHere)
      + openRatio(siteWith(up, land, climate, ${glsl(0.5 + SpreadOf.hollow)}, 0.5, bedrock + apart), season, w, patchy, grassHere));
    ratio = mix(ratio, mean, fine.x);
  }
  return pow(ratio, vec3(1.0 / 2.2));
}
`;
