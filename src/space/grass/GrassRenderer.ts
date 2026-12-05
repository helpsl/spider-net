import { vec3, type ReadonlyMat4, type ReadonlyVec3 } from "gl-matrix";
import CreateBuffer from "../../utils/CreateBuffer";
import CreateShaderProgram from "../../utils/CreateShaderProgram";
import GrassCards from "./GrassCards";
import CreateVertexArray from "../../utils/CreateVertexArray";
import GetUniformLocation from "../../utils/GetUniformLocation";
import type DayNight from "../DayNight";
import { Centre, EarthHeightAboveGround as HeightAboveGround, Position, Radius } from "../Planet";
import { FindVisibleSectors, SectorOffsets, Sectors } from "./Sectors";
import { ClimateTintAt, GrassTop, SeaLevel, TerrainHeight } from "../TerrainNoise";
import { LogDepthGLSL } from "../TerrainRenderer";
import type TerrainHeights from "../TerrainHeights";
import { BindTussockVertices, FloatsPerVertex, SeasonColourGLSL, type GrassTussock } from "./GrassTypes";
import type { MeshStream } from "../../verdant/api/Verdant";
import Verdant, { WithSettings } from "../../verdant/VerdantGenerator";
import { ColourAt, GrowSeason, MeanColours } from "../../verdant/Season";

/**
 * Grass on the planet's grassy ground: tussocks grown by Verdant's
 * generator (in its worker: VerdantGenerator), drawn instanced round the
 * player (the ship, or the walker) out to 12 m in two tiers (detailed
 * blades, then simpler ones); then cards, pictures of clumps of the same
 * tussocks (GrassCards); then the terrain's own grass (GrassDetailGLSL).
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
 *   own grass (matched to the 3D field: see GrassDetailGLSL).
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
// walker): meadow tussocks a couple of hand-spans apart (a real sward hides
// the ground), detailed blades for the first few metres and simpler ones
// (level 3: six triangles a blade) past them, handing over across their outer
// band to cards (GrassCards: pictures of clumps of these same tussocks)
// out to a couple of hundred metres. (More tiers of 3D tussocks work too,
// each's inner band the previous one's outer band; the cards replaced them.)
const Tiers: Tier[] = [
  { spacing: 0.45, inner: 0, innerBand: 0, outer: 5, outerBand: 2, budget: 120, scale: [0.9, 1.25], density: 0.5, lod: 2, aspect: 0.035, arch: 0.45 },
  { spacing: 0.45, inner: 3, innerBand: 2, outer: 12, outerBand: 4, budget: 200, scale: [0.9, 1.25], density: 0.5, lod: 3, aspect: 0.035, arch: 0.45 },
];
/** Blade length, metres: meadow grass. Arched over, a tussock stands 0.8 of it tall, times its tier's scale: 0.4 to 0.55 m. */
const BladeLength = 0.55;
/** Each tussock shrinks into the ground over this many metres, at its own place in its tier's band. */
const FadeWidth = 1.5;
const VariantsPerTier = 4;
/** No grass is drawn (or worked out) with the player higher than this above the ground: it would all be past the last tier. */
const MaxHeight = GrassCards.Reach;
/** Floats per instance: offset from the anchor (3), up (3), yaw, scale, tint, the ground's slope (3: see cellInstance). */
const FloatsPerInstance = 12;

