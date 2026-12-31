import { DisplayGLSL } from "../Display";
import { vec3, type ReadonlyMat4, type ReadonlyVec3 } from "gl-matrix";
import CreateBuffer from "../../utils/CreateBuffer";
import CreateShaderProgram from "../../utils/CreateShaderProgram";
import GrassCards from "./GrassCards";
import CreateVertexArray from "../../utils/CreateVertexArray";
import type DayNight from "../DayNight";
import { Centre, EarthHeightAboveGround as HeightAboveGround, Position, Radius } from "../Planet";
import { ChartGLSL, ChartUniformNames, SetChartUniforms } from "../Chart";
import { UniformsOf } from "../CutOut";
import { FindVisibleSectors, SectorOffsets, Sectors } from "./Sectors";
import { ClimateTintAt, SeaLevel } from "../TerrainNoise";
import { GrassTopAt } from "../trees/Woods";
import { LogDepthGLSL } from "../TerrainRenderer";
import { LocalLightsGLSL, LocalLightsUniforms, type default as LocalLights } from "../LocalLights";
import TerrainHeights, { HeightsGLSL } from "../TerrainHeights";
import { BladeGLSL, BladeUniformNames, MeanBladeColours, OrganTexels, SetBladeShape, SeasonColourGLSL, UploadBlades } from "./GrassTypes";
import type { BladeOrganSet, MeshStream } from "../../verdant/package/Verdant";
import Verdant, { WithSettings } from "../../verdant/VerdantGenerator";
import { Settings } from "../Settings";
import OpenMap, { OpenMapGLSL } from "../open/OpenMap";
import type { Stand } from "../trees/Stand";
import { Plants } from "../../verdant/Plants";
import { ColourAt, GrowSeason } from "../../verdant/Season";
import { HerbCellGLSL, HerbSpacing, MaxHerbs } from "../herbs/Herbs";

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
 * - Only what's on screen is drawn: each level's cells round the player
 *   are kept in 16 wedges, and the runs of wedges in view are drawn (as
 *   ranges of the cells' buffer). Within each wedge they're nearest
 *   first, and the grass is drawn before the terrain, so the depth test
 *   discards hidden pixels before they're shaded.
 *
 * - Tussocks sit on a fixed grid on the terrain's chart (see
 *   TerrainRenderer), jittered per cell, so they stay put as the camera
 *   moves. All of it is worked out on the GPU, in the vertex shader, as
 *   the grass cards are (GrassCards): each cell's place, the ground there
 *   as the terrain's mesh draws it (its heights worked out ahead:
 *   TerrainHeights), whether it's grass (the terrain's own colour rules:
 *   above the beach, below the snow, not steep), its variant and its
 *   detail; the CPU only draws a fixed list of cells round the player's.
 *   (Worked out on the CPU, a few hundred new cells a frame, flying fast
 *   and low took tens of milliseconds a frame.)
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
// (The last out to Settings.GrassDistance where that's further: as the game loads.)
const Tiers: Tier[] = ([
  { spacing: 0.45, inner: 0, innerBand: 0, outer: 12, outerBand: 4, scale: [0.9, 1.25], density: 0.5, aspect: 0.035, arch: 0.45 },
] satisfies Tier[]).map((tier, t, all): Tier => t === all.length - 1 ? { ...tier, outer: Math.max(tier.outer, Settings.GrassDistance) } : tier);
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
/** Blade length, metres: meadow grass. Arched over, a tussock stands 0.8 of it tall, times its tier's scale: 0.4 to 0.55 m. */
const BladeLength = 0.55;
const VariantsPerTier = 4;
/** No grass is drawn (or worked out) with the player higher than this above the ground: it would all be past the last tier. */
const MaxHeight = GrassCards.Reach;
/** How far a tussock's detail can be from its cell's distance (its own place within a metre, the cell's jitter, the player within their cell), metres: each level draws its cells this much either side of its band. */
const LevelMargin = 1.5;

/**
 * Cells across the texture of the tussocks' ground (PlacedGLSL): a power of
 * two, and more than the cells across the grass (its last tier's outer edge
 * each way, with a level's margin and a cell more). Read wrapped, so a
 * tussock further out than it reaches got the ground of a cell a texture's
 * width nearer: with the grass out past 14 m (Settings.GrassDistance), those
 * on a slope stood metres above it or sank into it.
 */
const PlacedCells = 2 ** Math.ceil(Math.log2(2 * (Tiers[Tiers.length - 1].outer + LevelMargin) / Tiers[0].spacing + 2));

