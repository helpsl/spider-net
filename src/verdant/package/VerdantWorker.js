// Verdant 0.6.0: src/VerdantWorker.js with the scripts it imports.
self.VERDANT_WASM_URL ??= new URL('verdant-core.wasm', self.location.href).href;
// ---- cpp/build/generated/js/VerdantConstants.js
// GENERATED from cpp/include/VerdantConstants.hpp by cpp/tools/GenerateConstants.mjs.
'use strict';

/** @type {any} */ (globalThis).VerdantConstants = Object.freeze({
  /** An op on the tape. A value is one op and what follows it: Number its number; String its offset and length in the characters; Array its element count, then the elements; Object its key count, then each key (a String's operands) and value; Numbers a count, then plain numbers (a number[]); Buffer a buffer's index; Concat a count of values, joined as JavaScript's String() writes them. */
  TapeOp: Object.freeze({
    Null: 0,
    False: 1,
    True: 2,
    Undefined: 3,
    Number: 4,
    String: 5,
    Array: 6,
    Object: 7,
    Numbers: 8,
    Buffer: 9,
    Concat: 10,
  }),
  /** A tape buffer's element type. */
  BufferType: Object.freeze({
    F32: 0,
    U8: 1,
    U16: 2,
    I16: 3,
    U32: 4,
    I8: 5,
    F64: 6,
  }),
  /** Why packed parameters were not read. */
  DecodeError: Object.freeze({
    None: 0,
    /** fewer numbers than the layout needs */
    Short: 1,
    /** packed for another set of parameters (the field hash differs) */
    Hash: 2,
    /** packed with another number of fields */
    Count: 3,
    /** a value out of its range */
    Value: 4,
    /** a per-order override of a field that doesn't exist */
    Field: 5,
  }),
  /** Floats per organ row: a BladeOrganSet's organs, and VerdantFormAxisPlace's rows. */
  ORGAN_STRIDE: 44,
  /** Floats per frond row: a FrondOrganSet's organs. */
  FROND_STRIDE: 40,
  /** Floats per placed frond (VerdantFormCrownPlace). */
  CROWN_PLACE_STRIDE: 20,
  /** An InstanceSet.timeline code's decoded time for code 0: there from before the year. */
  TIME_ALWAYS: -2,
  /** An InstanceSet.timeline code's decoded time for code 255: not decided (never, this year). */
  TIME_NEVER: 3,
  /** A fall or death time that never comes (fruit that never falls). */
  YEARS_NEVER: 1000000000,
});

// ---- src/VerdantParams.js
// Converts between the nested parameter structs (api/PlantParams.d.ts), which hosts use, and
// the core's flat parameters (DEFAULTS' keys plus perOrder), which ParamsPack.js packs.
//
// orders[k] is a sparse array inherited by the orders above; orders[0] is the flat form's own
// values, orders[k >= 1] is perOrder[k]. An unset lateral gravitropism is derived from order
// 0's, so it is not copied up. Plant-wide fields may only be set on orders[0].
//
// Struct values equal flat values except: enums are PascalCase ('branching_axes' <->
// 'BranchingAxes'), colours are linear RGB 0..1 (flat '#rrggbb' is sRGB), and bearsLeaves is
// 'Auto' | 'No' | 'Yes' (null, false, true).
'use strict';

(() => {
// Also the C++ core's defaults: cpp/tools/GenerateParams.mjs generates Params.hpp from these.
const DEFAULTS = {
  seed: 40921, gravity: 9.81, gravSenseHalfG: 0.1, gravimorphism: 0, gravimorphFloorG: 0.25, lightAz: 45, lightEl: 62, wind: 0.25,
  juvenileFoliageFraction: 0.15, supportMode: 'none', supportHeight: 2.0, supportOffset: 0.12, supportSpan: 2.0, supportWireSpacing: 0.3, supportWireStart: 0.6,
  // Renderer surface values per mesh part: roughness 0 mirror .. 1 matte, translucency 0..1
  woodRoughness: 0.85, leafRoughness: 0.55, leafTranslucency: 0.4, leafTwoSided: true, leafSubsurfaceColor: null,
  reproRoughness: 0.5, reproTranslucency: 0.3, reproSubsurfaceColor: '#f0d8b8',
  leafPubescence: 0, leafGlaucousness: 0, leafCuticleGloss: 0, reproBloom: 0, reproCuticleGloss: 0,
  supportRadius: 0.025, supportColor: '#8a7356', ontogenyAge: 1.0, yearsToMaturity: 1, foliageSeasons: 3,
  waterLevel: 0.0, buoyancy: 0.0, fluidCurrent: 0.0, substrateTilt: 0, groundSlope: 0, groundAspect: 0, rootMedium: 'soil',
  meristemLayout: 'branching_axes', habit: 'sympodial', phyllo: 'spiral',
  divAngle: 137.5, apical: 0.35, orders: 3, stemCount: 1, crownRadius: 0.16, stemRowLength: 0,
  basalSpread: 2, acrotony: 0.82, pipeExp: 2.25, shadeTol: 0.30, spaceComp: 0.75,
  crossSectionMode: 'circular', ribCount: 10, ribDepth: 0.0, stemChlorophyll: 0.0,
  caudexSwelling: 0.0, stemWaterStorage: 0.0, caudexPeak: 0.45, buttressCount: 0, buttressReach: 0.0,
  internodeConstriction: 0.0, nodalRingBulge: 0.0, aerialRootDensity: 0.0, lateralRootCount: -1, lateralRootLength: -1, lateralRootDipDeg: -1,
  vigorInSoil: 1, vigorInWaterCulture: 0.8, vigorInMist: 0.8, vigorBareRooted: 0,
  windFlagging: 0.0, dieback: 0.0,
  gravTrop: -0.30, sag: 0.25, photo: 0.45, auto: 0.30, torsion: 4,
  climbingMode: 'none', thigmoWeight: 0.0, climbContactGap: 0.06, circumnutationRadius: 0, selfSupportLength: 0, prostrate: 0.0,
  leafComplexity: 'simple', compoundOrder: 1, laminaAspect: 0.62, laminaPeak: 0.45,
  petioleRatio: 0.08, petioleThickness: 0, petioleInsertion: 0.0, laminaThickness: 0.0, laminaClosure: 0.0,
  marginSerration: 0.0, variegation: 0.0, abaxialColor: '#486a46',
  pinnaePairs: 8, bladeArch: 0.22, bladeVFold: 14, laminaCamber: 0.0, marginRuffle: 0.0,
  rosetteHeading: 0.0, leafDensity: 1.0, abscission: 1.0, season: 0.32, normalBias: 0.55,
  trunkHeight: 5.5, trunkRadius: 0.36, flare: 1.4, insertionAngle: 46, forkProb: 0.1596, leafSize: 0.45,
  inflorescenceType: 'none', inflPos: 'terminal', terminalOrgan: 'none',
  // Times as fractions of the year; fruitFallTime null = a quarter year after ripe.
  // season only selects what's drawn.
  bloomTime: 0.25, floweringTime: 0.06, ripeTime: 0.55, fruitFallTime: null, leafOutTime: 0.1, leafAutumnTime: 0.42, leafFallTime: 0.65, shootDieDownTime: null,
  petalCount: 5, petalLength: 0.074, corollaWhorls: 1, corollaFusion: 0.0, floralSymmetry: 'actinomorphic',
  spatheWrap: 0.0, petalColor: '#fae8ee',
  peduncleLen: 0.16, peduncleGrav: 0.45, scapeHeightRatio: null, scapeRadius: 0.012, scapeCount: null, whorlTiers: 4, unitsPerTier: 6, panicleClusterSize: 1,
  fruitAggregation: 'simple', fruitScale: 0.045, fruitElongation: 1.1, fruitDensity: 1000, fruitSet: 1, fruitPeak: 0.50,
  leafVariants: 4, leafOutlineJitter: 0, flowerVariants: 1, petalJitter: 0, fruitVariants: 1, fruitAsymmetry: 0,
  fruitTaper: 0.10, fruitPolarIndent: 0.0, fruitRibCount: 0, fruitRibDepth: 0.0,
  fruitFlatness: 0.0, fruitLoment: 0.0, fruitGrav: 0.50, fruitCurve: 0.0,
  fruitImmatureColor: '#3d8229', fruitMatureColor: '#dc2626', bractColor: '#5c152e',
  subterranean: 'none', tuberCount: 8, tuberStolonLength: 0.12, tuberDepth: 0.08, tuberLength: 0.08, tuberElongation: 1.3, tuberInitiation: 0.4, tuberColor: '#c8a868',
  debugMode: 0, showCollider: false, showLightDirection: false,
  // perOrder[k] overrides any key for order k and up. null = automatic (AUTO in cpp/src/Grower.cpp).
  perOrder: [], maxBranches: 240,
  // Twig clusters: subtrees whose axes total at most clusterSizeRatio of the main axis become
  // instances of clusterTemplates shapes, baked at the age rounded to clusterAgeStep. 0 = off.
  clusterSizeRatio: 0, clusterTemplates: 32, clusterAgeStep: 0.1,
  whorlCount: 4, whorlTwist: null, pairTwist: 90, rankJitter: 0.2 * 180 / Math.PI, azimuthJitter: 0.15 * 180 / Math.PI,
  insertionJitter: 10, lateralLengthMin: 0.75, lateralLengthMax: 1.15, forkLengthMin: 0.58, forkLengthMax: 0.78, forkCount: null, forkContinuesAxis: false,
  segsPerM: null, flexCompliance: null, nutationDegPerM: -1, nodeDeflectionDeg: 0, bendLimit: null, windFlagWeight: null,
  spawnStart: null, earlyShootStart: null, budBreakProb: null, lengthRatio: null, forkAngle: null,
  foliageStart: null, leafCluster: null, laminaSag: null, leafDroopDeg: 0, leafAngleJitterDeg: 0, bearsLeaves: null, internodeLength: null, nutationWavelength: null, minNodesPerAxis: 4,
  junctionCap: 0.88, tipTaper: 0.35, junctionBlend: 1.0, branchCollar: 0.0, knotSize: 0, burlDensity: 0, burlSize: 0.45, jointConstriction: 0.42, radiusSmoothing: 1.0, stemModulusGPa: 8, windRefSpeed: 6, tipRadiusFraction: null, gravTropOnset: 0,
  pinnaLengthFrac: null, pinnaTerminal: false, pinnaAngleDeg: 59.8, pinnaApexSweepDeg: 0, pinnaDroopDeg: 0, interjectedLeafletRatio: 0, circinateCoil: 0, rachisRadiusFrac: 0.008,
  rosetteYoungFraction: 0, rosetteDeadFraction: 0, crownDroopDeg: null, senescentColor: '#8a6b3d', stipeColor: '#6b5a3a',
  branchComplement: 1, complementSpreadDeg: 60, distichousPlane: 'random', lateralLengthTaper: 0.6,
  marginRuffleCycles: null, marginTeeth: null, laminaApexShape: 0, laminaBaseShape: 0, laminaTears: 0, cladodeWidth: 1.45, cladodeThickness: 0.42, cladodeProfile: 0, laminaHoles: 0, laminaHoleSize: 0.5, laminaHolePosition: 0.5, laminaTearDepth: 0.85, laminaTearDroop: 0.3, laminaTearGap: 0, laminaBendDeg: 0, inflHeightBias: null, skyLightFraction: 0, marginLobes: 0, marginLobeDepth: 0.5, padSinusDeg: null, corollaCup: 0, petalApexShape: 0, floatingLeafFraction: 0, rosetteInnerDeg: null, rosetteOuterDeg: null, unitArcDeg: 360, unitSplay: 0.86, unitAlong: 0.48, tendrilProb: 0, tendrilLength: 0.6, tendrilCoils: 4, nodeSheathLength: 0, nodeSheathExtent: 1, leafSheathLength: 0, sheathColor: '#b8a46a', midribRadius: 0, midribColor: null, furledLeaves: 0, deadLeafCollapse: 0, suckerCount: 0, suckerEmergence: 0.4, suckerInterval: 0.2, suckerSpacing: 2.2, suckerLeanDeg: 12, stolonCount: 0, stolonLength: 0.5, stolonEmergence: 0.3, stolonInterval: 0.1, stolonRadius: 0.002, stolonColor: '#9a5a44', pitcherHood: 0, pitcherWing: 0, pitcherLip: 0, aerialRootSpread: null, labellumScale: null, labellumColor: null, corollaTubeWidth: 1, fruitBluntness: null, petalCurl: 0, pitcherMouthSlope: 0, leafSizeApical: 1, inflHeightMin: 0,
  lightExtinction: 0.5, headLeaves: 0, headElongation: 1, headWrapDeg: 160, headPeel: 0.3, headBlanch: 0.6, pipeModel: 'leaf_area', woodAreaPerLeafArea: 0.0002, disusedPipesPerYear: 0.13,
  needlesPerM: 600, needleAngleDeg: 55, fascicleSize: 1, needleSegmentLength: 0.05,
  // Nilson's clumping index Omega (0-1): 1 = leaves spread at random; conifer shoots ~0.4-0.6.
  clumpingIndex: 1,
  shortShootFraction: 0, shortShootLeaves: 5, shortShootLengthFrac: 0.2, shortShootAngleDeg: 50, shortShootLeafAngleDeg: 60,
  spineCount: 5, spineSpreadDeg: 49.46, centralSpineCount: 0, centralSpineSpreadDeg: 20, centralSpineLength: 1.6,
  spineLengthJitter: 0.0, spineWidth: 0.067, areoleSize: 0.0,
  stipularSpineLength: 0, stipularSpineAngleDeg: 60, prickleDensity: 0, prickleLength: 0.006, prickleAngleDeg: 110, armatureColor: '#b8a98a',
  phenologySpread: 0.0, subPinnaePairs: 5, subunitCount: 22, rayCount: 12, rayWhorls: 1, rayWidthRatio: 1, rayInnerCupDeg: 72, capitulumRadius: null, rayLengthRatio: 2.2,
  palmateSpreadDeg: 65.89, maxInflorescences: null, flowersPerApex: 1, apexFlowerAngleDeg: 55, apexFlowerTiltDeg: 0, apexFlowerProb: 0.48,
  barkColor: '#573d2b', deadBarkColor: '#757066', stemGreenColor: '#387a38', velamenColor: '#9ead8f',
  leafSpringColor: '#479e38', leafSummerColor: '#29702b', leafAutumnColor: '#d1611c', variegationColor: '#dbe6a3',
  spineColor: '#d6cca8', centralSpineColor: '#6b5644', areoleColor: '#9a917f', calyxColor: '#387529', stalkColor: '#477a33',
  floralCenterColor: '#f2c72e', discColor: '#8c521a', rayColor: '#f5ad1f',
  spikeletColor: '#c7c28f', spikeletRipeColor: '#d9b870',
  camDist: 10.5, camTargetY: 3.1
};

// page-only keys, excluded from the plant key
const VIEW_ONLY = ['camDist', 'camTargetY', 'debugMode', 'showCollider', 'showLightDirection'];

// Keys whose flat value is order 0's; higher orders derive theirs unless perOrder sets them.
const LATERAL = {
  gravTrop: (c) => (c.gravTrop < -0.5 ? c.gravTrop * 0.95 : c.gravTrop * 0.45),
};
// Order k's values before the generator's AUTO rules fill nulls: the flat parameters,
// perOrder[0..k] on top, then LATERAL rules for keys perOrder leaves unset.
function orderSettings(cfg, k) {
  const c = { ...cfg }, set = new Set();
  for (let j = 0; j <= k; j++) {
    const o = (cfg.perOrder || [])[j];
    if (o) for (const key of Object.keys(o)) { c[key] = o[key]; set.add(key); }
  }
  if (k > 0) for (const key of Object.keys(LATERAL)) if (!set.has(key)) c[key] = LATERAL[key](cfg);
  // legacy keys (noiseAmp in rad/m) still load; a negative nutation means auto
  if (c.noiseAmp != null) c.nutationDegPerM = c.noiseAmp * 180 / Math.PI;
  if (c.noiseWavelength != null) c.nutationWavelength = c.noiseWavelength;
  if (c.nutationDegPerM != null && c.nutationDegPerM < 0) c.nutationDegPerM = null;
  return c;
}


// [flat key, struct path ('orders.' = per order), kind, 'plant' when read plant-wide]
// kinds: n number (or null: auto), b boolean, c colour, e:<enum> enum (ENUMS), t tri-state
const PARAM_TABLE = [
  ['seed', 'seed', 'n'],
  ['ontogenyAge', 'age01', 'n'],
  ['orders', 'orderCount', 'n'],
  ['maxBranches', 'maxAxes', 'n'],
  ['gravity', 'environment.gravityMps2', 'n'],
  ['gravSenseHalfG', 'environment.gravitySenseHalfG', 'n'],
  ['gravimorphism', 'environment.gravimorphism', 'n'],
  ['gravimorphFloorG', 'environment.gravimorphismFloorG', 'n'],
  ['lightAz', 'environment.lightAzimuthDeg', 'n'],
  ['lightEl', 'environment.lightElevationDeg', 'n'],
  ['season', 'environment.season01', 'n'],
  ['skyLightFraction', 'environment.skyLight01', 'n'],
  ['lightExtinction', 'environment.lightExtinctionK', 'n'],
  ['wind', 'environment.windStrength01', 'n'],
  ['windRefSpeed', 'environment.windSpeedAtFullMps', 'n'],
  ['waterLevel', 'environment.waterSurfaceHeightM', 'n'],
  ['fluidCurrent', 'environment.fluidCurrent01', 'n'],
  ['substrateTilt', 'environment.substrateTiltDeg', 'n'],
  ['groundSlope', 'environment.groundSlopeDeg', 'n'],
  ['groundAspect', 'environment.groundAspectDeg', 'n'],
  ['rootMedium', 'environment.rootMedium', 'e:VerdantRootMedium'],
  ['supportMode', 'environment.support.kind', 'e:VerdantSupportKind'],
  ['supportHeight', 'environment.support.heightM', 'n'],
  ['supportOffset', 'environment.support.offsetM', 'n'],
  ['supportSpan', 'environment.support.spanM', 'n'],
  ['supportWireSpacing', 'environment.support.wireSpacingM', 'n'],
  ['supportWireStart', 'environment.support.lowestWireM', 'n'],
  ['supportRadius', 'environment.support.postRadiusM', 'n'],
  ['supportColor', 'environment.support.color', 'c'],
  ['yearsToMaturity', 'growth.yearsToMaturity', 'n'],
  ['foliageSeasons', 'growth.foliageSeasons', 'n'],
  ['juvenileFoliageFraction', 'growth.juvenileFoliage01', 'n'],
  ['phenologySpread', 'growth.phenologySpread01', 'n'],
  ['bloomTime', 'growth.bloomTimeYears', 'n'],
  ['floweringTime', 'growth.floweringTimeYears', 'n'],
  ['ripeTime', 'growth.ripeTimeYears', 'n'],
  ['fruitFallTime', 'growth.fruitFallTimeYears', 'n'],
  ['leafOutTime', 'growth.leafOutTimeYears', 'n'],
  ['leafAutumnTime', 'growth.leafAutumnTimeYears', 'n'],
  ['leafFallTime', 'growth.leafFallTimeYears', 'n'],
  ['shootDieDownTime', 'growth.shootDieDownTimeYears', 'n'],
  ['meristemLayout', 'habit.meristemLayout', 'e:VerdantMeristemLayout'],
  ['stemCount', 'habit.basalStemCount', 'n'],
  ['crownRadius', 'habit.basalCrownRadiusM', 'n'],
  ['stemRowLength', 'habit.stemRowLengthM', 'n'],
  ['basalSpread', 'habit.basalSpreadAngleDeg', 'n'],
  ['prostrate', 'habit.prostrate01', 'n'],
  ['subterranean', 'habit.subterraneanOrgan', 'e:VerdantSubterraneanOrgan'],
  ['clusterSizeRatio', 'habit.clusterMaxSizeRatio', 'n'],
  ['clusterTemplates', 'habit.clusterTemplateCount', 'n'],
  ['clusterAgeStep', 'habit.clusterAgeStep01', 'n'],
  ['pipeModel', 'wood.pipeModel', 'e:VerdantPipeModel'],
  ['pipeExp', 'wood.pipeModelExponent', 'n'],
  ['woodAreaPerLeafArea', 'wood.woodAreaPerLeafArea', 'n'],
  ['disusedPipesPerYear', 'wood.disusedPipesPerYear', 'n'],
  ['flare', 'wood.rootFlareRatio', 'n'],
  ['caudexSwelling', 'wood.caudexSwelling', 'n'],
  ['stemWaterStorage', 'wood.stemWaterStorage01', 'n'],
  ['caudexPeak', 'wood.caudexPeakHeight01', 'n'],
  ['buttressCount', 'wood.buttressFlangeCount', 'n'],
  ['buttressReach', 'wood.buttressReachRatio', 'n'],
  ['ribCount', 'wood.ribCount', 'n'],
  ['ribDepth', 'wood.ribDepthRatio', 'n'],
  ['internodeConstriction', 'wood.internodeConstriction01', 'n'],
  ['nodalRingBulge', 'wood.nodalRingBulgeRatio', 'n'],
  ['junctionBlend', 'wood.junctionWeld', 'n'],
  ['branchCollar', 'wood.branchCollar01', 'n'],
  ['knotSize', 'wood.knotSizeRatio', 'n'],
  ['burlDensity', 'wood.burlsPerM', 'n'],
  ['burlSize', 'wood.burlSizeRatio', 'n'],
  ['jointConstriction', 'wood.jointConstriction01', 'n'],
  ['radiusSmoothing', 'wood.junctionRadiusSmoothing', 'n'],
  ['barkColor', 'wood.barkColor', 'c'],
  ['deadBarkColor', 'wood.deadBarkColor', 'c'],
  ['stemGreenColor', 'wood.greenStemColor', 'c'],
  ['aerialRootDensity', 'roots.aerialRootDensity', 'n'],
  ['lateralRootCount', 'roots.lateralRootCount', 'n'],
  ['lateralRootLength', 'roots.lateralRootLengthM', 'n'],
  ['lateralRootDipDeg', 'roots.lateralRootDipDeg', 'n'],
  ['vigorInSoil', 'roots.vigorInSoil01', 'n'],
  ['vigorInWaterCulture', 'roots.vigorInWaterCulture01', 'n'],
  ['vigorInMist', 'roots.vigorInMist01', 'n'],
  ['vigorBareRooted', 'roots.vigorBareRooted01', 'n'],
  ['aerialRootSpread', 'roots.aerialRootSpread01', 'n'],
  ['velamenColor', 'roots.velamenColor', 'c'],
  ['tuberCount', 'tubers.count', 'n'],
  ['tuberStolonLength', 'tubers.stolonLengthM', 'n'],
  ['tuberDepth', 'tubers.depthM', 'n'],
  ['tuberLength', 'tubers.lengthM', 'n'],
  ['tuberElongation', 'tubers.elongation', 'n'],
  ['tuberInitiation', 'tubers.initiation01', 'n'],
  ['tuberColor', 'tubers.skinColor', 'c'],
  ['rosetteHeading', 'rosette.heading01', 'n'],
  ['rosetteYoungFraction', 'rosette.emergingLeaves01', 'n'],
  ['rosetteDeadFraction', 'rosette.deadLeaves01', 'n'],
  ['rosetteInnerDeg', 'rosette.innerLeafAngleDeg', 'n'],
  ['rosetteOuterDeg', 'rosette.outerLeafAngleDeg', 'n'],
  ['crownDroopDeg', 'rosette.crownDroopDeg', 'n'],
  ['furledLeaves', 'rosette.furledLeaves', 'n'],
  ['deadLeafCollapse', 'rosette.deadLeafCollapse01', 'n'],
  ['suckerCount', 'rosette.suckerCount', 'n'],
  ['suckerEmergence', 'rosette.suckerEmergence01', 'n'],
  ['suckerInterval', 'rosette.suckerInterval01', 'n'],
  ['suckerSpacing', 'rosette.suckerSpacingRatio', 'n'],
  ['stolonCount', 'rosette.stolonCount', 'n'],
  ['stolonLength', 'rosette.stolonLengthM', 'n'],
  ['stolonEmergence', 'rosette.stolonEmergence01', 'n'],
  ['stolonInterval', 'rosette.stolonInterval01', 'n'],
  ['stolonRadius', 'rosette.stolonRadiusM', 'n'],
  ['stolonColor', 'rosette.stolonColor', 'c'],
  ['suckerLeanDeg', 'rosette.suckerLeanDeg', 'n'],
  ['floatingLeafFraction', 'rosette.floatingLeaves01', 'n'],
  ['headLeaves', 'rosette.headLeaves01', 'n'],
  ['headElongation', 'rosette.headElongation', 'n'],
  ['headWrapDeg', 'rosette.headWrapDeg', 'n'],
  ['headPeel', 'rosette.headPeel', 'n'],
  ['headBlanch', 'rosette.headBlanch01', 'n'],
  ['leafSheathLength', 'rosette.leafSheathRatio', 'n'],
  ['senescentColor', 'rosette.deadLeafColor', 'c'],
  ['inflorescenceType', 'inflorescence.layout', 'e:VerdantInflorescenceLayout'],
  ['inflPos', 'inflorescence.position', 'e:VerdantInflorescencePosition'],
  ['terminalOrgan', 'inflorescence.terminalOrgan', 'e:VerdantTerminalOrgan'],
  ['maxInflorescences', 'inflorescence.maxCount', 'n'],
  ['inflHeightBias', 'inflorescence.heightBias', 'n'],
  ['inflHeightMin', 'inflorescence.minHeight01', 'n'],
  ['peduncleLen', 'inflorescence.peduncleLengthM', 'n'],
  ['scapeHeightRatio', 'inflorescence.scapeHeightRatio', 'n'],
  ['scapeCount', 'inflorescence.scapeCount', 'n'],
  ['scapeRadius', 'inflorescence.scapeRadiusM', 'n'],
  ['peduncleGrav', 'inflorescence.peduncleGravitropism', 'n'],
  ['whorlTiers', 'inflorescence.tierCount', 'n'],
  ['unitsPerTier', 'inflorescence.unitsPerTier', 'n'],
  ['panicleClusterSize', 'inflorescence.flowersPerCluster', 'n'],
  ['unitArcDeg', 'inflorescence.unitArcDeg', 'n'],
  ['unitSplay', 'inflorescence.unitSplay01', 'n'],
  ['unitAlong', 'inflorescence.unitAlong', 'n'],
  ['flowersPerApex', 'inflorescence.flowersPerApex', 'n'],
  ['apexFlowerAngleDeg', 'inflorescence.apexFlowerAngleDeg', 'n'],
  ['apexFlowerTiltDeg', 'inflorescence.apexFlowerTiltDeg', 'n'],
  ['apexFlowerProb', 'inflorescence.apexFlowerProb01', 'n'],
  ['spatheWrap', 'inflorescence.spatheWrap01', 'n'],
  ['bractColor', 'inflorescence.bractColor', 'c'],
  ['stalkColor', 'inflorescence.stalkColor', 'c'],
  ['spikeletColor', 'inflorescence.spikeletColor', 'c'],
  ['spikeletRipeColor', 'inflorescence.spikeletRipeColor', 'c'],
  ['petalCount', 'flower.petalCount', 'n'],
  ['petalLength', 'flower.petalLengthM', 'n'],
  ['flowerVariants', 'flower.variantCount', 'n'],
  ['petalJitter', 'flower.petalJitter01', 'n'],
  ['corollaWhorls', 'flower.corollaWhorlCount', 'n'],
  ['corollaFusion', 'flower.corollaFusion01', 'n'],
  ['corollaCup', 'flower.corollaCup', 'n'],
  ['corollaTubeWidth', 'flower.corollaTubeWidthRatio', 'n'],
  ['floralSymmetry', 'flower.symmetry', 'e:VerdantFloralSymmetry'],
  ['labellumScale', 'flower.labellumRatio', 'n'],
  ['petalApexShape', 'flower.petalApexRoundness01', 'n'],
  ['petalCurl', 'flower.petalCurl01', 'n'],
  ['rayCount', 'flower.rayFloretCount', 'n'],
  ['rayWhorls', 'flower.rayWhorlCount', 'n'],
  ['rayWidthRatio', 'flower.rayWidthRatio', 'n'],
  ['rayInnerCupDeg', 'flower.rayInnerCupDeg', 'n'],
  ['capitulumRadius', 'flower.capitulumRadiusM', 'n'],
  ['rayLengthRatio', 'flower.rayLengthRatio', 'n'],
  ['petalColor', 'flower.petalColor', 'c'],
  ['labellumColor', 'flower.labellumColor', 'c'],
  ['calyxColor', 'flower.calyxColor', 'c'],
  ['floralCenterColor', 'flower.centerColor', 'c'],
  ['discColor', 'flower.discColor', 'c'],
  ['rayColor', 'flower.rayColor', 'c'],
  ['fruitAggregation', 'fruit.aggregation', 'e:VerdantPericarpAggregation'],
  ['subunitCount', 'fruit.subunitCount', 'n'],
  ['fruitScale', 'fruit.radiusM', 'n'],
  ['fruitElongation', 'fruit.elongation', 'n'],
  ['fruitDensity', 'fruit.densityKgPerM3', 'n'],
  ['fruitSet', 'fruit.setFraction01', 'n'],
  ['fruitVariants', 'fruit.variantCount', 'n'],
  ['fruitAsymmetry', 'fruit.asymmetry01', 'n'],
  ['woodRoughness', 'material.woodRoughness01', 'n'],
  ['leafRoughness', 'material.leafRoughness01', 'n'],
  ['leafTranslucency', 'material.leafTranslucency01', 'n'],
  ['leafTwoSided', 'material.leafTwoSided', 'b'],
  ['leafSubsurfaceColor', 'material.leafSubsurfaceColor', 'c'],
  ['reproRoughness', 'material.reproductiveRoughness01', 'n'],
  ['reproTranslucency', 'material.reproductiveTranslucency01', 'n'],
  ['reproSubsurfaceColor', 'material.reproductiveSubsurfaceColor', 'c'],
  ['leafPubescence', 'material.leafPubescence01', 'n'],
  ['leafGlaucousness', 'material.leafGlaucousness01', 'n'],
  ['leafCuticleGloss', 'material.leafCuticleGloss01', 'n'],
  ['reproBloom', 'material.reproductiveBloom01', 'n'],
  ['reproCuticleGloss', 'material.reproductiveCuticleGloss01', 'n'],
  ['fruitPeak', 'fruit.peakPos01', 'n'],
  ['fruitTaper', 'fruit.distalTaper01', 'n'],
  ['fruitBluntness', 'fruit.endBluntness01', 'n'],
  ['fruitPolarIndent', 'fruit.polarIndent01', 'n'],
  ['fruitRibCount', 'fruit.ribCount', 'n'],
  ['fruitRibDepth', 'fruit.ribDepth01', 'n'],
  ['fruitFlatness', 'fruit.flatness01', 'n'],
  ['fruitLoment', 'fruit.locularBulge01', 'n'],
  ['fruitGrav', 'fruit.gravitropism', 'n'],
  ['fruitCurve', 'fruit.curvature01', 'n'],
  ['fruitImmatureColor', 'fruit.immatureColor', 'c'],
  ['fruitMatureColor', 'fruit.matureColor', 'c'],
  ['trunkHeight', 'orders.lengthM', 'n', 'plant'],
  ['trunkRadius', 'orders.radiusScaleM', 'n', 'plant'],
  ['tipRadiusFraction', 'orders.tipRadiusRatio', 'n'],
  ['habit', 'orders.branchingHabit', 'e:VerdantBranchingHabit'],
  ['apical', 'orders.apicalDominance01', 'n'],
  ['acrotony', 'orders.acrotony01', 'n'],
  ['crossSectionMode', 'orders.crossSection', 'e:VerdantCrossSection', 'plant'],
  ['stemChlorophyll', 'orders.stemChlorophyll01', 'n'],
  ['dieback', 'orders.dieback01', 'n'],
  ['shadeTol', 'orders.shadeTolerance01', 'n'],
  ['spaceComp', 'orders.spaceCompetition', 'n'],
  ['windFlagging', 'orders.windFlagging01', 'n'],
  ['windFlagWeight', 'orders.windFlagWeight', 'n'],
  ['buoyancy', 'orders.buoyancy', 'n'],
  ['lengthRatio', 'orders.lengthRatio', 'n'],
  ['lateralLengthMin', 'orders.lateralLengthJitterMin', 'n'],
  ['lateralLengthMax', 'orders.lateralLengthJitterMax', 'n'],
  ['lateralLengthTaper', 'orders.lateralLengthTaper', 'n'],
  ['internodeLength', 'orders.internodeLengthM', 'n'],
  ['minNodesPerAxis', 'orders.minNodesPerAxis', 'n'],
  ['spawnStart', 'orders.branchingStart01', 'n'],
  ['earlyShootStart', 'orders.earlyShootStart01', 'n'],
  ['budBreakProb', 'orders.budBreakProb01', 'n'],
  ['branchComplement', 'orders.shootsPerBud', 'n'],
  ['complementSpreadDeg', 'orders.shootsPerBudSpreadDeg', 'n'],
  ['insertionAngle', 'orders.insertionAngleDeg', 'n'],
  ['insertionJitter', 'orders.insertionAngleJitterDeg', 'n'],
  ['phyllo', 'orders.phyllotaxis', 'e:VerdantPhyllotaxis'],
  ['divAngle', 'orders.divergenceAngleDeg', 'n'],
  ['whorlCount', 'orders.whorlCount', 'n'],
  ['whorlTwist', 'orders.whorlTwistDeg', 'n'],
  ['pairTwist', 'orders.pairTwistDeg', 'n'],
  ['rankJitter', 'orders.rankJitterDeg', 'n'],
  ['azimuthJitter', 'orders.azimuthJitterDeg', 'n'],
  ['distichousPlane', 'orders.distichousPlane', 'e:VerdantDistichousPlane'],
  ['forkProb', 'orders.bifurcationProb01', 'n'],
  ['forkAngle', 'orders.forkAngleDeg', 'n'],
  ['forkCount', 'orders.forkShootCount', 'n'],
  ['forkContinuesAxis', 'orders.forkContinuesAxis', 'b'],
  ['forkLengthMin', 'orders.forkLengthRatioMin', 'n'],
  ['forkLengthMax', 'orders.forkLengthRatioMax', 'n'],
  ['nodeDeflectionDeg', 'orders.nodeDeflectionDeg', 'n'],
  ['torsion', 'orders.torsionDegPerM', 'n'],
  ['nutationDegPerM', 'orders.nutationDegPerM', 'n'],
  ['nutationWavelength', 'orders.nutationWavelengthM', 'n'],
  ['segsPerM', 'orders.segmentsPerM', 'n'],
  ['junctionCap', 'orders.junctionCap01', 'n'],
  ['tipTaper', 'orders.tipTaper01', 'n'],
  ['gravTrop', 'orders.tropism.gravitropism', 'n'],
  ['gravTropOnset', 'orders.tropism.gravitropismOnset', 'n'],
  ['photo', 'orders.tropism.phototropism', 'n'],
  ['auto', 'orders.tropism.autotropism01', 'n'],
  ['sag', 'orders.tropism.selfWeightSag', 'n'],
  ['flexCompliance', 'orders.tropism.flexuralCompliance', 'n'],
  ['bendLimit', 'orders.tropism.bendLimit', 'n'],
  ['stemModulusGPa', 'orders.tropism.stemModulusGpa', 'n'],
  ['climbingMode', 'orders.climbing.mode', 'e:VerdantClimbingMode'],
  ['thigmoWeight', 'orders.climbing.thigmotropism', 'n'],
  ['climbContactGap', 'orders.climbing.contactGapM', 'n'],
  ['circumnutationRadius', 'orders.climbing.circumnutationRadiusM', 'n'],
  ['selfSupportLength', 'orders.climbing.selfSupportLengthM', 'n'],
  ['tendrilProb', 'orders.climbing.tendrilProb01', 'n'],
  ['tendrilLength', 'orders.climbing.tendrilLengthRatio', 'n'],
  ['tendrilCoils', 'orders.climbing.tendrilCoilTurns', 'n'],
  ['bearsLeaves', 'orders.leaf.bearsLeaves', 't'],
  ['foliageStart', 'orders.leaf.foliageStart01', 'n'],
  ['leafCluster', 'orders.leaf.leavesPerCluster', 'n'],
  ['leafDensity', 'orders.leaf.leafDensity', 'n'],
  ['leafSize', 'orders.leaf.sizeM', 'n'],
  ['leafSizeApical', 'orders.leaf.sizeAtTipRatio', 'n'],
  ['leafComplexity', 'orders.leaf.complexity', 'e:VerdantLeafComplexity'],
  ['compoundOrder', 'orders.leaf.compoundOrder', 'n'],
  ['laminaAspect', 'orders.leaf.laminaAspect', 'n'],
  ['laminaPeak', 'orders.leaf.laminaPeakPos01', 'n'],
  ['laminaApexShape', 'orders.leaf.laminaApexRoundness01', 'n'],
  ['laminaBaseShape', 'orders.leaf.laminaBaseRoundness01', 'n'],
  ['laminaThickness', 'orders.leaf.laminaThicknessM', 'n'],
  ['laminaClosure', 'orders.leaf.laminaClosure01', 'n'],
  ['laminaCamber', 'orders.leaf.laminaCamber', 'n'],
  ['laminaBendDeg', 'orders.leaf.laminaBendDeg', 'n'],
  ['bladeArch', 'orders.leaf.bladeArch', 'n', 'plant'],
  ['bladeVFold', 'orders.leaf.bladeVFoldDeg', 'n'],
  ['petioleRatio', 'orders.leaf.petioleLengthRatio', 'n'],
  ['petioleThickness', 'orders.leaf.petioleThicknessRatio', 'n'],
  ['petioleInsertion', 'orders.leaf.petioleInsertion01', 'n'],
  ['marginSerration', 'orders.leaf.marginSerration01', 'n'],
  ['marginTeeth', 'orders.leaf.marginToothCount', 'n'],
  ['marginRuffle', 'orders.leaf.marginRuffle01', 'n'],
  ['marginRuffleCycles', 'orders.leaf.marginRuffleWaves', 'n'],
  ['marginLobes', 'orders.leaf.marginLobeCount', 'n'],
  ['marginLobeDepth', 'orders.leaf.marginLobeDepth01', 'n'],
  ['leafVariants', 'orders.leaf.variantCount', 'n'],
  ['leafOutlineJitter', 'orders.leaf.outlineJitter01', 'n'],
  ['laminaHoles', 'orders.leaf.holeCount', 'n'],
  ['laminaHoleSize', 'orders.leaf.holeSize01', 'n'],
  ['laminaHolePosition', 'orders.leaf.holePos01', 'n'],
  ['laminaTears', 'orders.leaf.tearCount', 'n'],
  ['laminaTearDepth', 'orders.leaf.tearDepth01', 'n'],
  ['laminaTearDroop', 'orders.leaf.tearDroop01', 'n'],
  ['laminaTearGap', 'orders.leaf.tearGap01', 'n'],
  ['midribRadius', 'orders.leaf.midribRadiusRatio', 'n'],
  ['laminaSag', 'orders.leaf.laminaSag', 'n'],
  ['leafDroopDeg', 'orders.leaf.droopDeg', 'n'],
  ['leafAngleJitterDeg', 'orders.leaf.angleJitterDeg', 'n'],
  ['normalBias', 'orders.leaf.normalUpBias01', 'n'],
  ['abscission', 'orders.leaf.abscission01', 'n'],
  ['clumpingIndex', 'orders.leaf.clumpingIndex01', 'n'],
  ['variegation', 'orders.leaf.variegation01', 'n'],
  ['pinnaePairs', 'orders.leaf.pinnaPairCount', 'n'],
  ['subPinnaePairs', 'orders.leaf.subPinnaPairCount', 'n'],
  ['pinnaLengthFrac', 'orders.leaf.pinnaLengthRatio', 'n'],
  ['pinnaTerminal', 'orders.leaf.terminalLeaflet', 'b'],
  ['pinnaAngleDeg', 'orders.leaf.pinnaAngleDeg', 'n'],
  ['pinnaApexSweepDeg', 'orders.leaf.pinnaApexSweepDeg', 'n'],
  ['pinnaDroopDeg', 'orders.leaf.pinnaDroopDeg', 'n'],
  ['interjectedLeafletRatio', 'orders.leaf.interjectedLeafletRatio', 'n'],
  ['palmateSpreadDeg', 'orders.leaf.palmateHalfSpreadDeg', 'n'],
  ['circinateCoil', 'orders.leaf.circinateCoil', 'n'],
  ['rachisRadiusFrac', 'orders.leaf.rachisRadiusRatio', 'n'],
  ['cladodeWidth', 'orders.leaf.cladodeWidthRatio', 'n', 'plant'],
  ['cladodeThickness', 'orders.leaf.cladodeThicknessRatio', 'n', 'plant'],
  ['cladodeProfile', 'orders.leaf.cladodeOvalProfile01', 'n', 'plant'],
  ['padSinusDeg', 'orders.leaf.padSinusDeg', 'n'],
  ['pitcherHood', 'orders.leaf.pitcherHoodRatio', 'n'],
  ['pitcherWing', 'orders.leaf.pitcherWingRatio', 'n'],
  ['pitcherLip', 'orders.leaf.pitcherLipRatio', 'n'],
  ['pitcherMouthSlope', 'orders.leaf.pitcherMouthSlopeRatio', 'n'],
  ['nodeSheathLength', 'orders.leaf.nodeSheathRatio', 'n'],
  ['nodeSheathExtent', 'orders.leaf.nodeSheathExtent01', 'n'],
  ['abaxialColor', 'orders.leaf.abaxialColor', 'c'],
  ['leafSpringColor', 'orders.leaf.springColor', 'c', 'plant'],
  ['leafSummerColor', 'orders.leaf.summerColor', 'c', 'plant'],
  ['leafAutumnColor', 'orders.leaf.autumnColor', 'c'],
  ['variegationColor', 'orders.leaf.variegationColor', 'c'],
  ['sheathColor', 'orders.leaf.sheathColor', 'c', 'plant'],
  ['stipeColor', 'orders.leaf.stipeColor', 'c'],
  ['midribColor', 'orders.leaf.midribColor', 'c'],
  ['needlesPerM', 'orders.needles.perM', 'n'],
  ['needleAngleDeg', 'orders.needles.angleDeg', 'n'],
  ['fascicleSize', 'orders.needles.perFascicle', 'n'],
  ['needleSegmentLength', 'orders.needles.segmentLengthM', 'n'],
  ['shortShootFraction', 'orders.shortShoots.share01', 'n'],
  ['shortShootLeaves', 'orders.shortShoots.leafCount', 'n'],
  ['shortShootLengthFrac', 'orders.shortShoots.lengthRatio', 'n'],
  ['shortShootAngleDeg', 'orders.shortShoots.angleDeg', 'n'],
  ['shortShootLeafAngleDeg', 'orders.shortShoots.leafSpreadDeg', 'n'],
  ['spineCount', 'orders.spines.radialCount', 'n'],
  ['spineSpreadDeg', 'orders.spines.radialSpreadDeg', 'n'],
  ['centralSpineCount', 'orders.spines.centralCount', 'n'],
  ['centralSpineSpreadDeg', 'orders.spines.centralSpreadDeg', 'n'],
  ['centralSpineLength', 'orders.spines.centralLengthRatio', 'n'],
  ['spineLengthJitter', 'orders.spines.lengthJitter01', 'n'],
  ['spineWidth', 'orders.spines.baseWidthRatio', 'n'],
  ['areoleSize', 'orders.spines.areoleRatio', 'n'],
  ['spineColor', 'orders.spines.radialColor', 'c'],
  ['centralSpineColor', 'orders.spines.centralColor', 'c'],
  ['areoleColor', 'orders.spines.areoleColor', 'c'],
  ['stipularSpineLength', 'orders.armature.stipularSpineLengthM', 'n'],
  ['stipularSpineAngleDeg', 'orders.armature.stipularSpineAngleDeg', 'n'],
  ['prickleDensity', 'orders.armature.pricklesPerM', 'n'],
  ['prickleLength', 'orders.armature.prickleLengthM', 'n'],
  ['prickleAngleDeg', 'orders.armature.prickleAngleDeg', 'n'],
  ['armatureColor', 'orders.armature.color', 'c'],];

const ENUMS = {
  VerdantBranchingHabit: ['Monopodial', 'Sympodial', 'Dichotomous'],
  VerdantClimbingMode: ['None', 'Twining', 'AdventitiousCling', 'Tied'],
  VerdantCrossSection: ['Circular', 'Ribbed', 'CladodeFlat'],
  VerdantDistichousPlane: ['Random', 'Horizontal'],
  VerdantFloralSymmetry: ['Actinomorphic', 'Zygomorphic'],
  VerdantInflorescenceLayout: ['None', 'Solitary', 'Raceme', 'TieredWhorl', 'Panicle', 'Umbel', 'Capitulum', 'Strobilus'],
  VerdantInflorescencePosition: ['Terminal', 'Axillary', 'Cauliflorous'],
  VerdantLeafComplexity: ['Simple', 'Pinnate', 'Palmate', 'Needle', 'SpineCluster'],
  VerdantMeristemLayout: ['BranchingAxes', 'BasalRosette', 'ApicalRosette', 'CaespitoseTussock'],
  VerdantPericarpAggregation: ['Simple', 'PackedDrupelets'],
  VerdantPhyllotaxis: ['Spiral', 'Distichous', 'Decussate', 'Whorled'],
  VerdantPipeModel: ['Tips', 'LeafArea'],
  VerdantRootMedium: ['Soil', 'WaterCulture', 'Mist', 'None'],
  VerdantSubterraneanOrgan: ['None', 'Taproot', 'StolonTubers'],
  VerdantSupportKind: ['None', 'Stake', 'Trellis', 'Mesh', 'Pergola', 'Pillar', 'Wall', 'Pod'],
  VerdantTerminalOrgan: ['None', 'BractBud', 'VegetativeCrown'],
};

// Page state, not plant parameters: presets carry the camera framing as `view`
const VIEW_KEYS = { camDist: 'distanceM', camTargetY: 'targetHeightM' };
const PAGE_KEYS = ['debugMode', 'showCollider', 'showLightDirection'];

const paramRows = new Map(PARAM_TABLE.map(([flat, path, kindName, wide]) => [flat, { flat, path, kind: kindName.split(':')[0], members: ENUMS[kindName.split(':')[1]], wide: wide === 'plant',
  order: path.startsWith('orders.'), parts: (path.startsWith('orders.') ? path.slice(7) : path).split('.') }]));
const rowByPath = new Map([...paramRows.values()].map((r) => [(r.order ? 'orders.' : '') + r.parts.join('.'), r]));

function srgbToLinear(c) { return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
function linearToSrgb(c) { return c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055; }
function hexToRgb(hex) {
  const h = /^#([0-9a-fA-F]{6})$/.exec(hex);
  if (!h) throw new Error('not a colour "#rrggbb": ' + JSON.stringify(hex));
  return [0, 2, 4].map((i) => srgbToLinear(parseInt(h[1].slice(i, i + 2), 16) / 255));
}
function rgbToHex(rgb) {
  if (!Array.isArray(rgb) || rgb.length !== 3 || !rgb.every((x) => typeof x === 'number' && isFinite(x))) throw new Error('not a colour [r, g, b]: ' + JSON.stringify(rgb));
  return '#' + rgb.map((x) => Math.round(Math.min(1, Math.max(0, linearToSrgb(x))) * 255).toString(16).padStart(2, '0')).join('');
}
const enumToPascal = (s) => s.replace(/(^|_)([a-z0-9])/g, (m, u, ch) => ch.toUpperCase());
const enumToFlat = (s) => s.replace(/(?!^)([A-Z])/g, '_$1').toLowerCase();

function toStructValue(row, v) {
  if (v === undefined) return undefined;
  switch (row.kind) {
    case 'c': return v === null ? null : hexToRgb(v);
    case 'e': {
      const name = typeof v === 'string' ? enumToPascal(v) : '';
      if (!row.members.includes(name)) throw new Error(row.flat + ': not a value of ' + row.members.join(', ') + ': ' + JSON.stringify(v));
      return name;
    }
    case 't': return v === null ? 'Auto' : v ? 'Yes' : 'No';
    default: return v;
  }
}
function toFlatValue(row, v, where) {
  switch (row.kind) {
    case 'c':
      if (v === null) return null;
      try { return rgbToHex(v); } catch (e) { throw new Error(where + ': ' + (e instanceof Error ? e.message : e)); }
    case 'e':
      if (!row.members.includes(v)) throw new Error(where + ': expected one of ' + row.members.join(', ') + ': ' + JSON.stringify(v));
      return enumToFlat(v);
    case 't':
      if (v !== 'Auto' && v !== 'No' && v !== 'Yes') throw new Error(where + ": expected 'Auto', 'No' or 'Yes': " + JSON.stringify(v));
      return v === 'Auto' ? null : v === 'Yes';
    case 'b': if (typeof v !== 'boolean') throw new Error(where + ': not true/false: ' + JSON.stringify(v)); return v;
    default: if (v !== null && typeof v !== 'number') throw new Error(where + ': not a number: ' + JSON.stringify(v)); return v;
  }
}

function setPath(obj, parts, v) {
  let o = obj;
  for (let i = 0; i < parts.length - 1; i++) o = o[parts[i]] || (o[parts[i]] = {});
  o[parts[parts.length - 1]] = v;
}
const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
// [dotted path, value] for every leaf
function leaves(obj, prefix, out) {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined) continue;
    const p = prefix ? prefix + '.' + k : k;
    if (isPlainObject(v)) leaves(v, p, out); else out.push([p, v]);
  }
  return out;
}

// A sparse flat form gives a sparse struct.
function flatToParams(flat) {
  const p = {};
  const orders = [];
  const order = (k) => orders[k] || (orders[k] = {});
  for (const [key, v] of Object.entries(flat)) {
    if (key === 'perOrder' || v === undefined) continue;
    if (key in VIEW_KEYS) { setPath(p, ['view', VIEW_KEYS[key]], v); continue; }
    if (PAGE_KEYS.includes(key)) continue;
    const row = paramRows.get(key);
    if (!row) throw new Error('unknown parameter: ' + key);
    if (row.order) setPath(order(0), row.parts, toStructValue(row, v)); else setPath(p, row.parts, toStructValue(row, v));
  }
  const po = flat.perOrder || [];
  po.forEach((o, k) => {
    if (!o) return;
    for (const [key, v] of Object.entries(o)) {
      const row = paramRows.get(key);
      if (!row) throw new Error('perOrder[' + k + ']: unknown parameter: ' + key);
      if (!row.order) throw new Error('perOrder[' + k + '].' + key + ': a plant-level parameter, not per order');
      setPath(order(k), row.parts, toStructValue(row, v));
    }
  });
  // A LATERAL key in perOrder[0] applies to every order, so order 1 must hold it explicitly;
  // left unset there, laterals would derive their own from order 0's.
  const o0 = po[0] || {}, o1 = po[1] || {};
  for (const key of Object.keys(LATERAL)) {
    if (key in o0 && !(key in o1)) { const row = paramRows.get(key); setPath(order(1), row.parts, toStructValue(row, o0[key])); }
  }
  if (orders.length) {
    for (let k = 0; k < orders.length; k++) if (!orders[k]) orders[k] = null;
    p.orders = orders;
  }
  return p;
}

// Removed and renamed fields, still refused, with what replaced them so an old saved plant's error says what to set.
const REMOVED_PATHS = {
  'growth.phenologyStage01': 'removed in API 5 (the plant is drawn at environment.season01, with its own dates: growth.bloomTimeYears, floweringTimeYears, ripeTimeYears, fruitFallTimeYears)',
  'flower.corollaCup01': 'renamed flower.corollaCup in API 24 (its range is 0 .. 1.5)'
};
// A sparse struct gives a sparse flat form. Throws on an unknown field, a wrongly typed value,
// or a plant-wide field set on an order above 0.
function paramsToFlat(params) {
  if (!isPlainObject(params)) throw new Error('parameters: not an object');
  const flat = {};
  for (const [path, v] of leaves(params, '', [])) {
    if (path.startsWith('orders') || path.startsWith('view.')) continue;
    const row = rowByPath.get(path);
    if (!row && REMOVED_PATHS[path]) throw new Error(path + ': ' + REMOVED_PATHS[path]);
    if (!row) throw new Error('unknown parameter: ' + path);
    flat[row.flat] = toFlatValue(row, v, path);
  }
  if (params.view) {
    for (const [k, name] of Object.entries(VIEW_KEYS)) if (params.view[name] !== undefined) flat[k] = params.view[name];
  }
  const orders = params.orders;
  if (orders !== undefined) {
    if (!Array.isArray(orders)) throw new Error('orders: not an array');
    const perOrder = [];
    orders.forEach((o, k) => {
      if (o == null) return;
      if (!isPlainObject(o)) throw new Error('orders[' + k + ']: not an object');
      const dst = k === 0 ? flat : (perOrder[k] = {});
      for (const [path, v] of leaves(o, '', [])) {
        const row = rowByPath.get('orders.' + path);
        if (!row) throw new Error('orders[' + k + '].' + path + ': unknown parameter');
        if (k > 0 && row.wide) throw new Error('orders[' + k + '].' + path + ': read for the whole plant; set it on orders[0]');
        dst[row.flat] = toFlatValue(row, v, 'orders[' + k + '].' + path);
      }
    });
    if (perOrder.length) { for (let k = 0; k < perOrder.length; k++) if (!perOrder[k]) perOrder[k] = null; flat.perOrder = perOrder; }
  }
  return flat;
}

// Plain objects merge field by field; arrays (colours) and values replace; orders merge
// index by index, orders[0] onto the base's orders[0].
function mergeParams(base, over) {
  if (over === undefined) return base;
  if (!isPlainObject(base) || !isPlainObject(over)) return over;
  const out = { ...base };
  for (const [k, v] of Object.entries(over)) {
    if (k === 'orders') {
      const bo = base.orders || [];
      if (!Array.isArray(v)) throw new Error('orders: not an array');
      const n = Math.max(bo.length, v.length), o = [];
      for (let i = 0; i < n; i++) o.push(i === 0 ? mergeParams(bo[0] || {}, v[0] == null ? undefined : v[0]) : (v[i] !== undefined ? v[i] : (bo[i] === undefined ? null : bo[i])));
      out.orders = o;
    } else out[k] = mergeParams(base[k], v);
  }
  return out;
}

const DEFAULT_PARAMS = flatToParams(DEFAULTS);
delete DEFAULT_PARAMS.view;

globalThis.VerdantParams = { DEFAULTS, DEFAULT_PARAMS, VIEW_ONLY, LATERAL, orderSettings, PARAM_ENUMS: ENUMS, paramsToFlat, flatToParams, mergeParams, hexToRgb, rgbToHex };
})();

