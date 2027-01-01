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

/** The output of VerdantGenerate: the plant and the templates its instance sets place. */
export interface PlantResult {
  plant: PlantOutput;
  /** Every template the plant's instance sets use, once each, but those the caller said it
   * already holds. */
  templates: Template[];
}

/** The output of VerdantPlantKey: the key a plant grown from the same parameters would carry,
 * without growing it, and the build that would grow it. */
export interface PlantCacheKey {
  /** PlantOutput.key, as Generate gives it for the same parameters, host options and playback. */
  key: string;
  /** The package's version (package.json's, as the release was configured; "0.0.0-local" for a
   * build of the sources). A cache kept beside a release keys by it with `key`. */
  version: string;
  /** The interface's version (API_VERSION). The key holds it. */
  apiVersion: number;
  /** The generator's own version, raised whenever a build grows other plants. The key holds it. */
  buildVersion: number;
}

/** The output of VerdantFormCrown: a recorded crown's fronds as the frond shader draws
 * them, one set per layout and number of draws. */
export interface Crown {
  groups: FrondOrganSet[];
}

/** The output of VerdantMaterials: each material's surface, by the names template parts and
 * organ sets use. */
export interface PlantMaterials {
  wood: Material;
  leaves: Material;
  reproductive: Material;
  support: Material;
  /** The images the materials' textures index (TextureInfo.index), with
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
  images: Image[];
  /** A fruit's skin, when fruit.blush01, stripeCount, lenticelSpacingM, oilGlandSpacingM,
   * russet01 or nettingSpacingM is set: the parts of flower and fruit templates in the
   * fruitSkin material (PartMaterial), and their pattern's description. */
  fruitSkin?: FruitSkin;
  /** Petals, when flower.petalVeinCount, petalEyeReach01, petalSpotCount or
   * petalEdgeTranslucency01 is set: the parts of flower templates in the petals material (a
   * flower's petals, lip, rays and corolla tube), and their pattern. */
  petals?: PetalPattern;
  /** With HostOptions.leafCards: the surface of the card levels of leaves parts (LeafCards),
   * the leaves' but alphaMode MASK with alphaCutoff 0.5, its base colour's alpha the drawn
   * template part's mask (LeafCards.mask's A at the card's uv: a glTF file gives each such
   * part's cards a copy of this material with the mask as its baseColorTexture), its normal
   * map the same mask's RGB (that copy's normalTexture, scale 1; no index here: a card's uv
   * is its mask's, not a blade's), and its transmission the blade's own share, without the
   * veins' texture. Absent without HostOptions.leafCards. */
  leafCards?: Material;
}

/** A fruit's skin: its glTF material, and its pattern over its uv (u round it, 0 .. 1; v from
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
export interface FruitSkin {
  /** The skin as glTF's material (name fruitSkin): the reproductive material's, with
   * pbrMetallicRoughness.baseColorTexture the ripe skin's albedo drawn on skinColor (its
   * stripes, russet, lenticels and netting, and its blush at full ripeness on the side a fruit
   * hanging from its stalk turns to the light: a fixed side, as the instances share the
   * texture), metallicRoughnessTexture its roughness (G) and
   * KHR_materials_clearcoat.clearcoatTexture its coat (R: none on russet and netting), and
   * normalTexture its relief. A glTF mesh's COLOR_0 on it is a vertex's ripe colour over
   * skinColor (1 where the fruit is its plain colour). */
  material: Material;
  /** fruit.matureAlbedo: the colour material's base colour texture is drawn on. */
  skinColor: [number, number, number];
  /** fruit.blush01. */
  blush01: number;
  /** fruit.blushAlbedo. */
  blushColor: [number, number, number];
  /** fruit.blushStreaks01. */
  blushStreaks01: number;
  /** The side the blush is on: toward the light (environment.lights, their mean over their paths
   * from the plant's base), a unit vector in the plant's frame. */
  blushToward: [number, number, number];
  /** fruit.stripeContrast01. */
  stripeContrast01: number;
  /** fruit.russetAlbedo, lenticelAlbedo, nettingAlbedo. */
  russetColor: [number, number, number];
  lenticelColor: [number, number, number];
  nettingColor: [number, number, number];
  /** The pattern (PlantMaterials.images, repeating; FruitSkin's shares), when stripes, russet,
   * lenticels, oil glands or netting are set and the images are baked: rows from the stalk end. */
  pattern?: number;
  /** Its relief (oil glands' pits, the netting's ridges) as glTF's normal map (RGB 0.5 + 0.5 ×
   * the normal: R round the fruit, toward +u; G along -v; B out of the skin; A 1), when oil
   * glands or netting are set and the images are baked. */
  normal?: number;
  /** The skin's length from the stalk end to the tip over its surface (m), and at 33 even steps
   * of v (0, 1/32 .. 1) the length to there (m) and the girth there (m): the fruit's outline as
   * its pericarp is built, without ribs, lean or bends. v is even along the fruit's axis, not
   * its surface; the pattern's spacings below are metres on the skin, so a generator lays
   * them out by arcM and girthM. */
  skinLengthM: number;
  arcM: number[];
  girthM: number[];
  /** fruit.stripeCount (0 .. 60, rounded): broad bands round the fruit, each covering
   * stripeShare01 of its girth's share; from fineStripesFromCount to fineStripesFullCount bands
   * they turn into fine streaks (an apple's) of their own widths, 0.2 .. 0.8, broken along
   * their length. A band wanders by stripeWander01 of its spacing over patches about 0.4 of
   * the fruit's radius across. */
  stripeCount: number;
  stripeShare01: number;
  fineStripesFromCount: number;
  fineStripesFullCount: number;
  stripeWander01: number;
  /** fruit.russet01: the share of the skin's area russeted, in patches about 0.3 of the
   * fruit's radius across, gathered at the stalk end: a patch's chance raised by
   * russetStalkBias01 at the stalk end, falling to none by russetStalkEnd01 of v. */
  russet01: number;
  russetStalkEnd01: number;
  russetStalkBias01: number;
  /** fruit.lenticelSpacingM (0: none; at most 0.02) and lenticelRadiusRatio (× the spacing, 0.03
   * .. 0.45): lenticels about that far apart all over the skin, each's radius within ±
   * lenticelSizeSpread01 of it, raised lenticelRiseRatio × the spacing. */
  lenticelSpacingM: number;
  lenticelRadiusRatio: number;
  lenticelSizeSpread01: number;
  lenticelRiseRatio: number;
  /** fruit.oilGlandSpacingM (0: none; at most 0.005): a citrus's oil glands, pits of
   * glandPitRadiusRatio and glandPitDepthRatio × the spacing, each pit's depth within ±
   * glandDepthSpread01 of it. */
  oilGlandSpacingM: number;
  glandPitRadiusRatio: number;
  glandPitDepthRatio: number;
  glandDepthSpread01: number;
  /** fruit.nettingSpacingM (0: none; at most 0.03): a melon's net of corky ridges round cells
   * about that across, a ridge's half-width and height nettingRidgeHalfWidthRatio and
   * nettingRidgeHeightRatio × the spacing; nettingCrossShare01 of the cells crossed by fainter
   * ridges (nettingCrossStrength01 as strong) of a net nettingCrossSizeRatio × the spacing. */
  nettingSpacingM: number;
  nettingRidgeHalfWidthRatio: number;
  nettingRidgeHeightRatio: number;
  nettingCrossShare01: number;
  nettingCrossSizeRatio: number;
  nettingCrossStrength01: number;
  /** Russet's and netting's roughness: matte cork, without the cuticle's clear coat. */
  corkRoughness01: number;
  /** Where the pattern's stripes, patches and cells fall (the bake's; a host's own generator
   * may take it so two hosts agree). */
  seed: number;
}

/** Petals: their glTF material, and their pattern over a petal's uv (u across it, 0 .. 1, the
 * middle 0.5; v from its base, 0, to its tip, 1; a corolla tube's u runs round it from 0 to
 * lobeCount, a lobe's width each unit) for the engine's shader. A viewer draws, with e the
 * eye's, v the veins', p the spots' shares (texture's B, R, G):
 *   albedo = mix(mix(mix(colour, eyeColor, e), veinColor, v), spotColor, p)
 * and the light through the petal (DiffuseTransmission) times 1 + 1.5 × edgeTranslucency01 ×
 * m, m the margin's share (texture's A). */
