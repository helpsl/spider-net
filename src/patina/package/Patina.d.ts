/**
 * Patina in JavaScript: textures baked from a part's geometry, as a
 * WebAssembly module. What a material is made of comes as plain data (the
 * types of stages there are, a material's stages, their graph), for whatever
 * shows or edits one. See Patina's README for the materials and patina.h for
 * the same functions in C.
 *
 *   const patina = await Patina.load(fetch(new URL('./patina.wasm', import.meta.url)));
 *   patina.useWebGL2(new OffscreenCanvas(1, 1).getContext('webgl2'));   // optional: else the processor bakes
 *   const { images, uvs, copiedFrom, indices } = patina.bake(mesh, { material: 'worn_paint', texel: 0.001 });
 *
 * All but load answers at once, and a bake takes a while: best in a worker,
 * which the package has (PatinaClient).
 */

/** A part's triangles, split into its solid's faces. */
export interface Mesh {
  /** x, y, z of each vertex. */
  positions: ArrayLike<number>;
  normals?: ArrayLike<number>;
  /** Distance over the face, in the mesh's units: u, v of each vertex. */
  uvs?: ArrayLike<number>;
  indices: ArrayLike<number>;
  /** Where each face's indices start and how many it has. */
  faces: ArrayLike<number>;
}

/** A material by its name, or itself: what materialStages gives. */
export type MaterialSource = string | Material;

/** A part's look: "material", "texel" (metres), "normals", "height", "detail", and any of the material's parameters. */
export interface SmartBlock {
  material?: MaterialSource;
  texel?: number;
  normals?: boolean;
  /** The heights too (BakedPart.height), if the material sets any. */
  height?: boolean;
  /** The light it lets through too (images.transmission). */
  transmission?: boolean;
  detail?: boolean;
  /** What grows on it (Patina's README, "Growths"), baked in: a sub-flow by name, or with inputs of its own. */
  growths?: (string | GrowthSettings)[];
  /** A growth baked by itself over the rest: its look everywhere, and `images.growth`, when it reaches each texel. */
  growth?: string | GrowthSettings;
  conditions?: Conditions;
  /** What this material and others share: sub-flows and whole materials, types of stages by their names. */
  library?: Library;
  [parameter: string]: unknown;
}

export interface GrowthSettings { growth: string | Definition; /** 0 to 1, before what the conditions make of it. */ amount?: number; [parameter: string]: unknown; }
/** Those that subflows() lists, and places where some differ. */
export interface Conditions { spots?: ({ at: Vector, radius: number } & Record<string, unknown>)[]; [condition: string]: unknown; }
export interface Condition { name: string; description: string; default: number; least: number; most: number; }

/** A sub-flow's input: its default alone, or with what it is and its limits. A string is an expression. */
export type Input = InputValue | { default: InputValue, description?: string, least?: number, most?: number };
export type InputValue = number | number[] | string;
export type Library = Record<string, Definition>;
/** A sub-flow: stages, with what they are given and what they give (Patina's README, "Sub-flows"). Or, with `params`, a whole Material, to go over another. */
export interface Definition {
  name?: string; description?: string; inputs?: Record<string, Input>; outputs?: Record<string, string | number>; stages: Stage[];
  params?: Material['params']; library?: Material['library'];
  [more: string]: unknown;
}
/** One as a type of stage: its properties are its inputs. */
export interface SubflowType extends StageType { outputs: string[]; growth: boolean; builtin: boolean; /** A whole material: `where` says where it goes over what is there. */ material: boolean; definition: Definition; }

/** The materials by kind, and what goes with each. Without the library built in: {}. */
export interface Catalogue {
  groups?: { name: string, materials: string[] }[];
  materials?: Record<string, {
    /** The index of refraction. */
    ior?: number,
    /** How far light spreads inside: metres, for red, green and blue. */
    scatter?: [number, number, number],
    presets: Presets,
  }>;
  /** `sample`: conditions it grows in. */
  growths?: Record<string, { sample: Conditions, presets: Presets }>;
}
export type Presets = Record<string, { description: string, params: Record<string, number | number[]> }>;

export type Vector = readonly [number, number, number];

/** An image for a material that names it in its `images`: RGBA rows top to bottom, colours in sRGB unless it says `linear`. */
export interface InputImage { width: number; height: number; rgba: Uint8Array | Uint8ClampedArray }

