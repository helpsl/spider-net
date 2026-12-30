/** Messages between the game and TreeWorker. */
import type { TreeWind } from "./Wind";
import type { ParamsPatch } from "../../verdant/package/Verdant";
import type { Plant } from "../../verdant/VerdantGenerator";
import type { PlantName } from "../../verdant/Plants";

export interface TreeSpecies {
  /** The plant to start from (Plants), and settings on top (lighter: see TreeCards). */
  preset: PlantName;
  settings: ParamsPatch;
  /**
   * Leaves (and needle clusters) scaled up by this about where they're
   * attached, so the crown fills in at picture size: a few pixels a leaf
   * would otherwise mostly fall between pixels, and the crown look bare.
   */
  leafScale: number;
  /** All its colours times this (a pale species can stand out too much from afar). */
  tint: number;
  /** Branch orders kept as real geometry close up (0 the trunk, 1 its limbs...); the rest goes into the leaf clusters' pictures. */
  trunkOrders: number;
  /** How thick it stands where it thrives, 0..1 of the woods' grid (Woods): 1 a closed wood, less for trees and scrub that stand apart. */
  density: number;
}

/**
 * Trees grown and drawn at once: the species that grow round the player
 * (TreeCards: of all there are, Flora), one tree of each, each in a slot
 * (its pictures' place in the atlases, and its number in a placement).
 * More costs memory (the pictures) more than time.
 */
export const Slots = 12;

/**
 * The stand: which tree stands in each cell round the player, for the
 * terrain to shade the ground under it (TerrainRenderer's treeShade; NearTrees keeps it), out
 * to StandReach metres (how far it draws each tree's own shadow, and the
 * longest of them): a texel a cell, StandCells across and wrapping (well
 * past the blocks kept), the tree's slot + 1 (0: none) and its size over
 * StandSizeMost.
 */
export const StandReach = 320, StandCells = 256, StandSizeMost = 1.5;


/**
 * Messages to TreeWorker: a tree as it's grown by Verdant
 * (VerdantGenerator), for a slot (in place of the one that was there, if
 * any; the slots fill from the first, none left empty between), with how
 * its species is prepared; then (as often as wanted) the trees as they
 * are in a season (0..1, DayNight.Season), for the pictures; or (for
 * Settings.TreeDistance3D) the trees whole, as Verdant's instances, in a
 * season (see DetailedReply). Every slot's, or one's (`only`), so a tree
 * can be shown as soon as it's grown.
 */
export type TreeRequest = { plant: Plant, index: number, species: TreeSpecies } | { season: number, only?: number } | { detailedSeason: number, only?: number };

/**
 * One tree as it is in a season: its own meshes (meshed leaves, stalks,
 * fruit copied in...), interleaved (TreeFloatsPerVertex each), and its
 * copies of Verdant's templates (leaves, needle shoots, twig clusters:
 * Sets), drawn instanced (TreeInstanceGLSL), not copied into it; its wood
 * as Verdant's tubes (TreeTubes), built on the GPU; its size; and, for
 * drawing it close up (NearTrees), its own triangles, copies and tube
 * segments sorted into clusters of leaves and fine twigs, its trunk and
 * limbs (the tubes' first run) apart.
 */
export interface TreeMesh extends TreeTubes {
  Vertices: Float32Array;
  Indices: Uint32Array;
  /** Its copies of each template part there in the season. */
  Sets: TreeSet[];
  /**
   * The shadow its leaves (and the twig clusters they grow in) cast seen
   * from any side, on average, square metres (TreeWorker's TemplateShadow):
   * all it grows, whatever the season. For the light through its crown to
   * the ground (NearTrees.Stand).
   */
  CrownArea: number;
  /** Its leaves' material: the light through a leaf (each of red, green, blue), and its underside's albedo over its upper side's (w: 1 where leaves have two sides). */
  LeafThrough: [number, number, number];
  LeafUnder: [number, number, number, number];
  /** The leaves' roughness (their material's), for their gloss. */
  LeafRough: number;
  /** Height of its top above its base, and how far its widest part spreads from the trunk, metres. */
  Height: number;
  Radius: number;
  /** The box round all of it in its own frame (y up), at its fullest all year: min x, y, z, then max. */
  Box: [number, number, number, number, number, number];
  /** Per cluster, ClusterFloats: centre (3), radius, outward (x, z: from the trunk), first index, index count (of its own triangles), the limb's sway point that carries it in the wind + 1 (0: none; see Wind.ts). */
  Clusters: Float32Array;
}

