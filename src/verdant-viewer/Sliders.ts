import type { RangeItem } from './Controls';

/**
 * Where a slider's thumb sits for a value, and the value at a thumb: the
 * value itself, but for a log control ({ log: true }: Max Axes), whose thumb
 * runs 0 .. LogSliderSteps, even in the logarithm of its value (min, max
 * and step stay the value's). Shared by the page's HTML and its script.
 */

/** Thumb positions of a log control. */
export const LogSliderSteps = 400;

export function ThumbOf(it: RangeItem, v: number): number {
  return it.log ? LogSliderSteps * Math.log(Math.max(v, it.min) / it.min) / Math.log(it.max / it.min) : v;
}

export function ValueAt(it: RangeItem, thumb: number): number {
  return it.log ? Math.round(it.min * (it.max / it.min) ** (thumb / LogSliderSteps) / it.step) * it.step : thumb;
}
