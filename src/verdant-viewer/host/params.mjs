// verdant-host/: VerdantParams.js as an ES module.
// (the scripts' CommonJS ways out, for Node, find nothing here: a bundler must not follow them)
const module = undefined, require = undefined;
// ---- VerdantConstants.json
globalThis.VerdantConstants = Object.freeze({
  "DecodeError": { "None": 0, "Short": 1, "Hash": 2, "Count": 3, "Value": 4, "Field": 5 },
  "ORGAN_STRIDE": 44,
  "FROND_STRIDE": 40,
  "CROWN_PLACE_STRIDE": 20,
  "TIME_ALWAYS": -2,
  "TIME_NEVER": 3,
  "YEARS_NEVER": 1000000000,
  "PART_BYTES": 262144
});
// ---- verdant-host/VerdantParams.js
// Converts between Verdant's nested parameter structs (PlantParams.d.ts), which the
// generator reads, and their flat form (DEFAULTS' keys plus perOrder): one key a control,
// what the Verdant page's controls and saved plants hold.
//
// orders[k] is a sparse array inherited by the orders above; orders[0] is the flat form's own
// values, orders[k >= 1] is perOrder[k]. An unset lateral gravitropism is derived from order
// 0's, so it is not copied up. Plant-wide fields may only be set on orders[0].
//
// Struct values equal flat values except: enums are PascalCase ('branching_axes' <->
// 'BranchingAxes'), colours are physical (albedo: measured reflectance; transmittance), linear
// sRGB [r, g, b] 0..1 each, held to their measured COLOUR_RANGES (the flat form holds them as
// '#rrggbb', sRGB, for a colour picker; a pick outside the range is clamped into it), and bearsLeaves is
// 'Auto' | 'No' | 'Yes' (null, false, true).
'use strict';

