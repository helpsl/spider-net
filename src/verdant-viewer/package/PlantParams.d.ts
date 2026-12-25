// Generated from api/PlantParams.vdef by verdant-gen. Do not modify: edit the definition
// and rebuild.
//
// Verdant's plant parameters.
//
// Units are in the names: M metres, Deg degrees, Mps2, Mps, Gpa, Years, K; 01 a value in
// 0..1 (Pos01 a position along, Prob01 a probability); Ratio a multiple of the length the
// doc names; Count an integer. No suffix: a signed or unbounded weight.
//
// null means auto: derived from other values or the order. Four numbers take a negative
// value as auto instead: roots.lateralRootCount, lateralRootLengthM and lateralRootDipDeg,
// and orders[k].nutationDegPerM.
//
// Surfaces are physical quantities, as instruments measure them: each part's colour is its
// albedo (Albedo: the share of light it reflects, per linear sRGB primary, written
// [r, g, b]), and the light through a leaf or petal its transmittance (Transmittance). Each
// albedo is kept to the range measured for its kind of tissue, which its doc states.

/** Albedo (diffuse reflectance): the share of the light falling on a surface that it reflects,
 * 0..1 in each linear sRGB primary (D65 white), as a spectrophotometer with an integrating
 * sphere measures it and weighted to the red, green and blue primaries. Written [r, g, b]:
 * [0.04, 0.16, 0.03] is a summer leaf's green, [0.8, 0.8, 0.8] a white petal's. Not sRGB
 * "#rrggbb", which encodes a display's brightness, not a surface's reflectance; a page's
 * colour picker converts. */
export type VerdantAlbedo = [number, number, number];

/** Transmittance (diffuse): the share of the light falling on one side of a thin part (a
 * leaf, a petal) that leaves the other side, scattered, 0..1 in each linear sRGB primary;
 * written [r, g, b] as an albedo is. */
export type VerdantTransmittance = [number, number, number];

export type VerdantBranchingHabit = 'Monopodial' | 'Sympodial' | 'Dichotomous';

export type VerdantClimbingMode = 'None' | 'Twining' | 'AdventitiousCling' | 'Tied' | 'Tendril';

export type VerdantCrossSection = 'Circular' | 'Ribbed' | 'CladodeFlat';

export type VerdantDistichousPlane = 'Random' | 'Horizontal';

export type VerdantFloralSymmetry = 'Actinomorphic' | 'Zygomorphic';

export type VerdantInflorescenceLayout = 'None' | 'Solitary' | 'Raceme' | 'TieredWhorl' | 'Panicle' | 'Umbel' | 'Capitulum' | 'Strobilus' | 'Spike';

export type VerdantSpikeFloret = 'Scale' | 'Spikelet' | 'Flower';

export type VerdantStaminateLayout = 'None' | 'Catkin';

export type VerdantStaminatePosition = 'Terminal' | 'Axillary';

export type VerdantBarkPattern = 'Smooth' | 'Furrowed' | 'Plated' | 'Scaly' | 'PeelingPapery' | 'ExfoliatingPatches' | 'Fibrous' | 'Lenticellate' | 'RingScarred' | 'LeafBases';

export type VerdantInflorescencePosition = 'Terminal' | 'Axillary' | 'Cauliflorous';

export type VerdantLeafComplexity = 'Simple' | 'Pinnate' | 'Palmate' | 'Needle' | 'SpineCluster';

export type VerdantLeafVenation = 'None' | 'Pinnate' | 'Parallel';

export type VerdantLobing = 'Pinnate' | 'Palmate';

export type VerdantMeristemLayout = 'BranchingAxes' | 'BasalRosette' | 'ApicalRosette' | 'CaespitoseTussock';

export type VerdantPericarpAggregation = 'Simple' | 'PackedDrupelets';

export type VerdantPhyllotaxis = 'Spiral' | 'Distichous' | 'Decussate' | 'Whorled';

export type VerdantPipeModel = 'Tips' | 'LeafArea';

export type VerdantSubterraneanOrgan = 'None' | 'Taproot' | 'StolonTubers';

/** What the roots grow in: soil; aerated nutrient solution (hydroponics); misted air (aeroponics);
 * or nothing, with no water supply. */
export type VerdantRootMedium = 'Soil' | 'WaterCulture' | 'Mist' | 'None';

export type VerdantSupportKind = 'None' | 'Stake' | 'Trellis' | 'Mesh' | 'Pergola' | 'Pillar' | 'Wall' | 'Pod';

export type VerdantTerminalOrgan = 'None' | 'BractBud' | 'VegetativeCrown';

export type VerdantTriState = 'Auto' | 'No' | 'Yes';

/** A plant's parameters. */
export interface VerdantPlantParams {
  /** Random seed: the same seed and values give the same plant. Default 40921. */
  seed: number;
  /** Ontogenetic Age. Of maturity (yearsToMaturity); 1 = mature. Range 0.08 .. 1. Default 1. */
  age01: number;
  /** Axis orders grown (1 .. 8); orders[0 .. orderCount - 1] are read. Default 3. */
  orderCount: number;
  /** Safety cap on axes grown. Rounded, at least 1; the core sets no upper limit. Herbs and shrubs
   * take hundreds, trees with full crowns 15000 .. 300000. Range 20 .. 400000. Default 240. */
  maxAxes: number;
  /** Axis orders: orders[0] complete; orders[k] (k >= 1) only what differs from the order
   * below (null: nothing), inherited by the orders above. A lateral (k >= 1) whose
   * tropism.gravitropism is left unset derives its own from order 0's. */
  orders: [VerdantOrderParams, ...(VerdantOrderPatch | null)[]];
  environment: VerdantEnvironment;
  growth: VerdantGrowth;
  habit: VerdantHabit;
  wood: VerdantWood;
  roots: VerdantRoots;
  ecology: VerdantEcology;
  tubers: VerdantTubers;
  staminate: VerdantStaminate;
  rosette: VerdantRosette;
  inflorescence: VerdantInflorescence;
  flower: VerdantFlower;
  fruit: VerdantFruit;
  material: VerdantMaterial;
}

type DeepPartial<T> = { [K in keyof T]?: T[K] extends [number, number, number] ? T[K] : T[K] extends object | null ? DeepPartial<T[K]> : T[K] };

/** The values of one order that differ from the order below. */
export type VerdantOrderPatch = DeepPartial<VerdantOrderParams>;

/** Parameters as sent to the worker or kept as an example: only the values that differ
 * from the defaults; orders merge index by index (orders[0] onto the defaults' order 0). */
export type VerdantParamsPatch = DeepPartial<Omit<VerdantPlantParams, 'orders'>> & {
  orders?: (VerdantOrderPatch | null)[];
};

/** One axis order (orders[k]): axes, branching, form. */
export interface VerdantOrderParams {
  /** Height (m) of the trunk; higher orders use lengthRatio. Read for the whole plant: set on orders[0] only. Default 5.5. */
  lengthM: number;
  /** The plant's radius scale (m): tip radii are fractions of it (tipRadiusRatio); the pipe model
   * sets the rest. Read for the whole plant: set on orders[0] only. Default 0.36. */
  radiusScaleM: number;
  /** Tip radius as a fraction of orders[0].radiusScaleM. null = auto. Default null. */
  tipRadiusRatio: number | null;
  /** Branching Pattern. Monopodial, Sympodial, Dichotomous. Default "Sympodial". */
  branchingHabit: VerdantBranchingHabit;
  /** Apical Dominance. Range 0 .. 1. Default 0.35. */
  apicalDominance01: number;
  /** Basitony ↔ Acrotony (Shrub ↔ Tree). Blends a lateral's length along its parent from
   * lateralLengthTaper's linear taper to the tip (0) to a fixed profile longest at mid-axis
   * (1: 0.45 at both ends, 1.1 at the middle). Also sets the auto values of order 0's
   * branchingStart01 (0.08 at 0 .. 0.40 at 1) and of leaf.bearsLeaves (below 0.35 every
   * order bears leaves, else the outer two). Range 0 .. 1. Default 0.82. */
  acrotony01: number;
  /** Cross-Section. Circular, Ribbed, CladodeFlat. Read for the whole plant: set on orders[0] only. Default "Circular". */
  crossSection: VerdantCrossSection;
  /** Photosynthetic (Green) Stem. Range 0 .. 1. Default 0. */
  stemChlorophyll01: number;
  /** Crown Dieback. Range 0 .. 1. Default 0. */
  dieback01: number;
  /** Shade Tolerance. Range 0 .. 1. Default 0.3. */
  shadeTolerance01: number;
  /** Space Competition. Range 0 .. 1.5. Default 0.75. */
  spaceCompetition: number;
  /** Wind Flagging (Krummholz). Range 0 .. 1. Default 0. */
  windFlagging01: number;
  /** How strongly wind flagging steers this order. null = auto. Default null. */
  windFlagWeight: number | null;
  /** Aquatic Buoyancy at 1 g. Range -1 .. 1. Default 0. */
  buoyancy: number;
  /** Lateral length as a fraction of the parent's length. null = auto. Default null. */
  lengthRatio: number | null;
  /** Lateral length jitter: lower factor on lengthRatio. Default 0.75. */
  lateralLengthJitterMin: number;
  /** Lateral length jitter: upper factor on lengthRatio. Default 1.15. */
  lateralLengthJitterMax: number;
  /** Lateral Length Taper to Tip: a lateral at fraction f along its parent is 1.05 - f × this
   * (at least 0.03) of its length. Blended out by acrotony01: in full at 0 (then 1 = a
   * conical crown), about a fifth at the default 0.82, none at 1. Range 0 .. 1.05. Default 0.6. */
  lateralLengthTaper: number;
  /** Internode Length (0 = auto). null = auto. Range 0 .. 0.6. Default null. */
  internodeLengthM: number | null;
  /** Min Nodes per Axis (auto). Range 2 .. 12. Default 4. */
  minNodesPerAxis: number;
  /** Where along the parent (0..1) laterals start. null = auto (order 0: 0.08 .. 0.40 with
   * acrotony01; laterals 0.16). Default null. */
  branchingStart01: number | null;
  /** Where along an axis (0..1) a young plant's early shoots start; shade and age shed them. null =
   * auto. Default null. */
  earlyShootStart01: number | null;
  /** Probability (0..1) a bud breaks into a shoot. null = auto. Default null. */
  budBreakProb01: number | null;
  /** Shoots per Breaking Bud (Complement). Range 1 .. 9. Default 1. */
  shootsPerBud: number;
  /** Complement Spread. Range 0 .. 180. Default 60. */
  shootsPerBudSpreadDeg: number;
  /** Angle (degrees) of a lateral from its parent axis at 1 g; below it the angle opens toward 90
   * (0.8 of the way at 0 g). Default 46. */
  insertionAngleDeg: number;
  /** Random spread (degrees) of the insertion angle. Default 10. */
  insertionAngleJitterDeg: number;
  /** Phyllotaxis. Spiral, Distichous, Decussate, Whorled. Default "Spiral". */
  phyllotaxis: VerdantPhyllotaxis;
  /** Divergence Angle: the turn between successive leaves or buds of a spiral, and the spread of a
   * bud's leaves. Whorls turn by whorlTwistDeg, decussate pairs by pairTwistDeg. Range 30 .. 180. Default 137.5. */
  divergenceAngleDeg: number;
  /** Whorl Count (Whorled). Range 2 .. 8. Default 4. */
  whorlCount: number;
  /** Whorl Twist (Whorled): the turn between successive whorls. null = 180 / whorlCount, so each
   * member stands over a gap of the whorl below. Range 0 .. 180. Default null. */
  whorlTwistDeg: number | null;
  /** Pair Twist (Decussate). Range 0 .. 180. Default 90. */
  pairTwistDeg: number;
  /** Random spread (degrees) of each rank's azimuth: a distichous leaf's, a decussate pair's (its
   * two buds stay opposite). Default 11.459155902616464. */
  rankJitterDeg: number;
  /** Random spread (degrees) of each bud's azimuth. Default 8.594366926962348. */
  azimuthJitterDeg: number;
  /** Distichous Ranks Plane. Random, Horizontal. Default "Random". */
  distichousPlane: VerdantDistichousPlane;
  /** Probability an apex forks at a node, tried at each node past 0.55 of its axis (sympodial and
   * dichotomous habits); 1 forks at the first. Range 0 .. 1. Default 0.1596. */
  bifurcationProb01: number;
  /** Angle (degrees) between fork shoots. null = auto. Default null. */
  forkAngleDeg: number | null;
  /** Shoots at a Fork (0 auto). null = auto. Range 0 .. 3. Default null. */
  forkShootCount: number | null;
  /** Fork Shoots Continue the Axis. Default false. */
  forkContinuesAxis: boolean;
  /** Fork shoot length, lower fraction of the parent. Default 0.58. */
  forkLengthRatioMin: number;
  /** Fork shoot length, upper fraction of the parent. Default 0.78. */
  forkLengthRatioMax: number;
  /** Flexuous Axis (Zig-Zag at Nodes). Range 0 .. 40. Default 0. */
  nodeDeflectionDeg: number;
  /** Axis Torsion (Twist, °/m). Range -40 .. 40. Default 4. */
  torsionDegPerM: number;
  /** Nutation Imprint (°/m). A negative value = auto (more on higher orders, less under apical
   * dominance). Halved at 0 g. Range -1 .. 120. Default -1. */
  nutationDegPerM: number;
  /** Nutation Wavelength. null = auto. Range 0.1 .. 3. Default null. */
  nutationWavelengthM: number | null;
  /** Mesh rings per metre of axis. null = auto. Default null. */
  segmentsPerM: number | null;
  /** A lateral's base radius at most this fraction of its parent's radius there. Default 0.88. */
  junctionCap01: number;
  /** Radius factor at an axis's tip. Default 0.35. */
  tipTaper01: number;
  /** Stem Radius Floor (pachycaul): no node of this order is thinner than this fraction of
   * orders[0].radiusScaleM, from the shoot's first year on, so forks barely taper; the tip node
   * still tapers (tipTaper01), so a stout stem ends abruptly. Under leaf-area pipes the wood below
   * keeps the radius its leaves give it. 0: off (the pipe model alone). Range 0 .. 0.6. Default 0. */
  minRadiusRatio: number;
  tropism: VerdantTropism;
  climbing: VerdantClimbing;
  leaf: VerdantLeaf;
  needles: VerdantNeedles;
  shortShoots: VerdantShortShoots;
  spines: VerdantSpines;
  armature: VerdantArmature;
}

