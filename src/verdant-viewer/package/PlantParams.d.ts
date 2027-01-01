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

export type VerdantInflorescenceLayout = 'None' | 'Solitary' | 'Raceme' | 'TieredWhorl' | 'Panicle' | 'Umbel' | 'Capitulum' | 'Strobilus' | 'Spike' | 'Cyme';

export type VerdantCymeForm = 'Dichasial' | 'Scorpioid';

export type VerdantSpikeFloret = 'Scale' | 'Spikelet' | 'Flower';

export type VerdantStaminateLayout = 'None' | 'Catkin';

export type VerdantStaminatePosition = 'Terminal' | 'Axillary';

export type VerdantBarkPattern = 'Smooth' | 'Furrowed' | 'Plated' | 'Scaly' | 'PeelingPapery' | 'ExfoliatingPatches' | 'Fibrous' | 'Lenticellate' | 'RingScarred' | 'LeafBases';

export type VerdantInflorescencePosition = 'Terminal' | 'Axillary' | 'Cauliflorous';

export type VerdantLeafComplexity = 'Simple' | 'Pinnate' | 'Palmate' | 'Needle' | 'SpineCluster';

export type VerdantLeafVenation = 'None' | 'Pinnate' | 'Parallel' | 'Dichotomous';

/** A fern's sori on its leaves' veins: none; round dots, one on each secondary vein; lines along
 * the secondaries. */
export type VerdantLeafSori = 'None' | 'Dots' | 'Lines';

export type VerdantLobing = 'Pinnate' | 'Palmate';

export type VerdantMeristemLayout = 'BranchingAxes' | 'BasalRosette' | 'ApicalRosette' | 'CaespitoseTussock';

export type VerdantPericarpAggregation = 'Simple' | 'PackedDrupelets';

export type VerdantPhyllotaxis = 'Spiral' | 'Distichous' | 'Decussate' | 'Whorled';

export type VerdantPipeModel = 'Tips' | 'LeafArea';

export type VerdantSubterraneanOrgan = 'None' | 'Taproot' | 'StolonTubers';

/** What the roots grow in: soil; aerated nutrient solution (hydroponics); misted air (aeroponics);
 * or nothing, with no water supply. */
export type VerdantRootMedium = 'Soil' | 'WaterCulture' | 'Mist' | 'None';

/** What a light is (environment.lights): none; a distant light, its rays parallel (the sun, a
 * bright sky to one side); or a point near the plant (a grow light, a bulb, a window's patch of
 * sky), its light falling off with the square of the distance. */
export type VerdantLightKind = 'None' | 'Distant' | 'Point';

/** Where a light is over time: fixed; the sun's path over the site's day through the growing
 * season (environment.latitudeDeg); or a loop through keyframes (a lamp on a gantry, a light
 * circling the plant, an orbit). */
export type VerdantLightPath = 'Fixed' | 'Sun' | 'Keyframes';

/** What the plant grows on: none, or one of the built-in props, drawn with it (meshes.support).
 * Each is made of shapes as the caller's are (support.primitives), climbed, held and kept out
 * of as theirs are: posts, wires and beams are capsules, a wall a box; the pod a ball the plant
 * grows inside, climbs and is kept inside (a bound). */
export type VerdantSupportKind = 'None' | 'Stake' | 'Trellis' | 'Mesh' | 'Pergola' | 'Pillar' | 'Wall' | 'Pod';

/** The growing medium's own surface in the output (PlantOutput.medium): none; its surface at the
 * soil line, a disc; or a block of it under that line, a cylinder (a plug, a root ball, a pot's fill). */
export type VerdantMediumShape = 'None' | 'Surface' | 'Block';

/** What the medium is made of: mineral soils by texture; peat-based potting compost; coconut coir;
 * stone wool (a hydroponic plug or slab); composted pine bark (an orchid's or a mulch); perlite. */
export type VerdantSubstrate = 'Loam' | 'Clay' | 'Sand' | 'Peat' | 'Coir' | 'Rockwool' | 'PineBark' | 'Perlite';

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
  /** Axes Thinned Evenly at the cap. The axes grow an order at a time (the stems, then every
   * lateral they bear, then every lateral those bear ...). true: the first order that would pass
   * maxAxes is thinned at random, evenly over the whole plant, to what fits; false: its axes grow
   * in the order their parents grew until the cap (a tree's lowest limbs' shoots first, and the
   * upper crown's none). Default false. */
  axesThinnedEvenly: boolean;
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