// A tussock's point on the chart, from its cell.
const TussockGLSL = `
// A hash of a cell and a salt to [0, 1).
float cellHash(ivec2 c, int salt) {
  uint h = uint(c.x) * 0x27d4eb2du ^ uint(c.y) * 0x165667b1u ^ uint(salt) * 0x9e3779b9u;
  h ^= h >> 15; h *= 0x85ebca6bu; h ^= h >> 13; h *= 0xc2b2ae35u; h ^= h >> 16;
  return float(h) / 4294967296.0;
}
// A jittered point in its cell.
vec2 tussockAt(ivec2 id) {
  return (vec2(id) + 0.15 + 0.7 * vec2(cellHash(id, 1), cellHash(id, 2))) * ${Tiers[0].spacing.toFixed(2)};
}
// The ground at chart point w (above 'offset' on the sphere, 'up' there), as the terrain's mesh draws it (its heights
// worked out ahead: TerrainHeights; or else the noise): its height, and its rise a metre along the chart's axes.
float tussockGround(vec2 w, vec3 offset, vec3 up, out vec2 rise) {
  vec4 ground;
  if (groundAt(w, ground, rise))
    return ground.x;
  TerrainBroad broad = terrainBroad(u_anchorBase, u_anchorFraction + offset, 1.0);
  float land = landAtWith(broad, w, 1.0, offset, up);
  vec3 o, u;
  rise = vec2(landAtWith(broad, w + vec2(1.0, 0.0), 1.0, o, u) - land, landAtWith(broad, w + vec2(0.0, 1.0), 1.0, o, u) - land);
  return land;
}`;

/**
 * The ground under each tussock round the player, worked out when the
 * player's cell or the land's heights change, not in every vertex of
 * every blade (it was a third of what the blades cost a phone): a texel a
 * cell (the cell's indices, wrapped), its land height and rise.
 */
const placedFragmentShader = `#version 300 es
precision highp float;
precision highp int;
uniform ivec2 u_firstCell;   // the cell at the least indices of those round the player
out vec4 outPlaced;
${ChartGLSL}
${HeightsGLSL}
${TussockGLSL}
void main() {
  ivec2 id = u_firstCell + ((ivec2(gl_FragCoord.xy) - u_firstCell) & ${PlacedCells - 1});
  vec2 w = tussockAt(id);
  vec3 offset, up;
  surfaceFromChart(w, offset, up);
  vec2 rise;
  float land = tussockGround(w, offset, up, rise);
  outPlaced = vec4(land, rise, 1.0);
}`;
/** Texels a vertex in the built blades' textures (builtFragmentShader). */
const BuiltTexels = 5;
/**
 * The blades as built, once: each vertex of each blade of every variant (a
 * row a blade, as the organs' texture; BuiltTexels texels a vertex of its
 * grid), all that Verdant's blade walk (bladeVertex: step by step from the
 * blade's foot up to the vertex's row) and its organ's inputs come to. The
 * tussocks' vertex shader reads these instead of walking each blade again
 * for every vertex of it, every frame; a texture for each level of detail
 * (its grid).
 */
const builtFragmentShader = `#version 300 es
precision highp float;
precision highp int;
uniform int u_rows, u_cols;
out vec4 outBuilt;
${BladeGLSL}
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy);
  int blade = at.y, vertex = at.x / ${BuiltTexels}, part = at.x - vertex * ${BuiltTexels};
  organRow = 0;
  vec4 r0 = organ(blade, 0), r1 = organ(blade, 1), r2 = organ(blade, 2), r3 = organ(blade, 3), r4 = organ(blade, 4), r5 = organ(blade, 5),
    r6 = organ(blade, 6), r8 = organ(blade, 8), r9 = organ(blade, 9), r10 = organ(blade, 10);
  vec3 bladeBase = r0.xyz + vec3(r0.w, r1.xy);
  float len = r3.x + r3.y;
  int s = vertex / u_cols, c = vertex - s * u_cols;
  vec3 position, bladeNormal, spring, summer, autumn; float along;
  bladeVertex(bladeBase, vec3(r1.zw, r2.x), r2.yzw, len, len * r3.z * 0.5, r3.w, r4.x, r4.y, r4.z, r6.x, r4.w,
    r8.xyz, vec3(r8.w, r9.xy), vec3(r9.zw, r10.x), u_rows, u_cols, s, c, position, bladeNormal, spring, summer, autumn, along);
  // (With the wind's sway, flutter and phase, and the shade among the blades, as the tussocks' shader takes them.)
  outBuilt = part == 0 ? vec4(position, along) : part == 1 ? vec4(bladeNormal, clamp(r5.w, 0.22, 1.0))
    : part == 2 ? vec4(spring, r5.x) : part == 3 ? vec4(summer, clamp(r5.y + along * 0.5, 0.0, 1.0)) : vec4(autumn, r5.z);
}`;

const placedVertexShader = `#version 300 es
void main() {
  vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  gl_Position = vec4(p, 0.0, 1.0);
}`;