/** Growth responses to gravity, light and load. */
export interface VerdantTropism {
  /** Gravitropism at 1 g, a signed weight: negative bends up, positive down.
   * -1 .. 1 is the ordinary span; beyond it gravity overrides the other tropisms (pendulous
   * whips 2 .. 10, fastigiate or elbowed shoots -1.2 .. -4). Not clamped. An order above 0
   * that leaves it unset takes order 0's value v as v × 0.95 if v < -0.5, else v × 0.45. Range -4 .. 10. Default -0.3. */
  gravitropism: number;
  /** Gravitropism Onset (Elbow): the arc length (m) from the axis's base over which gravitropism
   * eases in, the elbow of an upturned branch. 0 = in full from the base. Range 0 .. 2. Default 0. */
  gravitropismOnset: number;
  /** Phototropism. Order 0's is 1.65 times as strong at 0 g, fading to this value at 0.3 g. Range -0.5 .. 1.5. Default 0.45. */
  phototropism: number;
  /** Autotropism. Range 0 .. 1. Default 0.3. */
  autotropism01: number;
  /** Self-Weight Sag at 1 g: an axis's bend under its own weight (× flexuralCompliance). The
   * order's leaf blades and rachises sag by it too while leaf.laminaSag is null. Range 0 .. 2. Default 0.25. */
  selfWeightSag: number;
  /** How easily an axis bends under its own weight and the wind. null = auto. Default null. */
  flexuralCompliance: number | null;
  /** Most an axis may turn per step of growth (radians per metre, scaled). null = auto. Default null. */
  bendLimit: number | null;
  /** Stem Stiffness E (Wind Sway). Range 0.2 .. 20. Default 8. */
  stemModulusGpa: number;
}

/** Climbing and touch. */
export interface VerdantClimbing {
  /** Climbing Mechanism. None, Twining, AdventitiousCling, Tied (thigmotropism: its own weight),
   * Tendril (drawn in by its tendrils from as far as they reach, then up the support standing
   * off it by a third of their length, held by them: a pea's, a cucumber's; where they reach
   * the support it neither sways from nor arches off it). Default "None". */
  mode: VerdantClimbingMode;
  /** Thigmotropism Weight. Range 0 .. 4. Default 0. */
  thigmotropism: number;
  /** How close (m) a climber hugs its support. Default 0.06. */
  contactGapM: number;
  /** Circumnutation Sweep Radius (m; 0 = reach 1.8 m) at 1 g; halved at 0 g. Range 0 .. 1. Default 0. */
  circumnutationRadiusM: number;
  /** Self-Support Length (m beyond a support; 0 = any). Range 0 .. 3. Default 0. */
  selfSupportLengthM: number;
  /** Tendril probability per node. Range 0 .. 1. Default 0. */
  tendrilProb01: number;
  /** Tendril Length (× leaf size). Range 0.1 .. 2. Default 0.6. */
  tendrilLengthRatio: number;
  /** Tendril Coil Turns: a free tendril's helix; one that grasps a post, beam or wire winds on
   * it, as many turns as its length past the grasp allows, up to this. Range 0.5 .. 12. Default 4. */
  tendrilCoilTurns: number;
}

