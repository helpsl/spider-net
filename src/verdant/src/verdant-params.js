// Verdant's src/verdant-params.js, copied from https://helpsl.github.io/Verdant/ by scripts/update-verdant.ts.
// Don't edit this file: change Verdant, then rerun the script. Fetched 2026-12-03.
// Verdant's parameters as nested structs (api/plant-params.d.ts; the C API's names,
// docs/PLAN.md §4.5) and the prototype generator's own flat parameters (DEFAULTS' keys,
// perOrder): one table, both ways. The page, the worker, the presets and every host use
// the structs; only generatePlant() sees the flat form.
//
// Orders: params.orders[k] holds order k's values and is inherited by the orders above
// (a sparse array: an order may be null or set only some fields). orders[0] is the flat
// form's own values; orders[k >= 1] is perOrder[k]. A lateral's gravitropism left unset
// is derived from order 0's (as the generator does), so it is not copied up. Fields the
// generator reads for the whole plant may be set on orders[0] only.
//
// Values are the flat form's, except: enums are PascalCase names ('branching_axes' <->
// 'BranchingAxes'), colours linear RGB [r, g, b] (0..1; the flat form's '#rrggbb' is
// sRGB), and bearsLeaves is 'Auto' | 'No' | 'Yes' (null, false, true).
// Reads the core only through globalThis.VerdantCore (a script of its own after it).
'use strict';

(() => {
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
  ['meristemLayout', 'habit.meristemLayout', 'e:VerdantMeristemLayout'],
  ['stemCount', 'habit.basalStemCount', 'n'],
  ['crownRadius', 'habit.basalCrownRadiusM', 'n'],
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
  ['caudexPeak', 'wood.caudexPeakHeight01', 'n'],
  ['buttressCount', 'wood.buttressFlangeCount', 'n'],
  ['buttressReach', 'wood.buttressReachRatio', 'n'],
  ['ribCount', 'wood.ribCount', 'n'],
  ['ribDepth', 'wood.ribDepthRatio', 'n'],
  ['internodeConstriction', 'wood.internodeConstriction01', 'n'],
  ['nodalRingBulge', 'wood.nodalRingBulgeRatio', 'n'],
  ['junctionBlend', 'wood.junctionWeld', 'n'],
  ['branchCollar', 'wood.branchCollar01', 'n'],
  ['jointConstriction', 'wood.jointConstriction01', 'n'],
  ['radiusSmoothing', 'wood.junctionRadiusSmoothing', 'n'],
  ['barkColor', 'wood.barkColor', 'c'],
  ['deadBarkColor', 'wood.deadBarkColor', 'c'],
  ['stemGreenColor', 'wood.greenStemColor', 'c'],
  ['aerialRootDensity', 'roots.aerialRootDensity', 'n'],
  ['aerialRootSpread', 'roots.aerialRootSpread01', 'n'],
  ['velamenColor', 'roots.velamenColor', 'c'],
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
  ['peduncleGrav', 'inflorescence.peduncleGravitropism', 'n'],
  ['whorlTiers', 'inflorescence.tierCount', 'n'],
  ['unitsPerTier', 'inflorescence.unitsPerTier', 'n'],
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
  ['corollaCup', 'flower.corollaCup01', 'n'],
  ['corollaTubeWidth', 'flower.corollaTubeWidthRatio', 'n'],
  ['floralSymmetry', 'flower.symmetry', 'e:VerdantFloralSymmetry'],
  ['labellumScale', 'flower.labellumRatio', 'n'],
  ['petalApexShape', 'flower.petalApexRoundness01', 'n'],
  ['petalCurl', 'flower.petalCurl01', 'n'],
  ['rayCount', 'flower.rayFloretCount', 'n'],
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
  ['crossSectionMode', 'orders.crossSection', 'e:VerdantCrossSection'],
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
  ['areoleColor', 'orders.spines.areoleColor', 'c'],];

// enum members (api/plant-params.d.ts)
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
  VerdantSubterraneanOrgan: ['None', 'Taproot'],
  VerdantSupportKind: ['None', 'Stake', 'Trellis', 'Mesh', 'Pergola', 'Pillar', 'Wall', 'Pod'],
  VerdantTerminalOrgan: ['None', 'BractBud', 'VegetativeCrown'],
};

