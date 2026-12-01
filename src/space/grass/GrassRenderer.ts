import { vec3, type ReadonlyVec3 } from "gl-matrix";
import type GraphicsDevice from "../../core/GraphicsDevice";
import { UniformRing } from "../../core/GraphicsDevice";
import UniformStruct from "../../core/UniformStruct";
import GrassCards from "./GrassCards";
import type DayNight from "../DayNight";
import { Centre, HeightAboveGround, Position, Radius } from "../Planet";
import { FindVisibleSectors, SectorOffsets, Sectors } from "./Sectors";
import { SeaLevel, TerrainHeight } from "../TerrainNoise";
import { LogDepthWGSL, SceneLayout, SceneWGSL, type SceneBinding } from "../Scene";
import { FloatsPerInstance, FloatsPerVertex, TussockInstanceLayout, TussockVertexLayout, type GrassTussock, type TussockMesh } from "./GrassTypes";
import type { MeshStream } from "../../verdant/api/verdant";
import Verdant, { WithSettings } from "../../verdant/VerdantGenerator";
import { ColourAt, GrowSeason, MeanColours } from "../../verdant/Season";

/**
 * Grass on the planet's grassy ground: tussocks grown by Verdant's
 * generator (in its worker: VerdantGenerator), drawn instanced round the
 * player (the ship, or the walker) in three tiers out to 120 m: close,
 * detailed tussocks; then sparser, bigger, simpler ones, twice; then the
 * terrain's own grass (TerrainRenderer's grass detail, matched to the 3D field).
 *
 * - Only what's on screen is drawn: each tier keeps its tussocks in 16
 *   wedges round the player, and draws the runs of wedges in view (as
 *   ranges of its instance buffers). Within each wedge they're nearest
 *   first, and the grass is drawn before the terrain, so the depth test
 *   discards hidden pixels before they're shaded.
 *
 * - Tussocks sit on a fixed grid on the terrain's chart (see
 *   TerrainRenderer), jittered per cell, so they stay put as the camera
 *   moves. Each cell's ground height and whether it's grass (the terrain's
 *   own colour rules: above the beach, below the forest, not steep) is
 *   worked out once on the CPU, a few hundred cells a frame as they come
 *   into range.
 * - Tiers hand over gradually: across a wide band at each tier's edge its
 *   tussocks leave one by one, each at its own random distance (shrinking
 *   into the ground over a metre or so), while the next tier's arrive the
 *   same way, so the density stays even and there's no line where one
 *   ends; the last tier thins out over tens of metres into the terrain's
 *   own grass (matched to the 3D field: see TerrainRenderer's grass detail).
 * - Wind sways them as in Verdant (its per-vertex sway, flutter and phase);
 *   the ship's downdraft flattens them when it flies low.
 * - Nothing is drawn, or worked out, with the player (ship or walker) more than MaxHeight
 *   above the ground.
 */

interface Tier {
  /** Grid spacing on the chart, metres. */
  spacing: number;
  /** Drawn out to this distance from the player; tussocks leave one by one over the last `outerBand` metres. */
  outer: number;
  outerBand: number;
  /** ...and from this distance, arriving one by one over the first `innerBand` metres (the previous tier's outer band). */
  inner: number;
  innerBand: number;
  /** New cells this tier may work out per frame (each needs three terrain heights: a few microseconds each). */
  budget: number;
  /** Tussock scale range. */
  scale: [number, number];
  /** Verdant settings for this tier's variants (see GrassVariant). */
  density: number;
  lod: number;
  aspect: number;
  arch: number;
}

// Round the player (the ship, which the chase camera looks at, or the
// walker): close, detailed meadow tussocks, handing over across their outer
// band to cards (GrassCards: pictures of clumps of these same tussocks)
// out to a couple of hundred metres. (More tiers of 3D tussocks work too,
// each's inner band the previous one's outer band; the cards replaced them.)
const Tiers: Tier[] = [
  { spacing: 0.9, inner: 0, innerBand: 0, outer: 12, outerBand: 4, budget: 60, scale: [1.6, 2.4], density: 0.5, lod: 2, aspect: 0.035, arch: 0.45 },
];
/** Blade length, metres: meadow grass, so it reads from the chase camera. */
const BladeLength = 0.55;
/** Each tussock shrinks into the ground over this many metres, at its own place in its tier's band. */
const FadeWidth = 1.5;
const VariantsPerTier = 4;
/** No grass is drawn (or worked out) with the player higher than this above the ground: it would all be past the last tier. */
const MaxHeight = GrassCards.Reach;

