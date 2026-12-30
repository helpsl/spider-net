import { ShadeDisplayGLSL, ShadeMost, ShadePrecision } from "../Display";
import { mat4, vec3, type ReadonlyMat4, type ReadonlyVec3 } from "gl-matrix";
import CreateShaderProgram from "../../utils/CreateShaderProgram";
import { LimbSlotRows, WindInstancedGLSL, WindInstancedUniformNames, WindPoses, WindReadGLSL, WindUniformNames, type WindRigTexture } from "./WindPoses";
import { WindRowPoints, WindSpeedMost, type TreeWind } from "./Wind";
import GetUniformLocation from "../../utils/GetUniformLocation";
import { CreateCardAtlas, NextFrame } from "../CardAtlas";
import PictureCompress from "./PictureCompress";
import { MipCardAtlas } from "../CardMipsGpu";
import type DayNight from "../DayNight";
import { Centre, Position, Radius } from "../Planet";
import { NearFade, Settings, TreePictures, type GameSettings } from "../Settings";
import SunShade, { SunShadeGLSL, SunShadeUniformNames } from "./SunShade";
import type { Stand } from "./Stand";
import { LitterCells, type TreeLitter } from "./Litter";
import { CoverGLSL, DrawCutOut, UniformsOf, type CutOutPass } from "../CutOut";
import { LogDepthGLSL } from "../TerrainRenderer";
import { DrawTreeCopies, DrawTreeOwn, DrawTreeTubes, ReleaseTree, ReleaseTreeTemplates, TubeGrids, TubeInputGLSL, TubeTriangles, TubeUniformsOf, UploadTree, UploadTreeTemplates, type TemplatesOnGPU, type TubeUniforms } from "./TreeDraw";
import { RibbonPixels, RootsAsGrownGLSL, TipBands, TubeGrid, TubeSides, TubeTexels, TubeVertexGLSL, UploadRings } from "./Tubes";
import { TreeSpacing } from "./Woods";
import { FootBelowGround, PlaceBlock, type CensusReply, type CensusRequest, type Placed, type PlaceReply, type PlaceRequest } from "./PlaceTrees";
import TreePlaceWorkerUrl from "./TreePlaceWorker.ts?worker";
import { ClusterFloats, SubPixel, MaxClusters, DetailedChunks, LeafChunks, DetailedInstanceBytes, DetailedRank, DetailedRankGLSL, ThinBands, DetailedTemplateBytes, NearSwitch, TreeFloatsPerVertex, TreeInstanceGLSL, type TreeTubes, TwigSides, Slots, StandReach, StandCells, StandSizeMost, type TreeTemplate, type DetailedReply, type DetailedSetDecode, type DetailedTemplate, type DetailedTree, type TreeMesh } from "./TreeTypes";

/**
 * Trees close up (within Settings.TreeDistance3D), in 3D, as engines draw them between
 * their flat pictures and full models ("billboard clouds"): the trunk and
 * main limbs as real geometry, and the leaves and fine twigs as a couple of
 * dozen small pictures, each a cluster of the real tree's foliage, standing
 * where that cluster really is in the crown and turned to face the camera.
 * As the camera moves, clusters shift against each other and the trunk as
 * real foliage would, so a tree keeps its shape from every side: no
 * turning or sliding, as a single card does up close.
 *
 * - The same trees as the cards (TreeCards), at the same places: placed
 *   here on the CPU, for the hundred or so grid cells near the player, with
 *   the same hashes and rules as the cards' placement shader, and the
 *   terrain's own heights. Each switches from its card at its own distance
 *   (NearSwitch), whole.
 * - The clusters come from the tree worker (TreeWorker: k-means on where
 *   the leaves grow); each is rendered into its tree's atlas from
 *   ClusterFrames x ClusterFrames directions all round it, above and below
 *   (octahedral impostors, as the cards: see ClusterFramesGLSL), its
 *   mipmaps filling in as for the cards. Drawn, each cluster shows the
 *   three views nearest the way it's seen, blended, so its leaves keep
 *   their places as the camera goes round it: the picture doesn't turn
 *   with the camera.
 * - Each cluster's picture is lit as part of a rounded crown (its normal
 *   points out from the crown's middle, towards its side of the tree), so
 *   the sunny side of a tree is brighter and the far side in shade.
 */

/**
 * Each cluster's pictures: ClusterFrames x ClusterFrames views over the
 * whole sphere round it (an octahedral map: straight down from above in the
 * middle, the horizon on the diamond through the edges' middles, straight
 * up from below at the corners; the edges' views are each another's
 * twin). Odd, so there's a view straight down and the crown's horizontal
 * views fall on the grid.
 */
const ClusterFrames = 5;
/** A view's size, pixels (Settings.LeafPictureSize, as the game loaded), and mip levels down to about 4 pixels. */
const LeafPictureSizes = [32, 48, 64, 96, 128];
const CellPixels = LeafPictureSizes.includes(Settings.LeafPictureSize) ? Settings.LeafPictureSize : 64;
const MaxLevel = Math.floor(Math.log2(CellPixels / 4));
/** No atlas or picture being drawn is wider than this (nearly every GPU takes it). */
const WidestPixels = 4096;
/** A tree's atlas: its clusters' blocks (each ClusterFrames views square) in rows, BlocksAcross a row. */
const BlockRows = Math.ceil(MaxClusters * ClusterFrames * CellPixels / WidestPixels);
const BlocksAcross = Math.ceil(MaxClusters / BlockRows);
/**
 * They're drawn 2^BakeSkip times that size and averaged down (MipCardAtlas's
 * skip). With them, half that size (2^NormalSkip times smaller than drawn):
 * their surfaces' normals, and which side of each is seen and how open it
 * is to the sky, for lighting them leaf by leaf close by.
 */
const BakeSkip = 1, NormalSkip = 2;
/**
 * A tree's cluster pictures (see bakeTree): their colour; and, smaller, their
 * surfaces' normals, and which side of them is seen and how open they are
 * to the sky (bakeFragmentShader).
 */
type Pictures = [WebGLTexture, WebGLTexture, WebGLTexture];
/** Where there's no picture: a normal straight up; the upper side, open to the sky. */
const NoNormal: [number, number, number] = [0.5, 1, 0.5], NoSurface: [number, number, number] = [1, 1, 0.5];
/** Round the clusters (transparent): dark foliage, so edges blend to it. */
const Background: [number, number, number] = [0.14, 0.24, 0.1];
/**
 * The trees' cells are worked out ahead of need (in a worker, a block of
 * cells at a time: PlaceTrees), out to this many metres beyond where
 * they're drawn, so moving on, even fast, finds them ready; at most
 * PlaceInFlight blocks asked for at once.
 */
const Prefetch = 60, PlaceInFlight = 6;
/** The ball a crown shades the ground as: its radius over the half-width of the tree's box (a crown doesn't fill its box's corners, nor is it solid out to its edge). */
const CrownShare = 0.8;
/** No crown reaches further from its tree than this, metres (for CanopyAt): a big oak's, at the biggest a tree's drawn (StandSizeMost). */
const CanopyReach = 18;

/** Grid spacing, metres: as the cards' fine grid (TreeCards FineSpacing). */
const Spacing = TreeSpacing;

/** Floats per sprite vertex: the cluster's centre in the tree's frame (3), its reach, corner (2), its block's first atlas cell (2), its carrier. */
const SpriteFloats = 9;
/*
 * Trees drawn whole (Settings.TreeDistance3D): every one whose bounding box
 * (oriented with it: see Placed.toTree) the camera or the player is in, or
 * within Settings.WholeTreesWithin metres of (1.5 by default). (Further out,
 * the 3D trunk and limbs with the foliage as pictures look the same, for a
 * small part of the cost: whole trees are 0.2 to 2 million triangles and
 * dozens of draws each, and phones slowed to a crawl with fifteen.)
 */
/** The texture units the trees' poses in the wind are bound to (WindPoses). */
const PoseTurnUnit = 6, PoseMoveUnit = 7, LimbTurnUnit = 8, LimbMoveUnit = 9;
/**
 * The other near trees sway too (their limbs, and their leaves' pictures
 * with them) within this many metres, the nearest LimbPosesMost of them:
 * the wind on them fades to nothing over the last part of it, so none
 * starts or stops with a jump.
 */
const LimbWindRange = 30, LimbWindFade = 12, LimbPosesMost = 64;
/**
 * With no pictures, a tree's foliage is all drawn within this many metres
 * (on a screen ThinScreen high), and beyond it thinned as the square of the
 * distance (as trees drawn whole are: LeafPrunePixels), down to
 * ForestFewest copies a tree; each grown to make up for those left out,
 * until they'd fill the crown as seen ForestFill times over.
 */
const ForestFewest = 3, ForestFill = 2.2;
/** With no pictures, a tree's finer branches (those in the clusters' pictures otherwise) are drawn too, down to this many pixels across. */
const TwigMinPixels = 1, TwigMinPixelsUnbudgeted = 0.6;   // (the second with Settings.TreeBudget off)
/** Its trees are drawn in bands, each reaching this many times as far as the one before, from ForestBandNear metres: a band's trees with as many copies as its nearest could want. */
const ForestBandNear = 6, ForestBandStep = 1.7;
/** A tree's own meshes (its meshed leaves and stalks) are drawn within this many metres (on a screen ThinScreen high). */
const ForestOwnReach = 60;
/** Copies and trees a row of their textures (see forestTemplateVertexShader), texels a tree, and most trees a frame. */
const ForestRow = 1024, ForestTreeTexels = 3, ForestCopyTexels = 4, ForestTrees = 4096;
/** A tree drawn whole's instances a row of their texture, and texels each (see detailByIdVertexShader). */
const WholeInstanceRow = 1024, WholeInstanceTexels = 4;
/**
 * Kinds of tree within this many metres (as Settings.WholeTreesWithin) are uploaded for
 * drawing whole ahead of time, while there's room (DetailedKept), so
 * coming within Settings.WholeTreesWithin doesn't upload one then (megabytes, a stutter).
 */
const DetailPrefetch = 25;
/** A tree drawn whole stays so until this many metres past Settings.WholeTreesWithin (see Prepare). */
const StickyMetres = 1;
/**
 * Over this many metres before Settings.WholeTreesWithin (to StickyMetres
 * past it, where one drawn whole stops being so) a tree's clusters beyond
 * Settings.LeavesWithin come in 3D too, nearest first: so it has them all
 * by when it's drawn whole, and its leaves aren't hundreds of thousands
 * more in a frame (nor fewer, going away).
 */
const WholeLeavesRamp = 4;
/**
 * A part of a crown's leaves go finer over this much of its distance
 * (BladeLevelPixels' ratio), a share at a time the nearer it is: centred
 * on where all of them used to, so as many triangles on the whole.
 */
const LevelBlend = 1.5;
/**
 * A cluster comes in 3D over this many metres (centred on
 * Settings.LeavesWithin): its leaves a share at a time (by rank, least
 * first), its picture dissolving pixel by pixel by the same share, not
 * one for the other in a frame. (And over half as far again as the
 * tree's clusters reach further in 3D nearing it drawn whole,
 * WholeLeavesRamp: that grows ten times as fast as one walks, past a
 * cluster in a frame; so all of them by the time it is.)
 */
const ClusterBlend = 2;
/**
 * A whole tree's twigs' own bend in the wind comes in over this many metres
 * within Settings.WholeTreesWithin (none where the tree becomes whole or stops being so:
 * the others' twigs, in their pictures, go as their limbs do, and nothing
 * is to jump at the change).
 */
const TwigSwayFade = 1;
/** Whole trees the camera and the player aren't in leave out branches finer than this order (twigs: most of a broadleaf's wood, hardly seen from outside). */
const OutsideOrders = 2;
/** Kinds of tree whose whole buffers are kept (the ones drawn whole most recently): up to about 23 MB each; all eight can be drawn at once. */
const DetailedKept = 8;

/**
 * Leaves, needles and the like are all drawn where each is at least this
 * many pixels long (DetailedSetDecode.leafSize), and thinned beyond, as the
 * square of the distance (as Verdant's viewer prunes them, its
 * LeafPrunePx): as many to a part of the screen at any
 * distance, each grown to make up the area of those left out.
 */
/**
 * The most triangles of leaves and branches the trees drawn whole are sent
 * to the GPU with in a frame (Settings.TreeBudget; by Settings.TreeDetail):
 * where they'd be more (several trees whole at once, in a dense wood),
 * their leaves are thinned and drawn coarser, and their twigs left out and
 * with fewer sides, by as much as brings them to it (leafCoarser; no more
 * than CoarserMost times): their leaves' templates coarser first (up to
 * LevelMost times: measured against the trees as authored, as good as
 * unseen, and the most triangles for the least change), and only then their
 * leaves thinned and their wood coarser (thinning leaves that can be seen
 * shows: those left are grown to make up the area). Measured on a phone (PowerVR DXT-48-1536, 974 x
 * 549, its screen 120 Hz): 40 frames a second with seven trees' 1.5 million
 * of leaves and 1.06 million of branches, 60 with either alone. Normal's
 * 2.5 million is about that: under it, a crown looked up into differed from
 * the trees as authored about 2.2 (a mean of the blurred pixels, 0 to 255,
 * where two shots of one view differ 0.6 to 0.9), against about 5 at 1.4
 * million; with no limits, about 4.2 million there, about 1.3. High is
 * for a GPU with room to spare: the trees close to as authored (a dense
 * wood's whole trees are six to ten million as they are).
 */
const WholeTriangles: Record<GameSettings['TreeDetail'], number> = { Low: 0.8e6, Normal: 2.5e6, High: 10e6, Ultra: 20e6 };
const LevelMost = 3, CoarserMost = LevelMost * 20, CoarserMostNoPictures = LevelMost * 50;
const LeafPrunePixels = 3;
/**
 * A leaf thinned out further off is shrunk to nothing between the distance
 * its rank keeps it to and this many times that (see detailFragmentShader's
 * vertex shader), not dropped in a frame; and the trees drawn whole are
 * made coarser by at most CoarserStep a frame (each step moves where every
 * leaf goes), so either is a fade; unless they're more than CoarserJump
 * times WholeTriangles, when they're made coarser at once.
 */
const ThinFadeEnd = 1.15, CoarserStep = 1.03, CoarserJump = 1.3;
/**
 * Twigs of trees drawn whole are left out further off too (by each part of
 * the crown's distance): branches of order OutsideOrders + 1 within this
 * many metres, the next order within half of it, and so on.
 */
const FineWoodNear = 6;
/**
 * FineWoodNear is for a screen this many pixels high: on one
 * of fewer, leaves and twigs are as many pixels across nearer by as much,
 * so they're thinned and left out from nearer by as much (as many to a part
 * of the screen on any; a phone's GPU has no more to spare for them).
 */
const ThinScreen = 1080;
/**
 * The tubes' detail (the finer branches of trees drawn whole: see
 * TreeWorker's Detailed), as Verdant's reference renderer picks it
 * (docs/tubes.md): the fewest sides (TubeSides) whose polygon stays within
 * half a pixel of the circle (one of S sides falls short by r (1 - cos(pi /
 * S))), at most 6 on branches finer than the trunk and limbs; and none at
 * all for branches under TubeMinPixels across (twigs: their leaves hide
 * them), each by its own radius. Sides picked per order and part of the
 * crown, by its thickest branch and its nearest point; the trunk and limbs (DetailedTree.TrunkOrders)
 * each order the most any part of it needs (and enough for a profiled
 * trunk's buttresses), all along it, so their rings meet.
 */
const TubeMinPixels = 0.6;
/** A whole tree's wood is drawn no rounder than for this many metres off (the camera inside a part of the tree is that far from most of its wood). */
const WoodNearest = 0.5;

/** Most triangles of a tree's clusters drawn into their pictures in a frame (see bakeTree): a whole tree at once held up a frame for long on a phone. */
const BakeTriangles = 250_000;

/**
 * The other trees' trunks and limbs are drawn by how far each tree is, in
 * bands: the nearest within WoodBandNear metres, each band after reaching
 * WoodBandStep times as far as the one before. A band's trees have the
 * sides its nearest needs (as the tubes of trees drawn whole: within half
 * a pixel of round), and the limbs at least TubeMinPixels across there.
 */
const WoodBandNear = 6, WoodBandStep = 1.3;

/** Bands up the tips of the other trees' trunks and limbs (TubeGrid): a cone, as small as they are on screen. */
const NearTipBands = 1;

/**
 * A blade is drawn at the coarsest level whose rows are at least this many
 * pixels apart. (Verdant's viewer's BladeLodPx is 4: measured on one load at
 * Ultra against itself, 12 drew 61% fewer of the leaves' triangles, and its
 * shots differed from 4's no more than two shots of 4 did, in a crown seen
 * from under it.)
 */
const BladeLevelPixels = 12;

/** Rings a row of the trunks' pieces' textures (see woodVertexShader). */
const PieceRow = 2048;

/** Floats per tree drawn: its foot (relative to the camera, 3), up (3), heading, size, fade, the ground's slope (Placed.slope, 2), and its slot among the poses in the wind (WindInstancedGLSL's a_pose: 2). */
/** Per tree (see Prepare): where, its up, heading, size, fade, slope, its slot among the limbs' poses, its clusters drawn all in 3D (a bit each: their pictures left out), and how near its clusters come in 3D (ClusterBlend; below -1000: none). */
const InstanceFloats = 15;

/**
 * A root's point on the ground the tree stands on (TubeVertexGLSL's
 * rootOnGround: Verdant grows them along level ground): raised by how the
 * ground rises under it (`slope`: Placed.slope), the stems staying
 * upright, and up from the foot's depth (FootBelowGround) to the ground.
 */
const RootOnGroundGLSL = (slope: string, size: string) => `
vec3 rootOnGround(vec3 p) {
  return vec3(p.x, p.y + dot(${slope}, p.xz) + ${FootBelowGround.toFixed(3)} / ${size}, p.z);
}`;

const shared = `
layout (location = 4) in vec3 a_base;   // instance: the tree's foot, relative to the camera
layout (location = 5) in vec3 a_up;
layout (location = 6) in vec3 a_tree;   // heading, size, fade (1 drawn, 0 gone)
uniform mat4 u_viewProjection;          // camera-relative
uniform vec3 u_chartX;                  // headings are from the chart's X axis (as the cards')

// A point in the tree's own frame (y up) in the world: turned by its heading
// as the cards' pictures are (see TreeCards), and sized.
vec3 treePoint(vec3 p, out vec3 x, out vec3 z) {
  x = normalize(u_chartX - a_up * dot(u_chartX, a_up));
  z = cross(x, a_up);
  float c = cos(a_tree.x), s = sin(a_tree.x);
  return a_base + (x * (p.x * c + p.z * s) + a_up * p.y + z * (p.z * c - p.x * s)) * a_tree.y;
}
// A direction in the tree's own frame, in the world (x, z: treePoint's).
vec3 treeDirection(vec3 d, vec3 x, vec3 z) {
  float c = cos(a_tree.x), s = sin(a_tree.x);
  return x * (d.x * c + d.z * s) + a_up * d.y + z * (d.z * c - d.x * s);
}
${LogDepthGLSL}
`;

/** The direction (tree frame: y up) that view (i, j) of a cluster is taken from: the octahedral map, decoded. */
function ClusterFrameDirection(i: number, j: number): [number, number, number] {
  const ex = i / (ClusterFrames - 1) * 2 - 1, ey = j / (ClusterFrames - 1) * 2 - 1;
  const y = 1 - Math.abs(ex) - Math.abs(ey);
  const [tx, tz] = y >= 0 ? [ex, ey] : [(1 - Math.abs(ey)) * (ex >= 0 ? 1 : -1), (1 - Math.abs(ex)) * (ey >= 0 ? 1 : -1)];
  const length = Math.hypot(tx, y, tz);
  return [tx / length, y / length, tz / length];
}
/** A view's picture's up across it (its right: across the horizontal, as mat4.lookAt with y up; straight down or up, the tree's x). */
function ClusterFrameUp(d: readonly [number, number, number]): [number, number, number] {
  const length = Math.hypot(d[2], d[0]);
  const r = length > 1e-6 ? [d[2] / length, 0, -d[0] / length] : [1, 0, 0];
  return [d[1] * r[2] - d[2] * r[1], d[2] * r[0] - d[0] * r[2], d[0] * r[1] - d[1] * r[0]];
}

/** The same, and finding the views round a direction, in GLSL. */
const ClusterFramesGLSL = `
const float Frames = ${ClusterFrames.toFixed(1)};
vec3 frameDirection(vec2 cell) {
  vec2 e = cell / (Frames - 1.0) * 2.0 - 1.0;
  float y = 1.0 - abs(e.x) - abs(e.y);
  vec2 t = y >= 0.0 ? e : (1.0 - abs(e.yx)) * vec2(e.x >= 0.0 ? 1.0 : -1.0, e.y >= 0.0 ? 1.0 : -1.0);
  return normalize(vec3(t.x, y, t.y));
}
void frameAxes(vec3 d, out vec3 right, out vec3 up) {
  vec2 r = vec2(d.z, -d.x);
  right = dot(r, r) > 1e-12 ? normalize(vec3(r.x, 0.0, r.y)) : vec3(1.0, 0.0, 0.0);
  up = cross(d, right);
}
// Where direction d (y up) falls among the views: the corner of its grid
// square, and how far across it. (Across the map's edges, from below, the
// views either side are twins: no seam.)
vec2 frameGrid(vec3 d, out vec2 base) {
  d /= abs(d.x) + abs(d.y) + abs(d.z);
  vec2 e = d.y >= 0.0 ? d.xz : (1.0 - abs(d.zx)) * vec2(d.x >= 0.0 ? 1.0 : -1.0, d.z >= 0.0 ? 1.0 : -1.0);
  vec2 g = (e * 0.5 + 0.5) * (Frames - 1.0);
  base = clamp(floor(g), 0.0, Frames - 2.0);
  return g - base;
}
`;

/** The cluster pictures' three views, read and blended (see spriteVertexShader). */
const clusterViewsGLSL = `
in vec3 v_local;
flat in vec3 v_eye;
flat in vec2 v_block;
flat in vec4 v_cells01;
flat in vec2 v_cell2;
flat in vec3 v_weights;
in vec2 v_grain;
uniform sampler2D u_atlas;
uniform sampler2D u_surfaces;  // and which side of them is seen (1: the upper), how open they are to the sky, and their depth (bakeFragmentShader)
uniform vec2 u_atlasCells;
${ClusterFramesGLSL}
float inView(vec2 uv) {
  return step(abs(uv.x - 0.5), 0.5) * step(abs(uv.y - 0.5), 0.5);
}
// Where picture point uv (0..1 across it) of the view in atlas cell 'cell'
// is in the atlas: as TreeCards' (half a texel inside its cell at the
// level read, so filtering doesn't take in the next cell's; 'texels': a
// screen pixel's width across the picture, in a view's texels, for a
// picture 'pixels' across).
vec2 atlasAt(vec2 cell, vec2 uv, float texels, float pixels) {
  float inset = min(0.5 * max(texels, 1.0) / pixels, 0.5);
  return (cell + clamp(uv, inset, 1.0 - inset)) / u_atlasCells;
}
// Where the ray from the camera through this pixel meets the plane 's'
// (picture half sizes) out of the cluster's centre towards view d, as that
// view's picture coordinates (r, u: its picture's axes). In the tree's
// frame, from the cluster's centre, in the picture's half sizes (v_local,
// v_eye: the sprites' shader).
vec2 onPlane(vec3 d, vec3 r, vec3 u, float s) {
  vec3 ray = v_local - v_eye;
  float t = (s - dot(v_eye, d)) / min(dot(ray, d), -1e-4);
  vec3 p = v_eye + ray * t;
  return vec2(dot(p, r), dot(p, u)) * 0.5 + 0.5;
}
// One view (its grid point 'frame', in atlas cell 'cell'), where the ray
// meets the leaves it shows: first where it meets the view's plane through
// the cluster's centre, then where it meets the depth the view's leaves
// stand at there (bakeFragmentShader), read there. Filtered as across the
// plane (the depth's steps from leaf to leaf would pick the levels read
// pixel by pixel). Its picture there, and that point in the atlas. (Read
// where the ray meets their planes, three views 45° apart showed three
// sets of leaves at a pixel, none in the others' places: a smear.)
vec4 viewPicture(vec2 frame, vec2 cell, out vec2 uv, out vec2 at, out float texels) {
  vec3 d = frameDirection(frame), r, u;
  frameAxes(d, r, u);
  vec2 plane = onPlane(d, r, u, 0.0);
  vec2 gx = dFdx(plane), gy = dFdy(plane);
  texels = max(length(gx), length(gy)) * ${CellPixels.toFixed(1)};
  float depth = (textureGrad(u_surfaces, atlasAt(cell, plane, texels * 0.5, ${(CellPixels / 2).toFixed(1)}), gx / u_atlasCells, gy / u_atlasCells).z - 0.5) * 4.0;
  uv = onPlane(d, r, u, depth);
  at = atlasAt(cell, uv, texels, ${CellPixels.toFixed(1)});
  return textureGrad(u_atlas, at, gx / u_atlasCells, gy / u_atlasCells) * inView(uv);
}
// The three views blended: each one's leaves cut out on its own (sharply,
// about a pixel wide), and how much of the pixel they cover between them
// their shares by weight; their colours by weight and coverage; and where
// the view that covers most of it is (for its normals). (Not their alphas
// averaged and that cut out: where the views' leaves don't line up, as thin
// ones seen 45° apart don't, the average is under the cut everywhere and
// the leaves are lost; from below, a quarter of a crown's.)
vec4 clusterPicture(out vec2 dominant) {
  vec2 uv0, uv1, uv2, a0, a1, a2;
  float texels, t1, t2;
  vec4 p0 = viewPicture(v_cells01.xy - v_block, v_cells01.xy, uv0, a0, texels);
  vec4 p1 = viewPicture(v_cells01.zw - v_block, v_cells01.zw, uv1, a1, t1);
  vec4 p2 = viewPicture(v_cell2 - v_block, v_cell2, uv2, a2, t2);
  float edge = max(min(texels, 1.0) * 0.3, 1e-3);
  vec3 cut = clamp((vec3(p0.a, p1.a, p2.a) - 0.5) / edge + 0.5, 0.0, 1.0) * v_weights;
  vec3 by = vec3(p0.a, p1.a, p2.a) * v_weights;
  vec3 colour = (p0.rgb * by.x + p1.rgb * by.y + p2.rgb * by.z) / max(by.x + by.y + by.z, 1e-4);
  dominant = cut.x >= cut.y && cut.x >= cut.z ? a0 : cut.y >= cut.z ? a1 : a2;
  return vec4(colour, cut.x + cut.y + cut.z);
}
`;