/** Leaves borne on this order. */
export interface VerdantLeaf {
  /** Whether this order's leaves shade growth (the mature plant's outer orders); false also keeps it
   * bare when young. Auto, No, Yes. Default "Auto". */
  bearsLeaves: VerdantTriState;
  /** Where along an axis (0..1) leaves start. null = auto. Default null. */
  foliageStart01: number | null;
  /** Leaves per bud. null = auto. Default null. */
  leavesPerCluster: number | null;
  /** Leaf Density: sets the leaves per bud when leavesPerCluster is null (auto: 2 × this per
   * bud, 3 × on a ribbed stem), and the number of leaves in a basal rosette or tussock (26 ×,
   * 44 ×) and an apical crown (14 ×). An axis whose leavesPerCluster is given takes that count
   * as it is, and ignores this. Range 0 .. 8. Default 1. */
  leafDensity: number;
  /** Leaf length (m). Default 0.45. */
  sizeM: number;
  /** Leaf Size at Axis Tip (× base). Range 0.1 .. 2. Default 1. */
  sizeAtTipRatio: number;
  /** Leaf Type. Simple, Pinnate, Palmate, Needle, SpineCluster (bipinnate: compoundOrder 2). Default "Simple". */
  complexity: VerdantLeafComplexity;
  /** Compound Order: 1 pinnate, 2 bipinnate. Range 1 .. 2. Default 1. */
  compoundOrder: number;
  /** Lamina Aspect (width / length) of a simple blade, and of each pinna or leaflet of a pinnate
   * leaf; a palmate lobe is 0.84 as wide. A needle's is at least 0.02. Range 0.01 .. 1.6. Default 0.62. */
  laminaAspect: number;
  /** Widest Point along Lamina (Ovate ↔ Obovate). Range 0.15 .. 0.85. Default 0.45. */
  laminaPeakPos01: number;
  /** Lamina Apex: 0 acute .. 1 blunt. Range 0 .. 1. Default 0. */
  laminaApexRoundness01: number;
  /** Lamina Base: 0 tapered .. 1 rounded. Range 0 .. 1. Default 0. */
  laminaBaseRoundness01: number;
  /** Lamina Thickness (Succulence). Range 0 .. 0.08. Default 0. */
  laminaThicknessM: number;
  /** Lamina Closure: sheet .. tube. Range 0 .. 1. Default 0. */
  laminaClosure01: number;
  /** Lamina Camber (U-Cup). Range -0.8 .. 1.2. Default 0. */
  laminaCamber: number;
  /** Lamina Bend at Petiole. Range 0 .. 120. Default 0. */
  laminaBendDeg: number;
  /** Lamina Arch. Read for the whole plant: set on orders[0] only. Range -2.2 .. 1.8. Default 0.22. */
  bladeArch: number;
  /** Lamina Fold (Conduplicate). Range 0 .. 65. Default 14. */
  bladeVFoldDeg: number;
  /** Petiole Ratio. Of leaf length. A peltate leaf's petiole is 1.4 × this of
   * the leaf's size and at least 0.3 of it; a floating pad's runs to the water's surface, and
   * an emergent one's (in water, buoyancy 0.2 or less) holds its pad 0.05 .. 0.55 of the leaf's
   * size above the water at least. Range 0 .. 0.8. Default 0.08. */
  petioleLengthRatio: number;
  /** Petiole Thickness: the petiole a round stalk of this diameter. Of leaf
   * size. 0 = a flat stalk; a peltate leaf's is then 0.048 of the leaf's size across, 22 mm at
   * most. Range 0 .. 0.06. Default 0. */
  petioleThicknessRatio: number;
  /** Petiole Insertion: up to 0.32 the petiole meets the blade's base; above 0.32 a simple leaf
   * is peltate, a round pad on the petiole's top at its centre (how far above changes nothing). Range 0 .. 0.5. Default 0. */
  petioleInsertion01: number;
  /** Serration Depth. Range 0 .. 0.5. Default 0. */
  marginSerration01: number;
  /** Margin Teeth Count (null = 10). Range 2 .. 60. Default null. */
  marginToothCount: number | null;
  /** Margin Undulation. Range 0 .. 1. Default 0. */
  marginRuffle01: number;
  /** Ruffle Waves Along the Blade. null: 3.5 (a peltate pad: 9 round its rim). A blade has 8 rows a
   * wave and at most 192: past 24 waves the ruffle is drawn coarser. Range 1 .. 40. Default null. */
  marginRuffleWaves: number | null;
  /** Blistered (bullate, savoyed) lamina: domes raised between the veins, each up to 0.12 x the
   * blade's half-width high at 1 (0: flat; a savoy cabbage's, a spinach's, a chard's). Range 0 .. 1. Default 0. */
  bladeBullate01: number;
  /** Blisters Along the Blade: rows of domes from its base to its tip. Range 2 .. 30. Default 8. */
  bullaeAlongCount: number;
  /** Blisters Across: domes between the midrib and each margin. Range 1 .. 5. Default 2. */
  bullaeAcrossCount: number;
  /** Margin Lobes per side. N a side draw 2N - 1 lobes in all: the last pair is the end lobe. Range 0 .. 12. Default 0. */
  marginLobeCount: number;
  /** Lobe Sinus Depth (to the midrib). Range 0 .. 0.95. Default 0.5. */
  marginLobeDepth01: number;
  /** How a simple blade's lobes are arranged. Pinnate: along the one midrib. Palmate: 2N + 1
   * lobes for marginLobeCount N, radiating from the petiole's top, each with its own midrib,
   * the outermost palmateHalfSpreadDeg from the middle one; marginLobeDepth01 is then the
   * sinus's depth of a lobe's length. Default "Pinnate". */
  lobing: VerdantLobing;
  /** Palmate lobing: how much shorter the outermost lobes are than the middle one. Range 0 .. 0.9. Default 0.35. */
  lobeTaper01: number;
  /** Fan Leaf: the share of a palmate compound leaf's segments joined to their neighbours from the
   * base (0 free leaflets .. 1 one blade: a fan palm's). Range 0 .. 1. Default 0. */
  palmateFusion01: number;
  /** Fan Leaf Pleating: how steeply the joined blade folds between its segments. Range 0 .. 60. Default 25. */
  plicationDeg: number;
  /** Leaf Variants: how many templates each leaf kind has; each leaf takes one by its own
   * draw. Range 1 .. 16. Default 4. */
  variantCount: number;
  /** Leaf Outline Jitter: how unlike each other the leaf variants are: lobe depth, tooth
   * size and tip shape. Range 0 .. 1. Default 0. */
  outlineJitter01: number;
  /** Leaf Holes per side. Range 0 .. 8. Default 0. */
  holeCount: number;
  /** Fenestration Size. Range 0.05 .. 0.95. Default 0.5. */
  holeSize01: number;
  /** Leaf Hole Position: midrib .. margin. Range 0.1 .. 0.9. Default 0.5. */
  holePos01: number;
  /** Tears along veins, per side. Range 0 .. 16. Default 0. */
  tearCount: number;
  /** Tear Depth (fraction to the midrib). Range 0.05 .. 1. Default 0.85. */
  tearDepth01: number;
  /** Torn Strip Droop. Range 0 .. 1. Default 0.3. */
  tearDroop01: number;
  /** Tear Gap. Range 0 .. 0.9. Default 0. */
  tearGap01: number;
  /** Midrib (costa) radius as a ridge along the blade, petiole to tip, tapering (x leaf length; 0:
   * none). Range 0 .. 0.03. Default 0. */
  midribRadiusRatio: number;
  /** Lamina Sag at 1 g: a blade's or rachis's bend toward gravity per metre of its length, not
   * scaled by flexuralCompliance: lax leaves on a stiff stem, stiff leaves on a weeping one.
   * null = the order's tropism.selfWeightSag. Range 0 .. 2. Default null. */
  laminaSag: number | null;
  /** Leaf Droop at 1 g: a leaf turned toward gravity by up to this angle (× gravity up to 1 g),
   * not past plumb. For the leaves of an axis: at its nodes, on its short shoots and a young
   * shoot's stand-ins; not on ribbed stems. A rosette's leaves take rosette.outerLeafAngleDeg
   * and rosette.crownDroopDeg instead. Range 0 .. 120. Default 0. */
  droopDeg: number;
  /** Leaf Angle Jitter: each leaf of an axis pitched up or down at random by up to this angle.
   * Not for a rosette's leaves. Range 0 .. 45. Default 0. */
  angleJitterDeg: number;
  /** Canopy Normal Up-Bias: canopy normals toward up. Range 0 .. 1. Default 0.55. */
  normalUpBias01: number;
  /** Deciduousness (Share of Leaves Shed Each Year). How much falls in autumn. Range 0 .. 1. Default 1. */
  abscission01: number;
  /** Dead Leaves Kept: the share of the bare nodes below foliageStart01 that keep their dead
   * leaf, dry and hanging down the axis (a sugarcane's trash, a ripening cereal's lower
   * leaves), coloured rosette.deadLeafAlbedo. Simple leaves only. 0 = all shed. Range 0 .. 1. Default 0. */
  deadLeavesKept01: number;
  /** Foliage Clumping Index (shade share). Range 0.05 .. 1. Default 1. */
  clumpingIndex01: number;
  /** Margin Variegation. Range 0 .. 1. Default 0. */
  variegation01: number;
  /** Pinnate: pinna pairs (1 with terminalLeaflet = trifoliolate). Palmate: lobes, at least 3. Range 1 .. 60. Default 8. */
  pinnaPairCount: number;
  /** Sub-Pinnae (bipinnate). Range 1 .. 12. Default 5. */
  subPinnaPairCount: number;
  /** Pinna Length (of the frond). null = auto. Range 0 .. 0.5. Default null. */
  pinnaLengthRatio: number | null;
  /** Where along the blade (0 base .. 1 tip) a frond's longest pinnae stand: its outline
   * sin(π u^e) with u^e = 0.5 here, shorter pinnae below and above (0.45: a lanceolate fern
   * frond's). null = about 0.34 (e = 0.65). Range 0.15 .. 0.8. Default null. */
  pinnaPeak01: number | null;
  /** Terminal Leaflet (odd-pinnate). Default false. */
  terminalLeaflet: boolean;
  /** Pinna Angle to Rachis. Range 10 .. 90. Default 59.8. */
  pinnaAngleDeg: number;
  /** Pinna Sweep toward Apex. Range 0 .. 60. Default 0. */
  pinnaApexSweepDeg: number;
  /** Pinna Droop below Frond. Range -40 .. 70. Default 0. */
  pinnaDroopDeg: number;
  /** Interjected leaflets: one small pair between each two pinna pairs of a once-pinnate leaf on a
   * branching axis (a potato's, a tomato's), each this share of the leaflet envelope's length
   * there. 0 = none. Range 0 .. 0.6. Default 0. */
  interjectedLeafletRatio: number;
  /** Palmate Fan Half-Spread: of a palmate leaf's leaflets, and of a palmately lobed blade's lobes. Range 15 .. 175. Default 65.89. */
  palmateHalfSpreadDeg: number;
  /** Crozier turns on young fronds. Range 0 .. 14. Default 0. */
  circinateCoil: number;
  /** Rachis / Stipe Radius (of the frond). Range 0.001 .. 0.02. Default 0.008. */
  rachisRadiusRatio: number;
  /** Cladode Width (× radius). Read for the whole plant: set on orders[0] only. Range 0.5 .. 8. Default 1.45. */
  cladodeWidthRatio: number;
  /** Cladode Thickness (× radius). Read for the whole plant: set on orders[0] only. Range 0.1 .. 1.5. Default 0.42. */
  cladodeThicknessRatio: number;
  /** Cladode Pad Profile: 0 even .. 1 oval pads (obovate: a wedge from the joint, widest past the
   * middle, a round end; a pad borne on one is seated out at its rim). Read for the whole plant: set on orders[0] only. Range 0 .. 1. Default 0. */
  cladodeOvalProfile01: number;
  /** Sinus angle (degrees) at a peltate pad's notch (0 = entire). null = auto. Default null. */
  padSinusDeg: number | null;
  /** Primary veins radiating from a peltate pad's centre, drawn paler, meeting in a pale navel
   * over the petiole; 0 = none. Range 0 .. 40. Default 0. */
  padVeinCount: number;
  /** Pitcher Hood (× mouth width). Range 0 .. 2. Default 0. */
  pitcherHoodRatio: number;
  /** Pitcher Wing (× tube radius). Range 0 .. 2. Default 0. */
  pitcherWingRatio: number;
  /** Pitcher Lip Roll (× mouth radius). Range 0 .. 0.4. Default 0. */
  pitcherLipRatio: number;
  /** Pitcher Mouth Slope (× mouth width). Range 0 .. 1.5. Default 0. */
  pitcherMouthSlopeRatio: number;
  /** Node Sheath (× internode). Range 0 .. 1.5. Default 0. */
  nodeSheathRatio: number;
  /** Node sheaths up to this fraction of the axis. Range 0 .. 1. Default 1. */
  nodeSheathExtent01: number;
  /** Albedo: abaxial.
   * Measured, a leaf's underside: as its upper side or paler, up to 0.5 where hairs or wax
   * whiten it (whitebeam, olive). Range 0.01 .. 0.5 each channel. Default [0.065, 0.144, 0.061]. */
  abaxialAlbedo: VerdantAlbedo;
  /** Albedo: leaf spring.
   * Measured, green tissue (leaf spectra over the sRGB primaries; the ColorChecker foliage
   * patch is [0.095, 0.15, 0.056]): green about 0.05 .. 0.15, pale young growth up to 0.2;
   * chlorophyll absorbs much of the red and blue, not all. Read for the whole plant: set on orders[0] only. Range 0.01 .. 0.2 each channel. When green is its largest channel: red 0.45 .. 0.9 and blue 0.2 .. 0.8 of the green. Default [0.09, 0.2, 0.04]. */
  springAlbedo: VerdantAlbedo;
  /** Albedo: leaf summer.
   * Measured, green tissue (leaf spectra over the sRGB primaries; the ColorChecker foliage
   * patch is [0.095, 0.15, 0.056]): green about 0.05 .. 0.15, pale young growth up to 0.2;
   * chlorophyll absorbs much of the red and blue, not all. Read for the whole plant: set on orders[0] only. Range 0.01 .. 0.2 each channel. When green is its largest channel: red 0.45 .. 0.9 and blue 0.2 .. 0.8 of the green. Default [0.067, 0.148, 0.03]. */
  summerAlbedo: VerdantAlbedo;
  /** Albedo: leaf autumn.
   * Measured, autumn leaves: carotenoid yellows about 0.3 .. 0.6 of red and green light,
   * anthocyanin reds about 0.2 .. 0.5 of red light; blue 0.01 .. 0.08. Range 0.01 .. 0.65 each channel. Default [0.638, 0.12, 0.012]. */
  autumnAlbedo: VerdantAlbedo;
  /** Albedo: variegation.
   * Measured, tissue without chlorophyll (white or cream variegation): about 0.5 .. 0.8. Range 0.02 .. 0.8 each channel. Default [0.708, 0.791, 0.366]. */
  variegationAlbedo: VerdantAlbedo;
  /** Albedo: sheath.
   * Measured, dead and dry tissue (straw, dead leaves, old wood): about 0.1 .. 0.5, palest in
   * straw. Read for the whole plant: set on orders[0] only. Range 0.02 .. 0.6 each channel. Default [0.479, 0.371, 0.144]. */
  sheathAlbedo: VerdantAlbedo;
  /** Albedo: stipe.
   * Measured, dead and dry tissue (straw, dead leaves, old wood): about 0.1 .. 0.5, palest in
   * straw. Range 0.02 .. 0.6 each channel. Default [0.147, 0.102, 0.042]. */
  stipeAlbedo: VerdantAlbedo;
  /** Albedo: midrib; null = the leaf's, paler.
   * Measured, green tissue: as the leaf's (red about 0.45 .. 0.9 and blue 0.2 .. 0.8 of the
   * green), a pale midrib or vein up to 0.4. Range 0.01 .. 0.4 each channel. Default null. */
  midribAlbedo: VerdantAlbedo | null;
  /** Albedo: petiole; null = the leaf's, a little darker. The leaf stalk's own colour, in every
   * season (a rhubarb's or chard's red stalks, a celery's pale ones).
   * Measured: green stalks as the leaf's; red stalks (anthocyanin) about 0.05 .. 0.4 red over
   * 0.01 .. 0.1 green; pale blanched stalks up to 0.5. Range 0.01 .. 0.6 each channel. Default null. */
  petioleAlbedo: VerdantAlbedo | null;
}

/** Needles (leaf.complexity Needle). */
export interface VerdantNeedles {
  /** Needles per Metre of Shoot. Range 50 .. 3000. Default 600. */
  perM: number;
  /** Needle Angle to Shoot. Range 10 .. 90. Default 55. */
  angleDeg: number;
  /** Needles per Fascicle: a bundle from one point on the shoot (a pine's 2, 3 or 5). Range 1 .. 5. Default 1. */
  perFascicle: number;
  /** Needled Segment (one instance) Length. Range 0.01 .. 0.2. Default 0.05. */
  segmentLengthM: number;
  /** Scale Leaves: the width of a shoot clothed in pressed scale leaves, drawn as one scaly cord in
   * place of needles (0: needles; a cypress's, a juniper's, a thuja's). Range 0 .. 0.02. Default 0. */
  scaleShootWidthM: number;
  /** Scale-leaf Spray Flatness (0 a round cord, turned any way .. 1 a flat one, lying level: a
   * thuja's). Range 0 .. 1. Default 0. */
  sprayFlatness01: number;
}

/** Spurs (short shoots) and their leaves. */
export interface VerdantShortShoots {
  /** Short Shoots (share of buds). Range 0 .. 1. Default 0. */
  share01: number;
  /** Leaves per Short Shoot. Range 1 .. 40. Default 5. */
  leafCount: number;
  /** Short Shoot Length (of leaf size). Range 0.02 .. 1. Default 0.2. */
  lengthRatio: number;
  /** Short Shoot Angle to Axis. Range 10 .. 90. Default 50. */
  angleDeg: number;
  /** Spur Leaf Spread. Range 10 .. 110. Default 60. */
  leafSpreadDeg: number;
}

/** Spines and areoles. */
export interface VerdantSpines {
  /** Radial Spines per Areole. Range 1 .. 24. Default 5. */
  radialCount: number;
  /** Radial Spine Spread. Range 0 .. 90. Default 49.46. */
  radialSpreadDeg: number;
  /** Central Spines. Range 0 .. 8. Default 0. */
  centralCount: number;
  /** Central Spine Spread. Range 0 .. 60. Default 20. */
  centralSpreadDeg: number;
  /** Central spine length (× radial length). Range 0.5 .. 4. Default 1.6. */
  centralLengthRatio: number;
  /** Spine Length Variation. Range 0 .. 1. Default 0. */
  lengthJitter01: number;
  /** Spine Base Width (of length). Range 0.01 .. 0.2. Default 0.067. */
  baseWidthRatio: number;
  /** Areole Felt Pad (of spine length). Range 0 .. 0.5. Default 0. */
  areoleRatio: number;
  /** Albedo: spine.
   * Measured, spines and hairs: dark brown about 0.05, white up to about 0.7. Range 0.02 .. 0.8 each channel. Default [0.672, 0.604, 0.392]. */
  radialAlbedo: VerdantAlbedo;
  /** Albedo: central spine.
   * Measured, spines and hairs: dark brown about 0.05, white up to about 0.7. Range 0.02 .. 0.8 each channel. Default [0.147, 0.093, 0.058]. */
  centralAlbedo: VerdantAlbedo;
  /** Albedo: areole.
   * Measured, spines and hairs: dark brown about 0.05, white up to about 0.7. Range 0.02 .. 0.8 each channel. Default [0.323, 0.283, 0.212]. */
  areoleAlbedo: VerdantAlbedo;
}

/** The stem's armature: stipular spines in pairs at the nodes (acacias), prickles from the
 * bark along it (roses, brambles). */
