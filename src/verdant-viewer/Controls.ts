import { scene, state, type ViewerState } from './Scene';
import { sky } from './Sky';
import { SetTime } from './Time';

/**
 * The controls drawer as data: the presets by kind of plant and every
 * section, sub-heading and control, in the order shown. The page renders
 * them to HTML when the site is built, and the viewer's script binds them
 * to the parameters (Scene.ts's `state`): nothing here touches the document.
 */

/** A preset: its id (the key of its parameters) and the name on its button. */
export type PresetEntry = [id: string, name: string];
/** A kind of plant and its presets. */
export type PresetGroup = [title: string, list: PresetEntry[]];

/** The page's own view settings among the flat values (Verdant's VIEW_ONLY: no parameter of the plant). */
export type PageKey = 'debugMode' | 'showCollider' | 'showLightDirection';
/** The parameters a slider holds: numbers (some null until given: derived, or not given). */
export type NumberKey = { [K in keyof ViewerState]-?: number extends ViewerState[K] ? K : never }[keyof ViewerState];
/** The parameters a drop-down holds: one of an enum's members. */
export type EnumKey = { [K in keyof ViewerState]-?: ViewerState[K] extends string ? (ViewerState[K] extends `#${string}` ? never : K) : never }[keyof ViewerState];
/** The parameters a checkbox holds. */
export type BoolKey = { [K in keyof ViewerState]-?: boolean extends ViewerState[K] ? K : never }[keyof ViewerState];
/** The parameters a colour well holds ("#rrggbb"; null: the core's own). */
export type ColorKey = { [K in keyof ViewerState]-?: `#${string}` extends ViewerState[K] ? K : never }[keyof ViewerState];

/** A sub-heading within a section. In a section with `gravButtons`, the gravity buttons go under its first one. */
export interface HeadItem {
  type: 'head';
  /** The heading's text. */
  lbl: string;
  /** A paragraph under it. */
  note?: string;
}

/** What every slider has. */
interface RangeBase {
  type: 'range';
  /** The label over the slider. */
  lbl: string;
  /** The least and greatest value, and the value's step. */
  min: number;
  max: number;
  step: number;
  /**
   * Whether moving the slider rebuilds the plant (live, while it is dragged). Absent or true: it does.
   * false: it never does (the value is read each frame). A function: called at each move, it does
   * what the change needs and returns whether to rebuild (the surface sliders: LiveMaterials, false).
   */
  regen?: boolean | (() => boolean);
  /**
   * A logarithmic slider: its thumb runs 0 .. 400 in whole steps, even in the logarithm of the value
   * between min and max; the value is rounded to `step` (min, max and step stay the value's).
   */
  log?: true;
}

/** A slider bound to the parameter `k`. */
export type ParamRangeItem<K extends NumberKey = NumberKey> = K extends NumberKey ? RangeBase & {
  /** The parameter held (state[k]); also the key of its rule in Applies. */
  k: K;
  /** The value as the readout's text (null where the parameter may be: not given, or derived). */
  fmt: (v: ViewerState[K]) => string;
  playBtn?: undefined;
  get?: undefined;
  set?: undefined;
  maxFn?: undefined;
} : never;

/** The members of lights 0 and 1 (state.lights) that the Light controls hold. */
export type LightKey = `light${0 | 1}${'Strength' | 'Azimuth' | 'Elevation' | 'X' | 'Y' | 'Z'}`;

/** A slider bound to a value of the page, not a parameter: Time (scene.timeYears), the sky and the camera (Sky.ts), and a member of light 0 or 1 (state.lights). */
export interface PageRangeItem extends RangeBase {
  /** The value's name (no key of the state; Time's three sliders refresh together by it). */
  k: 'timeYears' | 'skyTurbidity' | 'exposureCompensation' | LightKey;
  /** The value as the readout's text. */
  fmt: (v: number) => string;
  /** A Play / Pause button beside the readout (it runs Time). */
  playBtn?: true;
  /** Reads the value. */
  get: () => number;
  /** Writes the value (in place of state[k] = value). */
  set: (v: number) => void;
  /** The slider's greatest value now, in place of `max` (read whenever the control is refreshed). */
  maxFn?: () => number;
}

/** A slider with its readout. */
export type RangeItem = ParamRangeItem | PageRangeItem;

/** A drop-down bound to the enum parameter `k`. */
export type ParamSelectItem<K extends EnumKey = EnumKey> = K extends EnumKey ? {
  type: 'select';
  /** The parameter held (state[k]); also the key of its rule in Applies. */
  k: K;
  /** The label over the drop-down. */
  lbl: string;
  /** The options in order: the value (the enum's member) and its text. */
  opts: [value: ViewerState[K], text: string][];
  /** false: choosing rebuilds nothing. Absent: it rebuilds the plant. */
  regen?: false;
  num?: undefined;
  get?: undefined;
  set?: undefined;
} : never;

/** A drop-down bound to a number of the page's view (the shading mode). */
export interface PageSelectItem {
  type: 'select';
  /** The value held (state[k]). */
  k: PageKey;
  /** The label over the drop-down. */
  lbl: string;
  /** The options in order: the value (a number's text) and its text. */
  opts: [value: string, text: string][];
  /** false: choosing rebuilds nothing. Absent: it rebuilds the plant. */
  regen?: false;
  /** The value held is the option's number (+value), not its text. */
  num: true;
  get?: undefined;
  set?: undefined;
}

/** A drop-down bound to a member of light 0 or 1 (state.lights): its kind or its path. */
export interface LightSelectItem {
  type: 'select';
  /** The value's name (no key of the state). */
  k: `light${0 | 1}${'Kind' | 'Path'}`;
  /** The label over the drop-down. */
  lbl: string;
  /** The options in order: the value (the enum's member) and its text. */
  opts: [value: string, text: string][];
  /** Reads the value. */
  get: () => string;
  /** Writes the value (choosing rebuilds the plant). */
  set: (v: string) => void;
  regen?: undefined;
  num?: undefined;
}

/** A drop-down. */
export type SelectItem = ParamSelectItem | PageSelectItem | LightSelectItem;

/** A checkbox: state[k] true or false; a change rebuilds the plant. */
export interface CheckItem {
  type: 'check';
  /** The parameter (or the page's view setting) held; also the key of its rule in Applies. */
  k: BoolKey | PageKey;
  /** The label beside the box. */
  lbl: string;
}

/** One colour well or a pair on one row (a null colour shows as #808080: the core's own). No `k`: no rule of Applies greys it out. */
export interface ColorsItem {
  type: 'colors';
  /** The row's label (a pair's names both, in order). */
  lbl: string;
  /** The first well's parameter. */
  k0: ColorKey;
  /** The second well's parameter, when the row has a pair. */
  k1?: ColorKey;
}

/** A JSON text box with an Apply button. */
export interface JsonItem {
  type: 'json';
  /**
   * 'perOrder': orders[1…] of the structs (state.perOrder), an array; null: the whole preset
   * as parameter structs (the values that differ from the defaults), an object.
   */
  k: 'perOrder' | null;
  /** The text over the box. */
  lbl: string;
  /** The text box's rows. */
  rows: number;
}

/** A row of a section: a sub-heading or a control, by its `type`. */
export type ControlItem = HeadItem | RangeItem | SelectItem | CheckItem | ColorsItem | JsonItem;

/** A section of the drawer. */
export interface Section {
  /** The section's title. */
  title: string;
  /** The gravity buttons (1g, Mars, Moon, 0g) under the section's first sub-heading. */
  gravButtons?: true;
  /** The section's sub-headings and controls, in order. */
  items: ControlItem[];
}

/** The presets by kind of plant, as the drawer groups them (each preset in one group) */
export const PresetGroups: PresetGroup[] = [
  ['Broadleaf trees', [
    ['oak', 'Oak'], ['willow', 'Willow'], ['birch', 'Birch'], ['poplar', 'Lombardy Poplar'], ['maple', 'Japanese Maple'],
    ['aspen', 'Aspen'], ['rowan', 'Rowan'], ['beech', 'Beech'], ['hornbeam', 'Hornbeam'], ['lime', 'Lime'],
    ['ash', 'Ash'], ['alder', 'Alder'], ['elder', 'Black Elder'], ['holmoak', 'Holm oak'], ['corkoak', 'Cork oak'],
    ['baobab', 'Baobab'], ['banyan', 'Banyan'], ['acacia', 'Umbrella Thorn'], ['marula', 'Marula'], ['fevertree', 'Fever tree'],
    ['kapok', 'Kapok'], ['canopytree', 'Canopy tree'], ['mangrove', 'Mangrove'],
    ['fieldelm', 'Field elm'], ['londonplane', 'London plane'], ['southernmagnolia', 'Southern magnolia'], ['dogwood', 'Flowering dogwood'], ['ginkgo', 'Ginkgo'],
    ['bluegum', 'Blue gum'], ['jacaranda', 'Jacaranda'], ['neem', 'Neem'], ['argan', 'Argan'], ['meranti', 'Meranti (dipterocarp)']
  ]],
  ['Conifers', [
    ['spruce', 'Spruce'], ['pine', 'Scots Pine'], ['larch', 'Larch'], ['silverfir', 'Silver fir'], ['mountainpine', 'Mountain pine'],
    ['stonepine', 'Stone pine'], ['juniper', 'Juniper'], ['cypress', 'Cypress'], ['redwood', 'Coast redwood'], ['araucaria', 'Monkey Puzzle'], ['yew', 'Yew'], ['totara', 'Totara']
  ]],
  ['Fruit trees', [
    ['apple', 'Apple'], ['pear', 'Pear'], ['cherry', 'Cherry'], ['plum', 'Plum'], ['peach', 'Peach'],
    ['fig', 'Fig'], ['pomegranate', 'Pomegranate'], ['olive', 'Olive'], ['orange', 'Orange'], ['lemon', 'Lemon'],
    ['mango', 'Mango'], ['avocado', 'Avocado'], ['papaya', 'Papaya'], ['banana', 'Banana'], ['cocoa', 'Cocoa'],
    ['coffee', 'Coffee'], ['walnut', 'Walnut'], ['persimmon', 'Persimmon'], ['jujube', 'Jujube'], ['pawpaw', 'Pawpaw'], ['mangosteen', 'Mangosteen']
  ]],
  ['Soft fruit and vines', [
    ['strawberry', 'Strawberry'], ['raspberry', 'Raspberry'], ['blackcurrant', 'Blackcurrant'], ['gooseberry', 'Gooseberry'], ['blueberry', 'Blueberry'],
    ['grape', 'Grape'], ['kiwi', 'Kiwifruit'], ['passionfruit', 'Passion fruit'], ['blackpepper', 'Black pepper'], ['pineapple', 'Pineapple']
  ]],
  ['Fruiting vegetables', [
    ['tomato', 'Tomato (Staked)'], ['chilli', 'Chilli'], ['bellpepper', 'Bell pepper'], ['aubergine', 'Aubergine'], ['cucumber', 'Cucumber'],
    ['courgette', 'Courgette'], ['pumpkin', 'Pumpkin'], ['watermelon', 'Watermelon'], ['melon', 'Melon'], ['bean', 'Runner Bean'],
    ['pea', 'Pea']
  ]],
  ['Roots, leaves and heads', [
    ['potato', 'Potato'], ['sweetpotato', 'Sweet potato'], ['wateryam', 'Water yam'], ['cassava', 'Cassava'], ['castor', 'Castor oil plant'], ['ginger', 'Ginger'], ['carrot', 'Carrot'], ['beetroot', 'Beetroot'],
    ['sugarbeet', 'Sugar beet'], ['radish', 'Radish'], ['arabidopsis', 'Thale cress'], ['onion', 'Onion'], ['leek', 'Leek'], ['lettuce', 'Lettuce'],
    ['cabbage', 'Cabbage'], ['spinach', 'Spinach'], ['kale', 'Kale'], ['chard', 'Chard'], ['celery', 'Celery'],
    ['rhubarb', 'Rhubarb'], ['cauliflower', 'Cauliflower'], ['broccoli', 'Broccoli'], ['artichoke', 'Artichoke'], ['dandelion', 'Dandelion']
  ]],
  ['Cereals and field crops', [
    ['wheat', 'Wheat'], ['barley', 'Barley'], ['oats', 'Oats'], ['rye', 'Rye'], ['rice', 'Rice'],
    ['maize', 'Maize'], ['sorghum', 'Sorghum'], ['millet', 'Pearl millet'], ['buckwheat', 'Buckwheat'], ['sugarcane', 'Sugarcane'], ['soybean', 'Soybean'],
    ['peanut', 'Peanut'], ['rapeseed', 'Rapeseed'], ['sunflower', 'Sunflower'], ['tea', 'Tea'], ['hops', 'Hops'], ['cotton', 'Cotton'], ['hemp', 'Hemp']
  ]],
  ['Shrubs', [
    ['bush', 'Shrub'], ['rose', 'Dog Rose'], ['hazel', 'Hazel'], ['holly', 'Holly'], ['hibiscus', 'Hibiscus'], ['hedgerow', 'Hawthorn Hedgerow'],
    ['greenalder', 'Green alder'], ['heather', 'Heather'], ['bilberry', 'Bilberry'], ['gorse', 'Gorse'], ['lentisk', 'Lentisk'],
    ['tamarisk', 'Tamarisk'], ['creosote', 'Creosote bush'], ['sagebrush', 'Sagebrush'], ['dwarfbirch', 'Dwarf birch'], ['dwarfwillow', 'Dwarf willow'],
    ['oleander', 'Oleander'], ['lantana', 'Lantana'], ['bougainvillea', 'Bougainvillea'], ['fuchsia', 'Hardy fuchsia'], ['spindle', 'Spindle'], ['mezereon', 'Mezereon'], ['princessflower', 'Princess flower'], ['kingprotea', 'King protea']
  ]],
  ['Palms and succulents', [
    ['palm', 'Palm'], ['datepalm', 'Date palm'], ['doumpalm', 'Doum palm'], ['dragon', 'Dragon Tree'], ['cactus', 'Cactus'],
    ['opuntia', 'Prickly Pear'], ['agave', 'Agave (Mast)'], ['aloe', 'Aloe'], ['echeveria', 'Echeveria'], ['sagopalm', 'Sago palm (cycad)']
  ]],
  ['Grasses, reeds and water plants', [
    ['grass', 'Grass'], ['savannagrass', 'Savanna grass'], ['feathergrass', 'Feather grass'], ['cottongrass', 'Cottongrass'], ['bamboo', 'Bamboo'],
    ['reed', 'Reed'], ['bulrush', 'Bulrush'], ['lotus', 'Lotus'], ['waterlily', 'White water lily'], ['arrowhead', 'Arrowhead'], ['watercrowfoot', 'Water crowfoot'], ['papyrus', 'Papyrus'], ['kelp', 'Bull Kelp']
  ]],
  ['Ferns, climbers and flowers', [
    ['fern', 'Fern'], ['treefern', 'Tree fern'], ['hartstongue', "Hart's-tongue fern"], ['horsetail', 'Field horsetail'], ['clubmoss', "Stag's-horn clubmoss"], ['ivy', 'Ivy (Wall)'], ['liana', 'Liana'], ['monstera', 'Monstera (Moss Pole)'],
    ['orchid', 'Orchid'], ['pitcher', 'Pitcher'], ['tulip', 'Tulip'], ['iris', 'Bearded iris'], ['bluebell', 'Bluebell'], ['spiderwort', 'Spiderwort'], ['birdofparadise', 'Bird of paradise'], ['dahlia', "Dahlia 'Yellow Hammer'"], ['bonsai', 'Bonsai (Trident Maple)'],
    ['orbital', '0g Vine']
  ]],
  ['Herbs and garden flowers', [
    ['lavender', 'Lavender'], ['basil', 'Basil'], ['borage', 'Borage'], ['nettle', 'Stinging nettle'], ['carnation', 'Carnation'],
    ['bellflower', 'Peach-leaved bellflower'], ['buttercup', 'Meadow buttercup'], ['primrose', 'Primrose'], ['africanviolet', 'African violet'], ['acanthus', "Bear's breeches"],
    ['gentian', 'Great yellow gentian'], ['begonia', 'Wax begonia'], ['foxglove', 'Foxglove'], ['mullein', 'Great mullein'], ['cranesbill', "Meadow crane's-bill"],
    ['woodsorrel', 'Wood sorrel'], ['violet', 'Sweet violet'], ['poppy', 'Common poppy'], ['iceplant', 'Ice plant']
  ]]
];
/** Every preset, in the groups' order. */
export const PresetList: PresetEntry[] = PresetGroups.flatMap(([, list]) => list);

let onLiveMaterials: (() => boolean) | null = null;
/**
 * Sets what a surface slider's move calls (Plant.ts's LiveMaterials): the viewer's script gives it,
 * so that the page, rendered when the site is built, reads these tables without the viewer's parts.
 */