const lightingGLSL = `
uniform vec3 u_toSun;
uniform vec3 u_sunColor;
uniform vec3 u_ambient;
${ShadeDisplayGLSL}
uniform vec3 u_moonColor;
uniform float u_coverage;   // 1: alpha to coverage (multisampled canvas), else a dither stands in
// The sun's shadow among the tree's own leaves (SunShade), where a shader has it:
// what the sun's light is times (x: where the colour carries the others' shade already, y: where it doesn't; below 0: none, 'open' as before).
${ShadePrecision} vec2 g_sun = vec2(1.0, -1.0);
// (In ShadePrecision: see Display.)
${ShadePrecision} vec3 light(${ShadePrecision} vec3 n, ${ShadePrecision} vec3 up, ${ShadePrecision} vec3 toEye) {
  ${ShadePrecision} vec3 toSun = u_toSun;
  ${ShadePrecision} vec3 ambient = min(u_ambient, ${ShadeMost}), sunColor = min(u_sunColor, ${ShadeMost}), moonColor = min(u_moonColor, ${ShadeMost});
  ${ShadePrecision} float sun = max(dot(n, toSun) * 0.6 + 0.4, 0.0) * g_sun.x;
  ${ShadePrecision} float sky = 0.8 + 0.3 * dot(n, up);
  // The sun through the leaves when it's behind them: yellower, as light through a leaf is (as TreeCards').
  ${ShadePrecision} float behind = max(dot(-toEye, toSun), 0.0);
  ${ShadePrecision} vec3 through = vec3(1.05, 1.12, 0.55) * (pow(behind, 4.0) * 0.4 + behind * 0.06);
  return ambient * sky + sunColor * (sun + through * g_sun.x) + moonColor * 0.6 * (0.5 + 0.5 * max(dot(n, up), 0.0));
}
// Wood: no light comes through it.
${ShadePrecision} vec3 woodLight(${ShadePrecision} vec3 n, ${ShadePrecision} vec3 up) {
  ${ShadePrecision} vec3 ambient = min(u_ambient, ${ShadeMost}), sunColor = min(u_sunColor, ${ShadeMost}), moonColor = min(u_moonColor, ${ShadeMost});
  return ambient * (0.8 + 0.3 * dot(n, up)) + sunColor * (max(dot(n, u_toSun) * 0.6 + 0.4, 0.0) * g_sun.x) + moonColor * 0.6 * (0.5 + 0.5 * max(dot(n, up), 0.0));
}
// A leaf, a sheet lit on the side seen (n: its normal on that side), as
// Verdant's viewer lights one: its albedo times the light on this side,
// and the light on its other side that comes through it ('through': the
// leaf material's transmission, each of red, green and blue; 'open': how
// much of the sky and sun reaches it among the others).
${ShadePrecision} vec3 leafLight(${ShadePrecision} vec3 leaf, ${ShadePrecision} vec3 n, ${ShadePrecision} vec3 up, ${ShadePrecision} vec3 through, ${ShadePrecision} float open) {
  ${ShadePrecision} vec3 ambient = min(u_ambient, ${ShadeMost}), sunColor = min(u_sunColor, ${ShadeMost}), moonColor = min(u_moonColor, ${ShadeMost});
  ${ShadePrecision} float facing = dot(n, u_toSun), high = dot(n, up);
  ${ShadePrecision} vec3 front = ambient * (0.8 + 0.3 * high) + sunColor * ((max(facing, 0.0) * 0.72 + clamp((facing + 0.35) / 1.35, 0.0, 1.0) * 0.22) * g_sun.x) + moonColor * 0.6 * (0.5 + 0.5 * max(high, 0.0));
  // (The sky's light through it by how open it is to the sky; the sun's by the sun's shadow.)
  return leaf * front + through * (open * ambient * (0.8 - 0.3 * high) + (g_sun.y < 0.0 ? open : g_sun.y) * sunColor * max(-facing, 0.0));
}
// The gloss of a leaf's cuticle (Verdant's viewer's lines: GGX, F0 0.04):
// the sun's lobe and the sky's in the mirror's direction. ns: the surface's
// own normal on the side seen; 'open' stands for the sun's shadow among the
// leaves where there's none to read (g_sun). In highp: the lobe's terms are far from 1.
${ShadePrecision} vec3 leafGloss(highp vec3 ns, highp vec3 up, highp vec3 toEye, highp float rough, ${ShadePrecision} float open) {
  ${ShadePrecision} vec3 ambient = min(u_ambient, ${ShadeMost}), sunColor = min(u_sunColor, ${ShadeMost});
  // (A lobe narrower than the normals turn across a pixel would flicker: widened by that much.)
  highp vec3 dx = dFdx(ns), dy = dFdy(ns);
  highp float a2 = min(max(rough * rough, 0.05) * max(rough * rough, 0.05) + min(0.5 * (dot(dx, dx) + dot(dy, dy)), 0.18), 1.0);
  highp vec3 h = u_toSun + toEye;
  h = dot(h, h) > 1e-8 ? normalize(h) : ns;   // (the sun straight behind the leaf: no half-way direction)
  highp float NoV = clamp(dot(ns, toEye), 1e-3, 1.0), NoL = max(dot(ns, u_toSun), 0.0), NoH = max(dot(ns, h), 0.0), VoH = clamp(dot(toEye, h), 0.0, 1.0);
  highp float dd = NoH * NoH * (a2 - 1.0) + 1.0, D = a2 / (3.14159265 * dd * dd);
  highp float Vis = 0.5 / (NoL * sqrt(NoV * NoV * (1.0 - a2) + a2) + NoV * sqrt(NoL * NoL * (1.0 - a2) + a2) + 1e-5);
  highp float F = 0.04 + 0.96 * pow(1.0 - VoH, 5.0);
  // (The sun's colour here is its light over pi, as an albedo times it is what's seen.)
  highp float sun = min(3.14159265 * D * Vis * F * NoL, 1.0);   // (capped: leaves smaller than a pixel would sparkle)
  highp vec4 r4 = rough * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04);   // (Karis's fit of the split sum's terms)
  highp vec2 ab = vec2(-1.04, 1.04) * (min(r4.x * r4.x, exp2(-9.28 * NoV)) * r4.x + r4.y) + r4.zw;
  highp float sky = (0.04 * ab.x + ab.y) * (0.8 + 0.3 * dot(reflect(-toEye, ns), up));
  return sunColor * (sun * (g_sun.y < 0.0 ? open : g_sun.y)) + ambient * (sky * open);
}
bool covered(float alpha) {
  float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  return alpha >= (u_coverage > 0.5 ? 0.02 : dither);
}
`;

const spriteVertexShader = `#version 300 es
precision highp float;
invariant gl_Position;   // the same in the depth prepass and the colour pass (see CutOut)
layout (location = 0) in vec3 a_centre;   // the cluster's centre, in the tree's frame
layout (location = 1) in float a_reach;
layout (location = 2) in vec2 a_corner;
layout (location = 3) in vec2 a_cell;     // its block's first view, in atlas cells
layout (location = 9) in float a_carrier;   // the limb's sway point that carries the cluster in the wind + 1 (0: none)
layout (location = 11) in float a_hidden;   // instance: its clusters drawn in 3D instead, a bit each (see Settings.LeavesWithin)
layout (location = 12) in float a_within;   // instance: how near its clusters come in 3D (ClusterBlend; below -1000: none)
uniform float u_crownHeight;              // the crown's middle, in the tree's frame
uniform vec3 u_player;                    // the player, relative to the camera
uniform float u_clustersNear;             // how near any tree's clusters come in 3D (Settings.LeavesWithin)
// The three views blended (see ClusterFramesGLSL): the card's point and the
// camera, from the cluster's centre in the tree's frame, in the picture's
// half sizes (each view's picture coordinates are worked out from them
// pixel by pixel, where the ray meets its leaves: see clusterViewsGLSL);
// which views (atlas cells, flat; the block's first, so the views' places
// in the grid); and their weights.
out vec3 v_local;
flat out vec3 v_eye;
flat out vec2 v_block;
flat out vec4 v_cells01;
flat out vec2 v_cell2;
flat out vec3 v_weights;
out vec2 v_grain;                          // where on the card, metres, from a corner of the cluster's own (see the depth prepass)
out vec3 v_normal;
out vec3 v_up;
out vec3 v_fromCamera;
out float v_fade;
out vec2 v_shade;                          // the sun's light left where the cluster is (below 0: none read), and how much the picture is lit leaf by leaf
out vec3 v_treeX;                          // the tree's own x and z in the world (its y: v_up), for the picture's normals
out vec3 v_treeZ;
flat out float v_fill;                     // how much of the cluster is in 3D already: so much of its picture's pixels left out
${shared}
${WindInstancedGLSL}
${SunShadeGLSL}
${ClusterFramesGLSL}
void main() {
  vec3 x, z;
  // (In the wind: the picture goes where its limb does.)
  vec3 at = a_centre, none = vec3(0.0), none2 = vec3(0.0);
  windPose(int(a_carrier) - 1, at, none, none2);
  vec3 centre = treePoint(at, x, z);
  vec3 toCamera = normalize(-centre);
  vec3 right = cross(a_up, toCamera);
  right = length(right) > 1e-3 ? normalize(right) : x;
  // Facing the camera, a little bigger than the pictures (a view seen at a
  // slant reaches past them).
  vec3 cardUp = cross(toCamera, right);
  float half_ = a_reach * a_tree.y;
  vec3 world = centre + (right * a_corner.x + cardUp * a_corner.y) * half_ * 1.12;
  // The three views round the direction it's seen from (in the tree's
  // frame), and their weights: where it falls in a triangle of the grid.
  vec3 treeX = treeDirection(vec3(1.0, 0.0, 0.0), x, z), treeZ = treeDirection(vec3(0.0, 0.0, 1.0), x, z);
  vec3 seenFrom = vec3(dot(toCamera, treeX), dot(toCamera, a_up), dot(toCamera, treeZ));
  vec2 cellBase;
  vec2 f = frameGrid(seenFrom, cellBase);
  vec2 c0, c1, c2;
  vec3 w;
  if (f.x + f.y < 1.0) {
    c0 = cellBase; c1 = cellBase + vec2(1.0, 0.0); c2 = cellBase + vec2(0.0, 1.0);
    w = vec3(1.0 - f.x - f.y, f.x, f.y);
  } else {
    c0 = cellBase + vec2(1.0); c1 = cellBase + vec2(1.0, 0.0); c2 = cellBase + vec2(0.0, 1.0);
    w = vec3(f.x + f.y - 1.0, 1.0 - f.y, 1.0 - f.x);
  }
  vec3 fromCentre = world - centre;
  v_local = vec3(dot(fromCentre, treeX), dot(fromCentre, a_up), dot(fromCentre, treeZ)) / half_;
  v_eye = -vec3(dot(centre, treeX), dot(centre, a_up), dot(centre, treeZ)) / half_;
  v_block = a_cell;
  v_cells01 = vec4(a_cell + c0, a_cell + c1);
  v_cell2 = a_cell + c2;
  v_weights = w;
  v_grain = (a_corner + 1.0) * half_ * 1.12 + 16.0 * fract(vec2(a_tree.x * 12.9898, a_tree.x * 78.233) + a_centre.xz * 0.731 + a_centre.y * 0.377);
  // Lit as part of the crown: out from its middle, a little towards the camera.
  vec3 out_ = centre - treePoint(vec3(0.0, u_crownHeight, 0.0), x, z);
  v_normal = normalize(normalize(out_ + a_up * 1e-3) * 0.8 + toCamera * 0.4 + a_up * 0.2);
  v_up = a_up;
  v_fromCamera = world;
  v_fade = a_tree.z;
  // (Leaf by leaf close by; as the cards further off are lit before it turns into one.)
  // The sun's shadow where the leaves seen are: on the cluster's side toward
  // the eye, across it as the picture is (at its centre it's the shadow in
  // the middle of its leaves, darker than any of those seen). In the tree's
  // frame: treePoint's turn undone.
  vec3 seen = (right * a_corner.x + cardUp * a_corner.y + toCamera) * 0.5 * a_reach;
  float c = cos(a_tree.x), s = sin(a_tree.x), sx = dot(seen, x), sz = dot(seen, z);
  v_shade = vec2(sunShade(a_centre + vec3(sx * c - sz * s, dot(seen, a_up), sx * s + sz * c), a_tree.x), 1.0 - shadeFade(centre));
  v_treeX = treeX;
  v_treeZ = treeZ;
  gl_Position = logDepth(u_viewProjection * vec4(world, 1.0));
  // (A cluster drawn in 3D instead: none of its picture, outside the view.)
  uint cluster = uint(a_cell.y / ${ClusterFrames}.0 + 0.5) * ${BlocksAcross}u + uint(a_cell.x / ${ClusterFrames}.0 + 0.5);
  if (((uint(a_hidden) >> cluster) & 1u) != 0u)
    gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
  // (Coming in 3D: as Prepare works it out for its leaves, from where it stands out of the wind.)
  v_fill = 0.0;
  if (cluster < ${MaxClusters}u && a_within > -1000.0) {
    vec3 still = treePoint(a_centre, x, z);
    float away = min(length(still), length(still - u_player)) - a_reach * a_tree.y;
    float over = ${ClusterBlend.toFixed(2)} + max(a_within - u_clustersNear, 0.0) * 0.5;
    v_fill = clamp((a_within + over * 0.5 - away) / over, 0.0, 1.0);
  }
}`;

/**
 * Whether a cluster's picture leaves this point out as it comes in 3D
 * (v_fill of it): a hash of where on the card, in cells of a few
 * centimetres, so the holes go with the picture (of the screen, they'd
 * stand still as it went by, as on a pane in front). Behind its leaves
 * coming in (the square of their share): their gaps and its holes don't
 * line up, so half and half would cover less than either (of leaves that
 * cover four fifths, a fifth less: 1 - 0.6 x 0.6).
 */
const DissolveGLSL = `
bool dissolved(float fill) {
  if (fill <= 0.0)
    return false;
  // (An integer hash: a sine's loses its precision this far out on a phone's GPU.)
  uvec2 cell = uvec2(ivec2(floor(v_grain * 40.0)) + 65536);
  uint h = cell.x * 1664525u ^ cell.y * 1013904223u;
  h ^= h >> 16;
  h *= 0x7feb352du;
  h ^= h >> 15;
  return float(h >> 8) / 16777216.0 < fill * fill;
}
`;

const spriteFragmentShader = `#version 300 es
precision highp float;
${clusterViewsGLSL}
in vec3 v_normal;
in vec3 v_up;
in vec3 v_fromCamera;
in float v_fade;
in vec2 v_shade;
in vec3 v_treeX;
in vec3 v_treeZ;
flat in float v_fill;
uniform sampler2D u_normals;   // the pictures' surfaces' normals in the tree's frame, as lit (bakeFragmentShader)
uniform vec3 u_through;        // the light through a leaf (TreeMesh's LeafThrough)
uniform vec4 u_under;          // a leaf's underside's albedo over its upper side's (TreeMesh's LeafUnder; w: 1 where it has one)
uniform float u_gloss;         // the leaves' roughness (TreeMesh's LeafRough; 0: no gloss drawn)
out vec4 outColor;
${lightingGLSL}
${DissolveGLSL}
void main() {
  vec2 dominant;
  vec4 picture = clusterPicture(dominant);
  float alpha = picture.a * v_fade;
  //CUT
  if (!covered(alpha) || dissolved(v_fill))
    discard;
  //END
  // As the cards are lit, each cluster as facing out from the crown. (A
  // touch darker: measured against the same trees as cards, the clusters
  // came out about 4% brighter.)
  vec3 crown = normalize(v_normal), up = normalize(v_up), toEye = normalize(-v_fromCamera);
  vec2 surface = texture(u_surfaces, dominant).xy;
  // (The shade the others cast: on all its light here, as it stands in for the sun's shadow.)
  ${ShadePrecision} float open = 0.45 + 0.55 * surface.y;
  ${ShadePrecision} vec3 lit = albedo(picture.rgb * 0.96) * open * light(crown, up, toEye);
  if (v_shade.y > 0.0) {
    // Close by, as the leaves of a tree drawn whole are: each texel by its
    // own surface's normal as they're lit, and the side of it seen (its
    // underside's own albedo), the sun's light by its shadow in the crown,
    // light coming through from behind. (Which side is seen as the picture
    // was taken: not from the normal and the eye, as the normals are turned
    // up, so that from below every leaf would be its underside lit through.)
    vec3 q = texture(u_normals, dominant).xyz * 2.0 - 1.0;
    vec3 n = v_treeX * q.x + up * q.y + v_treeZ * q.z;
    n = dot(n, n) > 1e-4 ? normalize(n) : up;
    ${ShadePrecision} vec3 leaf = albedo(picture.rgb) * open;
    bool under = surface.x < 0.5;
    if (under && u_under.a > 0.5)
      leaf *= u_under.rgb;
    // (Its gloss by the side seen's own normal: toward the eye.)
    vec3 ns = dot(n, toEye) < 0.0 ? -n : n;
    // (The sun's light by its shadow, the sky's by how open the leaf is: as sunLeft's.)
    ${ShadePrecision} float left = v_shade.x < 0.0 ? open * max(dot(crown, u_toSun) * 0.6 + 0.4, 0.0) : v_shade.x;
    g_sun = vec2(left / open, left);
    // (The cuticle's gloss, as on the leaves of a tree drawn whole: the underside matte.)
    ${ShadePrecision} vec3 seen = u_gloss > 0.0
      ? leafLight(leaf * 0.96, n, up, u_through, open) + leafGloss(ns, up, toEye, under && u_under.a > 0.5 ? mix(u_gloss, 1.0, 0.5) : u_gloss, open)
      : leafLight(leaf, n, up, u_through, open);
    lit = mix(lit, seen, v_shade.y);
  }
  ${ShadePrecision} vec3 colour = display(lit);
  outColor = vec4(colour, u_coverage > 0.5 ? alpha : 1.0);
}`;

/** The clusters' colour pass after a depth prepass (see CutOut): no discard. */
const spriteColourFragmentShader = spriteFragmentShader.replace(/\/\/CUT[\s\S]*?\/\/END\n/, '').replace('u_coverage > 0.5 ? alpha : 1.0', '1.0');

/** The clusters' depth prepass (see CutOut): only whether the picture covers the pixel. */
const spriteDepthFragmentShader = `#version 300 es
precision highp float;
${clusterViewsGLSL}
uniform bool u_dither;   // no samples to share out (the canvas isn't multisampled)
flat in float v_fill;
out vec4 outColor;
${CoverGLSL}
${DissolveGLSL}
void main() {
  vec2 dominant;
  if (dissolved(v_fill))
    discard;
  // (Where the views' leaves don't line up, they cover part of the pixel: as many of its samples, see CoverGLSL.)
  float cover = coverOf(clusterPicture(dominant).a, v_grain, u_dither);
  if (cover < 0.125)
    discard;
  outColor = vec4(0.0, 0.0, 0.0, cover);
}`;

// The trees' trunks and limbs: Verdant's tubes (TreeTubes' first runs),
// every tree of a kind in one draw, a tree an instance: its segments' (or
// tips') grids one after the other (u_pieceVertices vertices each), each
// piece's ring from u_pieces. (The trees' attributes stepping on once
// every so many instances instead, with each piece an instance, drew
// the segments wrong on a phone's GPU.)
const woodVertexShader = `#version 300 es
precision highp float;
precision highp int;
uniform highp usampler2D u_pieces;
uniform int u_pieceVertices;
out vec3 v_color;
out vec3 v_up;
out vec3 v_fromCamera;
out float v_fade;
out vec4 v_bark;   // where a branch comes out of its parent: the bark's direction there and how far the surface turns to it (tubeVertex)
out vec3 v_smooth; // the wood's smooth normal (tubeVertex)
out vec2 v_sun;    // what the sun's light is times (sunLeft)
layout (location = 7) in vec2 a_slope;   // instance: Placed.slope
${shared}
${WindInstancedGLSL}
${SunShadeGLSL}
${TubeVertexGLSL}
${RootOnGroundGLSL('a_slope', 'a_tree.y')}
// The eye (the origin: everything is camera-relative) in the tree's own frame: treePoint undone.
vec3 eyeInTree() {
  vec3 x = normalize(u_chartX - a_up * dot(u_chartX, a_up)), z = cross(x, a_up), d = -a_base / a_tree.y;
  float c = cos(a_tree.x), s = sin(a_tree.x), dx = dot(d, x), dz = dot(d, z);
  return vec3(dx * c - dz * s, dot(d, a_up), dx * s + dz * c);
}
void main() {
  int piece = gl_VertexID / u_pieceVertices;
  vec3 local, colour;
  float ao;
  vec4 bark;
  vec3 normal;
  tubeVertex(texelFetch(u_pieces, ivec2(piece % ${PieceRow}, piece / ${PieceRow}), 0).x, gl_VertexID - piece * u_pieceVertices, local, normal, colour, ao, bark);
  vec3 x, z;
  vec3 world = treePoint(local, x, z);
  v_smooth = treeDirection(normal, x, z);
  v_bark = vec4(treeDirection(bark.xyz, x, z), bark.w);
  v_color = colour * pow(0.45 + 0.55 * ao, 1.0 / 2.2);   // (shade the others cast: times the colour as light, which albedo() makes of it)
  v_up = a_up;
  v_fromCamera = world;
  v_fade = a_tree.z;
  v_sun = sunLeft(local, a_tree.x, world, ao);
  gl_Position = logDepth(u_viewProjection * vec4(world, 1.0));
}`;

/**
 * A tree drawn whole (Settings.TreeDistance3D; see DetailedTree): placed by
 * uniforms (one tree a draw), its own meshes as the wood is, and its
 * templates' instances below.
 */
const detailShared = `
uniform mat4 u_viewProjection;   // camera-relative
uniform vec3 u_chartX;           // headings are from the chart's X axis (as the cards')
uniform vec3 u_base;             // the tree's foot, relative to the camera
uniform vec3 u_up;
uniform vec2 u_tree;             // heading, size
out vec3 v_color;
out vec3 v_up;
out vec3 v_fromCamera;
out float v_fade;
out vec4 v_bark;   // where a branch comes out of its parent: the bark's direction there and how far the surface turns to it (tubeVertex); else 0
out vec3 v_smooth; // a tube's smooth normal (tubeVertex); 0 for what's lit by its faces (leaves and the rest)
out vec2 v_sun;    // what the sun's light is times (sunLeft)
${LogDepthGLSL}
${WindReadGLSL}
${SunShadeGLSL}
vec3 treePoint(vec3 p) {
  vec3 x = normalize(u_chartX - u_up * dot(u_chartX, u_up));
  vec3 z = cross(x, u_up);
  float c = cos(u_tree.x), s = sin(u_tree.x);
  return u_base + (x * (p.x * c + p.z * s) + u_up * p.y + z * (p.z * c - p.x * s)) * u_tree.y;
}
// (rest: where the sun's shadow is read, the point without the wind.)
void place(vec3 local, vec3 colour, float ao, vec3 rest) {
  v_bark = vec4(0.0);
  v_smooth = vec3(0.0);
  vec3 world = treePoint(local);
  v_sun = sunLeft(rest, u_tree.x, world, ao);
  v_color = colour * pow(0.45 + 0.55 * ao, 1.0 / 2.2);   // (shade the others cast: times the colour as light, which albedo() makes of it)
  v_up = u_up;
  v_fromCamera = world;
  v_fade = 1.0;
  gl_Position = logDepth(u_viewProjection * vec4(world, 1.0));
}
`;

const detailWoodVertexShader = `#version 300 es
precision highp float;
layout (location = 0) in vec3 a_position;
layout (location = 1) in vec3 a_color;
layout (location = 2) in float a_ao;
layout (location = 3) in float a_carrier;   // the sway point that carries it in the wind + 1 (DetailedTree's Carriers; 0: none)
${detailShared}
void main() {
  vec3 at = a_position, none = vec3(0.0), none2 = vec3(0.0);
  windPose(int(a_carrier) - 1, at, none, none2);
  place(at, a_color, a_ao, a_position);
}`;

// A tube's segment (two rings), or its tip (a dome, or a flat end): its
// vertex from its ring and gl_VertexID (TubeVertexGLSL).
const detailTubeVertexShader = `#version 300 es
precision highp float;
precision highp int;
layout (location = 0) in uint a_ring;   // instance: the segment's first ring, or the tip's
uniform vec2 u_slope;                   // Placed.slope
${detailShared}
${TubeVertexGLSL}
${RootOnGroundGLSL('u_slope', 'u_tree.y')}
// The eye (the origin: everything is camera-relative) in the tree's own frame: treePoint undone.
vec3 eyeInTree() {
  vec3 x = normalize(u_chartX - u_up * dot(u_chartX, u_up)), z = cross(x, u_up), d = -u_base / u_tree.y;
  float c = cos(u_tree.x), s = sin(u_tree.x), dx = dot(d, x), dz = dot(d, z);
  return vec3(dx * c - dz * s, dot(d, u_up), dx * s + dz * c);
}
void main() {
  vec3 local, colour;
  float ao;
  vec4 bark;
  vec3 normal;
  tubeVertex(a_ring, gl_VertexID, local, normal, colour, ao, bark);
  place(local, colour, ao, local);
  v_smooth = (treePoint(normal) - u_base) / u_tree.y;
  // (A direction: treePoint's turn, without its place and size.)
  v_bark = vec4((treePoint(bark.xyz) - u_base) / u_tree.y, bark.w);
}`;

