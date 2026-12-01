import { mat4, vec3, type ReadonlyVec3 } from "gl-matrix";
import type GraphicsDevice from "../../core/GraphicsDevice";
import { UniformRing } from "../../core/GraphicsDevice";
import UniformStruct from "../../core/UniformStruct";
import { AtmosphereWGSL, ToneMapWGSL } from "../Atmosphere";
import UploadCardAtlas, { NextFrame, ReadPixelsAsync, UploadBufferAsync } from "../CardAtlas";
import type DayNight from "../DayNight";
import { FindVisibleSectors, SectorOffsets, Sectors } from "../grass/Sectors";
import { Centre, HeightAboveGround, Position, Radius } from "../Planet";
import { ChartWGSL, LogDepthWGSL, ModWGSL, SceneLayout, SceneWGSL, type SceneBinding } from "../Scene";
import TreeWorkerUrl from "./TreeWorker.ts?worker";
import Verdant, { PlantBuffers, WithSettings } from "../../verdant/VerdantGenerator";
import { GrowSeason } from "../../verdant/Season";
import { type TreeMesh, type TreeReply, type TreeRequest, type TreeSpecies } from "./TreeTypes";
import { WoodsWGSL } from "./Woods";
import NearTrees, { BakeFlipY, TreeVertexLayout } from "./NearTrees";
import { NearFadeEnd, NearFadeStart } from "./TreeTypes";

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
 *   Its mipmaps keep each tree's coverage (UploadCardAtlas). A second atlas
 *   holds the crowns' normals, so the cards are lit by the real sun: the
 *   sunny side bright, the far side in shade.
 * - Where they grow is worked out on the GPU (placeShader, a compute
 *   shader), as for the grass cards, but once per cell the player moves
 *   into, not every frame (written into a buffer the cards then read as
 *   their instances): a fixed grid of cells round the player, each cell's
 *   jittered spot on the terrain's chart, the land there (the terrain's own
 *   noise), and whether a tree stands there: on the forest-coloured land
 *   (from about 50 m above the sea up to the tree line, below the snow),
 *   not too steep, in woods with clearings (a slow noise), broadleaf lower
 *   down and conifers higher up. No CPU work per tree.
 * - Two rings on one grid: every tree nearby; further off, one tree in
 *   nine, grown to stand in for the rest (see Stride), out to 1.6 km. The
 *   same trees at the same places in both, so they hand over invisibly.
 * - Smooth silhouettes: the frame is multisampled, and alpha to coverage
 *   antialiases the cut-out leaves and crossfades pictures and fading trees.
 * - Seen through the air (aerial perspective) like the terrain, so distant
 *   woods fade into the haze with it.
 * - Only wedges on screen are drawn (see Sectors).
 */

/** Steps of the year the trees' pictures are rendered again at (every 3 minutes: see DayNight.DaysPerYear). */
const SeasonSteps = 32;

/** The trees grown: two broadleaf, two conifers (columns 0-1 and 2-3 of the atlas; see the vertex shader). */
export const Species: TreeSpecies[] = [
  { preset: 'oak', settings: { orderCount: 4, maxAxes: 1500, orders: [{ segmentsPerM: 2 }] }, leafScale: 1.7, tint: 1, trunkOrders: 1 },
  { preset: 'birch', settings: { orderCount: 4, maxAxes: 1500, orders: [{ segmentsPerM: 2 }] }, leafScale: 2.2, tint: 0.72, trunkOrders: 1 },
  // (Verdant's pine preset leaves its needles' abscission at the default, 1:
  // they'd all fall in autumn. Pines keep theirs, as its spruce does.)
  { preset: 'pine', settings: { orderCount: 4, orders: [{ segmentsPerM: 2, needles: { perM: 1200 }, leaf: { abscission01: 0 } }] }, leafScale: 2.4, tint: 1, trunkOrders: 1 },
  { preset: 'spruce', settings: { orderCount: 3, orders: [{ segmentsPerM: 2, needles: { perM: 800 } }] }, leafScale: 2.9, tint: 1, trunkOrders: 0 },
];
/**
 * Each tree's pictures (octahedral impostors): Frames x Frames views spread
 * evenly over the hemisphere above it, from the horizon all round to
 * straight down from above (a hemi-octahedral map: see frameDirection). A
 * card shows the three views nearest the direction it's really seen from,
 * blended by how near each is, each lined up through the tree's centre
 * (see the cards' vertex shader), so a tree keeps its shape as the camera
 * moves round it or over it, with no turning and no switch between views.
 */
const Frames = 8;
/**
 * Each view's size, pixels: 160 where the GPU takes a 2,560-wide atlas
 * (all WebGPU devices do), else 128; mip levels down to 4 or 5 pixels.
 */
function CellPixelsFor(gpu: GraphicsDevice) {
  return gpu.Device.limits.maxTextureDimension2D >= 160 * 2 * Frames ? 160 : 128;
}
/** The atlas: species in a 2 x 2 block grid, each block Frames x Frames views. */
const AtlasCells = 2 * Frames;

/** The direction (tree frame: y up) that view (i, j) is taken from: the hemi-octahedral map, decoded. */
function FrameDirection(i: number, j: number): [number, number, number] {
  const ex = i / (Frames - 1) * 2 - 1, ey = j / (Frames - 1) * 2 - 1;
  const tx = (ex + ey) / 2, tz = (ex - ey) / 2;
  const y = Math.max(1 - Math.abs(tx) - Math.abs(tz), 0);
  const length = Math.hypot(tx, y, tz);
  return [tx / length, y / length, tz / length];
}