export interface VerdantArmature {
  /** Stipular spines: a pair at each node, either side of the leaf (0: none). Range 0 .. 0.12. Default 0. */
  stipularSpineLengthM: number;
  /** Stipular Spine Angle to the Stem. Range 10 .. 90. Default 60. */
  stipularSpineAngleDeg: number;
  /** Prickles per metre of stem (0: none). Range 0 .. 200. Default 0. */
  pricklesPerM: number;
  /** Prickle Length. Range 0.001 .. 0.03. Default 0.006. */
  prickleLengthM: number;
  /** Prickle Angle to the Stem's Tip (over 90: hooked back). Range 30 .. 160. Default 110. */
  prickleAngleDeg: number;
  /** Albedo: spines and prickles on the stem.
   * Measured, spines and hairs: dark brown about 0.05, white up to about 0.7. Range 0.02 .. 0.8 each channel. Default [0.479, 0.397, 0.254]. */
  albedo: VerdantAlbedo;
}

/** Where the plant grows: gravity, light, wind, water. */
export interface VerdantEnvironment {
  /** Gravity (m/s²). 0 orbit, 1.62 the Moon, 3.72 Mars. Weight (sag, droop, the crop's bend, what
   * hangs or falls) is linear in it; what the plant senses of it saturates (gravitySenseHalfG).
   * Below 1 g the main axis follows the light harder (up to 0.3 g), laterals stand out toward a
   * right angle, nutation weakens, and roots run shallow, wander and turn from the light:
   * docs/gravity.md. Range 0 .. 15. Default 9.81. */
  gravityMps2: number;
  /** Gravity Sensing: Half Response At (g; 0 = linear in g). The sensed share of gravity is s(1 + h)
   * / (s + h), s in Earth gravities and h this value: 0 at 0 g, 1 at 1 g, with 0.1 about 0.69 on
   * the Moon and 0.87 on Mars. It scales the gravitropism of stems, peduncles, fruit and roots. 0.1
   * is our fit to responses that fade between 0.1 and 0.3 g. Range 0 .. 1. Default 0.1. */
  gravitySenseHalfG: number;
  /** Gravimorphism: Build Adapts to Gravity. 0 off. 1 is about the microgravity response of
   * etiolated seedlings and young Arabidopsis inflorescences (about +16% to +45% length, a weaker
   * base): stems 18% longer, 4% slimmer and 24% less stiff at 0 g. Off by default: flight studies
   * of lit plants disagree in sign. Range 0 .. 4. Default 0. */
  gravimorphism: number;
  /** Gravimorphism: Built as in 0 g Below. Range 0.01 .. 1. Default 0.25. */
  gravimorphismFloorG: number;
  /** Light Azimuth. Plant frame, from +X toward +Z. Range 0 .. 360. Default 45. */
  lightAzimuthDeg: number;
  /** Light Elevation. Above the horizontal. Range -20 .. 90. Default 62. */
  lightElevationDeg: number;
  /** Season. The time of year shown: 0 start of spring .. 1 end of winter
   * (leaves' colour and fall, flowers and fruit by the growth dates); only what's drawn,
   * not what's built. Range 0 .. 1. Default 0.32. */
  season01: number;
  /** Share of diffuse sky light against the sun. Range 0 .. 1. Default 0. */
  skyLight01: number;
  /** Beer-Lambert light extinction coefficient of foliage. Range 0 .. 1.5. Default 0.5. */
  lightExtinctionK: number;
  /** Wind Strength. Range 0 .. 1. Default 0.25. */
  windStrength01: number;
  /** Wind speed at windStrength01 = 1. Range 1 .. 20. Default 6. */
  windSpeedAtFullMps: number;
  /** Water Surface Y (m). 0 = no water. Range 0 .. 8. Default 0. */
  waterSurfaceHeightM: number;
  /** Fluid Current. Range 0 .. 1. Default 0. */
  fluidCurrent01: number;
  /** Epiphyte Substrate Tilt. Epiphyte mount. Range 0 .. 90. Default 0. */
  substrateTiltDeg: number;
  /** Ground Slope (deg). The soil's incline under the plant: lateral roots run
   * along it and aerial roots anchor on it. The stems stay upright. 0 = level. Range 0 .. 60. Default 0. */
  groundSlopeDeg: number;
  /** Ground Aspect (deg). The downhill bearing of the slope, about the up axis
   * from +x towards +z (as lightAzimuthDeg). Range 0 .. 360. Default 0. */
  groundAspectDeg: number;
  /** Root Medium. What the roots grow in. Out of soil the roots hang from the collar (pale,
   * fine and dense in 'WaterCulture'; longer, sparser and wandering in 'Mist'; short dry stubs
   * with 'None') and groundSlopeDeg does not apply. The plant grows by the vigor its roots have
   * in the medium (roots.vigorInSoil01 and the three beside it): stunted below 1, dying back
   * below about 0.6, dead as a seedling at 0 (docs/root-media.md). Default "Soil". */
  rootMedium: VerdantRootMedium;
  /** The site's climate and soil (docs/site.md). Each is null when not given, and then does
   * not act. The plant answers each by its tolerance (`ecology`): within it the plant is
   * exactly as without the value; toward a limit it is dwarfed, thinned, yellowed or dying
   * back, each factor in its own way; at or past a limit it is a dead seedling
   * (PlantOutput.site.dead). The factor it tolerates least sets its size.
   * Mean temperature of the warmest month (°C): the growing season's warmth. Toward its cool
   * limit a plant is dwarfed and trained by the wind (krummholz), which is what makes a tree
   * line. Default null. */
  warmestMonthMeanC: number | null;
  /** Mean temperature of the coldest month (°C): toward its cold limit frost kills a plant's shoots
   * back from their tips. Default null. */
  coldestMonthMeanC: number | null;
  /** Soil moisture through the growing season, 0 dry .. 0.5 moist .. 1 waterlogged. Dry: smaller and
   * fewer leaves, shoots dying back (a succulent shrivels instead), deeper roots. Sodden:
   * yellowing, a shallow root plate, shoots dying back (a succulent rots at the foot). Roots in
   * soil only. Range 0 .. 1. Default null. */
  soilMoisture01: number | null;
  /** Depth of soil the roots can use (m). Less than the plant needs (ecology.soilDepthNeededM)
   * dwarfs it and flattens its roots. Roots in soil only. Default null. */
  soilDepthM: number | null;
  /** Soil fertility, 0 barren .. 1 rich. Less than the plant needs (ecology.soilFertilityNeeded01)
   * dwarfs and yellows it. Roots in soil only. Range 0 .. 1. Default null. */
  soilFertility01: number | null;
  /** Soil pH (acid below 7, lime-rich above). Outside the plant's range it yellows and is dwarfed.
   * Roots in soil only. Range 3 .. 9. Default null. */
  soilPH: number | null;
  support: VerdantSupport;
}

/** A support the plant grows on (a scene prop, meshes.support). */
export interface VerdantSupport {
  /** Support / Obstacle. None, Stake, Trellis, Mesh, Pergola, Pillar, Wall, Pod. Default "None". */
  kind: VerdantSupportKind;
  /** Support Height. Range 0.3 .. 5. Default 2. */
  heightM: number;
  /** Support Offset. Range 0 .. 1. Default 0.12. */
  offsetM: number;
  /** Support Span. Range 0.3 .. 5. Default 2. */
  spanM: number;
  /** Wire / Rafter Spacing. Range 0.05 .. 1. Default 0.3. */
  wireSpacingM: number;
  /** Lowest Wire. Range 0 .. 2. Default 0.6. */
  lowestWireM: number;
  /** Post Radius. Range 0.005 .. 0.1. Default 0.025. */
  postRadiusM: number;
  /** Albedo of the support (post, wires, wall).
   * Weathered wood about 0.1 .. 0.3, galvanised wire and painted posts up to 0.85. Range 0.02 .. 0.85 each channel. Default [0.254, 0.171, 0.093]. */
  albedo: VerdantAlbedo;
}

/** Time: years to maturity, seasons of foliage. */
export interface VerdantGrowth {
  /** Years To Maturity. Range 1 .. 200. Default 1. */
  yearsToMaturity: number;
  /** Leaf Longevity (Years on the Shoot). Years of growth that keep leaves. Range 0.5 .. 40. Default 3. */
  foliageSeasons: number;
  /** Leaf Litter (Years on the Ground): how long a leaf (or needle shoot) that has fallen lies
   * on the ground under the plant before it has rotted away, drawn there as instances in
   * rosette.deadLeafAlbedo (InstanceSet.litter); 0 none. Measured, to about a third left:
   * ash, alder, maple about 1; oak, beech, chestnut 2 .. 3; pine and spruce needles 3 .. 5. Range 0 .. 10. Default 0. */
  leafLitterYears: number;
  /** How long, as at most this fraction of yearsToMaturity, a young plant's coarse axes carry
   * stand-in leaves (0..1). Default 0.15. */
  juvenileFoliage01: number;
  /** Flowering Asynchrony (Phenology Spread). Each flower's own stage, ± this
   * share of the bud → ripe stages. Range 0 .. 0.5. Default 0. */
  phenologySpread01: number;
  /** The plant's year (season 0 = start of spring, 1 = end of winter; a time past 1 is the
   * next year). Full bloom. Default 0.25. */
  bloomTimeYears: number;
  /** How long a flower lasts, bud to wilted (about bloomTimeYears: open from half of it
   * before); its stalk grows over the half before the bud, and the fruit sets as it
   * wilts, about three weeks. The whole plant's flowering spreads further by
   * phenologySpread01. Default 0.06. */
  floweringTimeYears: number;
  /** Fruit ripe (after bloomTimeYears; may pass 1: fruit over winter, two-year cones). Default 0.55. */
  ripeTimeYears: number;
  /** Fruit falls; null: a quarter year after ripe. At 0 g nothing falls: the fruit stays till the
   * next sets. Default null. */
  fruitFallTimeYears: number | null;
  /** Leaves come out (bud burst): the leaves that fall (the share abscission01 says) are
   * bare until then and unfold to full size over the next 0.07 (later ones up to 0.03
   * after); the others stay all year. Default 0.1. */
  leafOutTimeYears: number;
  /** Leaves start turning to their autumn colour (full 0.36 later, as far as abscission
   * turns them). Default 0.42. */
  leafAutumnTimeYears: number;
  /** Leaves start falling (the share abscission says, over the next 0.12). At 0 g nothing falls: a
   * shed leaf stays in place till the next takes it, so the plant is in leaf all year. Default 0.65. */
  leafFallTimeYears: number;
  /** A herbaceous plant's shoots die down: from this time of year its green stems turn to
   * wood.deadBarkAlbedo over the next 0.08, standing dead till spring (PlantOutput.tubes.dieDown).
   * null = never (a woody or evergreen plant). Range 0 .. 1. Default null. */
  shootDieDownTimeYears: number | null;
}

/** Plant-level architecture. */
export interface VerdantHabit {
  /** Growth Form. BranchingAxes, BasalRosette, ApicalRosette, CaespitoseTussock. Default "BranchingAxes". */
  meristemLayout: VerdantMeristemLayout;
  /** Basal Stems (a hedgerow's plants, when in a row). Range 1 .. 60. Default 1. */
  basalStemCount: number;
  /** Radius (m) of the ring the basal stems rise from. Default 0.16. */
  basalCrownRadiusM: number;
  /** A planted row: the basal stems stand evenly along a row this long (m) instead of in the ring (a
   * hedgerow's). 0 = the ring. Range 0 .. 30. Default 0. */
  stemRowLengthM: number;
  /** Clonal Stand: the basal stems rise over a patch this radius (m), off creeping rhizomes or
   * rooting stems, instead of from the ring; the farther out a stem stands, the later it emerged
   * (clonalEdgeEmergence01), so the stand is youngest and lowest at its edge. 0 = the ring. Range 0 .. 15. Default 0. */
  clonalSpreadM: number;
  /** When a clonal stand's outermost stems emerged, as a fraction of the time to maturity; nearer
   * ones emerged in proportion to their distance from the centre. Range 0 .. 0.9. Default 0.6. */
  clonalEdgeEmergence01: number;
  /** Basal Spread. Range 0 .. 78. Default 2. */
  basalSpreadAngleDeg: number;
  /** Prostrate (Procumbent) Habit at 1 g. Range 0 .. 1. Default 0. */
  prostrate01: number;
  /** Underground storage organ. None; Taproot: one swollen root straight down, in the fruit's mature
   * colour; StolonTubers: stolons from the stem bases, each ending in a tuber (tubers, a plant of
   * branching axes only). Default "None". */
  subterraneanOrgan: VerdantSubterraneanOrgan;
  /** Taproot Shoulder: the share of a Taproot's length standing above the soil, the rosette's
   * leaves rising from its top (a beetroot's or a globe radish's shoulder, a bulbing onion's
   * upper half). 0 = all of it below. Range 0 .. 0.8. Default 0. */
  taprootExposed01: number;
  /** Twig Clusters: Max Size. Subtrees (an axis of order 1 or more with everything on it)
   * whose axes total at most this fraction of the main axis's length become instances of
   * cluster templates (Template kind 'cluster'), shared by every seed. 0 = off. Range
   * 0 .. 0.5. Default 0. */
  clusterMaxSizeRatio: number;
  /** Twig Clusters: Templates. The pool's size per settings and age step. Range 4 .. 64. Default 32. */
  clusterTemplateCount: number;
  /** Twig Clusters: Age Step. The pool is baked at the age rounded to this step. Range
   * 0.02 .. 1. Default 0.1. */
  clusterAgeStep01: number;
}