const detailTemplateVertexShader = `#version 300 es
precision highp float;
// The template's vertex, integers (DetailedTemplateBytes), decoded by the part's uniforms:
layout (location = 0) in vec4 a_position;     // xyz over u_templateMin/Range; w: ambient occlusion
layout (location = 1) in vec4 a_color;        // spring (fruit: unripe), over u_templateRange.w
layout (location = 2) in vec4 a_color2;       // summer (fruit: ripe)
layout (location = 3) in vec4 a_color3;       // autumn
uniform vec3 u_templateMin;
uniform vec4 u_templateRange;                 // xyz; w: the colours' greatest
// An instance, Verdant's 24 bytes (DetailedInstanceBytes), decoded by the set's uniforms:
// (Read as four-component formats on 4-byte boundaries, which every GPU
// fetches as they are: odd ones, such as three 16-bit values or a lone
// half float, can make the browser convert the whole buffer behind the
// scenes on phones.)
layout (location = 6) in uvec4 a_placing;     // where it is on the tree (xyz, over u_positionMin/Range); w: its scale, a half float
layout (location = 7) in vec4 a_turn;         // its rotation, a quaternion
layout (location = 8) in vec4 a_look;         // ambient occlusion, colour multiplier (over u_colorRange), size, ripeness
layout (location = 9) in uvec2 a_bend;        // Verdant's bend: x its direction (two signed bytes), y its curvature (times u_bendMax)
layout (location = 10) in uint a_carrier;     // the sway point that carries it in the wind + 1 (DetailedTree's Carriers)
uniform float u_season;
uniform vec4 u_seasonKeys;
uniform float u_fruit;
uniform float u_tint;
uniform vec4 u_positionMin;                   // xyz; w: sizes times this
uniform vec4 u_positionRange;                 // xyz; w: u_bendMax
uniform vec2 u_colorRange;
uniform vec2 u_thin;                          // thinned beyond x metres, to no fewer than y of them (see LeafPrunePixels)
uniform vec2 u_leaf;                          // the set's normalUp (Verdant's InstanceSet: its normals lean so far to the tree's up); 1: leaves, each with its own chlorophyll
// A template's normal from its two bytes (an octahedron unfolded, as Verdant's TemplateMesh.normal).
vec3 templateNormal(vec2 e) {
  vec3 n = vec3(e, 1.0 - abs(e.x) - abs(e.y));
  n.xy -= sign(n.xy) * max(-n.z, 0.0);
  return normalize(n);
}
${detailShared}
${DetailedRankGLSL}
float ramp(float a, float b) {
  return b <= a ? step(a, u_season) : clamp((u_season - a) / (b - a), 0.0, 1.0);
}
// Verdant's bend (its bendLeafVertex): the centre line turns towards
// (bx, by, 0) by th radians per unit along +z, a circular arc.
vec3 bend(vec3 p, vec3 b) {
  if (b.z < 1e-6)
    return p;
  float ph = b.z * p.z, c = cos(ph), s = sin(ph);
  float h = p.x * b.x + p.y * b.y;
  vec2 r = p.xy - h * b.xy;
  return vec3(r + ((1.0 - c) / b.z + h * c) * b.xy, s / b.z - h * s);
}
void main() {
  // (What of the template isn't there in the season is left out of it: TreeWorker's DetailedTemplateOf.)
  // Thinned out further off (as many to a part of the screen as within
  // u_thin.x), by its rank; those left grown to make up the area.
  vec3 anchor = u_positionMin.xyz + vec3(a_placing.xyz) / 65535.0 * u_positionRange.xyz;
  float far = length(treePoint(anchor));
  float keep = clamp(u_thin.x * u_thin.x / max(far * far, 1e-6), u_thin.y, 1.0);
  // (Not dropped all at once where its rank leaves it out, which showed as
  // leaves coming and going: shrunk to nothing over the last ThinFadeEnd of
  // the distance it's kept to, u_thin.x over the square root of its rank.)
  float rank = detailedRank(a_placing.xyz);
  float fade = rank < u_thin.y ? 1.0 : clamp((${ThinFadeEnd.toFixed(2)} - far * sqrt(rank) / max(u_thin.x, 1e-6)) / ${(ThinFadeEnd - 1).toFixed(2)}, 0.0, 1.0);
  if (fade <= 0.0) {
    gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
    return;
  }
  uvec2 bytes = uvec2(a_bend.x & 255u, a_bend.x >> 8u);
  vec2 to = vec2(ivec2(bytes)) - vec2(greaterThanEqual(bytes, uvec2(128u))) * 256.0;   // signed
  vec3 flat_ = u_templateMin + a_position.xyz * u_templateRange.xyz, bent = vec3(max(to / 127.0, -1.0), float(a_bend.y) / 65535.0 * u_positionRange.w);
  vec3 p = bend(flat_, bent);
  // (The normal bent with it: Verdant's own lines.)
  vec3 normal = templateNormal(vec2(a_color.a, a_color2.a) * 2.0 - 1.0);
  if (bent.z >= 1e-6) {
    float ph = bent.z * flat_.z, c = cos(ph), s = sin(ph), nh = dot(normal.xy, bent.xy);
    normal = vec3(normal.xy - nh * bent.xy + (normal.z * s + nh * c) * bent.xy, normal.z * c - nh * s);
  }
  vec4 q = normalize(a_turn);
  p += 2.0 * cross(q.xyz, cross(q.xyz, p) + q.w * p);
  normal += 2.0 * cross(q.xyz, cross(q.xyz, normal) + q.w * normal);
  float scale = unpackHalf2x16(a_placing.w).x / sqrt(keep);
  scale *= fade;
  vec3 local = anchor + p * (scale * a_look.z * u_positionMin.w);
  // (In the wind: as the point that carries it has moved and turned.)
  if (a_carrier > 0u) {
    vec3 none = vec3(0.0);
    windPose(int(a_carrier) - 1, local, normal, none);
  }
  vec3 colour = u_fruit > 0.5 ? mix(a_color.rgb, a_color2.rgb, a_look.w)
    : u_season < u_seasonKeys.z ? mix(a_color.rgb, a_color2.rgb, ramp(u_seasonKeys.x, u_seasonKeys.y))
    : mix(a_color2.rgb, a_color3.rgb, ramp(u_seasonKeys.z, u_seasonKeys.w));
  float multiplier = mix(u_colorRange.x, u_colorRange.y, a_look.y) * u_templateRange.w;
  colour *= multiplier;
  if (u_leaf.y > 0.5) {
    // Each leaf's own chlorophyll (Verdant's viewer's lines: more of it takes
    // more of the red and blue than of the green; its brightness a little
    // apart from that), by where it sits on its tree and which tree it is.
    // (The colours here are on the sRGB curve: a power of a ratio is the
    // same on it, and the brightness's factor is put on it.)
    float h1 = fract(sin(dot(anchor + u_tree.x, vec3(12.9898, 78.233, 37.719))) * 43758.5453), h2 = fract(h1 * 113.17 + 0.37);
    float most = max(colour.r, max(colour.g, colour.b));
    if (most > 1e-4)
      colour *= pow(max(colour / most, vec3(1e-3)), vec3(0.5 * (h1 - 0.5))) * pow(1.0 + 0.1 * (h2 - 0.5), 1.0 / 2.2);
  }
  float open = a_look.x * a_position.w;
  place(local, min(colour, vec3(1.0)) * u_tint, open, anchor);
  // (A direction: treePoint's turn, without its place and size.)
  v_smooth = mix((treePoint(normal) - u_base) / u_tree.y, u_up, u_leaf.x);
  // (The surface's own normal, for its gloss; a sheet: below -1, by how open it is to the sky.)
  v_bark = vec4((treePoint(normal) - u_base) / u_tree.y, -1.0 - (0.45 + 0.55 * open));
}`;

/**
 * The leaves of a tree drawn whole, an instance a leaf: which from a_id (the
 * frame's list of those drawn at the part's level: see Prepare's leafIds),
 * read from a texture of the set's instances (WholeInstanceTexels each:
 * DetailedInstanceBytes in three, then the sway point that carries it + 1),
 * so each level is a draw however its leaves lie in the set (pointed at as
 * runs, a level's leaves among the others' were drawn at the finer level).
 */
const detailByIdVertexShader = detailTemplateVertexShader
  .replace(/layout \(location = 6\) in uvec4 a_placing;[^\n]*\n/, 'layout (location = 6) in uint a_id;       // which of the set\'s instances\nuniform highp usampler2D u_instances;     // the set\'s instances (WholeInstanceTexels each), WholeInstanceRow a row\nuvec4 a_placing;\n')
  .replace(/layout \(location = 7\) in vec4 a_turn;[^\n]*\n/, 'vec4 a_turn;\n')
  .replace(/layout \(location = 8\) in vec4 a_look;[^\n]*\n/, 'vec4 a_look;\n')
  .replace(/layout \(location = 9\) in uvec2 a_bend;[^\n]*\n/, 'uvec2 a_bend;\n')
  .replace(/layout \(location = 10\) in uint a_carrier;[^\n]*\n/, 'uint a_carrier;\n')
  .replace('void main() {\n  // (What of the template', `void main() {
  ivec2 at = ivec2(int(a_id % ${WholeInstanceRow}u) * ${WholeInstanceTexels}, int(a_id / ${WholeInstanceRow}u));
  a_placing = texelFetch(u_instances, at, 0);
  uvec4 turn = texelFetch(u_instances, at + ivec2(1, 0), 0), more = texelFetch(u_instances, at + ivec2(2, 0), 0);
  // (As the attributes read them: signed and unsigned normalised.)
  a_turn = max((vec4(turn) - vec4(greaterThanEqual(turn, uvec4(32768u))) * 65536.0) / 32767.0, -1.0);
  a_look = vec4(more.x & 255u, more.x >> 8u, more.y & 255u, more.y >> 8u) / 255.0;
  a_bend = more.zw;
  a_carrier = texelFetch(u_instances, at + ivec2(3, 0), 0).x;
  // (What of the template`);

/**
 * With no pictures (Settings.TreePictures off), every tree close up has its
 * foliage as Verdant grows it: its templates, drawn once for every copy on
 * every tree of the kind in a band of distance (ForestBandStep). An
 * instance is a copy on a tree: which copy and which tree from
 * gl_InstanceID, each read from a texture (the kind's copies, in the order
 * of their rank, so a band's trees are drawn with the first so many; the
 * frame's trees). The template's vertices are as for a tree drawn whole,
 * and so is everything worked out from them (the same shader, but for
 * where its copy and tree come from).
 */
const forestShared = detailShared.replace(/uniform vec3 u_base;[^\n]*\n/, 'vec3 u_base;\n').replace(/uniform vec3 u_up;[^\n]*\n/, 'vec3 u_up;\n').replace(/uniform vec2 u_tree;[^\n]*\n/, 'vec2 u_tree;\n');
const forestTemplateVertexShader = detailTemplateVertexShader
  .replace(detailShared, forestShared)
  .replace(/layout \(location = 6\) in uvec4 a_placing;[^\n]*\n/, 'uvec4 a_placing;\n')
  .replace(/layout \(location = 7\) in vec4 a_turn;[^\n]*\n/, 'vec4 a_turn;\n')
  .replace(/layout \(location = 8\) in vec4 a_look;[^\n]*\n/, 'vec4 a_look;\n')
  .replace(/layout \(location = 10\) in uint a_carrier;[^\n]*\n/, 'uint a_carrier = 0u;\n')
  .replace('uniform ivec3 u_pose;', 'ivec3 u_pose = ivec3(0);')
  .replace(/layout \(location = 9\) in uvec2 a_bend;[^\n]*\n/, `uvec2 a_bend;
precision highp int;
uniform highp usampler2D u_copies;   // the kind's copies of this template (ForestCopyTexels each: DetailedInstanceBytes in three, then the limb's sway point that carries it + 1), ForestRow a row
uniform highp sampler2D u_trees;     // the frame's trees (ForestTreeTexels each), ForestRow a row
uniform int u_posed;                 // 1 where a tree of the draw's sways in the wind (the limbs' poses)
uniform int u_copyCount;             // copies a tree is drawn with here
uniform int u_firstTree;
uniform vec3 u_crown;                // the kind's crown: its radius, how many copies it has in all, and the template's size (half across)
`)
  .replace('void main() {\n  // (What of the template', `void main() {
  int tree = u_firstTree + gl_InstanceID / u_copyCount, copy = gl_InstanceID % u_copyCount;
  ivec2 treeAt = ivec2((tree % ${ForestRow}) * ${ForestTreeTexels}, tree / ${ForestRow});
  vec4 t0 = texelFetch(u_trees, treeAt, 0), t1 = texelFetch(u_trees, treeAt + ivec2(1, 0), 0);
  u_base = t0.xyz;
  u_up = t1.xyz;
  u_tree = vec2(t0.w, t1.w);
  ivec2 copyAt = ivec2((copy % ${ForestRow}) * ${ForestCopyTexels}, copy / ${ForestRow});
  a_placing = texelFetch(u_copies, copyAt, 0);
  // (In the wind: its tree's slot among the limbs' poses, and the limb that carries the copy. Read only where a tree of the draw's sways.)
  if (u_posed != 0) {
    vec2 slot = texelFetch(u_trees, treeAt + ivec2(2, 0), 0).xy;
    if (slot.x >= 0.0) {
      u_pose = ivec3(slot, 1);
      a_carrier = texelFetch(u_copies, copyAt + ivec2(3, 0), 0).x;
    }
  }
  // (What of the template`)
  .replace('  uvec2 bytes = uvec2(a_bend.x & 255u, a_bend.x >> 8u);', `  uvec4 turn = texelFetch(u_copies, copyAt + ivec2(1, 0), 0), more = texelFetch(u_copies, copyAt + ivec2(2, 0), 0);
  // (As the attributes read them: signed and unsigned normalised.)
  a_turn = max((vec4(turn) - vec4(greaterThanEqual(turn, uvec4(32768u))) * 65536.0) / 32767.0, -1.0);
  a_look = vec4(more.x & 255u, more.x >> 8u, more.y & 255u, more.y >> 8u) / 255.0;
  a_bend = more.zw;
  uvec2 bytes = uvec2(a_bend.x & 255u, a_bend.x >> 8u);`)
  .replace('  float scale = unpackHalf2x16(a_placing.w).x / sqrt(keep);', `  // Grown for those left out, but no bigger than fills the crown as seen, shared between those drawn (a crown's leaves hide each other many times over).
  float size = unpackHalf2x16(a_placing.w).x * a_look.z * u_positionMin.w * u_crown.z;
  float scale = unpackHalf2x16(a_placing.w).x * max(1.0, min(1.0 / sqrt(keep), u_crown.x * sqrt(${ForestFill.toFixed(1)} / (keep * u_crown.y)) / max(size, 1e-6)));`);

// The trees' own meshes (meshed leaves and stalks) with no pictures: every tree of a kind in a band in a draw, a tree an instance.
const forestOwnVertexShader = `#version 300 es
precision highp float;
layout (location = 0) in vec3 a_position;
layout (location = 1) in vec3 a_color;
layout (location = 2) in float a_ao;
layout (location = 3) in float a_carrier;   // the limb's sway point that carries it in the wind + 1 (DetailedTree's LimbCarriers; 0: none)
out vec3 v_color;
out vec3 v_up;
out vec3 v_fromCamera;
out float v_fade;
out vec4 v_bark;
out vec3 v_smooth;
out vec2 v_sun;
${shared}
${WindInstancedGLSL}
${SunShadeGLSL}
void main() {
  vec3 x, z;
  vec3 at = a_position, none = vec3(0.0), none2 = vec3(0.0);
  windPose(int(a_carrier) - 1, at, none, none2);
  vec3 world = treePoint(at, x, z);
  v_sun = sunLeft(a_position, a_tree.x, world, a_ao);
  v_bark = vec4(0.0);
  v_smooth = vec3(0.0);
  v_color = a_color * pow(0.45 + 0.55 * a_ao, 1.0 / 2.2);   // (shade the others cast: times the colour as light, which albedo() makes of it)
  v_up = a_up;
  v_fromCamera = world;
  v_fade = 1.0;
  gl_Position = logDepth(u_viewProjection * vec4(world, 1.0));
}`;

// Trees drawn whole are solid: no discard (nor alpha to coverage), so the
// GPU can skip pixels hidden behind nearer leaves before shading them (a
// shader that can discard turns that off, and a crown is many layers deep).
const detailFragmentShader = `#version 300 es
precision highp float;
in vec3 v_color;
in vec3 v_up;
in vec3 v_fromCamera;
in float v_fade;
in vec4 v_bark;
in vec3 v_smooth;
in vec2 v_sun;
out vec4 outColor;
uniform vec3 u_through;   // a template's part: the light through it (DetailedTemplate's Through)
uniform vec4 u_under;     // and its underside (DetailedTemplate's Under)
uniform float u_gloss;    // and its roughness (DetailedTemplate's Rough; 0: no gloss drawn)
${lightingGLSL}
void main() {
  // Wood is round: its tubes' own normals, smooth across their sides.
  // Leaves and the rest are flat: the normal from how the surface turns
  // across the pixel.
  vec3 toEye = normalize(-v_fromCamera);
  vec3 n;
  g_sun = v_sun;
  // (A template's: its own normals, a sheet lit on the side seen.)
  bool sheet = v_bark.w < -0.5;
  if (sheet)
    n = (dot(v_smooth, v_smooth) > 1e-4 ? normalize(v_smooth) : normalize(v_up)) * (gl_FrontFacing ? 1.0 : -1.0);   // (normals that cancel between a face's corners: up)
  else if (dot(v_smooth, v_smooth) > 0.25)
    n = normalize(v_smooth);
  else {
    n = normalize(cross(dFdx(v_fromCamera), dFdy(v_fromCamera)));
    if (dot(n, toEye) < 0.0) n = -n;
  }
  // Where a branch comes out of its parent its surface turns into the
  // parent's bark, so the two meet without a crease (Verdant's
  // TubeSet.junctionSwell).
  if (v_bark.w > 0.002)
    n = normalize(mix(n, normalize(v_bark.xyz), v_bark.w));
  ${ShadePrecision} vec3 colour = v_color;
  if (sheet) {
    ${ShadePrecision} vec3 leaf = albedo(colour);
    ${ShadePrecision} float open = -1.0 - v_bark.w;
    // (A leaf's underside: its own albedo.)
    bool under = !gl_FrontFacing && u_under.a > 0.5;
    if (under)
      leaf *= u_under.rgb;
    ${ShadePrecision} vec3 seen;
    if (u_gloss > 0.0) {
      // The cuticle takes its share of the light (F0 of it) before the leaf under it scatters the rest.
      // The gloss by the surface's own normal, the underside matte without the upper cuticle.
      // (Its own normals may cancel between a face's corners: the softened one then.)
      vec3 ns = dot(v_bark.xyz, v_bark.xyz) > 1e-4 ? normalize(v_bark.xyz) * (gl_FrontFacing ? 1.0 : -1.0) : n;
      seen = leafLight(leaf * 0.96, n, normalize(v_up), u_through, open)
        + leafGloss(ns, normalize(v_up), toEye, under ? mix(u_gloss, 1.0, 0.5) : u_gloss, open);
    } else
      seen = leafLight(leaf, n, normalize(v_up), u_through, open);
    outColor = vec4(display(seen), 1.0);
    return;
  }
  ${ShadePrecision} vec3 lit = dot(v_smooth, v_smooth) > 0.25 ? woodLight(n, normalize(v_up)) : light(n, normalize(v_up), toEye);
  outColor = vec4(display(albedo(colour) * lit), 1.0);
}`;

const bakeVertexShader = `#version 300 es
precision highp float;
layout (location = 0) in vec3 a_position;
layout (location = 1) in vec3 a_color;
layout (location = 2) in float a_ao;
uniform mat4 u_viewProjection;
uniform float u_ownGreen;   // 1: a set of leaves, each with its own chlorophyll (as drawn whole: detailTemplateVertexShader)
out vec3 v_color;
out float v_open;   // how open it is to the sky among the others (ambient occlusion)
out vec3 v_at;      // where it is, in the tree's frame
out vec3 v_round;   // a tube's smooth normal (0: a flat face's, from v_at)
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
  if (u_tube != 1 && u_instanced && u_ownGreen > 0.5) {
    // (As the leaves of the tree drawn whole: without it the picture's leaves are all one green, and the tree another by it.)
    float h1 = fract(sin(dot(i_place.xyz, vec3(12.9898, 78.233, 37.719))) * 43758.5453), h2 = fract(h1 * 113.17 + 0.37);
    float most = max(colour.r, max(colour.g, colour.b));
    if (most > 1e-4)
      colour = min(colour * pow(max(colour / most, vec3(1e-3)), vec3(0.5 * (h1 - 0.5))) * pow(1.0 + 0.1 * (h2 - 0.5), 1.0 / 2.2), vec3(1.0));
  }
  v_color = colour;
  v_open = ao;
  v_at = position;
  v_round = u_tube == 1 ? smoothNormal : vec3(0.0);
  gl_Position = u_viewProjection * vec4(position, 1.0);
}`;
// The picture's colour (a leaf's upper side's: the game takes its underside's
// from it where that's the side seen); and with it, for lighting it as the
// leaves of a tree drawn whole are, its normal in the tree's frame as those
// are lit (its upper side's, turned up as the part's are, and the other way
// where its underside is seen: Verdant's viewer's sheet) and, apart, which
// side of it is seen and how open it is to the sky.
const bakeFragmentShader = `#version 300 es
precision highp float;
in vec3 v_color;
in float v_open;
in vec3 v_at;
in vec3 v_round;
uniform float u_normalUp;   // how far the part's normals are turned up (Verdant's normalUp)
uniform vec3 u_toCamera;
uniform float u_reach;      // the cluster's (the picture's half size; the view seen from 4 times that, out to 8: see bakeTree)
layout (location = 0) out vec4 outColor;
layout (location = 1) out vec4 outNormal;
layout (location = 2) out vec4 outSurface;
void main() {
  vec3 colour = v_color, n;
  float upperSeen = 1.0;
  if (dot(v_round, v_round) > 0.25)
    n = normalize(v_round);
  else {
    vec3 face = cross(dFdx(v_at), dFdy(v_at));
    face = dot(face, face) > 0.0 ? normalize(face) : u_toCamera;
    if (dot(face, u_toCamera) < 0.0)
      face = -face;
    // (Its upper side's normal, turned up as the part's are; then the side seen.)
    vec3 upper = (gl_FrontFacing ? face : -face) * (1.0 - u_normalUp) + vec3(0.0, u_normalUp, 0.0);
    upper = dot(upper, upper) > 1e-6 ? normalize(upper) : face;
    upperSeen = gl_FrontFacing ? 1.0 : 0.0;
    n = gl_FrontFacing ? upper : -upper;
  }
  outColor = vec4(colour, 1.0);
  outNormal = vec4(n * 0.5 + 0.5, 1.0);
  // And how far it stands out of the plane through the cluster's centre,
  // towards the view, in reaches (from -2 to 2): for reading each view where
  // the ray meets its leaves (see clusterViewsGLSL).
  float seen = 0.05 + gl_FragCoord.z * (8.0 * u_reach - 0.05);
  outSurface = vec4(upperSeen, v_open, clamp((4.0 - seen / u_reach) * 0.25 + 0.5, 0.0, 1.0), 1.0);
}`;

/** A point in a tree's own frame (see Placed.toTree), reused. */
const inTree = new Float64Array(3) as unknown as vec3;

/** How far `point` (world, doubles) is outside the tree's bounding box, metres (0 inside it). */
function OutsideTree(tree: Placed, box: TreeMesh['Box'], point: ReadonlyVec3) {
  const p = vec3.transformMat4(inTree, point, tree.toTree);
  const dx = Math.max(box[0] - p[0], 0, p[0] - box[3]);
  const dy = Math.max(box[1] - p[1], 0, p[1] - box[4]);
  const dz = Math.max(box[2] - p[2], 0, p[2] - box[5]);
  return Math.hypot(dx, dy, dz) * tree.size;
}

export default class NearTrees {
  private readonly gl: WebGL2RenderingContext;
  /** The clusters' programs for each pass (see CutOut), and their uniforms. */
  private readonly spritePrograms: Record<CutOutPass, { program: WebGLProgram, u: Record<string, WebGLUniformLocation | null> }>;
  private readonly woodProgram: WebGLProgram;
  private readonly woodUniforms: Record<string, WebGLUniformLocation>;
  /** Per tree, once baked: sprites' vertex array and count, trunk and limbs (WoodTubes), instances buffer, crown height, buffers. */
  private species: ({ sprites: WebGLVertexArrayObject, spriteCount: number,
    /** Its clusters' pictures (see bakeTree: none with no pictures). */
    pictures: Pictures | null, wood: WoodTubes,
    /** With no pictures: its finer branches (the rest of its tubes), thickest first. */
    twigs: WoodTubes | null,
    instances: WebGLBuffer, crownHeight: number, through: [number, number, number], under: [number, number, number, number], rough: number, height: number, radius: number, box: TreeMesh['Box'], buffers: WebGLBuffer[],
    /** Its clusters (as its pictures are, in TreeMesh.Clusters' order): each one's centre and reach, in the tree's frame (see Settings.LeavesWithin). */
    clusters: Float32Array } | undefined)[] = [];
  /** Whether there are trees to draw. */
  private any = false;
  /** The clusters' pictures, compressed once made (Settings.CompressLeafPictures, as the game loaded). */
  readonly Compress: PictureCompress;
  /** Kinds let go of (see releaseSpecies): their pictures aren't compressed or swapped in any more. */
  private released = new WeakSet<object>();
  /**
   * With no pictures (see forestTemplateVertexShader): each kind's foliage
   * for drawing every tree of it at once, made from the trees whole
   * (`detailed`) as they come; the frame's trees, as a texture, and where
   * each kind's start in it; and what was drawn last frame (copies, draws).
   */
  private readonly forest = new Map<number, ForestKind>();
  private readonly forestProgram: WebGLProgram;
  private readonly forestUniforms: Record<string, WebGLUniformLocation | null>;
  private readonly forestOwnProgram: WebGLProgram;
  private readonly forestOwnUniforms: Record<string, WebGLUniformLocation | null>;
  private readonly forestTrees: WebGLTexture;
  private readonly forestTreeData = new Float32Array(ForestTrees * ForestTreeTexels * 4);
  private readonly forestFirst: number[] = [];
  ForestDrawn = [0, 0];
  private placed: Placed[] = [];
  /**
   * The placed trees a block at a time (`count` of them from `first`): the
   * middle of where they stand, how far from it the furthest does (`spread`),
   * and the largest's size: so a block all off screen and far off is passed
   * over at once each frame (see Prepare).
   */
  private groups: { first: number, count: number, centre: number[], spread: number, size: number, close: boolean }[] = [];
  /** The placed trees whose crowns the exposure counts (see Crowns). */
  private crowned: Placed[] = [];
  /**
   * Each block of cells' trees (see PlaceTrees), as the worker found them,
   * for the chart's version `blocksFor`; null while it's working them out.
   */
  private readonly blocks = new Map<string, Placed[] | null>();
  /** Each block's trees' own number: a new one each time they arrive (see CanopyStamp). */
  private readonly blockSerials = new Map<string, number>();
  private nextSerial = 1;
  private blocksFor = NaN;
  /**
   * The set of species (TreeCards' kinds: its version) each block was last
   * asked for with: one worked out for another set is asked for again, and
   * drawn as it is till that comes (the trees don't all go for a moment
   * when a species comes in).
   */
  private readonly blockKinds = new Map<string, number>();
  /** The stand's texture (see StandReach); the block each block of its texels is of (they wrap); and the blocks arrived and not in it yet. */
  private readonly stand: WebGLTexture;
  private readonly standOf = new Map<number, string>();
  private readonly standNew = new Set<string>();
  private readonly crowns = new Float32Array(Slots * 2);
  /** By slot, the light its crown lets through (see Stand), and a number for the stand as it is (Stand's Stamp). */
  private readonly crownLight = new Float32Array(Slots).fill(1);
  private standStamp = 0;
  /** Each slot's litter (Litter: its leaves and fruit, two layers each), where it lies (centre x, z, half the side; 0: none) and its fruit's colour and years lying, for the ground under its trees (Stand). */
  private readonly litter: WebGLTexture;
  private readonly litterFrames = new Float32Array(Slots * 4);
  private readonly fruit = new Float32Array(Slots * 4);
  /** The censuses asked of the worker and not back yet (see TakeCensus). */
  private readonly censuses = new Map<number, (species: CensusReply['species']) => void>();
  private nextCensus = 1;
  /** Blocks asked for and not back yet. */
  private placing = 0;
  /** Whether a block came back since `placed` was gathered. */
  private blocksArrived = false;
  private placedFor = '';
  /** Works out where the trees stand (see PlaceTrees). */
  private readonly placeWorker = new Worker(TreePlaceWorkerUrl);
  private readonly instanceData = new Float32Array(1024 * InstanceFloats);
  /** Trees drawn last frame. */
  TreesDrawn = 0;

  /**
   * Whether the canvas is multisampled (for alpha to coverage). Asked once:
   * a query like getParameter makes the page wait for the GPU process to
   * catch up, which on some phones cost most of a frame when done each one.
   */
  private readonly multisampled: boolean;