const vertexShader = `#version 300 es
precision highp float;
layout (location = 0) in vec3 a_position;
layout (location = 1) in vec3 a_normal;
layout (location = 2) in vec3 a_color;
layout (location = 3) in vec3 a_wind;       // sway, flutter, phase
layout (location = 4) in float a_ao;
layout (location = 5) in vec3 a_offset;     // instance: from the anchor's surface point
layout (location = 6) in vec3 a_up;
layout (location = 7) in vec3 a_yawScaleTint;
layout (location = 8) in vec3 a_slope;      // the ground's rise per metre, along the ground (a vector across up)
layout (location = 9) in vec3 a_summer;     // the blade's colour in summer (a_color: in spring)...
layout (location = 10) in vec3 a_autumn;    // ... and in autumn

uniform mat4 u_viewProjection;      // camera-relative
uniform vec3 u_anchorFromCamera;
uniform vec3 u_chartX;              // the chart's X axis (for each tussock's heading)
uniform vec3 u_aroundFromCamera;    // the player (ship or on foot): the grass is round them
uniform vec3 u_shipFromCamera;      // the player's ship: its downdraft flattens the grass...
uniform float u_downdraft;          // ... while it flies (0 or 1)
uniform float u_time;
uniform float u_wind;
uniform vec4 u_fade;                // this tier's inner distance and band, outer distance and band

out vec3 v_normal;
out vec3 v_color;
out float v_ao;
out vec3 v_fromCamera;
out float v_height;   // up the blade: 0 at the root, 1 at a tall blade's tip
out float v_hue;      // this tussock's own: greener (0) to yellower (1)

${LogDepthGLSL}
${SeasonColourGLSL}

void main() {
  vec3 up = a_up;
  float yaw = a_yawScaleTint.x;
  float scale = a_yawScaleTint.y;
  vec3 base = u_anchorFromCamera + a_offset;

  // Shrink into the ground near the tier's edges, so tussocks never pop.
  float distance = length(base - u_aroundFromCamera);
  // Leaving (and arriving) one by one, each at its own place in the band:
  // a number from the tussock's yaw, so the next tier's arrive where this
  // one's leave.
  float order = fract(yaw * 0.1591549 * 13.0);
  float leaves = u_fade.z - u_fade.w * order;
  float fade = smoothstep(leaves, leaves - ${FadeWidth.toFixed(1)}, distance);
  if (u_fade.x > 0.0) {
    float arrives = u_fade.x + u_fade.y * order;
    fade *= smoothstep(arrives, arrives + ${FadeWidth.toFixed(1)}, distance);
  }
  scale *= fade;

  // The tussock's frame: up, and the chart's X turned by its yaw about up.
  vec3 x0 = normalize(u_chartX - up * dot(u_chartX, up));
  vec3 z0 = cross(x0, up);
  vec3 tx = x0 * cos(yaw) + z0 * sin(yaw);
  vec3 tz = cross(tx, up);

  // Verdant's wind: sway rises from the root, with each blade's phase.
  vec3 p = a_position;
  float sway = a_wind.x * u_wind, flutter = a_wind.y * u_wind;
  p.x += sin(u_time * 1.7 + a_wind.z + p.y * 0.08) * sway * 0.22 + sin(u_time * 5.2 + a_wind.z * 2.0) * flutter * 0.03;
  p.z += cos(u_time * 1.3 + a_wind.z * 1.4) * sway * 0.16;

  // Sheared to the slope: each point raised by the ground's rise beneath
  // it, so the whole tussock grows from the hillside (its roots on the
  // ground) and its blades still grow straight up.
  vec3 across = (tx * a_position.x + tz * a_position.z) * scale;
  vec3 world = base + (tx * p.x + up * p.y + tz * p.z) * scale + up * dot(a_slope, across);
  vec3 normal = tx * a_normal.x + up * a_normal.y + tz * a_normal.z;

  // The ship's downdraft: flattened and pushed away right below it, when
  // it flies very low (a gentle wash: the grass round it stays standing).
  vec3 fromShip = world - u_shipFromCamera;
  float below = -dot(fromShip, up);
  vec3 side = fromShip + up * below;
  float reach = 7.0;
  float push = clamp(1.0 - length(side) / reach, 0.0, 1.0) * clamp(1.0 - (below - 3.0) / 7.0, 0.0, 1.0) * step(0.0, below) * u_downdraft;
  float height = p.y * scale;
  world += normalize(side + 1e-4) * push * height * 1.6 * (0.8 + 0.2 * sin(u_time * 9.0 + a_wind.z));
  world -= up * push * height * 0.6;

  v_normal = normal;
  // Each blade's own colour this season (yellowing at its own pace in autumn).
  v_color = seasonColour(a_color, a_summer, a_autumn) * a_yawScaleTint.z;
  v_ao = a_ao;
  v_height = clamp(a_position.y / ${(BladeLength * 0.8).toFixed(3)}, 0.0, 1.0);
  v_hue = fract(a_yawScaleTint.z * 37.0);
  v_fromCamera = world;
  gl_Position = logDepth(u_viewProjection * vec4(world, 1.0));
}`;