// ---- src/VerdantPresets.js
// Example presets as struct paths (api/PlantParams.d.ts), each holding only what differs from
// DEFAULT_PARAMS; orders[k] values hold for order k and above. Colours are written as sRGB
// '#rrggbb', as a colour picker shows them.
'use strict';

const rgb = (hex) => globalThis.VerdantParams.hexToRgb(hex);

// {'environment.gravityMps2': 0, 'orders[1].leaf.sizeM': 0.2, ...} -> nested structs
function fromPaths(paths) {
  const p = {};
  for (const [key, v] of Object.entries(paths)) {
    const parts = key.split('.');
    let o = p;
    for (let i = 0; i < parts.length - 1; i++) {
      const m = /^orders\[(\d+)\]$/.exec(parts[i]);
      if (m) {
        const arr = o.orders || (o.orders = []), n = +m[1];
        while (arr.length <= n) arr.push(null);
        o = arr[n] || (arr[n] = {});
      } else o = o[parts[i]] || (o[parts[i]] = {});
    }
    o[parts[parts.length - 1]] = v;
  }
  return p;
}

const PRESET_PARAMS = {
  oak: fromPaths({
    'roots.vigorInWaterCulture01': 0.5, 'roots.vigorInMist01': 0.5,   // a woody plant out of soil: slow and small
    'habit.clusterMaxSizeRatio': 0.1,   // twig clusters where they pay
    'orders[0].leaf.outlineJitter01': 0.5,
    'wood.woodAreaPerLeafArea': 0.00012,   // a 100-year open-grown oak: 18 m, crown 24 m, trunk 83 cm
    'material.woodRoughness01': 0.9, 'material.leafRoughness01': 0.5, 'material.leafTranslucency01': 0.35,   // leathery leaves
    'growth.leafOutTimeYears': 0.16,   // oak leafs out late
    'wood.disusedPipesPerYear': 0.04,   // a 1.3 m trunk at 100 years under the fuller crown
    'seed': 40921, 'growth.yearsToMaturity': 100, 'growth.foliageSeasons': 1, 'orders[0].branchingHabit': 'Sympodial', 'orders[0].apicalDominance01': 0.32, 'orderCount': 6, 'maxAxes': 12000, 'orders[0].lengthM': 11, 'orders[0].radiusScaleM': 0.40,
    // Real leaf size (0.11 m) and count (~150k): six orders with internodes shortening
    // to 2.5 cm on the twigs, and 60% of the buds growing spurs of seven leaves; leaves
    // clumped on their shoots (clumpingIndex) so inner spurs keep their light. Lobed,
    // obovate leaves with a blunt tip on a very short petiole.
    'orders[0].leaf.sizeM': 0.11, 'orders[0].leaf.leafDensity': 1.2, 'orders[0].leaf.leavesPerCluster': 1, 'orders[0].shortShoots.share01': 0.6, 'orders[0].shortShoots.leafCount': 7, 'orders[0].leaf.clumpingIndex01': 0.6,
    'orders[0].leaf.marginLobeCount': 5, 'orders[0].leaf.marginLobeDepth01': 0.55, 'orders[0].leaf.laminaPeakPos01': 0.62, 'orders[0].leaf.laminaApexRoundness01': 0.6, 'orders[0].leaf.laminaAspect': 0.55, 'orders[0].leaf.petioleLengthRatio': 0.05,
    // Open-grown habit: heavy limbs spreading wide and crooked, a crown wider than tall
    'orders[0].insertionAngleDeg': 64, 'orders[0].tropism.gravitropism': -0.2,
    // enough bud break to fill the crown between the limbs (it was see-through)
    'orders[1].budBreakProb01': 0.35, 'orders[1].lengthRatio': 0.7, 'orders[1].nodeDeflectionDeg': 14,
    'orders[2].internodeLengthM': 0.1, 'orders[2].nodeDeflectionDeg': 12, 'orders[2].budBreakProb01': 0.3,
    'orders[3].internodeLengthM': 0.06, 'orders[3].lengthRatio': 0.5, 'orders[3].budBreakProb01': 0.5,
    'orders[4].internodeLengthM': 0.04, 'orders[4].lengthRatio': 0.45,
    'orders[5].internodeLengthM': 0.025, 'orders[5].lengthRatio': 0.4,
    'view.distanceM': 18.2, 'view.targetHeightM': 5.4,
  }),
  spruce: fromPaths({
    'roots.vigorInWaterCulture01': 0.5, 'roots.vigorInMist01': 0.5,   // a woody plant out of soil: slow and small
    'habit.clusterMaxSizeRatio': 0.06,   // twig clusters where they pay
    'fruit.variantCount': 3, 'fruit.asymmetry01': 0.25,
    // a 25-year Norway spruce: 10.5 m, crown 5.6 m, trunk 19 cm
    'inflorescence.maxCount': 150,   // a cone crop in the top of the crown
    'flower.petalLengthM': 0.038,
    'material.woodRoughness01': 0.9, 'material.leafRoughness01': 0.45, 'material.leafTranslucency01': 0.1, 'material.leafTwoSided': false, 'material.reproductiveRoughness01': 0.85, 'material.reproductiveTranslucency01': 0,   // needles are closed solids; woody cones
    'fruit.densityKgPerM3': 450,   // ripe cones, dry and open
    'seed': 71302, 'growth.yearsToMaturity': 25, 'growth.foliageSeasons': 7, 'orders[0].branchingHabit': 'Monopodial', 'orders[0].phyllotaxis': 'Whorled', 'orders[0].apicalDominance01': 0.92, 'orderCount': 5, 'orders[0].acrotony01': 0,
    'orders[0].tropism.gravitropism': -0.55, 'orders[0].tropism.selfWeightSag': 0.45, 'orders[0].tropism.phototropism': 0.25, 'orders[0].leaf.leafDensity': 1.65,
    'orders[0].leaf.abscission01': 0.0, 'environment.season01': 0.5, 'orders[0].lengthM': 10.5, 'orders[0].radiusScaleM': 0.30, 'orders[0].insertionAngleDeg': 78, 'orders[0].bifurcationProb01': 0.0304,
    // Tiered excurrent conifer: annual whorls of 5 limbs on the leader, lower limbs
    // longest (conical crown), flat sprays (distichous ranks in the horizontal
    // plane) of fine shoots (five orders, about 3M needles) bearing real needles
    // (1.8 cm, ~900/m of shoot).
    'orders[0].leaf.springColor': rgb('#2f5a3c'), 'orders[0].leaf.summerColor': rgb('#1f4430'),   // dark blue-green
    'orders[0].leaf.complexity': 'Needle', 'orders[0].leaf.sizeM': 0.018, 'orders[0].leaf.laminaAspect': 0.07, 'orders[0].needles.perM': 900, 'orders[0].needles.angleDeg': 55,
    // shaded inner shoots shed (stems shade only by the foliage they carry); needles
    // packed round their shoots shade at half their area
    'orders[0].shadeTolerance01': 0.6, 'orders[0].leaf.clumpingIndex01': 0.5, 'maxAxes': 30000, 'orders[0].lateralLengthTaper': 1.0, 'orders[0].branchingStart01': 0.04,
    'wood.disusedPipesPerYear': 0.05, 'orders[0].tipRadiusRatio': 0.0022,   // 1.3 mm end shoots: 20k tips keep a ~22 cm trunk
    'orders[0].internodeLengthM': 0.4, 'orders[0].whorlCount': 5, 'orders[0].budBreakProb01': 1.0, 'orders[0].lengthRatio': 0.42, 'orders[0].spaceCompetition': 0.2,
    // limbs leave the trunk sloping down (insertion 100 deg) and turn their tips up
    // (gravTrop -0.3), as spruce limbs do; no space
    // competition (the trunk's 0.2 lifted them 1 m, leaving a bare band above the skirt)
    // limbs bare on their inner third when mature; there the young tree's early
    // shoots grow and are shed (a dense young cone)
    'orders[1].branchingStart01': 0.35, 'orders[1].phyllotaxis': 'Distichous', 'orders[1].distichousPlane': 'Horizontal', 'orders[1].internodeLengthM': 0.06, 'orders[1].budBreakProb01': 1.0, 'orders[1].spaceCompetition': 0, 'orders[1].insertionAngleDeg': 100, 'orders[1].tropism.gravitropism': -0.3, 'orders[1].tropism.selfWeightSag': 0.4, 'orders[1].lengthRatio': 0.27, 'orders[1].lateralLengthTaper': 0.8, 'orders[1].leaf.bearsLeaves': 'Yes', 'orders[1].leaf.foliageStart01': 0.3,
    'orders[2].internodeLengthM': 0.035, 'orders[2].budBreakProb01': 0.8, 'orders[2].lengthRatio': 0.45, 'orders[2].leaf.bearsLeaves': 'Yes', 'orders[2].leaf.foliageStart01': 0,
    'orders[3].internodeLengthM': 0.02, 'orders[3].budBreakProb01': 0.6, 'orders[3].lengthRatio': 0.6, 'orders[3].leaf.bearsLeaves': 'Yes', 'orders[3].leaf.foliageStart01': 0,
    'orders[4].internodeLengthM': 0.015, 'orders[4].lengthRatio': 0.55, 'orders[4].leaf.bearsLeaves': 'Yes', 'orders[4].leaf.foliageStart01': 0,
    'inflorescence.layout': 'Strobilus', 'inflorescence.heightBias': 1, 'inflorescence.minHeight01': 0.6, 'growth.bloomTimeYears': 0.2, 'growth.ripeTimeYears': 0.55, 'fruit.aggregation': 'PackedDrupelets',
    'fruit.radiusM': 0.018, 'fruit.elongation': 3.6, 'fruit.distalTaper01': 0.35, 'fruit.endBluntness01': 0.7, 'fruit.gravitropism': 0.85,   // blunt cylindrical cones, 13 x 3.6 cm
    'fruit.immatureColor': rgb('#4c6632'), 'fruit.matureColor': rgb('#694022'), 'view.distanceM': 17.3, 'view.targetHeightM': 5.5,
  }),
  willow: fromPaths({
    'orders[0].leaf.outlineJitter01': 0.25,
    // a 12-year weeping willow: 11 m, trunk 38 cm
    'material.leafTranslucency01': 0.45,   // thin leaves
    'growth.leafOutTimeYears': 0.07,   // willow early
    'wood.disusedPipesPerYear': 0.35,   // about a 42 cm trunk at 12 years
    'seed': 19408, 'growth.yearsToMaturity': 12, 'growth.foliageSeasons': 1, 'orders[0].shortShoots.share01': 0.22, 'orders[0].branchingHabit': 'Sympodial', 'orders[0].apicalDominance01': 0.26, 'orderCount': 4, 'orders[0].acrotony01': 0.78, 'orders[0].shadeTolerance01': 0.9,
    'orders[0].tropism.gravitropism': -0.35, 'orders[0].tropism.selfWeightSag': 0.8, 'orders[0].tropism.phototropism': 0.22, 'orders[0].tropism.autotropism01': 0.14, 'orders[0].leaf.laminaAspect': 0.16, 'orders[0].leaf.bladeArch': 0.85,
    'orders[0].leaf.leafDensity': 1.55, 'orders[0].lengthM': 8, 'orders[0].radiusScaleM': 0.42, 'orders[0].insertionAngleDeg': 48, 'orders[0].bifurcationProb01': 0.1824,
    // Real leaves (11 cm, ~28k) on pendulous whips: the last order turns toward gravity
    // (gravTrop > 0) with no autotropism, phototropism or space competition to hold it up
    'orders[0].leaf.sizeM': 0.11, 'orders[0].leaf.leavesPerCluster': 1, 'maxAxes': 8000,
    // yellow-green, a veil of fine whips (2 mm) to near the ground, leaves hanging along them
    'orders[0].leaf.springColor': rgb('#9cbc4a'), 'orders[0].leaf.summerColor': rgb('#7ea23e'),
    'orders[1].internodeLengthM': 0.12, 'orders[1].budBreakProb01': 0.4,
    'orders[2].internodeLengthM': 0.035, 'orders[2].budBreakProb01': 0.45, 'orders[2].branchingStart01': 0.05,
    'orders[3].internodeLengthM': 0.02, 'orders[3].tropism.gravitropism': 10, 'orders[3].tropism.gravitropismOnset': 0.06, 'orders[3].tropism.autotropism01': 0, 'orders[3].tropism.phototropism': 0, 'orders[3].spaceCompetition': 0, 'orders[3].tropism.bendLimit': 4, 'orders[3].lengthRatio': 1.25, 'orders[3].nutationDegPerM': 3, 'orders[3].tipRadiusRatio': 0.004, 'orders[3].leaf.droopDeg': 35, 'orders[3].stemChlorophyll01': 0.7,
    'view.distanceM': 18.3, 'view.targetHeightM': 5.1,
  }),
  bush: fromPaths({
    'roots.vigorInWaterCulture01': 0.5, 'roots.vigorInMist01': 0.5,   // a woody plant out of soil: slow and small
    'habit.clusterMaxSizeRatio': 0.15,   // twig clusters where they pay
    'orders[0].leaf.outlineJitter01': 0.3, 'flower.variantCount': 3, 'flower.petalJitter01': 0.35, 'fruit.variantCount': 3, 'fruit.asymmetry01': 0.3,
    'inflorescence.maxCount': 600, 'fruit.setFraction01': 0.6,   // hundreds of flowers, most set berries
    'flower.petalLengthM': 0.009,   // flowers about 1.5 cm
    'fruit.densityKgPerM3': 1000,   // berries
    'wood.disusedPipesPerYear': 0.04, 'orders[0].tipRadiusRatio': 0.012, 'wood.woodAreaPerLeafArea': 0.0001,   // canes about 3 cm at the base
    'seed': 51204, 'growth.yearsToMaturity': 8, 'growth.foliageSeasons': 1, 'orders[0].branchingHabit': 'Sympodial', 'orders[0].apicalDominance01': 0.16, 'habit.basalStemCount': 8, 'habit.basalCrownRadiusM': 0.24,
    'habit.basalSpreadAngleDeg': 44, 'orders[0].acrotony01': 0.12, 'orders[0].shadeTolerance01': 0.55, 'orders[0].tropism.gravitropism': -0.15, 'orders[0].tropism.selfWeightSag': 0.55, 'orders[0].tropism.phototropism': 0.45,
    'orders[0].leaf.petioleLengthRatio': 0.14, 'orders[0].leaf.leafDensity': 1.55, 'orders[0].leaf.abscission01': 0.2, 'orders[0].lengthM': 1.65, 'orders[0].radiusScaleM': 0.06,
    // Real leaf size (7 cm) and count (~14k): a fourth order, short internodes, spurs
    'orders[0].leaf.sizeM': 0.07, 'orderCount': 4, 'maxAxes': 5000, 'orders[0].leaf.leavesPerCluster': 1, 'orders[0].shortShoots.share01': 0.4, 'orders[0].shortShoots.leafCount': 4,
    'orders[1].internodeLengthM': 0.06, 'orders[1].budBreakProb01': 0.3,
    'orders[2].internodeLengthM': 0.035,
    'orders[3].internodeLengthM': 0.025, 'orders[3].lengthRatio': 0.45,
    'inflorescence.layout': 'Solitary', 'environment.season01': 0.25, 'growth.bloomTimeYears': 0.2, 'growth.ripeTimeYears': 0.5, 'fruit.radiusM': 0.006,
    'view.distanceM': 4.5, 'view.targetHeightM': 0.95,
  }),
  fern: fromPaths({
    'material.leafRoughness01': 0.6, 'material.leafTranslucency01': 0.5,   // thin fronds
    'seed': 22911, 'habit.meristemLayout': 'BasalRosette', 'habit.basalStemCount': 1, 'habit.basalCrownRadiusM': 0.10, 'orders[0].tropism.gravitropism': -0.1,
    'orders[0].tropism.selfWeightSag': 0.25, 'orders[0].leaf.complexity': 'Pinnate', 'orders[0].leaf.leafDensity': 1.25, 'orders[0].leaf.abscission01': 0.0, 'environment.season01': 0.22,
    'orders[0].leaf.bladeVFoldDeg': 18, 'orders[0].leaf.sizeM': 1.2, 'view.distanceM': 3.6, 'view.targetHeightM': 0.68,
    // Fronds: a bare stipe for the lowest quarter, ~26 pairs of narrow lobed pinnae
    // swept toward the tip, arching outward
    'orders[0].leaf.petioleLengthRatio': 0.26, 'orders[0].leaf.pinnaPairCount': 26, 'orders[0].leaf.pinnaLengthRatio': 0.17, 'orders[0].leaf.laminaAspect': 0.17,
    'orders[0].leaf.marginSerration01': 0.45, 'orders[0].leaf.pinnaAngleDeg': 78, 'orders[0].leaf.pinnaApexSweepDeg': 30, 'orders[0].leaf.pinnaDroopDeg': 8,
    'orders[0].leaf.bladeArch': 0.55, 'orders[0].leaf.rachisRadiusRatio': 0.0035,
    // A crown of mixed ages: croziers in the centre, a few dead fronds outside
    'rosette.emergingLeaves01': 0.14, 'orders[0].leaf.circinateCoil': 7, 'rosette.deadLeaves01': 0.1,
  }),
  palm: fromPaths({
    'roots.vigorInWaterCulture01': 0.5, 'roots.vigorInMist01': 0.5,   // a woody plant out of soil: slow and small
    'flower.variantCount': 3, 'flower.petalJitter01': 0.2, 'fruit.variantCount': 3, 'fruit.asymmetry01': 0.3,
    'flower.petalLengthM': 0.009,   // small flowers, about 1.5 cm
    'material.leafCuticleGloss01': 0.3, 'material.woodRoughness01': 0.8, 'material.leafRoughness01': 0.4, 'material.leafTranslucency01': 0.3, 'material.reproductiveRoughness01': 0.6, 'material.reproductiveTranslucency01': 0,   // waxy fronds
    'fruit.densityKgPerM3': 400,   // husked coconuts float
    'seed': 88412, 'habit.meristemLayout': 'ApicalRosette', 'orders[0].branchingHabit': 'Monopodial', 'orders[0].apicalDominance01': 1.0, 'orderCount': 1, 'wood.pipeModel': 'Tips',
    'orders[0].tropism.gravitropism': -0.45, 'orders[0].tropism.selfWeightSag': 0.32, 'orders[0].tropism.phototropism': 0.4, 'orders[0].leaf.complexity': 'Pinnate', 'orders[0].leaf.laminaAspect': 0.1,
    'orders[0].leaf.pinnaPairCount': 46, 'orders[0].leaf.bladeArch': 1.15, 'orders[0].leaf.bladeVFoldDeg': 28, 'orders[0].leaf.leafDensity': 2.0, 'orders[0].leaf.abscission01': 0.0,
    // Fronds: a short petiole, many narrow pinnae drooping from the rachis
    'orders[0].leaf.petioleLengthRatio': 0.16, 'orders[0].leaf.pinnaLengthRatio': 0.2, 'orders[0].leaf.pinnaAngleDeg': 72, 'orders[0].leaf.pinnaApexSweepDeg': 25, 'orders[0].leaf.pinnaDroopDeg': 62,
    'orders[0].leaf.rachisRadiusRatio': 0.006,
    // a full crown: the spear leaf upright, old fronds hanging below the horizontal,
    // the oldest dead; a grey-brown trunk on a swollen bole
    'rosette.crownDroopDeg': 108, 'rosette.deadLeaves01': 0.1, 'wood.barkColor': rgb('#6f6455'), 'wood.rootFlareRatio': 1.7,
    'orders[0].lengthM': 5.8, 'orders[0].radiusScaleM': 0.24, 'orders[0].leaf.sizeM': 4.6, 'view.distanceM': 13.5, 'view.targetHeightM': 3.8,
    // Coconuts: clusters in the axils of the crown's leaves, hanging under the crown
    'inflorescence.layout': 'Panicle', 'inflorescence.position': 'Axillary', 'inflorescence.maxCount': 4, 'inflorescence.peduncleLengthM': 0.25, 'inflorescence.peduncleGravitropism': 0.3,
    'inflorescence.tierCount': 2, 'inflorescence.unitsPerTier': 4, 'fruit.radiusM': 0.11, 'fruit.elongation': 1.15, 'fruit.peakPos01': 0.5, 'fruit.distalTaper01': 0.05, 'fruit.gravitropism': 0.6,   // tight bunches
    'fruit.immatureColor': rgb('#6b8a2c'), 'fruit.matureColor': rgb('#8a6a34'), 'environment.season01': 0.7, 'growth.bloomTimeYears': 0.3, 'growth.floweringTimeYears': 0.1, 'growth.ripeTimeYears': 1.3,
  }),
  cactus: fromPaths({
    'roots.vigorInWaterCulture01': 0.1, 'roots.vigorInMist01': 0.4, 'roots.vigorBareRooted01': 0.3, 'wood.stemWaterStorage01': 0.9,   // a succulent: rots at the foot in standing water, lasts long dry
    'flower.variantCount': 3, 'flower.petalJitter01': 0.25, 'fruit.variantCount': 3, 'fruit.asymmetry01': 0.3,
    'fruit.setFraction01': 0.6,   // about 60% of the flowers set fruit
    'flower.petalLengthM': 0.032,   // flowers about 7 cm across
    'material.woodRoughness01': 0.5, 'material.leafRoughness01': 0.6, 'material.leafTranslucency01': 0.05, 'material.reproductiveTranslucency01': 0.4,   // a waxy green stem
    'fruit.densityKgPerM3': 950,   // fleshy fruit
    'seed': 99, 'orders[0].branchingHabit': 'Monopodial', 'orders[0].apicalDominance01': 0.72, 'orderCount': 2, 'orders[0].acrotony01': 0.42, 'wood.pipeModelExponent': 3.0, 'wood.pipeModel': 'Tips',
    'orders[0].crossSection': 'Ribbed', 'wood.ribCount': 10, 'wood.ribDepthRatio': 0.22, 'orders[0].stemChlorophyll01': 0.92,
    'orders[0].tropism.gravitropism': -0.95, 'orders[0].tropism.selfWeightSag': 0.02, 'orders[0].tropism.phototropism': 0.12, 'orders[0].tropism.autotropism01': 0.12, 'orders[0].leaf.complexity': 'SpineCluster',
    'orders[0].leaf.leafDensity': 1.1, 'orders[0].leaf.abscission01': 0.0, 'orders[0].lengthM': 3.6, 'orders[0].radiusScaleM': 0.16, 'orders[0].insertionAngleDeg': 88,
    'orders[0].bifurcationProb01': 0, 'orders[0].leaf.sizeM': 0.035, 'view.distanceM': 7.4, 'view.targetHeightM': 1.9,
    'roots.lateralRootDipDeg': 10,   // shallow roots, spreading wide just under the surface
    // Areoles: felt pad, ~14 radial spines near the surface, 4 longer dark central ones
    'orders[0].spines.radialCount': 14, 'orders[0].spines.radialSpreadDeg': 68, 'orders[0].spines.centralCount': 4, 'orders[0].spines.centralSpreadDeg': 22,
    'orders[0].spines.centralLengthRatio': 1.7, 'orders[0].spines.lengthJitter01': 0.45, 'orders[0].spines.baseWidthRatio': 0.05, 'orders[0].spines.areoleRatio': 0.16,
    'orders[0].spines.radialColor': rgb('#8f8778'), 'orders[0].spines.centralColor': rgb('#4a3c30'), 'orders[0].spines.areoleColor': rgb('#857d6e'),
    // Areoles: a node every 5 cm, one areole per rib at each (divAngle x leafCluster = 360)
    'orders[0].phyllotaxis': 'Spiral', 'orders[0].divergenceAngleDeg': 36, 'orders[0].leaf.leavesPerCluster': 10, 'orders[0].internodeLengthM': 0.05,
    'orders[0].budBreakProb01': 0.07, 'orders[0].branchingStart01': 0.3, 'orders[0].tipRadiusRatio': 0.9,
    // Saguaro arms are not jointed: no constriction; the base swells into the trunk
    'wood.jointConstriction01': 0, 'wood.branchCollar01': 0.35, 'wood.junctionWeld': 2,
    // Arms: out from the trunk, then an elbow up (strong, delayed gravitropism)
    'orders[1].tropism.gravitropism': -3, 'orders[1].tropism.gravitropismOnset': 0.6, 'orders[1].tropism.bendLimit': 1.6, 'orders[1].tropism.autotropism01': 0, 'orders[1].tipRadiusRatio': 0.62,
    // A ring of sessile flowers round each apex; red fruit later in the season
    'inflorescence.layout': 'Solitary', 'inflorescence.position': 'Terminal', 'inflorescence.flowersPerApex': 8, 'inflorescence.apexFlowerProb01': 0.9,
    'inflorescence.maxCount': 64, 'flower.petalCount': 20, 'flower.corollaWhorlCount': 2, 'flower.corollaFusion01': 0.5,
    'flower.petalColor': rgb('#f8f4e6'), 'flower.centerColor': rgb('#f2d64b'), 'fruit.radiusM': 0.025,
    'inflorescence.peduncleLengthM': 0, 'inflorescence.peduncleGravitropism': -0.2, 'fruit.gravitropism': 0,
    // Flowers open over weeks, so an apex carries buds, flowers and red fruit at once
    'environment.season01': 0.23, 'growth.bloomTimeYears': 0.22, 'growth.floweringTimeYears': 0.04, 'growth.ripeTimeYears': 0.35, 'growth.phenologySpread01': 0.26, 'fruit.elongation': 1.5, 'fruit.immatureColor': rgb('#5f8a3a'), 'fruit.matureColor': rgb('#c2272d'),
  }),
  grass: fromPaths({
    'fruit.setFraction01': 0.8,   // most florets set grain
    'flower.petalLengthM': 0.005,   // florets under 1 cm
    'material.leafRoughness01': 0.6, 'material.leafTranslucency01': 0.45,
    'fruit.densityKgPerM3': 600,   // spikelets, husks and grain
    // Hundreds of fine blades (1.5 cm wide on 1.25 m)
    'seed': 31044, 'habit.meristemLayout': 'CaespitoseTussock', 'habit.basalCrownRadiusM': 0.20, 'orders[0].tropism.selfWeightSag': 0.55,
    'orders[0].leaf.complexity': 'Simple', 'orders[0].leaf.laminaAspect': 0.012, 'orders[0].leaf.bladeArch': 0.78, 'orders[0].leaf.bladeVFoldDeg': 42,
    'orders[0].leaf.leafDensity': 7, 'orders[0].leaf.abscission01': 0.15, 'environment.season01': 0.35, 'orders[0].leaf.sizeM': 1.25,
    'inflorescence.layout': 'Panicle', 'growth.bloomTimeYears': 0.27, 'growth.floweringTimeYears': 0.05, 'growth.ripeTimeYears': 0.4, 'inflorescence.peduncleGravitropism': -0.2, 'fruit.radiusM': 0.003, 'fruit.elongation': 2.6, 'fruit.immatureColor': rgb('#9aa865'), 'fruit.matureColor': rgb('#c9b47a'),
    'view.distanceM': 3.2, 'view.targetHeightM': 0.65,
  }),
  orbital: fromPaths({
    'flower.variantCount': 3, 'flower.petalJitter01': 0.3,
    'flower.petalLengthM': 0.07425,
    'wood.disusedPipesPerYear': 0.05,
    'seed': 90909, 'growth.yearsToMaturity': 3, 'growth.foliageSeasons': 2, 'environment.gravityMps2': 0.0, 'environment.lightAzimuthDeg': 25, 'environment.lightElevationDeg': 50, 'environment.windStrength01': 0.05,
    'environment.support.kind': 'Pillar', 'orders[0].climbing.mode': 'Twining', 'orders[0].climbing.thigmotropism': 1.35,
    'orders[0].branchingHabit': 'Sympodial', 'orders[0].apicalDominance01': 0.35, 'orderCount': 4, 'orders[0].acrotony01': 0.25, 'orders[0].stemChlorophyll01': 0.68,
    'orders[0].tropism.gravitropism': -0.25, 'orders[0].tropism.selfWeightSag': 0.20, 'orders[0].tropism.phototropism': 0.95, 'orders[0].tropism.autotropism01': 0.26, 'orders[0].torsionDegPerM': 18,
    'orders[0].leaf.petioleLengthRatio': 0.22, 'orders[0].leaf.leafDensity': 1.15, 'orders[0].leaf.abscission01': 0.0, 'orders[0].lengthM': 3.8, 'orders[0].radiusScaleM': 0.065,
    'orders[0].leaf.sizeM': 0.12, 'maxAxes': 3000, 'orders[0].leaf.leavesPerCluster': 1, 'orders[0].internodeLengthM': 0.06,
    'orders[1].budBreakProb01': 0.25,
    'inflorescence.layout': 'Capitulum', 'environment.season01': 0.35, 'growth.bloomTimeYears': 0.3, 'growth.ripeTimeYears': 0.55,
    'view.distanceM': 6.2, 'view.targetHeightM': 2.0,
  }),
  lettuce: fromPaths({
    'roots.vigorInWaterCulture01': 1, 'roots.vigorInMist01': 1,   // a crop grown in hydroponics and aeroponics
    'flower.variantCount': 3, 'flower.petalJitter01': 0.35,
    'fruit.setFraction01': 0.9,   // nearly all set seed
    'fruit.radiusM': 0.004, 'fruit.elongation': 1.5,   // real fruit size
    'flower.petalLengthM': 0.008,   // flower heads about 1.3 cm
    'material.leafRoughness01': 0.45, 'material.leafTranslucency01': 0.5,   // thin, watery leaves
    'fruit.densityKgPerM3': 150,   // dry seed heads
    'seed': 44128, 'habit.meristemLayout': 'BasalRosette', 'habit.basalCrownRadiusM': 0.03, 'orders[0].tropism.gravitropism': -0.2, 'orders[0].tropism.selfWeightSag': 0.08,
    'orders[0].leaf.complexity': 'Simple', 'orders[0].leaf.laminaAspect': 0.98, 'orders[0].leaf.laminaPeakPos01': 0.78, 'orders[0].leaf.petioleLengthRatio': 0.03,
    'orders[0].leaf.bladeArch': 0.35, 'orders[0].leaf.bladeVFoldDeg': 8, 'orders[0].leaf.laminaCamber': 0.85, 'orders[0].leaf.marginRuffle01': 0.5, 'orders[0].leaf.marginRuffleWaves': 5, 'orders[0].leaf.laminaApexRoundness01': 0.7, 'orders[0].leaf.laminaBaseRoundness01': 0.8, 'rosette.heading01': 0.90,
    'orders[0].leaf.leafDensity': 1.65, 'orders[0].leaf.abscission01': 0.0, 'environment.season01': 0.15, 'orders[0].leaf.normalUpBias01': 0.45, 'orders[0].leaf.sizeM': 0.17,
    'inflorescence.layout': 'Raceme', 'growth.bloomTimeYears': 0.4, 'growth.floweringTimeYears': 0.04, 'growth.ripeTimeYears': 0.5, 'view.distanceM': 0.75, 'view.targetHeightM': 0.1,
  }),
  strawberry: fromPaths({
    'roots.vigorInWaterCulture01': 1, 'roots.vigorInMist01': 1,   // a crop grown in hydroponics and aeroponics
    'material.leafRoughness01': 0.5, 'material.leafTranslucency01': 0.35, 'flower.variantCount': 3, 'fruit.variantCount': 3, 'fruit.asymmetry01': 0.25,
    // Garden strawberry: a low crown of long-stalked trifoliate leaves of toothed leaflets; reddish
    // runners creep out over the ground, each rooting a daughter plant at its tip
    'seed': 61207, 'habit.meristemLayout': 'BasalRosette', 'habit.basalCrownRadiusM': 0.03, 'growth.yearsToMaturity': 1,
    'orders[0].tropism.gravitropism': -0.2, 'orders[0].tropism.selfWeightSag': 0.1,
    'orders[0].leaf.complexity': 'Pinnate', 'orders[0].leaf.pinnaPairCount': 1, 'orders[0].leaf.terminalLeaflet': true, 'orders[0].leaf.pinnaLengthRatio': 0.3,
    'orders[0].leaf.sizeM': 0.2, 'orders[0].leaf.laminaAspect': 1.6, 'orders[0].leaf.marginSerration01': 0.15, 'orders[0].leaf.petioleLengthRatio': 0.6, 'orders[0].leaf.bladeArch': 0.3,   // leaflets broader than life, for a full leaf
    'orders[0].leaf.leafDensity': 0.6, 'orders[0].leaf.abscission01': 0.0, 'orders[0].leaf.summerColor': rgb('#3f7a2c'),
    'rosette.innerLeafAngleDeg': 25, 'rosette.outerLeafAngleDeg': 62,
    'rosette.stolonCount': 5, 'rosette.stolonLengthM': 0.35, 'rosette.stolonEmergence01': 0.35, 'rosette.stolonInterval01': 0.07, 'rosette.stolonRadiusM': 0.0018, 'rosette.stolonColor': rgb('#9a4a3c'),
    'inflorescence.scapeHeightRatio': 0.55, 'inflorescence.scapeRadiusM': 0.0022, 'inflorescence.peduncleLengthM': 0.05, 'inflorescence.peduncleGravitropism': 0.8,   // fruit hangs among the leaves
    'inflorescence.layout': 'Raceme', 'environment.season01': 0.55, 'growth.bloomTimeYears': 0.3, 'growth.floweringTimeYears': 0.06, 'growth.ripeTimeYears': 0.45,
    'flower.petalCount': 5, 'flower.petalLengthM': 0.01, 'flower.petalColor': rgb('#f7f5ee'), 'flower.centerColor': rgb('#e8c740'),
    'fruit.radiusM': 0.012, 'fruit.elongation': 1.25, 'fruit.immatureColor': rgb('#cfe0a0'), 'fruit.matureColor': rgb('#d4232a'),
    'view.distanceM': 1.4, 'view.targetHeightM': 0.06,
  }),
  cabbage: fromPaths({
    'roots.vigorInWaterCulture01': 1, 'roots.vigorInMist01': 1,   // a crop grown in hydroponics and aeroponics
    'material.leafGlaucousness01': 0.25, 'material.leafRoughness01': 0.6, 'material.leafTranslucency01': 0.1,   // waxy leaves, thick
    // A closed head of overlapping leaves inside a ring of broad, waxy, blue-green
    // wrapper leaves cupped upward (Brassica oleracea var. capitata)
    'seed': 52719, 'habit.meristemLayout': 'BasalRosette', 'habit.basalCrownRadiusM': 0.03, 'orders[0].tropism.gravitropism': -0.2, 'orders[0].tropism.selfWeightSag': 0.05,
    'orders[0].leaf.complexity': 'Simple', 'orders[0].leaf.laminaAspect': 1.0, 'orders[0].leaf.laminaPeakPos01': 0.6, 'orders[0].leaf.petioleLengthRatio': 0.04, 'orders[0].leaf.laminaBaseRoundness01': 0.6,
    'orders[0].leaf.bladeArch': 0.3, 'orders[0].leaf.bladeVFoldDeg': 4, 'orders[0].leaf.laminaCamber': 0.5, 'orders[0].leaf.marginRuffle01': 0.18, 'orders[0].leaf.marginRuffleWaves': 7, 'orders[0].leaf.laminaApexRoundness01': 0.85,
    'orders[0].leaf.springColor': rgb('#4f8268'), 'orders[0].leaf.summerColor': rgb('#47785f'), 'orders[0].leaf.abaxialColor': rgb('#8fb09c'),
    'orders[0].leaf.leafDensity': 1.3, 'orders[0].leaf.abscission01': 0.0, 'environment.season01': 0.3, 'orders[0].leaf.normalUpBias01': 0.5, 'orders[0].leaf.sizeM': 0.34,
    'rosette.headLeaves01': 0.7, 'rosette.headElongation': 0.85, 'rosette.headWrapDeg': 160, 'rosette.headPeel': 0.4, 'rosette.headBlanch01': 0.5,
    'rosette.innerLeafAngleDeg': 40, 'rosette.outerLeafAngleDeg': 74,   // wrappers cupped round a round head
    'inflorescence.layout': 'None', 'view.distanceM': 1.1, 'view.targetHeightM': 0.14,
  }),
  chilli: fromPaths({
    'roots.vigorInWaterCulture01': 1, 'roots.vigorInMist01': 1,   // a crop grown in hydroponics and aeroponics
    'orders[0].leaf.outlineJitter01': 0.25, 'flower.variantCount': 3, 'flower.petalJitter01': 0.35, 'fruit.variantCount': 4, 'fruit.asymmetry01': 0.6,
    'fruit.setFraction01': 0.8,   // most flowers set
    'flower.petalLengthM': 0.008,   // flowers about 1.3 cm
    'material.reproductiveCuticleGloss01': 0.8, 'material.leafRoughness01': 0.45, 'material.reproductiveRoughness01': 0.2, 'material.reproductiveTranslucency01': 0.2,   // glossy pods
    'fruit.densityKgPerM3': 550,   // hollow pods
    'wood.disusedPipesPerYear': 0, 'wood.woodAreaPerLeafArea': 0.0001, 'orders[0].tipRadiusRatio': 0.08,   // one season, about a 2 cm stem
    'seed': 77219, 'orders[0].branchingHabit': 'Dichotomous', 'orders[0].phyllotaxis': 'Distichous', 'orders[0].apicalDominance01': 0.28, 'orderCount': 3, 'orders[0].nodeDeflectionDeg': 12,
    'orders[0].acrotony01': 0.38, 'orders[0].shadeTolerance01': 0.52, 'orders[0].stemChlorophyll01': 0.78, 'orders[0].tropism.gravitropism': -0.35, 'orders[0].tropism.selfWeightSag': 0.24,
    'orders[0].tropism.phototropism': 0.48, 'orders[0].tropism.autotropism01': 0.28, 'orders[0].leaf.laminaAspect': 0.48, 'orders[0].leaf.laminaPeakPos01': 0.38, 'orders[0].leaf.petioleLengthRatio': 0.28,
    'orders[0].leaf.bladeArch': 0.24, 'orders[0].leaf.leafDensity': 1.25, 'orders[0].leaf.abscission01': 0.1, 'environment.season01': 0.48,
    'orders[0].lengthM': 0.55, 'orders[0].radiusScaleM': 0.016, 'orders[0].insertionAngleDeg': 44, 'orders[0].bifurcationProb01': 0.2964,
    // Real leaf size (10 cm), ~1.9k leaves: paired leaves on 3 cm internodes, short leafy spurs
    'orders[0].leaf.sizeM': 0.10, 'maxAxes': 2000, 'orders[0].leaf.leavesPerCluster': 2, 'orders[0].internodeLengthM': 0.03,
    'orders[1].budBreakProb01': 0.3,
    'orders[0].shortShoots.share01': 0.5, 'orders[0].shortShoots.leafCount': 4, 'orders[0].shortShoots.lengthRatio': 0.1,
    'inflorescence.layout': 'Solitary', 'inflorescence.position': 'Axillary', 'growth.bloomTimeYears': 0.3, 'growth.floweringTimeYears': 0.05, 'growth.ripeTimeYears': 0.52, 'inflorescence.peduncleLengthM': 0.055,
    'inflorescence.peduncleGravitropism': 0.75, 'fruit.radiusM': 0.009, 'fruit.elongation': 4.2, 'fruit.peakPos01': 0.28, 'fruit.distalTaper01': 0.85,
    'fruit.gravitropism': 0.85, 'fruit.curvature01': 0.38, 'fruit.immatureColor': rgb('#2f7a24'), 'fruit.matureColor': rgb('#dc1b17'),
    'view.distanceM': 1.5, 'view.targetHeightM': 0.38,
  }),
  banana: fromPaths({
    'flower.variantCount': 3, 'flower.petalJitter01': 0.2, 'fruit.variantCount': 3, 'fruit.asymmetry01': 0.35,
    'flower.petalLengthM': 0.0528,
    'material.woodRoughness01': 0.6, 'material.leafRoughness01': 0.45, 'material.leafTranslucency01': 0.45, 'material.reproductiveTranslucency01': 0.1,
    'fruit.densityKgPerM3': 950,
    'seed': 33814, 'habit.meristemLayout': 'ApicalRosette', 'orders[0].branchingHabit': 'Monopodial', 'orders[0].apicalDominance01': 1.0, 'orderCount': 1, 'wood.pipeModel': 'Tips',
    'orders[0].stemChlorophyll01': 0.76, 'orders[0].tropism.gravitropism': -0.45, 'orders[0].tropism.selfWeightSag': 0.14, 'orders[0].tropism.phototropism': 0.35, 'orders[0].leaf.complexity': 'Simple',
    'orders[0].leaf.laminaAspect': 0.36, 'orders[0].leaf.laminaPeakPos01': 0.48, 'orders[0].leaf.petioleLengthRatio': 0.20, 'orders[0].leaf.bladeArch': 0.76, 'orders[0].leaf.bladeVFoldDeg': 24,
    'orders[0].leaf.laminaCamber': 0.14, 'orders[0].leaf.marginRuffle01': 0.12, 'orders[0].leaf.leafDensity': 0.78, 'orders[0].leaf.abscission01': 0.0, 'environment.season01': 0.5,
    // Blunt oblong blades torn along the veins between the laterals
    'orders[0].leaf.laminaApexRoundness01': 0.85, 'orders[0].leaf.laminaBaseRoundness01': 0.5, 'orders[0].leaf.tearCount': 7, 'orders[0].leaf.tearDepth01': 0.85, 'orders[0].leaf.tearDroop01': 0.35,
    'rosette.leafSheathRatio': 1.5, 'orders[0].leaf.sheathColor': rgb('#8a9a52'), 'wood.rootFlareRatio': 1,   // a pseudostem of overlapping leaf sheaths
    'rosette.deadLeaves01': 0.2, 'rosette.deadLeafCollapse01': 0.85,   // old leaves collapse, folded, and hang dead against the pseudostem
    'rosette.furledLeaves': 1,   // the newest leaf emerges rolled (the cigar leaf)
    'orders[0].leaf.midribRadiusRatio': 0.008, 'orders[0].leaf.midribColor': rgb('#b9c98a'),   // a stout pale midrib, ~3.5 cm wide at the base
    // a mat: a maiden follower from the corm halfway through, a sword sucker later
    'rosette.suckerCount': 2, 'rosette.suckerEmergence01': 0.5, 'rosette.suckerInterval01': 0.25, 'rosette.suckerSpacingRatio': 1.1, 'rosette.suckerLeanDeg': 6,
    'orders[0].lengthM': 3.4, 'orders[0].radiusScaleM': 0.22, 'orders[0].leaf.sizeM': 2.25,
    'inflorescence.layout': 'TieredWhorl', 'inflorescence.terminalOrgan': 'BractBud', 'growth.bloomTimeYears': 0.3, 'growth.floweringTimeYears': 0.15, 'growth.ripeTimeYears': 0.55,
    // hands: half rings of blunt fingers leaving the stalk angled up and out, curving up
    'inflorescence.peduncleLengthM': 1.48, 'inflorescence.peduncleGravitropism': 0.96, 'inflorescence.tierCount': 9, 'inflorescence.unitsPerTier': 16, 'inflorescence.unitArcDeg': 200, 'inflorescence.unitSplay01': 0.75, 'inflorescence.unitAlong': -0.55,
    'fruit.radiusM': 0.02, 'fruit.elongation': 5.3, 'fruit.distalTaper01': 0.12, 'fruit.ribCount': 5, 'fruit.ribDepth01': 0.08,
    'fruit.gravitropism': -0.45, 'fruit.curvature01': 0.22, 'fruit.immatureColor': rgb('#488824'), 'fruit.matureColor': rgb('#f2ce26'),
    'view.distanceM': 7.4, 'view.targetHeightM': 2.35,
  }),
  pumpkin: fromPaths({
    'roots.vigorInWaterCulture01': 1, 'roots.vigorInMist01': 1,   // a crop grown in hydroponics and aeroponics
    'orders[0].leaf.outlineJitter01': 0.35, 'flower.variantCount': 3, 'flower.petalJitter01': 0.4, 'fruit.variantCount': 4, 'fruit.asymmetry01': 0.6,
    'fruit.setFraction01': 0.5,   // more flowers than fruit
    'flower.petalLengthM': 0.06,   // flowers about 10 cm
    'material.leafPubescence01': 0.5, 'material.leafRoughness01': 0.8, 'material.leafTranslucency01': 0.3, 'material.reproductiveRoughness01': 0.45, 'material.reproductiveTranslucency01': 0.1,   // hairy leaves
    'fruit.densityKgPerM3': 600,   // a hollow fruit
    'seed': 61803, 'orders[0].branchingHabit': 'Sympodial', 'orders[0].phyllotaxis': 'Distichous', 'orders[0].apicalDominance01': 0.42, 'orderCount': 2,
    'habit.basalStemCount': 3, 'habit.basalCrownRadiusM': 0.02, 'habit.basalSpreadAngleDeg': 76, 'orders[0].acrotony01': 0.18, 'orders[0].shadeTolerance01': 0.72,   // vines from one root crown
    'wood.disusedPipesPerYear': 0, 'wood.woodAreaPerLeafArea': 0.00005,   // herbaceous: no old wood, about 3 cm vines
    'orders[0].stemChlorophyll01': 0.86, 'orders[0].tropism.gravitropism': 0.15, 'orders[0].tropism.selfWeightSag': 0.35, 'orders[0].tropism.phototropism': 0.22, 'habit.prostrate01': 0.96,
    'orders[0].climbing.tendrilProb01': 0.7, 'orders[0].climbing.tendrilLengthRatio': 0.45, 'orders[0].climbing.tendrilCoilTurns': 6,   // coiled spring tendrils
    // Simple leaves with shallow rounded lobes, a heart-shaped base, on long petioles
    // that hold the blade up facing the sky
    'orders[0].leaf.complexity': 'Simple', 'orders[0].leaf.marginLobeCount': 2, 'orders[0].leaf.marginLobeDepth01': 0.5, 'orders[0].leaf.laminaAspect': 1.0, 'orders[0].leaf.laminaPeakPos01': 0.4, 'orders[0].leaf.leavesPerCluster': 1,   // alternate
    'orders[0].leaf.laminaBaseRoundness01': 0.8, 'orders[0].leaf.laminaApexRoundness01': 0.3, 'orders[0].leaf.petioleLengthRatio': 0.6, 'orders[0].leaf.normalUpBias01': 0.85,
    'orders[0].leaf.bladeArch': 0.15, 'orders[0].leaf.leafDensity': 0.90, 'orders[0].leaf.abscission01': 0.1, 'environment.season01': 0.58, 'orders[0].leaf.droopDeg': 35,   // stalks lean out, blades open over the vines
    'orders[0].lengthM': 2.9, 'orders[0].radiusScaleM': 0.032, 'orders[0].insertionAngleDeg': 52, 'orders[0].bifurcationProb01': 0.114, 'orders[0].leaf.sizeM': 0.55,
    'inflorescence.layout': 'Solitary', 'inflorescence.position': 'Axillary', 'growth.bloomTimeYears': 0.35, 'growth.floweringTimeYears': 0.04, 'growth.ripeTimeYears': 0.62, 'inflorescence.peduncleLengthM': 0.16,
    'inflorescence.peduncleGravitropism': 0.65, 'fruit.radiusM': 0.15, 'inflorescence.maxCount': 30, 'fruit.elongation': 1.0, 'fruit.distalTaper01': 0.0,   // a few large fruit
    'fruit.polarIndent01': 0.2, 'fruit.ribCount': 12, 'fruit.ribDepth01': 0.14, 'fruit.gravitropism': 0.85,
    'fruit.immatureColor': rgb('#2e6620'), 'fruit.matureColor': rgb('#e86a12'), 'view.distanceM': 5.2, 'view.targetHeightM': 0.65,
  }),
  grape: fromPaths({
    'roots.vigorInWaterCulture01': 0.5, 'roots.vigorInMist01': 0.5,   // a woody plant out of soil: slow and small
    'orders[0].leaf.outlineJitter01': 0.35, 'flower.variantCount': 3, 'flower.petalJitter01': 0.2, 'fruit.variantCount': 3, 'fruit.asymmetry01': 0.25,
    'inflorescence.maxCount': 10, 'fruit.setFraction01': 0.4,   // ten bunches, about 40% of the flowers set berries
    'flower.petalLengthM': 0.005,   // tiny flowers, under 1 cm
    'material.reproductiveBloom01': 0.7, 'material.leafRoughness01': 0.6, 'material.reproductiveRoughness01': 0.45, 'material.reproductiveTranslucency01': 0.35,   // grapes let light through
    'fruit.densityKgPerM3': 1080,   // grapes sink
    'growth.leafOutTimeYears': 0.15, 'growth.leafAutumnTimeYears': 0.6,   // vines break bud late, still green at vintage
    'wood.disusedPipesPerYear': 0.1, 'wood.woodAreaPerLeafArea': 0.00005, 'orders[0].tipRadiusRatio': 0.02,   // a liana: little wood per leaf, about a 5 cm trunk
    'seed': 81409, 'growth.yearsToMaturity': 6, 'growth.foliageSeasons': 1, 'orders[0].shortShoots.share01': 0, 'orders[0].climbing.mode': 'Tied', 'orders[0].climbing.thigmotropism': 1.35,
    // trained on a wire trellis: two posts 3 m apart, wires from 0.8 m to 1.9 m
    'environment.support.kind': 'Trellis', 'environment.support.offsetM': 0.04, 'environment.support.spanM': 3.0, 'environment.support.heightM': 1.9, 'environment.support.lowestWireM': 0.8, 'environment.support.wireSpacingM': 0.35, 'environment.support.postRadiusM': 0.04,
    'orders[0].phyllotaxis': 'Distichous', 'orders[0].apicalDominance01': 0.38, 'orderCount': 4, 'habit.basalSpreadAngleDeg': 14,
    // a trunk to the wires, arms (cordons) bending onto them and running along to the
    // posts (bendLimit 2: the default 0.28 is too stiff to turn onto a wire), shoots
    // rising from the arms through the wires; sympodial shoots zig-zag at each node
    // the trunk is headed at the cordon wire: its apex forks there into two level arms
    'orders[0].branchingStart01': 0.75, 'orders[0].tropism.gravitropism': -0.5, 'orders[0].branchingHabit': 'Dichotomous', 'orders[0].bifurcationProb01': 1, 'orders[0].forkAngleDeg': 88,
    'orders[1].branchingHabit': 'Monopodial', 'orders[1].bifurcationProb01': 0.228, 'orders[1].forkAngleDeg': null, 'orders[1].branchingStart01': 0.08, 'orders[1].nodeDeflectionDeg': 6, 'orders[1].insertionAngleDeg': 85, 'orders[1].lengthRatio': 1.1, 'orders[1].tropism.gravitropism': 0, 'orders[1].tropism.phototropism': 0.05, 'orders[1].climbing.thigmotropism': 4, 'orders[1].tropism.bendLimit': 2, 'orders[1].budBreakProb01': 0.9, 'orders[1].internodeLengthM': 0.1, 'orders[1].spaceCompetition': 0,
    // shoots rise from the arms (strongly upright while young) and are tied in to the
    // wires above as they cross them
    'orders[2].nodeDeflectionDeg': 14, 'orders[2].lengthRatio': 0.5, 'orders[2].insertionAngleDeg': 70, 'orders[2].tropism.gravitropism': -4, 'orders[2].climbing.thigmotropism': 0.3, 'orders[2].tropism.bendLimit': 3, 'orders[2].internodeLengthM': 0.08, 'orders[2].budBreakProb01': 0.4,
    'orders[3].insertionAngleDeg': 40, 'orders[3].tropism.gravitropism': -0.5, 'orders[3].tropism.bendLimit': 0.6,
    'orders[0].climbing.tendrilProb01': 0.6, 'orders[0].climbing.tendrilLengthRatio': 0.5, 'orders[0].climbing.tendrilCoilTurns': 3,   // leaf-opposed tendrils
    'orders[0].acrotony01': 0.28, 'orders[0].shadeTolerance01': 0.60, 'orders[0].stemChlorophyll01': 0.24, 'orders[0].tropism.selfWeightSag': 0.42,
    // Simple leaves, palmately lobed with a heart-shaped base and toothed margin
    'orders[0].tropism.phototropism': 0.45, 'orders[0].torsionDegPerM': 14, 'orders[0].leaf.complexity': 'Simple', 'orders[0].leaf.marginLobeCount': 2, 'orders[0].leaf.marginLobeDepth01': 0.45, 'orders[0].leaf.laminaAspect': 1.0,
    'orders[0].leaf.laminaPeakPos01': 0.45, 'orders[0].leaf.laminaBaseRoundness01': 0.8, 'orders[0].leaf.marginSerration01': 0.15, 'orders[0].leaf.marginToothCount': 14,
    // one leaf a node (no spur rosettes), 12 cm internodes
    'orders[0].leaf.petioleLengthRatio': 0.3, 'orders[0].leaf.leafDensity': 1.8, 'orders[0].leaf.leavesPerCluster': 1, 'orders[0].internodeLengthM': 0.12, 'orders[0].leaf.abscission01': 1.0, 'environment.season01': 0.52,
    'orders[0].lengthM': 2.0, 'orders[0].radiusScaleM': 0.062, 'orders[0].insertionAngleDeg': 50, 'orders[0].leaf.sizeM': 0.26, 'orders[0].forkLengthRatioMin': 0.62, 'orders[0].forkLengthRatioMax': 0.66,
    // Bunches: a dense cone of berries about 20 cm long
    'inflorescence.layout': 'Panicle', 'inflorescence.position': 'Axillary', 'growth.bloomTimeYears': 0.25, 'growth.floweringTimeYears': 0.05, 'growth.ripeTimeYears': 0.57, 'inflorescence.peduncleLengthM': 0.22,
    'inflorescence.peduncleGravitropism': 0.95, 'inflorescence.tierCount': 12, 'inflorescence.unitsPerTier': 14, 'fruit.radiusM': 0.009, 'fruit.elongation': 1.18,
    'fruit.distalTaper01': 0.05, 'fruit.gravitropism': 0.85, 'fruit.immatureColor': rgb('#78b836'), 'fruit.matureColor': rgb('#481b68'),
    'view.distanceM': 5.0, 'view.targetHeightM': 1.2,
  }),
  aloe: fromPaths({
    'roots.vigorInWaterCulture01': 0.1, 'roots.vigorInMist01': 0.4, 'roots.vigorBareRooted01': 0.3, 'wood.stemWaterStorage01': 0.9,   // a succulent: rots at the foot in standing water, lasts long dry
    'flower.variantCount': 3, 'flower.petalJitter01': 0.25, 'fruit.variantCount': 3, 'fruit.asymmetry01': 0.3,
    'fruit.setFraction01': 0.3,   // few flowers set capsules
    'material.leafGlaucousness01': 0.3, 'material.leafRoughness01': 0.45, 'material.leafTranslucency01': 0.15,   // succulent leaves
    'fruit.densityKgPerM3': 300,   // dry capsules
    'seed': 55213, 'habit.meristemLayout': 'BasalRosette', 'habit.basalCrownRadiusM': 0.05, 'orders[0].tropism.gravitropism': -0.7, 'orders[0].tropism.selfWeightSag': 0.08,   // leaves held up
    'orders[0].leaf.complexity': 'Simple', 'orders[0].leaf.laminaAspect': 0.24, 'orders[0].leaf.laminaPeakPos01': 0.22, 'orders[0].leaf.petioleLengthRatio': 0.0,
    'orders[0].leaf.laminaThicknessM': 0.06, 'orders[0].leaf.laminaCamber': 0.26, 'orders[0].leaf.marginSerration01': 0.1, 'orders[0].leaf.marginToothCount': 22, 'orders[0].leaf.bladeArch': 0.12, 'orders[0].leaf.variegation01': 0.25,   // fleshy, pale-flecked
    'orders[0].leaf.bladeVFoldDeg': 14, 'orders[0].leaf.leafDensity': 0.95, 'orders[0].leaf.abscission01': 0.0, 'environment.season01': 0.85, 'orders[0].leaf.normalUpBias01': 0.35,
    'orders[0].leaf.abaxialColor': rgb('#5f8c63'), 'orders[0].leaf.sizeM': 0.5,
    'inflorescence.layout': 'Raceme', 'growth.bloomTimeYears': 0.85, 'growth.floweringTimeYears': 0.1, 'growth.ripeTimeYears': 1, 'inflorescence.peduncleLengthM': 0.3, 'inflorescence.scapeRadiusM': 0.007, 'inflorescence.peduncleGravitropism': -0.92,
    'flower.corollaFusion01': 1, 'flower.corollaTubeWidthRatio': 0.4, 'flower.corollaCup': 1.5, 'flower.petalCount': 6, 'flower.petalColor': rgb('#f97316'),   // narrow tubes, lobes barely open
    'fruit.radiusM': 0.006, 'fruit.elongation': 2,   // capsules 2.4 x 1.2 cm
    'flower.petalLengthM': 0.025,   // tubular flowers about 2.5 cm
    'inflorescence.tierCount': 15, 'fruit.gravitropism': 0.95,   // a dense raceme of hanging tubular flowers
    'view.distanceM': 1.9, 'view.targetHeightM': 0.38,
  }),
  agave: fromPaths({
    'roots.vigorInWaterCulture01': 0.1, 'roots.vigorInMist01': 0.4, 'roots.vigorBareRooted01': 0.3, 'wood.stemWaterStorage01': 0.9,   // a succulent: rots at the foot in standing water, lasts long dry
    'flower.variantCount': 3, 'flower.petalJitter01': 0.2, 'fruit.variantCount': 3, 'fruit.setFraction01': 0.4, 'fruit.densityKgPerM3': 300,
    'material.leafGlaucousness01': 0.8, 'material.leafRoughness01': 0.5, 'material.leafTranslucency01': 0.08,   // thick, waxy blue-grey leaves
    // Century plant (Agave americana): a huge rosette of stiff, toothed, spine-tipped leaves that after
    // decades sends up a single mast many metres tall, branching at the top into flat clusters of
    // yellow flowers
    'seed': 37741, 'habit.meristemLayout': 'BasalRosette', 'habit.basalCrownRadiusM': 0.15, 'orders[0].tropism.gravitropism': -0.6, 'orders[0].tropism.selfWeightSag': 0.12,
    'orders[0].leaf.complexity': 'Simple', 'orders[0].leaf.laminaAspect': 0.16, 'orders[0].leaf.laminaPeakPos01': 0.3, 'orders[0].leaf.petioleLengthRatio': 0.0,
    'orders[0].leaf.laminaThicknessM': 0.07, 'orders[0].leaf.laminaCamber': 0.35, 'orders[0].leaf.marginSerration01': 0.12, 'orders[0].leaf.marginToothCount': 18, 'orders[0].leaf.bladeArch': 0.25,
    'orders[0].leaf.bladeVFoldDeg': 18, 'orders[0].leaf.leafDensity': 1.2, 'orders[0].leaf.abscission01': 0.0, 'orders[0].leaf.sizeM': 1.5,
    'orders[0].leaf.springColor': rgb('#7f9e98'), 'orders[0].leaf.summerColor': rgb('#7a9a95'), 'orders[0].leaf.abaxialColor': rgb('#8eaaa4'),
    'rosette.innerLeafAngleDeg': 12, 'rosette.outerLeafAngleDeg': 70, 'rosette.deadLeaves01': 0.08,
    'inflorescence.scapeHeightRatio': 4.5, 'inflorescence.scapeRadiusM': 0.07,   // the mast
    'inflorescence.layout': 'Panicle', 'inflorescence.tierCount': 14, 'inflorescence.unitsPerTier': 7, 'inflorescence.flowersPerCluster': 18,   // candelabra of side branches, each tipped by a dense flower cluster
    'inflorescence.peduncleLengthM': 2.2, 'inflorescence.peduncleGravitropism': -0.6, 'fruit.gravitropism': -0.3,
    'growth.yearsToMaturity': 25, 'environment.season01': 0.4, 'growth.bloomTimeYears': 0.4, 'growth.floweringTimeYears': 0.15, 'growth.ripeTimeYears': 0.8,
    'flower.petalCount': 6, 'flower.petalLengthM': 0.045, 'flower.corollaFusion01': 0.5, 'flower.petalColor': rgb('#e8c43a'), 'flower.centerColor': rgb('#c9a028'),
    'fruit.radiusM': 0.015, 'fruit.elongation': 1.8,
    'view.distanceM': 15, 'view.targetHeightM': 4,
  }),
  pitcher: fromPaths({
    'material.leafRoughness01': 0.35, 'material.leafTranslucency01': 0.3,
    'seed': 29481, 'habit.meristemLayout': 'BasalRosette', 'habit.basalCrownRadiusM': 0.04, 'orders[0].tropism.gravitropism': -0.35, 'orders[0].tropism.selfWeightSag': 0.12,
    'orders[0].leaf.complexity': 'Simple', 'orders[0].leaf.laminaAspect': 0.56, 'orders[0].leaf.laminaPeakPos01': 0.72, 'orders[0].leaf.petioleLengthRatio': 0.12,
    'orders[0].leaf.laminaThicknessM': 0.008, 'orders[0].leaf.laminaClosure01': 0.98, 'orders[0].leaf.bladeArch': -0.55, 'orders[0].leaf.bladeVFoldDeg': 0,
    'orders[0].leaf.pitcherHoodRatio': 0.9, 'orders[0].leaf.pitcherWingRatio': 0.8, 'orders[0].leaf.pitcherLipRatio': 0.12, 'orders[0].leaf.pitcherMouthSlopeRatio': 0.7,   // hood, wing (ala), peristome
    'orders[0].leaf.variegation01': 0.42, 'orders[0].leaf.abaxialColor': rgb('#7a2538'), 'orders[0].leaf.leafDensity': 0.52, 'orders[0].leaf.abscission01': 0.0,
    'environment.season01': 0.28, 'orders[0].leaf.normalUpBias01': 0.22, 'orders[0].leaf.sizeM': 0.4, 'view.distanceM': 1.15, 'view.targetHeightM': 0.24,
  }),
  baobab: fromPaths({
    'roots.vigorInWaterCulture01': 0.1, 'roots.vigorInMist01': 0.4, 'roots.vigorBareRooted01': 0.3, 'wood.stemWaterStorage01': 0.6,   // a succulent: rots at the foot in standing water, lasts long dry
    'habit.clusterMaxSizeRatio': 0.15,   // twig clusters where they pay
    'orders[0].leaf.outlineJitter01': 0.3,
    // a 60-year baobab (Adansonia digitata): 13 m, a bottle trunk 2.6 m through that narrows
    // to its top at 6.5 m, stout limbs rising off its shoulder, crown 12 m
    'material.woodRoughness01': 0.6,   // smooth bark
    'seed': 48201, 'growth.yearsToMaturity': 60, 'growth.foliageSeasons': 1, 'orders[0].shortShoots.share01': 0.2, 'orders[0].branchingHabit': 'Sympodial', 'orders[0].apicalDominance01': 0.18, 'orderCount': 4, 'maxAxes': 6000, 'orders[0].acrotony01': 0.88,
    // the bottle: wood for its leaves (woodAreaPerLeafArea, pipe exponent 2) with little
    // of it disused (the old trunk would outgrow its limbs, ending in a stump), a swelling
    // low on it (little smoothing, which would level it), a flared, fluted foot; smooth
    // bark, the limbs leaving it without a collar
    'wood.woodAreaPerLeafArea': 0.0013, 'wood.pipeModelExponent': 2.0, 'wood.disusedPipesPerYear': 0.12, 'wood.junctionRadiusSmoothing': 0.8, 'wood.junctionWeld': 0.25,
    'wood.caudexSwelling': 0.9, 'wood.caudexPeakHeight01': 0.3, 'wood.rootFlareRatio': 1.25, 'wood.buttressFlangeCount': 6, 'wood.buttressReachRatio': 0.18,
    // the trunk stands straight (no lean to the light or the wind), bears limbs over its
    // upper half and forks at its top into three, wide apart
    'orders[0].dieback01': 0.16, 'orders[0].tropism.gravitropism': -0.6, 'orders[0].tropism.autotropism01': 0.6, 'orders[0].tropism.selfWeightSag': 0.18, 'orders[0].tropism.phototropism': 0.05,
    'orders[0].lengthM': 8, 'orders[0].radiusScaleM': 0.68, 'orders[0].insertionAngleDeg': 58,
    'orders[0].bifurcationProb01': 0.38, 'orders[0].forkShootCount': 3, 'orders[0].forkAngleDeg': 62, 'orders[0].forkLengthRatioMin': 0.6, 'orders[0].forkLengthRatioMax': 0.75,
    // digitate leaves: seven narrow leaflets, a sparse wet-season crown
    'orders[0].leaf.complexity': 'Palmate', 'orders[0].leaf.pinnaPairCount': 7, 'orders[0].leaf.laminaAspect': 0.38, 'orders[0].leaf.palmateHalfSpreadDeg': 80,
    'orders[0].leaf.sizeM': 0.26, 'orders[0].leaf.leafDensity': 1.1,
    // in leaf for the wet season only: the leaves yellow and are shed as it ends
    'orders[0].leaf.autumnColor': rgb('#b9a640'), 'growth.leafAutumnTimeYears': 0.48, 'growth.leafFallTimeYears': 0.54,
    'environment.season01': 0.44,
    'orders[0].branchingStart01': 0.55, 'orders[0].earlyShootStart01': 0.55, 'orders[0].budBreakProb01': 0.5,
    // limbs: short, rising, crooked, wind-flagged; few orders of stubby twigs
    'orders[1].branchingStart01': 0.1, 'orders[1].lengthRatio': 0.45, 'orders[1].insertionAngleDeg': 62, 'orders[1].budBreakProb01': 0.6, 'orders[1].nodeDeflectionDeg': 16,
    'orders[1].tropism.gravitropism': -0.12, 'orders[1].tropism.selfWeightSag': 0.12, 'orders[1].tropism.phototropism': 0.25, 'orders[1].tropism.autotropism01': 0.15, 'orders[1].windFlagging01': 0.22,
    'orders[1].bifurcationProb01': 0.209, 'orders[1].forkShootCount': null, 'orders[1].forkAngleDeg': null,
    'orders[2].lengthRatio': 0.5, 'orders[2].internodeLengthM': 0.1, 'orders[2].budBreakProb01': 0.5, 'orders[2].insertionAngleDeg': 60, 'orders[2].tropism.gravitropism': -0.1,
    'orders[3].lengthRatio': 0.45, 'orders[3].internodeLengthM': 0.06, 'orders[3].budBreakProb01': 0.5,
    'orders[4].lengthRatio': 0.4, 'orders[4].internodeLengthM': 0.04,
    'view.distanceM': 21, 'view.targetHeightM': 6.2,
  }),
  banyan: fromPaths({
    'roots.vigorInWaterCulture01': 0.5, 'roots.vigorInMist01': 0.5,   // a woody plant out of soil: slow and small
    'habit.clusterMaxSizeRatio': 0.15,   // twig clusters where they pay
    'orders[0].leaf.outlineJitter01': 0.25,
    // a 30-year banyan: 15 m, crown 23 m
    'material.leafCuticleGloss01': 0.35, 'material.woodRoughness01': 0.7, 'material.leafRoughness01': 0.35, 'material.leafTranslucency01': 0.25,   // glossy fig leaves
    'wood.disusedPipesPerYear': 0.22,
    'seed': 67329, 'growth.yearsToMaturity': 30, 'growth.foliageSeasons': 2, 'orders[0].branchingHabit': 'Sympodial', 'orders[0].apicalDominance01': 0.18, 'orderCount': 5, 'orders[0].acrotony01': 0.56, 'wood.pipeModelExponent': 2.25,
    'wood.buttressFlangeCount': 7, 'wood.buttressReachRatio': 0.65, 'roots.aerialRootDensity': 0.88, 'orders[0].shadeTolerance01': 0.52,
    'orders[0].tropism.gravitropism': -0.16, 'orders[0].tropism.selfWeightSag': 0.34, 'orders[0].tropism.phototropism': 0.45, 'orders[0].leaf.complexity': 'Simple', 'orders[0].leaf.laminaAspect': 0.62,
    'orders[0].leaf.leafDensity': 1.15, 'orders[0].leaf.abscission01': 0.0, 'environment.season01': 0.28, 'orders[0].lengthM': 9.5, 'orders[0].radiusScaleM': 0.46,
    'orders[0].insertionAngleDeg': 64, 'orders[0].bifurcationProb01': 0.1976,
    // Real leaf size (16 cm), ~10k leaves: five orders, short twig internodes, spurs
    'orders[0].leaf.sizeM': 0.16, 'maxAxes': 6000, 'orders[0].leaf.leavesPerCluster': 1, 'orders[0].shortShoots.share01': 0.35, 'orders[0].shortShoots.leafCount': 5,
    // Near-horizontal limbs spreading far, prop roots dropping from far out along them
    'roots.aerialRootSpread01': 1,
    'orders[1].budBreakProb01': 0.3, 'orders[1].lengthRatio': 0.95, 'orders[1].tropism.gravitropism': -0.04, 'orders[1].insertionAngleDeg': 78,
    'orders[2].internodeLengthM': 0.1,
    'orders[3].internodeLengthM': 0.06, 'orders[3].lengthRatio': 0.5,
    'orders[4].internodeLengthM': 0.04, 'orders[4].lengthRatio': 0.45,
    'view.distanceM': 23.5, 'view.targetHeightM': 6.0,
  }),
  bamboo: fromPaths({
    'habit.clusterMaxSizeRatio': 0.06,   // twig clusters where they pay
    'material.woodRoughness01': 0.35, 'material.leafTranslucency01': 0.45,   // glossy culms
    'seed': 11842, 'orders[0].branchingHabit': 'Monopodial', 'orders[0].phyllotaxis': 'Distichous', 'orders[0].apicalDominance01': 0.94, 'orderCount': 3, 'wood.pipeModel': 'Tips',
    'habit.basalStemCount': 9, 'habit.basalCrownRadiusM': 0.6, 'habit.basalSpreadAngleDeg': 14, 'orders[0].acrotony01': 0.52, 'wood.pipeModelExponent': 2.15,   // culms lean out from the clump
    'orders[0].stemChlorophyll01': 0.75, 'wood.greenStemColor': rgb('#8c9e3a'), 'wood.barkColor': rgb('#b39a52'),   // yellow-green culms, golden with age
    'orders[0].tropism.gravitropism': -0.78, 'orders[0].tropism.selfWeightSag': 0.30, 'orders[0].tropism.phototropism': 0.30, 'orders[0].leaf.laminaAspect': 0.15, 'orders[0].leaf.bladeArch': 0.45,
    'orders[0].leaf.leafDensity': 1.20, 'orders[0].leaf.abscission01': 0.0, 'environment.season01': 0.22, 'orders[0].lengthM': 5.6, 'orders[0].radiusScaleM': 0.056,
    'orders[0].insertionAngleDeg': 44, 'orders[0].bifurcationProb01': 0.019,
    // Culms stand straight (no space competition) and bare below 25%; each node above
    // breaks into a fan of five branches (branchComplement), whose fine branchlets carry
    // pairs of real-size leaves (13 cm, ~6k) toward their tips
    'orders[0].leaf.sizeM': 0.13, 'maxAxes': 6000,
    'orders[0].leaf.sheathColor': rgb('#c2ad78'),   // culm sheaths on the lower nodes
    'orders[0].internodeLengthM': 0.3, 'orders[0].shootsPerBud': 5, 'orders[0].shootsPerBudSpreadDeg': 80, 'orders[0].budBreakProb01': 0.95, 'orders[0].branchingStart01': 0.25, 'orders[0].spaceCompetition': 0, 'orders[0].leaf.nodeSheathRatio': 0.35, 'orders[0].leaf.nodeSheathExtent01': 0.45,
    'orders[1].internodeLengthM': 0.06, 'orders[1].lengthRatio': 0.2, 'orders[1].leaf.leavesPerCluster': 1, 'orders[1].tipRadiusRatio': 0.06, 'orders[1].budBreakProb01': 0.5, 'orders[1].tropism.gravitropism': -0.2, 'orders[1].spaceCompetition': 0.75,
    // leaves in two ranks along the branchlet, hanging from their stalks (no tufts)
    'orders[2].internodeLengthM': 0.035, 'orders[2].lengthRatio': 0.6, 'orders[2].leaf.foliageStart01': 0.3, 'orders[2].leaf.leavesPerCluster': 1, 'orders[2].leaf.droopDeg': 55, 'orders[2].tipRadiusRatio': 0.03,
    'view.distanceM': 9.8, 'view.targetHeightM': 2.9,
  }),
  lotus: fromPaths({
    'roots.vigorInWaterCulture01': 1,   // an aquatic
    'flower.variantCount': 3, 'flower.petalJitter01': 0.2,
    'flower.petalLengthM': 0.1452,
    'material.leafGlaucousness01': 0.5, 'material.leafRoughness01': 0.7, 'material.leafTranslucency01': 0.2, 'material.reproductiveRoughness01': 0.6, 'material.reproductiveTranslucency01': 0.4,   // water-repellent leaves look matte
    'fruit.densityKgPerM3': 250,   // a spongy seed head
    // Emergent (buoyancy 0): round peltate blades, shallow bowls held above the water
    'seed': 93215, 'habit.meristemLayout': 'BasalRosette', 'environment.waterSurfaceHeightM': 1.05, 'orders[0].buoyancy': 0.0,
    'environment.fluidCurrent01': 0.12, 'habit.basalCrownRadiusM': 0.26, 'orders[0].leaf.complexity': 'Simple', 'orders[0].leaf.petioleInsertion01': 0.50,
    'orders[0].leaf.petioleLengthRatio': 0.6, 'orders[0].leaf.laminaAspect': 1.0, 'orders[0].leaf.laminaCamber': 0.5, 'orders[0].leaf.marginRuffle01': 0.16, 'orders[0].leaf.padSinusDeg': 0,   // entire, bowl-shaped pads
    'orders[0].leaf.leafDensity': 0.50, 'orders[0].leaf.abscission01': 0.0, 'environment.season01': 0.38, 'orders[0].leaf.normalUpBias01': 0.55, 'orders[0].leaf.sizeM': 1.48,
    'inflorescence.layout': 'Solitary', 'growth.bloomTimeYears': 0.38, 'growth.floweringTimeYears': 0.04, 'growth.ripeTimeYears': 0.5, 'inflorescence.peduncleGravitropism': -0.95,
    'flower.petalCount': 8, 'flower.corollaWhorlCount': 3, 'flower.petalColor': rgb('#f9a8d4'), 'fruit.radiusM': 0.045,
    'flower.corollaCup': 0.8, 'fruit.gravitropism': -0.6, 'flower.petalApexRoundness01': 0.6, 'rosette.floatingLeaves01': 0.3,   // a cupped bloom facing up; some pads float
    'view.distanceM': 3.5, 'view.targetHeightM': 0.95,
  }),
  orchid: fromPaths({
    // an epiphyte, shown as it grows: its roots in humid air; potting soil smothers them
    'environment.rootMedium': 'Mist', 'roots.vigorInSoil01': 0.4, 'roots.vigorInMist01': 1, 'roots.vigorInWaterCulture01': 0.3, 'roots.vigorBareRooted01': 0.7,
    'flower.variantCount': 2, 'flower.petalJitter01': 0.12, 'fruit.variantCount': 3, 'fruit.asymmetry01': 0.3,
    'fruit.setFraction01': 0.1,   // rarely pollinated: a capsule now and then
    'material.leafCuticleGloss01': 0.35, 'material.leafRoughness01': 0.35, 'material.leafTranslucency01': 0.15, 'material.reproductiveRoughness01': 0.55, 'material.reproductiveTranslucency01': 0.45,   // thick waxy leaves
    'fruit.densityKgPerM3': 500,   // capsules
    'seed': 70419, 'habit.meristemLayout': 'BasalRosette', 'environment.substrateTiltDeg': 42, 'habit.basalCrownRadiusM': 0.03,
    'roots.aerialRootDensity': 0.72, 'orders[0].tropism.gravitropism': -0.35, 'orders[0].tropism.selfWeightSag': 0.20, 'orders[0].leaf.complexity': 'Simple',
    'orders[0].leaf.laminaAspect': 0.5, 'orders[0].leaf.laminaPeakPos01': 0.52, 'orders[0].leaf.laminaThicknessM': 0.014, 'orders[0].leaf.bladeArch': 0.35, 'orders[0].divergenceAngleDeg': 180,   // broad leaves in two ranks
    'orders[0].leaf.variegation01': 0.26, 'orders[0].leaf.abaxialColor': rgb('#5d8a5a'), 'orders[0].leaf.leafDensity': 0.34, 'orders[0].leaf.abscission01': 0.0,
    'environment.season01': 0.95, 'orders[0].leaf.sizeM': 0.28, 'inflorescence.layout': 'Raceme', 'growth.bloomTimeYears': 0.92, 'growth.floweringTimeYears': 0.25, 'growth.ripeTimeYears': 1.3,
    'inflorescence.peduncleLengthM': 0.68, 'inflorescence.peduncleGravitropism': 0.55, 'inflorescence.tierCount': 3, 'flower.symmetry': 'Zygomorphic', 'fruit.gravitropism': 0.1,   // an arching spike, flowers facing out
    'flower.petalCount': 5, 'flower.corollaFusion01': 0, 'flower.petalApexRoundness01': 1, 'inflorescence.spatheWrap01': 0.25, 'flower.petalColor': rgb('#e879f9'),
    'flower.labellumRatio': 0.6, 'flower.labellumColor': rgb('#b0185e'),   // a small cupped lip, darker than the petals
    'fruit.radiusM': 0.009, 'fruit.elongation': 3.5, 'view.distanceM': 1.5, 'view.targetHeightM': 0.36,   // capsules 6 x 1.8 cm
    'flower.petalLengthM': 0.055,   // flowers about 6 x 9 cm
  }),
  monstera: fromPaths({
    'roots.vigorInMist01': 1, 'roots.vigorInWaterCulture01': 0.9, 'roots.vigorBareRooted01': 0.2,   // a hemiepiphyte: its aerial roots take to water and humid air
    'material.leafCuticleGloss01': 0.45, 'material.leafRoughness01': 0.35, 'material.leafTranslucency01': 0.25,   // glossy leaves
    // Hemiepiphytic climber on a moss pole: one thick stem clinging by aerial roots,
    // huge heart-shaped leaves on long petioles, split from the margin and holed
    'seed': 31207, 'growth.yearsToMaturity': 4, 'growth.foliageSeasons': 3, 'orders[0].branchingHabit': 'Monopodial', 'orders[0].apicalDominance01': 0.95, 'orderCount': 1,
    'environment.support.kind': 'Stake', 'environment.support.offsetM': 0.06, 'environment.support.heightM': 1.8, 'environment.support.postRadiusM': 0.03, 'environment.support.color': rgb('#5e5434'), 'orders[0].climbing.contactGapM': 0.005,   // a moss pole
    'orders[0].climbing.mode': 'AdventitiousCling', 'orders[0].climbing.thigmotropism': 2.0, 'orders[0].tropism.gravitropism': -0.6, 'orders[0].tropism.selfWeightSag': 0.1, 'orders[0].tropism.phototropism': 0.4,
    'orders[0].lengthM': 1.7, 'orders[0].radiusScaleM': 0.025, 'orders[0].stemChlorophyll01': 0.9, 'orders[0].internodeLengthM': 0.16, 'orders[0].phyllotaxis': 'Distichous',
    'roots.aerialRootDensity': 2.5, 'wood.disusedPipesPerYear': 0, 'orders[0].tipRadiusRatio': 0.6,   // a root from most nodes (x 0.28 a node)
    'orders[0].leaf.complexity': 'Simple', 'orders[0].leaf.sizeM': 0.7, 'orders[0].leaf.laminaAspect': 0.85, 'orders[0].leaf.laminaPeakPos01': 0.42, 'orders[0].leaf.laminaBaseRoundness01': 0.9, 'orders[0].leaf.laminaApexRoundness01': 0.4,
    'orders[0].leaf.petioleLengthRatio': 0.45, 'orders[0].leaf.tearCount': 7, 'orders[0].leaf.tearDepth01': 0.6, 'orders[0].leaf.tearDroop01': 0.12, 'orders[0].leaf.holeCount': 5, 'orders[0].leaf.holeSize01': 0.7, 'orders[0].leaf.holePos01': 0.25,
    'orders[0].leaf.tearGap01': 0.2, 'orders[0].leaf.laminaBendDeg': 65, 'orders[0].leaf.petioleThicknessRatio': 0.025, 'orders[0].leaf.angleJitterDeg': 15, 'orders[0].leaf.sizeAtTipRatio': 1.6,   // stalks rise, blades hang from them; splits open
    'orders[0].leaf.bladeArch': 0.3, 'orders[0].leaf.droopDeg': 0, 'orders[0].leaf.leafDensity': 0.9, 'orders[0].leaf.leavesPerCluster': 1, 'orders[0].leaf.abscission01': 0.05, 'environment.season01': 0.4,
    'orders[0].leaf.springColor': rgb('#3f8a3a'), 'orders[0].leaf.summerColor': rgb('#1f5a26'), 'inflorescence.layout': 'None',
    'view.distanceM': 3.2, 'view.targetHeightM': 0.95,
  }),
  birch: fromPaths({
    'roots.vigorInWaterCulture01': 0.5, 'roots.vigorInMist01': 0.5,   // a woody plant out of soil: slow and small
    'habit.clusterMaxSizeRatio': 0.1,   // twig clusters where they pay
    'orders[0].leaf.outlineJitter01': 0.35,
    'wood.woodAreaPerLeafArea': 0.00009, 'wood.pipeModelExponent': 2.4,   // a 40-year silver birch: 20 m, narrow crown 12 m, trunk 34 cm
    'material.woodRoughness01': 0.6, 'material.leafTranslucency01': 0.45,   // smooth papery bark
    // Silver birch: a slender white trunk, a narrow open crown, fine twigs hanging
    // from the outer limbs; small toothed triangular leaves
    'growth.leafOutTimeYears': 0.09,   // birch early
    'wood.disusedPipesPerYear': 0.01, 'growth.juvenileFoliage01': 0.4,
    'seed': 52811, 'growth.yearsToMaturity': 40, 'growth.foliageSeasons': 1, 'orders[0].branchingHabit': 'Monopodial', 'orders[0].apicalDominance01': 0.7, 'orderCount': 5, 'maxAxes': 8000,
    'orders[0].acrotony01': 0.5, 'orders[0].shadeTolerance01': 0.4, 'orders[0].tropism.gravitropism': -0.3, 'orders[0].tropism.selfWeightSag': 0.4, 'orders[0].tropism.phototropism': 0.35, 'orders[0].lengthM': 17.5, 'orders[0].radiusScaleM': 0.2, 'orders[0].insertionAngleDeg': 50,
    'wood.barkColor': rgb('#ddd8cf'), 'orders[0].leaf.sizeM': 0.05, 'orders[0].leaf.laminaAspect': 0.75, 'orders[0].leaf.laminaPeakPos01': 0.3, 'orders[0].leaf.laminaApexRoundness01': 0, 'orders[0].leaf.marginSerration01': 0.25, 'orders[0].leaf.marginToothCount': 16,
    'orders[0].leaf.petioleLengthRatio': 0.25, 'orders[0].leaf.leafDensity': 1.3, 'orders[0].leaf.leavesPerCluster': 1, 'orders[0].shortShoots.share01': 0.4, 'orders[0].shortShoots.leafCount': 2,
    'orders[0].leaf.springColor': rgb('#7cae3c'), 'orders[0].leaf.summerColor': rgb('#4f8a2e'), 'inflorescence.layout': 'None',
    'orders[0].branchingStart01': 0.35, 'orders[0].budBreakProb01': 0.75, 'orders[0].internodeLengthM': 0.3,
    'orders[1].internodeLengthM': 0.13, 'orders[1].budBreakProb01': 0.45, 'orders[1].lengthRatio': 0.24, 'orders[1].insertionAngleDeg': 40, 'orders[1].tropism.gravitropism': -0.8, 'orders[1].tropism.selfWeightSag': 0.25,
    // limbs short and ascending: a narrow crown
    'orders[2].internodeLengthM': 0.07, 'orders[2].budBreakProb01': 0.35, 'orders[2].lengthRatio': 0.75,
    'orders[3].internodeLengthM': 0.04, 'orders[3].budBreakProb01': 0.4, 'orders[3].tropism.gravitropism': 1.5, 'orders[3].tropism.autotropism01': 0, 'orders[3].lengthRatio': 0.9,
    // twigs hang
    'orders[4].internodeLengthM': 0.025, 'orders[4].tropism.gravitropism': 2, 'orders[4].tropism.autotropism01': 0, 'orders[4].tropism.phototropism': 0,
    'view.distanceM': 22.6, 'view.targetHeightM': 8.7,
  }),
  pine: fromPaths({
    'roots.vigorInWaterCulture01': 0.5, 'roots.vigorInMist01': 0.5,   // a woody plant out of soil: slow and small
    'habit.clusterMaxSizeRatio': 0.06,   // twig clusters where they pay
    'fruit.variantCount': 3, 'fruit.asymmetry01': 0.25,
    'wood.woodAreaPerLeafArea': 0.00009,   // a 60-year Scots pine: 20 m, trunk 35 cm
    'flower.petalLengthM': 0.0495,
    'material.woodRoughness01': 0.9, 'material.leafRoughness01': 0.45, 'material.leafTranslucency01': 0.1, 'material.leafTwoSided': false, 'material.reproductiveRoughness01': 0.85, 'material.reproductiveTranslucency01': 0,   // needles are closed solids; woody cones
    'fruit.densityKgPerM3': 800,   // green cones, two years ripening
    // Scots pine: an open, irregular, rounded crown high on a long bare trunk (lower
    // limbs shed in shade); needles in pairs, in tufts on the last years' shoots, which turn up
    'orders[0].leaf.abscission01': 0.0,   // evergreen: needles kept
    'wood.disusedPipesPerYear': 0.02, 'orders[0].tipRadiusRatio': 0.005, 'growth.juvenileFoliage01': 0.4,
    // (needles from a shoot's base: foliageSeasons already bares the older wood, and a
    // young pine's short shoots never reached a mature-length foliageStart)
    'seed': 64093, 'growth.yearsToMaturity': 60, 'growth.foliageSeasons': 4, 'orders[0].branchingHabit': 'Monopodial', 'orders[0].phyllotaxis': 'Whorled', 'orders[0].apicalDominance01': 0.6, 'orderCount': 4,
    'orders[0].acrotony01': 0.8, 'orders[0].shadeTolerance01': 0.25, 'orders[0].tropism.gravitropism': -0.35, 'orders[0].tropism.selfWeightSag': 0.3, 'orders[0].tropism.phototropism': 0.5, 'orders[0].lengthM': 16.5, 'orders[0].radiusScaleM': 0.3, 'orders[0].insertionAngleDeg': 70,
    'wood.barkColor': rgb('#8a5a3a'), 'orders[0].leaf.complexity': 'Needle', 'orders[0].leaf.sizeM': 0.07, 'orders[0].leaf.laminaAspect': 0.04, 'orders[0].needles.perM': 3000, 'orders[0].needles.angleDeg': 40, 'orders[0].needles.perFascicle': 2,
    'orders[0].leaf.leafDensity': 1.6, 'orders[0].leaf.springColor': rgb('#4a7a4a'), 'orders[0].leaf.summerColor': rgb('#36603e'), 'orders[0].leaf.clumpingIndex01': 0.5, 'maxAxes': 20000, 'orders[0].branchingStart01': 0.55,
    'orders[0].internodeLengthM': 0.6, 'orders[0].whorlCount': 4, 'orders[0].budBreakProb01': 0.8, 'orders[0].lengthRatio': 0.32,
    // stiff, short shoots: the long thin ones looped round under gravitropism and sag
    'orders[1].internodeLengthM': 0.25, 'orders[1].budBreakProb01': 0.6, 'orders[1].nodeDeflectionDeg': 12, 'orders[1].lengthRatio': 0.5, 'orders[1].tropism.gravitropism': -0.15, 'orders[1].tropism.bendLimit': 0.18, 'orders[1].leaf.bearsLeaves': 'Yes', 'orders[1].leaf.foliageStart01': 0,
    'orders[2].internodeLengthM': 0.1, 'orders[2].budBreakProb01': 0.55, 'orders[2].lengthRatio': 0.3, 'orders[2].tropism.gravitropism': -0.25, 'orders[2].tropism.selfWeightSag': 0.05, 'orders[2].tropism.bendLimit': 0.15, 'orders[2].leaf.bearsLeaves': 'Yes', 'orders[2].leaf.foliageStart01': 0,
    'orders[3].internodeLengthM': 0.05, 'orders[3].lengthRatio': 0.45, 'orders[3].tropism.gravitropism': -0.3, 'orders[3].tropism.selfWeightSag': 0.05, 'orders[3].tropism.bendLimit': 0.15, 'orders[3].leaf.bearsLeaves': 'Yes', 'orders[3].leaf.foliageStart01': 0,
    'inflorescence.layout': 'Strobilus', 'inflorescence.maxCount': 200, 'inflorescence.heightBias': 1, 'environment.season01': 0.5, 'growth.bloomTimeYears': 0.2, 'growth.ripeTimeYears': 1.55, 'fruit.aggregation': 'PackedDrupelets',
    'fruit.radiusM': 0.014, 'fruit.elongation': 1.8, 'fruit.distalTaper01': 0.4, 'fruit.gravitropism': 0.7, 'fruit.immatureColor': rgb('#5a6a3a'), 'fruit.matureColor': rgb('#7a5a3a'),
    'view.distanceM': 25.8, 'view.targetHeightM': 10.3,
  }),
  apple: fromPaths({
    'roots.vigorInWaterCulture01': 0.5, 'roots.vigorInMist01': 0.5,   // a woody plant out of soil: slow and small
    'orders[0].leaf.outlineJitter01': 0.3, 'flower.variantCount': 3, 'flower.petalJitter01': 0.3, 'fruit.variantCount': 4, 'fruit.asymmetry01': 0.45,
    'inflorescence.flowersPerApex': 5, 'fruit.setFraction01': 0.15,   // clusters of five blossoms, about one in seven sets fruit
    'flower.petalLengthM': 0.022,   // blossom about 3.5 cm
    'material.reproductiveCuticleGloss01': 0.6, 'material.leafRoughness01': 0.6, 'material.leafTranslucency01': 0.35, 'material.reproductiveRoughness01': 0.35, 'material.reproductiveTranslucency01': 0.15,   // waxy apples
    'fruit.densityKgPerM3': 800,   // apples float
    // Apple: a short clear trunk under a rounded spreading crown (branching as the oak's,
    // sagging more), round red pomes at the ends of the outer shoots
    'growth.leafOutTimeYears': 0.1,   // apple: flowers as its leaves unfold
    'growth.leafAutumnTimeYears': 0.6,   // still green at harvest
    'wood.disusedPipesPerYear': 0.1,
    'seed': 27719, 'growth.yearsToMaturity': 20, 'growth.foliageSeasons': 1, 'orders[0].branchingHabit': 'Sympodial', 'orders[0].apicalDominance01': 0.3, 'orderCount': 5, 'maxAxes': 6000,
    'orders[0].acrotony01': 0.35, 'orders[0].shadeTolerance01': 0.6, 'orders[0].tropism.gravitropism': -0.15, 'orders[0].tropism.selfWeightSag': 0.6, 'orders[0].tropism.phototropism': 0.4, 'orders[0].lengthM': 2.6, 'orders[0].radiusScaleM': 0.15, 'orders[0].insertionAngleDeg': 68,
    'wood.barkColor': rgb('#6a5848'), 'orders[0].leaf.sizeM': 0.08, 'orders[0].leaf.laminaAspect': 0.6, 'orders[0].leaf.laminaPeakPos01': 0.45, 'orders[0].leaf.marginSerration01': 0.12, 'orders[0].leaf.marginToothCount': 18,
    'orders[0].leaf.petioleLengthRatio': 0.25, 'orders[0].leaf.leafDensity': 1.3, 'orders[0].leaf.leavesPerCluster': 1, 'orders[0].shortShoots.share01': 0.6, 'orders[0].shortShoots.leafCount': 6, 'orders[0].leaf.clumpingIndex01': 0.7,
    'orders[0].branchingStart01': 0.3,
    'orders[1].budBreakProb01': 0.4, 'orders[1].lengthRatio': 0.85, 'orders[1].nodeDeflectionDeg': 14, 'orders[1].branchingStart01': 0.1,
    'orders[2].internodeLengthM': 0.08, 'orders[2].nodeDeflectionDeg': 12, 'orders[2].budBreakProb01': 0.35,
    'orders[3].internodeLengthM': 0.04, 'orders[3].lengthRatio': 0.5, 'orders[3].budBreakProb01': 0.5,
    'orders[4].internodeLengthM': 0.025, 'orders[4].lengthRatio': 0.45,
    'inflorescence.layout': 'Solitary', 'inflorescence.position': 'Terminal', 'inflorescence.apexFlowerProb01': 0.5, 'inflorescence.maxCount': 3000, 'environment.season01': 0.5, 'growth.bloomTimeYears': 0.13, 'growth.floweringTimeYears': 0.05, 'growth.ripeTimeYears': 0.55, 'inflorescence.peduncleLengthM': 0.04, 'inflorescence.peduncleGravitropism': 0.9,
    'fruit.radiusM': 0.037, 'fruit.elongation': 1.0, 'fruit.polarIndent01': 0.12, 'fruit.gravitropism': 0.9, 'fruit.immatureColor': rgb('#8fb33a'), 'fruit.matureColor': rgb('#c8282a'),
    'view.distanceM': 8, 'view.targetHeightM': 2.4,
  }),
  rose: fromPaths({
    'habit.clusterMaxSizeRatio': 0.15,   // twig clusters where they pay
    'orders[0].leaf.outlineJitter01': 0.3, 'flower.variantCount': 3, 'flower.petalJitter01': 0.25, 'fruit.variantCount': 3, 'fruit.asymmetry01': 0.3,
    'fruit.setFraction01': 0.7,   // most flowers set hips
    'material.leafRoughness01': 0.4, 'material.leafTranslucency01': 0.35, 'material.reproductiveTranslucency01': 0.35,
    'fruit.densityKgPerM3': 900,   // hips
    // Dog rose: many thin canes arching out from the base, pinnate leaves of toothed
    // leaflets, single pink five-petalled flowers, red hips later
    'growth.leafOutTimeYears': 0.08,
    'wood.disusedPipesPerYear': 0.1, 'orders[0].tipRadiusRatio': 0.08,
    'seed': 41532, 'growth.yearsToMaturity': 5, 'growth.foliageSeasons': 1, 'orders[0].branchingHabit': 'Sympodial', 'orders[0].apicalDominance01': 0.35, 'habit.basalStemCount': 14, 'habit.basalCrownRadiusM': 0.2,
    'habit.basalSpreadAngleDeg': 30, 'orders[0].acrotony01': 0.3, 'orders[0].shadeTolerance01': 0.6, 'orders[0].tropism.gravitropism': 0.3, 'orders[0].tropism.selfWeightSag': 0.9, 'orders[0].tropism.phototropism': 0.3, 'orders[0].lengthM': 2.0, 'orders[0].radiusScaleM': 0.012,
    'orderCount': 3, 'maxAxes': 3000, 'orders[0].insertionAngleDeg': 50, 'orders[0].stemChlorophyll01': 0.5,
    'orders[0].leaf.complexity': 'Pinnate', 'orders[0].leaf.pinnaPairCount': 2, 'orders[0].leaf.terminalLeaflet': true, 'orders[0].leaf.pinnaLengthRatio': 0.3, 'orders[0].leaf.sizeM': 0.12, 'orders[0].leaf.laminaAspect': 1.2, 'orders[0].leaf.marginSerration01': 0.2, 'orders[0].leaf.petioleLengthRatio': 0.15,   // leaflets broader than life, for a full leaf
    'orders[0].leaf.leafDensity': 1.6, 'orders[0].leaf.leavesPerCluster': 1, 'orders[0].shortShoots.share01': 0.5, 'orders[0].shortShoots.leafCount': 4,   // old canes leaf from short shoots
    'orders[1].internodeLengthM': 0.06, 'orders[1].budBreakProb01': 0.7, 'orders[1].lengthRatio': 0.35, 'orders[1].tropism.gravitropism': -0.2,
    'orders[2].internodeLengthM': 0.04, 'orders[2].lengthRatio': 0.5,
    'inflorescence.layout': 'Solitary', 'inflorescence.position': 'Terminal', 'inflorescence.apexFlowerProb01': 0.8, 'inflorescence.maxCount': 320, 'environment.season01': 0.3, 'growth.bloomTimeYears': 0.27, 'growth.floweringTimeYears': 0.06, 'growth.ripeTimeYears': 0.6,
    'flower.petalCount': 5, 'flower.petalLengthM': 0.03, 'flower.corollaWhorlCount': 1, 'flower.corollaFusion01': 0.05, 'flower.petalColor': rgb('#f6a8c4'), 'flower.centerColor': rgb('#f2d04b'),
    'fruit.radiusM': 0.012, 'fruit.immatureColor': rgb('#4f8a2e'), 'fruit.matureColor': rgb('#d1301f'),
    'orders[0].armature.pricklesPerM': 30, 'orders[0].armature.prickleLengthM': 0.007, 'orders[0].armature.prickleAngleDeg': 120, 'orders[0].armature.color': rgb('#a5523a'),   // hooked prickles on the canes
    'view.distanceM': 5, 'view.targetHeightM': 0.9,
  }),
  tomato: fromPaths({
    'growth.shootDieDownTimeYears': 0.7,   // herbaceous: the shoots die with the season
    'roots.vigorInWaterCulture01': 1, 'roots.vigorInMist01': 1,   // a crop grown in hydroponics and aeroponics
    'orders[0].leaf.outlineJitter01': 0.3, 'flower.variantCount': 3, 'flower.petalJitter01': 0.4, 'fruit.variantCount': 4, 'fruit.asymmetry01': 0.5,
    'fruit.setFraction01': 0.7,   // trusses of 8 flowers, most set
    'flower.petalLengthM': 0.012,   // flowers about 2 cm
    'material.leafPubescence01': 0.45, 'material.reproductiveCuticleGloss01': 0.7, 'material.leafRoughness01': 0.75, 'material.reproductiveRoughness01': 0.25, 'material.reproductiveTranslucency01': 0.15,   // hairy leaves, glossy fruit
    'fruit.densityKgPerM3': 1000,
    // Tomato: a sprawling herb tied to a stake, compound leaves, trusses of yellow
    // flowers and red round fruit
    'wood.disusedPipesPerYear': 0, 'wood.woodAreaPerLeafArea': 0.0001, 'orders[0].tipRadiusRatio': 0.15,
    'seed': 66120, 'orders[0].branchingHabit': 'Sympodial', 'orders[0].apicalDominance01': 0.7, 'orderCount': 3, 'maxAxes': 1500, 'orders[0].stemChlorophyll01': 0.9,
    'orders[0].forkShootCount': 1, 'orders[0].forkContinuesAxis': true, 'orders[0].bifurcationProb01': 1, 'orders[0].forkAngleDeg': 5,   // one bud carries the stem on past each truss, tied like it
    'environment.support.kind': 'Stake', 'environment.support.offsetM': 0.05, 'environment.support.heightM': 1.9, 'environment.support.postRadiusM': 0.012, 'orders[0].climbing.mode': 'Tied', 'orders[0].climbing.thigmotropism': 1.2, 'orders[0].climbing.contactGapM': 0.01,
    'orders[0].tropism.gravitropism': -0.3, 'orders[0].tropism.selfWeightSag': 0.5, 'orders[0].tropism.phototropism': 0.4, 'orders[0].lengthM': 1.4, 'orders[0].radiusScaleM': 0.012, 'orders[0].insertionAngleDeg': 55, 'orders[0].internodeLengthM': 0.08,
    'orders[0].leaf.complexity': 'Pinnate', 'orders[0].leaf.pinnaPairCount': 3, 'orders[0].leaf.terminalLeaflet': true, 'orders[0].leaf.sizeM': 0.28, 'orders[0].leaf.laminaAspect': 1.0, 'orders[0].leaf.marginLobeCount': 2, 'orders[0].leaf.marginLobeDepth01': 0.3,   // leaflets broader than life, for a full leaf
    'orders[0].leaf.petioleLengthRatio': 0.15, 'orders[0].leaf.leafDensity': 1.0, 'orders[0].leaf.leavesPerCluster': 1, 'orders[0].leaf.droopDeg': 30,
    'orders[1].budBreakProb01': 0.3, 'orders[1].lengthRatio': 0.32, 'orders[1].climbing.thigmotropism': 0,
    'inflorescence.layout': 'Raceme', 'inflorescence.position': 'Axillary', 'inflorescence.maxCount': 8, 'inflorescence.tierCount': 4, 'environment.season01': 0.42, 'growth.bloomTimeYears': 0.27, 'growth.floweringTimeYears': 0.05, 'growth.ripeTimeYears': 0.45, 'inflorescence.peduncleLengthM': 0.08, 'inflorescence.peduncleGravitropism': 0.6,
    'flower.petalColor': rgb('#f2d23a'), 'fruit.radiusM': 0.028, 'fruit.elongation': 1.0, 'fruit.peakPos01': 0.5, 'fruit.distalTaper01': 0, 'fruit.polarIndent01': 0.03, 'fruit.gravitropism': 0.9,
    'fruit.immatureColor': rgb('#5f9a3a'), 'fruit.matureColor': rgb('#d8261e'),
    'view.distanceM': 3, 'view.targetHeightM': 0.8,
  }),
  potato: fromPaths({
    'growth.shootDieDownTimeYears': 0.7,   // herbaceous: the shoots die with the season
    'roots.vigorInWaterCulture01': 0.6, 'roots.vigorInMist01': 1, 'roots.vigorBareRooted01': 0.15,   // grown in aeroponics; its tubers do poorly under water; bare, it sprouts on the seed tuber's reserves, then withers
    'orders[0].leaf.outlineJitter01': 0.3, 'flower.variantCount': 3, 'flower.petalJitter01': 0.2, 'fruit.variantCount': 3, 'fruit.asymmetry01': 0.2,
    'fruit.setFraction01': 0.25,   // cymes of nine flowers, few set berries
    'flower.petalLengthM': 0.017,   // a rotate corolla about 3 cm across (drawn 0.82 x in a cyme)
    'material.leafPubescence01': 0.3, 'material.leafRoughness01': 0.7, 'material.leafTranslucency01': 0.35,   // dull, sparsely hairy leaves
    'fruit.densityKgPerM3': 1000,
    // Potato (Solanum tuberosum): a clump of leafy herbaceous stems about 75 cm tall from one seed
    // tuber, each ending in a cyme of white flowers and carried on by the bud below it;
    // odd-pinnate leaves of four pairs of ovate leaflets; green berries; fibrous roots
    'wood.disusedPipesPerYear': 0, 'wood.woodAreaPerLeafArea': 0.0001, 'orders[0].tipRadiusRatio': 0.14, 'wood.rootFlareRatio': 1,   // one season, stems about 1.3 cm at the base, no flare
    'wood.barkColor': rgb('#b3ab7c'),   // pale stem bases and roots
    'seed': 1, 'orders[0].branchingHabit': 'Sympodial', 'orders[0].apicalDominance01': 0.55, 'orderCount': 3, 'maxAxes': 600, 'orders[0].stemChlorophyll01': 0.9,
    'habit.basalStemCount': 5, 'habit.basalCrownRadiusM': 0.05, 'habit.basalSpreadAngleDeg': 24,   // the main stems, one from each sprouted eye
    'orders[0].acrotony01': 0.3, 'orders[0].shadeTolerance01': 0.6, 'orders[0].tropism.gravitropism': -0.45, 'orders[0].tropism.selfWeightSag': 0.45, 'orders[0].tropism.phototropism': 0.4,
    'orders[0].lengthM': 0.45, 'orders[0].radiusScaleM': 0.012, 'orders[0].insertionAngleDeg': 42, 'orders[0].internodeLengthM': 0.04, 'orders[0].nodeDeflectionDeg': 6, 'orders[0].bifurcationProb01': 0.15, 'orders[0].forkLengthRatioMin': 0.4, 'orders[0].forkLengthRatioMax': 0.55,
    'wood.nodalRingBulgeRatio': 0.06,   // nodes a little swollen
    'orders[0].leaf.complexity': 'Pinnate', 'orders[0].leaf.pinnaPairCount': 4, 'orders[0].leaf.terminalLeaflet': true, 'orders[0].leaf.pinnaLengthRatio': 0.3, 'orders[0].leaf.sizeM': 0.19, 'orders[0].leaf.laminaAspect': 0.62, 'orders[0].leaf.interjectedLeafletRatio': 0.25,   // a 25 cm leaf, small interjected leaflets between the pairs
    'orders[0].leaf.laminaPeakPos01': 0.38, 'orders[0].leaf.laminaBaseRoundness01': 0.7, 'orders[0].leaf.laminaApexRoundness01': 0.15, 'orders[0].leaf.marginRuffle01': 0.08, 'orders[0].leaf.pinnaAngleDeg': 66, 'orders[0].leaf.pinnaApexSweepDeg': 12,
    'orders[0].leaf.petioleLengthRatio': 0.2, 'orders[0].leaf.rachisRadiusRatio': 0.006, 'orders[0].leaf.leafDensity': 1.4, 'orders[0].leaf.leavesPerCluster': 1, 'orders[0].leaf.droopDeg': 15, 'orders[0].leaf.sizeAtTipRatio': 0.7,
    'orders[0].leaf.springColor': rgb('#4f9a3a'), 'orders[0].leaf.summerColor': rgb('#2f6e2c'), 'orders[0].leaf.autumnColor': rgb('#b89a3a'), 'orders[0].leaf.abaxialColor': rgb('#5f8a54'),   // the haulm yellows as it dies down
    'orders[1].budBreakProb01': 0.45, 'orders[1].lengthRatio': 0.4, 'orders[1].internodeLengthM': 0.04,
    'orders[2].lengthRatio': 0.5, 'orders[2].internodeLengthM': 0.035,
    'roots.lateralRootCount': 10, 'roots.lateralRootLengthM': 0.4, 'roots.lateralRootDipDeg': 35,   // adventitious roots from the stem bases
    'habit.subterraneanOrgan': 'StolonTubers', 'tubers.count': 10, 'tubers.stolonLengthM': 0.2, 'tubers.depthM': 0.1, 'tubers.lengthM': 0.09, 'tubers.elongation': 1.3, 'tubers.skinColor': rgb('#c9a86a'), 'roots.velamenColor': rgb('#e8e0c8'),   // oval tan tubers on white stolons, drawn full size though the plant is in flower
    'inflorescence.layout': 'Umbel', 'inflorescence.position': 'Terminal', 'inflorescence.apexFlowerProb01': 0.8, 'inflorescence.maxCount': 10, 'inflorescence.unitsPerTier': 3, 'inflorescence.flowersPerCluster': 3,   // a forked cyme of nine flowers
    'inflorescence.peduncleLengthM': 0.09, 'inflorescence.peduncleGravitropism': -0.3, 'environment.season01': 0.36, 'growth.bloomTimeYears': 0.36, 'growth.floweringTimeYears': 0.08, 'growth.phenologySpread01': 0.15, 'growth.ripeTimeYears': 0.52,
    'flower.petalCount': 5, 'flower.corollaFusion01': 0.1, 'flower.petalApexRoundness01': 0.2, 'flower.petalColor': rgb('#f4f1f6'), 'flower.centerColor': rgb('#f0c020'),   // yellow anthers
    'fruit.radiusM': 0.012, 'fruit.elongation': 1.0, 'fruit.peakPos01': 0.5, 'fruit.distalTaper01': 0, 'fruit.gravitropism': 0.9, 'fruit.immatureColor': rgb('#4f8a34'), 'fruit.matureColor': rgb('#8a9a48'),   // berries stay green, yellowing a little
    'view.distanceM': 2, 'view.targetHeightM': 0.25,
  }),
  bean: fromPaths({
    'growth.shootDieDownTimeYears': 0.7,   // herbaceous: the shoots die with the season
    'roots.vigorInWaterCulture01': 1, 'roots.vigorInMist01': 1,   // a crop grown in hydroponics and aeroponics
    'orders[0].leaf.outlineJitter01': 0.25, 'flower.variantCount': 3, 'flower.petalJitter01': 0.3, 'fruit.variantCount': 3, 'fruit.asymmetry01': 0.3,
    'fruit.setFraction01': 0.35,   // racemes of 16 flowers, about a third set pods
    'flower.petalLengthM': 0.016,   // flowers about 2 cm
    'material.leafRoughness01': 0.65,
    'fruit.densityKgPerM3': 650,   // pods with seeds
    // Runner bean: an annual twining vine winding up a pole, leaves of three broad
    // leaflets, red flowers on racemes, long green pods
    'wood.disusedPipesPerYear': 0, 'wood.woodAreaPerLeafArea': 0.00006, 'orders[0].tipRadiusRatio': 0.3,
    'seed': 13579, 'orders[0].branchingHabit': 'Monopodial', 'orders[0].apicalDominance01': 0.9, 'orderCount': 2, 'maxAxes': 400, 'orders[0].stemChlorophyll01': 0.9,
    'environment.support.kind': 'Stake', 'environment.support.offsetM': 0.03, 'environment.support.heightM': 2.2, 'environment.support.postRadiusM': 0.015, 'orders[0].climbing.mode': 'Twining', 'orders[0].climbing.thigmotropism': 4, 'orders[0].climbing.contactGapM': 0.001, 'orders[0].climbing.circumnutationRadiusM': 0.2, 'orders[0].climbing.selfSupportLengthM': 0.4,
    // fine steps and a helix's curvature: 12 cm steps drew the winding as chords off the pole
    'orders[0].segmentsPerM': 80, 'orders[0].tropism.bendLimit': 12, 'orders[0].tropism.gravitropism': -0.4, 'orders[0].tropism.selfWeightSag': 0.1, 'orders[0].tropism.phototropism': 0.2, 'orders[0].torsionDegPerM': 40, 'orders[0].lengthM': 2.6, 'orders[0].radiusScaleM': 0.004, 'orders[0].internodeLengthM': 0.12,
    'orders[0].leaf.complexity': 'Pinnate', 'orders[0].leaf.pinnaPairCount': 1, 'orders[0].leaf.terminalLeaflet': true, 'orders[0].leaf.pinnaLengthRatio': 0.42, 'orders[0].leaf.sizeM': 0.22, 'orders[0].leaf.laminaAspect': 1.4, 'orders[0].leaf.petioleLengthRatio': 0.35,   // trifoliate; leaflets broader than life, for a full leaf
    'orders[0].leaf.leafDensity': 1.0, 'orders[0].leaf.leavesPerCluster': 1, 'orders[0].leaf.droopDeg': 20,
    'orders[1].budBreakProb01': 0.15, 'orders[1].lengthRatio': 0.25,
    'inflorescence.layout': 'Raceme', 'inflorescence.position': 'Axillary', 'inflorescence.maxCount': 10, 'inflorescence.tierCount': 8, 'environment.season01': 0.4, 'growth.bloomTimeYears': 0.35, 'growth.floweringTimeYears': 0.04, 'growth.ripeTimeYears': 0.5, 'inflorescence.peduncleLengthM': 0.1, 'inflorescence.peduncleGravitropism': 0.6,
    'flower.petalColor': rgb('#d8322a'), 'fruit.radiusM': 0.009, 'fruit.elongation': 14, 'fruit.curvature01': 0.2, 'fruit.gravitropism': 0.95,
    'fruit.immatureColor': rgb('#5a9a32'), 'fruit.matureColor': rgb('#6a9a3a'),
    'view.distanceM': 3.6, 'view.targetHeightM': 1.2,
  }),
  ivy: fromPaths({
    'orders[0].leaf.outlineJitter01': 0.35,
    'material.leafCuticleGloss01': 0.5, 'material.leafRoughness01': 0.3, 'material.leafTranslucency01': 0.15,   // glossy leathery leaves
    // Ivy: stems clinging flat to a wall by adventitious roots, side shoots fanning out
    // across it, dark glossy evergreen leaves with three to five lobes in two ranks
    'orders[0].leaf.abscission01': 0.0,   // evergreen
    'wood.disusedPipesPerYear': 0.1, 'wood.woodAreaPerLeafArea': 0.00003,
    'seed': 82731, 'growth.yearsToMaturity': 8, 'growth.foliageSeasons': 6, 'orders[0].branchingHabit': 'Sympodial', 'orders[0].apicalDominance01': 0.6, 'orderCount': 3, 'maxAxes': 3000,
    'environment.support.kind': 'Wall', 'orders[0].climbing.mode': 'AdventitiousCling', 'orders[0].climbing.thigmotropism': 3, 'orders[0].tropism.bendLimit': 1.5, 'orders[0].climbing.contactGapM': 0.01,
    'orders[0].tropism.gravitropism': -0.35, 'orders[0].tropism.selfWeightSag': 0.1, 'orders[0].tropism.phototropism': 0.3, 'orders[0].lengthM': 2.8, 'orders[0].radiusScaleM': 0.02, 'orders[0].insertionAngleDeg': 60, 'habit.basalStemCount': 3, 'habit.basalCrownRadiusM': 0.04, 'environment.support.offsetM': 0.05,   // rooted at the wall's foot
    'orders[0].phyllotaxis': 'Distichous', 'orders[0].internodeLengthM': 0.04,
    'orders[0].leaf.complexity': 'Simple', 'orders[0].leaf.sizeM': 0.13, 'orders[0].leaf.laminaAspect': 0.95, 'orders[0].leaf.laminaPeakPos01': 0.4, 'orders[0].leaf.laminaBaseRoundness01': 0.8, 'orders[0].leaf.marginLobeCount': 2, 'orders[0].leaf.marginLobeDepth01': 0.5, 'orders[0].leaf.laminaApexRoundness01': 0.5,
    'orders[0].leaf.petioleLengthRatio': 0.4, 'orders[0].leaf.leafDensity': 2, 'orders[0].leaf.leavesPerCluster': 1, 'orders[0].leaf.springColor': rgb('#2f6a30'), 'orders[0].leaf.summerColor': rgb('#1c4a22'),
    'orders[1].budBreakProb01': 0.4, 'orders[1].insertionAngleDeg': 75, 'orders[1].lengthRatio': 0.6,
    'orders[2].budBreakProb01': 0.3, 'orders[2].insertionAngleDeg': 70, 'orders[2].lengthRatio': 0.6,
    'inflorescence.layout': 'None',
    'view.distanceM': 5, 'view.targetHeightM': 1.6,
  }),
  sunflower: fromPaths({
    'growth.shootDieDownTimeYears': 0.7,   // herbaceous: the shoots die with the season
    'flower.petalLengthM': 0.07425,
    'material.leafPubescence01': 0.6, 'material.woodRoughness01': 0.8, 'material.leafRoughness01': 0.8, 'material.leafTranslucency01': 0.35, 'material.reproductiveRoughness01': 0.7,   // rough hairy leaves
    // Sunflower: one stout unbranched stem, big rough heart-shaped leaves, one large
    // head (a capitulum: a dark disc ringed with yellow rays) nodding at the top
    'wood.disusedPipesPerYear': 0, 'wood.woodAreaPerLeafArea': 0.00012, 'orders[0].tipRadiusRatio': 0.5,
    'seed': 90211, 'orders[0].branchingHabit': 'Monopodial', 'orders[0].apicalDominance01': 1.0, 'orderCount': 1, 'orders[0].stemChlorophyll01': 0.9, 'orders[0].phyllotaxis': 'Spiral',
    'orders[0].tropism.gravitropism': -0.9, 'orders[0].tropism.selfWeightSag': 0.05, 'orders[0].tropism.phototropism': 0.25, 'orders[0].lengthM': 2.2, 'orders[0].radiusScaleM': 0.02, 'orders[0].internodeLengthM': 0.12,
    'orders[0].leaf.complexity': 'Simple', 'orders[0].leaf.sizeM': 0.42, 'orders[0].leaf.laminaAspect': 0.95, 'orders[0].leaf.laminaPeakPos01': 0.32, 'orders[0].leaf.laminaBaseRoundness01': 0.8, 'orders[0].leaf.marginSerration01': 0.12,
    'orders[0].leaf.petioleLengthRatio': 0.3, 'orders[0].leaf.leafDensity': 1.0, 'orders[0].leaf.leavesPerCluster': 1, 'orders[0].leaf.droopDeg': 55, 'orders[0].leaf.bladeArch': 0.6,   // big leaves hang from their stalks
    'inflorescence.layout': 'Capitulum', 'inflorescence.position': 'Terminal', 'inflorescence.apexFlowerProb01': 1, 'inflorescence.apexFlowerTiltDeg': 60, 'environment.season01': 0.43, 'growth.bloomTimeYears': 0.42, 'growth.floweringTimeYears': 0.08, 'growth.ripeTimeYears': 0.56, 'inflorescence.peduncleGravitropism': 0.5, 'flower.rayFloretCount': 30,
    'inflorescence.peduncleLengthM': 0.3,   // a bare neck curving over to the nodding head
    'flower.capitulumRadiusM': 0.11, 'flower.rayLengthRatio': 1.0, 'orders[0].leaf.sizeAtTipRatio': 0.45,
    'flower.discColor': rgb('#4a2e14'), 'flower.rayColor': rgb('#f5c01f'),
    'view.distanceM': 3.6, 'view.targetHeightM': 1.3,
  }),
  dahlia: fromPaths({
    'material.leafRoughness01': 0.5, 'material.leafTranslucency01': 0.3, 'material.reproductiveRoughness01': 0.55, 'material.reproductiveTranslucency01': 0.35,
    // Dahlia 'Yellow Hammer': a dwarf bedding dahlia about 60 cm, from tubers, dark hollow stems
    // branching in opposite pairs, bronze-black pinnate leaves, single flowers of eight broad
    // flat bright yellow rays round a golden disc held just above the foliage
    'wood.disusedPipesPerYear': 0, 'wood.woodAreaPerLeafArea': 0.0001, 'orders[0].tipRadiusRatio': 0.4, 'orders[0].stemChlorophyll01': 0.3, 'wood.barkColor': rgb('#3e2228'), 'wood.greenStemColor': rgb('#3b3226'), 'inflorescence.stalkColor': rgb('#3e2f26'),
    'seed': 47120, 'growth.yearsToMaturity': 1, 'growth.foliageSeasons': 1, 'orders[0].branchingHabit': 'Monopodial', 'orders[0].phyllotaxis': 'Decussate', 'orders[0].apicalDominance01': 0.4,
    'habit.basalStemCount': 3, 'habit.basalCrownRadiusM': 0.05, 'habit.basalSpreadAngleDeg': 16, 'orderCount': 3, 'maxAxes': 400,
    'orders[0].tropism.gravitropism': -0.8, 'orders[0].tropism.selfWeightSag': 0.1, 'orders[0].tropism.phototropism': 0.25, 'orders[0].lengthM': 0.55, 'orders[0].radiusScaleM': 0.011, 'orders[0].internodeLengthM': 0.08,
    'orders[0].branchingStart01': 0.25, 'orders[0].insertionAngleDeg': 38,
    'orders[1].lengthRatio': 0.6, 'orders[1].internodeLengthM': 0.06, 'orders[1].tropism.gravitropism': -0.6, 'orders[1].budBreakProb01': 0.7,
    'orders[2].lengthRatio': 0.5, 'orders[2].internodeLengthM': 0.05,
    'orders[0].leaf.complexity': 'Pinnate', 'orders[0].leaf.pinnaPairCount': 2, 'orders[0].leaf.terminalLeaflet': true, 'orders[0].leaf.pinnaLengthRatio': 0.35, 'orders[0].leaf.sizeM': 0.14,
    'orders[0].leaf.laminaAspect': 1.2, 'orders[0].leaf.marginSerration01': 0.2, 'orders[0].leaf.petioleLengthRatio': 0.15, 'orders[0].leaf.leafDensity': 1.0, 'orders[0].leaf.leavesPerCluster': 1,   // leaflets broader than life, for a full leaf
    'orders[0].leaf.springColor': rgb('#3a2a24'), 'orders[0].leaf.summerColor': rgb('#2a2220'), 'orders[0].leaf.autumnColor': rgb('#33241f'), 'orders[0].leaf.abaxialColor': rgb('#4a2f34'),   // bronze-black all season, frost-killed not coloured
    'orders[0].leaf.sizeAtTipRatio': 0.5, 'orders[0].leaf.abscission01': 0.0,
    'inflorescence.layout': 'Capitulum', 'inflorescence.position': 'Terminal', 'inflorescence.apexFlowerProb01': 1, 'inflorescence.apexFlowerTiltDeg': 20, 'inflorescence.peduncleLengthM': 0.14, 'inflorescence.peduncleGravitropism': -0.4,
    'environment.season01': 0.55, 'growth.bloomTimeYears': 0.5, 'growth.floweringTimeYears': 0.3, 'growth.ripeTimeYears': 0.85,
    'flower.capitulumRadiusM': 0.015, 'flower.rayFloretCount': 8, 'flower.rayWhorlCount': 1, 'flower.rayLengthRatio': 2.6,   // a single head about 7 cm across
    'flower.rayWidthRatio': 1.5, 'flower.petalApexRoundness01': 0.8, 'flower.petalCurl01': 0.05, 'flower.rayInnerCupDeg': 0,
    'flower.discColor': rgb('#c97a12'), 'flower.rayColor': rgb('#f5cf12'),
    'view.distanceM': 1.8, 'view.targetHeightM': 0.35,
  }),
  elder: fromPaths({
    'roots.vigorInWaterCulture01': 0.5, 'roots.vigorInMist01': 0.5,   // a woody plant out of soil: slow and small
    'habit.clusterMaxSizeRatio': 0.15, 'orders[0].leaf.outlineJitter01': 0.25, 'flower.variantCount': 3, 'fruit.variantCount': 3, 'fruit.asymmetry01': 0.15,
    'material.leafRoughness01': 0.45, 'material.leafTranslucency01': 0.25, 'material.reproductiveTranslucency01': 0.4, 'fruit.densityKgPerM3': 1000,
    // Black elder (Sambucus nigra 'Black Lace'): a deciduous shrub of many arching stems from the
    // base, grey corky bark, finely cut purple-black pinnate leaves, broad flat cymes of tiny
    // pale pink flowers in early summer, then drooping heads of black berries
    'seed': 60917, 'growth.yearsToMaturity': 6, 'growth.foliageSeasons': 1, 'orders[0].branchingHabit': 'Sympodial', 'orders[0].phyllotaxis': 'Decussate', 'orders[0].apicalDominance01': 0.25,
    'habit.basalStemCount': 9, 'habit.basalCrownRadiusM': 0.25, 'habit.basalSpreadAngleDeg': 28,
    'wood.disusedPipesPerYear': 0.06, 'wood.barkColor': rgb('#857a6a'), 'orders[0].tipRadiusRatio': 0.05, 'wood.woodAreaPerLeafArea': 0.0001,
    'orders[0].acrotony01': 0.3, 'orders[0].shadeTolerance01': 0.5, 'orders[0].tropism.gravitropism': -0.2, 'orders[0].tropism.selfWeightSag': 0.6, 'orders[0].tropism.phototropism': 0.4,
    'orders[0].lengthM': 2.1, 'orders[0].radiusScaleM': 0.04, 'orders[0].insertionAngleDeg': 40, 'orders[0].branchingStart01': 0.3, 'orders[0].stemChlorophyll01': 0.2, 'orderCount': 3, 'maxAxes': 1200,
    'orders[1].internodeLengthM': 0.07, 'orders[1].budBreakProb01': 0.75, 'orders[1].lengthRatio': 0.45, 'orders[1].tropism.gravitropism': -0.1,
    'orders[2].internodeLengthM': 0.05, 'orders[2].lengthRatio': 0.5,
    'orders[0].leaf.complexity': 'Pinnate', 'orders[0].leaf.pinnaPairCount': 2, 'orders[0].leaf.terminalLeaflet': true, 'orders[0].leaf.pinnaLengthRatio': 0.4, 'orders[0].leaf.sizeM': 0.24,
    'orders[0].leaf.laminaAspect': 0.9, 'orders[0].leaf.marginLobeCount': 7, 'orders[0].leaf.marginLobeDepth01': 0.65, 'orders[0].leaf.petioleLengthRatio': 0.15,   // leaflets cut almost to the midrib: lace
    'orders[0].leaf.leafDensity': 1, 'orders[0].leaf.leavesPerCluster': 1,
    'orders[0].leaf.springColor': rgb('#3b2230'), 'orders[0].leaf.summerColor': rgb('#241419'), 'orders[0].leaf.autumnColor': rgb('#4a1a26'), 'orders[0].leaf.abaxialColor': rgb('#3d2a31'),
    'inflorescence.layout': 'Umbel', 'inflorescence.position': 'Terminal', 'inflorescence.unitsPerTier': 18, 'inflorescence.flowersPerCluster': 9, 'inflorescence.peduncleLengthM': 0.16, 'inflorescence.maxCount': 70, 'fruit.setFraction01': 0.8,   // flat cymes 15 cm across
    'environment.season01': 0.36, 'growth.bloomTimeYears': 0.36, 'growth.floweringTimeYears': 0.08, 'growth.ripeTimeYears': 0.65,
    'flower.petalCount': 5, 'flower.petalLengthM': 0.006, 'flower.petalColor': rgb('#f3c4d3'), 'flower.centerColor': rgb('#f1e3b0'), 'inflorescence.stalkColor': rgb('#8a6a6e'),
    'fruit.radiusM': 0.003, 'fruit.immatureColor': rgb('#5a3a3a'), 'fruit.matureColor': rgb('#140a14'),
    'view.distanceM': 6, 'view.targetHeightM': 1.2,
  }),
  hedgerow: fromPaths({
    'roots.vigorInWaterCulture01': 0.5, 'roots.vigorInMist01': 0.5,   // a woody plant out of soil: slow and small
    'habit.clusterMaxSizeRatio': 0.15, 'orders[0].leaf.outlineJitter01': 0.3, 'flower.variantCount': 3, 'fruit.variantCount': 3, 'fruit.asymmetry01': 0.2,
    'material.leafRoughness01': 0.5, 'material.leafTranslucency01': 0.4, 'fruit.densityKgPerM3': 1000,
    // A field hedgerow of hawthorn (Crataegus monogyna): a row of shrubs planted close, grown up
    // into one another into a dense twiggy wall; small lobed leaves, white blossom, red haws
    'seed': 73015, 'growth.yearsToMaturity': 15, 'growth.foliageSeasons': 1, 'orders[0].branchingHabit': 'Sympodial', 'orders[0].apicalDominance01': 0.2,
    'habit.basalStemCount': 20, 'habit.stemRowLengthM': 8, 'habit.basalCrownRadiusM': 0.3, 'habit.basalSpreadAngleDeg': 10,
    'wood.disusedPipesPerYear': 0.05, 'wood.barkColor': rgb('#5d5148'), 'orders[0].tipRadiusRatio': 0.015, 'wood.woodAreaPerLeafArea': 0.0001,
    'orders[0].acrotony01': 0.2, 'orders[0].shadeTolerance01': 0.6, 'orders[0].tropism.gravitropism': -0.35, 'orders[0].tropism.selfWeightSag': 0.3, 'orders[0].tropism.phototropism': 0.5,
    'orders[0].lengthM': 2.4, 'orders[0].radiusScaleM': 0.07, 'orders[0].insertionAngleDeg': 50, 'orders[0].branchingStart01': 0.1, 'orderCount': 4, 'maxAxes': 6000,
    'orders[1].internodeLengthM': 0.06, 'orders[1].budBreakProb01': 0.45, 'orders[1].lengthRatio': 0.5,
    'orders[2].internodeLengthM': 0.035, 'orders[2].lengthRatio': 0.5,
    'orders[3].internodeLengthM': 0.025, 'orders[3].lengthRatio': 0.45,
    'orders[0].leaf.sizeM': 0.045, 'orders[0].leaf.laminaAspect': 0.9, 'orders[0].leaf.marginLobeCount': 3, 'orders[0].leaf.marginLobeDepth01': 0.55, 'orders[0].leaf.petioleLengthRatio': 0.25,
    'orders[0].leaf.leafDensity': 1.5, 'orders[0].leaf.leavesPerCluster': 1, 'orders[0].shortShoots.share01': 0.5, 'orders[0].shortShoots.leafCount': 5,
    'inflorescence.layout': 'Umbel', 'inflorescence.unitsPerTier': 9, 'inflorescence.peduncleLengthM': 0.05, 'inflorescence.maxCount': 900, 'fruit.setFraction01': 0.7,   // flat corymbs of blossom
    'environment.season01': 0.3, 'growth.bloomTimeYears': 0.3, 'growth.ripeTimeYears': 0.7,
    'flower.petalCount': 5, 'flower.petalLengthM': 0.006, 'flower.petalColor': rgb('#f6f3ea'), 'flower.centerColor': rgb('#c9a0b0'),
    'fruit.radiusM': 0.005, 'fruit.immatureColor': rgb('#7a9a3a'), 'fruit.matureColor': rgb('#b3201c'),
    'view.distanceM': 11, 'view.targetHeightM': 1.2,
  }),
  bonsai: fromPaths({
    'roots.vigorInWaterCulture01': 0.5, 'roots.vigorInMist01': 0.5,   // a woody plant out of soil: slow and small
    'habit.clusterMaxSizeRatio': 0.12, 'orders[0].leaf.outlineJitter01': 0.2,
    'material.leafRoughness01': 0.5, 'material.leafTranslucency01': 0.45,
    // A large trident maple bonsai (Acer buergerianum), about a metre: an old dwarfed tree, root
    // bound, its trunk short, thick at the flared base and quickly tapering with movement in it,
    // a low broad crown of short-jointed twigs and small three-lobed leaves
    'seed': 18823, 'growth.yearsToMaturity': 60, 'growth.foliageSeasons': 1, 'orders[0].branchingHabit': 'Sympodial', 'orders[0].phyllotaxis': 'Decussate', 'orders[0].apicalDominance01': 0.5,
    'wood.woodAreaPerLeafArea': 0.003, 'wood.disusedPipesPerYear': 0.03, 'wood.barkColor': rgb('#857565'), 'wood.rootFlareRatio': 1.4, 'wood.knotSizeRatio': 0.6, 'wood.burlsPerM': 0.8, 'wood.burlSizeRatio': 0.35, 'wood.branchCollar01': 0.8, 'material.woodRoughness01': 0.75,
    'roots.lateralRootCount': 7, 'roots.lateralRootLengthM': 0.55, 'roots.lateralRootDipDeg': 6,   // nebari: root shoulders spreading over the soil
    'orders[0].lengthM': 0.9, 'orders[0].radiusScaleM': 0.2, 'orders[0].tipRadiusRatio': 0.005, 'orders[0].nutationDegPerM': 110, 'orders[0].nutationWavelengthM': 0.45,
    'orders[0].acrotony01': 0.3, 'orders[0].tropism.gravitropism': -0.3, 'orders[0].tropism.selfWeightSag': 0.2, 'orders[0].tropism.phototropism': 0.35,
    'orders[0].branchingStart01': 0.2, 'orders[0].insertionAngleDeg': 80, 'orders[0].internodeLengthM': 0.07, 'orderCount': 5, 'maxAxes': 5000,
    'orders[1].lengthRatio': 0.6, 'orders[1].insertionAngleDeg': 45, 'orders[1].tropism.gravitropism': -0.1, 'orders[1].tropism.phototropism': 0.1, 'orders[1].internodeLengthM': 0.04, 'orders[1].budBreakProb01': 0.6,
    'orders[2].lengthRatio': 0.5, 'orders[2].tropism.gravitropism': -0.3, 'orders[2].insertionAngleDeg': 40, 'orders[2].internodeLengthM': 0.025, 'orders[2].budBreakProb01': 0.6,
    'orders[3].lengthRatio': 0.5, 'orders[3].internodeLengthM': 0.018,
    'orders[4].lengthRatio': 0.45, 'orders[4].internodeLengthM': 0.012,
    'orders[0].leaf.sizeM': 0.03, 'orders[0].leaf.laminaAspect': 0.9, 'orders[0].leaf.marginLobeCount': 2, 'orders[0].leaf.marginLobeDepth01': 0.35, 'orders[0].leaf.petioleLengthRatio': 0.35,
    'orders[0].leaf.leafDensity': 2.2, 'orders[0].leaf.leavesPerCluster': 1, 'orders[0].shortShoots.share01': 0.5, 'orders[0].shortShoots.leafCount': 4,   // dense, short-jointed twigs
    'orders[0].leaf.summerColor': rgb('#4f7a30'), 'orders[0].leaf.autumnColor': rgb('#c8542a'), 'inflorescence.layout': 'None', 'environment.season01': 0.4,
    'view.distanceM': 3, 'view.targetHeightM': 0.5,
  }),
  tulip: fromPaths({
    'material.leafGlaucousness01': 0.45, 'material.leafRoughness01': 0.45, 'material.leafTranslucency01': 0.25, 'material.reproductiveRoughness01': 0.45, 'material.reproductiveTranslucency01': 0.45,
    'fruit.densityKgPerM3': 350,   // dry capsules
    // Tulip: a few broad grey-green leaves from a bulb at ground level and one cupped
    // red flower on a bare stalk
    'seed': 15091, 'habit.meristemLayout': 'BasalRosette', 'habit.basalCrownRadiusM': 0.01, 'orders[0].tropism.gravitropism': -0.8, 'orders[0].tropism.selfWeightSag': 0.1,
    'orders[0].leaf.complexity': 'Simple', 'orders[0].leaf.laminaAspect': 0.3, 'orders[0].leaf.laminaPeakPos01': 0.35, 'orders[0].leaf.petioleLengthRatio': 0.0, 'orders[0].leaf.laminaCamber': 0.4, 'orders[0].leaf.bladeArch': 0.3,
    'orders[0].leaf.leafDensity': 0.25, 'orders[0].leaf.abscission01': 0.0, 'environment.season01': 0.1, 'orders[0].leaf.sizeM': 0.25, 'orders[0].leaf.abaxialColor': rgb('#6f9a7a'),
    'orders[0].leaf.springColor': rgb('#6f9a72'), 'orders[0].leaf.summerColor': rgb('#5a8a66'),
    'inflorescence.layout': 'Solitary', 'growth.bloomTimeYears': 0.1, 'growth.floweringTimeYears': 0.06, 'growth.ripeTimeYears': 0.27, 'inflorescence.peduncleLengthM': 0.35, 'inflorescence.peduncleGravitropism': -0.95,
    'flower.petalCount': 6, 'flower.corollaWhorlCount': 1, 'flower.corollaFusion01': 0, 'flower.corollaCup': 1.5,   // 2 x 3 tepals, drawn as one overlapping whorl
    'flower.petalApexRoundness01': 1, 'flower.petalCurl01': 0.5, 'flower.petalLengthM': 0.075, 'flower.petalColor': rgb('#d8202a'), 'flower.centerColor': rgb('#5a8a46'),
    'fruit.radiusM': 0.011, 'fruit.elongation': 1.8,   // a capsule 4 x 2.2 cm
    'fruit.gravitropism': 0,   // the cup held upright on its stalk
    'view.distanceM': 0.9, 'view.targetHeightM': 0.2,
  }),
  opuntia: fromPaths({
    'roots.vigorInWaterCulture01': 0.1, 'roots.vigorInMist01': 0.4, 'roots.vigorBareRooted01': 0.3, 'wood.stemWaterStorage01': 0.9,   // a succulent: rots at the foot in standing water, lasts long dry
    'flower.variantCount': 3, 'flower.petalJitter01': 0.3, 'fruit.variantCount': 3, 'fruit.asymmetry01': 0.4,
    'fruit.setFraction01': 0.8,   // most flowers set
    'flower.petalLengthM': 0.03,   // flowers about 7 cm
    'material.leafGlaucousness01': 0.25, 'material.woodRoughness01': 0.55, 'material.leafRoughness01': 0.55, 'material.leafTranslucency01': 0.1,   // waxy pads
    'fruit.densityKgPerM3': 1000,   // prickly pears
    // Prickly pear: a shrub of flat oval pads (cladodes) jointed end to end, each new
    // pad from the rim of the last; tufts of spines on the faces, yellow flowers and
    // red fruit along the top rims
    // (each axis is one pad: forks at the rim, side pads as long as their parent;
    // pipeExp 3 and no disused pipes, so lower pads stay close to the upper ones)
    'orders[0].leaf.abscission01': 0.0,   // pads are kept
    'seed': 37465, 'orders[0].branchingHabit': 'Sympodial', 'orders[0].bifurcationProb01': 0.323, 'orders[0].phyllotaxis': 'Distichous', 'orders[0].apicalDominance01': 0.3, 'orderCount': 4, 'maxAxes': 200,
    'orders[0].crossSection': 'CladodeFlat', 'orders[0].leaf.cladodeWidthRatio': 3.6, 'orders[0].leaf.cladodeThicknessRatio': 0.4, 'orders[0].leaf.cladodeOvalProfile01': 1,
    'wood.pipeModel': 'Tips', 'wood.pipeModelExponent': 3, 'wood.disusedPipesPerYear': 0, 'orders[0].tipRadiusRatio': 1, 'orders[0].lateralLengthTaper': 0, 'orders[0].acrotony01': 0,
    'wood.jointConstriction01': 0, 'wood.branchCollar01': 0, 'wood.junctionWeld': 0, 'wood.rootFlareRatio': 1,
    'orders[0].stemChlorophyll01': 0.95, 'wood.greenStemColor': rgb('#5f8a44'), 'orders[0].tropism.gravitropism': -0.5, 'orders[0].tropism.selfWeightSag': 0.02, 'orders[0].tropism.phototropism': 0.3, 'orders[0].tropism.autotropism01': 0.3, 'orders[0].torsionDegPerM': 0,
    'orders[0].lengthM': 0.38, 'orders[0].radiusScaleM': 0.034, 'orders[0].insertionAngleDeg': 35,
    'orders[0].leaf.complexity': 'SpineCluster', 'orders[0].leaf.sizeM': 0.018, 'orders[0].leaf.leafDensity': 1, 'orders[0].internodeLengthM': 0.04, 'orders[0].leaf.leavesPerCluster': 3,
    'orders[0].spines.radialCount': 3, 'orders[0].spines.radialSpreadDeg': 40, 'orders[0].spines.centralCount': 1, 'orders[0].spines.centralLengthRatio': 1.5, 'orders[0].spines.areoleRatio': 0.2,
    'orders[0].spines.radialColor': rgb('#e8dfc4'), 'orders[0].spines.centralColor': rgb('#d8cfa8'), 'orders[0].spines.areoleColor': rgb('#c9b98a'),
    'orders[0].branchingStart01': 0.85, 'orders[0].budBreakProb01': 0.95,
    'orders[1].lengthRatio': 1.5,
    'orders[2].lengthRatio': 1,
    'orders[3].lengthRatio': 0.95,
    // pads sprout at the narrow top joint
    'inflorescence.layout': 'Solitary', 'inflorescence.position': 'Terminal', 'inflorescence.flowersPerApex': 3, 'inflorescence.apexFlowerProb01': 0.6, 'flower.petalCount': 12,
    'flower.corollaWhorlCount': 2, 'flower.corollaFusion01': 0.3, 'flower.petalColor': rgb('#f2cf3a'), 'flower.centerColor': rgb('#c8d24a'), 'fruit.radiusM': 0.03,
    'inflorescence.peduncleLengthM': 0, 'fruit.gravitropism': 0, 'environment.season01': 0.24, 'growth.bloomTimeYears': 0.22, 'growth.floweringTimeYears': 0.04, 'growth.ripeTimeYears': 0.5, 'fruit.elongation': 1.4, 'fruit.immatureColor': rgb('#6a9a3a'), 'fruit.matureColor': rgb('#b0203a'),
    'view.distanceM': 3.2, 'view.targetHeightM': 0.75,
  }),
  echeveria: fromPaths({
    'roots.vigorInWaterCulture01': 0.1, 'roots.vigorInMist01': 0.4, 'roots.vigorBareRooted01': 0.3, 'wood.stemWaterStorage01': 0.9,   // a succulent: rots at the foot in standing water, lasts long dry
    'flower.variantCount': 3, 'flower.petalJitter01': 0.25, 'fruit.variantCount': 3, 'fruit.asymmetry01': 0.2,
    'fruit.setFraction01': 0.5,   // about half set
    'flower.petalLengthM': 0.008,   // bell flowers about 1 cm
    'material.leafGlaucousness01': 0.6, 'material.leafRoughness01': 0.5, 'material.leafTranslucency01': 0.15,   // succulent rosette
    'fruit.densityKgPerM3': 300,   // dry capsules
    // Echeveria: a tight ground rosette of thick spoon-shaped blue-grey leaves, the
    // outer ones spreading flat; a leaning scape of orange bells (shown in flower)
    'seed': 70771, 'habit.meristemLayout': 'BasalRosette', 'habit.basalCrownRadiusM': 0.02, 'orders[0].tropism.gravitropism': 0.1, 'orders[0].tropism.selfWeightSag': 0.02,
    'rosette.innerLeafAngleDeg': 30, 'rosette.outerLeafAngleDeg': 86,   // a shallow dish: the outer leaves lie on the ground
    'orders[0].leaf.complexity': 'Simple', 'orders[0].leaf.laminaAspect': 0.45, 'orders[0].leaf.laminaPeakPos01': 0.7, 'orders[0].leaf.laminaApexRoundness01': 0.85, 'orders[0].leaf.petioleLengthRatio': 0.0,
    'orders[0].leaf.laminaThicknessM': 0.01, 'orders[0].leaf.laminaCamber': 0.3, 'orders[0].leaf.bladeArch': 0.05, 'orders[0].leaf.leafDensity': 2, 'orders[0].leaf.abscission01': 0.0, 'environment.season01': 0.35,
    'orders[0].leaf.sizeM': 0.07, 'rosette.heading01': 0, 'orders[0].leaf.normalUpBias01': 0.4,
    'orders[0].leaf.springColor': rgb('#6f9a92'), 'orders[0].leaf.summerColor': rgb('#628c88'), 'orders[0].leaf.abaxialColor': rgb('#7f9494'),
    'inflorescence.layout': 'Raceme', 'growth.bloomTimeYears': 0.35, 'growth.floweringTimeYears': 0.08, 'growth.ripeTimeYears': 0.45, 'inflorescence.position': 'Axillary', 'inflorescence.scapeHeightRatio': 2.4, 'inflorescence.scapeRadiusM': 0.0025, 'inflorescence.peduncleLengthM': 0.07, 'inflorescence.peduncleGravitropism': 0.4, 'flower.petalColor': rgb('#f28a4a'), 'inflorescence.tierCount': 4,   // a slender scape from a leaf axil, nodding at the tip
    'fruit.radiusM': 0.003, 'fruit.elongation': 1.5,
    'view.distanceM': 0.6, 'view.targetHeightM': 0.1,
  }),
  dragon: fromPaths({
    'roots.vigorInWaterCulture01': 0.1, 'roots.vigorInMist01': 0.4, 'roots.vigorBareRooted01': 0.3, 'wood.stemWaterStorage01': 0.5,   // a succulent: rots at the foot in standing water, lasts long dry
    'material.leafGlaucousness01': 0.55, 'material.leafRoughness01': 0.45, 'material.leafTranslucency01': 0.15, 'material.woodRoughness01': 0.7,   // stiff waxy leaves, smooth grey bark
    // Dragon tree (Dracaena draco): a thick trunk forking again and again into a dense
    // upturned umbrella, each fork ending in a tuft of stiff sword leaves and bare below it
    'seed': 31447, 'growth.yearsToMaturity': 80, 'growth.foliageSeasons': 3, 'orders[0].branchingHabit': 'Dichotomous', 'orders[0].apicalDominance01': 0.2, 'orderCount': 6, 'maxAxes': 3000, 'orders[0].budBreakProb01': 0,   // forks only
    'wood.woodAreaPerLeafArea': 0.0018, 'wood.pipeModelExponent': 2.0, 'wood.disusedPipesPerYear': 0.0, 'wood.rootFlareRatio': 1.4, 'wood.barkColor': rgb('#9a9286'),
    'orders[0].lengthM': 3.2, 'orders[0].radiusScaleM': 0.45, 'orders[0].tropism.gravitropism': -0.5, 'orders[0].tropism.selfWeightSag': 0.05, 'orders[0].tropism.phototropism': 0.1,
    'orders[0].bifurcationProb01': 0.38, 'orders[0].forkShootCount': 3, 'orders[0].forkAngleDeg': 34, 'orders[0].forkLengthRatioMin': 0.55, 'orders[0].forkLengthRatioMax': 0.7, 'orders[0].internodeLengthM': 0.06,
    'orders[0].leaf.complexity': 'Simple', 'orders[0].leaf.sizeM': 0.6, 'orders[0].leaf.laminaAspect': 0.06, 'orders[0].leaf.laminaPeakPos01': 0.2, 'orders[0].leaf.laminaApexRoundness01': 0, 'orders[0].leaf.petioleLengthRatio': 0,
    'orders[0].leaf.leafDensity': 7, 'orders[0].leaf.foliageStart01': 0.8, 'orders[0].leaf.bladeArch': 0.25, 'orders[0].leaf.bladeVFoldDeg': 20, 'orders[0].leaf.abscission01': 0.0,
    'orders[0].leaf.springColor': rgb('#5e8a6a'), 'orders[0].leaf.summerColor': rgb('#4f7a5e'), 'inflorescence.layout': 'None', 'environment.season01': 0.5,
    'view.distanceM': 16, 'view.targetHeightM': 4.5,
  }),
  poplar: fromPaths({
    'habit.clusterMaxSizeRatio': 0.1,
    'material.leafRoughness01': 0.45, 'material.leafTranslucency01': 0.35,
    // Lombardy poplar (Populus nigra 'Italica'): fastigiate, every limb held steeply up
    // against the trunk in a column five times taller than wide
    'seed': 18233, 'growth.yearsToMaturity': 35, 'growth.foliageSeasons': 1, 'orders[0].branchingHabit': 'Monopodial', 'orders[0].apicalDominance01': 0.75, 'orderCount': 5, 'maxAxes': 4000,
    'wood.woodAreaPerLeafArea': 0.0001, 'wood.disusedPipesPerYear': 0.03, 'wood.barkColor': rgb('#6e675e'),
    'orders[0].lengthM': 24, 'orders[0].radiusScaleM': 0.3, 'orders[0].acrotony01': 0.3, 'orders[0].tropism.gravitropism': -1.2, 'orders[0].tropism.selfWeightSag': 0.1, 'orders[0].tropism.phototropism': 0.1,
    'orders[0].branchingStart01': 0.06, 'orders[0].budBreakProb01': 0.95, 'orders[0].internodeLengthM': 0.2, 'orders[0].insertionAngleDeg': 25,
    'orders[1].lengthRatio': 0.4, 'orders[1].insertionAngleDeg': 30, 'orders[1].tropism.gravitropism': -1.2, 'orders[1].internodeLengthM': 0.12, 'orders[1].budBreakProb01': 0.7,
    'orders[2].lengthRatio': 0.6, 'orders[2].internodeLengthM': 0.06, 'orders[2].budBreakProb01': 0.45, 'orders[2].tropism.gravitropism': -1.0,
    'orders[3].lengthRatio': 0.6, 'orders[3].internodeLengthM': 0.035,
    'orders[4].lengthRatio': 0.5, 'orders[4].internodeLengthM': 0.025,
    // triangular leaves on long flattened petioles
    'orders[0].leaf.sizeM': 0.08, 'orders[0].leaf.laminaAspect': 0.9, 'orders[0].leaf.laminaPeakPos01': 0.2, 'orders[0].leaf.laminaApexRoundness01': 0, 'orders[0].leaf.laminaBaseRoundness01': 0.2,
    'orders[0].leaf.petioleLengthRatio': 0.35, 'orders[0].leaf.leafDensity': 1.6, 'orders[0].shortShoots.share01': 0.5, 'orders[0].shortShoots.leafCount': 5,
    'orders[0].leaf.summerColor': rgb('#3f7a34'), 'inflorescence.layout': 'None', 'environment.season01': 0.35,
    'view.distanceM': 42, 'view.targetHeightM': 11,
  }),
  maple: fromPaths({
    'roots.vigorInWaterCulture01': 0.5, 'roots.vigorInMist01': 0.5,   // a woody plant out of soil: slow and small
    'habit.clusterMaxSizeRatio': 0.1, 'orders[0].leaf.outlineJitter01': 0.2,
    'material.leafRoughness01': 0.5, 'material.leafTranslucency01': 0.5,
    // Japanese maple (Acer palmatum): opposite (decussate) branching in layered, wider
    // than tall tiers; small deeply cut palmate leaves, red
    'seed': 60212, 'growth.yearsToMaturity': 30, 'growth.foliageSeasons': 1, 'orders[0].branchingHabit': 'Monopodial', 'orders[0].phyllotaxis': 'Decussate', 'orders[0].apicalDominance01': 0.35, 'orderCount': 5, 'maxAxes': 8000,
    'wood.woodAreaPerLeafArea': 0.00008, 'wood.disusedPipesPerYear': 0.05, 'wood.barkColor': rgb('#6e5f58'), 'material.woodRoughness01': 0.5,
    'orders[0].lengthM': 3.5, 'orders[0].radiusScaleM': 0.14, 'orders[0].acrotony01': 0.4, 'orders[0].tropism.gravitropism': -0.3, 'orders[0].tropism.selfWeightSag': 0.4, 'orders[0].tropism.phototropism': 0.3, 'orders[0].insertionAngleDeg': 55,
    'orders[0].branchingStart01': 0.25, 'orders[0].internodeLengthM': 0.25,
    'orders[1].lengthRatio': 0.8, 'orders[1].insertionAngleDeg': 50, 'orders[1].tropism.gravitropism': 0.1, 'orders[1].internodeLengthM': 0.1, 'orders[1].budBreakProb01': 0.5,
    'orders[2].lengthRatio': 0.55, 'orders[2].internodeLengthM': 0.06, 'orders[2].budBreakProb01': 0.5,
    'orders[3].lengthRatio': 0.5, 'orders[3].internodeLengthM': 0.035,
    'orders[4].lengthRatio': 0.45, 'orders[4].internodeLengthM': 0.025,
    'orders[0].leaf.sizeM': 0.07, 'orders[0].leaf.laminaAspect': 1.0, 'orders[0].leaf.marginLobeCount': 4, 'orders[0].leaf.marginLobeDepth01': 0.8, 'orders[0].leaf.laminaApexRoundness01': 0, 'orders[0].leaf.laminaBaseRoundness01': 0.7,
    'orders[0].leaf.marginSerration01': 0.3, 'orders[0].leaf.marginToothCount': 30, 'orders[0].leaf.petioleLengthRatio': 0.5, 'orders[0].leaf.leafDensity': 1.4,
    'orders[0].leaf.springColor': rgb('#b8343a'), 'orders[0].leaf.summerColor': rgb('#8a2232'), 'orders[0].leaf.autumnColor': rgb('#d83a1c'), 'inflorescence.layout': 'None', 'environment.season01': 0.35,
    'view.distanceM': 9, 'view.targetHeightM': 2.2,
  }),
  araucaria: fromPaths({
    'roots.vigorInWaterCulture01': 0.5, 'roots.vigorInMist01': 0.5,   // a woody plant out of soil: slow and small
    'material.leafRoughness01': 0.4, 'material.leafTranslucency01': 0.05, 'material.leafTwoSided': false,
    // Monkey puzzle (Araucaria araucana): a straight trunk with tiers of five limbs,
    // level then turning up at the ends, every limb and the trunk clad in stiff
    // overlapping triangular leaves; the lower tiers shed, leaving an umbrella crown
    'seed': 44771, 'growth.yearsToMaturity': 50, 'growth.foliageSeasons': 30, 'orders[0].branchingHabit': 'Monopodial', 'orders[0].phyllotaxis': 'Whorled', 'orders[0].whorlCount': 5, 'orders[0].apicalDominance01': 0.95, 'orderCount': 3, 'maxAxes': 3000,
    'wood.woodAreaPerLeafArea': 0.00012, 'wood.barkColor': rgb('#7a6a5e'),
    'orders[0].lengthM': 13, 'orders[0].radiusScaleM': 0.3, 'orders[0].tropism.gravitropism': -1, 'orders[0].tropism.phototropism': 0.05, 'orders[0].internodeLengthM': 0.5, 'orders[0].branchingStart01': 0.3, 'orders[0].budBreakProb01': 1, 'orders[0].insertionAngleDeg': 85, 'orders[0].lengthRatio': 0.35, 'orders[0].shadeTolerance01': 0.95,
    'orders[1].tropism.gravitropism': -0.5, 'orders[1].tropism.gravitropismOnset': 1.2, 'orders[1].tropism.selfWeightSag': 0.15, 'orders[1].tropism.phototropism': 0, 'orders[1].nodeDeflectionDeg': 0, 'orders[1].phyllotaxis': 'Distichous', 'orders[1].internodeLengthM': 0.3, 'orders[1].insertionAngleDeg': 60, 'orders[1].lengthRatio': 0.35, 'orders[1].budBreakProb01': 0.8,
    'orders[2].tropism.gravitropism': -0.2, 'orders[2].tropism.selfWeightSag': 0.5,
    'orders[0].leaf.complexity': 'Needle', 'orders[0].leaf.sizeM': 0.05, 'orders[0].leaf.laminaAspect': 0.4, 'orders[0].needles.perM': 400, 'orders[0].needles.angleDeg': 30, 'orders[0].leaf.leafDensity': 1.6,
    'orders[0].leaf.foliageStart01': 0, 'orders[0].leaf.bearsLeaves': 'Yes', 'orders[1].leaf.bearsLeaves': 'Yes', 'orders[2].leaf.bearsLeaves': 'Yes', 'orders[0].leaf.abscission01': 0,
    'orders[0].leaf.springColor': rgb('#3e6a3a'), 'orders[0].leaf.summerColor': rgb('#2f5a32'), 'inflorescence.layout': 'None', 'environment.season01': 0.5,
    'view.distanceM': 18, 'view.targetHeightM': 5,
  }),
  maize: fromPaths({
    'roots.vigorInWaterCulture01': 1, 'roots.vigorInMist01': 1,   // a crop grown in hydroponics and aeroponics
    'material.leafRoughness01': 0.5, 'material.leafTranslucency01': 0.45,
    // Maize (Zea mays): one unbranched culm 2.4 m, two ranks of long arching strap
    // leaves sheathing the stem, a tassel at the top and a husked ear in an axil
    'seed': 52261, 'orders[0].branchingHabit': 'Monopodial', 'orders[0].phyllotaxis': 'Distichous', 'orders[0].apicalDominance01': 1, 'orderCount': 1,
    'wood.disusedPipesPerYear': 0, 'wood.woodAreaPerLeafArea': 0.00006, 'orders[0].stemChlorophyll01': 0.9, 'wood.internodeConstriction01': 0.04, 'wood.nodalRingBulgeRatio': 0.03,   // nodes a little swollen, each under its sheath's base
    'orders[0].lengthM': 2.4, 'orders[0].radiusScaleM': 0.02, 'orders[0].tipRadiusRatio': 0.3, 'orders[0].internodeLengthM': 0.17, 'orders[0].tropism.gravitropism': -1.5, 'orders[0].tropism.selfWeightSag': 0.05,
    'orders[0].leaf.complexity': 'Simple', 'orders[0].leaf.sizeM': 0.85, 'orders[0].leaf.laminaAspect': 0.1, 'orders[0].leaf.laminaPeakPos01': 0.35, 'orders[0].leaf.laminaApexRoundness01': 0, 'orders[0].leaf.petioleLengthRatio': 0,
    'orders[0].leaf.nodeSheathRatio': 0.15, 'orders[0].leaf.bladeArch': 0.9, 'orders[0].leaf.bladeVFoldDeg': 14, 'orders[0].leaf.marginRuffle01': 0.25, 'orders[0].leaf.marginRuffleWaves': 12, 'orders[0].leaf.leavesPerCluster': 1, 'orders[0].leaf.leafDensity': 1.0, 'orders[0].leaf.foliageStart01': 0.05, 'orders[0].leaf.abscission01': 0,
    'orders[0].leaf.summerColor': rgb('#4a8a32'),
    'inflorescence.layout': 'Panicle', 'inflorescence.position': 'Terminal', 'inflorescence.maxCount': 1, 'inflorescence.tierCount': 6, 'inflorescence.unitsPerTier': 4, 'inflorescence.peduncleLengthM': 0.25, 'inflorescence.peduncleGravitropism': -0.6,
    'flower.petalLengthM': 0.004, 'flower.petalColor': rgb('#d8c88a'), 'fruit.setFraction01': 0, 'environment.season01': 0.55, 'growth.bloomTimeYears': 0.3, 'growth.floweringTimeYears': 0.1,
    'view.distanceM': 4.5, 'view.targetHeightM': 1.3,
  }),
  kelp: fromPaths({
    'roots.vigorInWaterCulture01': 1,   // an alga, at home in water (the holdfast only anchors it)
    'material.leafRoughness01': 0.3, 'material.leafTranslucency01': 0.55, 'material.leafCuticleGloss01': 0.6,   // slick, thin fronds
    // Bull kelp (Nereocystis): a holdfast on the seabed, a single slender stipe rising
    // 6 m to a floating bulb at the surface, long ribbon blades trailing in the current
    'seed': 70013, 'orders[0].branchingHabit': 'Monopodial', 'orders[0].apicalDominance01': 1, 'orderCount': 1,
    'environment.waterSurfaceHeightM': 6, 'environment.fluidCurrent01': 0.45, 'orders[0].buoyancy': 1.0,
    'wood.disusedPipesPerYear': 0, 'wood.woodAreaPerLeafArea': 0.00005, 'orders[0].stemChlorophyll01': 0.3, 'wood.greenStemColor': rgb('#6a5a2a'),
    'orders[0].lengthM': 6.5, 'orders[0].radiusScaleM': 0.012, 'orders[0].tipRadiusRatio': 3, 'orders[0].tropism.gravitropism': -0.2, 'orders[0].tropism.selfWeightSag': 0.6,
    'orders[0].leaf.complexity': 'Simple', 'orders[0].leaf.sizeM': 2.5, 'orders[0].leaf.laminaAspect': 0.06, 'orders[0].leaf.laminaPeakPos01': 0.3, 'orders[0].leaf.petioleLengthRatio': 0.02,
    'orders[0].leaf.marginRuffle01': 0.7, 'orders[0].leaf.marginRuffleWaves': 30, 'orders[0].leaf.foliageStart01': 0.97, 'orders[0].leaf.leafDensity': 4, 'orders[0].leaf.droopDeg': 20, 'orders[0].leaf.abscission01': 0,
    'orders[0].leaf.springColor': rgb('#8a7a2a'), 'orders[0].leaf.summerColor': rgb('#7a6224'), 'orders[0].leaf.abaxialColor': rgb('#8a7432'),
    'inflorescence.layout': 'None', 'environment.season01': 0.5,
    'view.distanceM': 9, 'view.targetHeightM': 3.2,
  }),
  acacia: fromPaths({
    'roots.vigorInWaterCulture01': 0.5, 'roots.vigorInMist01': 0.5,   // a woody plant out of soil: slow and small
    'habit.clusterMaxSizeRatio': 0.12,
    'material.leafRoughness01': 0.55, 'material.leafTranslucency01': 0.3,
    // Umbrella thorn (Vachellia tortilis): a short trunk, limbs from low on it that rise
    // and spread into a broad flat-topped crown; tiny bipinnate leaves
    'seed': 29903, 'growth.yearsToMaturity': 40, 'growth.foliageSeasons': 1, 'orders[0].branchingHabit': 'Sympodial', 'orders[0].apicalDominance01': 0.15, 'orderCount': 5, 'maxAxes': 6000,
    'wood.woodAreaPerLeafArea': 0.00015, 'wood.disusedPipesPerYear': 0.06, 'wood.barkColor': rgb('#4e4238'), 'material.woodRoughness01': 0.9,
    'orders[0].lengthM': 4, 'orders[0].radiusScaleM': 0.22, 'orders[0].tropism.gravitropism': -0.5, 'orders[0].tropism.phototropism': 0.2,
    'orders[0].branchingStart01': 0.4, 'orders[0].insertionAngleDeg': 45,
    'orders[1].bifurcationProb01': 0.19, 'orders[1].lengthRatio': 0.9, 'orders[1].insertionAngleDeg': 70, 'orders[1].tropism.gravitropism': 0.25, 'orders[1].tropism.phototropism': 0.6, 'orders[1].nodeDeflectionDeg': 18, 'orders[1].budBreakProb01': 0.55,
    'orders[2].lengthRatio': 0.6, 'orders[2].internodeLengthM': 0.08, 'orders[2].insertionAngleDeg': 75, 'orders[2].tropism.gravitropism': 0.3, 'orders[2].nodeDeflectionDeg': 16, 'orders[2].budBreakProb01': 0.5,
    'orders[3].lengthRatio': 0.5, 'orders[3].internodeLengthM': 0.04, 'orders[3].tropism.gravitropism': 0.2,
    'orders[4].lengthRatio': 0.45, 'orders[4].internodeLengthM': 0.025,
    'orders[0].leaf.complexity': 'Pinnate', 'orders[0].leaf.compoundOrder': 2, 'orders[0].leaf.pinnaPairCount': 3, 'orders[0].leaf.subPinnaPairCount': 6, 'orders[0].leaf.sizeM': 0.05, 'orders[0].leaf.laminaAspect': 0.6,
    'orders[0].leaf.leafDensity': 1.3, 'orders[0].shortShoots.share01': 0.5, 'orders[0].shortShoots.leafCount': 5, 'orders[0].leaf.clumpingIndex01': 0.5,
    'orders[0].leaf.summerColor': rgb('#5a7a3a'), 'inflorescence.layout': 'None', 'environment.season01': 0.35,
    'orders[0].armature.stipularSpineLengthM': 0.03, 'orders[0].armature.stipularSpineAngleDeg': 55, 'orders[0].armature.color': rgb('#e8e2d4'),   // paired white stipular spines
    'view.distanceM': 18, 'view.targetHeightM': 3.5,
  }),
};