  /**
   * Trees drawn whole (Settings.TreeDistance3D): the trees as the tree
   * worker sent them for a season (asked for with RequestDetailed); their
   * templates' and each tree's buffers, uploaded the first time a tree of
   * that kind is drawn whole, and let go when the setting goes off or the
   * season moves on; and this frame's (see Prepare).
   */
  private detailed: { season: number, trees: DetailedTree[] } | null = null;
  private detailedRequested = NaN;
  private readonly templates = new Map<string, DetailedTemplate>();
  private readonly templateBuffers = new Map<string, { fruit: boolean, parts: (TemplateLevel & { finer: TemplateLevel[] })[] }>();
  private readonly detailedBuffers = new Map<number, {
    wood: WebGLVertexArrayObject, woodCount: number, orderCounts: number[], seasonKeys: number[], tint: number,
    sets: DetailedSetBuffers[], buffers: WebGLBuffer[], chunks: Float32Array, chunkSpread: Float32Array, woodChunks: Float32Array, woodRanges: Uint32Array,
    tubes: TubeBuffers,
    /**
     * Its leaves' parts' picture clusters, and per cluster (MaxClusters + 1
     * where each starts) its own meshes' triangles (in indices, in `wood`'s)
     * and its finer branches' segments and tips (DetailedTree.ChunkClusters).
     */
    chunkClusters: Uint8Array, clusterIndexRanges: Uint32Array, clusterSegmentRanges: Uint32Array, clusterTipRanges: Uint32Array,
    /** Its kind's rig for the wind (null: it stands still). */
    wind: WindRigTexture | null,
  }>();
  private readonly windPoses: WindPoses;
  /** The other near trees' poses: their trunks' and limbs' sway points alone (their leaves' pictures move with the limbs). */
  private readonly limbPoses: WindPoses;
  /** Those posed this frame, in their slots' order (Prepare; posed by PoseWind). */
  private limbPosed: { rig: WindRigTexture, yaw: number, strength: number }[] = [];
  /** The wind on the trees: its speed (m/s; 0: none; Wind.ts's WindSpeedMost at most) and where it blows to (radians from the chart's x axis). */
  WindSpeed = 2.5;
  /** For tests: the wind on or off whatever Settings.TreeWind says (null: as it says). */
  WindTest: boolean | null = null;
  WindHeading = 0.6;
  /** The time (s) the wind's sway is at (TreeCards sets it each frame). */
  Time = 0;
  /** Per side count (TubeSides): a segment's triangles (two rings), and a tip's (a ring and its apex). */
  private readonly tubeGrids: ReturnType<typeof TubeGrids>[];
  /** The trees drawn whole this frame, and how many of their own meshes' indices (OrderCounts: all, for the ones the camera or player is in). */
  /** Trees drawn whole this frame: where, and per set the runs of its instances drawn (first, count, ...: see Prepare). */
  private detailedNow: { tree: number, base: number[], up: ReadonlyVec3, yaw: number, size: number, slope: [number, number], inside: boolean, runs: number[][][][], woodRuns: number[], tubeRuns: TubeRuns, pose: [number, number] | null, twigs: number,
    /** Per set, part and level of its leaves (of `runs`): where in the frame's leafIds they start, and how many. */
    leafAt?: [number, number][][][],
    /** Of a tree with only its nearest clusters drawn so (see Settings.LeavesWithin): its place among the placed trees, and the wind's strength on its limbs (0: they stand still, so does it). */
    clustersOf?: { tree: number, strength: number } }[] = [];
  /**
   * The frame's leaves of the trees drawn whole, each level's together
   * (detailedNow's leafAt): their indices in their sets, as the buffer
   * their vertex arrays read them from (see detailByIdVertexShader).
   */
  private leafIds = new Uint32Array(0);
  private readonly leafIdBuffer: WebGLBuffer;
  private leafIdBytes = 0;
  /** Tube segments and tips drawn last frame (for checking the cost), and their triangles. */
  readonly TubesDrawn = [0, 0];
  /** Whether trees drawn whole leave out the parts of their crowns off screen, and thin out those further off (for measuring). */
  Cull = true;
  Thin = true;
  /** For tests: whether the nearest trees are drawn whole (see Settings.WholeTreesWithin); if not, as every other tree is. */
  Whole = true;
  /** Instances of templates drawn whole this frame, and in those trees in all. */
  readonly DetailedInstances = [0, 0];
  /** The trees drawn whole last frame, by where they stand (`placed` is worked out again as the player moves). */
  private wholeLast = new Set<string>();
  /** The trees with clusters drawn in 3D last frame (see Settings.LeavesWithin), and which (a bit each). */
  /** The player relative to the camera, as last prepared (for the pictures coming in 3D: ClusterBlend). */
  private readonly playerFromEye = new Float32Array(3);
  /** How many clusters were drawn in 3D in place of their pictures in the last frame prepared (for tests and the debug text). */
  NearClustersDrawn = 0;
  /** Whether the clusters nearest are drawn in 3D (Settings.LeavesWithin; for tests: off, all are pictures). */
  NearClusters = true;
  /** For tests: Settings.LeavesWithin as set (null: as it is). */
  NearClusterTest: number | null = null;
  /** For tests: how far the nearest cluster of a tree not drawn whole was from the camera or player in the last frame prepared (from its reach), and of how many trees. */
  NearestClusterSeen = [Infinity, 0];
  private readonly detailWoodProgram: WebGLProgram;
  private readonly detailTemplateProgram: WebGLProgram;
  private readonly detailWoodUniforms: Record<string, WebGLUniformLocation>;
  private readonly detailTubeProgram: WebGLProgram;
  private readonly detailTubeUniforms: Record<string, WebGLUniformLocation>;
  private readonly detailTemplateUniforms: Record<string, WebGLUniformLocation>;
  /** Asks for the trees whole in a season (TreeCards: from the tree worker; the reply comes to SetDetailed). */
  RequestDetailed: ((season: number, only?: number) => void) | null = null;

  /** The sun's shadow among each kind's own leaves. */
  private readonly shade: SunShade;
  /** Up, where the camera is (Prepare's). */
  private readonly upHere = vec3.fromValues(0, 1, 0);
  /** For trying it without (the preview's panel): the sun's shadow among the leaves. */
  get SunShadeOn() { return this.shade.On; }
  set SunShadeOn(on: boolean) { this.shade.On = on; }