export interface PetalPattern {
  /** The petals as glTF's material (name petals): the reproductive material's, with
   * pbrMetallicRoughness.baseColorTexture the petal's albedo drawn on its own colour, from
   * baseColor at its base to tipColor at its tip (its A the margin's light), and the diffuse
   * transmission's texture that A, its factor raised to match. A glTF mesh's COLOR_0 on it is
   * a vertex's colour over mix(baseColor, tipColor, v) (1 but on a lip of its own colour). */
  material: Material;
  /** A petal's colour at its base (v 0) and its tip (v 1), as the plant's petals are coloured
   * (flower.petalAlbedo, petalTipAlbedo). */
  baseColor: [number, number, number];
  tipColor: [number, number, number];
  /** flower.petalVeinAlbedo, petalEyeAlbedo, petalSpotAlbedo. */
  veinColor: [number, number, number];
  eyeColor: [number, number, number];
  spotColor: [number, number, number];
  /** flower.petalEdgeTranslucency01. */
  edgeTranslucency01: number;
  /** A fused corolla's lobes round its tube (flower.petalCount). */
  lobeCount: number;
  /** The pattern (PlantMaterials.images, repeating, so a tube's u reads a lobe a unit): R the
   * veins' share, G the spots', B the eye's, A the margin's (0 a petal's middle, 1 its edge
   * and tip). Absent when the images are not baked. */
  texture?: number;
  /** In shares of a petal's width (u) and length (v). flower.petalVeinCount (0 .. 30,
   * rounded): veins running from the base, evenly across, to veinReach01 (0.05 .. 1) of the
   * length, fading from veinFadeFrom01 of that reach; each veinHalfWidth01 of their spacing
   * either side of its line (its edge soft from 0.6 to 1.45 of that), wavering by
   * veinWaver01 of the spacing. */
  veinCount: number;
  veinReach01: number;
  veinFadeFrom01: number;
  veinHalfWidth01: number;
  veinWaver01: number;
  /** flower.petalEyeReach01 (0 .. 0.9): the eye at the petal's base, reaching that far along its
   * middle, eyeRounding01 shorter at its margins, its edge soft over eyeSoftness01 of the reach. */
  eyeReach01: number;
  eyeRounding01: number;
  eyeSoftness01: number;
  /** flower.petalSpotCount (0 .. 80, rounded) and petalSpotReach01 (0.05 .. 1): spots scattered
   * from spotFrom01 to spotReach01 along and spotAcrossFrom01 .. spotAcrossTo01 across, each
   * about spotRadiusRatio × sqrt(the area over the count) in radius, smaller outward (the bake
   * draws them round on a petal 0.8 as wide as long, not at widthRatio). */
  spotCount: number;
  spotReach01: number;
  spotFrom01: number;
  spotAcrossFrom01: number;
  spotAcrossTo01: number;
  spotRadiusRatio: number;
  /** The thin margin edgeTranslucency01 lets more light through: from marginFrom01 of the way
   * from the middle to an edge, and from marginTipFrom01 of the length to the tip. */
  marginFrom01: number;
  marginTipFrom01: number;
  /** An ordinary petal's width over its length (the outer whorl's, not a lip's or a ray
   * floret's), as the flower is built. */
  widthRatio: number;
  /** Where the spots fall (the bake's). */
  seed: number;
}

/** A texture's image: width × height texels of 4 bytes (R, G, B, A), row by row from v = 0
 * (the image's first row: glTF's top) and in each row from u = 0; the values linear (not
 * sRGB), but for a baseColorTexture's RGB, sRGB-encoded as glTF reads it. Sampled with
 * mipmaps; clamped to its edges, or repeated both ways when repeat. */
export interface Image {
  width: number;
  height: number;
  pixels: Uint8Array;
  /** A tile (the bark's maps, the fruit skin's and petals'): glTF's REPEAT wrap; else CLAMP_TO_EDGE. */
  repeat: boolean;
}

/** A texture: its image in PlantMaterials.images, read with the mesh's uv (glTF's
 * TEXCOORD_0). */
export interface TextureInfo {
  index: number;
}

/** glTF's occlusionTexture: the light let in, in the image's R, strength times its fall from 1. */
export interface OcclusionTextureInfo {
  index: number;
  strength: number;
}

/** A leaf's underside (the abaxial face), on the leaves' material: its colour and roughness,
 * and with material.leafSori a fern's sori. With sori and baked images, its own image in place
 * of normalTexture's on back faces: RG the normal as normalTexture's (B out of the face is
 * sqrt(1 - R'² - G'²), R' and G' as -1 .. 1), B the sori's cover (0 .. 1), its albedo mixed
 * toward soriColor by it; A as normalTexture's. A sorus stands out of the underside; the upper
 * face's image has none. glTF has no back-face material: a glTF file gives the back faces a
 * primitive of their own, wound the other way, in a single-sided material whose normalTexture
 * (RG negated, B out of the face) and baseColorTexture (toward soriColor by B) are made from
 * this image. */
export interface LeafUnderside {
  texture?: NormalTextureInfo;
  /** material.leafSoriAlbedo. */
  soriColor: [number, number, number];
  /** orders[0].leaf.abaxialAlbedo: the underside's albedo, in place of the upper face's. */
  abaxialColor: [number, number, number];
  /** The underside's roughness: halfway from the upper face's (roughnessFactor) to 1, as the
   * reference viewer draws it (no thick upper cuticle beneath). */
  roughness01: number;
  /** material.leafSori (on Pinnate venation only; else None): a dot on each secondary vein
   * soriFrom01 of the way from the midrib to the margin, or a line along it from soriFrom01 to
   * soriTo01; soriSizeRatio (× the lamina's length) a dot's radius or a line's half-width.
   * A sorus is a low dome, its height soriRiseRatio × its radius, holding back soriShade01 of
   * the light through the leaf. */
  sori: Sori;
  soriSizeRatio: number;
  soriFrom01: number;
  soriTo01: number;
  soriRiseRatio: number;
  soriShade01: number;
}

/** material.leafSori's values. */
export type Sori = 'None' | 'Dots' | 'Lines';

/** material.leafVenation's values. */
export type Venation = 'None' | 'Pinnate' | 'Parallel' | 'Dichotomous';

/** The leaves' veins (material.leafVenation not None), on a blade's uv (u across, 0.5 the
 * midrib, 0 and 1 the margins; v along its lamina, 0 its base, 1 its tip). Lengths are ratios
 * of the lamina's length (Ratio); the blade's half-width at v is laminaAspectRatio / 2 ×
 * max(0.08, sin(π v^p)), p = ln 0.5 / ln laminaPeakPos01. A vein is a groove in the upper face
 * (a ridge beneath), (1 - d²)² across (d its distance over its half-width), its depth
 * grooveDepthRatio × relief01 × its half-width, and holds back shade01 × its order's share
 * (midribShade01, secondaryShade01, netShade01) of the light through the lamina. The baked
 * image (Material.normalTexture) is drawn from this; a host may draw its own. */
export interface LeafVenation {
  kind: Venation;
  /** orders[0].leaf.laminaAspect (0.01 .. 1.6) and laminaPeakPos01 (0.15 .. 0.85): the blade
   * the veins are laid out for. */
  laminaAspectRatio: number;
  laminaPeakPos01: number;
  /** material.leafVeinPairs (1 .. 100, rounded): Pinnate, the secondaries a side; Parallel, the
   * veins a side beside the midrib; Dichotomous, the veins a side by the tip (rounded up to a
   * power of two: two veins from the base, each forking in two at even steps from forkFrom01
   * over forkSpan01 of the length, turning out over the first half of each step). */
  veinCount: number;
  /** material.leafVeinAngleDeg (10 .. 89): a secondary's angle off the midrib where it leaves
   * it. Its course: along = start + x cot(angle) (1 + secondaryArch (x / w)²), x its distance
   * from the midrib and w the blade's greatest half-width, curving toward the tip by the
   * margin. */
  secondaryAngleDeg: number;
  /** material.leafVeinRelief01, leafVeinShade01, leafVeinNet01 (the net of veinlets' strength). */
  relief01: number;
  shade01: number;
  net01: number;
  grooveDepthRatio: number;
  /** Half-widths: the midrib's at the base, tapering to midribTipRatio of it at the tip
   * (parallelMidribRatio of it on Parallel venation; no midrib on Dichotomous); a secondary's
   * leaving the midrib, secondaryMarginRatio of it at the margin; a parallel or dichotomous
   * vein's; a veinlet's of the net. */
  midribHalfWidthRatio: number;
  midribTipRatio: number;
  parallelMidribRatio: number;
  secondaryHalfWidthRatio: number;
  secondaryMarginRatio: number;
  parallelHalfWidthRatio: number;
  netHalfWidthRatio: number;
  midribShade01: number;
  secondaryShade01: number;
  netShade01: number;
  /** The secondaries leave the midrib evenly over secondarySpan01 of the length from
   * secondaryFrom01, the right side's secondaryStagger01 of a spacing on from the left's (0
   * opposite, 0.5 alternate), each a further ± secondaryJitter01 / 2 of it; each fades out
   * from secondaryFadeFrom01 to secondaryFadeTo01 of the way to the margin, looping into the
   * next (brochidodromous). */
  secondaryFrom01: number;
  secondarySpan01: number;
  secondaryStagger01: number;
  secondaryJitter01: number;
  secondaryArch: number;
  secondaryFadeFrom01: number;
  secondaryFadeTo01: number;
  forkFrom01: number;
  forkSpan01: number;
  /** The net: Pinnate, areoles (cells of veinlets) about areoleSizeRatio across, a third of the
   * secondaries' spacing; Parallel, cross-veinlets between neighbouring veins at about
   * areoleSizeRatio steps along, crossVeinletShare01 of them there. */
  areoleSizeRatio: number;
  crossVeinletShare01: number;
  /** The light a blade's lamina passes on the whole, of what it would without veins (and sori):
   * the mean over its area of 1 - the share held back, from the veins as described (not from
   * the image). A host that draws its own vein texture for DiffuseTransmission divides the
   * transmission's factor by it, as the baked image's factor is divided by its own A's mean. */
  meanLightPassed01: number;
  /** Where the net's cells and the secondaries' offsets fall (the bake's). */
  seed: number;
}

/** glTF's normalTexture: a texture of tangent-space normals, scale times their lean. */
export interface NormalTextureInfo {
  index: number;
  scale: number;
}

/** An axis-aligned box: its least and greatest corners. */
export interface Bounds {
  min: [number, number, number];
  max: [number, number, number];
}

/** One mesh with one material (a recorded organ set evaluated; a template's level decoded).
 * Attributes are per vertex, tightly packed; `index` holds triangles (three per
 * triangle), wound counter-clockwise seen from the side its vertex normals face (outside;
 * a blade's upper face): glTF's front face, and Vulkan's with VK_FRONT_FACE_COUNTER_CLOCKWISE
 * and the viewport flipped to keep +Y up on screen. An optional attribute is absent where the
 * mesh has none. */