export function OnLiveMaterials(fn: () => boolean) { onLiveMaterials = fn; }
/** The surface sliders change only how the plant is drawn: no rebuild */
const liveMaterials = () => (onLiveMaterials ? onLiveMaterials() : false);

/** The value a slider shows: the page's own, or the parameter's. */
export function RangeValue(it: RangeItem, s: ViewerState): number | null {
  return it.get ? it.get() : s[it.k];
}

/** A slider's readout text for a value (its `fmt`). */
export function RangeText(it: RangeItem, v: number | null): string {
  return (it.fmt as (v: number | null) => string)(v);
}

// Lights 0 and 1 (environment.lights) for the Light controls: each member as given, else the
// struct's default (the default list's for light 0), and a Point light's place kept while it
// has none. Lights past the last that is not None are dropped.
type Light = ViewerState['lights'][number];
const lightPlace: [number, number, number][] = [[1, 1, 0], [-1, 1, 0]];
function LightAt(i: 0 | 1): Light {
  return state.lights[i] ?? { kind: 'None' };
}
function LightPlace(i: 0 | 1, axis: 0 | 1 | 2): number {
  return LightAt(i).positionM?.[axis] ?? lightPlace[i][axis];
}
function SetLight(i: 0 | 1, change: Partial<Light>): void {
  const lights = state.lights.slice();
  while (lights.length <= i) lights.push({ kind: 'None' });
  lights[i] = { ...LightAt(i), ...change };
  while (lights.length && (lights[lights.length - 1]?.kind ?? 'None') === 'None') lights.pop();
  state.lights = lights;
}
function SetLightPlace(i: 0 | 1, axis: 0 | 1 | 2, v: number): void {
  const place: [number, number, number] = [LightPlace(i, 0), LightPlace(i, 1), LightPlace(i, 2)];
  place[axis] = v;
  lightPlace[i] = place;
  SetLight(i, { positionM: place });
}
function LightControls(i: 0 | 1): ControlItem[] {
  const on = () => (LightAt(i).kind ?? 'None') !== 'None', point = () => on() && LightAt(i).kind === 'Point' && LightAt(i).path !== 'Sun';
  const distantFixed = () => on() && !point() && (LightAt(i).path ?? 'Fixed') === 'Fixed';
  const place = (axis: 0 | 1 | 2, k: LightKey, lbl: string, min: number) => ({
    type: 'range' as const, k, lbl, min, max: 5, step: 0.05, get: () => LightPlace(i, axis), set: (v: number) => SetLightPlace(i, axis, v), regen: point,
    fmt: (v: number) => v.toFixed(2) + ' m' });
  return [
    { type: 'head', lbl: `Light ${i}`, ...(i === 0 && { note: 'Each light is a parameter (environment.lights): a distant one (the sun) or a point near the plant (a lamp), fixed, on the sun\'s path over the site, or looping through keyframes (set in the Preset box below).' }) },
    { type: 'select', k: `light${i}Kind`, lbl: 'Kind', opts: [['None', 'None'], ['Distant', 'Distant (Parallel Rays)'], ['Point', 'Point (Inverse Square)']],
      get: () => LightAt(i).kind ?? 'None', set: (v) => SetLight(i, { kind: v as Light['kind'] }) },
    { type: 'select', k: `light${i}Path`, lbl: 'Path', opts: [['Fixed', 'Fixed'], ['Sun', 'Sun (Over the Site\'s Days)'], ['Keyframes', 'Keyframes (a Loop)']],
      get: () => LightAt(i).path ?? 'Fixed', set: (v) => SetLight(i, { path: v as Light['path'] }) },
    { type: 'range', k: `light${i}Strength`, lbl: 'Strength (Distant: of Full Sun; Point: at 1 m)', min: 0, max: 20, step: 0.05,
      get: () => LightAt(i).strength ?? 1, set: (v) => SetLight(i, { strength: v }), regen: on, fmt: (v: number) => v.toFixed(2) },
    { type: 'range', k: `light${i}Azimuth`, lbl: 'Azimuth (Distant, Fixed; 0 North +X, 90 East +Z)', min: 0, max: 360, step: 1,
      get: () => LightAt(i).azimuthDeg ?? 45, set: (v) => SetLight(i, { azimuthDeg: v }), regen: distantFixed, fmt: (v: number) => Math.round(v) + '°' },
    { type: 'range', k: `light${i}Elevation`, lbl: 'Elevation (Distant, Fixed)', min: -20, max: 90, step: 1,
      get: () => LightAt(i).elevationDeg ?? 62, set: (v) => SetLight(i, { elevationDeg: v }), regen: distantFixed, fmt: (v: number) => Math.round(v) + '°' },
    place(0, `light${i}X`, 'X (Point, Fixed)', -5),
    place(1, `light${i}Y`, 'Height (Point, Fixed)', -1),
    place(2, `light${i}Z`, 'Z (Point, Fixed)', -5),
  ];
}