/** The same, and finding the views round a direction, in WGSL. */
const FramesWGSL = `
const Frames = ${Frames.toFixed(1)};
fn frameDirection(cell: vec2f) -> vec3f {
  let e = cell / (Frames - 1.0) * 2.0 - 1.0;
  let t = vec2f(e.x + e.y, e.x - e.y) * 0.5;
  return normalize(vec3f(t.x, max(1.0 - abs(t.x) - abs(t.y), 0.0), t.y));
}
// A view's picture axes: right and up across it, as it was taken (mat4.lookAt with y up).
struct FrameAxes {
  right: vec3f,
  up: vec3f,
};
fn frameAxes(d: vec3f) -> FrameAxes {
  let right = normalize(vec3f(d.z, 0.0, -d.x));
  return FrameAxes(right, cross(d, right));
}
// Where direction d (y up; below the horizon counts as on it) falls among
// the views: the corner of its grid square, and how far across it.
struct FrameGrid {
  base: vec2f,
  f: vec2f,
};
fn frameGrid(direction: vec3f) -> FrameGrid {
  var d = direction;
  d.y = max(d.y, 0.0);
  d /= abs(d.x) + abs(d.y) + abs(d.z);
  let e = vec2f(d.x + d.z, d.x - d.z);
  let g = (e * 0.5 + 0.5) * (Frames - 1.0);
  let base = clamp(floor(g), vec2f(0.0), vec2f(Frames - 2.0));
  return FrameGrid(base, g - base);
}
`;

/** Round the trees (transparent): dark foliage, so edges blend to it. */
const Background: [number, number, number] = [0.14, 0.24, 0.1];
/** Most triangles of trees drawn into the atlas in a frame, while baking. */
const BakeTriangles = 1_500_000;
/** The same, for the pictures rendered again as the season moves on (taking longer, with the old ones drawn meanwhile). */
const SeasonBakeTriangles = 250_000;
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
/** Floats a tree's placement takes (see placeShader): base, up, (size, species, order, yaw). */
const PlacementFloats = 10;
/** Threads in a workgroup of placeShader. */
const PlaceWorkgroup = 64;

/** A view's uniforms while baking (one per view, in one buffer, each at its own 256-byte step). */
const BakeView = new UniformStruct(`struct BakeView {
  viewProjection: mat4x4f,
  crownCentre: vec3f,
  crownRadii: vec3f,
}`);
const BakeViewStep = 256;

const bakeShader = `
${BakeView.WGSL}
@group(0) @binding(0) var<uniform> bake: BakeView;

struct BakeOut {
  @builtin(position) position: vec4f,
  @location(0) color: vec3f,
  @location(1) normal: vec3f,
};

@vertex fn vs(@location(0) position: vec3f, @location(1) color: vec3f, @location(2) ao: f32) -> BakeOut {
  var out: BakeOut;
  // Unlit (the cards are lit when drawn), with Verdant's ambient occlusion:
  // the inside of the crown darker.
  out.color = color * (0.45 + 0.55 * ao);
  // The crown's normal, not the leaf's: a leaf's own normal is mostly the
  // angle it happens to hang at; the crown's (an ellipsoid round it, its
  // surface normal at this point's direction) lights the tree as a rounded
  // mass, as it looks from a distance. In the tree's own frame, so the same
  // spot on the crown has the same normal in every view.
  let fromCentre = (position - bake.crownCentre) / (bake.crownRadii * bake.crownRadii);
  out.normal = normalize(fromCentre + vec3f(0.0, 1e-4, 0.0));
  out.position = bake.viewProjection * vec4f(position, 1.0);
  return out;
}

// Two pictures at once: colour, and the normal (in the tree's frame, 0..1).
struct BakeTargets {
  @location(0) color: vec4f,
  @location(1) normal: vec4f,
};

@fragment fn fs(in: BakeOut) -> BakeTargets {
  return BakeTargets(vec4f(in.color, 1.0), vec4f(normalize(in.normal) * 0.5 + 0.5, 1.0));
}`;

/** Placing a ring's trees: its uniforms. */
const Place = new UniformStruct(`struct Place {
  playerCell: vec2f,
  detailCentre: vec2f,   // where the terrain's detail is reckoned from: the same for both rings
  stride: f32,           // this ring's cells, in fine cells (see Stride)
  count: u32,            // cells in the ring
}`);

/**
 * Where the trees stand, worked out once per grid cell the player moves
 * into (not every frame: it's the costly part, the terrain's noise three
 * times a tree): one thread per cell, each writing its placement
 * (PlacementFloats: the tree's foot, from the anchor's surface point; up;
 * size (0: no tree here), species (+4 if it stands in for its neighbours
 * further off), order (when it fades), yaw), read by the cards as instances.
 */