export interface MeshStream {
  vertexCount: number;
  /** xyz per vertex. */
  position: Float32Array;
  /** xyz, unit length. */
  normal: Float32Array;
  /** uv per vertex: u around (0..1), v along. A blade: u across it (0 .. 1, 0.5 the midrib), v
   * along its lamina (0 its base, 1 its tip; its petiole 0). A part in the petals material: a
   * petal's u across it, a corolla tube's round it 0 .. PetalPattern.lobeCount. */
  uv: Float32Array;
  /** Albedo per vertex (PlantParams' Albedo: the share of light reflected per linear sRGB
   * primary, 0..1), as the parameters give it. */
  color: Float32Array;
  /** Keyed albedos (per vertex, as `color`). Leaves have three keys: `color` spring,
   * `color2` summer, `color3` autumn, blended by the season (PlantOutput.seasonKeys).
   * A fruit has two: `color` unripe, `color2` ripe, blended by the instance's ripeness
   * (InstanceSet.timeline). A part without keys has `color` alone. */
  color2?: Float32Array;
  color3?: Float32Array;
  /** Per-vertex timeline, 4 per vertex, read as an "organ" instance's (see
   * InstanceSet.timeline): meshed leaves and cluster foliage carry when they come out
   * (growth.leafOutTimeYears: they unfold over t0..t1) and fall, flower stalks when they
   * grow and go (a resting fruit's stalk on its fruit's times). A vertex whose size is
   * 0 is not drawn. Cluster foliage (a template's per-vertex timeline) only appears and
   * goes: it has no origin. */
  timeline?: Float32Array;
  /** Per-vertex growth origin (xyz): with `timeline`, a viewer draws the vertex at
   * origin + (position - origin) × size (a stalk grows from its site, a meshed leaf
   * unfolds from its base). On any mesh that has it: foliage too. */
  origin?: Float32Array;
  /** The vertex's move under the plant's full crop (xyz, metres; PlantOutput.cropLoad):
   * a viewer adds loadOffset × the crop's weight at the season, after any growth from
   * `origin`. Present when the plant bears hanging fruit. */
  loadOffset?: Float32Array;
  /** The tube point (index into the plant's tube points, as InstanceSet.attachPoint) each
   * vertex moves with as the wood bends in the wind; 0xffffffff: none. Its `wind` sway is its
   * own beyond that point. Absent: no vertex is attached. */
  attachPoint?: Uint32Array;
  /** Wind weights per vertex: sway (0..1, from the base), flutter (0..1), phase (radians). */
  wind: Float32Array;
  /** Branch order per vertex: axes 0, 1, 2…; leaves at order + 0.5, flowers at + 0.8. */
  order: Float32Array;
  /** Ambient occlusion per vertex, 0 (dark) .. 1. */
  ao: Float32Array;
  index: Uint32Array;
}

/** A template's level: a MeshStream's streams as integers, to hand to the GPU as they are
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
export interface TemplateMesh {
  vertexCount: number;
  position: Uint16Array;
  positionMin: [number, number, number];
  positionRange: [number, number, number];
  normal: Int8Array;
  uv: Uint16Array;
  uvMin: [number, number];
  uvRange: [number, number];
  color: Uint8Array;
  color2?: Uint8Array;
  color3?: Uint8Array;
  colorMax: number;
  wind: Uint8Array;
  windMin: [number, number, number];
  windRange: [number, number, number];
  order: Uint8Array;
  ao: Uint8Array;
  timeline?: Uint8Array;
  timelineMin?: [number, number, number, number];
  timelineRange?: [number, number, number, number];
  origin?: Float32Array;
  loadOffset?: Float32Array;
  index: Uint16Array | Uint32Array;
}

/** A shape placed many times by an InstanceSet: a leaf blade, needle shoot, twig cluster,
 * flower or fruit, built in its own frame (a blade runs along +Z from 0 to 1). A worker
 * sends each template once, with the first plant that uses it; the caller names those it
 * holds in Generate's knownTemplates, and they are left out.
 * FNV-1a 64 over a template's kind, LOD settings and every level's content, as 16 hex
 * digits in TypeScript. Independent of plant, seed and request, so one template serves
 * every plant. */
export type TemplateId = string;

/** 'flower' is also every other reproductive or storage organ that is not a fruit to
 * pick: a spathe, a capitulum's disc, a terminal bud, a tuber. */
export type TemplateKind = 'leaf' | 'needles' | 'cluster' | 'flower' | 'fruit';

/** fruitSkin and petals: a flower or fruit template's surfaces with a pattern
 * (PlantMaterials.fruitSkin, petals), split from its reproductive part. */
export type PartMaterial = 'wood' | 'leaves' | 'reproductive' | 'fruitSkin' | 'petals';

export type LodKind = 'rows' | 'needles' | 'hull' | 'none' | 'distance';

export type TimelineKind = 'organ' | 'fruit';

export interface Template {
  id: TemplateId;
  kind: TemplateKind;
  /** One material per part: a blade or shoot has one ('leaves'); a cluster has 'wood'
   * and 'leaves'. Each part at levels of detail, finest first: lods[0] is the full
   * shape; a level may be null where it would not be coarser than the one before. With
   * lodDeviationM, its first n levels (n its length) are each the full shape, drawn to one of
   * HostOptions.outlineToleranceM's tolerances, and the coarse levels below follow them. */
  parts: TemplatePart[];
  /** How a viewer picks a coarse level (those after the full ones: from lods[n], n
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
  lodKind: LodKind;
  lodRows?: number[];
  /** With HostOptions.outlineToleranceM (a tolerance > 0, or a list of them), a template it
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
  lodDeviationM?: number[];
  needleWidth?: number;
  /** In template units, times the instance's scale to pick a level. A cluster: one leaf's
   * length ("rows") or one needle's width ("needles"). A
   * compound leaf: its longest leaflet's length (absent: the leaf's own length, 1). A
   * fruit ("hull"): its length along Z. A flower ("hull"): its corolla's width or its depth,
   * the greater. */
  lodSize?: number;
  /** How its sets' timelines read (see InstanceSet.timeline): "organ" (a flower, a
   * leaf, a needle shoot) or "fruit". A flower or fruit is built full size (open, or grown
   * and unripe), its stalk end at the origin, along +Z, in metres. */
  timeline?: TimelineKind;
  /** A fruit: a simple shape for physics when it falls, in the template's units (a
   * capsule along +Z from the origin); scaled by the instance. massKg: the fruit's mass
   * at full size (fruit.densityKgPerM3 times the volume the template's mesh encloses,
   * not the capsule's); a fruit at size k (its timeline) weighs massKg × k³. */
  collider?: FruitCollider;
  /** The box round its finest level (every part's lods[0]; with each vertex where the
   * full crop moves it), in the template's units. An instance's box is it turned and
   * scaled: centre position + scale · rotate(q, centre), half extent along world axis k
   * scale · Σ_j |R[k][j]| · half[j] (R the rotation's matrix). For culling an instance,
   * or the size of a card that stands in for it. */
  bounds: Bounds;
}

/** A template's part in one material. */
export interface TemplatePart {
  material: PartMaterial;
  /** Its levels of detail, finest first: lods[0] is the full shape; a level is null where it
   * would not be coarser than the one before (Template.lodDeviationM: the full levels). */
  lods: (TemplateMesh | null)[];
  /** With HostOptions.leafCards, a leaves part of a "rows" template (a blade, a compound
   * leaf, a twig cluster's foliage): its coarse levels as cards. Absent otherwise. */
  cards?: LeafCards;
}

/** A leaves part's coarse levels as cards (HostOptions.leafCards): flat quads whose outline
 * is a mask baked from the part's full level, drawn with PlantMaterials.leafCards (alpha
 * tested) where its levels are picked by distance as before. */
export interface LeafCards {
  /** lods[fromLevel] is the cards: the first level whose lodRows is at most 2, where one of
   * the part's leaves is a few pixels long (the reference viewer: 8 or fewer). The levels
   * after it are null; those before it are meshes in the part's own material. */
  fromLevel: number;
  /** The cards, two triangles each (vertices 4k .. 4k + 3 card k's): one for a leaf, on the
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
  count: number;
  /** The outline: A the share of each texel the part's full level (lods[0]) covers, seen
   * square on to the card (4 × 4 samples a texel); RGB the normal there of the leaf nearest
   * the card's face (a face turned away, turned back), as glTF's normal map in the card's
   * frame: 0.5 + 0.5 × the normal, R along +u, G along -v, B out of the card (bare texels
   * 0.5, 0.5, 1). It keeps a card's shading the leaves': their tilts, curl and up-bias. 128 texels along each card's
   * longer side, with an empty border of 2; card k's tile in rows below card k + 1's, its uv
   * the tile's corners. Clamped to its edges. Its mip levels' alpha wants scaling so the share
   * of texels at or above alphaCutoff stays the full level's: a plain box filter's mean falls
   * under the cutoff where leaves are sparse (a compound leaf, a cluster), and the cards fade
   * away at a distance. */
  mask: Image;
}

/** A fruit's capsule along +Z from the origin, in the template's units. */
export interface FruitCollider {
  type: 'capsule';
  radius: number;
  height: number;
  massKg: number;
}