// flat form, for the page state and the tools
const PRESETS = Object.fromEntries(Object.entries(PRESET_PARAMS).map(([name, p]) => [name, globalThis.VerdantParams.paramsToFlat(p)]));

Object.assign(globalThis.VerdantParams, { PRESET_PARAMS, PRESETS });

// ---- src/VerdantOutput.js
// @ts-check
// Helpers over PlantOutput and Templates: template content ids, the plant key, reference
// decoders for quantised instances and tubes (what a viewer's shaders do), crop weight.
/** @typedef {import('../api/Verdant').InstanceSet} InstanceSet */
/** @typedef {import('../api/Verdant').TubeSet} TubeSet */
/** @typedef {import('../api/Verdant').Template} Template */
/** @typedef {import('../api/Verdant').TemplateId} TemplateId */
'use strict';

(() => {
  // FNV-1a 64 as two 32-bit halves; prime 2^40 + 0x1b3
  /** @param {{ hi: number, lo: number }} h @param {Uint8Array} bytes */
  function fnvBytes(h, bytes) {
    let hi = h.hi, lo = h.lo;
    for (let i = 0; i < bytes.length; i++) {
      lo = (lo ^ bytes[i]) >>> 0;
      const t = lo * 0x1b3;                       // < 2^41: exact in a double
      const carry = Math.floor(t / 4294967296);
      hi = (hi * 0x1b3 + carry + ((lo << 8) >>> 0)) >>> 0;
      lo = t >>> 0;
    }
    h.hi = hi; h.lo = lo;
  }
  /** @param {{ hi: number, lo: number }} h @param {string} s */
  const fnvString = (h, s) => fnvBytes(h, new TextEncoder().encode(s));
  /** @param {{ hi: number, lo: number }} h @param {ArrayBufferView} a */
  const fnvView = (h, a) => fnvBytes(h, new Uint8Array(a.buffer, a.byteOffset, a.byteLength));
  const fnvStart = () => ({ hi: 0xcbf29ce4, lo: 0x84222325 });
  /** @param {{ hi: number, lo: number }} h */
  const fnvHex = (h) => h.hi.toString(16).padStart(8, '0') + h.lo.toString(16).padStart(8, '0');

  const STREAMS = /** @type {const} */ (['position', 'normal', 'uv', 'color', 'color2', 'color3', 'timeline', 'origin', 'loadOffset', 'wind', 'order', 'ao', 'index']);

  /** Content id: kind and LOD settings, then every level's streams byte for byte. Optional
   * fields are hashed only when present so other templates' ids stay stable. Bounds are
   * omitted: they follow from the streams. @param {Omit<Template, 'id' | 'bounds'>} t @returns {TemplateId} */
  function templateId(t) {
    const h = fnvStart();
    fnvString(h, JSON.stringify(/** @type {unknown[]} */ ([t.kind, t.lodKind, t.lodRows || null, t.needleWidth == null ? null : t.needleWidth, t.parts.length])
      .concat(t.lodSize == null ? [] : [t.lodSize])
      .concat(t.timeline == null ? [] : [t.timeline, t.collider || null])));
    for (const p of t.parts) {
      fnvString(h, p.material + ':' + p.lods.length);
      for (const s of p.lods) {
        if (!s) { fnvString(h, 'null'); continue; }
        fnvString(h, 'v' + s.vertexCount);
        for (const k of STREAMS) {
          const a = s[k];
          if ((k === 'color2' || k === 'color3' || k === 'timeline' || k === 'origin') && !a) continue;
          fnvString(h, k + ':' + (a ? a.length : -1)); if (a) fnvView(h, a);
        }
      }
    }
    return fnvHex(h);
  }

  const { TIME_ALWAYS, TIME_NEVER } = VerdantConstants;

  /** Instance i's life in years [appear, gone); gone is Infinity if still alive
   * @param {InstanceSet} set @param {number} i @returns {[number, number]} */
  function lifeYears(set, i) {
    if (!set.life || !set.lifeMax) return [0, Infinity];
    const a = set.life[i * 2], g = set.life[i * 2 + 1];
    return [a / 65534 * set.lifeMax, g === 65535 ? Infinity : g / 65534 * set.lifeMax];
  }
  /** IEEE half-float bits to a number @param {number} h */
  const fromHalf = (h) => {
    const e = (h >>> 10) & 0x1f, m = h & 0x3ff, sg = h & 0x8000 ? -1 : 1;
    return sg * (e === 0 ? m * 2 ** -24 : e === 31 ? (m ? NaN : Infinity) : (1 + m / 1024) * 2 ** (e - 15));
  };
  /**
   * Reference decoder (what a viewer's shader does): instance i as plain numbers; X, Y, Z are
   * the template's axes, scaled.
   * @param {InstanceSet} set @param {number} i
   */
  function decodeInstance(set, i) {
    const b = set.instances.byteOffset + i * 24, dv = new DataView(set.instances.buffer);
    const pos = [0, 1, 2].map((k) => set.positionMin[k] + dv.getUint16(b + k * 2, true) / 65535 * set.positionRange[k]);
    const s = fromHalf(dv.getUint16(b + 6, true));
    const q = [0, 1, 2, 3].map((k) => Math.max(-1, dv.getInt16(b + 8 + k * 2, true) / 32767));
    const ql = Math.hypot(q[0], q[1], q[2], q[3]), [x, y, z, w] = q.map((v) => v / ql);
    const X = [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w)].map((v) => v * s);
    const Y = [2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w)].map((v) => v * s);
    const Z = [2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)].map((v) => v * s);
    /** @param {number} k */
    const u8 = (k) => dv.getUint8(b + k) / 255;
    const out = {
      pos, scale: s, X, Y, Z, ao: u8(16), color: set.colorRange[0] + u8(17) * (set.colorRange[1] - set.colorRange[0]),
      sway: u8(18) * set.swayMax, flutter: u8(19), phase: set.phaseRange[0] + dv.getUint16(b + 20, true) / 65535 * (set.phaseRange[1] - set.phaseRange[0]),
      order: dv.getUint8(b + 22) / 20, normalUp: set.normalUp,
      /** @type {number[] | null} */ timeline: null, bend: [0, 0, 0], loadOffset: [0, 0, 0], life: lifeYears(set, i),
      anchorTube: set.anchorTube && set.anchorTube[i] !== 0xffffffff ? set.anchorTube[i] : -1
    };
    if (set.timelineMin && set.timelineRange) {
      const tm = set.timelineMin, tr = set.timelineRange, t8 = set.timeline;
      out.timeline = [0, 1, 2, 3].map((k) => {
        if (!t8) return tm[k];
        const c = t8[i * 4 + k];
        return c === 0 ? TIME_ALWAYS : c === 255 ? TIME_NEVER : tm[k] + (c - 1) / 253 * tr[k];
      });
    }
    if (set.bend && set.bendMax) {
      const bv = new DataView(set.bend.buffer, set.bend.byteOffset);
      out.bend = [Math.max(-1, bv.getInt8(i * 4) / 127), Math.max(-1, bv.getInt8(i * 4 + 1) / 127), bv.getUint16(i * 4 + 2, true) / 65535 * set.bendMax];
    }
    if (set.loadOffset && set.loadOffsetMax) { const lo = set.loadOffset, m = set.loadOffsetMax; out.loadOffset = [0, 1, 2].map((k) => Math.max(-1, lo[i * 3 + k] / 32767) * m); }
    return out;
  }

  const TUBE_POINT_BYTES = 28, TUBE_RADIUS_AT = [17, 18, 19, 20, 21, 27];   // each key's radius byte
  /** @param {number} a @param {number} b @returns {[number, number, number]} */
  function octDecode(a, b) {
    const u = Math.max(-1, a / 127), v = Math.max(-1, b / 127), z = 1 - Math.abs(u) - Math.abs(v);
    let x = u, y = v;
    if (z < 0) { x = (1 - Math.abs(v)) * (u < 0 ? -1 : 1); y = (1 - Math.abs(u)) * (v < 0 ? -1 : 1); }
    const l = Math.hypot(x, y, z) || 1;
    return [x / l, y / l, z / l];
  }

  /**
   * Reference decoder: tube i as plain numbers.
   * @param {TubeSet} set @param {number} i
   */
  function decodeTube(set, i) {
    const dv = new DataView(set.tubes.buffer, set.tubes.byteOffset), b = i * 16, d = dv.getUint16(b + 12, true), par = dv.getUint32(b + 6, true);
    return {
      first: dv.getUint32(b, true), count: dv.getUint16(b + 4, true), parent: par === 0xffffffff ? -1 : par, parentPoint: dv.getUint16(b + 10, true),
      death: d === 65535 ? Infinity : d / 65534 * set.age, order: set.tubes[b + 14], capStart: set.tubes[b + 15] & 3, capEnd: (set.tubes[b + 15] >> 2) & 3
    };
  }
  /**
   * Reference decoder: point j of a tube from decodeTube, as plain numbers.
   * @param {TubeSet} set @param {{ death: number }} tube @param {number} j
   */
  function decodeTubePoint(set, tube, j) {
    const dv = new DataView(set.points.buffer, set.points.byteOffset), c = j * TUBE_POINT_BYTES, pb = set.points;
    const pos = [0, 1, 2].map((k) => set.positionMin[k] + dv.getUint16(c + k * 2, true) / 65535 * set.positionRange[k]);
    const formed = dv.getUint16(c + 8, true) / 65535 * set.timeMax, end = Math.min(set.age, tube.death);
    const times = [formed, ...[1, 2, 3, 4, 5].map((k) => formed + pb[c + 11 + k] / 255 * Math.max(0, end - formed))];
    const rl = dv.getUint16(c + 10, true) / 65535 * set.radiusMax;
    const radii = TUBE_RADIUS_AT.map((b) => rl * (pb[c + b] / 255) ** 2);
    return {
      pos, normal: octDecode(dv.getInt8(c + 6), dv.getInt8(c + 7)), times, radii,
      loadOffset: set.loadOffset && set.loadOffsetMax ? [0, 1, 2].map((k) => Math.max(-1, /** @type {Int16Array} */ (set.loadOffset)[j * 3 + k] / 32767) * /** @type {number} */ (set.loadOffsetMax)) : [0, 0, 0],
      ao: pb[c + 22] / 255, aoKeys: set.aoKeys ? [0, 1, 2, 3].map((k) => /** @type {Uint8Array} */ (set.aoKeys)[j * 4 + k] / 255) : null, tint: pb[c + 23] / 255, sway: pb[c + 24] / 255 * set.swayMax, flutter: pb[c + 25] / 255,
      phase: set.phaseRange[0] + pb[c + 26] / 255 * (set.phaseRange[1] - set.phaseRange[0])
    };
  }
  /** Radius at time t: linear between keys, clamped outside @param {number[]} times @param {number[]} radii @param {number} t */
  function tubeRadius(times, radii, t) {
    if (t <= times[0]) return radii[0];
    for (let k = 0; k + 1 < times.length; k++) if (t <= times[k + 1]) { const d = times[k + 1] - times[k]; return d > 1e-12 ? radii[k] + (radii[k + 1] - radii[k]) * (t - times[k]) / d : radii[k + 1]; }
    return radii[radii.length - 1];
  }

  /** JSON with sorted object keys, for hashing
   * @param {unknown} v @returns {string} */
  const canonical = (v) => {
    if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
    if (v && typeof v === 'object') {
      const o = /** @type {Record<string, unknown>} */ (v);
      return '{' + Object.keys(o).sort().filter((k) => o[k] !== undefined).map((k) => JSON.stringify(k) + ':' + canonical(o[k])).join(',') + '}';
    }
    return JSON.stringify(v === undefined ? null : v);
  };
  /** FNV-1a 64 of everything the output depends on (plant parameters and build version):
   * equal keys mean the same plant, e.g. for a variant cache or impostor bake. Season is
   * excluded: every timeline is in the output, so it only affects drawing.
   * @param {Record<string, unknown>} flat
   * @param {string[]} viewOnly  keys that don't affect the plant (VerdantParams.VIEW_ONLY)
   * @param {number} build  VerdantBuildVersion()
   * @param {OutputSelect} [select]  what selectOutput left out, if anything
   * @returns {string} */
  function plantKey(flat, viewOnly, build, select) {
    /** @type {Record<string, unknown>} */
    const p = { ...flat };
    for (const k of viewOnly) delete p[k];
    p.season = 0;
    const h = fnvStart();
    fnvString(h, canonical({ build, params: p, select }));
    return fnvHex(h);
  }

  /** @typedef {{ playback?: boolean }} OutputSelect */
  /** Streams of an instance set, one row per instance: [key, values a row]. */
  const INSTANCE_STREAMS = /** @type {const} */ ([['instances', 24], ['timeline', 4], ['bend', 4], ['loadOffset', 3]]);
  const GONE = 65535;
  /** A tube record's bytes; its `parent` when it has none. */
  const TUBE_BYTES = 16, NO_TUBE = 0xffffffff;
  /**
   * Leaves out of a plant (in place) what GenerateOptions turns off. playback false: the
   * instances gone at the plant's age (InstanceSet.life), then life and anchorTube, sets
   * left empty, and the tubes dead by then. Returns the template indices the kept sets use.
   * @param {any} plant  as the tape holds it (instance sets' `template` an index)
   * @param {OutputSelect} select
   * @returns {Set<number>}
   */
  function selectOutput(plant, select) {
    if (select.playback === false) {
      const kept = [];
      for (const set of plant.instanceSets) {
        if (set.life) {
          const rows = [];
          for (let i = 0; i < set.count; i++) if (set.life[i * 2 + 1] === GONE) rows.push(i);
          if (rows.length < set.count) {
            for (const [key, width] of INSTANCE_STREAMS) {
              const from = set[key];
              if (!from) continue;
              const to = new from.constructor(rows.length * width);
              rows.forEach((row, k) => to.set(from.subarray(row * width, (row + 1) * width), k * width));
              set[key] = to;
            }
            set.count = rows.length;
          }
        }
        delete set.life; delete set.lifeMax; delete set.anchorTube;
        if (set.count > 0) kept.push(set);
      }
      plant.instanceSets = kept;
      if (plant.tubes) standingTubes(plant.tubes);
    }
    return new Set(plant.instanceSets.map((/** @type {any} */ s) => s.template));
  }

  /**
   * Leaves out of a tube set (in place) the tubes dead by the plant's age, with their
   * points; the rest keep their order. A standing tube's parent stands (a tube dies with
   * its parent), so `parent` only needs the new index.
   * @param {TubeSet} set
   */
  function standingTubes(set) {
    const from = new DataView(set.tubes.buffer, set.tubes.byteOffset, set.tubes.byteLength);
    const newIndex = new Uint32Array(set.tubeCount).fill(NO_TUBE);
    let tubeCount = 0, pointCount = 0;
    for (let i = 0; i < set.tubeCount; i++) {
      if (from.getUint16(i * TUBE_BYTES + 12, true) !== GONE) continue;
      newIndex[i] = tubeCount++;
      pointCount += from.getUint16(i * TUBE_BYTES + 4, true);
    }
    if (tubeCount === set.tubeCount) return;
    const tubes = new Uint8Array(tubeCount * TUBE_BYTES), to = new DataView(tubes.buffer);
    const points = new Uint8Array(pointCount * TUBE_POINT_BYTES);
    const loadOffset = set.loadOffset && new Int16Array(pointCount * 3), aoKeys = set.aoKeys && new Uint8Array(pointCount * 4);
    let first = 0;
    for (let i = 0; i < set.tubeCount; i++) {
      if (newIndex[i] === NO_TUBE) continue;
      const b = i * TUBE_BYTES, at = newIndex[i] * TUBE_BYTES, oldFirst = from.getUint32(b, true), count = from.getUint16(b + 4, true), parent = from.getUint32(b + 6, true);
      tubes.set(set.tubes.subarray(b, b + TUBE_BYTES), at);
      to.setUint32(at, first, true);
      if (parent !== NO_TUBE) to.setUint32(at + 6, newIndex[parent], true);
      points.set(set.points.subarray(oldFirst * TUBE_POINT_BYTES, (oldFirst + count) * TUBE_POINT_BYTES), first * TUBE_POINT_BYTES);
      if (loadOffset) loadOffset.set(/** @type {Int16Array} */ (set.loadOffset).subarray(oldFirst * 3, (oldFirst + count) * 3), first * 3);
      if (aoKeys) aoKeys.set(/** @type {Uint8Array} */ (set.aoKeys).subarray(oldFirst * 4, (oldFirst + count) * 4), first * 4);
      first += count;
    }
    set.tubes = tubes; set.points = points; set.tubeCount = tubeCount; set.pointCount = pointCount;
    if (loadOffset) set.loadOffset = loadOffset;
    if (aoKeys) set.aoKeys = aoKeys;
  }

  /** Crop weight at season s, interpolating PlantOutput.cropLoad's steps (wrapping over the
   * year). 0 without one. @param {Float32Array | number[] | null | undefined} cropLoad @param {number} s */
  function cropWeightAt(cropLoad, s) {
    const W = cropLoad;
    if (!W || !W.length) return 0;
    const x = (((s % 1) + 1) % 1) * W.length, i = Math.floor(x) % W.length, f = x - Math.floor(x);
    return W[i] + (W[(i + 1) % W.length] - W[i]) * f;
  }

  /** Floats per organ (OrganSet.organs; layout in api/Verdant.d.ts). */
  const { ORGAN_STRIDE } = VerdantConstants;
  /** Floats per frond (FrondOrganSet.organs). */
  const { FROND_STRIDE } = VerdantConstants;

  /** @type {any} */ (globalThis).VerdantOutput = { ORGAN_STRIDE, FROND_STRIDE, templateId, plantKey, selectOutput, cropWeightAt, decodeInstance, lifeYears, decodeTube, decodeTubePoint, tubeRadius };
})();

