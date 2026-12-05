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
import { FloatsPerVertex, SeasonColourGLSL, type GrassTussock } from "./GrassTypes";
import type { BladeOrganSet, MeshStream } from "../../verdant/package/Verdant";
import type { TussockMesh } from "./GrassCards";
import Verdant, { WithSettings } from "../../verdant/VerdantGenerator";
import { ColourAt, GrowSeason, MeanColours } from "../../verdant/Season";

/**
 * Grass on the planet's grassy ground: tussocks grown by Verdant's
 * generator (in its worker: VerdantGenerator), drawn instanced round the
 * player (the ship, or the walker) out to 12 m; then cards, pictures of
 * clumps of the same tussocks (GrassCards); then the terrain's own grass
 * (GrassDetailGLSL).
 *
 * - Each blade is built on the GPU from Verdant's parametric organs
 *   (package/Verdant.d.ts: BladeOrganSet; its docs/parametric-organs.md): a
 *   few numbers a blade (its base, direction, length, arch...) in a float
 *   texture, and the vertex shader walks along the blade to its vertex as
 *   Verdant's own does (its page's VS_ORGAN), with as many rows and columns
 *   as the blade's distance calls for (Levels): close, Verdant's full grid;
 *   further, coarser ones, down to a bent strip of four triangles. One
 *   instance a blade; each tussock's instance data steps once a tussock's
 *   blades (its attributes' divisor).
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
  aspect: number;
  arch: number;
}

// Round the player (the ship, which the chase camera looks at, or the
// walker): meadow tussocks a couple of hand-spans apart (a real sward hides
// the ground), handing over across their outer band to cards (GrassCards:
// pictures of clumps of these same tussocks) out to a couple of hundred
// metres. (More tiers of 3D tussocks work too, each's inner band the
// previous one's outer band; the cards replaced them.)
const Tiers: Tier[] = [
  { spacing: 0.45, inner: 0, innerBand: 0, outer: 12, outerBand: 4, budget: 300, scale: [0.9, 1.25], density: 0.5, aspect: 0.035, arch: 0.45 },
];
/**
 * The blades' detail by distance: a tussock's blades out to `until` metres
 * from the player (each tussock at its own place within a metre of it, so
 * there's no line where the detail changes) have `rows` rows along them
 * (Verdant's own grid: 10, for this grass) and `cols` columns across (2: flat, without the fold
 * at the midrib). Each cell is two triangles.
 */
const Levels = [
  { until: 2.5, rows: 10, cols: 3 },
  { until: 6, rows: 4, cols: 2 },
  { until: Infinity, rows: 2, cols: 2 },
];
/** Floats a blade in Verdant's organ sets (VerdantConstants.ORGAN_STRIDE), and texels (4 floats) a blade in the organ texture. */
const OrganStride = 44, OrganTexels = 11;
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
precision highp int;
// Each tussock's (stepping once a tussock's blades):
layout (location = 5) in vec3 a_offset;     // from the anchor's surface point
layout (location = 6) in vec3 a_up;
layout (location = 7) in vec3 a_yawScaleTint;
layout (location = 8) in vec3 a_slope;      // the ground's rise per metre, along the ground (a vector across up)

// The tussock's blades (Verdant's BladeOrganSet): each blade's numbers, ${OrganTexels} texels
// a blade, a row of the texture a blade; and the shape they share.
uniform highp sampler2D u_organs;
uniform int u_blades;               // blades a tussock
uniform int u_rows, u_cols;         // the grid drawn (Levels)
uniform float u_peakPow, u_vFold, u_normalBias, u_sag, u_apexShape, u_baseShape, u_lobes, u_lobeDepth, u_serration, u_teeth, u_bendDeg, u_variegation, u_gravity, u_floor;
uniform vec3 u_variegationColor, u_gravityDir, u_plantUp;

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

const float PI = 3.14159265358979;
vec3 nrm(vec3 a) { float l = length(a); return l > 1e-7 ? a / l : vec3(0.0, 1.0, 0.0); }
vec3 perp(vec3 v, vec3 t) { return v - t * dot(v, t); }