/** The copies of one template in a plant (one set per template and normal up-bias),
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
export interface InstanceSet {
  template: TemplateId;
  /** Number of instances. */
  count: number;
  /** count × 24 bytes (see InstanceSet). */
  instances: Uint8Array;
  /** Position decode: min corner and size of the set's box (a size may be 0). */
  positionMin: [number, number, number];
  positionRange: [number, number, number];
  colorRange: [number, number];
  swayMax: number;
  phaseRange: [number, number];
  /** How far shading normals lean toward +Y (the same for the whole set). */
  normalUp: number;
  /** Leaves, needle shoots and twig clusters: byte 23's scale (see the table; a cluster's
   * leaves also each have their own in its template's colours). 0: none. */
  pigmentMax: number;
  /** Organs and fruit (a template with `timeline`): when each comes and goes, 4 times in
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
  timeline?: Uint8Array;
  timelineMin?: [number, number, number, number];
  timelineRange?: [number, number, number, number];
  /** Flowers and fruit that droop: count × 4 bytes, int8 × 2 the bend's direction
   * (snorm, in the template's XY), then unorm16 its curvature × bendMax (radians per
   * template unit along Z). A vertex p is bent first, along a circular arc toward that
   * direction over z, then placed. Absent: no instance bends. */
  bend?: Uint8Array;
  bendMax?: number;
  /** Fruit that nods as it ripens (radians at full ripeness): with the ripeness r of its
   * timeline, a vertex p, after any bend, turns about the template's origin by r × ripeNod,
   * +Z toward +Y (about −X), before it is placed. Absent: none nods. */
  ripeNod?: number;
  /** Fruit's size as it sets, a share of its full size (the timeline's s). Absent: 0. */
  sizeAtSet?: number;
  /** count × 3 snorm16 × loadOffsetMax: each instance's move under the full crop (as
   * MeshStream.loadOffset, metres), added to its position times the crop's weight at the
   * season. Present when some instance in the set moves. */
  loadOffset?: Int16Array;
  loadOffsetMax?: number;
  /** Flowers and fruit: count × 3 snorm16 × loadTurnMax, each instance's turn under the full
   * crop beyond its rotation as drawn, as an axis times its angle (radians, plant frame), the
   * turn of the wood that carries it: with its loadOffset, its frame in the loaded state, so it
   * stays on its stalk's end and turns as the stalk's end does. At the crop's weight c a host
   * turns it about its position by c × loadTurn (q' = rotation(c × loadTurn) q), as
   * PlantOutput.cropLoad says. Absent: the set's instances keep their turn (leaves, needle
   * shoots and twig clusters, and sets nothing turns). */
  loadTurn?: Int16Array;
  loadTurnMax?: number;
  /** Growth playback (as TubeGrowth): the years each instance shows, [appear, gone), in years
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
  life?: Uint16Array;
  lifeMax?: number;
  /** Growth playback: its instances swell from the year each appears to the plant's maturity
   * (tubers). Their size is the one at lifeMax; at growth time t scale each about its
   * position by g(t) / g(lifeMax), g(x) = s² (3 - 2 s), s = clamp((x - appear) /
   * (years - appear), 0, 1) (years: the tubes' `years`), and leave it out while g(t) < 0.05. */
  swells: boolean;
  /** Fallen leaves lying on the ground under the plant (growth.leafLitterYears): flat on
   * the substrate, face up, where they fell (each up to 0.3 of its fall from under
   * where it grew). Those on the ground at the plant's age, each in `life` from the year it
   * fell (never gone, being there at the age); no wind, no timeline: there all year.
   * Fallen fruit (fruit.groundYears) likewise, lying on their sides, each up to 0.1 of its
   * fall (0.3 winged) from under where it hung; ripe, with a fruit timeline from the fall
   * till it is gone (t0 = t1 = t2 the fall), or there all year when they lie a year or more.
   * Neither at 0 g, where nothing lands. */
  litter: boolean;
  /** Growth playback: the tube (PlantOutput.tubes, its index) whose growing tip carries
   * each instance, 0xffffffff none: flowers and fruit at an axis's apex. The instance's
   * place is where it is at lifeMax; at growth time t it moves by tip(t) - tip(lifeMax),
   * tip(x) the tube's growing tip at x (TubeGrowth: the last point formed, or partway
   * to the next), so it stays on the shoot as the shoot grows. Absent: none moves. */
  anchorTube?: Uint32Array;
  /** The tube point (PlantOutput.tubes, its index) each instance moves with, 0xffffffff none:
   * as the wood bends (WindRig, or an engine's own), an instance is carried by its point's
   * move and turn, and sways on its own only by its sway byte. Absent: none has one. */
  attachPoint?: Uint32Array;
}

/** Tubes: curves through points, each point with a radius, a tube starting at a point of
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
export interface TubeSet {
  tubeCount: number;
  pointCount: number;
  /** tubeCount × 16 bytes. */
  tubes: Uint8Array;
  /** pointCount × 16 bytes. */
  points: Uint8Array;
  positionMin: [number, number, number];
  positionRange: [number, number, number];
  radiusMax: number;
  /** A fork: a tube whose parent point is its parent's last (its parent's points drawn, or with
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
  junctionSwell: number;
  rootJunctionSwell: number;
  /** The branch bark ridge's height and shade, 0 none (wood.branchBarkRidge01). */
  barkRidge: number;
  /** The depth of the folds ringing a branch's collar, 0 none (wood.branchCollarWrinkles01). */
  collarWrinkles: number;
  /** A profiled tube's cross-section (its record's bit 5; other tubes are round). At angle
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
  crossSection: TubeCrossSection;
  /** Albedo stops a point's tint runs along: dead bark, bark, green stem, velamen. */
  tintColors: ([number, number, number])[];
  /** A herbaceous plant's shoots die down: over this span of the year [from, to] a point whose
   * tint lies between bark and velamen (a green stem's) turns from its colour to tintColors[0],
   * and stays so to the year's end. null: never. */
  dieDown: [number, number] | null;
  /** pointCount × 3 snorm16 × loadOffsetMax: each point's move under the full crop (as
   * MeshStream.loadOffset, metres), added times the crop's weight at the season. Present
   * when some point moves. */
  loadOffset?: Int16Array;
  loadOffsetMax?: number;
  /** How the tubes came to be, for growth playback (Generate's playback). Absent:
   * the set is all there is. */
  growth?: TubeGrowth;
}

/** How a plant's tubes sway in the wind, tube for tube and point for point with its TubeSet.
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
export interface WindRig {
  /** The wind speed the turns are for (m/s). */
  referenceSpeedMps: number;
  /** tubeCount × 4 bytes. */
  tubes: Uint8Array;
  frequencyMax: number;
  /** pointCount × 4 bytes. */
  points: Uint8Array;
  turnMax: number;
}

export interface TubeCrossSection {
  ribCount: number;
  ribDepth: number;
  padWidth: number;
  padThickness: number;
  padRadius: number;
  buttressCount: number;
  buttressReach: number;
  /** Polygonal stems (wood.stemCornerCount; each tube's corners are its record's byte 12): the
   * corners' radius × r, and the stem radii (m) over which they round off as the stem lignifies
   * ([0, 0]: never). */
  cornerRounding: number;
  cornerRoundRadius: [number, number];
  /** Old wood's flutes: how many round a stem, their depth (× r), and their twist (radians round
   * per metre along the tube: the trunk's spiral grain, tan(wood.fluteTwistDeg) over its radius
   * at breast height). */
  fluteCount: number;
  fluteDepth: number;
  fluteTwist: number;
  /** Old wood's lumps: their depth (× r), and the length (m) along a tube over which their phase
   * turns a radian. */
  lumpDepth: number;
  lumpLength: number;
  /** The scale of the points' lobe bytes (× r): a lobe component is its snorm8 × lobeMax. */
  lobeMax: number;
  /** The stem radii (m) over which the old wood's profile grows in: none below the first, full
   * from the second. [0, 0]: no old wood. */
  oldWoodRadius: [number, number];
}

/** A tube set's history: with it a viewer makes the set of any time t from 0 to `age`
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
export interface TubeGrowth {
  /** The plant's age (years since it began): the time the set itself shows. */
  age: number;
  /** Time decode (years): at least age. */
  timeMax: number;
  /** Radius decode (m) of these records (the set's own radiusMax is its points'). */
  radiusMax: number;
  /** tubeCount × 4 bytes. */
  tubes: Uint8Array;
  /** pointCount × 16 bytes. */
  points: Uint8Array;
  /** pointCount × 4 unorm8: each point's ambient occlusion (as its record's byte 10) at
   * 1, 2, 4 and 6 eighths of `age`; the record's is at `age`. At time t a point's AO is
   * linear between those five times and held before the first, so the bark of a young
   * plant played back is lit as the young crown lit it, not the grown one. Absent: the
   * record's at every time. */
  aoKeys?: Uint8Array;
  /** The lobes under limbs shed by `age` (TubeSet.crossSection): their trunk swelled under them
   * while they lived and has grown over them since, so the set at `age` has none of them.
   * Records of 12 bytes, a point's each, little-endian: bytes 0..3 the point (uint32), 4..7 its
   * two lobes (snorm8 × 4 × lobeMax, as a point's bytes 12..15), 8..10 when they began, were
   * shed and were grown over (unorm8 × 3: value / 255 × age; the last of the point's limbs'
   * each: the trunk's radius there grown by the limb's), 11 0. At time t a point's lobes are
   * its own (bytes 12..15, grown in from byte 15 of its record here) plus these × s, s rising
   * linearly from 0 when they began to 1 when shed and falling back to 0 when grown over (0
   * outside), the sum clamped to ±lobeMax. Absent: no limb with a lobe was shed. */
  shedLobes?: Uint8Array;
}

