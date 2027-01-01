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

const text = new TextDecoder();
const hex8 = (n) => n.toString(16).padStart(8, '0');
const hash = (v, a) => hex8(v.getUint32(a + 4, true)) + hex8(v.getUint32(a, true));
const at = (v, a) => v.getUint32(a, true);
const string = (v, a) => text.decode(new Uint8Array(v.buffer, v.byteOffset + at(v, a), v.getUint32(a + 4, true)));
const typed = (v, a, Type) => new Type(v.buffer, v.byteOffset + at(v, a), v.getUint32(a + 4, true));
const index = (v, a) => (v.getUint32(a + 8, true) === 2 ? typed(v, a, Uint16Array) : typed(v, a, Uint32Array));
const offset = (v, a, read) => (at(v, a) ? read(v, at(v, a)) : null);
const union = (v, a, readers) => (v.getUint32(a + 4, true) ? readers[v.getUint32(a, true)](v, v.getUint32(a + 4, true)) : null);
function fixed(v, a, count, size, read) {
  const out = new Array(count);
  for (let i = 0; i < count; i++) out[i] = read(v, a + i * size);
  return out;
}
function list(v, a, size, read) {
  return fixed(v, at(v, a), v.getUint32(a + 4, true), size, read);
}
function blockView(block) {
  const v = ArrayBuffer.isView(block) ? new DataView(block.buffer, block.byteOffset, block.byteLength) : new DataView(block);
  if (v.byteLength < 8 || v.getUint32(0, true) > v.byteLength) throw new Error('not a whole block: ' + v.byteLength + ' bytes');
  return v;
}
const SoriNames = ['None', 'Dots', 'Lines'];
const VenationNames = ['None', 'Pinnate', 'Parallel', 'Dichotomous'];
const TemplateKindNames = ['leaf', 'needles', 'cluster', 'flower', 'fruit'];
const PartMaterialNames = ['wood', 'leaves', 'reproductive', 'fruitSkin', 'petals'];
const LodKindNames = ['rows', 'needles', 'hull', 'none', 'distance'];
const TimelineKindNames = ['organ', 'fruit'];
const MaterialNameNames = ['wood', 'leaves', 'reproductive', 'support', 'fruitSkin', 'petals'];
const AlphaModeNames = ['OPAQUE', 'MASK'];
const BarkPatternNames = ['Smooth', 'Furrowed', 'Plated', 'Scaly', 'PeelingPapery', 'ExfoliatingPatches', 'Fibrous', 'Lenticellate', 'RingScarred', 'LeafBases'];
const ColliderTypeNames = ['capsule', 'cylinder'];
const OrganMaterialNames = ['leaves', 'reproductive'];
const MediumShapeNames = ['Surface', 'Block'];
const SubstrateNames = ['Loam', 'Clay', 'Sand', 'Peat', 'Coir', 'Rockwool', 'PineBark', 'Perlite'];
const SiteLimitNames = ['RootMedium', 'CoolSummer', 'HotSummer', 'Frost', 'MildWinter', 'Drought', 'Waterlogging', 'ThinSoil', 'PoorSoil', 'AcidSoil', 'LimySoil'];

function readPlantResultAt(v, a) {
  const o = {};
  o.plant = readPlantOutputAt(v, a);
  o.templates = list(v, a + 1008, 104, readTemplateAt);
  return o;
}

function readPlantCacheKeyAt(v, a) {
  const o = {};
  o.key = hash(v, a);
  o.version = string(v, a + 8);
  o.apiVersion = v.getUint32(a + 16, true);
  o.buildVersion = v.getUint32(a + 20, true);
  return o;
}

function readCrownAt(v, a) {
  const o = {};
  o.groups = list(v, a, 472, readFrondOrganSetAt);
  return o;
}

function readPlantMaterialsAt(v, a) {
  const o = {};
  o.wood = readMaterialAt(v, a);
  o.leaves = readMaterialAt(v, a + 104);
  o.reproductive = readMaterialAt(v, a + 208);
  o.support = readMaterialAt(v, a + 312);
  o.images = list(v, a + 416, 20, readImageAt);
  let x;
  x = offset(v, a + 424, readFruitSkinAt);
  if (x !== null) o.fruitSkin = x;
  x = offset(v, a + 428, readPetalPatternAt);
  if (x !== null) o.petals = x;
  x = offset(v, a + 432, readMaterialAt);
  if (x !== null) o.leafCards = x;
  return o;
}

function readFruitSkinAt(v, a) {
  const o = {};
  o.material = readMaterialAt(v, a);
  o.skinColor = fixed(v, a + 104, 3, 8, (v, a) => v.getFloat64(a, true));
  o.blush01 = v.getFloat64(a + 128, true);
  o.blushColor = fixed(v, a + 136, 3, 8, (v, a) => v.getFloat64(a, true));
  o.blushStreaks01 = v.getFloat64(a + 160, true);
  o.blushToward = fixed(v, a + 168, 3, 8, (v, a) => v.getFloat64(a, true));
  o.stripeContrast01 = v.getFloat64(a + 192, true);
  o.russetColor = fixed(v, a + 200, 3, 8, (v, a) => v.getFloat64(a, true));
  o.lenticelColor = fixed(v, a + 224, 3, 8, (v, a) => v.getFloat64(a, true));
  o.nettingColor = fixed(v, a + 248, 3, 8, (v, a) => v.getFloat64(a, true));
  let x;
  x = offset(v, a + 272, (v, a) => v.getUint32(a, true));
  if (x !== null) o.pattern = x;
  x = offset(v, a + 276, (v, a) => v.getUint32(a, true));
  if (x !== null) o.normal = x;
  o.skinLengthM = v.getFloat64(a + 280, true);
  o.arcM = Array.from(typed(v, a + 288, Float64Array));
  o.girthM = Array.from(typed(v, a + 296, Float64Array));
  o.stripeCount = v.getFloat64(a + 304, true);
  o.stripeShare01 = v.getFloat64(a + 312, true);
  o.fineStripesFromCount = v.getFloat64(a + 320, true);
  o.fineStripesFullCount = v.getFloat64(a + 328, true);
  o.stripeWander01 = v.getFloat64(a + 336, true);
  o.russet01 = v.getFloat64(a + 344, true);
  o.russetStalkEnd01 = v.getFloat64(a + 352, true);
  o.russetStalkBias01 = v.getFloat64(a + 360, true);
  o.lenticelSpacingM = v.getFloat64(a + 368, true);
  o.lenticelRadiusRatio = v.getFloat64(a + 376, true);
  o.lenticelSizeSpread01 = v.getFloat64(a + 384, true);
  o.lenticelRiseRatio = v.getFloat64(a + 392, true);
  o.oilGlandSpacingM = v.getFloat64(a + 400, true);
  o.glandPitRadiusRatio = v.getFloat64(a + 408, true);
  o.glandPitDepthRatio = v.getFloat64(a + 416, true);
  o.glandDepthSpread01 = v.getFloat64(a + 424, true);
  o.nettingSpacingM = v.getFloat64(a + 432, true);
  o.nettingRidgeHalfWidthRatio = v.getFloat64(a + 440, true);
  o.nettingRidgeHeightRatio = v.getFloat64(a + 448, true);
  o.nettingCrossShare01 = v.getFloat64(a + 456, true);
  o.nettingCrossSizeRatio = v.getFloat64(a + 464, true);
  o.nettingCrossStrength01 = v.getFloat64(a + 472, true);
  o.corkRoughness01 = v.getFloat64(a + 480, true);
  o.seed = v.getUint32(a + 488, true);
  return o;
}

