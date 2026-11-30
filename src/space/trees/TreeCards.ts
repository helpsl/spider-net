import { mat3, mat4, vec3, type ReadonlyMat4, type ReadonlyVec3 } from "gl-matrix";
import CreateShaderProgram from "../../utils/CreateShaderProgram";
import GetUniformLocation from "../../utils/GetUniformLocation";
import { AtmosphereGLSL, Exposure, ToneMapGLSL } from "../Atmosphere";
import UploadCardAtlas from "../CardAtlas";
import type DayNight from "../DayNight";
import { FindVisibleSectors, SectorOffsets, Sectors } from "../grass/Sectors";
import { Centre, HeightAboveGround, Position, Radius } from "../Planet";
import { ChartGLSL, ChartUniformNames, LogDepthGLSL, SetChartUniforms } from "../TerrainRenderer";
import TreeWorkerUrl from "./TreeWorker.ts?worker";
import { TreeFloatsPerVertex, type TreeMesh, type TreeReply, type TreeRequest, type TreeSpecies } from "./TreeTypes";
import { WoodsGLSL } from "./Woods";
import NearTrees from "./NearTrees";
import { NearFadeEnd, NearFadeStart } from "./TreeTypes";

/**
 * Forests, as cards: each tree a single quad facing the camera, showing a
 * picture of a real Verdant tree, as the grass's far meadow is drawn
 * (GrassCards).
 *
 * - The trees are grown on a worker (TreeWorker), lighter than Verdant's
 *   presets (fewer branch orders and branches, coarse leaves: they're a few
 *   pixels in the pictures), then rendered once into an atlas: each seen
 *   from Azimuths directions round it at Elevations heights (so a tree
 *   keeps its shape as the camera goes round it; see Azimuths).
 *   Its mipmaps keep each tree's coverage (UploadCardAtlas). A second atlas
 *   holds the crowns' normals, so the cards are lit by the real sun: the
 *   sunny side bright, the far side in shade.
 * - Where they grow is worked out on the GPU (placeVertexShader), as for
 *   the grass cards, but once per cell the player moves into, not every
 *   frame (written out with transform feedback, then read by the cards):
 *   a fixed grid of cells round the player, each cell's
 *   jittered spot on the terrain's chart, the land there (the terrain's own
 *   noise), and whether a tree stands there: on the forest-coloured land
 *   (from about 50 m above the sea up to the tree line, below the snow),
 *   not too steep, in woods with clearings (a slow noise), broadleaf lower
 *   down and conifers higher up. No CPU work per tree.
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

/** The trees grown: two broadleaf, two conifers (columns 0-1 and 2-3 of the atlas; see the vertex shader). */
export const Species: TreeSpecies[] = [
  { preset: 'oak', settings: { orders: 4, maxBranches: 1500, segsPerM: 2 }, leafScale: 1.7, tint: 1, trunkOrders: 1 },
  { preset: 'birch', settings: { orders: 4, maxBranches: 1500, segsPerM: 2 }, leafScale: 2.2, tint: 0.72, trunkOrders: 1 },
  { preset: 'pine', settings: { orders: 4, needlesPerM: 1200, segsPerM: 2 }, leafScale: 2.4, tint: 1, trunkOrders: 1 },
  { preset: 'spruce', settings: { orders: 3, needlesPerM: 800, segsPerM: 2 }, leafScale: 2.9, tint: 1, trunkOrders: 0 },
];
/**
 * Each tree's pictures: seen from Azimuths directions round it, at each of
 * Elevations heights (from the side up to TopElevation). A card shows the
 * pictures for the direction it's really seen from (blending the nearest
 * two each way), so a tree keeps its shape as the camera goes round it,
 * instead of turning with it.
 */
const Azimuths = 8, Elevations = 3;
/**
 * Each picture's size, pixels: 256 where the GPU takes a 4096-wide atlas
 * (nearly all do), else 128; mip levels down to 4 pixels.
 */
function CellPixelsFor(gl: WebGL2RenderingContext) {
  return gl.getParameter(gl.MAX_TEXTURE_SIZE) >= 256 * 2 * Azimuths ? 256 : 128;
}
/** The view heights the pictures show: from the side (0) up to this many radians above the ground. */
const TopElevation = 80 * Math.PI / 180;
/** The atlas: species in a 2 x 2 block grid, each block Azimuths across and Elevations up. */
const AtlasColumns = 2 * Azimuths, AtlasRows = 2 * Elevations;
/** Round the trees (transparent): dark foliage, so edges blend to it. */
const Background: [number, number, number] = [0.14, 0.24, 0.1];
/** How far smaller (further) pictures close the gaps between leaves (see UploadCardAtlas). */
const TreeFill = 0.85;
/** Round the trees in the normals' picture: facing the camera. */
const NormalBackground: [number, number, number] = [0.5, 0.5, 1];