export interface BakeOptions {
  /** By name. Those the material doesn't name are passed over; one it does that isn't here is clear. */
  images?: Record<string, InputImage>;
  /** The part's: its pattern is drawn from it (in "posed"). */
  name?: string;
  /**
   * posed: as it is where it is. intrinsic: only what is its own, the same
   * for its every copy. split: that, with its placement as a variant and a mask.
   */
  mode?: 'posed' | 'intrinsic' | 'split';
  /** To metres in the scene: a point is rotation (row-major) * scale * p + translation. */
  pose?: { rotation?: readonly number[], scale?: number, translation?: Vector };
  /** The ways up, toward the rain and toward the sun. */
  weathering?: { up?: Vector, rain?: Vector, sun?: Vector };
  /** Where hands rest (metres, in the scene). */
  contacts?: readonly { centre: Vector, radius: number, strength?: number }[];
}

export interface Image { width: number; height: number; rgba: Uint8Array<ArrayBuffer>; }

/** Metres along the normal, 16 bits each: least + value / 65535 * (most - least). */
export interface HeightImage { width: number; height: number; values: Uint16Array<ArrayBuffer>; least: number; most: number; }

export interface BakedPart {
  images: {
    /** sRGB. */
    albedo: Image;
    /** Roughness in G, metalness in B. */
    pbr: Image;
    /** Tangent space: x along u, y along v. */
    normal?: Image;
    /** The material's "debug" values. */
    masks: Image;
    variantAlbedo?: Image;
    variantPbr?: Image;
    variantNormal?: Image;
    placementMask?: Image;
    /** The material's clear film, if it has one: R how much, G its thickness, from filmLook's least to its most. */
    film?: Image;
    variantFilm?: Image;
    /** With "transmission": how much of the light behind it goes straight on (R), and how much goes on scattered (G). */
    transmission?: Image;
    variantTransmission?: Image;
    /** With "growth": R when it arrives, G how thick it gets, of the thickest. */
    growth?: Image;
  };
  /** With "height": what the normals come from; the variant's in the same range. */
  height?: HeightImage;
  variantHeight?: HeightImage;
  /** In the atlas, 0 to 1: of the mesh's vertices, then of the copies the layout added. */
  uvs: Float32Array<ArrayBuffer>;
  /** The vertex that each added one copies. */
  copiedFrom: Uint32Array<ArrayBuffer>;
  indices: Uint32Array<ArrayBuffer>;
  mmPerTexel: number;
  /** Whether WebGL2 baked it (else the processor). */
  webgl2: boolean;
  /** Baked by the processor though there is a WebGL2 context: why ("" else). */
  fallbackReason: string;
}

/** One stage of a material: its type, its name and its properties (StageType says which). */
export interface Stage { type: string; name?: string; description?: string; [property: string]: unknown; }

export interface Material {
  name?: string;
  description?: string;
  params?: Record<string, number | number[]>;
  stages: Stage[];
  /** Sub-flows of its own, by name: used as stages are, before the built-in ones. */
  library?: Library;
  /** What it is in, for what grows on it. */
  conditions?: Conditions;
  /** Up to three values, shown in the masks image. */
  debug?: string[];
  /** Images that its expressions read, by name: image(name, x, y, width) and imageCover(...). */
  images?: Record<string, { description?: string, /** Numbers, not colours. */ linear?: boolean, repeats?: boolean }>;
  samples?: number;
  [more: string]: unknown;
}

export interface StageProperty {
  name: string;
  /**
   * expression: a number or a formula. channel: an expression, or
   * { to, mask }. expressions: three. value: the name of a value stage.
   * direction: one of `choices` or [x, y, z]. range: [least, most].
   */
  kind: 'number' | 'integer' | 'toggle' | 'expression' | 'expressions' | 'channel' | 'value' | 'direction' | 'choice' | 'range';
  description: string;
  needed: boolean;
  default?: unknown;
  least?: number;
  most?: number;
  choices?: string[];
}
export interface StageType { type: string; makes: 'map' | 'value' | 'layer'; description: string; properties: StageProperty[]; }