const fragmentShader = `#version 300 es
precision highp float;
in vec3 v_normal;
in vec3 v_color;
in float v_ao;
in vec3 v_fromCamera;
in float v_height;
in float v_hue;
uniform vec3 u_toSun;
uniform vec3 u_sunColor;     // the sunlight here, after the air (DayNight.SunColor)
uniform vec3 u_ambient;
uniform vec3 u_moonDirection;
uniform vec3 u_moonColor;
uniform vec3 u_seasonTint;   // the grass's colour now over its colour as grown, on average (GrassRenderer.SeasonTint)
uniform vec3 u_climateTint;  // the region's (TerrainNoise.ClimateTint), as the land round about
out vec4 outColor;
void main() {
  // Blades are thin: lit from either side, and glowing when the sun's behind them.
  vec3 n = normalize(gl_FrontFacing ? v_normal : -v_normal);
  vec3 toEye = normalize(-v_fromCamera);
  float direct = max(dot(n, u_toSun), 0.0);
  float through = pow(max(dot(-toEye, u_toSun), 0.0), 4.0) * 0.6;
  vec3 light = u_ambient * (0.45 + 0.55 * v_ao) + u_sunColor * (0.78 * direct + through) + u_moonColor * max(dot(n, -u_moonDirection), 0.0) * 0.5;
  // Dark, shaded roots; light tips, from fresh green to straw, so tussocks
  // stand out against the ground they grow from.
  // (The blades' own colours follow the season; the tips' highlight, the season on average.)
  vec3 tip = mix(vec3(0.42, 0.62, 0.22), vec3(0.68, 0.66, 0.30), v_hue) * u_seasonTint;
  vec3 color = mix(v_color * 0.55, mix(v_color * 1.15, tip, 0.55), smoothstep(0.0, 0.85, v_height));
  outColor = vec4(color * u_climateTint * light, 1.0);
}`;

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
  private readonly gl: WebGL2RenderingContext;
  private readonly program: WebGLProgram;
  private readonly uniforms: Record<string, WebGLUniformLocation>;
  /** Per tier, per variant: its mesh's vertex array and instance buffer, once the worker has grown it. */
  private readonly meshes: { vao: WebGLVertexArrayObject, instances: WebGLBuffer, vertices: WebGLBuffer, indices: WebGLBuffer, indexCount: number, count: number }[][] = [];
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
   * should be soil and thatch (fully, then fading out), as the tiers' dense
   * tussocks are the grass there; null until they're grown. Past it, they
   * thin out and the terrain's own grass takes over.
   */
  get SoilReach(): [number, number] | null {
    if (this.meshes.length < Tiers.length)
      return null;
    const last = Tiers[Tiers.length - 1];
    return [last.outer - last.outerBand - 1, last.outer - 1];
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

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.program = CreateShaderProgram(gl, vertexShader, fragmentShader);
    this.cards = new GrassCards(gl);
    this.uniforms = Object.fromEntries(['u_viewProjection', 'u_anchorFromCamera', 'u_chartX', 'u_aroundFromCamera', 'u_shipFromCamera', 'u_downdraft', 'u_time', 'u_wind', 'u_fade',
      'u_logDepthFar', 'u_toSun', 'u_sunColor', 'u_ambient', 'u_moonDirection', 'u_moonColor', 'u_seasonTint', 'u_season', 'u_seasonKeys', 'u_climateTint']
      .map((name) => [name, GetUniformLocation(gl, this.program, name)]));
  }

  /** Starts growing the tussocks on a worker (once), the first time grass could be seen. */
  private startGrowing() {
    if (this.growing)
      return;
    this.growing = true;
    // Grown by Verdant (in its worker: VerdantGenerator), a meadow grass: a
    // small crown, no seed heads, blades wider and more upright than its
    // grass preset's, BladeLength long.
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
        this.meshes[t] = tussocks.slice(t * VariantsPerTier, (t + 1) * VariantsPerTier).map((mesh) => this.upload(Interleave(mesh)));
      });
      // The cards' pictures, of clumps of the near tier's tussocks (rendered
      // in Prepare, for the season, and again as it changes).
      const tint = vec3.create();
      this.cards.SetTussocks(this.meshes[0], BladeLength * 0.8, Tiers[0].scale, this.seasonKeys, (season) => {
        for (let c = 0; c < 3; c++)
          tint[c] = ColourAt(this.meanColours!, 0, c, season, this.seasonKeys) / Math.max(1e-4, ColourAt(this.meanColours!, 0, c, GrowSeason, this.seasonKeys));
        return tint;
      });
      this.gatheredAt.fill(NaN);
    })().catch((e) => console.warn('Grass:', e));
  }

  private upload(tussock: GrassTussock) {
    const { gl } = this;
    const vao = CreateVertexArray(gl);
    gl.bindVertexArray(vao);
    const vertices = CreateBuffer(gl);
    gl.bindBuffer(gl.ARRAY_BUFFER, vertices);
    gl.bufferData(gl.ARRAY_BUFFER, tussock.Vertices, gl.STATIC_DRAW);
    BindTussockVertices(gl, vertices);
    const instances = CreateBuffer(gl);
    gl.bindBuffer(gl.ARRAY_BUFFER, instances);
    const instanceStride = FloatsPerInstance * 4;
    [[5, 0], [6, 3], [7, 6], [8, 9]].forEach(([location, offset]) => {
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, 3, gl.FLOAT, false, instanceStride, offset * 4);
      gl.vertexAttribDivisor(location, 1);
    });
    const indices = CreateBuffer(gl);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, tussock.Indices, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, instances, vertices, indices, indexCount: tussock.Indices.length, count: 0 };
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
    // Wherever the terrain is green (see GrassDetailGLSL's grassy): above
    // the beach, below the snow, not so steep it's rock: the same limits
    // as the shader's.
    if (here.land < SeaLevel + 2.5 || here.land > GrassTop)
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
   * Gathers the tussocks round `around` (the player) and uploads them:
   * before the frame's drawing begins (see Game.PrepareDraw), so no buffer
   * changes while the frame is drawn.
   */
  Prepare(chart: { Anchor: ReadonlyVec3, AxisX: ReadonlyVec3, AxisZ: ReadonlyVec3, Version: number }, around: ReadonlyVec3, season: number) {
    if (HeightAboveGround(around) > MaxHeight)
      return;
    this.startGrowing();
    if (this.meshes.length < Tiers.length)
      return;
    // The cards' pictures in this season (rendered again as it moves on).
    this.cards.FollowSeason(season);
    const { gl } = this;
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
        gl.bindBuffer(gl.ARRAY_BUFFER, mesh.instances);
        gl.bufferData(gl.ARRAY_BUFFER, lists[v], gl.DYNAMIC_DRAW, 0, lengths[v]);
        mesh.count = lengths[v] / FloatsPerInstance;
      });
      // Finished only once every cell in reach is known; otherwise gather again next frame.
      this.gatheredAt[t] = complete ? key : NaN;
    });
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
  }

  /**
   * Draws the tussocks round `around` (the player: world position, doubles),
   * as gathered by Prepare this frame, with the depth test on.
   * @param viewProjection Camera-relative (the camera at `eye`).
   */
  Draw(viewProjection: ReadonlyMat4, eye: ReadonlyVec3, chart: { Anchor: ReadonlyVec3, AxisX: ReadonlyVec3, AxisZ: ReadonlyVec3, Version: number, Heights?: TerrainHeights },
    around: ReadonlyVec3, shipPosition: ReadonlyVec3, downdraft: number, dayNight: DayNight, logDepthFar: number, deltaTime: number) {
    if (HeightAboveGround(around) > MaxHeight || this.meshes.length < Tiers.length)
      return;
    const { gl, uniforms: u } = this;
    this.time += deltaTime;
    const a = chart.Anchor;
    const height = HeightAboveGround(around);

    gl.useProgram(this.program);
    gl.disable(gl.CULL_FACE);
    gl.uniformMatrix4fv(u.u_viewProjection, false, viewProjection);
    const anchorPoint = [0, 1, 2].map((k) => Centre[k] + a[k] * Radius - eye[k]);
    gl.uniform3f(u.u_anchorFromCamera, anchorPoint[0], anchorPoint[1], anchorPoint[2]);
    gl.uniform3fv(u.u_chartX, chart.AxisX);
    gl.uniform3f(u.u_aroundFromCamera, around[0] - eye[0], around[1] - eye[1], around[2] - eye[2]);
    gl.uniform3f(u.u_shipFromCamera, shipPosition[0] - eye[0], shipPosition[1] - eye[1], shipPosition[2] - eye[2]);
    gl.uniform1f(u.u_downdraft, downdraft);
    gl.uniform1f(u.u_time, this.time);
    gl.uniform1f(u.u_wind, 0.6);
    gl.uniform3fv(u.u_seasonTint, this.SeasonTint);
    gl.uniform3fv(u.u_climateTint, ClimateTintAt(around));
    gl.uniform1f(u.u_season, dayNight.Season);
    gl.uniform4fv(u.u_seasonKeys, this.seasonKeys);
    gl.uniform1f(u.u_logDepthFar, logDepthFar);
    gl.uniform3fv(u.u_toSun, dayNight.ToSun);
    gl.uniform3fv(u.u_sunColor, dayNight.LitSun);
    gl.uniform3fv(u.u_ambient, dayNight.LitAmbient);
    gl.uniform3fv(u.u_moonDirection, dayNight.MoonDirection);
    gl.uniform3fv(u.u_moonColor, dayNight.LitMoon);
    this.TrianglesDrawn = 0;
    Tiers.forEach((tier, t) => {
      if (height > tier.outer)
        return;
      gl.uniform4f(u.u_fade, tier.inner, tier.innerBand, tier.outer, tier.outerBand);
      const visible = FindVisibleSectors(this.visibleSectors, viewProjection, tier.inner, tier.outer, around, eye, chart);
      this.meshes[t].forEach((mesh, v) => {
        if (!mesh.count)
          return;
        gl.bindVertexArray(mesh.vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, mesh.instances);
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
            const stride = FloatsPerInstance * 4;
            [[5, 0], [6, 3], [7, 6], [8, 9]].forEach(([location, offset]) =>
              gl.vertexAttribPointer(location, 3, gl.FLOAT, false, stride, (first * FloatsPerInstance + offset) * 4));
            gl.drawElementsInstanced(gl.TRIANGLES, mesh.indexCount, gl.UNSIGNED_SHORT, 0, count);
            this.TrianglesDrawn += count * mesh.indexCount / 3;
          }
          first += count;
        }
      });
    });
    gl.bindVertexArray(null);
    gl.enable(gl.CULL_FACE);
    // Then the cards: behind the near tussocks, so drawn after them.
    this.cards.Draw(viewProjection, eye, chart, around, dayNight, logDepthFar, deltaTime, 0.6);
  }
}