(() => {
// The generator's defaults (Verdant's cpp/src/ParamList.inc), in the flat form: tools/ParamsCheck.js
// checks that the module gives the same plant for these as for no parameters at all.
const DEFAULTS = {
  seed: 40921, gravity: 9.81, gravSenseHalfG: 0.1, gravimorphism: 0, gravimorphFloorG: 0.25, lights: [{ kind: 'Distant', path: 'Fixed', strength: 1, azimuthDeg: 45, elevationDeg: 62, positionM: null, keyframes: [] }], latitude: 45, wind: 0.25,
  juvenileFoliageFraction: 0.15, supportMode: 'none', supportHeight: 2.0, supportOffset: 0.12, supportSpan: 2.0, supportWireSpacing: 0.3, supportWireStart: 0.6,
  // Renderer surface values per mesh part: roughness 0 mirror .. 1 matte; albedo and transmittance as below
  woodRoughness: 0.85, leafRoughness: 0.55, leafTransmittanceRatio: 0.6, leafTwoSided: true, leafTransmittance: null,
  reproRoughness: 0.5, reproTransmittance: '#8b7d6a',
  leafPubescence: 0, leafHairLength: 0, leafGlaucousness: 0, leafCuticleGloss: 0, reproBloom: 0, reproPubescence: 0, reproHairLength: 0, reproHairAlbedo: null, reproCuticleGloss: 0,
  leafVenation: 'none', leafVeinPairs: 8, leafVeinAngle: 45, leafVeinRelief: 0.5, leafVeinShade: 0.5, leafVeinNet: 0.5, leafSori: 'none', leafSoriSize: 0.03, leafSoriFrom: 0.3, leafSoriTo: 0.7, leafSoriAlbedo: '#593f27',
  leafPigmentSpread: 0, leafAlbedoSpread: 0, leafShadePigment: 0, leafLitterYears: 0,
  supportRadius: 0.025, supportAlbedo: '#8a7356', supportReach: null, supportPrimitives: [], supportHalfSpaces: [], obstaclePrimitives: [], obstacleHalfSpaces: [], boundPrimitives: [], boundHalfSpaces: [], ontogenyAge: 1.0, yearsToMaturity: 1, foliageSeasons: 3, twigExtensionYears: 1, foliageRenewalYears: 0,
  waterLevel: 0.0, buoyancy: 0.0, fluidCurrent: 0.0, substrateTilt: 0, groundSlope: 0, groundAspect: 0, rootMedium: 'soil',
  mediumShape: 'none', mediumSubstrate: 'loam', mediumRadius: null, mediumDepth: null, mediumAlbedo: null, mediumMoisture: null,
  meristemLayout: 'branching_axes', habit: 'sympodial', phyllo: 'spiral',
  divAngle: 137.5, apical: 0.35, orders: 3, stemCount: 1, crownRadius: 0.16, stemRowLength: 0,
  basalSpread: 2, clonalSpread: 0, clonalEdgeEmergence: 0.6, acrotony: 0.82, pipeExp: 2.25, shadeTol: 0.30, spaceComp: 0.75,
  crossSectionMode: 'circular', ribCount: 10, ribDepth: 0.0, stemChlorophyll: 0.0,
  caudexSwelling: 0.0, stemWaterStorage: 0.0, caudexPeak: 0.45, buttressCount: 0, buttressReach: 0.0,
  stemCorners: 0, stemCornerRounding: 0.3, stemCornerRoundRadius: 0, fluteCount: 0, fluteDepth: 0.0, fluteTwist: 0, lumpDepth: 0.0, lumpLength: 1.5, limbLobe: 0.0, limbLobeLength: 2.5, oldWoodOnsetRadius: 0.04, oldWoodFullRadius: 0.25,
  internodeConstriction: 0.0, nodalRingBulge: 0.0, aerialRootDensity: 0.0, lateralRootCount: -1, lateralRootLength: -1, lateralRootDipDeg: -1,
  vigorInSoil: 1, vigorInWaterCulture: 0.8, vigorInMist: 0.8, vigorBareRooted: 0,
  // the site (null: not given, the factor does not act) and the plant's tolerance of it: a temperate plant's
  warmestMonthC: null, coldestMonthC: null, soilMoisture: null, soilDepth: null, soilFertility: null, soilPH: null,
  // a plant grown to its age, then dead this long, drying (0 alive; dryness null: from the time)
  deadYears: 0, dryness: null,
  warmestMonthMin: 10, warmestMonthMax: 30, coldestMonthMin: -20, coldestMonthMax: null, soilMoistureMin: 0.25, soilMoistureMax: 0.8,
  soilDepthNeeded: 0.5, soilFertilityNeeded: 0.4, soilPHMin: 5, soilPHMax: 7.5,
  windFlagging: 0.0, dieback: 0.0,
  gravTrop: -0.30, sag: 0.25, photo: 0.45, setOutTowardLight: 0, auto: 0.30, torsion: 4,
  climbingMode: 'none', thigmoWeight: 0.0, climbContactGap: 0.06, circumnutationRadius: 0, selfSupportLength: 0, prostrate: 0.0,
  leafComplexity: 'simple', compoundOrder: 1, laminaAspect: 0.62, laminaPeak: 0.45,
  petioleRatio: 0.08, petioleThickness: 0, petioleInsertion: 0.0, laminaThickness: 0.0, laminaClosure: 0.0,
  marginSerration: 0.0, variegation: 0.0, abaxialAlbedo: '#486a46',
  pinnaePairs: 8, bladeArch: 0.22, bladeVFold: 14, laminaCamber: 0.0, marginRuffle: 0.0,
  rosetteHeading: 0.0, rosetteLightTurn: 0, rhizomeLength: 0, rhizomeRadius: 0.015, rhizomeLeanDeg: 0, rhizomeLeafSpan: 0.3, leafDensity: 1.0, abscission: 1.0, deadLeavesKept: 0, season: 0.32, normalBias: 0.55,
  trunkHeight: 5.5, trunkRadius: 0.36, flare: 1.4, insertionAngle: 46, forkProb: 0.1596, leafSize: 0.45,
  inflorescenceType: 'none', cymeForm: 'dichasial', cymeFlowers: 7, inflPos: 'terminal', cauliflorousMaxOrder: 0, cauliflorousCluster: 1, cauliflorousNodeShare: null, axillaryLeafNodes: false, terminalOrgan: 'none',
  // Times as fractions of the year; fruitFallTime null = a quarter year after ripe.
  // season only selects what's drawn.
  bloomTime: 0.25, floweringTime: 0.06, ripeTime: 0.55, fruitFallTime: null, leafOutTime: 0.1, leafAutumnTime: 0.42, leafFallTime: 0.65, shootDieDownTime: null,
  petalCount: 5, petalLength: 0.074, corollaWhorls: 1, outerWhorlAngleDeg: null, innerWhorlAngleDeg: null, innerWhorlLength: 0.68, innerWhorlWidth: 1, innerWhorlApexShape: null, innerWhorlAlbedo: null, corollaFusion: 0.0, floralSymmetry: 'actinomorphic',
  spatheWrap: 0.0, spatheCount: 1, spatheLength: null, spatheWidth: 0.96, spatheSpread: null, spatheAlbedo: null, spatheTipAlbedo: null, petalAlbedo: '#eddce2',
  peduncleLen: 0.16, peduncleGrav: 0.45, peduncleBend: null, scapeHeightRatio: null, scapeRadius: 0.012, rachisRadius: null, culmLeaves: 0, culmLeafLength: 0.4, scapeCount: null, whorlTiers: 4, flowersPerWhorl: 1, acropetalYears: 0, unitsPerTier: 6, panicleClusterSize: 1, umbelRayLength: null, umbelRaySpread: null, umbelletRayLength: null,
  spikeLength: 0.08, spikeRadius: 0.008, spikeFloretsPerM: 400, spikeFlowerCount: null, spikeTaper: 0.3, spikeFloret: 'spikelet', spikeRows: null, spikeAwnLength: 0,
  fruitAggregation: 'simple', fruitScale: 0.045, fruitElongation: 1.1, fruitDensity: 1000, fruitSet: 1, pedicelAbscission: 0, fruitPeak: 0.50,
  leafVariants: 4, leafOutlineJitter: 0, flowerVariants: 1, petalJitter: 0, fruitVariants: 1, fruitAsymmetry: 0,
  fruitTaper: 0.10, fruitPolarIndent: 0.0, fruitRibCount: 0, fruitRibDepth: 0.0,
  fruitFlatness: 0.0, fruitLoment: 0.0, fruitGrav: 0.50, fruitCurve: 0.0,
  fruitWingCount: 0, fruitWingLength: 1.5, fruitWingWidth: 0.3, fruitWingSpreadDeg: 0, fruitShortWings: 0, fruitShortWingRatio: 0.25, fruitCupuleCover: 0, fruitCupuleSpines: 0, fruitCalyxPersists: true, fruitCalyxSepals: 0, fruitCalyxSepalLength: 0.6, fruitCalyxSepalWidth: 0.3, fruitTruncation: 0, fruitRipeNodDeg: 0, fruitSizeAtSet: 0, fruitGroundYears: 0, fruitWaterContent: 0.85, fruitFaceSeeds: 0, fruitFaceSeedRadius: 0.005, fruitFaceSeedSink: 0.6, fruitBeakLength: 0, fruitPappusLength: 0, fruitPappusSpreadDeg: 75, fruitPappusAlbedo: '#e7e7e5', fruitValves: 0, fruitValveOpenDeg: 60, fruitSeedCount: 0, fruitSeedRadius: 0.004, fruitSeedAlbedo: '#7c5938',
  fruitBlush: 0, fruitBlushAlbedo: '#95272c', fruitBlushStreaks: 0, fruitStripeCount: 0, fruitStripeContrast: 0, fruitLenticelSpacing: 0, fruitLenticelRadius: 0.12, fruitLenticelAlbedo: '#bcad86', fruitOilGlandSpacing: 0, fruitRusset: 0, fruitRussetAlbedo: '#86653f', fruitNettingSpacing: 0, fruitNettingAlbedo: '#ada489', petalVeins: 0, petalVeinReach: 0.6, petalVeinAlbedo: '#953f7c', petalEyeReach: 0, petalEyeAlbedo: '#edcb30', petalSpots: 0, petalSpotReach: 0.5, petalSpotAlbedo: '#612738', petalEdgeTranslucency: 0,
  fruitImmatureAlbedo: '#557c38', fruitMatureAlbedo: '#dc2626', bractAlbedo: '#5c192e',
  subterranean: 'none', taprootExposed: 0, tuberCount: 8, tuberStolonLength: 0.12, tuberDepth: 0.08, tuberLength: 0.08, tuberElongation: 1.3, tuberInitiation: 0.4, tuberAlbedo: '#c8a868',
  debugMode: 0, showCollider: false, showLightDirection: false,
  // perOrder[k] overrides any key for order k and up. null = automatic (the generator derives it).
  perOrder: [], maxBranches: 240, axesThinnedEvenly: false,
  // Twig clusters: subtrees whose axes total at most clusterSizeRatio of the main axis become
  // instances of clusterTemplates shapes, baked at the age rounded to clusterAgeStep. 0 = off.
  clusterSizeRatio: 0, clusterTemplates: 32, clusterAgeStep: 0.1,
  whorlCount: 4, whorlTwist: null, pairTwist: 90, juvenileNodeCount: 0, juvenilePhyllo: 'decussate', orderStemCorners: null, rankJitter: 0.2 * 180 / Math.PI, azimuthJitter: 0.15 * 180 / Math.PI,
  insertionJitter: 10, lateralLengthMin: 0.75, lateralLengthMax: 1.15, forkLengthMin: 0.58, forkLengthMax: 0.78, forkCount: null, forkContinuesAxis: false,
  segsPerM: null, flexCompliance: null, nutationDegPerM: -1, nodeDeflectionDeg: 0, bendLimit: null, windFlagWeight: null,
  spawnStart: null, earlyShootStart: null, budBreakProb: null, lengthRatio: null, forkAngle: null,
  foliageStart: null, leafCluster: null, laminaSag: null, leafDroopDeg: 0, leafAngleJitterDeg: 0, bearsLeaves: null, internodeLength: null, nutationWavelength: null, minNodesPerAxis: 4,
  junctionCap: 0.88, tipTaper: 0.35, minRadiusFraction: 0, junctionBlend: 1.0, branchCollar: 0.0, knotSize: 0, deadBranchYears: 0, budLength: 0, budWidth: 0.5, budAngle: 35, budAlbedo: '#7c5538', leafScar: 0, leafScarAlbedo: '#957e61', branchBarkRidge: 0, collarWrinkles: 0, burlDensity: 0, burlSize: 0.45, branchScarSize: 0, branchScarWidth: 1.5, branchScarChevron: 0, branchScarChevronDroop: 30, branchScarAlbedo: '#353230', jointConstriction: 0.42, radiusSmoothing: 1.0, stemModulusGPa: 8, windRefSpeed: 6, tipRadiusFraction: null, gravTropOnset: 0,
  pinnaLengthFrac: null, pinnaPeak: null, pinnaTerminal: false, pinnaAngleDeg: 59.8, pinnaApexSweepDeg: 0, pinnaDroopDeg: 0, interjectedLeafletRatio: 0, circinateCoil: 0, rachisRadiusFrac: 0.008, rachisTipRatio: 0.35, rachillaRadiusFrac: 0,
  rosetteYoungFraction: 0, rosetteDeadFraction: 0, crownDroopDeg: null, senescentAlbedo: '#8a6b3d', stipeAlbedo: '#6b5a3a',
  branchComplement: 1, complementSpreadDeg: 60, distichousPlane: 'random', lateralLengthTaper: 0.6,
  marginRuffleCycles: null, bladeBullate: 0, bullaeAlong: 8, bullaeAcross: 2, marginTeeth: null, laminaApexShape: 0, laminaBaseShape: 0, laminaFalcate: 0, laminaApexNotch01: 0, laminaBaseOblique01: 0, laminaKeel01: 0, laminaTears: 0, cladodeWidth: 1.45, cladodeThickness: 0.42, cladodeProfile: 0, laminaHoles: 0, laminaHoleSize: 0.5, laminaHolePosition: 0.5, laminaTearDepth: 0.85, laminaTearDroop: 0.3, laminaTearGap: 0, laminaBendDeg: 0, inflHeightBias: null, skyLightFraction: 0, marginLobes: 0, marginLobeDepth: 0.5, marginLobeSweepDeg: 0, basalLobeLengthRatio: 0, basalLobeAngleDeg: 25, basalLobeWidthRatio: 1, laminaRollDeg: 0, capillaryForks: 0, capillaryForkAngleDeg: 45, padSinusDeg: null, padVeins: 0, corollaCup: 0, petalApexShape: 0, petalTeeth: 0, petalToothDepth: 0.15, hoodBractRatio: 0, floatingLeafFraction: 0, rosetteInnerDeg: null, rosetteOuterDeg: null, rosetteStartDeg: null, rosetteIndividuality: 0, unitArcDeg: 360, unitSplay: 0.86, unitAlong: 0.48, tendrilProb: 0, tendrilLength: 0.6, tendrilCoils: 4, climbAlongWires: 0, nodeSheathLength: 0, nodeSheathExtent: 1, leafSheathLength: 0, crownLeafStagger: 0, sheathAlbedo: '#b8a46a', midribRadius: 0, midribAlbedo: null, petioleAlbedo: null, furledLeaves: 0, deadLeafCollapse: 0, suckerCount: 0, suckerEmergence: 0.4, suckerInterval: 0.2, suckerSpacing: 2.2, suckerLeanDeg: 12, stolonCount: 0, stolonLength: 0.5, stolonEmergence: 0.3, stolonInterval: 0.1, stolonRadius: 0.002, stolonAlbedo: '#9a5a44', pitcherHood: 0, pitcherWing: 0, pitcherLip: 0, aerialRootSpread: null, labellumScale: null, labellumAlbedo: null, corollaTubeWidth: 1, fruitBluntness: null, petalCurl: 0, stamenCount: 0, stamenLength: 0.25, petalTipAlbedo: null, pitcherMouthSlope: 0, leafSizeApical: 1, juvenileSizeRatio: 1, juvenileLaminaAspect: null, juvenilePetioleRatio: null, juvenileLaminaBaseShape: null, juvenileAlbedo: null, submergedLeafShare01: 0, submergedSizeRatio: 1, submergedLaminaAspect: 0.03, submergedSegmentPairs: 0, submergedBuoyancy: 0.5, submergedAlbedo: null, submergedForkCount: 0, floatingFormShare01: 0, floatingFormSizeRatio: 1, floatingFormLaminaAspect: null, inflHeightMin: 0,
  lightExtinction: 0.5, headLeaves: 0, headElongation: 1, headWrapDeg: 160, headPeel: 0.3, headBlanch: 0.6, pipeModel: 'leaf_area', woodAreaPerLeafArea: 0.0002, disusedPipesPerYear: 0.13, disusedPipesAgeExponent: 1,
  needlesPerM: 600, needleAngleDeg: 55, fascicleSize: 1, needleSegmentLength: 0.05, scaleShootWidth: 0, sprayFlatness: 0, needlesOnShortShoots: false, scaleBranchletDensity: 0, scaleBranchletLength: 0.01, scaleBranchletAngle: 45,
  // Nilson's clumping index Omega (0-1): 1 = leaves spread at random; conifer shoots ~0.4-0.6.
  clumpingIndex: 1,
  shortShootFraction: 0, shortShootLeaves: 5, shortShootLengthFrac: 0.2, shortShootAngleDeg: 50, shortShootLeafAngleDeg: 60,
  spineCount: 5, spineSpreadDeg: 49.46, centralSpineCount: 0, centralSpineSpreadDeg: 20, centralSpineLength: 1.6,
  spineLengthJitter: 0.0, spineWidth: 0.067, areoleSize: 0.0,
  stipularSpineLength: 0, stipularSpineAngleDeg: 60, stipularSpineHookDeg: 0, secondSpineLength: 1, secondSpineHookDeg: null, prickleDensity: 0, prickleLength: 0.006, prickleAngleDeg: 110, armatureAlbedo: '#b8a98a',
  phenologySpread: 0.0, subPinnaePairs: 5, subunitCount: 22, rayCount: 12, rayWhorls: 1, rayWidthRatio: 1, rayInnerCupDeg: 72, capitulumRadius: null, discPitch: null, capitulumFruits: 0, capitulumFruitSpread: 90, capitulumFruitSink: 0, openFloretShare: 0.3, openFloretAlbedo: null, involucreBracts: 0, involucreBractLength: 0.35, rayLengthRatio: 2.2,
  palmateSpreadDeg: 65.89, lobing: 'pinnate', lobeTaper: 0.35, palmateFusion: 0, fanNotch01: 0, plicationDeg: 25, rootsBelowGround: true,
  staminateLayout: 'none', staminatePosition: 'terminal', staminateCount: 2, staminateShootShare: 0.6, staminateLength: 0.05, staminateRadius: 0.004, staminateStalkLength: 0,
  staminatePendulous: 1, staminateTipLean: null, staminateAlbedo: '#c9b458', staminateBloomTime: 0.12, staminateShedTime: 0.24, maxInflorescences: null, flowersPerApex: 1, apexFlowerAngleDeg: 55, apexFlowerTiltDeg: 0, apexFlowerProb: 0.48, spurFlowerShare: 0,
  barkAlbedo: '#573d2b', deadBarkAlbedo: '#757066', barkPattern: 'smooth', barkPatternScale: 0.03, barkRelief: 0.5, barkSecondaryAlbedo: '#4a4040', barkOuterAlbedo: null, barkTwist: 0, barkInterlace: 0, barkRidgeBreak: 0.5, barkCrackSpacing: 0, barkFurrowWidth: 0.3, barkRidgeFlat: 0, barkPlateAspect: 0, barkCrackDepth: 1, barkLenticelLength: 1, barkLenticelSpacing: 0, barkPeelCurl: 0, barkPeelShare: 0, barkIrregularity: 0.5, barkSeed: 0, oldBarkFromRadius: 0, oldBarkPattern: 'furrowed', oldBarkAlbedo: '#3a322b',
  oldBarkTwist: null, oldBarkInterlace: null, oldBarkRidgeBreak: null, oldBarkCrackSpacing: null, oldBarkFurrowWidth: null, oldBarkRidgeFlat: null, oldBarkPlateAspect: null, oldBarkCrackDepth: null, oldBarkLenticelLength: null, oldBarkLenticelSpacing: null, oldBarkPeelCurl: null, oldBarkPeelShare: null, oldBarkIrregularity: null, mossCover: 0, mossAlbedo: '#3f592c', mossUpward: 0.7, mossShade: 0.7, mossFurrowToRidge: 2.5, mossHalfHeight: 0, mossPatchiness: 1, lichenCover: 0, lichenAlbedo: '#959b8b', lichenUpward: 0.2, lichenShade: 0, lichenFurrowToRidge: 0.4, lichenHalfHeight: 0, lichenPatchiness: 1, youngBarkToRadius: 0, youngBarkAlbedo: '#55382c', stemGreenAlbedo: '#517736', velamenAlbedo: '#9ead8f',
  leafSpringAlbedo: '#557c38', leafSummerAlbedo: '#496b30', leafAutumnAlbedo: '#d1611d', variegationAlbedo: '#dbe6a3',
  spineAlbedo: '#d6cca8', centralSpineAlbedo: '#6b5644', areoleAlbedo: '#9a917f', calyxAlbedo: '#4d7134', stalkAlbedo: '#527837',
  floralCenterAlbedo: '#edc32d', discAlbedo: '#8c5219', rayAlbedo: '#eda81e', antherAlbedo: null, filamentAlbedo: null,
  spikeletAlbedo: '#c7c28f', spikeletRipeAlbedo: '#cbac69',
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
// kinds: n number (or null: auto), b boolean, c colour, e:<enum> enum (ENUMS), t tri-state,
// l a list as the structs hold it (environment.lights, the support's, obstacles' and bounds' primitives and halfSpaces)
const PARAM_TABLE = [
  ['seed', 'seed', 'n'],
  ['ontogenyAge', 'age01', 'n'],
  ['orders', 'orderCount', 'n'],
  ['maxBranches', 'maxAxes', 'n'],
  ['axesThinnedEvenly', 'axesThinnedEvenly', 'b'],
  ['gravity', 'environment.gravityMps2', 'n'],
  ['gravSenseHalfG', 'environment.gravitySenseHalfG', 'n'],
  ['gravimorphism', 'environment.gravimorphism', 'n'],
  ['gravimorphFloorG', 'environment.gravimorphismFloorG', 'n'],
  ['lights', 'environment.lights', 'l'],
  ['latitude', 'environment.latitudeDeg', 'n'],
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
  ['warmestMonthC', 'environment.warmestMonthMeanC', 'n'],
  ['coldestMonthC', 'environment.coldestMonthMeanC', 'n'],
  ['soilMoisture', 'environment.soilMoisture01', 'n'],
  ['soilDepth', 'environment.soilDepthM', 'n'],
  ['soilFertility', 'environment.soilFertility01', 'n'],
  ['soilPH', 'environment.soilPH', 'n'],
  ['deadYears', 'environment.deadForYears', 'n'],
  ['dryness', 'environment.dryness01', 'n'],
  ['supportMode', 'environment.support.kind', 'e:VerdantSupportKind'],
  ['supportHeight', 'environment.support.heightM', 'n'],
  ['supportOffset', 'environment.support.offsetM', 'n'],
  ['supportSpan', 'environment.support.spanM', 'n'],
  ['supportWireSpacing', 'environment.support.wireSpacingM', 'n'],
  ['supportWireStart', 'environment.support.lowestWireM', 'n'],
  ['supportRadius', 'environment.support.postRadiusM', 'n'],
  ['supportReach', 'environment.support.reachM', 'n'],
  ['supportPrimitives', 'environment.support.primitives', 'l'],
  ['supportHalfSpaces', 'environment.support.halfSpaces', 'l'],
  ['supportAlbedo', 'environment.support.albedo', 'c'],
  ['obstaclePrimitives', 'environment.obstacles.primitives', 'l'],
  ['obstacleHalfSpaces', 'environment.obstacles.halfSpaces', 'l'],
  ['boundPrimitives', 'environment.bounds.primitives', 'l'],
  ['boundHalfSpaces', 'environment.bounds.halfSpaces', 'l'],
  ['mediumShape', 'environment.medium.shape', 'e:VerdantMediumShape'],
  ['mediumSubstrate', 'environment.medium.substrate', 'e:VerdantSubstrate'],
  ['mediumRadius', 'environment.medium.radiusM', 'n'],
  ['mediumDepth', 'environment.medium.depthM', 'n'],
  ['mediumAlbedo', 'environment.medium.albedo', 'c'],
  ['mediumMoisture', 'environment.medium.moisture01', 'n'],
  ['yearsToMaturity', 'growth.yearsToMaturity', 'n'],
  ['foliageSeasons', 'growth.foliageSeasons', 'n'],
  ['twigExtensionYears', 'growth.twigExtensionYears', 'n'],
  ['foliageRenewalYears', 'growth.foliageRenewalYears', 'n'],
  ['leafLitterYears', 'growth.leafLitterYears', 'n'],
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
  ['clonalSpread', 'habit.clonalSpreadM', 'n'],
  ['clonalEdgeEmergence', 'habit.clonalEdgeEmergence01', 'n'],
  ['basalSpread', 'habit.basalSpreadAngleDeg', 'n'],
  ['prostrate', 'habit.prostrate01', 'n'],
  ['subterranean', 'habit.subterraneanOrgan', 'e:VerdantSubterraneanOrgan'],
  ['taprootExposed', 'habit.taprootExposed01', 'n'],
  ['clusterSizeRatio', 'habit.clusterMaxSizeRatio', 'n'],
  ['clusterTemplates', 'habit.clusterTemplateCount', 'n'],
  ['clusterAgeStep', 'habit.clusterAgeStep01', 'n'],
  ['pipeModel', 'wood.pipeModel', 'e:VerdantPipeModel'],
  ['pipeExp', 'wood.pipeModelExponent', 'n'],
  ['woodAreaPerLeafArea', 'wood.woodAreaPerLeafArea', 'n'],
  ['disusedPipesPerYear', 'wood.disusedPipesPerYear', 'n'],
  ['disusedPipesAgeExponent', 'wood.disusedPipesAgeExponent', 'n'],
  ['flare', 'wood.rootFlareRatio', 'n'],
  ['caudexSwelling', 'wood.caudexSwelling', 'n'],
  ['stemWaterStorage', 'wood.stemWaterStorage01', 'n'],
  ['caudexPeak', 'wood.caudexPeakHeight01', 'n'],
  ['buttressCount', 'wood.buttressFlangeCount', 'n'],
  ['buttressReach', 'wood.buttressReachRatio', 'n'],
  ['stemCorners', 'wood.stemCornerCount', 'n'],
  ['stemCornerRounding', 'wood.stemCornerRounding01', 'n'],
  ['stemCornerRoundRadius', 'wood.stemCornerRoundRadiusM', 'n'],
  ['fluteCount', 'wood.fluteCount', 'n'],
  ['fluteDepth', 'wood.fluteDepthRatio', 'n'],
  ['fluteTwist', 'wood.fluteTwistDeg', 'n'],
  ['lumpDepth', 'wood.lumpDepthRatio', 'n'],
  ['lumpLength', 'wood.lumpLengthRatio', 'n'],
  ['limbLobe', 'wood.limbLobeRatio', 'n'],
  ['limbLobeLength', 'wood.limbLobeLengthRatio', 'n'],
  ['oldWoodOnsetRadius', 'wood.oldWoodOnsetRadiusM', 'n'],
  ['oldWoodFullRadius', 'wood.oldWoodFullRadiusM', 'n'],
  ['ribCount', 'wood.ribCount', 'n'],
  ['ribDepth', 'wood.ribDepthRatio', 'n'],
  ['internodeConstriction', 'wood.internodeConstriction01', 'n'],
  ['nodalRingBulge', 'wood.nodalRingBulgeRatio', 'n'],
  ['junctionBlend', 'wood.junctionWeld', 'n'],
  ['branchCollar', 'wood.branchCollar01', 'n'],
  ['knotSize', 'wood.knotSizeRatio', 'n'],
  ['deadBranchYears', 'wood.deadBranchYearsPerCm', 'n'],
  ['branchBarkRidge', 'wood.branchBarkRidge01', 'n'],
  ['collarWrinkles', 'wood.branchCollarWrinkles01', 'n'],
  ['budLength', 'wood.budLengthM', 'n'],
  ['budWidth', 'wood.budWidthRatio', 'n'],
  ['budAngle', 'wood.budAngleDeg', 'n'],
  ['budAlbedo', 'wood.budAlbedo', 'c'],
  ['leafScar', 'wood.leafScarRatio', 'n'],
  ['leafScarAlbedo', 'wood.leafScarAlbedo', 'c'],
  ['burlDensity', 'wood.burlsPerM', 'n'],
  ['burlSize', 'wood.burlSizeRatio', 'n'],
  ['branchScarSize', 'wood.branchScarSizeRatio', 'n'],
  ['branchScarWidth', 'wood.branchScarWidthRatio', 'n'],
  ['branchScarChevron', 'wood.branchScarChevronRatio', 'n'],
  ['branchScarChevronDroop', 'wood.branchScarChevronDroopDeg', 'n'],
  ['branchScarAlbedo', 'wood.branchScarAlbedo', 'c'],
  ['jointConstriction', 'wood.jointConstriction01', 'n'],
  ['radiusSmoothing', 'wood.junctionRadiusSmoothing', 'n'],
  ['barkAlbedo', 'wood.barkAlbedo', 'c'],
  ['deadBarkAlbedo', 'wood.deadBarkAlbedo', 'c'],
  ['barkPattern', 'wood.barkPattern', 'e:VerdantBarkPattern'],
  ['barkPatternScale', 'wood.barkPatternScaleM', 'n'],
  ['barkRelief', 'wood.barkRelief01', 'n'],
  ['barkSecondaryAlbedo', 'wood.barkSecondaryAlbedo', 'c'],
  ['barkOuterAlbedo', 'wood.barkOuterAlbedo', 'c'],
  ['barkTwist', 'wood.barkFurrowTwistDeg', 'n'],
  ['barkInterlace', 'wood.barkRidgeInterlace01', 'n'],
  ['barkRidgeBreak', 'wood.barkRidgeBreak01', 'n'],
  ['barkCrackSpacing', 'wood.barkCrackSpacingRatio', 'n'],
  ['barkFurrowWidth', 'wood.barkFurrowToRidgeRatio', 'n'],
  ['barkRidgeFlat', 'wood.barkRidgeFlat01', 'n'],
  ['barkPlateAspect', 'wood.barkPlateAspectRatio', 'n'],
  ['barkCrackDepth', 'wood.barkCrackDepth01', 'n'],
  ['barkLenticelLength', 'wood.barkLenticelLengthRatio', 'n'],
  ['barkLenticelSpacing', 'wood.barkLenticelSpacingRatio', 'n'],
  ['barkPeelCurl', 'wood.barkPeelCurl01', 'n'],
  ['barkPeelShare', 'wood.barkPeelShare01', 'n'],
  ['barkIrregularity', 'wood.barkIrregularity01', 'n'],
  ['barkSeed', 'wood.barkSeed', 'n'],
  ['oldBarkFromRadius', 'wood.oldBarkFromRadiusM', 'n'],
  ['oldBarkPattern', 'wood.oldBarkPattern', 'e:VerdantBarkPattern'],
  ['oldBarkAlbedo', 'wood.oldBarkAlbedo', 'c'],
  ['oldBarkTwist', 'wood.oldBarkFurrowTwistDeg', 'n'],
  ['oldBarkInterlace', 'wood.oldBarkRidgeInterlace01', 'n'],
  ['oldBarkRidgeBreak', 'wood.oldBarkRidgeBreak01', 'n'],
  ['oldBarkCrackSpacing', 'wood.oldBarkCrackSpacingRatio', 'n'],
  ['oldBarkFurrowWidth', 'wood.oldBarkFurrowToRidgeRatio', 'n'],
  ['oldBarkRidgeFlat', 'wood.oldBarkRidgeFlat01', 'n'],
  ['oldBarkPlateAspect', 'wood.oldBarkPlateAspectRatio', 'n'],
  ['oldBarkCrackDepth', 'wood.oldBarkCrackDepth01', 'n'],
  ['oldBarkLenticelLength', 'wood.oldBarkLenticelLengthRatio', 'n'],
  ['oldBarkLenticelSpacing', 'wood.oldBarkLenticelSpacingRatio', 'n'],
  ['oldBarkPeelCurl', 'wood.oldBarkPeelCurl01', 'n'],
  ['oldBarkPeelShare', 'wood.oldBarkPeelShare01', 'n'],
  ['oldBarkIrregularity', 'wood.oldBarkIrregularity01', 'n'],
  ['youngBarkToRadius', 'wood.youngBarkToRadiusM', 'n'],
  ['youngBarkAlbedo', 'wood.youngBarkAlbedo', 'c'],
  ['mossCover', 'wood.mossCover01', 'n'],
  ['mossAlbedo', 'wood.mossAlbedo', 'c'],
  ['mossUpward', 'wood.mossUpward01', 'n'],
  ['mossShade', 'wood.mossShade01', 'n'],
  ['mossFurrowToRidge', 'wood.mossFurrowToRidgeRatio', 'n'],
  ['mossHalfHeight', 'wood.mossHalfHeightM', 'n'],
  ['mossPatchiness', 'wood.mossPatchiness01', 'n'],
  ['lichenCover', 'wood.lichenCover01', 'n'],
  ['lichenAlbedo', 'wood.lichenAlbedo', 'c'],
  ['lichenUpward', 'wood.lichenUpward01', 'n'],
  ['lichenShade', 'wood.lichenShade01', 'n'],
  ['lichenFurrowToRidge', 'wood.lichenFurrowToRidgeRatio', 'n'],
  ['lichenHalfHeight', 'wood.lichenHalfHeightM', 'n'],
  ['lichenPatchiness', 'wood.lichenPatchiness01', 'n'],
  ['stemGreenAlbedo', 'wood.greenStemAlbedo', 'c'],
  ['aerialRootDensity', 'roots.aerialRootDensity', 'n'],
  ['lateralRootCount', 'roots.lateralRootCount', 'n'],
  ['lateralRootLength', 'roots.lateralRootLengthM', 'n'],
  ['lateralRootDipDeg', 'roots.lateralRootDipDeg', 'n'],
  ['rootsBelowGround', 'roots.belowGround', 'b'],
  ['vigorInSoil', 'roots.vigorInSoil01', 'n'],
  ['vigorInWaterCulture', 'roots.vigorInWaterCulture01', 'n'],
  ['vigorInMist', 'roots.vigorInMist01', 'n'],
  ['vigorBareRooted', 'roots.vigorBareRooted01', 'n'],
  ['warmestMonthMin', 'ecology.warmestMonthMinC', 'n'],
  ['warmestMonthMax', 'ecology.warmestMonthMaxC', 'n'],
  ['coldestMonthMin', 'ecology.coldestMonthMinC', 'n'],
  ['coldestMonthMax', 'ecology.coldestMonthMaxC', 'n'],
  ['soilMoistureMin', 'ecology.soilMoistureMin01', 'n'],
  ['soilMoistureMax', 'ecology.soilMoistureMax01', 'n'],
  ['soilDepthNeeded', 'ecology.soilDepthNeededM', 'n'],
  ['soilFertilityNeeded', 'ecology.soilFertilityNeeded01', 'n'],
  ['soilPHMin', 'ecology.soilPHMin', 'n'],
  ['soilPHMax', 'ecology.soilPHMax', 'n'],
  ['aerialRootSpread', 'roots.aerialRootSpread01', 'n'],
  ['velamenAlbedo', 'roots.velamenAlbedo', 'c'],
  ['staminateLayout', 'staminate.layout', 'e:VerdantStaminateLayout'],
  ['staminatePosition', 'staminate.position', 'e:VerdantStaminatePosition'],
  ['staminateCount', 'staminate.countPerShoot', 'n'],
  ['staminateShootShare', 'staminate.shootShare01', 'n'],
  ['staminateLength', 'staminate.lengthM', 'n'],
  ['staminateRadius', 'staminate.radiusM', 'n'],
  ['staminateStalkLength', 'staminate.stalkLengthM', 'n'],
  ['staminatePendulous', 'staminate.pendulous01', 'n'],
  ['staminateTipLean', 'staminate.tipLeanDeg', 'n'],
  ['staminateAlbedo', 'staminate.albedo', 'c'],
  ['staminateBloomTime', 'staminate.bloomTimeYears', 'n'],
  ['staminateShedTime', 'staminate.sheddingTimeYears', 'n'],
  ['tuberCount', 'tubers.count', 'n'],
  ['tuberStolonLength', 'tubers.stolonLengthM', 'n'],
  ['tuberDepth', 'tubers.depthM', 'n'],
  ['tuberLength', 'tubers.lengthM', 'n'],
  ['tuberElongation', 'tubers.elongation', 'n'],
  ['tuberInitiation', 'tubers.initiation01', 'n'],
  ['tuberAlbedo', 'tubers.skinAlbedo', 'c'],
  ['rosetteHeading', 'rosette.heading01', 'n'],
  ['rosetteLightTurn', 'rosette.lightTurn01', 'n'],
  ['rosetteYoungFraction', 'rosette.emergingLeaves01', 'n'],
  ['rosetteDeadFraction', 'rosette.deadLeaves01', 'n'],
  ['rosetteInnerDeg', 'rosette.innerLeafAngleDeg', 'n'],
  ['rosetteOuterDeg', 'rosette.outerLeafAngleDeg', 'n'],
  ['rosetteStartDeg', 'rosette.startAngleDeg', 'n'],
  ['rosetteIndividuality', 'rosette.individuality01', 'n'],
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
  ['stolonAlbedo', 'rosette.stolonAlbedo', 'c'],
  ['rhizomeLength', 'rosette.rhizomeLengthM', 'n'],
  ['rhizomeRadius', 'rosette.rhizomeRadiusM', 'n'],
  ['rhizomeLeanDeg', 'rosette.rhizomeLeanDeg', 'n'],
  ['rhizomeLeafSpan', 'rosette.rhizomeLeafSpan01', 'n'],
  ['suckerLeanDeg', 'rosette.suckerLeanDeg', 'n'],
  ['floatingLeafFraction', 'rosette.floatingLeaves01', 'n'],
  ['headLeaves', 'rosette.headLeaves01', 'n'],
  ['headElongation', 'rosette.headElongation', 'n'],
  ['headWrapDeg', 'rosette.headWrapDeg', 'n'],
  ['headPeel', 'rosette.headPeel', 'n'],
  ['headBlanch', 'rosette.headBlanch01', 'n'],
  ['leafSheathLength', 'rosette.leafSheathRatio', 'n'],
  ['crownLeafStagger', 'rosette.crownLeafStagger01', 'n'],
  ['senescentAlbedo', 'rosette.deadLeafAlbedo', 'c'],
  ['inflorescenceType', 'inflorescence.layout', 'e:VerdantInflorescenceLayout'],
  ['cymeForm', 'inflorescence.cymeForm', 'e:VerdantCymeForm'],
  ['cymeFlowers', 'inflorescence.cymeFlowerCount', 'n'],
  ['inflPos', 'inflorescence.position', 'e:VerdantInflorescencePosition'],
  ['cauliflorousMaxOrder', 'inflorescence.cauliflorousMaxOrder', 'n'],
  ['cauliflorousCluster', 'inflorescence.cauliflorousClusterCount', 'n'],
  ['cauliflorousNodeShare', 'inflorescence.cauliflorousNodeShare01', 'n'],
  ['axillaryLeafNodes', 'inflorescence.axillaryLeafNodes', 'b'],
  ['terminalOrgan', 'inflorescence.terminalOrgan', 'e:VerdantTerminalOrgan'],
  ['maxInflorescences', 'inflorescence.maxCount', 'n'],
  ['inflHeightBias', 'inflorescence.heightBias', 'n'],
  ['inflHeightMin', 'inflorescence.minHeight01', 'n'],
  ['peduncleLen', 'inflorescence.peduncleLengthM', 'n'],
  ['scapeHeightRatio', 'inflorescence.scapeHeightRatio', 'n'],
  ['scapeCount', 'inflorescence.scapeCount', 'n'],
  ['culmLeaves', 'inflorescence.culmLeafCount', 'n'],
  ['culmLeafLength', 'inflorescence.culmLeafLengthRatio', 'n'],
  ['scapeRadius', 'inflorescence.scapeRadiusM', 'n'],
  ['rachisRadius', 'inflorescence.rachisRadiusM', 'n'],
  ['peduncleGrav', 'inflorescence.peduncleGravitropism', 'n'],
  ['peduncleBend', 'inflorescence.peduncleBendDeg', 'n'],
  ['whorlTiers', 'inflorescence.tierCount', 'n'],
  ['flowersPerWhorl', 'inflorescence.flowersPerWhorl', 'n'],
  ['acropetalYears', 'inflorescence.acropetalYears', 'n'],
  ['unitsPerTier', 'inflorescence.unitsPerTier', 'n'],
  ['panicleClusterSize', 'inflorescence.flowersPerCluster', 'n'],
  ['umbelRayLength', 'inflorescence.umbelRayLengthM', 'n'],
  ['umbelRaySpread', 'inflorescence.umbelRaySpreadDeg', 'n'],
  ['umbelletRayLength', 'inflorescence.umbelletRayLengthM', 'n'],
  ['spikeLength', 'inflorescence.spikeLengthM', 'n'],
  ['spikeRadius', 'inflorescence.spikeRadiusM', 'n'],
  ['spikeFloretsPerM', 'inflorescence.spikeFloretsPerM', 'n'],
  ['spikeFlowerCount', 'inflorescence.spikeFlowerCount', 'n'],
  ['spikeTaper', 'inflorescence.spikeTaper01', 'n'],
  ['spikeFloret', 'inflorescence.spikeFloret', 'e:VerdantSpikeFloret'],
  ['spikeRows', 'inflorescence.spikeRowCount', 'n'],
  ['spikeAwnLength', 'inflorescence.spikeAwnLengthM', 'n'],
  ['unitArcDeg', 'inflorescence.unitArcDeg', 'n'],
  ['unitSplay', 'inflorescence.unitSplay01', 'n'],
  ['unitAlong', 'inflorescence.unitAlong', 'n'],
  ['flowersPerApex', 'inflorescence.flowersPerApex', 'n'],
  ['apexFlowerAngleDeg', 'inflorescence.apexFlowerAngleDeg', 'n'],
  ['apexFlowerTiltDeg', 'inflorescence.apexFlowerTiltDeg', 'n'],
  ['apexFlowerProb', 'inflorescence.apexFlowerProb01', 'n'],
  ['spurFlowerShare', 'inflorescence.spurFlowerShare01', 'n'],
  ['spatheWrap', 'inflorescence.spatheWrap01', 'n'],
  ['spatheCount', 'inflorescence.spatheCount', 'n'],
  ['spatheLength', 'inflorescence.spatheLengthM', 'n'],
  ['spatheWidth', 'inflorescence.spatheWidthRatio', 'n'],
  ['spatheSpread', 'inflorescence.spatheSpreadDeg', 'n'],
  ['spatheAlbedo', 'inflorescence.spatheAlbedo', 'c'],
  ['spatheTipAlbedo', 'inflorescence.spatheTipAlbedo', 'c'],
  ['bractAlbedo', 'inflorescence.bractAlbedo', 'c'],
  ['stalkAlbedo', 'inflorescence.stalkAlbedo', 'c'],
  ['spikeletAlbedo', 'inflorescence.spikeletAlbedo', 'c'],
  ['spikeletRipeAlbedo', 'inflorescence.spikeletRipeAlbedo', 'c'],
  ['petalCount', 'flower.petalCount', 'n'],
  ['petalLength', 'flower.petalLengthM', 'n'],
  ['flowerVariants', 'flower.variantCount', 'n'],
  ['petalJitter', 'flower.petalJitter01', 'n'],
  ['corollaWhorls', 'flower.corollaWhorlCount', 'n'],
  ['outerWhorlAngleDeg', 'flower.outerWhorlAngleDeg', 'n'],
  ['innerWhorlAngleDeg', 'flower.innerWhorlAngleDeg', 'n'],
  ['innerWhorlLength', 'flower.innerWhorlLengthRatio', 'n'],
  ['innerWhorlWidth', 'flower.innerWhorlWidthRatio', 'n'],
  ['innerWhorlApexShape', 'flower.innerWhorlApexRoundness01', 'n'],
  ['innerWhorlAlbedo', 'flower.innerWhorlAlbedo', 'c'],
  ['corollaFusion', 'flower.corollaFusion01', 'n'],
  ['corollaCup', 'flower.corollaCup', 'n'],
  ['corollaTubeWidth', 'flower.corollaTubeWidthRatio', 'n'],
  ['floralSymmetry', 'flower.symmetry', 'e:VerdantFloralSymmetry'],
  ['labellumScale', 'flower.labellumRatio', 'n'],
  ['petalApexShape', 'flower.petalApexRoundness01', 'n'],
  ['petalTeeth', 'flower.petalTipTeeth', 'n'],
  ['petalToothDepth', 'flower.petalToothDepth01', 'n'],
  ['hoodBractRatio', 'flower.hoodBractRatio', 'n'],
  ['petalCurl', 'flower.petalCurl01', 'n'],
  ['stamenCount', 'flower.stamenCount', 'n'],
  ['stamenLength', 'flower.stamenLengthRatio', 'n'],
  ['antherAlbedo', 'flower.antherAlbedo', 'c'],
  ['filamentAlbedo', 'flower.filamentAlbedo', 'c'],
  ['rayCount', 'flower.rayFloretCount', 'n'],
  ['rayWhorls', 'flower.rayWhorlCount', 'n'],
  ['rayWidthRatio', 'flower.rayWidthRatio', 'n'],
  ['rayInnerCupDeg', 'flower.rayInnerCupDeg', 'n'],
  ['capitulumRadius', 'flower.capitulumRadiusM', 'n'],
  ['discPitch', 'flower.discFloretPitchM', 'n'],
  ['capitulumFruits', 'flower.capitulumFruitCount', 'n'],
  ['capitulumFruitSpread', 'flower.capitulumFruitSpreadDeg', 'n'],
  ['capitulumFruitSink', 'flower.capitulumFruitSink01', 'n'],
  ['openFloretShare', 'flower.openFloretShare01', 'n'],
  ['openFloretAlbedo', 'flower.openFloretAlbedo', 'c'],
  ['involucreBracts', 'flower.involucreBractCount', 'n'],
  ['involucreBractLength', 'flower.involucreBractLengthRatio', 'n'],
  ['rayLengthRatio', 'flower.rayLengthRatio', 'n'],
  ['petalAlbedo', 'flower.petalAlbedo', 'c'],
  ['petalTipAlbedo', 'flower.petalTipAlbedo', 'c'],
  ['labellumAlbedo', 'flower.labellumAlbedo', 'c'],
  ['calyxAlbedo', 'flower.calyxAlbedo', 'c'],
  ['floralCenterAlbedo', 'flower.centerAlbedo', 'c'],
  ['discAlbedo', 'flower.discAlbedo', 'c'],
  ['rayAlbedo', 'flower.rayAlbedo', 'c'],
  ['fruitAggregation', 'fruit.aggregation', 'e:VerdantPericarpAggregation'],
  ['subunitCount', 'fruit.subunitCount', 'n'],
  ['fruitScale', 'fruit.radiusM', 'n'],
  ['fruitElongation', 'fruit.elongation', 'n'],
  ['fruitDensity', 'fruit.densityKgPerM3', 'n'],
  ['fruitSet', 'fruit.setFraction01', 'n'],
  ['pedicelAbscission', 'fruit.pedicelAbscissionAt01', 'n'],
  ['fruitVariants', 'fruit.variantCount', 'n'],
  ['fruitAsymmetry', 'fruit.asymmetry01', 'n'],
  ['woodRoughness', 'material.woodRoughness01', 'n'],
  ['leafRoughness', 'material.leafRoughness01', 'n'],
  ['leafTransmittanceRatio', 'material.leafTransmittanceRatio', 'n'],
  ['leafTwoSided', 'material.leafTwoSided', 'b'],
  ['leafTransmittance', 'material.leafTransmittance', 'c'],
  ['reproRoughness', 'material.reproductiveRoughness01', 'n'],
  ['reproTransmittance', 'material.reproductiveTransmittance', 'c'],
  ['leafPubescence', 'material.leafPubescence01', 'n'],
  ['leafHairLength', 'material.leafHairLengthM', 'n'],
  ['leafGlaucousness', 'material.leafGlaucousness01', 'n'],
  ['leafCuticleGloss', 'material.leafCuticleGloss01', 'n'],
  ['leafVenation', 'material.leafVenation', 'e:VerdantLeafVenation'],
  ['leafVeinPairs', 'material.leafVeinPairs', 'n'],
  ['leafVeinAngle', 'material.leafVeinAngleDeg', 'n'],
  ['leafVeinRelief', 'material.leafVeinRelief01', 'n'],
  ['leafVeinShade', 'material.leafVeinShade01', 'n'],
  ['leafVeinNet', 'material.leafVeinNet01', 'n'],
  ['leafSori', 'material.leafSori', 'e:VerdantLeafSori'],
  ['leafSoriSize', 'material.leafSoriSizeRatio', 'n'],
  ['leafSoriFrom', 'material.leafSoriFrom01', 'n'],
  ['leafSoriTo', 'material.leafSoriTo01', 'n'],
  ['leafSoriAlbedo', 'material.leafSoriAlbedo', 'c'],
  ['leafPigmentSpread', 'material.leafPigmentSpread01', 'n'],
  ['leafAlbedoSpread', 'material.leafAlbedoSpread01', 'n'],
  ['leafShadePigment', 'material.leafShadePigment01', 'n'],
  ['reproBloom', 'material.reproductiveBloom01', 'n'],
  ['reproPubescence', 'material.reproductivePubescence01', 'n'],
  ['reproHairLength', 'material.reproductiveHairLengthM', 'n'],
  ['reproHairAlbedo', 'material.reproductiveHairAlbedo', 'c'],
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
  ['fruitWingCount', 'fruit.wingCount', 'n'],
  ['fruitWingLength', 'fruit.wingLengthRatio', 'n'],
  ['fruitWingWidth', 'fruit.wingWidthRatio', 'n'],
  ['fruitWingSpreadDeg', 'fruit.wingSpreadDeg', 'n'],
  ['fruitShortWings', 'fruit.shortWingCount', 'n'],
  ['fruitShortWingRatio', 'fruit.shortWingRatio01', 'n'],
  ['fruitCupuleCover', 'fruit.cupuleCover01', 'n'],
  ['fruitCupuleSpines', 'fruit.cupuleSpines01', 'n'],
  ['fruitCalyxPersists', 'fruit.calyxPersists', 'b'],
  ['fruitCalyxSepals', 'fruit.calyxSepals', 'n'],
  ['fruitCalyxSepalLength', 'fruit.calyxSepalLength01', 'n'],
  ['fruitCalyxSepalWidth', 'fruit.calyxSepalWidth01', 'n'],
  ['fruitTruncation', 'fruit.distalTruncation01', 'n'],
  ['fruitRipeNodDeg', 'fruit.ripeNodDeg', 'n'],
  ['fruitSizeAtSet', 'fruit.sizeAtSet01', 'n'],
  ['fruitGroundYears', 'fruit.groundYears', 'n'],
  ['fruitWaterContent', 'fruit.waterContent01', 'n'],
  ['fruitFaceSeeds', 'fruit.faceSeedCount', 'n'],
  ['fruitFaceSeedRadius', 'fruit.faceSeedRadiusM', 'n'],
  ['fruitFaceSeedSink', 'fruit.faceSeedSink01', 'n'],
  ['fruitBlush', 'fruit.blush01', 'n'],
  ['fruitBlushAlbedo', 'fruit.blushAlbedo', 'c'],
  ['fruitBlushStreaks', 'fruit.blushStreaks01', 'n'],
  ['fruitStripeCount', 'fruit.stripeCount', 'n'],
  ['fruitStripeContrast', 'fruit.stripeContrast01', 'n'],
  ['fruitLenticelSpacing', 'fruit.lenticelSpacingM', 'n'],
  ['fruitLenticelRadius', 'fruit.lenticelRadiusRatio', 'n'],
  ['fruitLenticelAlbedo', 'fruit.lenticelAlbedo', 'c'],
  ['fruitOilGlandSpacing', 'fruit.oilGlandSpacingM', 'n'],
  ['fruitRusset', 'fruit.russet01', 'n'],
  ['fruitRussetAlbedo', 'fruit.russetAlbedo', 'c'],
  ['fruitNettingSpacing', 'fruit.nettingSpacingM', 'n'],
  ['fruitNettingAlbedo', 'fruit.nettingAlbedo', 'c'],
  ['petalVeins', 'flower.petalVeinCount', 'n'],
  ['petalVeinReach', 'flower.petalVeinReach01', 'n'],
  ['petalVeinAlbedo', 'flower.petalVeinAlbedo', 'c'],
  ['petalEyeReach', 'flower.petalEyeReach01', 'n'],
  ['petalEyeAlbedo', 'flower.petalEyeAlbedo', 'c'],
  ['petalSpots', 'flower.petalSpotCount', 'n'],
  ['petalSpotReach', 'flower.petalSpotReach01', 'n'],
  ['petalSpotAlbedo', 'flower.petalSpotAlbedo', 'c'],
  ['petalEdgeTranslucency', 'flower.petalEdgeTranslucency01', 'n'],
  ['fruitBeakLength', 'fruit.beakLengthM', 'n'],
  ['fruitPappusLength', 'fruit.pappusLengthM', 'n'],
  ['fruitPappusSpreadDeg', 'fruit.pappusSpreadDeg', 'n'],
  ['fruitPappusAlbedo', 'fruit.pappusAlbedo', 'c'],
  ['fruitValves', 'fruit.valveCount', 'n'],
  ['fruitValveOpenDeg', 'fruit.valveOpenDeg', 'n'],
  ['fruitSeedCount', 'fruit.seedCount', 'n'],
  ['fruitSeedRadius', 'fruit.seedRadiusM', 'n'],
  ['fruitSeedAlbedo', 'fruit.seedAlbedo', 'c'],
  ['fruitImmatureAlbedo', 'fruit.immatureAlbedo', 'c'],
  ['fruitMatureAlbedo', 'fruit.matureAlbedo', 'c'],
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
  ['juvenileNodeCount', 'orders.juvenileNodeCount', 'n'],
  ['juvenilePhyllo', 'orders.juvenilePhyllotaxis', 'e:VerdantPhyllotaxis'],
  ['orderStemCorners', 'orders.stemCornerCount', 'n'],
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
  ['minRadiusFraction', 'orders.minRadiusRatio', 'n'],
  ['gravTrop', 'orders.tropism.gravitropism', 'n'],
  ['gravTropOnset', 'orders.tropism.gravitropismOnset', 'n'],
  ['photo', 'orders.tropism.phototropism', 'n'],
  ['setOutTowardLight', 'orders.tropism.setOutTowardLight01', 'n'],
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
  ['climbAlongWires', 'orders.climbing.alongWires01', 'n'],
  ['bearsLeaves', 'orders.leaf.bearsLeaves', 't'],
  ['foliageStart', 'orders.leaf.foliageStart01', 'n'],
  ['leafCluster', 'orders.leaf.leavesPerCluster', 'n'],
  ['leafDensity', 'orders.leaf.leafDensity', 'n'],
  ['leafSize', 'orders.leaf.sizeM', 'n'],
  ['leafSizeApical', 'orders.leaf.sizeAtTipRatio', 'n'],
  ['juvenileSizeRatio', 'orders.leaf.juvenileSizeRatio', 'n'],
  ['juvenileLaminaAspect', 'orders.leaf.juvenileLaminaAspect', 'n'],
  ['juvenilePetioleRatio', 'orders.leaf.juvenilePetioleLengthRatio', 'n'],
  ['juvenileLaminaBaseShape', 'orders.leaf.juvenileLaminaBaseRoundness01', 'n'],
  ['juvenileAlbedo', 'orders.leaf.juvenileAlbedo', 'c'],
  ['submergedLeafShare01', 'orders.leaf.submergedLeafShare01', 'n'],
  ['submergedSizeRatio', 'orders.leaf.submergedSizeRatio', 'n'],
  ['submergedLaminaAspect', 'orders.leaf.submergedLaminaAspect', 'n'],
  ['submergedSegmentPairs', 'orders.leaf.submergedSegmentPairs', 'n'],
  ['submergedBuoyancy', 'orders.leaf.submergedBuoyancy', 'n'],
  ['submergedAlbedo', 'orders.leaf.submergedAlbedo', 'c'],
  ['submergedForkCount', 'orders.leaf.submergedForkCount', 'n'],
  ['floatingFormShare01', 'orders.leaf.floatingFormShare01', 'n'],
  ['floatingFormSizeRatio', 'orders.leaf.floatingFormSizeRatio', 'n'],
  ['floatingFormLaminaAspect', 'orders.leaf.floatingFormLaminaAspect', 'n'],
  ['leafComplexity', 'orders.leaf.complexity', 'e:VerdantLeafComplexity'],
  ['compoundOrder', 'orders.leaf.compoundOrder', 'n'],
  ['laminaAspect', 'orders.leaf.laminaAspect', 'n'],
  ['laminaPeak', 'orders.leaf.laminaPeakPos01', 'n'],
  ['laminaApexShape', 'orders.leaf.laminaApexRoundness01', 'n'],
  ['laminaBaseShape', 'orders.leaf.laminaBaseRoundness01', 'n'],
  ['laminaFalcate', 'orders.leaf.laminaFalcateRatio', 'n'],
  ['laminaApexNotch01', 'orders.leaf.laminaApexNotch01', 'n'],
  ['laminaBaseOblique01', 'orders.leaf.laminaBaseOblique01', 'n'],
  ['laminaKeel01', 'orders.leaf.laminaKeel01', 'n'],
  ['basalLobeLengthRatio', 'orders.leaf.basalLobeLengthRatio', 'n'],
  ['basalLobeAngleDeg', 'orders.leaf.basalLobeAngleDeg', 'n'],
  ['basalLobeWidthRatio', 'orders.leaf.basalLobeWidthRatio', 'n'],
  ['laminaThickness', 'orders.leaf.laminaThicknessM', 'n'],
  ['laminaClosure', 'orders.leaf.laminaClosure01', 'n'],
  ['laminaCamber', 'orders.leaf.laminaCamber', 'n'],
  ['laminaBendDeg', 'orders.leaf.laminaBendDeg', 'n'],
  ['bladeArch', 'orders.leaf.bladeArch', 'n', 'plant'],
  ['bladeVFold', 'orders.leaf.bladeVFoldDeg', 'n'],
  ['laminaRollDeg', 'orders.leaf.laminaRollDeg', 'n'],
  ['capillaryForks', 'orders.leaf.capillaryForkCount', 'n'],
  ['capillaryForkAngleDeg', 'orders.leaf.capillaryForkAngleDeg', 'n'],
  ['petioleRatio', 'orders.leaf.petioleLengthRatio', 'n'],
  ['petioleThickness', 'orders.leaf.petioleThicknessRatio', 'n'],
  ['petioleInsertion', 'orders.leaf.petioleInsertion01', 'n'],
  ['marginSerration', 'orders.leaf.marginSerration01', 'n'],
  ['marginTeeth', 'orders.leaf.marginToothCount', 'n'],
  ['marginRuffle', 'orders.leaf.marginRuffle01', 'n'],
  ['marginRuffleCycles', 'orders.leaf.marginRuffleWaves', 'n'],
  ['bladeBullate', 'orders.leaf.bladeBullate01', 'n'],
  ['bullaeAlong', 'orders.leaf.bullaeAlongCount', 'n'],
  ['bullaeAcross', 'orders.leaf.bullaeAcrossCount', 'n'],
  ['marginLobes', 'orders.leaf.marginLobeCount', 'n'],
  ['marginLobeDepth', 'orders.leaf.marginLobeDepth01', 'n'],
  ['marginLobeSweepDeg', 'orders.leaf.marginLobeSweepDeg', 'n'],
  ['lobing', 'orders.leaf.lobing', 'e:VerdantLobing'],
  ['lobeTaper', 'orders.leaf.lobeTaper01', 'n'],
  ['palmateFusion', 'orders.leaf.palmateFusion01', 'n'],
  ['fanNotch01', 'orders.leaf.fanNotch01', 'n'],
  ['plicationDeg', 'orders.leaf.plicationDeg', 'n'],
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
  ['deadLeavesKept', 'orders.leaf.deadLeavesKept01', 'n'],
  ['clumpingIndex', 'orders.leaf.clumpingIndex01', 'n'],
  ['variegation', 'orders.leaf.variegation01', 'n'],
  ['pinnaePairs', 'orders.leaf.pinnaPairCount', 'n'],
  ['subPinnaePairs', 'orders.leaf.subPinnaPairCount', 'n'],
  ['pinnaPeak', 'orders.leaf.pinnaPeak01', 'n'],
  ['pinnaLengthFrac', 'orders.leaf.pinnaLengthRatio', 'n'],
  ['pinnaTerminal', 'orders.leaf.terminalLeaflet', 'b'],
  ['pinnaAngleDeg', 'orders.leaf.pinnaAngleDeg', 'n'],
  ['pinnaApexSweepDeg', 'orders.leaf.pinnaApexSweepDeg', 'n'],
  ['pinnaDroopDeg', 'orders.leaf.pinnaDroopDeg', 'n'],
  ['interjectedLeafletRatio', 'orders.leaf.interjectedLeafletRatio', 'n'],
  ['palmateSpreadDeg', 'orders.leaf.palmateHalfSpreadDeg', 'n'],
  ['circinateCoil', 'orders.leaf.circinateCoil', 'n'],
  ['rachisRadiusFrac', 'orders.leaf.rachisRadiusRatio', 'n'],
  ['rachisTipRatio', 'orders.leaf.rachisTipRatio', 'n'],
  ['rachillaRadiusFrac', 'orders.leaf.rachillaRadiusRatio', 'n'],
  ['cladodeWidth', 'orders.leaf.cladodeWidthRatio', 'n', 'plant'],
  ['cladodeThickness', 'orders.leaf.cladodeThicknessRatio', 'n', 'plant'],
  ['cladodeProfile', 'orders.leaf.cladodeOvalProfile01', 'n', 'plant'],
  ['padSinusDeg', 'orders.leaf.padSinusDeg', 'n'],
  ['padVeins', 'orders.leaf.padVeinCount', 'n'],
  ['pitcherHood', 'orders.leaf.pitcherHoodRatio', 'n'],
  ['pitcherWing', 'orders.leaf.pitcherWingRatio', 'n'],
  ['pitcherLip', 'orders.leaf.pitcherLipRatio', 'n'],
  ['pitcherMouthSlope', 'orders.leaf.pitcherMouthSlopeRatio', 'n'],
  ['nodeSheathLength', 'orders.leaf.nodeSheathRatio', 'n'],
  ['nodeSheathExtent', 'orders.leaf.nodeSheathExtent01', 'n'],
  ['abaxialAlbedo', 'orders.leaf.abaxialAlbedo', 'c'],
  ['leafSpringAlbedo', 'orders.leaf.springAlbedo', 'c', 'plant'],
  ['leafSummerAlbedo', 'orders.leaf.summerAlbedo', 'c', 'plant'],
  ['leafAutumnAlbedo', 'orders.leaf.autumnAlbedo', 'c'],
  ['variegationAlbedo', 'orders.leaf.variegationAlbedo', 'c'],
  ['sheathAlbedo', 'orders.leaf.sheathAlbedo', 'c', 'plant'],
  ['stipeAlbedo', 'orders.leaf.stipeAlbedo', 'c'],
  ['midribAlbedo', 'orders.leaf.midribAlbedo', 'c'],
  ['petioleAlbedo', 'orders.leaf.petioleAlbedo', 'c'],
  ['needlesPerM', 'orders.needles.perM', 'n'],
  ['needleAngleDeg', 'orders.needles.angleDeg', 'n'],
  ['fascicleSize', 'orders.needles.perFascicle', 'n'],
  ['needleSegmentLength', 'orders.needles.segmentLengthM', 'n'],
  ['scaleShootWidth', 'orders.needles.scaleShootWidthM', 'n'],
  ['sprayFlatness', 'orders.needles.sprayFlatness01', 'n'],
  ['needlesOnShortShoots', 'orders.needles.onShortShoots', 'b'],
  ['scaleBranchletDensity', 'orders.needles.scaleBranchletsPerM', 'n'],
  ['scaleBranchletLength', 'orders.needles.scaleBranchletLengthM', 'n'],
  ['scaleBranchletAngle', 'orders.needles.scaleBranchletAngleDeg', 'n'],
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
  ['spineAlbedo', 'orders.spines.radialAlbedo', 'c'],
  ['centralSpineAlbedo', 'orders.spines.centralAlbedo', 'c'],
  ['areoleAlbedo', 'orders.spines.areoleAlbedo', 'c'],
  ['stipularSpineLength', 'orders.armature.stipularSpineLengthM', 'n'],
  ['stipularSpineAngleDeg', 'orders.armature.stipularSpineAngleDeg', 'n'],
  ['stipularSpineHookDeg', 'orders.armature.stipularSpineHookDeg', 'n'],
  ['secondSpineLength', 'orders.armature.secondSpineLengthRatio', 'n'],
  ['secondSpineHookDeg', 'orders.armature.secondSpineHookDeg', 'n'],
  ['prickleDensity', 'orders.armature.pricklesPerM', 'n'],
  ['prickleLength', 'orders.armature.prickleLengthM', 'n'],
  ['prickleAngleDeg', 'orders.armature.prickleAngleDeg', 'n'],
  ['armatureAlbedo', 'orders.armature.albedo', 'c'],];

const ENUMS = {
  VerdantBranchingHabit: ['Monopodial', 'Sympodial', 'Dichotomous'],
  VerdantClimbingMode: ['None', 'Twining', 'AdventitiousCling', 'Tied', 'Tendril'],
  VerdantCrossSection: ['Circular', 'Ribbed', 'CladodeFlat'],
  VerdantDistichousPlane: ['Random', 'Horizontal'],
  VerdantFloralSymmetry: ['Actinomorphic', 'Zygomorphic'],
  VerdantInflorescenceLayout: ['None', 'Solitary', 'Raceme', 'TieredWhorl', 'Panicle', 'Umbel', 'Capitulum', 'Strobilus', 'Spike', 'Cyme'],
  VerdantCymeForm: ['Dichasial', 'Scorpioid'],
  VerdantInflorescencePosition: ['Terminal', 'Axillary', 'Cauliflorous'],
  VerdantLeafComplexity: ['Simple', 'Pinnate', 'Palmate', 'Needle', 'SpineCluster'],
  VerdantLeafVenation: ['None', 'Pinnate', 'Parallel', 'Dichotomous'],
  VerdantLeafSori: ['None', 'Dots', 'Lines'],
  VerdantLobing: ['Pinnate', 'Palmate'],
  VerdantMeristemLayout: ['BranchingAxes', 'BasalRosette', 'ApicalRosette', 'CaespitoseTussock'],
  VerdantPericarpAggregation: ['Simple', 'PackedDrupelets'],
  VerdantPhyllotaxis: ['Spiral', 'Distichous', 'Decussate', 'Whorled'],
  VerdantPipeModel: ['Tips', 'LeafArea'],
  VerdantSpikeFloret: ['Scale', 'Spikelet', 'Flower'],
  VerdantStaminateLayout: ['None', 'Catkin'],
  VerdantStaminatePosition: ['Terminal', 'Axillary'],
  VerdantBarkPattern: ['Smooth', 'Furrowed', 'Plated', 'Scaly', 'PeelingPapery', 'ExfoliatingPatches', 'Fibrous', 'Lenticellate', 'RingScarred', 'LeafBases'],
  VerdantRootMedium: ['Soil', 'WaterCulture', 'Mist', 'None'],
  VerdantSubterraneanOrgan: ['None', 'Taproot', 'StolonTubers'],
  VerdantSupportKind: ['None', 'Stake', 'Trellis', 'Mesh', 'Pergola', 'Pillar', 'Wall', 'Pod'],
  VerdantMediumShape: ['None', 'Surface', 'Block'],
  VerdantSubstrate: ['Loam', 'Clay', 'Sand', 'Peat', 'Coir', 'Rockwool', 'PineBark', 'Perlite'],
  VerdantTerminalOrgan: ['None', 'BractBud', 'VegetativeCrown'],
};

// Page state, not plant parameters: presets carry the camera framing as `view`
const VIEW_KEYS = { camDist: 'distanceM', camTargetY: 'targetHeightM' };
const PAGE_KEYS = ['debugMode', 'showCollider', 'showLightDirection'];

const paramRows = new Map(PARAM_TABLE.map(([flat, path, kindName, wide]) => [flat, { flat, path, kind: kindName.split(':')[0], members: ENUMS[kindName.split(':')[1]], wide: wide === 'plant',
  order: path.startsWith('orders.'), parts: (path.startsWith('orders.') ? path.slice(7) : path).split('.') }]));
const rowByPath = new Map([...paramRows.values()].map((r) => [(r.order ? 'orders.' : '') + r.parts.join('.'), r]));

// Each colour key's measured range, every channel (Verdant's api/PlantParams.vdef @range), and
// for green tissue the shares of the green its red and blue keep when green is the largest
// channel (@chroma: red low, high, blue low, high): tools/ParamsCheck.js checks both against
// PlantParams.d.ts
const COLOUR_RANGES = {
  leafSoriAlbedo: [0.01, 0.4],
  supportAlbedo: [0.02, 0.85],
  mediumAlbedo: [0.02, 0.85],
  barkAlbedo: [0.02, 0.75],
  deadBarkAlbedo: [0.02, 0.6],
  barkSecondaryAlbedo: [0.02, 0.75],
  barkOuterAlbedo: [0.02, 0.75],
  branchScarAlbedo: [0.01, 0.3],
  oldBarkAlbedo: [0.02, 0.75],
  youngBarkAlbedo: [0.02, 0.75],
  stemGreenAlbedo: [0.01, 0.2, [0.45, 0.9, 0.2, 0.8]],
  velamenAlbedo: [0.02, 0.7],
  staminateAlbedo: [0.01, 0.85],
  tuberAlbedo: [0.02, 0.7],
  stolonAlbedo: [0.02, 0.7],
  senescentAlbedo: [0.02, 0.6],
  bractAlbedo: [0.01, 0.85],
  stalkAlbedo: [0.01, 0.2, [0.45, 0.9, 0.2, 0.8]],
  spikeletAlbedo: [0.02, 0.6],
  spikeletRipeAlbedo: [0.02, 0.6],
  petalAlbedo: [0.01, 0.85],
  petalTipAlbedo: [0.01, 0.85],
  innerWhorlAlbedo: [0.01, 0.85],
  spatheAlbedo: [0.01, 0.85],
  spatheTipAlbedo: [0.01, 0.85],
  fruitPappusAlbedo: [0.02, 0.85],
  fruitSeedAlbedo: [0.02, 0.85],
  openFloretAlbedo: [0.01, 0.85],
  labellumAlbedo: [0.01, 0.85],
  calyxAlbedo: [0.01, 0.85],
  floralCenterAlbedo: [0.01, 0.85],
  discAlbedo: [0.01, 0.85],
  rayAlbedo: [0.01, 0.85],
  leafTransmittance: [0, 0.5],
  reproTransmittance: [0, 0.6],
  fruitImmatureAlbedo: [0.01, 0.2, [0.45, 0.9, 0.2, 0.8]],
  fruitMatureAlbedo: [0.01, 0.8],
  fruitBlushAlbedo: [0.01, 0.8],
  fruitLenticelAlbedo: [0.01, 0.8],
  fruitRussetAlbedo: [0.01, 0.8],
  fruitNettingAlbedo: [0.01, 0.8],
  petalVeinAlbedo: [0.01, 0.85],
  petalEyeAlbedo: [0.01, 0.85],
  petalSpotAlbedo: [0.01, 0.85],
  abaxialAlbedo: [0.01, 0.5],
  leafSpringAlbedo: [0.01, 0.2, [0.45, 0.9, 0.2, 0.8]],
  leafSummerAlbedo: [0.01, 0.2, [0.45, 0.9, 0.2, 0.8]],
  leafAutumnAlbedo: [0.01, 0.65],
  variegationAlbedo: [0.02, 0.8],
  sheathAlbedo: [0.02, 0.6],
  stipeAlbedo: [0.02, 0.6],
  midribAlbedo: [0.01, 0.4],
  juvenileAlbedo: [0.01, 0.4],
  submergedAlbedo: [0.01, 0.4],
  antherAlbedo: [0.01, 0.85],
  filamentAlbedo: [0.01, 0.85],
  mossAlbedo: [0.02, 0.25],
  reproHairAlbedo: [0.02, 0.8],
  budAlbedo: [0.01, 0.6],
  leafScarAlbedo: [0.05, 0.7],
  lichenAlbedo: [0.05, 0.6],
  petioleAlbedo: [0.01, 0.6],
  spineAlbedo: [0.02, 0.8],
  centralSpineAlbedo: [0.02, 0.8],
  areoleAlbedo: [0.02, 0.8],
  armatureAlbedo: [0.02, 0.8],
};
// A linear colour as the core takes it for this key: a green with @chroma moved onto the
// measured shares (at the same luminance), each channel into the range, to 4 decimals (inward)
function holdColour(key, rgb) {
  const [low, high, chroma] = COLOUR_RANGES[key] || [0, 1];
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  // each channel into the range first: what is a green is decided on the colour as held
  let [r, g, b] = rgb.map((x) => clamp(Math.round(x * 1e4) / 1e4, low, high));
  if (!(chroma && g > 0 && g >= r && g >= b)) return [r, g, b];
  const [redLow, redHigh, blueLow, blueHigh] = chroma;
  const redShare = clamp(r / g, redLow, redHigh), blueShare = clamp(b / g, blueLow, blueHigh);
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  g = Math.round(clamp(luminance / (0.2126 * redShare + 0.7152 + 0.0722 * blueShare), low / Math.min(redHigh, blueHigh), high) * 1e4) / 1e4;
  const inward = (x, a, b) => clamp(Math.round(x * 1e4) / 1e4, Math.ceil(a * 1e4 - 1e-6) / 1e4, Math.floor(b * 1e4 + 1e-6) / 1e4);
  return [inward(redShare * g, Math.max(low, redLow * g), Math.min(high, redHigh * g)), g, inward(blueShare * g, Math.max(low, blueLow * g), Math.min(high, blueHigh * g))];
}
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
    case 'c': {
      if (v === null) return null;
      return holdColour(row.flat, hexToRgb(v));
    }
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
    case 'l': if (!Array.isArray(v)) throw new Error(where + ': not an array: ' + JSON.stringify(v)); return v;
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
  'flower.corollaCup01': 'renamed flower.corollaCup in API 24 (its range is 0 .. 1.5)',
  'environment.lightAzimuthDeg': 'moved in API 40 to environment.lights[0].azimuthDeg (a Distant Fixed light)',
  'environment.lightElevationDeg': 'moved in API 40 to environment.lights[0].elevationDeg (a Distant Fixed light)'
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

globalThis.VerdantParams = { DEFAULTS, DEFAULT_PARAMS, VIEW_ONLY, LATERAL, orderSettings, PARAM_ENUMS: ENUMS, paramsToFlat, flatToParams, mergeParams, hexToRgb, rgbToHex, COLOUR_RANGES, holdColour };
})();

const exported = globalThis.VerdantParams;
export const DEFAULTS = exported.DEFAULTS;
export const DEFAULT_PARAMS = exported.DEFAULT_PARAMS;
export const VIEW_ONLY = exported.VIEW_ONLY;
export const PARAM_ENUMS = exported.PARAM_ENUMS;
export const paramsToFlat = exported.paramsToFlat;
export const flatToParams = exported.flatToParams;
export const mergeParams = exported.mergeParams;
export const orderSettings = exported.orderSettings;
export const hexToRgb = exported.hexToRgb;
export const rgbToHex = exported.rgbToHex;
export const COLOUR_RANGES = exported.COLOUR_RANGES;
export const holdColour = exported.holdColour;
