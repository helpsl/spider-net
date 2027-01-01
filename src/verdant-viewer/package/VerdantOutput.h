// Generated from api/PlantOutput.vdef by verdant-gen. Do not modify: edit the definition
// and rebuild.
//
// What the library returns: each call's output is one block of bytes, a record at its root
// and everything it holds after it, found by offsets from the block's start (no pointers),
// so the block can be copied, sent to another thread or saved as it is (the library holds it
// in parts of PART_BYTES, which the host joins: VerdantOutputPart)
// (docs/definitions.md: how a record is laid out). C reads it through the structs and
// accessors of VerdantOutput.h, TypeScript through PlantOutput.mjs's readers, which give
// these records as objects and their arrays as views of the block.
//
// Units: metres and radians, in the plant's own frame, +Y up.
#pragma once

#include <stddef.h>
#include <stdint.h>

#ifndef VERDANT_BLOCK_TYPES
#define VERDANT_BLOCK_TYPES
/* A block's start: its size in bytes and its root record's offset. Every offset counts
 * from the block's start, and 0 is never data: an offset of 0 is absent. */
typedef struct VerdantBlock {
  uint32_t byteCount;
  uint32_t root;
} VerdantBlock;
/* count elements from offset */
typedef struct VerdantList {
  uint32_t offset;
  uint32_t count;
} VerdantList;
/* length bytes of UTF-8 from offset, not zero-terminated */
typedef struct VerdantString {
  uint32_t offset;
  uint32_t length;
} VerdantString;
/* count triangle indices from offset, width bytes each (2 or 4) */
typedef struct VerdantIndex {
  uint32_t offset;
  uint32_t count;
  uint32_t width;
} VerdantIndex;
static inline const void* VerdantBlockData(const void* block, uint32_t offset) { return offset ? (const uint8_t*)block + offset : NULL; }
#if defined(__cplusplus)
#define VERDANT_LAYOUT(condition) static_assert(condition, #condition)
#elif defined(__STDC_VERSION__) && __STDC_VERSION__ >= 201112L
#define VERDANT_LAYOUT(condition) _Static_assert(condition, #condition)
#else
#define VERDANT_LAYOUT(condition)
#endif
#endif