/** Wood: the pipe model, thickening, stiffness, bark. */
export interface VerdantWood {
  /** Pipe Model. Tips, LeafArea. Default "LeafArea". */
  pipeModel: VerdantPipeModel;
  /** Pipe Model Exponent. Range 1.8 .. 3.0. Default 2.25. */
  pipeModelExponent: number;
  /** Wood Area per Leaf Area. m² per m². Range 0.00002 .. 0.004. Default 0.0002. */
  woodAreaPerLeafArea: number;
  /** Disused Pipes per Year of Wood Age. Range 0 .. 2. Default 0.13. */
  disusedPipesPerYear: number;
  /** Root flare: base radius multiplier over the lowest part of the trunk. Default 1.4. */
  rootFlareRatio: number;
  /** Caudex Swelling (Pachycaul). The bulge's added fraction of radius (to 1.4). Range 0 .. 1.4. Default 0. */
  caudexSwelling: number;
  /** Stem Water Storage (Succulence): 0 = none, 1 = a succulent stem. A plant failing in its rooting
   * medium (environment.rootMedium) dies back from its shoot tips without it; with it the tips live
   * on the store, the base rots in a wet medium and the stems shrivel in none. Range 0 .. 1. Default 0. */
  stemWaterStorage01: number;
  /** Caudex Peak Height. Range 0.15 .. 0.85. Default 0.45. */
  caudexPeakHeight01: number;
  /** Plank Buttress Flanges. Range 0 .. 10. Default 0. */
  buttressFlangeCount: number;
  /** Buttress Reach. × local radius. Range 0 .. 1.4. Default 0. */
  buttressReachRatio: number;
  /** Rib Count. Range 4 .. 18. Default 10. */
  ribCount: number;
  /** Rib Depth. × radius. Range 0 .. 0.4. Default 0. */
  ribDepthRatio: number;
  /** Internode Constriction: a waist midway between two nodes, the stem narrowed there by this
   * fraction of its radius and full again at the nodes. Independent of the nodal ring: a stem
   * may have both. Range 0 .. 0.85. Default 0. */
  internodeConstriction01: number;
  /** Nodal Ring Bulge (Culm): a ring at each node, the stem swollen there by this × radius
   * between shoulders 0.12 of an internode either side. Range 0 .. 0.5. Default 0. */
  nodalRingBulgeRatio: number;
  /** Junction Weld: shading blend at junctions. Range 0 .. 3. Default 1. */
  junctionWeld: number;
  /** Branch Collar Swelling: a side branch thickened where it leaves its parent, out to 1.5 of its
   * radii beyond the bark. Range 0 .. 1. Default 0. */
  branchCollar01: number;
  /** Knots: where a branch was shed, a rounded stub of its wood left on the stem, grown over
   * (occluded) as the stem thickens on; × the shed branch's base radius, 0 = none. Range 0 .. 1.5. Default 0. */
  knotSizeRatio: number;
  /** Burls: rounded, lumpy outgrowths of the wood on the trunk and main limbs, per metre of them. Range 0 .. 4. Default 0. */
  burlsPerM: number;
  /** Burl size, × the stem's radius where it grows. Range 0.1 .. 1.2. Default 0.45. */
  burlSizeRatio: number;
  /** Joint Constriction (ribbed and cladode stems). Range 0 .. 0.8. Default 0.42. */
  jointConstriction01: number;
  /** Radius Smoothing at Junctions. Range 0 .. 4. Default 1. */
  junctionRadiusSmoothing: number;
  /** Albedo: bark.
   * Measured, bark: about 0.05 .. 0.3 for most species, white birch bark up to about 0.7. Range 0.02 .. 0.75 each channel. Default [0.095, 0.047, 0.024]. */
  barkAlbedo: VerdantAlbedo;
  /** Albedo: dead bark.
   * Measured, dead and dry tissue (straw, dead leaves, old wood): about 0.1 .. 0.5, palest in
   * straw. Range 0.02 .. 0.6 each channel. Default [0.178, 0.162, 0.133]. */
  deadBarkAlbedo: VerdantAlbedo;
  /** Bark Pattern: what the bark's surface is, for the shader (the wood material's
   * extras.bark; the tubes' geometry does not change). Smooth: none. Furrowed: long ridges
   * and furrows along the stem (oak, ash, poplar). Plated: plates longer than wide between
   * fissures (pine, old pear). Scaly: small overlapping flakes (spruce, apple). PeelingPapery:
   * thin sheets marked by horizontal lines (birch). ExfoliatingPatches: smooth bark shed in
   * patches over fresh bark (plane, eucalyptus). Fibrous: fine strands along the stem
   * (redwood, juniper, vines). Lenticellate: smooth with horizontal lenticels (cherry).
   * RingScarred: a leaf scar round the stem every barkPatternScaleM (palms, bamboo, papaya).
   * LeafBases: a lattice of old leaf bases (date palm, cycad). Default "Smooth". */
  barkPattern: VerdantBarkPattern;
  /** Bark Pattern Size (m): a plate's or a flake's width, the spacing of furrows, lenticel
   * lines, rings or leaf bases. Stems thinner than a fifth of it are smooth, the pattern full
   * on those wider than four fifths. Range 0.002 .. 0.5. Default 0.03. */
  barkPatternScaleM: number;
  /** Bark Relief: how deep the pattern is, 0 colour alone. Range 0 .. 1. Default 0.5. */
  barkRelief01: number;
  /** Albedo: the bark pattern's second albedo: furrows and fissures, the fresh bark under
   * shed patches, lenticels, scars.
   * Measured, bark: about 0.05 .. 0.3 for most species, white birch bark up to about 0.7. Range 0.02 .. 0.75 each channel. Default [0.027, 0.02, 0.02]. */
  barkSecondaryAlbedo: VerdantAlbedo;
  /** Old Bark: the stem radius past which the bark is the old bark, its own pattern and colour (0:
   * one bark all over; a birch's black fissured base, a pine's grey plates under its orange upper
   * trunk). Range 0 .. 1. Default 0. */
  oldBarkFromRadiusM: number;
  /** Old Bark Pattern. Default "Furrowed". */
  oldBarkPattern: VerdantBarkPattern;
  /** Albedo: old bark.
   * Measured, bark: about 0.05 .. 0.3 for most species, white birch bark up to about 0.7. Range 0.02 .. 0.75 each channel. Default [0.042, 0.032, 0.024]. */
  oldBarkAlbedo: VerdantAlbedo;
  /** Young Bark: the stem radius below which the bark is the young shoots' own colour (0: none;
   * a birch's or an aspen's red-brown twigs under its white limbs, a dogwood's red shoots). Range 0 .. 0.2. Default 0. */
  youngBarkToRadiusM: number;
  /** Albedo: young bark.
   * Measured, bark: about 0.05 .. 0.3 for most species, white birch bark up to about 0.7. Range 0.02 .. 0.75 each channel. Default [0.09, 0.04, 0.025]. */
  youngBarkAlbedo: VerdantAlbedo;
  /** Albedo: stem green.
   * Measured, green tissue (leaf spectra over the sRGB primaries; the ColorChecker foliage
   * patch is [0.095, 0.15, 0.056]): green about 0.05 .. 0.15, pale young growth up to 0.2;
   * chlorophyll absorbs much of the red and blue, not all. Range 0.01 .. 0.2 each channel. When green is its largest channel: red 0.45 .. 0.9 and blue 0.2 .. 0.8 of the green. Default [0.083, 0.183, 0.037]. */
  greenStemAlbedo: VerdantAlbedo;
}

/** Roots above ground and below. */
export interface VerdantRoots {
  /** Aerial Root Density. Range 0 .. 3.5. Default 0. */
  aerialRootDensity: number;
  /** Lateral roots from each stem's base: a woody plant's thick structural roots, their shoulders
   * flaring above the soil (a bonsai's nebari) before they run on under it; a herb's or grass's
   * fibrous roots, thin and steeper. Each forks. 0 = none; a negative value = auto by habit (6
   * woody, 8 herbaceous, 12 rosette). Range -1 .. 24. Default -1. */
  lateralRootCount: number;
  /** A lateral root's reach at maturity (m), at least 0.02; a negative value = auto from plant
   * height. Range -1 .. 20. Default -1. */
  lateralRootLengthM: number;
  /** How steeply lateral roots dip below the soil surface (degrees) at 1 g, down to a fifth of it at
   * 0 g; a negative value = auto (12 woody, 45 fibrous). Range -1 .. 80. Default -1. */
  lateralRootDipDeg: number;
  /** Whether roots in soil are output below its surface. false: a root ends at its first point
   * deeper than its own radius and one that starts deeper is left out, for a scene whose ground
   * hides them (a tuber's stolon, and roots out of soil, are output whole). Default true. */
  belowGround: boolean;
  /** Vigor with the roots in soil (environment.rootMedium 'Soil'): 0 = cannot live in it, 1 =
   * thrives. Below 1 the plant is stunted and bears less, below about 0.6 its shoots die back from
   * their tips, at 0 it dies as a seedling. With 1 in soil the plant is exactly as without these
   * tolerances. Range 0 .. 1. Default 1. */
  vigorInSoil01: number;
  /** Vigor with the roots in aerated nutrient solution ('WaterCulture'), as vigorInSoil01: low for a
   * plant that rots in standing water. Range 0 .. 1. Default 0.8. */
  vigorInWaterCulture01: number;
  /** Vigor with the roots hanging in misted air ('Mist'), as vigorInSoil01: 1 for an epiphyte. Range 0 .. 1. Default 0.8. */
  vigorInMist01: number;
  /** Vigor bare-rooted, with no medium and no water supply ('None'), as vigorInSoil01: above 0 only
   * for a plant that lives on stored water or on the air's. Range 0 .. 1. Default 0. */
  vigorBareRooted01: number;
  /** Aerial Roots Far Out on Limbs (null = First Found). Range 0 .. 1. Default null. */
  aerialRootSpread01: number | null;
  /** Albedo: velamen (an epiphyte's aerial roots), and a tuber plant's stolons.
   * Measured, roots, tubers and runners: about 0.1 .. 0.6 (velamen whitish when dry). Range 0.02 .. 0.7 each channel. Default [0.342, 0.418, 0.275]. */
  velamenAlbedo: VerdantAlbedo;
}

/** What the species tolerates of a site (environment.warmestMonthMeanC and the values beside
 * it; docs/site.md). A range's limits are where the plant cannot live; it is at full vigor a
 * margin inside each (4 °C of summer warmth, 6 °C of winter cold, 0.15 of moisture, 0.75 of
 * pH) and falls linearly to 0 at the limit. A null limit is no limit. The values are
 * judgement set to put species in the order field botany knows, not measurements.
 * PlantOutput.site, and the core's site() without growing a plant, give the vigor these
 * make of a site: what a world uses to choose which species grow where. */
export interface VerdantEcology {
  /** Coolest warmest month it lives in (°C): about 10 for trees, less for dwarf shrubs and tundra
   * herbs. Default 10. */
  warmestMonthMinC: number | null;
  /** Hottest warmest month it lives in (°C). Default 30. */
  warmestMonthMaxC: number | null;
  /** Coldest coldest month it lives in (°C): its winter hardiness. Default -20. */
  coldestMonthMinC: number | null;
  /** Mildest coldest month it lives in (°C): a plant that needs a winter. null = any. Default null. */
  coldestMonthMaxC: number | null;
  /** Driest soil it lives in (environment.soilMoisture01). Range 0 .. 1. Default 0.25. */
  soilMoistureMin01: number | null;
  /** Wettest soil it lives in. Range 0 .. 1. Default 0.8. */
  soilMoistureMax01: number | null;
  /** The soil depth it needs for its full size (m); on less its vigor is the share it has. Default 0.5. */
  soilDepthNeededM: number;
  /** The soil fertility it needs for its full size; on barren soil its vigor falls to 0.4. Range 0 .. 1. Default 0.4. */
  soilFertilityNeeded01: number;
  /** Most acid soil it lives in (pH). Default 5. */
  soilPHMin: number | null;
  /** Most alkaline soil it lives in (pH). Default 7.5. */
  soilPHMax: number | null;
}