function readPetalPatternAt(v, a) {
  const o = {};
  o.material = readMaterialAt(v, a);
  o.baseColor = fixed(v, a + 104, 3, 8, (v, a) => v.getFloat64(a, true));
  o.tipColor = fixed(v, a + 128, 3, 8, (v, a) => v.getFloat64(a, true));
  o.veinColor = fixed(v, a + 152, 3, 8, (v, a) => v.getFloat64(a, true));
  o.eyeColor = fixed(v, a + 176, 3, 8, (v, a) => v.getFloat64(a, true));
  o.spotColor = fixed(v, a + 200, 3, 8, (v, a) => v.getFloat64(a, true));
  o.edgeTranslucency01 = v.getFloat64(a + 224, true);
  o.lobeCount = v.getFloat64(a + 232, true);
  let x;
  x = offset(v, a + 240, (v, a) => v.getUint32(a, true));
  if (x !== null) o.texture = x;
  o.veinCount = v.getFloat64(a + 248, true);
  o.veinReach01 = v.getFloat64(a + 256, true);
  o.veinFadeFrom01 = v.getFloat64(a + 264, true);
  o.veinHalfWidth01 = v.getFloat64(a + 272, true);
  o.veinWaver01 = v.getFloat64(a + 280, true);
  o.eyeReach01 = v.getFloat64(a + 288, true);
  o.eyeRounding01 = v.getFloat64(a + 296, true);
  o.eyeSoftness01 = v.getFloat64(a + 304, true);
  o.spotCount = v.getFloat64(a + 312, true);
  o.spotReach01 = v.getFloat64(a + 320, true);
  o.spotFrom01 = v.getFloat64(a + 328, true);
  o.spotAcrossFrom01 = v.getFloat64(a + 336, true);
  o.spotAcrossTo01 = v.getFloat64(a + 344, true);
  o.spotRadiusRatio = v.getFloat64(a + 352, true);
  o.marginFrom01 = v.getFloat64(a + 360, true);
  o.marginTipFrom01 = v.getFloat64(a + 368, true);
  o.widthRatio = v.getFloat64(a + 376, true);
  o.seed = v.getUint32(a + 384, true);
  return o;
}

function readImageAt(v, a) {
  const o = {};
  o.width = v.getUint32(a, true);
  o.height = v.getUint32(a + 4, true);
  o.pixels = typed(v, a + 8, Uint8Array);
  o.repeat = v.getUint8(a + 16) !== 0;
  return o;
}

function readTextureInfoAt(v, a) {
  const o = {};
  o.index = v.getUint32(a, true);
  return o;
}

function readOcclusionTextureInfoAt(v, a) {
  const o = {};
  o.index = v.getUint32(a, true);
  o.strength = v.getFloat64(a + 8, true);
  return o;
}

function readLeafUndersideAt(v, a) {
  const o = {};
  let x;
  x = offset(v, a, readNormalTextureInfoAt);
  if (x !== null) o.texture = x;
  o.soriColor = fixed(v, a + 8, 3, 8, (v, a) => v.getFloat64(a, true));
  o.abaxialColor = fixed(v, a + 32, 3, 8, (v, a) => v.getFloat64(a, true));
  o.roughness01 = v.getFloat64(a + 56, true);
  o.sori = SoriNames[v.getUint8(a + 64)];
  o.soriSizeRatio = v.getFloat64(a + 72, true);
  o.soriFrom01 = v.getFloat64(a + 80, true);
  o.soriTo01 = v.getFloat64(a + 88, true);
  o.soriRiseRatio = v.getFloat64(a + 96, true);
  o.soriShade01 = v.getFloat64(a + 104, true);
  return o;
}

function readLeafVenationAt(v, a) {
  const o = {};
  o.kind = VenationNames[v.getUint8(a)];
  o.laminaAspectRatio = v.getFloat64(a + 8, true);
  o.laminaPeakPos01 = v.getFloat64(a + 16, true);
  o.veinCount = v.getFloat64(a + 24, true);
  o.secondaryAngleDeg = v.getFloat64(a + 32, true);
  o.relief01 = v.getFloat64(a + 40, true);
  o.shade01 = v.getFloat64(a + 48, true);
  o.net01 = v.getFloat64(a + 56, true);
  o.grooveDepthRatio = v.getFloat64(a + 64, true);
  o.midribHalfWidthRatio = v.getFloat64(a + 72, true);
  o.midribTipRatio = v.getFloat64(a + 80, true);
  o.parallelMidribRatio = v.getFloat64(a + 88, true);
  o.secondaryHalfWidthRatio = v.getFloat64(a + 96, true);
  o.secondaryMarginRatio = v.getFloat64(a + 104, true);
  o.parallelHalfWidthRatio = v.getFloat64(a + 112, true);
  o.netHalfWidthRatio = v.getFloat64(a + 120, true);
  o.midribShade01 = v.getFloat64(a + 128, true);
  o.secondaryShade01 = v.getFloat64(a + 136, true);
  o.netShade01 = v.getFloat64(a + 144, true);
  o.secondaryFrom01 = v.getFloat64(a + 152, true);
  o.secondarySpan01 = v.getFloat64(a + 160, true);
  o.secondaryStagger01 = v.getFloat64(a + 168, true);
  o.secondaryJitter01 = v.getFloat64(a + 176, true);
  o.secondaryArch = v.getFloat64(a + 184, true);
  o.secondaryFadeFrom01 = v.getFloat64(a + 192, true);
  o.secondaryFadeTo01 = v.getFloat64(a + 200, true);
  o.forkFrom01 = v.getFloat64(a + 208, true);
  o.forkSpan01 = v.getFloat64(a + 216, true);
  o.areoleSizeRatio = v.getFloat64(a + 224, true);
  o.crossVeinletShare01 = v.getFloat64(a + 232, true);
  o.meanLightPassed01 = v.getFloat64(a + 240, true);
  o.seed = v.getUint32(a + 248, true);
  return o;
}