  constructor(gl: WebGL2RenderingContext) {
    this.placeWorker.onmessage = (event: MessageEvent<PlaceReply | CensusReply>) => {
      const reply = event.data;
      if ('census' in reply) {
        this.censuses.get(reply.census)?.(reply.species);
        this.censuses.delete(reply.census);
      } else
        this.blockArrived(reply);
    };
    this.placeWorker.onerror = (event) => console.warn('Trees: placing:', event.message);
    this.multisampled = !!gl.getContextAttributes()?.antialias;
    this.gl = gl;
    this.stand = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.stand);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, StandCells, StandCells, 0, gl.RG, gl.UNSIGNED_BYTE, new Uint8Array(StandCells * StandCells * 2));
    gl.bindTexture(gl.TEXTURE_2D, null);
    this.litter = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.litter);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, Math.log2(LitterCells) + 1, gl.RGBA8, LitterCells, LitterCells, Slots * 2);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
    // (The trunk and limbs are solid: no discard, so the early depth test works.)
    this.woodProgram = CreateShaderProgram(gl, woodVertexShader, detailFragmentShader);
    this.detailWoodProgram = CreateShaderProgram(gl, detailWoodVertexShader, detailFragmentShader);
    this.detailTemplateProgram = CreateShaderProgram(gl, detailByIdVertexShader, detailFragmentShader);
    this.leafIdBuffer = gl.createBuffer()!;
    const common = ['u_viewProjection', 'u_chartX', 'u_logDepthFar', 'u_toSun', 'u_sunColor', 'u_ambient', 'u_scotopic', 'u_moonColor', 'u_coverage', ...SunShadeUniformNames];
    this.shade = new SunShade(gl);
    // (Whole trees are solid: no u_coverage.)
    const detail = [...common.filter((name) => name !== 'u_coverage'), 'u_base', 'u_up', 'u_tree'];
    this.detailWoodUniforms = Object.fromEntries([...detail, ...WindUniformNames].map((name) => [name, GetUniformLocation(gl, this.detailWoodProgram, name)]));
    this.detailTubeProgram = CreateShaderProgram(gl, detailTubeVertexShader, detailFragmentShader);
    const tubeNames = ['u_rings', 'u_sides', 'u_tip', 'u_crossSection', 'u_pad'];
    this.detailTubeUniforms = Object.fromEntries([...detail, ...tubeNames, 'u_slope', ...WindUniformNames].map((name) => [name, GetUniformLocation(gl, this.detailTubeProgram, name)]));
    gl.bindVertexArray(null);
    this.tubeGrids = TubeSides.map((sides) => TubeGrids(gl, sides));
    this.windPoses = new WindPoses(gl);
    this.limbPoses = new WindPoses(gl, LimbSlotRows, LimbPosesMost);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
    this.detailTemplateUniforms = Object.fromEntries([...detail, 'u_season', 'u_seasonKeys', 'u_fruit', 'u_tint', 'u_positionMin', 'u_positionRange', 'u_colorRange', 'u_thin', 'u_templateMin', 'u_templateRange', 'u_leaf', 'u_through', 'u_under', 'u_gloss', 'u_instances', ...WindUniformNames]
      .map((name) => [name, GetUniformLocation(gl, this.detailTemplateProgram, name)]));
    this.forestProgram = CreateShaderProgram(gl, forestTemplateVertexShader, detailFragmentShader);
    this.forestUniforms = UniformsOf(gl, this.forestProgram, [...common, 'u_season', 'u_seasonKeys', 'u_fruit', 'u_tint', 'u_positionMin', 'u_positionRange', 'u_colorRange', 'u_thin',
      'u_templateMin', 'u_templateRange', 'u_leaf', 'u_through', 'u_under', 'u_gloss', ...WindUniformNames, 'u_copies', 'u_trees', 'u_posed', 'u_copyCount', 'u_firstTree', 'u_crown']);
    this.forestOwnProgram = CreateShaderProgram(gl, forestOwnVertexShader, detailFragmentShader);
    this.forestOwnUniforms = UniformsOf(gl, this.forestOwnProgram, [...common, ...WindInstancedUniformNames]);
    this.forestTrees = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.forestTrees);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, ForestRow * ForestTreeTexels, ForestTrees / ForestRow);
    gl.bindTexture(gl.TEXTURE_2D, null);
    const spriteNames = [...common, 'u_crownHeight', 'u_player', 'u_clustersNear', 'u_atlasCells', 'u_atlas', 'u_normals', 'u_surfaces', 'u_through', 'u_under', 'u_gloss', 'u_dither', ...WindInstancedUniformNames];
    const sprite = (fragment: string) => {
      const program = CreateShaderProgram(gl, spriteVertexShader, fragment);
      return { program, u: UniformsOf(gl, program, spriteNames) };
    };
    this.spritePrograms = { smooth: sprite(spriteFragmentShader), depth: sprite(spriteDepthFragmentShader), colour: sprite(spriteColourFragmentShader) };
    this.Compress = new PictureCompress(gl, TreePictures && Settings.CompressLeafPictures);
    this.woodUniforms = Object.fromEntries([...common.filter((name) => name !== 'u_coverage'), ...tubeNames, 'u_pieces', 'u_pieceVertices', ...WindInstancedUniformNames]
      .map((name) => [name, GetUniformLocation(gl, this.woodProgram, name)]));
  }

  /**
   * Bakes the cluster pictures and uploads each tree's trunk and limbs,
   * from the tree worker's meshes (by slot: the first few), a tree a
   * frame, into new ones; the trees drawn meanwhile are the ones before.
   * Resolves to a function that swaps the new ones in and lets the old
   * ones go, for TreeCards to call when its pictures of the same trees are
   * ready too. Leaves the default framebuffer and viewport bound.
   */
  async Bake(trees: TreeMesh[], templates: TreeTemplate[]): Promise<() => void> {
    const { gl } = this;
    const gpuTemplates = await UploadTreeTemplates(gl, templates);
    const species: NearTrees['species'] = [];
    for (let t = 0; t < trees.length; t++)
      species[t] = (await this.bakeTree(trees[t], gpuTemplates)).entry;
    ReleaseTreeTemplates(gl, gpuTemplates);
    return () => {
      this.species.forEach((old) => old && this.releaseSpecies(old));
      this.species = species;
      this.any = true;
    };
  }

  /**
   * Bakes the tree in slot `index` alone, as it's grown (see
   * TreeCards.grow), and draws it from then on, in place of the one that
   * was there, if any: the trees close up come in one by one, as the cards
   * do.
   */
  async BakeTree(index: number, tree: TreeMesh, templates: TreeTemplate[]) {
    const { gl } = this;
    const gpuTemplates = await UploadTreeTemplates(gl, templates);
    const { entry } = await this.bakeTree(tree, gpuTemplates);
    ReleaseTreeTemplates(gl, gpuTemplates);
    this.any = true;
    const old = this.species[index];
    if (old)
      this.releaseSpecies(old);
    this.species[index] = entry;
    // The light through its crown at its leafiest (the grass under a tree
    // that's bare in winter doesn't grow back for it): through its leaves'
    // area over the crown's disc, as through a cloud.
    const radius = CrownShare * (tree.Box[3] - tree.Box[0] + tree.Box[5] - tree.Box[2]) / 4;
    this.crownLight[index] = Math.exp(-tree.CrownArea / (Math.PI * radius * radius + 1e-6));
    this.standStamp++;
  }

  /** The fallen leaves under slot `index`'s trees (Litter), or none. */
  SetLitter(index: number, litter: TreeLitter | null) {
    const { gl } = this;
    this.litterFrames.fill(0, index * 4, index * 4 + 4);
    this.fruit.fill(0, index * 4, index * 4 + 4);
    if (litter) {
      const none = new Uint8Array(LitterCells * LitterCells * 4);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.litter);
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, index * 2, LitterCells, LitterCells, 1, gl.RGBA, gl.UNSIGNED_BYTE, litter.Leaves ?? none);
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, index * 2 + 1, LitterCells, LitterCells, 1, gl.RGBA, gl.UNSIGNED_BYTE, litter.Fruit ?? none);
      gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
      this.litterFrames.set([litter.Centre[0], litter.Centre[1], litter.Half, 0], index * 4);
      this.fruit.set([...litter.FruitColour, litter.Fruit ? litter.FruitYears : -1], index * 4);
    }
    this.standStamp++;
  }

  /** Lets go of the tree in slot `index` (another's coming in its place: see TreeCards.grow): not drawn from now on, close up or whole. */
  Vacate(index: number) {
    const old = this.species[index];
    if (old)
      this.releaseSpecies(old);
    this.species[index] = undefined;
    this.crownLight[index] = 1;
    this.litterFrames.fill(0, index * 4, index * 4 + 4);
    this.fruit.fill(0, index * 4, index * 4 + 4);
    this.standStamp++;
    const forest = this.forest.get(index);
    if (forest) {
      this.releaseForest(forest);
      this.forest.delete(index);
    }
    const whole = this.detailedBuffers.get(index);
    if (whole) {
      this.releaseDetailed(whole);
      this.detailedBuffers.delete(index);
    }
    if (this.detailed)
      delete this.detailed.trees[index];
  }

  /** Asks which species grow round chart point (u, v) out to `reach` metres (PlaceTrees' census; in the worker), for `then`. */
  TakeCensus(chart: { Anchor: ReadonlyVec3, AxisX: ReadonlyVec3, AxisZ: ReadonlyVec3 }, u: number, v: number, reach: number, then: (species: CensusReply['species']) => void) {
    const census = this.nextCensus++;
    this.censuses.set(census, then);
    this.placeWorker.postMessage({ census, anchor: [chart.Anchor[0], chart.Anchor[1], chart.Anchor[2]], axisX: [chart.AxisX[0], chart.AxisX[1], chart.AxisX[2]],
      axisZ: [chart.AxisZ[0], chart.AxisZ[1], chart.AxisZ[2]], u, v, reach } satisfies CensusRequest);
  }

  private baking: { program: WebGLProgram, viewProjection: WebGLUniformLocation | null, instanced: WebGLUniformLocation | null, tubeUniforms: TubeUniforms,
    normalUp: WebGLUniformLocation | null, ownGreen: WebGLUniformLocation | null, toCamera: WebGLUniformLocation | null, reach: WebGLUniformLocation | null } | null = null;

  /** The clusters' pictures' program (see bakeTree): made once (made again each time, it held up a frame on a phone). */
  private bakeProgram() {
    const { gl } = this;
    if (!this.baking) {
      const program = CreateShaderProgram(gl, bakeVertexShader, bakeFragmentShader);
      this.baking = { program, viewProjection: GetUniformLocation(gl, program, 'u_viewProjection'), instanced: GetUniformLocation(gl, program, 'u_instanced'), tubeUniforms: TubeUniformsOf(gl, program),
        normalUp: gl.getUniformLocation(program, 'u_normalUp'), ownGreen: gl.getUniformLocation(program, 'u_ownGreen'), toCamera: gl.getUniformLocation(program, 'u_toCamera'), reach: gl.getUniformLocation(program, 'u_reach') };
    }
    return this.baking;
  }

  /** Whether the tree in slot `index` is drawn close up yet (see BakeTree). */
  Ready(index: number) {
    return this.any && !!this.species[index];
  }

  private releaseSpecies(old: NonNullable<NearTrees['species'][number]>) {
    const { gl } = this;
    gl.deleteVertexArray(old.sprites);
    old.pictures?.forEach((picture) => gl.deleteTexture(picture));
    this.released.add(old);
    gl.deleteTexture(old.wood.rings);
    for (const part of [...old.wood.parts, ...(old.twigs?.parts ?? [])]) {
      part.grids.forEach((grid) => gl.deleteVertexArray(grid.array));
      gl.deleteTexture(part.pieces);
    }
    old.buffers.forEach((buffer) => gl.deleteBuffer(buffer));
  }

  /** A tree's clusters' atlases, nothing in them yet: their pictures, and (smaller) the pictures' normals. */
  private createAtlases(): Pictures {
    const normal = (CellPixels << BakeSkip) >> NormalSkip, cells = [BlocksAcross * ClusterFrames, BlockRows * ClusterFrames];
    const small = () => CreateCardAtlas(this.gl, cells[0] * normal, cells[1] * normal, MaxLevel + BakeSkip - NormalSkip + 1);
    return [CreateCardAtlas(this.gl, cells[0] * CellPixels, cells[1] * CellPixels, MaxLevel + 1), small(), small()];
  }

  /**
   * A tree's cluster pictures, each cluster's views a block of the tree's
   * own atlas (see createAtlases), with their mipmaps; and the tree's trunk
   * and limbs uploaded, with its sprites pointing at their blocks.
   */
  private async bakeTree(tree: TreeMesh, gpuTemplates: TemplatesOnGPU) {
    const { gl } = this;
    if (!TreePictures)
      return { entry: this.speciesEntry(tree, [], null) };
    // (Drawn larger than they're kept: see BakeSkip.)
    const cellDrawn = CellPixels << BakeSkip, blockDrawn = ClusterFrames * cellDrawn;
    const { program: bake, viewProjection: viewProjectionLocation, instanced: instancedLocation, tubeUniforms, normalUp, ownGreen, toCamera, reach: reachLocation } = this.bakeProgram();
    const view = mat4.create(), projection = mat4.create(), viewProjection = mat4.create();

    // The whole tree: its own meshes (its trunk and limbs, and its clusters, by index ranges) and its copies of templates.
    const onGPU = await UploadTree(gl, tree, gpuTemplates);
    const atlas = this.createAtlases();
    let framebuffer: WebGLFramebuffer | null = null;
    /** Ready to draw into the pictures (again, after waiting for the next frame). */
    const begin = () => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
      gl.enable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.disable(gl.BLEND);
      gl.useProgram(bake);
      gl.vertexAttribI4ui(8, 0, 0, 0, 0);
      gl.uniform1i(instancedLocation, 0);
      gl.uniform1i(tubeUniforms.u_tube, 0);
      // Only the view being drawn (see TreeCards' bake): a phone's tiled GPU
      // then loads and stores that much of the pictures for the frame, not all of them.
      gl.enable(gl.SCISSOR_TEST);
    };
    /** Done drawing into them for this frame. (The depth isn't wanted again: each view clears its own.) */
    const end = () => {
      gl.bindVertexArray(null);
      gl.disable(gl.SCISSOR_TEST);
      gl.invalidateFramebuffer(gl.FRAMEBUFFER, [gl.DEPTH_ATTACHMENT]);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
      gl.enable(gl.CULL_FACE);
    };

    // Each cluster seen from all round, framed by its reach; a few views a
    // frame (BakeTriangles' worth). A few clusters at a time (no wider than
    // WidestPixels, drawn), mipmapped into the atlas, so what's drawn into
    // (and MipCardAtlas's own) stays small whatever LeafPictureSize is.
    const sprites: number[] = [];
    const clusters = Math.min(tree.Clusters.length / ClusterFloats, BlocksAcross * BlockRows);
    const chunkMost = Math.max(1, Math.floor(WidestPixels / blockDrawn));
    let drawn = 0;
    for (let first = 0; first < clusters;) {
      const blockRow = Math.floor(first / BlocksAcross), blockColumn = first % BlocksAcross;
      const n = Math.min(chunkMost, BlocksAcross - blockColumn, clusters - first);
      const width = n * blockDrawn, height = blockDrawn;
      const targets = [0, 1, 2].map(() => {
        const target = gl.createTexture()!;
        gl.bindTexture(gl.TEXTURE_2D, target);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        return target;
      }) as Pictures;
      gl.bindTexture(gl.TEXTURE_2D, null);
      const depth = gl.createRenderbuffer()!;
      gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, width, height);
      framebuffer = gl.createFramebuffer()!;
      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, targets[0], 0);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, targets[1], 0);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT2, gl.TEXTURE_2D, targets[2], 0);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
      gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1, gl.COLOR_ATTACHMENT2]);
      gl.clearBufferfv(gl.COLOR, 0, [...Background, 0]);
      gl.clearBufferfv(gl.COLOR, 1, [...NoNormal, 0]);
      gl.clearBufferfv(gl.COLOR, 2, [...NoSurface, 0]);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      await NextFrame();
      begin();
      drawn = 0;
      for (let cluster = first; cluster < first + n; cluster++) {
        const k = cluster * ClusterFloats;
        const [cx, cy, cz, reach, , , start, count, carrier] = tree.Clusters.subarray(k, k + ClusterFloats);
        // (Not wood too fine to show in its pictures: Verdant's buds and leaf scars. See SubPixel.)
        const subPixel = SubPixel(reach, cellDrawn), sets = onGPU.sets.filter((set) => set.reach >= subPixel);
        const triangles = count / 3 + TubeTriangles(onGPU.tubes, cluster + 1)
          + sets.reduce((sum, set) => sum + set.runs[cluster * 2 + 1] * set.indexCount / 3, 0);
        const left = (cluster - first) * blockDrawn;
        mat4.ortho(projection, -reach, reach, -reach, reach, 0.05, reach * 8);
        gl.uniform1f(reachLocation, reach);
        for (let j = 0; j < ClusterFrames; j++)
          for (let i = 0; i < ClusterFrames; i++) {
            if (drawn > 0 && drawn + triangles > BakeTriangles) {
              end();
              await NextFrame();
              begin();
              drawn = 0;
            }
            drawn += triangles;
            // From view (i, j)'s direction, its picture's axes as the sprites' shader works them out (frameAxes).
            const d = ClusterFrameDirection(i, j);
            mat4.lookAt(view, [cx + d[0] * reach * 4, cy + d[1] * reach * 4, cz + d[2] * reach * 4], [cx, cy, cz], ClusterFrameUp(d));
            mat4.multiply(viewProjection, projection, view);
            gl.uniformMatrix4fv(viewProjectionLocation, false, viewProjection);
            gl.uniform3f(toCamera, d[0], d[1], d[2]);
            gl.viewport(left + i * cellDrawn, j * cellDrawn, cellDrawn, cellDrawn);
            gl.scissor(left + i * cellDrawn, j * cellDrawn, cellDrawn, cellDrawn);
            gl.clear(gl.DEPTH_BUFFER_BIT);
            gl.uniform1f(normalUp, 0);
            DrawTreeOwn(gl, onGPU, start, count);
            for (const set of sets) {
              // (Its normals as the part's are turned; leaves each their own green.)
              gl.uniform1f(normalUp, set.normalUp);
              gl.uniform1f(ownGreen, set.leaf ? 1 : 0);
              DrawTreeCopies(gl, set, set.runs[cluster * 2], set.runs[cluster * 2 + 1], instancedLocation);
            }
            gl.uniform1f(normalUp, 0);
            gl.uniform1f(ownGreen, 0);
            // (Its fine branches: the tubes' runs after the trunk and limbs'.)
            DrawTreeTubes(gl, onGPU.tubes, cluster + 1, tubeUniforms);
          }
        const block = cluster % BlocksAcross, row = Math.floor(cluster / BlocksAcross);
        for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]])
          sprites.push(cx, cy, cz, reach, x, y, block * ClusterFrames, row * ClusterFrames, carrier);
      }
      end();
      gl.deleteFramebuffer(framebuffer);
      gl.deleteRenderbuffer(depth);
      framebuffer = null;
      // Into the atlas, with their mipmaps; let go of after.
      const normalCell = cellDrawn >> NormalSkip;
      await MipCardAtlas(gl, targets[0], width, height, atlas[0], blockColumn * ClusterFrames * CellPixels, blockRow * ClusterFrames * CellPixels,
        n * ClusterFrames, ClusterFrames, cellDrawn, MaxLevel, Background, 0.6, BakeSkip);
      await MipCardAtlas(gl, targets[1], width, height, atlas[1], blockColumn * ClusterFrames * normalCell, blockRow * ClusterFrames * normalCell,
        n * ClusterFrames, ClusterFrames, cellDrawn, MaxLevel + BakeSkip - NormalSkip, NoNormal, 0.6, NormalSkip);
      await MipCardAtlas(gl, targets[2], width, height, atlas[2], blockColumn * ClusterFrames * normalCell, blockRow * ClusterFrames * normalCell,
        n * ClusterFrames, ClusterFrames, cellDrawn, MaxLevel + BakeSkip - NormalSkip, NoSurface, 0.6, NormalSkip);
      targets.forEach((target) => gl.deleteTexture(target));
      first += n;
    }
    ReleaseTree(gl, onGPU);
    const entry = this.speciesEntry(tree, sprites, atlas);
    // The pictures compressed in the background (see PictureCompress), each swapped in when it's ready.
    const normalCell = cellDrawn >> NormalSkip, small = [normalCell, MaxLevel + BakeSkip - NormalSkip + 1] as const;
    ([[CellPixels, MaxLevel + 1], small, small] as const).forEach(([cell, levels], i) => {
      const made = atlas[i];
      const current = () => !this.released.has(entry) && entry.pictures?.[i] === made;
      this.Compress.Compress(made, BlocksAcross * ClusterFrames * cell, BlockRows * ClusterFrames * cell, levels, current, (compressed) => {
        if (!current() || !entry.pictures) {
          gl.deleteTexture(compressed);
          return;
        }
        gl.deleteTexture(made);
        entry.pictures[i] = compressed;
      });
    });
    return { entry };
  }

  /**
   * A kind of tree as it's drawn from then on: its trunk and limbs' tubes
   * (see woodVertexShader), its clusters' pictures' sprites (the rest of it
   * is in them; none with no pictures).
   */
  private speciesEntry(tree: TreeMesh, sprites: number[], pictures: Pictures | null) {
    const { gl } = this;
    const wood = this.woodTubes(tree);
    const twigs = TreePictures ? null : this.woodTubes(TwigTubes(tree), wood.rings);

    const instances = gl.createBuffer()!, spriteVertices = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, instances);
    gl.bufferData(gl.ARRAY_BUFFER, this.instanceData.byteLength, gl.DYNAMIC_DRAW);
    const spriteArray = gl.createVertexArray()!;
    gl.bindVertexArray(spriteArray);
    gl.bindBuffer(gl.ARRAY_BUFFER, spriteVertices);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(sprites), gl.STATIC_DRAW);
    const stride = SpriteFloats * 4;
    [[0, 3, 0], [1, 1, 3], [2, 2, 4], [3, 2, 6], [9, 1, 8]].forEach(([location, size, offset]) => {
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, size, gl.FLOAT, false, stride, offset * 4);
    });
    this.bindInstances(instances);
    for (const grid of [wood, ...(twigs ? [twigs] : [])].flatMap((tubes) => tubes.parts.flatMap((part) => part.grids))) {
      gl.bindVertexArray(grid.array);
      this.bindInstances(instances);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, grid.indices);
    }
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    const entry = {
      sprites: spriteArray, spriteCount: sprites.length / SpriteFloats, pictures,
      wood, twigs,
      clusters: Float32Array.from({ length: Math.min(tree.Clusters.length / ClusterFloats, MaxClusters) * 4 }, (_, k) => tree.Clusters[Math.floor(k / 4) * ClusterFloats + k % 4]),
      instances, crownHeight: tree.Height * 0.6, through: tree.LeafThrough, under: tree.LeafUnder, rough: tree.LeafRough, height: tree.Height, radius: tree.Radius, box: tree.Box,
      buffers: [instances, spriteVertices, ...[wood, ...(twigs ? [twigs] : [])].flatMap((tubes) => tubes.parts.flatMap((part) => part.grids.map((grid) => grid.indices)))],
    };

    return entry;
  }

  /**
   * The trees whole in a season, from the tree worker (see RequestDetailed;
   * or one of them: see RequestDetailedTree): kept, and uploaded tree by
   * tree as they're drawn.
   */
  SetDetailed(reply: DetailedReply) {
    if (reply.detailedSeason !== this.detailedRequested || !this.wholeWanted())
      return;
    if (reply.only !== undefined && this.detailed?.season === reply.detailedSeason) {
      for (const template of reply.templates)
        this.templates.set(template.Id, template);
      this.detailed.trees[reply.only] = reply.trees[0];
      return;
    }
    // (Another season: the templates too, which are as they stand in theirs.)
    this.dropDetailed(false);
    this.dropTemplates();
    for (const template of reply.templates)
      this.templates.set(template.Id, template);
    const trees: DetailedTree[] = [];
    if (reply.only !== undefined)
      trees[reply.only] = reply.trees[0];
    this.detailed = { season: reply.detailedSeason, trees: reply.only !== undefined ? trees : reply.trees };
  }

  /**
   * Asks for tree `index` whole in `season` alone, as it's grown (see
   * TreeCards.grow), so it can be drawn whole before the rest are
   * (if trees are drawn in 3D at all).
   */
  RequestDetailedTree(season: number, index: number) {
    if (!this.wholeWanted() || !this.RequestDetailed)
      return;
    this.detailedRequested = season;
    this.RequestDetailed(season, index);
  }

  /** Uploads tree `index`'s meshes and instances (and any templates of its not yet uploaded), if they aren't already. */
  private uploadDetailed(index: number) {
    const tree = this.detailed?.trees[index];
    const kept = this.detailedBuffers.get(index);
    if (kept) {
      // Most recently used last (a Map keeps insertion order).
      this.detailedBuffers.delete(index);
      this.detailedBuffers.set(index, kept);
      return;
    }
    if (!tree)
      return;
    const { gl } = this;
    // Room for it: the kind drawn whole longest ago goes (not one drawn now).
    while (this.detailedBuffers.size >= DetailedKept) {
      const [oldest, old] = this.detailedBuffers.entries().next().value!;
      this.detailedBuffers.delete(oldest);
      this.releaseDetailed(old);
    }
    // (Buffers are made with no vertex array bound: binding an index buffer
    // would otherwise change that array's.)
    const buffer = (target: number, data: ArrayBufferView) => {
      gl.bindVertexArray(null);
      const b = gl.createBuffer()!;
      gl.bindBuffer(target, b);
      gl.bufferData(target, data, gl.STATIC_DRAW);
      return b;
    };
    const buffers: WebGLBuffer[] = [];
    // Its own meshes: as the wood (position, colour, ambient occlusion).
    // (Then the same triangles again by picture cluster: ClusterIndices.)
    const allIndices = new Uint32Array(tree.Indices.length + tree.ClusterIndices.length);
    allIndices.set(tree.Indices);
    allIndices.set(tree.ClusterIndices, tree.Indices.length);
    const woodVertices = buffer(gl.ARRAY_BUFFER, tree.Vertices), woodIndices = buffer(gl.ELEMENT_ARRAY_BUFFER, allIndices.length ? allIndices : new Uint32Array(3));
    const woodCarriers = buffer(gl.ARRAY_BUFFER, tree.Carriers.length ? tree.Carriers : new Uint16Array(1));
    buffers.push(woodVertices, woodIndices, woodCarriers);
    const wood = gl.createVertexArray()!;
    gl.bindVertexArray(wood);
    gl.bindBuffer(gl.ARRAY_BUFFER, woodVertices);
    [[0, 3, 0], [1, 3, 3], [2, 1, 6]].forEach(([at, size, offset]) => {
      gl.enableVertexAttribArray(at);
      gl.vertexAttribPointer(at, size, gl.FLOAT, false, TreeFloatsPerVertex * 4, offset * 4);
    });
    gl.bindBuffer(gl.ARRAY_BUFFER, woodCarriers);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 1, gl.UNSIGNED_SHORT, false, 2, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, woodIndices);
    gl.bindVertexArray(null);
    const sets: DetailedSetBuffers[] = [];
    for (const set of tree.Sets) {
      const template = this.templateBuffer(set.Template);
      if (!template)
        continue;
      // Its instances as a texture (see detailByIdVertexShader), in their order.
      const places = new Uint16Array(set.Instances.buffer, set.Instances.byteOffset, set.Count * DetailedInstanceBytes / 2);
      const rows = Math.max(1, Math.ceil(set.Count / WholeInstanceRow)), data = new Uint16Array(rows * WholeInstanceRow * WholeInstanceTexels * 4);
      for (let k = 0; k < set.Count; k++) {
        data.set(places.subarray(k * 12, k * 12 + 12), k * WholeInstanceTexels * 4);
        data[k * WholeInstanceTexels * 4 + 12] = set.Carriers[k] ?? 0;
      }
      const texture = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16UI, WholeInstanceRow * WholeInstanceTexels, rows, 0, gl.RGBA_INTEGER, gl.UNSIGNED_SHORT, data);
      gl.bindTexture(gl.TEXTURE_2D, null);
      const arrayOf = (part: { vertices: WebGLBuffer, indices: WebGLBuffer }) => {
        const array = gl.createVertexArray()!;
        gl.bindVertexArray(array);
        this.templateAttributes(part.vertices);
        // (Which instances: the frame's leafIds, pointed at as each level's are drawn.)
        gl.bindBuffer(gl.ARRAY_BUFFER, this.leafIdBuffer);
        gl.enableVertexAttribArray(6);
        gl.vertexAttribIPointer(6, 1, gl.UNSIGNED_INT, 4, 0);
        gl.vertexAttribDivisor(6, 1);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, part.indices);
        return array;
      };
      const arrays = template.parts.map(arrayOf), finer = template.parts.map((part) => part.finer.map((level) => ({ array: arrayOf(level) })));
      // (Each instance's rank, as the shader's: within each slot they're in its order.)
      const ranks = Float32Array.from({ length: set.Count }, (_, k) => DetailedRank(places[k * 12], places[k * 12 + 1], places[k * 12 + 2]));
      sets.push({ arrays, finer, parts: template.parts, instances: set.Count, texture, ranks, ranges: set.Ranges, fruit: template.fruit, decode: set.Decode });
    }
    // Its wood as tubes: the rings as a texture, and the segments
    // and tips as instances (each a vertex array, pointed at a run's first
    // as drawn: see pointTubes).
    const rings = UploadRings(gl, tree.TubeRings);
    const instanceArray = (data: Uint32Array) => {
      const instances = buffer(gl.ARRAY_BUFFER, data.length ? data : new Uint32Array(1));
      buffers.push(instances);
      const array = gl.createVertexArray()!;
      gl.bindVertexArray(array);
      gl.bindBuffer(gl.ARRAY_BUFFER, instances);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribIPointer(0, 1, gl.UNSIGNED_INT, 4, 0);
      gl.vertexAttribDivisor(0, 1);
      return { array, instances };
    };
    const tubes: TubeBuffers = {
      rings, segments: instanceArray(tree.TubeSegments), tips: instanceArray(tree.TubeTips),
      segmentRanges: tree.TubeRanges, tipRanges: tree.TipRanges, radii: tree.TubeRadii, segmentRadii: tree.SegmentRadii, tipRadii: tree.TipRadii,
      trunkOrders: tree.TrunkOrders, profileSides: tree.ProfileSides, rib: tree.Rib, pad: tree.Pad,
    };
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    this.detailedBuffers.set(index, { wood, woodCount: tree.Indices.length, orderCounts: tree.OrderCounts, seasonKeys: tree.SeasonKeys, tint: tree.Tint, sets, buffers, chunks: tree.Chunks, chunkSpread: tree.ChunkSpread,
      woodChunks: tree.WoodChunks, woodRanges: tree.WoodRanges, tubes, wind: tree.Wind && this.windPoses.Upload(tree.Wind as TreeWind),
      chunkClusters: tree.ChunkClusters, clusterIndexRanges: tree.ClusterIndexRanges.map((r) => r + tree.Indices.length), clusterSegmentRanges: tree.ClusterSegmentRanges, clusterTipRanges: tree.ClusterTipRanges });
  }

  /** Lets go of the trees' whole buffers (the season's moved on), and with `all` their data and templates too (the setting's off). */
  private dropDetailed(all: boolean) {
    for (const tree of this.detailedBuffers.values())
      this.releaseDetailed(tree);
    this.detailedBuffers.clear();
    if (!all)
      return;
    this.dropTemplates();
    this.detailed = null;
    this.detailedRequested = NaN;
  }

  /** Whether the trees are wanted whole (DetailedTree): for drawing those nearest so, or, with no pictures, every one's foliage. */
  private wholeWanted() {
    return Settings.TreeDistance3D > 0 || !TreePictures;
  }

  /**
   * The kind in `slot`'s foliage for drawing every tree of it at once (see
   * ForestKind), made the first time it's wanted from the kind whole, and
   * again when that changes (another season's); none till that's come.
   */
  private forestKind(slot: number): ForestKind | undefined {
    const tree = this.detailed?.trees[slot], species = this.species[slot];
    const kept = this.forest.get(slot);
    if (kept?.tree === tree || !tree || !species)
      return kept?.tree === tree ? kept : undefined;
    if (kept)
      this.releaseForest(kept);
    const { gl } = this;
    gl.bindVertexArray(null);
    const sets: ForestKind['sets'] = [];
    for (const set of tree.Sets) {
      const template = this.templateBuffer(set.Template);
      if (!template || !set.Count)
        continue;
      // Its copies in the order of their rank (DetailedRank, of where they are: as the shader's).
      const places = new Uint16Array(set.Instances.buffer, set.Instances.byteOffset, set.Count * DetailedInstanceBytes / 2);
      const ranked = Array.from({ length: set.Count }, (_, k) => ({ k, rank: DetailedRank(places[k * 12], places[k * 12 + 1], places[k * 12 + 2]) })).sort((a, b) => a.rank - b.rank);
      const rows = Math.ceil(set.Count / ForestRow), data = new Uint16Array(rows * ForestRow * ForestCopyTexels * 4);
      ranked.forEach(({ k }, at) => {
        data.set(places.subarray(k * 12, k * 12 + 12), at * ForestCopyTexels * 4);
        data[at * ForestCopyTexels * 4 + 12] = set.LimbCarriers[k] ?? 0;
      });
      const copies = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, copies);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16UI, ForestRow * ForestCopyTexels, rows, 0, gl.RGBA_INTEGER, gl.UNSIGNED_SHORT, data);
      const arrays = template.parts.map((part) => {
        const array = gl.createVertexArray()!;
        gl.bindVertexArray(array);
        this.templateAttributes(part.vertices);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, part.indices);
        gl.bindVertexArray(null);
        return array;
      });
      sets.push({ copies, ranks: Float32Array.from(ranked, (r) => r.rank), arrays, parts: template.parts, fruit: template.fruit, decode: set.Decode });
    }
    gl.bindTexture(gl.TEXTURE_2D, null);
    // Its own meshes (as the wood: position, colour, ambient occlusion), a tree an instance.
    let own: ForestKind['own'] = null;
    if (tree.Indices.length) {
      const vertices = gl.createBuffer()!, indices = gl.createBuffer()!, carriers = gl.createBuffer()!, array = gl.createVertexArray()!;
      gl.bindVertexArray(array);
      gl.bindBuffer(gl.ARRAY_BUFFER, vertices);
      gl.bufferData(gl.ARRAY_BUFFER, tree.Vertices, gl.STATIC_DRAW);
      [[0, 3, 0], [1, 3, 3], [2, 1, 6]].forEach(([at, size, offset]) => {
        gl.enableVertexAttribArray(at);
        gl.vertexAttribPointer(at, size, gl.FLOAT, false, TreeFloatsPerVertex * 4, offset * 4);
      });
      // (Carried by their limbs in the wind, as the wood is.)
      gl.bindBuffer(gl.ARRAY_BUFFER, carriers);
      gl.bufferData(gl.ARRAY_BUFFER, tree.LimbCarriers, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(3);
      gl.vertexAttribPointer(3, 1, gl.UNSIGNED_SHORT, false, 2, 0);
      this.bindInstances(species.instances);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, tree.Indices, gl.STATIC_DRAW);
      gl.bindVertexArray(null);
      gl.bindBuffer(gl.ARRAY_BUFFER, null);
      own = { array, count: tree.Indices.length, pointedAt: 0, buffers: [vertices, indices, carriers] };
    }
    const made = { tree, copies: tree.Sets.reduce((sum, set) => sum + set.Count, 0), sets, own };
    this.forest.set(slot, made);
    return made;
  }

  private releaseForest(kind: ForestKind) {
    const { gl } = this;
    for (const set of kind.sets) {
      gl.deleteTexture(set.copies);
      set.arrays.forEach((array) => gl.deleteVertexArray(array));
    }
    if (kind.own) {
      gl.deleteVertexArray(kind.own.array);
      kind.own.buffers.forEach((buffer) => gl.deleteBuffer(buffer));
    }
  }

  /** A template's buffers (its parts' vertices and indices), uploaded the first time it's wanted; none if the template isn't here. */
  private templateBuffer(id: string) {
    let template = this.templateBuffers.get(id);
    if (!template) {
      const data = this.templates.get(id);
      if (!data)
        return undefined;
      const { gl } = this;
      // (Buffers are made with no vertex array bound: binding an index buffer would otherwise change that array's.)
      gl.bindVertexArray(null);
      const buffer = (target: number, bytes: ArrayBufferView) => {
        const b = gl.createBuffer()!;
        gl.bindBuffer(target, b);
        gl.bufferData(target, bytes, gl.STATIC_DRAW);
        return b;
      };
      template = {
        fruit: data.Fruit,
        parts: data.Parts.map((part) => {
          const level = (of: typeof part.Finer[number]) => ({
            vertices: buffer(gl.ARRAY_BUFFER, of.Vertices), indices: buffer(gl.ELEMENT_ARRAY_BUFFER, of.Indices), count: of.Indices.length,
            indexType: of.Indices instanceof Uint16Array ? gl.UNSIGNED_SHORT : gl.UNSIGNED_INT, min: of.PositionMin, range: [...of.PositionRange, of.ColorMax], through: of.Through, under: of.Under, rough: of.Rough, leaf: of.Leaf ? 1 : 0, rows: of.Rows,
          });
          return { ...level(part), finer: part.Finer.map(level) };
        }),
      };
      this.templateBuffers.set(id, template);
    }
    return template;
  }

  /** A template part's vertices (normalised integers: see DetailedTemplateBytes) as the bound vertex array's. */
  private templateAttributes(vertices: WebGLBuffer) {
    const { gl } = this;
    gl.bindBuffer(gl.ARRAY_BUFFER, vertices);
    ([[0, gl.UNSIGNED_SHORT, 0], [1, gl.UNSIGNED_BYTE, 8], [2, gl.UNSIGNED_BYTE, 12], [3, gl.UNSIGNED_BYTE, 16]] as const).forEach(([at, type, offset]) => {
      gl.enableVertexAttribArray(at);
      gl.vertexAttribPointer(at, 4, type, true, DetailedTemplateBytes, offset);
    });
  }

  /** Lets go of the templates, and their buffers (no tree drawn whole uses them: see dropDetailed). */
  private dropTemplates() {
    const { gl } = this;
    // (The kinds' foliage for drawing every tree at once is drawn from them.)
    for (const kind of this.forest.values())
      this.releaseForest(kind);
    this.forest.clear();
    for (const template of this.templateBuffers.values())
      template.parts.forEach((part) => [part, ...part.finer].forEach((level) => { gl.deleteBuffer(level.vertices); gl.deleteBuffer(level.indices); }));
    this.templateBuffers.clear();
    this.templates.clear();
  }

  private releaseDetailed(tree: NearTrees['detailedBuffers'] extends Map<number, infer T> ? T : never) {
    const { gl } = this;
    gl.deleteVertexArray(tree.wood);
    gl.deleteVertexArray(tree.tubes.segments.array);
    gl.deleteVertexArray(tree.tubes.tips.array);
    gl.deleteTexture(tree.tubes.rings);
    if (tree.wind)
      gl.deleteTexture(tree.wind.texture);
    tree.sets.forEach((set) => {
      [...set.arrays, ...set.finer.flat().map((level) => level.array)].forEach((array) => gl.deleteVertexArray(array));
      gl.deleteTexture(set.texture);
    });
    tree.buffers.forEach((buffer) => gl.deleteBuffer(buffer));
  }

  /**
   * Poses the trees drawn whole this frame in the wind (WindPoses), after
   * Prepare and before anything is drawn: the default framebuffer and its
   * viewport are set again after.
   */
  PoseWind() {
    const { gl } = this, speed = (this.WindTest ?? Settings.TreeWind) ? Math.min(this.WindSpeed, WindSpeedMost) : 0;
    // (A tree with only its nearest clusters so as its limbs are: still where they are.)
    const trees = speed > 0 ? this.detailedNow.filter((tree) => this.detailedBuffers.get(tree.tree)?.wind && (!tree.clustersOf || tree.clustersOf.strength > 0)) : [];
    this.windPoses.Begin(trees.length);
    this.limbPoses.Begin(this.limbPosed.length);
    if (!trees.length && !this.limbPosed.length)
      return;
    const blend = gl.isEnabled(gl.BLEND), depth = gl.isEnabled(gl.DEPTH_TEST), scissor = gl.isEnabled(gl.SCISSOR_TEST);
    const wx = Math.cos(this.WindHeading), wz = Math.sin(this.WindHeading);
    for (const tree of trees) {
      // (The wind in the tree's own frame: treePoint's turn undone. Each tree sways at its own time: its heading tells them apart.)
      const c = Math.cos(tree.yaw), s = Math.sin(tree.yaw);
      tree.pose = this.windPoses.Pose(this.detailedBuffers.get(tree.tree)!.wind!, speed * Math.sqrt(tree.clustersOf?.strength ?? 1), wx * c - wz * s, wx * s + wz * c, this.Time, (tree.yaw * 7.31) % (2 * Math.PI), undefined, tree.twigs);
    }
    // (The others: as a tree drawn whole is, its trunk's and limbs' points alone. The wind's push goes as its speed squared: so its fade.)
    for (const { rig, yaw, strength } of this.limbPosed) {
      const c = Math.cos(yaw), s = Math.sin(yaw);
      this.limbPoses.Pose(rig, speed * Math.sqrt(strength), wx * c - wz * s, wx * s + wz * c, this.Time, (yaw * 7.31) % (2 * Math.PI), rig.limbs);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    if (blend) gl.enable(gl.BLEND);
    if (depth) gl.enable(gl.DEPTH_TEST);
    if (scissor) gl.enable(gl.SCISSOR_TEST);
  }


  /** Whether whole trees' finer twigs are left out by distance (OutsideOrders, FineWoodNear): Settings.TreeBudget. */
  get TwigBudget() {
    return this.Budget;
  }
  /** For tests: Settings.TreeBudget as set (null: as it is), and WholeTriangles (null: by Settings.TreeDetail). */
  BudgetTest: boolean | null = null;
  CapTest: number | null = null;
  /** Settings.TreeBudget (or a test's). */
  get Budget() {
    return this.BudgetTest ?? Settings.TreeBudget;
  }
  /**
   * How much coarser than LeafPrunePixels and BladeLevelPixels the whole
   * trees' leaves are drawn (1: as those say), so that they come to
   * WholeTriangles at most (with their branches): set from each frame's count for the next
   * (Prepare), coarser at once where there are too many, finer again slowly.
   */
  private leafCoarser = 1;
  /** How much coarser the leaves' templates are drawn (of leafCoarser: up to LevelMost). */
  private get levelCoarser() {
    return Math.min(this.leafCoarser, LevelMost);
  }
  /** How much further the leaves are thinned and the wood coarser (of leafCoarser: what LevelMost doesn't make up). */
  private get thinCoarser() {
    return Math.max(1, this.leafCoarser / LevelMost);
  }
  /** The whole trees' leaves' triangles sent to the GPU in the last frame prepared. */
  WholeLeafTrianglesDrawn = 0;
  /** The other trees' wood's triangles the last frame drawn sent; and with no pictures their leaves' and twigs'. */
  OtherTrianglesDrawn = 0;
  /** Of them, the leaves' that sway with no pictures (carried by their limbs: three more reads a vertex), for the debug text and tests. */
  SwayingTriangles = 0;
  /** And their branches' (their tubes'). */
  WholeWoodTrianglesDrawn = 0;
  /** BladeLevelPixels (a field, so a test can try others on one view). */
  LeafLevel = BladeLevelPixels;
  /** LeafPrunePixels as a test set it on one view (null: as it is). */
  LeafPruneSet: number | null = null;
  get LeafPrune() {
    return this.LeafPruneSet ?? LeafPrunePixels;
  }
  set LeafPrune(pixels: number) {
    this.LeafPruneSet = pixels;
  }
  /** Whether the gloss of the leaves' cuticle is drawn (a field, so a test can compare on one view). */
  LeafGloss = true;
  /** How far (metres) something `length` metres long is LeafPrunePixels long on screen: leaves that long are all drawn within it (1e6 with Thin off). */
  private thinNear(length: number, viewProjection: ReadonlyMat4, coarser = 1) {
    if (!this.Thin)
      return 1e6;
    // (Metres a pixel at a metre: the projection's vertical scale is the length of the view-projection's second row.)
    const scaleY = Math.hypot(viewProjection[1], viewProjection[5], viewProjection[9]);
    return length * scaleY * this.gl.drawingBufferHeight / (2 * this.LeafPrune * coarser);
  }
  /** FineWoodNear on this screen, over what it is on one ThinScreen high. */
  private thinScale() {
    return Math.min(1, this.gl.drawingBufferHeight / ThinScreen);
  }

  /** Per-tree attributes (locations 4-7) from `instances`, one per instance, from its tree `first` on (no base instance in WebGL 2). */
  private bindInstances(instances: WebGLBuffer, first = 0) {
    const { gl } = this;
    gl.bindBuffer(gl.ARRAY_BUFFER, instances);
    const stride = InstanceFloats * 4;
    [[4, 0, 3], [5, 3, 3], [6, 6, 3], [7, 9, 2], [8, 11, 2], [11, 13, 1], [12, 14, 1]].forEach(([location, offset, size]) => {
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, size, gl.FLOAT, false, stride, first * stride + offset * 4);
      gl.vertexAttribDivisor(location, 1);
    });
  }

  /**
   * A tree's trunk and limbs (TreeTubes' first runs) for drawing every tree
   * of its kind in a band at once (woodVertexShader): its rings, and its
   * segments' and tips' rings each as a texture, with a vertex array for
   * each number of sides they're drawn with (its grid's indices; the trees'
   * instances bound in bakeTree).
   */
  private woodTubes(tree: TreeTubes, rings?: WebGLTexture): WoodTubes {
    const { gl } = this;
    gl.bindVertexArray(null);
    const parts = ([[tree.TubeSegments, tree.SegmentRuns], [tree.TubeTips, tree.TipRuns]] as const).map(([rings, runs], tip) => {
      const count = runs[1], data = new Uint32Array(Math.max(1, Math.ceil(count / PieceRow)) * PieceRow);
      data.set(rings.subarray(runs[0], runs[0] + count));
      const pieces = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, pieces);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32UI, PieceRow, data.length / PieceRow, 0, gl.RED_INTEGER, gl.UNSIGNED_INT, data);
      // Every piece's grid, one after the other (a piece's vertices are
      // its place in the texture above and its own grid's: no data a vertex).
      const bands = tip ? NearTipBands : 0;
      const grids = TubeSides.filter((sides) => sides <= tree.WoodSides).map((sides) => {
        const grid = TubeGrid(sides, bands), pieceVertices = (Math.max(1, bands) + 1) * sides, buffer = gl.createBuffer()!;
        const wide = count * pieceVertices > 0x10000, indices = wide ? new Uint32Array(count * grid.length) : new Uint16Array(count * grid.length);
        for (let k = 0; k < count; k++)
          for (let i = 0; i < grid.length; i++)
            indices[k * grid.length + i] = k * pieceVertices + grid[i];
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffer);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
        return { sides, array: gl.createVertexArray()!, indices: buffer, pieceVertices, pieceIndices: grid.length, indexType: wide ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, pointedAt: 0 };
      });
      return { pieces, count, trunk: tree.TrunkPieces[tip], limbs: tree.LimbPieces[tip], radii: tree.WoodRadii[tip], grids };
    });
    gl.bindTexture(gl.TEXTURE_2D, null);
    return { rings: rings ?? UploadRings(gl, tree.TubeRings), parts, sides: tree.WoodSides, rib: tree.Rib, pad: tree.Pad };
  }

  /**
   * The trees near the player's spot on the chart (pu, pv), from the blocks
   * the worker has worked out (see PlaceTrees); asking it for those in
   * reach (and Prefetch beyond) it hasn't, nearest first, and forgetting
   * those well out of it.
   */
  private place(pu: number, pv: number, chart: { Anchor: ReadonlyVec3, AxisX: ReadonlyVec3, AxisZ: ReadonlyVec3, Version: number }, kinds: number[], kindsVersion: number) {
    const { gl } = this;
    gl.bindTexture(gl.TEXTURE_2D, this.stand);
    if (this.blocksFor !== chart.Version) {
      this.blocks.clear();
      this.blockSerials.clear();
      this.blockKinds.clear();
      this.blocksFor = chart.Version;
      this.standOf.clear();
      this.standNew.clear();
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, StandCells, StandCells, gl.RG, gl.UNSIGNED_BYTE, new Uint8Array(StandCells * StandCells * 2));
      this.standStamp++;
    }
    // (The trees drawn here, and all that shade the ground the terrain draws their shadows on.)
    const drawn = NearFade()[1] + 6, reach = Math.max(drawn + Prefetch, StandReach), size = PlaceBlock * Spacing;
    // A block's trees into the stand's texture (none: its texels cleared, if they're still its own).
    const wrap = StandCells / PlaceBlock, standAt = (bi: number, bj: number) => ((bj % wrap + wrap) % wrap) * wrap + (bi % wrap + wrap) % wrap;
    const toStand = (key: string, bi: number, bj: number, trees: Placed[] | null) => {
      const at = standAt(bi, bj);
      if (!trees && this.standOf.get(at) !== key)
        return;
      const texels = new Uint8Array(PlaceBlock * PlaceBlock * 2);
      for (const tree of trees ?? []) {
        const texel = (Math.floor(tree.v / Spacing) - bj * PlaceBlock) * PlaceBlock + Math.floor(tree.u / Spacing) - bi * PlaceBlock;
        texels[texel * 2] = tree.species + 1;
        texels[texel * 2 + 1] = Math.round(Math.min(1, tree.size / StandSizeMost) * 255);
      }
      gl.texSubImage2D(gl.TEXTURE_2D, 0, (at % wrap) * PlaceBlock, Math.floor(at / wrap) * PlaceBlock, PlaceBlock, PlaceBlock, gl.RG, gl.UNSIGNED_BYTE, texels);
      this.standStamp++;
      if (trees)
        this.standOf.set(at, key);
      else
        this.standOf.delete(at);
    };
    // (How far a block's nearest point is from the player.)
    const fromBlock = (bi: number, bj: number) => Math.hypot(Math.max(bi * size - pu, 0, pu - (bi + 1) * size), Math.max(bj * size - pv, 0, pv - (bj + 1) * size));
    const ci = Math.floor(pu / size), cj = Math.floor(pv / size), span = Math.ceil(reach / size);
    const wanted: [number, number, number][] = [];
    for (let bj = cj - span; bj <= cj + span; bj++)
      for (let bi = ci - span; bi <= ci + span; bi++) {
        const distance = fromBlock(bi, bj);
        if (distance <= reach && this.blockKinds.get(`${bi} ${bj}`) !== kindsVersion)
          wanted.push([distance, bi, bj]);
      }
    wanted.sort((a, b) => a[0] - b[0]);
    for (const [, bi, bj] of wanted) {
      if (this.placing >= PlaceInFlight)
        break;
      const key = `${bi} ${bj}`;
      if (!this.blocks.has(key))
        this.blocks.set(key, null);
      this.blockKinds.set(key, kindsVersion);
      this.placing++;
      const request: PlaceRequest = { version: chart.Version, kinds, kindsVersion, anchor: [chart.Anchor[0], chart.Anchor[1], chart.Anchor[2]], axisX: [chart.AxisX[0], chart.AxisX[1], chart.AxisX[2]], axisZ: [chart.AxisZ[0], chart.AxisZ[1], chart.AxisZ[2]], bi, bj };
      this.placeWorker.postMessage(request);
    }
    for (const key of this.blocks.keys()) {
      const [bi, bj] = key.split(' ').map(Number);
      if (fromBlock(bi, bj) > reach + 2 * size && this.blocks.get(key)) {
        this.blocks.delete(key);
        this.blockSerials.delete(key);
        this.blockKinds.delete(key);
        toStand(key, bi, bj, null);
      }
    }
    for (const key of this.standNew) {
      const trees = this.blocks.get(key), [bi, bj] = key.split(' ').map(Number);
      if (trees)
        toStand(key, bi, bj, trees);
    }
    this.standNew.clear();
    gl.bindTexture(gl.TEXTURE_2D, null);
    // (A block's after each other, and where each block's are: see `groups`. The crowns the exposure counts are those in reach with pictures too.)
    const crownReach = Settings.TreeDistance3D + 6;
    this.placed = [];
    this.groups = [];
    this.crowned = [];
    for (const trees of this.blocks.values()) {
      const first = this.placed.length;
      for (const tree of trees ?? []) {
        const from = Math.hypot(tree.u - pu, tree.v - pv);
        if (from <= drawn)
          this.placed.push(tree);
        if (from <= Math.min(drawn, crownReach))
          this.crowned.push(tree);
      }
      const count = this.placed.length - first;
      if (!count)
        continue;
      const centre = [0, 0, 0];
      let spread = 0, size = 0;
      for (let i = first; i < first + count; i++)
        for (let k = 0; k < 3; k++)
          centre[k] += this.placed[i].base[k] / count;
      for (let i = first; i < first + count; i++) {
        spread = Math.max(spread, vec3.distance(this.placed[i].base, centre as unknown as vec3));
        size = Math.max(size, this.placed[i].size);
      }
      this.groups.push({ first, count, centre, spread, size, close: false });
    }
  }

  /** A block of trees back from the worker (see place): kept, if it's for the chart as it is and the species it was last asked for with. */
  /**
   * Whether any tree placed to be drawn now is of `slot` (placed for the
   * kinds before it was let go of, its block not placed again yet): so it
   * isn't let go of (Vacate) while it's still drawn.
   */
  Places(slot: number) {
    return this.placed.some((tree) => tree.species === slot);
  }

  private blockArrived(reply: PlaceReply) {
    this.placing--;
    const key = `${reply.bi} ${reply.bj}`;
    if (reply.version !== this.blocksFor || !this.blocks.has(key) || this.blockKinds.get(key) !== reply.kindsVersion)
      return;
    this.blocks.set(key, reply.trees);
    this.blockSerials.set(key, this.nextSerial++);
    this.standNew.add(key);
    this.blocksArrived = true;
  }

  /**
   * How far under the trees' crowns a point of the chart is (metres): 1
   * under one's middle, 0 in the open, from the trees the worker has placed
   * (see place; each crown a disc: Stand's Crowns). Null where the trees
   * round it aren't all placed yet. For the small plants that grow in the
   * open or in the shade (HerbMap).
   */
  CanopyAt(u: number, v: number): number | null {
    const size = PlaceBlock * Spacing, reach = CanopyReach;
    let cover = 0;
    for (let bj = Math.floor((v - reach) / size); bj <= Math.floor((v + reach) / size); bj++)
      for (let bi = Math.floor((u - reach) / size); bi <= Math.floor((u + reach) / size); bi++) {
        const trees = this.blocks.get(`${bi} ${bj}`);
        if (!trees)
          return null;
        for (const tree of trees) {
          const kind = this.species[tree.species];
          if (!kind)
            continue;
          const radius = CrownShare * (kind.box[3] - kind.box[0] + kind.box[5] - kind.box[2]) / 4 * tree.size;
          const away = Math.hypot(tree.u - u, tree.v - v);
          cover = Math.max(cover, 1 - Math.min(1, Math.max(0, (away - 0.6 * radius) / (0.4 * radius + 1e-3))));
        }
      }
    return cover;
  }

  /**
   * A number for the trees CanopyAt goes by anywhere in a rectangle of the
   * chart (metres): another whenever any of them are placed again (the
   * species grown changed), so what was worked out from them can be worked
   * out again. -1 while some aren't placed yet.
   */
  CanopyStamp(u0: number, v0: number, u1: number, v1: number) {
    const size = PlaceBlock * Spacing;
    let stamp = 0;
    for (let bj = Math.floor((v0 - CanopyReach) / size); bj <= Math.floor((v1 + CanopyReach) / size); bj++)
      for (let bi = Math.floor((u0 - CanopyReach) / size); bi <= Math.floor((u1 + CanopyReach) / size); bi++) {
        const key = `${bi} ${bj}`;
        if (!this.blocks.get(key))
          return -1;
        stamp = (stamp * 31 + (this.blockSerials.get(key) ?? 0)) | 0;
      }
    return stamp & 0x7fffffff;
  }

  /**
   * The trees standing round the player, for the terrain to shade the
   * ground under: the stand's texture (see StandReach), and per slot its
   * tree's crown at size 1, as a ball: its middle's height and its radius
   * (0: none drawn in that slot, so no shade from it either), and the
   * light it lets through.
   */
  get Stand(): Stand {
    for (let slot = 0; slot < Slots; slot++) {
      const kind = this.species[slot];
      const height = kind ? kind.crownHeight : 0, radius = kind ? CrownShare * (kind.box[3] - kind.box[0] + kind.box[5] - kind.box[2]) / 4 : 0;
      if (this.crowns[slot * 2] !== height || this.crowns[slot * 2 + 1] !== radius)
        this.standStamp++;
      this.crowns[slot * 2] = height;
      this.crowns[slot * 2 + 1] = radius;
    }
    return { Texture: this.stand, Crowns: this.crowns, Light: this.crownLight, Litter: this.litter, LitterFrames: this.litterFrames, Fruit: this.fruit, Stamp: this.standStamp, Chart: this.blocksFor };
  }

  /** Each species' trees in reach this frame (see Prepare). */
  private readonly drawCounts: number[] = [];
  /** Each species' trees' bands this frame (see WoodBandNear). */
  private readonly woodBands: WoodBand[][] = [];

  /** The crowns of the trees near the player this frame, for the exposure (AutoExposure): spheres, 4 numbers each (centre relative to the camera, radius). */
  readonly Crowns: number[] = [];
  /** Prepare's working figures for each placed tree (see there). */
  private eachTree = { onScreen: new Uint8Array(0), whole: new Uint8Array(0), nearest: new Float64Array(0), rank: new Float64Array(0), band: new Int32Array(0), hidden: new Uint32Array(0), within: new Float32Array(0) };

  /**
   * Places the trees near `around` (the player) and uploads them, relative
   * to the camera at `eye`: before the frame's drawing begins (see
   * Game.PrepareDraw), so no buffer changes while the frame is drawn.
   */
  Prepare(viewProjection: ReadonlyMat4, eye: ReadonlyVec3, chart: { Anchor: ReadonlyVec3, AxisX: ReadonlyVec3, AxisZ: ReadonlyVec3, Version: number }, around: ReadonlyVec3, season: number,
    kinds: number[], kindsVersion: number) {
    this.drawCounts.length = 0;
    this.detailedNow = [];
    this.Crowns.length = 0;
    if (!this.any)
      return;
    const { gl } = this;
    // Trees whole: their data for the season the pictures are of (asked for
    // once; until it comes, the last season's), or all let go when the
    // trees aren't drawn in 3D at all (Settings.TreeDistance3D 0).
    const detailedOn = this.wholeWanted();
    if (!detailedOn) {
      if (this.detailed)
        this.dropDetailed(true);
    } else if (this.detailed?.season !== season && this.detailedRequested !== season && this.RequestDetailed && !Number.isNaN(season)) {
      this.detailedRequested = season;
      this.RequestDetailed(season);
    }
    const a = chart.Anchor;
    const fromCentre = vec3.sub(Position(), around, Centre);
    for (let a = 0; a < 3; a++)
      this.playerFromEye[a] = around[a] - eye[a];
    vec3.normalize(this.upHere, fromCentre);
    const along = vec3.dot(fromCentre, a);
    const pu = Radius * vec3.dot(fromCentre, chart.AxisX) / along;
    const pv = Radius * vec3.dot(fromCentre, chart.AxisZ) / along;
    const key = `${chart.Version} ${kindsVersion} ${Math.round(pu / Spacing)} ${Math.round(pv / Spacing)} ${NearFade()[1]}`;
    if (key !== this.placedFor || this.blocksArrived) {
      this.blocksArrived = false;
      this.place(pu, pv, chart, kinds, kindsVersion);
      this.placedFor = key;
    }

    // The trees whose kind is ready to draw (a slot's tree may be on its way: see BakeTree).
    const placed = this.placed;

    // The crowns, for the exposure: each a sphere round the upper part of
    // its box, relative to the camera.
    for (const tree of this.crowned) {
      const kind = this.species[tree.species];
      if (!kind)
        continue;
      const box = kind.box, m = tree.toTree, size = tree.size;
      const local = [(box[0] + box[3]) / 2, box[4] * 0.6, (box[2] + box[5]) / 2];
      const radius = Math.max((box[3] - box[0]) / 2, (box[5] - box[2]) / 2, box[4] * 0.3) * size;
      // (The rows of toTree are the tree's axes over its size.)
      const scale = size * size;
      this.Crowns.push(
        tree.base[0] - eye[0] + (m[0] * local[0] + m[1] * local[1] + m[2] * local[2]) * scale,
        tree.base[1] - eye[1] + (m[4] * local[0] + m[5] * local[1] + m[6] * local[2]) * scale,
        tree.base[2] - eye[2] + (m[8] * local[0] + m[9] * local[1] + m[10] * local[2]) * scale, radius);
    }

    // Each tree's bounds (a sphere round its crown, relative to the camera),
    // and whether any of it is on screen: trees off screen aren't drawn.
    // (Thousands of trees a frame with no pictures: in arrays kept from frame to frame, by the tree's place in `placed`.)
    if (this.eachTree.onScreen.length < placed.length) {
      const room = placed.length * 2;
      this.eachTree = { onScreen: new Uint8Array(room), whole: new Uint8Array(room), nearest: new Float64Array(room), rank: new Float64Array(room), band: new Int32Array(room), hidden: new Uint32Array(room), within: new Float32Array(room) };
    }
    const { onScreen, whole: isWhole, nearest: nearestOf, rank: ranks, band: bandsOf, hidden, within: withinOf } = this.eachTree;
    const planes = ScreenPlanes(viewProjection), centre = [0, 0, 0];
    // (How far a tree of size 1 reaches from its foot at most: twice its box's, as `rank` below has it.)
    let kindReach = 0;
    for (const kind of this.species)
      if (kind)
        kindReach = Math.max(kindReach, 2 * Math.hypot(Math.max(-kind.box[0], kind.box[3]), Math.max(-kind.box[1], kind.box[4]), Math.max(-kind.box[2], kind.box[5])), kind.height / 2 + 1.1 * Math.max(kind.height / 2, kind.radius));
    isWhole.fill(0, 0, placed.length);
    hidden.fill(0, 0, placed.length);
    withinOf.fill(-1e4, 0, placed.length);
    ranks.fill(Infinity, 0, placed.length);
    for (const group of this.groups) {
      // A block all off screen and too far to be drawn whole or uploaded: none of its trees looked at.
      const reach = group.spread + group.size * kindReach, end = group.first + group.count;
      centre[0] = group.centre[0] - eye[0];
      centre[1] = group.centre[1] - eye[1];
      centre[2] = group.centre[2] - eye[2];
      const seen = SphereInside(planes, centre, reach);
      group.close = Math.min(Math.hypot(centre[0], centre[1], centre[2]), vec3.distance(group.centre as unknown as vec3, around)) - reach < DetailPrefetch + StickyMetres;
      if (!seen) {
        onScreen.fill(0, group.first, end);
        continue;
      }
      for (let i = group.first; i < end; i++) {
        const tree = placed[i], kind = this.species[tree.species];
        // (A slot's tree may be on its way: not drawn till then.)
        if (!kind) {
          onScreen[i] = 0;
          continue;
        }
        const half = kind.height / 2 * tree.size, radius = Math.max(half, kind.radius * tree.size) * 1.1;
        centre[0] = tree.base[0] + tree.up[0] * half - eye[0];
        centre[1] = tree.base[1] + tree.up[1] * half - eye[1];
        centre[2] = tree.base[2] + tree.up[2] * half - eye[2];
        onScreen[i] = SphereInside(planes, centre, radius) ? 1 : 0;
        // (Its nearest point, about: its trunk and limbs are within its box's spread of its foot's upright.)
        nearestOf[i] = Math.hypot(centre[0], centre[1], centre[2]) - Math.max(kind.height / 2, kind.radius) * tree.size;
      }
    }
    // Every tree on screen whose crown is within Settings.WholeTreesWithin of the camera
    // or the player (the ship, or on foot: the chase camera is well behind
    // the ship), drawn whole (if there's data for it), nearest first; those
    // the camera or the player is inside first of all. One drawn whole last
    // frame stays so until StickyMetres further out, so one at the edge of
    // the range doesn't switch back and forth.
    const whole = new Set<Placed>();
    let leafTriangles = 0, woodTriangles = 0;
    if (detailedOn && this.detailed) {
      const trees = this.detailed.trees;
      const wasWhole = this.wholeLast;
      // How far the camera and the player are outside the tree's bounding
      // box (0 inside it).
      const rank = (tree: Placed) => {
        const box = this.species[tree.species]!.box;
        // (Most are far further off than matters here (DetailPrefetch): those by their trunk's distance alone, without the box's sums.
        // Twice the box's reach from its foot, for the lean a slope gives it.)
        const reach = 2 * tree.size * Math.hypot(Math.max(-box[0], box[3]), Math.max(-box[1], box[4]), Math.max(-box[2], box[5]));
        if (Math.min(vec3.squaredDistance(tree.base, eye), vec3.squaredDistance(tree.base, around)) > (reach + DetailPrefetch + StickyMetres) ** 2)
          return Infinity;
        const fromCrown = Math.min(OutsideTree(tree, box, eye), OutsideTree(tree, box, around));
        const toTrunk = Math.min(vec3.distance(tree.base, eye), vec3.distance(tree.base, around));
        if (fromCrown === 0)
          return -100 + toTrunk * 0.01;   // inside it: first
        return fromCrown + toTrunk * 0.01 - (wasWhole.has(TreeKey(tree)) ? StickyMetres : 0);
      };
      for (const group of this.groups)
        if (group.close)
          for (let i = group.first; i < group.first + group.count; i++)
            if (this.species[placed[i].species])
              ranks[i] = rank(placed[i]);
      // At most one kind uploaded a frame (megabytes: more at once held up
      // the frame); a tree of a kind not uploaded yet stays as the others.
      let uploaded = false;
      const ready = (species: number) => {
        if (this.detailedBuffers.has(species) || !uploaded) {
          uploaded ||= !this.detailedBuffers.has(species);
          this.uploadDetailed(species);
        }
        return this.detailedBuffers.has(species);
      };
      /** Counts what of a tree whole is drawn (its leaves', tubes' and own meshes' triangles). */
      const count = (buffers: NonNullable<ReturnType<typeof this.detailedBuffers.get>>, runs: number[][][][], tubeRuns: TubeRuns, woodRuns?: number[]) => {
        runs.forEach((parts, set) => parts.forEach((levels, part) => levels.forEach((levelRuns, level) => {
          const of = buffers.sets[set].parts[part], indices = (of.finer[level] ?? of).count;
          for (let r = 1; r < levelRuns.length; r += 2)
            leafTriangles += levelRuns[r] * indices / 3;
        })));
        // (And its tubes': a segment two triangles a side, a ribbon two; a tip about as many as its dome's bands.)
        tubeRuns.segments.forEach((pieces, k) => {
          for (let r = 1; r < pieces.length; r += 2)
            woodTriangles += pieces[r] * (TubeSides[k] === 2 ? 2 : TubeSides[k] * 2);
        });
        tubeRuns.tips.forEach((pieces, k) => {
          for (let r = 1; r < pieces.length; r += 2)
            woodTriangles += pieces[r] * (TubeSides[k] === 2 ? 0 : TubeSides[k] * (2 * TipBands(TubeSides[k]) - 1));
        });
        for (let r = 1; r < (woodRuns?.length ?? 0); r += 2)
          leafTriangles += woodRuns![r] / 3;
      };
      const candidates: number[] = [];
      for (let i = 0; i < placed.length; i++)
        if (this.Whole && onScreen[i] && ranks[i] < Settings.WholeTreesWithin && trees[placed[i].species])
          candidates.push(i);
      candidates.sort((a, b) => ranks[a] - ranks[b]);
      for (const i of candidates) {
        const tree = placed[i];
        if (!ready(tree.species))
          continue;
        whole.add(tree);
        isWhole[i] = 1;
        const base = [tree.base[0] - eye[0], tree.base[1] - eye[1], tree.base[2] - eye[2]];
        const buffers = this.detailedBuffers.get(tree.species);
        const inside = ranks[i] < 0;
        const { runs, woodRuns, tubeRuns } = buffers ? this.detailedRuns(buffers, viewProjection, chart.AxisX, base, tree.up, tree.yaw, tree.size, inside)
          : { runs: [], woodRuns: [], tubeRuns: { segments: [], tips: [] } };
        if (buffers)
          count(buffers, runs, tubeRuns);
        // (How far outside its box, without the rank's allowance for one whole already: so its twigs' bend is nothing
        // at Settings.WholeTreesWithin, where a tree becomes whole, and stays nothing out to where it stops being so.)
        const outside = ranks[i] + (wasWhole.has(TreeKey(tree)) ? StickyMetres : 0);
        this.detailedNow.push({ tree: tree.species, base, up: tree.up, yaw: tree.yaw, size: tree.size, slope: tree.slope, inside, runs, woodRuns, tubeRuns, pose: null,
          twigs: Math.min(1, Math.max(0, (Settings.WholeTreesWithin - outside) / TwigSwayFade)) });
      }
      // The other trees' clusters nearest the camera or the player (within
      // Settings.LeavesWithin of their reach, coming in over ClusterBlend)
      // drawn in 3D as the trees drawn whole are, in place of their pictures: their leaves, finer branches and own
      // meshes (their trunks and limbs are as the other trees'). Only once
      // their kind's whole tree is uploaded (as one drawn whole: a kind at a frame).
      // (A picture close up is magnified past its pixels, and flat.)
      let NearClustersDrawn = 0;
      const nearMetres = this.NearClusterTest ?? Settings.LeavesWithin;
      this.NearestClusterSeen = [Infinity, 0];
      if (TreePictures && this.Whole && this.NearClusters && nearMetres > 0) {
        const x = vec3.create(), z = vec3.create(), point = [0, 0, 0];
        for (const group of this.groups) {
          if (!group.close)
            continue;
          for (let i = group.first; i < group.first + group.count; i++) {
            const tree = placed[i], kind = this.species[tree.species];
            if (isWhole[i] || !onScreen[i] || !kind || !(ranks[i] < Math.max(nearMetres, Settings.WholeTreesWithin + WholeLeavesRamp) + Math.max(StickyMetres, ClusterBlend / 2)) || !trees[tree.species])
              continue;
            // (Nearing where it's drawn whole, the rest of its clusters too: see WholeLeavesRamp. All of them by StickyMetres past it.)
            const ramp = this.Whole ? Math.min(1, Math.max(0, (Settings.WholeTreesWithin + WholeLeavesRamp - ranks[i]) / (WholeLeavesRamp - StickyMetres))) : 0;
            // (As the pictures have it: a float, and over ClusterBlend and half as far again as it's past nearMetres.)
            const within = Math.fround(nearMetres + ramp * ((kind.height + 2 * kind.radius) * tree.size + Settings.WholeTreesWithin + StickyMetres));
            const blendOver = ClusterBlend + Math.max(within - Math.fround(nearMetres), 0) / 2;
            this.NearestClusterSeen[1]++;
            // (Each cluster's centre in the world, relative to the camera: as treePoint.)
            vec3.scaleAndAdd(x, chart.AxisX, tree.up, -vec3.dot(chart.AxisX, tree.up));
            vec3.normalize(x, x);
            vec3.cross(z, x, tree.up);
            const c = Math.cos(tree.yaw), sn = Math.sin(tree.yaw), spheres = kind.clusters;
            let mask = 0, all = 0;
            const near: number[] = [], fill: number[] = [];
            for (let k = 0; k * 4 < spheres.length; k++) {
              const px = spheres[k * 4], py = spheres[k * 4 + 1], pz = spheres[k * 4 + 2], along = px * c + pz * sn, across = pz * c - px * sn;
              for (let a = 0; a < 3; a++)
                point[a] = tree.base[a] + (x[a] * along + tree.up[a] * py + z[a] * across) * tree.size;
              const reach = spheres[k * 4 + 3] * tree.size;
              const fromEye = Math.hypot(point[0] - eye[0], point[1] - eye[1], point[2] - eye[2]) - reach;
              const fromPlayer = Math.hypot(point[0] - around[0], point[1] - around[1], point[2] - around[2]) - reach;
              near[k] = Math.max(fromEye, 1e-3);
              this.NearestClusterSeen[0] = Math.min(this.NearestClusterSeen[0], fromEye, fromPlayer);
              // (As the picture works it out: spriteVertexShader's v_fill.)
              fill[k] = Math.min(1, Math.max(0, (within + blendOver / 2 - Math.min(fromEye, fromPlayer)) / blendOver));
              if (fill[k] > 0)
                mask |= 1 << k;
              if (fill[k] >= 1)
                all |= 1 << k;
            }
            if (!mask || !ready(tree.species))
              continue;
            const buffers = this.detailedBuffers.get(tree.species)!;
            const base = [tree.base[0] - eye[0], tree.base[1] - eye[1], tree.base[2] - eye[2]];
            const { runs, woodRuns, tubeRuns } = this.detailedRuns(buffers, viewProjection, chart.AxisX, base, tree.up, tree.yaw, tree.size, false, { mask, near, fill });
            count(buffers, runs, tubeRuns, woodRuns);
            hidden[i] = all;
            withinOf[i] = within;
            for (let m = mask; m; m &= m - 1)
              NearClustersDrawn++;
            // (Their twigs without their own sway: the tree's limbs carry them, as they do its pictures.)
            this.detailedNow.push({ tree: tree.species, base, up: tree.up, yaw: tree.yaw, size: tree.size, slope: tree.slope, inside: false, runs, woodRuns, tubeRuns, pose: null, twigs: 0,
              clustersOf: { tree: i, strength: 0 } });
          }
        }
      }
      this.NearClustersDrawn = NearClustersDrawn;
      // The nearest kind coming not uploaded yet, if there's room for it.
      if (!uploaded && this.detailedBuffers.size < DetailedKept) {
        let next = -1;
        for (let i = 0; i < placed.length; i++)
          if (ranks[i] < DetailPrefetch && (next < 0 || ranks[i] < ranks[next]) && trees[placed[i].species] && !this.detailedBuffers.has(placed[i].species))
            next = i;
        if (next >= 0)
          this.uploadDetailed(placed[next].species);
      }
    }
    this.wholeLast = new Set([...whole].map(TreeKey));
    // Each level's leaves of each set and part listed together, for the draws (one a level: see leafIds).
    let ids = 0;
    for (const { runs } of this.detailedNow)
      for (const set of runs)
        for (const part of set)
          for (const levelRuns of part)
            for (let r = 1; r < levelRuns.length; r += 2)
              ids += levelRuns[r];
    if (this.leafIds.length < ids)
      this.leafIds = new Uint32Array(Math.ceil(ids * 1.25));
    const leafIds = this.leafIds;
    let at = 0;
    for (const entry of this.detailedNow)
      entry.leafAt = entry.runs.map((set) => set.map((part) => part.map((levelRuns) => {
        const first = at;
        for (let r = 0; r < levelRuns.length; r += 2)
          for (let id = levelRuns[r], end = id + levelRuns[r + 1]; id < end; id++)
            leafIds[at++] = id;
        return [first, at - first] as [number, number];
      })));
    gl.bindBuffer(gl.ARRAY_BUFFER, this.leafIdBuffer);
    if (this.leafIdBytes < leafIds.byteLength) {
      gl.bufferData(gl.ARRAY_BUFFER, leafIds.byteLength, gl.DYNAMIC_DRAW);
      this.leafIdBytes = leafIds.byteLength;
    }
    if (at)
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, leafIds, 0, at);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    // The next frame's leaves by this one's count (their number goes about
    // as one over the square of leafCoarser): coarser or finer by CoarserStep
    // a frame at most (a fade, not a jump), but coarser at once when well over
    // (CoarserJump: frames over it stutter); finer only once well under (so it settles).
    this.WholeLeafTrianglesDrawn = leafTriangles;
    this.WholeWoodTrianglesDrawn = woodTriangles;
    // (The other trees' wood as the last frame drew it counts too; and with no pictures their leaves and twigs, which are thinned with the whole trees'.)
    const most = this.Budget ? this.CapTest ?? WholeTriangles[Settings.TreeDetail] : Infinity, sent = leafTriangles + woodTriangles + this.OtherTrianglesDrawn;
    if (sent > most)
      this.leafCoarser = Math.min(this.leafCoarser * (sent > most * CoarserJump ? Math.sqrt(sent / most) : Math.min(Math.sqrt(sent / most), CoarserStep)), TreePictures ? CoarserMost : CoarserMostNoPictures);
    else if (sent < most * 0.8)
      this.leafCoarser = Math.max(1, this.leafCoarser * Math.max(1 / CoarserStep, Math.sqrt(sent / (most * 0.9))));

    // Each species' trees in reach, relative to the camera, with their fades.
    const counts = Array.from(this.species, () => 0);
    const lists = Array.from(this.species, () => [] as number[]);
    // (Whether the other trees sway this frame: see PoseWind.)
    const windy = this.limbPoses.Available && (this.WindTest ?? Settings.TreeWind) && this.WindSpeed > 0;
    this.limbPosed = [];
    /** The wind's strength on the limbs of the trees with clusters drawn in 3D (by their place): their leaves and twigs sway with it. */
    const limbStrength = new Map<number, number>();
    const nearFade = NearFade(), fade = 1;
    const bandOf = (metres: number) => metres < WoodBandNear ? 0 : 1 + Math.floor(Math.log(metres / WoodBandNear) / Math.log(WoodBandStep));
    placed.forEach((tree, i) => {
      if (isWhole[i] || !onScreen[i] || vec3.distance(tree.base, around) >= NearSwitch(tree.order, nearFade))
        return;
      // (Its band by its nearest point.)
      bandsOf[i] = bandOf(nearestOf[i]);
      lists[tree.species].push(i);
      counts[tree.species]++;
    });
    // (Metres a pixel at a metre: as detailedRuns'.)
    const pixel = 2 / (Math.hypot(viewProjection[1], viewProjection[5], viewProjection[9]) * gl.drawingBufferHeight);
    this.woodBands.length = 0;
    let forestTrees = 0;
    this.species.forEach((species, s) => {
      if (!species)
        return;
      const most = this.instanceData.length / InstanceFloats;
      this.drawCounts[s] = Math.min(counts[s], most);
      if (!counts[s])
        return;
      // Its trees a band after the other (nearest first), and what each band's are drawn with.
      const list = lists[s].sort((a, b) => bandsOf[a] - bandsOf[b]).slice(0, most), bands: WoodBand[] = this.woodBands[s] = [];
      const wood = species.wood, data = this.instanceData, forest = this.forestTreeData;
      // (The kind's rig, if its whole tree is uploaded and its limbs' sway points fit a slot. With no
      // pictures the trees' leaves are carried by their limbs as the pictures are: drawForest.)
      const rig = windy ? this.detailedBuffers.get(s)?.wind : null;
      const limbRig = rig && rig.limbs > 0 && rig.limbs <= LimbSlotRows * WindRowPoints ? rig : null;
      list.forEach((i, n) => {
        const tree = placed[i], o = n * InstanceFloats;
        const x = tree.base[0] - eye[0], y = tree.base[1] - eye[1], z = tree.base[2] - eye[2];
        data[o] = x; data[o + 1] = y; data[o + 2] = z;
        data[o + 3] = tree.up[0]; data[o + 4] = tree.up[1]; data[o + 5] = tree.up[2];
        data[o + 6] = tree.yaw; data[o + 7] = tree.size; data[o + 8] = fade;
        data[o + 9] = tree.slope[0]; data[o + 10] = tree.slope[1];
        data[o + 13] = hidden[i];
        data[o + 14] = withinOf[i];
        // (Its slot among the poses in the wind, if it's near enough and there's one left: posed by PoseWind.)
        data[o + 11] = data[o + 12] = -1;
        if (limbRig && nearestOf[i] < LimbWindRange && this.limbPosed.length < LimbPosesMost) {
          [data[o + 11], data[o + 12]] = this.limbPoses.Corner(this.limbPosed.length);
          this.limbPosed.push({ rig: limbRig, yaw: tree.yaw, strength: Math.min(1, (LimbWindRange - nearestOf[i]) / LimbWindFade) });
          if (withinOf[i] > -1000)
            limbStrength.set(i, this.limbPosed[this.limbPosed.length - 1].strength);
        }
        // (With no pictures: the frame's trees as a texture too: where it stands and its heading; its up and size; its slot among the poses.)
        if (!TreePictures && forestTrees + n < ForestTrees) {
          const f = (forestTrees + n) * ForestTreeTexels * 4;
          forest[f] = x; forest[f + 1] = y; forest[f + 2] = z; forest[f + 3] = tree.yaw;
          forest[f + 4] = tree.up[0]; forest[f + 5] = tree.up[1]; forest[f + 6] = tree.up[2]; forest[f + 7] = tree.size;
          forest[f + 8] = data[o + 11]; forest[f + 9] = data[o + 12];
        }
        let band = bands[bands.length - 1];
        if (!band || band.band !== bandsOf[i])
          bands.push(band = { band: bandsOf[i], first: n, count: 0, posed: 0, near: Infinity, size: 0, sides: 0, pieces: [0, 0], groups: [[], []] });
        band.count++;
        if (data[o + 11] >= 0)
          band.posed++;
        band.near = Math.min(band.near, nearestOf[i]);
        band.size = Math.max(band.size, tree.size);
      });
      // What a band's trees' tubes are drawn with: the sides (within half a pixel of round), and the pieces at least `pixels` across there
      // (the finer branches' after the limbs': `finerPixels`).
      const fit = (tubes: WoodTubes, band: WoodBand, pixels: number, finerPixels = pixels) => {
        // (Metres a pixel at the band's nearest tree: no nearer than its crown is, and one nearer than Settings.WholeTreesWithin is drawn whole.)
        const across = Math.max(band.band ? WoodBandNear * WoodBandStep ** (band.band - 1) : 0, band.near, Settings.WholeTreesWithin) * pixel;
        const widest = Math.max(tubes.parts[0].radii[0] ?? 0, tubes.parts[1].radii[0] ?? 0);
        const round = (radius: number, count: number) => count >= tubes.sides || (count === 2 ? radius * band.size * 2 < across * RibbonPixels : radius * band.size * (1 - Math.cos(Math.PI / count)) < across * 0.5);
        const sides = TubeSides.find((count) => round(widest, count)) ?? tubes.sides;
        // (The limbs, and the finer branches after them: each thickest first, so the first too thin by halving.)
        const ends = (part: WoodTubes['parts'][number], from: number, to: number, across_: number) => {
          const least = across * across_ / (2 * band.size);
          let low = from, end = to;
          while (low < end) {
            const middle = (low + end) >> 1;
            if (part.radii[middle] >= least)
              low = middle + 1;
            else
              end = middle;
          }
          return end;
        };
        const pieces = tubes.parts.map((part) => ends(part, part.trunk, part.limbs, pixels)) as [number, number];
        const finer = tubes.parts.map((part) => ends(part, part.limbs, part.count, finerPixels));
        // The trunk with those sides; the limbs (thickest first) each with
        // the sides its own width needs, in runs: one as thick as the
        // trunk's sides for all of them was most of the wood's triangles.
        const groups = tubes.parts.map((part, tip) => {
          const runs: { sides: number, first: number, count: number }[] = [];
          const trunk = Math.min(part.trunk, pieces[tip]);
          if (trunk > 0)
            runs.push({ sides, first: 0, count: trunk });
          for (const [start, stop] of [[trunk, pieces[tip]], [part.limbs, finer[tip]]]) {
            let from = start;
            for (let k = TubeSides.indexOf(sides); k >= 0 && from < stop; k--) {
              // (The first limb that fewer sides than these would do for.)
              let low = from, end = stop;
              while (k > 0 && low < end) {
                const middle = (low + end) >> 1;
                if (round(part.radii[middle], TubeSides[k - 1]))
                  end = middle;
                else
                  low = middle + 1;
              }
              if (end > from) {
                const last = runs[runs.length - 1];
                if (last && last.sides === TubeSides[k] && last.first + last.count === from)
                  last.count += end - from;
                else
                  runs.push({ sides: TubeSides[k], first: from, count: end - from });
              }
              from = end;
            }
          }
          return runs;
        });
        return { sides, pieces, groups };
      };
      for (const band of bands) {
        Object.assign(band, fit(wood, band, TubeMinPixels, TubeMinPixels * this.thinCoarser));
        band.twigs = species.twigs ? fit(species.twigs, band, (this.Budget ? TwigMinPixels : TwigMinPixelsUnbudgeted) * this.thinCoarser) : undefined;
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, species.instances);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.instanceData, 0, list.length * InstanceFloats);
      this.forestFirst[s] = forestTrees;
      forestTrees = Math.min(ForestTrees, forestTrees + list.length);
    });
    for (const tree of this.detailedNow)
      if (tree.clustersOf)
        tree.clustersOf.strength = limbStrength.get(tree.clustersOf.tree) ?? 0;
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    if (!TreePictures && forestTrees) {
      gl.bindTexture(gl.TEXTURE_2D, this.forestTrees);
      const rows = Math.ceil(forestTrees / ForestRow);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, ForestRow * ForestTreeTexels, rows, gl.RGBA, gl.FLOAT, this.forestTreeData, 0);
      gl.bindTexture(gl.TEXTURE_2D, null);
    }
  }

  /**
   * What of a tree to draw whole (relative to the camera, as in the
   * shaders), as runs (first, count, ...), runs next to each other joined:
   * - Per set, part and level, its instances in the parts of its crown on
   *   screen (Cull) at that level (or blending to the next finer: see
   *   LevelBlend), and of those only those a part keeps at its distance
   *   (Thin: see ThinBands; the shader thins them finer). (A level is a
   *   draw: see leafIds.)
   * - Its wood (in indices): in the parts on screen, the orders a part
   *   keeps at its distance (see FineWoodNear), and no finer than
   *   OutsideOrders unless the camera or the player is in the tree.
   * With `clusters`, only those clusters' leaves (of one coming in, its
   * share: `fill`) and wood (clusterWood).
   */
  private detailedRuns(tree: { sets: DetailedSetBuffers[], chunks: Float32Array, chunkSpread: Float32Array, woodChunks: Float32Array, woodRanges: Uint32Array, tubes: TubeBuffers,
    chunkClusters: Uint8Array, clusterIndexRanges: Uint32Array, clusterSegmentRanges: Uint32Array, clusterTipRanges: Uint32Array },
    viewProjection: ReadonlyMat4, chartX: ReadonlyVec3, base: number[], up: ReadonlyVec3, yaw: number, size: number, inside: boolean,
    clusters?: { mask: number, near: number[], fill: number[] }) {
    const x = vec3.scaleAndAdd(vec3.create(), chartX, up, -vec3.dot(chartX, up));
    vec3.normalize(x, x);
    const z = vec3.cross(vec3.create(), x, up);
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const thinScale = this.thinScale(), planes = ScreenPlanes(viewProjection), centre = [0, 0, 0];
    /** How far the part `k` of `chunks` is from the camera (to its nearest; with `spread`, to the nearest of what's in it: see ChunkSpread), or -1 off screen (or none). */
    const distance = (chunks: Float32Array, k: number, spread?: Float32Array) => {
      const o = k * 4, radius = chunks[o + 3] * size;
      if (radius < 0)
        return -1;
      // (Hundreds of parts a tree, every frame: worked out in place, nothing made for each.)
      const px = chunks[o], py = chunks[o + 1], pz = chunks[o + 2], along = px * c + pz * s, across = pz * c - px * s;
      centre[0] = base[0] + (x[0] * along + up[0] * py + z[0] * across) * size;
      centre[1] = base[1] + (x[1] * along + up[1] * py + z[1] * across) * size;
      centre[2] = base[2] + (x[2] * along + up[2] * py + z[2] * across) * size;
      if (this.Cull && !SphereInside(planes, centre, radius))
        return -1;
      return Math.max(Math.hypot(centre[0], centre[1], centre[2]) - (spread ? spread[k] * size : radius), 1e-3);
    };
    /**
     * Joins slot runs: those of `ranges` (slots of `chunks` each) whose
     * `wanted` says so, those next to each other as one.
     */
    const joined = (ranges: Uint32Array, chunks: number, wanted: (group: number, k: number) => boolean) => {
      const runs: number[] = [];
      for (let slot = 0; slot + 1 < ranges.length; slot++) {
        const first = ranges[slot], count = ranges[slot + 1] - first;
        if (!count || !wanted(Math.floor(slot / chunks), slot % chunks))
          continue;
        if (runs.length && runs[runs.length - 2] + runs[runs.length - 1] >= first)
          runs[runs.length - 1] = first + count - runs[runs.length - 2];
        else
          runs.push(first, count);
      }
      return runs;
    };
    // (Metres a pixel at a metre: the projection's vertical scale is the
    // length of the view-projection's second row.)
    const scaleY = Math.hypot(viewProjection[1], viewProjection[5], viewProjection[9]);
    const pixel = 2 / (scaleY * this.gl.drawingBufferHeight);
    // What each part of the tree keeps (its leaves' bands and levels, its
    // wood's orders, its tubes' sides and how far along them), worked out
    // first; then the draws from those. (Kept from frame to frame while they
    // were the same, they never were walking among the trees: some part
    // crosses a distance where it keeps more or less every frame.)
    // Per set and part of the crown, the bands it keeps (0: off screen):
    // by how far its leaves are all drawn (this.thinNear).
    // (With `clusters`, only theirs: see Settings.LeavesWithin.)
    const drawnCluster = (cluster: number) => cluster < MaxClusters && ((clusters!.mask >>> cluster) & 1) === 1;
    const crownNears = Array.from({ length: LeafChunks }, (_, k) => clusters && !drawnCluster(tree.chunkClusters[k]) ? -1 : distance(tree.chunks, k, tree.chunkSpread));
    // (Only the parts of the crown drawn worked out: of a tree drawn by its
    // clusters, a few of them.)
    const seen: number[] = [];
    for (let k = 0; k < LeafChunks; k++)
      if (crownNears[k] >= 0)
        seen.push(k);
    const each = this.LeafLevel * this.levelCoarser * Math.sqrt(LevelBlend);
    const sets = tree.sets.map((set) => {
      const all = this.thinNear(set.decode.leafSize * size, viewProjection, this.thinCoarser);
      const keeps = new Float32Array(LeafChunks), bands = new Uint8Array(LeafChunks);
      // Per part of the template, the level of each part of the crown (of
      // its finer ones, finest first, then the coarsest): a part of the
      // crown at the coarsest whose rows are BladeLevelPixels apart there,
      // as Verdant's viewer picks a blade's level. And how many of its
      // leaves are at the next finer already (0 to 1): more of them the
      // nearer it is to needing it (LevelBlend), so a part of the crown
      // goes finer a few leaves at a time, not all at once.
      const rowsOf = set.parts.map((part) => part.finer.length ? [...part.finer.map((level) => level.rows), part.rows] : null);
      const levels = set.parts.map(() => new Uint8Array(LeafChunks)), blends = set.parts.map(() => new Float32Array(LeafChunks));
      let most = 0;
      for (const k of seen) {
        const near = crownNears[k], keep = keeps[k] = Math.min(1, (all * ThinFadeEnd / near) ** 2);
        // The bands below what it keeps, and the one it's in.
        let kept = 1;
        while (kept < ThinBands.length && ThinBands[kept - 1] < keep)
          kept++;
        bands[k] = kept;
        most = Math.max(most, kept);
        const across = set.decode.leafSize * size / (near * pixel);
        for (let p = 0; p < rowsOf.length; p++) {
          const rows = rowsOf[p];
          if (!rows)
            continue;
          let level = rows.length - 1;
          while (level > 0 && rows[level] * each < across)
            level--;
          levels[p][k] = level;
          blends[p][k] = level > 0 ? Math.min(1, Math.max(0, (across / (rows[level] * each) * LevelBlend - 1) / (LevelBlend - 1))) : 0;
        }
      }
      // The slots drawn from, in order (band by band).
      const slots: number[] = [];
      for (let band = 0; band < most; band++)
        for (const k of seen)
          if (band < bands[k])
            slots.push(band * LeafChunks + k);
      return { keeps, bands, levels, blends, slots };
    });
    const runs = tree.sets.map((set, s) => {
      const { keeps, bands, levels: partLevels, blends, slots } = sets[s];
      // Of a slot (band and part of the crown), how many it draws: those the
      // shader doesn't thin away at the part's nearest (least rank first in
      // each slot: TreeWorker), of its band it's in; all those below it.
      // (And of a cluster coming in 3D, its share: see ClusterBlend.) Once
      // a slot for all the parts.
      const drawnOf = (slot: number, first: number, count: number) => {
        const k = slot % LeafChunks, band = Math.floor(slot / LeafChunks);
        if (!count || band >= bands[k])
          return 0;
        const share = clusters ? clusters.fill[tree.chunkClusters[k]] ?? 0 : 1;
        const thinned = this.Thin && band + 1 === bands[k];
        if (!thinned && share >= 1)
          return count;
        const most = Math.min(thinned ? Math.max(keeps[k], ThinBands[0]) : 1, share);
        let low = first, end = first + count;
        while (low < end) {
          const middle = (low + end) >> 1;
          if (set.ranks[middle] < most)
            low = middle + 1;
          else
            end = middle;
        }
        return low - first;
      };
      const drawnAt = new Uint32Array(set.ranges.length - 1);
      for (const slot of slots)
        drawnAt[slot] = drawnOf(slot, set.ranges[slot], set.ranges[slot + 1] - set.ranges[slot]);
      return set.parts.map((part, p) => {
        const levels = partLevels[p], blend = blends[p];
        // Each level's runs, in one pass over the slots: each part of the
        // crown at its own level (a level is a draw however many runs it
        // has: see leafIds), and its blend's share of each slot (its first)
        // at the next finer.
        const byLevel: number[][] = [...part.finer.map(() => []), []];
        const add = (level: number, first: number, count: number) => {
          if (count <= 0)
            return;
          const into = byLevel[level];
          if (into.length && into[into.length - 2] + into[into.length - 1] === first)
            into[into.length - 1] += count;
          else
            into.push(first, count);
        };
        for (const slot of slots) {
          const first = set.ranges[slot], drawn = drawnAt[slot], k = slot % LeafChunks;
          if (!drawn)
            continue;
          // (A part with no finer levels: all at its own.)
          const level = part.finer.length ? levels[k] : 0, finer = level > 0 ? Math.round(drawn * blend[k]) : 0;
          add(level - 1, first, finer);
          add(level, first + finer, drawn - finer);
        }
        return byLevel;
      });
    });
    if (clusters)
      return { runs, ...this.clusterWood(tree, clusters, size, pixel) };
    // Per part of the wood, how far it is, and the orders it keeps.
    const nears = Array.from({ length: DetailedChunks }, (_, k) => distance(tree.woodChunks, k));
    const orders: number[] = [];
    for (let k = 0; k < DetailedChunks; k++) {
      const near = nears[k];
      // Every order, as far as its branches are TubeMinPixels across; with
      // TwigBudget, the finer ones only close by and from inside the tree.
      let order = near < 0 ? -1 : this.TwigBudget ? OutsideOrders : 32;
      if (this.TwigBudget && inside && near >= 0)
        while (near < FineWoodNear * thinScale / (order + 1 - OutsideOrders) && order < 32)
          order++;
      orders.push(order);
    }
    // Per order and part of the tubes, its sides (0: none): by the thickest
    // branch's size on screen at the part's nearest (see TubeSides).
    const radii = tree.tubes.radii;
    const { trunkOrders, profileSides } = tree.tubes;
    const sidesOf = (order: number, k: number) => {
      const near = nears[k], radius = radii[order * DetailedChunks + k] * size;
      if (near < 0 || !(radius > 0))
        return 0;
      // (Metres a pixel there: the camera inside the part's sphere is taken
      // as WoodNearest from its wood, not touching it. All but the trunk as
      // if on so much coarser a screen, where the whole trees are over
      // WholeTriangles: see leafCoarser.)
      const across = Math.max(near, WoodNearest) * pixel * (order > 0 ? this.thinCoarser : 1);
      if (order > trunkOrders && radius * 2 < across * TubeMinPixels)
        return 0;
      const most = order <= trunkOrders || !this.TwigBudget ? TubeSides[TubeSides.length - 1] : 6;
      if (order > trunkOrders && radius * 2 < across * RibbonPixels)
        return 2;
      return TubeSides.find((sides) => sides > 2 && (sides === most || radius * (1 - Math.cos(Math.PI / sides)) < across * 0.5)) ?? most;
    };
    const sides = Array.from({ length: radii.length }, (_, slot) => sidesOf(Math.floor(slot / DetailedChunks), slot % DetailedChunks));
    // (The trunk: the most any part of it on screen needs, all along it, so
    // its rings meet. The limbs: each part of the tree's with what its own
    // thickest there needs. As the trunk, every limb of a tree had as many
    // sides as the thickest beside the camera: most of a whole tree's wood.)
    for (let order = 0; order < 1 && order * DetailedChunks < radii.length; order++) {
      const slots = sides.slice(order * DetailedChunks, (order + 1) * DetailedChunks);
      const most = Math.max(...slots, slots.some((n) => n > 0) && order === 0 ? profileSides : 0);
      for (let k = 0; k < DetailedChunks; k++)
        if (slots[k] > 0 || radii[order * DetailedChunks + k] > 0 && nears[k] >= 0)
          sides[order * DetailedChunks + k] = most;
    }
    // Each order and part's segments (and tips) as far as they're drawn:
    // as far as they're TubeMinPixels across (thickest first), finer than
    // the trunk and limbs.
    const tubeEnds = ([[tree.tubes.segmentRanges, tree.tubes.segmentRadii], [tree.tubes.tipRanges, tree.tubes.tipRadii]] as const).map(([ranges, pieceRadii]) => {
      const ends: number[] = [];
      for (let slot = 0; slot + 1 < ranges.length; slot++) {
        const count = sides[slot] ?? 0, first = ranges[slot], order = Math.floor(slot / DetailedChunks);
        let end = count ? ranges[slot + 1] : first;
        if (count && order > trunkOrders) {
          // (The first thinner than that: thickest first, so by halving.)
          const least = nears[slot % DetailedChunks] * pixel * this.thinCoarser * TubeMinPixels / (2 * size);
          let low = first;
          while (low < end) {
            const middle = (low + end) >> 1;
            if (pieceRadii[middle] >= least)
              low = middle + 1;
            else
              end = middle;
          }
        }
        ends.push(end);
      }
      return ends;
    });
    // Each order and part's segments (and tips) with the sides it has.
    const tubeRuns: TubeRuns = { segments: TubeSides.map(() => []), tips: TubeSides.map(() => []) };
    ([[tree.tubes.segmentRanges, tubeRuns.segments], [tree.tubes.tipRanges, tubeRuns.tips]] as const).forEach(([ranges, into], t) => {
      for (let slot = 0; slot + 1 < ranges.length; slot++) {
        const count = sides[slot] ?? 0, first = ranges[slot], end = tubeEnds[t][slot], order = Math.floor(slot / DetailedChunks);
        if (!count || end <= first)
          continue;
        // (The trunk all with the sides of its thickest, so its rings meet;
        // the rest each with as many as it needs itself, thickest first: as
        // the part's thickest, a twig had as many as the limb beside it.)
        if (order === 0) {
          addRun(into[TubeSides.indexOf(count)], first, end - first);
          continue;
        }
        const near = nears[slot % DetailedChunks], across = Math.max(near, WoodNearest) * pixel * this.thinCoarser;
        splitBySides(into, first, end, t ? tree.tubes.tipRadii : tree.tubes.segmentRadii, size, across, count, order > trunkOrders);
      }
    });
    return { runs, woodRuns: joined(tree.woodRanges, DetailedChunks, (order, k) => order <= orders[k]), tubeRuns };
  }

  /**
   * What else of a tree's clusters drawn in 3D there is but their leaves
   * (see Settings.LeavesWithin): their own meshes' triangles, and their finer
   * branches with the sides the thickest of each cluster's needs at its
   * nearest (`clusters.near`, metres), as far as they're TubeMinPixels across.
   */
  private clusterWood(tree: { tubes: TubeBuffers, clusterIndexRanges: Uint32Array, clusterSegmentRanges: Uint32Array, clusterTipRanges: Uint32Array },
    clusters: { mask: number, near: number[] }, size: number, pixel: number) {
    const woodRuns: number[] = [];
    const tubeRuns: TubeRuns = { segments: TubeSides.map(() => []), tips: TubeSides.map(() => []) };
    const most = this.TwigBudget ? 6 : TubeSides[TubeSides.length - 1];
    for (let c = 0; c < MaxClusters; c++) {
      if (!((clusters.mask >>> c) & 1))
        continue;
      const ownFirst = tree.clusterIndexRanges[c], ownCount = tree.clusterIndexRanges[c + 1] - ownFirst;
      if (ownCount > 0)
        addRun(woodRuns, ownFirst, ownCount);
      const across = Math.max(clusters.near[c], WoodNearest) * pixel * this.thinCoarser;
      ([[tree.clusterSegmentRanges, tree.tubes.segmentRadii, tubeRuns.segments], [tree.clusterTipRanges, tree.tubes.tipRadii, tubeRuns.tips]] as const).forEach(([ranges, radii, into]) => {
        const first = ranges[c];
        let end = ranges[c + 1];
        if (end <= first)
          return;
        // (Thickest first: the first too thin by halving.)
        const least = across * TubeMinPixels / (2 * size);
        let low = first;
        while (low < end) {
          const middle = (low + end) >> 1;
          if (radii[middle] >= least)
            low = middle + 1;
          else
            end = middle;
        }
        if (end <= first)
          return;
        splitBySides(into, first, end, radii, size, across, most, true);
      });
    }
    return { woodRuns, tubeRuns };
  }

  /**
   * Draws the trees near the player (placed by Prepare this frame, for the
   * same camera), fading in as the cards fade out.
   * @param viewProjection Camera-relative (the camera at `eye`).
   */
  Draw(viewProjection: ReadonlyMat4, chart: { AxisX: ReadonlyVec3 }, dayNight: DayNight, logDepthFar: number) {
    this.TreesDrawn = 0;
    this.OtherTrianglesDrawn = 0;
    this.SwayingTriangles = 0;
    if (!this.any || (!this.drawCounts.some((n) => n > 0) && !this.detailedNow.length))
      return;
    const { gl } = this;
    const smooth = Settings.SmoothFoliage && this.multisampled;
    gl.disable(gl.CULL_FACE);
    gl.colorMask(true, true, true, false);
    const setCommon = (u: Record<string, WebGLUniformLocation | null>) => {
      gl.uniformMatrix4fv(u.u_viewProjection, false, viewProjection);
      gl.uniform3fv(u.u_chartX, chart.AxisX);
      gl.uniform1f(u.u_logDepthFar, logDepthFar);
      gl.uniform3fv(u.u_toSun, dayNight.ToSun);
      gl.uniform3fv(u.u_sunColor, dayNight.LitSun);
      gl.uniform3fv(u.u_ambient, dayNight.LitAmbient);
      gl.uniform1f(u.u_scotopic, dayNight.Scotopic);
      gl.uniform3fv(u.u_moonColor, dayNight.LitMoon);
      gl.uniform1f(u.u_coverage ?? null, smooth ? 1 : 0);
      // (With pictures further off, which haven't the shadow: it gives way before the trees turn into them.)
      this.shade.Common(u, TreePictures ? NearFade()[0] * 0.6 : 1e9, TreePictures ? NearFade()[0] : 2e9);
    };
    // The sun's shadow among each kind's own leaves (SunShade), kept up with the sun.
    const kindsDrawn = [...new Set([...this.detailedNow.map(({ tree }) => tree), ...this.species.flatMap((_, s) => (this.drawCounts[s] ?? 0) > 0 ? [s] : [])])];
    for (let s = Math.max(this.species.length, this.detailed?.trees.length ?? 0); s-- > 0;)
      this.shade.Set(s, this.detailed?.trees[s]?.Shade);
    const sunX = vec3.scaleAndAdd(vec3.create(), chart.AxisX, this.upHere, -vec3.dot(chart.AxisX, this.upHere));
    vec3.normalize(sunX, sunX);
    this.shade.Update([vec3.dot(dayNight.ToSun, sunX), vec3.dot(dayNight.ToSun, this.upHere), vec3.dot(dayNight.ToSun, vec3.cross(vec3.create(), sunX, this.upHere))], kindsDrawn);
    // The trees drawn whole (nearest first): each its own meshes, then each
    // of its templates once for all its instances. Solid (see detailFragmentShader).
    this.DetailedInstances[0] = this.DetailedInstances[1] = 0;
    this.TubesDrawn[0] = this.TubesDrawn[1] = 0;
    const posed = this.windPoses.Any;
    if (posed)
      this.windPoses.Bind(PoseTurnUnit, PoseMoveUnit);
    for (const { tree, base, up, yaw, size, slope, runs, woodRuns, tubeRuns, pose, leafAt } of this.detailedNow) {
      const buffers = this.detailedBuffers.get(tree);
      if (!buffers)
        continue;
      this.TreesDrawn++;
      const placeTree = (u: Record<string, WebGLUniformLocation | null>) => {
        setCommon(u);
        this.shade.Use(u, tree);
        gl.uniform3f(u.u_base, base[0], base[1], base[2]);
        gl.uniform3fv(u.u_up, up);
        gl.uniform2f(u.u_tree, yaw, size);
        gl.uniform1i(u.u_poseTurn, PoseTurnUnit);
        gl.uniform1i(u.u_poseMove, PoseMoveUnit);
        gl.uniform3i(u.u_pose, pose ? pose[0] : 0, pose ? pose[1] : 0, pose && posed ? 1 : 0);
      };
      gl.useProgram(this.detailWoodProgram);
      placeTree(this.detailWoodUniforms);
      gl.bindVertexArray(buffers.wood);
      for (let r = 0; r < woodRuns.length; r += 2)
        gl.drawElements(gl.TRIANGLES, woodRuns[r + 1], gl.UNSIGNED_INT, woodRuns[r] * 4);
      // Its finer branches: each run of segments (then tips) with the sides it has.
      const tu = this.detailTubeUniforms;
      gl.useProgram(this.detailTubeProgram);
      placeTree(tu);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, buffers.tubes.rings);
      gl.uniform1i(tu.u_rings, 0);
      gl.uniform4fv(tu.u_crossSection, buffers.tubes.rib);
      gl.uniform3fv(tu.u_pad, buffers.tubes.pad);
      gl.uniform2fv(tu.u_slope, slope);
      for (const tip of [0, 1]) {
        const { array, instances } = tip ? buffers.tubes.tips : buffers.tubes.segments;
        gl.bindVertexArray(array);
        gl.bindBuffer(gl.ARRAY_BUFFER, instances);
        TubeSides.forEach((count, k) => {
          const runs = (tip ? tubeRuns.tips : tubeRuns.segments)[k];
          if (!runs.length)
            return;
          const grid = this.tubeGrids[k];
          gl.uniform1i(tu.u_sides, count);
          gl.uniform1i(tu.u_tip, tip ? grid.tipBands : 0);
          gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, tip ? grid.tip : grid.segment);
          for (let r = 0; r < runs.length; r += 2) {
            // (No base instance in WebGL 2: the instances are pointed at from the run's first.)
            gl.vertexAttribIPointer(0, 1, gl.UNSIGNED_INT, 4, runs[r] * 4);
            gl.drawElementsInstanced(gl.TRIANGLES, tip ? grid.tipCount : grid.segmentCount, gl.UNSIGNED_SHORT, 0, runs[r + 1]);
            this.TubesDrawn[0] += runs[r + 1];
            this.TubesDrawn[1] += runs[r + 1] * (tip ? grid.tipCount : grid.segmentCount) / 3;
          }
        });
      }
      const u = this.detailTemplateUniforms;
      gl.useProgram(this.detailTemplateProgram);
      placeTree(u);
      gl.uniform1f(u.u_season, this.detailed?.season ?? 0.35);
      gl.uniform4fv(u.u_seasonKeys, buffers.seasonKeys);
      gl.uniform1f(u.u_tint, buffers.tint);
      buffers.sets.forEach((set, s) => {
        const drawn = runs[s] ?? [];
        this.DetailedInstances[1] += set.instances;
        if (!drawn.some((part) => part.some((level) => level.length)))
          return;
        gl.uniform1f(u.u_fruit, set.fruit ? 1 : 0);
        const d = set.decode;
        gl.uniform4f(u.u_positionMin, d.positionMin[0], d.positionMin[1], d.positionMin[2], d.scale);
        gl.uniform2f(u.u_thin, this.thinNear(d.leafSize * size, viewProjection, this.thinCoarser), this.Thin ? ThinBands[0] : 1);
        gl.uniform4f(u.u_positionRange, d.positionRange[0], d.positionRange[1], d.positionRange[2], d.bendMax);
        gl.uniform2f(u.u_colorRange, d.colorRange[0], d.colorRange[1]);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, set.texture);
        gl.uniform1i(u.u_instances, 0);
        set.arrays.forEach((array, part) => (drawn[part] ?? []).forEach((_, level) => {
          const [first, count] = leafAt?.[s]?.[part]?.[level] ?? [0, 0];
          if (!count)
            return;
          // (The part's finer levels, finest first, then its coarsest.)
          const fine = set.finer[part][level], of = fine ? set.parts[part].finer[level] : set.parts[part];
          gl.bindVertexArray(fine ? fine.array : array);
          gl.uniform3fv(u.u_templateMin, of.min);
          gl.uniform4fv(u.u_templateRange, of.range);
          gl.uniform2f(u.u_leaf, d.normalUp, of.leaf);
          gl.uniform3fv(u.u_through, of.through);
          gl.uniform4fv(u.u_under, of.under);
          gl.uniform1f(u.u_gloss, this.LeafGloss ? of.rough : 0);
          // (The level's leaves, from where they start in the frame's leafIds: no base instance in WebGL 2.)
          gl.bindBuffer(gl.ARRAY_BUFFER, this.leafIdBuffer);
          gl.vertexAttribIPointer(6, 1, gl.UNSIGNED_INT, 4, first * 4);
          gl.drawElementsInstanced(gl.TRIANGLES, of.count, of.indexType, 0, count);
          if (part === 0)
            this.DetailedInstances[0] += count;
        }));
      });
    }

    // The other trees: their trunks and limbs (solid), then their clusters'
    // pictures (cut-outs: see CutOut).
    const wu = this.woodUniforms;
    gl.useProgram(this.woodProgram);
    setCommon(wu);
    gl.uniform1i(wu.u_rings, 0);
    gl.uniform1i(wu.u_pieces, 1);
    this.limbPoses.Bind(LimbTurnUnit, LimbMoveUnit);
    gl.uniform1i(wu.u_limbTurn, LimbTurnUnit);
    gl.uniform1i(wu.u_limbMove, LimbMoveUnit);
    this.species.forEach((species, s) => {
      const count = this.drawCounts[s] ?? 0;
      if (!count || !species)
        return;
      this.TreesDrawn += count;
      this.shade.Use(wu, s);
      for (const wood of [species.wood, ...(species.twigs ? [species.twigs] : [])]) {
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, wood.rings);
        gl.uniform4fv(wu.u_crossSection, wood.rib);
        gl.uniform3fv(wu.u_pad, wood.pad);
        wood.parts.forEach((part, tip) => {
          if (!part.count)
            return;
          gl.activeTexture(gl.TEXTURE1);
          gl.bindTexture(gl.TEXTURE_2D, part.pieces);
          gl.uniform1i(wu.u_tip, tip ? NearTipBands : 0);
          for (const band of this.woodBands[s] ?? []) {
            const drawn = wood === species.wood ? band : band.twigs;
            for (const run of drawn?.groups[tip] ?? []) {
              const grid = part.grids.find((g) => g.sides === run.sides);
              if (!grid)
                continue;
              gl.uniform1i(wu.u_sides, grid.sides);
              gl.uniform1i(wu.u_pieceVertices, grid.pieceVertices);
              gl.bindVertexArray(grid.array);
              if (grid.pointedAt !== band.first) {
                this.bindInstances(species.instances, band.first);
                grid.pointedAt = band.first;
              }
              gl.drawElementsInstanced(gl.TRIANGLES, run.count * grid.pieceIndices, grid.indexType, run.first * grid.pieceIndices * (grid.indexType === gl.UNSIGNED_INT ? 4 : 2), band.count);
              this.OtherTrianglesDrawn += run.count * grid.pieceIndices / 3 * band.count;
            }
          }
        });
      }
      gl.activeTexture(gl.TEXTURE0);
    });
    if (TreePictures)
      DrawCutOut(gl, smooth, (pass) => {
      const { program, u } = this.spritePrograms[pass];
      gl.useProgram(program);
      setCommon(u);
      gl.uniform2f(u.u_atlasCells, BlocksAcross * ClusterFrames, BlockRows * ClusterFrames);
      gl.uniform1i(u.u_atlas, 0);
      gl.uniform1i(u.u_normals ?? null, 1);
      gl.uniform1i(u.u_surfaces ?? null, 2);
      gl.uniform1i(u.u_limbTurn, LimbTurnUnit);
      gl.uniform1i(u.u_limbMove, LimbMoveUnit);
      gl.uniform1i(u.u_dither ?? null, this.multisampled ? 0 : 1);
      this.species.forEach((species, s) => {
        const count = this.drawCounts[s] ?? 0;
        if (!count || !species?.pictures)
          return;
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, species.pictures[1]);
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, species.pictures[2]);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, species.pictures[0]);
        gl.uniform1f(u.u_crownHeight, species.crownHeight);
        gl.uniform3fv(u.u_player ?? null, this.playerFromEye);
        gl.uniform1f(u.u_clustersNear ?? null, this.NearClusterTest ?? Settings.LeavesWithin);
        gl.uniform3fv(u.u_through ?? null, species.through);
        gl.uniform4fv(u.u_under ?? null, species.under);
        gl.uniform1f(u.u_gloss ?? null, this.LeafGloss ? species.rough : 0);
        this.shade.Use(u, s);
        gl.bindVertexArray(species.sprites);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, species.spriteCount, count);
      });
    }, Settings.FoliagePrepass, this.multisampled);
    else {
      this.drawForest(setCommon, viewProjection);
      // (As DrawCutOut leaves it: the frame's clear writes alpha.)
      gl.colorMask(true, true, true, true);
    }
    gl.bindVertexArray(null);
    gl.enable(gl.CULL_FACE);
  }

  /**
   * With no pictures: the foliage of the trees Prepare gathered, as Verdant
   * grows it (see forestTemplateVertexShader), a band of distance at a
   * time, nearest first: each kind's own meshes (close up), then each of
   * its templates once for every copy the band's trees are drawn with.
   */
  private drawForest(setCommon: (u: Record<string, WebGLUniformLocation | null>) => void, viewProjection: ReadonlyMat4) {
    const { gl } = this;
    this.ForestDrawn[0] = this.ForestDrawn[1] = 0;
    const ownReach = ForestOwnReach * this.thinScale();
    // Each kind's trees in bands (the wood's bands, joined into wider ones): the band's nearest, its first tree and how many.
    const groups = this.species.map((species, s) => {
      const kind = species && (this.drawCounts[s] ?? 0) > 0 ? this.forestKind(s) : undefined;
      const bands: { nearest: number, first: number, count: number, posed: number }[] = [];
      let last = -1;
      for (const band of kind ? this.woodBands[s] ?? [] : []) {
        const nearest = band.band ? WoodBandNear * WoodBandStep ** (band.band - 1) : 0;
        const wide = nearest < ForestBandNear ? 0 : 1 + Math.floor(Math.log(nearest / ForestBandNear) / Math.log(ForestBandStep) + 1e-6);
        if (wide !== last)
          bands.push({ nearest: Infinity, first: band.first, count: 0, posed: 0 });
        last = wide;
        const joined = bands[bands.length - 1];
        joined.count += band.count;
        joined.posed += band.posed;
        // (As near as its nearest tree is, not as near as one of its band could be: a tree nearer than Settings.WholeTreesWithin is drawn whole.)
        joined.nearest = Math.min(joined.nearest, Math.max(nearest, band.near, Settings.WholeTreesWithin));
      }
      return { kind, bands };
    });
    const u = this.forestOwnUniforms;
    gl.useProgram(this.forestOwnProgram);
    setCommon(u);
    // (Those that sway: carried by their limbs, as the wood is.)
    this.limbPoses.Bind(LimbTurnUnit, LimbMoveUnit);
    gl.uniform1i(u.u_limbTurn, LimbTurnUnit);
    gl.uniform1i(u.u_limbMove, LimbMoveUnit);
    groups.forEach(({ kind, bands }, s) => {
      const species = this.species[s];
      if (!kind?.own || !species)
        return;
      this.shade.Use(u, s);
      gl.bindVertexArray(kind.own.array);
      for (const band of bands) {
        if (band.nearest > ownReach)
          break;
        if (kind.own.pointedAt !== band.first) {
          this.bindInstances(species.instances, band.first);
          kind.own.pointedAt = band.first;
        }
        gl.drawElementsInstanced(gl.TRIANGLES, kind.own.count, gl.UNSIGNED_INT, 0, band.count);
        this.ForestDrawn[1]++;
      }
    });
    const f = this.forestUniforms;
    gl.useProgram(this.forestProgram);
    setCommon(f);
    gl.uniform1f(f.u_season, this.detailed?.season ?? 0.35);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.forestTrees);
    gl.uniform1i(f.u_trees, 1);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(f.u_copies, 0);
    // (Those that sway: carried by their limbs, as the wood is. The poses' samplers on units of their own, apart from the integer textures'.)
    gl.uniform1i(f.u_poseTurn, LimbTurnUnit);
    gl.uniform1i(f.u_poseMove, LimbMoveUnit);
    groups.forEach(({ kind, bands }, s) => {
      const species = this.species[s];
      if (!kind || !species || !bands.length)
        return;
      this.shade.Use(f, s);
      gl.uniform4fv(f.u_seasonKeys, kind.tree.SeasonKeys);
      gl.uniform1f(f.u_tint, kind.tree.Tint);
      // (No fewer than ForestFewest copies a tree, of them all.)
      const least = Math.min(1, ForestFewest / Math.max(1, kind.copies));
      for (const set of kind.sets) {
        gl.bindTexture(gl.TEXTURE_2D, set.copies);
        gl.uniform1f(f.u_fruit, set.fruit ? 1 : 0);
        const d = set.decode;
        gl.uniform4f(f.u_positionMin, d.positionMin[0], d.positionMin[1], d.positionMin[2], d.scale);
        const near = this.thinNear(d.leafSize, viewProjection, this.thinCoarser);
        gl.uniform2f(f.u_thin, near, least);
        gl.uniform4f(f.u_positionRange, d.positionRange[0], d.positionRange[1], d.positionRange[2], d.bendMax);
        gl.uniform2f(f.u_colorRange, d.colorRange[0], d.colorRange[1]);
        for (const band of bands) {
          // The copies the band's nearest tree keeps: the first so many, by rank.
          const keep = band.nearest <= near * ThinFadeEnd ? 1 : Math.max(least, (near * ThinFadeEnd / band.nearest) ** 2);
          let low = 0, end = set.ranks.length;
          while (low < end) {
            const middle = (low + end) >> 1;
            if (set.ranks[middle] < keep)
              low = middle + 1;
            else
              end = middle;
          }
          if (!low)
            break;   // (none of this template's from here on out)
          gl.uniform1i(f.u_copyCount, low);
          gl.uniform1i(f.u_firstTree, this.forestFirst[s] + band.first);
          gl.uniform1i(f.u_posed, band.posed ? 1 : 0);
          if (band.posed)
            this.SwayingTriangles += set.parts.reduce((sum, of) => sum + of.count / 3, 0) * low * band.posed;
          set.arrays.forEach((array, part) => {
            const of = set.parts[part];
            gl.bindVertexArray(array);
            gl.uniform3fv(f.u_templateMin, of.min);
            gl.uniform4fv(f.u_templateRange, of.range);
            gl.uniform2f(f.u_leaf, d.normalUp, of.leaf);
            gl.uniform3fv(f.u_through, of.through);
            gl.uniform4fv(f.u_under, of.under);
            gl.uniform1f(f.u_gloss, this.LeafGloss ? of.rough : 0);
            gl.uniform3f(f.u_crown, species.radius, kind.copies, 0.5 * Math.hypot(of.range[0], of.range[1], of.range[2]));
            gl.drawElementsInstanced(gl.TRIANGLES, of.count, of.indexType, 0, low * band.count);
            this.OtherTrianglesDrawn += of.count / 3 * low * band.count;
            this.ForestDrawn[1]++;
          });
          this.ForestDrawn[0] += low * band.count;
        }
      }
    });
  }
}