export interface StageGraph {
  nodes: {
    id: string;
    /** Its place in the material's stages; -1 for "surface" (the maps measured on the solid) and "material" (the end). */
    stage: number;
    type: string;
    description: string;
    settings: Record<string, unknown>;
    outputs: string[];
    /** The parameters it reads. */
    params: string[];
  }[];
  /** What reads what: `input` is the property that does ("density", "albedo.mask"), or "below". */
  edges: { from: string, output: string, to: string, input: string }[];
}

export type ModuleSource = BufferSource | Response | WebAssembly.Module;

export declare class Patina {
  static load(source: ModuleSource | Promise<ModuleSource>, options?: {
    /** Where the module's messages go (default: console.warn). */
    log?: (line: string) => void,
    /** Its environment: { PATINA_STAGE_TIMES: '1' } logs how long each stage took. */
    env?: Record<string, string>,
  }): Promise<Patina>;
  /** The built-in materials' names. */
  builtins(): string[];
  stageTypes(): StageType[];
  catalogue(): Catalogue;
  /** The sub-flows a material can use as stages (the built-in ones, this material's own, and a smart block's library's), and what growths go by. */
  subflows(material?: Material | SmartBlock): { conditions: Condition[], subflows: SubflowType[] };
  /** The film's index of refraction, and its thickness (nm) where images.film's G is 0 and where it is 1; null: it has none. */
  filmLook(smart: SmartBlock): { index: number, least: number, most: number } | null;
  /**
   * What draws a growth baked by itself: with t its image's R and a the amount
   * (0 to 1, any time), it covers smoothstep(t, t + soft, a). null: no "growth".
   */
  growthLook(smart: SmartBlock): { amount: number, soft: number, thickest: number } | null;
  /** A material as its stages; throws an Error that says what is wrong with it, and in which. */
  materialStages(material: MaterialSource | SmartBlock): Material;
  materialGraph(material: MaterialSource | SmartBlock): StageGraph;
  /**
   * Bakes in this context from now on (null: on the processor). It should be
   * Patina's own: its state isn't put back. Throws if it won't do.
   */
  useWebGL2(gl: WebGL2RenderingContext | null): void;
  bake(mesh: Mesh, smart: SmartBlock, options?: BakeOptions): BakedPart;
  /**
   * The material as a texture that repeats: a square `metres` along a side (1 unless given), pixels x pixels (1024), facing
   * an axis of the part: x (u along z, v along y), y (u along x, v along z; unless given) or z (u along x, v along y). With
   * `up`, a direction in the part's frame, dust and moss settle on what faces it. Throws
   * for a material with something that can't repeat, as rings round an axis.
   */
  bakeRepeating(smart: SmartBlock, options?: { metres?: number, pixels?: number, facing?: 'x' | 'y' | 'z', up?: Vector, images?: Record<string, InputImage> }): Pick<BakedPart, 'images' | 'height' | 'mmPerTexel' | 'webgl2' | 'fallbackReason'>;
}

/** Patina's functions as a worker answers them: later, with what they return or throw. */
export type WorkerCalls = {
  [Name in Exclude<keyof Patina, 'useWebGL2'>]: (...args: Parameters<Patina[Name]>) => Promise<ReturnType<Patina[Name]>>;
};

/**
 * The package's module worker, called from the page. It has a WebGL2 context of its own, and makes one call at a time,
 * in order. What a bake is given is copied to it, and what it makes is handed over.
 *
 *   const patina = new PatinaClient(new Worker(new URL('@helpsl/patina/worker', import.meta.url), { type: 'module' }));
 *   const { images } = await patina.bake(mesh, { material: 'worn_paint', texel: 0.001 });
 *
 * It loads patina.wasm from beside itself, or from the URL in its ?wasm= query.
 */
export interface PatinaClient extends WorkerCalls {}
export declare class PatinaClient {
  constructor(worker: Worker);
  /** Once the module has loaded: whether it bakes in WebGL2, and why not. Rejected if it did not load. */
  readonly ready: Promise<{ used: boolean, reason: string }>;
  /** Drops a call (the promise that it gave) not begun yet, which is then rejected with a CancelledError. One begun is finished: to abandon it, terminate. */
  cancel(call: Promise<unknown>): void;
  /** Stops the worker. The calls not answered are rejected with a CancelledError. */
  terminate(): void;
}
export declare class CancelledError extends Error {}
