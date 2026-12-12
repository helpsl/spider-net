// The package's ./params: the parameters' flat form (the core's own keys, one value each,
// as a page of controls holds them) and its mapping onto the structs of PlantParams.d.ts.
import type { PlantParams } from '@helpsl/verdant';
import type { FlatParams } from './VerdantFlatParams';
export type * from './VerdantFlatParams';

/** Every flat key's default. */
export const DEFAULTS: FlatParams;
/** The defaults as structs (without the page's view). */
export const DEFAULT_PARAMS: PlantParams;
/** Flat keys that don't change the plant (the camera, debug views). */
export const VIEW_ONLY: (keyof FlatParams)[];
/** Each enum's members in the flat form (lowercase snake_case), by enum name. */
export const PARAM_ENUMS: Record<string, readonly string[]>;
/** A sparse struct to its sparse flat form. Throws on an unknown field or a wrongly typed value. */
export function paramsToFlat(params: PlantParams): Partial<FlatParams>;
/** A sparse flat form to its sparse struct. */
export function flatToParams(flat: Partial<FlatParams>): PlantParams;
/** `over` onto `base`: objects field by field, orders index by index, arrays and values replaced. */
export function mergeParams(base: PlantParams, over: PlantParams): PlantParams;
/** Order k's values before the generator's automatic rules: the flat values with perOrder[0..k] on top. */
export function orderSettings(flat: FlatParams, order: number): FlatParams;
/** "#rrggbb" (sRGB) to linear RGB, and back. */
export function hexToRgb(hex: string): [number, number, number];
export function rgbToHex(rgb: readonly number[]): string;
/** Each colour key's measured range, every channel: [low, high]. A colour is an albedo (measured
 * diffuse reflectance) or a transmittance, linear sRGB [r, g, b]; flatToParams clamps into this. */
export const COLOUR_RANGES: Record<string, readonly [low: number, high: number, chroma?: readonly [redLow: number, redHigh: number, blueLow: number, blueHigh: number]]>;
/** A linear colour as the core takes it for this key: a green with measured shares (chroma) moved onto them at the same luminance, each channel into the range. */
export function holdColour(key: string, rgb: readonly number[]): [number, number, number];