/**
 * Whether any of the sphere at `centre` (relative to the camera), `radius`
 * across, can be on screen: against the sides and near plane of the view
 * (camera-relative viewProjection; WebGL's clip depth is -w..w).
 */
/** A tree drawn whole's set of instances of a template, uploaded: a vertex array per part of the template and level, and its instances as a texture (see detailByIdVertexShader). */
/**
 * A kind's foliage for drawing every tree of it at once (see
 * forestTemplateVertexShader), made from `tree` (the kind whole): each set's
 * copies as a texture, in the order of their rank (`ranks`: so those kept
 * at a distance are the first so many), with a vertex array per part of its
 * template; and the tree's own meshes, a tree an instance.
 */
interface ForestKind {
  tree: DetailedTree;
  copies: number;
  sets: { copies: WebGLTexture, ranks: Float32Array, arrays: WebGLVertexArrayObject[], parts: TemplatePart[], fruit: boolean, decode: DetailedSetDecode }[];
  own: { array: WebGLVertexArrayObject, count: number, pointedAt: number, buffers: WebGLBuffer[] } | null;
}

interface DetailedSetBuffers {
  /** Per part, a vertex array (its coarsest level), its instances by the frame's leafIds. */
  arrays: WebGLVertexArrayObject[];
  /** Per part, its finer levels' vertex arrays (TemplatePart.finer), as `arrays`. */
  finer: { array: WebGLVertexArrayObject }[][];
  parts: (TemplatePart & { finer: TemplatePart[] })[];
  instances: number;
  /** Its instances, with DetailedTree.Sets' Carriers (see detailByIdVertexShader). */
  texture: WebGLTexture;
  /** Its instances' ranks (DetailedRank), by which the shader thins them: in each slot of `ranges`, least first. */
  ranks: Float32Array;
  /** See DetailedTree.Sets' Ranges. */
  ranges: Uint32Array;
  fruit: boolean;
  decode: DetailedSetDecode;
}