const placeShader = `
${SceneWGSL}
${ChartWGSL}
${WoodsWGSL}
${Place.WGSL}
@group(1) @binding(0) var<uniform> place: Place;
@group(1) @binding(1) var<storage, read> cells: array<vec2i>;   // each cell's offset from the player's (this ring's cells)
@group(1) @binding(2) var<storage, read_write> placements: array<f32>;

fn write(i: u32, base: vec3f, up: vec3f, tree: vec4f) {
  let k = i * ${PlacementFloats}u;
  placements[k] = base.x; placements[k + 1u] = base.y; placements[k + 2u] = base.z;
  placements[k + 3u] = up.x; placements[k + 4u] = up.y; placements[k + 5u] = up.z;
  placements[k + 6u] = tree.x; placements[k + 7u] = tree.y; placements[k + 8u] = tree.z; placements[k + 9u] = tree.w;
}

@compute @workgroup_size(${PlaceWorkgroup}) fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= place.count) {
    return;
  }
  // No tree, unless one stands here.
  write(i, vec3f(0.0), vec3f(0.0), vec4f(0.0));
  // The fine cell this is (the far ring's cells are the middle of a block of them):
  // everything about a tree comes from it, so both rings agree.
  let cell = (place.playerCell + vec2f(cells[i])) * place.stride + floor(place.stride / 2.0);
  let c = vec2i(cell);
  let inBlock = ((c % ${Stride}) + ${Stride}) % ${Stride};
  let standsIn = select(0.0, 4.0, all(inBlock == vec2i(${Math.floor(Stride / 2)})));
  let w = (cell + 0.1 + 0.8 * vec2f(cellHash(c, 1), cellHash(c, 2))) * ${FineSpacing.toFixed(1)};
  // Woods with clearings, on forest land (see WoodsWGSL: the terrain shades the floor under them).
  if (cellHash(c, 6) > wooded(w)) {
    return;
  }
  // At about the detail the terrain's mesh shows at that distance (so the
  // tree stands on it), coarser still for the slope.
  let detail = clamp(length(w - place.detailCentre) * 0.04, 1.0, 32.0);
  let broad = broadAt(w, detail);
  let here = landAtWith(broad, w, detail);
  let land = here.height;
  if (cellHash(c, 7) > forestLand(land)) {
    return;
  }
  let coarse = max(detail, 8.0);
  let rise = length(vec2f(landAtWith(broad, w + vec2f(6.0, 0.0), coarse).height - land, landAtWith(broad, w + vec2f(0.0, 6.0), coarse).height - land)) / 6.0;
  if (rise > 0.6) {
    return;
  }
  // Broadleaf lower down, conifers higher up (mixed between).
  let conifer = smoothstep(85.0, 140.0, land + (cellHash(c, 8) - 0.5) * 50.0);
  let species = select(0.0, 2.0, conifer > 0.5) + step(0.5, cellHash(c, 5));
  // A little into the ground, so it never stands above it where the terrain's mesh is coarser.
  write(i, here.offset + here.up * (land - 0.4), here.up,
    vec4f(0.9 + 0.45 * cellHash(c, 4), species + standsIn, cellHash(c, 3), cellHash(c, 9) * 6.2831853));
}`;

/** The cards' own uniforms, per ring. */
const Cards = new UniformStruct(`struct Cards {
  trees: array<vec4f, ${Species.length}>,   // per species: the card's half size, its centre's height
  fade: vec2f,                              // this ring's outer distance and band
  ring: f32,                                // 0 near, 1 far
  near: f32,                                // 1 once the trees close up are drawn in 3D (NearTrees)
  haze: f32,                                // 1: work out the air between
  cellPixels: f32,                          // a view's size in the atlas, pixels
  time: f32,
}`);