/**
 * A tree's wood as Verdant's tubes, for the GPU to build (Tubes.ts:
 * TubeVertexGLSL): its rings (DecodeTubes), its segments' and tips'
 * instances (each a ring: see TubeVertexGLSL), in runs (first, count, ...):
 * the trunk and limbs (TreeSpecies.trunkOrders, and the finer branches' thick stretches: TreeWorker's BranchRadius) first, then each cluster's
 * finer branches (in Clusters' order).
 */
export interface TreeTubes {
  TubeRings: Float32Array;
  TubeSegments: Uint32Array;
  TubeTips: Uint32Array;
  SegmentRuns: Uint32Array;
  TipRuns: Uint32Array;
  /** Sides the trunk and limbs are drawn with (seen from tens of metres: 8, or up to 16 for a profiled trunk's buttresses or ribs, see ProfileSides); finer branches have TwigSides. */
  WoodSides: number;
  /** The cross-section's uniforms (see CrossSection). */
  Rib: [number, number, number, number];
  Pad: [number, number, number];
  /**
   * The trunk and limbs' run in order: the trunk's own segments and tips
   * (this many of each) first, then the limbs' thickest first, so a tree
   * far off is drawn without the limbs too thin to see (NearTrees).
   */
  TrunkPieces: [number, number];
  /**
   * Of that run, the trunk's and limbs' pieces (TreeSpecies.trunkOrders):
   * after them the finer branches' thick stretches, thickest first too,
   * which the near trees' triangle cap leaves out sooner (NearTrees).
   */
  LimbPieces: [number, number];
  /** Each of that run's segments' and tips' radius, metres at the tree's size 1. */
  WoodRadii: [Float32Array, Float32Array];
}

/** Sides the finer branches are drawn with in pictures (the cards' and the clusters': a few pixels across at most). */
export const TwigSides = 4;

/** A tree's copies of a template's part (TreeTemplate), TreeInstanceFloats each, sorted by cluster. */
export interface TreeSet {
  Template: string;
  /** Whether the part is leaf (its material: lit as leaves are, with an underside), and how far its normals are turned up (Verdant's normalUp). */
  Leaf: boolean;
  NormalUp: number;
  Instances: Float32Array;
  /** Per cluster (in Clusters' order): its copies' first, count. */
  Runs: Uint32Array;
  /** Wood's: how far its widest copy reaches from where it grows (m); a set whose copies are all
   * under half a pixel in a picture isn't drawn into it (SubPixel; Verdant's buds and leaf scars).
   * Infinity for leaves, flowers and fruit, never left out for being small. */
  Reach: number;
}

/**
 * The reach (TreeSet.Reach) under which a set of wood is left out of a picture framed `half`
 * metres either side of its middle, `pixels` across: its copies under half a pixel wide.
 * (Not leaves, flowers or fruit, whose Reach is Infinity: each is under a pixel at a
 * distance, and the crown's cover and colour are theirs.)
 */
export function SubPixel(half: number, pixels: number) {
  return 0.25 * 2 * half / pixels;
}

/** A template's part (its coarsest level) as it looks in a season, TreeFloatsPerVertex a vertex, for every tree that uses it. */
export interface TreeTemplate {
  Id: string;
  Vertices: Float32Array;
  Indices: Uint32Array;
}

/**
 * Floats per copy (TreeSet.Instances), as TreeInstanceGLSL reads them:
 * where it is, its colour multiplier; its axes (times its size) and ambient
 * occlusion, Verdant's bend's direction (x, y); its curvature, the
 * species' tint, unused (2).
 */
export const TreeInstanceFloats = 20;

/**
 * Verdant's bend (its bendLeafVertex): the centre line turns towards
 * (b.x, b.y, 0) by b.z radians per unit along +z, a circular arc.
 */