/** Trees stand on a grid this many metres apart (one tree a cell, if the ground suits). */
export const FineSpacing = 9;
/**
 * Beyond Handover metres, one tree in Stride x Stride (the middle one of
 * each block) stands in for the rest: across the HandoverBand before it,
 * the others fade out one by one while it grows to cover for them. Further
 * off, those trees are drawn by the far ring, on a grid Stride times as
 * coarse: the same trees, at the same places, the same size, so there's
 * nothing to see when the rings hand over. (Separate grids for near and
 * far, as before, swapped trees in and out at the hand-over distance:
 * popping, most visibly on ridges against the sky.)
 */
const Stride = 3, Handover = 450, HandoverBand = 120;
/** How much bigger a tree standing in for its neighbours grows. */
const StandIn = 1.45;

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
/** Floats a tree's placement takes (see placeVertexShader): base, up, (size, species, order, yaw). */
const PlacementFloats = 10;

const bakeVertexShader = `#version 300 es
precision highp float;
layout (location = 0) in vec3 a_position;
layout (location = 1) in vec3 a_color;
layout (location = 2) in float a_ao;
uniform mat4 u_viewProjection;
uniform mat3 u_viewRotation;   // world to the picture's frame: right, up, towards the camera
uniform vec3 u_crownCentre;
uniform vec3 u_crownRadii;
out vec3 v_color;
out vec3 v_normal;
void main() {
  // Unlit (the cards are lit when drawn), with Verdant's ambient occlusion:
  // the inside of the crown darker.
  v_color = a_color * (0.45 + 0.55 * a_ao);
  // The crown's normal, not the leaf's: a leaf's own normal is mostly the
  // angle it happens to hang at; the crown's (an ellipsoid round it, its
  // surface normal at this point's direction) lights the tree as a rounded
  // mass, as it looks from a distance. In the picture's own frame.
  vec3 fromCentre = (a_position - u_crownCentre) / (u_crownRadii * u_crownRadii);
  v_normal = u_viewRotation * normalize(fromCentre + vec3(0.0, 1e-4, 0.0));
  gl_Position = u_viewProjection * vec4(a_position, 1.0);
}`;

// Two pictures at once: colour, and the normal (in the picture's frame, 0..1).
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
out vec4 t_tree;    // size (0: no tree here), species (+4 if it stands in for its neighbours further off), order (when it fades), yaw
${ChartGLSL}
${WoodsGLSL}

void main() {
  gl_Position = vec4(0.0);
  t_base = vec3(0.0);
  t_up = vec3(0.0);
  t_tree = vec4(0.0);
  // The fine cell this is (the far ring's cells are the middle of a block of them):
  // everything about a tree comes from it, so both rings agree.
  vec2 cell = (u_playerCell + a_cell) * u_stride + floor(u_stride / 2.0);
  ivec2 c = ivec2(cell);
  ivec2 inBlock = ((c % ${Stride}) + ${Stride}) % ${Stride};
  float standsIn = inBlock == ivec2(${Math.floor(Stride / 2)}) ? 4.0 : 0.0;
  vec2 w = (cell + 0.1 + 0.8 * vec2(cellHash(c, 1), cellHash(c, 2))) * ${FineSpacing.toFixed(1)};
  // Woods with clearings, on forest land (see WoodsGLSL: the terrain shades the floor under them).
  if (cellHash(c, 6) > wooded(w))
    return;
  // At about the detail the terrain's mesh shows at that distance (so the
  // tree stands on it), coarser still for the slope.
  float detail = clamp(length(w - u_detailCentre) * 0.04, 1.0, 32.0);
  vec3 offset, up, o, u;
  float land = landAt(w, detail, offset, up);
  if (cellHash(c, 7) > forestLand(land))
    return;
  float coarse = max(detail, 8.0);
  float rise = length(vec2(landAt(w + vec2(6.0, 0.0), coarse, o, u) - land, landAt(w + vec2(0.0, 6.0), coarse, o, u) - land)) / 6.0;
  if (rise > 0.6)
    return;
  // Broadleaf lower down, conifers higher up (mixed between).
  float conifer = smoothstep(85.0, 140.0, land + (cellHash(c, 8) - 0.5) * 50.0);
  float species = (conifer > 0.5 ? 2.0 : 0.0) + step(0.5, cellHash(c, 5));
  // A little into the ground, so it never stands above it where the terrain's mesh is coarser.
  t_base = offset + up * (land - 0.4);
  t_up = up;
  t_tree = vec4(0.9 + 0.45 * cellHash(c, 4), species + standsIn, cellHash(c, 3), cellHash(c, 9) * 6.2831853);
}`;

const placeFragmentShader = `#version 300 es
precision mediump float;
out vec4 outColor;
void main() { outColor = vec4(0.0); }`;

const cardVertexShader = `#version 300 es
precision highp float;
layout (location = 0) in vec2 a_corner;   // -1..1 across the card
layout (location = 1) in vec3 a_base;     // instance: the tree's placement (see placeVertexShader)
layout (location = 2) in vec3 a_up;
layout (location = 3) in vec4 a_tree;
uniform mat4 u_viewProjection;            // camera-relative
uniform vec3 u_anchorFromCamera;          // the anchor's surface point, relative to the camera
uniform vec3 u_chartX;                    // the chart's X axis: trees' headings are from it
uniform vec3 u_aroundFromCamera;          // the player
uniform float u_ring;                     // 0 near, 1 far
uniform float u_near;                     // 1 once the trees close up are drawn in 3D (NearTrees)
uniform vec2 u_fade;                      // this ring's outer distance and band
uniform vec3 u_trees[${Species.length}];  // per species: the card's half size, its centre's height, (unused)
uniform float u_time;
uniform float u_haze;                     // 1: work out the air between
out vec2 v_uv;
out float v_azimuth;                      // which pictures: round the tree (0..Azimuths)...
out float v_elevation;                    // ... and up (0..Elevations - 1)
out float v_species;
out float v_fade;                         // 1 solid; less while fading in or out (see the fragment shader)
out vec3 v_up;
out vec3 v_fromCamera;
out vec3 v_inscatter;
out vec3 v_transmittance;
// The card's frame (its pictures' normals are in it): right, up, towards the camera.
out vec3 v_right;
out vec3 v_cardUp;
out vec3 v_toCamera;
${LogDepthGLSL}
${AtmosphereGLSL}