const cardShader = `
${SceneWGSL}
${Cards.WGSL}
@group(1) @binding(0) var<uniform> cards: Cards;
@group(1) @binding(1) var atlas: texture_2d<f32>;
@group(1) @binding(2) var normals: texture_2d<f32>;   // the crowns' normals, in the tree's frame (see bakeShader)
@group(1) @binding(3) var linear: sampler;
${LogDepthWGSL}
${AtmosphereWGSL}
${ToneMapWGSL}
${ModWGSL}
${FramesWGSL}

// The three views blended (see FramesWGSL): each one's picture coordinates
// as a ratio (x, y over z), exact across the card, since both are linear
// in the point on it; which views (atlas cells, flat); and their weights
// (and, in w, the dominant one, for the normals).
struct CardOut {
  @builtin(position) position: vec4f,
  @location(0) view0: vec3f,
  @location(1) view1: vec3f,
  @location(2) view2: vec3f,
  @location(3) @interpolate(flat) cells01: vec4f,
  @location(4) @interpolate(flat) cell2: vec2f,
  @location(5) @interpolate(flat) weights: vec4f,
  @location(6) up: vec3f,
  @location(7) treeX: vec3f,     // the tree's own axes (turned by its heading): its normals are in them
  @location(8) treeZ: vec3f,
  @location(9) fromCamera: vec3f,
  @location(10) inscatter: vec3f,
  @location(11) transmittance: vec3f,
};

fn hidden() -> CardOut {
  var out: CardOut;
  out.position = vec4f(0.0, 0.0, 2.0, 1.0);   // outside the view: nothing drawn
  out.view0 = vec3f(0.0, 0.0, 1.0);
  out.view1 = out.view0;
  out.view2 = out.view0;
  return out;
}

// View 'cell' of the tree (frame: x, up, z), as a ratio giving its picture
// coordinates at card point p: where the ray from the camera through p
// meets the view's plane through the tree's centre c (halfSize: the
// picture's half size there). Both parts are linear in p, so interpolate exactly.
fn viewAt(cell: vec2f, p: vec3f, c: vec3f, x: vec3f, up: vec3f, z: vec3f, halfSize: f32) -> vec3f {
  let d = frameDirection(cell);
  let axes = frameAxes(d);
  let r = axes.right;
  let u = axes.up;
  let dW = x * d.x + up * d.y + z * d.z;
  let rW = x * r.x + up * r.y + z * r.z;
  let uW = x * u.x + up * u.y + z * u.z;
  let cd = dot(c, dW);
  let pd = dot(p, dW);
  return vec3f((dot(p, rW) * cd - dot(c, rW) * pd) / halfSize, (dot(p, uW) * cd - dot(c, uW) * pd) / halfSize, pd);
}

// A tree's size as it leaves, gone by distance 'end': shrinking away over the LeaveBand before.
fn leaving(distance: f32, end: f32) -> f32 {
  return 1.0 - smoothstep(end - ${LeaveBand.toFixed(1)}, end, distance);
}

@vertex fn vs(
  @location(0) corner_: vec2f,   // -1..1 across the card
  @location(1) placedBase: vec3f, // instance: the tree's placement (see placeShader)
  @location(2) placedUp: vec3f,
  @location(3) placed: vec4f,
) -> CardOut {
  if (placed.x <= 0.0) {
    return hidden();
  }
  let base = scene.anchorFromCamera + placedBase;
  let up = placedUp;

  // Handing over (see Stride): near, a tree that stands in for its
  // neighbours grows towards the hand-over distance, and the rest leave
  // whole, one by one; far, only those trees, at their grown size. Then
  // leaving one by one at the far edge.
  let distance = length(base - scene.aroundFromCamera);
  let order = placed.z;
  let standsIn = placed.y >= 4.0;
  var size = 1.0;
  if (cards.ring < 0.5) {
    if (standsIn) {
      if (distance >= ${Handover.toFixed(1)}) {
        return hidden();
      }
      size = 1.0 + ${(StandIn - 1).toFixed(2)} * smoothstep(${(Handover - HandoverBand).toFixed(1)}, ${Handover.toFixed(1)}, distance);
    } else {
      // Leaving at its own distance, shrinking away over a short way (fading
      // by coverage left every tree in the band partly covered, which GPUs
      // show as grain; leaving whole popped).
      size = leaving(distance, ${(Handover - 8).toFixed(1)} - ${(HandoverBand - 8 - LeaveBand).toFixed(1)} * order);
      if (size <= 0.0) {
        return hidden();
      }
    }
    // Close up, the tree is drawn in 3D instead (NearTrees), once that's
    // ready: whole, switching at its own distance (NearSwitch).
    if (cards.near > 0.5 && distance < ${NearFadeStart.toFixed(1)} + ${(NearFadeEnd - NearFadeStart).toFixed(1)} * order) {
      return hidden();
    }
  } else {
    if (distance < ${Handover.toFixed(1)}) {
      return hidden();
    }
    size = ${StandIn.toFixed(2)} * leaving(distance, cards.fade.x - (cards.fade.y - ${LeaveBand.toFixed(1)}) * order);
    if (size <= 0.0) {
      return hidden();
    }
  }
  size *= placed.x;
  let species = mod1(placed.y, 4.0);
  let tree = cards.trees[i32(species)].xyz;

  // The tree's own axes: the chart's, turned by its heading (as NearTrees').
  let chartX = scene.chart[0];
  let cx = normalize(chartX - up * dot(chartX, up));
  let cz = cross(cx, up);
  let hc = cos(placed.w);
  let hs = sin(placed.w);
  let x = cx * hc - cz * hs;
  let z = cx * hs + cz * hc;

  // The card: facing the camera, a little bigger than the pictures (a view
  // seen at a slant reaches past them). Brought towards the camera when
  // looked down on (and shrunk to match), so the ground doesn't cut it.
  let centre = base + up * tree.y * size;
  let toCentre = length(centre);
  let toCamera = -centre / toCentre;
  var right = cross(up, toCamera);
  right = select(x, normalize(right), length(right) > 1e-3);
  let cardUp = cross(toCamera, right);
  var corner = corner_ * 1.12;
  // Swaying a little at the top.
  corner.x += step(0.0, corner.y) * sin(cards.time * 0.8 + order * 6.283) * 0.012;
  let pull = min(tree.x * size, toCentre * 0.5) * smoothstep(0.15, 0.6, dot(toCamera, up));
  let shrink = (toCentre - pull) / toCentre;
  let world = centre + toCamera * pull + (right * corner.x + cardUp * corner.y) * tree.x * size * shrink;

  // The three views round the direction it's seen from (in the tree's
  // frame), and their weights: where it falls in a triangle of the grid.
  let seen = vec3f(dot(toCamera, x), dot(toCamera, up), dot(toCamera, z));
  let grid = frameGrid(seen);
  let cellBase = grid.base;
  let f = grid.f;
  var c0: vec2f;
  let c1 = cellBase + vec2f(1.0, 0.0);
  let c2 = cellBase + vec2f(0.0, 1.0);
  var w: vec3f;
  if (f.x + f.y < 1.0) {
    c0 = cellBase;
    w = vec3f(1.0 - f.x - f.y, f.x, f.y);
  } else {
    c0 = cellBase + vec2f(1.0);
    w = vec3f(f.x + f.y - 1.0, 1.0 - f.y, 1.0 - f.x);
  }
  var out: CardOut;
  let halfSize = tree.x * size;
  out.view0 = viewAt(c0, world, centre, x, up, z, halfSize);
  out.view1 = viewAt(c1, world, centre, x, up, z, halfSize);
  out.view2 = viewAt(c2, world, centre, x, up, z, halfSize);
  let block = vec2f(mod1(species, 2.0), floor(species / 2.0)) * Frames;
  out.cells01 = vec4f(block + c0, block + c1);
  out.cell2 = block + c2;
  out.weights = vec4f(w, select(select(2.0, 1.0, w.y >= w.z), 0.0, w.x >= w.y && w.x >= w.z));

  out.up = up;
  out.treeX = x;
  out.treeZ = z;
  out.fromCamera = world;
  // The air between, for the far ring: per vertex, as the terrain's.
  let far = length(world);
  out.transmittance = vec3f(1.0);
  if (cards.haze > 0.0) {
    let air = scattering(world / far, far, 2);
    out.inscatter = air.inscatter;
    out.transmittance = air.transmittance;
  }
  out.position = logDepth(scene.viewProjection * vec4f(world, 1.0));
  return out;
}

// A view's picture coordinates (0..1 across it) at this pixel, and where that is in the atlas.
fn viewUv(view: vec3f) -> vec2f {
  return clamp(view.xy / view.z * 0.5 + 0.5, vec2f(0.0), vec2f(1.0));
}
fn atlasAt(cell: vec2f, uv: vec2f) -> vec2f {
  return (cell + uv) / ${AtlasCells.toFixed(1)};
}

@fragment fn fs(in: CardOut) -> @location(0) vec4f {
  let uv0 = viewUv(in.view0);
  let uv1 = viewUv(in.view1);
  let uv2 = viewUv(in.view2);
  let at0 = atlasAt(in.cells01.xy, uv0);
  let at1 = atlasAt(in.cells01.zw, uv1);
  let at2 = atlasAt(in.cell2, uv2);
  let p0 = textureSample(atlas, linear, at0);
  let p1 = textureSample(atlas, linear, at1);
  let p2 = textureSample(atlas, linear, at2);
  // The normal from the dominant view (the same spot on the crown has the
  // same normal in each: they're in the tree's frame).
  let dominant = select(select(at2, at1, in.weights.w < 1.5), at0, in.weights.w < 0.5);
  let local = textureSample(normals, linear, dominant).xyz * 2.0 - 1.0;
  let texels = min(length(dpdx(uv0)), length(dpdy(uv0))) * cards.cellPixels;

  // The three views blended: their coverage by weight (one outline,
  // between theirs, not the union or a dither), their colours by weight
  // and coverage.
  let w = in.weights.xyz;
  let a = dot(w, vec3f(p0.a, p1.a, p2.a));
  let colour = (p0.rgb * w.x * p0.a + p1.rgb * w.y * p1.a + p2.rgb * w.z * p2.a) / max(a, 1e-4);
  // Cut out about a pixel wide (antialiased, by coverage); sharper still
  // when the picture is small on screen, where a soft edge leaves much of
  // a crown partly covered, which phones show as grain against the sky.
  let edge = select(max(texels * 0.3, 1e-3), 0.15, texels >= 1.0);
  let alpha = clamp((a - 0.5) / edge + 0.5, 0.0, 1.0);
  if (alpha < 0.02) {
    discard;
  }

  // The normal into the world.
  let up = normalize(in.up);
  let n = normalize(normalize(in.treeX) * local.x + up * local.y + normalize(in.treeZ) * local.z);
  // Lit as a crown of leaves, by the real sun: the sunny side bright, the
  // far side in shade (light still wraps a little round, through the
  // leaves); the sky from above; a little glow when the sun's behind it.
  let toEye = normalize(-in.fromCamera);
  let sun = max(dot(n, scene.toSun) * 0.6 + 0.4, 0.0);
  let sky = 0.8 + 0.3 * dot(n, up);
  let through = pow(max(dot(-toEye, scene.toSun), 0.0), 6.0) * 0.2;
  let light = scene.ambient * sky + scene.sunColor * (0.95 * sun + through) + scene.moonColor * 0.35 * (0.5 + 0.5 * max(dot(n, up), 0.0));
  return vec4f(colour * light * in.transmittance + toneMap(in.inscatter), alpha);
}`;