// ---- src/VerdantWasm.js
// @ts-check
// The worker's generator: the C++ core (cpp/build/verdant-core.wasm), its output read off the
// module's tape into PlantOutput and Templates. Adds each template's content id and the plant
// key (VerdantOutput.js), drops templates the receiver already holds, and times the build.
//
//   const gen = await VerdantWasm.load(bytesOrResponse);
//   const { plant, templates, transfer } = gen.generate(flat, sent, { onPass, onClusterPool });
//   gen.adoptPool(key, bytes);   // a pool onClusterPool gave, into this module
'use strict';

((root) => {
  const { TapeOp, BufferType, DecodeError } = VerdantConstants;
  const TYPED_ARRAY_OF_BUFFER_TYPE = {
    [BufferType.F32]: Float32Array, [BufferType.U8]: Uint8Array, [BufferType.U16]: Uint16Array, [BufferType.I16]: Int16Array,
    [BufferType.U32]: Uint32Array, [BufferType.I8]: Int8Array, [BufferType.F64]: Float64Array
  };
  /** @param {number} decodeError */
  function parametersNotReadError(decodeError) {
    const name = Object.entries(DecodeError).find(([, value]) => value === decodeError)?.[0] ?? String(decodeError);
    return new Error('Verdant wasm: the parameters were not read (' + name + ')');
  }

  const hex8 = (/** @type {number} */ v) => (v >>> 0).toString(16).padStart(8, '0');
  /** Forwards the module's progress calls to the running build's hooks @returns {{ env: Record<string, Function>, bind: (W: any) => void, hooks: { current: any } }} */
  function imports() {
    /** @type {any} */ let W = null;
    const hooks = { current: /** @type {any} */ (null) };
    const env = {
      /** @param {number} p @param {number} n @param {number} f */
      VerdantOnPass(p, n, f) {
        const h = hooks.current;
        if (h && h.onPass) h.onPass(String.fromCharCode.apply(null, /** @type {any} */ (new Uint8Array(W.memory.buffer, p >>> 0, n))), f);
      },
      /** @param {number} lo @param {number} hi @param {number} p @param {number} n */
      VerdantOnClusterPool(lo, hi, p, n) {
        const h = hooks.current;
        if (h && h.onClusterPool) h.onClusterPool('wasm:' + hex8(hi) + hex8(lo), W.memory.buffer.slice(p >>> 0, (p >>> 0) + n));
      }
    };
    return { env, bind: (w) => { W = w; }, hooks };
  }

  /** @param {WebAssembly.Instance} inst @param {ReturnType<typeof imports>} im */
  function wrap(inst, im) {
    const W = /** @type {any} */ (inst.exports);
    im.bind(W);
    if (W._initialize) W._initialize();
    const u32 = () => new Uint32Array(W.memory.buffer);
    // wasm returns i32: a pointer past 2 GB arrives negative
    const scratch = W.VerdantAlloc(12) >>> 0;

    /** Copies the tape out of module memory and decodes it */
    function readTape() {
      const opsPointer = W.VerdantTapeOps(scratch) >>> 0;
      const ops = new Float64Array(W.memory.buffer, opsPointer, u32()[scratch >> 2]).slice();
      const charsPointer = W.VerdantTapeChars(scratch) >>> 0;
      const chars = new Uint8Array(W.memory.buffer, charsPointer, u32()[scratch >> 2]).slice();
      /** @type {ArrayBufferView[]} */
      const buffers = [];
      for (let index = 0, bufferCount = W.VerdantTapeBufferCount(); index < bufferCount; index++) {
        const bytesPointer = W.VerdantTapeBuffer(index, scratch, scratch + 4) >>> 0;
        const words = u32(), type = /** @type {import('../cpp/build/generated/api/VerdantConstants').BufferType} */ (words[scratch >> 2]), count = words[(scratch >> 2) + 1];
        const TypedArray = TYPED_ARRAY_OF_BUFFER_TYPE[type];
        buffers.push(new TypedArray(W.memory.buffer.slice(bytesPointer, bytesPointer + count * TypedArray.BYTES_PER_ELEMENT)));
      }
      W.VerdantTapeFree();

      /** @type {Map<number, string>} */
      const stringsByPlace = new Map();
      const readString = (/** @type {number} */ offset, /** @type {number} */ length) => {
        const place = offset * 4096 + length;
        let text = stringsByPlace.get(place);
        if (text === undefined) {
          text = String.fromCharCode.apply(null, /** @type {any} */ (chars.subarray(offset, offset + length)));
          stringsByPlace.set(place, text);
        }
        return text;
      };
      let cursor = 0;
      const nextOperand = () => ops[cursor++];
      const nextString = () => { const text = readString(ops[cursor], ops[cursor + 1]); cursor += 2; return text; };
      /** @returns {any} */
      const readValue = () => {
        const op = nextOperand();
        switch (op) {
          case TapeOp.Null: return null;
          case TapeOp.False: return false;
          case TapeOp.True: return true;
          case TapeOp.Undefined: return undefined;
          case TapeOp.Number: return nextOperand();
          case TapeOp.String: return nextString();
          case TapeOp.Array: return Array.from({ length: nextOperand() }, readValue);
          case TapeOp.Object: {
            const object = /** @type {Record<string, any>} */ ({});
            for (let remaining = nextOperand(); remaining > 0; remaining--) {
              const key = nextString();
              let value;
              try { value = readValue(); } catch (err) { if (err instanceof Error) err.message += ' < ' + key; throw err; }
              if (value !== undefined) object[key] = value;
            }
            return object;
          }
          case TapeOp.Numbers: { const count = nextOperand(), numbers = Array.from(ops.subarray(cursor, cursor + count)); cursor += count; return numbers; }
          case TapeOp.Buffer: return buffers[nextOperand()];
          case TapeOp.Concat: { let text = ''; for (let remaining = nextOperand(); remaining > 0; remaining--) text += String(readValue()); return text; }
          default: throw new Error('Verdant wasm: bad tape op ' + op + ' at ' + (cursor - 1));
        }
      };
      const result = readValue();
      if (cursor !== ops.length) throw new Error('Verdant wasm: tape not read to its end');
      return result;
    }

    /** @param {unknown} v @param {Set<ArrayBuffer>} out */
    const buffersOf = (v, out) => {
      if (ArrayBuffer.isView(v)) out.add(/** @type {ArrayBuffer} */ (v.buffer));
      else if (Array.isArray(v)) { for (const x of v) if (x && typeof x === 'object') buffersOf(x, out); }
      else if (v && typeof v === 'object') for (const x of Object.values(v)) if (x && typeof x === 'object') buffersOf(x, out);
    };

    /**
     * The plant from the flat parameters, as api/Verdant.d.ts describes it: the plant,
     * the templates `sent` doesn't hold yet (added to it), the buffers to transfer.
     * `select` leaves parts out (VerdantOutput.selectOutput; GenerateOptions).
     * @param {Record<string, unknown>} flat
     * @param {Set<string>} sent
     * @param {{ onPass?: (pass: string, fraction: number) => void, onClusterPool?: (key: string, pool: ArrayBuffer) => void }} [hooks]
     *   each pass as it starts; each twig-cluster pool baked (adoptPool takes it back)
     * @param {{ playback?: boolean }} [select]
     * @returns {{ plant: import('../api/Verdant').PlantOutput, templates: import('../api/Verdant').Template[], transfer: ArrayBuffer[] }}
     */
    function generate(flat, sent, hooks, select) {
      const output = root.VerdantOutput, packParams = root.packParams;
      const t0 = Date.now();
      const packed = packParams(flat);
      const p = W.VerdantAlloc(packed.byteLength) >>> 0;
      new Float64Array(W.memory.buffer, p, packed.length).set(packed);
      im.hooks.current = hooks || null;
      let e;
      try { e = W.VerdantGenerate(p, packed.length); } finally { im.hooks.current = null; W.VerdantFree(p); }
      if (e !== DecodeError.None) throw parametersNotReadError(e);
      const out = readTape();
      const selecting = select && select.playback === false ? select : undefined;
      const used = selecting ? output.selectOutput(out.plant, selecting) : null;
      const ms = Date.now() - t0;
      const ids = out.templates.map((/** @type {any} */ t) => output.templateId(t));
      /** @type {import('../api/Verdant').Template[]} */
      const templates = [];
      out.templates.forEach((/** @type {any} */ t, /** @type {number} */ k) => {
        const id = ids[k];
        if (sent.has(id) || (used && !used.has(k))) return;
        sent.add(id);
        templates.push({ id, ...t });
      });
      const plant0 = out.plant;
      for (const s of plant0.instanceSets) s.template = ids[s.template];
      plant0.stats.ms = ms;
      /** @type {import('../api/Verdant').PlantOutput} */
      const plant = { key: output.plantKey(flat, root.VerdantParams.VIEW_ONLY, W.VerdantBuildVersion(), selecting && { playback: false }), ...plant0 };
      const transfer = new Set();
      buffersOf(plant, transfer);
      buffersOf(templates, transfer);
      return { plant, templates, transfer: [...transfer] };
    }
    /** Adopts a pool from onClusterPool (this module's or another's). @param {string} key @param {ArrayBuffer | ArrayBufferView} pool @returns {boolean} taken */
    function adoptPool(key, pool) {
      const m = /^wasm:([0-9a-f]{8})([0-9a-f]{8})$/.exec(key);
      if (!m) return false;
      const b = ArrayBuffer.isView(pool) ? new Uint8Array(pool.buffer, pool.byteOffset, pool.byteLength) : new Uint8Array(pool);
      const p = W.VerdantAlloc(b.length) >>> 0;
      new Uint8Array(W.memory.buffer, p, b.length).set(b);
      const ok = W.VerdantAdoptPool(parseInt(m[2], 16), parseInt(m[1], 16), p, b.length);
      W.VerdantFree(p);
      return !!ok;
    }
    /** Copies into module memory; the caller must VerdantFree the address. @param {Uint8Array | Float64Array} b */
    const put = (b) => {
      const p = W.VerdantAlloc(b.byteLength) >>> 0;
      new Uint8Array(W.memory.buffer, p, b.byteLength).set(new Uint8Array(b.buffer, b.byteOffset, b.byteLength));
      return p;
    };
    /**
     * Loads a RecordedOrganSet's bytes to evaluate at any age fraction x. The *Place rows are
     * views of module memory: read them before the next call. Null if the bytes are another build's.
     * @param {Uint8Array} bytes
     */
    function form(bytes) {
      const p = put(bytes);
      const h = W.VerdantFormLoad(p, bytes.byteLength);
      W.VerdantFree(p);
      if (!h) return null;
      let freed = false;
      return {
        /** MeshStream at x @param {number} x */
        evaluate: (x) => (W.VerdantFormEvaluate(h, x) ? readTape() : null),
        /** one BladeOrganSet, or null when the organ shader can't draw them */
        axis: () => (W.VerdantFormAxis(h) ? readTape() : null),
        /** rows (ORGAN_STRIDE floats each) of the leaves alive at x @param {number} x */
        axisPlace: (x) => {
          const p = W.VerdantFormAxisPlace(h, x, scratch) >>> 0, n = u32()[scratch >> 2];
          return new Float32Array(W.memory.buffer, p, n * VerdantConstants.ORGAN_STRIDE);
        },
        /** FrondOrganSets (one per layout), or null when the frond shader can't draw them */
        crown: () => (W.VerdantFormCrown(h) ? readTape() : null),
        /** group g's frond rows at x (CROWN_PLACE_STRIDE floats each) @param {number} g @param {number} x @param {number} count */
        crownPlace: (g, x, count) => new Float32Array(W.memory.buffer, W.VerdantFormCrownPlace(h, g, x) >>> 0, count * VerdantConstants.CROWN_PLACE_STRIDE),
        free: () => { if (!freed) W.VerdantFormFree(h); freed = true; }
      };
    }
    /** PlantOutput.materials of these flat parameters @param {Record<string, unknown>} flat */
    function materials(flat) {
      const packed = root.packParams(flat), p = put(packed);
      const e = W.VerdantMaterials(p, packed.length);
      W.VerdantFree(p);
      if (e !== DecodeError.None) throw parametersNotReadError(e);
      return readTape();
    }
    return { generate, adoptPool, form, materials, exports: W };
  }

  /** @param {BufferSource | Response | Promise<Response>} src */
  async function load(src) {
    const s = await src;
    const mod = typeof Response !== 'undefined' && s instanceof Response ? await WebAssembly.compile(await s.arrayBuffer()) : await WebAssembly.compile(/** @type {BufferSource} */ (s));
    const im = imports();
    return wrap(await WebAssembly.instantiate(mod, { env: im.env }), im);
  }
  /** @param {BufferSource} bytes */
  const loadSync = (bytes) => { const im = imports(); return wrap(new WebAssembly.Instance(new WebAssembly.Module(bytes), { env: im.env }), im); };

  root.VerdantWasm = { load, loadSync };
})(/** @type {any} */ (typeof globalThis !== 'undefined' ? globalThis : this));