void hide() {
  gl_Position = vec4(0.0, 0.0, 2.0, 1.0);   // outside the view: nothing drawn
  v_uv = vec2(0.0); v_azimuth = 0.0; v_elevation = 0.0; v_species = 0.0; v_fade = 0.0; v_up = vec3(0.0); v_fromCamera = vec3(0.0);
  v_inscatter = vec3(0.0); v_transmittance = vec3(0.0); v_right = vec3(0.0); v_cardUp = vec3(0.0); v_toCamera = vec3(0.0);
}

void main() {
  if (a_tree.x <= 0.0) { hide(); return; }
  vec3 base = u_anchorFromCamera + a_base;
  vec3 up = a_up;

  // Handing over (see Stride): near, a tree that stands in for its
  // neighbours grows towards the hand-over distance, and the rest fade out,
  // one by one; far, only those trees, at their grown size. Then fading
  // out one by one at the far edge.
  float distance = length(base - u_aroundFromCamera);
  float order = a_tree.z;
  bool standsIn = a_tree.y >= 4.0;
  float size = 1.0, fade = 1.0;
  if (u_ring < 0.5) {
    if (standsIn) {
      if (distance >= ${Handover.toFixed(1)}) { hide(); return; }
      size = 1.0 + ${(StandIn - 1).toFixed(2)} * smoothstep(${(Handover - HandoverBand).toFixed(1)}, ${Handover.toFixed(1)}, distance);
    } else {
      float leaves = ${(Handover - 8).toFixed(1)} - ${(HandoverBand - 8).toFixed(1)} * order;
      // Leaving whole, at its own distance: fading by coverage left every tree
      // in the band partly covered, which GPUs show as grain.
      if (distance > leaves) { hide(); return; }
    }
    // Close up, the tree is drawn in 3D instead (NearTrees), once that's
    // ready: whole, switching at its own distance (NearSwitch).
    if (u_near > 0.5 && distance < ${NearFadeStart.toFixed(1)} + ${(NearFadeEnd - NearFadeStart).toFixed(1)} * order) { hide(); return; }
  } else {
    if (distance < ${Handover.toFixed(1)}) { hide(); return; }
    size = ${StandIn.toFixed(2)};
    float leaves = u_fade.x - u_fade.y * order;
    if (distance > leaves) { hide(); return; }
  }
  if (fade <= 0.0) { hide(); return; }
  size *= a_tree.x;
  vec3 tree = u_trees[int(mod(a_tree.y, 4.0))];

  // Facing the camera. Brought towards it (and shrunk to match), so the
  // ground doesn't cut through its lower half when seen from above.
  vec3 centre = base + up * tree.y * size;
  float toCentre = length(centre);
  vec3 toCamera = -centre / toCentre;
  vec3 x = normalize(u_chartX - up * dot(u_chartX, up));
  vec3 right = cross(up, toCamera);
  right = length(right) > 1e-3 ? normalize(right) : x;
  // Facing the camera fully. (Close up, where that made a tree lean back
  // as it was looked up at, trees are drawn in 3D: NearTrees. Kept upright
  // instead, cards showed vertical streaks through their crowns.)
  vec3 cardUp = cross(toCamera, right);
  vec3 facing = cross(right, cardUp);

  // Which pictures: the direction it's seen from, in the tree's own frame
  // (turned by its heading), as the pictures were taken.
  vec3 z = cross(x, up);
  float azimuth = atan(dot(toCamera, x), dot(toCamera, z)) - a_tree.w;
  v_azimuth = fract(azimuth / 6.2831853) * ${Azimuths.toFixed(1)};
  float elevation = asin(clamp(dot(toCamera, up), 0.0, 1.0));
  v_elevation = min(elevation / ${(TopElevation / (Elevations - 1)).toFixed(4)}, ${(Elevations - 1).toFixed(1)});
  v_species = mod(a_tree.y, 4.0);
  v_fade = fade;

  vec2 corner = a_corner;
  // Swaying a little at the top.
  corner.x += step(0.0, corner.y) * sin(u_time * 0.8 + order * 6.283) * 0.012;
  // Only when looking down on it: seen from the side, pulling it forward
  // would draw it in front of a ridge it stands just behind.
  float pull = min(tree.x * size, toCentre * 0.5) * smoothstep(0.15, 0.6, dot(toCamera, up));
  float shrink = (toCentre - pull) / toCentre;
  vec3 world = centre + toCamera * pull + (right * corner.x + cardUp * corner.y) * tree.x * size * shrink;

  v_uv = a_corner * 0.5 + 0.5;
  v_up = up;
  v_fromCamera = world;
  v_right = right;
  v_cardUp = cardUp;
  v_toCamera = facing;
  // The air between, for the far ring: per vertex, as the terrain's.
  float far = length(world);
  v_transmittance = vec3(1.0);
  v_inscatter = u_haze > 0.0 ? scattering(world / far, far, 2, v_transmittance) : vec3(0.0);
  gl_Position = logDepth(u_viewProjection * vec4(world, 1.0));
}`;

const cardFragmentShader = `#version 300 es
precision highp float;
in vec2 v_uv;
in float v_azimuth;
in float v_elevation;
in float v_species;
in float v_fade;
in vec3 v_up;
in vec3 v_fromCamera;
in vec3 v_inscatter;
in vec3 v_transmittance;
in vec3 v_right;
in vec3 v_cardUp;
in vec3 v_toCamera;
uniform sampler2D u_atlas;
uniform sampler2D u_normals;   // the crowns' normals, as the pictures (see bakeVertexShader)
uniform vec2 u_atlasSize;      // pixels
uniform float u_coverage;      // 1: alpha to coverage is on (the canvas is multisampled), else a dither stands in
uniform vec3 u_toSun;
uniform vec3 u_sunColor;
uniform vec3 u_ambient;
uniform vec3 u_moonColor;
out vec4 outColor;
${ToneMapGLSL}