#ifdef __cplusplus
extern "C" {
#endif

/* material.leafSori's values. */
typedef enum VerdantSori {
  VerdantSoriNone = 0,
  VerdantSoriDots = 1,
  VerdantSoriLines = 2
} VerdantSori;

/* material.leafVenation's values. */
typedef enum VerdantVenation {
  VerdantVenationNone = 0,
  VerdantVenationPinnate = 1,
  VerdantVenationParallel = 2,
  VerdantVenationDichotomous = 3
} VerdantVenation;

/* 'flower' is also every other reproductive or storage organ that is not a fruit to
 * pick: a spathe, a capitulum's disc, a terminal bud, a tuber. */
typedef enum VerdantTemplateKind {
  VerdantTemplateKindLeaf = 0,
  VerdantTemplateKindNeedles = 1,
  VerdantTemplateKindCluster = 2,
  VerdantTemplateKindFlower = 3,
  VerdantTemplateKindFruit = 4
} VerdantTemplateKind;

/* fruitSkin and petals: a flower or fruit template's surfaces with a pattern
 * (PlantMaterials.fruitSkin, petals), split from its reproductive part. */
typedef enum VerdantPartMaterial {
  VerdantPartMaterialWood = 0,
  VerdantPartMaterialLeaves = 1,
  VerdantPartMaterialReproductive = 2,
  VerdantPartMaterialFruitSkin = 3,
  VerdantPartMaterialPetals = 4
} VerdantPartMaterial;

typedef enum VerdantLodKind {
  VerdantLodKindRows = 0,
  VerdantLodKindNeedles = 1,
  VerdantLodKindHull = 2,
  VerdantLodKindNone = 3,
  VerdantLodKindDistance = 4
} VerdantLodKind;

typedef enum VerdantTimelineKind {
  VerdantTimelineKindOrgan = 0,
  VerdantTimelineKindFruit = 1
} VerdantTimelineKind;

typedef enum VerdantMaterialName {
  VerdantMaterialNameWood = 0,
  VerdantMaterialNameLeaves = 1,
  VerdantMaterialNameReproductive = 2,
  VerdantMaterialNameSupport = 3,
  VerdantMaterialNameFruitSkin = 4,
  VerdantMaterialNamePetals = 5
} VerdantMaterialName;

typedef enum VerdantAlphaMode {
  VerdantAlphaModeOPAQUE = 0,
  VerdantAlphaModeMASK = 1
} VerdantAlphaMode;

/* wood.barkPattern's values. */
typedef enum VerdantBarkPattern {
  VerdantBarkPatternSmooth = 0,
  VerdantBarkPatternFurrowed = 1,
  VerdantBarkPatternPlated = 2,
  VerdantBarkPatternScaly = 3,
  VerdantBarkPatternPeelingPapery = 4,
  VerdantBarkPatternExfoliatingPatches = 5,
  VerdantBarkPatternFibrous = 6,
  VerdantBarkPatternLenticellate = 7,
  VerdantBarkPatternRingScarred = 8,
  VerdantBarkPatternLeafBases = 9
} VerdantBarkPattern;

typedef enum VerdantColliderType {
  VerdantColliderTypeCapsule = 0,
  VerdantColliderTypeCylinder = 1
} VerdantColliderType;

/* Parametric organs (API 12): mesh foliage that changes with the plant's age (a
 * rosette's blades), output as each organ's inputs as exact functions of the growth time
 * instead of as a mesh. At growth time t (years) the age fraction is
 * x = clamp(t / years, 0.08, 1); each input given as a pair [a, b] is a + b x; evaluated
 * (docs/parametric-organs.md: the walk along the blade, its rows and columns) an organ is
 * vertex for vertex the blade a build at that age makes (positions, normals, colours,
 * uvs). So a viewer plays the foliage's growth back from one build, without rebuilding.
 * A build's own age is PlantOutput.age.
 *
 * Each organ is a grid of (rows + 1) × cols vertices, row s (0 at the base) and column c
 * (0..cols-1, side to side): vertex s × cols + c; each cell (s, c) two triangles
 * (a, a + 1, b), (a + 1, b + 1, b) with a = s × cols + c, b = a + cols (cells of no area,
 * the blade's ends, may be left out). Material `leaves`, wind and order as MeshStream's.
 *
 * `organs`: organCount × VerdantConstants.ORGAN_STRIDE (44) floats: base [a 0..2, b 3..5];
 * dir 6..8, side 9..11 (unit: the blade's way out at its base, and its side); length
 * [a 12, b 13]; aspect 14 (width / length); arch 15; camber 16; ruffle 17; petiole
 * fraction 18; tint 19; wind 20..22 (sway, flutter, phase); light 23 (AO = clamp(light,
 * 0.22, 1)); ruffle phase 24; order 25; timed 26 (1: the timeline 28..31 holds: the
 * blade grows from its base over .x..y and goes over .z..w, season units, as
 * MeshStream.timeline with origin the base at x); 27 unused; colour keys 32..40 (three
 * RGB keys, PlantOutput.seasonKeys); 41..43 unused. */
typedef struct VerdantOrganSet {
  uint32_t kind; /* a VerdantOrganSetKind */
  uint32_t offset;
} VerdantOrganSet;
typedef enum VerdantOrganSetKind {
  VerdantOrganSetKindBladeOrganSet = 0,
  VerdantOrganSetKindLinearOrganSet = 1,
  VerdantOrganSetKindFrondOrganSet = 2,
  VerdantOrganSetKindRecordedOrganSet = 3
} VerdantOrganSetKind;
VERDANT_LAYOUT(sizeof(VerdantOrganSet) == 8);

typedef enum VerdantOrganMaterial {
  VerdantOrganMaterialLeaves = 0,
  VerdantOrganMaterialReproductive = 1
} VerdantOrganMaterial;

/* environment.medium.shape's values but None. */
typedef enum VerdantMediumShape {
  VerdantMediumShapeSurface = 0,
  VerdantMediumShapeBlock = 1
} VerdantMediumShape;

/* environment.medium.substrate's values. */
typedef enum VerdantSubstrate {
  VerdantSubstrateLoam = 0,
  VerdantSubstrateClay = 1,
  VerdantSubstrateSand = 2,
  VerdantSubstratePeat = 3,
  VerdantSubstrateCoir = 4,
  VerdantSubstrateRockwool = 5,
  VerdantSubstratePineBark = 6,
  VerdantSubstratePerlite = 7
} VerdantSubstrate;

typedef enum VerdantSiteLimit {
  VerdantSiteLimitRootMedium = 0,
  VerdantSiteLimitCoolSummer = 1,
  VerdantSiteLimitHotSummer = 2,
  VerdantSiteLimitFrost = 3,
  VerdantSiteLimitMildWinter = 4,
  VerdantSiteLimitDrought = 5,
  VerdantSiteLimitWaterlogging = 6,
  VerdantSiteLimitThinSoil = 7,
  VerdantSiteLimitPoorSoil = 8,
  VerdantSiteLimitAcidSoil = 9,
  VerdantSiteLimitLimySoil = 10
} VerdantSiteLimit;
typedef struct VerdantPlantResult VerdantPlantResult;
typedef struct VerdantPlantCacheKey VerdantPlantCacheKey;
typedef struct VerdantCrown VerdantCrown;
typedef struct VerdantPlantMaterials VerdantPlantMaterials;
typedef struct VerdantFruitSkin VerdantFruitSkin;
typedef struct VerdantPetalPattern VerdantPetalPattern;
typedef struct VerdantImage VerdantImage;
typedef struct VerdantTextureInfo VerdantTextureInfo;
typedef struct VerdantOcclusionTextureInfo VerdantOcclusionTextureInfo;
typedef struct VerdantLeafUnderside VerdantLeafUnderside;
typedef struct VerdantLeafVenation VerdantLeafVenation;
typedef struct VerdantNormalTextureInfo VerdantNormalTextureInfo;
typedef struct VerdantBounds VerdantBounds;
typedef struct VerdantMeshStream VerdantMeshStream;
typedef struct VerdantTemplateMesh VerdantTemplateMesh;
typedef struct VerdantTemplate VerdantTemplate;
typedef struct VerdantTemplatePart VerdantTemplatePart;
typedef struct VerdantLeafCards VerdantLeafCards;
typedef struct VerdantFruitCollider VerdantFruitCollider;
typedef struct VerdantInstanceSet VerdantInstanceSet;
typedef struct VerdantTubeSet VerdantTubeSet;
typedef struct VerdantWindRig VerdantWindRig;
typedef struct VerdantTubeCrossSection VerdantTubeCrossSection;
typedef struct VerdantTubeGrowth VerdantTubeGrowth;
typedef struct VerdantMaterial VerdantMaterial;
typedef struct VerdantHairs VerdantHairs;
typedef struct VerdantPbrMetallicRoughness VerdantPbrMetallicRoughness;
typedef struct VerdantMaterialExtras VerdantMaterialExtras;
typedef struct VerdantBarkExtras VerdantBarkExtras;
typedef struct VerdantBarkEpiphyte VerdantBarkEpiphyte;
typedef struct VerdantBarkShape VerdantBarkShape;
typedef struct VerdantBarkMeasures VerdantBarkMeasures;
typedef struct VerdantBarkTexture VerdantBarkTexture;
typedef struct VerdantOuterBark VerdantOuterBark;
typedef struct VerdantYoungBark VerdantYoungBark;
typedef struct VerdantOldBark VerdantOldBark;
typedef struct VerdantMaterialExtensions VerdantMaterialExtensions;
typedef struct VerdantDiffuseTransmission VerdantDiffuseTransmission;
typedef struct VerdantSheen VerdantSheen;
typedef struct VerdantClearcoat VerdantClearcoat;
typedef struct VerdantCollider VerdantCollider;
typedef struct VerdantPlantStats VerdantPlantStats;
typedef struct VerdantBladeShape VerdantBladeShape;
typedef struct VerdantFrondShape VerdantFrondShape;
typedef struct VerdantFrondOrganSet VerdantFrondOrganSet;
typedef struct VerdantFrondBlade VerdantFrondBlade;
typedef struct VerdantRecordedOrganSet VerdantRecordedOrganSet;
typedef struct VerdantLinearOrganSet VerdantLinearOrganSet;
typedef struct VerdantBladeOrganSet VerdantBladeOrganSet;
typedef struct VerdantPlantOutput VerdantPlantOutput;
typedef struct VerdantLitterMap VerdantLitterMap;
typedef struct VerdantLitterLayer VerdantLitterLayer;
typedef struct VerdantGrowingMedium VerdantGrowingMedium;
typedef struct VerdantSupports VerdantSupports;
typedef struct VerdantSupportCapsule VerdantSupportCapsule;
typedef struct VerdantSupportBox VerdantSupportBox;
typedef struct VerdantSiteVigor VerdantSiteVigor;

/* PlantOutput.supports. A capsule is the points within `radius` of the segment start..end
 * (a post, beam or wire); a box is centre ± the sum of its three half axes (each its own
 * direction and half length: a wall, a plank). */
struct VerdantSupports {
  VerdantList capsules; /* of VerdantSupportCapsule */
  VerdantList boxes; /* of VerdantSupportBox */
};
VERDANT_LAYOUT(sizeof(VerdantSupports) == 16);
VERDANT_LAYOUT(offsetof(VerdantSupports, capsules) == 0);
VERDANT_LAYOUT(offsetof(VerdantSupports, boxes) == 8);

struct VerdantTubeCrossSection {
  double ribCount;
  double ribDepth;
  double padWidth;
  double padThickness;
  double padRadius;
  double buttressCount;
  double buttressReach;
  /* Polygonal stems (wood.stemCornerCount; each tube's corners are its record's byte 12): the
   * corners' radius × r, and the stem radii (m) over which they round off as the stem lignifies
   * ([0, 0]: never). */
  double cornerRounding;
  double cornerRoundRadius[2];
  /* Old wood's flutes: how many round a stem, their depth (× r), and their twist (radians round
   * per metre along the tube: the trunk's spiral grain, tan(wood.fluteTwistDeg) over its radius
   * at breast height). */
  double fluteCount;
  double fluteDepth;
  double fluteTwist;
  /* Old wood's lumps: their depth (× r), and the length (m) along a tube over which their phase
   * turns a radian. */
  double lumpDepth;
  double lumpLength;
  /* The scale of the points' lobe bytes (× r): a lobe component is its snorm8 × lobeMax. */
  double lobeMax;
  /* The stem radii (m) over which the old wood's profile grows in: none below the first, full
   * from the second. [0, 0]: no old wood. */
  double oldWoodRadius[2];
};
VERDANT_LAYOUT(sizeof(VerdantTubeCrossSection) == 144);
VERDANT_LAYOUT(offsetof(VerdantTubeCrossSection, ribCount) == 0);
VERDANT_LAYOUT(offsetof(VerdantTubeCrossSection, ribDepth) == 8);
VERDANT_LAYOUT(offsetof(VerdantTubeCrossSection, padWidth) == 16);
VERDANT_LAYOUT(offsetof(VerdantTubeCrossSection, padThickness) == 24);
VERDANT_LAYOUT(offsetof(VerdantTubeCrossSection, padRadius) == 32);
VERDANT_LAYOUT(offsetof(VerdantTubeCrossSection, buttressCount) == 40);
VERDANT_LAYOUT(offsetof(VerdantTubeCrossSection, buttressReach) == 48);
VERDANT_LAYOUT(offsetof(VerdantTubeCrossSection, cornerRounding) == 56);
VERDANT_LAYOUT(offsetof(VerdantTubeCrossSection, cornerRoundRadius) == 64);
VERDANT_LAYOUT(offsetof(VerdantTubeCrossSection, fluteCount) == 80);
VERDANT_LAYOUT(offsetof(VerdantTubeCrossSection, fluteDepth) == 88);
VERDANT_LAYOUT(offsetof(VerdantTubeCrossSection, fluteTwist) == 96);
VERDANT_LAYOUT(offsetof(VerdantTubeCrossSection, lumpDepth) == 104);
VERDANT_LAYOUT(offsetof(VerdantTubeCrossSection, lumpLength) == 112);
VERDANT_LAYOUT(offsetof(VerdantTubeCrossSection, lobeMax) == 120);
VERDANT_LAYOUT(offsetof(VerdantTubeCrossSection, oldWoodRadius) == 128);

/* Tubes: curves through points, each point with a radius, a tube starting at a point of
 * its parent (children follow their parents: a viewer that bends them moves a child by
 * its parent's move there). Only shapes: how a plant's tubes sway is PlantOutput.windRig. A plant's wood comes as tubes, and nothing in a set is a
 * plant's alone: wires, pipes and ropes are tubes too. Engines tessellate tubes
 * themselves (on the GPU, or once to a mesh on the CPU); Verdant ships a reference for
 * both beside the API (docs/tubes.md).
 *
 * The set is what is drawn: a plant's, its wood at its age. How it came to be (when each
 * point formed, how each radius grew, the axes shed on the way) is a stream of its own,
 * `growth`, there only for growth playback (Generate's playback) and used only to
 * make the set of another time (TubeGrowth).
 *
 * Tubes come thickest first (by the largest radius among a tube's points; equal ones in
 * the order they grew), but never before their parent: a viewer that draws only the first
 * so many draws the thickest.
 *
 * Tube records, 16 bytes each, little-endian:
 *
 * | bytes | type | meaning |
 * |---|---|---|
 * | 0..3   | uint32 | first point (index into points) |
 * | 4..5   | uint16 | points drawn (with `growth`, 0 for a tube shed or not begun by the age: TubeGrowth has all it has) |
 * | 6..9   | uint32 | parent tube (0xffffffff: none; a parent comes before its children) |
 * | 10..11 | uint16 | the parent's point this tube starts at |
 * | 12     | uint8 | corners: a polygonal stem's (TubeSet.crossSection; 0 round) |
 * | 13     | | 0 |
 * | 14     | uint8 | branch order (0 trunk) |
 * | 15     | uint8 | caps: bits 0..1 the start's, bits 2..3 the end's: 0 none, 1 flat, 2 round (a stem's start where its foot stands above the soil line); bit 4: a root; bit 5: profiled (TubeSet.crossSection) |
 *
 * Point records, 16 bytes each (a tube's points are consecutive, base first; every field
 * lies within one 32-bit word, for shaders reading words):
 *
 * | bytes | type | meaning |
 * |---|---|---|
 * | 0..5   | unorm16 × 3 | position: positionMin + value × positionRange (m) |
 * | 6..7   | snorm8 × 2 | frame normal, octahedral: a unit vector across the tube where u = 0 (orthogonalise against the curve's tangent); on a fork's shoot run on from its parent's (A fork, below) |
 * | 8..9   | unorm16 | radius: value / 65535 × radiusMax (m) |
 * | 10     | unorm8 | ambient occlusion |
 * | 11     | unorm8 | tint: 0..1 along tintColors (stops evenly spaced) |
 * | 12..15 | snorm8 × 4 | the old wood's lobes under limbs (TubeSet.crossSection; 0 on a tube not profiled): two lobes, each x, y × lobeMax across the tube, x along the frame normal, y along tangent × frame normal |
 *
 * The last point of an axis still growing is its tip where it has got to, not a node. */
struct VerdantTubeSet {
  uint32_t tubeCount;
  uint32_t pointCount;
  /* tubeCount × 16 bytes. */
  VerdantList tubes; /* of uint8_t */
  /* pointCount × 16 bytes. */
  VerdantList points; /* of uint8_t */
  double positionMin[3];
  double positionRange[3];
  double radiusMax;
  /* A fork: a tube whose parent point is its parent's last (its parent's points drawn, or with
   * `growth` all it has, less one) carries on its parent's bark, the shoots of a fork running on
   * from the axis they end. Its frame normals are the parent's carried on: the parent's at that
   * point, made square to the parent's tangent there and carried onto the tube's first tangent by
   * the least turn, is the tube's first; each of its points' is turned about its tangent by that
   * same angle, so u = 0 runs on across the fork and does not twist along the tube. Its bark's
   * place along it starts where the parent's is at that point: its v (the arc length a host lays
   * the bark's pattern by) is the parent's v there plus its own arc length, so a host that starts
   * each tube's pattern at a place of its own starts a fork's shoot at its parent's. Its shape
   * (old wood's flutes and lumps, which go by its own length) is its own.
   * A joint. A tube whose base lies within 0.75 of its parent's radius of the parent's point (a
   * branch, or a lateral root from its stem's base) is seated there: P that point, a the parent's
   * axis at it (its tangent), r the tube's base radius and t its first segment's direction (all
   * at the time drawn). The parent's bark there is its surface: R(N) its radius at P in the
   * direction N square to a, its cross-section's (crossSection below: ribs, as faded round this
   * tube's base, a pad, corners, buttresses, and old wood's flutes, lumps and lobes, with the
   * flutes shown in full, their twist and lumps taken at the place's own distance along the
   * parent: P's arc length plus q·a below) at the angle of N round the parent from its frame
   * normal n; a round parent's is its radius. R alone is R(t'), t' = t made square to a: the
   * bark where the tube leaves it. Within its first 12 points, its surface grows out of the
   * parent's:
   * - Where. For a vertex of the tube at rim point v = o + ρ ω of a ring (o on its axis, ρ the
   *   radius there before the swell, ω the unit direction out from the axis): q = v - P, its
   *   distance from the parent's axis D = |q - a (q·a)| (past the parent's tip, q·a at most 0),
   *   N that direction (unit) and x = clamp((D - R(N)) / (1.5 r), 0, 1), from 0 at the bark to
   *   1 at the collar's end: a fluted or lobed parent's collar follows its grooves and lobes.
   *   d is the same of o, the ring's centre. The swell takes these at v;
   *   the normal, the bark and the ridge take them at the vertex as drawn (swollen).
   * - The collar and the fillet: ρ × (1 + junctionSwell × f × (1 - x)²), f = clamp(1 - ω·N, 0,
   *   1.5): 1 where the tube leaves the bark square, more on its side facing its parent (the
   *   crotch), none where its surface runs on along the parent's (the outer flanks of an even
   *   fork), so the two stems of a fork meet in one wider union with the crotch filled, not
   *   in a V. A root (its record's bit 4) swells by rootJunctionSwell instead: a fillet, no
   *   collar. Within the parent (d < R), ρ is at most max(R × (0.7 + 0.2 d / R), min(r, 0.97
   *   R)): the swell kept under the bark, a fork's stem kept its width.
   * - Its normal is mixed toward N by 0.85 × (1 - smoothstep(R(N), R(N) + 1.2 r, D)), so the two
   *   surfaces meet without a crease.
   * - Its bark is the parent's, mixed into its own by w = 1 - smoothstep(0, 1, x): its colour
   *   (tint and die-down) and AO toward those of the parent's point P, and the bark's pattern
   *   (Material.extras.bark) sampled where the parent's would be for v, blended with its own
   *   by height so the two interlock as they hand over: by smoothstep(0, 1, clamp(1.7 w - 0.35
   *   + 0.35 (hp - h), 0, 1)), h and hp the two patterns' heights there (the D map's alpha,
   *   0.5 where a pattern is not shown), so the parent's shows wholly at w = 1 and not at all
   *   at w = 0; and that × smoothstep(0.1, 0.6, n·N), n the vertex's normal as turned above:
   *   none where the surface does not face out from the parent's axis, which would stretch a
   *   pattern laid round it. Its place: round the parent from its frame normal n at P, the
   *   cross-section place (q·n', q·(a × n')) with n' = n made square to a, and along it P's
   *   arc length on the parent plus q·a; with the parent's pattern strength there (by that place's distance from the
   *   parent's axis and P's tint). So the pattern runs on across the seam: a thin branch
   *   leaving a textured trunk is textured where it leaves it.
   * - The branch bark ridge and the collar's wrinkles (barkRidge, collarWrinkles) are heights
   *   along the normal, for the shading (a bump on the normal, and darker). With u =
   *   normalize(a - t (a·t)), the direction square to the tube toward its parent's tip (the
   *   crotch; none when t lies along a), and side = smoothstep(0.1, 0.9, ω·u):
   *   ridge h = barkRidge × r / 8 × side × sin(π min(1, x / 0.3)), its albedo × (1 - 0.45 ×
   *   barkRidge × side × sin(π min(1, x / 0.3))); wrinkles h = collarWrinkles × r / 40 ×
   *   (1 - x) × min(1, x / 0.1) × cos(12 π x) (six folds over the collar), the albedo in the
   *   folds × (1 - 0.3 × collarWrinkles × (1 - x) × (0.5 - 0.5 cos(12 π x))). */
  double junctionSwell;
  double rootJunctionSwell;
  /* The branch bark ridge's height and shade, 0 none (wood.branchBarkRidge01). */
  double barkRidge;
  /* The depth of the folds ringing a branch's collar, 0 none (wood.branchCollarWrinkles01). */
  double collarWrinkles;
  /* A profiled tube's cross-section (its record's bit 5; other tubes are round). At angle
   * θ round the tube from its frame normal, radius r:
   * - ribs (ribCount > 0): r × (1 + ribDepth × cos(ribCount θ)); its colour × (0.86 + 0.14
   *   cos(ribCount θ));
   * - else a pad (padRadius > 0): an ellipse, f = min(r, padRadius) and e = r - f: semi-axes
   *   f × padWidth + e along the frame normal and f × padThickness + e across it;
   * - a trunk (order 0) with buttresses (buttressCount > 0) adds r × buttressReach × fade ×
   *   max(0, cos(buttressCount θ))⁵, fade = max(0, 1 - a / 0.45)^1.8, a the point's
   *   fraction along the tube;
   * - a tube with corners (its record's byte 12, N >= 3; in place of ribs or a pad): a rounded
   *   regular polygon, its corners at θ = 2πk / N on r. With ψ = θ - (2π / N) round(θ N / 2π),
   *   q = r × mix(cornerRounding, 1, smoothstep(cornerRoundRadius[0], cornerRoundRadius[1], r))
   *   (the corners' radius; cornerRounding × r if cornerRoundRadius[1] is 0),
   *   c = r - q, A = c cos(π/N) + q (the flats' distance), and ψT = atan2(q sin(π/N),
   *   c + q cos(π/N)): for |ψ| >= ψT on a flat, A / cos(|ψ| - π/N), else on a corner,
   *   c cos ψ + sqrt(q² - c² sin² ψ);
   * - old wood (oldWoodRadius[1] > 0) adds r × m × (F + L + B), m = smoothstep(oldWoodRadius[0],
   *   oldWoodRadius[1], r) (round below the first), with v the tube's length to the point (m,
   *   along its points from its first), θ' = θ - fluteTwist × v, s = v / lumpLength, and phases
   *   h0..h3 = 2π × byte k of ((tube + 1) × 0x9e3779b1 mod 2³²) / 256, tube the tube's index:
   *   flutes F = fluteDepth × cos(X), X = fluteCount × θ' + 0.6 sin(θ' + h0 + s) (unevenly
   *   spaced; none if fluteCount < 2), its AO × mix(1, V, (1 - cos X) / 2), V = a / sqrt(a² +
   *   (2 m fluteDepth)²), a = π / fluteCount (a groove's floor, 2 m fluteDepth r below its ridges
   *   2πr / fluteCount apart, sees the sky between them as a trench's floor does: the sky's
   *   light only, the sun's is the surface's own); lumps L = lumpDepth × (0.6 cos(2θ + h1 + s) +
   *   0.4 cos(3θ + h2 - 1.3 s));
   *   lobes B = Σ over the point's two lobes (x, y) of |(x, y)| × ((1 + cos(θ - atan2(y, x))) / 2)⁴.
   *   lobeMax 0: no lobes.
   * Ribs fade at a junction, depth × f: on a ribbed tube leaving its parent, f = x² (3 - 2 x), x as
   * for junctionSwell (a round base, the ribs rising over 1.5 r); on a ribbed tube round the base
   * of a branch it bears (not a root; at a point within 2.5 r of the junction, the thickest such
   * branch, once it has formed), f = smoothstep(1.1 r, 2.2 r, q), q the distance of the tube's
   * surface there from the branch's first segment's ray and r the branch's base radius.
   * Old wood fades as ribs do on a tube leaving its parent (m × f).
   * A tip's dome fades ribs, buttresses and old wood by cos of its angle up the dome. A node's ring (the
   * node's point swollen, a shoulder point 0.12 of an internode either side) and an
   * internode's waist (a point midway between two nodes) are points of their own, the radius
   * profile along a stem baked into its points' radii. */
  VerdantTubeCrossSection crossSection;
  /* Albedo stops a point's tint runs along: dead bark, bark, green stem, velamen. */
  VerdantList tintColors; /* of 3 × double */
  /* A herbaceous plant's shoots die down: over this span of the year [from, to] a point whose
   * tint lies between bark and velamen (a green stem's) turns from its colour to tintColors[0],
   * and stays so to the year's end. null: never. */
  uint32_t dieDown; /* offset of 2 × double; 0: absent */
  /* pointCount × 3 snorm16 × loadOffsetMax: each point's move under the full crop (as
   * MeshStream.loadOffset, metres), added times the crop's weight at the season. Present
   * when some point moves. */
  VerdantList loadOffset; /* of int16_t; offset 0: absent */
  uint32_t loadOffsetMax; /* offset of double; 0: absent */
  /* How the tubes came to be, for growth playback (Generate's playback). Absent:
   * the set is all there is. */
  uint32_t growth; /* offset of VerdantTubeGrowth; 0: absent */
  uint8_t padding0[4];
};
VERDANT_LAYOUT(sizeof(VerdantTubeSet) == 288);
VERDANT_LAYOUT(offsetof(VerdantTubeSet, tubeCount) == 0);
VERDANT_LAYOUT(offsetof(VerdantTubeSet, pointCount) == 4);
VERDANT_LAYOUT(offsetof(VerdantTubeSet, tubes) == 8);
VERDANT_LAYOUT(offsetof(VerdantTubeSet, points) == 16);
VERDANT_LAYOUT(offsetof(VerdantTubeSet, positionMin) == 24);
VERDANT_LAYOUT(offsetof(VerdantTubeSet, positionRange) == 48);
VERDANT_LAYOUT(offsetof(VerdantTubeSet, radiusMax) == 72);
VERDANT_LAYOUT(offsetof(VerdantTubeSet, junctionSwell) == 80);
VERDANT_LAYOUT(offsetof(VerdantTubeSet, rootJunctionSwell) == 88);
VERDANT_LAYOUT(offsetof(VerdantTubeSet, barkRidge) == 96);
VERDANT_LAYOUT(offsetof(VerdantTubeSet, collarWrinkles) == 104);
VERDANT_LAYOUT(offsetof(VerdantTubeSet, crossSection) == 112);
VERDANT_LAYOUT(offsetof(VerdantTubeSet, tintColors) == 256);
VERDANT_LAYOUT(offsetof(VerdantTubeSet, dieDown) == 264);
VERDANT_LAYOUT(offsetof(VerdantTubeSet, loadOffset) == 268);
VERDANT_LAYOUT(offsetof(VerdantTubeSet, loadOffsetMax) == 276);
VERDANT_LAYOUT(offsetof(VerdantTubeSet, growth) == 280);

/* A simple shape around the plant for physics. */
struct VerdantCollider {
  uint8_t type; /* a VerdantColliderType */
  uint8_t padding0[7];
  double radius;
  double height;
};
VERDANT_LAYOUT(sizeof(VerdantCollider) == 24);
VERDANT_LAYOUT(offsetof(VerdantCollider, type) == 0);
VERDANT_LAYOUT(offsetof(VerdantCollider, radius) == 8);
VERDANT_LAYOUT(offsetof(VerdantCollider, height) == 16);

struct VerdantPbrMetallicRoughness {
  /* Always white: the colour is per vertex. */
  double baseColorFactor[4];
  double metallicFactor;
  /* 0 mirror .. 1 matte (glTF's perceptual roughness; the GGX alpha is its square). */
  double roughnessFactor;
  /* A patterned surface's (FruitSkin, PetalPattern): the albedo the vertex colour is
   * multiplied by (RGB). */
  uint32_t baseColorTexture; /* offset of VerdantTextureInfo; 0: absent */
  /* A fruit's skin: its roughness over roughnessFactor (G; B, metalness, 0). */
  uint32_t metallicRoughnessTexture; /* offset of VerdantTextureInfo; 0: absent */
};
VERDANT_LAYOUT(sizeof(VerdantPbrMetallicRoughness) == 56);
VERDANT_LAYOUT(offsetof(VerdantPbrMetallicRoughness, baseColorFactor) == 0);
VERDANT_LAYOUT(offsetof(VerdantPbrMetallicRoughness, metallicFactor) == 32);
VERDANT_LAYOUT(offsetof(VerdantPbrMetallicRoughness, roughnessFactor) == 40);
VERDANT_LAYOUT(offsetof(VerdantPbrMetallicRoughness, baseColorTexture) == 48);
VERDANT_LAYOUT(offsetof(VerdantPbrMetallicRoughness, metallicRoughnessTexture) == 52);

/* A mesh part's surface (params.material) as a glTF 2.0 material object, the JSON a
 * .gltf file holds in `materials[]`, so an engine's glTF importer, or its own PBR
 * shading, reads it as it is. Lighting is the engine's: this is only what the surface
 * is. The base colour is per vertex (MeshStream.color, glTF's COLOR_0: the albedo), times a
 * white baseColorFactor; a dielectric (metallicFactor 0). Light through thin parts
 * (leaves, petals) is KHR_materials_diffuse_transmission (a Khronos release candidate;
 * an engine without it draws the part opaque). The baked ambient occlusion
 * (MeshStream.ao, instance and tube AO) is occlusion, as glTF's occlusionTexture: it
 * dims indirect light only, and an engine with its own may ignore it. */
struct VerdantMaterial {
  uint8_t name; /* a VerdantMaterialName */
  uint8_t padding0[7];
  VerdantPbrMetallicRoughness pbrMetallicRoughness;
  /* A sheet seen from both sides (glTF flips the normal on back faces); false: a closed
   * solid, its normals point outward. */
  uint8_t doubleSided; /* 0 or 1 */
  uint8_t alphaMode; /* a VerdantAlphaMode */
  uint8_t padding1[2];
  /* MASK: drawn only where the base colour's alpha is at least this (glTF's alphaCutoff);
   * absent with OPAQUE. */
  uint32_t alphaCutoff; /* offset of double; 0: absent */
  /* The wood's, when wood.barkPattern is not Smooth or wood.oldBarkFromRadiusM or
   * wood.youngBarkToRadiusM is set: the
   * bark's pattern for the engine's shader (glTF keeps application data in `extras`). The
   * pattern lies on a tube's surface, by the angle round it and the length along it from its
   * base; it shows on bark and dead bark (a point's tint, TubeSet.tintColors), not on green
   * stems. */
  uint32_t extras; /* offset of VerdantMaterialExtras; 0: absent */
  /* Present when the part lets light through, has hairs or a bloom, or a glossy cuticle. */
  uint32_t extensions; /* offset of VerdantMaterialExtensions; 0: absent */
  /* The leaves' veins (material.leafVenation), on a blade's uv (u across, 0.5 the midrib; v
   * along its lamina, 0 base and petiole, 1 tip): their relief, as glTF's normal map (RGB
   * 0.5 + 0.5 × the normal in the tangent frame: R along +u, G along -v (toward the image's
   * top), B out of the face; a vein a groove in the upper face, a ridge beneath). Its image's
   * A is the light the veins pass (DiffuseTransmission.diffuseTransmissionTexture). With
   * material.leafSori, a fern's sori pass little light too (their relief and colour are the
   * underside's: underside). Other
   * parts in the material (petioles, needles, tendrils: u around, v along) read it as it lies.
   * The wood's: its bark's (BarkExtras.texture.normal), in the tile's uv, scale relief01. */
  uint32_t normalTexture; /* offset of VerdantNormalTextureInfo; 0: absent */
  /* The wood's, with bark maps: their occlusion (BarkExtras.texture.detail's R), in the tile's
   * uv, strength relief01. */
  uint32_t occlusionTexture; /* offset of VerdantOcclusionTextureInfo; 0: absent */
  /* The leaves': their underside (the abaxial face), its colour and roughness, and their sori. */
  uint32_t underside; /* offset of VerdantLeafUnderside; 0: absent */
  /* The leaves', with material.leafVenation not None: their veins' description (the image
   * normalTexture indexes is drawn from it). */
  uint32_t venation; /* offset of VerdantLeafVenation; 0: absent */
  /* Leaves and reproductive parts with hairs long enough to draw (material.leafHairLengthM,
   * reproductiveHairLengthM): for a viewer to draw where they are close, as strands standing
   * from the surface (the sheen in `extensions` is how they look from further). */
  uint32_t hairs; /* offset of VerdantHairs; 0: absent */
  uint8_t padding2[4];
};
VERDANT_LAYOUT(sizeof(VerdantMaterial) == 104);
VERDANT_LAYOUT(offsetof(VerdantMaterial, name) == 0);
VERDANT_LAYOUT(offsetof(VerdantMaterial, pbrMetallicRoughness) == 8);
VERDANT_LAYOUT(offsetof(VerdantMaterial, doubleSided) == 64);
VERDANT_LAYOUT(offsetof(VerdantMaterial, alphaMode) == 65);
VERDANT_LAYOUT(offsetof(VerdantMaterial, alphaCutoff) == 68);
VERDANT_LAYOUT(offsetof(VerdantMaterial, extras) == 72);
VERDANT_LAYOUT(offsetof(VerdantMaterial, extensions) == 76);
VERDANT_LAYOUT(offsetof(VerdantMaterial, normalTexture) == 80);
VERDANT_LAYOUT(offsetof(VerdantMaterial, occlusionTexture) == 84);
VERDANT_LAYOUT(offsetof(VerdantMaterial, underside) == 88);
VERDANT_LAYOUT(offsetof(VerdantMaterial, venation) == 92);
VERDANT_LAYOUT(offsetof(VerdantMaterial, hairs) == 96);

/* The output of VerdantMaterials: each material's surface, by the names template parts and
 * organ sets use. */
struct VerdantPlantMaterials {
  VerdantMaterial wood;
  VerdantMaterial leaves;
  VerdantMaterial reproductive;
  VerdantMaterial support;
  /* The images the materials' textures index (TextureInfo.index), with
   * HostOptions.bakeSurfaceImages (the default): the leaves' vein texture when
   * material.leafVenation is not None and their underside's with material.leafSori, the bark's
   * maps and the old bark's, the fruit skin's and the petals'; else empty. Each is Verdant's
   * own bake of a surface its description gives (BarkExtras, LeafVenation, LeafUnderside,
   * FruitSkin, PetalPattern): a host may make its own from the description in its place, and
   * without bakeSurfaceImages there are none (the leaf cards' masks are TemplatePart.cards').
   *
   * The descriptions are in botanical terms: lengths in metres (M) or as ratios of a size the
   * field names (Ratio: a bark's pattern size, a lamina's length, a gland's spacing), shares
   * 0..1 (01), colours linear albedo per sRGB primary (as the parameters' Albedo). Fields that
   * name a parameter are its value as the bake reads it (rounded and clamped); the others are
   * the bake's own measures of the tissue, fixed, which a host's generator should take as
   * they are. What is the baker's alone and not described: its images' resolutions, their
   * tiling (the bark's 4 × 8 pattern-size tile, its frequencies, twist and pitches rounded to
   * whole cells of it), the kinds of noise (value noise, cellular and lens fields), their
   * octaves, warps and jitter (how irregularity01 bends them), the maps' encodings (the bark's
   * tone over 2 and occlusion, sRGB base colours, glTF's normalised factors) and the fruit's
   * blush baked to one side. */
  VerdantList images; /* of VerdantImage */
  /* A fruit's skin, when fruit.blush01, stripeCount, lenticelSpacingM, oilGlandSpacingM,
   * russet01 or nettingSpacingM is set: the parts of flower and fruit templates in the
   * fruitSkin material (PartMaterial), and their pattern's description. */
  uint32_t fruitSkin; /* offset of VerdantFruitSkin; 0: absent */
  /* Petals, when flower.petalVeinCount, petalEyeReach01, petalSpotCount or
   * petalEdgeTranslucency01 is set: the parts of flower templates in the petals material (a
   * flower's petals, lip, rays and corolla tube), and their pattern. */
  uint32_t petals; /* offset of VerdantPetalPattern; 0: absent */
  /* With HostOptions.leafCards: the surface of the card levels of leaves parts (LeafCards),
   * the leaves' but alphaMode MASK with alphaCutoff 0.5, its base colour's alpha the drawn
   * template part's mask (LeafCards.mask's A at the card's uv: a glTF file gives each such
   * part's cards a copy of this material with the mask as its baseColorTexture), its normal
   * map the same mask's RGB (that copy's normalTexture, scale 1; no index here: a card's uv
   * is its mask's, not a blade's), and its transmission the blade's own share, without the
   * veins' texture. Absent without HostOptions.leafCards. */
  uint32_t leafCards; /* offset of VerdantMaterial; 0: absent */
  uint8_t padding0[4];
};
VERDANT_LAYOUT(sizeof(VerdantPlantMaterials) == 440);
VERDANT_LAYOUT(offsetof(VerdantPlantMaterials, wood) == 0);
VERDANT_LAYOUT(offsetof(VerdantPlantMaterials, leaves) == 104);
VERDANT_LAYOUT(offsetof(VerdantPlantMaterials, reproductive) == 208);
VERDANT_LAYOUT(offsetof(VerdantPlantMaterials, support) == 312);
VERDANT_LAYOUT(offsetof(VerdantPlantMaterials, images) == 416);
VERDANT_LAYOUT(offsetof(VerdantPlantMaterials, fruitSkin) == 424);
VERDANT_LAYOUT(offsetof(VerdantPlantMaterials, petals) == 428);
VERDANT_LAYOUT(offsetof(VerdantPlantMaterials, leafCards) == 432);

struct VerdantSiteVigor {
  /* 0 (cannot live there) .. 1 (thrives): the least of its vigor in the medium and under each site factor. */
  double vigor;
  /* What sets the vigor; null at vigor 1. */
  uint32_t limitedBy; /* offset of VerdantSiteLimit; 0: absent */
  /* The plant generated is a dead seedling: nothing of this species stands here. */
  uint8_t dead; /* 0 or 1 */
  uint8_t padding0[3];
};
VERDANT_LAYOUT(sizeof(VerdantSiteVigor) == 16);
VERDANT_LAYOUT(offsetof(VerdantSiteVigor, vigor) == 0);
VERDANT_LAYOUT(offsetof(VerdantSiteVigor, limitedBy) == 8);
VERDANT_LAYOUT(offsetof(VerdantSiteVigor, dead) == 12);

/* An axis-aligned box: its least and greatest corners. */
struct VerdantBounds {
  double min[3];
  double max[3];
};
VERDANT_LAYOUT(sizeof(VerdantBounds) == 48);
VERDANT_LAYOUT(offsetof(VerdantBounds, min) == 0);
VERDANT_LAYOUT(offsetof(VerdantBounds, max) == 24);

struct VerdantPlantStats {
  /* Triangles if every instance were drawn at full detail. */
  uint32_t triangles;
  uint32_t branches;
  uint32_t leaves;
};
VERDANT_LAYOUT(sizeof(VerdantPlantStats) == 12);
VERDANT_LAYOUT(offsetof(VerdantPlantStats, triangles) == 0);
VERDANT_LAYOUT(offsetof(VerdantPlantStats, branches) == 4);
VERDANT_LAYOUT(offsetof(VerdantPlantStats, leaves) == 8);

/* A generated plant: its wood as tubes, its foliage, flowers and fruit as instances and
 * organ sets, and its supports as shapes. */
struct VerdantPlantOutput {
  /* 16 hex digits; the same key means the same output. Covers every parameter the build
   * reads, the host's options among them (not `view`, not the season, which only changes
   * what's drawn), playback, the generator's version and the interface's (API_VERSION).
   * Suitable for keying a cache of variants or impostor bakes; PlantKey gives it without
   * growing the plant. */
  uint64_t key; /* hash64 */
  /* Stakes, trellis wires, walls and an epiphyte's plank the plant grew on (scene props,
   * not the plant; static), as shapes in the plant frame with linear RGB colours and the
   * `support` material: the built-in kind's shapes (environment.support.kind). Not the
   * caller's own (environment.support, obstacles and bounds primitives and halfSpaces), which
   * the caller has. */
  VerdantSupports supports;
  /* The plant's age (years since it began): what the output shows, and the latest
   * time growth playback reaches. */
  double age;
  /* Years to maturity (growth.yearsToMaturity). */
  double years;
  /* The wood as tubes (twig clusters' wood is in their templates). */
  VerdantTubeSet tubes;
  /* How the tubes sway in the wind. Absent: no tubes. */
  uint32_t windRig; /* offset of VerdantWindRig; 0: absent */
  /* Instanced leaves, needles, twig clusters, node sheaths, spines, flowers and fruit, one
   * set per template (and per variant: leaf.variantCount, flower.variantCount,
   * fruit.variantCount); and marks on the bark in the wood material: knots, the bulges they
   * leave once grown over and burls (a lump about +Z, its rim at the bark), and branch scars
   * (an eye and its chevron drawn on a stem of radius 1 about +X, its middle on +Z, raised a
   * little off it: placed at the stem's axis and scaled by the stem's radius, +X up the stem;
   * one template for each share of the radius the scar takes). A mark that changes as its
   * stem thickens is several instances, one after another in `life`, each seated on the stem
   * as it is then. */
  VerdantList instanceSets; /* of VerdantInstanceSet */
  /* Parametric organs (API 12): mesh foliage as its inputs over the growth time. */
  VerdantList organSets; /* of VerdantOrganSet */
  /* The growing medium the roots end in (environment.medium.shape not None), a scene prop as
   * the supports are. Absent: none asked for. */
  uint32_t medium; /* offset of VerdantGrowingMedium; 0: absent */
  /* The season the plant was asked for (0 = start of spring .. 1 = end of winter): what
   * a viewer shows unless it moves it. */
  double season;
  /* Leaves' colour over the year: spring to summer over [0]..[1], summer to autumn over
   * [2]..[3] (season units). A viewer takes the season s and, with ramp as for
   * timelines: s < [2] ? mix(color, color2, ramp([0], [1])) : mix(color2, color3,
   * ramp([2], [3])). */
  double seasonKeys[4];
  /* The spans of the year in which the plant as drawn changes: [from, until] in season
   * units within 0 .. 1, ascending, each more than 1/512 from the next (nearer ones are
   * one span: each leaf falls at its own moment, and a crown's fall is the span of them;
   * from = until: a single moment). Between spans the plant at its age looks the same at every season, so a
   * viewer that keeps pictures of it (cards, impostors) need make them again only when
   * the season has moved through a span. They hold every ramp a timeline gives (of the
   * instances there at the age, of cluster foliage, of organ sets: organs growing and
   * going, fruit growing, ripening and falling, and with the fruit the crop's weight) and
   * the leaves' colour ramps (seasonKeys) where some leaf's colour keys differ. */
  VerdantList seasonChanges; /* of 2 × double */
  /* The light direction the plant grew toward (unit, plant frame): environment.lights' mean over
   * their paths, weighted by their light, from the plant's base. */
  double lightDir[3];
  VerdantCollider collider;
  /* The weight of the crop over the year: 64 steps (season k / 64), each the share of
   * the full crop's mass hanging then (each fruit's mass grows as its size cubed and goes
   * when it falls), read with wrap-around and linear in between. The branches bend
   * under it: a viewer draws every vertex and instance moved by loadOffset × this at the
   * season. Present (with loadOffset) when the plant bears hanging fruit and there is
   * gravity. Applying the sag at the crop's weight c (this at the season, 0 .. 1): every tube
   * point, mesh vertex (the organ meshes', a template's after its instance's placing) and
   * instance position p goes to p + c × loadOffset, and a flower's or fruit's instance also
   * turns about its position by c × InstanceSet.loadTurn. At c = 1 that is the full crop's
   * state: what the drawn plant is with each part in its loaded frame (a stalk's vertices on its
   * site's turn and move, its flower or fruit where its end goes, turned as it is); in between
   * it is linear, off the arc by about length × turn² / 8 at c = 0.5 (0.5 mm for a 0.1 m stalk
   * turned 0.2 rad). The bend is a
   * beam's (orders.tropism.stemModulusGpa) under each fruit's weight (fruit mass ×
   * gravity), small-turn, at most 0.6 rad an axis. */
  VerdantList cropLoad; /* of double; offset 0: absent */
  /* The full crop's mass (kg). */
  uint32_t cropMassKg; /* offset of double; 0: absent */
  uint8_t padding0[4];
  /* Each material's surface, by the names template parts and organ sets use. */
  VerdantPlantMaterials materials;
  /* How the plant fares where it grows. */
  VerdantSiteVigor site;
  /* The box round the plant at its age (plant frame, m): its supports, tubes
   * (each point and its radius), every instance there at the age (its template's box
   * placed), its organs (loose round them: each within its reach of its base); each
   * where it stands and where the full crop moves it. Not the wind's sway: an engine adds
   * its own margin. What an impostor's views are framed to (docs/impostors.md). */
  VerdantBounds bounds;
  VerdantPlantStats stats;
  /* With the option organsAsMesh (an exporter's): the plant's organs at its age built into one
   * mesh, for a host that draws them in place of its organ sets (organSets still holds them
   * all). Every organ set's organs are in it, none left out: each blade, frond, linear and
   * recorded set's (stolons, tendrils and the leaves on axes as their sets give them at the
   * plant's age, bent under the crop as the sets are), the flower and fruit stalks, a taproot's
   * or other storage organ's flesh, and what no organ set takes (a palmate crown's leaves, what
   * flowers and fruit build on the plant outside their templates). Its triangles of material
   * leaves come first and those of material reproductive from organMeshReproductiveFirstIndex
   * on. Its vertices stand as the tubes' and instances' do, and each one's loadOffset is its
   * move to the loaded state, where the organs ride their stems: a stalk built on its site's
   * loaded frame, its end where its flower or fruit's loaded origin is (PlantOutput.cropLoad).
   * A vertex with a timeline grows from its origin as MeshStream says. Present with the
   * option, with no vertices where the plant has none. */
  uint32_t organMesh; /* offset of VerdantMeshStream; 0: absent */
  /* The first of organMesh's index entries whose triangles are of material reproductive (those
   * before it are of material leaves); 0 without the option. */
  uint32_t organMeshReproductiveFirstIndex;
  uint8_t padding1[4];
  /* The largest feature of a blade's outline that the blades built at HostOptions.bladeLod
   * leave out (m, at the plant's age; 0 where none is, as at level 0, the full blades). A
   * feature: a margin lobe, a palmate or basal lobe, a tooth, a notched tip, a tear or a hole;
   * its size the lesser of its spacing along the lamina and its depth (a hole's: its length and
   * width). Of the blades built as meshes: the organ mesh's (organsAsMesh) and a still organ
   * set's (LinearOrganSet); not the leaf templates', whose levels are all there, nor organs
   * built from their sets' inputs. A host that grows the plant at several levels draws a finer
   * one while this is over about a pixel. Levels 1 and 2 keep every margin lobe (a row at each
   * sinus and each crest, widened to the blade's area; at 2 with 8 rows' share of them and the
   * margins alone, flat across: about half level 1's triangles), a lobed blade's teeth left out;
   * from level 3 a lobe needs 6 rows (12 swept) to be kept, from level 2 tears and holes go,
   * from level 4 palmate and basal lobes. A coarse level's inner rows are widened to keep its
   * blade's outline area (at 4 and 5 the one blade's that stands for palmate or basal lobes, not
   * theirs). */
  double bladeFeatureDroppedM;
  /* With HostOptions.litterMapTexelM: the litter as a map on the floor (LitterMap). Absent
   * without the option, or with no litter (growth.leafLitterYears and fruit.groundYears 0,
   * at 0 g, or none fallen yet). */
  uint32_t litterMap; /* offset of VerdantLitterMap; 0: absent */
  uint8_t padding2[4];
};
VERDANT_LAYOUT(sizeof(VerdantPlantOutput) == 1008);
VERDANT_LAYOUT(offsetof(VerdantPlantOutput, key) == 0);
VERDANT_LAYOUT(offsetof(VerdantPlantOutput, supports) == 8);
VERDANT_LAYOUT(offsetof(VerdantPlantOutput, age) == 24);
VERDANT_LAYOUT(offsetof(VerdantPlantOutput, years) == 32);
VERDANT_LAYOUT(offsetof(VerdantPlantOutput, tubes) == 40);
VERDANT_LAYOUT(offsetof(VerdantPlantOutput, windRig) == 328);
VERDANT_LAYOUT(offsetof(VerdantPlantOutput, instanceSets) == 332);
VERDANT_LAYOUT(offsetof(VerdantPlantOutput, organSets) == 340);
VERDANT_LAYOUT(offsetof(VerdantPlantOutput, medium) == 348);
VERDANT_LAYOUT(offsetof(VerdantPlantOutput, season) == 352);
VERDANT_LAYOUT(offsetof(VerdantPlantOutput, seasonKeys) == 360);
VERDANT_LAYOUT(offsetof(VerdantPlantOutput, seasonChanges) == 392);
VERDANT_LAYOUT(offsetof(VerdantPlantOutput, lightDir) == 400);
VERDANT_LAYOUT(offsetof(VerdantPlantOutput, collider) == 424);
VERDANT_LAYOUT(offsetof(VerdantPlantOutput, cropLoad) == 448);
VERDANT_LAYOUT(offsetof(VerdantPlantOutput, cropMassKg) == 456);
VERDANT_LAYOUT(offsetof(VerdantPlantOutput, materials) == 464);
VERDANT_LAYOUT(offsetof(VerdantPlantOutput, site) == 904);
VERDANT_LAYOUT(offsetof(VerdantPlantOutput, bounds) == 920);
VERDANT_LAYOUT(offsetof(VerdantPlantOutput, stats) == 968);
VERDANT_LAYOUT(offsetof(VerdantPlantOutput, organMesh) == 980);
VERDANT_LAYOUT(offsetof(VerdantPlantOutput, organMeshReproductiveFirstIndex) == 984);
VERDANT_LAYOUT(offsetof(VerdantPlantOutput, bladeFeatureDroppedM) == 992);
VERDANT_LAYOUT(offsetof(VerdantPlantOutput, litterMap) == 1000);

/* The output of VerdantGenerate: the plant and the templates its instance sets place. */
struct VerdantPlantResult {
  VerdantPlantOutput plant;
  /* Every template the plant's instance sets use, once each, but those the caller said it
   * already holds. */
  VerdantList templates; /* of VerdantTemplate */
};
VERDANT_LAYOUT(sizeof(VerdantPlantResult) == 1016);
VERDANT_LAYOUT(offsetof(VerdantPlantResult, plant) == 0);
VERDANT_LAYOUT(offsetof(VerdantPlantResult, templates) == 1008);

/* The output of VerdantPlantKey: the key a plant grown from the same parameters would carry,
 * without growing it, and the build that would grow it. */
struct VerdantPlantCacheKey {
  /* PlantOutput.key, as Generate gives it for the same parameters, host options and playback. */
  uint64_t key; /* hash64 */
  /* The package's version (package.json's, as the release was configured; "0.0.0-local" for a
   * build of the sources). A cache kept beside a release keys by it with `key`. */
  VerdantString version;
  /* The interface's version (API_VERSION). The key holds it. */
  uint32_t apiVersion;
  /* The generator's own version, raised whenever a build grows other plants. The key holds it. */
  uint32_t buildVersion;
};
VERDANT_LAYOUT(sizeof(VerdantPlantCacheKey) == 24);
VERDANT_LAYOUT(offsetof(VerdantPlantCacheKey, key) == 0);
VERDANT_LAYOUT(offsetof(VerdantPlantCacheKey, version) == 8);
VERDANT_LAYOUT(offsetof(VerdantPlantCacheKey, apiVersion) == 16);
VERDANT_LAYOUT(offsetof(VerdantPlantCacheKey, buildVersion) == 20);

/* The output of VerdantFormCrown: a recorded crown's fronds as the frond shader draws
 * them, one set per layout and number of draws. */
struct VerdantCrown {
  VerdantList groups; /* of VerdantFrondOrganSet */
};
VERDANT_LAYOUT(sizeof(VerdantCrown) == 8);
VERDANT_LAYOUT(offsetof(VerdantCrown, groups) == 0);

/* A fruit's skin: its glTF material, and its pattern over its uv (u round it, 0 .. 1; v from
 * the stalk end, 0, to the tip, 1) for the engine's shader. The material bakes what glTF can
 * carry; the blush, which lies on each fruit's sunny side as it ripens, only the shader
 * draws. A viewer draws the skin's albedo, with s the stripes', r the russet's, l the
 * lenticels', n the netting's shares (pattern's R, G, B, A; 0 without a pattern):
 *   skin = colour × (1 - stripeContrast01 × s), the instance's colour as its ripeness has it
 *   blushed = mix(skin, blushColor, b), b = the blush's share (below)
 *   albedo = mix(mix(mix(blushed, russetColor, r), lenticelColor, l), nettingColor, n)
 * The blush: on a fully lit, ripe fruit it covers blush01 of the skin, the side facing
 * blushToward (where dot(normal, blushToward) > 1 - 2 × blush01, its edge soft over about
 * ±0.3), the reference viewer's blushToward also turned out from the plant's axis (the crown's
 * outer side) as far as the fruit stands off it; times the fruit's ripeness (InstanceSet.timeline)
 * and its light (its instance's ambient occlusion: none at 0.25, full from 0.9), and with
 * blushStreaks01, times mix(1, s, blushStreaks01). Russet and netting are matte cork: the
 * clear coat (Material.extensions.KHR_materials_clearcoat) goes and the roughness rises to
 * 0.85 where they lie. */
struct VerdantFruitSkin {
  /* The skin as glTF's material (name fruitSkin): the reproductive material's, with
   * pbrMetallicRoughness.baseColorTexture the ripe skin's albedo drawn on skinColor (its
   * stripes, russet, lenticels and netting, and its blush at full ripeness on the side a fruit
   * hanging from its stalk turns to the light: a fixed side, as the instances share the
   * texture), metallicRoughnessTexture its roughness (G) and
   * KHR_materials_clearcoat.clearcoatTexture its coat (R: none on russet and netting), and
   * normalTexture its relief. A glTF mesh's COLOR_0 on it is a vertex's ripe colour over
   * skinColor (1 where the fruit is its plain colour). */
  VerdantMaterial material;
  /* fruit.matureAlbedo: the colour material's base colour texture is drawn on. */
  double skinColor[3];
  /* fruit.blush01. */
  double blush01;
  /* fruit.blushAlbedo. */
  double blushColor[3];
  /* fruit.blushStreaks01. */
  double blushStreaks01;
  /* The side the blush is on: toward the light (environment.lights, their mean over their paths
   * from the plant's base), a unit vector in the plant's frame. */
  double blushToward[3];
  /* fruit.stripeContrast01. */
  double stripeContrast01;
  /* fruit.russetAlbedo, lenticelAlbedo, nettingAlbedo. */
  double russetColor[3];
  double lenticelColor[3];
  double nettingColor[3];
  /* The pattern (PlantMaterials.images, repeating; FruitSkin's shares), when stripes, russet,
   * lenticels, oil glands or netting are set and the images are baked: rows from the stalk end. */
  uint32_t pattern; /* offset of uint32_t; 0: absent */
  /* Its relief (oil glands' pits, the netting's ridges) as glTF's normal map (RGB 0.5 + 0.5 ×
   * the normal: R round the fruit, toward +u; G along -v; B out of the skin; A 1), when oil
   * glands or netting are set and the images are baked. */
  uint32_t normal; /* offset of uint32_t; 0: absent */
  /* The skin's length from the stalk end to the tip over its surface (m), and at 33 even steps
   * of v (0, 1/32 .. 1) the length to there (m) and the girth there (m): the fruit's outline as
   * its pericarp is built, without ribs, lean or bends. v is even along the fruit's axis, not
   * its surface; the pattern's spacings below are metres on the skin, so a generator lays
   * them out by arcM and girthM. */
  double skinLengthM;
  VerdantList arcM; /* of double */
  VerdantList girthM; /* of double */
  /* fruit.stripeCount (0 .. 60, rounded): broad bands round the fruit, each covering
   * stripeShare01 of its girth's share; from fineStripesFromCount to fineStripesFullCount bands
   * they turn into fine streaks (an apple's) of their own widths, 0.2 .. 0.8, broken along
   * their length. A band wanders by stripeWander01 of its spacing over patches about 0.4 of
   * the fruit's radius across. */
  double stripeCount;
  double stripeShare01;
  double fineStripesFromCount;
  double fineStripesFullCount;
  double stripeWander01;
  /* fruit.russet01: the share of the skin's area russeted, in patches about 0.3 of the
   * fruit's radius across, gathered at the stalk end: a patch's chance raised by
   * russetStalkBias01 at the stalk end, falling to none by russetStalkEnd01 of v. */
  double russet01;
  double russetStalkEnd01;
  double russetStalkBias01;
  /* fruit.lenticelSpacingM (0: none; at most 0.02) and lenticelRadiusRatio (× the spacing, 0.03
   * .. 0.45): lenticels about that far apart all over the skin, each's radius within ±
   * lenticelSizeSpread01 of it, raised lenticelRiseRatio × the spacing. */
  double lenticelSpacingM;
  double lenticelRadiusRatio;
  double lenticelSizeSpread01;
  double lenticelRiseRatio;
  /* fruit.oilGlandSpacingM (0: none; at most 0.005): a citrus's oil glands, pits of
   * glandPitRadiusRatio and glandPitDepthRatio × the spacing, each pit's depth within ±
   * glandDepthSpread01 of it. */
  double oilGlandSpacingM;
  double glandPitRadiusRatio;
  double glandPitDepthRatio;
  double glandDepthSpread01;
  /* fruit.nettingSpacingM (0: none; at most 0.03): a melon's net of corky ridges round cells
   * about that across, a ridge's half-width and height nettingRidgeHalfWidthRatio and
   * nettingRidgeHeightRatio × the spacing; nettingCrossShare01 of the cells crossed by fainter
   * ridges (nettingCrossStrength01 as strong) of a net nettingCrossSizeRatio × the spacing. */
  double nettingSpacingM;
  double nettingRidgeHalfWidthRatio;
  double nettingRidgeHeightRatio;
  double nettingCrossShare01;
  double nettingCrossSizeRatio;
  double nettingCrossStrength01;
  /* Russet's and netting's roughness: matte cork, without the cuticle's clear coat. */
  double corkRoughness01;
  /* Where the pattern's stripes, patches and cells fall (the bake's; a host's own generator
   * may take it so two hosts agree). */
  uint32_t seed;
  uint8_t padding0[4];
};
VERDANT_LAYOUT(sizeof(VerdantFruitSkin) == 496);
VERDANT_LAYOUT(offsetof(VerdantFruitSkin, material) == 0);
VERDANT_LAYOUT(offsetof(VerdantFruitSkin, skinColor) == 104);
VERDANT_LAYOUT(offsetof(VerdantFruitSkin, blush01) == 128);
VERDANT_LAYOUT(offsetof(VerdantFruitSkin, blushColor) == 136);
VERDANT_LAYOUT(offsetof(VerdantFruitSkin, blushStreaks01) == 160);
VERDANT_LAYOUT(offsetof(VerdantFruitSkin, blushToward) == 168);
VERDANT_LAYOUT(offsetof(VerdantFruitSkin, stripeContrast01) == 192);
VERDANT_LAYOUT(offsetof(VerdantFruitSkin, russetColor) == 200);
VERDANT_LAYOUT(offsetof(VerdantFruitSkin, lenticelColor) == 224);
VERDANT_LAYOUT(offsetof(VerdantFruitSkin, nettingColor) == 248);
VERDANT_LAYOUT(offsetof(VerdantFruitSkin, pattern) == 272);
VERDANT_LAYOUT(offsetof(VerdantFruitSkin, normal) == 276);
VERDANT_LAYOUT(offsetof(VerdantFruitSkin, skinLengthM) == 280);
VERDANT_LAYOUT(offsetof(VerdantFruitSkin, arcM) == 288);
VERDANT_LAYOUT(offsetof(VerdantFruitSkin, girthM) == 296);
VERDANT_LAYOUT(offsetof(VerdantFruitSkin, stripeCount) == 304);
VERDANT_LAYOUT(offsetof(VerdantFruitSkin, stripeShare01) == 312);
VERDANT_LAYOUT(offsetof(VerdantFruitSkin, fineStripesFromCount) == 320);
VERDANT_LAYOUT(offsetof(VerdantFruitSkin, fineStripesFullCount) == 328);
VERDANT_LAYOUT(offsetof(VerdantFruitSkin, stripeWander01) == 336);
VERDANT_LAYOUT(offsetof(VerdantFruitSkin, russet01) == 344);
VERDANT_LAYOUT(offsetof(VerdantFruitSkin, russetStalkEnd01) == 352);
VERDANT_LAYOUT(offsetof(VerdantFruitSkin, russetStalkBias01) == 360);
VERDANT_LAYOUT(offsetof(VerdantFruitSkin, lenticelSpacingM) == 368);
VERDANT_LAYOUT(offsetof(VerdantFruitSkin, lenticelRadiusRatio) == 376);
VERDANT_LAYOUT(offsetof(VerdantFruitSkin, lenticelSizeSpread01) == 384);
VERDANT_LAYOUT(offsetof(VerdantFruitSkin, lenticelRiseRatio) == 392);
VERDANT_LAYOUT(offsetof(VerdantFruitSkin, oilGlandSpacingM) == 400);
VERDANT_LAYOUT(offsetof(VerdantFruitSkin, glandPitRadiusRatio) == 408);
VERDANT_LAYOUT(offsetof(VerdantFruitSkin, glandPitDepthRatio) == 416);
VERDANT_LAYOUT(offsetof(VerdantFruitSkin, glandDepthSpread01) == 424);
VERDANT_LAYOUT(offsetof(VerdantFruitSkin, nettingSpacingM) == 432);
VERDANT_LAYOUT(offsetof(VerdantFruitSkin, nettingRidgeHalfWidthRatio) == 440);
VERDANT_LAYOUT(offsetof(VerdantFruitSkin, nettingRidgeHeightRatio) == 448);
VERDANT_LAYOUT(offsetof(VerdantFruitSkin, nettingCrossShare01) == 456);
VERDANT_LAYOUT(offsetof(VerdantFruitSkin, nettingCrossSizeRatio) == 464);
VERDANT_LAYOUT(offsetof(VerdantFruitSkin, nettingCrossStrength01) == 472);
VERDANT_LAYOUT(offsetof(VerdantFruitSkin, corkRoughness01) == 480);
VERDANT_LAYOUT(offsetof(VerdantFruitSkin, seed) == 488);

/* Petals: their glTF material, and their pattern over a petal's uv (u across it, 0 .. 1, the
 * middle 0.5; v from its base, 0, to its tip, 1; a corolla tube's u runs round it from 0 to
 * lobeCount, a lobe's width each unit) for the engine's shader. A viewer draws, with e the
 * eye's, v the veins', p the spots' shares (texture's B, R, G):
 *   albedo = mix(mix(mix(colour, eyeColor, e), veinColor, v), spotColor, p)
 * and the light through the petal (DiffuseTransmission) times 1 + 1.5 × edgeTranslucency01 ×
 * m, m the margin's share (texture's A). */
struct VerdantPetalPattern {
  /* The petals as glTF's material (name petals): the reproductive material's, with
   * pbrMetallicRoughness.baseColorTexture the petal's albedo drawn on its own colour, from
   * baseColor at its base to tipColor at its tip (its A the margin's light), and the diffuse
   * transmission's texture that A, its factor raised to match. A glTF mesh's COLOR_0 on it is
   * a vertex's colour over mix(baseColor, tipColor, v) (1 but on a lip of its own colour). */
  VerdantMaterial material;
  /* A petal's colour at its base (v 0) and its tip (v 1), as the plant's petals are coloured
   * (flower.petalAlbedo, petalTipAlbedo). */
  double baseColor[3];
  double tipColor[3];
  /* flower.petalVeinAlbedo, petalEyeAlbedo, petalSpotAlbedo. */
  double veinColor[3];
  double eyeColor[3];
  double spotColor[3];
  /* flower.petalEdgeTranslucency01. */
  double edgeTranslucency01;
  /* A fused corolla's lobes round its tube (flower.petalCount). */
  double lobeCount;
  /* The pattern (PlantMaterials.images, repeating, so a tube's u reads a lobe a unit): R the
   * veins' share, G the spots', B the eye's, A the margin's (0 a petal's middle, 1 its edge
   * and tip). Absent when the images are not baked. */
  uint32_t texture; /* offset of uint32_t; 0: absent */
  uint8_t padding0[4];
  /* In shares of a petal's width (u) and length (v). flower.petalVeinCount (0 .. 30,
   * rounded): veins running from the base, evenly across, to veinReach01 (0.05 .. 1) of the
   * length, fading from veinFadeFrom01 of that reach; each veinHalfWidth01 of their spacing
   * either side of its line (its edge soft from 0.6 to 1.45 of that), wavering by
   * veinWaver01 of the spacing. */
  double veinCount;
  double veinReach01;
  double veinFadeFrom01;
  double veinHalfWidth01;
  double veinWaver01;
  /* flower.petalEyeReach01 (0 .. 0.9): the eye at the petal's base, reaching that far along its
   * middle, eyeRounding01 shorter at its margins, its edge soft over eyeSoftness01 of the reach. */
  double eyeReach01;
  double eyeRounding01;
  double eyeSoftness01;
  /* flower.petalSpotCount (0 .. 80, rounded) and petalSpotReach01 (0.05 .. 1): spots scattered
   * from spotFrom01 to spotReach01 along and spotAcrossFrom01 .. spotAcrossTo01 across, each
   * about spotRadiusRatio × sqrt(the area over the count) in radius, smaller outward (the bake
   * draws them round on a petal 0.8 as wide as long, not at widthRatio). */
  double spotCount;
  double spotReach01;
  double spotFrom01;
  double spotAcrossFrom01;
  double spotAcrossTo01;
  double spotRadiusRatio;
  /* The thin margin edgeTranslucency01 lets more light through: from marginFrom01 of the way
   * from the middle to an edge, and from marginTipFrom01 of the length to the tip. */
  double marginFrom01;
  double marginTipFrom01;
  /* An ordinary petal's width over its length (the outer whorl's, not a lip's or a ray
   * floret's), as the flower is built. */
  double widthRatio;
  /* Where the spots fall (the bake's). */
  uint32_t seed;
  uint8_t padding1[4];
};
VERDANT_LAYOUT(sizeof(VerdantPetalPattern) == 392);
VERDANT_LAYOUT(offsetof(VerdantPetalPattern, material) == 0);
VERDANT_LAYOUT(offsetof(VerdantPetalPattern, baseColor) == 104);
VERDANT_LAYOUT(offsetof(VerdantPetalPattern, tipColor) == 128);
VERDANT_LAYOUT(offsetof(VerdantPetalPattern, veinColor) == 152);
VERDANT_LAYOUT(offsetof(VerdantPetalPattern, eyeColor) == 176);
VERDANT_LAYOUT(offsetof(VerdantPetalPattern, spotColor) == 200);
VERDANT_LAYOUT(offsetof(VerdantPetalPattern, edgeTranslucency01) == 224);
VERDANT_LAYOUT(offsetof(VerdantPetalPattern, lobeCount) == 232);
VERDANT_LAYOUT(offsetof(VerdantPetalPattern, texture) == 240);
VERDANT_LAYOUT(offsetof(VerdantPetalPattern, veinCount) == 248);
VERDANT_LAYOUT(offsetof(VerdantPetalPattern, veinReach01) == 256);
VERDANT_LAYOUT(offsetof(VerdantPetalPattern, veinFadeFrom01) == 264);
VERDANT_LAYOUT(offsetof(VerdantPetalPattern, veinHalfWidth01) == 272);
VERDANT_LAYOUT(offsetof(VerdantPetalPattern, veinWaver01) == 280);
VERDANT_LAYOUT(offsetof(VerdantPetalPattern, eyeReach01) == 288);
VERDANT_LAYOUT(offsetof(VerdantPetalPattern, eyeRounding01) == 296);
VERDANT_LAYOUT(offsetof(VerdantPetalPattern, eyeSoftness01) == 304);
VERDANT_LAYOUT(offsetof(VerdantPetalPattern, spotCount) == 312);
VERDANT_LAYOUT(offsetof(VerdantPetalPattern, spotReach01) == 320);
VERDANT_LAYOUT(offsetof(VerdantPetalPattern, spotFrom01) == 328);
VERDANT_LAYOUT(offsetof(VerdantPetalPattern, spotAcrossFrom01) == 336);
VERDANT_LAYOUT(offsetof(VerdantPetalPattern, spotAcrossTo01) == 344);
VERDANT_LAYOUT(offsetof(VerdantPetalPattern, spotRadiusRatio) == 352);
VERDANT_LAYOUT(offsetof(VerdantPetalPattern, marginFrom01) == 360);
VERDANT_LAYOUT(offsetof(VerdantPetalPattern, marginTipFrom01) == 368);
VERDANT_LAYOUT(offsetof(VerdantPetalPattern, widthRatio) == 376);
VERDANT_LAYOUT(offsetof(VerdantPetalPattern, seed) == 384);

/* A texture's image: width × height texels of 4 bytes (R, G, B, A), row by row from v = 0
 * (the image's first row: glTF's top) and in each row from u = 0; the values linear (not
 * sRGB), but for a baseColorTexture's RGB, sRGB-encoded as glTF reads it. Sampled with
 * mipmaps; clamped to its edges, or repeated both ways when repeat. */
struct VerdantImage {
  uint32_t width;
  uint32_t height;
  VerdantList pixels; /* of uint8_t */
  /* A tile (the bark's maps, the fruit skin's and petals'): glTF's REPEAT wrap; else CLAMP_TO_EDGE. */
  uint8_t repeat; /* 0 or 1 */
  uint8_t padding0[3];
};
VERDANT_LAYOUT(sizeof(VerdantImage) == 20);
VERDANT_LAYOUT(offsetof(VerdantImage, width) == 0);
VERDANT_LAYOUT(offsetof(VerdantImage, height) == 4);
VERDANT_LAYOUT(offsetof(VerdantImage, pixels) == 8);
VERDANT_LAYOUT(offsetof(VerdantImage, repeat) == 16);

/* A texture: its image in PlantMaterials.images, read with the mesh's uv (glTF's
 * TEXCOORD_0). */
struct VerdantTextureInfo {
  uint32_t index;
};
VERDANT_LAYOUT(sizeof(VerdantTextureInfo) == 4);
VERDANT_LAYOUT(offsetof(VerdantTextureInfo, index) == 0);

/* glTF's occlusionTexture: the light let in, in the image's R, strength times its fall from 1. */
struct VerdantOcclusionTextureInfo {
  uint32_t index;
  uint8_t padding0[4];
  double strength;
};
VERDANT_LAYOUT(sizeof(VerdantOcclusionTextureInfo) == 16);
VERDANT_LAYOUT(offsetof(VerdantOcclusionTextureInfo, index) == 0);
VERDANT_LAYOUT(offsetof(VerdantOcclusionTextureInfo, strength) == 8);

/* A leaf's underside (the abaxial face), on the leaves' material: its colour and roughness,
 * and with material.leafSori a fern's sori. With sori and baked images, its own image in place
 * of normalTexture's on back faces: RG the normal as normalTexture's (B out of the face is
 * sqrt(1 - R'² - G'²), R' and G' as -1 .. 1), B the sori's cover (0 .. 1), its albedo mixed
 * toward soriColor by it; A as normalTexture's. A sorus stands out of the underside; the upper
 * face's image has none. glTF has no back-face material: a glTF file gives the back faces a
 * primitive of their own, wound the other way, in a single-sided material whose normalTexture
 * (RG negated, B out of the face) and baseColorTexture (toward soriColor by B) are made from
 * this image. */
struct VerdantLeafUnderside {
  uint32_t texture; /* offset of VerdantNormalTextureInfo; 0: absent */
  uint8_t padding0[4];
  /* material.leafSoriAlbedo. */
  double soriColor[3];
  /* orders[0].leaf.abaxialAlbedo: the underside's albedo, in place of the upper face's. */
  double abaxialColor[3];
  /* The underside's roughness: halfway from the upper face's (roughnessFactor) to 1, as the
   * reference viewer draws it (no thick upper cuticle beneath). */
  double roughness01;
  /* material.leafSori (on Pinnate venation only; else None): a dot on each secondary vein
   * soriFrom01 of the way from the midrib to the margin, or a line along it from soriFrom01 to
   * soriTo01; soriSizeRatio (× the lamina's length) a dot's radius or a line's half-width.
   * A sorus is a low dome, its height soriRiseRatio × its radius, holding back soriShade01 of
   * the light through the leaf. */
  uint8_t sori; /* a VerdantSori */
  uint8_t padding1[7];
  double soriSizeRatio;
  double soriFrom01;
  double soriTo01;
  double soriRiseRatio;
  double soriShade01;
};
VERDANT_LAYOUT(sizeof(VerdantLeafUnderside) == 112);
VERDANT_LAYOUT(offsetof(VerdantLeafUnderside, texture) == 0);
VERDANT_LAYOUT(offsetof(VerdantLeafUnderside, soriColor) == 8);
VERDANT_LAYOUT(offsetof(VerdantLeafUnderside, abaxialColor) == 32);
VERDANT_LAYOUT(offsetof(VerdantLeafUnderside, roughness01) == 56);
VERDANT_LAYOUT(offsetof(VerdantLeafUnderside, sori) == 64);
VERDANT_LAYOUT(offsetof(VerdantLeafUnderside, soriSizeRatio) == 72);
VERDANT_LAYOUT(offsetof(VerdantLeafUnderside, soriFrom01) == 80);
VERDANT_LAYOUT(offsetof(VerdantLeafUnderside, soriTo01) == 88);
VERDANT_LAYOUT(offsetof(VerdantLeafUnderside, soriRiseRatio) == 96);
VERDANT_LAYOUT(offsetof(VerdantLeafUnderside, soriShade01) == 104);

/* The leaves' veins (material.leafVenation not None), on a blade's uv (u across, 0.5 the
 * midrib, 0 and 1 the margins; v along its lamina, 0 its base, 1 its tip). Lengths are ratios
 * of the lamina's length (Ratio); the blade's half-width at v is laminaAspectRatio / 2 ×
 * max(0.08, sin(π v^p)), p = ln 0.5 / ln laminaPeakPos01. A vein is a groove in the upper face
 * (a ridge beneath), (1 - d²)² across (d its distance over its half-width), its depth
 * grooveDepthRatio × relief01 × its half-width, and holds back shade01 × its order's share
 * (midribShade01, secondaryShade01, netShade01) of the light through the lamina. The baked
 * image (Material.normalTexture) is drawn from this; a host may draw its own. */
struct VerdantLeafVenation {
  uint8_t kind; /* a VerdantVenation */
  uint8_t padding0[7];
  /* orders[0].leaf.laminaAspect (0.01 .. 1.6) and laminaPeakPos01 (0.15 .. 0.85): the blade
   * the veins are laid out for. */
  double laminaAspectRatio;
  double laminaPeakPos01;
  /* material.leafVeinPairs (1 .. 100, rounded): Pinnate, the secondaries a side; Parallel, the
   * veins a side beside the midrib; Dichotomous, the veins a side by the tip (rounded up to a
   * power of two: two veins from the base, each forking in two at even steps from forkFrom01
   * over forkSpan01 of the length, turning out over the first half of each step). */
  double veinCount;
  /* material.leafVeinAngleDeg (10 .. 89): a secondary's angle off the midrib where it leaves
   * it. Its course: along = start + x cot(angle) (1 + secondaryArch (x / w)²), x its distance
   * from the midrib and w the blade's greatest half-width, curving toward the tip by the
   * margin. */
  double secondaryAngleDeg;
  /* material.leafVeinRelief01, leafVeinShade01, leafVeinNet01 (the net of veinlets' strength). */
  double relief01;
  double shade01;
  double net01;
  double grooveDepthRatio;
  /* Half-widths: the midrib's at the base, tapering to midribTipRatio of it at the tip
   * (parallelMidribRatio of it on Parallel venation; no midrib on Dichotomous); a secondary's
   * leaving the midrib, secondaryMarginRatio of it at the margin; a parallel or dichotomous
   * vein's; a veinlet's of the net. */
  double midribHalfWidthRatio;
  double midribTipRatio;
  double parallelMidribRatio;
  double secondaryHalfWidthRatio;
  double secondaryMarginRatio;
  double parallelHalfWidthRatio;
  double netHalfWidthRatio;
  double midribShade01;
  double secondaryShade01;
  double netShade01;
  /* The secondaries leave the midrib evenly over secondarySpan01 of the length from
   * secondaryFrom01, the right side's secondaryStagger01 of a spacing on from the left's (0
   * opposite, 0.5 alternate), each a further ± secondaryJitter01 / 2 of it; each fades out
   * from secondaryFadeFrom01 to secondaryFadeTo01 of the way to the margin, looping into the
   * next (brochidodromous). */
  double secondaryFrom01;
  double secondarySpan01;
  double secondaryStagger01;
  double secondaryJitter01;
  double secondaryArch;
  double secondaryFadeFrom01;
  double secondaryFadeTo01;
  double forkFrom01;
  double forkSpan01;
  /* The net: Pinnate, areoles (cells of veinlets) about areoleSizeRatio across, a third of the
   * secondaries' spacing; Parallel, cross-veinlets between neighbouring veins at about
   * areoleSizeRatio steps along, crossVeinletShare01 of them there. */
  double areoleSizeRatio;
  double crossVeinletShare01;
  /* The light a blade's lamina passes on the whole, of what it would without veins (and sori):
   * the mean over its area of 1 - the share held back, from the veins as described (not from
   * the image). A host that draws its own vein texture for DiffuseTransmission divides the
   * transmission's factor by it, as the baked image's factor is divided by its own A's mean. */
  double meanLightPassed01;
  /* Where the net's cells and the secondaries' offsets fall (the bake's). */
  uint32_t seed;
  uint8_t padding1[4];
};
VERDANT_LAYOUT(sizeof(VerdantLeafVenation) == 256);
VERDANT_LAYOUT(offsetof(VerdantLeafVenation, kind) == 0);
VERDANT_LAYOUT(offsetof(VerdantLeafVenation, laminaAspectRatio) == 8);
VERDANT_LAYOUT(offsetof(VerdantLeafVenation, laminaPeakPos01) == 16);
VERDANT_LAYOUT(offsetof(VerdantLeafVenation, veinCount) == 24);
VERDANT_LAYOUT(offsetof(VerdantLeafVenation, secondaryAngleDeg) == 32);
VERDANT_LAYOUT(offsetof(VerdantLeafVenation, relief01) == 40);
VERDANT_LAYOUT(offsetof(VerdantLeafVenation, shade01) == 48);
VERDANT_LAYOUT(offsetof(VerdantLeafVenation, net01) == 56);
VERDANT_LAYOUT(offsetof(VerdantLeafVenation, grooveDepthRatio) == 64);
VERDANT_LAYOUT(offsetof(VerdantLeafVenation, midribHalfWidthRatio) == 72);
VERDANT_LAYOUT(offsetof(VerdantLeafVenation, midribTipRatio) == 80);
VERDANT_LAYOUT(offsetof(VerdantLeafVenation, parallelMidribRatio) == 88);
VERDANT_LAYOUT(offsetof(VerdantLeafVenation, secondaryHalfWidthRatio) == 96);
VERDANT_LAYOUT(offsetof(VerdantLeafVenation, secondaryMarginRatio) == 104);
VERDANT_LAYOUT(offsetof(VerdantLeafVenation, parallelHalfWidthRatio) == 112);
VERDANT_LAYOUT(offsetof(VerdantLeafVenation, netHalfWidthRatio) == 120);
VERDANT_LAYOUT(offsetof(VerdantLeafVenation, midribShade01) == 128);
VERDANT_LAYOUT(offsetof(VerdantLeafVenation, secondaryShade01) == 136);
VERDANT_LAYOUT(offsetof(VerdantLeafVenation, netShade01) == 144);
VERDANT_LAYOUT(offsetof(VerdantLeafVenation, secondaryFrom01) == 152);
VERDANT_LAYOUT(offsetof(VerdantLeafVenation, secondarySpan01) == 160);
VERDANT_LAYOUT(offsetof(VerdantLeafVenation, secondaryStagger01) == 168);
VERDANT_LAYOUT(offsetof(VerdantLeafVenation, secondaryJitter01) == 176);
VERDANT_LAYOUT(offsetof(VerdantLeafVenation, secondaryArch) == 184);
VERDANT_LAYOUT(offsetof(VerdantLeafVenation, secondaryFadeFrom01) == 192);
VERDANT_LAYOUT(offsetof(VerdantLeafVenation, secondaryFadeTo01) == 200);
VERDANT_LAYOUT(offsetof(VerdantLeafVenation, forkFrom01) == 208);
VERDANT_LAYOUT(offsetof(VerdantLeafVenation, forkSpan01) == 216);
VERDANT_LAYOUT(offsetof(VerdantLeafVenation, areoleSizeRatio) == 224);
VERDANT_LAYOUT(offsetof(VerdantLeafVenation, crossVeinletShare01) == 232);
VERDANT_LAYOUT(offsetof(VerdantLeafVenation, meanLightPassed01) == 240);
VERDANT_LAYOUT(offsetof(VerdantLeafVenation, seed) == 248);

/* glTF's normalTexture: a texture of tangent-space normals, scale times their lean. */
struct VerdantNormalTextureInfo {
  uint32_t index;
  uint8_t padding0[4];
  double scale;
};
VERDANT_LAYOUT(sizeof(VerdantNormalTextureInfo) == 16);
VERDANT_LAYOUT(offsetof(VerdantNormalTextureInfo, index) == 0);
VERDANT_LAYOUT(offsetof(VerdantNormalTextureInfo, scale) == 8);

/* One mesh with one material (a recorded organ set evaluated; a template's level decoded).
 * Attributes are per vertex, tightly packed; `index` holds triangles (three per
 * triangle), wound counter-clockwise seen from the side its vertex normals face (outside;
 * a blade's upper face): glTF's front face, and Vulkan's with VK_FRONT_FACE_COUNTER_CLOCKWISE
 * and the viewport flipped to keep +Y up on screen. An optional attribute is absent where the
 * mesh has none. */
struct VerdantMeshStream {
  uint32_t vertexCount;
  /* xyz per vertex. */
  VerdantList position; /* of float */
  /* xyz, unit length. */
  VerdantList normal; /* of float */
  /* uv per vertex: u around (0..1), v along. A blade: u across it (0 .. 1, 0.5 the midrib), v
   * along its lamina (0 its base, 1 its tip; its petiole 0). A part in the petals material: a
   * petal's u across it, a corolla tube's round it 0 .. PetalPattern.lobeCount. */
  VerdantList uv; /* of float */
  /* Albedo per vertex (PlantParams' Albedo: the share of light reflected per linear sRGB
   * primary, 0..1), as the parameters give it. */
  VerdantList color; /* of float */
  /* Keyed albedos (per vertex, as `color`). Leaves have three keys: `color` spring,
   * `color2` summer, `color3` autumn, blended by the season (PlantOutput.seasonKeys).
   * A fruit has two: `color` unripe, `color2` ripe, blended by the instance's ripeness
   * (InstanceSet.timeline). A part without keys has `color` alone. */
  VerdantList color2; /* of float; offset 0: absent */
  VerdantList color3; /* of float; offset 0: absent */
  /* Per-vertex timeline, 4 per vertex, read as an "organ" instance's (see
   * InstanceSet.timeline): meshed leaves and cluster foliage carry when they come out
   * (growth.leafOutTimeYears: they unfold over t0..t1) and fall, flower stalks when they
   * grow and go (a resting fruit's stalk on its fruit's times). A vertex whose size is
   * 0 is not drawn. Cluster foliage (a template's per-vertex timeline) only appears and
   * goes: it has no origin. */
  VerdantList timeline; /* of float; offset 0: absent */
  /* Per-vertex growth origin (xyz): with `timeline`, a viewer draws the vertex at
   * origin + (position - origin) × size (a stalk grows from its site, a meshed leaf
   * unfolds from its base). On any mesh that has it: foliage too. */
  VerdantList origin; /* of float; offset 0: absent */
  /* The vertex's move under the plant's full crop (xyz, metres; PlantOutput.cropLoad):
   * a viewer adds loadOffset × the crop's weight at the season, after any growth from
   * `origin`. Present when the plant bears hanging fruit. */
  VerdantList loadOffset; /* of float; offset 0: absent */
  /* The tube point (index into the plant's tube points, as InstanceSet.attachPoint) each
   * vertex moves with as the wood bends in the wind; 0xffffffff: none. Its `wind` sway is its
   * own beyond that point. Absent: no vertex is attached. */
  VerdantList attachPoint; /* of uint32_t; offset 0: absent */
  /* Wind weights per vertex: sway (0..1, from the base), flutter (0..1), phase (radians). */
  VerdantList wind; /* of float */
  /* Branch order per vertex: axes 0, 1, 2…; leaves at order + 0.5, flowers at + 0.8. */
  VerdantList order; /* of float */
  /* Ambient occlusion per vertex, 0 (dark) .. 1. */
  VerdantList ao; /* of float */
  VerdantList index; /* of uint32_t */
};
VERDANT_LAYOUT(sizeof(VerdantMeshStream) == 116);
VERDANT_LAYOUT(offsetof(VerdantMeshStream, vertexCount) == 0);
VERDANT_LAYOUT(offsetof(VerdantMeshStream, position) == 4);
VERDANT_LAYOUT(offsetof(VerdantMeshStream, normal) == 12);
VERDANT_LAYOUT(offsetof(VerdantMeshStream, uv) == 20);
VERDANT_LAYOUT(offsetof(VerdantMeshStream, color) == 28);
VERDANT_LAYOUT(offsetof(VerdantMeshStream, color2) == 36);
VERDANT_LAYOUT(offsetof(VerdantMeshStream, color3) == 44);
VERDANT_LAYOUT(offsetof(VerdantMeshStream, timeline) == 52);
VERDANT_LAYOUT(offsetof(VerdantMeshStream, origin) == 60);
VERDANT_LAYOUT(offsetof(VerdantMeshStream, loadOffset) == 68);
VERDANT_LAYOUT(offsetof(VerdantMeshStream, attachPoint) == 76);
VERDANT_LAYOUT(offsetof(VerdantMeshStream, wind) == 84);
VERDANT_LAYOUT(offsetof(VerdantMeshStream, order) == 92);
VERDANT_LAYOUT(offsetof(VerdantMeshStream, ao) == 100);
VERDANT_LAYOUT(offsetof(VerdantMeshStream, index) == 108);

/* A template's level: a MeshStream's streams as integers, to hand to the GPU as they are
 * (normalised attributes) and decode in the vertex shader. Per vertex:
 *   position  3 × uint16   positionMin + code / 65535 × positionRange (the level's own box)
 *   normal    2 × int8     a unit normal folded onto an octahedron: x, y = code / 127 (least
 *                          -1), z = 1 - |x| - |y|; where z < 0, x and y each move toward 0 by
 *                          -z; then normalise
 *   uv        2 × uint16   uvMin + code / 65535 × uvRange
 *   color, color2, color3  3 × uint8 each: (code / 255)² × colorMax (square roots, so dark
 *                          colours keep their steps); the keys as MeshStream's
 *   wind      3 × uint8    windMin + code / 255 × windRange
 *   order     uint8        code / 20
 *   ao        uint8        code / 255
 *   timeline  4 × uint8    as an InstanceSet's: 0 always, 255 never, else timelineMin +
 *                          (code - 1) / 253 × timelineRange
 * `index` is 16-bit where the level has at most 65,536 vertices. `origin` and `loadOffset`
 * stay floats (few templates have them). */
struct VerdantTemplateMesh {
  uint32_t vertexCount;
  VerdantList position; /* of uint16_t */
  uint8_t padding0[4];
  double positionMin[3];
  double positionRange[3];
  VerdantList normal; /* of int8_t */
  VerdantList uv; /* of uint16_t */
  double uvMin[2];
  double uvRange[2];
  VerdantList color; /* of uint8_t */
  VerdantList color2; /* of uint8_t; offset 0: absent */
  VerdantList color3; /* of uint8_t; offset 0: absent */
  double colorMax;
  VerdantList wind; /* of uint8_t */
  double windMin[3];
  double windRange[3];
  VerdantList order; /* of uint8_t */
  VerdantList ao; /* of uint8_t */
  VerdantList timeline; /* of uint8_t; offset 0: absent */
  uint32_t timelineMin; /* offset of 4 × double; 0: absent */
  uint32_t timelineRange; /* offset of 4 × double; 0: absent */
  VerdantList origin; /* of float; offset 0: absent */
  VerdantList loadOffset; /* of float; offset 0: absent */
  VerdantIndex index;
  uint8_t padding1[4];
};
VERDANT_LAYOUT(sizeof(VerdantTemplateMesh) == 264);
VERDANT_LAYOUT(offsetof(VerdantTemplateMesh, vertexCount) == 0);
VERDANT_LAYOUT(offsetof(VerdantTemplateMesh, position) == 4);
VERDANT_LAYOUT(offsetof(VerdantTemplateMesh, positionMin) == 16);
VERDANT_LAYOUT(offsetof(VerdantTemplateMesh, positionRange) == 40);
VERDANT_LAYOUT(offsetof(VerdantTemplateMesh, normal) == 64);
VERDANT_LAYOUT(offsetof(VerdantTemplateMesh, uv) == 72);
VERDANT_LAYOUT(offsetof(VerdantTemplateMesh, uvMin) == 80);
VERDANT_LAYOUT(offsetof(VerdantTemplateMesh, uvRange) == 96);
VERDANT_LAYOUT(offsetof(VerdantTemplateMesh, color) == 112);
VERDANT_LAYOUT(offsetof(VerdantTemplateMesh, color2) == 120);
VERDANT_LAYOUT(offsetof(VerdantTemplateMesh, color3) == 128);
VERDANT_LAYOUT(offsetof(VerdantTemplateMesh, colorMax) == 136);
VERDANT_LAYOUT(offsetof(VerdantTemplateMesh, wind) == 144);
VERDANT_LAYOUT(offsetof(VerdantTemplateMesh, windMin) == 152);
VERDANT_LAYOUT(offsetof(VerdantTemplateMesh, windRange) == 176);
VERDANT_LAYOUT(offsetof(VerdantTemplateMesh, order) == 200);
VERDANT_LAYOUT(offsetof(VerdantTemplateMesh, ao) == 208);
VERDANT_LAYOUT(offsetof(VerdantTemplateMesh, timeline) == 216);
VERDANT_LAYOUT(offsetof(VerdantTemplateMesh, timelineMin) == 224);
VERDANT_LAYOUT(offsetof(VerdantTemplateMesh, timelineRange) == 228);
VERDANT_LAYOUT(offsetof(VerdantTemplateMesh, origin) == 232);
VERDANT_LAYOUT(offsetof(VerdantTemplateMesh, loadOffset) == 240);
VERDANT_LAYOUT(offsetof(VerdantTemplateMesh, index) == 248);

struct VerdantTemplate {
  uint64_t id; /* hash64 */
  uint8_t kind; /* a VerdantTemplateKind */
  uint8_t padding0[3];
  /* One material per part: a blade or shoot has one ('leaves'); a cluster has 'wood'
   * and 'leaves'. Each part at levels of detail, finest first: lods[0] is the full
   * shape; a level may be null where it would not be coarser than the one before. With
   * lodDeviationM, its first n levels (n its length) are each the full shape, drawn to one of
   * HostOptions.outlineToleranceM's tolerances, and the coarse levels below follow them. */
  VerdantList parts; /* of VerdantTemplatePart */
  /* How a viewer picks a coarse level (those after the full ones: from lods[n], n
   * lodDeviationM's length, else 1). "rows": a blade, drawn at the coarsest level whose rows
   * (lodRows[level], 0 = all, as at each full level; 1 is a two-triangle kite) are a few pixels apart. Levels past
   * the kite have a share of a row (0.5, 0.25), drawn where the kite's one row would be that
   * share of those pixels: a compound leaf as one blade as wide as keeps its area, and a
   * cluster of blades keeping every 2nd then every 4th leaf, each grown to keep the area.
   * "needles": a needle shoot keeping every 1st, 2nd, 4th, 8th, 16th needle while one
   * needle (needleWidth, m) stays a pixel wide; each kept needle widened by its step (a short
   * broad needle that would grow wider than 0.7 of its length keeps more), a
   * four-sided spike at the first three levels and a flat blade at the last two (two
   * triangles back to back, each a quarter turn from the last kept needle's). A cluster's
   * foliage part uses its foliage's kind with lodSize, and its wood part is drawn at the
   * level picked for the foliage
   * (from the third level on its twigs keep only the rings their line needs to stay within
   * half a pixel where that level is picked, with half the sides at the last two; the
   * second is null). "hull": a flower or fruit, drawn at lods[n] where it is a few pixels
   * across (lodSize; the reference viewer: under 12) and at lods[n + 1], if there, where it
   * is smaller still (under 4). A fruit's lods[n] is its hull: four rings of six sides
   * along +Z closed to a point at each end, each ring an ellipse fitted to the fruit's
   * vertices in that quarter of its length and coloured as their mean (both colour keys).
   * Its lods[n + 1] is an octahedron: the hull's two ends and the four ends of its widest
   * ring's axes, grown about its middle to the hull's surface area, so it covers as many
   * pixels on average. A flower's lods[n] is a six-sided cone from its base to the height
   * of its outer whorl's petal tips, as wide as those petals reach (drawn in to the
   * petals' area where they cover less), coloured as they are from base to tip. "none":
   * no coarse level (a flower or fruit of no more triangles than these; a ray, a spikelet, a
   * disc, a terminal bud). "distance": reserved. */
  uint8_t lodKind; /* a VerdantLodKind */
  uint8_t padding1[3];
  VerdantList lodRows; /* of double; offset 0: absent */
  /* With HostOptions.outlineToleranceM (a tolerance > 0, or a list of them), a template it
   * shapes (a blade's leaf, a fruit with a body or calyx): how far each of its full levels,
   * lods[0] .. lods[n - 1], lies from the shape it stands for, one a tolerance in its order
   * (m; a leaf's at its longest instance, a fruit's at its full size): the greatest distance of
   * its blades' outlines (teeth and lobes too) and arches from the chords between their rows,
   * or of its fruit bodies' profiles, bends and sections and its calyces from their rings,
   * sides, stacks and slices. At most the tolerance where that is > 0, but where a blade turns
   * sharper than its rows can follow (its spans stop at 1/2048 of it, its rows at 768: a
   * rounded tip's); a 0's is its level as without the option. A viewer draws the coarsest full
   * level whose distance is under about a pixel, lods[0] nearer, and from lods[n] on picks as
   * lodKind says. Absent otherwise (lods[0] the only full level, as it is for a template the
   * tolerance doesn't shape: a flower, needles, a twig cluster). */
  VerdantList lodDeviationM; /* of double; offset 0: absent */
  uint32_t needleWidth; /* offset of double; 0: absent */
  /* In template units, times the instance's scale to pick a level. A cluster: one leaf's
   * length ("rows") or one needle's width ("needles"). A
   * compound leaf: its longest leaflet's length (absent: the leaf's own length, 1). A
   * fruit ("hull"): its length along Z. A flower ("hull"): its corolla's width or its depth,
   * the greater. */
  uint32_t lodSize; /* offset of double; 0: absent */
  /* How its sets' timelines read (see InstanceSet.timeline): "organ" (a flower, a
   * leaf, a needle shoot) or "fruit". A flower or fruit is built full size (open, or grown
   * and unripe), its stalk end at the origin, along +Z, in metres. */
  uint32_t timeline; /* offset of VerdantTimelineKind; 0: absent */
  /* A fruit: a simple shape for physics when it falls, in the template's units (a
   * capsule along +Z from the origin); scaled by the instance. massKg: the fruit's mass
   * at full size (fruit.densityKgPerM3 times the volume the template's mesh encloses,
   * not the capsule's); a fruit at size k (its timeline) weighs massKg × k³. */
  uint32_t collider; /* offset of VerdantFruitCollider; 0: absent */
  /* The box round its finest level (every part's lods[0]; with each vertex where the
   * full crop moves it), in the template's units. An instance's box is it turned and
   * scaled: centre position + scale · rotate(q, centre), half extent along world axis k
   * scale · Σ_j |R[k][j]| · half[j] (R the rotation's matrix). For culling an instance,
   * or the size of a card that stands in for it. */
  VerdantBounds bounds;
};
VERDANT_LAYOUT(sizeof(VerdantTemplate) == 104);
VERDANT_LAYOUT(offsetof(VerdantTemplate, id) == 0);
VERDANT_LAYOUT(offsetof(VerdantTemplate, kind) == 8);
VERDANT_LAYOUT(offsetof(VerdantTemplate, parts) == 12);
VERDANT_LAYOUT(offsetof(VerdantTemplate, lodKind) == 20);
VERDANT_LAYOUT(offsetof(VerdantTemplate, lodRows) == 24);
VERDANT_LAYOUT(offsetof(VerdantTemplate, lodDeviationM) == 32);
VERDANT_LAYOUT(offsetof(VerdantTemplate, needleWidth) == 40);
VERDANT_LAYOUT(offsetof(VerdantTemplate, lodSize) == 44);
VERDANT_LAYOUT(offsetof(VerdantTemplate, timeline) == 48);
VERDANT_LAYOUT(offsetof(VerdantTemplate, collider) == 52);
VERDANT_LAYOUT(offsetof(VerdantTemplate, bounds) == 56);

/* A template's part in one material. */
struct VerdantTemplatePart {
  uint8_t material; /* a VerdantPartMaterial */
  uint8_t padding0[3];
  /* Its levels of detail, finest first: lods[0] is the full shape; a level is null where it
   * would not be coarser than the one before (Template.lodDeviationM: the full levels). */
  VerdantList lods; /* of offsets (0: absent) of VerdantTemplateMesh */
  /* With HostOptions.leafCards, a leaves part of a "rows" template (a blade, a compound
   * leaf, a twig cluster's foliage): its coarse levels as cards. Absent otherwise. */
  uint32_t cards; /* offset of VerdantLeafCards; 0: absent */
};
VERDANT_LAYOUT(sizeof(VerdantTemplatePart) == 16);
VERDANT_LAYOUT(offsetof(VerdantTemplatePart, material) == 0);
VERDANT_LAYOUT(offsetof(VerdantTemplatePart, lods) == 4);
VERDANT_LAYOUT(offsetof(VerdantTemplatePart, cards) == 12);

/* A leaves part's coarse levels as cards (HostOptions.leafCards): flat quads whose outline
 * is a mask baked from the part's full level, drawn with PlantMaterials.leafCards (alpha
 * tested) where its levels are picked by distance as before. */
struct VerdantLeafCards {
  /* lods[fromLevel] is the cards: the first level whose lodRows is at most 2, where one of
   * the part's leaves is a few pixels long (the reference viewer: 8 or fewer). The levels
   * after it are null; those before it are meshes in the part's own material. */
  uint32_t fromLevel;
  /* The cards, two triangles each (vertices 4k .. 4k + 3 card k's): one for a leaf, on the
   * plane that best fits its full level (the mean of its triangles' normals; its v along
   * the leaf's +Z); for a twig cluster, three planes, one square on to each axis of its
   * template's frame through its box's middle, and where its leaves have a per-vertex
   * timeline, those three for each of up to four groups of them by when they are gone (a
   * quarter of its leaves each), so autumn thins the cluster group by group; groups whose
   * median times are under 0.02 years apart are one. Never more triangles than the part's
   * coarsest mesh level: groups are joined to fit, and a part where even one card for each
   * plane is more keeps its meshes (no `cards`). Each card's
   * normal is its plane's (the mask's RGB is the leaves'); its other streams its leaves' as
   * they are near that corner (colours, wind, order, ao weighted by nearness), and its
   * timeline the median of its group's. */
  uint32_t count;
  /* The outline: A the share of each texel the part's full level (lods[0]) covers, seen
   * square on to the card (4 × 4 samples a texel); RGB the normal there of the leaf nearest
   * the card's face (a face turned away, turned back), as glTF's normal map in the card's
   * frame: 0.5 + 0.5 × the normal, R along +u, G along -v, B out of the card (bare texels
   * 0.5, 0.5, 1). It keeps a card's shading the leaves': their tilts, curl and up-bias. 128 texels along each card's
   * longer side, with an empty border of 2; card k's tile in rows below card k + 1's, its uv
   * the tile's corners. Clamped to its edges. Its mip levels' alpha wants scaling so the share
   * of texels at or above alphaCutoff stays the full level's: a plain box filter's mean falls
   * under the cutoff where leaves are sparse (a compound leaf, a cluster), and the cards fade
   * away at a distance. */
  VerdantImage mask;
};
VERDANT_LAYOUT(sizeof(VerdantLeafCards) == 28);
VERDANT_LAYOUT(offsetof(VerdantLeafCards, fromLevel) == 0);
VERDANT_LAYOUT(offsetof(VerdantLeafCards, count) == 4);
VERDANT_LAYOUT(offsetof(VerdantLeafCards, mask) == 8);

/* A fruit's capsule along +Z from the origin, in the template's units. */
struct VerdantFruitCollider {
  /* type: "capsule" */
  double radius;
  double height;
  double massKg;
};
VERDANT_LAYOUT(sizeof(VerdantFruitCollider) == 24);
VERDANT_LAYOUT(offsetof(VerdantFruitCollider, radius) == 0);
VERDANT_LAYOUT(offsetof(VerdantFruitCollider, height) == 8);
VERDANT_LAYOUT(offsetof(VerdantFruitCollider, massKg) == 16);

/* The copies of one template in a plant (one set per template and normal up-bias),
 * quantised: 24 bytes an instance, plus optional streams where the set needs them.
 * Multi-byte values are little-endian. A viewer decodes with the set's ranges (unorm:
 * an unsigned integer over its maximum, 0..1; snorm: a signed one over its maximum,
 * -1..1, clamped).
 *
 * An instance is a rigid placement with one scale: a template vertex p (and normal n)
 * is placed at position + scale · rotate(q, p). A template is built in its own frame (a
 * blade along +Z from 0 to 1; a flower or fruit full size along +Z in metres; a twig
 * cluster upright, Y up, turned so its base leaves its parent along the twig it
 * replaces).
 *
 * | bytes | type | meaning |
 * |---|---|---|
 * | 0..5   | unorm16 × 3 | position: positionMin + value × positionRange (plant frame, m) |
 * | 6..7   | float16 | scale (template units to metres) |
 * | 8..15  | snorm16 × 4 | rotation, a unit quaternion x, y, z, w (w ≥ 0) |
 * | 16     | unorm8 | ambient occlusion (multiplies the template's) |
 * | 17     | unorm8 | colour scale: colorRange[0] + value × (colorRange[1] - colorRange[0]), multiplies the template's colour |
 * | 18     | unorm8 | wind sway of its own (beyond its attachPoint; with none, from the plant's base): value × swayMax |
 * | 19     | unorm8 | wind flutter (added to the template's, at most 1) |
 * | 20..21 | unorm16 | wind phase: phaseRange[0] + value × (phaseRange[1] - phaseRange[0]) (radians) |
 * | 22     | uint8 | branch order × 20 (leaves at order + 0.5, flowers at + 0.8) |
 * | 23     | snorm8 | pigment: value × pigmentMax is the exponent e of its colour × (colour / its greatest channel)^e (each key's); 0 in sets with no pigmentMax |
 *
 * The shading normal is rotated, then leant toward the plant's +Y by `normalUp` (0..1:
 * normalize(mix(n, up, normalUp)); foliage shading). */
struct VerdantInstanceSet {
  uint64_t templateId; /* hash64 */
  /* Number of instances. */
  uint32_t count;
  /* count × 24 bytes (see InstanceSet). */
  VerdantList instances; /* of uint8_t */
  uint8_t padding0[4];
  /* Position decode: min corner and size of the set's box (a size may be 0). */
  double positionMin[3];
  double positionRange[3];
  double colorRange[2];
  double swayMax;
  double phaseRange[2];
  /* How far shading normals lean toward +Y (the same for the whole set). */
  double normalUp;
  /* Leaves, needle shoots and twig clusters: byte 23's scale (see the table; a cluster's
   * leaves also each have their own in its template's colours). 0: none. */
  double pigmentMax;
  /* Organs and fruit (a template with `timeline`): when each comes and goes, 4 times in
   * the plant's year (season units: 0 start of spring; each flower's own stage and cycle
   * already in them: a time past 1 or below 0 is next or last year). This stream is
   * count × 4 bytes, one code per time: 0 "always" (there from before the year: decode
   * as -2), 255 "never" (a fruit nothing makes fall: decode as 3), and 1 .. 254 the time
   * timelineMin[k] + (code - 1) / 253 × timelineRange[k]. Absent when the whole set
   * shares its times: then they are timelineMin (with -2 and 3 for always and never)
   * and timelineRange is 0. Leaves and needle shoots that fall come out at t0,
   * are full size at t1 and fall at t2 = t3; the others are there all year. A viewer
   * takes the season ph and, with ramp(a, b) = clamp((ph - a) / (b - a), 0, 1) (a step at
   * a when b ≤ a):
   *
   * | timeline | 0 | 1 | 2 | 3 | size (scales the placement) | ripeness (color to color2) |
   * |---|---|---|---|---|---|---|
   * | organ | appears | full | goes | gone | ph < t2 ? ramp(t0, t1) : 1 - ramp(t2, t3) | 0 |
   * | fruit | set | full size, colour breaks | ripe | falls | ph ≥ t3 or ph < t0 ? 0 : s + (1 - s) ramp(t0, t1) | ramp(t1, t2) |
   *
   * (s: sizeAtSet, 0 when absent.)
   *
   * A fruit that splits open (fruit.valveCount) is two sets of two templates, closed and
   * open, one instance each per fruit at the same placement and index: the closed one's t2
   * and t3 are both its ripe time, the open one's t0 .. t2 are that time and its t3 the
   * fall, so one is drawn at a time. The open one's massKg is the closed one's, and only it
   * falls (litter).
   *
   * Rounding keeps each instance's order (t0 rounds down, t1 up, t2 down, t3 up). The
   * instance's index is stable: a game can hide one fruit and spawn it as its own object
   * (its template's mesh and collider at the instance's placement, size and ripeness).
   * A cycle that runs past the year's end is also in the set as last year's (times less
   * one, on last year's growth: another place on the plant), one that starts before it
   * as next year's (times plus one); a part no season in 0 .. 1 shows is left out. */
  VerdantList timeline; /* of uint8_t; offset 0: absent */
  uint32_t timelineMin; /* offset of 4 × double; 0: absent */
  uint32_t timelineRange; /* offset of 4 × double; 0: absent */
  /* Flowers and fruit that droop: count × 4 bytes, int8 × 2 the bend's direction
   * (snorm, in the template's XY), then unorm16 its curvature × bendMax (radians per
   * template unit along Z). A vertex p is bent first, along a circular arc toward that
   * direction over z, then placed. Absent: no instance bends. */
  VerdantList bend; /* of uint8_t; offset 0: absent */
  uint32_t bendMax; /* offset of double; 0: absent */
  /* Fruit that nods as it ripens (radians at full ripeness): with the ripeness r of its
   * timeline, a vertex p, after any bend, turns about the template's origin by r × ripeNod,
   * +Z toward +Y (about −X), before it is placed. Absent: none nods. */
  uint32_t ripeNod; /* offset of double; 0: absent */
  /* Fruit's size as it sets, a share of its full size (the timeline's s). Absent: 0. */
  uint32_t sizeAtSet; /* offset of double; 0: absent */
  /* count × 3 snorm16 × loadOffsetMax: each instance's move under the full crop (as
   * MeshStream.loadOffset, metres), added to its position times the crop's weight at the
   * season. Present when some instance in the set moves. */
  VerdantList loadOffset; /* of int16_t; offset 0: absent */
  uint32_t loadOffsetMax; /* offset of double; 0: absent */
  /* Flowers and fruit: count × 3 snorm16 × loadTurnMax, each instance's turn under the full
   * crop beyond its rotation as drawn, as an axis times its angle (radians, plant frame), the
   * turn of the wood that carries it: with its loadOffset, its frame in the loaded state, so it
   * stays on its stalk's end and turns as the stalk's end does. At the crop's weight c a host
   * turns it about its position by c × loadTurn (q' = rotation(c × loadTurn) q), as
   * PlantOutput.cropLoad says. Absent: the set's instances keep their turn (leaves, needle
   * shoots and twig clusters, and sets nothing turns). */
  VerdantList loadTurn; /* of int16_t; offset 0: absent */
  uint32_t loadTurnMax; /* offset of double; 0: absent */
  /* Growth playback (as TubeGrowth): the years each instance shows, [appear, gone), in years
   * since the plant began. count × 2 unorm16: appear = code / 65534 × lifeMax; gone the
   * same, or 65535 for "still there at the plant's age". lifeMax is the plant's age (the
   * tubes' `age`). A set holds every leaf, needle shoot and juvenile leaf the plant ever
   * carried up to its age, those gone by then too (and every knot, burl and branch scar,
   * each a run of instances as its stem thickens): at growth time t (0 .. lifeMax) a
   * viewer draws instance i only while appear ≤ t < gone, so at t = lifeMax it draws the
   * plant as generated. Leaves grow with the plant: at time t scale every leaf and needle
   * set's instances by (0.38 + 0.62 x) / (0.38 + 0.62 a), x = max(0.08, t / years), a the
   * same at lifeMax (years: the tubes' `years`, growth.yearsToMaturity).
   * Appear rounds down and gone up. Flowers and fruit carry the year their site first
   * flowers (gone 65535: from then they follow their timeline every year); twig clusters
   * the years their root axis stands (a viewer can grow one in from its appear year).
   * Absent: every instance is there all the plant's life (rosettes' leaves, for now). */
  VerdantList life; /* of uint16_t; offset 0: absent */
  uint32_t lifeMax; /* offset of double; 0: absent */
  /* Growth playback: its instances swell from the year each appears to the plant's maturity
   * (tubers). Their size is the one at lifeMax; at growth time t scale each about its
   * position by g(t) / g(lifeMax), g(x) = s² (3 - 2 s), s = clamp((x - appear) /
   * (years - appear), 0, 1) (years: the tubes' `years`), and leave it out while g(t) < 0.05. */
  uint8_t swells; /* 0 or 1 */
  /* Fallen leaves lying on the ground under the plant (growth.leafLitterYears): flat on
   * the substrate, face up, where they fell (each up to 0.3 of its fall from under
   * where it grew). Those on the ground at the plant's age, each in `life` from the year it
   * fell (never gone, being there at the age); no wind, no timeline: there all year.
   * Fallen fruit (fruit.groundYears) likewise, lying on their sides, each up to 0.1 of its
   * fall (0.3 winged) from under where it hung; ripe, with a fruit timeline from the fall
   * till it is gone (t0 = t1 = t2 the fall), or there all year when they lie a year or more.
   * Neither at 0 g, where nothing lands. */
  uint8_t litter; /* 0 or 1 */
  uint8_t padding1[2];
  /* Growth playback: the tube (PlantOutput.tubes, its index) whose growing tip carries
   * each instance, 0xffffffff none: flowers and fruit at an axis's apex. The instance's
   * place is where it is at lifeMax; at growth time t it moves by tip(t) - tip(lifeMax),
   * tip(x) the tube's growing tip at x (TubeGrowth: the last point formed, or partway
   * to the next), so it stays on the shoot as the shoot grows. Absent: none moves. */
  VerdantList anchorTube; /* of uint32_t; offset 0: absent */
  /* The tube point (PlantOutput.tubes, its index) each instance moves with, 0xffffffff none:
   * as the wood bends (WindRig, or an engine's own), an instance is carried by its point's
   * move and turn, and sways on its own only by its sway byte. Absent: none has one. */
  VerdantList attachPoint; /* of uint32_t; offset 0: absent */
  uint8_t padding2[4];
};
VERDANT_LAYOUT(sizeof(VerdantInstanceSet) == 224);
VERDANT_LAYOUT(offsetof(VerdantInstanceSet, templateId) == 0);
VERDANT_LAYOUT(offsetof(VerdantInstanceSet, count) == 8);
VERDANT_LAYOUT(offsetof(VerdantInstanceSet, instances) == 12);
VERDANT_LAYOUT(offsetof(VerdantInstanceSet, positionMin) == 24);
VERDANT_LAYOUT(offsetof(VerdantInstanceSet, positionRange) == 48);
VERDANT_LAYOUT(offsetof(VerdantInstanceSet, colorRange) == 72);
VERDANT_LAYOUT(offsetof(VerdantInstanceSet, swayMax) == 88);
VERDANT_LAYOUT(offsetof(VerdantInstanceSet, phaseRange) == 96);
VERDANT_LAYOUT(offsetof(VerdantInstanceSet, normalUp) == 112);
VERDANT_LAYOUT(offsetof(VerdantInstanceSet, pigmentMax) == 120);
VERDANT_LAYOUT(offsetof(VerdantInstanceSet, timeline) == 128);
VERDANT_LAYOUT(offsetof(VerdantInstanceSet, timelineMin) == 136);
VERDANT_LAYOUT(offsetof(VerdantInstanceSet, timelineRange) == 140);
VERDANT_LAYOUT(offsetof(VerdantInstanceSet, bend) == 144);
VERDANT_LAYOUT(offsetof(VerdantInstanceSet, bendMax) == 152);
VERDANT_LAYOUT(offsetof(VerdantInstanceSet, ripeNod) == 156);
VERDANT_LAYOUT(offsetof(VerdantInstanceSet, sizeAtSet) == 160);
VERDANT_LAYOUT(offsetof(VerdantInstanceSet, loadOffset) == 164);
VERDANT_LAYOUT(offsetof(VerdantInstanceSet, loadOffsetMax) == 172);
VERDANT_LAYOUT(offsetof(VerdantInstanceSet, loadTurn) == 176);
VERDANT_LAYOUT(offsetof(VerdantInstanceSet, loadTurnMax) == 184);
VERDANT_LAYOUT(offsetof(VerdantInstanceSet, life) == 188);
VERDANT_LAYOUT(offsetof(VerdantInstanceSet, lifeMax) == 196);
VERDANT_LAYOUT(offsetof(VerdantInstanceSet, swells) == 200);
VERDANT_LAYOUT(offsetof(VerdantInstanceSet, litter) == 201);
VERDANT_LAYOUT(offsetof(VerdantInstanceSet, anchorTube) == 204);
VERDANT_LAYOUT(offsetof(VerdantInstanceSet, attachPoint) == 212);

/* How a plant's tubes sway in the wind, tube for tube and point for point with its TubeSet.
 * The wood is a beam (orders.tropism.stemModulusGpa) under the wind's pressure on its bark
 * and its leaves; each tube bends from where it leaves its parent and is carried by its
 * parent's move and turn there, as a skin follows its bones.
 *
 * Tube records, 4 bytes each:
 *
 * | bytes | type | meaning |
 * |---|---|---|
 * | 0..1 | unorm16 | frequency: value / 65535 × frequencyMax (Hz), the tube's first bending mode with all it bears; 0: none of its own (a spur, a root: it moves as its parent does where it leaves it) |
 * | 2    | unorm8 | phase: value / 255 × 2π (radians) |
 * | 3    | | 0 |
 *
 * Point records, 4 bytes each:
 *
 * | bytes | type | meaning |
 * |---|---|---|
 * | 0..1 | unorm16 | turn: value / 65535 × turnMax (radians), the tube's own bend at the point from its base under the reference wind (a point's segment to the next turns by the next point's turn less its own, about the axis across it and the wind) |
 * | 2    | unorm8 | free: value / 255; 0 where a support holds the point (it stays where it is, and what it bears moves from there) |
 * | 3    | | 0 |
 *
 * A viewer scales the turns by the wind's pressure, (speed / referenceSpeedMps)², and moves
 * them about that with each tube's frequency and phase (docs/tubes.md). */
struct VerdantWindRig {
  /* The wind speed the turns are for (m/s). */
  double referenceSpeedMps;
  /* tubeCount × 4 bytes. */
  VerdantList tubes; /* of uint8_t */
  double frequencyMax;
  /* pointCount × 4 bytes. */
  VerdantList points; /* of uint8_t */
  double turnMax;
};
VERDANT_LAYOUT(sizeof(VerdantWindRig) == 40);
VERDANT_LAYOUT(offsetof(VerdantWindRig, referenceSpeedMps) == 0);
VERDANT_LAYOUT(offsetof(VerdantWindRig, tubes) == 8);
VERDANT_LAYOUT(offsetof(VerdantWindRig, frequencyMax) == 16);
VERDANT_LAYOUT(offsetof(VerdantWindRig, points) == 24);
VERDANT_LAYOUT(offsetof(VerdantWindRig, turnMax) == 32);

/* A tube set's history: with it a viewer makes the set of any time t from 0 to `age`
 * (years since the plant began), and draws that as it draws any set (output.js tubesAt
 * does it on the CPU; the reference viewer on the GPU, docs/tubes.md). The set of time t
 * has the same tubes and points, and of each point:
 * - a tube stands from its first point forming until its death, and draws its points
 *   formed by t and the next one, its tip, placed between the last formed point k and
 *   the next's own place by (t - formed[k]) / (formed[k + 1] - formed[k]); a tube not
 *   standing draws none. A formed point never moves;
 * - its radius is linear between its six keys, held before the first and after the last
 *   (wood only thickens; a root steps to its pillar's shape where it reaches the ground);
 * - its ambient occlusion is from aoKeys.
 * Everything else is as in the set.
 *
 * With a growth stream the set holds every tube the plant ever grew: one shed by `age`
 * has its points (where they were at its death, with its radius then) and draws none.
 * A dead axis standing on (wood.deadBranchYearsPerCm) has its death where it falls: its radius
 * keys end where its wood died, and at `age` its points' tint is dead bark (tintColors[0]).
 *
 * Tube records, 4 bytes each, little-endian, tube for tube with the set's:
 *
 * | bytes | type | meaning |
 * |---|---|---|
 * | 0..1 | uint16 | points the tube has (from its first point) |
 * | 2..3 | unorm16 | death: value / 65534 × age (rounded down); 65535: stands at `age` |
 *
 * Point records, 16 bytes each, point for point with the set's:
 *
 * | bytes | type | meaning |
 * |---|---|---|
 * | 0..1   | unorm16 | formed: value / 65535 × timeMax (years); key 0's time. A tip still growing at `age`: age |
 * | 2..3   | unorm16 | the largest key's radius: value / 65535 × radiusMax (m) |
 * | 4..8   | unorm8 × 5 | keys 1..5's times: formed + value / 255 × (end - formed), end = min(age, the tube's death) |
 * | 9..14  | unorm8 × 6 | keys 0..5's radii: the largest's × (value / 255)² |
 * | 15     | unorm8 | when the point's lobes under limbs (its TubeSet point's bytes 12..15) begin: value / 255 × age, its limbs' latest first point's formed (rounded up); they grow in linearly to `age` and show none before | */
struct VerdantTubeGrowth {
  /* The plant's age (years since it began): the time the set itself shows. */
  double age;
  /* Time decode (years): at least age. */
  double timeMax;
  /* Radius decode (m) of these records (the set's own radiusMax is its points'). */
  double radiusMax;
  /* tubeCount × 4 bytes. */
  VerdantList tubes; /* of uint8_t */
  /* pointCount × 16 bytes. */
  VerdantList points; /* of uint8_t */
  /* pointCount × 4 unorm8: each point's ambient occlusion (as its record's byte 10) at
   * 1, 2, 4 and 6 eighths of `age`; the record's is at `age`. At time t a point's AO is
   * linear between those five times and held before the first, so the bark of a young
   * plant played back is lit as the young crown lit it, not the grown one. Absent: the
   * record's at every time. */
  VerdantList aoKeys; /* of uint8_t; offset 0: absent */
  /* The lobes under limbs shed by `age` (TubeSet.crossSection): their trunk swelled under them
   * while they lived and has grown over them since, so the set at `age` has none of them.
   * Records of 12 bytes, a point's each, little-endian: bytes 0..3 the point (uint32), 4..7 its
   * two lobes (snorm8 × 4 × lobeMax, as a point's bytes 12..15), 8..10 when they began, were
   * shed and were grown over (unorm8 × 3: value / 255 × age; the last of the point's limbs'
   * each: the trunk's radius there grown by the limb's), 11 0. At time t a point's lobes are
   * its own (bytes 12..15, grown in from byte 15 of its record here) plus these × s, s rising
   * linearly from 0 when they began to 1 when shed and falling back to 0 when grown over (0
   * outside), the sum clamped to ±lobeMax. Absent: no limb with a lobe was shed. */
  VerdantList shedLobes; /* of uint8_t; offset 0: absent */
};
VERDANT_LAYOUT(sizeof(VerdantTubeGrowth) == 56);
VERDANT_LAYOUT(offsetof(VerdantTubeGrowth, age) == 0);
VERDANT_LAYOUT(offsetof(VerdantTubeGrowth, timeMax) == 8);
VERDANT_LAYOUT(offsetof(VerdantTubeGrowth, radiusMax) == 16);
VERDANT_LAYOUT(offsetof(VerdantTubeGrowth, tubes) == 24);
VERDANT_LAYOUT(offsetof(VerdantTubeGrowth, points) == 32);
VERDANT_LAYOUT(offsetof(VerdantTubeGrowth, aoKeys) == 40);
VERDANT_LAYOUT(offsetof(VerdantTubeGrowth, shedLobes) == 48);

struct VerdantHairs {
  /* How long they stand from the surface (m). */
  double lengthM;
  /* How densely they cover it (leafPubescence01, reproductivePubescence01): glabrous 0, a hispid
   * leaf about 0.6, a felt or a kiwi's fur about 0.9 (most of the surface hidden seen square on). */
  double cover01;
  /* Linear albedo. */
  double color[3];
};
VERDANT_LAYOUT(sizeof(VerdantHairs) == 40);
VERDANT_LAYOUT(offsetof(VerdantHairs, lengthM) == 0);
VERDANT_LAYOUT(offsetof(VerdantHairs, cover01) == 8);
VERDANT_LAYOUT(offsetof(VerdantHairs, color) == 16);

/* A bark pattern's own measures, as its maps are drawn with its shape (BarkShape): sizes are
 * ratios of the pattern size (BarkExtras.scaleM), round the stem (width) and along it
 * (length); depths and heights are shares of the furrow's depth (BarkExtras.furrowDepthM);
 * tones are the spread of the bark colour's brightness, ± half of it. Nominal: the maps round
 * each to a whole number of cells over their tile. 0 where the pattern has no such thing. */
struct VerdantBarkMeasures {
  /* The pattern's unit: Furrowed a ridge with its furrow (its width the ridges' spacing, its
   * length its run between partings); Plated a plate; Scaly a flake; Fibrous a strip;
   * PeelingPapery a sheet; ExfoliatingPatches a shed patch; Lenticellate a lenticel's length
   * and the rows' spacing; RingScarred the rings' spacing (length); LeafBases a leaf base. */
  double unitWidthRatio;
  double unitLengthRatio;
  /* Furrowed: the blocks a ridge is cracked into, their width and length (at
   * crackSpacingRatio, or the pattern's own net); the cross-cracks' depth and half-width. */
  double blockWidthRatio;
  double blockLengthRatio;
  double crossCrackDepth01;
  double crossCrackHalfWidthRatio;
  /* Furrowed: fine fissures along the ridges' tops, their spacing round the stem, their
   * length and their depth. */
  double fissureSpacingRatio;
  double fissureLengthRatio;
  double fissureDepth01;
  /* Furrowed with ridgeInterlace01: the lens-shaped furrows the ridges part round, their
   * greatest width and their length. */
  double lensWidthRatio;
  double lensLengthRatio;
  /* Plated: the layers a plate flakes in. */
  double layerCount;
  /* Scaly: how far a flake's lower edge stands above its upper. */
  double flakeLift01;
  /* Fibrous: a strand's width within a strip. */
  double strandWidthRatio;
  /* The spread of the units' heights (their tops) and of their tones. */
  double heightSpread01;
  double toneSpread01;
  /* Lenticellate, PeelingPapery: the share of a row's places with a lenticel; and a second,
   * smaller generation between them, their size over the first's and their share. */
  double lenticelShare01;
  double smallLenticelRatio;
  double smallLenticelShare01;
  /* PeelingPapery, ExfoliatingPatches: the share of the bark peeling or shed (peelShare01, or
   * the pattern's own), and how far a curled edge rolls back, of a sheet's length. */
  double shedShare01;
  double curlReach01;
  /* RingScarred: a ring scar's width along the stem. */
  double ringScarWidthRatio;
  /* LeafBases: the two crossing spirals' (parastichies') lean, round the stem per pattern size
   * along it. */
  double parastichyLeanRatio;
  /* Every pattern: slow patches of weathering over the bark, their width and length. */
  double weatheringWidthRatio;
  double weatheringLengthRatio;
};
VERDANT_LAYOUT(sizeof(VerdantBarkMeasures) == 200);
VERDANT_LAYOUT(offsetof(VerdantBarkMeasures, unitWidthRatio) == 0);
VERDANT_LAYOUT(offsetof(VerdantBarkMeasures, unitLengthRatio) == 8);
VERDANT_LAYOUT(offsetof(VerdantBarkMeasures, blockWidthRatio) == 16);
VERDANT_LAYOUT(offsetof(VerdantBarkMeasures, blockLengthRatio) == 24);
VERDANT_LAYOUT(offsetof(VerdantBarkMeasures, crossCrackDepth01) == 32);
VERDANT_LAYOUT(offsetof(VerdantBarkMeasures, crossCrackHalfWidthRatio) == 40);
VERDANT_LAYOUT(offsetof(VerdantBarkMeasures, fissureSpacingRatio) == 48);
VERDANT_LAYOUT(offsetof(VerdantBarkMeasures, fissureLengthRatio) == 56);
VERDANT_LAYOUT(offsetof(VerdantBarkMeasures, fissureDepth01) == 64);
VERDANT_LAYOUT(offsetof(VerdantBarkMeasures, lensWidthRatio) == 72);
VERDANT_LAYOUT(offsetof(VerdantBarkMeasures, lensLengthRatio) == 80);
VERDANT_LAYOUT(offsetof(VerdantBarkMeasures, layerCount) == 88);
VERDANT_LAYOUT(offsetof(VerdantBarkMeasures, flakeLift01) == 96);
VERDANT_LAYOUT(offsetof(VerdantBarkMeasures, strandWidthRatio) == 104);
VERDANT_LAYOUT(offsetof(VerdantBarkMeasures, heightSpread01) == 112);
VERDANT_LAYOUT(offsetof(VerdantBarkMeasures, toneSpread01) == 120);
VERDANT_LAYOUT(offsetof(VerdantBarkMeasures, lenticelShare01) == 128);
VERDANT_LAYOUT(offsetof(VerdantBarkMeasures, smallLenticelRatio) == 136);
VERDANT_LAYOUT(offsetof(VerdantBarkMeasures, smallLenticelShare01) == 144);
VERDANT_LAYOUT(offsetof(VerdantBarkMeasures, shedShare01) == 152);
VERDANT_LAYOUT(offsetof(VerdantBarkMeasures, curlReach01) == 160);
VERDANT_LAYOUT(offsetof(VerdantBarkMeasures, ringScarWidthRatio) == 168);
VERDANT_LAYOUT(offsetof(VerdantBarkMeasures, parastichyLeanRatio) == 176);
VERDANT_LAYOUT(offsetof(VerdantBarkMeasures, weatheringWidthRatio) == 184);
VERDANT_LAYOUT(offsetof(VerdantBarkMeasures, weatheringLengthRatio) == 192);

/* wood.barkFurrowTwistDeg .. barkIrregularity01 (the old bark's: its wood.oldBark* where set),
 * each as the bake reads it: clamped to its range, and a "0: the pattern's own" control below
 * its least value (crackSpacingRatio 0.2, plateAspectRatio 0.2, lenticelSpacingRatio 0.05,
 * peelShare01 0.02) raised to it. A pattern reads those its parameter's doc names and ignores
 * the others (its maps are drawn with them at their defaults): Furrowed twist, interlace,
 * ridgeBreak, crackSpacing, furrowToRidge, ridgeFlat, irregularity; Plated twist,
 * furrowToRidge, ridgeFlat, plateAspect, crackDepth, irregularity; Scaly twist, furrowToRidge,
 * plateAspect, crackDepth, irregularity; Fibrous twist, interlace, furrowToRidge,
 * irregularity; PeelingPapery lenticelLength, lenticelSpacing, peelCurl, peelShare,
 * irregularity; Lenticellate lenticelLength, lenticelSpacing, irregularity;
 * ExfoliatingPatches plateAspect, peelCurl, peelShare, irregularity; RingScarred and
 * LeafBases none. */
struct VerdantBarkShape {
  /* wood.barkFurrowTwistDeg: the furrows' lean toward +u as they rise (the maps round it to
   * a whole number of cells over the tile). */
  double twistDeg;
  /* wood.barkRidgeInterlace01. */
  double ridgeInterlace01;
  /* wood.barkRidgeBreak01. */
  double ridgeBreak01;
  /* wood.barkFurrowToRidgeRatio. */
  double furrowToRidgeRatio;
  /* wood.barkRidgeFlat01. */
  double ridgeFlat01;
  /* wood.barkPlateAspectRatio (0: the pattern's own). */
  double plateAspectRatio;
  /* wood.barkCrackDepth01. */
  double crackDepth01;
  /* wood.barkLenticelLengthRatio (× scaleM). */
  double lenticelLengthRatio;
  /* wood.barkLenticelSpacingRatio (× scaleM; 0: the pattern's own). */
  double lenticelSpacingRatio;
  /* wood.barkPeelCurl01. */
  double peelCurl01;
  /* wood.barkPeelShare01 (0: the pattern's own). */
  double peelShare01;
  /* wood.barkIrregularity01. */
  double irregularity01;
  /* wood.barkCrackSpacingRatio (× scaleM; 0: the pattern's own). */
  double crackSpacingRatio;
  /* The pattern's measures as drawn with this shape. */
  VerdantBarkMeasures measures;
};
VERDANT_LAYOUT(sizeof(VerdantBarkShape) == 304);
VERDANT_LAYOUT(offsetof(VerdantBarkShape, twistDeg) == 0);
VERDANT_LAYOUT(offsetof(VerdantBarkShape, ridgeInterlace01) == 8);
VERDANT_LAYOUT(offsetof(VerdantBarkShape, ridgeBreak01) == 16);
VERDANT_LAYOUT(offsetof(VerdantBarkShape, furrowToRidgeRatio) == 24);
VERDANT_LAYOUT(offsetof(VerdantBarkShape, ridgeFlat01) == 32);
VERDANT_LAYOUT(offsetof(VerdantBarkShape, plateAspectRatio) == 40);
VERDANT_LAYOUT(offsetof(VerdantBarkShape, crackDepth01) == 48);
VERDANT_LAYOUT(offsetof(VerdantBarkShape, lenticelLengthRatio) == 56);
VERDANT_LAYOUT(offsetof(VerdantBarkShape, lenticelSpacingRatio) == 64);
VERDANT_LAYOUT(offsetof(VerdantBarkShape, peelCurl01) == 72);
VERDANT_LAYOUT(offsetof(VerdantBarkShape, peelShare01) == 80);
VERDANT_LAYOUT(offsetof(VerdantBarkShape, irregularity01) == 88);
VERDANT_LAYOUT(offsetof(VerdantBarkShape, crackSpacingRatio) == 96);
VERDANT_LAYOUT(offsetof(VerdantBarkShape, measures) == 104);

struct VerdantBarkExtras {
  /* wood.barkPattern. */
  uint8_t pattern; /* a VerdantBarkPattern */
  uint8_t padding0[7];
  /* wood.barkPatternScaleM. */
  double scaleM;
  /* wood.barkRelief01. */
  double relief01;
  /* wood.barkSecondaryAlbedo. */
  double secondaryColor[3];
  /* With wood.oldBarkFromRadiusM: the bark of stems wider than fromRadiusM (a tube's
   * radius there), in place of the pattern and the point's bark colour; the two meet
   * over a ragged band about that radius. */
  uint32_t old; /* offset of VerdantOldBark; 0: absent */
  /* With wood.youngBarkToRadiusM: the colour of stems thinner than toRadiusM (a tube's radius
   * there), in place of the point's bark colour; the two meet over a band about that radius.
   * A twig cluster's wood (its template's wood part) has it in its colours already. */
  uint32_t young; /* offset of VerdantYoungBark; 0: absent */
  /* With wood.barkOuterAlbedo: the outer bark's colour where the pattern is drawn (in place
   * of the point's bark colour, by the pattern's share: full on stems wider than 0.8 scaleM,
   * none under 0.2 scaleM), not on the old bark. */
  uint32_t outer; /* offset of VerdantOuterBark; 0: absent */
  /* The pattern's maps, when it is not Smooth and the images are baked. */
  uint32_t texture; /* offset of VerdantBarkTexture; 0: absent */
  /* The pattern's shape: for an engine's own bark shader, or a generator's own maps, as the
   * baked maps are drawn (the old bark has its own, OldBark.shape). */
  VerdantBarkShape shape;
  /* With wood.mossCover01: moss over the bark, the old and young bark and the dead (a point's
   * tint, as the pattern), over the lichen. */
  uint32_t moss; /* offset of VerdantBarkEpiphyte; 0: absent */
  /* With wood.lichenCover01: lichen over the bark, under the moss. */
  uint32_t lichen; /* offset of VerdantBarkEpiphyte; 0: absent */
  /* wood.barkAlbedo and deadBarkAlbedo: the bark's own colour (a point's tint where it is
   * bark, TubeSet.tintColors[1]) and dead bark's (tintColors[0]), on which the pattern lies. */
  double color[3];
  double deadColor[3];
  /* The deepest furrow's depth (m): 0.35 × scaleM × relief01. The maps' heights (BarkTexture
   * detail A) and the depths below are shares of it. */
  double furrowDepthM;
  /* Stems thinner than patternFromRadiusRatio × scaleM (their radius) are smooth, the pattern
   * full on those wider than patternFullRadiusRatio × scaleM, as the reference viewer draws it. */
  double patternFromRadiusRatio;
  double patternFullRadiusRatio;
  /* wood.barkSeed: where the pattern's ridges, plates and lenticels fall (0: the pattern's
   * own layout, the same on every plant; another value, the plant's own). */
  uint32_t seed;
  uint8_t padding1[4];
};
VERDANT_LAYOUT(sizeof(VerdantBarkExtras) == 456);
VERDANT_LAYOUT(offsetof(VerdantBarkExtras, pattern) == 0);
VERDANT_LAYOUT(offsetof(VerdantBarkExtras, scaleM) == 8);
VERDANT_LAYOUT(offsetof(VerdantBarkExtras, relief01) == 16);
VERDANT_LAYOUT(offsetof(VerdantBarkExtras, secondaryColor) == 24);
VERDANT_LAYOUT(offsetof(VerdantBarkExtras, old) == 48);
VERDANT_LAYOUT(offsetof(VerdantBarkExtras, young) == 52);
VERDANT_LAYOUT(offsetof(VerdantBarkExtras, outer) == 56);
VERDANT_LAYOUT(offsetof(VerdantBarkExtras, texture) == 60);
VERDANT_LAYOUT(offsetof(VerdantBarkExtras, shape) == 64);
VERDANT_LAYOUT(offsetof(VerdantBarkExtras, moss) == 368);
VERDANT_LAYOUT(offsetof(VerdantBarkExtras, lichen) == 372);
VERDANT_LAYOUT(offsetof(VerdantBarkExtras, color) == 376);
VERDANT_LAYOUT(offsetof(VerdantBarkExtras, deadColor) == 400);
VERDANT_LAYOUT(offsetof(VerdantBarkExtras, furrowDepthM) == 424);
VERDANT_LAYOUT(offsetof(VerdantBarkExtras, patternFromRadiusRatio) == 432);
VERDANT_LAYOUT(offsetof(VerdantBarkExtras, patternFullRadiusRatio) == 440);
VERDANT_LAYOUT(offsetof(VerdantBarkExtras, seed) == 448);

struct VerdantMaterialExtras {
  VerdantBarkExtras bark;
};
VERDANT_LAYOUT(sizeof(VerdantMaterialExtras) == 456);
VERDANT_LAYOUT(offsetof(VerdantMaterialExtras, bark) == 0);

/* Moss or lichen over the bark, drawn over its colour, pattern and relief. At a point of
 * bark (its normal n, +Y up; its ambient occlusion a, 1 open; the tube's radius there r):
 *   density = clamp(cover01 × mix(1, clamp(0.5 + n.y, 0, 1.5), upward01)
 *                     × mix(1, 2 (1 - a), shade01) × smoothstep(fullFromRadiusM / 4, fullFromRadiusM, r), 0, 1)
 * and the layer covers the point where a noise over the bark's surface (0..1, about uniform,
 * in patches about patchM across, fixed to the bark) lies under density: about that share
 * of the bark there. Far off, its colour mixed in by density. */
struct VerdantBarkEpiphyte {
  /* wood.mossAlbedo or wood.lichenAlbedo. */
  double color[3];
  double cover01;
  double upward01;
  double shade01;
  /* The stem radius it covers fully from (m); none under a quarter of it. */
  double fullFromRadiusM;
  /* Its patches' size (m). */
  double patchM;
  /* wood.mossFurrowToRidgeRatio or lichenFurrowToRidgeRatio: its density in a furrow of the
   * bark's full depth (Material.extras.bark's occlusion: 1 - its value) over that on the ridges. */
  double furrowToRidgeRatio;
  /* wood.mossHalfHeightM or lichenHalfHeightM: its density × 2^(-height / halfHeightM) at a
   * height above the ground (m); 0 none. */
  double halfHeightM;
  /* wood.mossPatchiness01 or lichenPatchiness01: 1 in patches (patchM) covering its density's
   * share of the bark, 0 one layer whose density is how much of it shows, between a mix. */
  double patchiness01;
  /* Its own grain close up (m), as the reference viewer draws it: moss's shoots, a lichen
   * crust's areoles. */
  double detailM;
};
VERDANT_LAYOUT(sizeof(VerdantBarkEpiphyte) == 96);
VERDANT_LAYOUT(offsetof(VerdantBarkEpiphyte, color) == 0);
VERDANT_LAYOUT(offsetof(VerdantBarkEpiphyte, cover01) == 24);
VERDANT_LAYOUT(offsetof(VerdantBarkEpiphyte, upward01) == 32);
VERDANT_LAYOUT(offsetof(VerdantBarkEpiphyte, shade01) == 40);
VERDANT_LAYOUT(offsetof(VerdantBarkEpiphyte, fullFromRadiusM) == 48);
VERDANT_LAYOUT(offsetof(VerdantBarkEpiphyte, patchM) == 56);
VERDANT_LAYOUT(offsetof(VerdantBarkEpiphyte, furrowToRidgeRatio) == 64);
VERDANT_LAYOUT(offsetof(VerdantBarkEpiphyte, halfHeightM) == 72);
VERDANT_LAYOUT(offsetof(VerdantBarkEpiphyte, patchiness01) == 80);
VERDANT_LAYOUT(offsetof(VerdantBarkEpiphyte, detailM) == 88);

/* A bark pattern's maps (PlantMaterials.images, repeating), made for the plant from its
 * pattern and BarkShape: one tile tileM[0] round a stem (4 pattern sizes) and tileM[1] along
 * it (8). On a tube: u the
 * turns round it times n, the whole number of tiles nearest its girth over tileM[0] (at least
 * 1; where the girth moves from one n to the next, the two read and blended, so no seam
 * shows); v the length along it from its base over tileM[1]. Drawn on bark and dead bark (a
 * point's tint), fully on stems wider than 0.8 scaleM, not under 0.2 scaleM. The tile repeats
 * seamlessly both ways, but drawn as it is its blocks repeat on a grid, every tileM[1] up the
 * stem and n times round it: an engine with its own shader should read it stochastically, as
 * the viewer does (hex or triangle tiling, Heitz and Neyret 2018: offsets round and along, not
 * rotated, so the furrows run along the stem; histogram-preserving blending, so the contrast
 * holds; the lattice a whole number of cells round the tube, so it closes). glTF has no such
 * sampling: an export (the viewer's glb) carries the plain repeating tile, a whole number of
 * tiles round each tube at its base girth and tileM[1] along it, so it shows no seams but does
 * repeat. */
struct VerdantBarkTexture {
  /* glTF's normal map (RGB 0.5 + 0.5 × the normal: R round the stem, toward +u; G along -v; B
   * out of the bark) at full relief, its lean times relief01 (Material.normalTexture.scale); A 1. */
  uint32_t normal;
  /* R the occlusion at full relief (glTF's occlusionTexture, its strength relief01: 1 +
   * relief01 × (R - 1)); G the second colour's share (secondaryColor in
   * place of the bark's); B the bark colour's brightness over 2 (the colour times 2 B); A the
   * height (1 the outer bark, 0 a furrow's floor), for parallax. */
  uint32_t detail;
  double tileM[2];
};
VERDANT_LAYOUT(sizeof(VerdantBarkTexture) == 24);
VERDANT_LAYOUT(offsetof(VerdantBarkTexture, normal) == 0);
VERDANT_LAYOUT(offsetof(VerdantBarkTexture, detail) == 4);
VERDANT_LAYOUT(offsetof(VerdantBarkTexture, tileM) == 8);

struct VerdantOuterBark {
  /* wood.barkOuterAlbedo. */
  double color[3];
};
VERDANT_LAYOUT(sizeof(VerdantOuterBark) == 24);
VERDANT_LAYOUT(offsetof(VerdantOuterBark, color) == 0);

struct VerdantYoungBark {
  double toRadiusM;
  /* wood.youngBarkAlbedo. */
  double color[3];
  /* The band the young bark gives way over: from bandFromRatio × toRadiusM (all young) to
   * bandToRatio × toRadiusM (none), as the reference viewer draws it. */
  double bandFromRatio;
  double bandToRatio;
};
VERDANT_LAYOUT(sizeof(VerdantYoungBark) == 48);
VERDANT_LAYOUT(offsetof(VerdantYoungBark, toRadiusM) == 0);
VERDANT_LAYOUT(offsetof(VerdantYoungBark, color) == 8);
VERDANT_LAYOUT(offsetof(VerdantYoungBark, bandFromRatio) == 32);
VERDANT_LAYOUT(offsetof(VerdantYoungBark, bandToRatio) == 40);

struct VerdantOldBark {
  /* wood.oldBarkPattern. */
  uint8_t pattern; /* a VerdantBarkPattern */
  uint8_t padding0[7];
  double fromRadiusM;
  /* wood.oldBarkAlbedo. */
  double color[3];
  /* Its pattern's maps, when it is not Smooth and the images are baked (the same tile as
   * BarkExtras.texture's). */
  uint32_t texture; /* offset of VerdantBarkTexture; 0: absent */
  uint8_t padding1[4];
  /* Its own shape (wood.oldBark*, each the bark's where null), its maps drawn from it. */
  VerdantBarkShape shape;
  /* The band the bark turns old over: from bandFromRatio × fromRadiusM (none) to bandToRatio ×
   * fromRadiusM (all old), each place's ratio moved by up to ± bandRaggedRatio / 2 by a noise
   * with features bandRaggedSizeRatio × scaleM across, so the band is ragged, as the reference
   * viewer draws it. */
  double bandFromRatio;
  double bandToRatio;
  double bandRaggedRatio;
  double bandRaggedSizeRatio;
};
VERDANT_LAYOUT(sizeof(VerdantOldBark) == 384);
VERDANT_LAYOUT(offsetof(VerdantOldBark, pattern) == 0);
VERDANT_LAYOUT(offsetof(VerdantOldBark, fromRadiusM) == 8);
VERDANT_LAYOUT(offsetof(VerdantOldBark, color) == 16);
VERDANT_LAYOUT(offsetof(VerdantOldBark, texture) == 40);
VERDANT_LAYOUT(offsetof(VerdantOldBark, shape) == 48);
VERDANT_LAYOUT(offsetof(VerdantOldBark, bandFromRatio) == 352);
VERDANT_LAYOUT(offsetof(VerdantOldBark, bandToRatio) == 360);
VERDANT_LAYOUT(offsetof(VerdantOldBark, bandRaggedRatio) == 368);
VERDANT_LAYOUT(offsetof(VerdantOldBark, bandRaggedSizeRatio) == 376);

struct VerdantMaterialExtensions {
  /* Light through a thin part (leaves, petals): a Khronos release candidate; an engine
   * without it draws the part opaque. */
  uint32_t KHR_materials_diffuse_transmission; /* offset of VerdantDiffuseTransmission; 0: absent */
  /* Hairs (material.leafPubescence01) and a waxy bloom (leafGlaucousness01,
   * reproductiveBloom01): light scattered back at grazing angles (ratified). */
  uint32_t KHR_materials_sheen; /* offset of VerdantSheen; 0: absent */
  /* A smooth cuticle (leafCuticleGloss01, reproductiveCuticleGloss01): a clear glossy
   * coat over the colour (ratified). */
  uint32_t KHR_materials_clearcoat; /* offset of VerdantClearcoat; 0: absent */
};
VERDANT_LAYOUT(sizeof(VerdantMaterialExtensions) == 12);
VERDANT_LAYOUT(offsetof(VerdantMaterialExtensions, KHR_materials_diffuse_transmission) == 0);
VERDANT_LAYOUT(offsetof(VerdantMaterialExtensions, KHR_materials_sheen) == 4);
VERDANT_LAYOUT(offsetof(VerdantMaterialExtensions, KHR_materials_clearcoat) == 8);

struct VerdantDiffuseTransmission {
  /* The share of light diffused through the sheet, 0..1. */
  double diffuseTransmissionFactor;
  /* The colour of that light: the transmittance over its greatest channel, linear (not
   * multiplied by the base colour); times diffuseTransmissionFactor, the transmittance. */
  double diffuseTransmissionColorFactor[3];
  /* Leaves with veins (Material.normalTexture): the share of diffuseTransmissionFactor passed
   * at each texel, in its image's A (glTF's: the factor times A); 1 on the lamina, less on a
   * vein. diffuseTransmissionFactor is then the parameters' over A's mean on a blade (at most
   * 1), so a blade passes on the whole the light the parameters give. */
  uint32_t diffuseTransmissionTexture; /* offset of VerdantTextureInfo; 0: absent */
  uint8_t padding0[4];
};
VERDANT_LAYOUT(sizeof(VerdantDiffuseTransmission) == 40);
VERDANT_LAYOUT(offsetof(VerdantDiffuseTransmission, diffuseTransmissionFactor) == 0);
VERDANT_LAYOUT(offsetof(VerdantDiffuseTransmission, diffuseTransmissionColorFactor) == 8);
VERDANT_LAYOUT(offsetof(VerdantDiffuseTransmission, diffuseTransmissionTexture) == 32);

struct VerdantSheen {
  /* Linear RGB: silvery for hairs, bluish-white for a bloom, scaled by how much. */
  double sheenColorFactor[3];
  double sheenRoughnessFactor;
};
VERDANT_LAYOUT(sizeof(VerdantSheen) == 32);
VERDANT_LAYOUT(offsetof(VerdantSheen, sheenColorFactor) == 0);
VERDANT_LAYOUT(offsetof(VerdantSheen, sheenRoughnessFactor) == 24);

struct VerdantClearcoat {
  double clearcoatFactor;
  double clearcoatRoughnessFactor;
  /* A fruit's skin: the coat's share (R; none on russet and netting). */
  uint32_t clearcoatTexture; /* offset of VerdantTextureInfo; 0: absent */
  uint8_t padding0[4];
};
VERDANT_LAYOUT(sizeof(VerdantClearcoat) == 24);
VERDANT_LAYOUT(offsetof(VerdantClearcoat, clearcoatFactor) == 0);
VERDANT_LAYOUT(offsetof(VerdantClearcoat, clearcoatRoughnessFactor) == 8);
VERDANT_LAYOUT(offsetof(VerdantClearcoat, clearcoatTexture) == 16);

/* A blade's shape, shared by an OrganSet's organs (docs/parametric-organs.md). */
struct VerdantBladeShape {
  /* The outline: half-width envelope sin(lu^peakPow pi), lu along the lamina. */
  double peakPow;
  /* The fold about the midrib (rad). */
  double vFoldRad;
  /* Normals bent toward +Y by this much (0..1). */
  double normalBias;
  /* The blade's sag under gravity (leaf.laminaSag, or its order's selfWeightSag). */
  double sag;
  /* 0 a pointed apex / base, 1 blunt. */
  double apexShape;
  double baseShape;
  /* A falcate (sickle) blade, leaf.laminaFalcateRatio: each blade row moved along its side by
   * falcate × length × lu² (the petiole's rows not), its normals as a straight blade's. */
  double falcate;
  /* Lobes a side and how deep their sinuses cut (0..0.95). */
  double lobes;
  double lobeDepth;
  /* Teeth: how deep, and how many along the lamina. */
  double serration;
  double teeth;
  /* The ruffle's phase from the blade's base to its tip (rad): 2 pi × leaf.marginRuffleWaves. */
  double ruffleRad;
  /* leaf.bladeBullate01, bullaeAlongCount, bullaeAcrossCount: with bullate over 0.005, a blade
   * row (lu over 0) lifts by h = bullate × 0.12 × hw × sin²(pi along lu) × sin²(pi across |x|)
   * along its up, and its normal (before the up-bias) leans by that lift's slope: it is
   * norm(up - side (x (sin fold + camber / 2) + gx) - dir gu), gx = bullate × 0.12 ×
   * sin²(pi along lu) × pi across sin(2 pi across |x|) sign(x) / cos(fold) and gu = bullate ×
   * 0.12 × hw × sin²(pi across |x|) × pi along sin(2 pi along lu) / (length × max(0.05,
   * 1 - petiole)). */
  double bullate;
  double bullaeAlong;
  double bullaeAcross;
  /* The blade bent down this much where the petiole ends (degrees). */
  double bendDeg;
  /* Pale margins: how much, and their colour. */
  double variegation;
  double variegationColor[3];
  /* A young blade's curl: (1 - x) × coil, rising along it. */
  double coil;
  /* Gravity's strength (1 Earth's) and direction; the plant's up; the ground's height
   * (along up) no vertex goes below. */
  double gravity;
  double gravityDir[3];
  double up[3];
  double floor;
  /* A thick (succulent) lamina, leaf.laminaThicknessM over 0.002: its underside shell's
   * depth at the midrib (m; 0: none).
   * With one the grid is two layers: the upper face, then the underside (the same
   * vertices pushed down by thickness × sin(lu^0.55 pi)(1 - x²) along the row's up, x
   * across the blade, coloured leaf.abaxialAlbedo × tint, AO × 0.85), its cells wound the other
   * way: (a, b, a + 1), (b, b + 1, a + 1). */
  double thickness;
  double abaxialColor[3];
  /* With leaf.petioleAlbedo, on a BladeOrganSet: the petiole's colour; the rows below the
   * petiole fraction (u < petiole, petiole over 0.01; the underside's too) take it × tint in
   * every colour key, in place of the leaf's. */
  uint32_t petioleColor; /* offset of 3 × double; 0: absent */
  uint8_t padding0[4];
};
VERDANT_LAYOUT(sizeof(VerdantBladeShape) == 272);
VERDANT_LAYOUT(offsetof(VerdantBladeShape, peakPow) == 0);
VERDANT_LAYOUT(offsetof(VerdantBladeShape, vFoldRad) == 8);
VERDANT_LAYOUT(offsetof(VerdantBladeShape, normalBias) == 16);
VERDANT_LAYOUT(offsetof(VerdantBladeShape, sag) == 24);
VERDANT_LAYOUT(offsetof(VerdantBladeShape, apexShape) == 32);
VERDANT_LAYOUT(offsetof(VerdantBladeShape, baseShape) == 40);
VERDANT_LAYOUT(offsetof(VerdantBladeShape, falcate) == 48);
VERDANT_LAYOUT(offsetof(VerdantBladeShape, lobes) == 56);
VERDANT_LAYOUT(offsetof(VerdantBladeShape, lobeDepth) == 64);
VERDANT_LAYOUT(offsetof(VerdantBladeShape, serration) == 72);
VERDANT_LAYOUT(offsetof(VerdantBladeShape, teeth) == 80);
VERDANT_LAYOUT(offsetof(VerdantBladeShape, ruffleRad) == 88);
VERDANT_LAYOUT(offsetof(VerdantBladeShape, bullate) == 96);
VERDANT_LAYOUT(offsetof(VerdantBladeShape, bullaeAlong) == 104);
VERDANT_LAYOUT(offsetof(VerdantBladeShape, bullaeAcross) == 112);
VERDANT_LAYOUT(offsetof(VerdantBladeShape, bendDeg) == 120);
VERDANT_LAYOUT(offsetof(VerdantBladeShape, variegation) == 128);
VERDANT_LAYOUT(offsetof(VerdantBladeShape, variegationColor) == 136);
VERDANT_LAYOUT(offsetof(VerdantBladeShape, coil) == 160);
VERDANT_LAYOUT(offsetof(VerdantBladeShape, gravity) == 168);
VERDANT_LAYOUT(offsetof(VerdantBladeShape, gravityDir) == 176);
VERDANT_LAYOUT(offsetof(VerdantBladeShape, up) == 200);
VERDANT_LAYOUT(offsetof(VerdantBladeShape, floor) == 224);
VERDANT_LAYOUT(offsetof(VerdantBladeShape, thickness) == 232);
VERDANT_LAYOUT(offsetof(VerdantBladeShape, abaxialColor) == 240);
VERDANT_LAYOUT(offsetof(VerdantBladeShape, petioleColor) == 264);

/* A frond's form, shared by a FrondOrganSet's organs (leaf.pinnae*, compoundOrder,
 * circinateCoil, rachisRadius; docs/parametric-organs.md has the walk). */
struct VerdantFrondShape {
  /* Pinna pairs; bipinnate: each pinna subPairs pairs of pinnules; an end leaflet. */
  double pairs;
  uint8_t bipinnate; /* 0 or 1 */
  uint8_t padding0[7];
  double subPairs;
  uint8_t terminal; /* 0 or 1 */
  uint8_t padding1[7];
  /* A pinna's length (× the frond's, × ageF^1.5, × its place's envelope sin(π u^pinnaExp), u
   * its place along the blade, 0..1). */
  double pinnaLength;
  double pinnaExp;
  double angleDeg;
  double apexSweepDeg;
  double droopDeg;
  /* A young frond's crozier: (1 - ageF) × this, plus the blade's coil. */
  double circinateCoil;
  /* The rachis's radius (× the frond's length; at least 1.5 mm). */
  double rachisRadius;
  /* The rachis tube's radius at the frond's tip, of its radius where the blade begins
   * (leaf.rachisTipRatio): it tapers between. */
  double rachisTip;
  /* Bipinnate: each pinna's rachilla's radius at the rachis (× the frond's length; 0 none),
   * tapering to half at its last pinnules. */
  double rachillaRadius;
  /* A pinna's width / length. */
  double aspect;
  /* The bare stipe's share of the frond; the rachis's segments; the points the stipe
   * tube runs over (0..stipeEnd; none when 0). */
  double stipe;
  double segments;
  double stipeEnd;
  double stipeColor[3];
};
VERDANT_LAYOUT(sizeof(VerdantFrondShape) == 160);
VERDANT_LAYOUT(offsetof(VerdantFrondShape, pairs) == 0);
VERDANT_LAYOUT(offsetof(VerdantFrondShape, bipinnate) == 8);
VERDANT_LAYOUT(offsetof(VerdantFrondShape, subPairs) == 16);
VERDANT_LAYOUT(offsetof(VerdantFrondShape, terminal) == 24);
VERDANT_LAYOUT(offsetof(VerdantFrondShape, pinnaLength) == 32);
VERDANT_LAYOUT(offsetof(VerdantFrondShape, pinnaExp) == 40);
VERDANT_LAYOUT(offsetof(VerdantFrondShape, angleDeg) == 48);
VERDANT_LAYOUT(offsetof(VerdantFrondShape, apexSweepDeg) == 56);
VERDANT_LAYOUT(offsetof(VerdantFrondShape, droopDeg) == 64);
VERDANT_LAYOUT(offsetof(VerdantFrondShape, circinateCoil) == 72);
VERDANT_LAYOUT(offsetof(VerdantFrondShape, rachisRadius) == 80);
VERDANT_LAYOUT(offsetof(VerdantFrondShape, rachisTip) == 88);
VERDANT_LAYOUT(offsetof(VerdantFrondShape, rachillaRadius) == 96);
VERDANT_LAYOUT(offsetof(VerdantFrondShape, aspect) == 104);
VERDANT_LAYOUT(offsetof(VerdantFrondShape, stipe) == 112);
VERDANT_LAYOUT(offsetof(VerdantFrondShape, segments) == 120);
VERDANT_LAYOUT(offsetof(VerdantFrondShape, stipeEnd) == 128);
VERDANT_LAYOUT(offsetof(VerdantFrondShape, stipeColor) == 136);

/* Fronds (pinnate leaves of a rosette, leaf.leafComplexity pinnate): each a rachis
 * walk bearing pinnae, each pinna a blade (BladeShape), with the stipe and rachis as
 * 5-sided tubes. The vertices, in order: each of `blades` (a grid as BladeOrganSet's, its
 * underside after it when thick), then the stipe tube ((stipeEnd + 1) rings × 6, when
 * stipeEnd > 0), then the rachis tube ((segments - stipeEnd + 1) rings × 6), then, when
 * frond.rachillaRadius > 0, each pinna's rachilla (2 rings × 6, the pinnae in the order of
 * their first pinnule's blades: from the pinna's base on the rachis along it, to (subPairs -
 * 0.5) / subPairs of its length). A pinna shorter than 6 mm at x is not drawn (it grows
 * in). `organs`: organCount × 40 floats: base [a 0..2, b 3..5]; dir 6..8; side 9..11; length [a 12, b 13]; arch 14; tint 15;
 * wind 16..18; light 19; ageF 20 (the frond's own maturity: young ones are croziers);
 * timed 21 (timeline 24..27 as BladeOrganSet's); colour keys 28..36. `draws`:
 * organCount × drawCount, the frond's random draws in the order the walk takes them
 * (per pinna: its tint, then each blade's ruffle phase; the end leaflet's phase). */
struct VerdantFrondOrganSet {
  /* kind: "frond" */
  /* material: "leaves" */
  double years;
  VerdantBladeShape blade;
  VerdantFrondShape frond;
  /* The blade grids, in vertex order: pinna index (-1: the end leaflet), side (±1),
   * pinnule and its side (bipinnate), rows, columns. */
  VerdantList blades; /* of VerdantFrondBlade */
  uint32_t organCount;
  VerdantList organs; /* of float */
  uint32_t drawCount;
  VerdantList draws; /* of float */
};
VERDANT_LAYOUT(sizeof(VerdantFrondOrganSet) == 472);
VERDANT_LAYOUT(offsetof(VerdantFrondOrganSet, years) == 0);
VERDANT_LAYOUT(offsetof(VerdantFrondOrganSet, blade) == 8);
VERDANT_LAYOUT(offsetof(VerdantFrondOrganSet, frond) == 280);
VERDANT_LAYOUT(offsetof(VerdantFrondOrganSet, blades) == 440);
VERDANT_LAYOUT(offsetof(VerdantFrondOrganSet, organCount) == 448);
VERDANT_LAYOUT(offsetof(VerdantFrondOrganSet, organs) == 452);
VERDANT_LAYOUT(offsetof(VerdantFrondOrganSet, drawCount) == 460);
VERDANT_LAYOUT(offsetof(VerdantFrondOrganSet, draws) == 464);

/* One of a frond's blade grids. */
struct VerdantFrondBlade {
  /* the pinna's index (-1: the end leaflet) */
  int32_t pinna;
  /* ±1 */
  int32_t side;
  /* the pinnule (bipinnate) and its side */
  int32_t sub;
  int32_t subSide;
  int32_t rows;
  int32_t cols;
};
VERDANT_LAYOUT(sizeof(VerdantFrondBlade) == 24);
VERDANT_LAYOUT(offsetof(VerdantFrondBlade, pinna) == 0);
VERDANT_LAYOUT(offsetof(VerdantFrondBlade, side) == 4);
VERDANT_LAYOUT(offsetof(VerdantFrondBlade, sub) == 8);
VERDANT_LAYOUT(offsetof(VerdantFrondBlade, subSide) == 12);
VERDANT_LAYOUT(offsetof(VerdantFrondBlade, rows) == 16);
VERDANT_LAYOUT(offsetof(VerdantFrondBlade, cols) == 20);

/* Organs the shaders do not evaluate (API 13), kept as the core keeps them: a simple
 * lamina that is not flat and open (tubular, leaf.laminaClosure > 0.12; peltate,
 * leaf.petioleInsertion > 0.32; torn or holed; a round petiole; over water), and the
 * leaves of an apical rosette (habit.meristemLayout ApicalRosette), which ride the trunk
 * tip; and the flower and fruit stalks (material 'reproductive': each a Bézier tube from
 * its flowering on, with its season's timeline and its site's sway; an inflorescence's axis,
 * a raceme's or a panicle's rachis or a scorpioid cyme's, one tube through its points, closed
 * at its tip). `form` is the core's organ set as bytes (inputs as a + b x, each leaf's random
 * draws, a crown's anchor: the trunk's nodes, and its light field between node times),
 * read only by the same build of the library: VerdantFormLoad takes it, VerdantFormEvaluate gives
 * its mesh at any age fraction (a MeshStream), and for leaves on axes or a crown's fronds
 * VerdantFormAxis and VerdantFormCrown their Blade/FrondOrganSets, with each organ's row at x.
 * docs/parametric-organs.md. */
struct VerdantRecordedOrganSet {
  /* kind: "recorded" */
  uint8_t material; /* a VerdantOrganMaterial */
  uint8_t padding0[7];
  double years;
  VerdantList form; /* of uint8_t */
};
VERDANT_LAYOUT(sizeof(VerdantRecordedOrganSet) == 24);
VERDANT_LAYOUT(offsetof(VerdantRecordedOrganSet, material) == 0);
VERDANT_LAYOUT(offsetof(VerdantRecordedOrganSet, years) == 8);
VERDANT_LAYOUT(offsetof(VerdantRecordedOrganSet, form) == 16);

/* Organs whose every vertex moves linearly with the age fraction (a basal rosette's
 * head-forming leaves, rosette.headLeaves01: each vertex the leaf's base plus its size,
 * linear in x, times a fixed offset): `mesh` as at x = 1, and each vertex's `rate` (3 floats); at x a vertex is at
 * position + (x - 1) × rate; the rest of the mesh as it is. A set whose rates are all
 * zero holds what no other kind takes (a palmate crown's leaves, a taproot): still. */
struct VerdantLinearOrganSet {
  /* kind: "linear" */
  uint8_t material; /* a VerdantOrganMaterial */
  uint8_t padding0[7];
  double years;
  VerdantMeshStream mesh;
  VerdantList rate; /* of float */
  uint8_t padding1[4];
};
VERDANT_LAYOUT(sizeof(VerdantLinearOrganSet) == 144);
VERDANT_LAYOUT(offsetof(VerdantLinearOrganSet, material) == 0);
VERDANT_LAYOUT(offsetof(VerdantLinearOrganSet, years) == 8);
VERDANT_LAYOUT(offsetof(VerdantLinearOrganSet, mesh) == 16);
VERDANT_LAYOUT(offsetof(VerdantLinearOrganSet, rate) == 132);

struct VerdantBladeOrganSet {
  /* kind: "blade" */
  /* material: "leaves" */
  uint32_t rows;
  uint32_t cols;
  /* Years to maturity: the age fraction is t / years. */
  double years;
  VerdantBladeShape blade;
  uint32_t organCount;
  VerdantList organs; /* of float */
  uint8_t padding0[4];
};
VERDANT_LAYOUT(sizeof(VerdantBladeOrganSet) == 304);
VERDANT_LAYOUT(offsetof(VerdantBladeOrganSet, rows) == 0);
VERDANT_LAYOUT(offsetof(VerdantBladeOrganSet, cols) == 4);
VERDANT_LAYOUT(offsetof(VerdantBladeOrganSet, years) == 8);
VERDANT_LAYOUT(offsetof(VerdantBladeOrganSet, blade) == 16);
VERDANT_LAYOUT(offsetof(VerdantBladeOrganSet, organCount) == 288);
VERDANT_LAYOUT(offsetof(VerdantBladeOrganSet, organs) == 292);

/* The litter (InstanceSet.litter: fallen leaves and fruit) as a map on the floor round the
 * plant's foot, in the plant frame (HostOptions.litterMapTexelM): for a host that draws the
 * ground far off as a texture and the instances up close. It is made from the same instances,
 * with their footprints, colours and times, and leaves them as they are.
 *
 * The map is a square of size × size texels of texelM (m) centred on `center`, row j along
 * axisV, texel i along axisU; texel (i, j)'s middle is center + ((i + 0.5) × texelM - halfM) ×
 * axisU + ((j + 0.5) × texelM - halfM) × axisV, halfM = size × texelM / 2. Every litter
 * instance lies inside it. Each layer (leaves, fruit) gives per texel (index j × size + i):
 *
 *   coverage   the share of the texel's ground the layer covers, 0 .. 1, at each of its
 *              keyYears (planes, key-major: key k's plane is size² values from k × size²; unorm16
 *              code / 65535). Each instance covers its footprint: its template seen from above as
 *              it lies (a leaf's blade, a fruit's outline), its area at its scale. Instances fall
 *              independently of each other, so overlapping ones cover 1 - Π(1 - aᵢ / A) of a
 *              texel of area A (aᵢ each one's area in it); summed over the texels that is the
 *              covered ground, less than the instances' total area where they overlap.
 *   color      4 × uint8: R, G, B the covered ground's albedo (linear, (code / 255)² × albedoMax):
 *              the instances' colours as drawn (template colour × the instance's colour scale; a
 *              fallen fruit's ripe colour, color2), mean by area; A the instances' ambient
 *              occlusion (code / 255, theirs times their template's), mean by area. 0 uncovered.
 *   fallSeason uint8: when in the year the texel's instances fell (season units, code / 256),
 *              their circular mean by area.
 *
 * Over growth time t (playback, InstanceSet.life: an instance shows from the year it fell), a
 * texel's coverage at keyYears[k] is that of the instances there by then; between keys a viewer
 * interpolates (linearly, or steps at the texel's fallSeason, when that year's leaves came
 * down: the keys are whole years apart, at the plant's season), and before keyYears[0] from 0 at
 * firstYears. At the plant's age (the last key) the map is the instances as drawn. Over the
 * year: leaf litter lies all year (InstanceSet.litter), so its texels are the same at every
 * season; fruit that lies less than a year (seasonYears > 0) shows at season s only while
 * fract(s - fallSeason) < seasonYears, as each fruit's timeline has it. */
struct VerdantLitterMap {
  /* The floor under the plant's origin (plant frame, m): where litter lies. */
  double center[3];
  /* The map's axes in the floor (unit, the plant's ground axes) and up out of it. */
  double axisU[3];
  double axisV[3];
  double up[3];
  /* A texel's side (m): HostOptions.litterMapTexelM, or larger, so size stays at most 512. */
  double texelM;
  /* Texels a side (even, at most 512). */
  uint32_t size;
  /* Fallen leaves and needle shoots (growth.leafLitterYears). Absent: none on the ground. */
  uint32_t leaves; /* offset of VerdantLitterLayer; 0: absent */
  /* Fallen fruit (fruit.groundYears). Absent: none. */
  uint32_t fruit; /* offset of VerdantLitterLayer; 0: absent */
  uint8_t padding0[4];
};
VERDANT_LAYOUT(sizeof(VerdantLitterMap) == 120);
VERDANT_LAYOUT(offsetof(VerdantLitterMap, center) == 0);
VERDANT_LAYOUT(offsetof(VerdantLitterMap, axisU) == 24);
VERDANT_LAYOUT(offsetof(VerdantLitterMap, axisV) == 48);
VERDANT_LAYOUT(offsetof(VerdantLitterMap, up) == 72);
VERDANT_LAYOUT(offsetof(VerdantLitterMap, texelM) == 96);
VERDANT_LAYOUT(offsetof(VerdantLitterMap, size) == 104);
VERDANT_LAYOUT(offsetof(VerdantLitterMap, leaves) == 108);
VERDANT_LAYOUT(offsetof(VerdantLitterMap, fruit) == 112);

/* One kind of litter on the map (LitterMap: the texels' layout and meaning). */
struct VerdantLitterLayer {
  /* The growth times of the coverage keys (years since the plant began, ascending, one year
   * apart; the last the plant's age, InstanceSet.lifeMax): up to 8, back to the earliest fall. */
  VerdantList keyYears; /* of double */
  /* The earliest any of the layer's instances fell (years since the plant began). */
  double firstYears;
  /* size² × keyYears' count, key-major (LitterMap). */
  VerdantList coverage; /* of uint16_t */
  /* size² × 4 (LitterMap). */
  VerdantList color; /* of uint8_t */
  /* The albedo's scale (color's R, G, B). */
  double albedoMax;
  /* size² (LitterMap). */
  VerdantList fallSeason; /* of uint8_t */
  /* The years the litter lies each year from its fall: fruit.groundYears for fruit lying less
   * than a year; 0, there all year (leaves, and fruit that lie a year or more). */
  double seasonYears;
};
VERDANT_LAYOUT(sizeof(VerdantLitterLayer) == 56);
VERDANT_LAYOUT(offsetof(VerdantLitterLayer, keyYears) == 0);
VERDANT_LAYOUT(offsetof(VerdantLitterLayer, firstYears) == 8);
VERDANT_LAYOUT(offsetof(VerdantLitterLayer, coverage) == 16);
VERDANT_LAYOUT(offsetof(VerdantLitterLayer, color) == 24);
VERDANT_LAYOUT(offsetof(VerdantLitterLayer, albedoMax) == 32);
VERDANT_LAYOUT(offsetof(VerdantLitterLayer, fallSeason) == 40);
VERDANT_LAYOUT(offsetof(VerdantLitterLayer, seasonYears) == 48);

/* The growing medium under the plant (PlantOutput.medium): where the roots end. Its top is a
 * disc in the plane through `center` square to `normal` (the soil line: in soil, the ground's
 * slope, environment.groundSlopeDeg; out of it level at the collar), of radius radiusM about
 * `center`; a Block is the cylinder from that disc depthM down along -normal (a plug, a root
 * ball, a pot's fill: the pot itself is not drawn). Every root that reaches the soil line
 * reaches it within the disc, and every root from a stem's base starts on or in the medium.
 *
 * Its surface is described in physical terms, as the plant's are (PlantMaterials.images):
 * colours linear albedo per sRGB primary, lengths in metres. The substrate's measures are
 * fixed, from the material dry; a host makes its own texture from them (Verdant bakes none). */
struct VerdantGrowingMedium {
  uint8_t shape; /* a VerdantMediumShape */
  uint8_t substrate; /* a VerdantSubstrate */
  uint8_t padding0[6];
  /* The top's centre (plant frame, m): the soil line under the plant's origin. */
  double center[3];
  /* Up out of the top (unit). */
  double normal[3];
  /* environment.medium.radiusM, or what its null makes of the roots (m). */
  double radiusM;
  /* A Block's depth below the top (m); 0 for a Surface. */
  double depthM;
  /* The surface's albedo as drawn: dryColor × (1 - wetDarkening01 × moisture01). */
  double color[3];
  /* environment.medium.albedo, or the substrate's measured dry albedo: Loam [0.21, 0.15,
   * 0.095], Clay [0.26, 0.15, 0.085], Sand [0.5, 0.4, 0.27], Peat [0.09, 0.062, 0.04], Coir
   * [0.2, 0.095, 0.042], Rockwool [0.64, 0.55, 0.31], PineBark [0.115, 0.05, 0.028], Perlite
   * [0.82, 0.82, 0.77]. */
  double dryColor[3];
  /* environment.medium.moisture01, or what its null gives (0 dry .. 1 saturated). */
  double moisture01;
  /* The share of its dry albedo the material loses saturated (water filling its pores darkens
   * it): mineral soils and organic media about 0.5, stone wool 0.25, perlite 0.2. */
  double wetDarkening01;
  /* The surface's grains or crumbs, their usual size across (m): Loam 0.003, Clay 0.006 (clods),
   * Sand 0.0004, Peat 0.004, Coir 0.002, Rockwool 0.00001 (a felt of fibres), PineBark 0.012
   * (chips), Perlite 0.004. */
  double grainSizeM;
  /* Its roughness (glTF's), the wet surface's sheen of water lowering it: 0.95 - 0.3 ×
   * moisture01 (no measurement: judgement). */
  double roughness01;
};
VERDANT_LAYOUT(sizeof(VerdantGrowingMedium) == 152);
VERDANT_LAYOUT(offsetof(VerdantGrowingMedium, shape) == 0);
VERDANT_LAYOUT(offsetof(VerdantGrowingMedium, substrate) == 1);
VERDANT_LAYOUT(offsetof(VerdantGrowingMedium, center) == 8);
VERDANT_LAYOUT(offsetof(VerdantGrowingMedium, normal) == 32);
VERDANT_LAYOUT(offsetof(VerdantGrowingMedium, radiusM) == 56);
VERDANT_LAYOUT(offsetof(VerdantGrowingMedium, depthM) == 64);
VERDANT_LAYOUT(offsetof(VerdantGrowingMedium, color) == 72);
VERDANT_LAYOUT(offsetof(VerdantGrowingMedium, dryColor) == 96);
VERDANT_LAYOUT(offsetof(VerdantGrowingMedium, moisture01) == 120);
VERDANT_LAYOUT(offsetof(VerdantGrowingMedium, wetDarkening01) == 128);
VERDANT_LAYOUT(offsetof(VerdantGrowingMedium, grainSizeM) == 136);
VERDANT_LAYOUT(offsetof(VerdantGrowingMedium, roughness01) == 144);

/* A plant's vigor on its site (environment.warmestMonthMeanC and the values beside it, against
 * the species' `ecology`) and in its rooting medium (docs/site.md, docs/root-media.md). A world
 * placing plants asks this of each candidate species at a spot, without growing any. */
struct VerdantSupportCapsule {
  double start[3];
  double end[3];
  double radius;
  double color[3];
};
VERDANT_LAYOUT(sizeof(VerdantSupportCapsule) == 80);
VERDANT_LAYOUT(offsetof(VerdantSupportCapsule, start) == 0);
VERDANT_LAYOUT(offsetof(VerdantSupportCapsule, end) == 24);
VERDANT_LAYOUT(offsetof(VerdantSupportCapsule, radius) == 48);
VERDANT_LAYOUT(offsetof(VerdantSupportCapsule, color) == 56);

struct VerdantSupportBox {
  double center[3];
  double halfAxes[3][3];
  double color[3];
};
VERDANT_LAYOUT(sizeof(VerdantSupportBox) == 120);
VERDANT_LAYOUT(offsetof(VerdantSupportBox, center) == 0);
VERDANT_LAYOUT(offsetof(VerdantSupportBox, halfAxes) == 24);
VERDANT_LAYOUT(offsetof(VerdantSupportBox, color) == 96);

/* the BladeOrganSet it holds, or null */
static inline const VerdantBladeOrganSet* VerdantOrganSetAsBladeOrganSet(const void* block, const VerdantOrganSet* value) {
  return value->kind == 0 ? (const VerdantBladeOrganSet*)VerdantBlockData(block, value->offset) : NULL;
}
/* the LinearOrganSet it holds, or null */
static inline const VerdantLinearOrganSet* VerdantOrganSetAsLinearOrganSet(const void* block, const VerdantOrganSet* value) {
  return value->kind == 1 ? (const VerdantLinearOrganSet*)VerdantBlockData(block, value->offset) : NULL;
}
/* the FrondOrganSet it holds, or null */
static inline const VerdantFrondOrganSet* VerdantOrganSetAsFrondOrganSet(const void* block, const VerdantOrganSet* value) {
  return value->kind == 2 ? (const VerdantFrondOrganSet*)VerdantBlockData(block, value->offset) : NULL;
}
/* the RecordedOrganSet it holds, or null */
static inline const VerdantRecordedOrganSet* VerdantOrganSetAsRecordedOrganSet(const void* block, const VerdantOrganSet* value) {
  return value->kind == 3 ? (const VerdantRecordedOrganSet*)VerdantBlockData(block, value->offset) : NULL;
}
/* Supports.capsules: *count elements (null where absent) */
static inline const VerdantSupportCapsule* VerdantSupportsGetCapsules(const void* block, const VerdantSupports* record, uint32_t* count) {
  *count = record->capsules.count;
  return (const VerdantSupportCapsule*)VerdantBlockData(block, record->capsules.offset);
}
/* Supports.boxes: *count elements (null where absent) */
static inline const VerdantSupportBox* VerdantSupportsGetBoxes(const void* block, const VerdantSupports* record, uint32_t* count) {
  *count = record->boxes.count;
  return (const VerdantSupportBox*)VerdantBlockData(block, record->boxes.offset);
}
/* TubeSet.tubes: *count elements (null where absent) */
static inline const uint8_t* VerdantTubeSetGetTubes(const void* block, const VerdantTubeSet* record, uint32_t* count) {
  *count = record->tubes.count;
  return (const uint8_t*)VerdantBlockData(block, record->tubes.offset);
}
/* TubeSet.points: *count elements (null where absent) */
static inline const uint8_t* VerdantTubeSetGetPoints(const void* block, const VerdantTubeSet* record, uint32_t* count) {
  *count = record->points.count;
  return (const uint8_t*)VerdantBlockData(block, record->points.offset);
}
/* TubeSet.tintColors: *count elements; each 3 values (null where absent) */
static inline const double* VerdantTubeSetGetTintColors(const void* block, const VerdantTubeSet* record, uint32_t* count) {
  *count = record->tintColors.count;
  return (const double*)VerdantBlockData(block, record->tintColors.offset);
}
/* TubeSet.dieDown, or null */
static inline const double* VerdantTubeSetGetDieDown(const void* block, const VerdantTubeSet* record) {
  return (const double*)VerdantBlockData(block, record->dieDown);
}
/* TubeSet.loadOffset: *count elements (null where absent) */
static inline const int16_t* VerdantTubeSetGetLoadOffset(const void* block, const VerdantTubeSet* record, uint32_t* count) {
  *count = record->loadOffset.count;
  return (const int16_t*)VerdantBlockData(block, record->loadOffset.offset);
}
/* TubeSet.loadOffsetMax, or null */
static inline const double* VerdantTubeSetGetLoadOffsetMax(const void* block, const VerdantTubeSet* record) {
  return (const double*)VerdantBlockData(block, record->loadOffsetMax);
}
/* TubeSet.growth, or null */
static inline const VerdantTubeGrowth* VerdantTubeSetGetGrowth(const void* block, const VerdantTubeSet* record) {
  return (const VerdantTubeGrowth*)VerdantBlockData(block, record->growth);
}
/* PbrMetallicRoughness.baseColorTexture, or null */
static inline const VerdantTextureInfo* VerdantPbrMetallicRoughnessGetBaseColorTexture(const void* block, const VerdantPbrMetallicRoughness* record) {
  return (const VerdantTextureInfo*)VerdantBlockData(block, record->baseColorTexture);
}
/* PbrMetallicRoughness.metallicRoughnessTexture, or null */
static inline const VerdantTextureInfo* VerdantPbrMetallicRoughnessGetMetallicRoughnessTexture(const void* block, const VerdantPbrMetallicRoughness* record) {
  return (const VerdantTextureInfo*)VerdantBlockData(block, record->metallicRoughnessTexture);
}
/* Material.alphaCutoff, or null */
static inline const double* VerdantMaterialGetAlphaCutoff(const void* block, const VerdantMaterial* record) {
  return (const double*)VerdantBlockData(block, record->alphaCutoff);
}
/* Material.extras, or null */
static inline const VerdantMaterialExtras* VerdantMaterialGetExtras(const void* block, const VerdantMaterial* record) {
  return (const VerdantMaterialExtras*)VerdantBlockData(block, record->extras);
}
/* Material.extensions, or null */
static inline const VerdantMaterialExtensions* VerdantMaterialGetExtensions(const void* block, const VerdantMaterial* record) {
  return (const VerdantMaterialExtensions*)VerdantBlockData(block, record->extensions);
}
/* Material.normalTexture, or null */
static inline const VerdantNormalTextureInfo* VerdantMaterialGetNormalTexture(const void* block, const VerdantMaterial* record) {
  return (const VerdantNormalTextureInfo*)VerdantBlockData(block, record->normalTexture);
}
/* Material.occlusionTexture, or null */
static inline const VerdantOcclusionTextureInfo* VerdantMaterialGetOcclusionTexture(const void* block, const VerdantMaterial* record) {
  return (const VerdantOcclusionTextureInfo*)VerdantBlockData(block, record->occlusionTexture);
}
/* Material.underside, or null */
static inline const VerdantLeafUnderside* VerdantMaterialGetUnderside(const void* block, const VerdantMaterial* record) {
  return (const VerdantLeafUnderside*)VerdantBlockData(block, record->underside);
}
/* Material.venation, or null */
static inline const VerdantLeafVenation* VerdantMaterialGetVenation(const void* block, const VerdantMaterial* record) {
  return (const VerdantLeafVenation*)VerdantBlockData(block, record->venation);
}
/* Material.hairs, or null */
static inline const VerdantHairs* VerdantMaterialGetHairs(const void* block, const VerdantMaterial* record) {
  return (const VerdantHairs*)VerdantBlockData(block, record->hairs);
}
/* PlantMaterials.images: *count elements (null where absent) */
static inline const VerdantImage* VerdantPlantMaterialsGetImages(const void* block, const VerdantPlantMaterials* record, uint32_t* count) {
  *count = record->images.count;
  return (const VerdantImage*)VerdantBlockData(block, record->images.offset);
}
/* PlantMaterials.fruitSkin, or null */
static inline const VerdantFruitSkin* VerdantPlantMaterialsGetFruitSkin(const void* block, const VerdantPlantMaterials* record) {
  return (const VerdantFruitSkin*)VerdantBlockData(block, record->fruitSkin);
}
/* PlantMaterials.petals, or null */
static inline const VerdantPetalPattern* VerdantPlantMaterialsGetPetals(const void* block, const VerdantPlantMaterials* record) {
  return (const VerdantPetalPattern*)VerdantBlockData(block, record->petals);
}
/* PlantMaterials.leafCards, or null */
static inline const VerdantMaterial* VerdantPlantMaterialsGetLeafCards(const void* block, const VerdantPlantMaterials* record) {
  return (const VerdantMaterial*)VerdantBlockData(block, record->leafCards);
}
/* a block's root, as its call returns it */
static inline const VerdantPlantMaterials* VerdantPlantMaterialsOf(const void* block) {
  return (const VerdantPlantMaterials*)VerdantBlockData(block, ((const VerdantBlock*)block)->root);
}
/* SiteVigor.limitedBy, or null */
static inline const uint8_t* VerdantSiteVigorGetLimitedBy(const void* block, const VerdantSiteVigor* record) {
  return (const uint8_t*)VerdantBlockData(block, record->limitedBy);
}
/* a block's root, as its call returns it */
static inline const VerdantSiteVigor* VerdantSiteVigorOf(const void* block) {
  return (const VerdantSiteVigor*)VerdantBlockData(block, ((const VerdantBlock*)block)->root);
}
/* PlantOutput.windRig, or null */
static inline const VerdantWindRig* VerdantPlantOutputGetWindRig(const void* block, const VerdantPlantOutput* record) {
  return (const VerdantWindRig*)VerdantBlockData(block, record->windRig);
}
/* PlantOutput.instanceSets: *count elements (null where absent) */
static inline const VerdantInstanceSet* VerdantPlantOutputGetInstanceSets(const void* block, const VerdantPlantOutput* record, uint32_t* count) {
  *count = record->instanceSets.count;
  return (const VerdantInstanceSet*)VerdantBlockData(block, record->instanceSets.offset);
}
/* PlantOutput.organSets: *count elements (null where absent) */
static inline const VerdantOrganSet* VerdantPlantOutputGetOrganSets(const void* block, const VerdantPlantOutput* record, uint32_t* count) {
  *count = record->organSets.count;
  return (const VerdantOrganSet*)VerdantBlockData(block, record->organSets.offset);
}
/* PlantOutput.medium, or null */
static inline const VerdantGrowingMedium* VerdantPlantOutputGetMedium(const void* block, const VerdantPlantOutput* record) {
  return (const VerdantGrowingMedium*)VerdantBlockData(block, record->medium);
}
/* PlantOutput.seasonChanges: *count elements; each 2 values (null where absent) */
static inline const double* VerdantPlantOutputGetSeasonChanges(const void* block, const VerdantPlantOutput* record, uint32_t* count) {
  *count = record->seasonChanges.count;
  return (const double*)VerdantBlockData(block, record->seasonChanges.offset);
}
/* PlantOutput.cropLoad: *count elements (null where absent) */
static inline const double* VerdantPlantOutputGetCropLoad(const void* block, const VerdantPlantOutput* record, uint32_t* count) {
  *count = record->cropLoad.count;
  return (const double*)VerdantBlockData(block, record->cropLoad.offset);
}
/* PlantOutput.cropMassKg, or null */
static inline const double* VerdantPlantOutputGetCropMassKg(const void* block, const VerdantPlantOutput* record) {
  return (const double*)VerdantBlockData(block, record->cropMassKg);
}
/* PlantOutput.organMesh, or null */
static inline const VerdantMeshStream* VerdantPlantOutputGetOrganMesh(const void* block, const VerdantPlantOutput* record) {
  return (const VerdantMeshStream*)VerdantBlockData(block, record->organMesh);
}
/* PlantOutput.litterMap, or null */
static inline const VerdantLitterMap* VerdantPlantOutputGetLitterMap(const void* block, const VerdantPlantOutput* record) {
  return (const VerdantLitterMap*)VerdantBlockData(block, record->litterMap);
}
/* PlantResult.templates: *count elements (null where absent) */
static inline const VerdantTemplate* VerdantPlantResultGetTemplates(const void* block, const VerdantPlantResult* record, uint32_t* count) {
  *count = record->templates.count;
  return (const VerdantTemplate*)VerdantBlockData(block, record->templates.offset);
}
/* a block's root, as its call returns it */
static inline const VerdantPlantResult* VerdantPlantResultOf(const void* block) {
  return (const VerdantPlantResult*)VerdantBlockData(block, ((const VerdantBlock*)block)->root);
}
/* PlantCacheKey.version: *length bytes of UTF-8 */
static inline const char* VerdantPlantCacheKeyGetVersion(const void* block, const VerdantPlantCacheKey* record, uint32_t* length) {
  *length = record->version.length;
  return (const char*)VerdantBlockData(block, record->version.offset);
}
/* a block's root, as its call returns it */
static inline const VerdantPlantCacheKey* VerdantPlantCacheKeyOf(const void* block) {
  return (const VerdantPlantCacheKey*)VerdantBlockData(block, ((const VerdantBlock*)block)->root);
}
/* Crown.groups: *count elements (null where absent) */
static inline const VerdantFrondOrganSet* VerdantCrownGetGroups(const void* block, const VerdantCrown* record, uint32_t* count) {
  *count = record->groups.count;
  return (const VerdantFrondOrganSet*)VerdantBlockData(block, record->groups.offset);
}
/* a block's root, as its call returns it */
static inline const VerdantCrown* VerdantCrownOf(const void* block) {
  return (const VerdantCrown*)VerdantBlockData(block, ((const VerdantBlock*)block)->root);
}
/* FruitSkin.pattern, or null */
static inline const uint32_t* VerdantFruitSkinGetPattern(const void* block, const VerdantFruitSkin* record) {
  return (const uint32_t*)VerdantBlockData(block, record->pattern);
}
/* FruitSkin.normal, or null */
static inline const uint32_t* VerdantFruitSkinGetNormal(const void* block, const VerdantFruitSkin* record) {
  return (const uint32_t*)VerdantBlockData(block, record->normal);
}
/* FruitSkin.arcM: *count elements (null where absent) */
static inline const double* VerdantFruitSkinGetArcM(const void* block, const VerdantFruitSkin* record, uint32_t* count) {
  *count = record->arcM.count;
  return (const double*)VerdantBlockData(block, record->arcM.offset);
}
/* FruitSkin.girthM: *count elements (null where absent) */
static inline const double* VerdantFruitSkinGetGirthM(const void* block, const VerdantFruitSkin* record, uint32_t* count) {
  *count = record->girthM.count;
  return (const double*)VerdantBlockData(block, record->girthM.offset);
}
/* PetalPattern.texture, or null */
static inline const uint32_t* VerdantPetalPatternGetTexture(const void* block, const VerdantPetalPattern* record) {
  return (const uint32_t*)VerdantBlockData(block, record->texture);
}
/* Image.pixels: *count elements (null where absent) */
static inline const uint8_t* VerdantImageGetPixels(const void* block, const VerdantImage* record, uint32_t* count) {
  *count = record->pixels.count;
  return (const uint8_t*)VerdantBlockData(block, record->pixels.offset);
}
/* LeafUnderside.texture, or null */
static inline const VerdantNormalTextureInfo* VerdantLeafUndersideGetTexture(const void* block, const VerdantLeafUnderside* record) {
  return (const VerdantNormalTextureInfo*)VerdantBlockData(block, record->texture);
}
/* MeshStream.position: *count elements (null where absent) */
static inline const float* VerdantMeshStreamGetPosition(const void* block, const VerdantMeshStream* record, uint32_t* count) {
  *count = record->position.count;
  return (const float*)VerdantBlockData(block, record->position.offset);
}
/* MeshStream.normal: *count elements (null where absent) */
static inline const float* VerdantMeshStreamGetNormal(const void* block, const VerdantMeshStream* record, uint32_t* count) {
  *count = record->normal.count;
  return (const float*)VerdantBlockData(block, record->normal.offset);
}
/* MeshStream.uv: *count elements (null where absent) */
static inline const float* VerdantMeshStreamGetUv(const void* block, const VerdantMeshStream* record, uint32_t* count) {
  *count = record->uv.count;
  return (const float*)VerdantBlockData(block, record->uv.offset);
}
/* MeshStream.color: *count elements (null where absent) */
static inline const float* VerdantMeshStreamGetColor(const void* block, const VerdantMeshStream* record, uint32_t* count) {
  *count = record->color.count;
  return (const float*)VerdantBlockData(block, record->color.offset);
}
/* MeshStream.color2: *count elements (null where absent) */
static inline const float* VerdantMeshStreamGetColor2(const void* block, const VerdantMeshStream* record, uint32_t* count) {
  *count = record->color2.count;
  return (const float*)VerdantBlockData(block, record->color2.offset);
}
/* MeshStream.color3: *count elements (null where absent) */
static inline const float* VerdantMeshStreamGetColor3(const void* block, const VerdantMeshStream* record, uint32_t* count) {
  *count = record->color3.count;
  return (const float*)VerdantBlockData(block, record->color3.offset);
}
/* MeshStream.timeline: *count elements (null where absent) */
static inline const float* VerdantMeshStreamGetTimeline(const void* block, const VerdantMeshStream* record, uint32_t* count) {
  *count = record->timeline.count;
  return (const float*)VerdantBlockData(block, record->timeline.offset);
}
/* MeshStream.origin: *count elements (null where absent) */
static inline const float* VerdantMeshStreamGetOrigin(const void* block, const VerdantMeshStream* record, uint32_t* count) {
  *count = record->origin.count;
  return (const float*)VerdantBlockData(block, record->origin.offset);
}
/* MeshStream.loadOffset: *count elements (null where absent) */
static inline const float* VerdantMeshStreamGetLoadOffset(const void* block, const VerdantMeshStream* record, uint32_t* count) {
  *count = record->loadOffset.count;
  return (const float*)VerdantBlockData(block, record->loadOffset.offset);
}
/* MeshStream.attachPoint: *count elements (null where absent) */
static inline const uint32_t* VerdantMeshStreamGetAttachPoint(const void* block, const VerdantMeshStream* record, uint32_t* count) {
  *count = record->attachPoint.count;
  return (const uint32_t*)VerdantBlockData(block, record->attachPoint.offset);
}
/* MeshStream.wind: *count elements (null where absent) */
static inline const float* VerdantMeshStreamGetWind(const void* block, const VerdantMeshStream* record, uint32_t* count) {
  *count = record->wind.count;
  return (const float*)VerdantBlockData(block, record->wind.offset);
}
/* MeshStream.order: *count elements (null where absent) */
static inline const float* VerdantMeshStreamGetOrder(const void* block, const VerdantMeshStream* record, uint32_t* count) {
  *count = record->order.count;
  return (const float*)VerdantBlockData(block, record->order.offset);
}
/* MeshStream.ao: *count elements (null where absent) */
static inline const float* VerdantMeshStreamGetAo(const void* block, const VerdantMeshStream* record, uint32_t* count) {
  *count = record->ao.count;
  return (const float*)VerdantBlockData(block, record->ao.offset);
}
/* MeshStream.index: *count elements (null where absent) */
static inline const uint32_t* VerdantMeshStreamGetIndex(const void* block, const VerdantMeshStream* record, uint32_t* count) {
  *count = record->index.count;
  return (const uint32_t*)VerdantBlockData(block, record->index.offset);
}
/* a block's root, as its call returns it */
static inline const VerdantMeshStream* VerdantMeshStreamOf(const void* block) {
  return (const VerdantMeshStream*)VerdantBlockData(block, ((const VerdantBlock*)block)->root);
}
/* TemplateMesh.position: *count elements (null where absent) */
static inline const uint16_t* VerdantTemplateMeshGetPosition(const void* block, const VerdantTemplateMesh* record, uint32_t* count) {
  *count = record->position.count;
  return (const uint16_t*)VerdantBlockData(block, record->position.offset);
}
/* TemplateMesh.normal: *count elements (null where absent) */
static inline const int8_t* VerdantTemplateMeshGetNormal(const void* block, const VerdantTemplateMesh* record, uint32_t* count) {
  *count = record->normal.count;
  return (const int8_t*)VerdantBlockData(block, record->normal.offset);
}
/* TemplateMesh.uv: *count elements (null where absent) */
static inline const uint16_t* VerdantTemplateMeshGetUv(const void* block, const VerdantTemplateMesh* record, uint32_t* count) {
  *count = record->uv.count;
  return (const uint16_t*)VerdantBlockData(block, record->uv.offset);
}
/* TemplateMesh.color: *count elements (null where absent) */
static inline const uint8_t* VerdantTemplateMeshGetColor(const void* block, const VerdantTemplateMesh* record, uint32_t* count) {
  *count = record->color.count;
  return (const uint8_t*)VerdantBlockData(block, record->color.offset);
}
/* TemplateMesh.color2: *count elements (null where absent) */
static inline const uint8_t* VerdantTemplateMeshGetColor2(const void* block, const VerdantTemplateMesh* record, uint32_t* count) {
  *count = record->color2.count;
  return (const uint8_t*)VerdantBlockData(block, record->color2.offset);
}
/* TemplateMesh.color3: *count elements (null where absent) */
static inline const uint8_t* VerdantTemplateMeshGetColor3(const void* block, const VerdantTemplateMesh* record, uint32_t* count) {
  *count = record->color3.count;
  return (const uint8_t*)VerdantBlockData(block, record->color3.offset);
}
/* TemplateMesh.wind: *count elements (null where absent) */
static inline const uint8_t* VerdantTemplateMeshGetWind(const void* block, const VerdantTemplateMesh* record, uint32_t* count) {
  *count = record->wind.count;
  return (const uint8_t*)VerdantBlockData(block, record->wind.offset);
}
/* TemplateMesh.order: *count elements (null where absent) */
static inline const uint8_t* VerdantTemplateMeshGetOrder(const void* block, const VerdantTemplateMesh* record, uint32_t* count) {
  *count = record->order.count;
  return (const uint8_t*)VerdantBlockData(block, record->order.offset);
}
/* TemplateMesh.ao: *count elements (null where absent) */
static inline const uint8_t* VerdantTemplateMeshGetAo(const void* block, const VerdantTemplateMesh* record, uint32_t* count) {
  *count = record->ao.count;
  return (const uint8_t*)VerdantBlockData(block, record->ao.offset);
}
/* TemplateMesh.timeline: *count elements (null where absent) */
static inline const uint8_t* VerdantTemplateMeshGetTimeline(const void* block, const VerdantTemplateMesh* record, uint32_t* count) {
  *count = record->timeline.count;
  return (const uint8_t*)VerdantBlockData(block, record->timeline.offset);
}
/* TemplateMesh.timelineMin, or null */
static inline const double* VerdantTemplateMeshGetTimelineMin(const void* block, const VerdantTemplateMesh* record) {
  return (const double*)VerdantBlockData(block, record->timelineMin);
}
/* TemplateMesh.timelineRange, or null */
static inline const double* VerdantTemplateMeshGetTimelineRange(const void* block, const VerdantTemplateMesh* record) {
  return (const double*)VerdantBlockData(block, record->timelineRange);
}
/* TemplateMesh.origin: *count elements (null where absent) */
static inline const float* VerdantTemplateMeshGetOrigin(const void* block, const VerdantTemplateMesh* record, uint32_t* count) {
  *count = record->origin.count;
  return (const float*)VerdantBlockData(block, record->origin.offset);
}
/* TemplateMesh.loadOffset: *count elements (null where absent) */
static inline const float* VerdantTemplateMeshGetLoadOffset(const void* block, const VerdantTemplateMesh* record, uint32_t* count) {
  *count = record->loadOffset.count;
  return (const float*)VerdantBlockData(block, record->loadOffset.offset);
}
/* TemplateMesh.index: *count indices of *width bytes */
static inline const void* VerdantTemplateMeshGetIndex(const void* block, const VerdantTemplateMesh* record, uint32_t* count, uint32_t* width) {
  *count = record->index.count;
  *width = record->index.width;
  return VerdantBlockData(block, record->index.offset);
}
/* Template.parts: *count elements (null where absent) */
static inline const VerdantTemplatePart* VerdantTemplateGetParts(const void* block, const VerdantTemplate* record, uint32_t* count) {
  *count = record->parts.count;
  return (const VerdantTemplatePart*)VerdantBlockData(block, record->parts.offset);
}
/* Template.lodRows: *count elements (null where absent) */
static inline const double* VerdantTemplateGetLodRows(const void* block, const VerdantTemplate* record, uint32_t* count) {
  *count = record->lodRows.count;
  return (const double*)VerdantBlockData(block, record->lodRows.offset);
}
/* Template.lodDeviationM: *count elements (null where absent) */
static inline const double* VerdantTemplateGetLodDeviationM(const void* block, const VerdantTemplate* record, uint32_t* count) {
  *count = record->lodDeviationM.count;
  return (const double*)VerdantBlockData(block, record->lodDeviationM.offset);
}
/* Template.needleWidth, or null */
static inline const double* VerdantTemplateGetNeedleWidth(const void* block, const VerdantTemplate* record) {
  return (const double*)VerdantBlockData(block, record->needleWidth);
}
/* Template.lodSize, or null */
static inline const double* VerdantTemplateGetLodSize(const void* block, const VerdantTemplate* record) {
  return (const double*)VerdantBlockData(block, record->lodSize);
}
/* Template.timeline, or null */
static inline const uint8_t* VerdantTemplateGetTimeline(const void* block, const VerdantTemplate* record) {
  return (const uint8_t*)VerdantBlockData(block, record->timeline);
}
/* Template.collider, or null */
static inline const VerdantFruitCollider* VerdantTemplateGetCollider(const void* block, const VerdantTemplate* record) {
  return (const VerdantFruitCollider*)VerdantBlockData(block, record->collider);
}
/* TemplatePart.lods: *count elements (null where absent) */
static inline const uint32_t* VerdantTemplatePartGetLods(const void* block, const VerdantTemplatePart* record, uint32_t* count) {
  *count = record->lods.count;
  return (const uint32_t*)VerdantBlockData(block, record->lods.offset);
}
/* TemplatePart.cards, or null */
static inline const VerdantLeafCards* VerdantTemplatePartGetCards(const void* block, const VerdantTemplatePart* record) {
  return (const VerdantLeafCards*)VerdantBlockData(block, record->cards);
}
/* InstanceSet.instances: *count elements (null where absent) */
static inline const uint8_t* VerdantInstanceSetGetInstances(const void* block, const VerdantInstanceSet* record, uint32_t* count) {
  *count = record->instances.count;
  return (const uint8_t*)VerdantBlockData(block, record->instances.offset);
}
/* InstanceSet.timeline: *count elements (null where absent) */
static inline const uint8_t* VerdantInstanceSetGetTimeline(const void* block, const VerdantInstanceSet* record, uint32_t* count) {
  *count = record->timeline.count;
  return (const uint8_t*)VerdantBlockData(block, record->timeline.offset);
}
/* InstanceSet.timelineMin, or null */
static inline const double* VerdantInstanceSetGetTimelineMin(const void* block, const VerdantInstanceSet* record) {
  return (const double*)VerdantBlockData(block, record->timelineMin);
}
/* InstanceSet.timelineRange, or null */
static inline const double* VerdantInstanceSetGetTimelineRange(const void* block, const VerdantInstanceSet* record) {
  return (const double*)VerdantBlockData(block, record->timelineRange);
}
/* InstanceSet.bend: *count elements (null where absent) */
static inline const uint8_t* VerdantInstanceSetGetBend(const void* block, const VerdantInstanceSet* record, uint32_t* count) {
  *count = record->bend.count;
  return (const uint8_t*)VerdantBlockData(block, record->bend.offset);
}
/* InstanceSet.bendMax, or null */
static inline const double* VerdantInstanceSetGetBendMax(const void* block, const VerdantInstanceSet* record) {
  return (const double*)VerdantBlockData(block, record->bendMax);
}
/* InstanceSet.ripeNod, or null */
static inline const double* VerdantInstanceSetGetRipeNod(const void* block, const VerdantInstanceSet* record) {
  return (const double*)VerdantBlockData(block, record->ripeNod);
}
/* InstanceSet.sizeAtSet, or null */
static inline const double* VerdantInstanceSetGetSizeAtSet(const void* block, const VerdantInstanceSet* record) {
  return (const double*)VerdantBlockData(block, record->sizeAtSet);
}
/* InstanceSet.loadOffset: *count elements (null where absent) */
static inline const int16_t* VerdantInstanceSetGetLoadOffset(const void* block, const VerdantInstanceSet* record, uint32_t* count) {
  *count = record->loadOffset.count;
  return (const int16_t*)VerdantBlockData(block, record->loadOffset.offset);
}
/* InstanceSet.loadOffsetMax, or null */
static inline const double* VerdantInstanceSetGetLoadOffsetMax(const void* block, const VerdantInstanceSet* record) {
  return (const double*)VerdantBlockData(block, record->loadOffsetMax);
}
/* InstanceSet.loadTurn: *count elements (null where absent) */
static inline const int16_t* VerdantInstanceSetGetLoadTurn(const void* block, const VerdantInstanceSet* record, uint32_t* count) {
  *count = record->loadTurn.count;
  return (const int16_t*)VerdantBlockData(block, record->loadTurn.offset);
}
/* InstanceSet.loadTurnMax, or null */
static inline const double* VerdantInstanceSetGetLoadTurnMax(const void* block, const VerdantInstanceSet* record) {
  return (const double*)VerdantBlockData(block, record->loadTurnMax);
}
/* InstanceSet.life: *count elements (null where absent) */
static inline const uint16_t* VerdantInstanceSetGetLife(const void* block, const VerdantInstanceSet* record, uint32_t* count) {
  *count = record->life.count;
  return (const uint16_t*)VerdantBlockData(block, record->life.offset);
}
/* InstanceSet.lifeMax, or null */
static inline const double* VerdantInstanceSetGetLifeMax(const void* block, const VerdantInstanceSet* record) {
  return (const double*)VerdantBlockData(block, record->lifeMax);
}
/* InstanceSet.anchorTube: *count elements (null where absent) */
static inline const uint32_t* VerdantInstanceSetGetAnchorTube(const void* block, const VerdantInstanceSet* record, uint32_t* count) {
  *count = record->anchorTube.count;
  return (const uint32_t*)VerdantBlockData(block, record->anchorTube.offset);
}
/* InstanceSet.attachPoint: *count elements (null where absent) */
static inline const uint32_t* VerdantInstanceSetGetAttachPoint(const void* block, const VerdantInstanceSet* record, uint32_t* count) {
  *count = record->attachPoint.count;
  return (const uint32_t*)VerdantBlockData(block, record->attachPoint.offset);
}
/* WindRig.tubes: *count elements (null where absent) */
static inline const uint8_t* VerdantWindRigGetTubes(const void* block, const VerdantWindRig* record, uint32_t* count) {
  *count = record->tubes.count;
  return (const uint8_t*)VerdantBlockData(block, record->tubes.offset);
}
/* WindRig.points: *count elements (null where absent) */
static inline const uint8_t* VerdantWindRigGetPoints(const void* block, const VerdantWindRig* record, uint32_t* count) {
  *count = record->points.count;
  return (const uint8_t*)VerdantBlockData(block, record->points.offset);
}
/* TubeGrowth.tubes: *count elements (null where absent) */
static inline const uint8_t* VerdantTubeGrowthGetTubes(const void* block, const VerdantTubeGrowth* record, uint32_t* count) {
  *count = record->tubes.count;
  return (const uint8_t*)VerdantBlockData(block, record->tubes.offset);
}
/* TubeGrowth.points: *count elements (null where absent) */
static inline const uint8_t* VerdantTubeGrowthGetPoints(const void* block, const VerdantTubeGrowth* record, uint32_t* count) {
  *count = record->points.count;
  return (const uint8_t*)VerdantBlockData(block, record->points.offset);
}
/* TubeGrowth.aoKeys: *count elements (null where absent) */
static inline const uint8_t* VerdantTubeGrowthGetAoKeys(const void* block, const VerdantTubeGrowth* record, uint32_t* count) {
  *count = record->aoKeys.count;
  return (const uint8_t*)VerdantBlockData(block, record->aoKeys.offset);
}
/* TubeGrowth.shedLobes: *count elements (null where absent) */
static inline const uint8_t* VerdantTubeGrowthGetShedLobes(const void* block, const VerdantTubeGrowth* record, uint32_t* count) {
  *count = record->shedLobes.count;
  return (const uint8_t*)VerdantBlockData(block, record->shedLobes.offset);
}
/* BarkExtras.old, or null */
static inline const VerdantOldBark* VerdantBarkExtrasGetOld(const void* block, const VerdantBarkExtras* record) {
  return (const VerdantOldBark*)VerdantBlockData(block, record->old);
}
/* BarkExtras.young, or null */
static inline const VerdantYoungBark* VerdantBarkExtrasGetYoung(const void* block, const VerdantBarkExtras* record) {
  return (const VerdantYoungBark*)VerdantBlockData(block, record->young);
}
/* BarkExtras.outer, or null */
static inline const VerdantOuterBark* VerdantBarkExtrasGetOuter(const void* block, const VerdantBarkExtras* record) {
  return (const VerdantOuterBark*)VerdantBlockData(block, record->outer);
}
/* BarkExtras.texture, or null */
static inline const VerdantBarkTexture* VerdantBarkExtrasGetTexture(const void* block, const VerdantBarkExtras* record) {
  return (const VerdantBarkTexture*)VerdantBlockData(block, record->texture);
}
/* BarkExtras.moss, or null */
static inline const VerdantBarkEpiphyte* VerdantBarkExtrasGetMoss(const void* block, const VerdantBarkExtras* record) {
  return (const VerdantBarkEpiphyte*)VerdantBlockData(block, record->moss);
}
/* BarkExtras.lichen, or null */
static inline const VerdantBarkEpiphyte* VerdantBarkExtrasGetLichen(const void* block, const VerdantBarkExtras* record) {
  return (const VerdantBarkEpiphyte*)VerdantBlockData(block, record->lichen);
}
/* OldBark.texture, or null */
static inline const VerdantBarkTexture* VerdantOldBarkGetTexture(const void* block, const VerdantOldBark* record) {
  return (const VerdantBarkTexture*)VerdantBlockData(block, record->texture);
}
/* MaterialExtensions.KHR_materials_diffuse_transmission, or null */
static inline const VerdantDiffuseTransmission* VerdantMaterialExtensionsGetKHR_materials_diffuse_transmission(const void* block, const VerdantMaterialExtensions* record) {
  return (const VerdantDiffuseTransmission*)VerdantBlockData(block, record->KHR_materials_diffuse_transmission);
}
/* MaterialExtensions.KHR_materials_sheen, or null */
static inline const VerdantSheen* VerdantMaterialExtensionsGetKHR_materials_sheen(const void* block, const VerdantMaterialExtensions* record) {
  return (const VerdantSheen*)VerdantBlockData(block, record->KHR_materials_sheen);
}
/* MaterialExtensions.KHR_materials_clearcoat, or null */
static inline const VerdantClearcoat* VerdantMaterialExtensionsGetKHR_materials_clearcoat(const void* block, const VerdantMaterialExtensions* record) {
  return (const VerdantClearcoat*)VerdantBlockData(block, record->KHR_materials_clearcoat);
}
/* DiffuseTransmission.diffuseTransmissionTexture, or null */
static inline const VerdantTextureInfo* VerdantDiffuseTransmissionGetDiffuseTransmissionTexture(const void* block, const VerdantDiffuseTransmission* record) {
  return (const VerdantTextureInfo*)VerdantBlockData(block, record->diffuseTransmissionTexture);
}
/* Clearcoat.clearcoatTexture, or null */
static inline const VerdantTextureInfo* VerdantClearcoatGetClearcoatTexture(const void* block, const VerdantClearcoat* record) {
  return (const VerdantTextureInfo*)VerdantBlockData(block, record->clearcoatTexture);
}
/* BladeShape.petioleColor, or null */
static inline const double* VerdantBladeShapeGetPetioleColor(const void* block, const VerdantBladeShape* record) {
  return (const double*)VerdantBlockData(block, record->petioleColor);
}
/* FrondOrganSet.blades: *count elements (null where absent) */
static inline const VerdantFrondBlade* VerdantFrondOrganSetGetBlades(const void* block, const VerdantFrondOrganSet* record, uint32_t* count) {
  *count = record->blades.count;
  return (const VerdantFrondBlade*)VerdantBlockData(block, record->blades.offset);
}
/* FrondOrganSet.organs: *count elements (null where absent) */
static inline const float* VerdantFrondOrganSetGetOrgans(const void* block, const VerdantFrondOrganSet* record, uint32_t* count) {
  *count = record->organs.count;
  return (const float*)VerdantBlockData(block, record->organs.offset);
}
/* FrondOrganSet.draws: *count elements (null where absent) */
static inline const float* VerdantFrondOrganSetGetDraws(const void* block, const VerdantFrondOrganSet* record, uint32_t* count) {
  *count = record->draws.count;
  return (const float*)VerdantBlockData(block, record->draws.offset);
}
/* RecordedOrganSet.form: *count elements (null where absent) */
static inline const uint8_t* VerdantRecordedOrganSetGetForm(const void* block, const VerdantRecordedOrganSet* record, uint32_t* count) {
  *count = record->form.count;
  return (const uint8_t*)VerdantBlockData(block, record->form.offset);
}
/* LinearOrganSet.rate: *count elements (null where absent) */
static inline const float* VerdantLinearOrganSetGetRate(const void* block, const VerdantLinearOrganSet* record, uint32_t* count) {
  *count = record->rate.count;
  return (const float*)VerdantBlockData(block, record->rate.offset);
}
/* BladeOrganSet.organs: *count elements (null where absent) */
static inline const float* VerdantBladeOrganSetGetOrgans(const void* block, const VerdantBladeOrganSet* record, uint32_t* count) {
  *count = record->organs.count;
  return (const float*)VerdantBlockData(block, record->organs.offset);
}
/* a block's root, as its call returns it */
static inline const VerdantBladeOrganSet* VerdantBladeOrganSetOf(const void* block) {
  return (const VerdantBladeOrganSet*)VerdantBlockData(block, ((const VerdantBlock*)block)->root);
}
/* LitterMap.leaves, or null */
static inline const VerdantLitterLayer* VerdantLitterMapGetLeaves(const void* block, const VerdantLitterMap* record) {
  return (const VerdantLitterLayer*)VerdantBlockData(block, record->leaves);
}
/* LitterMap.fruit, or null */
static inline const VerdantLitterLayer* VerdantLitterMapGetFruit(const void* block, const VerdantLitterMap* record) {
  return (const VerdantLitterLayer*)VerdantBlockData(block, record->fruit);
}
/* LitterLayer.keyYears: *count elements (null where absent) */
static inline const double* VerdantLitterLayerGetKeyYears(const void* block, const VerdantLitterLayer* record, uint32_t* count) {
  *count = record->keyYears.count;
  return (const double*)VerdantBlockData(block, record->keyYears.offset);
}
/* LitterLayer.coverage: *count elements (null where absent) */
static inline const uint16_t* VerdantLitterLayerGetCoverage(const void* block, const VerdantLitterLayer* record, uint32_t* count) {
  *count = record->coverage.count;
  return (const uint16_t*)VerdantBlockData(block, record->coverage.offset);
}
/* LitterLayer.color: *count elements (null where absent) */
static inline const uint8_t* VerdantLitterLayerGetColor(const void* block, const VerdantLitterLayer* record, uint32_t* count) {
  *count = record->color.count;
  return (const uint8_t*)VerdantBlockData(block, record->color.offset);
}
/* LitterLayer.fallSeason: *count elements (null where absent) */
static inline const uint8_t* VerdantLitterLayerGetFallSeason(const void* block, const VerdantLitterLayer* record, uint32_t* count) {
  *count = record->fallSeason.count;
  return (const uint8_t*)VerdantBlockData(block, record->fallSeason.offset);
}

#ifdef __cplusplus
}
#endif