function readNormalTextureInfoAt(v, a) {
  const o = {};
  o.index = v.getUint32(a, true);
  o.scale = v.getFloat64(a + 8, true);
  return o;
}

function readBoundsAt(v, a) {
  const o = {};
  o.min = fixed(v, a, 3, 8, (v, a) => v.getFloat64(a, true));
  o.max = fixed(v, a + 24, 3, 8, (v, a) => v.getFloat64(a, true));
  return o;
}

function readMeshStreamAt(v, a) {
  const o = {};
  o.vertexCount = v.getUint32(a, true);
  o.position = typed(v, a + 4, Float32Array);
  o.normal = typed(v, a + 12, Float32Array);
  o.uv = typed(v, a + 20, Float32Array);
  o.color = typed(v, a + 28, Float32Array);
  let x;
  x = (v.getUint32(a + 36, true) ? typed(v, a + 36, Float32Array) : null);
  if (x !== null) o.color2 = x;
  x = (v.getUint32(a + 44, true) ? typed(v, a + 44, Float32Array) : null);
  if (x !== null) o.color3 = x;
  x = (v.getUint32(a + 52, true) ? typed(v, a + 52, Float32Array) : null);
  if (x !== null) o.timeline = x;
  x = (v.getUint32(a + 60, true) ? typed(v, a + 60, Float32Array) : null);
  if (x !== null) o.origin = x;
  x = (v.getUint32(a + 68, true) ? typed(v, a + 68, Float32Array) : null);
  if (x !== null) o.loadOffset = x;
  x = (v.getUint32(a + 76, true) ? typed(v, a + 76, Uint32Array) : null);
  if (x !== null) o.attachPoint = x;
  o.wind = typed(v, a + 84, Float32Array);
  o.order = typed(v, a + 92, Float32Array);
  o.ao = typed(v, a + 100, Float32Array);
  o.index = typed(v, a + 108, Uint32Array);
  return o;
}

function readTemplateMeshAt(v, a) {
  const o = {};
  o.vertexCount = v.getUint32(a, true);
  o.position = typed(v, a + 4, Uint16Array);
  o.positionMin = fixed(v, a + 16, 3, 8, (v, a) => v.getFloat64(a, true));
  o.positionRange = fixed(v, a + 40, 3, 8, (v, a) => v.getFloat64(a, true));
  o.normal = typed(v, a + 64, Int8Array);
  o.uv = typed(v, a + 72, Uint16Array);
  o.uvMin = fixed(v, a + 80, 2, 8, (v, a) => v.getFloat64(a, true));
  o.uvRange = fixed(v, a + 96, 2, 8, (v, a) => v.getFloat64(a, true));
  o.color = typed(v, a + 112, Uint8Array);
  let x;
  x = (v.getUint32(a + 120, true) ? typed(v, a + 120, Uint8Array) : null);
  if (x !== null) o.color2 = x;
  x = (v.getUint32(a + 128, true) ? typed(v, a + 128, Uint8Array) : null);
  if (x !== null) o.color3 = x;
  o.colorMax = v.getFloat64(a + 136, true);
  o.wind = typed(v, a + 144, Uint8Array);
  o.windMin = fixed(v, a + 152, 3, 8, (v, a) => v.getFloat64(a, true));
  o.windRange = fixed(v, a + 176, 3, 8, (v, a) => v.getFloat64(a, true));
  o.order = typed(v, a + 200, Uint8Array);
  o.ao = typed(v, a + 208, Uint8Array);
  x = (v.getUint32(a + 216, true) ? typed(v, a + 216, Uint8Array) : null);
  if (x !== null) o.timeline = x;
  x = offset(v, a + 224, (v, a) => fixed(v, a, 4, 8, (v, a) => v.getFloat64(a, true)));
  if (x !== null) o.timelineMin = x;
  x = offset(v, a + 228, (v, a) => fixed(v, a, 4, 8, (v, a) => v.getFloat64(a, true)));
  if (x !== null) o.timelineRange = x;
  x = (v.getUint32(a + 232, true) ? typed(v, a + 232, Float32Array) : null);
  if (x !== null) o.origin = x;
  x = (v.getUint32(a + 240, true) ? typed(v, a + 240, Float32Array) : null);
  if (x !== null) o.loadOffset = x;
  o.index = index(v, a + 248);
  return o;
}

function readTemplateAt(v, a) {
  const o = {};
  o.id = hash(v, a);
  o.kind = TemplateKindNames[v.getUint8(a + 8)];
  o.parts = list(v, a + 12, 16, readTemplatePartAt);
  o.lodKind = LodKindNames[v.getUint8(a + 20)];
  let x;
  x = (v.getUint32(a + 24, true) ? Array.from(typed(v, a + 24, Float64Array)) : null);
  if (x !== null) o.lodRows = x;
  x = (v.getUint32(a + 32, true) ? Array.from(typed(v, a + 32, Float64Array)) : null);
  if (x !== null) o.lodDeviationM = x;
  x = offset(v, a + 40, (v, a) => v.getFloat64(a, true));
  if (x !== null) o.needleWidth = x;
  x = offset(v, a + 44, (v, a) => v.getFloat64(a, true));
  if (x !== null) o.lodSize = x;
  x = offset(v, a + 48, (v, a) => TimelineKindNames[v.getUint8(a)]);
  if (x !== null) o.timeline = x;
  x = offset(v, a + 52, readFruitColliderAt);
  if (x !== null) o.collider = x;
  o.bounds = readBoundsAt(v, a + 56);
  return o;
}

