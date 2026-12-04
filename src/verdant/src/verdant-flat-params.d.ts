// Verdant's src/verdant-flat-params.d.ts, copied from Verdant f8316e5 (feature/cmake-native-build) by scripts/update-verdant.ts.
// Don't edit this file: change Verdant, then rerun the script. Copied 2026-12-04.
// The core's flat parameters (src/verdant-params.js DEFAULTS), one typed key each: what
// the core reads (cpp/tools/gen_params.mjs generates its Params struct and the packer
// from this file). Internal: hosts use the structs of api/plant-params.d.ts, which
// src/verdant-params.js maps onto these keys. Edited by hand; tools/params_check.js
// checks DEFAULTS and the flat presets against it.

/** A colour, "#rrggbb" (sRGB). */
export type HexColor = `#${string}`;

export type SupportMode = 'none' | 'stake' | 'trellis' | 'mesh' | 'pergola' | 'pillar' | 'wall' | 'pod';
export type MeristemLayout = 'branching_axes' | 'basal_rosette' | 'apical_rosette' | 'caespitose_tussock';
export type Habit = 'monopodial' | 'sympodial' | 'dichotomous';
export type Phyllo = 'spiral' | 'distichous' | 'decussate' | 'whorled';
export type CrossSectionMode = 'circular' | 'ribbed' | 'cladode_flat';
export type ClimbingMode = 'none' | 'twining' | 'adventitious_cling' | 'tied';
export type LeafComplexity = 'simple' | 'pinnate' | 'palmate' | 'needle' | 'spine_cluster';
export type InflorescenceType = 'none' | 'solitary' | 'raceme' | 'tiered_whorl' | 'panicle' | 'umbel' | 'capitulum' | 'strobilus';
export type InflPos = 'terminal' | 'axillary' | 'cauliflorous';
export type TerminalOrgan = 'none' | 'bract_bud' | 'vegetative_crown';
export type FloralSymmetry = 'actinomorphic' | 'zygomorphic';
export type FruitAggregation = 'simple' | 'packed_drupelets';
export type Subterranean = 'none' | 'taproot';
export type DistichousPlane = 'random' | 'horizontal';
export type PipeModel = 'tips' | 'leaf_area';