/** The drawer's sections. */
export const Sections: Section[] = [
  {
    title: 'Environment', gravButtons: true, items: [
      { type: 'head', lbl: 'Gravity' },
      { type: 'range', k: 'gravity', lbl: 'Gravity (m/s²)', min: 0, max: 15, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'head', lbl: 'Light' },
      { type: 'range', k: 'skyLightFraction', lbl: 'Sky Light Share (vs Sun Only)', min: 0, max: 1, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'latitude', lbl: 'Latitude (Sun Path)', min: -90, max: 90, step: 1, fmt: v => Math.round(v) + '°' },
      ...LightControls(0),
      ...LightControls(1),
      { type: 'head', lbl: 'Wind' },
      { type: 'range', k: 'wind', lbl: 'Wind Strength', min: 0, max: 1, step: 0.02, regen: false, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'windRefSpeed', lbl: 'Wind Speed at Wind 1', min: 1, max: 20, step: 0.5, fmt: v => v.toFixed(1) + ' m/s' },
      { type: 'head', lbl: 'Water' },
      { type: 'range', k: 'waterLevel', lbl: 'Water Surface Y (m)', min: 0, max: 8, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'fluidCurrent', lbl: 'Fluid Current', min: 0, max: 1, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'buoyancy', lbl: 'Aquatic Buoyancy at 1 g', min: -1, max: 1, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'head', lbl: 'Ground & Substrate' },
      { type: 'select', k: 'rootMedium', lbl: 'Root Medium', opts: [['soil', 'Soil'], ['water_culture', 'Water Culture (Hydroponic)'], ['mist', 'Mist (Aeroponic)'], ['none', 'None (Bare-Rooted, Dry)']] },
      { type: 'check', k: 'rootsBelowGround', lbl: 'Roots Below Ground (off: cut at the soil, cheaper)' },
      { type: 'range', k: 'groundSlope', lbl: 'Ground Slope (roots)', min: 0, max: 60, step: 1, fmt: v => Math.round(v) + '°' },
      { type: 'range', k: 'groundAspect', lbl: 'Ground Aspect (downhill)', min: 0, max: 360, step: 1, fmt: v => Math.round(v) + '°' },
      { type: 'head', lbl: 'Growing Medium (drawn, not grown)' },
      { type: 'select', k: 'mediumShape', lbl: 'Medium Surface', opts: [['none', 'None'], ['surface', 'Surface (Disc at the Soil Line)'], ['block', 'Block (Plug, Root Ball, Pot Fill)']] },
      { type: 'select', k: 'mediumSubstrate', lbl: 'Medium Substrate', opts: [['loam', 'Loam'], ['clay', 'Clay'], ['sand', 'Sand'], ['peat', 'Peat Compost'], ['coir', 'Coir'], ['rockwool', 'Stone Wool (Rockwool)'], ['pine_bark', 'Pine Bark'], ['perlite', 'Perlite']] },
      { type: 'range', k: 'mediumRadius', lbl: 'Medium Radius', min: 0.005, max: 40, step: 0.005, fmt: v => v == null ? 'from the roots' : v.toFixed(3) + ' m' },
      { type: 'range', k: 'mediumDepth', lbl: 'Medium Depth (Block)', min: 0.005, max: 10, step: 0.005, fmt: v => v == null ? 'from the roots' : v.toFixed(3) + ' m' },
      { type: 'range', k: 'mediumMoisture', lbl: 'Medium Moisture (0 Dry .. 1 Saturated)', min: 0, max: 1, step: 0.01, fmt: v => v == null ? 'from the site' : v.toFixed(2) },
      { type: 'colors', lbl: 'Medium Albedo (Dry)', k0: 'mediumAlbedo' },
      { type: 'head', lbl: 'Site (not given until moved)' },
      { type: 'range', k: 'warmestMonthC', lbl: 'Warmest Month Mean', min: 0, max: 40, step: 0.5, fmt: v => v == null ? 'not given' : v.toFixed(1) + ' °C' },
      { type: 'range', k: 'coldestMonthC', lbl: 'Coldest Month Mean', min: -50, max: 30, step: 0.5, fmt: v => v == null ? 'not given' : v.toFixed(1) + ' °C' },
      { type: 'range', k: 'soilMoisture', lbl: 'Soil Moisture (0 Dry .. 1 Waterlogged)', min: 0, max: 1, step: 0.01, fmt: v => v == null ? 'not given' : v.toFixed(2) },
      { type: 'range', k: 'soilDepth', lbl: 'Soil Depth', min: 0, max: 3, step: 0.05, fmt: v => v == null ? 'not given' : v.toFixed(2) + ' m' },
      { type: 'range', k: 'soilFertility', lbl: 'Soil Fertility (0 Barren .. 1 Rich)', min: 0, max: 1, step: 0.01, fmt: v => v == null ? 'not given' : v.toFixed(2) },
      { type: 'range', k: 'soilPH', lbl: 'Soil pH', min: 3, max: 9, step: 0.1, fmt: v => v == null ? 'not given' : v.toFixed(1) },
      { type: 'head', lbl: 'Dead and Drying' },
      { type: 'range', k: 'deadYears', lbl: 'Dead For (Years; 0 Alive)', min: 0, max: 100, step: 0.01, fmt: v => v === 0 ? 'alive' : v.toFixed(2) + ' yr' },
      { type: 'range', k: 'dryness', lbl: 'Dryness (0 Fresh .. 1 Air-Dry)', min: 0, max: 1, step: 0.01, fmt: v => v == null ? 'from the time' : v.toFixed(2) },
      { type: 'range', k: 'substrateTilt', lbl: 'Epiphyte Substrate Tilt', min: 0, max: 90, step: 1, fmt: v => Math.round(v) + '°' }
    ]
  },
  {
    title: 'Ontogeny & Phenology', items: [
      { type: 'head', lbl: 'Time & Age' },
      // Time (the page's, not a parameter): years since germination; it sets Age (of
      // the years to maturity) and Season (the time of year), and Play runs it
      { type: 'range', k: 'timeYears', lbl: 'Time (Years: drives Age and Season)', min: 0, max: 2, step: 0.01, playBtn: true,
        get: () => scene.timeYears, set: SetTime, maxFn: () => Math.max(1, state.yearsToMaturity) + 1, fmt: v => v.toFixed(2) + ' y' },
      { type: 'range', k: 'ontogenyAge', lbl: 'Ontogenetic Age', min: 0.08, max: 1, step: 0.01, fmt: v => v.toFixed(2) },
      { type: 'check', k: 'playbackGrowth', lbl: 'Time Plays One Plant Back (off: rebuild at each age)' },
      { type: 'range', k: 'yearsToMaturity', lbl: 'Years To Maturity', min: 1, max: 200, step: 1, fmt: v => v.toFixed(0) + ' yr' },
      { type: 'range', k: 'season', lbl: 'Season (0 Spring .. 1 End of Winter)', min: 0, max: 1, step: 0.01, regen: false, fmt: v => v.toFixed(2) },   // (live: leaves, flowers, fruit)
      { type: 'head', lbl: 'Leaf Phenology' },
      { type: 'range', k: 'foliageSeasons', lbl: 'Leaf Longevity (Years on the Shoot)', min: 0.5, max: 40, step: 0.5, fmt: v => v.toFixed(1) + ' yr' },
      { type: 'range', k: 'twigExtensionYears', lbl: 'Twig Extension (Years Lit Twigs Lengthen)', min: 1, max: 20, step: 1, fmt: v => v.toFixed(0) + ' yr' },
      { type: 'range', k: 'foliageRenewalYears', lbl: 'Foliage Renewal (Years Shoots Stay Leafy Past Leaf Longevity)', min: 0, max: 200, step: 1, fmt: v => v.toFixed(0) + ' yr' },
      { type: 'range', k: 'leafLitterYears', lbl: 'Leaf Litter (Years on the Ground)', min: 0, max: 10, step: 0.5, fmt: v => v.toFixed(1) + ' yr' },
      { type: 'range', k: 'abscission', lbl: 'Deciduousness (Share of Leaves Shed Each Year)', min: 0, max: 1, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'deadLeavesKept', lbl: 'Dead Leaves Kept (Bare Lower Nodes)', min: 0, max: 1, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'leafOutTime', lbl: 'Leaf Flush (Bud Burst, Time of Year)', min: 0, max: 1, step: 0.01, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'leafAutumnTime', lbl: 'Autumn Senescence (Time of Year)', min: 0, max: 1, step: 0.01, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'leafFallTime', lbl: 'Leaf Fall (Abscission, Time of Year)', min: 0, max: 1, step: 0.01, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'shootDieDownTime', lbl: 'Shoots Die Down (Herbaceous; null = Never)', min: 0, max: 1, step: 0.01, regen: true, fmt: v => v == null ? 'never' : v.toFixed(2) },
      { type: 'head', lbl: 'Flowering & Fruiting' },
      // the plant's year (season units; past 1 is next year): flowers and fruit follow
      // the Season slider by these
      { type: 'range', k: 'bloomTime', lbl: 'Anthesis (Full Bloom, Time of Year)', min: 0, max: 1, step: 0.01, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'floweringTime', lbl: 'Flower Lasts (Bud to Wilted, Years)', min: 0.01, max: 0.4, step: 0.005, fmt: v => v.toFixed(3) },
      { type: 'range', k: 'phenologySpread', lbl: 'Flowering Asynchrony (Phenology Spread)', min: 0, max: 0.5, step: 0.01, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'ripeTime', lbl: 'Fruit Ripe (Time of Year; > 1 Next Year)', min: 0, max: 2, step: 0.01, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'fruitFallTime', lbl: 'Fruit Falls (null = a Quarter Year after Ripe)', min: 0, max: 2.5, step: 0.01, fmt: v => v == null ? 'default' : v.toFixed(2) }
    ]
  },
  {
    title: 'Habit & Architecture', items: [
      { type: 'head', lbl: 'Growth Form' },
      { type: 'select', k: 'meristemLayout', lbl: 'Growth Form', opts: [['branching_axes', 'Branching Axes'], ['basal_rosette', 'Basal Rosette'], ['apical_rosette', 'Apical Rosette'], ['caespitose_tussock', 'Caespitose Tussock']] },
      { type: 'range', k: 'orders', lbl: 'Branch Orders', min: 1, max: 8, step: 1, fmt: v => String(Math.round(v)) },
      { type: 'range', k: 'stemCount', lbl: 'Basal Stems', min: 1, max: 60, step: 1, fmt: v => String(Math.round(v)) },
      { type: 'range', k: 'stemRowLength', lbl: 'Stems Planted in a Row (m; 0 = Ring)', min: 0, max: 30, step: 0.1, fmt: v => v.toFixed(1) },
      { type: 'range', k: 'clonalSpread', lbl: 'Clonal Stand Radius', min: 0, max: 15, step: 0.1, fmt: v => v.toFixed(1) + ' m' },
      { type: 'range', k: 'clonalEdgeEmergence', lbl: 'Clonal Edge Emergence', min: 0, max: 0.9, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'basalSpread', lbl: 'Basal Spread', min: 0, max: 78, step: 1, fmt: v => Math.round(v) + '°' },
      { type: 'range', k: 'prostrate', lbl: 'Prostrate (Procumbent) Habit at 1 g', min: 0, max: 1, step: 0.02, fmt: v => v.toFixed(2) },
      { type: 'head', lbl: 'Branching' },
      { type: 'select', k: 'habit', lbl: 'Branching Pattern', opts: [['monopodial', 'Monopodial'], ['sympodial', 'Sympodial'], ['dichotomous', 'Dichotomous']] },
      { type: 'range', k: 'forkCount', lbl: 'Shoots at a Fork (0 auto)', min: 0, max: 3, step: 1, fmt: v => v != null && v > 0 ? String(v) : 'auto' },
      { type: 'check', k: 'forkContinuesAxis', lbl: 'Fork Shoots Continue the Axis' },
      { type: 'range', k: 'apical', lbl: 'Apical Dominance', min: 0, max: 1, step: 0.02, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'acrotony', lbl: 'Basitony ↔ Acrotony (Shrub ↔ Tree)', min: 0, max: 1, step: 0.02, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'lateralLengthTaper', lbl: 'Lateral Length Taper to Tip (in Full at Acrotony 0)', min: 0, max: 1.05, step: 0.01, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'branchComplement', lbl: 'Shoots per Breaking Bud (Complement)', min: 1, max: 9, step: 1, fmt: v => String(Math.round(v)) },
      { type: 'range', k: 'complementSpreadDeg', lbl: 'Complement Spread', min: 0, max: 180, step: 1, fmt: v => Math.round(v) + '°' },
      { type: 'head', lbl: 'Phyllotaxis' },
      { type: 'select', k: 'phyllo', lbl: 'Phyllotaxis', opts: [['spiral', 'Spiral'], ['distichous', 'Distichous (2 ranks)'], ['decussate', 'Decussate (pairs)'], ['whorled', 'Whorled']] },
      { type: 'range', k: 'divAngle', lbl: 'Divergence Angle', min: 30, max: 180, step: 0.5, fmt: v => v.toFixed(1) + '°' },
      { type: 'select', k: 'distichousPlane', lbl: 'Distichous Ranks Plane', opts: [['random', 'Any (Random)'], ['horizontal', 'Horizontal (Flat Sprays)']] },
      { type: 'range', k: 'pairTwist', lbl: 'Pair Twist (Decussate)', min: 0, max: 180, step: 1, fmt: v => Math.round(v) + '°' },
      { type: 'range', k: 'juvenileNodeCount', lbl: 'Juvenile Nodes (Heteroblasty)', min: 0, max: 200, step: 1, fmt: v => String(Math.round(v)) },
      { type: 'select', k: 'juvenilePhyllo', lbl: 'Juvenile Phyllotaxis', opts: [['spiral', 'Spiral'], ['distichous', 'Distichous (2 ranks)'], ['decussate', 'Decussate (pairs)'], ['whorled', 'Whorled']] },
      { type: 'range', k: 'whorlCount', lbl: 'Whorl Count (Whorled)', min: 2, max: 40, step: 1, fmt: v => String(Math.round(v)) },
      { type: 'range', k: 'whorlTwist', lbl: 'Whorl Twist (Whorled; null = Alternating)', min: 0, max: 180, step: 1, fmt: v => v == null ? 'alternating' : Math.round(v) + '°' },
      { type: 'head', lbl: 'Nodes & Internodes' },
      { type: 'range', k: 'internodeLength', lbl: 'Internode Length (0 = auto)', min: 0, max: 0.6, step: 0.005, fmt: v => (v != null && v > 0 ? v.toFixed(3) + ' m' : 'auto') },
      { type: 'range', k: 'minNodesPerAxis', lbl: 'Min Nodes per Axis (auto)', min: 2, max: 12, step: 1, fmt: v => String(Math.round(v)) },
      { type: 'range', k: 'nodeDeflectionDeg', lbl: 'Flexuous Axis (Zig-Zag at Nodes)', min: 0, max: 40, step: 1, fmt: v => Math.round(v) + '°' },
      { type: 'head', lbl: 'Short Shoots (Brachyblasts)' },
      { type: 'range', k: 'shortShootFraction', lbl: 'Short Shoots (Share of Buds)', min: 0, max: 1, step: 0.01, fmt: v => Math.round(v * 100) + '%' },
      { type: 'range', k: 'shortShootLeaves', lbl: 'Leaves per Short Shoot', min: 1, max: 40, step: 1, fmt: v => String(Math.round(v)) },
      { type: 'range', k: 'shortShootLengthFrac', lbl: 'Short Shoot Length (of Leaf)', min: 0.02, max: 1, step: 0.01, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'shortShootAngleDeg', lbl: 'Short Shoot Angle to Axis', min: 10, max: 90, step: 1, fmt: v => Math.round(v) + '°' },
      { type: 'range', k: 'shortShootLeafAngleDeg', lbl: 'Spur Leaf Spread', min: 10, max: 110, step: 1, fmt: v => Math.round(v) + '°' },
      { type: 'head', lbl: 'Canopy Light & Crown Shaping' },
      { type: 'range', k: 'shadeTol', lbl: 'Shade Tolerance', min: 0, max: 1, step: 0.02, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'lightExtinction', lbl: 'Light Extinction by Foliage (k)', min: 0, max: 1.5, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'clumpingIndex', lbl: 'Foliage Clumping Index (shade share)', min: 0.05, max: 1, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'spaceComp', lbl: 'Space Competition', min: 0, max: 1.5, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'windFlagging', lbl: 'Wind Flagging (Krummholz)', min: 0, max: 1, step: 0.02, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'dieback', lbl: 'Crown Dieback', min: 0, max: 1, step: 0.02, fmt: v => v.toFixed(2) },
      { type: 'head', lbl: 'Clonal Growth (Suckers & Stolons)' },
      { type: 'range', k: 'suckerCount', lbl: 'Suckers (Shoots from the Corm)', min: 0, max: 6, step: 1, fmt: v => v.toFixed(0) },
      { type: 'range', k: 'suckerEmergence', lbl: 'First Sucker Emerges (x Time to Maturity)', min: 0, max: 0.92, step: 0.02, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'suckerInterval', lbl: 'Between Suckers (x Time to Maturity)', min: 0, max: 0.5, step: 0.02, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'suckerSpacing', lbl: 'Sucker Spacing (x Stem Radius)', min: 0.5, max: 6, step: 0.1, fmt: v => v.toFixed(1) },
      { type: 'range', k: 'suckerLeanDeg', lbl: 'Sucker Lean (deg)', min: 0, max: 45, step: 1, fmt: v => v.toFixed(0) },
      { type: 'range', k: 'stolonCount', lbl: 'Stolons (Runners)', min: 0, max: 12, step: 1, fmt: v => v.toFixed(0) },
      { type: 'range', k: 'stolonLength', lbl: 'Stolon Length (m)', min: 0.05, max: 2, step: 0.01, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'stolonEmergence', lbl: 'First Stolon Emerges (x Time to Maturity)', min: 0, max: 0.95, step: 0.01, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'stolonInterval', lbl: 'Between Stolons (x Time to Maturity)', min: 0, max: 0.5, step: 0.01, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'stolonRadius', lbl: 'Stolon Radius (m)', min: 0.0005, max: 0.01, step: 0.0005, fmt: v => v.toFixed(4) },
      { type: 'head', lbl: 'Rhizome (Basal Rosette)' },
      { type: 'range', k: 'rhizomeLength', lbl: 'Rhizome Length (m; 0 = None)', min: 0, max: 1, step: 0.005, fmt: v => v > 0 ? v.toFixed(3) + ' m' : 'none' },
      { type: 'range', k: 'rhizomeRadius', lbl: 'Rhizome Radius (m)', min: 0.002, max: 0.2, step: 0.001, fmt: v => (v * 1000).toFixed(0) + ' mm' },
      { type: 'range', k: 'rhizomeLeanDeg', lbl: 'Rhizome Lean (0 Erect .. 90 Creeping)', min: 0, max: 90, step: 1, fmt: v => Math.round(v) + '°' },
      { type: 'range', k: 'rhizomeLeafSpan', lbl: 'Rhizome Leaf Span (of Its Length, from the Tip)', min: 0, max: 1, step: 0.01, fmt: v => v.toFixed(2) }
    ]
  },
  {
    title: 'Tropisms & Biomechanics', items: [
      { type: 'head', lbl: 'Gravity Sensing & Gravimorphism' },
      { type: 'range', k: 'gravSenseHalfG', lbl: 'Gravity Sensing: Half Response At (g; 0 = linear in g)', min: 0, max: 1, step: 0.005, fmt: v => v > 0 ? v.toFixed(3) + ' g' : 'linear' },
      { type: 'range', k: 'gravimorphism', lbl: 'Gravimorphism: Build Adapts to Gravity (1 = as Seedlings in Orbit)', min: 0, max: 4, step: 0.05, fmt: v => v > 0 ? v.toFixed(2) : 'off' },
      { type: 'range', k: 'gravimorphFloorG', lbl: 'Gravimorphism: Built as in 0 g Below', min: 0.01, max: 1, step: 0.01, fmt: v => v.toFixed(2) + ' g' },
      { type: 'head', lbl: 'Tropisms' },
      { type: 'range', k: 'gravTrop', lbl: 'Gravitropism at 1 g (-Up/+Down)', min: -4, max: 10, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'gravTropOnset', lbl: 'Gravitropism Onset (Elbow)', min: 0, max: 2, step: 0.02, fmt: v => v.toFixed(2) + ' m' },
      { type: 'range', k: 'photo', lbl: 'Phototropism', min: -0.5, max: 1.5, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'setOutTowardLight', lbl: 'Setting Out Toward the Light (Below 0.3 g)', min: 0, max: 1, step: 0.02, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'auto', lbl: 'Autotropism', min: 0, max: 1, step: 0.02, fmt: v => v.toFixed(2) },
      { type: 'head', lbl: 'Nutation & Torsion' },
      { type: 'range', k: 'nutationDegPerM', lbl: 'Nutation Imprint (°/m, left = auto)', min: -1, max: 120, step: 1, fmt: v => (v < 0 ? 'auto' : Math.round(v) + '°/m') },
      { type: 'range', k: 'nutationWavelength', lbl: 'Nutation Wavelength', min: 0.1, max: 3, step: 0.05, fmt: v => (v == null ? 'auto' : v.toFixed(2) + ' m') },
      { type: 'range', k: 'torsion', lbl: 'Axis Torsion (Twist, °/m)', min: -40, max: 40, step: 1, fmt: v => Math.round(v) + '°' },
      { type: 'head', lbl: 'Biomechanics' },
      { type: 'range', k: 'sag', lbl: 'Self-Weight Sag at 1 g', min: 0, max: 2, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'stemModulusGPa', lbl: 'Stem Stiffness E (Wind Sway)', min: 0.2, max: 20, step: 0.1, fmt: v => v.toFixed(1) + ' GPa' }
    ]
  },
  {
    title: 'Climbing & Support', items: [
      { type: 'head', lbl: 'Climbing Habit' },
      { type: 'select', k: 'climbingMode', lbl: 'Climbing Mechanism', opts: [['none', 'None'], ['twining', 'Twining'], ['adventitious_cling', 'Root Climber (Adventitious Roots)'], ['tied', 'Tied (trained)'], ['tendril', 'Tendril (held by its tendrils)']] },
      { type: 'range', k: 'circumnutationRadius', lbl: 'Circumnutation Sweep Radius (m, 0 = reach 1.8 m)', min: 0, max: 1, step: 0.01, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'thigmoWeight', lbl: 'Thigmotropism Weight', min: 0, max: 4, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'selfSupportLength', lbl: 'Self-Support Length (m beyond a support, 0 = any)', min: 0, max: 3, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'head', lbl: 'Tendrils' },
      { type: 'range', k: 'tendrilProb', lbl: 'Tendril per Node (Probability)', min: 0, max: 1, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'tendrilLength', lbl: 'Tendril Length (x Leaf Size)', min: 0.1, max: 2, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'tendrilCoils', lbl: 'Tendril Coil Turns', min: 0.5, max: 12, step: 0.5, fmt: v => v.toFixed(1) },
      { type: 'range', k: 'climbAlongWires', lbl: 'Trained Along Wires', min: 0, max: 1, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'head', lbl: 'Support Structure' },
      { type: 'select', k: 'supportMode', lbl: 'Support / Obstacle', opts: [['none', 'None'], ['stake', 'Stake'], ['trellis', 'Wire Trellis'], ['mesh', 'Mesh Fence'], ['pergola', 'Pergola'], ['pillar', 'Pillar'], ['wall', 'Wall'], ['pod', '0g Habitat Pod']] },
      { type: 'range', k: 'supportHeight', lbl: 'Support Height', min: 0.3, max: 5, step: 0.05, fmt: v => v.toFixed(2) + ' m' },
      { type: 'range', k: 'supportOffset', lbl: 'Support Offset', min: 0, max: 1, step: 0.01, fmt: v => v.toFixed(2) + ' m' },
      { type: 'range', k: 'supportSpan', lbl: 'Support Span', min: 0.3, max: 5, step: 0.05, fmt: v => v.toFixed(2) + ' m' },
      { type: 'range', k: 'supportWireSpacing', lbl: 'Wire / Rafter Spacing', min: 0.05, max: 1, step: 0.01, fmt: v => v.toFixed(2) + ' m' },
      { type: 'range', k: 'supportWireStart', lbl: 'Lowest Wire', min: 0, max: 2, step: 0.05, fmt: v => v.toFixed(2) + ' m' },
      { type: 'range', k: 'supportRadius', lbl: 'Post Radius', min: 0.005, max: 0.1, step: 0.001, fmt: v => (v * 100).toFixed(1) + ' cm' },
      { type: 'range', k: 'supportReach', lbl: 'Reach Past a Support (null = No Limit)', min: 0.02, max: 5, step: 0.01, fmt: v => v == null ? 'no limit' : v.toFixed(2) + ' m' },
      { type: 'colors', lbl: 'Support Albedo', k0: 'supportAlbedo' }
    ]
  },
  {
    title: 'Stem', items: [
      { type: 'head', lbl: 'Stem Thickness (Pipe Model)' },
      { type: 'select', k: 'pipeModel', lbl: 'Pipe Model', opts: [['tips', 'From Tip Radii'], ['leaf_area', 'From Leaf Area (Shinozaki)']] },
      { type: 'range', k: 'pipeExp', lbl: 'Pipe Model Exponent', min: 1.8, max: 3.0, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'woodAreaPerLeafArea', lbl: 'Wood Area per Leaf Area', min: 0.00002, max: 0.004, step: 0.00001, fmt: v => v.toFixed(5) },
      { type: 'range', k: 'disusedPipesPerYear', lbl: 'Disused Pipes per Year of Wood Age', min: 0, max: 2, step: 0.01, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'disusedPipesAgeExponent', lbl: 'Stem Form (Disused Pipes Age Exponent)', min: 1, max: 4, step: 0.1, fmt: v => v.toFixed(1) },
      { type: 'head', lbl: 'Cross-Section & Succulent Stems' },
      { type: 'select', k: 'crossSectionMode', lbl: 'Cross-Section', opts: [['circular', 'Circular'], ['ribbed', 'Ribbed / Fluted'], ['cladode_flat', 'Flattened (Cladode / Phylloclade)']] },
      { type: 'range', k: 'ribCount', lbl: 'Rib Count', min: 4, max: 18, step: 1, fmt: v => String(Math.round(v)) },
      { type: 'range', k: 'ribDepth', lbl: 'Rib Depth', min: 0, max: 0.4, step: 0.02, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'cladodeWidth', lbl: 'Cladode Width (x Radius)', min: 0.5, max: 8, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'cladodeThickness', lbl: 'Cladode Thickness (x Radius)', min: 0.1, max: 1.5, step: 0.01, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'cladodeProfile', lbl: 'Cladode Pad Profile (0 = Even, 1 = Oval Pads)', min: 0, max: 1, step: 0.01, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'jointConstriction', lbl: 'Constriction at Articulations (Ribbed / Cladode)', min: 0, max: 0.8, step: 0.01, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'stemChlorophyll', lbl: 'Photosynthetic (Green) Stem', min: 0, max: 1, step: 0.02, fmt: v => v.toFixed(2) },
      { type: 'head', lbl: 'Caudex' },
      { type: 'range', k: 'caudexSwelling', lbl: 'Caudex Swelling (Pachycaul)', min: 0, max: 1.4, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'caudexPeak', lbl: 'Caudex Peak Height', min: 0.15, max: 0.85, step: 0.02, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'minRadiusFraction', lbl: 'Stem Radius Floor (Pachycaul)', min: 0, max: 0.6, step: 0.01, fmt: v => v.toFixed(2) },
      { type: 'head', lbl: 'Nodal Rings & Constrictions (Culm)' },
      { type: 'range', k: 'nodalRingBulge', lbl: 'Nodal Ring Bulge (Culm)', min: 0, max: 0.5, step: 0.02, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'internodeConstriction', lbl: 'Internode Constriction (Waist Between Nodes)', min: 0, max: 0.85, step: 0.02, fmt: v => v.toFixed(2) },
      { type: 'head', lbl: 'Branch Junctions, Knots & Burls' },
      { type: 'range', k: 'branchCollar', lbl: 'Branch Collar Swelling', min: 0, max: 1, step: 0.01, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'junctionBlend', lbl: 'Junction Weld (Shading Blend)', min: 0, max: 3, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'radiusSmoothing', lbl: 'Radius Smoothing at Junctions', min: 0, max: 4, step: 0.1, fmt: v => v.toFixed(1) },
      { type: 'range', k: 'knotSize', lbl: 'Knots (Shed Branches)', min: 0, max: 1.5, step: 0.05, fmt: v => (v > 0 ? v.toFixed(2) : 'none') },
      { type: 'range', k: 'budLength', lbl: 'Winter Buds (Tip Bud Length, mm)', min: 0, max: 0.04, step: 0.0005, fmt: v => (v > 0 ? (v * 1000).toFixed(1) : 'none') },
      { type: 'range', k: 'budWidth', lbl: 'Bud Width (x Length)', min: 0.1, max: 1.2, step: 0.01, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'budAngle', lbl: 'Bud Angle to Stem (deg)', min: 0, max: 80, step: 1, fmt: v => v.toFixed(0) },
      { type: 'colors', lbl: 'Bud Albedo', k0: 'budAlbedo' },
      { type: 'range', k: 'leafScar', lbl: 'Leaf Scars (x Stem Width)', min: 0, max: 1, step: 0.01, fmt: v => (v > 0 ? v.toFixed(2) : 'none') },
      { type: 'colors', lbl: 'Leaf Scar Albedo', k0: 'leafScarAlbedo' },
      { type: 'range', k: 'deadBranchYears', lbl: 'Dead Branches Stand (Years per cm)', min: 0, max: 10, step: 0.1, fmt: v => (v > 0 ? v.toFixed(1) : 'fall at death') },
      { type: 'range', k: 'branchBarkRidge', lbl: 'Branch Bark Ridge (in the Crotch)', min: 0, max: 1, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'collarWrinkles', lbl: 'Collar Wrinkles', min: 0, max: 1, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'burlDensity', lbl: 'Burls (per m of Trunk and Limbs)', min: 0, max: 4, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'burlSize', lbl: 'Burl Size (x Stem Radius)', min: 0.1, max: 1.2, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'branchScarSize', lbl: 'Branch Scars (x Shed Branch Radius)', min: 0, max: 2, step: 0.05, fmt: v => (v > 0 ? v.toFixed(2) : 'none') },
      { type: 'range', k: 'branchScarWidth', lbl: 'Branch Scar Width (x Its Height)', min: 0.5, max: 4, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'branchScarChevron', lbl: 'Branch Scar Chevron Reach (x Scar Half Width)', min: 0, max: 4, step: 0.05, fmt: v => (v > 0 ? v.toFixed(2) : 'none') },
      { type: 'range', k: 'branchScarChevronDroop', lbl: 'Branch Scar Chevron Droop', min: 0, max: 70, step: 1, fmt: v => Math.round(v) + '°' },
      { type: 'colors', lbl: 'Branch Scar Albedo', k0: 'branchScarAlbedo' },
      { type: 'head', lbl: 'Armature (Stipular Spines & Prickles)' },
      { type: 'range', k: 'stipularSpineLength', lbl: 'Stipular Spines (a pair a node; 0 none)', min: 0, max: 0.12, step: 0.002, fmt: v => v > 0 ? (v * 100).toFixed(1) + ' cm' : 'none' },
      { type: 'range', k: 'stipularSpineAngleDeg', lbl: 'Stipular Spine Angle to the Stem', min: 10, max: 90, step: 1, fmt: v => Math.round(v) + '°' },
      { type: 'range', k: 'stipularSpineHookDeg', lbl: 'Stipular Spine Hook (Back to the Base)', min: 0, max: 180, step: 1, fmt: v => Math.round(v) + '°' },
      { type: 'range', k: 'secondSpineLength', lbl: 'Second Spine Length (x First; 0 Single)', min: 0, max: 2, step: 0.05, fmt: v => v > 0 ? v.toFixed(2) : 'single' },
      { type: 'range', k: 'secondSpineHookDeg', lbl: 'Second Spine Hook (null = First\'s)', min: 0, max: 180, step: 1, fmt: v => v == null ? 'as the first' : Math.round(v) + '°' },
      { type: 'range', k: 'prickleDensity', lbl: 'Prickles per Metre of Stem (0 none)', min: 0, max: 200, step: 1, fmt: v => Math.round(v) + ' /m' },
      { type: 'range', k: 'prickleLength', lbl: 'Prickle Length', min: 0.001, max: 0.03, step: 0.0005, fmt: v => (v * 1000).toFixed(1) + ' mm' },
      { type: 'range', k: 'prickleAngleDeg', lbl: 'Prickle Angle to the Stem Tip (over 90° hooked)', min: 30, max: 160, step: 1, fmt: v => Math.round(v) + '°' }
    ]
  },
  {
    title: 'Roots', items: [
      { type: 'head', lbl: 'Taproot & Lateral Roots' },
      { type: 'select', k: 'subterranean', lbl: 'Storage Organ', opts: [['none', 'None'], ['taproot', 'Taproot'], ['stolon_tubers', 'Stolons with Tubers']] },
      { type: 'range', k: 'taprootExposed', lbl: 'Taproot Shoulder above Soil', min: 0, max: 0.8, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'lateralRootCount', lbl: 'Lateral Roots', min: -1, max: 24, step: 1, fmt: v => (v < 0 ? 'Auto' : String(Math.round(v))) },
      { type: 'range', k: 'lateralRootLength', lbl: 'Lateral Root Reach (m)', min: -1, max: 20, step: 0.05, fmt: v => (v < 0 ? 'Auto' : v.toFixed(2)) },
      { type: 'range', k: 'lateralRootDipDeg', lbl: 'Lateral Root Dip (deg)', min: -1, max: 80, step: 1, fmt: v => (v < 0 ? 'Auto' : v.toFixed(0)) },
      { type: 'head', lbl: 'Tolerance of Rooting Media' },
      { type: 'range', k: 'vigorInSoil', lbl: 'Vigor in Soil (0 Dies, 1 Thrives)', min: 0, max: 1, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'vigorInWaterCulture', lbl: 'Vigor in Water Culture', min: 0, max: 1, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'vigorInMist', lbl: 'Vigor in Mist', min: 0, max: 1, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'stemWaterStorage', lbl: 'Stem Water Storage (Succulence)', min: 0, max: 1, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'vigorBareRooted', lbl: 'Vigor Bare-Rooted (No Medium, Dry)', min: 0, max: 1, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'head', lbl: 'Tolerance of the Site' },
      { type: 'range', k: 'warmestMonthMin', lbl: 'Warmest Month: Coolest It Lives In', min: 0, max: 30, step: 0.5, fmt: v => v == null ? 'no limit' : v.toFixed(1) + ' °C' },
      { type: 'range', k: 'warmestMonthMax', lbl: 'Warmest Month: Hottest It Lives In', min: 10, max: 45, step: 0.5, fmt: v => v == null ? 'no limit' : v.toFixed(1) + ' °C' },
      { type: 'range', k: 'coldestMonthMin', lbl: 'Coldest Month: Coldest It Lives In', min: -50, max: 25, step: 0.5, fmt: v => v == null ? 'no limit' : v.toFixed(1) + ' °C' },
      { type: 'range', k: 'coldestMonthMax', lbl: 'Coldest Month: Mildest It Lives In', min: -20, max: 30, step: 0.5, fmt: v => v == null ? 'no limit' : v.toFixed(1) + ' °C' },
      { type: 'range', k: 'soilMoistureMin', lbl: 'Driest Soil It Lives In', min: 0, max: 1, step: 0.01, fmt: v => v == null ? 'no limit' : v.toFixed(2) },
      { type: 'range', k: 'soilMoistureMax', lbl: 'Wettest Soil It Lives In', min: 0, max: 1, step: 0.01, fmt: v => v == null ? 'no limit' : v.toFixed(2) },
      { type: 'range', k: 'soilDepthNeeded', lbl: 'Soil Depth Needed', min: 0, max: 3, step: 0.05, fmt: v => v.toFixed(2) + ' m' },
      { type: 'range', k: 'soilFertilityNeeded', lbl: 'Soil Fertility Needed', min: 0, max: 1, step: 0.01, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'soilPHMin', lbl: 'Most Acid Soil It Lives In (pH)', min: 3, max: 9, step: 0.1, fmt: v => v == null ? 'no limit' : v.toFixed(2) },
      { type: 'range', k: 'soilPHMax', lbl: 'Most Alkaline Soil It Lives In (pH)', min: 3, max: 9, step: 0.1, fmt: v => v == null ? 'no limit' : v.toFixed(2) },
      { type: 'head', lbl: 'Stolons & Tubers' },
      { type: 'range', k: 'tuberCount', lbl: 'Tubers (One per Stolon, Whole Plant)', min: 1, max: 40, step: 1, fmt: v => String(Math.round(v)) },
      { type: 'range', k: 'tuberStolonLength', lbl: 'Stolon Length', min: 0.02, max: 0.6, step: 0.01, fmt: v => (v * 100).toFixed(0) + ' cm' },
      { type: 'range', k: 'tuberDepth', lbl: 'Stolon Depth (at 1 g)', min: 0.02, max: 0.4, step: 0.01, fmt: v => (v * 100).toFixed(0) + ' cm' },
      { type: 'range', k: 'tuberLength', lbl: 'Tuber Length (the Largest, at Maturity)', min: 0.01, max: 0.3, step: 0.005, fmt: v => (v * 100).toFixed(1) + ' cm' },
      { type: 'range', k: 'tuberElongation', lbl: 'Tuber Elongation (Length / Width)', min: 0.6, max: 4, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'tuberInitiation', lbl: 'Tuber Initiation (of Time to Maturity)', min: 0, max: 0.95, step: 0.01, fmt: v => v.toFixed(2) },
      { type: 'head', lbl: 'Buttress Roots' },
      { type: 'range', k: 'buttressCount', lbl: 'Plank Buttress Flanges', min: 0, max: 10, step: 1, fmt: v => String(Math.round(v)) },
      { type: 'range', k: 'buttressReach', lbl: 'Buttress Reach', min: 0, max: 1.4, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'head', lbl: 'Stem Section' },
      { type: 'range', k: 'stemCorners', lbl: 'Stem Corners (Under 3: Round)', min: 0, max: 8, step: 1, fmt: v => String(Math.round(v)) },
      { type: 'range', k: 'stemCornerRounding', lbl: 'Stem Corner Rounding', min: 0, max: 1, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'stemCornerRoundRadius', lbl: 'Stem Corners Round Off at Radius (0 = Never)', min: 0, max: 0.05, step: 0.0005, fmt: v => v > 0 ? (v * 1000).toFixed(1) + ' mm' : 'never' },
      { type: 'range', k: 'orderStemCorners', lbl: "Stem Corners, This Order's (null = Plant's)", min: 0, max: 8, step: 1, fmt: v => v == null ? "plant's" : String(Math.round(v)) },
      { type: 'head', lbl: 'Old Wood (Flutes, Lumps, Limb Lobes)' },
      { type: 'range', k: 'fluteCount', lbl: 'Flutes Round the Stem', min: 0, max: 16, step: 1, fmt: v => String(Math.round(v)) },
      { type: 'range', k: 'fluteDepth', lbl: 'Flute Depth (x Radius)', min: 0, max: 0.35, step: 0.01, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'fluteTwist', lbl: 'Flute Twist (Spiral Grain)', min: -45, max: 45, step: 1, fmt: v => Math.round(v) + '°' },
      { type: 'range', k: 'lumpDepth', lbl: 'Lump Depth (x Radius)', min: 0, max: 0.3, step: 0.01, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'lumpLength', lbl: 'Lump Length (x Trunk Radius)', min: 0.3, max: 10, step: 0.1, fmt: v => v.toFixed(1) },
      { type: 'range', k: 'limbLobe', lbl: 'Lobes Under Limbs (x Limb Radius)', min: 0, max: 1, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'limbLobeLength', lbl: 'Limb Lobe Length (x Stem Diameter)', min: 0.5, max: 10, step: 0.1, fmt: v => v.toFixed(1) },
      { type: 'range', k: 'oldWoodOnsetRadius', lbl: 'Old Wood From Radius', min: 0.002, max: 1, step: 0.002, fmt: v => (v * 100).toFixed(1) + ' cm' },
      { type: 'range', k: 'oldWoodFullRadius', lbl: 'Old Wood Full at Radius', min: 0.005, max: 3, step: 0.005, fmt: v => (v * 100).toFixed(1) + ' cm' },
      { type: 'head', lbl: 'Aerial Roots' },
      { type: 'range', k: 'aerialRootDensity', lbl: 'Aerial Root Density', min: 0, max: 3.5, step: 0.02, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'aerialRootSpread', lbl: 'Aerial Roots Far Out on Limbs (null = First Found)', min: 0, max: 1, step: 0.05, fmt: v => v == null ? 'first found' : v.toFixed(2) }
    ]
  },
  {
    title: 'Leaf', items: [
      { type: 'head', lbl: 'Leaf Type & Display' },
      { type: 'select', k: 'leafComplexity', lbl: 'Leaf Type', opts: [['simple', 'Simple'], ['pinnate', 'Pinnately Compound'], ['palmate', 'Palmate (Lobes / Leaflets)'], ['needle', 'Needles'], ['spine_cluster', 'Areole Spines']] },
      { type: 'range', k: 'leafDensity', lbl: 'Leaf Density', min: 0, max: 8, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'leafSizeApical', lbl: 'Leaf Size at Axis Tip (x Base)', min: 0.1, max: 2, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'juvenileSizeRatio', lbl: 'Juvenile Leaf Size (x Adult)', min: 0.1, max: 3, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'juvenileLaminaAspect', lbl: 'Juvenile Lamina Aspect (null = Adult)', min: 0.01, max: 1.6, step: 0.01, fmt: v => v == null ? 'adult' : v.toFixed(2) },
      { type: 'range', k: 'juvenilePetioleRatio', lbl: 'Juvenile Petiole Ratio (null = Adult)', min: 0, max: 0.8, step: 0.02, fmt: v => v == null ? 'adult' : v.toFixed(2) },
      { type: 'range', k: 'juvenileLaminaBaseShape', lbl: 'Juvenile Lamina Base (null = Adult)', min: 0, max: 1, step: 0.05, fmt: v => v == null ? 'adult' : v.toFixed(2) },
      { type: 'range', k: 'submergedLeafShare01', lbl: 'Submerged Leaves (Heterophylly)', min: 0, max: 1, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'submergedSizeRatio', lbl: 'Submerged Leaf Size (x Aerial)', min: 0.1, max: 4, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'submergedLaminaAspect', lbl: 'Submerged Leaf Width / Length', min: 0.005, max: 1, step: 0.005, fmt: v => v.toFixed(3) },
      { type: 'range', k: 'submergedSegmentPairs', lbl: 'Submerged Segment Pairs (0 = Ribbon)', min: 0, max: 30, step: 1, fmt: v => String(Math.round(v)) },
      { type: 'range', k: 'submergedBuoyancy', lbl: 'Submerged Leaf Buoyancy', min: 0, max: 1, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'submergedForkCount', lbl: 'Submerged Capillary Forks (0 = None)', min: 0, max: 6, step: 1, fmt: v => String(Math.round(v)) },
      { type: 'range', k: 'floatingFormShare01', lbl: 'Floating Leaves (Heterophylly)', min: 0, max: 1, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'floatingFormSizeRatio', lbl: 'Floating Blade Length (x Aerial)', min: 0.05, max: 4, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'floatingFormLaminaAspect', lbl: 'Floating Blade Width / Length (null = Aerial)', min: 0.02, max: 1.5, step: 0.01, fmt: v => v == null ? 'aerial' : v.toFixed(2) },
      { type: 'range', k: 'leafAngleJitterDeg', lbl: 'Leaf Angle Jitter', min: 0, max: 45, step: 1, fmt: v => Math.round(v) + '°' },
      { type: 'head', lbl: 'Petiole & Sheath' },
      { type: 'range', k: 'petioleRatio', lbl: 'Petiole Ratio', min: 0, max: 0.8, step: 0.02, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'petioleThickness', lbl: 'Petiole Thickness', min: 0, max: 0.06, step: 0.002, fmt: v => v.toFixed(3) },
      { type: 'range', k: 'petioleInsertion', lbl: 'Petiole Insertion (Basal ↔ Peltate above 0.32)', min: 0, max: 0.5, step: 0.02, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'laminaBendDeg', lbl: 'Lamina Bend at Petiole', min: 0, max: 120, step: 1, fmt: v => Math.round(v) + '°' },
      { type: 'range', k: 'nodeSheathLength', lbl: 'Leaf Sheath at Nodes (Culm Sheath, x Internode)', min: 0, max: 1.5, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'nodeSheathExtent', lbl: 'Node Sheaths up to (Fraction of Axis)', min: 0, max: 1, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'leafSheathLength', lbl: 'Leaf Sheath (Pseudostem, x Leaf Size)', min: 0, max: 1.5, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'crownLeafStagger', lbl: 'Crown Leaf Stagger (x Leaf Length)', min: 0, max: 0.6, step: 0.02, fmt: v => v.toFixed(2) },
      { type: 'head', lbl: 'Lamina Shape' },
      { type: 'range', k: 'laminaAspect', lbl: 'Lamina Aspect (W/L)', min: 0.01, max: 1.6, step: 0.002, fmt: v => v.toFixed(3) },
      { type: 'range', k: 'laminaPeak', lbl: 'Widest Point along Lamina (Ovate ↔ Obovate)', min: 0.15, max: 0.85, step: 0.02, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'laminaApexShape', lbl: 'Lamina Apex (0 Acute .. 1 Blunt)', min: 0, max: 1, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'laminaBaseShape', lbl: 'Lamina Base (0 Tapered .. 1 Rounded)', min: 0, max: 1, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'laminaFalcate', lbl: 'Falcate (Sickle) Lamina', min: 0, max: 0.4, step: 0.01, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'laminaApexNotch01', lbl: 'Apex Notch (Emarginate, Obcordate)', min: 0, max: 0.4, step: 0.01, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'laminaBaseOblique01', lbl: 'Oblique Base (Lopsided)', min: 0, max: 0.6, step: 0.01, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'laminaKeel01', lbl: 'Lamina Keel (Lens ↔ Three-Angled)', min: 0, max: 1, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'basalLobeLengthRatio', lbl: 'Basal Lobes (Cordate, Sagittate, Hastate)', min: 0, max: 1.2, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'basalLobeAngleDeg', lbl: 'Basal Lobe Angle off Straight Back', min: 0, max: 120, step: 1, fmt: v => Math.round(v) + '°' },
      { type: 'range', k: 'basalLobeWidthRatio', lbl: 'Basal Lobe Width (× Blade)', min: 0.1, max: 2, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'laminaThickness', lbl: 'Lamina Thickness (Succulence)', min: 0, max: 0.08, step: 0.002, fmt: v => v.toFixed(3) },
      { type: 'range', k: 'laminaClosure', lbl: 'Lamina Closure (Flat ↔ Tubular / Ascidiate)', min: 0, max: 1, step: 0.02, fmt: v => v.toFixed(2) },
      { type: 'head', lbl: 'Lamina Curvature & Posture' },
      { type: 'range', k: 'bladeArch', lbl: 'Lamina Arch', min: -2.2, max: 1.8, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'bladeVFold', lbl: 'Lamina Fold (Conduplicate)', min: 0, max: 65, step: 1, fmt: v => Math.round(v) + '°' },
      { type: 'range', k: 'laminaRollDeg', lbl: 'Lamina Roll (90 = Edge-On, Equitant)', min: 0, max: 90, step: 1, fmt: v => Math.round(v) + '°' },
      { type: 'range', k: 'capillaryForks', lbl: 'Capillary Forks (0 = Plain Blade)', min: 0, max: 6, step: 1, fmt: v => String(Math.round(v)) },
      { type: 'range', k: 'capillaryForkAngleDeg', lbl: 'Capillary Fork Angle', min: 5, max: 120, step: 1, fmt: v => Math.round(v) + '°' },
      { type: 'range', k: 'laminaCamber', lbl: 'Lamina Camber (U-Cup)', min: -0.8, max: 1.2, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'laminaSag', lbl: 'Lamina Sag at 1 g (null = Self-Weight Sag)', min: 0, max: 2, step: 0.05, fmt: v => v == null ? 'as the stem' : v.toFixed(2) },
      { type: 'range', k: 'leafDroopDeg', lbl: 'Leaf Droop at 1 g', min: 0, max: 120, step: 1, fmt: v => Math.round(v) + '°' },
      { type: 'head', lbl: 'Margin' },
      { type: 'range', k: 'marginSerration', lbl: 'Serration Depth', min: 0, max: 0.5, step: 0.02, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'marginTeeth', lbl: 'Margin Teeth Count (null = 10)', min: 2, max: 60, step: 1, fmt: v => v == null ? 'default' : String(v) },
      { type: 'range', k: 'marginLobes', lbl: 'Margin Lobes (per Side)', min: 0, max: 12, step: 1, fmt: v => String(v) },
      { type: 'range', k: 'marginLobeDepth', lbl: 'Lobe Sinus Depth (to Midrib)', min: 0, max: 0.95, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'marginLobeSweepDeg', lbl: 'Lobe Sweep (− Runcinate, to Base)', min: -60, max: 60, step: 1, fmt: v => Math.round(v) + '°' },
      { type: 'select', k: 'lobing', lbl: 'Lobing', opts: [['pinnate', 'Pinnate (Along the Midrib: Oak)'], ['palmate', 'Palmate (From the Petiole: Maple)']] },
      { type: 'range', k: 'lobeTaper', lbl: 'Palmate Lobes: Outer Shorter', min: 0, max: 0.9, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'marginRuffle', lbl: 'Margin Undulation', min: 0, max: 1, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'padVeins', lbl: 'Peltate Pad Veins (0 = none)', min: 0, max: 40, step: 1, fmt: v => v.toFixed(0) },
      { type: 'range', k: 'marginRuffleCycles', lbl: 'Undulation Waves Along Lamina (null = Default)', min: 1, max: 40, step: 0.5, fmt: v => v == null ? 'default' : v.toFixed(1) },
      { type: 'range', k: 'bladeBullate', lbl: 'Blistered (Savoyed) Lamina', min: 0, max: 1, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'bullaeAlong', lbl: 'Blisters Along the Blade', min: 2, max: 30, step: 1, fmt: v => v.toFixed(0) },
      { type: 'range', k: 'bullaeAcross', lbl: 'Blisters Across (a Side)', min: 1, max: 5, step: 1, fmt: v => v.toFixed(0) },
      { type: 'head', lbl: 'Midrib, Fenestrations & Tears' },
      { type: 'range', k: 'midribRadius', lbl: 'Midrib Radius (x Leaf Length)', min: 0, max: 0.03, step: 0.001, fmt: v => v.toFixed(3) },
      { type: 'range', k: 'laminaHoles', lbl: 'Fenestrations (per Side)', min: 0, max: 8, step: 1, fmt: v => String(v) },
      { type: 'range', k: 'laminaHolePosition', lbl: 'Fenestration Position (Midrib to Margin)', min: 0.1, max: 0.9, step: 0.01, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'laminaHoleSize', lbl: 'Fenestration Size', min: 0.05, max: 0.95, step: 0.01, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'laminaTears', lbl: 'Tears Along Veins (per Side)', min: 0, max: 16, step: 1, fmt: v => String(v) },
      { type: 'range', k: 'laminaTearDepth', lbl: 'Tear Depth (Fraction to Midrib)', min: 0.05, max: 1, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'laminaTearDroop', lbl: 'Torn Strip Droop', min: 0, max: 1, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'laminaTearGap', lbl: 'Tear Gap', min: 0, max: 0.9, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'head', lbl: 'Compound Leaves' },
      { type: 'range', k: 'compoundOrder', lbl: 'Degree of Division (1 Pinnate, 2 Bipinnate)', min: 1, max: 2, step: 1, fmt: v => String(Math.round(v)) },
      { type: 'range', k: 'pinnaePairs', lbl: 'Pinna Pairs / Lobes (Palmate: at Least 3)', min: 1, max: 60, step: 1, fmt: v => String(Math.round(v)) },
      { type: 'check', k: 'pinnaTerminal', lbl: 'Terminal Leaflet (Imparipinnate)' },
      { type: 'range', k: 'subPinnaePairs', lbl: 'Pinnule Pairs (Bipinnate)', min: 1, max: 12, step: 1, fmt: v => String(Math.round(v)) },
      { type: 'range', k: 'pinnaPeak', lbl: 'Longest Pinnae at (null = Auto)', min: 0.15, max: 0.8, step: 0.01, fmt: v => v == null ? 'auto' : v.toFixed(2) },
      { type: 'range', k: 'pinnaLengthFrac', lbl: 'Pinna Length (of Frond; left = auto)', min: 0, max: 0.5, step: 0.005, fmt: v => (v != null && v > 0 ? v.toFixed(3) : 'auto') },
      { type: 'range', k: 'interjectedLeafletRatio', lbl: 'Interjected Leaflets (of the Pinnae There; 0 none)', min: 0, max: 0.6, step: 0.01, fmt: v => (v > 0 ? v.toFixed(2) : 'none') },
      { type: 'range', k: 'pinnaAngleDeg', lbl: 'Pinna Angle to Rachis', min: 10, max: 90, step: 1, fmt: v => Math.round(v) + '°' },
      { type: 'range', k: 'pinnaApexSweepDeg', lbl: 'Pinna Sweep toward Apex', min: 0, max: 60, step: 1, fmt: v => Math.round(v) + '°' },
      { type: 'range', k: 'pinnaDroopDeg', lbl: 'Pinna Droop below Frond', min: -40, max: 70, step: 1, fmt: v => Math.round(v) + '°' },
      { type: 'range', k: 'rachisRadiusFrac', lbl: 'Rachis / Stipe Radius (of Frond)', min: 0.001, max: 0.02, step: 0.0005, fmt: v => v.toFixed(4) },
      { type: 'range', k: 'rachisTipRatio', lbl: 'Rachis Tip Radius (of Its Radius at the Blade; 0 = a Point)', min: 0, max: 1, step: 0.01, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'rachillaRadiusFrac', lbl: 'Rachilla Radius (Bipinnate, 0 = None)', min: 0, max: 0.01, step: 0.0001, fmt: v => v.toFixed(4) },
      { type: 'range', k: 'palmateSpreadDeg', lbl: 'Palmate Fan Half-Spread', min: 15, max: 175, step: 1, fmt: v => Math.round(v) + '°' },
      { type: 'range', k: 'palmateFusion', lbl: 'Fan Leaf: Segments Joined (Fan Palm)', min: 0, max: 1, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'fanNotch01', lbl: 'Fan Leaf Notch (Two-Lobed: Ginkgo)', min: 0, max: 1, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'plicationDeg', lbl: 'Fan Leaf Pleating', min: 0, max: 60, step: 1, fmt: v => Math.round(v) + '°' },
      { type: 'head', lbl: 'Needles' },
      { type: 'range', k: 'needlesPerM', lbl: 'Needles per Metre of Shoot', min: 50, max: 3000, step: 10, fmt: v => String(Math.round(v)) },
      { type: 'range', k: 'needleAngleDeg', lbl: 'Needle Angle to Shoot', min: 10, max: 90, step: 1, fmt: v => Math.round(v) + '°' },
      { type: 'range', k: 'fascicleSize', lbl: 'Needles per Fascicle', min: 1, max: 5, step: 1, fmt: v => String(Math.round(v)) },
      { type: 'head', lbl: 'Areoles & Spines' },
      { type: 'range', k: 'spineCount', lbl: 'Radial Spines per Areole', min: 1, max: 24, step: 1, fmt: v => String(Math.round(v)) },
      { type: 'range', k: 'spineSpreadDeg', lbl: 'Radial Spine Spread', min: 0, max: 90, step: 1, fmt: v => Math.round(v) + '°' },
      { type: 'range', k: 'centralSpineCount', lbl: 'Central Spines', min: 0, max: 8, step: 1, fmt: v => String(Math.round(v)) },
      { type: 'range', k: 'centralSpineSpreadDeg', lbl: 'Central Spine Spread', min: 0, max: 60, step: 1, fmt: v => Math.round(v) + '°' },
      { type: 'range', k: 'centralSpineLength', lbl: 'Central Spine Length (x Radial)', min: 0.5, max: 4, step: 0.05, fmt: v => v.toFixed(2) + '×' },
      { type: 'range', k: 'spineLengthJitter', lbl: 'Spine Length Variation', min: 0, max: 1, step: 0.01, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'spineWidth', lbl: 'Spine Base Width (of length)', min: 0.01, max: 0.2, step: 0.005, fmt: v => v.toFixed(3) },
      { type: 'range', k: 'areoleSize', lbl: 'Areole Felt Pad (of spine length)', min: 0, max: 0.5, step: 0.01, fmt: v => v.toFixed(2) },
      { type: 'head', lbl: 'Pitcher (Ascidiate) Leaves' },
      { type: 'range', k: 'pitcherHood', lbl: 'Pitcher Hood (x Mouth Width)', min: 0, max: 2, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'pitcherWing', lbl: 'Pitcher Wing (x Tube Radius)', min: 0, max: 2, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'pitcherLip', lbl: 'Pitcher Lip Roll (x Mouth Radius)', min: 0, max: 0.4, step: 0.01, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'pitcherMouthSlope', lbl: 'Pitcher Mouth Slope (x Mouth Width)', min: 0, max: 1.5, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'head', lbl: 'Rosette & Head' },
      { type: 'range', k: 'rosetteHeading', lbl: 'Rosette Heading (Bulb)', min: 0, max: 1, step: 0.02, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'rosetteLightTurn', lbl: 'Rosette Turn To The Light', min: 0, max: 1, step: 0.02, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'rosetteIndividuality', lbl: 'Rosette Individuality (Seed Spread)', min: 0, max: 1, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'rosetteStartDeg', lbl: 'Rosette Start Angle (null = from Seed)', min: 0, max: 360, step: 5, fmt: v => v == null ? 'auto' : Math.round(v) + '°' },
      { type: 'range', k: 'headLeaves', lbl: 'Head Leaves (Fraction Closing into a Head)', min: 0, max: 0.9, step: 0.02, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'headElongation', lbl: 'Head Elongation (Height / Width)', min: 0.5, max: 3, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'headWrapDeg', lbl: 'Head Leaf Wrap', min: 60, max: 176, step: 5, fmt: v => v + '°' },
      { type: 'range', k: 'headPeel', lbl: 'Head Outer Leaves Peel Open', min: 0, max: 1.5, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'headBlanch', lbl: 'Head Blanching (Pale Inner Leaves)', min: 0, max: 1, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'head', lbl: 'Vernation & Marcescence' },
      { type: 'range', k: 'circinateCoil', lbl: 'Circinate Vernation (Crozier Coil, Young Fronds)', min: 0, max: 14, step: 0.1, fmt: v => v.toFixed(1) },
      { type: 'range', k: 'furledLeaves', lbl: 'Furled Leaves (Convolute Vernation)', min: 0, max: 3, step: 1, fmt: v => v.toFixed(0) },
      { type: 'range', k: 'rosetteYoungFraction', lbl: 'Rosette: Emerging Leaves (Inner)', min: 0, max: 0.6, step: 0.01, fmt: v => Math.round(v * 100) + '%' },
      { type: 'range', k: 'rosetteDeadFraction', lbl: 'Rosette: Marcescent (Dead, Retained) Leaves', min: 0, max: 0.6, step: 0.01, fmt: v => Math.round(v * 100) + '%' },
      { type: 'range', k: 'deadLeafCollapse', lbl: 'Marcescent Leaf Collapse', min: 0, max: 1, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'head', lbl: 'Variation' },
      { type: 'range', k: 'leafVariants', lbl: 'Leaf Variants (templates per leaf kind)', min: 1, max: 16, step: 1, fmt: v => String(Math.round(v)) },
      { type: 'range', k: 'leafOutlineJitter', lbl: 'Leaf Outline Jitter (between variants)', min: 0, max: 1, step: 0.05, fmt: v => v.toFixed(2) }
    ]
  },
  {
    title: 'Inflorescence', items: [
      { type: 'head', lbl: 'Type & Position' },
      { type: 'select', k: 'inflorescenceType', lbl: 'Inflorescence Type', opts: [['none', 'None'], ['solitary', 'Solitary'], ['raceme', 'Raceme'], ['tiered_whorl', 'Tiered Whorl (Hands)'], ['panicle', 'Panicle (Cluster)'], ['umbel', 'Umbel'], ['capitulum', 'Capitulum'], ['strobilus', 'Strobilus (Cone)'], ['spike', 'Spike (Ear, Catkin)'], ['cyme', 'Cyme']] },
      { type: 'select', k: 'cymeForm', lbl: 'Cyme Branching', opts: [['dichasial', 'Dichasial (Pairs)'], ['scorpioid', 'Scorpioid (Coiled)']] },
      { type: 'range', k: 'cymeFlowers', lbl: 'Cyme Flowers', min: 1, max: 63, step: 1, fmt: v => String(Math.round(v)) },
      { type: 'select', k: 'inflPos', lbl: 'Inflorescence Position', opts: [['terminal', 'Terminal'], ['axillary', 'Axillary (Forks)'], ['cauliflorous', 'Cauliflorous (Trunk)']] },
      { type: 'range', k: 'cauliflorousMaxOrder', lbl: 'Cauliflorous up to Branch Order (0 = Trunk)', min: 0, max: 8, step: 1, fmt: v => String(Math.round(v)) },
      { type: 'range', k: 'cauliflorousCluster', lbl: 'Cauliflorous Flowers per Place (Fascicle)', min: 1, max: 12, step: 1, fmt: v => String(Math.round(v)) },
      { type: 'range', k: 'cauliflorousNodeShare', lbl: 'Cauliflorous Nodes that Flower (null = every other, half)', min: 0, max: 1, step: 0.05, fmt: v => v == null ? 'auto' : Math.round(v * 100) + '%' },
      { type: 'check', k: 'axillaryLeafNodes', lbl: 'Axillary in every Leaf Axil (not only at Branches)' },
      { type: 'range', k: 'inflHeightBias', lbl: 'Borne Low .. High in Crown (null = First Found)', min: -1, max: 1, step: 0.05, fmt: v => v == null ? 'first found' : v.toFixed(2) },
      { type: 'range', k: 'inflHeightMin', lbl: 'Borne Only Above (Fraction of Crown)', min: 0, max: 0.95, step: 0.05, fmt: v => Math.round(v * 100) + '%' },
      { type: 'head', lbl: 'Peduncle & Scape' },
      { type: 'range', k: 'peduncleGrav', lbl: 'Peduncle Gravitropism at 1 g', min: -1, max: 1, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'peduncleBend', lbl: 'Peduncle Bend (deg, null = none)', min: 0, max: 180, step: 1, fmt: v => v == null ? 'none' : Math.round(v) + '°' },
      { type: 'range', k: 'scapeCount', lbl: 'Scapes (null = Auto)', min: 1, max: 80, step: 1, fmt: v => v == null ? 'auto' : String(Math.round(v)) },
      { type: 'range', k: 'scapeHeightRatio', lbl: 'Scape Height (x Leaf Size; 0 = Floating; null = Auto)', min: 0, max: 5, step: 0.05, fmt: v => v == null ? 'auto' : v.toFixed(2) },
      { type: 'range', k: 'culmLeaves', lbl: 'Culm Leaves', min: 0, max: 6, step: 1, fmt: v => String(Math.round(v)) },
      { type: 'range', k: 'culmLeafLength', lbl: 'Culm Leaf Length (x Leaf Size)', min: 0.05, max: 1.5, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'scapeRadius', lbl: 'Scape Radius (m)', min: 0.0005, max: 0.08, step: 0.0005, fmt: v => v.toFixed(4) },
      { type: 'head', lbl: 'Bracts & Terminal Organ' },
      { type: 'range', k: 'spatheWrap', lbl: 'Spathe Wrap', min: 0, max: 1, step: 0.02, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'spatheCount', lbl: 'Spathes (Bracts round the Stalk)', min: 1, max: 12, step: 1, fmt: v => String(Math.round(v)) },
      { type: 'range', k: 'spatheLength', lbl: 'Spathe Length (m, null = from Petals)', min: 0.005, max: 0.6, step: 0.005, fmt: v => v == null ? 'auto' : v.toFixed(3) },
      { type: 'range', k: 'spatheWidth', lbl: 'Spathe Width (× Length)', min: 0.1, max: 1.5, step: 0.02, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'spatheSpread', lbl: 'Spathe Lean (deg, null = 16)', min: 0, max: 120, step: 1, fmt: v => v == null ? 'auto' : Math.round(v) + '°' },
      { type: 'select', k: 'terminalOrgan', lbl: 'Terminal Organ', opts: [['none', 'None'], ['bract_bud', 'Bract Bud'], ['vegetative_crown', 'Vegetative Crown']] },
      { type: 'head', lbl: 'Tiers & Clusters' },
      { type: 'range', k: 'whorlTiers', lbl: 'Tiers along the Rachis', min: 1, max: 48, step: 1, fmt: v => String(Math.round(v)) },
      { type: 'range', k: 'rachisRadius', lbl: 'Rachis Radius (m, null = from the Layout)', min: 0.0003, max: 0.05, step: 0.0001, fmt: v => v == null ? 'auto' : (v * 1000).toFixed(1) + ' mm' },
      { type: 'range', k: 'acropetalYears', lbl: 'Flowers Opening Base to Tip (Years)', min: 0, max: 0.4, step: 0.005, fmt: v => v.toFixed(3) + ' yr' },
      { type: 'range', k: 'flowersPerWhorl', lbl: 'Raceme Flowers per Whorl (1 = Alternate)', min: 1, max: 24, step: 1, fmt: v => String(Math.round(v)) },
      { type: 'range', k: 'unitsPerTier', lbl: 'Flowers / Branches / Rays per Tier', min: 1, max: 200, step: 1, fmt: v => String(Math.round(v)) },
      { type: 'range', k: 'panicleClusterSize', lbl: 'Flowers per Cluster (Branch or Ray Tip)', min: 1, max: 60, step: 1, fmt: v => String(Math.round(v)) },
      { type: 'range', k: 'umbelRayLength', lbl: 'Umbel Ray Length (m, null = from Peduncle)', min: 0.003, max: 0.5, step: 0.001, fmt: v => v == null ? 'auto' : v.toFixed(3) },
      { type: 'range', k: 'umbelRaySpread', lbl: 'Umbel Ray Spread (deg, null = a Ring)', min: 5, max: 175, step: 1, fmt: v => v == null ? 'ring' : Math.round(v) + '°' },
      { type: 'range', k: 'umbelletRayLength', lbl: 'Umbellet Ray Length (m, null = not drawn)', min: 0.001, max: 0.2, step: 0.001, fmt: v => v == null ? 'none' : v.toFixed(3) },
      { type: 'head', lbl: 'Spike' },
      { type: 'range', k: 'spikeLength', lbl: 'Spike Length (m)', min: 0.005, max: 0.6, step: 0.005, fmt: v => v.toFixed(3) },
      { type: 'range', k: 'spikeRadius', lbl: 'Spike Radius (m)', min: 0.001, max: 0.06, step: 0.0005, fmt: v => v.toFixed(4) },
      { type: 'range', k: 'spikeFloretsPerM', lbl: 'Florets per Metre of Spike', min: 20, max: 3000, step: 10, fmt: v => String(Math.round(v)) },
      { type: 'range', k: 'spikeFlowerCount', lbl: 'Flowers on a Flowering Spike (null = Florets, at most 60)', min: 1, max: 600, step: 1, fmt: v => v == null ? 'auto' : String(Math.round(v)) },
      { type: 'range', k: 'spikeTaper', lbl: 'Spike Taper (0 Cylinder .. 1 Point)', min: 0, max: 1, step: 0.02, fmt: v => v.toFixed(2) },
      { type: 'select', k: 'spikeFloret', lbl: 'Spike Floret', opts: [['scale', 'Scale (Catkin, Cattail)'], ['spikelet', 'Spikelet (Cereal Ear)'], ['flower', 'Flower (Lavender)']] },
      { type: 'range', k: 'spikeRows', lbl: 'Floret Ranks (null = Spiral)', min: 1, max: 12, step: 1, fmt: v => v == null ? 'spiral' : String(Math.round(v)) },
      { type: 'range', k: 'spikeAwnLength', lbl: 'Awn Length (m)', min: 0, max: 0.25, step: 0.005, fmt: v => v.toFixed(3) },
      { type: 'head', lbl: 'Terminal Flowers' },
      { type: 'range', k: 'flowersPerApex', lbl: 'Flowers per Apex (Terminal)', min: 1, max: 24, step: 1, fmt: v => String(Math.round(v)) },
      { type: 'range', k: 'apexFlowerProb', lbl: 'Apex Flowering Chance', min: 0, max: 1, step: 0.01, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'spurFlowerShare', lbl: 'Flowering Spurs (Share)', min: 0, max: 1, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'apexFlowerTiltDeg', lbl: 'Lone Apex Flower Tilt (deg)', min: 0, max: 90, step: 1, fmt: v => Math.round(v) + '°' },
      { type: 'range', k: 'apexFlowerAngleDeg', lbl: 'Apex Flower Ring Angle', min: 0, max: 90, step: 1, fmt: v => Math.round(v) + '°' },
      { type: 'head', lbl: 'Capitulum' },
      { type: 'range', k: 'capitulumRadius', lbl: 'Capitulum Receptacle (Disc) Radius (m, null = from Leaves)', min: 0.005, max: 0.25, step: 0.001, fmt: v => v == null ? 'default' : v.toFixed(3) },
      { type: 'range', k: 'discPitch', lbl: 'Disc Floret Spacing (m, null = a smooth disc)', min: 0.001, max: 0.02, step: 0.0005, fmt: v => v == null ? 'smooth' : v.toFixed(4) },
      { type: 'range', k: 'capitulumFruits', lbl: 'Head Fruit (Achenes)', min: 0, max: 2000, step: 1, fmt: v => v.toFixed(0) },
      { type: 'range', k: 'capitulumFruitSpread', lbl: 'Head Fruit Spread (deg from the Axis)', min: 0, max: 180, step: 1, fmt: v => Math.round(v) + '°' },
      { type: 'range', k: 'capitulumFruitSink', lbl: 'Head Fruit Sunk (Share of Length)', min: 0, max: 1, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'openFloretShare', lbl: 'Open Disc Florets (Share of the Radius, from the Rim)', min: 0, max: 1, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'involucreBracts', lbl: 'Involucral Bracts (Phyllaries)', min: 0, max: 120, step: 1, fmt: v => v.toFixed(0) },
      { type: 'range', k: 'involucreBractLength', lbl: 'Involucral Bract Length (× Disc Radius)', min: 0.05, max: 1.5, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'rayCount', lbl: 'Capitulum Ray Florets', min: 3, max: 60, step: 1, fmt: v => String(Math.round(v)) },
      { type: 'range', k: 'rayWhorls', lbl: 'Ray Floret Series (Double Heads)', min: 1, max: 12, step: 1, fmt: v => String(Math.round(v)) },
      { type: 'range', k: 'rayLengthRatio', lbl: 'Ray Length (x Disc Radius)', min: 0.2, max: 4, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'rayWidthRatio', lbl: 'Ray Floret Width', min: 0.2, max: 3, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'rayInnerCupDeg', lbl: 'Inner Ray Series Cup (deg)', min: 0, max: 170, step: 1, fmt: v => v.toFixed(0) }
    ]
  },
  {
    title: 'Flower', items: [
      { type: 'head', lbl: 'Perianth' },
      { type: 'select', k: 'floralSymmetry', lbl: 'Floral Symmetry', opts: [['actinomorphic', 'Actinomorphic (Radial)'], ['zygomorphic', 'Zygomorphic (Bilateral Lip)']] },
      { type: 'range', k: 'petalCount', lbl: 'Petal / Tepal Count', min: 3, max: 40, step: 1, fmt: v => String(Math.round(v)) },
      { type: 'range', k: 'petalLength', lbl: 'Petal Length (m)', min: 0.003, max: 0.35, step: 0.001, fmt: v => v.toFixed(3) },
      { type: 'range', k: 'corollaWhorls', lbl: 'Corolla Whorls (Double)', min: 1, max: 4, step: 1, fmt: v => String(Math.round(v)) },
      { type: 'range', k: 'outerWhorlAngleDeg', lbl: 'Outer Whorl Angle off Axis (null = Cupping)', min: 0, max: 170, step: 1, fmt: v => v == null ? 'from cupping' : Math.round(v) + '°' },
      { type: 'range', k: 'innerWhorlAngleDeg', lbl: 'Inner Whorl Angle off Axis (null = Cupping)', min: 0, max: 170, step: 1, fmt: v => v == null ? 'from cupping' : Math.round(v) + '°' },
      { type: 'range', k: 'innerWhorlLength', lbl: 'Inner Whorl Length (× Outer)', min: 0.1, max: 2, step: 0.01, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'innerWhorlWidth', lbl: 'Inner Whorl Width (× Outer)', min: 0.2, max: 3, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'innerWhorlApexShape', lbl: 'Inner Whorl Apex (null = Petal Apex)', min: 0, max: 1, step: 0.05, fmt: v => v == null ? 'as the petals' : v.toFixed(2) },
      { type: 'range', k: 'petalApexShape', lbl: 'Petal Apex (Pointed↔Rounded)', min: 0, max: 1, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'petalTeeth', lbl: 'Petal Tip Teeth (2 = Notched)', min: 0, max: 24, step: 1, fmt: v => String(Math.round(v)) },
      { type: 'range', k: 'petalToothDepth', lbl: 'Petal Tooth Depth', min: 0.02, max: 0.6, step: 0.01, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'hoodBractRatio', lbl: 'Hooded Bract over each Flower (Petal Lengths)', min: 0, max: 3, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'petalCurl', lbl: 'Petal Curl (Across)', min: 0, max: 1, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'petalVeins', lbl: 'Petal Veins (Nectar Guides)', min: 0, max: 30, step: 1, fmt: v => v.toFixed(0) },
      { type: 'range', k: 'petalVeinReach', lbl: 'Petal Vein Reach', min: 0.05, max: 1, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'petalEyeReach', lbl: 'Petal Eye (Throat) Reach', min: 0, max: 0.9, step: 0.01, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'petalSpots', lbl: 'Petal Spots', min: 0, max: 80, step: 1, fmt: v => v.toFixed(0) },
      { type: 'range', k: 'petalSpotReach', lbl: 'Petal Spot Reach', min: 0.05, max: 1, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'petalEdgeTranslucency', lbl: 'Petal Edge Translucency', min: 0, max: 1, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'colors', lbl: 'Petal Vein & Eye Albedo', k0: 'petalVeinAlbedo', k1: 'petalEyeAlbedo' },
      { type: 'colors', lbl: 'Petal Spot Albedo', k0: 'petalSpotAlbedo' },
      { type: 'range', k: 'stamenCount', lbl: 'Stamens (0 = a plain centre)', min: 0, max: 400, step: 1, fmt: v => v.toFixed(0) },
      { type: 'range', k: 'stamenLength', lbl: 'Stamen Length (× Petal)', min: 0.05, max: 1.2, step: 0.01, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'corollaCup', lbl: 'Corolla Cupping (Open↔Closed)', min: 0, max: 1.5, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'corollaFusion', lbl: 'Corolla Fusion (Free ↔ Sympetalous)', min: 0, max: 1, step: 0.02, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'corollaTubeWidth', lbl: 'Corolla Tube Width', min: 0.2, max: 2, step: 0.02, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'labellumScale', lbl: 'Labellum (Lip) Size (x Petal)', min: 0.3, max: 2, step: 0.02, fmt: v => v == null ? 'auto' : v.toFixed(2) },
      { type: 'head', lbl: 'Variation' },
      { type: 'range', k: 'flowerVariants', lbl: 'Flower Variants (templates)', min: 1, max: 16, step: 1, fmt: v => String(Math.round(v)) },
      { type: 'range', k: 'petalJitter', lbl: 'Petal Jitter (between variants)', min: 0, max: 1, step: 0.05, fmt: v => v.toFixed(2) }
    ]
  },
  {
    title: 'Fruit', items: [
      { type: 'head', lbl: 'Structure & Fruit Set' },
      { type: 'select', k: 'fruitAggregation', lbl: 'Fruit Structure', opts: [['simple', 'Simple'], ['packed_drupelets', 'Aggregate of Drupelets']] },
      { type: 'range', k: 'subunitCount', lbl: 'Drupelets (Fruitlets)', min: 4, max: 200, step: 1, fmt: v => String(Math.round(v)) },
      { type: 'range', k: 'fruitSet', lbl: 'Fruit Set (share of flowers)', min: 0, max: 1, step: 0.01, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'pedicelAbscission', lbl: 'Pedicel Abscission Zone (Unset Flower Falls Here, of Stalk)', min: 0, max: 1, step: 0.01, fmt: v => v.toFixed(2) },
      { type: 'head', lbl: 'Size & Shape' },
      { type: 'range', k: 'fruitScale', lbl: 'Fruit Radius (m)', min: 0.0003, max: 0.32, step: 0.0001, fmt: v => v.toFixed(4) },
      { type: 'range', k: 'fruitElongation', lbl: 'Fruit Elongation (L/W)', min: 0.45, max: 16, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'fruitPeak', lbl: 'Widest Point (Ovoid ↔ Obovoid)', min: 0.18, max: 0.82, step: 0.02, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'fruitTaper', lbl: 'Fruit Distal Taper', min: 0, max: 0.95, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'fruitBluntness', lbl: 'Fruit End Bluntness', min: 0, max: 1, step: 0.05, fmt: v => v == null ? 'auto' : v.toFixed(2) },
      { type: 'range', k: 'fruitPolarIndent', lbl: 'Polar Cavities (Stalk Cavity & Apical Basin)', min: 0, max: 0.45, step: 0.02, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'fruitFlatness', lbl: 'Fruit Flatness', min: 0, max: 0.8, step: 0.02, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'fruitCurve', lbl: 'Fruit Curvature', min: 0, max: 1, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'fruitWingCount', lbl: 'Wings per Fruit (Samara)', min: 0, max: 5, step: 1, fmt: v => String(v) },
      { type: 'range', k: 'fruitWingLength', lbl: 'Wing Length (Fruit Lengths)', min: 0.3, max: 6, step: 0.1, fmt: v => v.toFixed(1) },
      { type: 'range', k: 'fruitWingWidth', lbl: 'Wing Width (Wing Lengths)', min: 0.05, max: 1.2, step: 0.01, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'fruitWingSpreadDeg', lbl: 'Wing Lean off the Axis', min: 0, max: 90, step: 1, fmt: v => Math.round(v) + '°' },
      { type: 'range', k: 'fruitShortWings', lbl: 'Short Wings', min: 0, max: 4, step: 1, fmt: v => String(Math.round(v)) },
      { type: 'range', k: 'fruitShortWingRatio', lbl: 'Short Wing Length (× Long)', min: 0.05, max: 1, step: 0.01, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'fruitCupuleCover', lbl: 'Cupule: Fruit Covered (Acorn Cup, Husk, Burr)', min: 0, max: 1, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'fruitCupuleSpines', lbl: 'Cupule Spines', min: 0, max: 1, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'check', k: 'fruitCalyxPersists', lbl: 'Calyx Persists under the Fruit' },
      { type: 'range', k: 'fruitCalyxSepals', lbl: 'Calyx Sepals (a star; 0 a lens)', min: 0, max: 12, step: 1, fmt: v => String(Math.round(v)) },
      { type: 'range', k: 'fruitCalyxSepalLength', lbl: 'Calyx Sepal Length (× Fruit Radius)', min: 0.1, max: 0.95, step: 0.01, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'fruitCalyxSepalWidth', lbl: 'Calyx Sepal Width (× its Length)', min: 0.05, max: 1, step: 0.01, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'fruitTruncation', lbl: 'Distal Truncation (a flat face)', min: 0, max: 0.6, step: 0.01, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'fruitRipeNodDeg', lbl: 'Ripe Nod', min: 0, max: 150, step: 1, fmt: v => v.toFixed(0) + '°' },
      { type: 'range', k: 'fruitSizeAtSet', lbl: 'Size at Set (share of full)', min: 0, max: 0.9, step: 0.01, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'fruitGroundYears', lbl: 'Fallen Fruit (Years on the Ground)', min: 0, max: 10, step: 0.05, fmt: v => v.toFixed(2) + ' yr' },
      { type: 'range', k: 'fruitWaterContent', lbl: 'Fruit Water Content (Dries to the Rest)', min: 0, max: 0.98, step: 0.01, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'fruitFaceSeeds', lbl: 'Seeds in the Face', min: 0, max: 60, step: 1, fmt: v => v.toFixed(0) },
      { type: 'range', k: 'fruitFaceSeedRadius', lbl: 'Face Seed Radius (m)', min: 0.001, max: 0.05, step: 0.0005, fmt: v => v.toFixed(4) },
      { type: 'range', k: 'fruitFaceSeedSink', lbl: 'Face Seed Sink (in their pits)', min: 0, max: 1, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'head', lbl: 'Fruit Skin' },
      { type: 'range', k: 'fruitBlush', lbl: 'Blush (Sunny Side, as it Ripens)', min: 0, max: 1, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'fruitBlushStreaks', lbl: 'Blush Streaks', min: 0, max: 1, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'fruitStripeCount', lbl: 'Stripes round the Fruit', min: 0, max: 60, step: 1, fmt: v => v.toFixed(0) },
      { type: 'range', k: 'fruitStripeContrast', lbl: 'Stripe Darkness', min: 0, max: 1, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'fruitLenticelSpacing', lbl: 'Lenticel Spacing (m, 0 = None)', min: 0, max: 0.02, step: 0.0005, fmt: v => v > 0 ? (v * 1000).toFixed(1) + ' mm' : 'none' },
      { type: 'range', k: 'fruitLenticelRadius', lbl: 'Lenticel Size (of Spacing)', min: 0.03, max: 0.45, step: 0.01, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'fruitOilGlandSpacing', lbl: 'Oil Gland Spacing (m, 0 = None)', min: 0, max: 0.005, step: 0.0001, fmt: v => v > 0 ? (v * 1000).toFixed(1) + ' mm' : 'none' },
      { type: 'range', k: 'fruitRusset', lbl: 'Russet', min: 0, max: 1, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'fruitNettingSpacing', lbl: 'Netting Cell Size (m, 0 = None)', min: 0, max: 0.03, step: 0.0005, fmt: v => v > 0 ? (v * 1000).toFixed(1) + ' mm' : 'none' },
      { type: 'colors', lbl: 'Blush & Russet Albedo', k0: 'fruitBlushAlbedo', k1: 'fruitRussetAlbedo' },
      { type: 'colors', lbl: 'Lenticel & Netting Albedo', k0: 'fruitLenticelAlbedo', k1: 'fruitNettingAlbedo' },
      { type: 'range', k: 'fruitBeakLength', lbl: 'Beak Length (m)', min: 0, max: 0.1, step: 0.0005, fmt: v => (v * 1000).toFixed(1) + ' mm' },
      { type: 'range', k: 'fruitPappusLength', lbl: 'Pappus Length (m)', min: 0, max: 0.1, step: 0.0005, fmt: v => (v * 1000).toFixed(1) + ' mm' },
      { type: 'range', k: 'fruitPappusSpreadDeg', lbl: 'Pappus Spread', min: 5, max: 120, step: 1, fmt: v => Math.round(v) + '°' },
      { type: 'range', k: 'fruitValves', lbl: 'Valves (Splits Open when Ripe)', min: 0, max: 6, step: 1, fmt: v => v.toFixed(0) },
      { type: 'range', k: 'fruitValveOpenDeg', lbl: 'Valves Turned Back', min: 5, max: 170, step: 1, fmt: v => Math.round(v) + '°' },
      { type: 'range', k: 'fruitSeedCount', lbl: 'Seeds Bared', min: 0, max: 40, step: 1, fmt: v => v.toFixed(0) },
      { type: 'range', k: 'fruitSeedRadius', lbl: 'Seed Radius (m)', min: 0.0003, max: 0.05, step: 0.0001, fmt: v => (v * 1000).toFixed(1) + ' mm' },
      { type: 'head', lbl: 'Catkins & Pollen Cones' },
      { type: 'select', k: 'staminateLayout', lbl: 'Staminate Structure', opts: [['none', 'None'], ['catkin', 'Catkin / Pollen Cone']] },
      { type: 'select', k: 'staminatePosition', lbl: 'Position on the Shoot', opts: [['terminal', 'Terminal (at the Tip)'], ['axillary', 'Axillary (Last Nodes)']] },
      { type: 'range', k: 'staminateCount', lbl: 'Catkins per Shoot', min: 1, max: 24, step: 1, fmt: v => String(v) },
      { type: 'range', k: 'staminateShootShare', lbl: 'Shoots Bearing Them', min: 0, max: 1, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'staminateLength', lbl: 'Catkin Length', min: 0.004, max: 0.8, step: 0.002, fmt: v => v.toFixed(3) + ' m' },
      { type: 'range', k: 'staminateRadius', lbl: 'Catkin Radius', min: 0.0008, max: 0.2, step: 0.0002, fmt: v => (v * 1000).toFixed(1) + ' mm' },
      { type: 'range', k: 'staminateStalkLength', lbl: 'Catkin / Strobilus Stalk', min: 0, max: 0.3, step: 0.002, fmt: v => v.toFixed(3) + ' m' },
      { type: 'range', k: 'staminatePendulous', lbl: 'Hanging (0 Stiff .. 1 Plumb)', min: 0, max: 1, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'staminateTipLean', lbl: 'Terminal Catkins off the Shoot (°, null = 34)', min: 0, max: 90, step: 1, fmt: v => v == null ? 'auto' : Math.round(v) + '°' },
      { type: 'range', k: 'staminateBloomTime', lbl: 'Catkins Out (Year)', min: 0, max: 1, step: 0.01, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'staminateShedTime', lbl: 'Catkins Shed (Year)', min: 0, max: 1.5, step: 0.01, fmt: v => v.toFixed(2) },
      { type: 'colors', lbl: 'Catkin Albedo', k0: 'staminateAlbedo' },
      { type: 'head', lbl: 'Ribs & Locules' },
      { type: 'range', k: 'fruitRibCount', lbl: 'Fruit Rib Count', min: 0, max: 16, step: 1, fmt: v => String(Math.round(v)) },
      { type: 'range', k: 'fruitRibDepth', lbl: 'Fruit Rib Depth', min: 0, max: 0.45, step: 0.02, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'fruitLoment', lbl: 'Torulose Bulges (Seed Locules, Loment)', min: 0, max: 0.35, step: 0.02, fmt: v => v.toFixed(2) },
      { type: 'head', lbl: 'Weight & Carriage' },
      { type: 'range', k: 'fruitDensity', lbl: 'Fruit Density (kg/m³)', min: 50, max: 1200, step: 10, fmt: v => v.toFixed(0) },
      { type: 'range', k: 'fruitGrav', lbl: 'Fruit Carriage at 1 g (− Erect / + Pendent)', min: -1, max: 1, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'head', lbl: 'Variation' },
      { type: 'range', k: 'fruitVariants', lbl: 'Fruit Variants (templates)', min: 1, max: 16, step: 1, fmt: v => String(Math.round(v)) },
      { type: 'range', k: 'fruitAsymmetry', lbl: 'Fruit Asymmetry (between variants)', min: 0, max: 1, step: 0.05, fmt: v => v.toFixed(2) }
    ]
  },
  {
    title: 'Surfaces: Measured Albedo & Transmittance', items: [
      { type: 'head', lbl: 'Stem & Root', note: 'Every colour here is physical: an albedo, the share of light the surface reflects (measured diffuse reflectance), or a transmittance, the share it lets through; each in linear sRGB [r, g, b], 0..1, as ρ shows under the well. A pick is held to the range measured for that tissue (green leaves at most 0.2, their red and blue a share of the green as chlorophyll leaves it; white petals up to 0.85, …).' },
      { type: 'range', k: 'woodRoughness', lbl: 'Bark Roughness', min: 0, max: 1, step: 0.01, regen: liveMaterials, fmt: v => v.toFixed(2) },
      { type: 'colors', lbl: 'Bark & Dead Wood Albedo', k0: 'barkAlbedo', k1: 'deadBarkAlbedo' },
      { type: 'select', k: 'barkPattern', lbl: 'Bark Pattern', opts: [['smooth', 'Smooth'], ['furrowed', 'Furrowed (Oak, Ash)'], ['plated', 'Plated (Pine)'], ['scaly', 'Scaly (Spruce, Apple)'], ['peeling_papery', 'Peeling, Papery (Birch)'], ['exfoliating_patches', 'Exfoliating Patches (Plane)'], ['fibrous', 'Fibrous (Redwood, Juniper)'], ['lenticellate', 'Lenticellate (Cherry)'], ['ring_scarred', 'Ring-Scarred (Palm, Bamboo)'], ['leaf_bases', 'Leaf Bases (Date Palm, Cycad)']] },
      { type: 'range', k: 'barkPatternScale', lbl: 'Bark Pattern Size (m)', min: 0.002, max: 0.5, step: 0.002, regen: liveMaterials, fmt: v => v.toFixed(3) },
      { type: 'range', k: 'barkRelief', lbl: 'Bark Relief', min: 0, max: 1, step: 0.01, regen: liveMaterials, fmt: v => v.toFixed(2) },
      { type: 'colors', lbl: 'Bark Pattern Second Albedo', k0: 'barkSecondaryAlbedo' },
      { type: 'colors', lbl: 'Bark Pattern Outer Albedo (None = Bark)', k0: 'barkOuterAlbedo' },
      { type: 'range', k: 'barkTwist', lbl: 'Bark Furrow Twist (deg)', min: -45, max: 45, step: 1, regen: liveMaterials, fmt: v => v.toFixed(0) + '°' },
      { type: 'range', k: 'barkInterlace', lbl: 'Bark Ridge Interlace', min: 0, max: 1, step: 0.05, regen: liveMaterials, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'barkRidgeBreak', lbl: 'Bark Ridge Breaks', min: 0, max: 1, step: 0.05, regen: liveMaterials, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'barkCrackSpacing', lbl: 'Bark Crack Spacing (× size, 0 = Own)', min: 0, max: 8, step: 0.05, regen: liveMaterials, fmt: v => v > 0 ? v.toFixed(2) : 'own' },
      { type: 'range', k: 'barkFurrowWidth', lbl: 'Bark Furrow Width (× ridge)', min: 0.05, max: 3, step: 0.05, regen: liveMaterials, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'barkRidgeFlat', lbl: 'Bark Ridge Flatness', min: 0, max: 1, step: 0.05, regen: liveMaterials, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'barkPlateAspect', lbl: 'Bark Plate Aspect (0 = Own)', min: 0, max: 6, step: 0.1, regen: liveMaterials, fmt: v => v > 0 ? v.toFixed(1) : 'own' },
      { type: 'range', k: 'barkCrackDepth', lbl: 'Bark Crack Depth', min: 0, max: 1, step: 0.05, regen: liveMaterials, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'barkLenticelLength', lbl: 'Bark Lenticel Length (× size)', min: 0.1, max: 4, step: 0.05, regen: liveMaterials, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'barkLenticelSpacing', lbl: 'Bark Lenticel Spacing (× size, 0 = Own)', min: 0, max: 4, step: 0.05, regen: liveMaterials, fmt: v => v > 0 ? v.toFixed(2) : 'own' },
      { type: 'range', k: 'barkPeelCurl', lbl: 'Bark Peel Curl', min: 0, max: 1, step: 0.05, regen: liveMaterials, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'barkPeelShare', lbl: 'Bark Peel Share (0 = Own)', min: 0, max: 1, step: 0.05, regen: liveMaterials, fmt: v => v > 0 ? v.toFixed(2) : 'own' },
      { type: 'range', k: 'barkIrregularity', lbl: 'Bark Irregularity', min: 0, max: 1, step: 0.05, regen: liveMaterials, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'barkSeed', lbl: 'Bark Seed (0 = the Pattern\'s Own)', min: 0, max: 4294967295, step: 1, regen: liveMaterials, fmt: v => v > 0 ? String(Math.round(v)) : 'own' },
      { type: 'range', k: 'oldBarkFromRadius', lbl: 'Old Bark From Stem Radius (0 = None)', min: 0, max: 1, step: 0.01, regen: liveMaterials, fmt: v => v > 0 ? v.toFixed(2) + ' m' : 'none' },
      { type: 'select', k: 'oldBarkPattern', lbl: 'Old Bark Pattern', opts: [['smooth', 'Smooth'], ['furrowed', 'Furrowed (Oak, Ash)'], ['plated', 'Plated (Pine)'], ['scaly', 'Scaly (Spruce, Apple)'], ['peeling_papery', 'Peeling, Papery (Birch)'], ['exfoliating_patches', 'Exfoliating Patches (Plane)'], ['fibrous', 'Fibrous (Redwood, Juniper)'], ['lenticellate', 'Lenticellate (Cherry)'], ['ring_scarred', 'Ring-Scarred (Palm, Bamboo)'], ['leaf_bases', 'Leaf Bases (Date Palm, Cycad)']] },
      { type: 'colors', lbl: 'Old Bark Albedo', k0: 'oldBarkAlbedo' },
      { type: 'range', k: 'oldBarkTwist', lbl: 'Old Bark Furrow Twist (deg) (null = Bark\'s)', min: -45, max: 45, step: 1, regen: liveMaterials, fmt: v => v == null ? 'bark\'s' : v.toFixed(0) + '°' },
      { type: 'range', k: 'oldBarkInterlace', lbl: 'Old Bark Ridge Interlace (null = Bark\'s)', min: 0, max: 1, step: 0.05, regen: liveMaterials, fmt: v => v == null ? 'bark\'s' : v.toFixed(2) },
      { type: 'range', k: 'oldBarkRidgeBreak', lbl: 'Old Bark Ridge Breaks (null = Bark\'s)', min: 0, max: 1, step: 0.05, regen: liveMaterials, fmt: v => v == null ? 'bark\'s' : v.toFixed(2) },
      { type: 'range', k: 'oldBarkCrackSpacing', lbl: 'Old Bark Crack Spacing (× size, 0 = Own) (null = Bark\'s)', min: 0, max: 8, step: 0.05, regen: liveMaterials, fmt: v => v == null ? 'bark\'s' : (v > 0 ? v.toFixed(2) : 'own') },
      { type: 'range', k: 'oldBarkFurrowWidth', lbl: 'Old Bark Furrow Width (× ridge) (null = Bark\'s)', min: 0.05, max: 3, step: 0.05, regen: liveMaterials, fmt: v => v == null ? 'bark\'s' : v.toFixed(2) },
      { type: 'range', k: 'oldBarkRidgeFlat', lbl: 'Old Bark Ridge Flatness (null = Bark\'s)', min: 0, max: 1, step: 0.05, regen: liveMaterials, fmt: v => v == null ? 'bark\'s' : v.toFixed(2) },
      { type: 'range', k: 'oldBarkPlateAspect', lbl: 'Old Bark Plate Aspect (0 = Own) (null = Bark\'s)', min: 0, max: 6, step: 0.1, regen: liveMaterials, fmt: v => v == null ? 'bark\'s' : (v > 0 ? v.toFixed(1) : 'own') },
      { type: 'range', k: 'oldBarkCrackDepth', lbl: 'Old Bark Crack Depth (null = Bark\'s)', min: 0, max: 1, step: 0.05, regen: liveMaterials, fmt: v => v == null ? 'bark\'s' : v.toFixed(2) },
      { type: 'range', k: 'oldBarkLenticelLength', lbl: 'Old Bark Lenticel Length (× size) (null = Bark\'s)', min: 0.1, max: 4, step: 0.05, regen: liveMaterials, fmt: v => v == null ? 'bark\'s' : v.toFixed(2) },
      { type: 'range', k: 'oldBarkLenticelSpacing', lbl: 'Old Bark Lenticel Spacing (× size, 0 = Own) (null = Bark\'s)', min: 0, max: 4, step: 0.05, regen: liveMaterials, fmt: v => v == null ? 'bark\'s' : (v > 0 ? v.toFixed(2) : 'own') },
      { type: 'range', k: 'oldBarkPeelCurl', lbl: 'Old Bark Peel Curl (null = Bark\'s)', min: 0, max: 1, step: 0.05, regen: liveMaterials, fmt: v => v == null ? 'bark\'s' : v.toFixed(2) },
      { type: 'range', k: 'oldBarkPeelShare', lbl: 'Old Bark Peel Share (0 = Own) (null = Bark\'s)', min: 0, max: 1, step: 0.05, regen: liveMaterials, fmt: v => v == null ? 'bark\'s' : (v > 0 ? v.toFixed(2) : 'own') },
      { type: 'range', k: 'oldBarkIrregularity', lbl: 'Old Bark Irregularity (null = Bark\'s)', min: 0, max: 1, step: 0.05, regen: liveMaterials, fmt: v => v == null ? 'bark\'s' : v.toFixed(2) },
      { type: 'range', k: 'youngBarkToRadius', lbl: 'Young Bark To Stem Radius (0 = None)', min: 0, max: 0.2, step: 0.001, regen: liveMaterials, fmt: v => v > 0 ? (v * 100).toFixed(1) + ' cm' : 'none' },
      { type: 'colors', lbl: 'Young Bark Albedo', k0: 'youngBarkAlbedo' },
      { type: 'range', k: 'mossCover', lbl: 'Moss on Bark (Cover)', min: 0, max: 1, step: 0.01, regen: liveMaterials, fmt: v => v > 0 ? v.toFixed(2) : 'none' },
      { type: 'colors', lbl: 'Moss Albedo', k0: 'mossAlbedo' },
      { type: 'range', k: 'mossUpward', lbl: 'Moss Keeps Upward', min: 0, max: 1, step: 0.01, regen: liveMaterials, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'mossShade', lbl: 'Moss Keeps to Shade', min: 0, max: 1, step: 0.01, regen: liveMaterials, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'mossFurrowToRidge', lbl: 'Moss in Furrows (x Ridges)', min: 0, max: 6, step: 0.05, regen: liveMaterials, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'mossHalfHeight', lbl: 'Moss Halves Every (m Up)', min: 0, max: 30, step: 0.1, regen: liveMaterials, fmt: v => v > 0 ? v.toFixed(1) : 'none' },
      { type: 'range', k: 'mossPatchiness', lbl: 'Moss Patchiness (0 Film)', min: 0, max: 1, step: 0.01, regen: liveMaterials, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'lichenCover', lbl: 'Lichen on Bark (Cover)', min: 0, max: 1, step: 0.01, regen: liveMaterials, fmt: v => v > 0 ? v.toFixed(2) : 'none' },
      { type: 'colors', lbl: 'Lichen Albedo', k0: 'lichenAlbedo' },
      { type: 'range', k: 'lichenUpward', lbl: 'Lichen Keeps Upward', min: 0, max: 1, step: 0.01, regen: liveMaterials, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'lichenShade', lbl: 'Lichen Keeps to Shade', min: 0, max: 1, step: 0.01, regen: liveMaterials, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'lichenFurrowToRidge', lbl: 'Lichen in Furrows (x Ridges)', min: 0, max: 6, step: 0.05, regen: liveMaterials, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'lichenHalfHeight', lbl: 'Lichen Halves Every (m Up)', min: 0, max: 30, step: 0.1, regen: liveMaterials, fmt: v => v > 0 ? v.toFixed(1) : 'none' },
      { type: 'range', k: 'lichenPatchiness', lbl: 'Lichen Patchiness (0 Crust)', min: 0, max: 1, step: 0.01, regen: liveMaterials, fmt: v => v.toFixed(2) },
      { type: 'colors', lbl: 'Green Stem & Velamen Roots / Tuber Stolons Albedo', k0: 'stemGreenAlbedo', k1: 'velamenAlbedo' },
      { type: 'colors', lbl: 'Armature (Stipular Spines & Prickles) Albedo', k0: 'armatureAlbedo' },
      { type: 'colors', lbl: 'Stolons (Runners) & Tuber Skin Albedo', k0: 'stolonAlbedo', k1: 'tuberAlbedo' },
      { type: 'head', lbl: 'Leaf Surface' },
      { type: 'range', k: 'leafRoughness', lbl: 'Leaf Roughness', min: 0, max: 1, step: 0.01, regen: liveMaterials, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'leafCuticleGloss', lbl: 'Leaf Cuticle Gloss', min: 0, max: 1, step: 0.01, regen: liveMaterials, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'leafGlaucousness', lbl: 'Leaf Glaucousness (Wax Bloom)', min: 0, max: 1, step: 0.01, regen: liveMaterials, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'leafPubescence', lbl: 'Leaf Pubescence (Hairs)', min: 0, max: 1, step: 0.01, regen: liveMaterials, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'leafHairLength', lbl: 'Leaf Hair Length (mm, Close Up)', min: 0, max: 0.006, step: 0.0001, regen: liveMaterials, fmt: v => (v > 0 ? (v * 1000).toFixed(1) : 'sheen only') },
      { type: 'range', k: 'leafPigmentSpread', lbl: 'Leaf Pigment Spread (Leaf To Leaf)', min: 0, max: 1, step: 0.01, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'leafAlbedoSpread', lbl: 'Leaf Brightness Spread', min: 0, max: 0.5, step: 0.01, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'leafShadePigment', lbl: 'Leaf Shade Pigment (By Light)', min: 0, max: 1, step: 0.01, fmt: v => v.toFixed(2) },
      { type: 'select', k: 'leafVenation', lbl: 'Leaf Venation (Texture)', opts: [['none', 'None'], ['pinnate', 'Pinnate (Most Broadleaves)'], ['parallel', 'Parallel (Grasses, Lilies)'], ['dichotomous', 'Dichotomous (Ginkgo)']] },
      { type: 'range', k: 'leafVeinPairs', lbl: 'Leaf Vein Pairs (A Side)', min: 1, max: 100, step: 1, regen: liveMaterials, fmt: v => v.toFixed(0) },
      { type: 'range', k: 'leafVeinAngle', lbl: 'Leaf Vein Angle (From Midrib)', min: 10, max: 89, step: 1, regen: liveMaterials, fmt: v => v.toFixed(0) + '°' },
      { type: 'range', k: 'leafVeinRelief', lbl: 'Leaf Vein Relief (Grooves)', min: 0, max: 1, step: 0.01, regen: liveMaterials, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'leafVeinShade', lbl: 'Leaf Vein Shade (Against The Sun)', min: 0, max: 1, step: 0.01, regen: liveMaterials, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'leafVeinNet', lbl: 'Leaf Vein Net (Between Secondaries)', min: 0, max: 1, step: 0.01, regen: liveMaterials, fmt: v => v.toFixed(2) },
      { type: 'check', k: 'leafCards', lbl: 'Leaf Cards (far leaves as masked quads)' },
      { type: 'select', k: 'leafSori', lbl: 'Leaf Sori (Fern Spore Clusters)', opts: [['none', 'None'], ['dots', 'Dots (Most Ferns)'], ['lines', 'Lines (Asplenium)']] },
      { type: 'range', k: 'leafSoriSize', lbl: 'Sorus Size (x Lamina Length)', min: 0.001, max: 0.1, step: 0.001, fmt: v => v.toFixed(3) },
      { type: 'range', k: 'leafSoriFrom', lbl: 'Sori From (Midrib 0 .. Margin 1)', min: 0, max: 1, step: 0.01, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'leafSoriTo', lbl: 'Sori To (Lines)', min: 0, max: 1, step: 0.01, fmt: v => v.toFixed(2) },
      { type: 'colors', lbl: 'Sori (Underside)', k0: 'leafSoriAlbedo' },
      { type: 'range', k: 'leafTransmittanceRatio', lbl: 'Leaf Transmittance (× Its Albedo)', min: 0, max: 1, step: 0.01, regen: liveMaterials, fmt: v => v.toFixed(2) },
      { type: 'colors', lbl: 'Leaf Transmittance, Given (Grey: × Albedo)', k0: 'leafTransmittance' },
      { type: 'check', k: 'leafTwoSided', lbl: 'Leaves Two-Sided (Sheets)' },
      { type: 'range', k: 'normalBias', lbl: 'Canopy Normal Up-Bias', min: 0, max: 1, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'head', lbl: 'Leaf Albedo' },
      { type: 'colors', lbl: 'Leaf Spring & Summer', k0: 'leafSpringAlbedo', k1: 'leafSummerAlbedo' },
      { type: 'colors', lbl: 'Leaf Autumn & Variegation', k0: 'leafAutumnAlbedo', k1: 'variegationAlbedo' },
      { type: 'range', k: 'variegation', lbl: 'Margin Variegation', min: 0, max: 1, step: 0.02, fmt: v => v.toFixed(2) },
      { type: 'colors', lbl: 'Leaf Underside (Abaxial)', k0: 'abaxialAlbedo' },
      { type: 'colors', lbl: 'Leaf Sheath & Stipe / Rachis', k0: 'sheathAlbedo', k1: 'stipeAlbedo' },
      { type: 'colors', lbl: 'Dead (Marcescent) Leaves', k0: 'senescentAlbedo' },
      { type: 'colors', lbl: 'Radial Spines', k0: 'spineAlbedo' },
      { type: 'colors', lbl: 'Central Spines & Areole Felt', k0: 'centralSpineAlbedo', k1: 'areoleAlbedo' },
      { type: 'head', lbl: 'Flower & Fruit Surface' },
      { type: 'range', k: 'reproRoughness', lbl: 'Flower & Fruit Roughness', min: 0, max: 1, step: 0.01, regen: liveMaterials, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'reproCuticleGloss', lbl: 'Fruit & Petal Cuticle Gloss', min: 0, max: 1, step: 0.01, regen: liveMaterials, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'reproBloom', lbl: 'Fruit Bloom (Wax)', min: 0, max: 1, step: 0.01, regen: liveMaterials, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'reproPubescence', lbl: 'Fruit & Flower Pubescence (Hairs)', min: 0, max: 1, step: 0.01, regen: liveMaterials, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'reproHairLength', lbl: 'Fruit & Flower Hair Length (mm, Close Up)', min: 0, max: 0.006, step: 0.0001, regen: liveMaterials, fmt: v => (v > 0 ? (v * 1000).toFixed(1) : 'sheen only') },
      { type: 'colors', lbl: 'Flower & Fruit Transmittance', k0: 'reproTransmittance' },
      { type: 'head', lbl: 'Inflorescence & Flower Albedo' },
      { type: 'colors', lbl: 'Peduncle & Pedicels', k0: 'stalkAlbedo' },
      { type: 'colors', lbl: 'Bracts & Petals', k0: 'bractAlbedo', k1: 'petalAlbedo' },
      { type: 'colors', lbl: 'Petal Tips & Inner Whorl', k0: 'petalTipAlbedo', k1: 'innerWhorlAlbedo' },
      { type: 'colors', lbl: 'Spathe & Spathe Tip', k0: 'spatheAlbedo', k1: 'spatheTipAlbedo' },
      { type: 'colors', lbl: 'Open Disc Florets', k0: 'openFloretAlbedo' },
      { type: 'colors', lbl: 'Androecium & Gynoecium (Centre) & Calyx', k0: 'floralCenterAlbedo', k1: 'calyxAlbedo' },
      { type: 'colors', lbl: 'Ray Florets & Disc', k0: 'rayAlbedo', k1: 'discAlbedo' },
      { type: 'colors', lbl: 'Spikelets & Ripe Spikelets', k0: 'spikeletAlbedo', k1: 'spikeletRipeAlbedo' },
      { type: 'head', lbl: 'Fruit Albedo' },
      { type: 'colors', lbl: 'Unripe & Ripe Fruit', k0: 'fruitImmatureAlbedo', k1: 'fruitMatureAlbedo' },
      { type: 'colors', lbl: 'Pappus & Bared Seeds', k0: 'fruitPappusAlbedo', k1: 'fruitSeedAlbedo' }
    ]
  },
  {
    title: 'Instancing & Limits (Engine)', items: [
      { type: 'range', k: 'maxBranches', lbl: 'Max Axes (Safety Cap)', min: 20, max: 400000, step: 10, log: true, fmt: v => String(Math.round(v)) },
      { type: 'check', k: 'axesThinnedEvenly', lbl: 'Axes Thinned Evenly at the Cap (off: grown in their parents\' order)' },
      { type: 'range', k: 'clusterSizeRatio', lbl: 'Twig Clusters: Max Size (of the Main Axis; 0 = Off)', min: 0, max: 0.5, step: 0.005, fmt: v => v > 0 ? v.toFixed(3) : 'off' },
      { type: 'range', k: 'clusterTemplates', lbl: 'Twig Clusters: Templates', min: 4, max: 64, step: 1, fmt: v => String(Math.round(v)) },
      { type: 'range', k: 'clusterAgeStep', lbl: 'Twig Clusters: Age Step', min: 0.02, max: 1, step: 0.02, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'needleSegmentLength', lbl: 'Needled Segment (Instance) Length', min: 0.01, max: 0.2, step: 0.005, fmt: v => v.toFixed(3) + ' m' },
      { type: 'range', k: 'scaleShootWidth', lbl: 'Scale Leaves: Shoot Width (0 = Needles)', min: 0, max: 0.02, step: 0.0005, fmt: v => v > 0 ? (v * 1000).toFixed(1) + ' mm' : 'needles' },
      { type: 'range', k: 'sprayFlatness', lbl: 'Scale-Leaf Spray Flatness', min: 0, max: 1, step: 0.05, fmt: v => v.toFixed(2) },
      { type: 'range', k: 'scaleBranchletDensity', lbl: 'Scale-Leaf Branchlets per m', min: 0, max: 600, step: 10, fmt: v => String(Math.round(v)) },
      { type: 'range', k: 'scaleBranchletLength', lbl: 'Scale-Leaf Branchlet Length', min: 0.002, max: 0.08, step: 0.001, fmt: v => (v * 1000).toFixed(0) + ' mm' },
      { type: 'range', k: 'scaleBranchletAngle', lbl: 'Scale-Leaf Branchlet Angle', min: 10, max: 90, step: 1, fmt: v => Math.round(v) + '°' },
      { type: 'check', k: 'needlesOnShortShoots', lbl: 'Needle Tufts on Short Shoots (Larch, Cedar)' }
    ]
  },
  {
    title: 'Per-Order Overrides & Preset JSON', items: [
      { type: 'json', k: 'perOrder', lbl: 'Orders 1, 2, …: [ {order 1}, {order 2}, … ] — each entry sets values for that order and the orders above it, e.g. [{"phyllotaxis": "Distichous", "tropism": {"gravitropism": 0}}]', rows: 6 },
      { type: 'json', k: null, lbl: 'Preset (the parameter structs, values that differ from the defaults): edit and Apply, or paste one', rows: 10 }
    ]
  },
  {
    title: 'Daylight & Camera', items: [
      // (the sun is the plant's light: Light Azimuth and Elevation)
      { type: 'range', k: 'skyTurbidity', lbl: 'Sky Turbidity (2 Very Clear, 3 Clear, 6 Hazy)', min: 2, max: 10, step: 0.1, regen: false,
        get: () => sky.turbidity, set: (v) => { sky.turbidity = v; }, fmt: v => v.toFixed(1) },
      { type: 'range', k: 'exposureCompensation', lbl: 'Exposure Compensation (Metered on the Ground\'s Light; Linear, No Tone Curve)', min: -4, max: 4, step: 0.1, regen: false,
        get: () => sky.compensation, set: (v) => { sky.compensation = v; }, fmt: v => (v > 0 ? '+' : '') + v.toFixed(1) + ' EV' + (sky.light ? ' (EV100 ' + sky.light.ev100.toFixed(1) + ')' : '') },
    ]
  },
  {
    title: 'Engine Inspection & Debug', items: [
      { type: 'select', k: 'debugMode', lbl: 'Shading Mode', regen: false, num: true, opts: [['0', 'Lit Botanical Shading'], ['1', 'World Normals'], ['2', 'Wind Weight Heatmap'], ['3', 'Canopy Light / Voxel AO'], ['4', 'Branch Hierarchy Order']] },
      { type: 'check', k: 'showCollider', lbl: 'Show Collider Proxy' },
      { type: 'check', k: 'showLightDirection', lbl: 'Show Light Direction' }
    ]
  }
];