function readTemplatePartAt(v, a) {
  const o = {};
  o.material = PartMaterialNames[v.getUint8(a)];
  o.lods = list(v, a + 4, 4, (v, a) => offset(v, a, readTemplateMeshAt));
  let x;
  x = offset(v, a + 12, readLeafCardsAt);
  if (x !== null) o.cards = x;
  return o;
}

function readLeafCardsAt(v, a) {
  const o = {};
  o.fromLevel = v.getUint32(a, true);
  o.count = v.getUint32(a + 4, true);
  o.mask = readImageAt(v, a + 8);
  return o;
}

function readFruitColliderAt(v, a) {
  const o = {};
  o.type = 'capsule';
  o.radius = v.getFloat64(a, true);
  o.height = v.getFloat64(a + 8, true);
  o.massKg = v.getFloat64(a + 16, true);
  return o;
}

function readInstanceSetAt(v, a) {
  const o = {};
  o.template = hash(v, a);
  o.count = v.getUint32(a + 8, true);
  o.instances = typed(v, a + 12, Uint8Array);
  o.positionMin = fixed(v, a + 24, 3, 8, (v, a) => v.getFloat64(a, true));
  o.positionRange = fixed(v, a + 48, 3, 8, (v, a) => v.getFloat64(a, true));
  o.colorRange = fixed(v, a + 72, 2, 8, (v, a) => v.getFloat64(a, true));
  o.swayMax = v.getFloat64(a + 88, true);
  o.phaseRange = fixed(v, a + 96, 2, 8, (v, a) => v.getFloat64(a, true));
  o.normalUp = v.getFloat64(a + 112, true);
  o.pigmentMax = v.getFloat64(a + 120, true);
  let x;
  x = (v.getUint32(a + 128, true) ? typed(v, a + 128, Uint8Array) : null);
  if (x !== null) o.timeline = x;
  x = offset(v, a + 136, (v, a) => fixed(v, a, 4, 8, (v, a) => v.getFloat64(a, true)));
  if (x !== null) o.timelineMin = x;
  x = offset(v, a + 140, (v, a) => fixed(v, a, 4, 8, (v, a) => v.getFloat64(a, true)));
  if (x !== null) o.timelineRange = x;
  x = (v.getUint32(a + 144, true) ? typed(v, a + 144, Uint8Array) : null);
  if (x !== null) o.bend = x;
  x = offset(v, a + 152, (v, a) => v.getFloat64(a, true));
  if (x !== null) o.bendMax = x;
  x = offset(v, a + 156, (v, a) => v.getFloat64(a, true));
  if (x !== null) o.ripeNod = x;
  x = offset(v, a + 160, (v, a) => v.getFloat64(a, true));
  if (x !== null) o.sizeAtSet = x;
  x = (v.getUint32(a + 164, true) ? typed(v, a + 164, Int16Array) : null);
  if (x !== null) o.loadOffset = x;
  x = offset(v, a + 172, (v, a) => v.getFloat64(a, true));
  if (x !== null) o.loadOffsetMax = x;
  x = (v.getUint32(a + 176, true) ? typed(v, a + 176, Int16Array) : null);
  if (x !== null) o.loadTurn = x;
  x = offset(v, a + 184, (v, a) => v.getFloat64(a, true));
  if (x !== null) o.loadTurnMax = x;
  x = (v.getUint32(a + 188, true) ? typed(v, a + 188, Uint16Array) : null);
  if (x !== null) o.life = x;
  x = offset(v, a + 196, (v, a) => v.getFloat64(a, true));
  if (x !== null) o.lifeMax = x;
  o.swells = v.getUint8(a + 200) !== 0;
  o.litter = v.getUint8(a + 201) !== 0;
  x = (v.getUint32(a + 204, true) ? typed(v, a + 204, Uint32Array) : null);
  if (x !== null) o.anchorTube = x;
  x = (v.getUint32(a + 212, true) ? typed(v, a + 212, Uint32Array) : null);
  if (x !== null) o.attachPoint = x;
  return o;
}

function readTubeSetAt(v, a) {
  const o = {};
  o.tubeCount = v.getUint32(a, true);
  o.pointCount = v.getUint32(a + 4, true);
  o.tubes = typed(v, a + 8, Uint8Array);
  o.points = typed(v, a + 16, Uint8Array);
  o.positionMin = fixed(v, a + 24, 3, 8, (v, a) => v.getFloat64(a, true));
  o.positionRange = fixed(v, a + 48, 3, 8, (v, a) => v.getFloat64(a, true));
  o.radiusMax = v.getFloat64(a + 72, true);
  o.junctionSwell = v.getFloat64(a + 80, true);
  o.rootJunctionSwell = v.getFloat64(a + 88, true);
  o.barkRidge = v.getFloat64(a + 96, true);
  o.collarWrinkles = v.getFloat64(a + 104, true);
  o.crossSection = readTubeCrossSectionAt(v, a + 112);
  o.tintColors = list(v, a + 256, 24, (v, a) => fixed(v, a, 3, 8, (v, a) => v.getFloat64(a, true)));
  o.dieDown = offset(v, a + 264, (v, a) => fixed(v, a, 2, 8, (v, a) => v.getFloat64(a, true)));
  let x;
  x = (v.getUint32(a + 268, true) ? typed(v, a + 268, Int16Array) : null);
  if (x !== null) o.loadOffset = x;
  x = offset(v, a + 276, (v, a) => v.getFloat64(a, true));
  if (x !== null) o.loadOffsetMax = x;
  x = offset(v, a + 280, readTubeGrowthAt);
  if (x !== null) o.growth = x;
  return o;
}

function readWindRigAt(v, a) {
  const o = {};
  o.referenceSpeedMps = v.getFloat64(a, true);
  o.tubes = typed(v, a + 8, Uint8Array);
  o.frequencyMax = v.getFloat64(a + 16, true);
  o.points = typed(v, a + 24, Uint8Array);
  o.turnMax = v.getFloat64(a + 32, true);
  return o;
}