/** The shaders, for checking they compile (see scratchpad tools). */
export const TreeCardsShaders = { bakeShader, placeShader, cardShader };

export default class TreeCards {
  private readonly gpu: GraphicsDevice;
  private readonly cardPipeline: GPURenderPipeline;
  private readonly cardLayout: GPUBindGroupLayout;
  private cardGroup: GPUBindGroup | null = null;
  private readonly placePipeline: GPUComputePipeline;
  private readonly corners: GPUBuffer;
  /**
   * Per ring: its cells round the player (SectorOffsets), the placements
   * (PlacementFloats a cell, in the same order, written by placeShader and
   * drawn as the cards' instances), the bind group placing them, and the
   * player's cell and chart they were placed for.
   */
  private readonly rings: {
    ring: Ring, offsets: ReturnType<typeof SectorOffsets>, count: number, placements: GPUBuffer, placeGroup: GPUBindGroup, placedFor: string,
  }[];
  private readonly visible = new Uint8Array(Sectors);
  private atlas: GPUTexture | null = null;
  private normals: GPUTexture | null = null;
  private cellPixels = 1;
  /** Per species: card half size, centre height, unused, unused (Cards.trees). */
  private readonly trees = new Float32Array(Species.length * 4);
  private worker: Worker | null = null;
  /** The plants are with the worker; a season's trees are being asked for or baked; the season the pictures are of (NaN: none yet). */
  private grown = false;
  private baking = false;
  private bakedSeason = NaN;
  private time = 0;
  /** Cards drawn last frame (2 triangles each), for checking the cost. */
  CardsDrawn = 0;
  /** The trees close up, in 3D. */
  private readonly near: NearTrees;
  private nearReady = false;