export interface VerdantTubers {
  /** Stolons bearing a tuber, on the whole plant, shared round its stems. Range 1 .. 40. Default 8. */
  count: number;
  /** A stolon's run from its stem's base (m): it emerges a quarter of the time to maturity before
   * initiation01 and is fully run by then. Range 0.02 .. 0.6. Default 0.12. */
  stolonLengthM: number;
  /** The depth a stolon levels off at (m) at 1 g: it is diageotropic, so with less gravity sensed it
   * runs shallower and wanders, staying under the surface, and its end goes down far enough to keep
   * its tuber buried. Range 0.02 .. 0.4. Default 0.08. */
  depthM: number;
  /** The largest tuber's length at maturity (m); the others are 0.45 to 1 of it. Range 0.01 .. 0.3. Default 0.08. */
  lengthM: number;
  /** A tuber's length / width. Range 0.6 .. 4. Default 1.3. */
  elongation: number;
  /** When a stolon's tip starts to swell, as a fraction of the time to maturity; the tuber is full
   * size at maturity. Its size follows the plant's age, not the season. Range 0 .. 0.95. Default 0.4. */
  initiation01: number;
  /** Albedo: the tuber's skin (periderm). The stolons take roots.velamenAlbedo.
   * Measured, roots, tubers and runners: about 0.1 .. 0.6 (velamen whitish when dry). Range 0.02 .. 0.7 each channel. Default [0.578, 0.392, 0.138]. */
  skinAlbedo: VerdantAlbedo;
}

/** The pollen-bearing structures of a plant that bears them apart from its seed-bearing ones
 * (a birch's, an oak's or a hazel's catkins, a pine's pollen cones): borne at the tips of
 * the leafy shoots of a plant old enough to flower, out for a few weeks each year, then
 * shed. The seed-bearing structures are the inflorescence group's. */
export interface VerdantStaminate {
  /** None, or Catkin: a slender spike of scales (a pollen cone is a short, stiff one:
   * pendulous01 0). Default "None". */
  layout: VerdantStaminateLayout;
  /** Terminal: together at the shoot's tip (birch, hazel, alder). Axillary: one at each of
   * the shoot's last nodes (oak, walnut, a pine's cluster below the new shoot). Default "Terminal". */
  position: VerdantStaminatePosition;
  /** Catkins a shoot. Range 1 .. 24. Default 2. */
  countPerShoot: number;
  /** The share of shoots that bear them. Range 0 .. 1. Default 0.6. */
  shootShare01: number;
  /** A catkin's length (m). Range 0.004 .. 0.3. Default 0.05. */
  lengthM: number;
  /** A catkin's radius (m). Range 0.0008 .. 0.02. Default 0.004. */
  radiusM: number;
  /** How far it hangs: 0 stands out as its bud points, 1 hangs plumb (less with less gravity). Range 0 .. 1. Default 1. */
  pendulous01: number;
  /** Its albedo in flower.
   * Measured, petals and other floral parts: white petals about 0.6 .. 0.85; a pigmented petal
   * reflects its own colour up to that and absorbs the rest down to about 0.02. Range 0.01 .. 0.85 each channel. Default [0.584, 0.456, 0.098]. */
  albedo: VerdantAlbedo;
  /** When they are fully out (fraction of the year). Range 0 .. 1. Default 0.12. */
  bloomTimeYears: number;
  /** When they are shed. Range 0 .. 1.5. Default 0.24. */
  sheddingTimeYears: number;
}

/** Rosettes and tussocks (habit.meristemLayout). */
export interface VerdantRosette {
  /** Rosette Heading: closing into a bulb. Range 0 .. 1. Default 0. */
  heading01: number;
  /** Rosette: share of inner leaves still emerging. Range 0 .. 0.6. Default 0. */
  emergingLeaves01: number;
  /** Rosette: share of outer leaves dead. Range 0 .. 0.6. Default 0. */
  deadLeaves01: number;
  /** Pitch (degrees from vertical) of a rosette's inner leaves. null = auto. Default null. */
  innerLeafAngleDeg: number | null;
  /** Pitch (degrees from vertical) of a rosette's outer leaves. null = auto. Default null. */
  outerLeafAngleDeg: number | null;
  /** Droop (degrees) of an apical rosette's outer leaves (20..170). null = auto. Default null. */
  crownDroopDeg: number | null;
  /** Furled leaves: an apical rosette's youngest simple leaves still rolled up into a spike
   * (convolute vernation: a banana's cigar leaf). Range 0 .. 3. Default 0. */
  furledLeaves: number;
  /** Dead leaf collapse: an apical rosette's dead leaves (deadLeaves01) folded shut along the
   * midrib, shrunk across and hanging straight down the stem; it scales with the leaf's weight
   * (none at 0 g). Range 0 .. 1. Default 0. */
  deadLeafCollapse01: number;
  /** Suckers: an apical rosette's shoots from the corm round the stem, each a younger stem of the
   * same plant with its own crown (a banana's followers). Range 0 .. 6. Default 0. */
  suckerCount: number;
  /** The first sucker's emergence, as a fraction of the time to maturity: it grows as the plant does
   * from then, so at maturity it is the size the plant had at 1 minus this. Range 0 .. 0.92. Default 0.4. */
  suckerEmergence01: number;
  /** Time between successive suckers' emergence, as a fraction of the time to maturity (none after
   * 0.92). Range 0 .. 0.5. Default 0.2. */
  suckerInterval01: number;
  /** A sucker's distance from the stem's surface, in the stem's base radii (plus its own radius). Range 0.5 .. 6. Default 2.2. */
  suckerSpacingRatio: number;
  /** A sucker's lean out from the stem (degrees from vertical) as it emerges. Range 0 .. 45. Default 12. */
  suckerLeanDeg: number;
  /** Stolons (runners): a basal rosette's stems creeping out over the ground, each rooting a
   * daughter rosette at its tip once fully run (a strawberry's). Range 0 .. 12. Default 0. */
  stolonCount: number;
  /** A stolon's run from the crown to its daughter rosette (m). Range 0.05 .. 2. Default 0.5. */
  stolonLengthM: number;
  /** The first stolon's emergence, as a fraction of the time to maturity; each runs out over the
   * next quarter of it, then roots its daughter. Range 0 .. 0.95. Default 0.3. */
  stolonEmergence01: number;
  /** Time between successive stolons' emergence, as a fraction of the time to maturity. Range 0 .. 0.5. Default 0.1. */
  stolonInterval01: number;
  /** A stolon's radius (m). Range 0.0005 .. 0.01. Default 0.002. */
  stolonRadiusM: number;
  /** A stolon's albedo.
   * Measured, roots, tubers and runners: about 0.1 .. 0.6 (velamen whitish when dry). Range 0.02 .. 0.7 each channel. Default [0.323, 0.102, 0.058]. */
  stolonAlbedo: VerdantAlbedo;
  /** Share (0..1) of leaves that float on the water surface. Default 0. */
  floatingLeaves01: number;
  /** Head Leaves: fraction closing into a head. Range 0 .. 0.9. Default 0. */
  headLeaves01: number;
  /** Head Elongation (height / width). Range 0.5 .. 3. Default 1. */
  headElongation: number;
  /** Head Leaf Wrap. Range 60 .. 176. Default 160. */
  headWrapDeg: number;
  /** Head Outer Leaves Peel Open. Range 0 .. 1.5. Default 0.3. */
  headPeel: number;
  /** Head Blanching (Pale Inner Leaves). Range 0 .. 1. Default 0.6. */
  headBlanch01: number;
  /** Leaf Sheath (pseudostem), × leaf size. Range 0 .. 1.5. Default 0. */
  leafSheathRatio: number;
  /** Crown Leaf Stagger: an apical rosette's leaves leave the stem one above another, the
   * outermost this share of its own length below the tip, the younger ones in proportion
   * higher (a leek's fan, each blade from its own sheath). 0 = all from the tip. Range 0 .. 0.6. Default 0. */
  crownLeafStagger01: number;
  /** Albedo: senescent.
   * Measured, dead and dry tissue (straw, dead leaves, old wood): about 0.1 .. 0.5, palest in
   * straw. Range 0.02 .. 0.6 each channel. Default [0.254, 0.147, 0.047]. */
  deadLeafAlbedo: VerdantAlbedo;
}

