import { ShadeDisplayGLSL, ShadeMost, ShadePrecision } from "../Display";
import { mat4, vec3, type ReadonlyMat4, type ReadonlyVec3 } from "gl-matrix";
import CreateShaderProgram from "../../utils/CreateShaderProgram";
import GetUniformLocation from "../../utils/GetUniformLocation";
import { AtmosphereGLSL } from "../Atmosphere";
import { CreateCardAtlas, NextFrame } from "../CardAtlas";
import { MipCardAtlas } from "../CardMipsGpu";
import type DayNight from "../DayNight";
import { FindVisibleSectors, SectorOffsets, Sectors } from "../grass/Sectors";
import { Centre, EarthHeightAboveGround as HeightAboveGround, Position, Radius } from "../Planet";
import { ChartGLSL, ChartUniformNames, LogDepthGLSL, SetChartUniforms } from "../TerrainRenderer";
import TerrainHeights, { HeightsGLSL } from "../TerrainHeights";
import TreeWorkerUrl from "./TreeWorker.ts?worker";
import Verdant, { PlantBuffers, WithSettings } from "../../verdant/VerdantGenerator";
import { Plants } from "../../verdant/Plants";
import { GrowSeason } from "../../verdant/Season";
import { Slots, SubPixel, TreeInstanceGLSL, type DetailedReply, type TreeMesh, type TreeReply, type TreeRequest, type TreeTemplate } from "./TreeTypes";
import { ReleaseTree, ReleaseTreeTemplates, TreePieces, TubeInputGLSL, TubeUniformsOf, UploadTree, UploadTreeTemplates } from "./TreeDraw";
import { RootsAsGrownGLSL, TubeVertexGLSL } from "./Tubes";
import { BedrockGLSL, KindsGLSL, KindUniformNames, KindUniforms, SeasonSteps, SiteGLSL, SlopeDetail, SlopeSpan, SteepRise, TreeSpacing, WoodsOf, InRange } from "./Woods";
import { Flora } from "./Flora";
import NearTrees from "./NearTrees";
import { DrawCutOut, UniformsOf, type CutOutPass } from "../CutOut";
import { FallenLeaves, NearFade, Settings, TreeDetailFactor, TreePictures } from "../Settings";
import { LitterOf, LitterTexelM } from "./Litter";
import type { ParamsPatch } from "../../verdant/package/Verdant";

/**
 * Forests, as cards: each tree a single quad facing the camera, showing a
 * picture of a real Verdant tree, as the grass's far meadow is drawn
 * (GrassCards).
 *
 * - The trees are grown by Verdant (in its worker: VerdantGenerator) and
 *   prepared on ours (TreeWorker), lighter than Verdant's
 *   presets (fewer branch orders and branches, coarse leaves: they're a few
 *   pixels in the pictures), then rendered once into an atlas of views
 *   spread over the hemisphere above it (octahedral impostors: see Frames),
 *   three of which are blended on each card, so a tree keeps its shape
 *   from every side and from above.
 *   Only the species that grow round the player are grown (of all there
 *   are: Flora), one tree of each in a slot of the atlas, counted again as
 *   the player moves (takeCensus, growNext): one comes in when it's among
 *   the commonest there, in place of the one least wanted.
 *   Its mipmaps keep each tree's coverage (MipCardAtlas). A second atlas
 *   holds the crowns' normals, so the cards are lit by the real sun: the
 *   sunny side bright, the far side in shade.
 * - Where they grow is worked out on the GPU (placeVertexShader), as for
 *   the grass cards, but once per cell the player moves into, not every
 *   frame (written out with transform feedback, then read by the cards):
 *   a fixed grid of cells round the player, each cell's
 *   jittered spot on the terrain's chart, the land there (the terrain's own
 *   noise), and whether a tree stands there: not too steep, in woods with
 *   clearings (a slow noise), as thick as the site lets them be, the
 *   species by the site and what each tolerates of it (Woods). No CPU
 *   work per tree.
 * - Two rings on one grid: every tree nearby; further off, one tree in
 *   nine, grown to stand in for the rest (see Stride), out to 1.6 km. The
 *   same trees at the same places in both, so they hand over invisibly.
 * - Smooth silhouettes: with the canvas multisampled, alpha to coverage
 *   antialiases the cut-out leaves and crossfades pictures and fading
 *   trees (with a dither standing in where it isn't).
 * - Seen through the air (aerial perspective) like the terrain, so distant
 *   woods fade into the haze with it.
 * - Only wedges on screen are drawn (see Sectors).
 */


/** The step of the year (SeasonSteps) the trees' pictures are rendered for in `season` (DayNight.Season): its middle. */
const SeasonStep = (season: number) => (Math.floor(season * SeasonSteps) + 0.5) / SeasonSteps;

/**
 * Twig-cluster templates a tree's small branches are drawn from (Verdant's
 * habit.clusterTemplateCount, 32 unless set): each is two draws a whole
 * tree (its wood and its foliage) every frame, and a pine or spruce uses
 * every one it has.
 */
const ClusterTemplates = 8;
/** The point on the planet's surface (sea level) at (u, v) on the chart, in Planet's frame. */
function ChartPoint(chart: { Anchor: ReadonlyVec3, AxisX: ReadonlyVec3, AxisZ: ReadonlyVec3 }, u: number, v: number) {
  const d = [0, 1, 2].map((k) => chart.Anchor[k] * Radius + chart.AxisX[k] * u + chart.AxisZ[k] * v);
  const scale = Radius / Math.hypot(d[0], d[1], d[2]);
  return Position(Centre[0] + d[0] * scale, Centre[1] + d[1] * scale, Centre[2] + d[2] * scale);
}

/** A tree's settings at a detail (TreeDetailFactor): its branches times `factor`, its leaves' and needles' density by its square root. */
function AtDetail(params: ParamsPatch, factor: number): ParamsPatch {
  if (factor === 1)
    return params;
  const p = structuredClone(params) as { maxAxes?: number, orders?: ({ leaf?: { leafDensity?: number }, needles?: { perM?: number } } | null)[] };
  p.maxAxes = Math.max(200, Math.round((p.maxAxes ?? 3000) * factor));
  const first = p.orders?.[0] ?? (p.orders = [{}])[0]!;
  first.leaf = { ...first.leaf, leafDensity: (first.leaf?.leafDensity ?? 1) * Math.sqrt(factor) };
  p.orders!.forEach((order) => {
    if (order?.needles?.perM)
      order.needles.perM *= Math.sqrt(factor);
    if (order !== first && order?.leaf?.leafDensity)
      order.leaf.leafDensity *= Math.sqrt(factor);
  });
  return p as ParamsPatch;
}

/**
 * Each tree's pictures (octahedral impostors): Frames x Frames views spread
 * evenly over the hemisphere above it, from the horizon all round to
 * straight down from above (a hemi-octahedral map: see frameDirection). A
 * card shows the three views nearest the direction it's really seen from,
 * blended by how near each is, each lined up through the tree's centre
 * (see cardVertexShader), so a tree keeps its shape as the camera moves
 * round it or over it, with no turning and no switch between views.
 */
const Frames = 8;
/** The atlas: the trees (by slot) in a grid of blocks this many across (and as many rows as they need), each block Frames x Frames views. */
const AtlasBlocks = 4;
const AtlasColumns = AtlasBlocks * Frames, AtlasRows = Math.ceil(Slots / AtlasBlocks) * Frames;
/**
 * Each view's size, pixels: 128 (a 4,096-wide atlas, which nearly every GPU
 * takes, and two of them, colour and normals, about 90 MB with mipmaps),
 * else 64; mip levels down to 4 or 5 pixels.
 */
function CellPixelsFor(gl: WebGL2RenderingContext) {
  return gl.getParameter(gl.MAX_TEXTURE_SIZE) >= 128 * AtlasColumns ? 128 : 64;
}

/** The direction (tree frame: y up) that view (i, j) is taken from: the hemi-octahedral map, decoded. */
function FrameDirection(i: number, j: number): [number, number, number] {
  const ex = i / (Frames - 1) * 2 - 1, ey = j / (Frames - 1) * 2 - 1;
  const tx = (ex + ey) / 2, tz = (ex - ey) / 2;
  const y = Math.max(1 - Math.abs(tx) - Math.abs(tz), 0);
  const length = Math.hypot(tx, y, tz);
  return [tx / length, y / length, tz / length];
}

/** The same, and finding the views round a direction, in GLSL. */
const FramesGLSL = `
const float Frames = ${Frames.toFixed(1)};
vec3 frameDirection(vec2 cell) {
  vec2 e = cell / (Frames - 1.0) * 2.0 - 1.0;
  vec2 t = vec2(e.x + e.y, e.x - e.y) * 0.5;
  return normalize(vec3(t.x, max(1.0 - abs(t.x) - abs(t.y), 0.0), t.y));
}
// A view's picture axes: right and up across it, as it was taken (mat4.lookAt with y up).
void frameAxes(vec3 d, out vec3 right, out vec3 up) {
  right = normalize(vec3(d.z, 0.0, -d.x));
  up = cross(d, right);
}
// Where direction d (y up; below the horizon counts as on it) falls among
// the views: the corner of its grid square, and how far across it.
vec2 frameGrid(vec3 d, out vec2 base) {
  d.y = max(d.y, 0.0);
  d /= abs(d.x) + abs(d.y) + abs(d.z);
  vec2 e = vec2(d.x + d.z, d.x - d.z);
  vec2 g = (e * 0.5 + 0.5) * (Frames - 1.0);
  base = clamp(floor(g), 0.0, Frames - 2.0);
  return g - base;
}
`;