// An array of structs may be given in part: a fixed array (T[N]) starts each element from its
// default; an open list (T[]) still needs every member, which the reader checks.
type DeepPartial<T> = { [K in keyof T]?: T[K] extends readonly (infer E)[] ? (E extends object ? DeepPartial<E>[] : T[K]) : T[K] extends object | null ? DeepPartial<T[K]> : T[K] };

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
  /** Whorl Count (Whorled): buds (each a leaf cluster and a shoot) a node. Measured: Galium 4 .. 9
   * leaves; Hippuris 6 .. 12; field horsetail 10 .. 20 branches, great horsetail to 40;
   * Casuarina 6 .. 20 scale leaves. Range 2 .. 40. Default 4. */
  whorlCount: number;
  /** Whorl Twist (Whorled): the turn between successive whorls. null = 180 / whorlCount, so each
   * member stands over a gap of the whorl below. Range 0 .. 180. Default null. */
  whorlTwistDeg: number | null;
  /** Pair Twist (Decussate). Range 0 .. 180. Default 90. */
  pairTwistDeg: number;
  /** Juvenile Nodes (heteroblasty): an axis's first this many nodes are juvenile, set by
   * juvenilePhyllotaxis and bearing the leaf's juvenile form (leaf.juvenile*); the nodes above
   * follow phyllotaxis and bear the adult leaf. 0 none. Measured: sunflower 2 .. 5 opposite pairs
   * below the spiral; hemp 3 .. 8 decussate pairs below alternate leaves; Eucalyptus globulus some
   * 20 .. 60 nodes of opposite, sessile, glaucous leaves on a sapling's stem and shoots. Range 0 .. 200. Default 0. */
  juvenileNodeCount: number;
  /** Juvenile Phyllotaxis: the juvenile nodes' (juvenileNodeCount). Spiral, Distichous, Decussate,
   * Whorled. Default "Decussate". */
  juvenilePhyllotaxis: VerdantPhyllotaxis;
  /** Stem Corners (this order's): as wood.stemCornerCount, for this order's stems (a horsetail's
   * ribbed stem bears 4-angled branches; a sedge's triangular culm, round rays). Under 3: round.
   * null = wood.stemCornerCount. Range 0 .. 8. Default null. */
  stemCornerCount: number | null;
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
  /** A lateral's base radius at most this fraction of its parent's radius there (not a fork's one
   * shoot, which carries the axis on as thick). Default 0.88. */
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
  /** Setting Out Toward the Light: below 0.3 g, how far a main stem's first direction (and a
   * sucker's) turns from the vertical toward the light, as a seedling's does when no gravity
   * holds it upright: 1 along the light at 0 g, fading to none at 0.3 g. 0 = upright as on Earth.
   * Order 0's only. Range 0 .. 1. Default 0. */
  setOutTowardLight01: number;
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
  /** Trained Along Wires: the share of shoots (each by chance) trained along a trellis's or a
   * fence's wires, as a grower ties a vine's cordons and canes in: drawn to the nearest wire
   * rather than the nearest support, so on reaching one it runs along it and, at its end, is
   * drawn up to the next, not up the post. 0 none: up whatever is nearest. Measured: a
   * trained grape, kiwifruit or passion fruit about 1 (its leader to the wire, its cordons
   * and fruiting canes along it); an untrained climber 0. Range 0 .. 1. Default 0. */
  alongWires01: number;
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
  /** Juvenile Leaf Size (× sizeM): a juvenile node's leaves (OrderParams.juvenileNodeCount).
   * Measured: Eucalyptus globulus juvenile leaves 7 .. 16 cm against adult 10 .. 30 cm, about 0.5. Range 0.1 .. 3. Default 1. */
  juvenileSizeRatio: number;
  /** Juvenile Lamina Aspect (width / length) of a juvenile node's leaves. null = laminaAspect.
   * Measured: Eucalyptus globulus juvenile 0.4 .. 0.8 (ovate to round), adult 0.1 .. 0.2. Range 0.01 .. 1.6. Default null. */
  juvenileLaminaAspect: number | null;
  /** Juvenile Petiole Ratio (of leaf length) of a juvenile node's leaves. null = petioleLengthRatio.
   * Measured: sessile or clasping 0 (Eucalyptus globulus juvenile); adult eucalypt 0.1 .. 0.15. Range 0 .. 0.8. Default null. */
  juvenilePetioleLengthRatio: number | null;
  /** Juvenile Lamina Base: 0 tapered .. 1 rounded, of a juvenile node's leaves. null =
   * laminaBaseRoundness01. A cordate, stem-clasping juvenile base about 1. Range 0 .. 1. Default null. */
  juvenileLaminaBaseRoundness01: number | null;
  /** Juvenile Leaf Albedo: a juvenile node's leaves' spring and summer colour. null = the adult's.
   * Measured: glaucous (waxy blue-grey) juvenile eucalypt leaves about [0.12, 0.16, 0.13]. Range 0.01 .. 0.4 each. Default null. */
  juvenileAlbedo: VerdantAlbedo | null;
  /** Submerged Leaves (heterophylly): leaves formed under water (environment.waterSurfaceHeightM
   * above their base) in their submerged form (leaf.submerged*): of a rosette's, this share,
   * its outermost (the earliest, the spring's); on an axis, the nodes in this lower share of the
   * water's depth. 0: none, every leaf the aerial form. Arrowhead (Sagittaria sagittifolia)
   * about 0.3 in 20 .. 50 cm of water, all its leaves ribbons in deep or fast water; water
   * crowfoot (Ranunculus aquatilis, R. peltatus) 1: every node under water bears capillary
   * leaves, the floating ones lobed (Preston and Croft, Aquatic Plants in Britain and Ireland). Range 0 .. 1. Default 0. */
  submergedLeafShare01: number;
  /** Submerged Leaf Size (× sizeM). Measured: Sagittaria sagittifolia's ribbons 20 .. 80 cm
   * (to 2 m in deep water) against aerial leaves of 30 .. 70 cm with their petioles, about
   * 1.3; Ranunculus aquatilis's capillary leaves 2 .. 4 cm against floating leaves of 1 .. 3, about 1.3. Range 0.1 .. 4. Default 1. */
  submergedSizeRatio: number;
  /** Submerged Lamina Aspect (width / length) of a submerged leaf's blade, or of each segment of
   * a dissected one: a ribbon's about the same width all along. Measured: Sagittaria
   * sagittifolia ribbons 5 .. 20 mm wide, about 0.02 .. 0.03 (Vallisneria, Sparganium
   * ribbons alike); capillary segments a fraction of a millimetre, 0.01 .. 0.03. Range 0.005 .. 1. Default 0.03. */
  submergedLaminaAspect: number;
  /** Submerged Segments: 0, a submerged leaf one undivided blade (a ribbon); above 0, cut
   * pinnately into this many pairs of thread-like segments (laminaAspect
   * submergedLaminaAspect): capillary, finely dissected submerged leaves. Measured: water
   * crowfoot's leaves forked three or four times into 20 .. 60 capillary segments, about 10
   * pairs; water milfoil (Myriophyllum spicatum) 13 .. 18 pairs (Stace). Range 0 .. 30. Default 0. */
  submergedSegmentPairs: number;
  /** Submerged Buoyancy: a submerged leaf's lift in water (as buoyancy, 0 .. 1), a ribbon rising
   * toward the surface and, above 0.2, lying along it when it reaches it. Ribbons of
   * Sagittaria and Vallisneria about 0.5 (their tips trail on the surface); capillary leaves
   * about 0.1, spread in the water. Range 0 .. 1. Default 0.5. */
  submergedBuoyancy: number;
  /** Submerged Leaf Albedo: a submerged leaf's colour, thin and translucent. null = the aerial
   * leaf's. Measured: submerged leaves paler, bright or yellowish green, about [0.08, 0.17, 0.04]. Range 0.01 .. 0.4 each. Default null. */
  submergedAlbedo: VerdantAlbedo | null;
  /** Submerged Forks: the submerged form's capillaryForkCount (with its capillaryForkAngleDeg,
   * its threads submergedLaminaAspect × its length across); above 0 it takes the place of
   * submergedSegmentPairs. 0: none. Measured: water crowfoot's capillary leaves forked
   * 3 .. 4 times (Stace). Range 0 .. 6. Default 0. */
  submergedForkCount: number;
  /** Floating Leaves (heterophylly): of a rosette standing in water, this share of its leaves,
   * those next inside its submerged ones (submergedLeafShare01), lie on the surface in their
   * floating form: a plain blade (no basal lobes) flat on the water, its petiole run up to it
   * (1.3 × the water's depth over the rosette). 0: none. Arrowhead (Sagittaria sagittifolia)
   * about 0.2 in still water in summer, between its ribbons and its arrow-shaped aerial
   * leaves; the floating leaves of other Sagittaria, of water plantains (Alisma) and of
   * pondweeds (Potamogeton) alike (Preston and Croft, Aquatic Plants in Britain and Ireland). Range 0 .. 1. Default 0. */
  floatingFormShare01: number;
  /** Floating Blade Length: a floating leaf's blade, × the aerial leaf's (sizeM less its
   * petiole). Sagittaria sagittifolia's floating blades, ovate to elliptic, about half the
   * aerial blades' length (an estimate from photographs), 0.5. Range 0.05 .. 4. Default 1. */
  floatingFormSizeRatio: number;
  /** Floating Blade Aspect (width / length). null = laminaAspect. Elliptic blades about 0.35 ..
   * 0.5; Sagittaria's about 0.4 (an estimate from photographs). Range 0.02 .. 1.5. Default null. */
  floatingFormLaminaAspect: number | null;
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
  /** Apex Notch: a blade's (or leaflet's) tip notched this share of its length deep, its two
   * sides left as broad lobes (not a pinnate frond's). 0: none; emarginate 0.03 .. 0.08
   * (white clover, box); obcordate 0.15 .. 0.3 (wood sorrel's heart-shaped leaflets; Stace). Range 0 .. 0.4. Default 0. */
  laminaApexNotch01: number;
  /** Lamina Base: 0 tapered .. 1 rounded. Range 0 .. 1. Default 0. */
  laminaBaseRoundness01: number;
  /** Oblique Base: one half of the blade (the same side on every leaf) sets off from the midrib this
   * share of the blade's length further up than the other, the base lopsided (not a pinnate
   * frond's). 0: symmetric; elm, lime 0.04 .. 0.1; begonia 0.15 .. 0.3 (Stace; RHS). Range 0 .. 0.6. Default 0. */
  laminaBaseOblique01: number;
  /** Basal Lobes: a simple open blade's two lobes either side of the petiole's top, in the
   * blade's plane, each reaching this share of the blade's length past it (0: none). Short and
   * broad, the base cordate (0.15 .. 0.3: violet, lime, black bindweed); long, sagittate
   * (0.5 .. 1: arrowhead, Sagittaria sagittifolia, its basal lobes about as long as the end
   * lobe; arum); spread out, hastate (0.2 .. 0.5: sheep's sorrel, field bindweed; Stace). Range 0 .. 1.2. Default 0. */
  basalLobeLengthRatio: number;
  /** Basal Lobe Angle: each basal lobe's angle off straight back along the petiole: 0 .. 35
   * sagittate and cordate (the lobes pointing back), 70 .. 110 hastate (pointing out). Range 0 .. 120. Default 25. */
  basalLobeAngleDeg: number;
  /** Basal Lobe Width: a basal lobe's width over its length, × the blade's own (arrowhead's
   * lobes narrower than its end lobe: about 0.6). Range 0.1 .. 2. Default 1. */
  basalLobeWidthRatio: number;
  /** Falcate (sickle-shaped) lamina: its midrib swept to one side in the blade's plane, by
   * this × the leaf's length at the tip (as the square of the way along the blade). 0
   * straight. A juvenile node's leaves are straight. Measured: adult Eucalyptus globulus and
   * E. camaldulensis leaves 0.1 .. 0.25; Acacia phyllodes (A. melanoxylon) about 0.1. Range 0 .. 0.4. Default 0. */
  laminaFalcateRatio: number;
  /** Lamina Thickness (Succulence). Range 0 .. 0.08. Default 0. */
  laminaThicknessM: number;
  /** Lamina Keel: a thick lamina's (laminaThicknessM over 0.002) underside from a lens (0, its
   * depth 1 - x² across) to a keel (1, 1 - |x|): the section three-angled, a flat upper face
   * over two that meet below (not a pinnate frond's). Ice plant, Carpobrotus edulis: sharply
   * three-angled, 1; many Aizoaceae and stonecrops' leaves 0.5 .. 1. Range 0 .. 1. Default 0. */
  laminaKeel01: number;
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
  /** Lamina Roll: a simple blade's faces turned about its midrib by this angle, while it arches
   * and curves in its own plane as before. 0: its upper face toward the axis (dorsiventral);
   * 90: edge-on, its width in the plane it arches in: equitant leaves, folded and lying in the
   * fan's plane (iris, gladiolus, crocosmia, a two-ranked fan's leaves facing along it). Range 0 .. 90. Default 0. */
  laminaRollDeg: number;
  /** Capillary Forks: a simple blade dissected into thread-like segments by repeated forking
   * (dichotomous dissection): past its petiole it forks this many times over, each segment
   * into two, each fork turned a quarter round from the one before it, so a leaf of n forks
   * ends in 2^n threads, each fork's segments a little longer than the last's. Its threads
   * are laminaAspect × the leaf's length across. 0: an ordinary blade. Measured: water
   * crowfoot's (Ranunculus aquatilis) capillary leaves forked 3 .. 4 times; rigid hornwort's
   * (Ceratophyllum demersum) 1 .. 2 times, soft hornwort's (C. submersum) 3 .. 4 (Stace). Range 0 .. 6. Default 0. */
  capillaryForkCount: number;
  /** Capillary Fork Angle: between the two arms of each of a capillary leaf's forks. About 50
   * where the threads spread every way in the water (water crowfoot's); 30 .. 40 in a
   * narrower brush (hornwort's). Range 5 .. 120. Default 45. */
  capillaryForkAngleDeg: number;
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
  /** Lobe Sweep: how a simple blade's pinnate lobes lean along the midrib, each lobe's tip
   * carried this angle off square toward the apex (positive) or the base (negative): the
   * crest moves toward that end of the lobe and the lobe's outer part leans after it. 0 =
   * square lobes. Runcinate leaves, lobes pointing back: about -35 .. -55 (dandelion, sow
   * thistle, chicory, wild lettuce's lower leaves; Stace). Range -60 .. 60. Default 0. */
  marginLobeSweepDeg: number;
  /** How a simple blade's lobes are arranged. Pinnate: along the one midrib. Palmate: 2N + 1
   * lobes for marginLobeCount N, radiating from the petiole's top, each with its own midrib,
   * the outermost palmateHalfSpreadDeg from the middle one; marginLobeDepth01 is then the
   * sinus's depth of a lobe's length. A peltate blade (petioleInsertion01 over 0.32) lobed
   * Palmate has its 2N + 1 lobes evenly round the pad's rim from its sinus, which faces the
   * petiole's foot, marginLobeDepth01 of the pad's radius deep, lobeTaper01 shortening those
   * toward the sinus, laminaApexRoundness01 their tips, and padVeinCount over 0 a vein to each
   * lobe's tip (a castor oil plant's: 7 .. 11 lobes cut halfway or more). Default "Pinnate". */
  lobing: VerdantLobing;
  /** Palmate lobing: how much shorter the outermost lobes are than the middle one. Range 0 .. 0.9. Default 0.35. */
  lobeTaper01: number;
  /** Fan Leaf: the share of a palmate compound leaf's segments joined to their neighbours from the
   * base (0 free leaflets .. 1 one blade: a fan palm's). Range 0 .. 1. Default 0. */
  palmateFusion01: number;
  /** Fan Leaf Notch: of a fan leaf (palmateFusion01 over 0) with an even count of segments, the
   * share of the joined length cut back between its middle two, so the fan is two-lobed (0:
   * joined as the rest). Measured: ginkgo, a notch 1/4 .. 1/2 of the blade on long shoots, often
   * none on spur leaves (about 0.3 .. 0.6). Range 0 .. 1. Default 0. */
  fanNotch01: number;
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
  /** Rachis Tip: the rachis's radius at the frond's tip, of its radius where the blade begins
   * (it tapers between); 0 closes it to a point. A fern's rachis thins to the last pinna's
   * midrib, a fraction of a millimetre. Range 0 .. 1. Default 0.35. */
  rachisTipRatio: number;
  /** Rachilla Radius (of the frond): a twice-pinnate leaf's (compoundOrder 2) secondary stalks,
   * each pinna's own rachis carrying its pinnules out from the main rachis, a tube tapering to
   * half this at its last pinnules. 0: none drawn, the pinnules standing free of the rachis.
   * Measured (from the leaves' proportions): about 1 mm across on a jacaranda's 30 .. 50 cm
   * leaf (0.0012); 3 .. 4 mm on a tree fern's 2 .. 3 m frond (0.0008); 1 .. 2 mm on a
   * carrot's 20 .. 40 cm leaf (0.002); a fraction of a millimetre on an acacia's 3 .. 7 cm
   * leaf (0.003). Range 0 .. 0.01. Default 0. */
  rachillaRadiusRatio: number;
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
   * whiten it (whitebeam, olive). Range 0.01 .. 0.5 each. Default [0.065, 0.144, 0.061]. */
  abaxialAlbedo: VerdantAlbedo;
  /** Albedo: leaf spring.
   * Measured, green tissue (leaf spectra over the sRGB primaries; the ColorChecker foliage
   * patch is [0.095, 0.15, 0.056]): green about 0.05 .. 0.15, pale young growth up to 0.2;
   * chlorophyll absorbs much of the red and blue, not all. Read for the whole plant: set on orders[0] only. Range 0.01 .. 0.2 each. When green is its largest channel: red 0.45 .. 0.9 and blue 0.2 .. 0.8 of the green. Default [0.09, 0.2, 0.04]. */
  springAlbedo: VerdantAlbedo;
  /** Albedo: leaf summer.
   * Measured, green tissue (leaf spectra over the sRGB primaries; the ColorChecker foliage
   * patch is [0.095, 0.15, 0.056]): green about 0.05 .. 0.15, pale young growth up to 0.2;
   * chlorophyll absorbs much of the red and blue, not all. Read for the whole plant: set on orders[0] only. Range 0.01 .. 0.2 each. When green is its largest channel: red 0.45 .. 0.9 and blue 0.2 .. 0.8 of the green. Default [0.067, 0.148, 0.03]. */
  summerAlbedo: VerdantAlbedo;
  /** Albedo: leaf autumn.
   * Measured, autumn leaves: carotenoid yellows about 0.3 .. 0.6 of red and green light,
   * anthocyanin reds about 0.2 .. 0.5 of red light; blue 0.01 .. 0.08. Range 0.01 .. 0.65 each. Default [0.638, 0.12, 0.012]. */
  autumnAlbedo: VerdantAlbedo;
  /** Albedo: variegation.
   * Measured, tissue without chlorophyll (white or cream variegation): about 0.5 .. 0.8. Range 0.02 .. 0.8 each. Default [0.708, 0.791, 0.366]. */
  variegationAlbedo: VerdantAlbedo;
  /** Albedo: sheath.
   * Measured, dead and dry tissue (straw, dead leaves, old wood): about 0.1 .. 0.5, palest in
   * straw. Read for the whole plant: set on orders[0] only. Range 0.02 .. 0.6 each. Default [0.479, 0.371, 0.144]. */
  sheathAlbedo: VerdantAlbedo;
  /** Albedo: stipe.
   * Measured, dead and dry tissue (straw, dead leaves, old wood): about 0.1 .. 0.5, palest in
   * straw. Range 0.02 .. 0.6 each. Default [0.147, 0.102, 0.042]. */
  stipeAlbedo: VerdantAlbedo;
  /** Albedo: midrib; null = the leaf's, paler.
   * Measured, green tissue: as the leaf's (red about 0.45 .. 0.9 and blue 0.2 .. 0.8 of the
   * green), a pale midrib or vein up to 0.4. Range 0.01 .. 0.4 each. Default null. */
  midribAlbedo: VerdantAlbedo | null;
  /** Albedo: petiole; null = the leaf's, a little darker. The leaf stalk's own colour, in every
   * season (a rhubarb's or chard's red stalks, a celery's pale ones).
   * Measured: green stalks as the leaf's; red stalks (anthocyanin) about 0.05 .. 0.4 red over
   * 0.01 .. 0.1 green; pale blanched stalks up to 0.5. Range 0.01 .. 0.6 each. Default null. */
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
  /** Scale-leaf Branchlets: the ultimate branchlets off a scale-leaved shoot (scaleShootWidthM),
   * per metre of it, alternately either side (in the spray's plane as far as sprayFlatness01
   * goes, else turned round the shoot), each a scaly cord as the shoot's, drawn with the shoot's
   * instances: the fine ramification that clothes a cypress's or a thuja's sprays, too many to
   * grow as axes. They are drawn only: the shoot's leaf area (perM) already stands for its
   * whole spray, so they leave the crown's growth as it is. 0 none. Measured: Thuja and
   * Chamaecyparis branchlets 2 .. 6 mm apart a side (about 200 .. 600 per m); Cupressus,
   * Juniperus scale sprays 100 .. 300; heather's crowded leafy short shoots 200 .. 400;
   * tamarisk's 100 .. 200. Range 0 .. 600. Default 0. */
  scaleBranchletsPerM: number;
  /** Scale-leaf Branchlet Length (m). Measured: Thuja 5 .. 20 mm; Cupressus 5 .. 15 mm; heather's
   * short shoots 5 .. 25 mm; tamarisk's 10 .. 30 mm. Range 0.002 .. 0.08. Default 0.01. */
  scaleBranchletLengthM: number;
  /** Scale-leaf Branchlet Angle to the shoot (degrees). Measured: 30 .. 60. Range 10 .. 90. Default 45. */
  scaleBranchletAngleDeg: number;
  /** Needles on Short Shoots: with shortShoots.share01, a spur (brachyblast) bears a tuft of
   * shortShoots.leafCount needles from its tip, splayed up to shortShoots.leafSpreadDeg, on the
   * nodes past their first foliageSeasons too (false: needles only singly along the shoots).
   * Measured: larch 20 .. 40 needles a spur, splayed 30 .. 60 degrees; cedar 15 .. 45. Default false. */
  onShortShoots: boolean;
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
   * Measured, spines and hairs: dark brown about 0.05, white up to about 0.7. Range 0.02 .. 0.8 each. Default [0.672, 0.604, 0.392]. */
  radialAlbedo: VerdantAlbedo;
  /** Albedo: central spine.
   * Measured, spines and hairs: dark brown about 0.05, white up to about 0.7. Range 0.02 .. 0.8 each. Default [0.147, 0.093, 0.058]. */
  centralAlbedo: VerdantAlbedo;
  /** Albedo: areole.
   * Measured, spines and hairs: dark brown about 0.05, white up to about 0.7. Range 0.02 .. 0.8 each. Default [0.323, 0.283, 0.212]. */
  areoleAlbedo: VerdantAlbedo;
}

/** The stem's armature: stipular spines in pairs at the nodes (acacias), prickles from the
 * bark along it (roses, brambles). */
export interface VerdantArmature {
  /** Stipular spines: a pair at each node, either side of the leaf (0: none); the second's
   * length and curve secondSpineLengthRatio's and secondSpineHookDeg's. Range 0 .. 0.12. Default 0. */
  stipularSpineLengthM: number;
  /** Stipular Spine Angle to the Stem. Range 10 .. 90. Default 60. */
  stipularSpineAngleDeg: number;
  /** Stipular Spine Hook (deg): how far a spine curves from its base to its tip, back toward
   * the stem's base (0 straight). Measured: jujube's and Christ's thorn's short spine hooked
   * back about 90 .. 140; most acacias' straight. Range 0 .. 180. Default 0. */
  stipularSpineHookDeg: number;
  /** Second Spine Length: the pair's second spine (on the bud's other side) as a share of the
   * first's length; 0: one spine at each node, not a pair. Measured: jujube's hooked spine about
   * 0.2 .. 0.5 of the straight one's (Ziziphus: one 1 .. 3 cm, the other a few mm); argan's thorns
   * single (0); acacias' an equal pair (1). Range 0 .. 2. Default 1. */
  secondSpineLengthRatio: number;
  /** Second Spine Hook (deg): the second spine's curve, as stipularSpineHookDeg; null: the
   * first's. Measured: jujube's short spine hooked about 90 .. 140 when its long one is straight. Range 0 .. 180. Default null. */
  secondSpineHookDeg: number | null;
  /** Prickles per metre of stem (0: none). Range 0 .. 200. Default 0. */
  pricklesPerM: number;
  /** Prickle Length. Range 0.001 .. 0.03. Default 0.006. */
  prickleLengthM: number;
  /** Prickle Angle to the Stem's Tip (over 90: hooked back). Range 30 .. 160. Default 110. */
  prickleAngleDeg: number;
  /** Albedo: spines and prickles on the stem.
   * Measured, spines and hairs: dark brown about 0.05, white up to about 0.7. Range 0.02 .. 0.8 each. Default [0.479, 0.397, 0.254]. */
  albedo: VerdantAlbedo;
}