/** Where and how flowers are borne. */
export interface VerdantInflorescence {
  /** Inflorescence Type. None, Solitary, Raceme, TieredWhorl, Panicle, Umbel, Capitulum,
   * Strobilus, Spike. A Spike is an unbranched axis of stalkless florets (a cereal ear, a
   * catkin, a cattail), drawn as one template an ear: the spike* fields below size it. Default "None". */
  layout: VerdantInflorescenceLayout;
  /** Inflorescence Position. Terminal, Axillary, Cauliflorous. Default "Terminal". */
  position: VerdantInflorescencePosition;
  /** Terminal Organ. None, BractBud, VegetativeCrown. Default "None". */
  terminalOrgan: VerdantTerminalOrgan;
  /** Most inflorescences on the plant. null = auto. Default null. */
  maxCount: number | null;
  /** Borne Low .. High in Crown (null = First Found). -1 low .. 1 high in the crown. Range -1 .. 1. Default null. */
  heightBias: number | null;
  /** Borne only above this fraction of the crown. Range 0 .. 0.95. Default 0. */
  minHeight01: number;
  /** Peduncle length (m); what it measures depends on the layout. Solitary: the flower's
   * stalk, drawn 0.55 × this (none on a scape, or under a large fruit resting on the
   * ground). Strobilus: not read (a fixed 0.05 m stalk). Capitulum: the head's neck, at
   * least 0.08 × the head's scale, read only when flower.capitulumRadiusM is set. Umbel:
   * the peduncle; its rays are 0.45 × this, at least 0.06 m. Raceme, Panicle and
   * TieredWhorl: the whole rachis (a tussock's spikelet raceme sizes its own; a raceme's
   * lengthens, and its pedicels up to the fruit's radius, until its ripe fruit don't
   * overlap); a panicle's side branches are up to 0.24 × this. Spike: the bare stalk under
   * the spike, bent by peduncleGravitropism (none on a scape). Default 0.16. */
  peduncleLengthM: number;
  /** A ground rosette's scape (its leafless flowering stem) height, × leaf size. null = auto (about
   * 1.1). Range 0.1 .. 5. Default null. */
  scapeHeightRatio: number | null;
  /** Scapes: the flowering stems (a grass's culms) a ground rosette or tussock sends up.
   * null = auto: 6 for a tussock, 3 for a floating rosette, else 1. Range 1 .. 80. Default null. */
  scapeCount: number | null;
  /** A ground rosette's scape radius at its base (m). Range 0.0005 .. 0.08. Default 0.012. */
  scapeRadiusM: number;
  /** Culm Leaves: stem leaves on each scape (a grass's culm), at nodes over its lower two thirds,
   * alternate, each a sheath round the culm most of the way to the next node and a blade arching
   * out from its top, in the leaves' summer albedo. 0 = a bare scape. Range 0 .. 6. Default 0. */
  culmLeafCount: number;
  /** A culm leaf's blade length, × the plant's leaf size; each higher one shorter, the top one (the
   * flag leaf) 0.6 of the lowest. Its width is leaf.laminaAspect × its length. Range 0.05 .. 1.5. Default 0.4. */
  culmLeafLengthRatio: number;
  /** Peduncle Gravitropism at 1 g: -1 up .. 1 down. Range -1 .. 1. Default 0.45. */
  peduncleGravitropism: number;
  /** Tiers along the Rachis. A tiered whorl's and a panicle's tiers along the rachis; a raceme has 2
   * x this many florets, at least 4; the other layouts do not read it. Range 1 .. 16. Default 4. */
  tierCount: number;
  /** Flowers / Branches / Rays per Tier. A tiered whorl's units in each whorl; a panicle's side
   * branches in a tier, fewer toward the tip (to a quarter), at least 2; an umbel's rays; a raceme
   * does not read it. Range 1 .. 20. Default 6. */
  unitsPerTier: number;
  /** Panicle: flowers in the umbellate cluster at each side branch's tip (an agave's); umbel: at
   * each spoke's tip, the spokes then of three lengths (an elder's cyme); 1 = one flower. Range 1 .. 40. Default 1. */
  flowersPerCluster: number;
  /** A spike's length (m): the part of its axis that bears florets. Range 0.005 .. 0.6. Default 0.08. */
  spikeLengthM: number;
  /** A spike's radius at its widest, florets included (m). Range 0.001 .. 0.06. Default 0.008. */
  spikeRadiusM: number;
  /** A spike's florets per metre of its length (4 to 600 are drawn). Range 20 .. 3000. Default 400. */
  spikeFloretsPerM: number;
  /** How far a spike narrows toward its tip (0 a cylinder, 1 to a point). Range 0 .. 1. Default 0.3. */
  spikeTaper01: number;
  /** What a spike's florets are. Scale: overlapping bracts (a catkin, a cattail). Spikelet:
   * plump grains, awned by spikeAwnLengthM (a cereal ear). Both take spikeletAlbedo, turning
   * to spikeletRipeAlbedo at growth.ripeTimeYears, and stand till the fruit's fall. Flower:
   * the flower of the `flower` group at each floret (60 a spike at most), over a calyx
   * that stays on after (lavender, plantain). Default "Spikelet". */
  spikeFloret: VerdantSpikeFloret;
  /** Ranks the florets of a spike stand in (2 a wheat ear's, 6 a six-row barley's). null = a spiral. Range 1 .. 12. Default null. */
  spikeRowCount: number | null;
  /** The awn (bristle) at each floret's tip (m); 0 = awnless. Range 0 .. 0.25. Default 0. */
  spikeAwnLengthM: number;
  /** Arc (degrees, 30..360) a tier's units spread over round the axis. Default 360. */
  unitArcDeg: number;
  /** How far a tier's units point outward (with unitAlong). Default 0.86. */
  unitSplay01: number;
  /** How far a tier's units point along the axis (negative: back down it). Default 0.48. */
  unitAlong: number;
  /** Flowers per Apex (Terminal). Range 1 .. 24. Default 1. */
  flowersPerApex: number;
  /** Apex Flower Ring Angle. Range 0 .. 90. Default 55. */
  apexFlowerAngleDeg: number;
  /** Lone Apex Flower Tilt (deg). Range 0 .. 90. Default 0. */
  apexFlowerTiltDeg: number;
  /** Apex Flowering Chance. Range 0 .. 1. Default 0.48. */
  apexFlowerProb01: number;
  /** Spathe Wrap. Range 0 .. 1. Default 0. */
  spatheWrap01: number;
  /** Albedo: bract.
   * Measured, petals and other floral parts: white petals about 0.6 .. 0.85; a pigmented petal
   * reflects its own colour up to that and absorbs the rest down to about 0.02. Range 0.01 .. 0.85 each channel. Default [0.107, 0.01, 0.027]. */
  bractAlbedo: VerdantAlbedo;
  /** Albedo: stalk.
   * Measured, green tissue (leaf spectra over the sRGB primaries; the ColorChecker foliage
   * patch is [0.095, 0.15, 0.056]): green about 0.05 .. 0.15, pale young growth up to 0.2;
   * chlorophyll absorbs much of the red and blue, not all. Range 0.01 .. 0.2 each channel. When green is its largest channel: red 0.45 .. 0.9 and blue 0.2 .. 0.8 of the green. Default [0.085, 0.188, 0.038]. */
  stalkAlbedo: VerdantAlbedo;
  /** Albedo: spikelet.
   * Measured, dead and dry tissue (straw, dead leaves, old wood): about 0.1 .. 0.5, palest in
   * straw. Range 0.02 .. 0.6 each channel. Default [0.571, 0.539, 0.275]. */
  spikeletAlbedo: VerdantAlbedo;
  /** Albedo: spikelet ripe.
   * Measured, dead and dry tissue (straw, dead leaves, old wood): about 0.1 .. 0.5, palest in
   * straw. Range 0.02 .. 0.6 each channel. Default [0.6, 0.414, 0.14]. */
  spikeletRipeAlbedo: VerdantAlbedo;
}

/** The flower. */
export interface VerdantFlower {
  /** Petal / Tepal Count. Range 3 .. 40. Default 5. */
  petalCount: number;
  /** Petal Length (m): a petal's or tepal's length; a spathe is 1.94 times it (times
   * spatheWrap01). Range 0.003 .. 0.35. Default 0.074. */
  petalLengthM: number;
  /** Flower Variants: how many flower templates the plant's flowers share; each flower
   * takes one by its own draw. Range 1 .. 16. Default 1. */
  variantCount: number;
  /** Petal Jitter: how ragged each flower variant's petals are: each petal's place,
   * length, width and spread. Range 0 .. 1. Default 0. */
  petalJitter01: number;
  /** Corolla Whorls (Double). Range 1 .. 4. Default 1. */
  corollaWhorlCount: number;
  /** Corolla Fusion: free petals .. tube. Range 0 .. 1. Default 0. */
  corollaFusion01: number;
  /** Corolla Cupping: 0 an open corolla, 1 a cup; above 1 the petals stand closed (a tulip's
   * goblet). Range 0 .. 1.5. Default 0. */
  corollaCup: number;
  /** Corolla Tube Width. Range 0.2 .. 2. Default 1. */
  corollaTubeWidthRatio: number;
  /** Floral Symmetry. Actinomorphic, Zygomorphic. Default "Actinomorphic". */
  symmetry: VerdantFloralSymmetry;
  /** Lip Size (× petal). null = auto. Range 0.3 .. 2. Default null. */
  labellumRatio: number | null;
  /** Petal Apex (Pointed↔Rounded). Range 0 .. 1. Default 0. */
  petalApexRoundness01: number;
  /** Petal Curl (Across). Range 0 .. 1. Default 0. */
  petalCurl01: number;
  /** Stamens: how many stand round the flower's centre, in place of a plain centre (0); a lotus's
   * a few hundred round its young receptacle. Range 0 .. 400. Default 0. */
  stamenCount: number;
  /** Stamen length (× petal length). Range 0.05 .. 1.2. Default 0.25. */
  stamenLengthRatio: number;
  /** Capitulum Ray Florets. Range 3 .. 60. Default 12. */
  rayFloretCount: number;
  /** Ray floret series: 1 a single ring; more, a double head whose inner series are shorter and
   * cupped up over the disc (a decorative dahlia's). Range 1 .. 12. Default 1. */
  rayWhorlCount: number;
  /** Ray floret (ligule) width, × the width that fills the disc's rim; ray florets take the petal
   * apex roundness and curl too (quilled rays: curl 1). Range 0.2 .. 3. Default 1. */
  rayWidthRatio: number;
  /** How far the innermost ray series cups up over the disc (degrees; a ball head's close over it). Range 0 .. 170. Default 72. */
  rayInnerCupDeg: number;
  /** Capitulum Receptacle (Disc) Radius (m, null = from Leaves). Range 0.005 .. 0.25. Default null. */
  capitulumRadiusM: number | null;
  /** Disc floret spacing (m): the disc florets, achenes as the head ripens, set this far apart
   * in a golden-angle spiral over the receptacle (a sunflower's about 0.005); null = a smooth disc. Range 0.001 .. 0.02. Default null. */
  discFloretPitchM: number | null;
  /** Open disc florets: the outer share of the disc's radius whose florets are open (anthesis
   * runs from the rim in), drawn in openFloretAlbedo; null = the disc albedo throughout. Range 0 .. 1. Default 0.3. */
  openFloretShare01: number;
  /** Albedo: open disc florets (their corollas and pollen); null = none drawn apart.
   * Measured, petals and other floral parts: white petals about 0.6 .. 0.85; a pigmented petal
   * reflects its own colour up to that and absorbs the rest down to about 0.02. Range 0.01 .. 0.85 each channel. Default null. */
  openFloretAlbedo: VerdantAlbedo | null;
  /** Involucre: the bracts (phyllaries) that cup a capitulum's back, in overlapping series round
   * its rim, in the calyx's albedo; 0 = none. Range 0 .. 120. Default 0. */
  involucreBractCount: number;
  /** Involucral bract length (× disc radius). Range 0.05 .. 1.5. Default 0.35. */
  involucreBractLengthRatio: number;
  /** Ray Length (× disc radius). Range 0.2 .. 4. Default 2.2. */
  rayLengthRatio: number;
  /** Albedo: petal.
   * Measured, petals and other floral parts: white petals about 0.6 .. 0.85; a pigmented petal
   * reflects its own colour up to that and absorbs the rest down to about 0.02. Range 0.01 .. 0.85 each channel. Default [0.85, 0.717, 0.76]. */
  petalAlbedo: VerdantAlbedo;
  /** Albedo of the petal tips, the petal's colour running to it from the base; null = the petal
   * albedo, a little paler at the tip.
   * Measured, petals and other floral parts: white petals about 0.6 .. 0.85; a pigmented petal
   * reflects its own colour up to that and absorbs the rest down to about 0.02. Range 0.01 .. 0.85 each channel. Default null. */
  petalTipAlbedo: VerdantAlbedo | null;
  /** Albedo of the lip (zygomorphic flowers); null = the petal albedo.
   * Measured, petals and other floral parts: white petals about 0.6 .. 0.85; a pigmented petal
   * reflects its own colour up to that and absorbs the rest down to about 0.02. Range 0.01 .. 0.85 each channel. Default null. */
  labellumAlbedo: VerdantAlbedo | null;
  /** Albedo: calyx.
   * Measured, green tissue (leaf spectra over the sRGB primaries; the ColorChecker foliage
   * patch is [0.095, 0.15, 0.056]): green about 0.05 .. 0.15, pale young growth up to 0.2;
   * chlorophyll absorbs much of the red and blue, not all. Range 0.01 .. 0.2 each channel. When green is its largest channel: red 0.45 .. 0.9 and blue 0.2 .. 0.8 of the green. Default [0.075, 0.166, 0.034]. */
  calyxAlbedo: VerdantAlbedo;
  /** Albedo: floral center.
   * Measured, petals and other floral parts: white petals about 0.6 .. 0.85; a pigmented petal
   * reflects its own colour up to that and absorbs the rest down to about 0.02. Range 0.01 .. 0.85 each channel. Default [0.85, 0.547, 0.026]. */
  centerAlbedo: VerdantAlbedo;
  /** Albedo: disc.
   * Measured, petals and other floral parts: white petals about 0.6 .. 0.85; a pigmented petal
   * reflects its own colour up to that and absorbs the rest down to about 0.02. Range 0.01 .. 0.85 each channel. Default [0.262, 0.084, 0.01]. */
  discAlbedo: VerdantAlbedo;
  /** Albedo: ray.
   * Measured, petals and other floral parts: white petals about 0.6 .. 0.85; a pigmented petal
   * reflects its own colour up to that and absorbs the rest down to about 0.02. Range 0.01 .. 0.85 each channel. Default [0.85, 0.389, 0.013]. */
  rayAlbedo: VerdantAlbedo;
}