// Page state, not parameters of the plant: presets carry the camera's framing as `view`
const VIEW_KEYS = { camDist: 'distanceM', camTargetY: 'targetHeightM' };
const PAGE_KEYS = ['debugMode', 'showCollider'];

const paramRows = new Map(PARAM_TABLE.map(([flat, path, kindName, wide]) => [flat, { flat, path, kind: kindName.split(':')[0], members: ENUMS[kindName.split(':')[1]], wide: wide === 'plant',
  order: path.startsWith('orders.'), parts: (path.startsWith('orders.') ? path.slice(7) : path).split('.') }]));
const rowByPath = new Map([...paramRows.values()].map((r) => [(r.order ? 'orders.' : '') + r.parts.join('.'), r]));

// ---- values ----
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

// ---- struct paths ----
function setPath(obj, parts, v) {
  let o = obj;
  for (let i = 0; i < parts.length - 1; i++) o = o[parts[i]] || (o[parts[i]] = {});
  o[parts[parts.length - 1]] = v;
}
const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
// every leaf of a struct (an order's, or the plant's without orders and view): [path, value]
function leaves(obj, prefix, out) {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined) continue;
    const p = prefix ? prefix + '.' + k : k;
    if (isPlainObject(v)) leaves(v, p, out); else out.push([p, v]);
  }
  return out;
}

// ---- flat -> struct ----
// The flat form (DEFAULTS' keys; a preset's subset) as the struct form (sparse likewise).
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
  // perOrder[0] set a lateral rule's key for every order: order 1 holds it explicitly
  // (left unset there, a lateral derives its own from order 0's)
  // perOrder[0] set a lateral rule's key for every order: unless perOrder[1] sets it, order
  // 1 holds it explicitly (left unset there, a lateral derives its own from order 0's)
  const o0 = po[0] || {}, o1 = po[1] || {};
  for (const key of Object.keys(globalThis.VerdantCore.LATERAL)) {
    if (key in o0 && !(key in o1)) { const row = paramRows.get(key); setPath(order(1), row.parts, toStructValue(row, o0[key])); }
  }
  if (orders.length) {
    for (let k = 0; k < orders.length; k++) if (!orders[k]) orders[k] = null;
    p.orders = orders;
  }
  return p;
}

// ---- struct -> flat ----
// The struct form (complete, or sparse: then the flat form is sparse too) as the flat form
// generatePlant() reads. Throws on an unknown field, a value of the wrong kind, or a
// plant-wide field set on an order above 0.
// fields an older API had, with what replaced them (still refused: an old saved plant
// names what to set instead)
const REMOVED_PATHS = {
  'growth.phenologyStage01': 'the plant is drawn at environment.season01, with its own dates: growth.bloomTimeYears, floweringTimeYears, ripeTimeYears, fruitFallTimeYears'
};
function paramsToFlat(params) {
  if (!isPlainObject(params)) throw new Error('parameters: not an object');
  const flat = {};
  for (const [path, v] of leaves(params, '', [])) {
    if (path.startsWith('orders') || path.startsWith('view.')) continue;
    const row = rowByPath.get(path);
    if (!row && REMOVED_PATHS[path]) throw new Error(path + ': removed in API 5 (' + REMOVED_PATHS[path] + ')');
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

// ---- merging a request onto the defaults ----
// Plain objects merge field by field; arrays (colours) and values replace; orders merge
// index by index with orders[0] onto the defaults' orders[0] (the others are sparse).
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

// The defaults in struct form (the example presets: src/verdant-presets.js)
const DEFAULT_PARAMS = flatToParams(globalThis.VerdantCore.DEFAULTS);
delete DEFAULT_PARAMS.view;

Object.assign(globalThis.VerdantCore, { DEFAULT_PARAMS, PARAM_ENUMS: ENUMS, paramsToFlat, flatToParams, mergeParams, hexToRgb, rgbToHex });
})();