/** A template part's level, uploaded. */
type TemplateLevel = TemplatePart & { vertices: WebGLBuffer, indices: WebGLBuffer };

/** A template's part as uploaded: its indices' count and type, and what its vertices' integers decode by (DetailedTemplate's PositionMin; PositionRange and ColorMax). */
interface TemplatePart {
  count: number;
  indexType: number;
  min: number[];
  range: number[];
  /** DetailedTemplate's Through and Under. */
  through: number[];
  under: number[];
  /** DetailedTemplate's Rough. */
  rough: number;
  /** 1: leaves (DetailedTemplate's Leaf). */
  leaf: number;
  /** DetailedTemplate's Rows. */
  rows: number;
}

/** The screen's sides and near plane from a view-projection matrix (each a unit normal and offset, pointing in), for testing many spheres: see SphereInside. */
function ScreenPlanes(m: ReadonlyMat4, planes = new Float64Array(20)) {
  // Each plane from the matrix's rows: w + x, w - x, w + y, w - y, w + z.
  for (let k = 0; k < 5; k++) {
    const row = k >> 1, sign = k === 4 || !(k & 1) ? 1 : -1;
    const a = m[3] + sign * m[row], b = m[7] + sign * m[4 + row], c = m[11] + sign * m[8 + row], d = m[15] + sign * m[12 + row], length = Math.hypot(a, b, c);
    planes[k * 4] = a / length;
    planes[k * 4 + 1] = b / length;
    planes[k * 4 + 2] = c / length;
    planes[k * 4 + 3] = d / length;
  }
  return planes;
}