function readTubeCrossSectionAt(v, a) {
  const o = {};
  o.ribCount = v.getFloat64(a, true);
  o.ribDepth = v.getFloat64(a + 8, true);
  o.padWidth = v.getFloat64(a + 16, true);
  o.padThickness = v.getFloat64(a + 24, true);
  o.padRadius = v.getFloat64(a + 32, true);
  o.buttressCount = v.getFloat64(a + 40, true);
  o.buttressReach = v.getFloat64(a + 48, true);
  o.cornerRounding = v.getFloat64(a + 56, true);
  o.cornerRoundRadius = fixed(v, a + 64, 2, 8, (v, a) => v.getFloat64(a, true));
  o.fluteCount = v.getFloat64(a + 80, true);
  o.fluteDepth = v.getFloat64(a + 88, true);
  o.fluteTwist = v.getFloat64(a + 96, true);
  o.lumpDepth = v.getFloat64(a + 104, true);
  o.lumpLength = v.getFloat64(a + 112, true);
  o.lobeMax = v.getFloat64(a + 120, true);
  o.oldWoodRadius = fixed(v, a + 128, 2, 8, (v, a) => v.getFloat64(a, true));
  return o;
}

function readTubeGrowthAt(v, a) {
  const o = {};
  o.age = v.getFloat64(a, true);
  o.timeMax = v.getFloat64(a + 8, true);
  o.radiusMax = v.getFloat64(a + 16, true);
  o.tubes = typed(v, a + 24, Uint8Array);
  o.points = typed(v, a + 32, Uint8Array);
  let x;
  x = (v.getUint32(a + 40, true) ? typed(v, a + 40, Uint8Array) : null);
  if (x !== null) o.aoKeys = x;
  x = (v.getUint32(a + 48, true) ? typed(v, a + 48, Uint8Array) : null);
  if (x !== null) o.shedLobes = x;
  return o;
}

function readMaterialAt(v, a) {
  const o = {};
  o.name = MaterialNameNames[v.getUint8(a)];
  o.pbrMetallicRoughness = readPbrMetallicRoughnessAt(v, a + 8);
  o.doubleSided = v.getUint8(a + 64) !== 0;
  o.alphaMode = AlphaModeNames[v.getUint8(a + 65)];
  let x;
  x = offset(v, a + 68, (v, a) => v.getFloat64(a, true));
  if (x !== null) o.alphaCutoff = x;
  x = offset(v, a + 72, readMaterialExtrasAt);
  if (x !== null) o.extras = x;
  x = offset(v, a + 76, readMaterialExtensionsAt);
  if (x !== null) o.extensions = x;
  x = offset(v, a + 80, readNormalTextureInfoAt);
  if (x !== null) o.normalTexture = x;
  x = offset(v, a + 84, readOcclusionTextureInfoAt);
  if (x !== null) o.occlusionTexture = x;
  x = offset(v, a + 88, readLeafUndersideAt);
  if (x !== null) o.underside = x;
  x = offset(v, a + 92, readLeafVenationAt);
  if (x !== null) o.venation = x;
  x = offset(v, a + 96, readHairsAt);
  if (x !== null) o.hairs = x;
  return o;
}

function readHairsAt(v, a) {
  const o = {};
  o.lengthM = v.getFloat64(a, true);
  o.cover01 = v.getFloat64(a + 8, true);
  o.color = fixed(v, a + 16, 3, 8, (v, a) => v.getFloat64(a, true));
  return o;
}

function readPbrMetallicRoughnessAt(v, a) {
  const o = {};
  o.baseColorFactor = fixed(v, a, 4, 8, (v, a) => v.getFloat64(a, true));
  o.metallicFactor = v.getFloat64(a + 32, true);
  o.roughnessFactor = v.getFloat64(a + 40, true);
  let x;
  x = offset(v, a + 48, readTextureInfoAt);
  if (x !== null) o.baseColorTexture = x;
  x = offset(v, a + 52, readTextureInfoAt);
  if (x !== null) o.metallicRoughnessTexture = x;
  return o;
}

function readMaterialExtrasAt(v, a) {
  const o = {};
  o.bark = readBarkExtrasAt(v, a);
  return o;
}

function readBarkExtrasAt(v, a) {
  const o = {};
  o.pattern = BarkPatternNames[v.getUint8(a)];
  o.scaleM = v.getFloat64(a + 8, true);
  o.relief01 = v.getFloat64(a + 16, true);
  o.secondaryColor = fixed(v, a + 24, 3, 8, (v, a) => v.getFloat64(a, true));
  let x;
  x = offset(v, a + 48, readOldBarkAt);
  if (x !== null) o.old = x;
  x = offset(v, a + 52, readYoungBarkAt);
  if (x !== null) o.young = x;
  x = offset(v, a + 56, readOuterBarkAt);
  if (x !== null) o.outer = x;
  x = offset(v, a + 60, readBarkTextureAt);
  if (x !== null) o.texture = x;
  o.shape = readBarkShapeAt(v, a + 64);
  x = offset(v, a + 368, readBarkEpiphyteAt);
  if (x !== null) o.moss = x;
  x = offset(v, a + 372, readBarkEpiphyteAt);
  if (x !== null) o.lichen = x;
  o.color = fixed(v, a + 376, 3, 8, (v, a) => v.getFloat64(a, true));
  o.deadColor = fixed(v, a + 400, 3, 8, (v, a) => v.getFloat64(a, true));
  o.furrowDepthM = v.getFloat64(a + 424, true);
  o.patternFromRadiusRatio = v.getFloat64(a + 432, true);
  o.patternFullRadiusRatio = v.getFloat64(a + 440, true);
  o.seed = v.getUint32(a + 448, true);
  return o;
}

function readBarkEpiphyteAt(v, a) {
  const o = {};
  o.color = fixed(v, a, 3, 8, (v, a) => v.getFloat64(a, true));
  o.cover01 = v.getFloat64(a + 24, true);
  o.upward01 = v.getFloat64(a + 32, true);
  o.shade01 = v.getFloat64(a + 40, true);
  o.fullFromRadiusM = v.getFloat64(a + 48, true);
  o.patchM = v.getFloat64(a + 56, true);
  o.furrowToRidgeRatio = v.getFloat64(a + 64, true);
  o.halfHeightM = v.getFloat64(a + 72, true);
  o.patchiness01 = v.getFloat64(a + 80, true);
  o.detailM = v.getFloat64(a + 88, true);
  return o;
}