  constructor(gpu: GraphicsDevice) {
    this.gpu = gpu;
    const device = gpu.Device;
    this.near = new NearTrees(gpu);

    this.cardLayout = device.createBindGroupLayout({
      label: 'tree cards',
      entries: [
        UniformRing.LayoutEntry(0, GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT),
        { binding: 1, visibility: GPUShaderStage.FRAGMENT, texture: {} },
        { binding: 2, visibility: GPUShaderStage.FRAGMENT, texture: {} },
        { binding: 3, visibility: GPUShaderStage.FRAGMENT, sampler: {} },
      ],
    });
    const cardModule = gpu.CreateShaderModule(cardShader, 'tree cards');
    // Alpha to coverage: smooth leaf edges and crossfades. (The alpha isn't
    // written: it's coverage, not see-through.)
    const targets = gpu.FrameTargets({ alphaToCoverage: true, writeMask: GPUColorWrite.RED | GPUColorWrite.GREEN | GPUColorWrite.BLUE });
    this.cardPipeline = device.createRenderPipeline({
      label: 'tree cards',
      layout: device.createPipelineLayout({ bindGroupLayouts: [SceneLayout(gpu), this.cardLayout] }),
      vertex: {
        module: cardModule, entryPoint: 'vs',
        buffers: [
          { arrayStride: 8, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x2' }] },
          {
            arrayStride: PlacementFloats * 4, stepMode: 'instance', attributes: [
              { shaderLocation: 1, offset: 0, format: 'float32x3' },
              { shaderLocation: 2, offset: 12, format: 'float32x3' },
              { shaderLocation: 3, offset: 24, format: 'float32x4' },
            ],
          },
        ],
      },
      fragment: { module: cardModule, entryPoint: 'fs', targets: targets.targets },
      primitive: { topology: 'triangle-strip', cullMode: 'none' },
      depthStencil: targets.depthStencil,
      multisample: targets.multisample,
    });

    const placeLayout = device.createBindGroupLayout({
      label: 'tree placing',
      entries: [
        UniformRing.LayoutEntry(0, GPUShaderStage.COMPUTE),
        { binding: 1, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'read-only-storage' } },
        { binding: 2, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
      ],
    });
    this.placePipeline = device.createComputePipeline({
      label: 'tree placing',
      layout: device.createPipelineLayout({ bindGroupLayouts: [SceneLayout(gpu), placeLayout] }),
      compute: { module: gpu.CreateShaderModule(placeShader, 'tree placing'), entryPoint: 'main' },
    });

    this.corners = gpu.CreateBuffer(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), GPUBufferUsage.VERTEX, 'tree card corners');
    this.rings = Rings.map((ring) => {
      const offsets = SectorOffsets(FineSpacing * ring.stride, ring.inner, ring.outer);
      const count = offsets.cells.length / 2;
      const cells = gpu.CreateBuffer(Int32Array.from(offsets.cells), GPUBufferUsage.STORAGE, 'tree cells');
      const placements = device.createBuffer({ label: 'tree placements', size: count * PlacementFloats * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.VERTEX });
      const placeGroup = device.createBindGroup({
        layout: placeLayout,
        entries: [gpu.Uniforms.Binding(0, Place.Size), { binding: 1, resource: { buffer: cells } }, { binding: 2, resource: { buffer: placements } }],
      });
      return { ring, offsets, count, placements, placeGroup, placedFor: '' };
    });
  }

  /** How far the trees reach from the player, metres: none are drawn from higher above the ground than this. */
  static get Reach() {
    return Rings[Rings.length - 1].outer;
  }

  /**
   * Starts growing the trees on a worker (once): grown by Verdant (in its
   * worker), then kept in ours (TreeWorker), which prepares them for the
   * season the pictures are rendered for (see followSeason).
   */
  private startGrowing() {
    if (this.worker)
      return;
    const worker = this.worker = new Worker(TreeWorkerUrl);
    worker.onmessage = (event: MessageEvent<TreeReply>) => {
      const { season, trees } = event.data;
      // (Not tried again for this step if it fails: it would likely fail again.)
      this.bake(trees).catch((e) => console.warn('Trees:', e))
        .finally(() => { this.bakedSeason = season; this.baking = false; });
    };
    void (async () => {
      const { presets } = await Verdant.Describe();
      const plants = await Promise.all(Species.map((species) => Verdant.Generate(WithSettings(presets[species.preset], { ...species.settings, environment: { season01: GrowSeason } }), undefined, 1)));
      const request: TreeRequest = { plants, species: Species };
      worker.postMessage(request, plants.flatMap(PlantBuffers));
      this.grown = true;
    })().catch((e) => console.warn('Trees:', e));
  }

  /**
   * Has the trees' pictures rendered again when the season (DayNight.Season)
   * has moved into another of SeasonSteps' steps of the year: leaves turn
   * and fall, cones ripen, a step at a time (each step's middle, the same
   * for every player). One at a time; the old pictures are drawn until the
   * new ones are ready.
   */
  private followSeason(season: number) {
    const step = (Math.floor(season * SeasonSteps) + 0.5) / SeasonSteps;
    if (!this.grown || this.baking || step === this.bakedSeason)
      return;
    this.baking = true;
    this.worker!.postMessage({ season: step } satisfies TreeRequest);
  }