/** A mesh part's surface (params.material) as a glTF 2.0 material object, the JSON a
 * .gltf file holds in `materials[]`, so an engine's glTF importer, or its own PBR
 * shading, reads it as it is. Lighting is the engine's: this is only what the surface
 * is. The base colour is per vertex (MeshStream.color, glTF's COLOR_0: the albedo), times a
 * white baseColorFactor; a dielectric (metallicFactor 0). Light through thin parts
 * (leaves, petals) is KHR_materials_diffuse_transmission (a Khronos release candidate;
 * an engine without it draws the part opaque). The baked ambient occlusion
 * (MeshStream.ao, instance and tube AO) is occlusion, as glTF's occlusionTexture: it
 * dims indirect light only, and an engine with its own may ignore it. */
export interface Material {
  name: MaterialName;
  pbrMetallicRoughness: PbrMetallicRoughness;
  /** A sheet seen from both sides (glTF flips the normal on back faces); false: a closed
   * solid, its normals point outward. */
  doubleSided: boolean;
  alphaMode: AlphaMode;
  /** MASK: drawn only where the base colour's alpha is at least this (glTF's alphaCutoff);
   * absent with OPAQUE. */
  alphaCutoff?: number;
  /** The wood's, when wood.barkPattern is not Smooth or wood.oldBarkFromRadiusM or
   * wood.youngBarkToRadiusM is set: the
   * bark's pattern for the engine's shader (glTF keeps application data in `extras`). The
   * pattern lies on a tube's surface, by the angle round it and the length along it from its
   * base; it shows on bark and dead bark (a point's tint, TubeSet.tintColors), not on green
   * stems. */
  extras?: MaterialExtras;
  /** Present when the part lets light through, has hairs or a bloom, or a glossy cuticle. */
  extensions?: MaterialExtensions;
  /** The leaves' veins (material.leafVenation), on a blade's uv (u across, 0.5 the midrib; v
   * along its lamina, 0 base and petiole, 1 tip): their relief, as glTF's normal map (RGB
   * 0.5 + 0.5 × the normal in the tangent frame: R along +u, G along -v (toward the image's
   * top), B out of the face; a vein a groove in the upper face, a ridge beneath). Its image's
   * A is the light the veins pass (DiffuseTransmission.diffuseTransmissionTexture). With
   * material.leafSori, a fern's sori pass little light too (their relief and colour are the
   * underside's: underside). Other
   * parts in the material (petioles, needles, tendrils: u around, v along) read it as it lies.
   * The wood's: its bark's (BarkExtras.texture.normal), in the tile's uv, scale relief01. */
  normalTexture?: NormalTextureInfo;
  /** The wood's, with bark maps: their occlusion (BarkExtras.texture.detail's R), in the tile's
   * uv, strength relief01. */
  occlusionTexture?: OcclusionTextureInfo;
  /** The leaves': their underside (the abaxial face), its colour and roughness, and their sori. */
  underside?: LeafUnderside;
  /** The leaves', with material.leafVenation not None: their veins' description (the image
   * normalTexture indexes is drawn from it). */
  venation?: LeafVenation;
  /** Leaves and reproductive parts with hairs long enough to draw (material.leafHairLengthM,
   * reproductiveHairLengthM): for a viewer to draw where they are close, as strands standing
   * from the surface (the sheen in `extensions` is how they look from further). */
  hairs?: Hairs;
}

export interface Hairs {
  /** How long they stand from the surface (m). */
  lengthM: number;
  /** How densely they cover it (leafPubescence01, reproductivePubescence01): glabrous 0, a hispid
   * leaf about 0.6, a felt or a kiwi's fur about 0.9 (most of the surface hidden seen square on). */
  cover01: number;
  /** Linear albedo. */
  color: [number, number, number];
}

export type MaterialName = 'wood' | 'leaves' | 'reproductive' | 'support' | 'fruitSkin' | 'petals';

export type AlphaMode = 'OPAQUE' | 'MASK';

export interface PbrMetallicRoughness {
  /** Always white: the colour is per vertex. */
  baseColorFactor: [number, number, number, number];
  metallicFactor: number;
  /** 0 mirror .. 1 matte (glTF's perceptual roughness; the GGX alpha is its square). */
  roughnessFactor: number;
  /** A patterned surface's (FruitSkin, PetalPattern): the albedo the vertex colour is
   * multiplied by (RGB). */
  baseColorTexture?: TextureInfo;
  /** A fruit's skin: its roughness over roughnessFactor (G; B, metalness, 0). */
  metallicRoughnessTexture?: TextureInfo;
}

export interface MaterialExtras {
  bark: BarkExtras;
}

/** wood.barkPattern's values. */
export type BarkPattern = 'Smooth' | 'Furrowed' | 'Plated' | 'Scaly' | 'PeelingPapery' | 'ExfoliatingPatches' | 'Fibrous' | 'Lenticellate' | 'RingScarred' | 'LeafBases';

export interface BarkExtras {
  /** wood.barkPattern. */
  pattern: BarkPattern;
  /** wood.barkPatternScaleM. */
  scaleM: number;
  /** wood.barkRelief01. */
  relief01: number;
  /** wood.barkSecondaryAlbedo. */
  secondaryColor: [number, number, number];
  /** With wood.oldBarkFromRadiusM: the bark of stems wider than fromRadiusM (a tube's
   * radius there), in place of the pattern and the point's bark colour; the two meet
   * over a ragged band about that radius. */
  old?: OldBark;
  /** With wood.youngBarkToRadiusM: the colour of stems thinner than toRadiusM (a tube's radius
   * there), in place of the point's bark colour; the two meet over a band about that radius.
   * A twig cluster's wood (its template's wood part) has it in its colours already. */
  young?: YoungBark;
  /** With wood.barkOuterAlbedo: the outer bark's colour where the pattern is drawn (in place
   * of the point's bark colour, by the pattern's share: full on stems wider than 0.8 scaleM,
   * none under 0.2 scaleM), not on the old bark. */
  outer?: OuterBark;
  /** The pattern's maps, when it is not Smooth and the images are baked. */
  texture?: BarkTexture;
  /** The pattern's shape: for an engine's own bark shader, or a generator's own maps, as the
   * baked maps are drawn (the old bark has its own, OldBark.shape). */
  shape: BarkShape;
  /** With wood.mossCover01: moss over the bark, the old and young bark and the dead (a point's
   * tint, as the pattern), over the lichen. */
  moss?: BarkEpiphyte;
  /** With wood.lichenCover01: lichen over the bark, under the moss. */
  lichen?: BarkEpiphyte;
  /** wood.barkAlbedo and deadBarkAlbedo: the bark's own colour (a point's tint where it is
   * bark, TubeSet.tintColors[1]) and dead bark's (tintColors[0]), on which the pattern lies. */
  color: [number, number, number];
  deadColor: [number, number, number];
  /** The deepest furrow's depth (m): 0.35 × scaleM × relief01. The maps' heights (BarkTexture
   * detail A) and the depths below are shares of it. */
  furrowDepthM: number;
  /** Stems thinner than patternFromRadiusRatio × scaleM (their radius) are smooth, the pattern
   * full on those wider than patternFullRadiusRatio × scaleM, as the reference viewer draws it. */
  patternFromRadiusRatio: number;
  patternFullRadiusRatio: number;
  /** wood.barkSeed: where the pattern's ridges, plates and lenticels fall (0: the pattern's
   * own layout, the same on every plant; another value, the plant's own). */
  seed: number;
}

/** Moss or lichen over the bark, drawn over its colour, pattern and relief. At a point of
 * bark (its normal n, +Y up; its ambient occlusion a, 1 open; the tube's radius there r):
 *   density = clamp(cover01 × mix(1, clamp(0.5 + n.y, 0, 1.5), upward01)
 *                     × mix(1, 2 (1 - a), shade01) × smoothstep(fullFromRadiusM / 4, fullFromRadiusM, r), 0, 1)
 * and the layer covers the point where a noise over the bark's surface (0..1, about uniform,
 * in patches about patchM across, fixed to the bark) lies under density: about that share
 * of the bark there. Far off, its colour mixed in by density. */
export interface BarkEpiphyte {
  /** wood.mossAlbedo or wood.lichenAlbedo. */
  color: [number, number, number];
  cover01: number;
  upward01: number;
  shade01: number;
  /** The stem radius it covers fully from (m); none under a quarter of it. */
  fullFromRadiusM: number;
  /** Its patches' size (m). */
  patchM: number;
  /** wood.mossFurrowToRidgeRatio or lichenFurrowToRidgeRatio: its density in a furrow of the
   * bark's full depth (Material.extras.bark's occlusion: 1 - its value) over that on the ridges. */
  furrowToRidgeRatio: number;
  /** wood.mossHalfHeightM or lichenHalfHeightM: its density × 2^(-height / halfHeightM) at a
   * height above the ground (m); 0 none. */
  halfHeightM: number;
  /** wood.mossPatchiness01 or lichenPatchiness01: 1 in patches (patchM) covering its density's
   * share of the bark, 0 one layer whose density is how much of it shows, between a mix. */
  patchiness01: number;
  /** Its own grain close up (m), as the reference viewer draws it: moss's shoots, a lichen
   * crust's areoles. */
  detailM: number;
}

