import type { PlantParams } from '@helpsl/verdant';
import { COLOUR_RANGES, DEFAULTS, flatToParams, hexToRgb, paramsToFlat, rgbToHex } from './host/params';
import PresetData from './host/presets.json';
import { cam, scene, state, type ViewerState } from './Scene';
import { TimeFromState } from './Time';

/**
 * Verdant's example plants (its package's presets.json: each the values
 * that differ from the defaults, keyed by their path in the parameter
 * structs) and the shown values on their way back to that form.
 */

/** {'environment.gravityMps2': 0, 'orders[1].leaf.sizeM': 0.2, ...} as nested structs (colours are linear [r, g, b] in both). */
function FromPaths(paths: Record<string, unknown>): PlantParams {
  const params: Record<string, unknown> = {};
  for (const [key, given] of Object.entries(paths)) {
    const value = given;
    const parts = key.split('.');
    let at = params;
    for (let i = 0; i < parts.length - 1; i++) {
      const indexed = /^(\w+)\[(\d+)\]$/.exec(parts[i]);
      if (indexed) {
        const list = (at[indexed[1]] ??= []) as (Record<string, unknown> | null)[];
        const index = +indexed[2];
        while (list.length < index)
          list.push(null);
        at = list[index] ??= {};
      } else
        at = (at[parts[i]] ??= {}) as Record<string, unknown>;
    }
    at[parts[parts.length - 1]] = value;
  }
  return params as unknown as PlantParams;
}

/** A colour well's physical value as sent to the core: ρ albedo (reflectance) or τ transmittance, linear [r, g, b], held to its measured range. */
export function AlbedoText(key: string, hex: string | null): string {
  const symbol = key.endsWith('Transmittance') ? 'τ' : 'ρ';
  if (!hex)
    return symbol + ' auto';
  const [low, high] = COLOUR_RANGES[key] ?? [0, 1];
  return symbol + ' ' + hexToRgb(hex).map((x) => Math.min(high, Math.max(low, x)).toFixed(3)).join(' · ');
}

/** A picked "#rrggbb" moved into its key's measured range (each channel), as the core will take it. */
export function HeldColour(key: string, hex: string): string {
  const [low, high] = COLOUR_RANGES[key] ?? [0, 1];
  const held = hexToRgb(hex).map((x) => Math.min(high, Math.max(low, x)));
  return rgbToHex(held);
}

const paths = (PresetData as { presets: Record<string, Record<string, unknown>> }).presets;
const flat = new Map<string, Partial<ViewerState>>();

/** A preset's values in the controls' flat form (what differs from the defaults). */
export function PresetFlat(name: string): Partial<ViewerState> {
  let preset = flat.get(name);
  if (!preset) {
    if (!paths[name])
      throw new Error(`no preset named ${name}`);
    preset = paramsToFlat(FromPaths(paths[name])) as Partial<ViewerState>;
    flat.set(name, preset);
  }
  return preset;
}

/** Shows a preset: its values onto the defaults, the camera where it frames its plant. */
export function ApplyPreset(name: string) {
  scene.activePreset = name;
  Object.assign(state, DEFAULTS, PresetFlat(name));
  cam.dist = state.camDist;
  cam.targetY = state.camTargetY;
  cam.panX = cam.panZ = 0;
  cam.yaw = state.supportMode === 'wall' ? -Math.abs(cam.yaw) : Math.abs(cam.yaw);   // a wall's face is towards -x
  TimeFromState();
}

/** The shown preset's name (a file name for what is exported). */
export function ActivePresetName(): string {
  return scene.activePreset || 'plant';
}

/** The page's own keys among the shown values: no parameter of the plant. */
const ViewKeys = new Set<string>(['camDist', 'camTargetY', 'debugMode', 'showCollider', 'showLightDirection', 'playbackGrowth']);

/** The shown values that differ from the defaults, the page's own left out. */
export function PresetDiff(): Partial<ViewerState> {
  const out: Record<string, unknown> = {};
  const defaults = DEFAULTS as unknown as Record<string, unknown>;
  for (const [key, value] of Object.entries(state)) {
    if (ViewKeys.has(key))
      continue;
    if (JSON.stringify(value) !== JSON.stringify(defaults[key]))
      out[key] = value;
  }
  return out as Partial<ViewerState>;
}

/** The same as parameter structs: what the worker is sent, and what Copy JSON copies. */
export function PresetParams(): PlantParams {
  const params = flatToParams(PresetDiff()) as PlantParams & { view?: unknown };
  delete params.view;
  return params;
}