const vertexShader = `#version 300 es
precision highp float;
precision highp int;
// Each tussock's cell (stepping once a tussock's blades): its offset from the player's cell.
layout (location = 5) in vec2 a_cell;
uniform vec2 u_playerCell;
uniform float u_grassTop;            // how high the grass grows round here, metres (Woods' GrassTopAt)
uniform int u_level;                // the detail drawn (Levels): tussocks at another are left out
uniform vec2 u_levelUntil;          // where the first two levels end, metres

// The variants' blades (Verdant's BladeOrganSets): each blade's numbers, ${OrganTexels} texels
// a blade, a row of the texture a blade, each variant's rows after the last's; and the shape they share.
uniform int u_tussockBlades;        // instances a tussock: the most blades of any variant
uniform ivec4 u_variantBlades;      // each variant's blades
uniform ivec4 u_variantRow;         // each variant's first row
uniform int u_rows, u_cols;         // the grid drawn (Levels)

uniform mat4 u_viewProjection;      // camera-relative
uniform vec3 u_aroundFromCamera;    // the player (ship or on foot): the grass is round them
uniform vec3 u_shipFromCamera;      // the player's ship: its downdraft flattens the grass...
uniform float u_downdraft;          // ... while it flies (0 or 1)
uniform float u_time;
uniform float u_wind;
uniform vec4 u_fade;                // this tier's inner distance and band, outer distance and band
uniform float u_herbClear[${MaxHerbs}];        // how far round each species of small plant (at size 1) the grass gives way, metres (Herbs)

out vec3 v_normal;
out vec3 v_color;
out float v_ao;
out vec3 v_fromCamera;
out float v_height;   // up the blade: 0 at the root, 1 at a tall blade's tip
out float v_hue;      // this tussock's own: greener (0) to yellower (1)

${LogDepthGLSL}
${SeasonColourGLSL}
${ChartGLSL}
${HeightsGLSL}
${OpenMapGLSL}
${BladeGLSL}
${HerbCellGLSL}
${TussockGLSL}
uniform highp sampler2D u_placed;   // the ground under each tussock (placedFragmentShader), if it's there
uniform bool u_placedReady;
uniform highp sampler2D u_built;    // the blades as built, for this level's grid (builtFragmentShader), if they're there
uniform bool u_builtReady;

// Nothing drawn for this vertex (outside the view).
void leaveOut() {
  gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
}

void main() {
  // The tussock: a jittered point in its cell, on the ground as the
  // terrain's mesh draws it (its heights worked out ahead: TerrainHeights;
  // or else the noise), if the ground there is grass.
  vec2 cell = u_playerCell + a_cell;
  ivec2 id = ivec2(cell);
  vec2 w = tussockAt(id);
  vec3 offset, up;
  surfaceFromChart(w, offset, up);
  float land;
  vec2 rise;
  if (u_placedReady) {
    vec4 placed = texelFetch(u_placed, id & ${PlacedCells - 1}, 0);
    land = placed.x;
    rise = placed.yz;
  } else
    land = tussockGround(w, offset, up, rise);
  // Grass where the terrain is green (see GrassDetailGLSL's grassy): above
  // the beach, below the snow, and not so steep it's rock (a rise of 1.1 m
  // a metre: 1 - normal's up part about 0.36).
  if (land < ${(SeaLevel + 2.5).toFixed(1)} || land > u_grassTop || length(rise) > 1.1 || cellHash(id, 9) >= grassShareAt(w)) {
    leaveOut();
    return;
  }
  vec3 base = u_anchorFromCamera + offset + up * land;
  float distance = length(base - u_aroundFromCamera);
  // Within its tier's edges only: each tussock goes (and comes) at once, at
  // its own place in the band (a number from its yaw, so the next tier's
  // arrive where this one's leave), as the cards beyond come and go.
  float yaw = cellHash(id, 3) * PI * 2.0;
  float order = fract(yaw * 0.1591549 * 13.0);
  if (distance > u_fade.z - u_fade.w * order || (u_fade.x > 0.0 && distance < u_fade.x + u_fade.y * order)) {
    leaveOut();
    return;
  }
  // Its blades' detail by its distance (Levels), each tussock at its own place within a metre of each step.
  float near = distance + cellHash(id, 7) - 0.5;
  int level = near > u_levelUntil.x ? (near > u_levelUntil.y ? 2 : 1) : 0;
  int variant = min(int(cellHash(id, 6) * ${VariantsPerTier.toFixed(1)}), ${VariantsPerTier - 1});
  // The blade (this tussock's gl_InstanceID % u_tussockBlades), and the vertex's row and column on its grid.
  int blade = gl_InstanceID % u_tussockBlades;
  if (level != u_level || blade >= u_variantBlades[variant]) {
    leaveOut();
    return;
  }
  organRow = u_variantRow[variant];
  vec3 position, bladeNormal, spring, summer, autumn, wind; float along, ao;
  if (u_builtReady) {
    ivec2 at = ivec2(gl_VertexID * ${BuiltTexels}, organRow + blade);
    vec4 b0 = texelFetch(u_built, at, 0), b1 = texelFetch(u_built, at + ivec2(1, 0), 0), b2 = texelFetch(u_built, at + ivec2(2, 0), 0),
      b3 = texelFetch(u_built, at + ivec2(3, 0), 0), b4 = texelFetch(u_built, at + ivec2(4, 0), 0);
    position = b0.xyz; along = b0.w;
    bladeNormal = b1.xyz; ao = b1.w;
    spring = b2.rgb; summer = b3.rgb; autumn = b4.rgb;
    wind = vec3(b2.w, b3.w, b4.w);
  } else {
    vec4 r0 = organ(blade, 0), r1 = organ(blade, 1), r2 = organ(blade, 2), r3 = organ(blade, 3), r4 = organ(blade, 4), r5 = organ(blade, 5),
      r6 = organ(blade, 6), r8 = organ(blade, 8), r9 = organ(blade, 9), r10 = organ(blade, 10);
    // (each input a + b x, at x = 1)
    vec3 bladeBase = r0.xyz + vec3(r0.w, r1.xy);
    float len = r3.x + r3.y;
    int s = gl_VertexID / u_cols, c = gl_VertexID - s * u_cols;
    bladeVertex(bladeBase, vec3(r1.zw, r2.x), r2.yzw, len, len * r3.z * 0.5, r3.w, r4.x, r4.y, r4.z, r6.x, r4.w,
      r8.xyz, vec3(r8.w, r9.xy), vec3(r9.zw, r10.x), u_rows, u_cols, s, c, position, bladeNormal, spring, summer, autumn, along);
    // Verdant's wind: the blade's sway and phase, and flutter rising along it.
    wind = vec3(r5.x, clamp(r5.y + along * 0.5, 0.0, 1.0), r5.z);
    ao = clamp(r5.w, 0.22, 1.0);
  }

  float scale = mix(${Tiers[0].scale[0].toFixed(2)}, ${Tiers[0].scale[1].toFixed(2)}, cellHash(id, 4));
  float tint = 0.85 + 0.3 * cellHash(id, 5);
  // The slope as a vector along the ground: the rise per metre in any direction is its dot with that direction.
  vec3 slope = u_chart[0] * rise.x + u_chart[1] * rise.y;

  // Room for the small plant in its cell of their grid, if there's one (Herbs): the tussocks round it shrink away.
  vec2 herbAt;
  float herbSize;
  int herb = herbIn(ivec2(floor(w / ${HerbSpacing.toFixed(2)})), herbAt, herbSize);
  if (herb >= 0)
    scale *= smoothstep(0.55, 1.0, length(w - herbAt) / (u_herbClear[herb] * herbSize));

  // The tussock's frame: up, and the chart's X turned by its yaw about up.
  vec3 x0 = normalize(u_chart[0] - up * dot(u_chart[0], up));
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
  vec3 world = base + (tx * p.x + up * p.y + tz * p.z) * scale + up * dot(slope, across);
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
  v_color = seasonColour(spring, summer, autumn) * tint;
  v_ao = ao;
  v_height = clamp(position.y / ${(BladeLength * 0.8).toFixed(3)}, 0.0, 1.0);
  v_hue = fract(tint * 37.0);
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
${DisplayGLSL}
uniform vec3 u_moonDirection;
uniform vec3 u_moonColor;
uniform vec3 u_seasonTint;   // the grass's colour now over its colour as grown, on average (GrassRenderer.SeasonTint)
uniform vec3 u_climateTint;  // the region's in the season (TerrainNoise.ClimateTintNow), as the land round about
out vec4 outColor;
${LocalLightsGLSL}
void main() {
  // Blades are thin: lit from either side, and glowing when the sun's behind them.
  vec3 n = normalize(gl_FrontFacing ? v_normal : -v_normal);
  vec3 toEye = normalize(-v_fromCamera);
  // Down among the tussock the other blades hide much of the sun, as of the
  // sky (v_ao): the roots in shade, the tips in the open. And the ship's shadow.
  float open = mix(0.3, 1.0, smoothstep(0.0, 0.7, v_height)) * shipShadow(v_fromCamera, u_toSun);
  float direct = max(dot(n, u_toSun), 0.0) * open;
  // The sun through a blade: brightest straight behind it, the light
  // through the leaf yellower and stronger at the thin tips than at the
  // thick base, and none when the sun's below the horizon.
  float behind = max(dot(-toEye, u_toSun), 0.0);
  float through = (pow(behind, 3.0) * 0.55 + behind * 0.12) * open * mix(0.5, 1.0, v_height);
  vec3 light = u_ambient * (0.45 + 0.55 * v_ao) + u_sunColor * direct + u_sunColor * vec3(1.05, 1.1, 0.6) * through
    + u_moonColor * max(dot(n, -u_moonDirection), 0.0) * 0.5;
  if (u_engineLight.r > 0.0)
    light += engineLightBothSides(v_fromCamera, n);
  // Dark, shaded roots; light tips, from fresh green to straw, so tussocks
  // stand out against the ground they grow from.
  // (The blades' own colours follow the season; the tips' highlight, the season on average.)
  vec3 tip = mix(vec3(0.42, 0.62, 0.22), vec3(0.68, 0.66, 0.30), v_hue) * u_seasonTint;
  vec3 color = mix(v_color * 0.55, mix(v_color * 1.15, tip, 0.55), smoothstep(0.0, 0.85, v_height));
  outColor = vec4(display(albedo(color * u_climateTint) * light), 1.0);
}`;