/** Where the plant grows: gravity, light, wind, water. */
export interface VerdantEnvironment {
  /** Gravity (m/s²). 0 orbit, 1.62 the Moon, 3.72 Mars. Weight (sag, droop, the crop's bend, what
   * hangs or falls) is linear in it; what the plant senses of it saturates (gravitySenseHalfG).
   * Below 1 g the main axis follows the light harder (up to 0.3 g, and below it can set out from
   * the seed toward the light: tropism.setOutTowardLight01), laterals stand out
   * toward a right angle, nutation weakens, and roots run shallow, wander and turn from the
   * light: docs/gravity.md. Range 0 .. 15. Default 9.81. */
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
  /** Lights: up to 8, each a parameter (Light): what it is, how strong, and where over time. The
   * light at a point is the sum of theirs, each averaged over its path: the shoots turn to the
   * mean of its directions, weighted by its light there (phototropism), the leaves are lit and
   * shaded by it, shaded shoots are shed by it, and at low gravity a seedling can set out toward
   * it. Directions are in the plant's frame: an azimuth from +X (north) toward +Z (east), a
   * compass bearing, and an elevation above the horizontal. The default is one distant light,
   * fixed, from azimuth 45 and elevation 62: the sun over an open site. At most 8; each element's members not given take their defaults (the default list's element there, else the struct's), and a list given whole replaces the list: the elements past it take the struct's defaults. Default [{"kind": "Distant"}]. */
  lights: VerdantLight[];
  /** Latitude (deg) of the site, north positive: where a light on the Sun path stands. Range -90 .. 90. Default 45. */
  latitudeDeg: number;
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
   * along it and aerial roots anchor on it, and it hides the low sun on its uphill side (a light
   * on the Sun path). The stems stay upright. 0 = level. Range 0 .. 60. Default 0. */
  groundSlopeDeg: number;
  /** Ground Aspect (deg). The downhill bearing of the slope, about the up axis
   * from +x towards +z (as a light's azimuthDeg). A slope hides the sun on the Sun path while it
   * is below the slope's horizon. Range 0 .. 360. Default 0. */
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
  /** Dead For (years): a plant grown, as if alive, to its age and season, then dead this long,
   * drying where it stands (an abandoned garden, a drought, autumn's crop remains, a neglected
   * house plant); 0 alive. The season is when it died: what was on it then stays, as the season
   * shows it. Its leaves turn rosette.deadLeafAlbedo, shrink across (by a fifth: Blonder et al.
   * 2012 measured dried leaves 22% smaller in area, at most 82%), fold along their midribs, curl
   * and crinkle, and a compound leaf's leaflets fold down, whatever the gravity (drying drives
   * it; only their droop is weight). With time a share breaks off (DRIED_LEAVES_HELD: about a
   * third stay, our judgement), lying as litter for growth.leafLitterYears where the plant drops
   * litter, and left out at 0 g, where nothing lands. Green stems take wood.deadBarkAlbedo and
   * thin by a third (herbaceous stems are mostly water); wood keeps its bark. Fruit shrinks to
   * its dry mass (fruit.waterContent01) and darkens, and most falls in the first year (left out);
   * petals wither and fall. Not a dead seedling: environment.rootMedium None and the site's
   * limits still make those (PlantOutput.site.dead), which this does not change. Range 0 .. 100. Default 0. */
  deadForYears: number;
  /** Dryness, 0 fresh .. 1 air-dry, of every tissue of a dead plant (deadForYears above 0).
   * null: from the time dead and the tissue: leaves in about a week (field-cured hay is dry in 3
   * .. 5 days), green stems in about three weeks, fleshy fruit in about two months (each
   * 1 - exp(-years / its time)). Range 0 .. 1. Default null. */
  dryness01: number | null;
  support: VerdantSupport;
  obstacles: VerdantObstacles;
  bounds: VerdantGrowingSpace;
  medium: VerdantMedium;
}

/** The growing medium drawn under the plant (PlantOutput.medium): a scene prop, as a support is,
 * for the roots to end in. It changes nothing of the plant. */
export interface VerdantMedium {
  /** Medium Surface. None (the default): not output. Surface: the medium's top at the soil line, a
   * disc. Block: a cylinder of it down from the soil line (a plug, a root ball, a pot's fill). Default "None". */
  shape: VerdantMediumShape;
  /** Medium Substrate. Its measured colour, wetting, grain and roughness (GrowingMedium). Default "Loam". */
  substrate: VerdantSubstrate;
  /** Medium Radius (m). null: in soil the roots' spread (their farthest point from the plant's
   * axis, and their radius, with a tenth more); out of soil a plug's, three collar radii
   * round the stems' bases, at least 12 mm. Range 0.005 .. 40. Default null. */
  radiusM: number | null;
  /** Medium Depth (m): a Block's. null: in soil the roots' depth (their deepest point below the
   * soil line, and their radius, with a tenth more); out of soil 1.5 × the radius. Range 0.005 .. 10. Default null. */
  depthM: number | null;
  /** Medium Albedo, dry. null: the substrate's measured dry albedo. Measured, dry: dark peat and
   * bark about 0.03 .. 0.12, mineral soils 0.08 .. 0.5, stone wool and perlite up to 0.85. Range 0.02 .. 0.85 each. Default null. */
  albedo: VerdantAlbedo | null;
  /** Medium Moisture, 0 dry .. 1 saturated: the surface darkens as it wets. null:
   * environment.soilMoisture01 in soil (0.5 when that is null), 1 in water culture, 0.8 in mist,
   * 0 bare-rooted. Range 0 .. 1. Default null. */
  moisture01: number | null;
}

/** A light (environment.lights). */
export interface VerdantLight {
  /** What it is. None: no light (the struct's default: an element past the default list, or past a
   * list given whole, is none; one given within the default list starts as its light). Default "None". */
  kind: VerdantLightKind;
  /** Where it is over time. Fixed: azimuthDeg and elevationDeg (Distant) or positionM (Point).
   * Sun: the sun's path (a distant light whatever kind is not None): at environment.latitudeDeg,
   * at the hours it is up on days through the growing season (spring to autumn equinox, season01
   * 0 .. 0.5; on the site's hemisphere), dimmed by the air it crosses (air mass, Kasten and Young
   * 1989; Meinel's 0.7^(AM^0.678)) as a share of the overhead sun's and hidden below a sloping
   * ground's horizon (environment.groundSlopeDeg), its light the mean over those hours. The
   * shade of the leaves is read toward six directions the hours are gathered into, each the mean
   * of the nearest hours' directions weighted by their light.
   * Keyframes: a loop through keyframes in the order of their at01, from the last back to the
   * first, moving evenly between them (each a direction for Distant, a position for Point), its
   * light the mean over the loop. Default "Fixed". */
  path: VerdantLightPath;
  /** Its light: Distant, as a share of what the plant needs to grow as in full sun (1, the
   * overhead sun's on the Sun path); Point, that at 1 m (inverse square: 4 lights a leaf 2 m from
   * it as the sun would; a point nearer than 5 cm is lit as at 5 cm). A point's light past what
   * the plant needs is all it needs. Range 0 .. 100. Default 1. */
  strength: number;
  /** Azimuth (deg) a Distant light comes from on the Fixed path. Range 0 .. 360. Default 45. */
  azimuthDeg: number;
  /** Elevation (deg) a Distant light comes from on the Fixed path, above the horizontal. Range -20 .. 90. Default 62. */
  elevationDeg: number;
  /** Where a Point light is on the Fixed path, [x, y, z] (m, the plant's frame: the base at the
   * origin, +Y up). null: nowhere, no light. Default null. */
  positionM: [number, number, number] | null;
  /** The Keyframes path's keyframes. At most 8; each element's members not given take their defaults (the default list's element there, else the struct's), and a list given whole replaces the list: the elements past it take the struct's defaults. Default []. */
  keyframes: VerdantLightKeyframe[];
}

/** A keyframe of a light's Keyframes path. */
export interface VerdantLightKeyframe {
  /** When, as a share of the loop. null (the default): no keyframe. Range 0 .. 1. Default null. */
  at01: number | null;
  /** Azimuth (deg) a Distant light comes from here. Range 0 .. 360. Default 45. */
  azimuthDeg: number;
  /** Elevation (deg) a Distant light comes from here. Range -20 .. 90. Default 62. */
  elevationDeg: number;
  /** Where a Point light is here, [x, y, z] (m). null: not a keyframe of a Point light. Default null. */
  positionM: [number, number, number] | null;
}

/** A support the plant grows on (a scene prop, meshes.support), or the caller's own shapes. */
export interface VerdantSupport {
  /** Support / Obstacle. None, Stake, Trellis, Mesh, Pergola, Pillar, Wall, Pod (SupportKind):
   * a built-in prop, drawn; with or without the caller's shapes below. In a growing space
   * (environment.bounds) it ends inside it, its radius or thickness included, and the plant
   * climbs it so: its posts no taller than the room above where they stand (with none standing
   * in it, than the room above the plant's base; below heightM's 0.3 m too), then each post, wire,
   * beam and wall cut to the stretch of it inside, a pod shrunk about its lowest point, and a part
   * with none inside left out (a Pillar outside a narrow space, a Trellis's posts beyond its
   * sides, leaving the wires between them). The caller's shapes stay as given. Default "None". */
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
   * Weathered wood about 0.1 .. 0.3, galvanised wire and painted posts up to 0.85. Range 0.02 .. 0.85 each. Default [0.254, 0.171, 0.093]. */
  albedo: VerdantAlbedo;
  /** The caller's supports (posts, pipes, rails, wires, walls, shelves, planks), with any kind:
   * climbers climb them and are held by them, and every axis keeps out of them, turned aside or
   * stopped at their surface. Not drawn: the caller has them. Default [] (none); a patch gives the list whole. */
  primitives: VerdantPrimitive[];
  /** Default [] (none); a patch gives the list whole. */
  halfSpaces: VerdantHalfSpace[];
  /** Reach Past a Support (m): how far an axis that has come within this of a support may
   * grow from it; there it turns back to it, or hangs where gravity pulls, and goes no
   * further. Held from its first point within reach (a stem rooted further off grows to the
   * support freely). null: 0.3 with the caller's supports (primitives, halfSpaces), else no limit. Range 0.02 .. 5. Default null. */
  reachM: number | null;
}

/** Shapes the plant keeps out of but does not climb (furniture, a neighbour's trunk, the
 * glass of a cabinet seen from outside): every axis turns aside or stops at their surface, as at
 * a support's. */
export interface VerdantObstacles {
  /** Default [] (none); a patch gives the list whole. */
  primitives: VerdantPrimitive[];
  /** Default [] (none); a patch gives the list whole. */
  halfSpaces: VerdantHalfSpace[];
}

/** Shapes the plant keeps inside (a growing space: a grow box, a shelf's height, a cabinet; several
 * intersect, the plant inside all), above the ground (roots in the soil are not held): every
 * axis, leaf, flower, fruit and organ above the ground. A shoot reaching a bound turns along it
 * or stops there, as a grower trains or pinches one, and keeps its width inside it as it
 * thickens after (moved in, with what grows on it); a row of stems (habit.stemRowLengthM) is
 * laid along the stretch of it inside them, and a stem's or sucker's foot is set inside. A
 * leaf, flower or fruit that would reach past it is grown smaller (its instance scaled about
 * its base) until it fits, a twig cluster too (its twigs and the sites it bears), and a leaf,
 * frond or runner organ shorter (its sheath with it), its base first moved in where it lies
 * outside; a stored organ's mesh (a linear set's) and what is built as a mesh outside the
 * templates is pressed in to the bound's surface. A flower or fruit stalk, a scape or culm, a
 * tendril and a short shoot (a spur) that would reach past it is turned about its base by the
 * least angle that keeps it inside, its length kept (shortened only if no turn does), its base
 * first moved in where it has less room than its radius, and what it bears moved with it; a
 * flower's or fruit's site off its node is drawn in toward it, and one the ground would lift
 * off its stalk is grown smaller instead; roots above the ground move with the stem they leave
 * and keep inside as it does. The sag the past crops set in the wood, and under the full crop
 * (PlantOutput.cropLoad) the further sag, carry what a bearing shoot carries no further than
 * keeps it inside, its fruit, flowers, stalks and leaves by one share, so fruit stays on its
 * stalk. With none: the plant grows as it would in the open. */
export interface VerdantGrowingSpace {
  /** Default [] (none); a patch gives the list whole. */
  primitives: VerdantPrimitive[];
  /** Default [] (none); a patch gives the list whole. */
  halfSpaces: VerdantHalfSpace[];
}

/** A shape of the caller's, in the plant's frame (m, +Y up, the plant's base at the origin): the
 * points within radiusM of the box center ± a share of each half axis (a box swept by a ball).
 * A box: its three half axes and radiusM 0. A capsule (a post, a wire, a pipe): one half axis
 * along it, half its segment (start center - it, end center + it), the other two 0, and its
 * radius. A ball: all three 0 and its radius. A capsule lying more than 45° off upright is a
 * beam or wire climbers run along; an upright one a post they climb. */
export interface VerdantPrimitive {
  /** Its centre (m). */
  center: [number, number, number];
  /** Its three half axes (m), each a direction and half the box's length along it, at right
   * angles to each other; 0 for an axis it has no length along. */
  halfAxes: [[number, number, number], [number, number, number], [number, number, number]];
  /** How far round the box it reaches (m): 0 for a box, a capsule's or ball's radius. Range 0 .. 5. */
  radiusM: number;
}

/** A half-space of the caller's, in the plant's frame: the points behind a plane, those p with
 * (p - point) · normal <= 0 (a floor, a wall's face, a ceiling: as a support or obstacle the
 * plant grows on the side the normal points to, as a bound behind it). */
export interface VerdantHalfSpace {
  /** A point on the plane (m). */
  point: [number, number, number];
  /** Out of the half-space (unit length or not; only its direction counts). */
  normal: [number, number, number];
}