/** Round the trees (transparent): dark foliage, so edges blend to it. */
const Background: [number, number, number] = [0.14, 0.24, 0.1];
/** Most triangles of trees drawn into the atlas in a frame, while baking the first trees as the game loads (more than SeasonBakeTriangles, with no trees to draw meanwhile; not so many a phone's frame takes long). */
const BakeTriangles = 500_000;
/** The same once there are trees on screen (a kind met later, or the pictures rendered again as the season moves on): taking longer, with the scene drawn meanwhile. */
const SeasonBakeTriangles = 250_000;
/** Samples a texel the trees' views are drawn with into their pictures (see bake). */
const BakeSamples = 4;
/** How far smaller (further) pictures close the gaps between leaves (see MipCardAtlas). */
const TreeFill = 0.85;
/** Round the trees in the normals' picture: facing the camera. */
const NormalBackground: [number, number, number] = [0.5, 0.5, 1];

/** Trees stand on a grid this many metres apart (one tree a cell, if the ground suits). */
export const FineSpacing = TreeSpacing;
/**
 * Beyond Handover metres, only one tree in Stride x Stride (the middle one
 * of each block) is drawn: across the HandoverBand before it, the others
 * leave one by one. Further off, those trees are drawn by the far ring, on
 * a grid Stride times as coarse: the same trees, at the same places, so
 * there's nothing to see when the rings hand over. Every tree is drawn at
 * its own size at every distance; the ones not drawn are the ground's
 * woods (the terrain's crowns: see DrawnReach). (Separate grids for near
 * and far, as before, swapped trees in and out at the hand-over distance:
 * popping, most visibly on ridges against the sky.)
 */
const Stride = 3, Handover = 450, HandoverBand = 120;
/** Each tree that leaves (handing over, or at the edge) shrinks away over this many metres. */
const LeaveBand = 30;

interface Ring {
  /** Grid cells' size, metres: FineSpacing times `stride`. */
  stride: number;
  /** Drawn from `inner` out to `outer` metres, fading out one by one over the last `outerBand`. */
  inner: number;
  outer: number;
  outerBand: number;
  /** Whether to work out the air between (it barely shows within a few hundred metres). */
  haze: boolean;
}
const Rings: Ring[] = [
  { stride: 1, inner: 0, outer: Handover, outerBand: 0, haze: false },
  { stride: Stride, inner: Handover, outer: 1600, outerBand: 350, haze: true },
];
/**
 * The trees are placed again (on the GPU: see placeVertexShader) only when
 * the player's moved into another square this many metres across (each
 * ring's grid lines up with it), over the ring's reach with PlaceSlack
 * more round it, so the trees round where the player is now are always
 * there; which are drawn goes by where the player really is. Placing
 * every few metres, the whole ring each time, cost a lot in flight.
 */
const PlaceStep = FineSpacing * Stride * 2, PlaceSlack = PlaceStep;
/** Cells placed a frame at most, when placing again as the player moves (a ring takes a few frames). */
const PlaceCellsPerFrame = 4096;

/** The species growing round the player are counted again each time the player's moved this far (metres): see takeCensus. */
const CensusStep = 250;
/** A species is grown only if it has this share of the trees round the player (a tree costs seconds to grow and megabytes to draw: not for a handful). */
const WorthGrowing = 0.003;
/** A species takes a slot from the one least wanted there, if that still grows round the player, only if it has this many times its share of the trees, and this much more. */
const ReplaceShare = 1.5, ReplaceLeast = 0.004;

/** Floats a tree's placement takes (see placeVertexShader): base, up, (size, slot, order, yaw), (chart point, land). */
const PlacementFloats = 13;

const bakeVertexShader = `#version 300 es
precision highp float;
layout (location = 0) in vec3 a_position;
layout (location = 1) in vec3 a_color;
layout (location = 2) in float a_ao;
uniform mat4 u_viewProjection;
uniform vec3 u_crownCentre;
uniform vec3 u_crownRadii;
out vec3 v_color;
out vec3 v_normal;
${TreeInstanceGLSL}
${TubeInputGLSL}
${TubeVertexGLSL}
${RootsAsGrownGLSL}
void main() {
  vec3 position, colour;
  float ao;
  vec4 bark;   // (pictures aren't lit by the surface)
  vec3 smoothNormal;
  if (u_tube == 1)
    tubeVertex(a_ring, gl_VertexID, position, smoothNormal, colour, ao, bark);
  else
    treeVertex(a_position, a_color, a_ao, position, colour, ao);
  // Unlit (the cards are lit when drawn), with Verdant's ambient occlusion:
  // the inside of the crown darker.
  v_color = colour * pow(0.45 + 0.55 * ao, 1.0 / 2.2);   // (shade the others cast: times the colour as light, which albedo() makes of it)
  // The crown's normal, not the leaf's: a leaf's own normal is mostly the
  // angle it happens to hang at; the crown's (an ellipsoid round it, its
  // surface normal at this point's direction) lights the tree as a rounded
  // mass, as it looks from a distance. In the tree's own frame, so the same
  // spot on the crown has the same normal in every view.
  // (Wood its own: round, as it's lit close up. With the crown's, a trunk
  // under its crown was lit as the crown's underside: about half as bright
  // as the same trunk in 3D beside it.)
  vec3 fromCentre = (position - u_crownCentre) / (u_crownRadii * u_crownRadii);
  v_normal = u_tube == 1 ? smoothNormal : normalize(fromCentre + vec3(0.0, 1e-4, 0.0));
  gl_Position = u_viewProjection * vec4(position, 1.0);
}`;

// Two pictures at once: colour, and the normal (in the tree's frame, 0..1).
const bakeFragmentShader = `#version 300 es
precision highp float;
in vec3 v_color;
in vec3 v_normal;
layout (location = 0) out vec4 outColor;
layout (location = 1) out vec4 outNormal;
void main() {
  outColor = vec4(v_color, 1.0);
  outNormal = vec4(normalize(v_normal) * 0.5 + 0.5, 1.0);
}`;

/**
 * Where the trees stand, worked out once per grid cell the player moves
 * into (not every frame: it's the costly part, the terrain's noise three
 * times a tree): one point per cell, written out with transform feedback.
 */
const placeVertexShader = `#version 300 es
precision highp float;
precision highp int;
layout (location = 1) in vec2 a_cell;     // the cell's offset from the player's (this ring's cells)
uniform vec2 u_playerCell;
uniform float u_stride;                   // this ring's cells, in fine cells (see Stride)
uniform vec2 u_detailCentre;              // where the terrain's detail is reckoned from: the same for both rings
out vec3 t_base;    // the tree's foot, from the anchor's surface point
out vec3 t_up;
out vec4 t_tree;    // size (0: no tree here), tree (its slot; + Slots if the far ring draws it too: see Stride), order (when it fades), yaw
out vec3 t_ground;  // its chart point, and the land's height there that its base stands on
${ChartGLSL}
${SiteGLSL}
${BedrockGLSL}
${KindsGLSL}

// The land's height at chart point w, a few metres from where 'broad' was
// worked out, without its detail finer than Woods' SlopeDetail: for the
// slope there (as PlaceTrees', which works out every height on its own).
float slopeLand(TerrainBroad broad, vec2 w) {
  vec3 offset, up;
  surfaceFromChart(w, offset, up);
  return terrainHeightWith(terrainBroadBeside(broad, u_anchorBase, u_anchorFraction + offset, ${SlopeDetail.toFixed(1)}), u_anchorBase, u_anchorFraction + offset, ${SlopeDetail.toFixed(1)});
}

void main() {
  gl_Position = vec4(0.0);
  t_base = vec3(0.0);
  t_up = vec3(0.0);
  t_tree = vec4(0.0);
  t_ground = vec3(0.0);
  // The fine cell this is (the far ring's cells are the middle of a block of them):
  // everything about a tree comes from it, so both rings agree.
  vec2 cell = (u_playerCell + a_cell) * u_stride + floor(u_stride / 2.0);
  ivec2 c = ivec2(cell);
  ivec2 inBlock = ((c % ${Stride}) + ${Stride}) % ${Stride};
  float drawnFar = inBlock == ivec2(${Math.floor(Stride / 2)}) ? ${Slots.toFixed(1)} : 0.0;
  vec2 w = (cell + 0.1 + 0.8 * vec2(cellHash(c, 1), cellHash(c, 2))) * ${FineSpacing.toFixed(1)};
  // Woods with clearings (see SiteGLSL: the terrain shades the floor under them).
  float woods = wooded(w);
  if (cellHash(c, 6) > woods)
    return;
  // At about the detail the terrain's mesh shows at that distance (so the
  // tree stands on it), coarser still for the slope.
  float detail = clamp(length(w - u_detailCentre) * 0.04, 1.0, 32.0);
  vec3 offset, up, o, u;
  surfaceFromChart(w, offset, up);
  float climate = climateAt(u_anchorBase, u_anchorFraction + offset, detail);
  TerrainBroad broad = terrainBroad(u_anchorBase, u_anchorFraction + offset, detail);
  float land = landAtWith(broad, w, detail, offset, up);
  // Too steep for a tree (Woods' SteepRise: the same ground whatever the detail here, as PlaceTrees)?
  float level = landAtWith(broad, w, ${SlopeDetail.toFixed(1)}, o, u);
  float rise = length(vec2(slopeLand(broad, w + vec2(${SlopeSpan.toFixed(1)}, 0.0)), slopeLand(broad, w + vec2(0.0, ${SlopeSpan.toFixed(1)}))) - level) / ${SlopeSpan.toFixed(1)};
  if (rise > ${SteepRise})
    return;
  // The site here, which species stands in this cell (its slot; none till it's grown) and how thick it stands there (see Woods).
  Site site = siteAt(up, land, climate, w, bedrockAt(u_anchorBase, u_anchorFraction + offset, detail));
  float grows, cover;
  int kind = kindAt(site, land, u_anchorBase, u_anchorFraction + offset, detail, w, c, grows, cover);
  if (kind < 0 || cellHash(c, 6) > woods * cover)
    return;
  float tree = float(kind);
  // A little into the ground (drawn, it's moved onto the ground the terrain's mesh draws: see the card shader).
  t_base = offset + up * (land - 0.4);
  t_up = up;
  t_ground = vec3(w, land);
  t_tree = vec4((0.9 + 0.45 * cellHash(c, 4)) * sizeByVigor(grows), tree + drawnFar, cellHash(c, 3), cellHash(c, 9) * 6.2831853);
}`;