/** The tussocks' own uniforms (the rest are the scene's). */
const Grass = new UniformStruct(`struct Grass {
  aroundFromCamera: vec3f,   // the player (ship or on foot): the grass is round them
  downdraft: f32,            // the ship's downdraft flattens the grass while it flies (0 or 1)...
  shipFromCamera: vec3f,     // ... below the player's ship
  time: f32,
  seasonTint: vec3f,         // the grass's colour now over its colour as grown (GrassRenderer.SeasonTint)
  wind: f32,
  moonDirection: vec3f,      // the moon's light's direction (DayNight.LightDirection)
  fade: vec4f,               // this tier's inner distance and band, outer distance and band
}`);

const shader = `
${SceneWGSL}
${Grass.WGSL}
@group(1) @binding(0) var<uniform> grass: Grass;
${LogDepthWGSL}

struct In {
  @location(0) position: vec3f,
  @location(1) normal: vec3f,
  @location(2) color: vec3f,
  @location(3) wind: vec3f,          // sway, flutter, phase
  @location(4) ao: f32,
  @location(5) offset: vec3f,        // instance: from the anchor's surface point
  @location(6) up: vec3f,
  @location(7) yawScaleTint: vec3f,
  @location(8) slope: vec3f,         // the ground's rise per metre, along the ground (a vector across up)
};

struct Out {
  @builtin(position) position: vec4f,
  @location(0) normal: vec3f,
  @location(1) color: vec3f,
  @location(2) ao: f32,
  @location(3) fromCamera: vec3f,
  @location(4) height: f32,   // up the blade: 0 at the root, 1 at a tall blade's tip
  @location(5) hue: f32,      // this tussock's own: greener (0) to yellower (1)
};

@vertex fn vs(in: In) -> Out {
  let up = in.up;
  let yaw = in.yawScaleTint.x;
  var scale = in.yawScaleTint.y;
  let base = scene.anchorFromCamera + in.offset;

  // Shrink into the ground near the tier's edges, so tussocks never pop.
  let distance = length(base - grass.aroundFromCamera);
  // Leaving (and arriving) one by one, each at its own place in the band:
  // a number from the tussock's yaw, so the next tier's arrive where this
  // one's leave.
  let order = fract(yaw * 0.1591549 * 13.0);
  let leaves = grass.fade.z - grass.fade.w * order;
  var fade = smoothstep(leaves, leaves - ${FadeWidth.toFixed(1)}, distance);
  if (grass.fade.x > 0.0) {
    let arrives = grass.fade.x + grass.fade.y * order;
    fade *= smoothstep(arrives, arrives + ${FadeWidth.toFixed(1)}, distance);
  }
  scale *= fade;

  // The tussock's frame: up, and the chart's X turned by its yaw about up.
  let chartX = scene.chart[0];
  let x0 = normalize(chartX - up * dot(chartX, up));
  let z0 = cross(x0, up);
  let tx = x0 * cos(yaw) + z0 * sin(yaw);
  let tz = cross(tx, up);

  // Verdant's wind: sway rises from the root, with each blade's phase.
  var p = in.position;
  let sway = in.wind.x * grass.wind;
  let flutter = in.wind.y * grass.wind;
  p.x += sin(grass.time * 1.7 + in.wind.z + p.y * 0.08) * sway * 0.22 + sin(grass.time * 5.2 + in.wind.z * 2.0) * flutter * 0.03;
  p.z += cos(grass.time * 1.3 + in.wind.z * 1.4) * sway * 0.16;

  // Sheared to the slope: each point raised by the ground's rise beneath
  // it, so the whole tussock grows from the hillside (its roots on the
  // ground) and its blades still grow straight up.
  let across = (tx * in.position.x + tz * in.position.z) * scale;
  var world = base + (tx * p.x + up * p.y + tz * p.z) * scale + up * dot(in.slope, across);
  let normal = tx * in.normal.x + up * in.normal.y + tz * in.normal.z;

  // The ship's downdraft: flattened and pushed away right below it, when
  // it flies very low (a gentle wash: the grass round it stays standing).
  let fromShip = world - grass.shipFromCamera;
  let below = -dot(fromShip, up);
  let side = fromShip + up * below;
  let reach = 7.0;
  let push = clamp(1.0 - length(side) / reach, 0.0, 1.0) * clamp(1.0 - (below - 3.0) / 7.0, 0.0, 1.0) * step(0.0, below) * grass.downdraft;
  let height = p.y * scale;
  world += normalize(side + 1e-4) * push * height * 1.6 * (0.8 + 0.2 * sin(grass.time * 9.0 + in.wind.z));
  world -= up * push * height * 0.6;

  var out: Out;
  out.normal = normal;
  out.color = in.color * in.yawScaleTint.z;
  out.ao = in.ao;
  out.height = clamp(in.position.y / ${(BladeLength * 0.8).toFixed(3)}, 0.0, 1.0);
  out.hue = fract(in.yawScaleTint.z * 37.0);
  out.fromCamera = world;
  out.position = logDepth(scene.viewProjection * vec4f(world, 1.0));
  return out;
}

@fragment fn fs(in: Out, @builtin(front_facing) frontFacing: bool) -> @location(0) vec4f {
  // Blades are thin: lit from either side, and glowing when the sun's behind them.
  let n = normalize(select(-in.normal, in.normal, frontFacing));
  let toEye = normalize(-in.fromCamera);
  let direct = max(dot(n, scene.toSun), 0.0);
  let through = pow(max(dot(-toEye, scene.toSun), 0.0), 4.0) * 0.6;
  let light = scene.ambient * (0.45 + 0.55 * in.ao) + scene.sunColor * (0.78 * direct + through) + scene.moonColor * max(dot(n, -grass.moonDirection), 0.0) * 0.5;
  // Dark, shaded roots; light tips, from fresh green to straw, so tussocks
  // stand out against the ground they grow from.
  let tip = mix(vec3f(0.42, 0.62, 0.22), vec3f(0.68, 0.66, 0.30), in.hue);
  let color = mix(in.color * 0.55, mix(in.color * 1.15, tip, 0.55), smoothstep(0.0, 0.85, in.height));
  return vec4f(color * grass.seasonTint * light, 1.0);
}
`;