export const BendGLSL = `
vec3 bend(vec3 p, vec3 b) {
  if (b.z < 1e-6)
    return p;
  float ph = b.z * p.z, c = cos(ph), s = sin(ph);
  float h = p.x * b.x + p.y * b.y;
  vec2 r = p.xy - h * b.xy;
  return vec3(r + ((1.0 - c) / b.z + h * c) * b.xy, s / b.z - h * s);
}
`;

/**
 * A tree's vertex (position, colour, ambient occlusion: TreeFloatsPerVertex),
 * placed: as it is in the own meshes, or (u_instanced) a template's,
 * placed, bent and coloured by its copy (TreeInstanceFloats, at locations
 * 3 to 7: see BindTreeInstances), as Verdant places them.
 */
export const TreeInstanceGLSL = `
layout (location = 3) in vec4 i_place;
layout (location = 4) in vec4 i_x;
layout (location = 5) in vec4 i_y;
layout (location = 6) in vec4 i_z;
layout (location = 7) in vec4 i_more;
uniform bool u_instanced;
${BendGLSL}
void treeVertex(vec3 p, vec3 colour, float ao, out vec3 position, out vec3 outColour, out float outAo) {
  if (!u_instanced) {
    position = p; outColour = colour; outAo = ao;
    return;
  }
  vec3 q = bend(p, vec3(i_y.w, i_z.w, i_more.x));
  position = i_place.xyz + i_x.xyz * q.x + i_y.xyz * q.y + i_z.xyz * q.z;
  outColour = min(colour * i_place.w, vec3(1.0)) * i_more.y;
  outAo = ao * i_x.w;
}
`;

/** Points locations 3 to 7 (TreeInstanceGLSL) at `buffer`'s copies from `first`, one a copy, in the bound vertex array. */
export function BindTreeInstances(gl: WebGL2RenderingContext, buffer: WebGLBuffer, first = 0) {
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  for (let k = 0; k < 5; k++) {
    gl.enableVertexAttribArray(3 + k);
    gl.vertexAttribPointer(3 + k, 4, gl.FLOAT, false, TreeInstanceFloats * 4, (first * TreeInstanceFloats + k * 4) * 4);
    gl.vertexAttribDivisor(3 + k, 1);
  }
}

export const ClusterFloats = 9;

/** Most clusters of leaves per tree, for drawing it close up (see NearTrees). */
export const MaxClusters = 22;

export interface TreeReply {
  /** The season asked for. */
  season: number;
  /** The tree asked for alone (its index), if one was: `trees` is just it. */
  only?: number;
  /** The template parts the trees' Sets use, each once. */
  templates: TreeTemplate[];
  trees: TreeMesh[];
}

/** Position 3, colour 3, ambient occlusion 1: all the cards' pictures need (they're lit when drawn). */
export const TreeFloatsPerVertex = 7;

/**
 * A tree whole, for drawing it close up in 3D (Settings.TreeDistance3D), as
 * Verdant keeps it: its own meshes (the wood, and any leaves, stalks and
 * cones meshed rather than instanced), and its instances of shared
 * templates (leaves, needle shoots, twig clusters, flowers, fruit), in a
 * season. A template is drawn once for each of its instances, not copied
 * into the tree: a pine's twig cluster is held once, not thousands of times.
 */
/**
 * The sun's shadow within a tree (SunShade): its box cut into ShadeCells
 * cells each way, and the light left in each worked out for the sun as it
 * stands from a tree turned each of ShadeBuckets ways (ShadeTiles a side:
 * a tree is lit as the nearest's).
 */
export const ShadeCells = 24, ShadeTiles = 4, ShadeBuckets = ShadeTiles * ShadeTiles;

/**
 * What a tree has in the way of the sun: the box its cells fill (in its
 * own frame, before its size: its least corner and its size), and in each
 * cell (x, then y, then z) the area its leaves and wood there show to a
 * ray from any side, on average, square metres.
 */
export interface TreeShade {
  Min: [number, number, number];
  Size: [number, number, number];
  Area: Float32Array;
}