// ---- cpp/build/generated/js/ParamsPack.js
// GENERATED by cpp/tools/GenerateParams.mjs. Do not edit.
// packParams(cfg): the core's flat parameters (generatePlant's cfg, perOrder included)
// as the C++ core's input, one Float64Array (layout: cpp/tools/GenerateParams.mjs).
// Throws on a key the core doesn't take or a value of the wrong kind.
(function (root) {
  'use strict';
  const FIELD_HASH = 0x5e8c84b3;
  const FIELDS = [["seed","num",0],["gravity","num",0],["gravSenseHalfG","num",0],["gravimorphism","num",0],["gravimorphFloorG","num",0],["lightAz","num",0],["lightEl","num",0],["wind","num",0],["juvenileFoliageFraction","num",0],["supportMode","enum",["none","stake","trellis","mesh","pergola","pillar","wall","pod"]],["supportHeight","num",0],["supportOffset","num",0],["supportSpan","num",0],["supportWireSpacing","num",0],["supportWireStart","num",0],["supportRadius","num",0],["supportColor","str",0],["ontogenyAge","num",0],["yearsToMaturity","num",0],["foliageSeasons","num",0],["waterLevel","num",0],["buoyancy","num",0],["fluidCurrent","num",0],["substrateTilt","num",0],["groundSlope","num",0],["groundAspect","num",0],["rootMedium","enum",["soil","water_culture","mist","none"]],["meristemLayout","enum",["branching_axes","basal_rosette","apical_rosette","caespitose_tussock"]],["habit","enum",["monopodial","sympodial","dichotomous"]],["phyllo","enum",["spiral","distichous","decussate","whorled"]],["divAngle","num",0],["apical","num",0],["orders","num",0],["stemCount","num",0],["crownRadius","num",0],["stemRowLength","num",0],["basalSpread","num",0],["acrotony","num",0],["pipeExp","num",0],["shadeTol","num",0],["spaceComp","num",0],["crossSectionMode","enum",["circular","ribbed","cladode_flat"]],["ribCount","num",0],["ribDepth","num",0],["stemChlorophyll","num",0],["caudexSwelling","num",0],["stemWaterStorage","num",0],["caudexPeak","num",0],["buttressCount","num",0],["buttressReach","num",0],["internodeConstriction","num",0],["nodalRingBulge","num",0],["aerialRootDensity","num",0],["lateralRootCount","num",0],["lateralRootLength","num",0],["lateralRootDipDeg","num",0],["vigorInSoil","num",0],["vigorInWaterCulture","num",0],["vigorInMist","num",0],["vigorBareRooted","num",0],["windFlagging","num",0],["dieback","num",0],["gravTrop","num",0],["sag","num",0],["photo","num",0],["auto","num",0],["torsion","num",0],["climbingMode","enum",["none","twining","adventitious_cling","tied"]],["thigmoWeight","num",0],["climbContactGap","num",0],["circumnutationRadius","num",0],["selfSupportLength","num",0],["prostrate","num",0],["leafComplexity","enum",["simple","pinnate","palmate","needle","spine_cluster"]],["compoundOrder","num",0],["laminaAspect","num",0],["laminaPeak","num",0],["petioleRatio","num",0],["petioleThickness","num",0],["petioleInsertion","num",0],["laminaThickness","num",0],["laminaClosure","num",0],["marginSerration","num",0],["variegation","num",0],["abaxialColor","str",0],["pinnaePairs","num",0],["bladeArch","num",0],["bladeVFold","num",0],["laminaCamber","num",0],["marginRuffle","num",0],["rosetteHeading","num",0],["leafDensity","num",0],["abscission","num",0],["season","num",0],["normalBias","num",0],["trunkHeight","num",0],["trunkRadius","num",0],["flare","num",0],["insertionAngle","num",0],["forkProb","num",0],["leafSize","num",0],["inflorescenceType","enum",["none","solitary","raceme","tiered_whorl","panicle","umbel","capitulum","strobilus"]],["inflPos","enum",["terminal","axillary","cauliflorous"]],["terminalOrgan","enum",["none","bract_bud","vegetative_crown"]],["bloomTime","num",0],["floweringTime","num",0],["ripeTime","num",0],["fruitFallTime","numN",0],["leafOutTime","num",0],["leafAutumnTime","num",0],["leafFallTime","num",0],["shootDieDownTime","numN",0],["petalCount","num",0],["petalLength","num",0],["flowerVariants","num",0],["petalJitter","num",0],["corollaWhorls","num",0],["corollaFusion","num",0],["floralSymmetry","enum",["actinomorphic","zygomorphic"]],["spatheWrap","num",0],["petalColor","str",0],["peduncleLen","num",0],["scapeHeightRatio","numN",0],["scapeCount","numN",0],["scapeRadius","num",0],["peduncleGrav","num",0],["whorlTiers","num",0],["unitsPerTier","num",0],["panicleClusterSize","num",0],["fruitAggregation","enum",["simple","packed_drupelets"]],["fruitScale","num",0],["fruitElongation","num",0],["fruitDensity","num",0],["fruitSet","num",0],["fruitVariants","num",0],["fruitAsymmetry","num",0],["woodRoughness","num",0],["leafRoughness","num",0],["leafTranslucency","num",0],["leafTwoSided","bool",0],["leafSubsurfaceColor","str",0],["reproRoughness","num",0],["reproTranslucency","num",0],["reproSubsurfaceColor","str",0],["leafPubescence","num",0],["leafGlaucousness","num",0],["leafCuticleGloss","num",0],["reproBloom","num",0],["reproCuticleGloss","num",0],["fruitPeak","num",0],["fruitTaper","num",0],["fruitPolarIndent","num",0],["fruitRibCount","num",0],["fruitRibDepth","num",0],["fruitFlatness","num",0],["fruitLoment","num",0],["fruitGrav","num",0],["fruitCurve","num",0],["fruitImmatureColor","str",0],["fruitMatureColor","str",0],["bractColor","str",0],["subterranean","enum",["none","taproot","stolon_tubers"]],["tuberCount","num",0],["tuberStolonLength","num",0],["tuberDepth","num",0],["tuberLength","num",0],["tuberElongation","num",0],["tuberInitiation","num",0],["tuberColor","str",0],["maxBranches","num",0],["clusterSizeRatio","num",0],["clusterTemplates","num",0],["clusterAgeStep","num",0],["whorlCount","num",0],["whorlTwist","numN",0],["pairTwist","num",0],["rankJitter","num",0],["azimuthJitter","num",0],["insertionJitter","num",0],["lateralLengthMin","num",0],["lateralLengthMax","num",0],["forkLengthMin","num",0],["forkLengthMax","num",0],["forkCount","numN",0],["forkContinuesAxis","bool",0],["segsPerM","numN",0],["flexCompliance","numN",0],["nutationDegPerM","num",0],["nodeDeflectionDeg","num",0],["bendLimit","numN",0],["windFlagWeight","numN",0],["spawnStart","numN",0],["earlyShootStart","numN",0],["budBreakProb","numN",0],["lengthRatio","numN",0],["forkAngle","numN",0],["foliageStart","numN",0],["leafCluster","numN",0],["laminaSag","numN",0],["leafDroopDeg","num",0],["leafAngleJitterDeg","num",0],["bearsLeaves","boolN",0],["internodeLength","numN",0],["nutationWavelength","numN",0],["minNodesPerAxis","num",0],["junctionCap","num",0],["tipTaper","num",0],["junctionBlend","num",0],["branchCollar","num",0],["knotSize","num",0],["burlDensity","num",0],["burlSize","num",0],["jointConstriction","num",0],["radiusSmoothing","num",0],["stemModulusGPa","num",0],["windRefSpeed","num",0],["tipRadiusFraction","numN",0],["gravTropOnset","num",0],["pinnaLengthFrac","numN",0],["pinnaTerminal","bool",0],["pinnaAngleDeg","num",0],["pinnaApexSweepDeg","num",0],["pinnaDroopDeg","num",0],["interjectedLeafletRatio","num",0],["circinateCoil","num",0],["rachisRadiusFrac","num",0],["rosetteYoungFraction","num",0],["rosetteDeadFraction","num",0],["crownDroopDeg","numN",0],["furledLeaves","num",0],["deadLeafCollapse","num",0],["suckerCount","num",0],["suckerEmergence","num",0],["suckerInterval","num",0],["suckerSpacing","num",0],["suckerLeanDeg","num",0],["stolonCount","num",0],["stolonLength","num",0],["stolonEmergence","num",0],["stolonInterval","num",0],["stolonRadius","num",0],["stolonColor","str",0],["senescentColor","str",0],["stipeColor","str",0],["branchComplement","num",0],["complementSpreadDeg","num",0],["distichousPlane","enum",["random","horizontal"]],["lateralLengthTaper","num",0],["marginRuffleCycles","numN",0],["marginTeeth","numN",0],["laminaApexShape","num",0],["laminaBaseShape","num",0],["laminaTears","num",0],["cladodeWidth","num",0],["cladodeThickness","num",0],["cladodeProfile","num",0],["laminaHoles","num",0],["laminaHoleSize","num",0],["laminaHolePosition","num",0],["laminaTearDepth","num",0],["laminaTearDroop","num",0],["laminaTearGap","num",0],["laminaBendDeg","num",0],["inflHeightBias","numN",0],["skyLightFraction","num",0],["marginLobes","num",0],["marginLobeDepth","num",0],["leafVariants","num",0],["leafOutlineJitter","num",0],["padSinusDeg","numN",0],["corollaCup","num",0],["petalApexShape","num",0],["floatingLeafFraction","num",0],["rosetteInnerDeg","numN",0],["rosetteOuterDeg","numN",0],["unitArcDeg","num",0],["unitSplay","num",0],["unitAlong","num",0],["tendrilProb","num",0],["tendrilLength","num",0],["tendrilCoils","num",0],["nodeSheathLength","num",0],["nodeSheathExtent","num",0],["leafSheathLength","num",0],["sheathColor","str",0],["pitcherHood","num",0],["pitcherWing","num",0],["pitcherLip","num",0],["aerialRootSpread","numN",0],["labellumScale","numN",0],["labellumColor","str",0],["midribRadius","num",0],["midribColor","str",0],["corollaTubeWidth","num",0],["fruitBluntness","numN",0],["petalCurl","num",0],["pitcherMouthSlope","num",0],["leafSizeApical","num",0],["inflHeightMin","num",0],["lightExtinction","num",0],["headLeaves","num",0],["headElongation","num",0],["headWrapDeg","num",0],["headPeel","num",0],["headBlanch","num",0],["pipeModel","enum",["tips","leaf_area"]],["woodAreaPerLeafArea","num",0],["disusedPipesPerYear","num",0],["needlesPerM","num",0],["needleAngleDeg","num",0],["fascicleSize","num",0],["needleSegmentLength","num",0],["clumpingIndex","num",0],["shortShootFraction","num",0],["shortShootLeaves","num",0],["shortShootLengthFrac","num",0],["shortShootAngleDeg","num",0],["shortShootLeafAngleDeg","num",0],["spineCount","num",0],["spineSpreadDeg","num",0],["centralSpineCount","num",0],["centralSpineSpreadDeg","num",0],["centralSpineLength","num",0],["spineLengthJitter","num",0],["spineWidth","num",0],["areoleSize","num",0],["stipularSpineLength","num",0],["stipularSpineAngleDeg","num",0],["prickleDensity","num",0],["prickleLength","num",0],["prickleAngleDeg","num",0],["phenologySpread","num",0],["subPinnaePairs","num",0],["subunitCount","num",0],["rayCount","num",0],["rayWhorls","num",0],["rayWidthRatio","num",0],["rayInnerCupDeg","num",0],["capitulumRadius","numN",0],["rayLengthRatio","num",0],["palmateSpreadDeg","num",0],["maxInflorescences","numN",0],["flowersPerApex","num",0],["apexFlowerAngleDeg","num",0],["apexFlowerTiltDeg","num",0],["apexFlowerProb","num",0],["barkColor","str",0],["deadBarkColor","str",0],["stemGreenColor","str",0],["velamenColor","str",0],["leafSpringColor","str",0],["leafSummerColor","str",0],["leafAutumnColor","str",0],["variegationColor","str",0],["spineColor","str",0],["centralSpineColor","str",0],["areoleColor","str",0],["armatureColor","str",0],["calyxColor","str",0],["stalkColor","str",0],["floralCenterColor","str",0],["discColor","str",0],["rayColor","str",0],["spikeletColor","str",0],["spikeletRipeColor","str",0],["organsAsMesh","bool",0],["bladeLod","numN",0]];
  const INDEX = new Map(FIELDS.map((f, i) => [f[0], i]));
  // keys a flat cfg may carry that the core never reads
  const IGNORED = new Set(['perOrder', 'debugMode', 'showCollider', 'showLightDirection', 'camDist', 'camTargetY']);
  function packParams(cfg) {
    const out = [FIELD_HASH, FIELDS.length], strs = [];
    const val = (f, v, key) => {
      const [name, kind, en] = f;
      const bad = () => { throw new Error('packParams: ' + key + ' = ' + JSON.stringify(v) + ' (' + kind + ')'); };
      if (kind === 'num') { if (typeof v !== 'number') bad(); return v; }
      if (kind === 'numN') { if (v === null || v === undefined) return NaN; if (typeof v !== 'number') bad(); return v; }
      if (kind === 'bool') { if (typeof v !== 'boolean') bad(); return v ? 1 : 0; }
      if (kind === 'boolN') { if (v === null || v === undefined) return -1; if (typeof v !== 'boolean') bad(); return v ? 1 : 0; }
      if (kind === 'str') { if (v === null || v === undefined) return NaN; if (typeof v !== 'string') bad(); strs.push(v); return strs.length - 1; }
      const k = en.indexOf(v); if (k < 0) bad(); return k;
    };
    for (const f of FIELDS) {
      let v = cfg[f[0]];
      if (v === undefined && (f[1] === 'bool')) v = false;   // options left out
      if (v === undefined && f[1] !== 'numN' && f[1] !== 'boolN' && f[1] !== 'str') throw new Error('packParams: missing ' + f[0]);
      out.push(val(f, v, f[0]));
    }
    for (const k of Object.keys(cfg)) if (!INDEX.has(k) && !IGNORED.has(k)) throw new Error('packParams: unknown key ' + k);
    const po = cfg.perOrder || [];
    out.push(po.length);
    for (const o of po) {
      if (!o) { out.push(-1); continue; }
      const keys = Object.keys(o);
      out.push(keys.length);
      for (const k of keys) {
        const i = INDEX.get(k);
        if (i === undefined) throw new Error('packParams: unknown perOrder key ' + k);
        out.push(i, val(FIELDS[i], o[k], 'perOrder.' + k));
      }
    }
    out.push(strs.length);
    for (const s of strs) { out.push(s.length); for (let i = 0; i < s.length; i++) out.push(s.charCodeAt(i)); }
    return new Float64Array(out);
  }
  root.packParams = packParams;
  if (typeof module === 'object' && module.exports) module.exports = { packParams, FIELD_HASH };
})(typeof globalThis !== 'undefined' ? globalThis : this);