interface Instance { offset: [number, number, number]; up: [number, number, number]; yaw: number; scale: number; tint: number; slope: [number, number, number] }

/** A number for cell (i, j): cells on a chart are well within ±KeyRange / 2 of its anchor. */
const KeyRange = 2 ** 24;
const CellKey = (i: number, j: number) => i * KeyRange + j;

/** A hash of two integers and a salt to [0, 1). */
function hash(i: number, j: number, salt: number) {
  let h = Math.imul(i | 0, 0x27d4eb2d) ^ Math.imul(j | 0, 0x165667b1) ^ Math.imul(salt, 0x9e3779b9);
  h ^= h >>> 15; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export default class GrassRenderer {
  private readonly gpu: GraphicsDevice;
  private readonly pipeline: GPURenderPipeline;
  /** Group 1: the tussocks' uniforms (Grass), from the uniform ring. */
  private readonly bindGroup: GPUBindGroup;
  /** Per tier, per variant: its mesh's buffers and instance buffer, once the worker has grown it. */
  private readonly meshes: (TussockMesh & { instances: GPUBuffer, count: number })[][] = [];
  /** Per tier: cell key → instance (null: no grass there), on the current chart. */
  private readonly cells = Tiers.map(() => new Map<number, Instance | null>());
  /** Per tier: the camera's cell when the instances were last gathered. */
  private readonly gatheredAt = Tiers.map(() => NaN);
  /**
   * Per tier: cell offsets (i, j pairs) within reach of the player's cell,
   * wedge by wedge round the player (see Sectors), nearest first in each;
   * and each one's wedge.
   */
  private readonly offsets = Tiers.map((tier) => SectorOffsets(tier.spacing, tier.inner, tier.outer));
  /** Per tier, per variant: how many of its instances are in each wedge (they're gathered wedge by wedge). */
  private readonly sectorCounts = Tiers.map(() => Array.from({ length: VariantsPerTier }, () => new Int32Array(Sectors)));
  /** Scratch: which wedges are on screen, for the tier being drawn. */
  private readonly visibleSectors = new Uint8Array(Sectors);
  /** Per tier, per variant: instance data being gathered, preallocated for every cell in reach. */
  private readonly gathering = Tiers.map((tier) => {
    const reach = Math.ceil(tier.outer / tier.spacing);
    return Array.from({ length: VariantsPerTier }, () => new Float32Array((2 * reach + 1) ** 2 * FloatsPerInstance));
  });
  private chartVersion = -1;
  /**
   * Distances from the player within which the ground under the grass
   * should be soil (fully, then fading out), as the first tier's dense
   * tussocks are the grass there; null until they're grown. Past it, they
   * thin out and the terrain's own grass takes over.
   */
  get SoilReach(): [number, number] | null {
    if (this.meshes.length < Tiers.length)
      return null;
    const near = Tiers[0];
    return [near.outer - near.outerBand - 1, near.outer - 1];
  }

  /** Triangles drawn last frame (for checking the cost). */
  TrianglesDrawn = 0;
  /** Whether the tussocks have been asked for (from Verdant). */
  private growing = false;
  /** The meadow further off, as pictures. */
  private readonly cards: GrassCards;
  /** Cards drawn last frame (2 triangles each). */
  get CardsDrawn() {
    return this.cards.CardsDrawn;
  }
  private time = 0;
  /** The tussocks' average colour in each season (MeanColours), and Verdant's season keys for them. */
  private meanColours: MeshStream | null = null;
  private seasonKeys: readonly number[] = [0, 0.45, 0.42, 0.78];
  /**
   * The grass's colour now over its colour as drawn (GrowSeason): a tint
   * for the tussocks, their cards and the terrain's grass alike, so they
   * change together (see UpdateSeason).
   */
  readonly SeasonTint = vec3.fromValues(1, 1, 1);

  /** Works out SeasonTint for `season` (DayNight.Season), every frame, before anything grassy is drawn. */
  UpdateSeason(season: number) {
    const mean = this.meanColours;
    if (!mean)
      return;
    for (let c = 0; c < 3; c++)
      this.SeasonTint[c] = ColourAt(mean, 0, c, season, this.seasonKeys) / Math.max(1e-4, ColourAt(mean, 0, c, GrowSeason, this.seasonKeys));
  }

  constructor(gpu: GraphicsDevice) {
    this.gpu = gpu;
    const device = gpu.Device;
    this.cards = new GrassCards(gpu);
    const layout = device.createBindGroupLayout({
      label: 'grass',
      entries: [UniformRing.LayoutEntry(0, GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT)],
    });
    this.bindGroup = device.createBindGroup({ label: 'grass', layout, entries: [gpu.Uniforms.Binding(0, Grass.Size)] });
    const module = gpu.CreateShaderModule(shader, 'grass');
    // Blades are seen from both sides: no culling.
    const frame = gpu.FrameTargets();
    this.pipeline = device.createRenderPipeline({
      label: 'grass',
      layout: device.createPipelineLayout({ bindGroupLayouts: [SceneLayout(gpu), layout] }),
      vertex: { module, entryPoint: 'vs', buffers: [TussockVertexLayout, TussockInstanceLayout] },
      fragment: { module, entryPoint: 'fs', targets: frame.targets },
      primitive: { topology: 'triangle-list', cullMode: 'none' },
      depthStencil: frame.depthStencil,
      multisample: frame.multisample,
    });
  }

  /** Starts growing the tussocks on a worker (once), the first time grass could be seen. */
  private startGrowing() {
    if (this.growing)
      return;
    this.growing = true;
    // Grown by Verdant (in its worker: VerdantGenerator), a meadow grass: a
    // small crown, no seed heads, blades wider and more upright than its
    // grass preset's, so tussocks read from the chase camera.
    void (async () => {
      const { presets } = await Verdant.Describe();
      const tussocks = await Promise.all(Tiers.flatMap((tier, t) => Array.from({ length: VariantsPerTier }, (_, v) => Verdant.Generate({
        ...WithSettings(presets.grass, {
          seed: 1000 + t * 100 + v * 17,
          habit: { basalCrownRadiusM: 0.08 },
          environment: { season01: GrowSeason },
          inflorescence: { layout: 'None' },
          orders: [{ leaf: { sizeM: BladeLength, leafDensity: tier.density, laminaAspect: tier.aspect, bladeArch: tier.arch } }],
        }),
        bladeLod: tier.lod,
      }).then((plant) => {
        this.seasonKeys = plant.seasonKeys;
        return plant.meshes.leaves;
      }))));
      // Drawn in the season they were grown for, tinted for the season it is
      // (UpdateSeason): by how their average colour moves from one to the other.
      this.meanColours = MeanColours(tussocks);
      Tiers.forEach((_, t) => {
        this.meshes[t] = tussocks.slice(t * VariantsPerTier, (t + 1) * VariantsPerTier).map((mesh) => this.upload(Interleave(mesh, GrowSeason, this.seasonKeys), t));
      });
      // The cards' pictures, of clumps of the near tier's tussocks.
      void this.cards.Bake(this.meshes[0], BladeLength * 0.8, Tiers[0].scale).catch((e) => console.warn('Grass cards:', e));
      this.gatheredAt.fill(NaN);
    })().catch((e) => console.warn('Grass:', e));
  }

  /** A tussock's mesh on the GPU, with an instance buffer big enough for every cell in tier t's reach. */
  private upload(tussock: GrassTussock, t: number) {
    const { gpu } = this;
    return {
      vertices: gpu.CreateBuffer(tussock.Vertices, GPUBufferUsage.VERTEX, 'tussock vertices'),
      indices: gpu.CreateBuffer(tussock.Indices, GPUBufferUsage.INDEX, 'tussock indices'),
      indexCount: tussock.Indices.length,
      instances: gpu.Device.createBuffer({ label: 'tussocks', size: this.gathering[t][0].byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST }),
      count: 0,
    };
  }

  /**
   * The tussock (if any) for a tier's cell (i, j) on the chart: a jittered
   * point in the cell, on the ground, if the ground there is grass.
   */
  private cellInstance(tier: Tier, t: number, i: number, j: number, anchor: ReadonlyVec3, axisX: ReadonlyVec3, axisZ: ReadonlyVec3): Instance | null {
    const u = (i + 0.15 + hash(i, j, t * 7 + 1) * 0.7) * tier.spacing;
    const v = (j + 0.15 + hash(i, j, t * 7 + 2) * 0.7) * tier.spacing;
    // The chart point, projected onto the sphere (as the terrain does).
    const height = (du: number, dv: number) => {
      const d = [0, 1, 2].map((k) => anchor[k] * Radius + axisX[k] * (u + du) + axisZ[k] * (v + dv));
      const length = Math.hypot(d[0], d[1], d[2]);
      return { up: d.map((x) => x / length) as [number, number, number], land: TerrainHeight(d[0] / length * Radius, d[1] / length * Radius, d[2] / length * Radius) };
    };
    const here = height(0, 0);
    // Wherever the terrain is green (see TerrainRenderer's grassy): above
    // the beach, below the snow, not so steep it's rock: the same limits
    // as the shader's.
    if (here.land < SeaLevel + 2.5 || here.land > 200)
      return null;
    const riseU = height(1, 0).land - here.land, riseV = height(0, 1).land - here.land;
    // A rise of 1.1 m per metre is where the shader's grass gives way to rock (1 - normal's up part about 0.36).
    if (Math.hypot(riseU, riseV) > 1.1)
      return null;
    // The slope as a vector along the ground (the chart's axes, made square to up): the rise per metre in any direction is its dot with that direction.
    const along = (axis: ReadonlyVec3) => {
      const d = vec3.dot(axis, here.up);
      return vec3.normalize(vec3.create(), [axis[0] - here.up[0] * d, axis[1] - here.up[1] * d, axis[2] - here.up[2] * d]);
    };
    const slope = vec3.add(vec3.create(), vec3.scale(vec3.create(), along(axisX), riseU), vec3.scale(vec3.create(), along(axisZ), riseV));
    const r = Radius + here.land;
    const anchorPoint = [0, 1, 2].map((k) => anchor[k] * Radius);
    return {
      offset: [0, 1, 2].map((k) => here.up[k] * r - anchorPoint[k]) as [number, number, number],
      up: here.up,
      yaw: hash(i, j, t * 7 + 3) * Math.PI * 2,
      scale: tier.scale[0] + (tier.scale[1] - tier.scale[0]) * hash(i, j, t * 7 + 4),
      tint: 0.85 + 0.3 * hash(i, j, t * 7 + 5),
      slope: [slope[0], slope[1], slope[2]],
    };
  }

  /**
   * Draws the grass round `around` (the player: world position, doubles),
   * in the frame pass. The chart is the terrain's (TerrainRenderer keeps it
   * up to date), as in the scene's uniforms.
   */
  Draw(scene: SceneBinding, eye: ReadonlyVec3, chart: { Anchor: ReadonlyVec3, AxisX: ReadonlyVec3, AxisZ: ReadonlyVec3, Version: number },
    around: ReadonlyVec3, shipPosition: ReadonlyVec3, downdraft: number, dayNight: DayNight, deltaTime: number) {
    if (HeightAboveGround(around) > MaxHeight)
      return;
    this.startGrowing();
    if (this.meshes.length < Tiers.length)
      return;
    const { gpu } = this;
    this.time += deltaTime;
    if (chart.Version !== this.chartVersion) {
      // The chart moved: everything on it starts again.
      this.chartVersion = chart.Version;
      this.cells.forEach((cells) => cells.clear());
      this.gatheredAt.fill(NaN);
    }

    // The player on the chart.
    const a = chart.Anchor;
    const fromCentre = vec3.sub(Position(), around, Centre);
    const along = vec3.dot(fromCentre, a);
    const cameraU = Radius * vec3.dot(fromCentre, chart.AxisX) / along;
    const cameraV = Radius * vec3.dot(fromCentre, chart.AxisZ) / along;

    // A tier the player is higher above than its reach is all faded out: skipped.
    const height = HeightAboveGround(around);
    Tiers.forEach((tier, t) => {
      if (height > tier.outer)
        return;
      let budget = tier.budget;
      const ci = Math.round(cameraU / tier.spacing), cj = Math.round(cameraV / tier.spacing);
      const key = CellKey(ci, cj);
      const reach = Math.ceil(tier.outer / tier.spacing);
      const cells = this.cells[t];
      if (this.gatheredAt[t] === key)
        return;
      // Gather the instances in reach (working out new cells within the budget),
      // and forget cells well out of reach.
      const lists = this.gathering[t];
      const lengths = new Array<number>(VariantsPerTier).fill(0);
      let complete = true;
      // Wedge by wedge (so only those on screen need drawing: see Draw), and
      // nearest first in each: new cells near the player are worked out
      // first, and tussocks are drawn front to back, so nearer ones hide
      // farther ones before their pixels are shaded (less overdraw).
      const { cells: offsets, sectors } = this.offsets[t];
      const sectorCounts = this.sectorCounts[t];
      sectorCounts.forEach((counts) => counts.fill(0));
      for (let k = 0; k < offsets.length; k += 2) {
        const i = ci + offsets[k], j = cj + offsets[k + 1];
        const distance = Math.hypot(i - cameraU / tier.spacing, j - cameraV / tier.spacing) * tier.spacing;
        if (distance > tier.outer + tier.spacing || distance < tier.inner - tier.spacing)
          continue;
        const cellKey = CellKey(i, j);
        let instance = cells.get(cellKey);
        if (instance === undefined) {
          if (budget <= 0) { complete = false; continue; }
          budget--;
          instance = this.cellInstance(tier, t, i, j, a, chart.AxisX, chart.AxisZ);
          cells.set(cellKey, instance);
        }
        if (instance) {
          const v = Math.floor(hash(i, j, t * 7 + 6) * VariantsPerTier);
          const list = lists[v];
          let n = lengths[v];
          list[n++] = instance.offset[0]; list[n++] = instance.offset[1]; list[n++] = instance.offset[2];
          list[n++] = instance.up[0]; list[n++] = instance.up[1]; list[n++] = instance.up[2];
          list[n++] = instance.yaw; list[n++] = instance.scale; list[n++] = instance.tint;
          list[n++] = instance.slope[0]; list[n++] = instance.slope[1]; list[n++] = instance.slope[2];
          lengths[v] = n;
          sectorCounts[v][sectors[k >> 1]]++;
        }
      }
      if (cells.size > (2 * reach + 3) ** 2 * 2)
        for (const cellKey of cells.keys()) {
          const i = Math.round(cellKey / KeyRange), j = cellKey - i * KeyRange;
          if (Math.abs(i - ci) > reach + 2 || Math.abs(j - cj) > reach + 2)
            cells.delete(cellKey);
        }
      this.meshes[t].forEach((mesh, v) => {
        if (lengths[v])
          gpu.Device.queue.writeBuffer(mesh.instances, 0, lists[v], 0, lengths[v]);
        mesh.count = lengths[v] / FloatsPerInstance;
      });
      // Finished only once every cell in reach is known; otherwise gather again next frame.
      this.gatheredAt[t] = complete ? key : NaN;
    });

    const pass = gpu.Pass;
    pass.setPipeline(this.pipeline);
    pass.setBindGroup(0, scene.group, [scene.offset]);
    this.TrianglesDrawn = 0;
    Tiers.forEach((tier, t) => {
      if (height > tier.outer)
        return;
      const { offset, data } = gpu.Uniforms.Alloc(Grass.Size);
      Grass.Write(data, {
        aroundFromCamera: [around[0] - eye[0], around[1] - eye[1], around[2] - eye[2]],
        downdraft,
        shipFromCamera: [shipPosition[0] - eye[0], shipPosition[1] - eye[1], shipPosition[2] - eye[2]],
        time: this.time,
        seasonTint: this.SeasonTint,
        wind: 0.6,
        moonDirection: dayNight.LightDirection,
        fade: [tier.inner, tier.innerBand, tier.outer, tier.outerBand],
      });
      pass.setBindGroup(1, this.bindGroup, [offset]);
      const visible = FindVisibleSectors(this.visibleSectors, scene.viewProjection, tier.inner, tier.outer, around, eye, chart);
      this.meshes[t].forEach((mesh, v) => {
        if (!mesh.count)
          return;
        pass.setVertexBuffer(0, mesh.vertices);
        pass.setVertexBuffer(1, mesh.instances);
        pass.setIndexBuffer(mesh.indices, 'uint16');
        // Runs of wedges on screen, each drawn from its place in the instance buffer.
        const counts = this.sectorCounts[t][v];
        let first = 0;
        for (let sector = 0; sector < Sectors;) {
          if (!visible[sector]) {
            first += counts[sector++];
            continue;
          }
          let count = 0;
          while (sector < Sectors && visible[sector])
            count += counts[sector++];
          if (count) {
            pass.drawIndexed(mesh.indexCount, count, 0, 0, first);
            this.TrianglesDrawn += count * mesh.indexCount / 3;
          }
          first += count;
        }
      });
    });
    // Then the cards: behind the near tussocks, so drawn after them.
    this.cards.Draw(scene, eye, chart, around, deltaTime, 0.6, this.SeasonTint);
  }
}

/** A tussock's mesh from Verdant, interleaved for the GPU: position, normal, colour, wind (sway, flutter, phase), ambient occlusion. */
function Interleave(mesh: MeshStream, season: number, seasonKeys: readonly number[]): GrassTussock {
  const vertices = new Float32Array(mesh.vertexCount * FloatsPerVertex);
  for (let i = 0; i < mesh.vertexCount; i++) {
    const o = i * FloatsPerVertex;
    vertices.set(mesh.position.subarray(i * 3, i * 3 + 3), o);
    vertices.set(mesh.normal.subarray(i * 3, i * 3 + 3), o + 3);
    // Its colour in the season it was grown for (Verdant keys spring, summer and autumn).
    if (mesh.color)
      for (let c = 0; c < 3; c++)
        vertices[o + 6 + c] = ColourAt(mesh, i, c, season, seasonKeys);
    if (mesh.wind)
      vertices.set(mesh.wind.subarray(i * 3, i * 3 + 3), o + 9);
    vertices[o + 12] = mesh.ao ? mesh.ao[i] : 1;
  }
  return { Vertices: vertices, Indices: Uint16Array.from(mesh.index) };
}