export interface DetailedTree {
  /** The tree's own meshes (meshed leaves and stalks: its wood is its tubes), TreeFloatsPerVertex a vertex, as they are in the season (only what's there). */
  Vertices: Float32Array;
  Indices: Uint32Array;
  /**
   * For each of their vertices, the sway point that carries it in the wind + 1 (0: none), and the trunk's or limb's
   * (a tree drawn without its twigs swaying): a piece of a mesh rides the wood it grows from (TreeWorker's MeshTubePoints).
   */
  Carriers: Uint16Array;
  LimbCarriers: Uint16Array;
  /**
   * The indices by branch order, coarsest first: the first OrderCounts[k]
   * are the trunk and branches to order k (with the other parts of the own
   * meshes), so a tree further off can leave out its finest twigs.
   */
  OrderCounts: number[];
  /**
   * The parts of its crown its wood (tubes) and own meshes' triangles are
   * sorted into (DetailedChunks; within each order), as Chunks: so parts
   * off screen, and twigs further off, can be left out.
   */
  WoodChunks: Float32Array;
  /** Where each order's triangles in each part start (orders x DetailedChunks + 1), in indices. */
  WoodRanges: Uint32Array;
  /** Its instances, a set per template: DetailedInstanceBytes each (only those there in the season), with their decode (DetailedSetDecode). */
  Sets: {
    Template: string, Instances: Uint8Array, Count: number, Decode: DetailedSetDecode,
    /** For each instance (in their order), the sway point that carries it in the wind + 1 (Wind.ts; 0: none). */
    Carriers: Uint16Array,
    /** As Carriers, of the trunk's and limbs' points alone: the limb that carries it + 1 (a tree drawn without its twigs swaying). */
    LimbCarriers: Uint16Array,
    /**
     * Where its instances of each band and part of the crown start
     * (ThinBands.length x LeafChunks + 1): sorted by band, then by
     * part (LeafChunks), so each is a run, and runs next to each other
     * can be drawn together.
     */
    Ranges: Uint32Array,
  }[];
  /**
   * The parts of its crown its instances are sorted into (LeafChunks):
   * each a sphere round them (in the tree's frame, before its size: centre,
   * radius; radius -1 for none), with room for them grown when thinned.
   */
  Chunks: Float32Array;
  /** How far each of those parts' instances are from its centre at most (without their own reach): what its nearest point is judged by. */
  ChunkSpread: Float32Array;
  /**
   * The picture cluster (its place in TreeMesh.Clusters) each of those parts'
   * leaves are in (NoCluster: none), ChunksACluster parts a cluster; and
   * what else is in the clusters' pictures, each cluster's a run, MaxClusters + 1
   * where each starts: the own meshes' triangles (ClusterIndices, again, in
   * indices), and the finer branches' segments and tips (after the others
   * in TubeSegments and TubeTips, thickest first in each). So the clusters
   * nearest the camera can be drawn in 3D in place of their pictures.
   */
  ChunkClusters: Uint8Array;
  ClusterIndices: Uint32Array;
  ClusterIndexRanges: Uint32Array;
  ClusterSegmentRanges: Uint32Array;
  ClusterTipRanges: Uint32Array;
  /** What it has to stop the sun with (see ShadeCells): for the sun's shadow among its leaves (SunShade). */
  Shade: TreeShade;
  /** Verdant's seasonKeys (for the templates' colours). */
  SeasonKeys: number[];
  /** All its colours times this (TreeSpecies.tint: its own meshes' already are). */
  Tint: number;
  /**
   * Its wood, as Verdant's tubes (Tubes.ts: the rings, TubeTexels texels
   * each, TubeRowRings a row). Segments: each one's first ring (the next
   * ring is its other end); tips: a tube's last ring (RoundTip set: a round
   * end). Each sorted by order, then by part of the crown (DetailedChunks,
   * with where each starts: orders x DetailedChunks + 1), then thickest
   * first; each order and part's thickest radius; and each segment's and
   * tip's radius (in their order).
   */
  TubeRings: Float32Array;
  /** Its rig for the wind (Wind.ts; without what only the worker uses), or null: it has none. */
  Wind: Omit<TreeWind, 'Carrier' | 'LimbCarrier'> | null;
  TubeSegments: Uint32Array;
  TubeRanges: Uint32Array;
  TubeTips: Uint32Array;
  TipRanges: Uint32Array;
  TubeRadii: Float32Array;
  SegmentRadii: Float32Array;
  TipRadii: Float32Array;
  /** Orders up to this (TreeSpecies.trunkOrders: the trunk and limbs) are drawn with the same sides all along (no seams), at least ProfileSides. */
  TrunkOrders: number;
  ProfileSides: number;
  /** The cross-section's uniforms (see CrossSection). */
  Rib: [number, number, number, number];
  Pad: [number, number, number];
}