/** wood.barkFurrowTwistDeg .. barkIrregularity01 (the old bark's: its wood.oldBark* where set),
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
export interface BarkShape {
  /** wood.barkFurrowTwistDeg: the furrows' lean toward +u as they rise (the maps round it to
   * a whole number of cells over the tile). */
  twistDeg: number;
  /** wood.barkRidgeInterlace01. */
  ridgeInterlace01: number;
  /** wood.barkRidgeBreak01. */
  ridgeBreak01: number;
  /** wood.barkFurrowToRidgeRatio. */
  furrowToRidgeRatio: number;
  /** wood.barkRidgeFlat01. */
  ridgeFlat01: number;
  /** wood.barkPlateAspectRatio (0: the pattern's own). */
  plateAspectRatio: number;
  /** wood.barkCrackDepth01. */
  crackDepth01: number;
  /** wood.barkLenticelLengthRatio (× scaleM). */
  lenticelLengthRatio: number;
  /** wood.barkLenticelSpacingRatio (× scaleM; 0: the pattern's own). */
  lenticelSpacingRatio: number;
  /** wood.barkPeelCurl01. */
  peelCurl01: number;
  /** wood.barkPeelShare01 (0: the pattern's own). */
  peelShare01: number;
  /** wood.barkIrregularity01. */
  irregularity01: number;
  /** wood.barkCrackSpacingRatio (× scaleM; 0: the pattern's own). */
  crackSpacingRatio: number;
  /** The pattern's measures as drawn with this shape. */
  measures: BarkMeasures;
}

/** A bark pattern's own measures, as its maps are drawn with its shape (BarkShape): sizes are
 * ratios of the pattern size (BarkExtras.scaleM), round the stem (width) and along it
 * (length); depths and heights are shares of the furrow's depth (BarkExtras.furrowDepthM);
 * tones are the spread of the bark colour's brightness, ± half of it. Nominal: the maps round
 * each to a whole number of cells over their tile. 0 where the pattern has no such thing. */
export interface BarkMeasures {
  /** The pattern's unit: Furrowed a ridge with its furrow (its width the ridges' spacing, its
   * length its run between partings); Plated a plate; Scaly a flake; Fibrous a strip;
   * PeelingPapery a sheet; ExfoliatingPatches a shed patch; Lenticellate a lenticel's length
   * and the rows' spacing; RingScarred the rings' spacing (length); LeafBases a leaf base. */
  unitWidthRatio: number;
  unitLengthRatio: number;
  /** Furrowed: the blocks a ridge is cracked into, their width and length (at
   * crackSpacingRatio, or the pattern's own net); the cross-cracks' depth and half-width. */
  blockWidthRatio: number;
  blockLengthRatio: number;
  crossCrackDepth01: number;
  crossCrackHalfWidthRatio: number;
  /** Furrowed: fine fissures along the ridges' tops, their spacing round the stem, their
   * length and their depth. */
  fissureSpacingRatio: number;
  fissureLengthRatio: number;
  fissureDepth01: number;
  /** Furrowed with ridgeInterlace01: the lens-shaped furrows the ridges part round, their
   * greatest width and their length. */
  lensWidthRatio: number;
  lensLengthRatio: number;
  /** Plated: the layers a plate flakes in. */
  layerCount: number;
  /** Scaly: how far a flake's lower edge stands above its upper. */
  flakeLift01: number;
  /** Fibrous: a strand's width within a strip. */
  strandWidthRatio: number;
  /** The spread of the units' heights (their tops) and of their tones. */
  heightSpread01: number;
  toneSpread01: number;
  /** Lenticellate, PeelingPapery: the share of a row's places with a lenticel; and a second,
   * smaller generation between them, their size over the first's and their share. */
  lenticelShare01: number;
  smallLenticelRatio: number;
  smallLenticelShare01: number;
  /** PeelingPapery, ExfoliatingPatches: the share of the bark peeling or shed (peelShare01, or
   * the pattern's own), and how far a curled edge rolls back, of a sheet's length. */
  shedShare01: number;
  curlReach01: number;
  /** RingScarred: a ring scar's width along the stem. */
  ringScarWidthRatio: number;
  /** LeafBases: the two crossing spirals' (parastichies') lean, round the stem per pattern size
   * along it. */
  parastichyLeanRatio: number;
  /** Every pattern: slow patches of weathering over the bark, their width and length. */
  weatheringWidthRatio: number;
  weatheringLengthRatio: number;
}

/** A bark pattern's maps (PlantMaterials.images, repeating), made for the plant from its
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
export interface BarkTexture {
  /** glTF's normal map (RGB 0.5 + 0.5 × the normal: R round the stem, toward +u; G along -v; B
   * out of the bark) at full relief, its lean times relief01 (Material.normalTexture.scale); A 1. */
  normal: number;
  /** R the occlusion at full relief (glTF's occlusionTexture, its strength relief01: 1 +
   * relief01 × (R - 1)); G the second colour's share (secondaryColor in
   * place of the bark's); B the bark colour's brightness over 2 (the colour times 2 B); A the
   * height (1 the outer bark, 0 a furrow's floor), for parallax. */
  detail: number;
  tileM: [number, number];
}

export interface OuterBark {
  /** wood.barkOuterAlbedo. */
  color: [number, number, number];
}

export interface YoungBark {
  toRadiusM: number;
  /** wood.youngBarkAlbedo. */
  color: [number, number, number];
  /** The band the young bark gives way over: from bandFromRatio × toRadiusM (all young) to
   * bandToRatio × toRadiusM (none), as the reference viewer draws it. */
  bandFromRatio: number;
  bandToRatio: number;
}

export interface OldBark {
  /** wood.oldBarkPattern. */
  pattern: BarkPattern;
  fromRadiusM: number;
  /** wood.oldBarkAlbedo. */
  color: [number, number, number];
  /** Its pattern's maps, when it is not Smooth and the images are baked (the same tile as
   * BarkExtras.texture's). */
  texture?: BarkTexture;
  /** Its own shape (wood.oldBark*, each the bark's where null), its maps drawn from it. */
  shape: BarkShape;
  /** The band the bark turns old over: from bandFromRatio × fromRadiusM (none) to bandToRatio ×
   * fromRadiusM (all old), each place's ratio moved by up to ± bandRaggedRatio / 2 by a noise
   * with features bandRaggedSizeRatio × scaleM across, so the band is ragged, as the reference
   * viewer draws it. */
  bandFromRatio: number;
  bandToRatio: number;
  bandRaggedRatio: number;
  bandRaggedSizeRatio: number;
}

export interface MaterialExtensions {
  /** Light through a thin part (leaves, petals): a Khronos release candidate; an engine
   * without it draws the part opaque. */
  KHR_materials_diffuse_transmission?: DiffuseTransmission;
  /** Hairs (material.leafPubescence01) and a waxy bloom (leafGlaucousness01,
   * reproductiveBloom01): light scattered back at grazing angles (ratified). */
  KHR_materials_sheen?: Sheen;
  /** A smooth cuticle (leafCuticleGloss01, reproductiveCuticleGloss01): a clear glossy
   * coat over the colour (ratified). */
  KHR_materials_clearcoat?: Clearcoat;
}

export interface DiffuseTransmission {
  /** The share of light diffused through the sheet, 0..1. */
  diffuseTransmissionFactor: number;
  /** The colour of that light: the transmittance over its greatest channel, linear (not
   * multiplied by the base colour); times diffuseTransmissionFactor, the transmittance. */
  diffuseTransmissionColorFactor: [number, number, number];
  /** Leaves with veins (Material.normalTexture): the share of diffuseTransmissionFactor passed
   * at each texel, in its image's A (glTF's: the factor times A); 1 on the lamina, less on a
   * vein. diffuseTransmissionFactor is then the parameters' over A's mean on a blade (at most
   * 1), so a blade passes on the whole the light the parameters give. */
  diffuseTransmissionTexture?: TextureInfo;
}

export interface Sheen {
  /** Linear RGB: silvery for hairs, bluish-white for a bloom, scaled by how much. */
  sheenColorFactor: [number, number, number];
  sheenRoughnessFactor: number;
}

export interface Clearcoat {
  clearcoatFactor: number;
  clearcoatRoughnessFactor: number;
  /** A fruit's skin: the coat's share (R; none on russet and netting). */
  clearcoatTexture?: TextureInfo;
}

export type ColliderType = 'capsule' | 'cylinder';

/** A simple shape around the plant for physics. */
export interface Collider {
  type: ColliderType;
  radius: number;
  height: number;
}

export interface PlantStats {
  /** Triangles if every instance were drawn at full detail. */
  triangles: number;
  branches: number;
  leaves: number;
}