// A blade's vertex at row s, column c of a rows x cols grid, in the plant's
// frame: Verdant's bladeMesh, as its page's shader (BLADE_GLSL) walks it,
// at the plant's age (the age fraction 1: grown).
void bladeVertex(vec3 base, vec3 sDir, vec3 sHint, float len, float halfW, float arch, float camber, float ruffle, float pet,
    float phase, float tint, vec3 k1, vec3 k2, vec3 k3, int rows, int cols, int s, int c,
    out vec3 pt, out vec3 n, out vec3 c1, out vec3 c2, out vec3 c3, out float u) {
  float du = 1.0 / float(rows), ds = len * du;
  vec3 p = base, d = nrm(sDir);
  vec3 side = -nrm(perp(sHint, d));
  vec3 up = nrm(cross(side, d));
  for (int k = 0; k < s; k++) {
    float uk = float(k) * du;
    if (u_bendDeg != 0.0 && pet > 0.01 && uk < pet && float(k + 1) * du >= pet) {
      float ba = radians(u_bendDeg);
      d = nrm(d * cos(ba) - up * sin(ba));
      side = nrm(perp(side, d)); up = nrm(cross(side, d));
    }
    // (the young blade's curl, (1 - x) coil, is none at the age fraction 1)
    float ib = arch * du, gb = u_gravity * u_sag * 0.42 * ds;
    vec3 fB = -up * ib + perp(u_gravityDir, d) * gb;
    float fm = length(fB);
    if (fm > 1e-5) {
      float ang = min(0.62, fm);
      vec3 nd = nrm(d * cos(ang) + (fB / fm) * sin(ang));
      side = nrm(perp(side, nd)); up = nrm(cross(side, nd)); d = nd;
    }
    p += d * ds;
    float h = dot(p, u_plantUp);
    if (h < u_floor) {
      p += u_plantUp * (u_floor - h);
      if (dot(d, u_plantUp) < 0.0) { d = nrm(d - u_plantUp * dot(d, u_plantUp)); side = nrm(perp(side, d)); up = nrm(cross(side, d)); }
    }
  }
  u = float(s) * du;
  float hw, lu = 0.0;
  if (u < pet && pet > 0.01) hw = max(0.0015, halfW * 0.045);
  else {
    lu = clamp((u - pet) / max(0.05, 1.0 - pet), 0.0, 1.0);
    float tw = pow(lu, u_peakPow);
    // (the ends closed: sin(pi) is not 0 in floats)
    float env = (tw <= 0.0 || tw >= 1.0) ? 0.0 : sin(tw * PI);
    float sh = tw > 0.5 ? u_apexShape : u_baseShape;
    if (sh > 0.001) env = env > 1e-9 ? pow(env, 1.0 - 0.85 * clamp(sh, 0.0, 1.0)) : 0.0;
    hw = halfW * env;
    if (u_lobes > 0.0) hw *= 1.0 - clamp(u_lobeDepth, 0.0, 0.95) * pow(1.0 - abs(sin(PI * u_lobes * lu)), 2.2);
    if (u_serration > 0.01) hw *= 1.0 + u_serration * pow(abs(sin(lu * PI * u_teeth)), 2.6) * sin(lu * PI);
  }
  float halfC = float(cols - 1) * 0.5, x = (float(c) - halfC) / halfC, ax = abs(x);
  float lift = sin(u_vFold) * hw * ax + camber * hw * 0.55 * x * x + ruffle * hw * 0.34 * x * x * pow(u, 0.7) * sin(u * 22.0 + phase + x * 1.6);
  pt = p + side * (x * hw * cos(u_vFold)) + up * lift;
  float h = dot(pt, u_plantUp);
  if (h < u_floor) pt += u_plantUp * (u_floor - h);
  n = nrm(mix(nrm(up - side * (x * (sin(u_vFold) + camber * 0.5))), vec3(0.0, 1.0, 0.0), u_normalBias));
  float cm = tint * mix(0.88, 1.12, u), vm = u_variegation > 0.01 ? u_variegation * clamp((ax - 0.52) * 2.2, 0.0, 1.0) : 0.0;
  c1 = clamp(mix(k1 * cm, u_variegationColor, vm), 0.0, 1.0); c2 = clamp(mix(k2 * cm, u_variegationColor, vm), 0.0, 1.0); c3 = clamp(mix(k3 * cm, u_variegationColor, vm), 0.0, 1.0);
}