/** Time: years to maturity, seasons of foliage. */
export interface VerdantGrowth {
  /** Years To Maturity. Range 1 .. 200. Default 1. */
  yearsToMaturity: number;
  /** Leaf Longevity (Years on the Shoot). Years of growth that keep leaves. Range 0.5 .. 40. Default 3. */
  foliageSeasons: number;
  /** Twig Extension (Years): how many years a fine lateral twig (an axis with no laterals of its
   * own, off its parent below the parent's tip) goes on lengthening from its terminal bud, its
   * length laid down over them, a year's increment at a time: so long after the crown's growth
   * front has slowed, its tip still makes new leafy shoot and its last foliageSeasons of growth
   * keep their leaves. A twig in too deep a shade for its order's shadeTolerance01 still loses
   * its leaves and dies at the shade checks, so only lit twigs live on. 1 = grown in its first
   * year (as the plant's other twigs). A conifer's lateral branchlet extends from its terminal
   * bud each year it is lit, a spray holding several years' increments (Kozlowski and Pallardy,
   * Physiology of Woody Plants); a short shoot or spur likewise for years. Range 1 .. 20. Default 1. */
  twigExtensionYears: number;
  /** Foliage Renewal (Years): how many years past foliageSeasons a lateral axis (a limb, a
   * spray or a twig; not the main stem) keeps foliage at each of its nodes: as its first
   * needles fall, the node's buds put out new leafy shoot in their place, so the axis stays
   * clothed back from its tip over its last foliageSeasons plus this many years of growth, and
   * a fine twig stays leafy and alive that much longer. Each needle still falls after
   * foliageSeasons (the litter as before); an axis in too deep a shade for its order's
   * shadeTolerance01 still loses its leaves and dies at the shade checks. 0 = none (an axis
   * bare once its needles fall). A conifer whose foliage is borne on short-lived shoots its
   * limbs keep putting out anew, as the coast redwood's sprays, the shoot systems shed whole
   * and replaced from buds on the woody shoots behind them. Range 0 .. 200. Default 0. */
  foliageRenewalYears: number;
  /** Leaf Litter (Years on the Ground): how long a leaf (or needle shoot) that has fallen lies
   * on the ground under the plant before it has rotted away, drawn there as instances in
   * rosette.deadLeafAlbedo (InstanceSet.litter; none at 0 g); 0 none. Measured, to about a
   * third left: ash, alder, maple about 1; oak, beech, chestnut 2 .. 3; pine and spruce needles
   * 3 .. 5. Range 0 .. 10. Default 0. */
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
  /** Stem Form: the disused pipes' growth with the wood's age, 1 linear; past 1 they gather in
   * the old wood low on a stem, the young wood above holding fewer (at the plant's
   * growth.yearsToMaturity, as many as at 1), so the bole tapers more toward its top and its
   * form factor falls. Measured (fitted to stem volume equations for the trunk's breast-height
   * diameter and height: Laasasenaho 1982, eq. 61.3, its coefficients as Kangas et al. 2020,
   * Silva Fennica 54(4):10269, report them): Scots pine 3 (its volume from 1.22 to 1.09 times the
   * equation's), silver birch 3 (1.15 to 1.10); a Norway spruce's stem is already under the
   * equation's volume (0.87), so 1. Range 1 .. 4. Default 1. */
  disusedPipesAgeExponent: number;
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
  /** Stem Corners: stems angled in section, a rounded regular polygon of this many corners with
   * its corners on the stem's radius (a sedge's triangular culm: papyrus, Cyperus, Carex, 3; the
   * square stems of the mint family: mint, basil, lavender, sage, 4; a summer squash's 5-angled
   * stem, 5; a hop's six-angled bine, 6). Under 3: round. Every stem of the plant (an order's own
   * orders[].stemCornerCount sets its), not its roots. Range 0 .. 8. Default 0. */
  stemCornerCount: number;
  /** Stem Corner Rounding: each corner's radius × the stem's radius, 0 sharp, 1 round (papyrus
   * about 0.2, mint about 0.3, a squash's or a hop's blunt angles about 0.5). Range 0 .. 1. Default 0.3. */
  stemCornerRounding01: number;
  /** Stem Corners Round Off (m of radius): a stem that lignifies loses its angles as it thickens,
   * its corners rounding from half this radius to round at it (a lavender's, rosemary's or
   * sage's square shoots grow into round woody stems some 2 .. 4 mm in radius). 0: they never do
   * (mint, basil, nettle, sedges). Range 0 .. 0.05. Default 0. */
  stemCornerRoundRadiusM: number;
  /** Old wood's cross-section: an old stem is not round. Its flutes, lumps and the lobes under its
   * limbs (below) grow in from oldWoodOnsetRadiusM to oldWoodFullRadiusM of radius, so young
   * stems and twigs stay round; the radius stands for the wood's age (a stem gains about 1 .. 5
   * mm of radius a year: a hornbeam's bole fluted from about 10 cm across, at 25 .. 40 years).
   * All of it 0 (the default): round wood.
   * Flutes: ridges and grooves running up the old stem, this many round it (hornbeam about 5 ..
   * 9, sinewy; an old yew, juniper or olive 6 .. 12, deep and twisted; tropical fluted boles
   * 8 .. 16). Fewer than 2: none. Range 0 .. 16. Default 0. */
  fluteCount: number;
  /** Flute Depth: half the ridge-to-groove depth, × the stem's radius (hornbeam about 0.04 ..
   * 0.08, an old yew or olive 0.12 .. 0.3, a fluted tropical bole 0.08 .. 0.2). Range 0 .. 0.35. Default 0. */
  fluteDepthRatio: number;
  /** Flute Twist: the angle the flutes lean from the stem's axis at the trunk's surface (degrees,
   * positive: up and anticlockwise seen from above), as the spiral grain they follow; the same
   * twist per metre on thinner wood. Spiral grain: most trees 0 .. 5 (wood-science surveys),
   * hornbeam about 5 .. 15, sweet chestnut 10 .. 30, old juniper, olive and yew 20 .. 45
   * (estimates from photographs of their boles). Range -45 .. 45. Default 0. */
  fluteTwistDeg: number;
  /** Lumps: the old stem's low, broad irregularity (an old oak's uneven, bulging bole), its
   * depth × the stem's radius (a straight forest bole about 0.02, an old open-grown oak 0.1 ..
   * 0.2, an old olive 0.2 .. 0.3). Range 0 .. 0.3. Default 0. */
  lumpDepthRatio: number;
  /** Lump Length: how far along the stem the lumps run before they change, × the trunk's radius
   * at breast height (about 1 .. 3). Range 0.3 .. 10. Default 1.5. */
  lumpLengthRatio: number;
  /** Limb Lobes: the stem swollen under each large limb it bears, carrying the limb's wood down
   * (Mattheck's axiom of uniform stress: the swell under a beech's or a plane's big limbs), at
   * the limb's base by this × the limb's radius. Limbs a third of the stem's radius or more
   * have their full lobe, those under a fifth none. Beech and plane about 0.3 .. 0.6 (an
   * estimate from photographs and Mattheck's drawings), an old oak about 0.3. Range 0 .. 1. Default 0. */
  limbLobeRatio: number;
  /** Limb Lobe Length: how far down the stem a lobe runs before it has faded, × the stem's
   * diameter at the limb (about 1.5 .. 4). Range 0.5 .. 10. Default 2.5. */
  limbLobeLengthRatio: number;
  /** Old Wood Onset (m): the stem radius at which the flutes, lumps and lobes begin to show. Range 0.002 .. 1. Default 0.04. */
  oldWoodOnsetRadiusM: number;
  /** Old Wood Full (m): the stem radius from which they are full. Range 0.005 .. 3. Default 0.25. */
  oldWoodFullRadiusM: number;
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
  /** Branch Bark Ridge: the raised, darker crease of bark in the crotch, where a branch's bark and
   * its parent's are pushed together as both thicken (Shigo 1985, Can. J. Bot. 63:1391): it runs
   * round the branch's upper side where it leaves the bark and down its flanks. Its height, 1 an
   * eighth of the branch's base radius, and how much darker. 0 = none. Seen: a sharp ridge on oaks
   * and maples (Shigo's photographs), a dark chevron about each branch of a beech, faint on fruit
   * trees and on smooth young bark. Range 0 .. 1. Default 0. */
  branchBarkRidge01: number;
  /** Collar Wrinkles: the bark of a branch's collar folded in rings round the branch, as the
   * trunk's tissue grows over the branch's base each year; their depth, 1 a fortieth of the
   * branch's base radius. 0 = none. Seen: deep folds at a beech's forks and branch bases (its thin
   * bark wrinkles as the wood swells under it), marked on old oaks, slight on scaly bark. Range 0 .. 1. Default 0. */
  branchCollarWrinkles01: number;
  /** Junction Weld: shading blend at junctions. Range 0 .. 3. Default 1. */
  junctionWeld: number;
  /** Branch Collar Swelling: a side branch thickened where it leaves its parent, out to 1.5 of its
   * radii beyond the bark. Range 0 .. 1. Default 0. */
  branchCollar01: number;
  /** Knots: where a branch was shed, a rounded stub of its wood left on the stem, × the shed
   * branch's base radius, 0 = none. It comes when the branch is shed and shrinks as the stem
   * thickens round it, grown over (occluded) once the stem has thickened by three times its
   * width, leaving a low bulge of bark (a branch rose) there for good (small dead branches are
   * occluded in about 5 .. 15 years in oak and beech, longer in slow conifers). Range 0 .. 1.5. Default 0. */
  knotSizeRatio: number;
  /** Dead Branch Retention: years a shoot the shade has killed (its leaves shaded out) stands on
   * the plant as bare dead wood (tubes in the dead bark's colour, wood.deadBarkAlbedo), per
   * centimetre of its base's diameter when it died, before it falls: twigs drop within a
   * year or two, limbs stand longest. A dead axis falls with the one it stands on, and leaves
   * its knot when it falls. 0 = falls when it dies. Forestry accounts: poor self-pruners
   * (spruces, firs) keep dead branches for decades, so a few years per cm; good ones (beech,
   * hornbeam) drop them within a few years, under 1; dead branches stand longer the thicker
   * they are and the slower they rot (Mäkinen and Colin 1999, Scots pine). Range 0 .. 10. Default 0. */
  deadBranchYearsPerCm: number;
  /** Winter Buds: a bud in each leaf's axil on the leafy shoots, and one at each growing tip,
   * there from the node's forming till a shoot breaks from it or the node's leaves are gone
   * for good; its length at a tip (m), an axil's 0.75 of it. 0 = none. Winter twig keys
   * (Johnson and More, Collins Tree Guide 2006; Stace 2019): beech 15-25 mm, slender;
   * horse chestnut to 25 mm; ash, oak, lime, cherry 4-8 mm; apple, hazel about 4 mm. Range 0 .. 0.04. Default 0. */
  budLengthM: number;
  /** Bud Width, × its length: slender and pointed 0.2 (beech), ovoid 0.5-0.6 (oak, lime),
   * squat 0.9 (ash). Range 0.1 .. 1.2. Default 0.5. */
  budWidthRatio: number;
  /** Bud Angle to the Stem: 0 pressed flat to it (willow, apple), 60 spreading (beech). Range 0 .. 80. Default 35. */
  budAngleDeg: number;
  /** Albedo: the bud scales. Measured: brown scales about 0.05-0.25 (red over green and blue),
   * black (ash) about 0.02, green (sycamore) about 0.1-0.2. Range 0.01 .. 0.6 each. Default [0.2, 0.09, 0.04]. */
  budAlbedo: VerdantAlbedo;
  /** Leaf Scars: where a leaf has fallen, a low shield on the shoot under its bud, there four
   * years after its node's leaves are gone; its width × the stem's diameter. 0 = none.
   * Winter twig keys: small crescents 0.3-0.5 (beech, birch, cherry), half-round 0.5-0.6
   * (oak, lime), large shields 0.8-1 (ash, horse chestnut, walnut). Range 0 .. 1. Default 0. */
  leafScarRatio: number;
  /** Albedo: a leaf scar's corky face. Measured: pale tan to grey-brown, about 0.15-0.4. Range 0.05 .. 0.7 each. Default [0.3, 0.21, 0.12]. */
  leafScarAlbedo: VerdantAlbedo;
  /** Burls: rounded, lumpy outgrowths of the wood on the trunk and main limbs, per metre of them.
   * Each grows with the stem it is on. Range 0 .. 4. Default 0. */
  burlsPerM: number;
  /** Burl size, × the stem's radius where it grows. Range 0.1 .. 1.2. Default 0.45. */
  burlSizeRatio: number;
  /** Branch Scars: where a branch was shed, the eye-shaped scar it leaves in the bark, its half
   * height × the shed branch's base radius, 0 = none. Drawn on the bark from when the branch
   * is shed, widening with the stem as its bark stretches, till the stem there is old bark
   * (oldBarkFromRadiusM). Smooth-barked trees keep them for decades: beech, birch, aspen,
   * white poplar, walnut (a scar about as tall as the branch was thick: about 1). Range 0 .. 2. Default 0. */
  branchScarSizeRatio: number;
  /** Branch Scar Width: the eye's width over its height (beech about 1.2; birch and aspen,
   * drawn wide by the bark's stretching, 2 .. 3). Range 0.5 .. 4. Default 1.5. */
  branchScarWidthRatio: number;
  /** Branch Scar Chevron: the chevron of bark over a branch scar (beech's "Chinese moustache"),
   * each of its arms reaching round the stem this × the eye's half width from over its
   * middle, 0 = none (beech 2 .. 3, birch and poplar about 1.5). Range 0 .. 4. Default 0. */
  branchScarChevronRatio: number;
  /** Branch Scar Chevron Droop: the arms' fall below the horizontal (beech about 25, aspen and
   * poplar 35 .. 45). Range 0 .. 70. Default 30. */
  branchScarChevronDroopDeg: number;
  /** Albedo: branch scars (the eye and its chevron, at their darkest).
   * Measured, dark bark and scar tissue: about 0.02 .. 0.1. Range 0.01 .. 0.3 each. Default [0.035, 0.032, 0.03]. */
  branchScarAlbedo: VerdantAlbedo;
  /** Joint Constriction (ribbed and cladode stems). Range 0 .. 0.8. Default 0.42. */
  jointConstriction01: number;
  /** Radius Smoothing at Junctions. Range 0 .. 4. Default 1. */
  junctionRadiusSmoothing: number;
  /** Albedo: bark.
   * Measured, bark: about 0.05 .. 0.3 for most species, white birch bark up to about 0.7. Range 0.02 .. 0.75 each. Default [0.095, 0.047, 0.024]. */
  barkAlbedo: VerdantAlbedo;
  /** Albedo: dead bark.
   * Measured, dead and dry tissue (straw, dead leaves, old wood): about 0.1 .. 0.5, palest in
   * straw. Range 0.02 .. 0.6 each. Default [0.178, 0.162, 0.133]. */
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
   * Measured, bark: about 0.05 .. 0.3 for most species, white birch bark up to about 0.7. Range 0.02 .. 0.75 each. Default [0.069, 0.051, 0.051]. */
  barkSecondaryAlbedo: VerdantAlbedo;
  /** Albedo: the outer bark where the pattern shows: the ridges' and plates' tops, the old bark
   * not yet shed between a plane's patches or hanging in a eucalypt's ribbons. On stems wide
   * enough for the pattern (from a fifth of barkPatternScaleM to four fifths), thinner ones
   * keeping barkAlbedo: a eucalypt's pale limbs under the grey-brown strips on its trunk. null =
   * barkAlbedo.
   * Measured, bark: about 0.05 .. 0.3 for most species, white birch bark up to about 0.7. Range 0.02 .. 0.75 each. Default null. */
  barkOuterAlbedo: VerdantAlbedo | null;
  /** The bark pattern's shape (the old bark's too, where its own oldBark* is null; each pattern
   * reads the controls it has). Furrow Twist: the lean of the furrows, plates and fibres from
   * the stem's axis, toward the bark maps' +u (round the stem) as they rise; rounded so the
   * bark's tile repeats, to steps of about 6° on coarse patterns. Furrowed, Plated, Scaly,
   * Fibrous.
   * Measured: most trees 0; sweet chestnut's spiral furrows 20 .. 45 on old trunks, an old
   * olive's or pomegranate's twisted trunk 15 .. 40, junipers' and cypresses' fibres 10 .. 30. Range -45 .. 45. Default 0. */
  barkFurrowTwistDeg: number;
  /** Ridge Interlace: 0 ridges running side by side (poplar, willow), 1 ridges parting and
   * joining in a net round lens-shaped furrows (ash's fine diamonds, black locust); on Fibrous,
   * the strips braiding (redwood, cedar). Furrowed, Fibrous. Measured: about 0.15 on oak, 0.2 on
   * cork oak, 0.25 on black poplar, 0.8 .. 0.9 on ash. Range 0 .. 1. Default 0. */
  barkRidgeInterlace01: number;
  /** Ridge Breaks: cracks across the ridges, 0 unbroken ridges (ash), 1 ridges broken into short
   * blocks (oak, black cherry's old bark). Furrowed. Range 0 .. 1. Default 0.5. */
  barkRidgeBreak01: number;
  /** Crack Spacing: the cross-cracks' spacing along a ridge, × barkPatternScaleM (a ridge is about
   * 0.87 of it across), each ridge with rows of its own, so a block spans its ridge; 0 the
   * pattern's own net of cracks (blocks about half a ridge wide, as long as Ridge Breaks makes
   * them). Furrowed. Measured (estimated from photographs): a pedunculate oak's blocks about
   * twice as long as its ridges are wide, 1.75. Range 0 .. 8. Default 0. */
  barkCrackSpacingRatio: number;
  /** Furrow Width: a furrow's (or a fissure's between plates) width over a ridge's (or a plate's).
   * Furrowed, Plated, Scaly, Fibrous. Measured: about 0.2 on black pine's and pear's plates,
   * 0.3 .. 0.5 on ash, about 1 on oak and poplar, 1.5 .. 2 on cork oak's deep furrows. Range 0.05 .. 3. Default 0.3. */
  barkFurrowToRidgeRatio: number;
  /** Ridge Flatness: 0 ridges rounded across and plates flaking in layers, 1 flat-topped ridges
   * and plates between steep walls (black pine, cork oak, mature pear). Furrowed, Plated. Range 0 .. 1. Default 0. */
  barkRidgeFlat01: number;
  /** Plate Aspect: a plate's (or a flake's, or a shed patch's) length along the stem over its
   * width; 0 the pattern's own (plates 2, flakes 1.7, patches 1.6). Rounded so the tile repeats.
   * Plated, Scaly, ExfoliatingPatches. Measured: about 1 on persimmon's square "alligator"
   * blocks, 1.5 .. 3 on pines, 2 .. 4 on larch; 1.2 .. 1.5 on plane's jigsaw patches, 3 .. 6 on
   * eucalypts' ribbons. Range 0 .. 6. Default 0. */
  barkPlateAspectRatio: number;
  /** Crack Depth: how deep the cracks between plates go, 1 to the furrow's floor, 0 shallow lines
   * between plates. Plated, Scaly. Measured (as a share of the bark's thickness): deep on
   * persimmon and old pines (0.8 .. 1), shallow on spruce's and apple's flakes (0.3 .. 0.5). Range 0 .. 1. Default 1. */
  barkCrackDepth01: number;
  /** Lenticel Length: a lenticel's length round the stem, × barkPatternScaleM. Lenticellate,
   * PeelingPapery. Measured: cherry's horizontal bands 1 .. 5 cm (to 10 cm on Tibetan cherry),
   * birch's 0.5 .. 2 cm, rowan's, hazel's and alder's short dots 2 .. 5 mm. Range 0.1 .. 4. Default 1. */
  barkLenticelLengthRatio: number;
  /** Lenticel Spacing: the rows' spacing along the stem, × barkPatternScaleM; 0 the pattern's
   * own (Lenticellate 0.3, PeelingPapery 0.17). Lenticellate, PeelingPapery. Measured: cherry's
   * bands 0.5 .. 2 cm apart, birch's 1 .. 4 cm. Range 0 .. 4. Default 0. */
  barkLenticelSpacingRatio: number;
  /** Peel Curl: how far a peeling sheet's or patch's edge curls back off the bark, 0 lying flat,
   * 1 rolled (paper birch, river birch). PeelingPapery, ExfoliatingPatches. Range 0 .. 1. Default 0. */
  barkPeelCurl01: number;
  /** Peel Share: the share of the bark's surface peeling: lifted sheets on PeelingPapery, shed
   * patches (fresh and recent) on ExfoliatingPatches; 0 the pattern's own (sheets 0.5, patches
   * 0.7). Measured: silver birch about 0.2 .. 0.4, paper and river birch 0.5 .. 0.8; plane's
   * patchwork 0.4 .. 0.7, eucalypts to 0.9. Range 0 .. 1. Default 0. */
  barkPeelShare01: number;
  /** Irregularity: how much the pattern's scale wanders over the bark, 0 a regular pattern, 0.5
   * as most bark, 1 plates and ridges of very mixed sizes (old oak, cork oak); past 0.5 a
   * Furrowed ridge's blocks also stand at uneven heights. Every pattern but RingScarred and
   * LeafBases. Range 0 .. 1. Default 0.5. */
  barkIrregularity01: number;
  /** Bark Seed: where the pattern's ridges, plates and lenticels fall. 0: the pattern's own
   * layout, the same on every plant with the same bark; any other whole number gives each
   * plant its own (set it from the plant's seed for a stand of trees). Passed as
   * BarkExtras.seed. Range 0 .. 4294967295. Default 0. */
  barkSeed: number;
  /** Old Bark: the stem radius past which the bark is the old bark, its own pattern and colour (0:
   * one bark all over; a birch's black fissured base, a pine's grey plates under its orange upper
   * trunk). Range 0 .. 1. Default 0. */
  oldBarkFromRadiusM: number;
  /** Old Bark Pattern. Default "Furrowed". */
  oldBarkPattern: VerdantBarkPattern;
  /** Albedo: old bark.
   * Measured, bark: about 0.05 .. 0.3 for most species, white birch bark up to about 0.7. Range 0.02 .. 0.75 each. Default [0.042, 0.032, 0.024]. */
  oldBarkAlbedo: VerdantAlbedo;
  /** The old bark's own shape (OldBark.shape), each as the bark's control of the same name
   * reads it; null = the bark's (barkFurrowTwistDeg .. barkIrregularity01): a birch's fissured
   * base, a pine's deep plates under the thin flakes of its upper trunk. Range -45 .. 45. Default null. */
  oldBarkFurrowTwistDeg: number | null;
  /** Range 0 .. 1. Default null. */
  oldBarkRidgeInterlace01: number | null;
  /** Range 0 .. 1. Default null. */
  oldBarkRidgeBreak01: number | null;
  /** Range 0 .. 8. Default null. */
  oldBarkCrackSpacingRatio: number | null;
  /** Range 0.05 .. 3. Default null. */
  oldBarkFurrowToRidgeRatio: number | null;
  /** Range 0 .. 1. Default null. */
  oldBarkRidgeFlat01: number | null;
  /** Range 0 .. 6. Default null. */
  oldBarkPlateAspectRatio: number | null;
  /** Range 0 .. 1. Default null. */
  oldBarkCrackDepth01: number | null;
  /** Range 0.1 .. 4. Default null. */
  oldBarkLenticelLengthRatio: number | null;
  /** Range 0 .. 4. Default null. */
  oldBarkLenticelSpacingRatio: number | null;
  /** Range 0 .. 1. Default null. */
  oldBarkPeelCurl01: number | null;
  /** Range 0 .. 1. Default null. */
  oldBarkPeelShare01: number | null;
  /** Range 0 .. 1. Default null. */
  oldBarkIrregularity01: number | null;
  /** Young Bark: the stem radius below which the bark is the young shoots' own colour (0: none;
   * a birch's or an aspen's red-brown twigs under its white limbs, a dogwood's red shoots). Range 0 .. 0.2. Default 0. */
  youngBarkToRadiusM: number;
  /** Albedo: young bark.
   * Measured, bark: about 0.05 .. 0.3 for most species, white birch bark up to about 0.7. Range 0.02 .. 0.75 each. Default [0.09, 0.04, 0.025]. */
  youngBarkAlbedo: VerdantAlbedo;
  /** Moss Cover: the share of the bark that moss cushions cover where they grow best (the upper,
   * shaded side of old wood; Material.extras.bark.moss); 0 = none. Over bark and dead wood, in
   * patches a few centimetres across, on stems from about 1 cm thick (fully from 3 cm). Range 0 .. 1. Default 0. */
  mossCover01: number;
  /** Albedo: moss.
   * Measured, mosses (pleurocarpous and cushion mosses, moist): about 0.05 .. 0.15 in green,
   * darker in red and blue; dry moss paler and browner. Dense moss turf about 0.034 .. 0.055 at
   * 550 nm, wet or dry (Lovelock & Robinson 2002, Plant Cell Environ. 25:1239); a pale sheet of
   * epiphytic moss on an old oak about 0.12 in green, 0.8 × its bark's luminance, green over
   * red about 1.4 (measured beside the bark in photographs). Range 0.02 .. 0.25 each. Default [0.05, 0.1, 0.025]. */
  mossAlbedo: VerdantAlbedo;
  /** Moss Upward: how strongly moss keeps to the bark's upper side (0 all round, 1 the top of a
   * limb about three times as covered as a trunk's side, its underside bare). Range 0 .. 1. Default 0.7. */
  mossUpward01: number;
  /** Moss Shade: how strongly moss keeps to the shade (the bark's ambient occlusion: 0 alike in
   * sun and shade, 1 none in full light and twice the cover in deep shade). Range 0 .. 1. Default 0.7. */
  mossShade01: number;
  /** Moss Furrow to Ridge: the moss's density in a furrow of the bark's full depth over its
   * density on the ridges (between, by the depth): 1 alike, 0 on the ridges alone. Mosses hold
   * water and silt in the furrows and colonise them first; on old oaks the moss runs up the
   * furrows in strips (field accounts; photographs of mossy oak trunks). Range 0 .. 6. Default 2.5. */
  mossFurrowToRidgeRatio: number;
  /** Moss Half Height: the height up the stem (m) over which the moss's density halves, densest
   * at the ground; 0 = the same at every height. Bryophytes dominate the sheltered, humid base
   * of a trunk and thin upward, lichens taking the drier, lighter bark higher up (zonation by
   * height and aspect on oak, holly and yew: UEA ePrints 63218; epiphyte surveys sampling the
   * base to 1 m apart from the trunk above). A mossy old oak's film thins over about its
   * first 1 .. 2 m. Range 0 .. 30. Default 0. */
  mossHalfHeightM: number;
  /** Moss Patchiness: 1 = in separate patches (cushions, mossCover01 of the bark), 0 = one film
   * over the bark whose density is how much of it shows the moss (a mat of pleurocarpous
   * mosses, Hypnum, Isothecium, spreading in sheets on old trunks). Range 0 .. 1. Default 1. */
  mossPatchiness01: number;
  /** Lichen Cover: the share of the bark that crustose and foliose lichens cover where they grow
   * best (Material.extras.bark.lichen); 0 = none. Under the moss, in patches about 2 cm
   * across, on stems from a few millimetres thick (fully from 8 mm). Range 0 .. 1. Default 0. */
  lichenCover01: number;
  /** Albedo: lichen.
   * Measured, crustose and foliose bark lichens: pale grey-green about 0.25 .. 0.45 (Lecanora,
   * Parmelia, Hypogymnia), yellow-orange Xanthoria up to 0.5 in red. Range 0.05 .. 0.6 each. Default [0.3, 0.33, 0.26]. */
  lichenAlbedo: VerdantAlbedo;
  /** Lichen Upward: how strongly lichens keep to the bark's upper side (as mossUpward01). Range 0 .. 1. Default 0.2. */
  lichenUpward01: number;
  /** Lichen Shade: how strongly lichens keep to the shade (as mossShade01; most bark lichens
   * want light, 0). Range 0 .. 1. Default 0. */
  lichenShade01: number;
  /** Lichen Furrow to Ridge: as mossFurrowToRidgeRatio. Crustose lichens spread in broad crusts
   * over the ridges' faces and leave the furrows to the moss: 0.4 most in the furrows' lee, 0
   * on the ridges alone. Range 0 .. 6. Default 0.4. */
  lichenFurrowToRidgeRatio: number;
  /** Lichen Half Height: as mossHalfHeightM; 0 = the same at every height. Range 0 .. 30. Default 0. */
  lichenHalfHeightM: number;
  /** Lichen Patchiness: as mossPatchiness01 (0: one crust whose density shows). Range 0 .. 1. Default 1. */
  lichenPatchiness01: number;
  /** Albedo: stem green.
   * Measured, green tissue (leaf spectra over the sRGB primaries; the ColorChecker foliage
   * patch is [0.095, 0.15, 0.056]): green about 0.05 .. 0.15, pale young growth up to 0.2;
   * chlorophyll absorbs much of the red and blue, not all. Range 0.01 .. 0.2 each. When green is its largest channel: red 0.45 .. 0.9 and blue 0.2 .. 0.8 of the green. Default [0.083, 0.183, 0.037]. */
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
   * Measured, roots, tubers and runners: about 0.1 .. 0.6 (velamen whitish when dry). Range 0.02 .. 0.7 each. Default [0.342, 0.418, 0.275]. */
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
   * Measured, roots, tubers and runners: about 0.1 .. 0.6 (velamen whitish when dry). Range 0.02 .. 0.7 each. Default [0.578, 0.392, 0.138]. */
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
  /** A catkin's length (m). Measured: a birch's 3 .. 6 cm, a walnut's 5 .. 15, a cycad's
   * male cone 30 .. 60 (Cycas revoluta; Flora of China). Range 0.004 .. 0.8. Default 0.05. */
  lengthM: number;
  /** A catkin's radius (m). Measured: a birch's 3 .. 5 mm, a cycad's male cone 4 .. 8 cm. Range 0.0008 .. 0.2. Default 0.004. */
  radiusM: number;
  /** A bare stalk (peduncle) under each catkin or pollen cone (m), in inflorescence.stalkAlbedo;
   * 0 = stalkless. Measured: a stag's-horn clubmoss's strobili on stalks 2 .. 12 cm (Stace), a
   * Ginkgo's pollen catkins on stalks about 1 cm. Range 0 .. 0.3. Default 0. */
  stalkLengthM: number;
  /** How far it hangs: 0 stands out as its bud points, 1 hangs plumb (less with less gravity). Range 0 .. 1. Default 1. */
  pendulous01: number;
  /** How far a terminal catkin's bud points off its shoot's line (degrees), the catkin standing
   * that far out from the tip; null = 34. Measured: a cycad's male cone erect on the stem's
   * line (0); a birch's or an alder's catkins splayed 25 .. 45 off the twig's tip. Range 0 .. 90. Default null. */
  tipLeanDeg: number | null;
  /** Its albedo in flower.
   * Measured, petals and other floral parts: white petals about 0.6 .. 0.85; a pigmented petal
   * reflects its own colour up to that and absorbs the rest down to about 0.02. Range 0.01 .. 0.85 each. Default [0.584, 0.456, 0.098]. */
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
  /** Rosette Start Angle: the azimuth (degrees about the plant's axis, from its x axis toward
   * its z axis; an apical rosette's from its stem tip's normal) of a rosette's first leaf, the
   * rest following it on the divergence angle; for basal and apical rosettes and tussocks.
   * null = from the seed while individuality01 is above 0, else 0 (every seed's first leaf the
   * same way). Range 0 .. 360. Default null. */
  startAngleDeg: number | null;
  /** Rosette Individuality: how far the seed moves a rosette's (basal or apical, or a tussock's)
   * leaf count (up to ±30 % at 1, its stolons' daughters in proportion), leaf size (±20 %) and
   * pitch (±0.12 of it), plant to plant, and each leaf's pitch (±7 degrees) and size (±10 %)
   * round them; above 0 the first leaf's azimuth comes from the seed too (startAngleDeg null).
   * 0 = every seed's rosette the same but for small jitter. Suggested: about 0.5 for a uniform
   * cultivar (a lettuce's or a spinach's leaf count varies about ±10 % plant to plant in one bed,
   * coefficient of variation 5 .. 12 %), 0.8 .. 1 for a wild rosette (a dandelion's, a
   * plantain's). Range 0 .. 1. Default 0. */
  individuality01: number;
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
  /** Rhizome: the length (m, at maturity) of a basal rosette's short stem, the stock or rhizome
   * its leaves rise from (a fern's, an iris's, a primrose's), drawn as a tube (PlantOutput.tubes,
   * in the bark's colour, both ends rounded) from just under the soil line, with the rosette's
   * leaf bases set into its surface over its round tip and rhizomeLeafSpan01 of its length back
   * from there, evenly over it: the youngest at its apex, the older further out and down, so its
   * tip is the crown the leaves meet in. It grows with the plant, 0.38 of its length and girth when young. Not
   * a stolon's daughter rosette's. 0 (the default): none, the leaves set on the ground round the
   * plant's base (habit.basalCrownRadiusM) as before. Range 0 .. 1. Default 0. */
  rhizomeLengthM: number;
  /** The rhizome's radius (m, at maturity), its old leaf bases included. Range 0.002 .. 0.2. Default 0.015. */
  rhizomeRadiusM: number;
  /** The rhizome's lean from upright (degrees): 0 an erect stock, 90 a rhizome creeping along the
   * ground, half sunk in it (toward an azimuth from the seed). Range 0 .. 90. Default 0. */
  rhizomeLeanDeg: number;
  /** The share of the rhizome's length, back from its tip, its leaf bases are spread over. Range 0 .. 1. Default 0.3. */
  rhizomeLeafSpan01: number;
  /** A stolon's radius (m). Range 0.0005 .. 0.01. Default 0.002. */
  stolonRadiusM: number;
  /** A stolon's albedo.
   * Measured, roots, tubers and runners: about 0.1 .. 0.6 (velamen whitish when dry). Range 0.02 .. 0.7 each. Default [0.323, 0.102, 0.058]. */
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
  /** Turn To The Light: how far a basal rosette (and a tussock, and a stolon's daughter
   * rosette) turns its axis, and its leaves with it, toward the light, 0 (upright, the default)
   * .. 1 (its axis along the light's direction at its centre): a rosette on a windowsill or
   * under a lamp to one side, or one grown in orbit. Range 0 .. 1. Default 0. */
  lightTurn01: number;
  /** Leaf Sheath (pseudostem), × leaf size. Range 0 .. 1.5. Default 0. */
  leafSheathRatio: number;
  /** Crown Leaf Stagger: an apical rosette's leaves leave the stem one above another, the
   * outermost this share of its own length below the tip, the younger ones in proportion
   * higher (a leek's fan, each blade from its own sheath). 0 = all from the tip. Range 0 .. 0.6. Default 0. */
  crownLeafStagger01: number;
  /** Albedo: senescent.
   * Measured, dead and dry tissue (straw, dead leaves, old wood): about 0.1 .. 0.5, palest in
   * straw. Range 0.02 .. 0.6 each. Default [0.254, 0.147, 0.047]. */
  deadLeafAlbedo: VerdantAlbedo;
}