function readBarkShapeAt(v, a) {
  const o = {};
  o.twistDeg = v.getFloat64(a, true);
  o.ridgeInterlace01 = v.getFloat64(a + 8, true);
  o.ridgeBreak01 = v.getFloat64(a + 16, true);
  o.furrowToRidgeRatio = v.getFloat64(a + 24, true);
  o.ridgeFlat01 = v.getFloat64(a + 32, true);
  o.plateAspectRatio = v.getFloat64(a + 40, true);
  o.crackDepth01 = v.getFloat64(a + 48, true);
  o.lenticelLengthRatio = v.getFloat64(a + 56, true);
  o.lenticelSpacingRatio = v.getFloat64(a + 64, true);
  o.peelCurl01 = v.getFloat64(a + 72, true);
  o.peelShare01 = v.getFloat64(a + 80, true);
  o.irregularity01 = v.getFloat64(a + 88, true);
  o.crackSpacingRatio = v.getFloat64(a + 96, true);
  o.measures = readBarkMeasuresAt(v, a + 104);
  return o;
}

function readBarkMeasuresAt(v, a) {
  const o = {};
  o.unitWidthRatio = v.getFloat64(a, true);
  o.unitLengthRatio = v.getFloat64(a + 8, true);
  o.blockWidthRatio = v.getFloat64(a + 16, true);
  o.blockLengthRatio = v.getFloat64(a + 24, true);
  o.crossCrackDepth01 = v.getFloat64(a + 32, true);
  o.crossCrackHalfWidthRatio = v.getFloat64(a + 40, true);
  o.fissureSpacingRatio = v.getFloat64(a + 48, true);
  o.fissureLengthRatio = v.getFloat64(a + 56, true);
  o.fissureDepth01 = v.getFloat64(a + 64, true);
  o.lensWidthRatio = v.getFloat64(a + 72, true);
  o.lensLengthRatio = v.getFloat64(a + 80, true);
  o.layerCount = v.getFloat64(a + 88, true);
  o.flakeLift01 = v.getFloat64(a + 96, true);
  o.strandWidthRatio = v.getFloat64(a + 104, true);
  o.heightSpread01 = v.getFloat64(a + 112, true);
  o.toneSpread01 = v.getFloat64(a + 120, true);
  o.lenticelShare01 = v.getFloat64(a + 128, true);
  o.smallLenticelRatio = v.getFloat64(a + 136, true);
  o.smallLenticelShare01 = v.getFloat64(a + 144, true);
  o.shedShare01 = v.getFloat64(a + 152, true);
  o.curlReach01 = v.getFloat64(a + 160, true);
  o.ringScarWidthRatio = v.getFloat64(a + 168, true);
  o.parastichyLeanRatio = v.getFloat64(a + 176, true);
  o.weatheringWidthRatio = v.getFloat64(a + 184, true);
  o.weatheringLengthRatio = v.getFloat64(a + 192, true);
  return o;
}

function readBarkTextureAt(v, a) {
  const o = {};
  o.normal = v.getUint32(a, true);
  o.detail = v.getUint32(a + 4, true);
  o.tileM = fixed(v, a + 8, 2, 8, (v, a) => v.getFloat64(a, true));
  return o;
}

function readOuterBarkAt(v, a) {
  const o = {};
  o.color = fixed(v, a, 3, 8, (v, a) => v.getFloat64(a, true));
  return o;
}

function readYoungBarkAt(v, a) {
  const o = {};
  o.toRadiusM = v.getFloat64(a, true);
  o.color = fixed(v, a + 8, 3, 8, (v, a) => v.getFloat64(a, true));
  o.bandFromRatio = v.getFloat64(a + 32, true);
  o.bandToRatio = v.getFloat64(a + 40, true);
  return o;
}

function readOldBarkAt(v, a) {
  const o = {};
  o.pattern = BarkPatternNames[v.getUint8(a)];
  o.fromRadiusM = v.getFloat64(a + 8, true);
  o.color = fixed(v, a + 16, 3, 8, (v, a) => v.getFloat64(a, true));
  let x;
  x = offset(v, a + 40, readBarkTextureAt);
  if (x !== null) o.texture = x;
  o.shape = readBarkShapeAt(v, a + 48);
  o.bandFromRatio = v.getFloat64(a + 352, true);
  o.bandToRatio = v.getFloat64(a + 360, true);
  o.bandRaggedRatio = v.getFloat64(a + 368, true);
  o.bandRaggedSizeRatio = v.getFloat64(a + 376, true);
  return o;
}

function readMaterialExtensionsAt(v, a) {
  const o = {};
  let x;
  x = offset(v, a, readDiffuseTransmissionAt);
  if (x !== null) o.KHR_materials_diffuse_transmission = x;
  x = offset(v, a + 4, readSheenAt);
  if (x !== null) o.KHR_materials_sheen = x;
  x = offset(v, a + 8, readClearcoatAt);
  if (x !== null) o.KHR_materials_clearcoat = x;
  return o;
}

function readDiffuseTransmissionAt(v, a) {
  const o = {};
  o.diffuseTransmissionFactor = v.getFloat64(a, true);
  o.diffuseTransmissionColorFactor = fixed(v, a + 8, 3, 8, (v, a) => v.getFloat64(a, true));
  let x;
  x = offset(v, a + 32, readTextureInfoAt);
  if (x !== null) o.diffuseTransmissionTexture = x;
  return o;
}

function readSheenAt(v, a) {
  const o = {};
  o.sheenColorFactor = fixed(v, a, 3, 8, (v, a) => v.getFloat64(a, true));
  o.sheenRoughnessFactor = v.getFloat64(a + 24, true);
  return o;
}

function readClearcoatAt(v, a) {
  const o = {};
  o.clearcoatFactor = v.getFloat64(a, true);
  o.clearcoatRoughnessFactor = v.getFloat64(a + 8, true);
  let x;
  x = offset(v, a + 16, readTextureInfoAt);
  if (x !== null) o.clearcoatTexture = x;
  return o;
}