/** The fruit. */
export interface VerdantFruit {
  /** Fruit Structure. Simple, PackedDrupelets. Default "Simple". */
  aggregation: VerdantPericarpAggregation;
  /** Drupelets (Fruitlets). Range 4 .. 200. Default 22. */
  subunitCount: number;
  /** Fruit Radius (m). Range 0.002 .. 0.32. Default 0.045. */
  radiusM: number;
  /** Fruit Elongation (length / width). Range 0.45 .. 16. Default 1.1. */
  elongation: number;
  /** Fruit Density (kg/m³). A fruit's mass at full size is this times
   * the volume its template encloses (Template.collider.massKg): about 800 for an
   * apple, 1000 for a tomato, 450 for a ripe cone. Range 50 .. 1200. Default 1000. */
  densityKgPerM3: number;
  /** Fruit Set: the share of flowers that set fruit; the others bloom and bear none
   * (each flower's own draw from the seed). About 0.1 for an apple, 0.6 for a tomato,
   * 1 for a cone. Range 0 .. 1. Default 1. */
  setFraction01: number;
  /** Fruit Variants: how many fruit templates the plant's fruit share; each fruit takes
   * one by its own draw (a few for apples or tomatoes, 1 for a cone or grain). Range
   * 1 .. 16. Default 1. */
  variantCount: number;
  /** Fruit Asymmetry: how unlike each other the fruit variants are: one side swollen and
   * the body leaning (volume, so mass, is kept). Range 0 .. 1. Default 0. */
  asymmetry01: number;
  /** Widest Point (Ovoid ↔ Obovoid). Range 0.18 .. 0.82. Default 0.5. */
  peakPos01: number;
  /** Fruit Distal Taper. Range 0 .. 0.95. Default 0.1. */
  distalTaper01: number;
  /** Fruit End Bluntness. null = auto. Range 0 .. 1. Default null. */
  endBluntness01: number | null;
  /** Polar Cavities (Stalk Cavity & Apical Basin). Range 0 .. 0.45. Default 0. */
  polarIndent01: number;
  /** Fruit Rib Count. Range 0 .. 16. Default 0. */
  ribCount: number;
  /** Fruit Rib Depth. Range 0 .. 0.45. Default 0. */
  ribDepth01: number;
  /** Fruit Flatness. Range 0 .. 0.8. Default 0. */
  flatness01: number;
  /** Torulose Bulges (Seed Locules, Loment). Range 0 .. 0.35. Default 0. */
  locularBulge01: number;
  /** Fruit Carriage at 1 g (− Erect / + Pendent): -1 up .. 1 down. Range -1 .. 1. Default 0.5. */
  gravitropism: number;
  /** Fruit Curvature. Range 0 .. 1. Default 0. */
  curvature01: number;
  /** Wings per Fruit (a Samara's: 1 an ash's, 2 a maple's pair, 3 a birch-like ring). Range 0 .. 5. Default 0. */
  wingCount: number;
  /** Wing Length (in fruit lengths, from the fruit's base). Range 0.3 .. 6. Default 1.5. */
  wingLengthRatio: number;
  /** Wing Width (in wing lengths). Range 0.05 .. 1.2. Default 0.3. */
  wingWidthRatio: number;
  /** Wing Lean off the Fruit's Axis. Range 0 .. 90. Default 0. */
  wingSpreadDeg: number;
  /** Cupule (the share of the fruit a cup covers from its base: an acorn's cup, a husk, a burr). Range 0 .. 1. Default 0. */
  cupuleCover01: number;
  /** Cupule Spines (0 a smooth cup .. 1 a chestnut's burr). Range 0 .. 1. Default 0. */
  cupuleSpines01: number;
  /** The calyx stays under the fruit as it ripens (a rose hip's, a tomato's); false: it falls
   * with the petals (a lotus's sepals). Default true. */
  calyxPersists: boolean;
  /** Distal truncation: the share of the outline cut from the fruit's far end, leaving a flat
   * face (0 closed to a point; a lotus's obconic receptacle about 0.2). Range 0 .. 0.6. Default 0. */
  distalTruncation01: number;
  /** Ripe Nod: how far the fruit tilts off its stalk's line as it ripens, from none when its
   * colour breaks to this when ripe (a lotus's drying receptacle bends over; 0 stays upright). Range 0 .. 150. Default 0. */
  ripeNodDeg: number;
  /** Size at Set: the fruit's size as it sets, a share of its full size (0 grows from nothing;
   * a lotus's receptacle is already about a third of its width in the open flower). Range 0 .. 0.9. Default 0. */
  sizeAtSet01: number;
  /** Fallen Fruit (Years on the Ground): how long a fruit that has fallen lies under the plant
   * before it has rotted, been eaten or sprouted, drawn there ripe as instances
   * (InstanceSet.litter); 0 none. Field estimates: windfall apples, pears, plums 0.1 .. 0.3;
   * acorns, beech mast, chestnuts, walnuts about 0.4 (taken or sprouting by spring); pine and
   * spruce cones 2 .. 5. Fir and cedar cones shatter on the tree: 0. Range 0 .. 10. Default 0. */
  groundYears: number;
  /** Seeds set in the flat face a distal truncation leaves, on the golden angle (a lotus's
   * receptacle holds about 10 .. 30); 0 = none. Range 0 .. 60. Default 0. */
  faceSeedCount: number;
  /** A face seed's radius across (m) on a full-size fruit; it is a little longer along the axis. Range 0.001 .. 0.05. Default 0.005. */
  faceSeedRadiusM: number;
  /** How deep the face seeds sit in their pits: 0 standing on the face, 1 sunk level with it. Range 0 .. 1. Default 0.6. */
  faceSeedSink01: number;
  /** Albedo: fruit immature.
   * Measured, green tissue (leaf spectra over the sRGB primaries; the ColorChecker foliage
   * patch is [0.095, 0.15, 0.056]): green about 0.05 .. 0.15, pale young growth up to 0.2;
   * chlorophyll absorbs much of the red and blue, not all. Range 0.01 .. 0.2 each channel. When green is its largest channel: red 0.45 .. 0.9 and blue 0.2 .. 0.8 of the green. Default [0.09, 0.2, 0.04]. */
  immatureAlbedo: VerdantAlbedo;
  /** Albedo: fruit mature.
   * Measured, ripe fruit skin: about 0.02 .. 0.7 by pigment (a red apple about 0.3 of red
   * light, a lemon about 0.7 of red and green). Range 0.01 .. 0.8 each channel. Default [0.716, 0.019, 0.019]. */
  matureAlbedo: VerdantAlbedo;
}

/** Surface values per mesh part, output as glTF 2.0 materials (PlantOutput.materials):
 * roughness is pbrMetallicRoughness.roughnessFactor (a GGX microfacet distribution, its
 * alpha the square), transmittance KHR_materials_diffuse_transmission (its factor the
 * greatest channel, its colour the channels over that). Wood and supports are closed
 * solids; flowers and fruit are drawn from both sides. */
export interface VerdantMaterial {
  /** Bark Roughness. 0 mirror .. 1 matte. Range 0 .. 1. Default 0.85. */
  woodRoughness01: number;
  /** Leaf Roughness. Waxy leaves about 0.35, hairy 0.8. Range 0 .. 1. Default 0.55. */
  leafRoughness01: number;
  /** Leaf Transmittance, as a multiple of the leaf's albedo at the season: in the visible a
   * leaf passes light of much the same colour as it reflects. Measured: thin mesophytic
   * leaves about 0.5 .. 0.9, leathery or succulent 0.1 .. 0.3, needles 0. Range 0 .. 1. Default 0.6. */
  leafTransmittanceRatio: number;
  /** Leaves Two-Sided. A sheet seen from both sides (false: closed solids such as needles). Default true. */
  leafTwoSided: boolean;
  /** Leaf Transmittance, given: the share of light through a leaf in each primary; null = the
   * leaf's albedo at the season times leafTransmittanceRatio. Measured: a green leaf passes
   * about 0.05 .. 0.15 of green light and under 0.05 of red and blue. Range 0 .. 0.5 each channel. Default null. */
  leafTransmittance: VerdantTransmittance | null;
  /** Flower & Fruit Roughness. Glossy fruit about 0.25, petals 0.6, cones 0.85. Range 0 .. 1. Default 0.5. */
  reproductiveRoughness01: number;
  /** Flower & Fruit Transmittance: the share of light through petals and thin fruit skin in
   * each primary. Measured: white petals about 0.2 .. 0.4, pigmented ones their own colour
   * at up to that; cones and thick fruit 0. Range 0 .. 0.6 each channel. Default [0.26, 0.206, 0.144]. */
  reproductiveTransmittance: VerdantTransmittance;
  /** Leaf Pubescence. How densely hairs (trichomes) cover the leaf: a soft silvery sheen at grazing
   * angles (KHR_materials_sheen). Glabrous 0; tomato about 0.45, sunflower (hispid) 0.6, lamb's ear
   * 0.9. Range 0 .. 1. Default 0. */
  leafPubescence01: number;
  /** Leaf Glaucousness. A bloom of epicuticular wax crystals: a fine bluish-white sheen
   * (KHR_materials_sheen). Cabbage about 0.75, echeveria 0.6, tulip 0.45. Range 0 .. 1. Default 0. */
  leafGlaucousness01: number;
  /** Leaf Cuticle Gloss. A smooth, thick cuticle: a clear glossy coat over the leaf's colour
   * (KHR_materials_clearcoat). Ivy, holly about 0.5; matte leaves 0. Range 0 .. 1. Default 0. */
  leafCuticleGloss01: number;
  /** Leaf Pigment Spread: how far one leaf's chlorophyll differs from the plant's mean, each
   * leaf (and needle shoot) its own: 1 about the spread measured within one crown (the
   * colour × (colour / its greatest channel)^e, e up to ±0.25: more pigment takes more of the
   * red and blue a leaf already absorbs than of its green). 0 every leaf the same colour. Range 0 .. 1. Default 0. */
  leafPigmentSpread01: number;
  /** Leaf Albedo Spread: how far one leaf's brightness differs from the mean (its albedo
   * times 1 ± half this), apart from its pigment. Range 0 .. 0.5. Default 0. */
  leafAlbedoSpread01: number;
  /** Leaf Shade Pigment: the share of a leaf's pigment set by its light rather than by
   * chance: shade leaves hold more chlorophyll (darker, bluer green), sun leaves less. 0 all
   * chance; measured crowns about 0.3 .. 0.6. Range 0 .. 1. Default 0. */
  leafShadePigment01: number;
  /** Leaf Venation: the veins drawn into the leaves material's texture (PlantMaterials.images;
   * Material.normalTexture, its relief, and DiffuseTransmission.diffuseTransmissionTexture,
   * the light it holds back), in a blade's uv: u across it (0 one margin, 0.5 the midrib, 1
   * the other), v along its lamina (0 base, 1 tip; its petiole at 0). None: no texture.
   * Pinnate: a midrib, leafVeinPairs secondaries a side leaving it at leafVeinAngleDeg and
   * curving toward the tip by the margin (most broadleaves; a palmately lobed leaf's lobes each
   * have their own midrib, so palmate venation). Parallel: leafVeinPairs veins a side along
   * the blade, meeting at its tip (grasses, lilies, most monocots). Default "None". */
  leafVenation: VerdantLeafVenation;
  /** Leaf Vein Pairs: secondary veins a side (Pinnate), or parallel veins a side (Parallel).
   * Measured: apple and cherry about 8 .. 12, beech 7 .. 10, hornbeam 10 .. 15, banana 60 ..
   * 100 (pinnate-parallel); grass blades 5 .. 15 a side. Range 1 .. 100. Default 8. */
  leafVeinPairs: number;
  /** Leaf Vein Angle (deg): a secondary vein's angle from the midrib where it leaves it, on a
   * blade leaf.laminaAspect wide (the first order's). Measured: about 35 .. 60; banana 80. Range 10 .. 89. Default 45. */
  leafVeinAngleDeg: number;
  /** Leaf Vein Relief: how deep the veins lie in grooves on the upper face (ridges beneath):
   * 0 flat, 1 a groove whose wall slopes at about 40 deg (a quilted leaf: viburnum,
   * hazel). Range 0 .. 1. Default 0.5. */
  leafVeinRelief01: number;
  /** Leaf Vein Shade: the share of the light through the lamina a vein holds back (the midrib
   * all of it, secondaries 0.75 of it, the vein net between them 0.45), seen against the sun. Range 0 .. 1. Default 0.5. */
  leafVeinShade01: number;
  /** Leaf Vein Net: how strongly the fine net of veins between the secondaries (the areoles
   * they close) shows, 0 none. Range 0 .. 1. Default 0.5. */
  leafVeinNet01: number;
  /** Fruit Bloom. The waxy bloom on fruit (grapes, plums, blueberries): a bluish-white sheen
   * (KHR_materials_sheen). Range 0 .. 1. Default 0. */
  reproductiveBloom01: number;
  /** Fruit & Petal Cuticle Gloss. A glossy skin (apples, peppers, tomatoes): a clear coat
   * (KHR_materials_clearcoat). Range 0 .. 1. Default 0. */
  reproductiveCuticleGloss01: number;
}

/** How the page frames a plant (presets carry it; not a parameter of the plant). */
export interface VerdantView {
  /** Camera distance (m). */
  distanceM?: number;
  /** Camera target height (m). */
  targetHeightM?: number;
}

/** A host's options, read beside the parameters: not part of a plant's description. */
export interface VerdantHostOptions {
  /** true: leaves and other organs also come as one mesh, for an exporter. Default false. */
  organsAsMesh: boolean;
  /** The blade organs' level of detail (null: the core's own). Default null. */
  bladeLod: number | null;
  /** true: every normal is its surface's own, none leant toward the plant's +Y in a twig
   * cluster's template or an organ's mesh (for an engine that lights foliage physically;
   * InstanceSet.normalUp and BladeShape.normalBias still give the lean, for one that wants
   * it). false: those meshes come with leaf.normalUpBias01 in their normals. Default false. */
  trueNormals: boolean;
}

/** An example parameter set: a patch, and how the page frames it. */
export type VerdantPreset = VerdantParamsPatch & { view?: VerdantView };