export interface FlatParams {
  /** Random seed: the same seed and values give the same plant. Default 40921. */
  seed: number;
  /** Gravity (m/s²). Range 0 .. 15. Default 9.81. */
  gravity: number;
  /** Gravity Sensing: Half Response At (0 = linear in g). Range 0 .. 1. Default 0. */
  gravSenseHalfG: number;
  /** Gravimorphism: Build Adapts to Gravity (1 = typical measured). Range 0 .. 4. Default 0. */
  gravimorphism: number;
  /** Gravimorphism: Built as in 0 g Below. Range 0.01 .. 1. Default 0.25. */
  gravimorphFloorG: number;
  /** Light Azimuth. Range 0 .. 360. Default 45. */
  lightAz: number;
  /** Light Elevation. Range -20 .. 90. Default 62. */
  lightEl: number;
  /** Wind Strength. Range 0 .. 1. Default 0.25. */
  wind: number;
  /** How long, as a fraction of yearsToMaturity at most, a young plant's coarse axes carry stand-in leaves (0..1). Default 0.15. */
  juvenileFoliageFraction: number;
  /** Support / Obstacle. Default "none". */
  supportMode: SupportMode;
  /** Support Height. Range 0.3 .. 5. Default 2. */
  supportHeight: number;
  /** Support Offset. Range 0 .. 1. Default 0.12. */
  supportOffset: number;
  /** Support Span. Range 0.3 .. 5. Default 2. */
  supportSpan: number;
  /** Wire / Rafter Spacing. Range 0.05 .. 1. Default 0.3. */
  supportWireSpacing: number;
  /** Lowest Wire. Range 0 .. 2. Default 0.6. */
  supportWireStart: number;
  /** Post Radius. Range 0.005 .. 0.1. Default 0.025. */
  supportRadius: number;
  /** Colour of the support (post, wires, wall). Default "#8a7356". */
  supportColor: HexColor;
  /** Ontogeny Age. Range 0.08 .. 1. Default 1. */
  ontogenyAge: number;
  /** Years To Maturity. Range 1 .. 200. Default 1. */
  yearsToMaturity: number;
  /** Foliage Seasons. Range 0.5 .. 12. Default 3. */
  foliageSeasons: number;
  /** Water Surface Y (m). Range 0 .. 3.5. Default 0. */
  waterLevel: number;
  /** Aquatic Buoyancy at 1 g. Range -1 .. 1. Default 0. */
  buoyancy: number;
  /** Fluid Current. Range 0 .. 1. Default 0. */
  fluidCurrent: number;
  /** Epiphyte Substrate Tilt. Range 0 .. 90. Default 0. */
  substrateTilt: number;
  /** Meristem Layout. Default "branching_axes". */
  meristemLayout: MeristemLayout;
  /** Branching Habit. Default "sympodial". */
  habit: Habit;
  /** Phyllotaxis. Default "spiral". */
  phyllo: Phyllo;
  /** Divergence Angle. Range 30 .. 180. Default 137.5. */
  divAngle: number;
  /** Apical Dominance. Range 0 .. 1. Default 0.35. */
  apical: number;
  /** Branch Orders. Range 1 .. 8. Default 3. */
  orders: number;
  /** Basal Stems. Range 1 .. 12. Default 1. */
  stemCount: number;
  /** Radius (m) of the ring the basal stems rise from. Default 0.16. */
  crownRadius: number;
  /** Basal Spread. Range 0 .. 78. Default 2. */
  basalSpread: number;
  /** Acrotony (Bush ↔ Tree). Range 0 .. 1. Default 0.82. */
  acrotony: number;
  /** Pipe Model Exponent. Range 1.8 .. 3.0. Default 2.25. */
  pipeExp: number;
  /** Shade Tolerance. Range 0 .. 1. Default 0.3. */
  shadeTol: number;
  /** Space Competition. Range 0 .. 1.5. Default 0.75. */
  spaceComp: number;
  /** Cross-Section. Default "circular". */
  crossSectionMode: CrossSectionMode;
  /** Rib Count. Range 4 .. 18. Default 10. */
  ribCount: number;
  /** Rib Depth. Range 0 .. 0.4. Default 0. */
  ribDepth: number;
  /** Stem Chlorophyll. Range 0 .. 1. Default 0. */
  stemChlorophyll: number;
  /** Caudex Swelling (Bottle). Range 0 .. 1.4. Default 0. */
  caudexSwelling: number;
  /** Caudex Peak Height. Range 0.15 .. 0.85. Default 0.45. */
  caudexPeak: number;
  /** Plank Buttress Flanges. Range 0 .. 10. Default 0. */
  buttressCount: number;
  /** Buttress Reach. Range 0 .. 1.4. Default 0. */
  buttressReach: number;
  /** Internode Constriction. Range 0 .. 0.85. Default 0. */
  internodeConstriction: number;
  /** Nodal Ring Bulge (Culm). Range 0 .. 0.5. Default 0. */
  nodalRingBulge: number;
  /** Aerial Root Density. Range 0 .. 3.5. Default 0. */
  aerialRootDensity: number;
  /** Wind Flagging (Krummholz). Range 0 .. 1. Default 0. */
  windFlagging: number;
  /** Crown Dieback. Range 0 .. 1. Default 0. */
  dieback: number;
  /** Gravitropism at 1 g (-Up/+Down). Range -1 .. 1. Default -0.3. */
  gravTrop: number;
  /** Self-Weight Sag at 1 g. Range 0 .. 2. Default 0.25. */
  sag: number;
  /** Phototropism. Range -0.5 .. 1.5. Default 0.45. */
  photo: number;
  /** Autotropism. Range 0 .. 1. Default 0.3. */
  auto: number;
  /** Axial Torsion (°/m). Range -40 .. 40. Default 4. */
  torsion: number;
  /** Climbing Mechanism. Default "none". */
  climbingMode: ClimbingMode;
  /** Thigmotropism Weight. Range 0 .. 2. Default 0. */
  thigmoWeight: number;
  /** How close (m) a climber hugs its support. Default 0.06. */
  climbContactGap: number;
  /** Circumnutation Sweep Radius (m, 0 = reach 1.8 m). Range 0 .. 1. Default 0. */
  circumnutationRadius: number;
  /** Self-Support Length (m beyond a support, 0 = any). Range 0 .. 3. Default 0. */
  selfSupportLength: number;
  /** Prostrate Conformance at 1 g. Range 0 .. 1. Default 0. */
  prostrate: number;
  /** Leaf Complexity. Default "simple". */
  leafComplexity: LeafComplexity;
  /** Compound Order (1=Pin, 2=Bipin). Range 1 .. 2. Default 1. */
  compoundOrder: number;
  /** Lamina Aspect (W/L). Range 0.05 .. 1.2. Default 0.62. */
  laminaAspect: number;
  /** Lamina Peak Pos. Range 0.15 .. 0.85. Default 0.45. */
  laminaPeak: number;
  /** Petiole Ratio. Range 0 .. 0.45. Default 0.08. */
  petioleRatio: number;
  /** Petiole Thickness. Range 0 .. 0.06. Default 0. */
  petioleThickness: number;
  /** Petiole Insertion (Base↔Peltate). Range 0 .. 0.5. Default 0. */
  petioleInsertion: number;
  /** Lamina Thickness (Succulence). Range 0 .. 0.06. Default 0. */
  laminaThickness: number;
  /** Lamina Closure (Sheet↔Tube). Range 0 .. 1. Default 0. */
  laminaClosure: number;
  /** Margin Serration (Teeth). Range 0 .. 0.5. Default 0. */
  marginSerration: number;
  /** Margin Variegation. Range 0 .. 1. Default 0. */
  variegation: number;
  /** Colour: abaxial. Default "#486a46". */
  abaxialColor: HexColor;
  /** Pinnae / Lobes. Range 3 .. 40. Default 8. */
  pinnaePairs: number;
  /** Blade Arch. Range -2.2 .. 1.8. Default 0.22. */
  bladeArch: number;
  /** Blade V-Fold. Range 0 .. 65. Default 14. */
  bladeVFold: number;
  /** Lamina Camber (U-Cup). Range -0.8 .. 1.2. Default 0. */
  laminaCamber: number;
  /** Margin Ruffle. Range 0 .. 1. Default 0. */
  marginRuffle: number;
  /** Rosette Heading (Bulb). Range 0 .. 1. Default 0. */
  rosetteHeading: number;
  /** Foliar Density. Range 0 .. 2.4. Default 1. */
  leafDensity: number;
  /** Abscission. Range 0 .. 1. Default 1. */
  abscission: number;
  /** Season. Range 0 .. 1. Default 0.32. */
  season: number;
  /** Canopy Normal Up-Bias. Range 0 .. 1. Default 0.55. */
  normalBias: number;
  /** Height (m) of the trunk (order 0); higher orders are fractions of their parent (lengthRatio). Default 5.5. */
  trunkHeight: number;
  /** The plant's radius scale (m): tip radii are fractions of it (tipRadiusFraction); the pipe model sets the rest. Default 0.36. */
  trunkRadius: number;
  /** Root flare: base radius multiplier over the lowest part of the trunk. Default 1.4. */
  flare: number;
  /** Angle (degrees) of a lateral from its parent axis. Default 46. */
  insertionAngle: number;
  /** Probability (0..1) an apex forks (sympodial and dichotomous habits). Default 0.42. */
  forkProb: number;
  /** Leaf length (m). Default 0.45. */
  leafSize: number;
  /** Inflorescence Scaffold. Default "none". */
  inflorescenceType: InflorescenceType;
  /** Attachment Position. Default "terminal". */
  inflPos: InflPos;
  /** Terminal Organ. Default "none". */
  terminalOrgan: TerminalOrgan;
  /** Growth dates (the plant's year, see api/plant-params.d.ts VerdantGrowth). */
  bloomTime: number;
  floweringTime: number;
  ripeTime: number;
  fruitFallTime: number | null;
  leafOutTime: number;
  leafAutumnTime: number;
  leafFallTime: number;
  /** Petal / Tepal Count. Range 3 .. 40. Default 5. */
  petalCount: number;
  /** Petal Length (m, null = from Fruit). Range 0.005 .. 0.2. null: derived (auto). Default null. */
  petalLength: number;
  flowerVariants: number;
  petalJitter: number;
  /** Corolla Whorls (Double). Range 1 .. 4. Default 1. */
  corollaWhorls: number;
  /** Corolla Fusion (Free↔Tube). Range 0 .. 1. Default 0. */
  corollaFusion: number;
  /** Floral Symmetry. Default "actinomorphic". */
  floralSymmetry: FloralSymmetry;
  /** Spathe Bract Wrap. Range 0 .. 1. Default 0. */
  spatheWrap: number;
  /** Colour: petal. Default "#fae8ee". */
  petalColor: HexColor;
  /** Peduncle length (m). Default 0.16. */
  peduncleLen: number;
  /** Peduncle Gravitropism at 1 g. Range -1 .. 1. Default 0.45. */
  peduncleGrav: number;
  /** Whorl / Cluster Tiers. Range 1 .. 8. Default 4. */
  whorlTiers: number;
  /** Units Per Tier. Range 1 .. 12. Default 6. */
  unitsPerTier: number;
  /** Pericarp Aggregation. Default "simple". */
  fruitAggregation: FruitAggregation;
  /** Fruit Radius (m). Range 0.015 .. 0.32. Default 0.045. */
  fruitScale: number;
  /** Fruit Elongation (L/W). Range 0.45 .. 7. Default 1.1. */
  fruitElongation: number;
  fruitDensity: number;
  fruitSet: number;
  fruitVariants: number;
  fruitAsymmetry: number;
  woodRoughness: number;
  leafRoughness: number;
  leafTranslucency: number;
  leafTwoSided: boolean;
  leafSubsurfaceColor: string;
  reproRoughness: number;
  reproTranslucency: number;
  reproSubsurfaceColor: string;
  leafPubescence: number;
  leafGlaucousness: number;
  leafCuticleGloss: number;
  reproBloom: number;
  reproCuticleGloss: number;
  /** Fruit Peak Pos. Range 0.18 .. 0.82. Default 0.5. */
  fruitPeak: number;
  /** Fruit Distal Taper. Range 0 .. 0.95. Default 0.1. */
  fruitTaper: number;
  /** Fruit Polar Indent. Range 0 .. 0.45. Default 0. */
  fruitPolarIndent: number;
  /** Fruit Rib Count. Range 0 .. 16. Default 0. */
  fruitRibCount: number;
  /** Fruit Rib Depth. Range 0 .. 0.45. Default 0. */
  fruitRibDepth: number;
  /** Fruit Flatness. Range 0 .. 0.8. Default 0. */
  fruitFlatness: number;
  /** Seed Locule Bulge. Range 0 .. 0.35. Default 0. */
  fruitLoment: number;
  /** Fruit Gravitropism at 1 g. Range -1 .. 1. Default 0.5. */
  fruitGrav: number;
  /** Fruit Curvature. Range 0 .. 1. Default 0. */
  fruitCurve: number;
  /** Colour: fruit immature. Default "#3d8229". */
  fruitImmatureColor: HexColor;
  /** Colour: fruit mature. Default "#dc2626". */
  fruitMatureColor: HexColor;
  /** Colour: bract. Default "#5c152e". */
  bractColor: HexColor;
  /** Subterranean Organ. Default "none". */
  subterranean: Subterranean;
  /** perOrder: [ {order 0}, {order 1}, … ] — each entry overrides any key for that order and the orders above it, e.g. [null, {"phyllo": "distichous", "gravTrop": 0}]. Default []. */
  perOrder: (OrderOverride | null)[];
  /** Max Axes (Safety Cap). Range 20 .. 1200. Default 240. */
  maxBranches: number;
  /** Shared Templates Across Seeds: instanced shapes from the settings, not the seed. Default false. */
  /** Twig Clusters: Max Size (of the main axis; 0 = off). Default 0. */
  clusterSizeRatio: number;
  /** Twig Clusters: Templates. Default 32. */
  clusterTemplates: number;
  /** Twig Clusters: Age Step. Default 0.1. */
  clusterAgeStep: number;
  /** Flowers and fruit as instances with timelines. Default true. */
  /** Whorl Count (Whorled). Range 2 .. 8. Default 4. */
  whorlCount: number;
  /** Pair Twist (Decussate). Range 0 .. 180. Default 90. */
  pairTwist: number;
  /** Random spread (degrees) of each rank's azimuth (distichous, decussate). Default 11.459155902616464. */
  rankJitter: number;
  /** Random spread (degrees) of each bud's azimuth. Default 8.594366926962348. */
  azimuthJitter: number;
  /** Random spread (degrees) of the insertion angle. Default 10. */
  insertionJitter: number;
  /** Lateral length jitter: lower factor on lengthRatio. Default 0.75. */
  lateralLengthMin: number;
  /** Lateral length jitter: upper factor on lengthRatio. Default 1.15. */
  lateralLengthMax: number;
  /** Fork shoot length, lower fraction of the parent. Default 0.58. */
  forkLengthMin: number;
  /** Fork shoot length, upper fraction of the parent. Default 0.78. */
  forkLengthMax: number;
  /** Shoots at a Fork (0 auto). Range 0 .. 3. null: derived (auto). Default null. */
  forkCount: number | null;
  /** Fork Shoots Continue the Axis. Default false. */
  forkContinuesAxis: boolean;
  /** Mesh rings per metre of axis. null: derived (auto). Default null. */
  segsPerM: number | null;
  /** How easily an axis bends under its own weight and the wind. null: derived (auto). Default null. */
  flexCompliance: number | null;
  /** Nutation Imprint (°/m, left = auto). Range -1 .. 60. Default -1. */
  nutationDegPerM: number;
  /** Node Deflection (Zig-Zag). Range 0 .. 40. Default 0. */
  nodeDeflectionDeg: number;
  /** Most an axis may turn per step of growth (radians per metre, scaled). null: derived (auto). Default null. */
  bendLimit: number | null;
  /** How strongly wind flagging steers this order. null: derived (auto). Default null. */
  windFlagWeight: number | null;
  /** Where along the parent (0..1) laterals start. null: derived (auto). Default null. */
  spawnStart: number | null;
  /** Where along an axis (0..1) a young plant's early shoots start; shade and age shed them. null: derived (auto). Default null. */
  earlyShootStart: number | null;
  /** Probability (0..1) a bud breaks into a shoot. null: derived (auto). Default null. */
  budBreakProb: number | null;
  /** Lateral length as a fraction of the parent's length. null: derived (auto). Default null. */
  lengthRatio: number | null;
  /** Angle (degrees) between fork shoots. null: derived (auto). Default null. */
  forkAngle: number | null;
  /** Where along an axis (0..1) leaves start. null: derived (auto). Default null. */
  foliageStart: number | null;
  /** Leaves per bud. null: derived (auto). Default null. */
  leafCluster: number | null;
  /** Leaf Droop at 1 g. Range 0 .. 120. Default 0. */
  leafDroopDeg: number;
  /** Leaf Angle Jitter. Range 0 .. 45. Default 0. */
  leafAngleJitterDeg: number;
  /** Whether this order's leaves shade growth (the mature plant's outer orders); false also keeps it bare when young. null: derived (auto). Default null. */
  bearsLeaves: boolean | null;
  /** Internode Length (0 = auto). Range 0 .. 0.6. null: derived (auto). Default null. */
  internodeLength: number | null;
  /** Nutation Wavelength. Range 0.1 .. 3. null: derived (auto). Default null. */
  nutationWavelength: number | null;
  /** Min Nodes per Axis (auto). Range 2 .. 12. Default 4. */
  minNodesPerAxis: number;
  /** A lateral's base radius at most this fraction of its parent's radius there. Default 0.88. */
  junctionCap: number;
  /** Radius factor at an axis's tip. Default 0.35. */
  tipTaper: number;
  /** Junction Weld (Shading Blend). Range 0 .. 3. Default 1. */
  junctionBlend: number;
  /** Branch Collar Swelling. Range 0 .. 1. Default 0. */
  branchCollar: number;
  /** Joint Constriction (Ribbed/Cladode). Range 0 .. 0.8. Default 0.42. */
  jointConstriction: number;
  /** Radius Smoothing at Junctions. Range 0 .. 4. Default 1. */
  radiusSmoothing: number;
  /** Stem Stiffness E (Wind Sway). Range 0.2 .. 20. Default 8. */
  stemModulusGPa: number;
  /** Wind Speed at Wind 1. Range 1 .. 20. Default 6. */
  windRefSpeed: number;
  /** Tip radius as a fraction of trunkRadius. null: derived (auto). Default null. */
  tipRadiusFraction: number | null;
  /** Gravitropism Onset (Elbow). Range 0 .. 2. Default 0. */
  gravTropOnset: number;
  /** Pinna Length (of Frond; left = auto). Range 0 .. 0.5. null: derived (auto). Default null. */
  pinnaLengthFrac: number | null;
  /** Terminal Leaflet (Odd-Pinnate). Default false. */
  pinnaTerminal: boolean;
  /** Pinna Angle to Rachis. Range 10 .. 90. Default 59.8. */
  pinnaAngleDeg: number;
  /** Pinna Sweep toward Apex. Range 0 .. 60. Default 0. */
  pinnaApexSweepDeg: number;
  /** Pinna Droop below Frond. Range -40 .. 70. Default 0. */
  pinnaDroopDeg: number;
  /** Crozier Coil (Young Fronds). Range 0 .. 14. Default 0. */
  circinateCoil: number;
  /** Rachis / Stipe Radius (of Frond). Range 0.001 .. 0.02. Default 0.008. */
  rachisRadiusFrac: number;
  /** Rosette: Emerging Leaves (Inner). Range 0 .. 0.6. Default 0. */
  rosetteYoungFraction: number;
  /** Rosette: Dead Leaves (Outer). Range 0 .. 0.6. Default 0. */
  rosetteDeadFraction: number;
  /** Droop (degrees) of an apical rosette's outer leaves (20..170). null: derived (auto). Default null. */
  crownDroopDeg: number | null;
  furledLeaves: number;
  deadLeafCollapse: number;
  /** Suckers round an apical rosette's stem (0..6). Default 0. */
  suckerCount: number;
  /** The first sucker's emergence (fraction of the time to maturity). Default 0.4. */
  suckerEmergence: number;
  /** Between successive suckers (fraction of the time to maturity). Default 0.2. */
  suckerInterval: number;
  /** A sucker's distance from the stem's surface (x its base radius). Default 2.2. */
  suckerSpacing: number;
  /** A sucker's lean out from vertical (degrees). Default 12. */
  suckerLeanDeg: number;
  /** Colour: senescent. Default "#8a6b3d". */
  senescentColor: HexColor;
  /** Colour: stipe. Default "#6b5a3a". */
  stipeColor: HexColor;
  /** Shoots per Breaking Bud (Complement). Range 1 .. 9. Default 1. */
  branchComplement: number;
  /** Complement Spread. Range 0 .. 180. Default 60. */
  complementSpreadDeg: number;
  /** Distichous Ranks Plane. Default "random". */
  distichousPlane: DistichousPlane;
  /** Lateral Length Taper to Tip (1 = Conical). Range 0 .. 1.05. Default 0.6. */
  lateralLengthTaper: number;
  /** Ruffle Waves Along Margin (null = Default). Range 1 .. 40. null: derived (auto). Default null. */
  marginRuffleCycles: number | null;
  /** Margin Teeth Count (null = 10). Range 2 .. 60. null: derived (auto). Default null. */
  marginTeeth: number | null;
  /** Lamina Apex (0 Acute .. 1 Blunt). Range 0 .. 1. Default 0. */
  laminaApexShape: number;
  /** Lamina Base (0 Tapered .. 1 Rounded). Range 0 .. 1. Default 0. */
  laminaBaseShape: number;
  /** Tears Along Veins (per Side). Range 0 .. 16. Default 0. */
  laminaTears: number;
  /** Cladode Width (x Radius). Range 0.5 .. 8. Default 1.45. */
  cladodeWidth: number;
  /** Cladode Thickness (x Radius). Range 0.1 .. 1.5. Default 0.42. */
  cladodeThickness: number;
  /** Cladode Pad Profile (0 = Even, 1 = Oval Pads). Range 0 .. 1. Default 0. */
  cladodeProfile: number;
  /** Leaf Holes (per Side). Range 0 .. 8. Default 0. */
  laminaHoles: number;
  /** Leaf Hole Size. Range 0.05 .. 0.95. Default 0.5. */
  laminaHoleSize: number;
  /** Leaf Hole Position (Midrib to Margin). Range 0.1 .. 0.9. Default 0.5. */
  laminaHolePosition: number;
  /** Tear Depth (Fraction to Midrib). Range 0.05 .. 1. Default 0.85. */
  laminaTearDepth: number;
  /** Torn Strip Droop. Range 0 .. 1. Default 0.3. */
  laminaTearDroop: number;
  /** Tear Gap. Range 0 .. 0.9. Default 0. */
  laminaTearGap: number;
  /** Blade Bend at Petiole. Range 0 .. 120. Default 0. */
  laminaBendDeg: number;
  /** Borne Low .. High in Crown (null = First Found). Range -1 .. 1. null: derived (auto). Default null. */
  inflHeightBias: number | null;
  /** Sky Light Share (vs Sun Only). Range 0 .. 1. Default 0. */
  skyLightFraction: number;
  /** Margin Lobes (per Side). Range 0 .. 12. Default 0. */
  marginLobes: number;
  /** Lobe Sinus Depth (to Midrib). Range 0 .. 0.95. Default 0.5. */
  marginLobeDepth: number;
  leafVariants: number;
  leafOutlineJitter: number;
  /** Sinus angle (degrees) at a peltate pad's notch (0 = entire). null: derived (auto). Default null. */
  padSinusDeg: number | null;
  /** Corolla cupping (0..1.5). Default 0. */
  corollaCup: number;
  /** Petal Apex (Pointed↔Rounded). Range 0 .. 1. Default 0. */
  petalApexShape: number;
  /** Share (0..1) of leaves that float on the water surface. Default 0. */
  floatingLeafFraction: number;
  /** Pitch (degrees from vertical) of a rosette's inner leaves. null: derived (auto). Default null. */
  rosetteInnerDeg: number | null;
  /** Pitch (degrees from vertical) of a rosette's outer leaves. null: derived (auto). Default null. */
  rosetteOuterDeg: number | null;
  /** Arc (degrees, 30..360) a tier's units spread over round the axis. Default 360. */
  unitArcDeg: number;
  /** How far a tier's units point outward (with unitAlong). Default 0.86. */
  unitSplay: number;
  /** How far a tier's units point along the axis (negative: back down it). Default 0.48. */
  unitAlong: number;
  /** Tendril per Node (Probability). Range 0 .. 1. Default 0. */
  tendrilProb: number;
  /** Tendril Length (x Leaf Size). Range 0.1 .. 2. Default 0.6. */
  tendrilLength: number;
  /** Tendril Coil Turns. Range 0.5 .. 12. Default 4. */
  tendrilCoils: number;
  /** Node Sheath (x Internode). Range 0 .. 1.5. Default 0. */
  nodeSheathLength: number;
  /** Node Sheaths up to (Fraction of Axis). Range 0 .. 1. Default 1. */
  nodeSheathExtent: number;
  /** Leaf Sheath (Pseudostem, x Leaf Size). Range 0 .. 1.5. Default 0. */
  leafSheathLength: number;
  /** Colour: sheath. Default "#b8a46a". */
  sheathColor: HexColor;
  /** Pitcher Hood (x Mouth Width). Range 0 .. 2. Default 0. */
  pitcherHood: number;
  /** Pitcher Wing (x Tube Radius). Range 0 .. 2. Default 0. */
  pitcherWing: number;
  /** Pitcher Lip Roll (x Mouth Radius). Range 0 .. 0.4. Default 0. */
  pitcherLip: number;
  /** Aerial Roots Far Out on Limbs (null = First Found). Range 0 .. 1. null: derived (auto). Default null. */
  aerialRootSpread: number | null;
  /** Lip Size (x Petal). Range 0.3 .. 2. null: derived (auto). Default null. */
  labellumScale: number | null;
  /** Colour of the lip (zygomorphic flowers); null = the petal colour. null: derived (auto). Default null. */
  labellumColor: HexColor | null;
  midribRadius: number;
  midribColor: HexColor | null;
  /** Corolla Tube Width. Range 0.2 .. 2. Default 1. */
  corollaTubeWidth: number;
  /** Fruit End Bluntness. Range 0 .. 1. null: derived (auto). Default null. */
  fruitBluntness: number | null;
  /** Petal Curl (Across). Range 0 .. 1. Default 0. */
  petalCurl: number;
  /** Pitcher Mouth Slope (x Mouth Width). Range 0 .. 1.5. Default 0. */
  pitcherMouthSlope: number;
  /** Leaf Size at Axis Tip (x Base). Range 0.1 .. 2. Default 1. */
  leafSizeApical: number;
  /** Borne Only Above (Fraction of Crown). Range 0 .. 0.95. Default 0. */
  inflHeightMin: number;
  /** Light Extinction by Foliage (k). Range 0 .. 1.5. Default 0.5. */
  lightExtinction: number;
  /** Head Leaves (Fraction Closing into a Head). Range 0 .. 0.9. Default 0. */
  headLeaves: number;
  /** Head Elongation (Height / Width). Range 0.5 .. 3. Default 1. */
  headElongation: number;
  /** Head Leaf Wrap. Range 60 .. 176. Default 160. */
  headWrapDeg: number;
  /** Head Outer Leaves Peel Open. Range 0 .. 1.5. Default 0.3. */
  headPeel: number;
  /** Head Blanching (Pale Inner Leaves). Range 0 .. 1. Default 0.6. */
  headBlanch: number;
  /** Pipe Model. Default "leaf_area". */
  pipeModel: PipeModel;
  /** Wood Area per Leaf Area. Range 0.00002 .. 0.002. Default 0.0002. */
  woodAreaPerLeafArea: number;
  /** Disused Pipes per Year of Wood Age. Range 0 .. 2. Default 0.13. */
  disusedPipesPerYear: number;
  /** Needles per Metre of Shoot. Range 50 .. 3000. Default 600. */
  needlesPerM: number;
  /** Needle Angle to Shoot. Range 10 .. 90. Default 55. */
  needleAngleDeg: number;
  /** Needles per Fascicle. Range 1 .. 5. Default 1. */
  fascicleSize: number;
  /** Needled Segment (Instance) Length. Range 0.01 .. 0.2. Default 0.05. */
  needleSegmentLength: number;
  /** Foliage Clumping Index (shade share). Range 0.05 .. 1. Default 1. */
  clumpingIndex: number;
  /** Short Shoots (Share of Buds). Range 0 .. 1. Default 0. */
  shortShootFraction: number;
  /** Leaves per Short Shoot. Range 1 .. 40. Default 5. */
  shortShootLeaves: number;
  /** Short Shoot Length (of Leaf). Range 0.02 .. 1. Default 0.2. */
  shortShootLengthFrac: number;
  /** Short Shoot Angle to Axis. Range 10 .. 90. Default 50. */
  shortShootAngleDeg: number;
  /** Spur Leaf Spread. Range 10 .. 110. Default 60. */
  shortShootLeafAngleDeg: number;
  /** Spines per Areole. Range 1 .. 24. Default 5. */
  spineCount: number;
  /** Radial Spine Spread. Range 0 .. 90. Default 49.46. */
  spineSpreadDeg: number;
  /** Central Spines. Range 0 .. 8. Default 0. */
  centralSpineCount: number;
  /** Central Spine Spread. Range 0 .. 60. Default 20. */
  centralSpineSpreadDeg: number;
  /** Central / Radial Length. Range 0.5 .. 4. Default 1.6. */
  centralSpineLength: number;
  /** Spine Length Variation. Range 0 .. 1. Default 0. */
  spineLengthJitter: number;
  /** Spine Base Width (of length). Range 0.01 .. 0.2. Default 0.067. */
  spineWidth: number;
  /** Areole Felt Pad (of spine length). Range 0 .. 0.5. Default 0. */
  areoleSize: number;
  /** Flowering Asynchrony (Phenology Spread). Range 0 .. 0.5. Default 0. */
  phenologySpread: number;
  /** Sub-Pinnae (Bipinnate). Range 1 .. 12. Default 5. */
  subPinnaePairs: number;
  /** Drupelets / Subunits. Range 4 .. 200. Default 22. */
  subunitCount: number;
  /** Capitulum Ray Florets. Range 3 .. 60. Default 12. */
  rayCount: number;
  /** Capitulum Disc Radius (m, null = from Leaves). Range 0.005 .. 0.25. null: derived (auto). Default null. */
  capitulumRadius: number | null;
  /** Ray Length (x Disc Radius). Range 0.2 .. 4. Default 2.2. */
  rayLengthRatio: number;
  /** Palmate Fan Half-Spread. Range 15 .. 175. Default 65.89. */
  palmateSpreadDeg: number;
  /** Most inflorescences on the plant. null: derived (auto). Default null. */
  maxInflorescences: number | null;
  /** Flowers per Apex (Terminal). Range 1 .. 24. Default 1. */
  flowersPerApex: number;
  /** Apex Flower Ring Angle. Range 0 .. 90. Default 55. */
  apexFlowerAngleDeg: number;
  /** Lone Apex Flower Tilt (deg). Range 0 .. 90. Default 0. */
  apexFlowerTiltDeg: number;
  /** Apex Flowering Chance. Range 0 .. 1. Default 0.48. */
  apexFlowerProb: number;
  /** Colour: bark. Default "#573d2b". */
  barkColor: HexColor;
  /** Colour: dead bark. Default "#757066". */
  deadBarkColor: HexColor;
  /** Colour: stem green. Default "#387a38". */
  stemGreenColor: HexColor;
  /** Colour: velamen. Default "#9ead8f". */
  velamenColor: HexColor;
  /** Colour: leaf spring. Default "#479e38". */
  leafSpringColor: HexColor;
  /** Colour: leaf summer. Default "#29702b". */
  leafSummerColor: HexColor;
  /** Colour: leaf autumn. Default "#d1611c". */
  leafAutumnColor: HexColor;
  /** Colour: variegation. Default "#dbe6a3". */
  variegationColor: HexColor;
  /** Colour: spine. Default "#d6cca8". */
  spineColor: HexColor;
  /** Colour: central spine. Default "#6b5644". */
  centralSpineColor: HexColor;
  /** Colour: areole. Default "#9a917f". */
  areoleColor: HexColor;
  /** Colour: calyx. Default "#387529". */
  calyxColor: HexColor;
  /** Colour: stalk. Default "#477a33". */
  stalkColor: HexColor;
  /** Colour: floral center. Default "#f2c72e". */
  floralCenterColor: HexColor;
  /** Colour: disc. Default "#8c521a". */
  discColor: HexColor;
  /** Colour: ray. Default "#f5ad1f". */
  rayColor: HexColor;
  /** Colour: spikelet. Default "#c7c28f". */
  spikeletColor: HexColor;
  /** Colour: spikelet ripe. Default "#d9b870". */
  spikeletRipeColor: HexColor;
}

/** Values for one order and the orders above it (FlatParams.perOrder[k]); any key but
 * the plant's seed and its order list. */
export type OrderOverride = Partial<Omit<FlatParams, 'seed' | 'perOrder' | 'orders'>>;

/** How the page frames a plant (presets carry it; not a parameter of the plant). */
export interface ViewHints {
  /** Camera distance (m). */
  camDist?: number;
  /** Camera target height (m). */
  camTargetY?: number;
}

/** An example parameter set: the values that differ from the defaults. */
export type FlatPreset = Partial<FlatParams> & ViewHints;
