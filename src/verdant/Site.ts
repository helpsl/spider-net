import type { ParamsPatch } from "./package/Verdant";

/** A place a plant grows: Verdant's site values (its environment.*; docs/site.md). */
export interface Site {
  /** Mean temperature of the warmest month and of the coldest, °C. */
  warmestMonthC: number;
  coldestMonthC: number;
  /** Soil moisture in the growing season: 0 dry, 0.5 moist, 1 waterlogged. */
  moisture: number;
  /** Depth of soil the roots can use, metres. */
  depth: number;
  /** 0 barren .. 1 rich. */
  fertility: number;
  pH: number;
}

/** What a species tolerates of a site: Verdant's ecology.*, every limit given (none: ±Infinity). */
export interface Tolerance {
  warmest: [number, number];
  coldest: [number, number];
  moisture: [number, number];
  pH: [number, number];
  depthNeeded: number;
  fertilityNeeded: number;
}

/**
 * Verdant's defaults for ecology.* (a temperate plant's: its
 * PlantParams.d.ts), which a plant's parameters leave out where they
 * hold. Kept in step with the release in package/ by hand: the package
 * gives them only at run time (its describe message).
 */
const Defaults: Tolerance = { warmest: [10, 30], coldest: [-20, Infinity], moisture: [0.25, 0.8], pH: [5, 7.5], depthNeeded: 0.5, fertilityNeeded: 0.4 };

/** How far inside a limit a factor's stress starts (it rises linearly to 1 at the limit): Verdant's, docs/site.md. */
export const SiteRamps = { warmest: 4, coldest: 6, moisture: 0.15, pH: 0.75 };
/** Poor soil alone doesn't kill: its stress at no fertility at all. */
export const PoorSoilStress = 0.6;

/** A plant's tolerance, from its parameters (rooted in soil: the site's soil acts on it). */
export function ToleranceOf(plant: ParamsPatch): Tolerance {
  const e = (plant.ecology ?? {}) as Record<string, number | null | undefined>;
  const limit = (name: string, otherwise: number, none: number) => e[name] === null ? none : e[name] ?? otherwise;
  const d = Defaults;
  return {
    warmest: [limit('warmestMonthMinC', d.warmest[0], -Infinity), limit('warmestMonthMaxC', d.warmest[1], Infinity)],
    coldest: [limit('coldestMonthMinC', d.coldest[0], -Infinity), limit('coldestMonthMaxC', d.coldest[1], Infinity)],
    moisture: [limit('soilMoistureMin01', d.moisture[0], -Infinity), limit('soilMoistureMax01', d.moisture[1], Infinity)],
    pH: [limit('soilPHMin', d.pH[0], -Infinity), limit('soilPHMax', d.pH[1], Infinity)],
    depthNeeded: e.soilDepthNeededM ?? d.depthNeeded,
    fertilityNeeded: e.soilFertilityNeeded01 ?? d.fertilityNeeded,
  };
}

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
/** A factor's stress within [low, high]: 0 from `ramp` inside each limit, 1 at it and beyond. */
const stress = (value: number, [low, high]: [number, number], ramp: number) => clamp01(1 - Math.min(value - low, high - value) / ramp);

/**
 * How well a species of `tolerance` does at `site`, 0 (cannot live there)
 * .. 1 (thrives): Verdant's vigor (the least of 1 - each factor's stress;
 * its site message gives the same), worked out here so a world can ask
 * it of every tree's spot, on the GPU too (SiteGLSL in space/plants).
 */
export function Vigor(site: Site, tolerance: Tolerance) {
  return 1 - Math.max(
    stress(site.warmestMonthC, tolerance.warmest, SiteRamps.warmest),
    stress(site.coldestMonthC, tolerance.coldest, SiteRamps.coldest),
    stress(site.moisture, tolerance.moisture, SiteRamps.moisture),
    stress(site.pH, tolerance.pH, SiteRamps.pH),
    tolerance.depthNeeded > 0 ? clamp01(1 - site.depth / tolerance.depthNeeded) : 0,
    tolerance.fertilityNeeded > 0 ? PoorSoilStress * clamp01(1 - site.fertility / tolerance.fertilityNeeded) : 0);
}