/** A blade's shape, shared by an OrganSet's organs (docs/parametric-organs.md). */
export interface BladeShape {
  /** The outline: half-width envelope sin(lu^peakPow pi), lu along the lamina. */
  peakPow: number;
  /** The fold about the midrib (rad). */
  vFoldRad: number;
  /** Normals bent toward +Y by this much (0..1). */
  normalBias: number;
  /** The blade's sag under gravity (leaf.laminaSag, or its order's selfWeightSag). */
  sag: number;
  /** 0 a pointed apex / base, 1 blunt. */
  apexShape: number;
  baseShape: number;
  /** A falcate (sickle) blade, leaf.laminaFalcateRatio: each blade row moved along its side by
   * falcate × length × lu² (the petiole's rows not), its normals as a straight blade's. */
  falcate: number;
  /** Lobes a side and how deep their sinuses cut (0..0.95). */
  lobes: number;
  lobeDepth: number;
  /** Teeth: how deep, and how many along the lamina. */
  serration: number;
  teeth: number;
  /** The ruffle's phase from the blade's base to its tip (rad): 2 pi × leaf.marginRuffleWaves. */
  ruffleRad: number;
  /** leaf.bladeBullate01, bullaeAlongCount, bullaeAcrossCount: with bullate over 0.005, a blade
   * row (lu over 0) lifts by h = bullate × 0.12 × hw × sin²(pi along lu) × sin²(pi across |x|)
   * along its up, and its normal (before the up-bias) leans by that lift's slope: it is
   * norm(up - side (x (sin fold + camber / 2) + gx) - dir gu), gx = bullate × 0.12 ×
   * sin²(pi along lu) × pi across sin(2 pi across |x|) sign(x) / cos(fold) and gu = bullate ×
   * 0.12 × hw × sin²(pi across |x|) × pi along sin(2 pi along lu) / (length × max(0.05,
   * 1 - petiole)). */
  bullate: number;
  bullaeAlong: number;
  bullaeAcross: number;
  /** The blade bent down this much where the petiole ends (degrees). */
  bendDeg: number;
  /** Pale margins: how much, and their colour. */
  variegation: number;
  variegationColor: [number, number, number];
  /** A young blade's curl: (1 - x) × coil, rising along it. */
  coil: number;
  /** Gravity's strength (1 Earth's) and direction; the plant's up; the ground's height
   * (along up) no vertex goes below. */
  gravity: number;
  gravityDir: [number, number, number];
  up: [number, number, number];
  floor: number;
  /** A thick (succulent) lamina, leaf.laminaThicknessM over 0.002: its underside shell's
   * depth at the midrib (m; 0: none).
   * With one the grid is two layers: the upper face, then the underside (the same
   * vertices pushed down by thickness × sin(lu^0.55 pi)(1 - x²) along the row's up, x
   * across the blade, coloured leaf.abaxialAlbedo × tint, AO × 0.85), its cells wound the other
   * way: (a, b, a + 1), (b, b + 1, a + 1). */
  thickness: number;
  abaxialColor: [number, number, number];
  /** With leaf.petioleAlbedo, on a BladeOrganSet: the petiole's colour; the rows below the
   * petiole fraction (u < petiole, petiole over 0.01; the underside's too) take it × tint in
   * every colour key, in place of the leaf's. */
  petioleColor?: [number, number, number];
}

/** Parametric organs (API 12): mesh foliage that changes with the plant's age (a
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
export type OrganSet = BladeOrganSet | LinearOrganSet | FrondOrganSet | RecordedOrganSet;

export type OrganMaterial = 'leaves' | 'reproductive';

/** A frond's form, shared by a FrondOrganSet's organs (leaf.pinnae*, compoundOrder,
 * circinateCoil, rachisRadius; docs/parametric-organs.md has the walk). */
export interface FrondShape {
  /** Pinna pairs; bipinnate: each pinna subPairs pairs of pinnules; an end leaflet. */
  pairs: number;
  bipinnate: boolean;
  subPairs: number;
  terminal: boolean;
  /** A pinna's length (× the frond's, × ageF^1.5, × its place's envelope sin(π u^pinnaExp), u
   * its place along the blade, 0..1). */
  pinnaLength: number;
  pinnaExp: number;
  angleDeg: number;
  apexSweepDeg: number;
  droopDeg: number;
  /** A young frond's crozier: (1 - ageF) × this, plus the blade's coil. */
  circinateCoil: number;
  /** The rachis's radius (× the frond's length; at least 1.5 mm). */
  rachisRadius: number;
  /** The rachis tube's radius at the frond's tip, of its radius where the blade begins
   * (leaf.rachisTipRatio): it tapers between. */
  rachisTip: number;
  /** Bipinnate: each pinna's rachilla's radius at the rachis (× the frond's length; 0 none),
   * tapering to half at its last pinnules. */
  rachillaRadius: number;
  /** A pinna's width / length. */
  aspect: number;
  /** The bare stipe's share of the frond; the rachis's segments; the points the stipe
   * tube runs over (0..stipeEnd; none when 0). */
  stipe: number;
  segments: number;
  stipeEnd: number;
  stipeColor: [number, number, number];
}

/** Fronds (pinnate leaves of a rosette, leaf.leafComplexity pinnate): each a rachis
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
export interface FrondOrganSet {
  kind: 'frond';
  material: 'leaves';
  years: number;
  blade: BladeShape;
  frond: FrondShape;
  /** The blade grids, in vertex order: pinna index (-1: the end leaflet), side (±1),
   * pinnule and its side (bipinnate), rows, columns. */
  blades: FrondBlade[];
  organCount: number;
  organs: Float32Array;
  drawCount: number;
  draws: Float32Array;
}

/** One of a frond's blade grids. */
export interface FrondBlade {
  /** the pinna's index (-1: the end leaflet) */
  pinna: number;
  /** ±1 */
  side: number;
  /** the pinnule (bipinnate) and its side */
  sub: number;
  subSide: number;
  rows: number;
  cols: number;
}

/** Organs the shaders do not evaluate (API 13), kept as the core keeps them: a simple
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
export interface RecordedOrganSet {
  kind: 'recorded';
  material: OrganMaterial;
  years: number;
  form: Uint8Array;
}

/** Organs whose every vertex moves linearly with the age fraction (a basal rosette's
 * head-forming leaves, rosette.headLeaves01: each vertex the leaf's base plus its size,
 * linear in x, times a fixed offset): `mesh` as at x = 1, and each vertex's `rate` (3 floats); at x a vertex is at
 * position + (x - 1) × rate; the rest of the mesh as it is. A set whose rates are all
 * zero holds what no other kind takes (a palmate crown's leaves, a taproot): still. */
export interface LinearOrganSet {
  kind: 'linear';
  material: OrganMaterial;
  years: number;
  mesh: MeshStream;
  rate: Float32Array;
}

export interface BladeOrganSet {
  kind: 'blade';
  material: 'leaves';
  rows: number;
  cols: number;
  /** Years to maturity: the age fraction is t / years. */
  years: number;
  blade: BladeShape;
  organCount: number;
  organs: Float32Array;
}

/** A generated plant: its wood as tubes, its foliage, flowers and fruit as instances and
 * organ sets, and its supports as shapes. */
export interface PlantOutput {
  /** 16 hex digits; the same key means the same output. Covers every parameter the build
   * reads, the host's options among them (not `view`, not the season, which only changes
   * what's drawn), playback, the generator's version and the interface's (API_VERSION).
   * Suitable for keying a cache of variants or impostor bakes; PlantKey gives it without
   * growing the plant. */
  key: string;
  /** Stakes, trellis wires, walls and an epiphyte's plank the plant grew on (scene props,
   * not the plant; static), as shapes in the plant frame with linear RGB colours and the
   * `support` material: the built-in kind's shapes (environment.support.kind). Not the
   * caller's own (environment.support, obstacles and bounds primitives and halfSpaces), which
   * the caller has. */
  supports: Supports;
  /** The plant's age (years since it began): what the output shows, and the latest
   * time growth playback reaches. */
  age: number;
  /** Years to maturity (growth.yearsToMaturity). */
  years: number;
  /** The wood as tubes (twig clusters' wood is in their templates). */
  tubes: TubeSet;
  /** How the tubes sway in the wind. Absent: no tubes. */
  windRig?: WindRig;
  /** Instanced leaves, needles, twig clusters, node sheaths, spines, flowers and fruit, one
   * set per template (and per variant: leaf.variantCount, flower.variantCount,
   * fruit.variantCount); and marks on the bark in the wood material: knots, the bulges they
   * leave once grown over and burls (a lump about +Z, its rim at the bark), and branch scars
   * (an eye and its chevron drawn on a stem of radius 1 about +X, its middle on +Z, raised a
   * little off it: placed at the stem's axis and scaled by the stem's radius, +X up the stem;
   * one template for each share of the radius the scar takes). A mark that changes as its
   * stem thickens is several instances, one after another in `life`, each seated on the stem
   * as it is then. */
  instanceSets: InstanceSet[];
  /** Parametric organs (API 12): mesh foliage as its inputs over the growth time. */
  organSets: OrganSet[];
  /** The growing medium the roots end in (environment.medium.shape not None), a scene prop as
   * the supports are. Absent: none asked for. */
  medium?: GrowingMedium;
  /** The season the plant was asked for (0 = start of spring .. 1 = end of winter): what
   * a viewer shows unless it moves it. */
  season: number;
  /** Leaves' colour over the year: spring to summer over [0]..[1], summer to autumn over
   * [2]..[3] (season units). A viewer takes the season s and, with ramp as for
   * timelines: s < [2] ? mix(color, color2, ramp([0], [1])) : mix(color2, color3,
   * ramp([2], [3])). */
  seasonKeys: [number, number, number, number];
  /** The spans of the year in which the plant as drawn changes: [from, until] in season
   * units within 0 .. 1, ascending, each more than 1/512 from the next (nearer ones are
   * one span: each leaf falls at its own moment, and a crown's fall is the span of them;
   * from = until: a single moment). Between spans the plant at its age looks the same at every season, so a
   * viewer that keeps pictures of it (cards, impostors) need make them again only when
   * the season has moved through a span. They hold every ramp a timeline gives (of the
   * instances there at the age, of cluster foliage, of organ sets: organs growing and
   * going, fruit growing, ripening and falling, and with the fruit the crop's weight) and
   * the leaves' colour ramps (seasonKeys) where some leaf's colour keys differ. */
  seasonChanges: ([number, number])[];
  /** The light direction the plant grew toward (unit, plant frame): environment.lights' mean over
   * their paths, weighted by their light, from the plant's base. */
  lightDir: [number, number, number];
  collider: Collider;
  /** The weight of the crop over the year: 64 steps (season k / 64), each the share of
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
  cropLoad?: number[];
  /** The full crop's mass (kg). */
  cropMassKg?: number;
  /** Each material's surface, by the names template parts and organ sets use. */
  materials: PlantMaterials;
  /** How the plant fares where it grows. */
  site: SiteVigor;
  /** The box round the plant at its age (plant frame, m): its supports, tubes
   * (each point and its radius), every instance there at the age (its template's box
   * placed), its organs (loose round them: each within its reach of its base); each
   * where it stands and where the full crop moves it. Not the wind's sway: an engine adds
   * its own margin. What an impostor's views are framed to (docs/impostors.md). */
  bounds: Bounds;
  stats: PlantStats;
  /** With the option organsAsMesh (an exporter's): the plant's organs at its age built into one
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
  organMesh?: MeshStream;
  /** The first of organMesh's index entries whose triangles are of material reproductive (those
   * before it are of material leaves); 0 without the option. */
  organMeshReproductiveFirstIndex: number;
  /** The largest feature of a blade's outline that the blades built at HostOptions.bladeLod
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
  bladeFeatureDroppedM: number;
  /** With HostOptions.litterMapTexelM: the litter as a map on the floor (LitterMap). Absent
   * without the option, or with no litter (growth.leafLitterYears and fruit.groundYears 0,
   * at 0 g, or none fallen yet). */
  litterMap?: LitterMap;
}