const placeFragmentShader = `#version 300 es
precision mediump float;
out vec4 outColor;
void main() { outColor = vec4(0.0); }`;

/**
 * A view's picture coordinates (0..1 across it) at this pixel, and where
 * that is in the atlas. The card is a little bigger than its pictures:
 * outside a view's picture, that view has nothing (it was clamped to the
 * picture's edge, which drew the edge's texels out across the rest of the
 * card). And kept half a texel inside its cell at the level the GPU reads
 * there, so filtering doesn't take in the next cell's (its tree's trunk,
 * at the bottom of the view above, showed as bars standing over crowns).
 */
const CellLookupGLSL = `
vec2 viewUv(vec3 view) {
  return view.xy / view.z * 0.5 + 0.5;
}
float inView(vec2 uv) {
  return step(abs(uv.x - 0.5), 0.5) * step(abs(uv.y - 0.5), 0.5);
}
vec2 atlasAt(vec2 cell, vec2 uv) {
  float texels = max(length(dFdx(uv)), length(dFdy(uv))) * u_cellPixels;
  float inset = min(0.5 * max(texels, 1.0) / u_cellPixels, 0.5);
  return (cell + clamp(uv, inset, 1.0 - inset)) / vec2(${AtlasColumns.toFixed(1)}, ${AtlasRows.toFixed(1)});
}
vec4 pictureAt(vec2 cell, vec2 uv) {
  return texture(u_atlas, atlasAt(cell, uv)) * inView(uv);
}`;

const cardVertexShader = `#version 300 es
precision highp float;
invariant gl_Position;   // the same in the depth prepass and the colour pass (see CutOut)
layout (location = 0) in vec2 a_corner;   // -1..1 across the card
layout (location = 1) in vec3 a_base;     // instance: the tree's placement (see placeVertexShader)
layout (location = 2) in vec3 a_up;
layout (location = 3) in vec4 a_tree;
layout (location = 4) in vec3 a_ground;   // its chart point, and the land it was placed on
uniform mat4 u_viewProjection;            // camera-relative
uniform vec3 u_anchorFromCamera;          // the anchor's surface point, relative to the camera
uniform vec3 u_chartX;                    // the chart's X axis: trees' headings are from it
uniform vec3 u_aroundFromCamera;          // the player
uniform float u_ring;                     // 0 near, 1 far
uniform vec2 u_nearFade;                  // where trees switch to 3D: from, to (NearFade)
uniform vec2 u_fade;                      // this ring's outer distance and band
uniform vec3 u_trees[${Slots}];  // per tree (by slot): the card's half size (0: none there yet), its centre's height, 1 once it's drawn in 3D close up (NearTrees)
uniform float u_time;
uniform float u_aerial;                   // 1: work out the air between
// The three views blended (see FramesGLSL): each one's picture coordinates
// as a ratio (x, y over z), exact across the card, since both are linear
// in the point on it; which views (atlas cells, flat); and their weights
// (and, in w, the dominant one, for the normals).
out vec3 v_view0;
out vec3 v_view1;
out vec3 v_view2;
flat out vec4 v_cells01;
flat out vec2 v_cell2;
flat out vec4 v_weights;
out vec3 v_up;
out vec3 v_treeX;                         // the tree's own axes (turned by its heading): its normals are in them
out vec3 v_treeZ;
out vec3 v_fromCamera;
out vec3 v_inscatter;
out vec3 v_transmittance;
${LogDepthGLSL}
${AtmosphereGLSL}
${FramesGLSL}
${HeightsGLSL}

void hide() {
  gl_Position = vec4(0.0, 0.0, 2.0, 1.0);   // outside the view: nothing drawn
  v_view0 = vec3(0.0, 0.0, 1.0); v_view1 = v_view0; v_view2 = v_view0;
  v_cells01 = vec4(0.0); v_cell2 = vec2(0.0); v_weights = vec4(0.0);
  v_up = vec3(0.0); v_treeX = vec3(0.0); v_treeZ = vec3(0.0); v_fromCamera = vec3(0.0);
  v_inscatter = vec3(0.0); v_transmittance = vec3(0.0);
}

// View 'cell' of the tree (frame: x, up, z), as a ratio giving its picture
// coordinates at card point p: where the ray from the camera through p
// meets the view's plane through the tree's centre c (half: the picture's
// half size there). Both parts are linear in p, so interpolate exactly.
vec3 viewAt(vec2 cell, vec3 p, vec3 c, vec3 x, vec3 up, vec3 z, float half_) {
  vec3 d = frameDirection(cell), r, u;
  frameAxes(d, r, u);
  vec3 dW = x * d.x + up * d.y + z * d.z;
  vec3 rW = x * r.x + up * r.y + z * r.z;
  vec3 uW = x * u.x + up * u.y + z * u.z;
  float cd = dot(c, dW), pd = dot(p, dW);
  return vec3((dot(p, rW) * cd - dot(c, rW) * pd) / half_, (dot(p, uW) * cd - dot(c, uW) * pd) / half_, pd);
}

// A tree's size as it leaves, gone by distance 'end': shrinking away over the LeaveBand before.
float leaving(float distance, float end) {
  return 1.0 - smoothstep(end - ${LeaveBand.toFixed(1)}, end, distance);
}

void main() {
  if (a_tree.x <= 0.0) { hide(); return; }
  vec3 up = a_up;
  // On the ground as the terrain's mesh draws it now (its detail there is
  // coarser than the noise the tree was placed by, further off: by tens of
  // metres at a few km), as the grass cards.
  vec4 ground;
  vec2 gradient;
  vec3 base = u_anchorFromCamera + a_base + (groundAt(a_ground.xy, ground, gradient) ? up * (ground.x - a_ground.z) : vec3(0.0));

  // Handing over (see Stride): near, the trees that the far ring doesn't
  // draw leave one by one towards the hand-over distance; far, only the
  // ones it does. Then leaving one by one at the far edge. Each at its own
  // size throughout.
  float distance = length(base - u_aroundFromCamera);
  float order = a_tree.z;
  bool drawnFar = a_tree.y >= ${Slots.toFixed(1)};
  bool closeUp = false;
  float size = 1.0;
  if (u_ring < 0.5) {
    if (drawnFar) {
      if (distance >= ${Handover.toFixed(1)}) { hide(); return; }
    } else {
      // Leaving at its own distance, shrinking away over a short way (fading
      // by coverage left every tree in the band partly covered, which GPUs
      // show as grain; leaving whole popped).
      size = leaving(distance, ${(Handover - 8).toFixed(1)} - ${(HandoverBand - 8 - LeaveBand).toFixed(1)} * order);
      if (size <= 0.0) { hide(); return; }
    }
    // Close up, the tree is drawn in 3D instead (NearTrees), once that's
    // ready (see below): whole, switching at its own distance (NearSwitch).
    closeUp = distance < u_nearFade.x + (u_nearFade.y - u_nearFade.x) * order;
  } else {
    if (distance < ${Handover.toFixed(1)}) { hide(); return; }
    size = leaving(distance, u_fade.x - (u_fade.y - ${LeaveBand.toFixed(1)}) * order);
    if (size <= 0.0) { hide(); return; }
  }
  size *= a_tree.x;
  float species = mod(a_tree.y, ${Slots.toFixed(1)});   // (the tree: its slot)
  // Not drawn till its tree's pictures are there (see TreeCards.grow).
  int which = int(species);
  if (u_trees[which].x <= 0.0) { hide(); return; }
  // (NearTrees bakes each tree before its card, so this one is drawn in 3D if it's ready there.)
  if (closeUp && u_trees[which].z > 0.5) { hide(); return; }
  vec3 tree = u_trees[which];

  // The tree's own axes: the chart's, turned by its heading (as NearTrees').
  vec3 cx = normalize(u_chartX - up * dot(u_chartX, up));
  vec3 cz = cross(cx, up);
  float hc = cos(a_tree.w), hs = sin(a_tree.w);
  vec3 x = cx * hc - cz * hs, z = cx * hs + cz * hc;

  // The card: facing the camera, a little bigger than the pictures (a view
  // seen at a slant reaches past them). Brought towards the camera when
  // looked down on (and shrunk to match), so the ground doesn't cut it.
  vec3 centre = base + up * tree.y * size;
  float toCentre = length(centre);
  vec3 toCamera = -centre / toCentre;
  vec3 right = cross(up, toCamera);
  right = length(right) > 1e-3 ? normalize(right) : x;
  vec3 cardUp = cross(toCamera, right);
  vec2 corner = a_corner * 1.12;
  // Swaying a little at the top.
  corner.x += step(0.0, corner.y) * sin(u_time * 0.8 + order * 6.283) * 0.012;
  float pull = min(tree.x * size, toCentre * 0.5) * smoothstep(0.15, 0.6, dot(toCamera, up));
  float shrink = (toCentre - pull) / toCentre;
  vec3 world = centre + toCamera * pull + (right * corner.x + cardUp * corner.y) * tree.x * size * shrink;

  // The three views round the direction it's seen from (in the tree's
  // frame), and their weights: where it falls in a triangle of the grid.
  vec3 seen = vec3(dot(toCamera, x), dot(toCamera, up), dot(toCamera, z));
  vec2 cellBase;
  vec2 f = frameGrid(seen, cellBase);
  vec2 c0, c1, c2;
  vec3 w;
  if (f.x + f.y < 1.0) {
    c0 = cellBase; c1 = cellBase + vec2(1.0, 0.0); c2 = cellBase + vec2(0.0, 1.0);
    w = vec3(1.0 - f.x - f.y, f.x, f.y);
  } else {
    c0 = cellBase + vec2(1.0); c1 = cellBase + vec2(1.0, 0.0); c2 = cellBase + vec2(0.0, 1.0);
    w = vec3(f.x + f.y - 1.0, 1.0 - f.y, 1.0 - f.x);
  }
  float half_ = tree.x * size;
  v_view0 = viewAt(c0, world, centre, x, up, z, half_);
  v_view1 = viewAt(c1, world, centre, x, up, z, half_);
  v_view2 = viewAt(c2, world, centre, x, up, z, half_);
  vec2 block = vec2(mod(species, ${AtlasBlocks.toFixed(1)}), floor(species / ${AtlasBlocks.toFixed(1)})) * Frames;
  v_cells01 = vec4(block + c0, block + c1);
  v_cell2 = block + c2;
  v_weights = vec4(w, w.x >= w.y && w.x >= w.z ? 0.0 : w.y >= w.z ? 1.0 : 2.0);

  v_up = up;
  v_treeX = x;
  v_treeZ = z;
  v_fromCamera = world;
  // The air between, for the far ring: per vertex, as the terrain's.
  float far = length(world);
  v_transmittance = vec3(1.0);
  v_inscatter = u_aerial > 0.0 ? scattering(world / far, far, 2, v_transmittance) : vec3(0.0);
  gl_Position = logDepth(u_viewProjection * vec4(world, 1.0));
}`;