function readColliderAt(v, a) {
  const o = {};
  o.type = ColliderTypeNames[v.getUint8(a)];
  o.radius = v.getFloat64(a + 8, true);
  o.height = v.getFloat64(a + 16, true);
  return o;
}

function readPlantStatsAt(v, a) {
  const o = {};
  o.triangles = v.getUint32(a, true);
  o.branches = v.getUint32(a + 4, true);
  o.leaves = v.getUint32(a + 8, true);
  return o;
}

function readBladeShapeAt(v, a) {
  const o = {};
  o.peakPow = v.getFloat64(a, true);
  o.vFoldRad = v.getFloat64(a + 8, true);
  o.normalBias = v.getFloat64(a + 16, true);
  o.sag = v.getFloat64(a + 24, true);
  o.apexShape = v.getFloat64(a + 32, true);
  o.baseShape = v.getFloat64(a + 40, true);
  o.falcate = v.getFloat64(a + 48, true);
  o.lobes = v.getFloat64(a + 56, true);
  o.lobeDepth = v.getFloat64(a + 64, true);
  o.serration = v.getFloat64(a + 72, true);
  o.teeth = v.getFloat64(a + 80, true);
  o.ruffleRad = v.getFloat64(a + 88, true);
  o.bullate = v.getFloat64(a + 96, true);
  o.bullaeAlong = v.getFloat64(a + 104, true);
  o.bullaeAcross = v.getFloat64(a + 112, true);
  o.bendDeg = v.getFloat64(a + 120, true);
  o.variegation = v.getFloat64(a + 128, true);
  o.variegationColor = fixed(v, a + 136, 3, 8, (v, a) => v.getFloat64(a, true));
  o.coil = v.getFloat64(a + 160, true);
  o.gravity = v.getFloat64(a + 168, true);
  o.gravityDir = fixed(v, a + 176, 3, 8, (v, a) => v.getFloat64(a, true));
  o.up = fixed(v, a + 200, 3, 8, (v, a) => v.getFloat64(a, true));
  o.floor = v.getFloat64(a + 224, true);
  o.thickness = v.getFloat64(a + 232, true);
  o.abaxialColor = fixed(v, a + 240, 3, 8, (v, a) => v.getFloat64(a, true));
  let x;
  x = offset(v, a + 264, (v, a) => fixed(v, a, 3, 8, (v, a) => v.getFloat64(a, true)));
  if (x !== null) o.petioleColor = x;
  return o;
}

function readFrondShapeAt(v, a) {
  const o = {};
  o.pairs = v.getFloat64(a, true);
  o.bipinnate = v.getUint8(a + 8) !== 0;
  o.subPairs = v.getFloat64(a + 16, true);
  o.terminal = v.getUint8(a + 24) !== 0;
  o.pinnaLength = v.getFloat64(a + 32, true);
  o.pinnaExp = v.getFloat64(a + 40, true);
  o.angleDeg = v.getFloat64(a + 48, true);
  o.apexSweepDeg = v.getFloat64(a + 56, true);
  o.droopDeg = v.getFloat64(a + 64, true);
  o.circinateCoil = v.getFloat64(a + 72, true);
  o.rachisRadius = v.getFloat64(a + 80, true);
  o.rachisTip = v.getFloat64(a + 88, true);
  o.rachillaRadius = v.getFloat64(a + 96, true);
  o.aspect = v.getFloat64(a + 104, true);
  o.stipe = v.getFloat64(a + 112, true);
  o.segments = v.getFloat64(a + 120, true);
  o.stipeEnd = v.getFloat64(a + 128, true);
  o.stipeColor = fixed(v, a + 136, 3, 8, (v, a) => v.getFloat64(a, true));
  return o;
}

function readFrondOrganSetAt(v, a) {
  const o = {};
  o.kind = 'frond';
  o.material = 'leaves';
  o.years = v.getFloat64(a, true);
  o.blade = readBladeShapeAt(v, a + 8);
  o.frond = readFrondShapeAt(v, a + 280);
  o.blades = list(v, a + 440, 24, readFrondBladeAt);
  o.organCount = v.getUint32(a + 448, true);
  o.organs = typed(v, a + 452, Float32Array);
  o.drawCount = v.getUint32(a + 460, true);
  o.draws = typed(v, a + 464, Float32Array);
  return o;
}

function readFrondBladeAt(v, a) {
  const o = {};
  o.pinna = v.getInt32(a, true);
  o.side = v.getInt32(a + 4, true);
  o.sub = v.getInt32(a + 8, true);
  o.subSide = v.getInt32(a + 12, true);
  o.rows = v.getInt32(a + 16, true);
  o.cols = v.getInt32(a + 20, true);
  return o;
}

function readRecordedOrganSetAt(v, a) {
  const o = {};
  o.kind = 'recorded';
  o.material = OrganMaterialNames[v.getUint8(a)];
  o.years = v.getFloat64(a + 8, true);
  o.form = typed(v, a + 16, Uint8Array);
  return o;
}

function readLinearOrganSetAt(v, a) {
  const o = {};
  o.kind = 'linear';
  o.material = OrganMaterialNames[v.getUint8(a)];
  o.years = v.getFloat64(a + 8, true);
  o.mesh = readMeshStreamAt(v, a + 16);
  o.rate = typed(v, a + 132, Float32Array);
  return o;
}

function readBladeOrganSetAt(v, a) {
  const o = {};
  o.kind = 'blade';
  o.material = 'leaves';
  o.rows = v.getUint32(a, true);
  o.cols = v.getUint32(a + 4, true);
  o.years = v.getFloat64(a + 8, true);
  o.blade = readBladeShapeAt(v, a + 16);
  o.organCount = v.getUint32(a + 288, true);
  o.organs = typed(v, a + 292, Float32Array);
  return o;
}