export default class GrassRenderer {
  private readonly gl: WebGL2RenderingContext;
  private readonly program: WebGLProgram;
  private readonly uniforms: Record<string, WebGLUniformLocation | null>;
  /** Each variant's blades (Verdant's organ set), once the worker has grown them. */
  private readonly variants: { set: BladeOrganSet }[] = [];
  /** All the variants' blades, a row a blade, each variant's after the last's (see uploadOrgans). */
  private organs: WebGLTexture | null = null;
  /** Instances a tussock: the most blades of any variant (a variant with fewer leaves the rest out). */
  private tussockBlades = 0;
  /**
   * Per level of detail: the cells round the player's it's drawn for (its
   * band of distances, LevelMargin either side; i, j pairs), wedge by wedge
   * round the player (see Sectors), nearest first in each; and a vertex
   * array of them (a step a tussock's blades) and its grid's triangles (as
   * Verdant's: each cell (a, a + 1, b), (a + 1, b + 1, b)).
   */
  private readonly levels = Levels.map((level, l) => ({
    offsets: SectorOffsets(Tiers[0].spacing, l ? Math.max(0, Levels[l - 1].until - LevelMargin) : 0, Math.min(Tiers[0].outer, level.until + LevelMargin)),
    vao: null as WebGLVertexArrayObject | null, cells: null as WebGLBuffer | null, indices: null as WebGLBuffer | null,
    indexCount: GridIndices(level.rows, level.cols).length,
  }));
  /** Whether the tussocks are grown and uploaded. */
  private get ready() {
    return this.variants.length === VariantsPerTier;
  }
  /** Scratch: which wedges are on screen, for the level being drawn. */
  private readonly visibleSectors = new Uint8Array(Sectors);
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
  /** Sets up the shader for the variants' blades: their texture, how many each has, and the shape they share (the same settings, but for the seed). */
  private useBlades() {
    const { gl, uniforms: u } = this, b = this.variants[0].set.blade;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.organs);
    gl.uniform1i(u.u_organs, 0);
    gl.uniform1i(u.u_tussockBlades, this.tussockBlades);
    const counts = this.variants.map((v) => v.set.organCount);
    gl.uniform4i(u.u_variantBlades, counts[0], counts[1], counts[2], counts[3]);
    gl.uniform4i(u.u_variantRow, 0, counts[0], counts[0] + counts[1], counts[0] + counts[1] + counts[2]);
    SetBladeShape(gl, u, b);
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
  /** How much of the ground is grass round the player (OpenMap): the tussocks and cards grown, of all there'd be. */
  private readonly openMap: OpenMap;
  /** The grass's share of the ground round the player, under the trees' crowns too (OpenMap): for the terrain's ground under it. */
  get GrassMap() {
    return this.openMap;
  }