const cardFragmentShader = `#version 300 es
precision highp float;
in vec3 v_view0;
in vec3 v_view1;
in vec3 v_view2;
flat in vec4 v_cells01;
flat in vec2 v_cell2;
flat in vec4 v_weights;
in vec3 v_up;
in vec3 v_treeX;
in vec3 v_treeZ;
in vec3 v_fromCamera;
in vec3 v_inscatter;
in vec3 v_transmittance;
uniform sampler2D u_atlas;
uniform sampler2D u_normals;   // the crowns' normals, in the tree's frame (see bakeVertexShader)
uniform float u_cellPixels;    // a view's size in the atlas, pixels
uniform float u_coverage;      // 1: alpha to coverage is on (the canvas is multisampled), else a dither stands in
uniform vec3 u_toSun;
uniform vec3 u_sunColor;
uniform vec3 u_ambient;
${ShadeDisplayGLSL}
uniform vec3 u_moonColor;
out vec4 outColor;
uniform float u_exposure;   // DayNight.Exposure

${CellLookupGLSL}

void main() {
  vec2 uv0 = viewUv(v_view0), uv1 = viewUv(v_view1), uv2 = viewUv(v_view2);
  vec4 p0 = pictureAt(v_cells01.xy, uv0);
  vec4 p1 = pictureAt(v_cells01.zw, uv1);
  vec4 p2 = pictureAt(v_cell2, uv2);
  // The three views blended: their coverage by weight (one outline,
  // between theirs, not the union or a dither), their colours by weight
  // and coverage.
  vec3 w = v_weights.xyz;
  float a = dot(w, vec3(p0.a, p1.a, p2.a));
  vec3 colour = (p0.rgb * w.x * p0.a + p1.rgb * w.y * p1.a + p2.rgb * w.z * p2.a) / max(a, 1e-4);
  // Cut out about a pixel wide (antialiased, by coverage); sharper still
  // when the picture is small on screen, where a soft edge leaves much of
  // a crown partly covered, which phones show as grain against the sky.
  float texels = min(length(dFdx(uv0)), length(dFdy(uv0))) * u_cellPixels;
  float edge = texels >= 1.0 ? 0.15 : max(texels * 0.3, 1e-3);
  float alpha = clamp((a - 0.5) / edge + 0.5, 0.0, 1.0);
  // Without multisampling, a fixed dither stands in for coverage.
  // (Only with alpha to coverage: see CutOut.)
  //CUT
  float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  if (alpha < (u_coverage > 0.5 ? 0.02 : dither))
    discard;
  //END

  // The normal from the dominant view (the same spot on the crown has the
  // same normal in each: they're in the tree's frame), into the world.
  vec2 dominant = v_weights.w < 0.5 ? atlasAt(v_cells01.xy, uv0) : v_weights.w < 1.5 ? atlasAt(v_cells01.zw, uv1) : atlasAt(v_cell2, uv2);
  vec3 local = texture(u_normals, dominant).xyz * 2.0 - 1.0;
  vec3 up = normalize(v_up);
  vec3 n = normalize(normalize(v_treeX) * local.x + up * local.y + normalize(v_treeZ) * local.z);
  // Lit as a crown of leaves, by the real sun: the sunny side bright, the
  // far side in shade (light still wraps a little round, through the
  // leaves); the sky from above; a little glow when the sun's behind it.
  // (Lit and toned in ShadePrecision: see Display.)
  ${ShadePrecision} vec3 toEye = normalize(-v_fromCamera), toSun = u_toSun, facing = n, above = up;
  ${ShadePrecision} vec3 ambient = min(u_ambient, ${ShadeMost}), sunColor = min(u_sunColor, ${ShadeMost}), moonColor = min(u_moonColor, ${ShadeMost});
  ${ShadePrecision} float sun = max(dot(facing, toSun) * 0.6 + 0.4, 0.0);
  ${ShadePrecision} float sky = 0.8 + 0.3 * dot(facing, above);
  // The sun through the leaves when it's behind them: yellower, as light through a leaf is (as NearTrees').
  ${ShadePrecision} float behind = max(dot(-toEye, toSun), 0.0);
  ${ShadePrecision} vec3 through = vec3(1.05, 1.12, 0.55) * (pow(behind, 4.0) * 0.4 + behind * 0.06);
  ${ShadePrecision} vec3 light = ambient * sky + sunColor * (sun + through) + moonColor * 0.6 * (0.5 + 0.5 * max(dot(facing, above), 0.0));
  ${ShadePrecision} vec3 picture = colour, clear = v_transmittance, air = min(v_inscatter * u_exposure, ${ShadeMost});
  outColor = vec4(display(albedo(picture) * light * clear + air), u_coverage > 0.5 ? alpha : 1.0);
}`;

/**
 * The cards' colour pass after a depth prepass (see CutOut): the same,
 * without the discard (only pixels at the prepass's depth are drawn).
 */
const cardColourFragmentShader = cardFragmentShader.replace(/\/\/CUT[\s\S]*?\/\/END\n/, '').replace('u_coverage > 0.5 ? alpha : 1.0', '1.0');

/** The cards' depth prepass (see CutOut): only whether the picture covers the pixel, as the colour pass works it out (hard edged). */
const cardDepthFragmentShader = `#version 300 es
precision highp float;
in vec3 v_view0;
in vec3 v_view1;
in vec3 v_view2;
flat in vec4 v_cells01;
flat in vec2 v_cell2;
flat in vec4 v_weights;
uniform sampler2D u_atlas;
uniform float u_cellPixels;
out vec4 outColor;
${CellLookupGLSL}
void main() {
  float a = dot(v_weights.xyz, vec3(pictureAt(v_cells01.xy, viewUv(v_view0)).a,
    pictureAt(v_cells01.zw, viewUv(v_view1)).a, pictureAt(v_cell2, viewUv(v_view2)).a));
  if (a < 0.5)
    discard;
  outColor = vec4(0.0);
}`;

export default class TreeCards {
  private readonly gl: WebGL2RenderingContext;
  /** The cards' programs for each pass (see CutOut), and their uniforms. */
  private readonly programs: Record<CutOutPass, { program: WebGLProgram, u: Record<string, WebGLUniformLocation | null> }>;
  private readonly placeProgram: WebGLProgram;
  private readonly placeUniforms: Record<string, WebGLUniformLocation | null>;
  private readonly feedback: WebGLTransformFeedback;
  /**
   * Per ring: its cells round the player (SectorOffsets), a vertex array of
   * them for placing, the placements (PlacementFloats a cell, in the same
   * order, written by placeVertexShader), a vertex array drawing cards from
   * them, and the cell and chart they were placed for, and where that is
   * on the chart (see PlaceStep).
   */
  private readonly rings: {
    ring: Ring, offsets: ReturnType<typeof SectorOffsets>, cellArray: WebGLVertexArrayObject, placements: WebGLBuffer,
    cardArray: WebGLVertexArrayObject, placedFor: string, centre: [number, number],
    /** The chart's version the placements are for (relative to its anchor: another needs them placed again at once). */
    version: number,
    /** Being placed meanwhile, a slice a frame (see PlaceCellsPerFrame), into `back`; drawn from `placements` until it's done, then swapped. */
    back: WebGLBuffer,
    job: { key: string, cell: [number, number], centre: [number, number], done: number } | null,
  }[];
  private readonly visible = new Uint8Array(Sectors);
  private atlas: WebGLTexture | null = null;
  private normals: WebGLTexture | null = null;
  private cellPixels = 1;
  /** Per slot: card half size, centre height, unused (u_trees). */
  private readonly trees = new Float32Array(Slots * 3);
  private worker: Worker | null = null;
  /** The plants are with the worker; a season's trees are being asked for or baked; the season the pictures are of (NaN: none yet). */
  private grown = false;
  /** The atlases (colour, normals) each tree is put into as it's ready (see grow). */
  private streaming: [WebGLTexture, WebGLTexture] | null = null;
  private baking = false;
  private bakedSeason = NaN;
  /** The pictures' program and its uniforms (see bake). */
  private baker: { program: WebGLProgram, viewProjection: WebGLUniformLocation | null, crownCentre: WebGLUniformLocation | null, crownRadii: WebGLUniformLocation | null,
    instanced: WebGLUniformLocation | null, tubeUniforms: ReturnType<typeof TubeUniformsOf> } | null = null;
  private time = 0;
  /** Cards drawn last frame (2 triangles each), for checking the cost. */
  CardsDrawn = 0;
  /** The trees close up, in 3D. */
  private readonly near: NearTrees;
  /** The crowns of the trees close by, as spheres relative to the camera (see NearTrees.Crowns). */
  get Crowns(): readonly number[] {
    return this.near.Crowns;
  }
  /** Whether a tree has been baked close up (NearTrees): the trees have begun to come in. */
  nearReady = false;