/** Where and how flowers are borne. */
export interface VerdantInflorescence {
  /** Inflorescence Type. None, Solitary, Raceme, TieredWhorl, Panicle, Umbel, Capitulum,
   * Strobilus, Spike, Cyme. A Spike is an unbranched axis of stalkless florets (a cereal ear, a
   * catkin, a cattail), drawn as one template an ear: the spike* fields below size it. A Cyme's
   * every axis ends in a flower and goes on from below it (cymeForm, cymeFlowerCount). Default "None". */
  layout: VerdantInflorescenceLayout;
  /** A cyme's branching. Dichasial: two laterals under each flower, pair on pair (a
   * stitchwort's, a gentian's or an African violet's). Scorpioid: one lateral, on alternate
   * sides, the whole coiled toward its tip like a scorpion's tail (a borage's, a
   * forget-me-not's, a comfrey's). Default "Dichasial". */
  cymeForm: VerdantCymeForm;
  /** A cyme's flowers: a dichasium's are 1, 3, 7, 15, 31 or 63 (its levels; the nearest is
   * drawn). Measured: an African violet's cymes 3 .. 10 flowers, a gentian's 3 .. 10, a
   * borage's 5 .. 15, a forget-me-not's 10 .. 40 (Stace; Flora of China). Range 1 .. 63. Default 7. */
  cymeFlowerCount: number;
  /** Inflorescence Position. Terminal, Axillary, Cauliflorous. Default "Terminal". */
  position: VerdantInflorescencePosition;
  /** Cauliflorous: the highest branch order that bears flowers along its old wood (0 the trunk
   * alone; more, ramiflory: along the branches too). Measured: a cocoa's trunk and main
   * branches (1 .. 2), a redbud's trunk to its twigs, a mezereon's along every bare twig. Range 0 .. 8. Default 0. */
  cauliflorousMaxOrder: number;
  /** Cauliflorous: flowers at each place on the old wood, side by side round the stem (a
   * fascicle). Measured: a mezereon's in twos to fours (Stace), a redbud's 4 .. 8, a cocoa's
   * cushions of tens over the years (Flora of China; Wood and Lass, Cocoa). Range 1 .. 12. Default 1. */
  cauliflorousClusterCount: number;
  /** Cauliflorous: the share of the old wood's nodes that flower, each node a chance; null =
   * every other node at about a half (a quarter of them). Measured: a mezereon's flowers at
   * nearly every node of last year's shoots (0.8 .. 0.9), a redbud's at most (Stace). Range 0 .. 1. Default null. */
  cauliflorousNodeShare01: number | null;
  /** Axillary: flowers in the leaves' axils, whether or not a branch grew there (an unbranched
   * stem's, a gentian's or a dead-nettle's); false = only at the nodes that bore a branch. Default false. */
  axillaryLeafNodes: boolean;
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
  /** A ground rosette's scape (its leafless flowering stem) height, × leaf size; a water
   * rosette's, above the water (0: the flower floats on it, a water lily's). null = auto (about
   * 1.1; in water 0.6 .. 0.95, or a buoyant plant's 0.36 .. 0.54 m). Measured: a white water
   * lily's flowers float, or stand up to a few cm clear; a lotus's 1 .. 2 m over the water. Range 0 .. 5. Default null. */
  scapeHeightRatio: number | null;
  /** Scapes: the flowering stems (a grass's culms) a ground rosette or tussock sends up.
   * null = auto: 6 for a tussock, 3 for a floating rosette, else 1. Range 1 .. 80. Default null. */
  scapeCount: number | null;
  /** A ground rosette's scape radius at its base (m). Range 0.0005 .. 0.08. Default 0.012. */
  scapeRadiusM: number;
  /** The rachis's radius at its base (m), tapering to 0.45 of it at the tip, for every layout
   * with one; null = from the layout: a tiered whorl's 2.8 cm (a banana's), a panicle's from
   * its fruit or scape, a spike's from its radius, a raceme's from its petals. Measured: a
   * basil's or mint's flowering stem 1 .. 2 mm, a banana's 2 .. 4 cm. Range 0.0003 .. 0.05. Default null. */
  rachisRadiusM: number | null;
  /** Culm Leaves: stem leaves on each scape (a grass's culm), at nodes over its lower two thirds,
   * alternate, each a sheath round the culm most of the way to the next node and a blade arching
   * out from its top, in the leaves' summer albedo. 0 = a bare scape. Range 0 .. 6. Default 0. */
  culmLeafCount: number;
  /** A culm leaf's blade length, × the plant's leaf size; each higher one shorter, the top one (the
   * flag leaf) 0.6 of the lowest. Its width is leaf.laminaAspect × its length. Range 0.05 .. 1.5. Default 0.4. */
  culmLeafLengthRatio: number;
  /** Peduncle Gravitropism at 1 g: -1 up .. 1 down. Range -1 .. 1. Default 0.45. */
  peduncleGravitropism: number;
  /** Peduncle Bend: how far (degrees) the top of a lone flower's, a capitulum's or an umbel's
   * peduncle (or scape) turns its head off the stalk's line, down toward gravity, in place of
   * peduncleGravitropism's lean: 90 holds it level, more nods it past level. Measured: a bird of
   * paradise's spathe at about 90 to its peduncle, a ripe sunflower's head 120 .. 160, a
   * snowdrop's or a fritillary's flower about 150 .. 170. null = none. Range 0 .. 180. Default null. */
  peduncleBendDeg: number | null;
  /** Tiers along the Rachis. A tiered whorl's and a panicle's tiers along the rachis; a raceme has 2
   * x this many florets, at least 4 (with flowersPerWhorl above 1, this many whorls); the other
   * layouts do not read it. Measured: a foxglove's raceme 20 .. 80 flowers (Stace). Range 1 .. 48. Default 4. */
  tierCount: number;
  /** A raceme's flowers at each node: 1 alternate, on the golden angle; more, in whorls of this
   * many evenly round the rachis, each whorl turned half a step from the last. Measured: an
   * arrowhead's whorls of 3 (3 .. 5 whorls), a water plantain's 3 .. 10, a dead-nettle's or
   * mint's verticillasters of 6 .. 20 (Stace). Range 1 .. 24. Default 1. */
  flowersPerWhorl: number;
  /** How long (years) a raceme's, a flowering spike's or a cyme's flowering runs (a cyme's from
   * its first flower to its youngest): each flower opens, and its fruit sets
   * and ripens, later by its place along the rachis (0 at the base, 1 at the tip) less a half,
   * times this, the middle of the raceme at bloomTimeYears (acropetal; on top of
   * phenologySpread01). Measured: a foxglove's spike opens over 4 .. 6
   * weeks, about 0.1 (Stace; RHS), a bluebell's or a lupin's over 2 .. 3 weeks. 0 = together. Range 0 .. 0.4. Default 0. */
  acropetalYears: number;
  /** Flowers / Branches / Rays per Tier. A tiered whorl's units in each whorl; a panicle's side
   * branches in a tier, fewer toward the tip (to a quarter), at least 2; an umbel's rays (a
   * carrot's 20 .. 40, a hogweed's 15 .. 30, a papyrus's 100 .. 200); a raceme does not read it. Range 1 .. 200. Default 6. */
  unitsPerTier: number;
  /** Panicle: flowers in the umbellate cluster at each side branch's tip (an agave's, at most
   * 40); umbel: at each ray's tip (an umbellet; a carrot's 15 .. 60 flowers), at most 60, the
   * rays then of three lengths (an elder's cyme) unless umbelRaySpreadDeg is set; 1 = one flower. Range 1 .. 60. Default 1. */
  flowersPerCluster: number;
  /** An umbel's ray length (m); null = 0.45 × peduncleLengthM, at least 0.06. Measured: a
   * carrot's 3 .. 7 cm, a hogweed's 5 .. 10 cm, a papyrus's 10 .. 30 cm (Flora of Tropical East
   * Africa). Range 0.003 .. 0.5. Default null. */
  umbelRayLengthM: number | null;
  /** The angle (degrees) an umbel's outermost rays stand from its peduncle, the rays spread evenly
   * over the cap within it, all as long, each umbellet facing along its ray: a carrot's flat
   * umbel about 70, a hogweed's 80, a papyrus's globe of rays 150. null = every ray at about 57
   * degrees, in a ring. Range 5 .. 175. Default null. */
  umbelRaySpreadDeg: number | null;
  /** A compound umbel's secondary rays (each umbellet flower's pedicel, m), drawn as stalks; null =
   * 1.5 × petal length, at least 6 mm, not drawn. Measured: a carrot's 2 .. 10 mm, a hogweed's
   * 5 .. 15 mm, a papyrus's 3 .. 5 spikelet-bearing rays 1 .. 3 cm. Range 0.001 .. 0.2. Default null. */
  umbelletRayLengthM: number | null;
  /** A spike's length (m): the part of its axis that bears florets. Range 0.005 .. 0.6. Default 0.08. */
  spikeLengthM: number;
  /** A spike's radius at its widest, florets included (m). Range 0.001 .. 0.06. Default 0.008. */
  spikeRadiusM: number;
  /** A spike's florets per metre of its length (4 to 600 are drawn). Range 20 .. 3000. Default 400. */
  spikeFloretsPerM: number;
  /** A flowering spike's flowers, each its own and opening in its place, spread evenly over its
   * florets (no more than them); null = its florets, at most 60. Measured: a great mullein's
   * spike 150 .. 300 flowers over the season (Stace), a bear's breeches' 50 .. 80. Range 1 .. 600. Default null. */
  spikeFlowerCount: number | null;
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
  /** Arc (degrees, 30..360) a tier's units spread over round the axis. A raceme's flowers too:
   * under 360 they all stand to one side (a secund raceme), over this arc centred on the side
   * its rachis bows down to: a bluebell's, a foxglove's or a lily of the valley's about 90 .. 120. Default 360. */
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
  /** Flowering Spurs: the share of short shoots (orders[].shortShoots) that bear a cluster of
   * flowersPerApex flowers at their tip, and the fruit after, on wood a year old or more
   * (Terminal). 0 none. Measured: apple and pear bear most of their crop on spurs on two-year
   * and older wood, about half the spurs flowering in a year (more in an "on" year); cherry
   * and plum spurs alike. Range 0 .. 1. Default 0. */
  spurFlowerShare01: number;
  /** Spathe Wrap: the spathe's length as a share of spatheLengthM; above 0.08 a spathe (a large
   * bract) stands at the stalk's top, below the flowers. Range 0 .. 1. Default 0. */
  spatheWrap01: number;
  /** Spathes: bracts like it evenly round the stalk's top. Measured: an arum's, a calla's or a
   * bird of paradise's 1; a bougainvillea's 3 round each cluster of 3 flowers. Range 1 .. 12. Default 1. */
  spatheCount: number;
  /** A spathe's length (m) at a spatheWrap01 of 1; null = 1.94 × the petal length, at least 8 cm.
   * Measured: a bird of paradise's 10 .. 20 cm, a lords-and-ladies' 15 .. 25 cm, an Anthurium's
   * 8 .. 20 cm, a bougainvillea's bracts 2.5 .. 5 cm. Range 0.005 .. 0.6. Default null. */
  spatheLengthM: number | null;
  /** A spathe's width over its length (an Anthurium's heart-shaped spathe about 0.7, a
   * bougainvillea's ovate bract 0.6, a bird of paradise's boat 0.25). Range 0.1 .. 1.5. Default 0.96. */
  spatheWidthRatio: number;
  /** The angle (degrees) a spathe leans from the stalk's line; null = about 16. An arum's hood
   * stands near 10, an Anthurium's spathe spreads 60 .. 90, a bird of paradise's boat about 90
   * from its peduncle. Range 0 .. 120. Default null. */
  spatheSpreadDeg: number | null;
  /** Albedo of the spathe, from its base; null = the petal albedo.
   * Measured, petals and other floral parts: white petals about 0.6 .. 0.85; a pigmented petal
   * reflects its own colour up to that and absorbs the rest down to about 0.02. Range 0.01 .. 0.85 each. Default null. */
  spatheAlbedo: VerdantAlbedo | null;
  /** Albedo of the spathe's tip, its colour running to it from the base; null = the spathe
   * albedo (white, when that is null too).
   * Measured, petals and other floral parts: white petals about 0.6 .. 0.85; a pigmented petal
   * reflects its own colour up to that and absorbs the rest down to about 0.02. Range 0.01 .. 0.85 each. Default null. */
  spatheTipAlbedo: VerdantAlbedo | null;
  /** Albedo: bract.
   * Measured, petals and other floral parts: white petals about 0.6 .. 0.85; a pigmented petal
   * reflects its own colour up to that and absorbs the rest down to about 0.02. Range 0.01 .. 0.85 each. Default [0.107, 0.01, 0.027]. */
  bractAlbedo: VerdantAlbedo;
  /** Albedo: stalk.
   * Measured, green tissue (leaf spectra over the sRGB primaries; the ColorChecker foliage
   * patch is [0.095, 0.15, 0.056]): green about 0.05 .. 0.15, pale young growth up to 0.2;
   * chlorophyll absorbs much of the red and blue, not all. Range 0.01 .. 0.2 each. When green is its largest channel: red 0.45 .. 0.9 and blue 0.2 .. 0.8 of the green. Default [0.085, 0.188, 0.038]. */
  stalkAlbedo: VerdantAlbedo;
  /** Albedo: spikelet.
   * Measured, dead and dry tissue (straw, dead leaves, old wood): about 0.1 .. 0.5, palest in
   * straw. Range 0.02 .. 0.6 each. Default [0.571, 0.539, 0.275]. */
  spikeletAlbedo: VerdantAlbedo;
  /** Albedo: spikelet ripe.
   * Measured, dead and dry tissue (straw, dead leaves, old wood): about 0.1 .. 0.5, palest in
   * straw. Range 0.02 .. 0.6 each. Default [0.6, 0.414, 0.14]. */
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
  /** Outer Whorl Angle: the outer perianth whorl's tepals (sepals) held this far off the flower's
   * axis: 0 upright, 90 spread flat, past 90 hanging (an iris's falls about 120 .. 140, a
   * turk's-cap lily's recurved 150). null = from corollaCup. Two whorls or more: each whorl
   * its own angle, those between the outer and the inner one's in turn. Range 0 .. 170. Default null. */
  outerWhorlAngleDeg: number | null;
  /** Inner Whorl Angle: the innermost whorl's, likewise (an iris's standards upright, about 10 ..
   * 25; a lily's and an Alstroemeria's about as the outer). null = from corollaCup. Range 0 .. 170. Default null. */
  innerWhorlAngleDeg: number | null;
  /** Inner Whorl Length: the innermost whorl's tepals' length × the outer's, the whorls between
   * in turn (an iris's standards about 0.9 of its falls, a tulip's inner tepals as long). Range 0.1 .. 2. Default 0.68. */
  innerWhorlLengthRatio: number;
  /** Inner Whorl Width: the innermost whorl's tepals' width × the outer's (Alstroemeria's inner
   * three narrower, about 0.6; a lily's inner broader, about 1.3). Range 0.2 .. 3. Default 1. */
  innerWhorlWidthRatio: number;
  /** Inner Whorl Apex (Pointed↔Rounded): the innermost whorl's tips; null = petalApexRoundness01. Range 0 .. 1. Default null. */
  innerWhorlApexRoundness01: number | null;
  /** Albedo of the innermost whorl's tepals, the whorls between running to it; null = the
   * petal albedo (bicoloured irises' standards apart from their falls, Alstroemeria's streaked
   * inner tepals).
   * Measured, petals and other floral parts: white petals about 0.6 .. 0.85; a pigmented petal
   * reflects its own colour up to that and absorbs the rest down to about 0.02. Range 0.01 .. 0.85 each. Default null. */
  innerWhorlAlbedo: VerdantAlbedo | null;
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
  /** A hooded bract over each flower, cupped and arching from behind its base over its upper
   * side, in inflorescence.bractAlbedo: its length over the petal's; 0 = none. Measured: a bear's
   * breeches' spiny purple bract 3 .. 4 cm over a 4 .. 5 cm corolla (0.8), a shrimp plant's
   * overlapping bracts (Stace; Flora of China). Range 0 .. 3. Default 0. */
  hoodBractRatio: number;
  /** Teeth across each petal's (or ray floret's) tip: 2 a notched tip, more a toothed or fringed
   * one; 0 = an entire tip. Measured: a primrose's or a dogwood bract's notch (2), a
   * dandelion's or daisy's ligule 3 .. 5, a pink's or carnation's fringe 6 .. 12 (Stace). Range 0 .. 24. Default 0. */
  petalTipTeeth: number;
  /** How deep the tip's teeth cut, a share of the petal's length: a notch 0.1 .. 0.2, a
   * carnation's fringe 0.15 .. 0.25, a fringed pink's (Dianthus superbus) up to 0.5. Range 0.02 .. 0.6. Default 0.15. */
  petalToothDepth01: number;
  /** Petal Curl (Across). Range 0 .. 1. Default 0. */
  petalCurl01: number;
  /** Stamens: how many stand round the flower's centre, in place of a plain centre (0); a lotus's
   * a few hundred round its young receptacle. Range 0 .. 400. Default 0. */
  stamenCount: number;
  /** Stamen length (× petal length). Range 0.05 .. 1.2. Default 0.25. */
  stamenLengthRatio: number;
  /** Albedo: the stamens' anthers (their pollen sacs); null = the floral centre's colour.
   * Measured, petals and other floral parts: white petals about 0.6 .. 0.85; a pigmented petal
   * or pollen, low in the primaries it absorbs (yellow pollen about [0.7, 0.45, 0.03], purple-red
   * anthers about [0.2, 0.02, 0.05]). Range 0.01 .. 0.85 each. Default null. */
  antherAlbedo: VerdantAlbedo | null;
  /** Albedo: the stamens' filaments (their stalks); null = the floral centre's colour, paled.
   * Measured, petals and other floral parts: white filaments about 0.6 .. 0.8. Range 0.01 .. 0.85 each. Default null. */
  filamentAlbedo: VerdantAlbedo | null;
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
   * reflects its own colour up to that and absorbs the rest down to about 0.02. Range 0.01 .. 0.85 each. Default null. */
  openFloretAlbedo: VerdantAlbedo | null;
  /** Capitulum fruit: the achenes a head ripens, each an instance of the fruit template (without
   * a flower) on the receptacle, from the fruit's set; 0 = the head bears none. Measured: a
   * dandelion's 150 .. 200, a salsify's 50 .. 80, a sunflower's 1000 .. 2000. Range 0 .. 2000. Default 0. */
  capitulumFruitCount: number;
  /** The angle (degrees) a capitulum's outermost fruit point from its axis, the fruit spread
   * evenly over the directions within it: up to 90 their feet spread over the disc's face (a
   * sunflower's achenes stand in it, about 10); past 90 round the receptacle's dome (a
   * dandelion's or salsify's seed clock, a near sphere: 160 .. 170). Range 0 .. 180. Default 90. */
  capitulumFruitSpreadDeg: number;
  /** How deep a capitulum's fruit stand in the head, a share of their length (a sunflower's
   * achenes about 0.7, their tops showing; a clock's 0, on the receptacle). Range 0 .. 1. Default 0. */
  capitulumFruitSink01: number;
  /** Involucre: the bracts (phyllaries) that cup a capitulum's back, in overlapping series round
   * its rim, in the calyx's albedo; 0 = none. Range 0 .. 120. Default 0. */
  involucreBractCount: number;
  /** Involucral bract length (× disc radius). Range 0.05 .. 1.5. Default 0.35. */
  involucreBractLengthRatio: number;
  /** Ray Length (× disc radius). Range 0.2 .. 4. Default 2.2. */
  rayLengthRatio: number;
  /** Albedo: petal.
   * Measured, petals and other floral parts: white petals about 0.6 .. 0.85; a pigmented petal
   * reflects its own colour up to that and absorbs the rest down to about 0.02. Range 0.01 .. 0.85 each. Default [0.85, 0.717, 0.76]. */
  petalAlbedo: VerdantAlbedo;
  /** Albedo of the petal tips, the petal's colour running to it from the base; null = the petal
   * albedo, a little paler at the tip.
   * Measured, petals and other floral parts: white petals about 0.6 .. 0.85; a pigmented petal
   * reflects its own colour up to that and absorbs the rest down to about 0.02. Range 0.01 .. 0.85 each. Default null. */
  petalTipAlbedo: VerdantAlbedo | null;
  /** Albedo of the lip (zygomorphic flowers); null = the petal albedo.
   * Measured, petals and other floral parts: white petals about 0.6 .. 0.85; a pigmented petal
   * reflects its own colour up to that and absorbs the rest down to about 0.02. Range 0.01 .. 0.85 each. Default null. */
  labellumAlbedo: VerdantAlbedo | null;
  /** Albedo: calyx.
   * Measured, green tissue (leaf spectra over the sRGB primaries; the ColorChecker foliage
   * patch is [0.095, 0.15, 0.056]): green about 0.05 .. 0.15, pale young growth up to 0.2;
   * chlorophyll absorbs much of the red and blue, not all. A coloured calyx is a petal's
   * (fuchsia's red sepals, a hellebore's or clematis's): up to about 0.85, down to 0.02. Range 0.01 .. 0.85 each. Default [0.075, 0.166, 0.034]. */
  calyxAlbedo: VerdantAlbedo;
  /** Albedo: floral center.
   * Measured, petals and other floral parts: white petals about 0.6 .. 0.85; a pigmented petal
   * reflects its own colour up to that and absorbs the rest down to about 0.02. Range 0.01 .. 0.85 each. Default [0.85, 0.547, 0.026]. */
  centerAlbedo: VerdantAlbedo;
  /** Albedo: disc.
   * Measured, petals and other floral parts: white petals about 0.6 .. 0.85; a pigmented petal
   * reflects its own colour up to that and absorbs the rest down to about 0.02. Range 0.01 .. 0.85 each. Default [0.262, 0.084, 0.01]. */
  discAlbedo: VerdantAlbedo;
  /** Albedo: ray.
   * Measured, petals and other floral parts: white petals about 0.6 .. 0.85; a pigmented petal
   * reflects its own colour up to that and absorbs the rest down to about 0.02. Range 0.01 .. 0.85 each. Default [0.85, 0.389, 0.013]. */
  rayAlbedo: VerdantAlbedo;
  /** Petal pattern (the flower's petals, lip and rays, in their uv: u across, v from base to
   * tip; PlantMaterials.petals). All off by default.
   * Petal Veins: coloured veins (nectar guides) fanning from the base, across a petal; 0 =
   * none. Guides: a geranium's or a pansy's 5 .. 9, a rose's faint 10 .. 15, a lotus's 15 .. 25,
   * a Phalaenopsis petal's 9 .. 13. Range 0 .. 30. Default 0. */
  petalVeinCount: number;
  /** How far along the petal the veins run, a share of its length (a pansy's guides about
   * 0.35, a lotus's veins 0.9). Range 0.05 .. 1. Default 0.6. */
  petalVeinReach01: number;
  /** Albedo: the veins.
   * Measured, petals and other floral parts: white petals about 0.6 .. 0.85; a pigmented petal
   * reflects its own colour up to that and absorbs the rest down to about 0.02. Range 0.01 .. 0.85 each. Default [0.3, 0.05, 0.2]. */
  petalVeinAlbedo: VerdantAlbedo;
  /** Petal Eye: the throat colour toward a petal's base, as far as this share of its length
   * along its middle (the blotch rounded off toward its margins); 0 = none. A tulip's basal
   * blotch about 0.15 .. 0.25, a dahlia's or a rose's yellow base 0.15 .. 0.3, a lotus's
   * pale base 0.4 .. 0.6. Range 0 .. 0.9. Default 0. */
  petalEyeReach01: number;
  /** Albedo: the eye.
   * Measured, petals and other floral parts: white petals about 0.6 .. 0.85; a pigmented petal
   * reflects its own colour up to that and absorbs the rest down to about 0.02. Range 0.01 .. 0.85 each. Default [0.85, 0.6, 0.03]. */
  petalEyeAlbedo: VerdantAlbedo;
  /** Petal Spots: dots over a petal's lower part (a foxglove's throat holds about 20 .. 40, a
   * tiger lily's tepal 30 .. 60, a Phalaenopsis lip's 10 .. 30); 0 = none. Range 0 .. 80. Default 0. */
  petalSpotCount: number;
  /** How far along the petal the spots reach, a share of its length (a lily's about 0.6, a
   * foxglove's throat 0.45). Range 0.05 .. 1. Default 0.5. */
  petalSpotReach01: number;
  /** Albedo: the spots.
   * Measured, petals and other floral parts: white petals about 0.6 .. 0.85; a pigmented petal
   * reflects its own colour up to that and absorbs the rest down to about 0.02. Range 0.01 .. 0.85 each. Default [0.12, 0.02, 0.04]. */
  petalSpotAlbedo: VerdantAlbedo;
  /** Petal Edge Translucency: how much more light a petal's thin margin and tip pass than its
   * middle (material.reproductiveTransmittance; up to 2.5 times it at 1). Thick waxy tepals
   * (a tulip's, an orchid's) about 0.2 .. 0.4, thin petals (a rose's, a poppy's, a lotus's)
   * 0.5 .. 0.8; 0 = even. Range 0 .. 1. Default 0. */
  petalEdgeTranslucency01: number;
}

