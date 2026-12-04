// Verdant's src/verdant-presets.js, copied from Verdant f8316e5 (feature/cmake-native-build) by scripts/update-verdant.ts.
// Don't edit this file: change Verdant, then rerun the script. Copied 2026-12-04.
// Verdant's example presets: parameter sets, nothing more (docs/PLAN.md §7.0), written as
// struct paths (api/plant-params.d.ts; fromPaths builds the structs) in the order and with
// the notes they were tuned with. Colours are written '#rrggbb' (sRGB, as a colour picker
// shows them): rgb() turns them into the structs' linear RGB. Each preset holds only what
// differs from the defaults (DEFAULT_PARAMS); orders[k] values hold for order k and the
// orders above it.
'use strict';

// a colour as written here ('#rrggbb', sRGB) in the structs' linear RGB
const rgb = (hex) => globalThis.VerdantParams.hexToRgb(hex);

// {'environment.gravityMps2': 0, 'orders[1].leaf.sizeM': 0.2, ...} as nested structs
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
    'habit.clusterMaxSizeRatio': 0.1,   // twig clusters where they pay (swept 2026-12-01)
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
    'habit.clusterMaxSizeRatio': 0.06,   // twig clusters where they pay (swept 2026-12-01)
    'fruit.variantCount': 3, 'fruit.asymmetry01': 0.25,
    // a 25-year Norway spruce: 10.5 m, crown 5.6 m, trunk 19 cm
    'inflorescence.maxCount': 150,   // a cone crop in the top of the crown
    'flower.petalLengthM': 0.038,   // (the length it had from the fruit's size)
    'material.woodRoughness01': 0.9, 'material.leafRoughness01': 0.45, 'material.leafTranslucency01': 0.1, 'material.leafTwoSided': false, 'material.reproductiveRoughness01': 0.85, 'material.reproductiveTranslucency01': 0,   // needles are closed solids; woody cones
    'fruit.densityKgPerM3': 450,   // ripe cones, dry and open
    'seed': 71302, 'growth.yearsToMaturity': 25, 'growth.foliageSeasons': 7, 'orders[0].branchingHabit': 'Monopodial', 'orders[0].phyllotaxis': 'Whorled', 'orders[0].apicalDominance01': 0.92, 'orderCount': 5, 'orders[0].acrotony01': 0,
    'orders[0].tropism.gravitropism': -0.55, 'orders[0].tropism.selfWeightSag': 0.45, 'orders[0].tropism.phototropism': 0.25, 'orders[0].leaf.leafDensity': 1.65,
    'orders[0].leaf.abscission01': 0.0, 'environment.season01': 0.5, 'orders[0].lengthM': 10.5, 'orders[0].radiusScaleM': 0.30, 'orders[0].insertionAngleDeg': 78, 'orders[0].bifurcationProb01': 0.08,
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
    'orders[0].leaf.leafDensity': 1.55, 'orders[0].lengthM': 8, 'orders[0].radiusScaleM': 0.42, 'orders[0].insertionAngleDeg': 48, 'orders[0].bifurcationProb01': 0.48,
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
    'habit.clusterMaxSizeRatio': 0.15,   // twig clusters where they pay (swept 2026-12-01)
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
    'orders[0].leaf.petioleLengthRatio': 0.26, 'orders[0].leaf.pinnaPairCount': 26, 'orders[0].leaf.pinnaLengthRatio': 0.17, 'orders[0].leaf.laminaAspect': 0.085,
    'orders[0].leaf.marginSerration01': 0.45, 'orders[0].leaf.pinnaAngleDeg': 78, 'orders[0].leaf.pinnaApexSweepDeg': 30, 'orders[0].leaf.pinnaDroopDeg': 8,
    'orders[0].leaf.bladeArch': 0.55, 'orders[0].leaf.rachisRadiusRatio': 0.0035,
    // A crown of mixed ages: croziers in the centre, a few dead fronds outside
    'rosette.emergingLeaves01': 0.14, 'orders[0].leaf.circinateCoil': 7, 'rosette.deadLeaves01': 0.1,
  }),
  palm: fromPaths({
    'flower.variantCount': 3, 'flower.petalJitter01': 0.2, 'fruit.variantCount': 3, 'fruit.asymmetry01': 0.3,
    'flower.petalLengthM': 0.009,   // small flowers, about 1.5 cm
    'material.leafCuticleGloss01': 0.3, 'material.woodRoughness01': 0.8, 'material.leafRoughness01': 0.4, 'material.leafTranslucency01': 0.3, 'material.reproductiveRoughness01': 0.6, 'material.reproductiveTranslucency01': 0,   // waxy fronds
    'fruit.densityKgPerM3': 400,   // husked coconuts float
    'seed': 88412, 'habit.meristemLayout': 'ApicalRosette', 'orders[0].branchingHabit': 'Monopodial', 'orders[0].apicalDominance01': 1.0, 'orderCount': 1, 'wood.pipeModel': 'Tips',
    'orders[0].tropism.gravitropism': -0.45, 'orders[0].tropism.selfWeightSag': 0.32, 'orders[0].tropism.phototropism': 0.4, 'orders[0].leaf.complexity': 'Pinnate', 'orders[0].leaf.laminaAspect': 0.05,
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
    'flower.variantCount': 3, 'flower.petalJitter01': 0.25, 'fruit.variantCount': 3, 'fruit.asymmetry01': 0.3,
    'fruit.setFraction01': 0.6,   // about 60% of the flowers set fruit
    'flower.petalLengthM': 0.032,   // flowers about 7 cm across
    'material.woodRoughness01': 0.5, 'material.leafRoughness01': 0.6, 'material.leafTranslucency01': 0.05, 'material.reproductiveTranslucency01': 0.4,   // a waxy green stem
    'fruit.densityKgPerM3': 950,   // fleshy fruit
    'seed': 99, 'orders[0].branchingHabit': 'Monopodial', 'orders[0].apicalDominance01': 0.72, 'orderCount': 2, 'orders[0].acrotony01': 0.42, 'wood.pipeModelExponent': 3.0, 'wood.pipeModel': 'Tips',
    'orders[0].crossSection': 'Ribbed', 'wood.ribCount': 10, 'wood.ribDepthRatio': 0.22, 'orders[0].stemChlorophyll01': 0.92,
    'orders[0].tropism.gravitropism': -0.95, 'orders[0].tropism.selfWeightSag': 0.02, 'orders[0].tropism.phototropism': 0.12, 'orders[0].tropism.autotropism01': 0.12, 'orders[0].leaf.complexity': 'SpineCluster',
    'orders[0].leaf.leafDensity': 1.1, 'orders[0].leaf.abscission01': 0.0, 'orders[0].lengthM': 3.6, 'orders[0].radiusScaleM': 0.16, 'orders[0].insertionAngleDeg': 88,
    'orders[0].bifurcationProb01': 0.0, 'orders[0].leaf.sizeM': 0.035, 'view.distanceM': 7.4, 'view.targetHeightM': 1.9,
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
    'flower.petalLengthM': 0.07425,   // (the length it had from the fruit's size)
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
    'flower.variantCount': 3, 'flower.petalJitter01': 0.35,
    'fruit.setFraction01': 0.9,   // nearly all set seed
    'fruit.radiusM': 0.004, 'fruit.elongation': 1.5,   // real fruit size
    'flower.petalLengthM': 0.008,   // flower heads about 1.3 cm
    'material.leafRoughness01': 0.45, 'material.leafTranslucency01': 0.5,   // thin, watery leaves
    'fruit.densityKgPerM3': 150,   // dry seed heads
    'seed': 44128, 'habit.meristemLayout': 'BasalRosette', 'habit.basalCrownRadiusM': 0.03, 'orders[0].tropism.gravitropism': -0.2, 'orders[0].tropism.selfWeightSag': 0.08,
    'orders[0].leaf.complexity': 'Simple', 'orders[0].leaf.laminaAspect': 0.98, 'orders[0].leaf.laminaPeakPos01': 0.78, 'orders[0].leaf.petioleLengthRatio': 0.03,
    'orders[0].leaf.bladeArch': 0.35, 'orders[0].leaf.bladeVFoldDeg': 8, 'orders[0].leaf.laminaCamber': 0.85, 'orders[0].leaf.marginRuffle01': 0.5, 'orders[0].leaf.marginRuffleWaves': 9, 'orders[0].leaf.laminaApexRoundness01': 0.7, 'orders[0].leaf.laminaBaseRoundness01': 0.8, 'rosette.heading01': 0.90,
    'orders[0].leaf.leafDensity': 1.65, 'orders[0].leaf.abscission01': 0.0, 'environment.season01': 0.15, 'orders[0].leaf.normalUpBias01': 0.45, 'orders[0].leaf.sizeM': 0.17,
    'inflorescence.layout': 'Raceme', 'growth.bloomTimeYears': 0.4, 'growth.floweringTimeYears': 0.04, 'growth.ripeTimeYears': 0.5, 'view.distanceM': 0.75, 'view.targetHeightM': 0.1,
  }),
  cabbage: fromPaths({
    'material.leafGlaucousness01': 0.75, 'material.leafRoughness01': 0.35, 'material.leafTranslucency01': 0.25,   // smooth waxy leaves
    // A closed head of overlapping leaves inside a ring of broad, waxy, blue-green
    // wrapper leaves cupped upward (Brassica oleracea var. capitata)
    'seed': 52719, 'habit.meristemLayout': 'BasalRosette', 'habit.basalCrownRadiusM': 0.03, 'orders[0].tropism.gravitropism': -0.2, 'orders[0].tropism.selfWeightSag': 0.05,
    'orders[0].leaf.complexity': 'Simple', 'orders[0].leaf.laminaAspect': 1.0, 'orders[0].leaf.laminaPeakPos01': 0.6, 'orders[0].leaf.petioleLengthRatio': 0.04, 'orders[0].leaf.laminaBaseRoundness01': 0.6,
    'orders[0].leaf.bladeArch': 0.3, 'orders[0].leaf.bladeVFoldDeg': 4, 'orders[0].leaf.laminaCamber': 0.5, 'orders[0].leaf.marginRuffle01': 0.18, 'orders[0].leaf.marginRuffleWaves': 7, 'orders[0].leaf.laminaApexRoundness01': 0.85,
    'orders[0].leaf.springColor': rgb('#4f8268'), 'orders[0].leaf.summerColor': rgb('#47785f'), 'orders[0].leaf.abaxialColor': rgb('#8fb09c'),
    'orders[0].leaf.leafDensity': 1.3, 'orders[0].leaf.abscission01': 0.0, 'environment.season01': 0.3, 'orders[0].leaf.normalUpBias01': 0.5, 'orders[0].leaf.sizeM': 0.34,
    'rosette.headLeaves01': 0.55, 'rosette.headElongation': 0.85, 'rosette.headWrapDeg': 160, 'rosette.headPeel': 0.4, 'rosette.headBlanch01': 0.35,
    'rosette.innerLeafAngleDeg': 55, 'rosette.outerLeafAngleDeg': 82,   // wrappers cupped round a round head
    'inflorescence.layout': 'None', 'view.distanceM': 1.1, 'view.targetHeightM': 0.14,
  }),
  chilli: fromPaths({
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
    'orders[0].lengthM': 0.55, 'orders[0].radiusScaleM': 0.016, 'orders[0].insertionAngleDeg': 44, 'orders[0].bifurcationProb01': 0.78,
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
    'flower.petalLengthM': 0.0528,   // (the length it had from the fruit's size)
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
    'orders[0].leaf.laminaBaseRoundness01': 0.8, 'orders[0].leaf.laminaApexRoundness01': 0.3, 'orders[0].leaf.petioleLengthRatio': 0.45, 'orders[0].leaf.normalUpBias01': 0.85,
    'orders[0].leaf.bladeArch': 0.15, 'orders[0].leaf.leafDensity': 0.90, 'orders[0].leaf.abscission01': 0.1, 'environment.season01': 0.58, 'orders[0].leaf.droopDeg': 35,   // stalks lean out, blades open over the vines
    'orders[0].lengthM': 2.9, 'orders[0].radiusScaleM': 0.032, 'orders[0].insertionAngleDeg': 52, 'orders[0].bifurcationProb01': 0.30, 'orders[0].leaf.sizeM': 0.45,
    'inflorescence.layout': 'Solitary', 'inflorescence.position': 'Axillary', 'growth.bloomTimeYears': 0.35, 'growth.floweringTimeYears': 0.04, 'growth.ripeTimeYears': 0.62, 'inflorescence.peduncleLengthM': 0.16,
    'inflorescence.peduncleGravitropism': 0.65, 'fruit.radiusM': 0.15, 'inflorescence.maxCount': 30, 'fruit.elongation': 1.0, 'fruit.distalTaper01': 0.0,   // a few large fruit
    'fruit.polarIndent01': 0.2, 'fruit.ribCount': 12, 'fruit.ribDepth01': 0.14, 'fruit.gravitropism': 0.85,
    'fruit.immatureColor': rgb('#2e6620'), 'fruit.matureColor': rgb('#e86a12'), 'view.distanceM': 5.2, 'view.targetHeightM': 0.65,
  }),
  grape: fromPaths({
    'orders[0].leaf.outlineJitter01': 0.35, 'flower.variantCount': 3, 'flower.petalJitter01': 0.2, 'fruit.variantCount': 3, 'fruit.asymmetry01': 0.25,
    'inflorescence.maxCount': 10, 'fruit.setFraction01': 0.4,   // ten bunches, about 40% of the flowers set berries
    'flower.petalLengthM': 0.005,   // tiny flowers, under 1 cm
    'material.reproductiveBloom01': 0.7, 'material.leafRoughness01': 0.6, 'material.reproductiveRoughness01': 0.45, 'material.reproductiveTranslucency01': 0.35,   // grapes let light through
    'fruit.densityKgPerM3': 1080,   // grapes sink
    'growth.leafOutTimeYears': 0.15,   // vines break bud late
    'wood.disusedPipesPerYear': 0.1, 'wood.woodAreaPerLeafArea': 0.00005, 'orders[0].tipRadiusRatio': 0.02,   // a liana: little wood per leaf, about a 5 cm trunk
    'seed': 81409, 'growth.yearsToMaturity': 6, 'growth.foliageSeasons': 1, 'orders[0].shortShoots.share01': 0, 'orders[0].climbing.mode': 'Tied', 'orders[0].climbing.thigmotropism': 1.35,
    // trained on a wire trellis: two posts 3 m apart, wires from 0.8 m to 1.9 m
    'environment.support.kind': 'Trellis', 'environment.support.offsetM': 0.04, 'environment.support.spanM': 3.0, 'environment.support.heightM': 1.9, 'environment.support.lowestWireM': 0.8, 'environment.support.wireSpacingM': 0.35, 'environment.support.postRadiusM': 0.04,
    'orders[0].phyllotaxis': 'Distichous', 'orders[0].apicalDominance01': 0.38, 'orderCount': 4, 'habit.basalSpreadAngleDeg': 14,
    // a trunk to the wires, arms (cordons) bending onto them and running along to the
    // posts (bendLimit 2: the default 0.28 is too stiff to turn onto a wire), shoots
    // rising from the arms through the wires; sympodial shoots zig-zag at each node
    // the trunk is headed at the cordon wire: its apex forks there into two level arms
    'orders[0].branchingStart01': 0.75, 'orders[0].tropism.gravitropism': -0.5, 'orders[0].branchingHabit': 'Dichotomous', 'orders[0].bifurcationProb01': 2.7, 'orders[0].forkAngleDeg': 88,
    'orders[1].branchingHabit': 'Monopodial', 'orders[1].bifurcationProb01': 0.6, 'orders[1].forkAngleDeg': null, 'orders[1].branchingStart01': 0.08, 'orders[1].nodeDeflectionDeg': 6, 'orders[1].insertionAngleDeg': 85, 'orders[1].lengthRatio': 1.1, 'orders[1].tropism.gravitropism': 0, 'orders[1].tropism.phototropism': 0.05, 'orders[1].climbing.thigmotropism': 4, 'orders[1].tropism.bendLimit': 2, 'orders[1].budBreakProb01': 0.9, 'orders[1].internodeLengthM': 0.1, 'orders[1].spaceCompetition': 0,
    // shoots rise from the arms (strongly upright while young) and are tied in to the
    // wires above as they cross them
    'orders[2].nodeDeflectionDeg': 14, 'orders[2].lengthRatio': 0.5, 'orders[2].insertionAngleDeg': 70, 'orders[2].tropism.gravitropism': -4, 'orders[2].climbing.thigmotropism': 0.3, 'orders[2].tropism.bendLimit': 3, 'orders[2].internodeLengthM': 0.08, 'orders[2].budBreakProb01': 0.4,
    'orders[3].insertionAngleDeg': 40, 'orders[3].tropism.gravitropism': -0.5, 'orders[3].tropism.bendLimit': 0.6,
    'orders[0].climbing.tendrilProb01': 0.6, 'orders[0].climbing.tendrilLengthRatio': 0.5, 'orders[0].climbing.tendrilCoilTurns': 3,   // leaf-opposed tendrils
    'orders[0].acrotony01': 0.28, 'orders[0].shadeTolerance01': 0.60, 'orders[0].stemChlorophyll01': 0.24, 'orders[0].tropism.selfWeightSag': 0.42,
    // Simple leaves, palmately lobed with a heart-shaped base and toothed margin
    'orders[0].tropism.phototropism': 0.45, 'orders[0].torsionDegPerM': 14, 'orders[0].leaf.complexity': 'Simple', 'orders[0].leaf.marginLobeCount': 2, 'orders[0].leaf.marginLobeDepth01': 0.45, 'orders[0].leaf.laminaAspect': 1.0,
    'orders[0].leaf.laminaPeakPos01': 0.45, 'orders[0].leaf.laminaBaseRoundness01': 0.8, 'orders[0].leaf.marginToothCount': 14,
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
    'flower.variantCount': 3, 'flower.petalJitter01': 0.25, 'fruit.variantCount': 3, 'fruit.asymmetry01': 0.3,
    'fruit.setFraction01': 0.3,   // few flowers set capsules
    'material.leafGlaucousness01': 0.3, 'material.leafRoughness01': 0.45, 'material.leafTranslucency01': 0.15,   // succulent leaves
    'fruit.densityKgPerM3': 300,   // dry capsules
    'seed': 55213, 'habit.meristemLayout': 'BasalRosette', 'habit.basalCrownRadiusM': 0.05, 'orders[0].tropism.gravitropism': -0.7, 'orders[0].tropism.selfWeightSag': 0.08,   // leaves held up
    'orders[0].leaf.complexity': 'Simple', 'orders[0].leaf.laminaAspect': 0.24, 'orders[0].leaf.laminaPeakPos01': 0.22, 'orders[0].leaf.petioleLengthRatio': 0.0,
    'orders[0].leaf.laminaThicknessM': 0.06, 'orders[0].leaf.laminaCamber': 0.26, 'orders[0].leaf.marginSerration01': 0.1, 'orders[0].leaf.marginToothCount': 22, 'orders[0].leaf.bladeArch': 0.12, 'orders[0].leaf.variegation01': 0.25,   // fleshy, pale-flecked
    'orders[0].leaf.bladeVFoldDeg': 14, 'orders[0].leaf.leafDensity': 0.95, 'orders[0].leaf.abscission01': 0.0, 'environment.season01': 0.88, 'orders[0].leaf.normalUpBias01': 0.35,
    'orders[0].leaf.abaxialColor': rgb('#5f8c63'), 'orders[0].leaf.sizeM': 0.5,
    'inflorescence.layout': 'Raceme', 'growth.bloomTimeYears': 0.85, 'growth.floweringTimeYears': 0.1, 'growth.ripeTimeYears': 1, 'inflorescence.peduncleLengthM': 0.42, 'inflorescence.peduncleGravitropism': -0.92,
    'flower.corollaFusion01': 1, 'flower.corollaTubeWidthRatio': 0.4, 'flower.corollaCup01': 1.5, 'flower.petalCount': 6, 'flower.petalColor': rgb('#f97316'),   // narrow tubes, lobes barely open
    'fruit.radiusM': 0.006, 'fruit.elongation': 2,   // capsules 2.4 x 1.2 cm
    'flower.petalLengthM': 0.025,   // tubular flowers about 2.5 cm
    'inflorescence.tierCount': 9, 'fruit.gravitropism': 0.95,   // a dense raceme of hanging tubular flowers
    'view.distanceM': 1.9, 'view.targetHeightM': 0.38,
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
    'habit.clusterMaxSizeRatio': 0.15,   // twig clusters where they pay (swept 2026-12-01)
    'orders[0].leaf.outlineJitter01': 0.3,
    // a 60-year baobab (Adansonia digitata): 13 m, a 2.5 m barrel trunk forking at 6.5 m
    // into a few thick limbs that spread near level, crown 16 m (retuned 2026-12-02: it
    // read as a broadleaf on a swollen base: a tapering trunk, long thin limbs)
    'material.woodRoughness01': 0.6,   // smooth bark
    'seed': 48201, 'growth.yearsToMaturity': 60, 'growth.foliageSeasons': 1, 'orders[0].shortShoots.share01': 0.2, 'orders[0].branchingHabit': 'Sympodial', 'orders[0].apicalDominance01': 0.18, 'orderCount': 5, 'maxAxes': 6000, 'orders[0].acrotony01': 0.88,
    // the barrel: wood for its leaves (woodAreaPerLeafArea, pipe exponent 2) with little
    // of it disused (the old trunk would outgrow its limbs, ending in a stump), a swelling
    // low on it, a flared, fluted foot
    'wood.woodAreaPerLeafArea': 0.0009, 'wood.pipeModelExponent': 2.0, 'wood.disusedPipesPerYear': 0.12, 'wood.junctionRadiusSmoothing': 3,
    'wood.caudexSwelling': 0.9, 'wood.caudexPeakHeight01': 0.3, 'wood.rootFlareRatio': 1.25, 'wood.buttressFlangeCount': 6, 'wood.buttressReachRatio': 0.18,
    // the trunk stands straight (no lean to the light or the wind) and forks at its top
    // into three limbs, wide apart
    'orders[0].dieback01': 0.16, 'orders[0].tropism.gravitropism': -0.6, 'orders[0].tropism.autotropism01': 0.6, 'orders[0].tropism.selfWeightSag': 0.18, 'orders[0].tropism.phototropism': 0.05,
    'orders[0].lengthM': 8, 'orders[0].radiusScaleM': 0.68, 'orders[0].insertionAngleDeg': 58,
    'orders[0].bifurcationProb01': 1.0, 'orders[0].forkShootCount': 3, 'orders[0].forkAngleDeg': 62, 'orders[0].forkLengthRatioMin': 0.6, 'orders[0].forkLengthRatioMax': 0.75,
    // digitate leaves: seven narrow leaflets, a sparse wet-season crown
    'orders[0].leaf.complexity': 'Palmate', 'orders[0].leaf.pinnaPairCount': 7, 'orders[0].leaf.laminaAspect': 0.38, 'orders[0].leaf.palmateHalfSpreadDeg': 80,
    'orders[0].leaf.sizeM': 0.26, 'orders[0].leaf.leafDensity': 1.1,
    'environment.season01': 0.44,
    'orders[0].branchingStart01': 0.72, 'orders[0].earlyShootStart01': 0.72,
    // limbs: out near level, sagging a little and crooked, wind-flagged; their shoots rise
    'orders[1].branchingStart01': 0.1, 'orders[1].lengthRatio': 0.6, 'orders[1].insertionAngleDeg': 85, 'orders[1].budBreakProb01': 0.6, 'orders[1].nodeDeflectionDeg': 16,
    'orders[1].tropism.gravitropism': 0.12, 'orders[1].tropism.selfWeightSag': 0.3, 'orders[1].tropism.phototropism': 0.25, 'orders[1].tropism.autotropism01': 0.15, 'orders[1].windFlagging01': 0.22,
    'orders[1].bifurcationProb01': 0.55, 'orders[1].forkShootCount': null, 'orders[1].forkAngleDeg': null,
    'orders[2].lengthRatio': 0.5, 'orders[2].internodeLengthM': 0.1, 'orders[2].budBreakProb01': 0.35, 'orders[2].insertionAngleDeg': 60, 'orders[2].tropism.gravitropism': -0.1,
    'orders[3].lengthRatio': 0.45, 'orders[3].internodeLengthM': 0.06, 'orders[3].budBreakProb01': 0.5,
    'orders[4].lengthRatio': 0.4, 'orders[4].internodeLengthM': 0.04,
    'view.distanceM': 21, 'view.targetHeightM': 6.2,
  }),
  banyan: fromPaths({
    'habit.clusterMaxSizeRatio': 0.15,   // twig clusters where they pay (swept 2026-12-01)
    'orders[0].leaf.outlineJitter01': 0.25,
    // a 30-year banyan: 15 m, crown 23 m
    'material.leafCuticleGloss01': 0.35, 'material.woodRoughness01': 0.7, 'material.leafRoughness01': 0.35, 'material.leafTranslucency01': 0.25,   // glossy fig leaves
    'wood.disusedPipesPerYear': 0.22,
    'seed': 67329, 'growth.yearsToMaturity': 30, 'growth.foliageSeasons': 2, 'orders[0].branchingHabit': 'Sympodial', 'orders[0].apicalDominance01': 0.18, 'orderCount': 5, 'orders[0].acrotony01': 0.56, 'wood.pipeModelExponent': 2.25,
    'wood.buttressFlangeCount': 7, 'wood.buttressReachRatio': 0.65, 'roots.aerialRootDensity': 0.88, 'orders[0].shadeTolerance01': 0.52,
    'orders[0].tropism.gravitropism': -0.16, 'orders[0].tropism.selfWeightSag': 0.34, 'orders[0].tropism.phototropism': 0.45, 'orders[0].leaf.complexity': 'Simple', 'orders[0].leaf.laminaAspect': 0.62,
    'orders[0].leaf.leafDensity': 1.15, 'orders[0].leaf.abscission01': 0.0, 'environment.season01': 0.28, 'orders[0].lengthM': 9.5, 'orders[0].radiusScaleM': 0.46,
    'orders[0].insertionAngleDeg': 64, 'orders[0].bifurcationProb01': 0.52,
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
    'habit.clusterMaxSizeRatio': 0.06,   // twig clusters where they pay (swept 2026-12-01)
    'material.woodRoughness01': 0.35, 'material.leafTranslucency01': 0.45,   // glossy culms
    'seed': 11842, 'orders[0].branchingHabit': 'Monopodial', 'orders[0].phyllotaxis': 'Distichous', 'orders[0].apicalDominance01': 0.94, 'orderCount': 3, 'wood.pipeModel': 'Tips',
    'habit.basalStemCount': 9, 'habit.basalCrownRadiusM': 0.6, 'habit.basalSpreadAngleDeg': 14, 'orders[0].acrotony01': 0.52, 'wood.pipeModelExponent': 2.15,   // culms lean out from the clump
    'orders[0].stemChlorophyll01': 0.75, 'wood.greenStemColor': rgb('#8c9e3a'), 'wood.barkColor': rgb('#b39a52'),   // yellow-green culms, golden with age nodalRingBulge: 0.30, internodeConstriction: 0.06,
    'orders[0].tropism.gravitropism': -0.78, 'orders[0].tropism.selfWeightSag': 0.30, 'orders[0].tropism.phototropism': 0.30, 'orders[0].leaf.laminaAspect': 0.15, 'orders[0].leaf.bladeArch': 0.45,
    'orders[0].leaf.leafDensity': 1.20, 'orders[0].leaf.abscission01': 0.0, 'environment.season01': 0.22, 'orders[0].lengthM': 5.6, 'orders[0].radiusScaleM': 0.056,
    'orders[0].insertionAngleDeg': 44, 'orders[0].bifurcationProb01': 0.05,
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
    'flower.variantCount': 3, 'flower.petalJitter01': 0.2,
    'flower.petalLengthM': 0.1452,   // (the length it had from the fruit's size)
    'material.leafGlaucousness01': 0.5, 'material.leafRoughness01': 0.7, 'material.leafTranslucency01': 0.2, 'material.reproductiveRoughness01': 0.6, 'material.reproductiveTranslucency01': 0.4,   // water-repellent leaves look matte
    'fruit.densityKgPerM3': 250,   // a spongy seed head
    // Emergent (buoyancy 0): round peltate blades, shallow bowls held above the water
    'seed': 93215, 'habit.meristemLayout': 'BasalRosette', 'environment.waterSurfaceHeightM': 1.05, 'orders[0].buoyancy': 0.0,
    'environment.fluidCurrent01': 0.12, 'habit.basalCrownRadiusM': 0.26, 'orders[0].leaf.complexity': 'Simple', 'orders[0].leaf.petioleInsertion01': 0.50,
    'orders[0].leaf.petioleLengthRatio': 0.6, 'orders[0].leaf.laminaAspect': 1.0, 'orders[0].leaf.laminaCamber': 0.5, 'orders[0].leaf.marginRuffle01': 0.16, 'orders[0].leaf.padSinusDeg': 0,   // entire, bowl-shaped pads
    'orders[0].leaf.leafDensity': 0.50, 'orders[0].leaf.abscission01': 0.0, 'environment.season01': 0.38, 'orders[0].leaf.normalUpBias01': 0.55, 'orders[0].leaf.sizeM': 1.48,
    'inflorescence.layout': 'Solitary', 'growth.bloomTimeYears': 0.38, 'growth.floweringTimeYears': 0.04, 'growth.ripeTimeYears': 0.5, 'inflorescence.peduncleGravitropism': -0.95,
    'flower.petalCount': 8, 'flower.corollaWhorlCount': 3, 'flower.petalColor': rgb('#f9a8d4'), 'fruit.radiusM': 0.045,
    'flower.corollaCup01': 0.8, 'fruit.gravitropism': -0.6, 'flower.petalApexRoundness01': 0.6, 'rosette.floatingLeaves01': 0.3,   // a cupped bloom facing up; some pads float
    'view.distanceM': 3.5, 'view.targetHeightM': 0.95,
  }),
  orchid: fromPaths({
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
  // ---- Habits added 2026-11-26: one preset per growth habit not covered above ----
  monstera: fromPaths({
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
    'habit.clusterMaxSizeRatio': 0.1,   // twig clusters where they pay (swept 2026-12-01)
    'orders[0].leaf.outlineJitter01': 0.35,
    'wood.woodAreaPerLeafArea': 0.00009, 'wood.pipeModelExponent': 2.4,   // a 40-year silver birch: 20 m, narrow crown 12 m, trunk 34 cm
    'material.woodRoughness01': 0.6, 'material.leafTranslucency01': 0.45,   // smooth papery bark
    // Silver birch: a slender white trunk, a narrow open crown, fine twigs hanging
    // from the outer limbs; small toothed triangular leaves
    'growth.leafOutTimeYears': 0.09,   // birch early
    'wood.disusedPipesPerYear': 0.01, 'growth.juvenileFoliage01': 0.4,
    'seed': 52811, 'growth.yearsToMaturity': 40, 'growth.foliageSeasons': 1, 'orders[0].branchingHabit': 'Monopodial', 'orders[0].apicalDominance01': 0.7, 'orderCount': 5, 'maxAxes': 8000,
    'orders[0].acrotony01': 0.5, 'orders[0].shadeTolerance01': 0.75, 'orders[0].tropism.gravitropism': -0.3, 'orders[0].tropism.selfWeightSag': 0.4, 'orders[0].tropism.phototropism': 0.35, 'orders[0].lengthM': 17.5, 'orders[0].radiusScaleM': 0.2, 'orders[0].insertionAngleDeg': 50,
    'wood.barkColor': rgb('#ddd8cf'), 'orders[0].leaf.sizeM': 0.05, 'orders[0].leaf.laminaAspect': 0.75, 'orders[0].leaf.laminaPeakPos01': 0.3, 'orders[0].leaf.laminaApexRoundness01': 0, 'orders[0].leaf.marginSerration01': 0.25, 'orders[0].leaf.marginToothCount': 16,
    'orders[0].leaf.petioleLengthRatio': 0.25, 'orders[0].leaf.leafDensity': 1.3, 'orders[0].leaf.leavesPerCluster': 1, 'orders[0].shortShoots.share01': 0.4, 'orders[0].shortShoots.leafCount': 2,
    'orders[0].leaf.springColor': rgb('#7cae3c'), 'orders[0].leaf.summerColor': rgb('#4f8a2e'), 'inflorescence.layout': 'None',
    'orders[0].branchingStart01': 0.22, 'orders[0].budBreakProb01': 0.75, 'orders[0].internodeLengthM': 0.3,
    'orders[1].internodeLengthM': 0.13, 'orders[1].budBreakProb01': 0.45, 'orders[1].lengthRatio': 0.24, 'orders[1].insertionAngleDeg': 40, 'orders[1].tropism.gravitropism': -0.8, 'orders[1].tropism.selfWeightSag': 0.25,
    // limbs short and ascending: a narrow crown
    'orders[2].internodeLengthM': 0.07, 'orders[2].budBreakProb01': 0.35, 'orders[2].lengthRatio': 0.75,
    'orders[3].internodeLengthM': 0.04, 'orders[3].budBreakProb01': 0.4, 'orders[3].tropism.gravitropism': 1.5, 'orders[3].tropism.autotropism01': 0, 'orders[3].lengthRatio': 0.9,
    // twigs hang
    'orders[4].internodeLengthM': 0.025, 'orders[4].tropism.gravitropism': 2, 'orders[4].tropism.autotropism01': 0, 'orders[4].tropism.phototropism': 0,
    'view.distanceM': 22.6, 'view.targetHeightM': 8.7,
  }),
  pine: fromPaths({
    'habit.clusterMaxSizeRatio': 0.06,   // twig clusters where they pay (swept 2026-12-01)
    'fruit.variantCount': 3, 'fruit.asymmetry01': 0.25,
    'wood.woodAreaPerLeafArea': 0.00009,   // a 60-year Scots pine: 20 m, trunk 35 cm
    'flower.petalLengthM': 0.0495,   // (the length it had from the fruit's size)
    'material.woodRoughness01': 0.9, 'material.leafRoughness01': 0.45, 'material.leafTranslucency01': 0.1, 'material.leafTwoSided': false, 'material.reproductiveRoughness01': 0.85, 'material.reproductiveTranslucency01': 0,   // needles are closed solids; woody cones
    'fruit.densityKgPerM3': 800,   // green cones, two years ripening
    // Scots pine: an open, irregular, rounded crown high on a long bare trunk (lower
    // limbs shed in shade); needles in tufts on the last years' shoots, which turn up
    'orders[0].leaf.abscission01': 0.0,   // evergreen: needles kept
    'wood.disusedPipesPerYear': 0.02, 'orders[0].tipRadiusRatio': 0.005, 'growth.juvenileFoliage01': 0.4,
    // (needles from a shoot's base: foliageSeasons already bares the older wood, and a
    // young pine's short shoots never reached a mature-length foliageStart)
    'seed': 64093, 'growth.yearsToMaturity': 60, 'growth.foliageSeasons': 4, 'orders[0].branchingHabit': 'Monopodial', 'orders[0].phyllotaxis': 'Whorled', 'orders[0].apicalDominance01': 0.6, 'orderCount': 4,
    'orders[0].acrotony01': 0.6, 'orders[0].shadeTolerance01': 0.35, 'orders[0].tropism.gravitropism': -0.35, 'orders[0].tropism.selfWeightSag': 0.3, 'orders[0].tropism.phototropism': 0.5, 'orders[0].lengthM': 16.5, 'orders[0].radiusScaleM': 0.3, 'orders[0].insertionAngleDeg': 70,
    'wood.barkColor': rgb('#8a5a3a'), 'orders[0].leaf.complexity': 'Needle', 'orders[0].leaf.sizeM': 0.07, 'orders[0].leaf.laminaAspect': 0.04, 'orders[0].needles.perM': 3000, 'orders[0].needles.angleDeg': 40,
    'orders[0].leaf.leafDensity': 1.6, 'orders[0].leaf.springColor': rgb('#4a7a4a'), 'orders[0].leaf.summerColor': rgb('#36603e'), 'orders[0].leaf.clumpingIndex01': 0.5, 'maxAxes': 8000, 'orders[0].branchingStart01': 0.55,
    'orders[0].internodeLengthM': 0.8, 'orders[0].whorlCount': 4, 'orders[0].budBreakProb01': 0.8, 'orders[0].lengthRatio': 0.45,
    // stiff, short shoots: the long thin ones looped round under gravitropism and sag
    'orders[1].internodeLengthM': 0.25, 'orders[1].budBreakProb01': 0.6, 'orders[1].nodeDeflectionDeg': 12, 'orders[1].lengthRatio': 0.5, 'orders[1].tropism.gravitropism': -0.15, 'orders[1].tropism.bendLimit': 0.18, 'orders[1].leaf.bearsLeaves': 'Yes', 'orders[1].leaf.foliageStart01': 0,
    'orders[2].internodeLengthM': 0.1, 'orders[2].budBreakProb01': 0.55, 'orders[2].lengthRatio': 0.3, 'orders[2].tropism.gravitropism': -0.25, 'orders[2].tropism.selfWeightSag': 0.05, 'orders[2].tropism.bendLimit': 0.15, 'orders[2].leaf.bearsLeaves': 'Yes', 'orders[2].leaf.foliageStart01': 0,
    'orders[3].internodeLengthM': 0.05, 'orders[3].lengthRatio': 0.45, 'orders[3].tropism.gravitropism': -0.3, 'orders[3].tropism.selfWeightSag': 0.05, 'orders[3].tropism.bendLimit': 0.15, 'orders[3].leaf.bearsLeaves': 'Yes', 'orders[3].leaf.foliageStart01': 0,
    'inflorescence.layout': 'Strobilus', 'inflorescence.maxCount': 200, 'inflorescence.heightBias': 1, 'environment.season01': 0.5, 'growth.bloomTimeYears': 0.2, 'growth.ripeTimeYears': 1.55, 'fruit.aggregation': 'PackedDrupelets',
    'fruit.radiusM': 0.014, 'fruit.elongation': 1.8, 'fruit.distalTaper01': 0.4, 'fruit.gravitropism': 0.7, 'fruit.immatureColor': rgb('#5a6a3a'), 'fruit.matureColor': rgb('#7a5a3a'),
    'view.distanceM': 25.8, 'view.targetHeightM': 10.3,
  }),
  apple: fromPaths({
    'orders[0].leaf.outlineJitter01': 0.3, 'flower.variantCount': 3, 'flower.petalJitter01': 0.3, 'fruit.variantCount': 4, 'fruit.asymmetry01': 0.45,
    'inflorescence.flowersPerApex': 5, 'fruit.setFraction01': 0.15,   // clusters of five blossoms, about one in seven sets fruit
    'flower.petalLengthM': 0.022,   // blossom about 3.5 cm
    'material.reproductiveCuticleGloss01': 0.6, 'material.leafRoughness01': 0.6, 'material.leafTranslucency01': 0.35, 'material.reproductiveRoughness01': 0.35, 'material.reproductiveTranslucency01': 0.15,   // waxy apples
    'fruit.densityKgPerM3': 800,   // apples float
    // Apple: a short clear trunk under a rounded spreading crown (branching as the oak's,
    // sagging more), round red pomes at the ends of the outer shoots
    'growth.leafOutTimeYears': 0.1,   // apple: flowers as its leaves unfold
    'wood.disusedPipesPerYear': 0.1,
    'seed': 27719, 'growth.yearsToMaturity': 20, 'growth.foliageSeasons': 1, 'orders[0].branchingHabit': 'Sympodial', 'orders[0].apicalDominance01': 0.3, 'orderCount': 5, 'maxAxes': 6000,
    'orders[0].acrotony01': 0.35, 'orders[0].shadeTolerance01': 0.6, 'orders[0].tropism.gravitropism': -0.15, 'orders[0].tropism.selfWeightSag': 0.6, 'orders[0].tropism.phototropism': 0.4, 'orders[0].lengthM': 2.6, 'orders[0].radiusScaleM': 0.15, 'orders[0].insertionAngleDeg': 60,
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
    'habit.clusterMaxSizeRatio': 0.15,   // twig clusters where they pay (swept 2026-12-01)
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
    'orders[0].leaf.complexity': 'Pinnate', 'orders[0].leaf.pinnaPairCount': 2, 'orders[0].leaf.terminalLeaflet': true, 'orders[0].leaf.pinnaLengthRatio': 0.3, 'orders[0].leaf.sizeM': 0.12, 'orders[0].leaf.laminaAspect': 0.6, 'orders[0].leaf.marginSerration01': 0.2, 'orders[0].leaf.petioleLengthRatio': 0.15,
    'orders[0].leaf.leafDensity': 1.6, 'orders[0].leaf.leavesPerCluster': 1, 'orders[0].shortShoots.share01': 0.5, 'orders[0].shortShoots.leafCount': 4,   // old canes leaf from short shoots
    'orders[1].internodeLengthM': 0.06, 'orders[1].budBreakProb01': 0.7, 'orders[1].lengthRatio': 0.35, 'orders[1].tropism.gravitropism': -0.2,
    'orders[2].internodeLengthM': 0.04, 'orders[2].lengthRatio': 0.5,
    'inflorescence.layout': 'Solitary', 'inflorescence.position': 'Terminal', 'inflorescence.apexFlowerProb01': 0.8, 'inflorescence.maxCount': 320, 'environment.season01': 0.3, 'growth.bloomTimeYears': 0.27, 'growth.floweringTimeYears': 0.06, 'growth.ripeTimeYears': 0.6,
    'flower.petalCount': 5, 'flower.petalLengthM': 0.03, 'flower.corollaWhorlCount': 1, 'flower.corollaFusion01': 0.05, 'flower.petalColor': rgb('#f6a8c4'), 'flower.centerColor': rgb('#f2d04b'),
    'fruit.radiusM': 0.012, 'fruit.immatureColor': rgb('#4f8a2e'), 'fruit.matureColor': rgb('#d1301f'),
    'view.distanceM': 5, 'view.targetHeightM': 0.9,
  }),
  tomato: fromPaths({
    'orders[0].leaf.outlineJitter01': 0.3, 'flower.variantCount': 3, 'flower.petalJitter01': 0.4, 'fruit.variantCount': 4, 'fruit.asymmetry01': 0.5,
    'fruit.setFraction01': 0.7,   // trusses of 8 flowers, most set
    'flower.petalLengthM': 0.012,   // flowers about 2 cm
    'material.leafPubescence01': 0.45, 'material.reproductiveCuticleGloss01': 0.7, 'material.leafRoughness01': 0.75, 'material.reproductiveRoughness01': 0.25, 'material.reproductiveTranslucency01': 0.15,   // hairy leaves, glossy fruit
    'fruit.densityKgPerM3': 1000,
    // Tomato: a sprawling herb tied to a stake, compound leaves, trusses of yellow
    // flowers and red round fruit
    'wood.disusedPipesPerYear': 0, 'wood.woodAreaPerLeafArea': 0.0001, 'orders[0].tipRadiusRatio': 0.15,
    'seed': 66120, 'orders[0].branchingHabit': 'Sympodial', 'orders[0].apicalDominance01': 0.7, 'orderCount': 3, 'maxAxes': 1500, 'orders[0].stemChlorophyll01': 0.9,
    'orders[0].forkShootCount': 1, 'orders[0].forkContinuesAxis': true, 'orders[0].bifurcationProb01': 2.6, 'orders[0].forkAngleDeg': 5,   // one bud carries the stem on past each truss, tied like it
    'environment.support.kind': 'Stake', 'environment.support.offsetM': 0.05, 'environment.support.heightM': 1.9, 'environment.support.postRadiusM': 0.012, 'orders[0].climbing.mode': 'Tied', 'orders[0].climbing.thigmotropism': 1.2, 'orders[0].climbing.contactGapM': 0.01,
    'orders[0].tropism.gravitropism': -0.3, 'orders[0].tropism.selfWeightSag': 0.5, 'orders[0].tropism.phototropism': 0.4, 'orders[0].lengthM': 1.4, 'orders[0].radiusScaleM': 0.012, 'orders[0].insertionAngleDeg': 55, 'orders[0].internodeLengthM': 0.08,
    'orders[0].leaf.complexity': 'Pinnate', 'orders[0].leaf.pinnaPairCount': 3, 'orders[0].leaf.terminalLeaflet': true, 'orders[0].leaf.sizeM': 0.28, 'orders[0].leaf.laminaAspect': 0.5, 'orders[0].leaf.marginLobeCount': 2, 'orders[0].leaf.marginLobeDepth01': 0.3,
    'orders[0].leaf.petioleLengthRatio': 0.15, 'orders[0].leaf.leafDensity': 1.0, 'orders[0].leaf.leavesPerCluster': 1, 'orders[0].leaf.droopDeg': 30,
    'orders[1].budBreakProb01': 0.3, 'orders[1].lengthRatio': 0.32, 'orders[1].climbing.thigmotropism': 0,
    'inflorescence.layout': 'Raceme', 'inflorescence.position': 'Axillary', 'inflorescence.maxCount': 8, 'inflorescence.tierCount': 4, 'environment.season01': 0.42, 'growth.bloomTimeYears': 0.27, 'growth.floweringTimeYears': 0.05, 'growth.ripeTimeYears': 0.45, 'inflorescence.peduncleLengthM': 0.08, 'inflorescence.peduncleGravitropism': 0.6,
    'flower.petalColor': rgb('#f2d23a'), 'fruit.radiusM': 0.028, 'fruit.elongation': 1.0, 'fruit.peakPos01': 0.5, 'fruit.distalTaper01': 0, 'fruit.polarIndent01': 0.03, 'fruit.gravitropism': 0.9,
    'fruit.immatureColor': rgb('#5f9a3a'), 'fruit.matureColor': rgb('#d8261e'),
    'view.distanceM': 3, 'view.targetHeightM': 0.8,
  }),
  bean: fromPaths({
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
    'orders[0].leaf.complexity': 'Pinnate', 'orders[0].leaf.pinnaPairCount': 1, 'orders[0].leaf.terminalLeaflet': true, 'orders[0].leaf.pinnaLengthRatio': 0.42, 'orders[0].leaf.sizeM': 0.22, 'orders[0].leaf.laminaAspect': 0.7, 'orders[0].leaf.petioleLengthRatio': 0.35,   // trifoliate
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
    'flower.petalLengthM': 0.07425,   // (the length it had from the fruit's size)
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
    'flower.petalCount': 6, 'flower.corollaWhorlCount': 1, 'flower.corollaFusion01': 0, 'flower.corollaCup01': 1.5,   // 2 x 3 tepals, drawn as one overlapping whorl
    'flower.petalApexRoundness01': 1, 'flower.petalCurl01': 0.5, 'flower.petalLengthM': 0.075, 'flower.petalColor': rgb('#d8202a'), 'flower.centerColor': rgb('#5a8a46'),
    'fruit.radiusM': 0.011, 'fruit.elongation': 1.8,   // a capsule 4 x 2.2 cm
    'fruit.gravitropism': 0,   // the cup held upright on its stalk
    'view.distanceM': 0.9, 'view.targetHeightM': 0.2,
  }),
  opuntia: fromPaths({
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
    'seed': 37465, 'orders[0].branchingHabit': 'Sympodial', 'orders[0].bifurcationProb01': 0.85, 'orders[0].phyllotaxis': 'Distichous', 'orders[0].apicalDominance01': 0.3, 'orderCount': 4, 'maxAxes': 200,
    'orders[0].crossSection': 'CladodeFlat', 'orders[0].leaf.cladodeWidthRatio': 3.3, 'orders[0].leaf.cladodeThicknessRatio': 0.6, 'orders[0].leaf.cladodeOvalProfile01': 1,
    'wood.pipeModel': 'Tips', 'wood.pipeModelExponent': 3, 'wood.disusedPipesPerYear': 0, 'orders[0].tipRadiusRatio': 1, 'orders[0].lateralLengthTaper': 0, 'orders[0].acrotony01': 0,
    'wood.jointConstriction01': 0, 'wood.branchCollar01': 0, 'wood.junctionWeld': 0,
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
    'view.distanceM': 2.2, 'view.targetHeightM': 0.5,
  }),
  echeveria: fromPaths({
    'flower.variantCount': 3, 'flower.petalJitter01': 0.25, 'fruit.variantCount': 3, 'fruit.asymmetry01': 0.2,
    'fruit.setFraction01': 0.5,   // about half set
    'flower.petalLengthM': 0.008,   // bell flowers about 1 cm
    'material.leafGlaucousness01': 0.6, 'material.leafRoughness01': 0.5, 'material.leafTranslucency01': 0.15,   // succulent rosette
    'fruit.densityKgPerM3': 300,   // dry capsules
    // Echeveria: a tight ground rosette of thick spoon-shaped blue-grey leaves, the
    // outer ones spreading flat (shown out of flower)
    'seed': 70771, 'habit.meristemLayout': 'BasalRosette', 'habit.basalCrownRadiusM': 0.02, 'orders[0].tropism.gravitropism': 0.1, 'orders[0].tropism.selfWeightSag': 0.02,
    'rosette.innerLeafAngleDeg': 30, 'rosette.outerLeafAngleDeg': 86,   // a shallow dish: the outer leaves lie on the ground
    'orders[0].leaf.complexity': 'Simple', 'orders[0].leaf.laminaAspect': 0.45, 'orders[0].leaf.laminaPeakPos01': 0.7, 'orders[0].leaf.laminaApexRoundness01': 0.85, 'orders[0].leaf.petioleLengthRatio': 0.0,
    'orders[0].leaf.laminaThicknessM': 0.01, 'orders[0].leaf.laminaCamber': 0.3, 'orders[0].leaf.bladeArch': 0.05, 'orders[0].leaf.leafDensity': 2, 'orders[0].leaf.abscission01': 0.0, 'environment.season01': 0.3,   // (thickness in m)
    'orders[0].leaf.sizeM': 0.07, 'rosette.heading01': 0, 'orders[0].leaf.normalUpBias01': 0.4,
    'orders[0].leaf.springColor': rgb('#6f9a92'), 'orders[0].leaf.summerColor': rgb('#628c88'), 'orders[0].leaf.abaxialColor': rgb('#7f9494'),
    'inflorescence.layout': 'Raceme', 'growth.bloomTimeYears': 0.35, 'growth.floweringTimeYears': 0.08, 'growth.ripeTimeYears': 0.45, 'inflorescence.peduncleLengthM': 0.2, 'inflorescence.peduncleGravitropism': -0.5, 'flower.petalColor': rgb('#f28a4a'), 'inflorescence.tierCount': 4,
    'fruit.radiusM': 0.003, 'fruit.elongation': 1.5,
    'view.distanceM': 0.45, 'view.targetHeightM': 0.05,
  }),
};

// The presets in the generator's flat form (the page's state; the tools)
const PRESETS = Object.fromEntries(Object.entries(PRESET_PARAMS).map(([name, p]) => [name, globalThis.VerdantParams.paramsToFlat(p)]));

Object.assign(globalThis.VerdantParams, { PRESET_PARAMS, PRESETS });