/** Whether any of a sphere is inside ScreenPlanes' planes. */
function SphereInside(planes: Float64Array, centre: readonly number[], radius: number) {
  for (let k = 0; k < 20; k += 4)
    if (planes[k] * centre[0] + planes[k + 1] * centre[1] + planes[k + 2] * centre[2] + planes[k + 3] < -radius)
      return false;
  return true;
}

/** Which tree this is (where it stands, to the decimetre: the same however often the trees round the player are placed again). */
function TreeKey(tree: { base: ArrayLike<number> }) {
  return `${Math.round(tree.base[0] * 10)} ${Math.round(tree.base[1] * 10)} ${Math.round(tree.base[2] * 10)}`;
}

/** A tree's tubes on the GPU (see uploadDetailed): its rings' texture, its segments' and tips' instances (each a vertex array), the runs of each order and part (DetailedTree's), and how its trunk and limbs are drawn. */
interface TubeBuffers {
  rings: WebGLTexture;
  segments: { array: WebGLVertexArrayObject, instances: WebGLBuffer };
  tips: { array: WebGLVertexArrayObject, instances: WebGLBuffer };
  segmentRanges: Uint32Array;
  tipRanges: Uint32Array;
  /** Each segment's and tip's radius (each order and part's thickest first: see DetailedTree.TubeSegments). */
  segmentRadii: Float32Array;
  tipRadii: Float32Array;
  radii: Float32Array;
  trunkOrders: number;
  profileSides: number;
  rib: number[];
  pad: number[];
}

/** Per side count (TubeSides), the runs (first, count, ...) of a tree's tube segments, and of its tips, drawn with it this frame. */
interface TubeRuns {
  segments: number[][];
  tips: number[][];
}

/** A tree's finer branches (its tubes but for the trunk and limbs' run) as tubes of their own, thickest first: for drawing them with no pictures (see NearTrees.woodTubes). */
function TwigTubes(tree: TreeTubes): TreeTubes {
  const sorted = (rings: Uint32Array, runs: Uint32Array) => {
    const all: { ring: number, radius: number }[] = [];
    for (let r = 2; r + 1 < runs.length; r += 2)
      for (let k = runs[r]; k < runs[r] + runs[r + 1]; k++)
        all.push({ ring: rings[k], radius: tree.TubeRings[(rings[k] & 0x7fffffff) * TubeTexels * 4 + 3] });
    all.sort((a, b) => b.radius - a.radius);
    return { rings: Uint32Array.from(all, (piece) => piece.ring), radii: Float32Array.from(all, (piece) => piece.radius) };
  };
  const segments = sorted(tree.TubeSegments, tree.SegmentRuns), tips = sorted(tree.TubeTips, tree.TipRuns);
  return {
    ...tree, TubeSegments: segments.rings, TubeTips: tips.rings, SegmentRuns: Uint32Array.of(0, segments.rings.length), TipRuns: Uint32Array.of(0, tips.rings.length),
    WoodSides: TwigSides, TrunkPieces: [0, 0], LimbPieces: [segments.rings.length, tips.rings.length], WoodRadii: [segments.radii, tips.radii],
  };
}

/** Trees of a kind about as far off (see WoodBandNear): `count` of its instances from `first`, the largest's size, and the sides and the segments and tips their trunks and limbs are drawn with. */
interface WoodBand {
  band: number;
  first: number;
  count: number;
  /** How many of them sway in the wind (a slot among the limbs' poses each). */
  posed: number;
  /** How near its nearest tree's crown is, metres. */
  near: number;
  size: number;
  sides: number;
  pieces: [number, number];
  /** Its segments' and tips' pieces in runs, each with the sides its limbs need. */
  groups: { sides: number, first: number, count: number }[][];
  /** With no pictures: the same for its finer branches. */
  twigs?: { sides: number, pieces: [number, number], groups: { sides: number, first: number, count: number }[][] };
}

/** A kind of tree's trunk and limbs for drawing near trees (see NearTrees.woodTubes): its rings, and its segments' and tips' pieces. */
interface WoodTubes {
  rings: WebGLTexture;
  parts: {
    pieces: WebGLTexture;
    count: number;
    /** Of them, the trunk's own (first), the trunk's and limbs' (TreeTubes' LimbPieces), and each one's radius (TreeTubes' TrunkPieces and WoodRadii). */
    trunk: number;
    limbs: number;
    radii: Float32Array;
    /** Per number of sides (TubeSides up to `sides`): its vertex array, every piece's grid's indices one after the other, and the tree its instances are pointed at from. */
    grids: { sides: number, array: WebGLVertexArrayObject, indices: WebGLBuffer, pieceVertices: number, pieceIndices: number, indexType: number, pointedAt: number }[];
  }[];
  /** The most sides they're drawn with (TreeTubes.WoodSides). */
  sides: number;
  rib: number[];
  pad: number[];
}

/** Adds the run of `count` from `first` to `runs` (pairs of first and count), joined to the last where it follows on. */
function addRun(runs: number[], first: number, count: number) {
  if (runs.length && runs[runs.length - 2] + runs[runs.length - 1] === first)
    runs[runs.length - 1] += count;
  else
    runs.push(first, count);
}

/**
 * The sides a tube `radius` metres round needs where a pixel is `across`
 * metres (no more than `most`): a ribbon narrower than RibbonPixels (with
 * `ribbons`), else the fewest of TubeSides whose flats are within half a
 * pixel of round.
 */
function TubeSidesFor(radius: number, across: number, most: number, ribbons: boolean) {
  if (ribbons && radius * 2 < across * RibbonPixels)
    return 2;
  return TubeSides.find((n) => n > 2 && (n >= most || radius * (1 - Math.cos(Math.PI / n)) < across * 0.5)) ?? most;
}

/**
 * The pieces from `first` to `end` (thickest first: their `radii`, times
 * `size`) into `into`'s runs by the sides each needs (TubeSidesFor): as
 * many runs as side counts among them, each found by halving.
 */
function splitBySides(into: number[][], first: number, end: number, radii: Float32Array, size: number, across: number, most: number, ribbons: boolean) {
  let start = first;
  while (start < end) {
    const sides = TubeSidesFor(radii[start] * size, across, most, ribbons);
    let low = start + 1, high = end;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (TubeSidesFor(radii[middle] * size, across, most, ribbons) >= sides)
        low = middle + 1;
      else
        high = middle;
    }
    addRun(into[TubeSides.indexOf(sides)], start, low - start);
    start = low;
  }
}