  /**
   * Renders the atlases: each tree seen from each of its views (see
   * Frames: colour, and the crown's normals), framed by its size; then
   * their mipmaps.
   *
   * The atlases are laid out as the cards sample them: view (i, j) of the
   * species in block (bx, by) at cell (bx * Frames + i, by * Frames + j),
   * counted from texel (0, 0) (u, v = 0), with each picture's up towards
   * larger v. WebGPU's first texel row is the top of the viewport (clip
   * y = +1), so the bake's projection is flipped upside down (BakeFlipY)
   * to put each picture's up at larger v: the same texels as WebGL's
   * bottom-up rows held.
   */
  private async bake(trees: TreeMesh[]) {
    const { gpu } = this;
    const device = gpu.Device;
    const cellPixels = CellPixelsFor(gpu), maxLevel = 5;
    const width = cellPixels * AtlasCells, height = cellPixels * AtlasCells;
    const targets = [0, 1].map(() => device.createTexture({
      label: 'tree bake', size: [width, height], format: 'rgba8unorm', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
    }));
    const depth = device.createTexture({ label: 'tree bake depth', size: [width, height], format: 'depth24plus', usage: GPUTextureUsage.RENDER_ATTACHMENT });
    const attachments = (load: GPULoadOp): GPURenderPassDescriptor => ({
      label: 'tree bake',
      colorAttachments: [
        { view: targets[0].createView(), loadOp: load, storeOp: 'store', clearValue: [...Background, 0] },
        { view: targets[1].createView(), loadOp: load, storeOp: 'store', clearValue: [...NormalBackground, 0] },
      ],
      depthStencilAttachment: { view: depth.createView(), depthLoadOp: load, depthStoreOp: 'store', depthClearValue: 1 },
    });
    gpu.RunNow((encoder) => encoder.beginRenderPass(attachments('clear')).end(), 'tree bake clear');

    const viewLayout = device.createBindGroupLayout({
      entries: [{ binding: 0, visibility: GPUShaderStage.VERTEX, buffer: { type: 'uniform', hasDynamicOffset: true } }],
    });
    const module = gpu.CreateShaderModule(bakeShader, 'tree bake');
    const pipeline = device.createRenderPipeline({
      label: 'tree bake',
      layout: device.createPipelineLayout({ bindGroupLayouts: [viewLayout] }),
      vertex: { module, entryPoint: 'vs', buffers: [TreeVertexLayout] },
      fragment: { module, entryPoint: 'fs', targets: [{ format: 'rgba8unorm' }, { format: 'rgba8unorm' }] },
      primitive: { topology: 'triangle-list', cullMode: 'none' },
      depthStencil: { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less' },
    });

    // Every view's uniforms, worked out up front into one buffer.
    const views = Frames * Frames;
    const viewData = new Float32Array(trees.length * views * BakeViewStep / 4);
    const view = mat4.create(), projection = mat4.create(), viewProjection = mat4.create();
    const cardSizes = new Float32Array(this.trees.length);
    for (const [species, tree] of trees.entries()) {
      // The card: square, round the tree's middle, big enough for its crown.
      const half = Math.max(tree.Height / 2, tree.Radius) * 1.06;
      const centreHeight = tree.Height / 2;
      cardSizes.set([half, centreHeight, 0, 0], species * 4);
      mat4.orthoZO(projection, -half, half, -half, half, 0.1, half * 6);
      mat4.multiply(projection, BakeFlipY, projection);
      for (let k = 0; k < views; k++) {
        const i = k % Frames, j = Math.floor(k / Frames);
        // From view (i, j)'s direction, its picture axes as the card shader
        // works them out (frameAxes: lookAt with y up).
        const d = FrameDirection(i, j);
        const distance = half * 3;
        mat4.lookAt(view, [d[0] * distance, centreHeight + d[1] * distance, d[2] * distance], [0, centreHeight, 0], [0, 1, 0]);
        mat4.multiply(viewProjection, projection, view);
        // The crown: an ellipsoid round the upper part of the tree.
        const crownRadius = Math.max(tree.Radius, tree.Height * 0.2);
        BakeView.Write(viewData.subarray((species * views + k) * BakeViewStep / 4), {
          viewProjection, crownCentre: [0, tree.Height * 0.6, 0], crownRadii: [crownRadius, tree.Height * 0.45, crownRadius],
        });
      }
    }
    const viewBuffer = gpu.CreateBuffer(viewData, GPUBufferUsage.UNIFORM, 'tree bake views');
    const viewGroup = device.createBindGroup({ layout: viewLayout, entries: [{ binding: 0, resource: { buffer: viewBuffer, size: BakeView.Size } }] });

    // A few views a frame (`budget` triangles' worth), not all at once: a
    // whole tree's triangles 256 times over held up one frame for a long
    // time. Gentler again for the season's pictures, once there are some
    // to draw meanwhile.
    const budget = this.atlas ? SeasonBakeTriangles : BakeTriangles;
    for (const [species, tree] of trees.entries()) {
      const vertices = await UploadBufferAsync(gpu, tree.Vertices, GPUBufferUsage.VERTEX);
      const indices = await UploadBufferAsync(gpu, tree.Indices, GPUBufferUsage.INDEX);
      const block = [species % 2, Math.floor(species / 2)];
      // Each view drawn in parts (its triangles a range at a time) when a
      // whole one is more than a frame's budget, or several views a frame.
      const triangles = tree.Indices.length / 3;
      const part = Math.min(triangles, budget), parts = Math.ceil(triangles / part);
      const viewsAtOnce = Math.max(1, Math.floor(budget / triangles));
      for (let step = 0; step < views * parts; step += parts > 1 ? 1 : viewsAtOnce) {
        await NextFrame();
        const first = Math.floor(step / parts), last = parts > 1 ? first + 1 : Math.min(first + viewsAtOnce, views);
        const from = parts > 1 ? (step % parts) * part : 0, count = parts > 1 ? Math.min(part, triangles - from) : triangles;
        gpu.RunNow((encoder) => {
          const pass = encoder.beginRenderPass(attachments('load'));
          pass.setPipeline(pipeline);
          pass.setVertexBuffer(0, vertices);
          pass.setIndexBuffer(indices, 'uint32');
          for (let k = first; k < last; k++) {
            const i = k % Frames, j = Math.floor(k / Frames);
            const x = (block[0] * Frames + i) * cellPixels, y = (block[1] * Frames + j) * cellPixels;
            pass.setBindGroup(0, viewGroup, [(species * views + k) * BakeViewStep]);
            pass.setViewport(x, y, cellPixels, cellPixels, 0, 1);
            pass.setScissorRect(x, y, cellPixels, cellPixels);
            pass.drawIndexed(count * 3, 1, from * 3);
          }
          pass.end();
        }, 'tree bake');
        // Done before the next part, so the GPU's queue doesn't fill with
        // parts faster than it draws them (frames don't wait for it).
        await gpu.Device.queue.onSubmittedWorkDone();
      }
      vertices.destroy();
      indices.destroy();
    }
    viewBuffer.destroy();

    // Rows top first: texture order, as UploadCardAtlas takes them.
    const pixels = await ReadPixelsAsync(gpu, targets);
    targets.forEach((texture) => texture.destroy());
    depth.destroy();
    const [atlas, normals] = await Promise.all([
      UploadCardAtlas(gpu, pixels[0], width, height, AtlasCells, AtlasCells, cellPixels, maxLevel, Background, TreeFill),
      UploadCardAtlas(gpu, pixels[1], width, height, AtlasCells, AtlasCells, cellPixels, maxLevel, NormalBackground, TreeFill),
    ]);
    // The same trees, for drawing close up; then both swapped in at once
    // (the pictures of one season with the near trees of the same one), and
    // the old ones let go.
    const commitNear = await this.near.Bake(trees);
    this.atlas?.destroy();
    this.normals?.destroy();
    this.atlas = atlas;
    this.normals = normals;
    this.cardGroup = device.createBindGroup({
      label: 'tree cards',
      layout: this.cardLayout,
      entries: [
        gpu.Uniforms.Binding(0, Cards.Size),
        { binding: 1, resource: atlas.createView() },
        { binding: 2, resource: normals.createView() },
        { binding: 3, resource: gpu.Sampler({ minFilter: 'linear', magFilter: 'linear', mipmapFilter: 'linear' }) },
      ],
    });
    this.cellPixels = cellPixels;
    this.trees.set(cardSizes);
    commitNear();
    this.nearReady = true;
  }

  /**
   * Works out where a ring's trees stand round the player's cell (see
   * placeShader), into its placements buffer: a compute pass, submitted
   * now (before the frame that draws them).
   */
  private place(scene: SceneBinding, r: TreeCards['rings'][number], playerCell: [number, number], detailCentre: [number, number]) {
    const { gpu } = this;
    const { offset, data } = gpu.Uniforms.Alloc(Place.Size);
    Place.Write(data, { playerCell, detailCentre, stride: r.ring.stride, count: r.count });
    gpu.RunNow((encoder) => {
      const pass = encoder.beginComputePass({ label: 'tree placing' });
      pass.setPipeline(this.placePipeline);
      pass.setBindGroup(0, scene.group, [scene.offset]);
      pass.setBindGroup(1, r.placeGroup, [offset]);
      pass.dispatchWorkgroups(Math.ceil(r.count / PlaceWorkgroup));
      pass.end();
    }, 'tree placing');
  }

  /**
   * Draws the trees round `around` (the player; world position, doubles),
   * into the frame pass.
   * @param scene This frame's scene uniforms (the camera at `eye`).
   */
  Draw(scene: SceneBinding, eye: ReadonlyVec3, chart: { Anchor: ReadonlyVec3, AxisX: ReadonlyVec3, AxisZ: ReadonlyVec3, Version: number },
    around: ReadonlyVec3, dayNight: DayNight, deltaTime: number) {
    this.CardsDrawn = 0;
    if (HeightAboveGround(around) > TreeCards.Reach)
      return;
    this.startGrowing();
    this.followSeason(dayNight.Season);
    if (!this.atlas || !this.cardGroup)
      return;
    const { gpu } = this;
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
        this.place(scene, r, cell, detailCentre);
        r.placedFor = key;
      }
    }