vec4 organ(int blade, int j) { return texelFetch(u_organs, ivec2(j, blade), 0); }

void main() {
  // The blade (this tussock's gl_InstanceID % u_blades), and the vertex's row and column on its grid.
  int blade = gl_InstanceID % u_blades;
  vec4 r0 = organ(blade, 0), r1 = organ(blade, 1), r2 = organ(blade, 2), r3 = organ(blade, 3), r4 = organ(blade, 4), r5 = organ(blade, 5),
    r6 = organ(blade, 6), r8 = organ(blade, 8), r9 = organ(blade, 9), r10 = organ(blade, 10);
  // (each input a + b x, at x = 1)
  vec3 bladeBase = r0.xyz + vec3(r0.w, r1.xy);
  float len = r3.x + r3.y;
  int s = gl_VertexID / u_cols, c = gl_VertexID - s * u_cols;
  vec3 position, bladeNormal, spring, summer, autumn; float along;
  bladeVertex(bladeBase, vec3(r1.zw, r2.x), r2.yzw, len, len * r3.z * 0.5, r3.w, r4.x, r4.y, r4.z, r6.x, r4.w,
    r8.xyz, vec3(r8.w, r9.xy), vec3(r9.zw, r10.x), u_rows, u_cols, s, c, position, bladeNormal, spring, summer, autumn, along);
  // Verdant's wind: the blade's sway and phase, and flutter rising along it.
  vec3 wind = vec3(r5.x, clamp(r5.y + along * 0.5, 0.0, 1.0), r5.z);
  float ao = clamp(r5.w, 0.22, 1.0);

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
  vec3 p = position;
  float sway = wind.x * u_wind, flutter = wind.y * u_wind;
  p.x += sin(u_time * 1.7 + wind.z + p.y * 0.08) * sway * 0.22 + sin(u_time * 5.2 + wind.z * 2.0) * flutter * 0.03;
  p.z += cos(u_time * 1.3 + wind.z * 1.4) * sway * 0.16;

  // Sheared to the slope: each point raised by the ground's rise beneath
  // it, so the whole tussock grows from the hillside (its roots on the
  // ground) and its blades still grow straight up.
  vec3 across = (tx * position.x + tz * position.z) * scale;
  vec3 world = base + (tx * p.x + up * p.y + tz * p.z) * scale + up * dot(a_slope, across);
  vec3 normal = tx * bladeNormal.x + up * bladeNormal.y + tz * bladeNormal.z;

  // The ship's downdraft: flattened and pushed away right below it, when
  // it flies very low (a gentle wash: the grass round it stays standing).
  vec3 fromShip = world - u_shipFromCamera;
  float below = -dot(fromShip, up);
  vec3 side = fromShip + up * below;
  float reach = 7.0;
  float push = clamp(1.0 - length(side) / reach, 0.0, 1.0) * clamp(1.0 - (below - 3.0) / 7.0, 0.0, 1.0) * step(0.0, below) * u_downdraft;
  float height = p.y * scale;
  world += normalize(side + 1e-4) * push * height * 1.6 * (0.8 + 0.2 * sin(u_time * 9.0 + wind.z));
  world -= up * push * height * 0.6;

  v_normal = normal;
  // Each blade's own colour this season (yellowing at its own pace in autumn).
  v_color = seasonColour(spring, summer, autumn) * a_yawScaleTint.z;
  v_ao = ao;
  v_height = clamp(position.y / ${(BladeLength * 0.8).toFixed(3)}, 0.0, 1.0);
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
  /** Each variant's blades (its organ texture: a row a blade) and their shape, once the worker has grown them. */
  private readonly variants: { organs: WebGLTexture, set: BladeOrganSet }[] = [];
  /** Per level of detail: its grid's triangles (as Verdant's: each cell (a, a + 1, b), (a + 1, b + 1, b)). */
  private readonly grids = Levels.map((level) => ({ indices: null as WebGLBuffer | null, indexCount: GridIndices(level.rows, level.cols).length }));
  /**
   * Per tier, per list (level × VariantsPerTier + variant): a vertex array
   * of its instance buffer (each tussock's data) and its level's grid, and
   * how many tussocks it holds.
   */
  private readonly draws = Tiers.map(() => Array.from({ length: Levels.length * VariantsPerTier }, () => ({ vao: null as WebGLVertexArrayObject | null, instances: null as WebGLBuffer | null, count: 0 })));
  /** Whether the tussocks are grown and uploaded. */
  private get ready() {
    return this.variants.length === VariantsPerTier;
  }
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
  /** Per tier, per list (level and variant): how many of its instances are in each wedge (they're gathered wedge by wedge). */
  private readonly sectorCounts = Tiers.map(() => Array.from({ length: Levels.length * VariantsPerTier }, () => new Int32Array(Sectors)));
  /** Scratch: which wedges are on screen, for the tier being drawn. */
  private readonly visibleSectors = new Uint8Array(Sectors);
  /** Per tier, per list (level and variant): instance data being gathered, preallocated for every cell in reach. */
  private readonly gathering = Tiers.map((tier) => {
    const reach = Math.ceil(tier.outer / tier.spacing);
    return Array.from({ length: Levels.length * VariantsPerTier }, () => new Float32Array((2 * reach + 1) ** 2 * FloatsPerInstance));
  });
  private chartVersion = -1;
  /**
   * Distances from the player within which the ground under the grass
   * should be soil and thatch (fully, then fading out), as the tiers' dense
   * tussocks are the grass there; null until they're grown. Past it, they
   * thin out and the terrain's own grass takes over.
   */
  get SoilReach(): [number, number] | null {
    if (!this.ready)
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
  /** The blades and grid the shader was last set up for (see useBlades). */
  private bladesInUse: { organs: WebGLTexture | null, rows: number, cols: number } = { organs: null, rows: 0, cols: 0 };

  /** Sets up the shader for a variant's blades (its organ texture and shape), drawn with a level's grid. */
  private useBlades(set: BladeOrganSet, organs: WebGLTexture, level: { rows: number, cols: number }) {
    const { gl, uniforms: u } = this, used = this.bladesInUse;
    if (used.organs !== organs) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, organs);
      const b = set.blade;
      gl.uniform1i(u.u_blades, set.organCount);
      gl.uniform1f(u.u_peakPow, b.peakPow);
      gl.uniform1f(u.u_vFold, b.vFoldRad);
      gl.uniform1f(u.u_normalBias, b.normalBias);
      gl.uniform1f(u.u_sag, b.sag);
      gl.uniform1f(u.u_apexShape, b.apexShape);
      gl.uniform1f(u.u_baseShape, b.baseShape);
      gl.uniform1f(u.u_lobes, b.lobes);
      gl.uniform1f(u.u_lobeDepth, b.lobeDepth);
      gl.uniform1f(u.u_serration, b.serration);
      gl.uniform1f(u.u_teeth, b.teeth);
      gl.uniform1f(u.u_bendDeg, b.bendDeg);
      gl.uniform1f(u.u_variegation, b.variegation);
      gl.uniform1f(u.u_gravity, b.gravity);
      gl.uniform1f(u.u_floor, b.floor);
      gl.uniform3fv(u.u_variegationColor, b.variegationColor);
      gl.uniform3fv(u.u_gravityDir, b.gravityDir);
      gl.uniform3fv(u.u_plantUp, b.up);
      used.organs = organs;
    }
    if (used.rows !== level.rows || used.cols !== level.cols) {
      gl.uniform1i(u.u_rows, level.rows);
      gl.uniform1i(u.u_cols, level.cols);
      used.rows = level.rows; used.cols = level.cols;
    }
  }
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
      'u_logDepthFar', 'u_toSun', 'u_sunColor', 'u_ambient', 'u_moonDirection', 'u_moonColor', 'u_seasonTint', 'u_season', 'u_seasonKeys', 'u_climateTint',
      'u_organs', 'u_blades', 'u_rows', 'u_cols', 'u_peakPow', 'u_vFold', 'u_normalBias', 'u_sag', 'u_apexShape', 'u_baseShape', 'u_lobes', 'u_lobeDepth',
      'u_serration', 'u_teeth', 'u_bendDeg', 'u_variegation', 'u_gravity', 'u_floor', 'u_variegationColor', 'u_gravityDir', 'u_plantUp']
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
      const tier = Tiers[0];
      const settings = (v: number) => WithSettings(presets.grass, {
        seed: 1000 + v * 17,
        habit: { basalCrownRadiusM: 0.08 },
        environment: { season01: GrowSeason },
        inflorescence: { layout: 'None' },
        orders: [{ leaf: { sizeM: BladeLength, leafDensity: tier.density, laminaAspect: tier.aspect, bladeArch: tier.arch } }],
      });
      // Each variant twice: its blades as Verdant's organs, for the shader
      // to build; and as a mesh, the same blades, for the cards' pictures
      // and the average colour.
      const [organs, meshes] = await Promise.all((['sets', 'mesh'] as const).map((organs) => Promise.all(Array.from({ length: VariantsPerTier }, (_, v) =>
        Verdant.Generate(settings(v), { organs, tubes: false })))));
      this.seasonKeys = meshes[0].seasonKeys;
      // Drawn in the season they were grown for, tinted for the season it is
      // (UpdateSeason): by how their average colour moves from one to the other.
      const tussocks = meshes.map((plant) => plant.meshes.leaves);
      this.meanColours = MeanColours(tussocks);
      this.uploadGrids();
      organs.forEach((plant) => {
        const set = plant.organSets.find((set): set is BladeOrganSet => set.kind === 'blade');
        if (!set)
          throw new Error('no blades');
        this.variants.push({ organs: this.uploadOrgans(set), set });
      });
      // The cards' pictures, of clumps of these tussocks (rendered in
      // Prepare, for the season, and again as it changes).
      const tint = vec3.create();
      this.cards.SetTussocks(tussocks.map((mesh) => this.uploadMesh(Interleave(mesh))), BladeLength * 0.8, tier.scale, this.seasonKeys, (season) => {
        for (let c = 0; c < 3; c++)
          tint[c] = ColourAt(this.meanColours!, 0, c, season, this.seasonKeys) / Math.max(1e-4, ColourAt(this.meanColours!, 0, c, GrowSeason, this.seasonKeys));
        return tint;
      });
      this.gatheredAt.fill(NaN);
    })().catch((e) => console.warn('Grass:', e));
  }

  /** Each level's grid of triangles, and each list's vertex array: its instance buffer (each tussock's data, a step a tussock's blades) and grid. */
  private uploadGrids() {
    const { gl } = this;
    this.grids.forEach((grid, level) => {
      grid.indices = CreateBuffer(gl);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, grid.indices);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, GridIndices(Levels[level].rows, Levels[level].cols), gl.STATIC_DRAW);
    });
    this.draws.forEach((lists) => lists.forEach((list, l) => {
      list.vao = CreateVertexArray(gl);
      gl.bindVertexArray(list.vao);
      list.instances = CreateBuffer(gl);
      gl.bindBuffer(gl.ARRAY_BUFFER, list.instances);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.grids[Math.floor(l / VariantsPerTier)].indices);
      gl.bindVertexArray(null);
    }));
  }

  /** A variant's blades, a texture row each (OrganTexels texels of 4 floats: Verdant's OrganStride floats). */
  private uploadOrgans(set: BladeOrganSet) {
    const { gl } = this;
    const texture = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    const texels = new Float32Array(set.organCount * OrganTexels * 4);
    for (let o = 0; o < set.organCount; o++)
      texels.set(set.organs.subarray(o * OrganStride, (o + 1) * OrganStride), o * OrganTexels * 4);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, OrganTexels, set.organCount, 0, gl.RGBA, gl.FLOAT, texels);
    gl.bindTexture(gl.TEXTURE_2D, null);
    return texture;
  }

  /** A tussock's mesh, for the cards' pictures. */
  private uploadMesh(tussock: GrassTussock): TussockMesh {
    const { gl } = this;
    const vertices = CreateBuffer(gl);
    gl.bindBuffer(gl.ARRAY_BUFFER, vertices);
    gl.bufferData(gl.ARRAY_BUFFER, tussock.Vertices, gl.STATIC_DRAW);
    const indices = CreateBuffer(gl);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, tussock.Indices, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    return { vertices, indices, indexCount: tussock.Indices.length };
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
    if (!this.ready)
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
      const lengths = new Array<number>(Levels.length * VariantsPerTier).fill(0);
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
          // Its blades' detail by its distance (Levels), each tussock at its own place within a metre of each step.
          const near = distance + hash(i, j, t * 7 + 7) - 0.5;
          let level = 0;
          while (near > Levels[level].until)
            level++;
          const l = level * VariantsPerTier + v;
          const list = lists[l];
          let n = lengths[l];
          list[n++] = instance.offset[0]; list[n++] = instance.offset[1]; list[n++] = instance.offset[2];
          list[n++] = instance.up[0]; list[n++] = instance.up[1]; list[n++] = instance.up[2];
          list[n++] = instance.yaw; list[n++] = instance.scale; list[n++] = instance.tint;
          list[n++] = instance.slope[0]; list[n++] = instance.slope[1]; list[n++] = instance.slope[2];
          lengths[l] = n;
          sectorCounts[l][sectors[k >> 1]]++;
        }
      }
      if (cells.size > (2 * reach + 3) ** 2 * 2)
        for (const cellKey of cells.keys()) {
          const i = Math.round(cellKey / KeyRange), j = cellKey - i * KeyRange;
          if (Math.abs(i - ci) > reach + 2 || Math.abs(j - cj) > reach + 2)
            cells.delete(cellKey);
        }
      this.draws[t].forEach((list, l) => {
        gl.bindBuffer(gl.ARRAY_BUFFER, list.instances);
        gl.bufferData(gl.ARRAY_BUFFER, lists[l], gl.DYNAMIC_DRAW, 0, lengths[l]);
        list.count = lengths[l] / FloatsPerInstance;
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
    if (HeightAboveGround(around) > MaxHeight || !this.ready)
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
    gl.uniform1i(u.u_organs, 0);
    this.bladesInUse = { organs: null, rows: 0, cols: 0 };
    Tiers.forEach((tier, t) => {
      if (height > tier.outer)
        return;
      gl.uniform4f(u.u_fade, tier.inner, tier.innerBand, tier.outer, tier.outerBand);
      const visible = FindVisibleSectors(this.visibleSectors, viewProjection, tier.inner, tier.outer, around, eye, chart);
      this.draws[t].forEach((list, l) => {
        if (!list.count)
          return;
        const level = Levels[Math.floor(l / VariantsPerTier)], { organs, set } = this.variants[l % VariantsPerTier];
        const grid = this.grids[Math.floor(l / VariantsPerTier)];
        this.useBlades(set, organs, level);
        gl.bindVertexArray(list.vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, list.instances);
        // Runs of wedges on screen, each drawn from its place in the instance buffer.
        const counts = this.sectorCounts[t][l];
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
            [[5, 0], [6, 3], [7, 6], [8, 9]].forEach(([location, offset]) => {
              gl.enableVertexAttribArray(location);
              gl.vertexAttribPointer(location, 3, gl.FLOAT, false, stride, (first * FloatsPerInstance + offset) * 4);
              gl.vertexAttribDivisor(location, set.organCount);
            });
            gl.drawElementsInstanced(gl.TRIANGLES, grid.indexCount, gl.UNSIGNED_SHORT, 0, count * set.organCount);
            this.TrianglesDrawn += count * set.organCount * grid.indexCount / 3;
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

/** A rows × cols grid's triangles ((rows + 1) × cols vertices, row by row): each cell (a, a + 1, b), (a + 1, b + 1, b), b the vertex a row on from a. */
function GridIndices(rows: number, cols: number) {
  const indices: number[] = [];
  for (let s = 0; s < rows; s++)
    for (let c = 0; c + 1 < cols; c++) {
      const a = s * cols + c, b = a + cols;
      indices.push(a, a + 1, b, a + 1, b + 1, b);
    }
  return Uint16Array.from(indices);
}