/** The litter (InstanceSet.litter: fallen leaves and fruit) as a map on the floor round the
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
export interface LitterMap {
  /** The floor under the plant's origin (plant frame, m): where litter lies. */
  center: [number, number, number];
  /** The map's axes in the floor (unit, the plant's ground axes) and up out of it. */
  axisU: [number, number, number];
  axisV: [number, number, number];
  up: [number, number, number];
  /** A texel's side (m): HostOptions.litterMapTexelM, or larger, so size stays at most 512. */
  texelM: number;
  /** Texels a side (even, at most 512). */
  size: number;
  /** Fallen leaves and needle shoots (growth.leafLitterYears). Absent: none on the ground. */
  leaves?: LitterLayer;
  /** Fallen fruit (fruit.groundYears). Absent: none. */
  fruit?: LitterLayer;
}

/** One kind of litter on the map (LitterMap: the texels' layout and meaning). */
export interface LitterLayer {
  /** The growth times of the coverage keys (years since the plant began, ascending, one year
   * apart; the last the plant's age, InstanceSet.lifeMax): up to 8, back to the earliest fall. */
  keyYears: number[];
  /** The earliest any of the layer's instances fell (years since the plant began). */
  firstYears: number;
  /** size² × keyYears' count, key-major (LitterMap). */
  coverage: Uint16Array;
  /** size² × 4 (LitterMap). */
  color: Uint8Array;
  /** The albedo's scale (color's R, G, B). */
  albedoMax: number;
  /** size² (LitterMap). */
  fallSeason: Uint8Array;
  /** The years the litter lies each year from its fall: fruit.groundYears for fruit lying less
   * than a year; 0, there all year (leaves, and fruit that lie a year or more). */
  seasonYears: number;
}

/** environment.medium.shape's values but None. */
export type MediumShape = 'Surface' | 'Block';

/** environment.medium.substrate's values. */
export type Substrate = 'Loam' | 'Clay' | 'Sand' | 'Peat' | 'Coir' | 'Rockwool' | 'PineBark' | 'Perlite';

/** The growing medium under the plant (PlantOutput.medium): where the roots end. Its top is a
 * disc in the plane through `center` square to `normal` (the soil line: in soil, the ground's
 * slope, environment.groundSlopeDeg; out of it level at the collar), of radius radiusM about
 * `center`; a Block is the cylinder from that disc depthM down along -normal (a plug, a root
 * ball, a pot's fill: the pot itself is not drawn). Every root that reaches the soil line
 * reaches it within the disc, and every root from a stem's base starts on or in the medium.
 *
 * Its surface is described in physical terms, as the plant's are (PlantMaterials.images):
 * colours linear albedo per sRGB primary, lengths in metres. The substrate's measures are
 * fixed, from the material dry; a host makes its own texture from them (Verdant bakes none). */
export interface GrowingMedium {
  shape: MediumShape;
  substrate: Substrate;
  /** The top's centre (plant frame, m): the soil line under the plant's origin. */
  center: [number, number, number];
  /** Up out of the top (unit). */
  normal: [number, number, number];
  /** environment.medium.radiusM, or what its null makes of the roots (m). */
  radiusM: number;
  /** A Block's depth below the top (m); 0 for a Surface. */
  depthM: number;
  /** The surface's albedo as drawn: dryColor × (1 - wetDarkening01 × moisture01). */
  color: [number, number, number];
  /** environment.medium.albedo, or the substrate's measured dry albedo: Loam [0.21, 0.15,
   * 0.095], Clay [0.26, 0.15, 0.085], Sand [0.5, 0.4, 0.27], Peat [0.09, 0.062, 0.04], Coir
   * [0.2, 0.095, 0.042], Rockwool [0.64, 0.55, 0.31], PineBark [0.115, 0.05, 0.028], Perlite
   * [0.82, 0.82, 0.77]. */
  dryColor: [number, number, number];
  /** environment.medium.moisture01, or what its null gives (0 dry .. 1 saturated). */
  moisture01: number;
  /** The share of its dry albedo the material loses saturated (water filling its pores darkens
   * it): mineral soils and organic media about 0.5, stone wool 0.25, perlite 0.2. */
  wetDarkening01: number;
  /** The surface's grains or crumbs, their usual size across (m): Loam 0.003, Clay 0.006 (clods),
   * Sand 0.0004, Peat 0.004, Coir 0.002, Rockwool 0.00001 (a felt of fibres), PineBark 0.012
   * (chips), Perlite 0.004. */
  grainSizeM: number;
  /** Its roughness (glTF's), the wet surface's sheen of water lowering it: 0.95 - 0.3 ×
   * moisture01 (no measurement: judgement). */
  roughness01: number;
}

/** PlantOutput.supports. A capsule is the points within `radius` of the segment start..end
 * (a post, beam or wire); a box is centre ± the sum of its three half axes (each its own
 * direction and half length: a wall, a plank). */
export interface Supports {
  capsules: SupportCapsule[];
  boxes: SupportBox[];
}

/** A plant's vigor on its site (environment.warmestMonthMeanC and the values beside it, against
 * the species' `ecology`) and in its rooting medium (docs/site.md, docs/root-media.md). A world
 * placing plants asks this of each candidate species at a spot, without growing any. */
export interface SupportCapsule {
  start: [number, number, number];
  end: [number, number, number];
  radius: number;
  color: [number, number, number];
}

export interface SupportBox {
  center: [number, number, number];
  halfAxes: [[number, number, number], [number, number, number], [number, number, number]];
  color: [number, number, number];
}

export type SiteLimit = 'RootMedium' | 'CoolSummer' | 'HotSummer' | 'Frost' | 'MildWinter' | 'Drought' | 'Waterlogging' | 'ThinSoil' | 'PoorSoil' | 'AcidSoil' | 'LimySoil';

export interface SiteVigor {
  /** 0 (cannot live there) .. 1 (thrives): the least of its vigor in the medium and under each site factor. */
  vigor: number;
  /** What sets the vigor; null at vigor 1. */
  limitedBy: SiteLimit | null;
  /** The plant generated is a dead seedling: nothing of this species stands here. */
  dead: boolean;
}

/** A block's PlantResult (its root), read into objects. Its arrays are views of the
 * block's bytes: the block must start at a multiple of 8 bytes, and stays alive while any
 * is kept. Throws if the block is shorter than its header says. */
export function readPlantResult(block: ArrayBuffer | ArrayBufferView): PlantResult;

/** A block's PlantCacheKey (its root), read into objects. Its arrays are views of the
 * block's bytes: the block must start at a multiple of 8 bytes, and stays alive while any
 * is kept. Throws if the block is shorter than its header says. */
export function readPlantCacheKey(block: ArrayBuffer | ArrayBufferView): PlantCacheKey;

/** A block's Crown (its root), read into objects. Its arrays are views of the
 * block's bytes: the block must start at a multiple of 8 bytes, and stays alive while any
 * is kept. Throws if the block is shorter than its header says. */
export function readCrown(block: ArrayBuffer | ArrayBufferView): Crown;

/** A block's PlantMaterials (its root), read into objects. Its arrays are views of the
 * block's bytes: the block must start at a multiple of 8 bytes, and stays alive while any
 * is kept. Throws if the block is shorter than its header says. */
export function readPlantMaterials(block: ArrayBuffer | ArrayBufferView): PlantMaterials;

/** A block's MeshStream (its root), read into objects. Its arrays are views of the
 * block's bytes: the block must start at a multiple of 8 bytes, and stays alive while any
 * is kept. Throws if the block is shorter than its header says. */
export function readMeshStream(block: ArrayBuffer | ArrayBufferView): MeshStream;

/** A block's BladeOrganSet (its root), read into objects. Its arrays are views of the
 * block's bytes: the block must start at a multiple of 8 bytes, and stays alive while any
 * is kept. Throws if the block is shorter than its header says. */
export function readBladeOrganSet(block: ArrayBuffer | ArrayBufferView): BladeOrganSet;

/** A block's SiteVigor (its root), read into objects. Its arrays are views of the
 * block's bytes: the block must start at a multiple of 8 bytes, and stays alive while any
 * is kept. Throws if the block is shorter than its header says. */
export function readSiteVigor(block: ArrayBuffer | ArrayBufferView): SiteVigor;