  /** Works out SeasonTint for `season` (DayNight.Season), every frame, before anything grassy is drawn. */
  UpdateSeason(season: number) {
    const mean = this.meanColours;
    if (!mean)
      return;
    const now = [0, 1, 2].map((c) => ColourAt(mean, 0, c, season, this.seasonKeys));
    const grown = [0, 1, 2].map((c) => ColourAt(mean, 0, c, GrowSeason, this.seasonKeys));
    for (let c = 0; c < 3; c++)
      this.SeasonTint[c] = now[c] / Math.max(1e-4, grown[c]);
  }

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.program = CreateShaderProgram(gl, vertexShader, fragmentShader);
    this.cards = new GrassCards(gl);
    this.openMap = new OpenMap(gl);
    this.uniforms = UniformsOf(gl, this.program, ['u_viewProjection', 'u_aroundFromCamera', 'u_shipFromCamera', 'u_downdraft', 'u_time', 'u_wind', 'u_fade',
      'u_logDepthFar', 'u_toSun', 'u_sunColor', 'u_ambient', 'u_scotopic', 'u_moonDirection', 'u_moonColor', 'u_seasonTint', 'u_season', 'u_seasonKeys', 'u_climateTint', 'u_grassTop', ...OpenMap.UniformNames, ...LocalLightsUniforms,
      'u_herbs', 'u_herbClear', 'u_playerCell', 'u_level', 'u_levelUntil', 'u_tussockBlades', 'u_variantBlades', 'u_variantRow', 'u_rows', 'u_cols', ...BladeUniformNames,
      ...ChartUniformNames, ...TerrainHeights.UniformNames, 'u_placed', 'u_placedReady', 'u_built', 'u_builtReady']);
    if (gl.getExtension('EXT_color_buffer_float')) {
      const texture = gl.createTexture()!, framebuffer = gl.createFramebuffer()!;
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, PlacedCells, PlacedCells);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      const program = CreateShaderProgram(gl, placedVertexShader, placedFragmentShader);
      this.placed = { texture, framebuffer, program, vao: gl.createVertexArray()!, uniforms: UniformsOf(gl, program, ['u_firstCell', ...ChartUniformNames, ...TerrainHeights.UniformNames]) as Record<string, WebGLUniformLocation>, key: '' };
    }
  }

  /** The blades as built (builtFragmentShader), a texture for each of Levels; null until they're grown, or without float render targets. */
  private built: WebGLTexture[] | null = null;
  /** Builds them (once the blades are grown; from Prepare, before the frame's drawing). */
  private build() {
    const { gl } = this, b = this.variants[0]?.set.blade;
    if (this.built || !this.placed || !this.organs || !b)
      return;
    const blades = this.variants.reduce((n, v) => n + v.set.organCount, 0);
    const program = CreateShaderProgram(gl, placedVertexShader, builtFragmentShader);
    const u = UniformsOf(gl, program, ['u_rows', 'u_cols', ...BladeUniformNames]);
    const framebuffer = gl.createFramebuffer()!;
    const blend = gl.isEnabled(gl.BLEND), scissor = gl.isEnabled(gl.SCISSOR_TEST), depth = gl.isEnabled(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(program);
    gl.bindVertexArray(this.placed.vao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.organs);
    gl.uniform1i(u.u_organs, 0);
    SetBladeShape(gl, u, b);
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    this.built = Levels.map((level) => {
      const width = (level.rows + 1) * level.cols * BuiltTexels;
      const texture = gl.createTexture()!;
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, width, blades);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.activeTexture(gl.TEXTURE0);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
      gl.viewport(0, 0, width, blades);
      gl.uniform1i(u.u_rows, level.rows);
      gl.uniform1i(u.u_cols, level.cols);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return texture;
    });
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, null, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(framebuffer);
    gl.deleteProgram(program);
    gl.bindVertexArray(null);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    if (blend)
      gl.enable(gl.BLEND);
    if (scissor)
      gl.enable(gl.SCISSOR_TEST);
    if (depth)
      gl.enable(gl.DEPTH_TEST);
  }

  /** The ground under each tussock (placedFragmentShader): its texture and what fills it, and what it holds now (the player's cell, the chart, the heights: `key`). Null without float render targets. */
  private placed: { texture: WebGLTexture, framebuffer: WebGLFramebuffer, program: WebGLProgram, vao: WebGLVertexArrayObject, uniforms: Record<string, WebGLUniformLocation>, key: string } | null = null;

  /** The player's cell on the chart. */
  private playerCell(around: ReadonlyVec3, chart: { Anchor: ReadonlyVec3, AxisX: ReadonlyVec3, AxisZ: ReadonlyVec3 }): [number, number] {
    const fromCentre = vec3.sub(Position(), around, Centre);
    const along = vec3.dot(fromCentre, chart.Anchor);
    return [Math.round(Radius * vec3.dot(fromCentre, chart.AxisX) / along / Tiers[0].spacing), Math.round(Radius * vec3.dot(fromCentre, chart.AxisZ) / along / Tiers[0].spacing)];
  }

  /** What the tussocks' ground is worked out from: `placed.key` when it's up to date. */
  private placedKey(cell: readonly number[], chart: { Version: number, Heights?: TerrainHeights }) {
    return chart.Heights?.Ready ? `${cell[0]} ${cell[1]} ${chart.Version} ${chart.Heights.Stamp}` : '';
  }

  /** Works out the ground under the tussocks round the player's cell again, if it's changed. Binds the default framebuffer and the whole canvas's viewport after. */
  private place(eye: ReadonlyVec3, chart: { Anchor: ReadonlyVec3, AxisX: ReadonlyVec3, AxisZ: ReadonlyVec3, Version: number, Heights?: TerrainHeights }, around: ReadonlyVec3) {
    const { gl, placed } = this;
    if (!placed)
      return;
    const cell = this.playerCell(around, chart), key = this.placedKey(cell, chart);
    if (!key || placed.key === key)
      return;
    const blend = gl.isEnabled(gl.BLEND), scissor = gl.isEnabled(gl.SCISSOR_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, placed.framebuffer);
    gl.viewport(0, 0, PlacedCells, PlacedCells);
    gl.disable(gl.BLEND);   // (float targets can't blend without EXT_float_blend)
    gl.disable(gl.SCISSOR_TEST);
    gl.useProgram(placed.program);
    gl.bindVertexArray(placed.vao);
    SetChartUniforms(gl, placed.uniforms, eye, chart);
    chart.Heights!.Bind(placed.uniforms, 2);
    gl.uniform2i(placed.uniforms.u_firstCell, cell[0] - PlacedCells / 2, cell[1] - PlacedCells / 2);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    if (blend)
      gl.enable(gl.BLEND);
    if (scissor)
      gl.enable(gl.SCISSOR_TEST);
    placed.key = key;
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
      const tier = Tiers[0];
      const settings = (v: number) => WithSettings(Plants.grass, {
        seed: 1000 + v * 17,
        habit: { basalCrownRadiusM: 0.08 },
        environment: { season01: GrowSeason },
        inflorescence: { layout: 'None' },
        orders: [{ leaf: { sizeM: BladeLength, leafDensity: tier.density, laminaAspect: tier.aspect, bladeArch: tier.arch } }],
      });
      const plants = await Promise.all(Array.from({ length: VariantsPerTier }, (_, v) => Verdant.Generate(settings(v))));
      this.seasonKeys = plants[0].seasonKeys;
      const sets = plants.map((plant) => {
        const set = plant.organSets.find((set): set is BladeOrganSet => set.kind === 'blade');
        if (!set)
          throw new Error('no blades');
        return set;
      });
      // Drawn in the season they were grown for, tinted for the season it
      // is (UpdateSeason): by how their average colour moves from one to the other.
      this.meanColours = MeanBladeColours(sets);
      this.uploadGrids();
      this.organs = UploadBlades(this.gl, sets);
      this.tussockBlades = Math.max(...sets.map((set) => set.organCount));
      this.variants.push(...sets.map((set) => ({ set })));
      // The cards' pictures, of clumps of these tussocks (rendered in
      // Prepare, for the season, and again as it changes).
      const tint = vec3.create();
      this.cards.SetTussocks({ organs: this.organs, counts: sets.map((set) => set.organCount), blade: sets[0].blade, rows: Levels[0].rows, cols: Levels[0].cols },
        BladeLength * 0.8, tier.scale, this.seasonKeys, (season) => {
        for (let c = 0; c < 3; c++)
          tint[c] = ColourAt(this.meanColours!, 0, c, season, this.seasonKeys) / Math.max(1e-4, ColourAt(this.meanColours!, 0, c, GrowSeason, this.seasonKeys));
        return tint;
      });
    })().catch((e) => console.warn('Grass:', e));
  }

  /** Each level's grid of triangles, and its vertex array: its cells (a step a tussock's blades) and grid. */
  private uploadGrids() {
    const { gl } = this;
    this.levels.forEach((level, l) => {
      level.vao = CreateVertexArray(gl);
      gl.bindVertexArray(level.vao);
      level.cells = CreateBuffer(gl);
      gl.bindBuffer(gl.ARRAY_BUFFER, level.cells);
      gl.bufferData(gl.ARRAY_BUFFER, level.offsets.cells, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(5);
      level.indices = CreateBuffer(gl);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, level.indices);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, GridIndices(Levels[l].rows, Levels[l].cols), gl.STATIC_DRAW);
      gl.bindVertexArray(null);
      gl.bindBuffer(gl.ARRAY_BUFFER, null);
    });
  }

  /**
   * Starts growing the tussocks (the first time grass could be seen), and
   * renders the cards' pictures for the season: before the frame's drawing
   * begins (see Game.PrepareDraw). (The tussocks themselves are placed on
   * the GPU as they're drawn.) `stand`: the trees round the player, the
   * grass thinning under their crowns (OpenMap).
   */
  Prepare(around: ReadonlyVec3, season: number, eye: ReadonlyVec3, chart: { Anchor: ReadonlyVec3, AxisX: ReadonlyVec3, AxisZ: ReadonlyVec3, Version: number, Heights?: TerrainHeights }, stand: Stand) {
    if (HeightAboveGround(around) > MaxHeight)
      return;
    this.startGrowing();
    this.openMap.Update(eye, chart, around, stand, season);
    if (this.ready) {
      this.cards.FollowSeason(season);
      this.build();
      if (HeightAboveGround(around) <= Tiers[0].outer)
        this.place(eye, chart, around);
    }
  }

  /**
   * Draws the tussocks round `around` (the player: world position, doubles),
   * as gathered by Prepare this frame, with the depth test on.
   * @param viewProjection Camera-relative (the camera at `eye`).
   * @param herbs The small plants among the grass, which it gives way to (HerbRenderer's Texture and Clear).
   */
  Draw(viewProjection: ReadonlyMat4, eye: ReadonlyVec3, chart: { Anchor: ReadonlyVec3, AxisX: ReadonlyVec3, AxisZ: ReadonlyVec3, Version: number, Heights?: TerrainHeights },
    around: ReadonlyVec3, shipPosition: ReadonlyVec3, downdraft: number, dayNight: DayNight, logDepthFar: number, deltaTime: number, local: LocalLights,
    herbs: { Texture: WebGLTexture, Clear: Float32Array }) {
    if (HeightAboveGround(around) > MaxHeight || !this.ready)
      return;
    const { gl, uniforms: u } = this;
    this.time += deltaTime;
    const height = HeightAboveGround(around);
    const tier = Tiers[0];

    const cell = this.playerCell(around, chart);

    gl.useProgram(this.program);
    gl.disable(gl.CULL_FACE);
    gl.uniformMatrix4fv(u.u_viewProjection, false, viewProjection);
    SetChartUniforms(gl, u as Record<string, WebGLUniformLocation>, eye, chart);
    chart.Heights?.Bind(u, 2);
    gl.uniform2f(u.u_playerCell, cell[0], cell[1]);
    gl.uniform2f(u.u_levelUntil, Levels[0].until, Levels[1].until);
    gl.uniform3f(u.u_aroundFromCamera, around[0] - eye[0], around[1] - eye[1], around[2] - eye[2]);
    gl.uniform3f(u.u_shipFromCamera, shipPosition[0] - eye[0], shipPosition[1] - eye[1], shipPosition[2] - eye[2]);
    gl.uniform1f(u.u_downdraft, downdraft);
    gl.uniform1f(u.u_time, this.time);
    gl.uniform1f(u.u_wind, 0.6);
    gl.uniform3fv(u.u_seasonTint, this.SeasonTint);
    gl.uniform3fv(u.u_climateTint, ClimateTintAt(around, this.SeasonTint));
    gl.uniform1f(u.u_grassTop, GrassTopAt(around));
    this.openMap.Bind(u, 5, 6);
    gl.uniform1f(u.u_season, dayNight.Season);
    gl.uniform4fv(u.u_seasonKeys, this.seasonKeys);
    gl.uniform1f(u.u_logDepthFar, logDepthFar);
    gl.uniform3fv(u.u_toSun, dayNight.ToSun);
    gl.uniform3fv(u.u_sunColor, dayNight.LitSun);
    gl.uniform3fv(u.u_ambient, dayNight.LitAmbient);
      gl.uniform1f(u.u_scotopic, dayNight.Scotopic);
    gl.uniform3fv(u.u_moonDirection, dayNight.MoonDirection);
    gl.uniform3fv(u.u_moonColor, dayNight.LitMoon);
    local.Set(gl, u, dayNight.Exposure / Math.PI);
    gl.uniform4f(u.u_fade, tier.inner, tier.innerBand, tier.outer, tier.outerBand);
    this.useBlades();
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, herbs.Texture);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(u.u_herbs, 1);
    gl.uniform1fv(u.u_herbClear, herbs.Clear);
    // (The tussocks' ground, if Prepare worked it out for this cell and these heights.)
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, this.placed?.texture ?? null);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(u.u_placed, 3);
    gl.uniform1i(u.u_placedReady, this.placed && this.placed.key === this.placedKey(cell, chart) && this.placed.key ? 1 : 0);
    this.TrianglesDrawn = 0;
    if (height <= tier.outer)
      this.levels.forEach((level, l) => {
        gl.uniform1i(u.u_level, l);
        gl.uniform1i(u.u_rows, Levels[l].rows);
        gl.uniform1i(u.u_cols, Levels[l].cols);
        gl.activeTexture(gl.TEXTURE4);
        gl.bindTexture(gl.TEXTURE_2D, this.built ? this.built[l] : null);
        gl.activeTexture(gl.TEXTURE0);
        gl.uniform1i(u.u_built, 4);
        gl.uniform1i(u.u_builtReady, this.built ? 1 : 0);
        const inner = l ? Levels[l - 1].until - LevelMargin : 0, outer = Math.min(tier.outer, Levels[l].until + LevelMargin);
        const visible = FindVisibleSectors(this.visibleSectors, viewProjection, Math.max(0, inner), outer, around, eye, chart);
        gl.bindVertexArray(level.vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, level.cells);
        // Runs of wedges on screen, each drawn from its place in the cells' buffer.
        const counts = level.offsets.counts;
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
            gl.vertexAttribPointer(5, 2, gl.SHORT, false, 4, first * 4);
            gl.vertexAttribDivisor(5, this.tussockBlades);
            gl.drawElementsInstanced(gl.TRIANGLES, level.indexCount, gl.UNSIGNED_SHORT, 0, count * this.tussockBlades);
            this.TrianglesDrawn += count * this.tussockBlades * level.indexCount / 3;
          }
          first += count;
        }
      });
    gl.bindVertexArray(null);
    gl.enable(gl.CULL_FACE);
    // Then the cards: behind the near tussocks, so drawn after them.
    this.cards.Draw(viewProjection, eye, chart, around, dayNight, logDepthFar, deltaTime, 0.6, this.SeasonTint, this.openMap);
  }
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