// Where in the atlas the picture of this species from (azimuth, elevation) is.
vec2 cellOf(float azimuth, float elevation) {
  vec2 block = vec2(mod(v_species, 2.0), floor(v_species / 2.0));
  return (block * vec2(${Azimuths.toFixed(1)}, ${Elevations.toFixed(1)}) + vec2(azimuth, elevation) + v_uv)
    / vec2(${AtlasColumns.toFixed(1)}, ${AtlasRows.toFixed(1)});
}

void main() {
  // The mip level from how the card's own coordinates change across a
  // pixel ('at' below jumps between pictures, which would pick the smallest).
  vec2 scale = 1.0 / vec2(${AtlasColumns.toFixed(1)}, ${AtlasRows.toFixed(1)});
  vec2 dx = dFdx(v_uv) * scale, dy = dFdy(v_uv) * scale;
  // How sharply to cut the leaves out: their edges are about a texel wide
  // at the level drawn, and should be about a pixel wide on screen, for
  // smooth (antialiased, by coverage) silhouettes against the sky.
  float texels = min(length(dx * u_atlasSize), length(dy * u_atlasSize));
  // Sharper still when the picture is small on screen (texels >= 1): there,
  // a soft edge leaves much of a crown partly covered, which phones show as
  // grain against the sky.
  float edge = texels >= 1.0 ? 0.15 : max(texels * 0.3, 1e-3);

  // The pictures nearest the direction it's seen from (round, and up),
  // crossfaded over a band round each switch: the outline is the union of
  // the two, each fully covered (averaging them would leave the tree
  // see-through, and partly covering one shows as dots or stripes); the
  // colour is blended.
  float a0 = floor(v_azimuth), e0 = floor(v_elevation);
  float wa = smoothstep(0.4, 0.6, v_azimuth - a0), we = smoothstep(0.4, 0.6, v_elevation - e0);
  float a1 = mod(a0 + 1.0, ${Azimuths.toFixed(1)}), e1 = min(e0 + 1.0, ${(Elevations - 1).toFixed(1)});
  vec3 colour = vec3(0.0);
  float alpha = 0.0, total = 0.0;
  vec2 dominant = cellOf(wa < 0.5 ? a0 : a1, we < 0.5 ? e0 : e1);
  for (int k = 0; k < 4; k++) {
    float w = (k % 2 == 0 ? 1.0 - wa : wa) * (k < 2 ? 1.0 - we : we);
    if (w <= 0.0) continue;
    vec4 p = textureGrad(u_atlas, cellOf(k % 2 == 0 ? a0 : a1, k < 2 ? e0 : e1), dx, dy);
    float cut = clamp((p.a - 0.5) / edge + 0.5, 0.0, 1.0);
    colour += p.rgb * w * cut;
    total += w * cut;
    // Full coverage from each picture in play, not partial: partial
    // coverage shows as dots or stripes (most GPUs dither it).
    alpha = max(alpha, cut);
  }
  alpha *= v_fade;
  // Without multisampling, a fixed dither stands in for coverage.
  float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  if (alpha < (u_coverage > 0.5 ? 0.02 : dither))
    discard;
  colour /= max(total, 1e-4);
  vec3 local = textureGrad(u_normals, dominant, dx, dy).xyz * 2.0 - 1.0;
  vec3 n = normalize(normalize(v_right) * local.x + normalize(v_cardUp) * local.y + normalize(v_toCamera) * local.z);
  // Lit as a crown of leaves, by the real sun: the sunny side bright, the
  // far side in shade (light still wraps a little round, through the
  // leaves); the sky from above; a little glow when the sun's behind it.
  vec3 up = normalize(v_up);
  vec3 toEye = normalize(-v_fromCamera);
  float sun = max(dot(n, u_toSun) * 0.6 + 0.4, 0.0);
  float sky = 0.8 + 0.3 * dot(n, up);
  float through = pow(max(dot(-toEye, u_toSun), 0.0), 6.0) * 0.2;
  vec3 light = u_ambient * sky + u_sunColor * (0.95 * sun + through) + u_moonColor * 0.35 * (0.5 + 0.5 * max(dot(n, up), 0.0));
  outColor = vec4(colour * light * v_transmittance + toneMap(v_inscatter), u_coverage > 0.5 ? alpha : 1.0);
}`;

export default class TreeCards {
  private readonly gl: WebGL2RenderingContext;
  private readonly program: WebGLProgram;
  private readonly uniforms: Record<string, WebGLUniformLocation>;
  private readonly placeProgram: WebGLProgram;
  private readonly placeUniforms: Record<string, WebGLUniformLocation | null>;
  private readonly feedback: WebGLTransformFeedback;
  /**
   * Per ring: its cells round the player (SectorOffsets), a vertex array of
   * them for placing, the placements (PlacementFloats a cell, in the same
   * order, written by placeVertexShader), a vertex array drawing cards from
   * them, and the player's cell and chart they were placed for.
   */
  private readonly rings: {
    ring: Ring, offsets: ReturnType<typeof SectorOffsets>, cellArray: WebGLVertexArrayObject, placements: WebGLBuffer,
    cardArray: WebGLVertexArrayObject, placedFor: string,
  }[];
  private readonly visible = new Uint8Array(Sectors);
  private atlas: WebGLTexture | null = null;
  private normals: WebGLTexture | null = null;
  private atlasSize: [number, number] = [1, 1];
  /** Per species: card half size, centre height, unused (u_trees). */
  private readonly trees = new Float32Array(Species.length * 3);
  private worker: Worker | null = null;
  private time = 0;
  /** Cards drawn last frame (2 triangles each), for checking the cost. */
  CardsDrawn = 0;
  /** The trees close up, in 3D. */
  private readonly near: NearTrees;
  private nearReady = false;

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.program = CreateShaderProgram(gl, cardVertexShader, cardFragmentShader);
    this.near = new NearTrees(gl);
    this.uniforms = Object.fromEntries(['u_viewProjection', 'u_anchorFromCamera', 'u_chartX', 'u_aroundFromCamera', 'u_ring', 'u_near', 'u_fade', 'u_trees', 'u_time', 'u_haze',
      'u_logDepthFar', 'u_centreFromCamera', 'u_exposure', 'u_atlas', 'u_normals', 'u_atlasSize', 'u_coverage', 'u_toSun', 'u_sunColor', 'u_ambient', 'u_moonColor']
      .map((name) => [name, GetUniformLocation(gl, this.program, name)]));
    this.placeProgram = CreateShaderProgram(gl, placeVertexShader, placeFragmentShader,
      [{ varyings: ['t_base', 't_up', 't_tree'], bufferMode: gl.INTERLEAVED_ATTRIBS }]);
    // (Placing doesn't use the anchor's position relative to the camera: placements are relative to the anchor.)
    this.placeUniforms = {
      u_anchorFromCamera: null,
      ...Object.fromEntries(['u_playerCell', 'u_stride', 'u_detailCentre', ...ChartUniformNames.filter((name) => name !== 'u_anchorFromCamera')]
        .map((name) => [name, GetUniformLocation(gl, this.placeProgram, name)])),
    };
    this.feedback = gl.createTransformFeedback()!;

    const corners = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, corners);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    this.rings = Rings.map((ring) => {
      const offsets = SectorOffsets(FineSpacing * ring.stride, ring.inner, ring.outer);
      const count = offsets.cells.length / 2;
      const cellArray = gl.createVertexArray()!;
      gl.bindVertexArray(cellArray);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, offsets.cells, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 2, gl.SHORT, false, 4, 0);
      const placements = gl.createBuffer()!;
      gl.bindBuffer(gl.ARRAY_BUFFER, placements);
      gl.bufferData(gl.ARRAY_BUFFER, count * PlacementFloats * 4, gl.DYNAMIC_COPY);
      const cardArray = gl.createVertexArray()!;
      gl.bindVertexArray(cardArray);
      gl.bindBuffer(gl.ARRAY_BUFFER, corners);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, placements);
      for (const location of [1, 2, 3]) {
        gl.enableVertexAttribArray(location);
        gl.vertexAttribDivisor(location, 1);
      }
      gl.bindVertexArray(null);
      gl.bindBuffer(gl.ARRAY_BUFFER, null);
      return { ring, offsets, cellArray, placements, cardArray, placedFor: '' };
    });
  }

  /** How far the trees reach from the player, metres: none are drawn from higher above the ground than this. */
  static get Reach() {
    return Rings[Rings.length - 1].outer;
  }

  /** Starts growing the trees on a worker (once); the pictures are rendered when they arrive. */
  private startGrowing() {
    if (this.worker)
      return;
    this.worker = new Worker(TreeWorkerUrl);
    this.worker.onmessage = (event: MessageEvent<TreeReply>) => {
      this.bake(event.data.trees);
      this.worker?.terminate();
    };
    const request: TreeRequest = { species: Species };
    this.worker.postMessage(request);
  }

  /**
   * Renders the atlases: each tree seen from each direction round it and
   * each height (colour, and the crown's normals), framed by its size; then
   * their mipmaps. Leaves the default framebuffer and viewport bound.
   */
  private bake(trees: TreeMesh[]) {
    const { gl } = this;
    const cellPixels = CellPixelsFor(gl), maxLevel = Math.log2(cellPixels) - 2;
    const width = cellPixels * AtlasColumns, height = cellPixels * AtlasRows;
    const targets = [0, 1].map(() => {
      const texture = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      return texture;
    });
    const depth = gl.createRenderbuffer()!;
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, width, height);
    const framebuffer = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, targets[0], 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, targets[1], 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    gl.clearBufferfv(gl.COLOR, 0, [Background[0], Background[1], Background[2], 0]);
    gl.clearBufferfv(gl.COLOR, 1, [...NormalBackground, 0]);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    const program = CreateShaderProgram(gl, bakeVertexShader, bakeFragmentShader);
    gl.useProgram(program);
    const location = (name: string) => GetUniformLocation(gl, program, name);
    const viewProjectionLocation = location('u_viewProjection');
    const viewRotationLocation = location('u_viewRotation'), crownCentreLocation = location('u_crownCentre'), crownRadiiLocation = location('u_crownRadii');
    const view = mat4.create(), projection = mat4.create(), viewProjection = mat4.create();

    trees.forEach((tree, species) => {
      // The card: square, round the tree's middle, big enough for its crown.
      const half = Math.max(tree.Height / 2, tree.Radius) * 1.06;
      const centreHeight = tree.Height / 2;
      this.trees.set([half, centreHeight, 0], species * 3);
      const vao = gl.createVertexArray()!;
      gl.bindVertexArray(vao);
      const vertices = gl.createBuffer()!, indices = gl.createBuffer()!;
      gl.bindBuffer(gl.ARRAY_BUFFER, vertices);
      gl.bufferData(gl.ARRAY_BUFFER, tree.Vertices, gl.STATIC_DRAW);
      const stride = TreeFloatsPerVertex * 4;
      [[0, 3, 0], [1, 3, 3], [2, 1, 6]].forEach(([attribute, size, offset]) => {
        gl.enableVertexAttribArray(attribute);
        gl.vertexAttribPointer(attribute, size, gl.FLOAT, false, stride, offset * 4);
      });
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, tree.Indices, gl.STATIC_DRAW);
      mat4.ortho(projection, -half, half, -half, half, 0.1, half * 6);
      // The crown: an ellipsoid round the upper part of the tree.
      gl.uniform3f(crownCentreLocation, 0, tree.Height * 0.6, 0);
      gl.uniform3f(crownRadiiLocation, Math.max(tree.Radius, tree.Height * 0.2), tree.Height * 0.45, Math.max(tree.Radius, tree.Height * 0.2));
      const block = [species % 2, Math.floor(species / 2)];
      for (let e = 0; e < Elevations; e++)
        for (let a = 0; a < Azimuths; a++) {
          // Seen from `elevation` above the ground, at `azimuth` round it (as the
          // card shader works them out: towards the camera is (sin, -, cos) of
          // the azimuth in the tree's frame), the card facing that way.
          const elevation = TopElevation * e / (Elevations - 1), azimuth = a / Azimuths * Math.PI * 2;
          const ce = Math.cos(elevation), se = Math.sin(elevation), sa = Math.sin(azimuth), ca = Math.cos(azimuth);
          const toCamera = [ce * sa, se, ce * ca];
          const cardUp: [number, number, number] = [-se * sa, ce, -se * ca];
          const distance = half * 3;
          mat4.lookAt(view, [toCamera[0] * distance, centreHeight + toCamera[1] * distance, toCamera[2] * distance], [0, centreHeight, 0], cardUp);
          mat4.multiply(viewProjection, projection, view);
          gl.uniformMatrix4fv(viewProjectionLocation, false, viewProjection);
          gl.uniformMatrix3fv(viewRotationLocation, false, mat3.fromMat4(mat3.create(), view));
          gl.viewport((block[0] * Azimuths + a) * cellPixels, (block[1] * Elevations + e) * cellPixels, cellPixels, cellPixels);
          gl.drawElements(gl.TRIANGLES, tree.Indices.length, gl.UNSIGNED_INT, 0);
        }
      gl.bindVertexArray(null);
      gl.deleteVertexArray(vao);
      gl.deleteBuffer(vertices);
      gl.deleteBuffer(indices);
    });

    const pixels = [0, 1].map((i) => {
      const data = new Uint8Array(width * height * 4);
      gl.readBuffer(gl.COLOR_ATTACHMENT0 + i);
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, data);
      return data;
    });
    gl.readBuffer(gl.COLOR_ATTACHMENT0);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.enable(gl.CULL_FACE);
    gl.deleteFramebuffer(framebuffer);
    gl.deleteRenderbuffer(depth);
    targets.forEach((texture) => gl.deleteTexture(texture));
    gl.deleteProgram(program);
    this.atlasSize = [width, height];
    this.atlas = UploadCardAtlas(gl, pixels[0], width, height, AtlasColumns, AtlasRows, cellPixels, maxLevel, Background, TreeFill);
    this.normals = UploadCardAtlas(gl, pixels[1], width, height, AtlasColumns, AtlasRows, cellPixels, maxLevel, NormalBackground, TreeFill);
    // The same trees, for drawing close up.
    this.near.Bake(trees);
    this.nearReady = true;
  }

  /**
   * Works out where a ring's trees stand round the player's cell (see
   * placeVertexShader), into its placements buffer.
   */
  private place(r: TreeCards['rings'][number], playerCell: [number, number], detailCentre: [number, number], eye: ReadonlyVec3,
    chart: { Anchor: ReadonlyVec3, AxisX: ReadonlyVec3, AxisZ: ReadonlyVec3 }) {
    const { gl } = this;
    const u = this.placeUniforms as Record<string, WebGLUniformLocation>;
    gl.useProgram(this.placeProgram);
    gl.uniform2f(u.u_playerCell, playerCell[0], playerCell[1]);
    gl.uniform1f(u.u_stride, r.ring.stride);
    gl.uniform2f(u.u_detailCentre, detailCentre[0], detailCentre[1]);
    SetChartUniforms(gl, u, eye, chart);
    gl.bindVertexArray(r.cellArray);
    gl.enable(gl.RASTERIZER_DISCARD);
    gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, this.feedback);
    gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, r.placements);
    gl.beginTransformFeedback(gl.POINTS);
    gl.drawArrays(gl.POINTS, 0, r.offsets.cells.length / 2);
    gl.endTransformFeedback();
    gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, null);
    gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null);
    gl.disable(gl.RASTERIZER_DISCARD);
    gl.bindVertexArray(null);
  }

  /**
   * Draws the trees round `around` (the player; world position, doubles).
   * @param viewProjection Camera-relative (the camera at `eye`).
   */
  Draw(viewProjection: ReadonlyMat4, eye: ReadonlyVec3, chart: { Anchor: ReadonlyVec3, AxisX: ReadonlyVec3, AxisZ: ReadonlyVec3, Version: number },
    around: ReadonlyVec3, dayNight: DayNight, logDepthFar: number, deltaTime: number) {
    this.CardsDrawn = 0;
    if (HeightAboveGround(around) > TreeCards.Reach)
      return;
    this.startGrowing();
    if (!this.atlas)
      return;
    const { gl, uniforms: u } = this;
    this.time += deltaTime;

    // The player on the chart; each ring's trees placed again whenever the
    // player's moved into another of its cells (or the chart's moved).
    const a = chart.Anchor;
    const fromCentre = vec3.sub(Position(), around, Centre);
    const along = vec3.dot(fromCentre, a);
    const pu = Radius * vec3.dot(fromCentre, chart.AxisX) / along;
    const pv = Radius * vec3.dot(fromCentre, chart.AxisZ) / along;
    // The terrain's detail under the trees is reckoned from the player's
    // coarse cell, the same for both rings, so a tree stands at the same
    // height in either (each ring is placed again whenever that changes).
    const coarse = FineSpacing * Stride;
    const detailCentre: [number, number] = [Math.round(pu / coarse) * coarse, Math.round(pv / coarse) * coarse];
    for (const r of this.rings) {
      const spacing = FineSpacing * r.ring.stride;
      const cell: [number, number] = [Math.round(pu / spacing), Math.round(pv / spacing)];
      const key = `${chart.Version} ${cell[0]} ${cell[1]} ${detailCentre[0]} ${detailCentre[1]}`;
      if (r.placedFor !== key) {
        this.place(r, cell, detailCentre, eye, chart);
        r.placedFor = key;
      }
    }

    gl.useProgram(this.program);
    gl.uniformMatrix4fv(u.u_viewProjection, false, viewProjection);
    gl.uniform3f(u.u_anchorFromCamera, Centre[0] + a[0] * Radius - eye[0], Centre[1] + a[1] * Radius - eye[1], Centre[2] + a[2] * Radius - eye[2]);
    gl.uniform3fv(u.u_chartX, chart.AxisX);
    gl.uniform3f(u.u_aroundFromCamera, around[0] - eye[0], around[1] - eye[1], around[2] - eye[2]);
    gl.uniform3fv(u.u_trees, this.trees);
    gl.uniform1f(u.u_time, this.time);
    gl.uniform1f(u.u_logDepthFar, logDepthFar);
    gl.uniform3f(u.u_centreFromCamera, Centre[0] - eye[0], Centre[1] - eye[1], Centre[2] - eye[2]);
    gl.uniform1f(u.u_exposure, Exposure(dayNight.SunColor));
    gl.uniform3fv(u.u_toSun, dayNight.ToSun);
    gl.uniform3fv(u.u_sunColor, dayNight.SunColor);
    gl.uniform3fv(u.u_ambient, dayNight.Ambient);
    gl.uniform3fv(u.u_moonColor, dayNight.Daylight < 0.5 ? dayNight.LightColor : [0, 0, 0]);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.atlas);
    gl.uniform1i(u.u_atlas, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.normals);
    gl.uniform1i(u.u_normals, 1);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform2f(u.u_atlasSize, this.atlasSize[0], this.atlasSize[1]);
    gl.disable(gl.CULL_FACE);
    // Alpha to coverage, where the canvas is multisampled: smooth leaf edges
    // and crossfades. (The alpha isn't written: the canvas would show the page through.)
    const coverage = gl.getParameter(gl.SAMPLES) > 1;
    gl.uniform1f(u.u_coverage, coverage ? 1 : 0);
    if (coverage)
      gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    gl.colorMask(true, true, true, false);

    for (const { ring, offsets, placements, cardArray } of this.rings) {
      gl.uniform1f(u.u_ring, ring === Rings[0] ? 0 : 1);
      gl.uniform1f(u.u_near, this.nearReady ? 1 : 0);
      gl.uniform2f(u.u_fade, ring.outer, ring.outerBand);
      gl.uniform1f(u.u_haze, ring.haze ? 1 : 0);
      gl.bindVertexArray(cardArray);
      gl.bindBuffer(gl.ARRAY_BUFFER, placements);
      // Runs of wedges on screen, each drawn from its place in the placements.
      const visible = FindVisibleSectors(this.visible, viewProjection, ring.inner, ring.outer, around, eye, chart, -220, 260);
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
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
        this.CardsDrawn += count;
        first += count;
      }
    }
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    gl.colorMask(true, true, true, true);
    gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    gl.enable(gl.CULL_FACE);
    // The trees close up, in 3D.
    this.near.Draw(viewProjection, eye, chart, around, dayNight, logDepthFar);
  }
}