/** A tussock's mesh from Verdant, interleaved for the GPU: position, normal, colour, wind (sway, flutter, phase), ambient occlusion. */
function Interleave(mesh: MeshStream): GrassTussock {
  const vertices = new Float32Array(mesh.vertexCount * FloatsPerVertex);
  // Its colours through the year: Verdant's spring, summer and autumn keys
  // (or the one colour all year, unkeyed).
  const keys = mesh.color ? [mesh.color, mesh.color2 ?? mesh.color, mesh.color3 ?? mesh.color2 ?? mesh.color] : null;
  for (let i = 0; i < mesh.vertexCount; i++) {
    const o = i * FloatsPerVertex;
    vertices.set(mesh.position.subarray(i * 3, i * 3 + 3), o);
    vertices.set(mesh.normal.subarray(i * 3, i * 3 + 3), o + 3);
    if (mesh.wind)
      vertices.set(mesh.wind.subarray(i * 3, i * 3 + 3), o + 9);
    vertices[o + 12] = mesh.ao ? mesh.ao[i] : 1;
    [6, 13, 16].forEach((at, k) => vertices.set(keys ? keys[k].subarray(i * 3, i * 3 + 3) : [0.3, 0.3, 0.3], o + at));
  }
  return { Vertices: vertices, Indices: Uint16Array.from(mesh.index) };
}