/** The fruit. */
export interface VerdantFruit {
  /** Fruit Structure. Simple, PackedDrupelets. Default "Simple". */
  aggregation: VerdantPericarpAggregation;
  /** Drupelets (Fruitlets). Range 4 .. 200. Default 22. */
  subunitCount: number;
  /** Fruit Radius (m): half the fruit's greatest width. Measured: an Arabidopsis silique about
   * 0.4 mm, a poppy capsule 6 .. 10 mm, a cherry 10 mm, an apple 35 .. 45 mm. Below 2 mm a
   * fruit is drawn at least as long as it is wide. Range 0.0003 .. 0.32. Default 0.045. */
  radiusM: number;
  /** Fruit Elongation (length / width). Range 0.45 .. 16. Default 1.1. */
  elongation: number;
  /** Fruit Density (kg/m³). A fruit's mass at full size is this times
   * the volume its template encloses (Template.collider.massKg): about 800 for an
   * apple, 1000 for a tomato, 450 for a ripe cone. Range 50 .. 1200. Default 1000. */
  densityKgPerM3: number;
  /** Fruit Set: the share of flowers that set fruit; the others bloom, bear none and fall
   * (each flower's own draw from the seed). About 0.1 for an apple, 0.6 for a tomato,
   * 1 for a cone. Range 0 .. 1. Default 1. */
  setFraction01: number;
  /** Pedicel Abscission Zone: where along its stalk (pedicel) a flower that sets no fruit falls,
   * as a share of the stalk's length from its base; the stalk past it falls with the flower, when
   * the flower would wilt, and the stub before it stays, healed over (a closed end), as long as
   * the plant's other stalks. 0: the whole stalk falls with the flower, as in apple and citrus,
   * whose unset flowers shed at the stalk's base. A jointed pedicel, as in tomato and other
   * Solanaceae, about 0.5 (its "knuckle"). 1: the whole stalk stays, closed. Range 0 .. 1. Default 0. */
  pedicelAbscissionAt01: number;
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
  /** Short wings beside the long (wingCount), all evenly round the fruit, at most 5 in all.
   * Measured: a dipterocarp's (meranti's, Shorea) 2 short to its 3 long (Flora Malesiana);
   * 0 = none. Range 0 .. 4. Default 0. */
  shortWingCount: number;
  /** A short wing's length over a long one's. Measured: Shorea's 0.2 .. 0.5. Range 0.05 .. 1. Default 0.25. */
  shortWingRatio01: number;
  /** Cupule (the share of the fruit a cup covers from its base: an acorn's cup, a husk, a burr). Range 0 .. 1. Default 0. */
  cupuleCover01: number;
  /** Cupule Spines (0 a smooth cup .. 1 a chestnut's burr). Range 0 .. 1. Default 0. */
  cupuleSpines01: number;
  /** The calyx stays under the fruit as it ripens (a rose hip's, a tomato's); false: it falls
   * with the petals (a lotus's sepals). Default true. */
  calyxPersists: boolean;
  /** Calyx Sepals: the persistent calyx as a star of this many sepals laid over the fruit's
   * shoulder (a tomato's 5 or 6, a persimmon's 4, a strawberry's 5 with as many epicalyx
   * lobes between); 0 = a lens. Range 0 .. 12. Default 0. */
  calyxSepals: number;
  /** A calyx sepal's length over the fruit's radius. Range 0.1 .. 0.95. Default 0.6. */
  calyxSepalLength01: number;
  /** A calyx sepal's width over its length (a tomato's narrow 0.2 .. a persimmon's 0.8). Range 0.05 .. 1. Default 0.3. */
  calyxSepalWidth01: number;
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
  /** Fruit Water Content: water as a share of a ripe fruit's fresh mass. A dead plant's fruit
   * (environment.deadForYears) dries to the rest, shrinking with it (its size as the cube root of
   * the mass it keeps, a third of its length at least). USDA FoodData Central: tomato 0.945,
   * grape 0.81, apple 0.86, orange 0.87; a ripe pod, capsule or nut 0.05 .. 0.15. Range 0 .. 0.98. Default 0.85. */
  waterContent01: number;
  /** Beak: a slender stalk from the fruit's tip to its pappus (m, on a full-size fruit; 0 none).
   * Measured: a dandelion's achene 3 .. 4 mm with a beak 8 .. 12 mm, a salsify's 10 .. 30 mm
   * (Stace). Range 0 .. 0.1. Default 0. */
  beakLengthM: number;
  /** Pappus: a parasol of bristles at the fruit's tip (or its beak's), each as long as this (m, on
   * a full-size fruit; 0 none). Measured: a dandelion's 5 .. 7 mm, a salsify's feathery 15 .. 30
   * mm, a thistle's 15 .. 25 mm. Range 0 .. 0.1. Default 0. */
  pappusLengthM: number;
  /** How far (degrees) the pappus bristles spread from the fruit's axis: a dandelion's parasol
   * about 80, a thistle's or cotton grass's brush 30 .. 50. Range 5 .. 120. Default 75. */
  pappusSpreadDeg: number;
  /** Albedo: pappus.
   * Measured, dead and dry tissue and hairs: straw and dead leaves about 0.1 .. 0.5; white hairs
   * (a pappus, cotton lint) about 0.7 .. 0.85. Range 0.02 .. 0.85 each. Default [0.8, 0.8, 0.78]. */
  pappusAlbedo: VerdantAlbedo;
  /** Valves: a dehiscent fruit splits into this many when ripe, each turning back from its base
   * by valveOpenDeg, and stays open till it falls (the closed fruit and the open one are
   * separate instance sets of one fruit, the closed gone as the open appears); 0 (or 1) stays
   * closed. Measured: a pea pod's or a silique's 2, a lily's, a horse chestnut's or a castor's
   * capsule 3, a cotton boll 3 .. 5. With a cupule, the cupule splits with it. Range 0 .. 6. Default 0. */
  valveCount: number;
  /** How far (degrees) an open fruit's valves turn back from its axis (a cotton boll's or a horse
   * chestnut's husk about 60 .. 90, a pea pod gaping 15 .. 25). Range 5 .. 170. Default 60. */
  valveOpenDeg: number;
  /** Seeds an open fruit bares: a long one's (elongation 2 or more) in a row along its axis, a
   * round one's round its axis. Measured: a pea's 4 .. 10, a horse chestnut's 1 .. 3; a cotton
   * boll's 3 .. 5 locks of lint. Range 0 .. 40. Default 0. */
  seedCount: number;
  /** A bared seed's radius (m, in a full-size fruit). Measured: a pea's 3 .. 5 mm, a horse
   * chestnut's 12 .. 20 mm, a castor's 4 .. 6 mm; a cotton boll's locks of lint swell to about
   * the boll's radius. Range 0.0003 .. 0.05. Default 0.004. */
  seedRadiusM: number;
  /** Albedo: seed (the bared seeds, or a cotton boll's lint).
   * Measured, seeds and lint: a pea's green about [0.15, 0.25, 0.08], a conker's red-brown about
   * [0.2, 0.07, 0.03], cotton lint about 0.75 .. 0.8. Range 0.02 .. 0.85 each. Default [0.2, 0.1, 0.04]. */
  seedAlbedo: VerdantAlbedo;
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
   * chlorophyll absorbs much of the red and blue, not all. Range 0.01 .. 0.2 each. When green is its largest channel: red 0.45 .. 0.9 and blue 0.2 .. 0.8 of the green. Default [0.09, 0.2, 0.04]. */
  immatureAlbedo: VerdantAlbedo;
  /** Albedo: fruit mature.
   * Measured, ripe fruit skin: about 0.02 .. 0.7 by pigment (a red apple about 0.3 of red
   * light, a lemon about 0.7 of red and green). Range 0.01 .. 0.8 each. Default [0.716, 0.019, 0.019]. */
  matureAlbedo: VerdantAlbedo;
  /** Fruit skin pattern (on the fruit's skin, in its uv: u round it, v from stalk to tip;
   * PlantMaterials.fruitSkin). All off by default.
   * Blush: a second colour on the fruit's sunny side, coming as it ripens: the share of a
   * fully lit fruit's skin it covers (a fruit in shade blushes less). 'Red Delicious' apple
   * about 0.95, 'Gala' 0.6 .. 0.9, 'Pink Lady' 0.4 .. 0.6, 'Golden Delicious' 0 .. 0.15; peach
   * 'Redhaven' 0.6 .. 0.8; mango 'Tommy Atkins' 0.5 .. 0.8, 'Kent' 0.1 .. 0.3; 'Williams' pear
   * 0.1 .. 0.2; 0 = none. Range 0 .. 1. Default 0. */
  blush01: number;
  /** Albedo: the blush.
   * Measured, ripe fruit skin: about 0.02 .. 0.7 by pigment (a red apple about 0.3 of red
   * light, a lemon about 0.7 of red and green). Range 0.01 .. 0.8 each. Default [0.3, 0.02, 0.025]. */
  blushAlbedo: VerdantAlbedo;
  /** Blush Streaks: how much the blush is broken into streaks along the stripes (stripeCount):
   * 0 a smooth wash (a peach), 1 streaks alone ('Gala' and 'Fuji' apples about 0.5 .. 0.7). Range 0 .. 1. Default 0. */
  blushStreaks01: number;
  /** Stripes: bands or streaks running from stalk to tip, round the fruit, with ragged edges
   * (a watermelon's about 14 .. 20, a 'Delicata' squash's 10, an apple's blush streaks 30 ..
   * 50); 0 = none. Range 0 .. 60. Default 0. */
  stripeCount: number;
  /** How much darker the stripes are than the skin's own colour (a 'Crimson Sweet'
   * watermelon's dark bands about 0.6; 0 for stripes only the blush follows). Range 0 .. 1. Default 0. */
  stripeContrast01: number;
  /** Lenticels (or speckles): the mean distance between the pale dots of a fruit's skin (m);
   * 0 = none. Apple about 0.0025 .. 0.004, pear 0.0015 .. 0.0025, mango 0.002 .. 0.003; a
   * speckled bean pod's flecks 0.004 .. 0.006. Range 0 .. 0.02. Default 0. */
  lenticelSpacingM: number;
  /** A lenticel's radius over that spacing (an apple's or pear's dots about 0.1 .. 0.15, a
   * mango's 0.08; speckle 0.25 .. 0.4). Range 0.03 .. 0.45. Default 0.12. */
  lenticelRadiusRatio: number;
  /** Albedo: the lenticels (corky tan to whitish).
   * Measured, ripe fruit skin: about 0.02 .. 0.7 by pigment (a red apple about 0.3 of red
   * light, a lemon about 0.7 of red and green). Range 0.01 .. 0.8 each. Default [0.5, 0.42, 0.24]. */
  lenticelAlbedo: VerdantAlbedo;
  /** Oil Glands: the mean distance between the oil glands pitting a citrus peel (m); 0 =
   * none. Measured: orange about 0.0011 .. 0.0016 (40 .. 90 a cm²), lemon 0.001 .. 0.0015. Range 0 .. 0.005. Default 0. */
  oilGlandSpacingM: number;
  /** Russet: the share of the skin covered by rough brown cork, in patches from the stalk
   * end out ('Bosc' pear 0.9 .. 1, 'Conference' 0.3 .. 0.6, 'Egremont Russet' apple 0.9,
   * 'Cox' 0.1 .. 0.2); matte. 0 = none. Range 0 .. 1. Default 0. */
  russet01: number;
  /** Albedo: the russet.
   * Measured, ripe fruit skin: about 0.02 .. 0.7 by pigment (a red apple about 0.3 of red
   * light, a lemon about 0.7 of red and green). Range 0.01 .. 0.8 each. Default [0.24, 0.13, 0.05]. */
  russetAlbedo: VerdantAlbedo;
  /** Netting: the mean size of the cells of the raised corky net over a muskmelon's skin (m);
   * 0 = none. Cantaloupe about 0.005 .. 0.01, its ridges about a sixth of that wide. Range 0 .. 0.03. Default 0. */
  nettingSpacingM: number;
  /** Albedo: the netting (pale grey to tan cork).
   * Measured, ripe fruit skin: about 0.02 .. 0.7 by pigment (a red apple about 0.3 of red
   * light, a lemon about 0.7 of red and green). Range 0.01 .. 0.8 each. Default [0.42, 0.37, 0.25]. */
  nettingAlbedo: VerdantAlbedo;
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
   * about 0.05 .. 0.15 of green light and under 0.05 of red and blue. Range 0 .. 0.5 each. Default null. */
  leafTransmittance: VerdantTransmittance | null;
  /** Flower & Fruit Roughness. Glossy fruit about 0.25, petals 0.6, cones 0.85. Range 0 .. 1. Default 0.5. */
  reproductiveRoughness01: number;
  /** Flower & Fruit Transmittance: the share of light through petals and thin fruit skin in
   * each primary. Measured: white petals about 0.2 .. 0.4, pigmented ones their own colour
   * at up to that; cones and thick fruit 0. Range 0 .. 0.6 each. Default [0.26, 0.206, 0.144]. */
  reproductiveTransmittance: VerdantTransmittance;
  /** Leaf Pubescence. How densely hairs (trichomes) cover the leaf: a soft silvery sheen at grazing
   * angles (KHR_materials_sheen). Glabrous 0; tomato about 0.45, sunflower (hispid) 0.6, lamb's ear
   * 0.9. Range 0 .. 1. Default 0. */
  leafPubescence01: number;
  /** Leaf Hair Length (m): hairs a viewer draws where a leaf is close (PlantOutput
   * Material.hairs), leafPubescence01 their cover; the sheen alone from further. 0: the
   * sheen alone. Measured: sage and tomato hairs about 0.3-1 mm, sunflower and borage
   * bristles 1-2 mm, mullein's branched hairs 1-2 mm, lamb's ear 2-4 mm (Flora of China; Stace). Range 0 .. 0.006. Default 0. */
  leafHairLengthM: number;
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
   * the blade, meeting at its tip (grasses, lilies, most monocots). Dichotomous: no midrib, veins
   * fanning from the base and forking in two again and again, leafVeinPairs veins a side by the
   * end (ginkgo; maidenhair fern's pinnules). Default "None". */
  leafVenation: VerdantLeafVenation;
  /** Leaf Vein Pairs: secondary veins a side (Pinnate), parallel veins a side (Parallel), or
   * veins a side at the forks' end (Dichotomous; rounded up to a power of two).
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
  /** Leaf Sori: a fern's spore clusters on the underside, drawn into the veins' texture (with
   * leafVenation Pinnate) on each secondary vein: raised in its relief and holding back the
   * light through the lamina, so they show as dark spots against the sun. None; Dots: one
   * round sorus a secondary (most ferns: Dryopteris, Polypodium, Polystichum); Lines: a sorus
   * along each secondary (Asplenium, hart's-tongue's herringbone). Default "None". */
  leafSori: VerdantLeafSori;
  /** Leaf Sorus Size: a dot's radius or a line's half-width (× the lamina's length). Measured:
   * Dryopteris sori about 1 mm across on a 1 .. 2 cm pinnule (0.03); hart's-tongue's lines
   * 0.5 .. 1.5 mm wide on a 20 .. 40 cm frond (about 0.002). Range 0.001 .. 0.1. Default 0.03. */
  leafSoriSizeRatio: number;
  /** Leaf Sori From: where across the blade (0 the midrib .. 1 the margin) a dot sits, or a line
   * starts, on its secondary. Measured: Dryopteris near the midrib, about 0.3; Polypodium
   * midway, 0.5; hart's-tongue's lines from about 0.1. Range 0 .. 1. Default 0.3. */
  leafSoriFrom01: number;
  /** Leaf Sori To: where across the blade a line ends (Lines). Measured: hart's-tongue about
   * 0.6 .. 0.8. Range 0 .. 1. Default 0.7. */
  leafSoriTo01: number;
  /** Leaf Sori Albedo: the ripe sori's colour, on the underside only (Material.underside).
   * Measured: ripe sporangia brown, about [0.10, 0.05, 0.02]; young ones paler and greener. Range 0.01 .. 0.4 each. Default [0.1, 0.05, 0.02]. */
  leafSoriAlbedo: VerdantAlbedo;
  /** Fruit Bloom. The waxy bloom on fruit (grapes, plums, blueberries): a bluish-white sheen
   * (KHR_materials_sheen). Range 0 .. 1. Default 0. */
  reproductiveBloom01: number;
  /** Fruit & Flower Pubescence. How densely hairs cover fruit and petals: a soft sheen in the
   * hairs' colour at grazing angles (KHR_materials_sheen). Kiwi fruit about 0.9, peach 0.5. Range 0 .. 1. Default 0. */
  reproductivePubescence01: number;
  /** Fruit & Flower Hair Length (m): hairs a viewer draws where close (Material.hairs). 0: the
   * sheen alone. Measured: peach fuzz about 0.2-0.5 mm, kiwi fruit hairs about 1 mm. Range 0 .. 0.006. Default 0. */
  reproductiveHairLengthM: number;
  /** Albedo: fruit and flower hairs. null: silvery, as a leaf's. Measured: kiwi's brown hairs
   * about 0.1-0.25 (red over green and blue). Range 0.02 .. 0.8 each. Default null. */
  reproductiveHairAlbedo: VerdantAlbedo | null;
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
  /** true: the organs also come as one mesh (PlantOutput.organMesh, its triangles by material),
   * for an exporter or a host that draws no organ sets. Default false. */
  organsAsMesh: boolean;
  /** The blade organs' level of detail (null: the core's own); PlantOutput.bladeFeatureDroppedM
   * says what it leaves out. Default null. */
  bladeLod: number | null;
  /** true: every normal is its surface's own, none leant toward the plant's +Y in a twig
   * cluster's template or an organ's mesh (for an engine that lights foliage physically;
   * InstanceSet.normalUp and BladeShape.normalBias still give the lean, for one that wants
   * it). false: those meshes come with leaf.normalUpBias01 in their normals. Default false. */
  trueNormals: boolean;
  /** true: the coarse levels of leaf and twig-cluster templates (those a viewer picks where a
   * leaf is a few pixels long) are cards, quads whose outline is a mask baked from the full
   * level (TemplatePart.cards; PlantMaterials.leafCards, alphaMode MASK), for a viewer that
   * alpha-tests them. false: those levels are meshes of the simplified outline. Default false. */
  leafCards: boolean;
  /** true: a leaf placed cutting through an older one is turned about its base, a little, till
   * it clears it, where there is room to (a leaf among more of its neighbours' triangles or
   * crossings than turning can clear is left as placed, as is the rest of a plant once the
   * pass has done so much work, counted in tests, not time). false: every leaf as placed, for a
   * host that grows plants crowded on purpose or wants them soonest. Default true. */
  leavesApart: boolean;
  /** true: Verdant bakes its own images of the textured surfaces (PlantMaterials.images: the
   * bark's and old bark's maps, the leaves' veins and underside, the fruit skin's and the
   * petals'), and the materials index them. false: none of those images, nor the indices
   * into them (BarkExtras.texture, OldBark.texture, Material.normalTexture and
   * occlusionTexture, LeafUnderside.texture, FruitSkin.pattern and normal, PetalPattern.texture,
   * the patterned surfaces' glTF textures); each surface's description (BarkExtras,
   * LeafVenation, LeafUnderside, FruitSkin, PetalPattern) is the same either way and complete
   * for a host to make its own images from. The leaf cards' masks follow leafCards. Default true. */
  bakeSurfaceImages: boolean;
  /** The litter map's texel (m): > 0 adds PlantOutput.litterMap, the litter (the fallen leaves
   * and fruit of InstanceSet.litter) as a map on the floor round the plant's foot, for a host
   * that draws the ground far off as a texture and the instances up close. Larger where the
   * map would pass 512 texels a side. 0 (the default): no map, the output otherwise the same. Range 0 .. 10. Default 0. */
  litterMapTexelM: number;
  /** The greatest distance (m) the finest level (lods[0]) of a leaf or fruit template may lie
   * from the shape it stands for, where the plant draws it largest, for a host that looks at
   * organs up close: > 0 places a blade's rows along it where its outline and arch curve (each
   * leaf template judged at its longest instance), and gives a fruit's body the rings and sides
   * and its calyx the stacks and slices (and a star's sepals the rows) that keep within it at
   * the fruit's full size. The coarser levels, the instances and the rest of
   * the plant are as at 0. 0 (the default): the finest level as before. Blades with tears or
   * holes, tubular blades and the organ sets' meshes keep their rows. A list, finest first
   * ([0.00025, 0.001, 0]), gives such a template a full level for each, lods[0] .. lods[n - 1],
   * then its coarse levels: a 0 in it the finest level as without the option, a level no
   * coarser than the one before null; Template.lodDeviationM says how far each lies from the
   * shape, so a host picks among them by distance, in one build. A template the tolerance
   * doesn't shape (a flower) keeps one full level, drawn to the first. A number, or a list of 1 to 4 of them. Range 0 .. 0.01. Default 0. */
  outlineToleranceM: number | number[];
}

/** An example parameter set: a patch, and how the page frames it. */
export type VerdantPreset = VerdantParamsPatch & { view?: VerdantView };