  /**
   * Whether the canvas is multisampled (for alpha to coverage). Asked once:
   * a query like getParameter makes the page wait for the GPU process to
   * catch up, which on some phones cost most of a frame when done each one.
   */
  private readonly multisampled: boolean;

  constructor(gl: WebGL2RenderingContext) {
    this.multisampled = !!gl.getContextAttributes()?.antialias;
    this.gl = gl;
    this.near = new NearTrees(gl);
    const names = ['u_viewProjection', 'u_anchorFromCamera', 'u_chartX', 'u_aroundFromCamera', 'u_ring', 'u_nearFade', 'u_fade', 'u_trees', 'u_time', 'u_aerial',
      'u_logDepthFar', 'u_centreFromCamera', 'u_exposure', 'u_atlas', 'u_normals', 'u_cellPixels', 'u_coverage', 'u_toSun', 'u_haze', 'u_sunColor', 'u_ambient', 'u_scotopic', 'u_moonColor', ...TerrainHeights.UniformNames];
    const make = (fragment: string) => {
      const program = CreateShaderProgram(gl, cardVertexShader, fragment);
      return { program, u: UniformsOf(gl, program, names) };
    };
    this.programs = { smooth: make(cardFragmentShader), depth: make(cardDepthFragmentShader), colour: make(cardColourFragmentShader) };
    this.placeProgram = CreateShaderProgram(gl, placeVertexShader, placeFragmentShader,
      [{ varyings: ['t_base', 't_up', 't_tree', 't_ground'], bufferMode: gl.INTERLEAVED_ATTRIBS }]);
    // (Placing doesn't use the anchor's position relative to the camera: placements are relative to the anchor.)
    this.placeUniforms = {
      u_anchorFromCamera: null,
      ...Object.fromEntries(['u_playerCell', 'u_stride', 'u_detailCentre', ...KindUniformNames, ...ChartUniformNames.filter((name) => name !== 'u_anchorFromCamera')]
        .map((name) => [name, GetUniformLocation(gl, this.placeProgram, name)])),
    };
    this.feedback = gl.createTransformFeedback()!;

    const corners = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, corners);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    this.rings = Rings.map((ring) => {
      const offsets = SectorOffsets(FineSpacing * ring.stride, Math.max(0, ring.inner - PlaceSlack), ring.outer + PlaceSlack);
      const count = offsets.cells.length / 2;
      const cellArray = gl.createVertexArray()!;
      gl.bindVertexArray(cellArray);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, offsets.cells, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 2, gl.SHORT, false, 4, 0);
      const [placements, back] = [0, 1].map(() => {
        const buffer = gl.createBuffer()!;
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferData(gl.ARRAY_BUFFER, count * PlacementFloats * 4, gl.DYNAMIC_COPY);
        return buffer;
      });
      const cardArray = gl.createVertexArray()!;
      gl.bindVertexArray(cardArray);
      gl.bindBuffer(gl.ARRAY_BUFFER, corners);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, placements);
      for (const location of [1, 2, 3, 4]) {
        gl.enableVertexAttribArray(location);
        gl.vertexAttribDivisor(location, 1);
      }
      gl.bindVertexArray(null);
      gl.bindBuffer(gl.ARRAY_BUFFER, null);
      return { ring, offsets, cellArray, placements, cardArray, placedFor: '', centre: [0, 0] as [number, number], version: NaN, back, job: null };
    });
  }

  /** How far the trees reach from the player, metres: none are drawn from higher above the ground than this. */
  static get Reach() {
    return Rings[Rings.length - 1].outer;
  }

  /**
   * The tree worker (TreeWorker: started once), which keeps the trees
   * Verdant grows and prepares them for the season the pictures are
   * rendered for (see followSeason).
   */
  private treeWorker() {
    if (this.worker)
      return this.worker;
    const worker = this.worker = new Worker(TreeWorkerUrl);
    // The near trees ask for the trees whole (Settings.TreeDistance3D) through here.
    this.near.RequestDetailed = (season, only) => worker.postMessage({ detailedSeason: season, only } satisfies TreeRequest);
    worker.onmessage = (event: MessageEvent<TreeReply | DetailedReply>) => {
      if ('detailedSeason' in event.data) {
        this.near.SetDetailed(event.data);
        return;
      }
      if (event.data.only !== undefined) {
        this.waiting.get(event.data.only)?.resolve(event.data);
        this.waiting.delete(event.data.only);
        return;
      }
      const { season, trees, templates } = event.data;
      this.seasonAsked = null;
      // (Not tried again for this step if it fails: it would likely fail again.)
      this.bake(trees, templates).catch((e) => console.warn('Trees:', e))
        .finally(() => { this.bakedSeason = season; this.baking = false; });
    };
    // A tree it couldn't prepare: whoever's waiting for one is told (see grow), or the season's left as it is; so the next can be tried.
    worker.onerror = (event) => {
      console.warn('Trees: preparing:', event.message);
      const waiting = [...this.waiting.values()];
      this.waiting.clear();
      waiting.forEach((wait) => wait.reject(new Error(event.message)));
      if (!waiting.length && this.seasonAsked !== null) {
        this.bakedSeason = this.seasonAsked;
        this.baking = false;
      }
      this.seasonAsked = null;
    };
    return worker;
  }
  /** A tree asked of the worker alone (by slot), for its reply. */
  private readonly waiting = new Map<number, { resolve: (reply: TreeReply) => void, reject: (reason: Error) => void }>();
  /** The season every tree's been asked of the worker for, till they're back (see followSeason). */
  private seasonAsked: number | null = null;

  /**
   * Which species grow round the player (chart point (pu, pv)), asked
   * again (of the near trees' worker: Woods' Census) each time the player's
   * gone CensusStep further, or the chart's another: `census`, the most
   * common first.
   */
  private takeCensus(chart: { Anchor: ReadonlyVec3, AxisX: ReadonlyVec3, AxisZ: ReadonlyVec3, Version: number }, pu: number, pv: number, around: ReadonlyVec3) {
    const last = this.censusAt;
    if (this.censusAsked || (last && last.version === chart.Version && Math.hypot(pu - last.u, pv - last.v) < CensusStep))
      return;
    this.censusAsked = true;
    const version = chart.Version, at: [number, number, number] = [around[0], around[1], around[2]];
    this.near.TakeCensus(chart, pu, pv, TreeCards.Reach + PlaceSlack + CensusStep, (species) => {
      this.census = species;
      this.censusAt = { version, u: pu, v: pv, at };
      this.censusAsked = false;
    });
  }
  private census: { species: number, share: number }[] | null = null;
  private censusAt: { version: number, u: number, v: number, at: [number, number, number] } | null = null;

  /**
   * The woods round where the last census was taken (`at`): how they look
   * from above in `season`, by the species there and their shares (Woods'
   * WoodsOf: rgb, a the share in leaf). What the terrain colours the woods
   * by near the trees, so the ones not drawn look like the ones that are;
   * null till there's been a census.
   */
  /**
   * The species in each slot (-1 an empty one), how their trees look from
   * above as drawn now (WoodsOf's colour) and how far each is in its range
   * round `around` (InRange), four a slot: for the terrain's StandsGLSL.
   * Null till the trees are drawn.
   */
  Stands(around: ReadonlyVec3): { species: Int32Array, woods: Float32Array } | null {
    if (Number.isNaN(this.bakedSeason))
      return null;
    if (this.standsFor !== this.kindsVersion || this.standsSeason !== this.bakedSeason) {
      this.standsFor = this.kindsVersion;
      this.standsSeason = this.bakedSeason;
      this.kinds.forEach((species, k) => {
        this.stands.species[k] = species;
        const woods = species >= 0 ? WoodsOf([{ species, share: 1 }], this.bakedSeason) : null;
        this.stands.woods.set((woods ?? [0, 0, 0, 0]).slice(0, 3), k * 4);
      });
    }
    const p = vec3.sub(vec3.create(), around, Centre);
    vec3.scale(p, p, Radius / vec3.length(p));
    this.kinds.forEach((species, k) => { this.stands.woods[k * 4 + 3] = species >= 0 ? InRange(species, p[0], p[1], p[2]) : 0; });
    return this.stands;
  }
  private readonly stands = { species: new Int32Array(Slots).fill(-1), woods: new Float32Array(Slots * 4) };
  private standsFor = -1;
  private standsSeason = NaN;

  LocalWoods(season: number): { at: ReadonlyVec3, colour: readonly [number, number, number, number] } | null {
    const colour = this.census && this.censusAt && WoodsOf(this.census, season);
    return colour ? { at: this.censusAt!.at, colour } : null;
  }
  private censusAsked = false;

  /**
   * Grows the next species the woods round the player want and haven't
   * (the census's commonest that isn't in a slot), one at a time: into an
   * empty slot, and while all but one are taken, in place of the tree
   * that's least wanted now, if this one's wanted well more (so two about
   * as common don't keep taking each other's place). One slot is always
   * kept free for that: the new tree is made there while the one it
   * replaces is still drawn, and takes its place once it's ready (see
   * grow), so no trees go missing meanwhile.
   */
  private growNext(season: number) {
    if (this.baking || !this.census)
      return;
    const wanted = this.census.slice(0, Slots - 1).filter((entry) => entry.share >= WorthGrowing);
    const next = wanted.find((entry) => !this.kinds.includes(entry.species) && !this.failed.has(entry.species));
    if (!next)
      return;
    // (A slot let go of: not till the trees placed as it are placed again without it.)
    const slot = this.kinds.indexOf(-1);
    if (slot < 0 || this.near.Places(slot))
      return;
    let replaces = -1;
    if (this.kinds.filter((species) => species >= 0).length >= Slots - 1) {
      const share = (species: number) => this.census!.find((entry) => entry.species === species)?.share ?? 0;
      const kept = new Set(wanted.map((entry) => entry.species));
      const least = this.kinds.map((species, k) => ({ k, species, share: share(species), kept: kept.has(species) })).filter((entry) => entry.species >= 0 && !entry.kept).sort((a, b) => a.share - b.share)[0];
      // (One that no longer grows round here at all goes for any that does.)
      if (!least || (least.share > 0 && next.share < least.share * ReplaceShare + ReplaceLeast))
        return;
      replaces = least.k;
    }
    this.grow(slot, next.species, season, replaces);
  }

  /**
   * Grows a tree of `species` (Flora's number) into the free `slot` (what
   * was last there let go of now): grown by Verdant (in its worker),
   * prepared by ours, ready to draw close up in 3D (NearTrees), its
   * pictures rendered, and asked for whole. Only then is the slot the
   * species' (in place of the slot `replaces`, if any): the cells it wins
   * keep the trees they had till then, and change to it in one frame. (It
   * had them at once, and they stood empty for the seconds it took: trees
   * went missing round the player as each kind came.)
   */
  private grow(slot: number, species: number, season: number, replaces = -1) {
    const worker = this.treeWorker();
    this.baking = true;
    this.trees[slot * 3] = 0;
    this.near.Vacate(slot);
    void (async () => {
      // At the detail chosen (Settings.TreeDetail): fewer or more branches,
      // and leaves (each bigger or smaller, so the crown's as full).
      const factor = TreeDetailFactor[Settings.TreeDetail] ?? 1;
      const kind = Flora[species];
      // (With its fallen leaves as a map on the ground, with Settings.FallenLeaves: see Litter.)
      const plant = await Verdant.Generate({
        ...AtDetail(WithSettings(Plants[kind.preset], { ...kind.settings, environment: { season01: GrowSeason }, habit: { clusterTemplateCount: ClusterTemplates } }), factor),
        ...(FallenLeaves ? { litterMapTexelM: LitterTexelM } : {}),
      }, 1);
      this.near.SetLitter(slot, FallenLeaves ? LitterOf(plant.litterMap) : null);
      // (Not wanted by the tree worker.)
      delete plant.litterMap;
      worker.postMessage({ plant, index: slot, species: { ...kind, leafScale: kind.leafScale / Math.pow(factor, 0.25) } } satisfies TreeRequest, PlantBuffers(plant));
      // As the others are (the season's step may have moved on since: followSeason then renders them all again).
      const step = Number.isNaN(this.bakedSeason) ? SeasonStep(season) : this.bakedSeason;
      const reply = await new Promise<TreeReply>((resolve, reject) => {
        this.waiting.set(slot, { resolve, reject });
        worker.postMessage({ season: step, only: slot } satisfies TreeRequest);
      });
      await this.near.BakeTree(slot, reply.trees[0], reply.templates);
      this.near.RequestDetailedTree(step, slot);
      await this.bake(reply.trees, reply.templates, slot);
      // (The one it replaces: out of the cells' lots in the same frame, its cells to the others drawn already. What it
      // has stays till its slot's next grown into, by when no placement has it: see Vacate above.)
      if (replaces >= 0)
        this.kinds[replaces] = -1;
      this.setKind(slot, species);
      this.grown = true;
      this.nearReady = true;
      this.bakedSeason = step;
    })().catch((e) => {
      // (Not tried again: it would likely fail again. Its slot is free for another.)
      console.warn(`Trees: ${Flora[species].preset}:`, e);
      this.failed.add(species);
    }).finally(() => { this.baking = false; });
  }
  /** Species that couldn't be grown. */
  private readonly failed = new Set<number>();
  /**
   * The species (Flora's number) each slot is for (-1: none yet; the
   * slots fill from the first): its tree there, or on its way (not drawn
   * till it's there: see bake's sizes). What the placement shader and the
   * near trees' placing pick among (Woods' KindAt). Each change is another
   * version: placements made for the last are made again.
   */
  private readonly kinds: number[] = Array.from({ length: Slots }, () => -1);
  private kindsVersion = 0;
  private kindUniforms = KindUniforms(this.kinds);
  private setKind(slot: number, species: number) {
    this.kinds[slot] = species;
    this.kindsVersion++;
    this.kindUniforms = KindUniforms(this.kinds);
  }

  /**
   * Has the trees' pictures rendered again when the season (DayNight.Season)
   * has moved into another of SeasonSteps' steps of the year: leaves turn
   * and fall, cones ripen, a step at a time (each step's middle, the same
   * for every player). One at a time; the old pictures are drawn until the
   * new ones are ready.
   */
  private followSeason(season: number) {
    const step = SeasonStep(season);
    if (!this.grown || this.baking || step === this.bakedSeason)
      return;
    this.baking = true;
    this.seasonAsked = step;
    this.worker!.postMessage({ season: step } satisfies TreeRequest);
  }

  /**
   * Renders the atlases: each tree seen from each of its views (see
   * Frames: colour, and the crown's normals), framed by its size; then
   * their mipmaps. Leaves the default framebuffer and viewport bound.
   */
  private async bake(trees: TreeMesh[], templates: TreeTemplate[], index?: number) {
    const { gl } = this;
    if (!TreePictures) {
      // No pictures of them: only the trees close up (one alone is made there by grow).
      if (index === undefined)
        (await this.near.Bake(trees, templates))();
      this.nearReady = true;
      return;
    }
    const cellPixels = CellPixelsFor(gl), maxLevel = 5;
    // One tree alone (`index`, its slot: see grow): its block only.
    const single = index !== undefined;
    const width = single ? cellPixels * Frames : cellPixels * AtlasColumns, height = single ? cellPixels * Frames : cellPixels * AtlasRows;
    const targets = [0, 1].map(() => {
      const texture = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, width, height);
      return texture;
    });
    gl.bindTexture(gl.TEXTURE_2D, null);
    // A tree's views are drawn multisampled (BakeSamples samples a texel: a
    // leaf's edge, and a twig thinner than a texel, cover a texel by as
    // much as they cover of it, where a sample a texel made speckle of
    // them), a tree's block at a time, and resolved into the pictures
    // (`resolve`). The samples are a block's, not the atlas's: about as
    // much memory as the atlas's depth took before.
    const blockPixels = cellPixels * Frames;
    const samples = Math.min(BakeSamples, gl.getParameter(gl.MAX_SAMPLES) as number);
    const drawn = [gl.RGBA8, gl.RGBA8, gl.DEPTH_COMPONENT24].map((format) => {
      const buffer = gl.createRenderbuffer()!;
      gl.bindRenderbuffer(gl.RENDERBUFFER, buffer);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, format, blockPixels, blockPixels);
      return buffer;
    });
    gl.bindRenderbuffer(gl.RENDERBUFFER, null);
    const framebuffer = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, drawn[0]);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.RENDERBUFFER, drawn[1]);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, drawn[2]);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    const clearDrawn = () => {
      gl.clearBufferfv(gl.COLOR, 0, [Background[0], Background[1], Background[2], 0]);
      gl.clearBufferfv(gl.COLOR, 1, [...NormalBackground, 0]);
      gl.clear(gl.DEPTH_BUFFER_BIT);
    };
    clearDrawn();
    // The pictures themselves: empty (the same background) where no tree is drawn.
    const resolved = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, resolved);
    targets.forEach((target, k) => {
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target, 0);
      gl.clearBufferfv(gl.COLOR, 0, k ? [...NormalBackground, 0] : [Background[0], Background[1], Background[2], 0]);
    });
    // (A multisampled block resolves only onto the same rectangle: so into a block of its own first, unless the pictures are one block.)
    const blocks = single ? targets : targets.map(() => {
      const texture = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, blockPixels, blockPixels);
      return texture;
    });
    gl.bindTexture(gl.TEXTURE_2D, null);
    /** The block drawn, into the pictures at (x, y); and cleared for the next. */
    const resolve = (x: number, y: number) => {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, framebuffer);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, resolved);
      targets.forEach((target, k) => {
        gl.readBuffer(gl.COLOR_ATTACHMENT0 + k);
        gl.framebufferTexture2D(gl.DRAW_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, blocks[k], 0);
        gl.blitFramebuffer(0, 0, blockPixels, blockPixels, 0, 0, blockPixels, blockPixels, gl.COLOR_BUFFER_BIT, gl.NEAREST);
        if (blocks[k] !== target) {
          gl.bindFramebuffer(gl.READ_FRAMEBUFFER, resolved);
          gl.bindTexture(gl.TEXTURE_2D, target);
          gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, x, y, 0, 0, blockPixels, blockPixels);
          gl.bindTexture(gl.TEXTURE_2D, null);
          gl.bindFramebuffer(gl.READ_FRAMEBUFFER, framebuffer);
        }
      });
      gl.readBuffer(gl.COLOR_ATTACHMENT0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
      clearDrawn();
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    };
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    // (Made once: made again each time, it held up a frame on a phone.)
    this.baker ??= ((program) => {
      const location = (name: string) => GetUniformLocation(gl, program, name);
      return { program, viewProjection: location('u_viewProjection'), crownCentre: location('u_crownCentre'), crownRadii: location('u_crownRadii'),
        instanced: location('u_instanced'), tubeUniforms: TubeUniformsOf(gl, program) };
    })(CreateShaderProgram(gl, bakeVertexShader, bakeFragmentShader));
    const { program, viewProjection: viewProjectionLocation, crownCentre: crownCentreLocation, crownRadii: crownRadiiLocation, instanced: instancedLocation, tubeUniforms } = this.baker;
    const view = mat4.create(), projection = mat4.create(), viewProjection = mat4.create();
    const cardSizes = new Float32Array(this.trees.length);
    const gpuTemplates = await UploadTreeTemplates(gl, templates);

    // A few views a frame (`budget` triangles' worth), not all at once: a
    // whole tree's triangles 256 times over held up one frame for a long
    // time. Gentler again once there are trees to draw meanwhile (a kind
    // met later, the season's pictures).
    const budget = this.atlas ? SeasonBakeTriangles : BakeTriangles;
    for (const [k, tree] of trees.entries()) {
      const species = index ?? k;
      // The card: square, round the tree's middle, big enough for its crown.
      const half = Math.max(tree.Height / 2, tree.Radius) * 1.06;
      const centreHeight = tree.Height / 2;
      cardSizes.set([half, centreHeight, 0], species * 3);
      const onGPU = await UploadTree(gl, tree, gpuTemplates);
      mat4.ortho(projection, -half, half, -half, half, 0.1, half * 6);
      const block = single ? [0, 0] : [species % AtlasBlocks, Math.floor(species / AtlasBlocks)];
      // Each view drawn in batches of pieces (TreePieces: about `budget`
      // triangles each) when a whole one is more than a frame's budget, or
      // several views a frame.
      const batches: (() => void)[][] = [];
      let inBatch = Infinity, triangles = 0;
      for (const piece of TreePieces(gl, onGPU, tree.Indices.length, budget, instancedLocation, tubeUniforms, SubPixel(half, cellPixels))) {
        if (inBatch + piece.triangles > budget) {
          batches.push([]);
          inBatch = 0;
        }
        batches[batches.length - 1].push(piece.draw);
        inBatch += piece.triangles;
        triangles += piece.triangles;
      }
      const parts = Math.max(1, batches.length);
      const viewsAtOnce = Math.max(1, Math.floor(budget / Math.max(1, triangles)));
      for (let step = 0; step < Frames * Frames * parts; step += parts > 1 ? 1 : viewsAtOnce) {
        await NextFrame();
        gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
        gl.enable(gl.DEPTH_TEST);
        gl.disable(gl.CULL_FACE);
        gl.disable(gl.BLEND);
        gl.useProgram(program);
        gl.vertexAttribI4ui(8, 0, 0, 0, 0);
        gl.uniform1i(instancedLocation, 0);
        gl.uniform1i(tubeUniforms.u_tube, 0);
        // The crown: an ellipsoid round the upper part of the tree.
        gl.uniform3f(crownCentreLocation, 0, tree.Height * 0.6, 0);
        gl.uniform3f(crownRadiiLocation, Math.max(tree.Radius, tree.Height * 0.2), tree.Height * 0.45, Math.max(tree.Radius, tree.Height * 0.2));
        // Only the view being drawn: the browser's render pass then covers
        // that much of the atlas (ANGLE takes its area from the scissor), so
        // a phone's tiled GPU loads and stores a view's tiles each frame, not
        // the whole atlas's.
        gl.enable(gl.SCISSOR_TEST);
        const first = Math.floor(step / parts), last = parts > 1 ? first + 1 : Math.min(first + viewsAtOnce, Frames * Frames);
        const batch = batches[parts > 1 ? step % parts : 0] ?? [];
        for (let k = first; k < last; k++) {
          const i = k % Frames, j = Math.floor(k / Frames);
          // From view (i, j)'s direction, its picture axes as the card shader
          // works them out (frameAxes: lookAt with y up).
          const d = FrameDirection(i, j);
          const distance = half * 3;
          mat4.lookAt(view, [d[0] * distance, centreHeight + d[1] * distance, d[2] * distance], [0, centreHeight, 0], [0, 1, 0]);
          mat4.multiply(viewProjection, projection, view);
          gl.uniformMatrix4fv(viewProjectionLocation, false, viewProjection);
          gl.viewport(i * cellPixels, j * cellPixels, cellPixels, cellPixels);
          gl.scissor(i * cellPixels, j * cellPixels, cellPixels, cellPixels);
          // (Its own depth, cleared as its first batch is drawn.)
          if (parts === 1 || step % parts === 0)
            gl.clear(gl.DEPTH_BUFFER_BIT);
          batch.forEach((draw) => draw());
        }
        gl.disable(gl.SCISSOR_TEST);
        // (A view finished within the frame leaves no depth wanted again.)
        if (parts === 1)
          gl.invalidateFramebuffer(gl.FRAMEBUFFER, [gl.DEPTH_ATTACHMENT]);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
        gl.enable(gl.CULL_FACE);
      }
      resolve(block[0] * blockPixels, block[1] * blockPixels);
      ReleaseTree(gl, onGPU);
    }
    ReleaseTreeTemplates(gl, gpuTemplates);

    gl.deleteFramebuffer(framebuffer);
    gl.deleteFramebuffer(resolved);
    drawn.forEach((buffer) => gl.deleteRenderbuffer(buffer));
    if (!single)
      blocks.forEach((texture) => gl.deleteTexture(texture));
    // The pictures and their mipmaps, made on the GPU into the atlases (see MipCardAtlas), at (x, y), of `columns` x `rows` views.
    const mip = async (atlases: [WebGLTexture, WebGLTexture], x: number, y: number, columns: number, rows: number) => {
      await MipCardAtlas(gl, targets[0], width, height, atlases[0], x, y, columns, rows, cellPixels, maxLevel, Background, TreeFill, 0, true);
      await MipCardAtlas(gl, targets[1], width, height, atlases[1], x, y, columns, rows, cellPixels, maxLevel, NormalBackground, TreeFill, 0, true);
      targets.forEach((texture) => gl.deleteTexture(texture));
    };
    if (single) {
      // Into the atlases (made, empty, for the first), at its block; then shown.
      const full = [cellPixels * AtlasColumns, cellPixels * AtlasRows] as const;
      this.streaming ??= [CreateCardAtlas(gl, full[0], full[1], maxLevel + 1), CreateCardAtlas(gl, full[0], full[1], maxLevel + 1)];
      await mip(this.streaming, (index % AtlasBlocks) * width, Math.floor(index / AtlasBlocks) * height, Frames, Frames);
      [this.atlas, this.normals] = this.streaming;
      this.cellPixels = cellPixels;
      this.trees.set(cardSizes.subarray(index * 3, index * 3 + 3), index * 3);
      return;
    }
    const [atlas, normals] = [CreateCardAtlas(gl, width, height, maxLevel + 1), CreateCardAtlas(gl, width, height, maxLevel + 1)];
    await mip([atlas, normals], 0, 0, AtlasColumns, AtlasRows);
    // The same trees, for drawing close up; then both swapped in at once
    // (the pictures of one season with the near trees of the same one), and
    // the old ones let go.
    const commitNear = await this.near.Bake(trees, templates);
    if (this.atlas)
      gl.deleteTexture(this.atlas);
    if (this.normals)
      gl.deleteTexture(this.normals);
    this.atlas = atlas;
    this.normals = normals;
    // (The next tree to come in goes into these: see `single`.)
    this.streaming = [atlas, normals];
    this.cellPixels = cellPixels;
    this.trees.set(cardSizes);
    commitNear();
    this.nearReady = true;
  }

  /**
   * Works out where a ring's trees stand round the player's cell (see
   * placeVertexShader), its cells `first` to `first + count`, into `target`.
   */
  private place(r: TreeCards['rings'][number], playerCell: [number, number], detailCentre: [number, number], eye: ReadonlyVec3,
    chart: { Anchor: ReadonlyVec3, AxisX: ReadonlyVec3, AxisZ: ReadonlyVec3 }, target: WebGLBuffer, first: number, count: number) {
    const { gl } = this;
    const u = this.placeUniforms as Record<string, WebGLUniformLocation>;
    gl.useProgram(this.placeProgram);
    gl.uniform2f(u.u_playerCell, playerCell[0], playerCell[1]);
    gl.uniform1f(u.u_stride, r.ring.stride);
    gl.uniform2f(u.u_detailCentre, detailCentre[0], detailCentre[1]);
    for (const name of KindUniformNames)
      gl.uniform4iv(u[name], this.kindUniforms[name]);
    SetChartUniforms(gl, u, eye, chart);
    gl.bindVertexArray(r.cellArray);
    gl.enable(gl.RASTERIZER_DISCARD);
    gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, this.feedback);
    gl.bindBufferRange(gl.TRANSFORM_FEEDBACK_BUFFER, 0, target, first * PlacementFloats * 4, count * PlacementFloats * 4);
    gl.beginTransformFeedback(gl.POINTS);
    gl.drawArrays(gl.POINTS, first, count);
    gl.endTransformFeedback();
    gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, null);
    gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null);
    gl.disable(gl.RASTERIZER_DISCARD);
    gl.bindVertexArray(null);
  }

  /**
   * Places the trees round `around` (the player) for this frame, and the
   * near ones: before the frame's drawing begins (see Game.PrepareDraw), so
   * no buffer changes while the frame is drawn.
   */
  Prepare(viewProjection: ReadonlyMat4, eye: ReadonlyVec3, chart: { Anchor: ReadonlyVec3, AxisX: ReadonlyVec3, AxisZ: ReadonlyVec3, Version: number },
    around: ReadonlyVec3, dayNight: DayNight) {
    if (HeightAboveGround(around) > TreeCards.Reach)
      return;
    // The player on the chart.
    const a = chart.Anchor;
    const fromCentre = vec3.sub(Position(), around, Centre);
    const along = vec3.dot(fromCentre, a);
    const pu = Radius * vec3.dot(fromCentre, chart.AxisX) / along;
    const pv = Radius * vec3.dot(fromCentre, chart.AxisZ) / along;
    // The species that grow round here, grown one by one as they're wanted.
    this.takeCensus(chart, pu, pv, around);
    // (The season first: a tree that comes in is rendered for the season the others are in.)
    this.followSeason(dayNight.Season);
    this.growNext(dayNight.Season);
    if (!TreePictures) {
      // No pictures: only the trees close up (none are placed for cards).
      if (this.nearReady)
        this.near.Prepare(viewProjection, eye, chart, around, this.bakedSeason, this.kinds, this.kindsVersion);
        this.near.Time = this.time;
        this.near.PoseWind();
      return;
    }
    if (!this.atlas)
      return;
    const { gl } = this;

    // Each ring's trees placed again whenever the player's moved into
    // another of its cells (or the chart's moved, or the species placed
    // have changed).
    // Where they're placed round (see PlaceStep). The terrain's detail under
    // the trees is reckoned from there too, the same for both rings, so a
    // tree stands at the same height in either.
    const centre: [number, number] = [Math.round(pu / PlaceStep) * PlaceStep, Math.round(pv / PlaceStep) * PlaceStep];
    // (Into a framebuffer of its own: placing draws, with nothing rasterised,
    // and on some GPUs it would otherwise break the frame's render pass.)
    // Placed again in the background, a slice a frame (see
    // PlaceCellsPerFrame), the old placements drawn meanwhile (they reach
    // PlaceSlack further, so they cover the player till then); at once only
    // at first, or when the chart's moved (the old ones are relative to its
    // old anchor).
    let bound = false;
    const bind = () => {
      if (!bound)
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.placeTarget());
      bound = true;
    };
    let budget = PlaceCellsPerFrame;
    for (const r of this.rings) {
      const spacing = FineSpacing * r.ring.stride;
      const cell: [number, number] = [Math.round(centre[0] / spacing), Math.round(centre[1] / spacing)];
      const key = `${chart.Version} ${this.kindsVersion} ${cell[0]} ${cell[1]}`;
      const count = r.offsets.cells.length / 2;
      if (r.version !== chart.Version) {
        bind();
        this.place(r, cell, centre, eye, chart, r.placements, 0, count);
        Object.assign(r, { placedFor: key, centre, version: chart.Version, job: null });
        continue;
      }
      if (r.placedFor === key) {
        r.job = null;
        continue;
      }
      if (r.job?.key !== key)
        r.job = { key, cell, centre, done: 0 };
      const job = r.job;
      if (budget <= 0)
        continue;
      const slice = Math.min(budget, count - job.done);
      bind();
      this.place(r, job.cell, job.centre, eye, chart, r.back, job.done, slice);
      job.done += slice;
      budget -= slice;
      if (job.done >= count) {
        [r.placements, r.back] = [r.back, r.placements];
        Object.assign(r, { placedFor: key, centre: job.centre, job: null });
      }
    }
    if (bound)
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.near.Prepare(viewProjection, eye, chart, around, this.bakedSeason, this.kinds, this.kindsVersion);
    this.near.Time = this.time;
    this.near.PoseWind();
  }

  /** How far under the trees' crowns a point of the chart is (NearTrees.CanopyAt). */
  CanopyAt(u: number, v: number) {
    return this.near.CanopyAt(u, v);
  }
  /** A number for the trees CanopyAt goes by in a rectangle of the chart (NearTrees.CanopyStamp). */
  CanopyStamp(u0: number, v0: number, u1: number, v1: number) {
    return this.near.CanopyStamp(u0, v0, u1, v1);
  }

  /** The trees standing round the player, for the terrain to shade the ground under them (see NearTrees.Stand). */
  get Stand() {
    return this.near.Stand;
  }

  /**
   * How many of the trees are drawn round `around` (as Draw's), by the
   * distance from it: all of them out to `thin[0]` metres, `share` of them
   * from `thin[1]` (the far ring's), and none from `out[1]`, linear between;
   * null where none are (from too high, or till they're ready). The rest
   * are the terrain's woods: their crowns (see TerrainRenderer's
   * litSurface).
   */
  DrawnReach(around: ReadonlyVec3): { thin: readonly [number, number], share: number, out: readonly [number, number] } | null {
    if (HeightAboveGround(around) > TreeCards.Reach || !(TreePictures ? this.atlas : this.nearReady))
      return null;
    // (The near ring's trees leave one by one over the HandoverBand: see the cards' vertex shader.)
    const thin = [Handover - HandoverBand, Handover - 8] as const;
    // (Without pictures, only the near trees: they stop at the handover.)
    if (!TreePictures)
      return { thin, share: 0, out: [Handover - 8, Handover] };
    const far = Rings[Rings.length - 1];
    return { thin, share: 1 / (Stride * Stride), out: [far.outer - far.outerBand, far.outer] };
  }

  /** A 1 x 1 framebuffer for placing (see Prepare). */
  private placeTarget() {
    const { gl } = this;
    if (!this.placeFramebuffer) {
      this.placeFramebuffer = gl.createFramebuffer();
      const colour = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, colour);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA8, 1, 1);
      gl.bindRenderbuffer(gl.RENDERBUFFER, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.placeFramebuffer);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, colour);
    }
    return this.placeFramebuffer;
  }
  private placeFramebuffer: WebGLFramebuffer | null = null;

  /**
   * Draws the trees round `around` (the player; world position, doubles),
   * placed by Prepare this frame for the same camera.
   * @param viewProjection Camera-relative (the camera at `eye`).
   */
  Draw(viewProjection: ReadonlyMat4, eye: ReadonlyVec3, chart: { Anchor: ReadonlyVec3, AxisX: ReadonlyVec3, AxisZ: ReadonlyVec3, Version: number, Heights?: TerrainHeights },
    around: ReadonlyVec3, dayNight: DayNight, logDepthFar: number, deltaTime: number) {
    this.CardsDrawn = 0;
    if (HeightAboveGround(around) > TreeCards.Reach || !(TreePictures ? this.atlas : this.nearReady))
      return;
    if (!TreePictures) {
      this.near.Draw(viewProjection, chart, dayNight, logDepthFar);
      return;
    }
    const { gl } = this;
    this.time += deltaTime;
    const a = chart.Anchor;
    // The trees close up first (nearest first): the cards behind them then
    // fail the depth test before they're shaded.
    this.near.Draw(viewProjection, chart, dayNight, logDepthFar);

    const smooth = Settings.SmoothFoliage && this.multisampled;
    const drawPass = (pass: CutOutPass) => {
      const u = this.programs[pass].u;
      gl.useProgram(this.programs[pass].program);
      gl.uniformMatrix4fv(u.u_viewProjection, false, viewProjection);
      gl.uniform3f(u.u_anchorFromCamera, Centre[0] + a[0] * Radius - eye[0], Centre[1] + a[1] * Radius - eye[1], Centre[2] + a[2] * Radius - eye[2]);
      gl.uniform3fv(u.u_chartX, chart.AxisX);
      gl.uniform3f(u.u_aroundFromCamera, around[0] - eye[0], around[1] - eye[1], around[2] - eye[2]);
      for (let t = 0; t < Slots; t++)
        this.trees[t * 3 + 2] = this.near.Ready(t) ? 1 : 0;
      gl.uniform3fv(u.u_trees, this.trees);
      gl.uniform1f(u.u_time, this.time);
      gl.uniform1f(u.u_logDepthFar, logDepthFar);
      gl.uniform3f(u.u_centreFromCamera, Centre[0] - eye[0], Centre[1] - eye[1], Centre[2] - eye[2]);
      gl.uniform1f(u.u_exposure, dayNight.Exposure);
      gl.uniform3fv(u.u_toSun, dayNight.ToSun);
      gl.uniform1f(u.u_haze, dayNight.Haze);
      gl.uniform3fv(u.u_sunColor, dayNight.LitSun);
      gl.uniform3fv(u.u_ambient, dayNight.LitAmbient);
      gl.uniform1f(u.u_scotopic, dayNight.Scotopic);
      gl.uniform3fv(u.u_moonColor, dayNight.LitMoon);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.atlas);
      gl.uniform1i(u.u_atlas, 0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.normals);
      gl.uniform1i(u.u_normals, 1);
      gl.activeTexture(gl.TEXTURE0);
      gl.uniform1f(u.u_cellPixels, this.cellPixels);
      if (chart.Heights)
        chart.Heights.Bind(u, 2);
      else
        gl.uniform1i(u.u_heightsReady, 0);
      gl.disable(gl.CULL_FACE);
      // Smooth (alpha to coverage, where the canvas is multisampled) only if
      // chosen: see CutOut. (The alpha isn't written: the canvas would show the page through.)
      gl.uniform1f(u.u_coverage, smooth ? 1 : 0);

      for (const { ring, offsets, placements, cardArray, centre } of this.rings) {
        gl.uniform1f(u.u_ring, ring === Rings[0] ? 0 : 1);
        gl.uniform2fv(u.u_nearFade, NearFade());
        gl.uniform2f(u.u_fade, ring.outer, ring.outerBand);
        gl.uniform1f(u.u_aerial, ring.haze ? 1 : 0);
        gl.bindVertexArray(cardArray);
        gl.bindBuffer(gl.ARRAY_BUFFER, placements);
        // Runs of wedges on screen, each drawn from its place in the placements.
        // (The wedges are round where the ring was placed round: see PlaceStep.)
        const visible = FindVisibleSectors(this.visible, viewProjection, Math.max(0, ring.inner - PlaceSlack), ring.outer + PlaceSlack,
          ChartPoint(chart, centre[0], centre[1]), eye, chart, -220, 260);
        let first = 0;
        for (let sector = 0; sector < Sectors;) {
          if (!visible[sector]) {
            first += offsets.counts[sector++];
            continue;
          }
          let count = 0;
          while (sector < Sectors && visible[sector])
            count += offsets.counts[sector++];
          const stride = PlacementFloats * 4, start = first * stride;
          gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, start);
          gl.vertexAttribPointer(2, 3, gl.FLOAT, false, stride, start + 12);
          gl.vertexAttribPointer(3, 4, gl.FLOAT, false, stride, start + 24);
          gl.vertexAttribPointer(4, 3, gl.FLOAT, false, stride, start + 40);
          gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
          if (pass !== 'depth')
            this.CardsDrawn += count;
          first += count;
        }
      }
    };
    DrawCutOut(gl, smooth, drawPass, Settings.FoliagePrepass);
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    gl.enable(gl.CULL_FACE);
  }
}