function readPlantOutputAt(v, a) {
  const o = {};
  o.key = hash(v, a);
  o.supports = readSupportsAt(v, a + 8);
  o.age = v.getFloat64(a + 24, true);
  o.years = v.getFloat64(a + 32, true);
  o.tubes = readTubeSetAt(v, a + 40);
  let x;
  x = offset(v, a + 328, readWindRigAt);
  if (x !== null) o.windRig = x;
  o.instanceSets = list(v, a + 332, 224, readInstanceSetAt);
  o.organSets = list(v, a + 340, 8, (v, a) => union(v, a, OrganSetReaders));
  x = offset(v, a + 348, readGrowingMediumAt);
  if (x !== null) o.medium = x;
  o.season = v.getFloat64(a + 352, true);
  o.seasonKeys = fixed(v, a + 360, 4, 8, (v, a) => v.getFloat64(a, true));
  o.seasonChanges = list(v, a + 392, 16, (v, a) => fixed(v, a, 2, 8, (v, a) => v.getFloat64(a, true)));
  o.lightDir = fixed(v, a + 400, 3, 8, (v, a) => v.getFloat64(a, true));
  o.collider = readColliderAt(v, a + 424);
  x = (v.getUint32(a + 448, true) ? Array.from(typed(v, a + 448, Float64Array)) : null);
  if (x !== null) o.cropLoad = x;
  x = offset(v, a + 456, (v, a) => v.getFloat64(a, true));
  if (x !== null) o.cropMassKg = x;
  o.materials = readPlantMaterialsAt(v, a + 464);
  o.site = readSiteVigorAt(v, a + 904);
  o.bounds = readBoundsAt(v, a + 920);
  o.stats = readPlantStatsAt(v, a + 968);
  x = offset(v, a + 980, readMeshStreamAt);
  if (x !== null) o.organMesh = x;
  o.organMeshReproductiveFirstIndex = v.getUint32(a + 984, true);
  o.bladeFeatureDroppedM = v.getFloat64(a + 992, true);
  x = offset(v, a + 1000, readLitterMapAt);
  if (x !== null) o.litterMap = x;
  return o;
}

function readLitterMapAt(v, a) {
  const o = {};
  o.center = fixed(v, a, 3, 8, (v, a) => v.getFloat64(a, true));
  o.axisU = fixed(v, a + 24, 3, 8, (v, a) => v.getFloat64(a, true));
  o.axisV = fixed(v, a + 48, 3, 8, (v, a) => v.getFloat64(a, true));
  o.up = fixed(v, a + 72, 3, 8, (v, a) => v.getFloat64(a, true));
  o.texelM = v.getFloat64(a + 96, true);
  o.size = v.getUint32(a + 104, true);
  let x;
  x = offset(v, a + 108, readLitterLayerAt);
  if (x !== null) o.leaves = x;
  x = offset(v, a + 112, readLitterLayerAt);
  if (x !== null) o.fruit = x;
  return o;
}

function readLitterLayerAt(v, a) {
  const o = {};
  o.keyYears = Array.from(typed(v, a, Float64Array));
  o.firstYears = v.getFloat64(a + 8, true);
  o.coverage = typed(v, a + 16, Uint16Array);
  o.color = typed(v, a + 24, Uint8Array);
  o.albedoMax = v.getFloat64(a + 32, true);
  o.fallSeason = typed(v, a + 40, Uint8Array);
  o.seasonYears = v.getFloat64(a + 48, true);
  return o;
}

function readGrowingMediumAt(v, a) {
  const o = {};
  o.shape = MediumShapeNames[v.getUint8(a)];
  o.substrate = SubstrateNames[v.getUint8(a + 1)];
  o.center = fixed(v, a + 8, 3, 8, (v, a) => v.getFloat64(a, true));
  o.normal = fixed(v, a + 32, 3, 8, (v, a) => v.getFloat64(a, true));
  o.radiusM = v.getFloat64(a + 56, true);
  o.depthM = v.getFloat64(a + 64, true);
  o.color = fixed(v, a + 72, 3, 8, (v, a) => v.getFloat64(a, true));
  o.dryColor = fixed(v, a + 96, 3, 8, (v, a) => v.getFloat64(a, true));
  o.moisture01 = v.getFloat64(a + 120, true);
  o.wetDarkening01 = v.getFloat64(a + 128, true);
  o.grainSizeM = v.getFloat64(a + 136, true);
  o.roughness01 = v.getFloat64(a + 144, true);
  return o;
}

function readSupportsAt(v, a) {
  const o = {};
  o.capsules = list(v, a, 80, readSupportCapsuleAt);
  o.boxes = list(v, a + 8, 120, readSupportBoxAt);
  return o;
}

function readSupportCapsuleAt(v, a) {
  const o = {};
  o.start = fixed(v, a, 3, 8, (v, a) => v.getFloat64(a, true));
  o.end = fixed(v, a + 24, 3, 8, (v, a) => v.getFloat64(a, true));
  o.radius = v.getFloat64(a + 48, true);
  o.color = fixed(v, a + 56, 3, 8, (v, a) => v.getFloat64(a, true));
  return o;
}

function readSupportBoxAt(v, a) {
  const o = {};
  o.center = fixed(v, a, 3, 8, (v, a) => v.getFloat64(a, true));
  o.halfAxes = fixed(v, a + 24, 3, 24, (v, a) => fixed(v, a, 3, 8, (v, a) => v.getFloat64(a, true)));
  o.color = fixed(v, a + 96, 3, 8, (v, a) => v.getFloat64(a, true));
  return o;
}

function readSiteVigorAt(v, a) {
  const o = {};
  o.vigor = v.getFloat64(a, true);
  o.limitedBy = offset(v, a + 8, (v, a) => SiteLimitNames[v.getUint8(a)]);
  o.dead = v.getUint8(a + 12) !== 0;
  return o;
}
const OrganSetReaders = [readBladeOrganSetAt, readLinearOrganSetAt, readFrondOrganSetAt, readRecordedOrganSetAt];

export function readPlantResult(block) {
  const v = blockView(block);
  return readPlantResultAt(v, at(v, 4));
}

export function readPlantCacheKey(block) {
  const v = blockView(block);
  return readPlantCacheKeyAt(v, at(v, 4));
}

export function readCrown(block) {
  const v = blockView(block);
  return readCrownAt(v, at(v, 4));
}

export function readPlantMaterials(block) {
  const v = blockView(block);
  return readPlantMaterialsAt(v, at(v, 4));
}

export function readMeshStream(block) {
  const v = blockView(block);
  return readMeshStreamAt(v, at(v, 4));
}

export function readBladeOrganSet(block) {
  const v = blockView(block);
  return readBladeOrganSetAt(v, at(v, 4));
}

export function readSiteVigor(block) {
  const v = blockView(block);
  return readSiteVigorAt(v, at(v, 4));
}