/**
 * Bytes per instance in DetailedTree.Sets: Verdant's own (package/Verdant.d.ts
 * InstanceSet), drawn as they are, except where they're the game's:
 *
 * | bytes | type | meaning |
 * |---|---|---|
 * | 0..5   | unorm16 × 3 | where it is (the crop's bend included): DetailedSetDecode.positionMin + value × positionRange |
 * | 6..7   | float16 | scale (Verdant's) |
 * | 8..15  | snorm16 × 4 | rotation, a unit quaternion (Verdant's) |
 * | 16     | unorm8 | ambient occlusion (Verdant's) |
 * | 17     | unorm8 | colour multiplier over DetailedSetDecode.colorRange (Verdant's) |
 * | 18     | unorm8 | size in the season (0..1, from where it's attached; times DetailedSetDecode.scale) |
 * | 19     | unorm8 | ripeness (fruit) |
 * | 20..21 | snorm8 × 2 | Verdant's bend: its direction |
 * | 22..23 | unorm16 | Verdant's bend: its curvature × DetailedSetDecode.bendMax |
 */
export const DetailedInstanceBytes = 24;

/** How a set's instances (DetailedInstanceBytes) decode. */
export interface DetailedSetDecode {
  positionMin: [number, number, number];
  positionRange: [number, number, number];
  colorRange: [number, number];
  /** Sizes times this (TreeSpecies.leafScale for leaves and needles; else 1). */
  scale: number;
  bendMax: number;
  /** Verdant's InstanceSet.normalUp: how far the normals lean to the tree's up, for shading. */
  normalUp: number;
  /** How long one of its leaves (or needles, or what it holds) is, metres on a tree of size 1: what it's thinned by, as it is that many pixels on screen (a template of blades: Verdant's Template.lodSize, one leaf's length; any other, a shoot of needles say: how far it reaches; times its instances' mean scale). */
  leafSize: number;
}

/**
 * A template, once for every tree that uses it (by Verdant's id), as it
 * stands in the season asked for: each part at its coarsest level of
 * detail, without what isn't there then (by its vertices' own timelines: a
 * twig cluster's leaves come and go one by one), DetailedTemplateBytes a
 * vertex.
 */
export interface DetailedTemplate {
  Id: string;
  /** Fruit colour by ripeness (color to color2); the rest by the season (spring, summer, autumn). */
  Fruit: boolean;
  Parts: {
    Vertices: Uint8Array;
    Indices: Uint16Array | Uint32Array;
    /** Positions are PositionMin + code / 65535 x PositionRange; colours code / 255 x ColorMax. */
    PositionMin: [number, number, number];
    PositionRange: [number, number, number];
    ColorMax: number;
    /** The light on its other side that comes through it, each of red, green and blue (linear: the leaves' material's diffuse transmission, its factor times its colour; 0: wood, flowers and fruit). */
    Through: [number, number, number];
    /** Leaves seen from below: the albedo there over the upper side's (linear; Plant.leafUnder), and 1 where the part has an underside (a leaf's two-sided sheet), else 0. */
    Under: [number, number, number, number];
    /** Leaves: the material's roughness, for the gloss of the cuticle (0: not leaves, none drawn). */
    Rough: number;
    /** Leaves (the part's material), each drawn with its own chlorophyll. */
    Leaf: boolean;
    /** Rows of the blade's grid at this level (Verdant's Template.lodRows; Infinity: all of them, or not a template of blades). */
    Rows: number;
    /** A template of blades: its finer levels, finest first, for where its leaves are big on screen (as Verdant's viewer picks a level: NearTrees' BladeLevelPixels). */
    Finer: { Vertices: Uint8Array, Indices: Uint16Array | Uint32Array, PositionMin: [number, number, number], PositionRange: [number, number, number], ColorMax: number, Through: [number, number, number], Under: [number, number, number, number], Rough: number, Leaf: boolean, Rows: number }[];
  }[];
}