    const pass = gpu.Pass;
    pass.setPipeline(this.cardPipeline);
    pass.setBindGroup(0, scene.group, [scene.offset]);
    pass.setVertexBuffer(0, this.corners);
    for (const { ring, offsets, placements } of this.rings) {
      const { offset, data } = gpu.Uniforms.Alloc(Cards.Size);
      Cards.Write(data, {
        trees: this.trees, fade: [ring.outer, ring.outerBand], ring: ring === Rings[0] ? 0 : 1, near: this.nearReady ? 1 : 0,
        haze: ring.haze ? 1 : 0, cellPixels: this.cellPixels, time: this.time,
      });
      pass.setBindGroup(1, this.cardGroup, [offset]);
      pass.setVertexBuffer(1, placements);
      // Runs of wedges on screen, each drawn from its place in the placements.
      const visible = FindVisibleSectors(this.visible, scene.viewProjection, ring.inner, ring.outer, around, eye, chart, -220, 260);
      let first = 0;
      for (let sector = 0; sector < Sectors;) {
        if (!visible[sector]) {
          first += offsets.counts[sector++];
          continue;
        }
        let count = 0;
        while (sector < Sectors && visible[sector])
          count += offsets.counts[sector++];
        pass.draw(4, count, 0, first);
        this.CardsDrawn += count;
        first += count;
      }
    }
    // The trees close up, in 3D.
    this.near.Draw(scene, eye, chart, around);
  }
}