// ---- src/VerdantWorker.js
// @ts-check
// The generator worker: answers the messages in api/Verdant.d.ts. The module comes from
// self.VERDANT_WASM_BASE64 (the standalone page, tools/BuildPage.js), else is fetched from
// self.VERDANT_WASM_URL (default ../cpp/build/verdant-core.wasm). If it fails to load, every
// build answers `error`. One build at a time; only the newest waiting request is kept.
/** @typedef {import('../api/Verdant').ToWorker} ToWorker */
/** @typedef {import('../api/Verdant').FromWorker} FromWorker */
// (TemplateId is a typedef in VerdantOutput.js)
'use strict';

(() => {
  const scope = /** @type {DedicatedWorkerGlobalScope} */ (/** @type {unknown} */ (self));
  const g = /** @type {any} */ (scope);
  if (!g.VerdantConstants) scope.importScripts('../cpp/build/generated/js/VerdantConstants.js');
  if (!g.VerdantParams) scope.importScripts('VerdantParams.js', 'VerdantPresets.js');
  if (!g.VerdantOutput) scope.importScripts('VerdantOutput.js');
  if (!g.VerdantWasm) scope.importScripts('VerdantWasm.js');
  if (!g.packParams) scope.importScripts('../cpp/build/generated/js/ParamsPack.js');
  const P = g.VerdantParams;
  const ENGINE = 'VerdantWasm';
  /** @type {any} */
  let wasm = null;
  /** load error @type {string | null} */
  let failed = null;
  const loaded = (async () => {
    try {
      const b64 = g.VERDANT_WASM_BASE64;
      const src = b64 ? Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)) : fetch(g.VERDANT_WASM_URL || new URL('../cpp/build/verdant-core.wasm', scope.location.href).href);
      wasm = await g.VerdantWasm.load(src);
    } catch (err) {
      failed = err instanceof Error ? err.message : String(err);
      console.warn('Verdant: the generator module did not load (' + failed + ')');
    }
  })();

  /** @param {FromWorker} msg @param {Transferable[]} [transfer] */
  const send = (msg, transfer) => scope.postMessage(msg, transfer || []);

  /** @type {Extract<ToWorker, { type: 'generate' }> | null} */
  let waiting = null;
  let busy = false;

  // the receiver keeps these until it says `forget`
  /** @type {Set<TemplateId>} */
  const sent = new Set();

  const OPTION_CHECKS = {
    progress: (/** @type {unknown} */ v) => typeof v === 'boolean',
    playback: (/** @type {unknown} */ v) => typeof v === 'boolean'
  };
  /** @param {Record<string, unknown>} opts */
  function checkOptions(opts) {
    for (const [k, v] of Object.entries(opts)) {
      const check = /** @type {Record<string, (v: unknown) => boolean>} */ (OPTION_CHECKS)[k];
      if (!check) throw new Error('unknown option ' + k);
      if (v !== undefined && !check(v)) throw new Error('option ' + k + ' = ' + JSON.stringify(v));
    }
  }

  /** @param {Extract<ToWorker, { type: 'generate' }>} req */
  function build(req) {
    const opts = req.options || {};
    const id = req.id;
    try {
      // unknown fields and wrongly typed values throw, answering `error`
      checkOptions(/** @type {Record<string, unknown>} */ (opts));
      /** @type {Record<string, unknown>} */
      const params = { ...P.DEFAULTS, ...P.paramsToFlat(P.mergeParams(P.DEFAULT_PARAMS, req.params)) };
      if (!wasm) throw new Error('the generator module did not load: ' + failed);
      const hooks = {
        onPass: (/** @type {string} */ pass, /** @type {number} */ fraction) => { if (opts.progress !== false) send({ type: 'progress', id, pass, fraction }); },
        // the client keeps pools for a worker that replaces this one
        onClusterPool: (/** @type {string} */ key, /** @type {ArrayBuffer} */ pool) => send({ type: 'clusterPool', key, pool }, [pool])
      };
      const { plant, templates, transfer } = wasm.generate(params, sent, hooks, { playback: opts.playback });
      send({ type: 'result', id, plant, templates }, transfer);
    } catch (err) {
      send({ type: 'error', id, message: err instanceof Error ? err.message : String(err) });
    }
  }

  // Each build runs in its own task so a request arriving meanwhile can replace the waiting one.
  function next() {
    if (busy || !waiting) return;
    const req = waiting; waiting = null; busy = true;
    build(req);
    busy = false;
    setTimeout(next, 0);
  }

  // messages wait for the module to load, then are handled in order
  scope.onmessage = (/** @type {MessageEvent<ToWorker>} */ e) => { loaded.then(() => receive(e.data)); };
  /** @param {ToWorker} m */
  const receive = (m) => {
    if (m.type === 'describe') {
      send({ type: 'described', id: m.id, apiVersion: 27, engine: ENGINE,
        defaults: JSON.parse(JSON.stringify(P.DEFAULT_PARAMS)), presets: JSON.parse(JSON.stringify(P.PRESET_PARAMS)) });
    } else if (m.type === 'generate') {
      if (waiting) send({ type: 'cancelled', id: waiting.id });
      waiting = m;
      setTimeout(next, 0);
    } else if (m.type === 'cancel') {
      if (waiting && waiting.id === m.id) { send({ type: 'cancelled', id: m.id }); waiting = null; }
    } else if (m.type === 'forget') {
      for (const tid of m.ids) sent.delete(tid);
    } else if (m.type === 'clusterPools') {
      if (wasm) for (const p of m.pools) wasm.adoptPool(p.key, p.pool);
    }
  };
  send({ type: 'ready', apiVersion: 27, engine: ENGINE });
})();