/**
 * Bytes per template vertex, all integers (a phone's GPU reads vertices a
 * third the size faster; as Verdant's own TemplateMesh): position 3 x 16
 * bits and ambient occlusion 16 bits (code / 65535), then colours 3 x 4
 * bytes (spring, summer, autumn; or unripe, ripe, ripe for fruit; the
 * fourth bytes of the first two the normal, see TreeWorker's DetailedTemplateOf). Whole vectors of four on 4-byte boundaries,
 * as the instances' (see NearTrees.instanceAttributes).
 */
export const DetailedTemplateBytes = 20;

export interface DetailedReply {
  /** The season asked for. */
  detailedSeason: number;
  /** Asked for one tree alone (its index): `trees` is just that one. */
  only?: number;
  trees: DetailedTree[];
  /** Every template the trees use. */
  templates: DetailedTemplate[];
}

/**
 * Within Settings.TreeDistance3D metres of the player, trees are drawn in 3D
 * (NearTrees) instead of as cards (TreeCards). Each tree switches at its own
 * distance across the last fifth of that (NearFade; by its `order`), whole:
 * a card beyond it, 3D within. Crossfading both (each partly covered) left
 * every tree in the band half see-through, which the GPU shows as dots or
 * stripes; the two look alike, so switching outright barely shows.
 */
export const NearSwitch = (order: number, [start, end]: [number, number]) => start + (end - start) * order;

/**
 * A tree drawn whole is split into this many parts of its crown (its
 * instances sorted by them: DetailedTree.Chunks, and each set's Ranges),
 * so parts of it off screen can be left out (NearTrees).
 */
export const DetailedChunks = 16;
/**
 * And its leaves and the like (the templates' instances) into this many, of
 * as many each: small enough that a part's nearest point tells how big its
 * leaves are on screen (NearTrees picks their level of detail and how many
 * are drawn by it; with the camera inside the crown, a sixteenth of it
 * round the camera was all drawn at the finest).
 */
export const LeafChunks = 256;
/**
 * Of LeafChunks, how many each picture cluster's leaves are split into (a
 * power of two: the first MaxClusters blocks of them, one a cluster, then
 * a block of those in none), and DetailedTree.ChunkClusters' value for none.
 */
export const ChunksACluster = 8, NoCluster = 255;

/**
 * Instances further off are thinned out (NearTrees: each kept with the
 * chance DetailedRank says, the rest grown to make up their area). They're
 * sorted into bands by their rank, under these upper bounds, so a part of
 * the crown far enough off can leave out the bands above what it keeps:
 * thinned to the first then, at most (an eighth).
 */
export const ThinBands = [1 / 64, 1 / 32, 1 / 16, 1 / 8, 1 / 4, 1 / 2, 1];

/** Grown by at most this much when thinned (to make up for those left out: the square root of 1 / ThinBands[0]). */
export const ThinGrowth = 8;

/**
 * An instance's rank, 0 to 1, from where it is (its position's three
 * 16-bit codes in DetailedInstanceBytes): random, but always the same.
 * The same in the shader (DetailedRankGLSL).
 */
export function DetailedRank(x: number, y: number, z: number) {
  let h = (Math.imul(x, 0x9E3779B1) ^ Math.imul(y, 0x85EBCA77) ^ Math.imul(z, 0xC2B2AE3D)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2C1B3C6D);
  h = Math.imul(h ^ (h >>> 12), 0x297A2D39);
  h = (h ^ (h >>> 15)) >>> 0;
  return (h >>> 8) / 16777216;
}

export const DetailedRankGLSL = `
float detailedRank(uvec3 p) {
  uint h = p.x * 0x9E3779B1u ^ p.y * 0x85EBCA77u ^ p.z * 0xC2B2AE3Du;
  h = (h ^ (h >> 15u)) * 0x2C1B3C6Du;
  h = (h ^ (h >> 12u)) * 0x297A2D39u;
  h = h ^ (h >> 15u);
  return float(h >> 8u) / 16777216.0;
}
`;
