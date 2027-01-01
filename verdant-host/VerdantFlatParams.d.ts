// The flat form of Verdant's parameters, one typed key each: what the page's controls hold
// (VerdantParams.js maps it to the documented structs, PlantParams.d.ts). Keep one
// `  key: Type;` per line: tools/ParamsCheck.js checks DEFAULTS and the presets against it,
// and scripts/check-controls.ts each slider against its Range.

/** A physical colour held for a colour picker as "#rrggbb" (sRGB): the parameter itself is an
 * albedo (measured diffuse reflectance) or a transmittance, linear sRGB [r, g, b], 0..1 each,
 * within the field's measured Range; a value outside it is clamped into it. */
export type HexColor = `#${string}`;

/** A light (environment.lights), as the structs hold it: what it is, where over time (Fixed:
 * azimuthDeg and elevationDeg for Distant, positionM for Point; Sun: the sun's path at the
 * site's latitude; Keyframes: a loop through its keyframes), and its light (Distant: a share of
 * full sun's; Point: at 1 m, falling off with the square of the distance). */
export interface Light {
  kind?: 'None' | 'Distant' | 'Point';
  path?: 'Fixed' | 'Sun' | 'Keyframes';
  strength?: number;
  azimuthDeg?: number;
  elevationDeg?: number;
  positionM?: [number, number, number] | null;
  keyframes?: ({ at01?: number | null; azimuthDeg?: number; elevationDeg?: number; positionM?: [number, number, number] | null } | null)[];
}

export type SupportMode = 'none' | 'stake' | 'trellis' | 'mesh' | 'pergola' | 'pillar' | 'wall' | 'pod';
export type MeristemLayout = 'branching_axes' | 'basal_rosette' | 'apical_rosette' | 'caespitose_tussock';
export type Habit = 'monopodial' | 'sympodial' | 'dichotomous';
export type Phyllo = 'spiral' | 'distichous' | 'decussate' | 'whorled';
export type CrossSectionMode = 'circular' | 'ribbed' | 'cladode_flat';
export type ClimbingMode = 'none' | 'twining' | 'adventitious_cling' | 'tied' | 'tendril';
export type LeafComplexity = 'simple' | 'pinnate' | 'palmate' | 'needle' | 'spine_cluster';
export type LeafVenation = 'none' | 'pinnate' | 'parallel' | 'dichotomous';
export type LeafSori = 'none' | 'dots' | 'lines';
export type Lobing = 'pinnate' | 'palmate';
export type InflorescenceType = 'none' | 'solitary' | 'raceme' | 'tiered_whorl' | 'panicle' | 'umbel' | 'capitulum' | 'strobilus' | 'spike' | 'cyme';
export type CymeForm = 'dichasial' | 'scorpioid';
export type SpikeFloret = 'scale' | 'spikelet' | 'flower';
export type StaminateLayout = 'none' | 'catkin';
export type StaminatePosition = 'terminal' | 'axillary';
export type BarkPattern = 'smooth' | 'furrowed' | 'plated' | 'scaly' | 'peeling_papery' | 'exfoliating_patches' | 'fibrous' | 'lenticellate' | 'ring_scarred' | 'leaf_bases';
export type InflPos = 'terminal' | 'axillary' | 'cauliflorous';
export type TerminalOrgan = 'none' | 'bract_bud' | 'vegetative_crown';
export type FloralSymmetry = 'actinomorphic' | 'zygomorphic';
export type FruitAggregation = 'simple' | 'packed_drupelets';
export type Subterranean = 'none' | 'taproot' | 'stolon_tubers';
export type RootMedium = 'soil' | 'water_culture' | 'mist' | 'none';
export type MediumShape = 'none' | 'surface' | 'block';
export type Substrate = 'loam' | 'clay' | 'sand' | 'peat' | 'coir' | 'rockwool' | 'pine_bark' | 'perlite';
export type DistichousPlane = 'random' | 'horizontal';
export type PipeModel = 'tips' | 'leaf_area';

export interface FlatParams {
  /** Random seed: the same seed and values give the same plant. Default 40921. */
  seed: number;
  /** Gravity (m/s²). Range 0 .. 15. Default 9.81. */
  gravity: number;
  /** Gravity Sensing: Half Response At (g; 0 = linear in g). Range 0 .. 1. Default 0.1. */
  gravSenseHalfG: number;
  /** Gravimorphism: Build Adapts to Gravity (1 = as Seedlings in Orbit). Range 0 .. 4. Default 0. */
  gravimorphism: number;
  /** Gravimorphism: Built as in 0 g Below. Range 0.01 .. 1. Default 0.25. */
  gravimorphFloorG: number;
  /** Lights: up to 4, as the structs hold them (environment.lights); the shoots turn to their
   * mean over their paths and the leaves are lit and shaded by them. Default one Distant Fixed
   * light from azimuth 45, elevation 62. */
  lights: Light[];
  /** Latitude (deg, north positive): where a light on the Sun path stands. Range -90 .. 90. Default 45. */
  latitude: number;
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
  /** Albedo of the support (post, wires, wall). Weathered wood about 0.1 .. 0.3, galvanised wire and painted posts up to 0.85. Range 0.02 .. 0.85 each channel. Default [0.254, 0.171, 0.093], "#8a7356". */
  supportAlbedo: HexColor;
  /** Shapes the plant keeps out of but does not climb (as supportPrimitives). No control: given whole. Default []. */
  obstaclePrimitives: { center: [number, number, number]; halfAxes: [[number, number, number], [number, number, number], [number, number, number]]; radiusM: number }[];
  /** Half-spaces the plant keeps out of (as supportHalfSpaces). No control: given whole. Default []. */
  obstacleHalfSpaces: { point: [number, number, number]; normal: [number, number, number] }[];
  /** The growing space (as supportPrimitives; several intersect): every axis, leaf, flower, fruit and organ above the ground kept inside, shoots turned or stopped at the surface, instances grown smaller to fit, organ meshes pressed in. No control: given whole. Default []. */
  boundPrimitives: { center: [number, number, number]; halfAxes: [[number, number, number], [number, number, number], [number, number, number]]; radiusM: number }[];
  /** Half-spaces the plant keeps inside, behind the plane (as supportHalfSpaces). No control: given whole. Default []. */
  boundHalfSpaces: { point: [number, number, number]; normal: [number, number, number] }[];
  /** Reach Past a Support (m): how far an axis that has come within this of a support may grow from it; there it turns back to it, or hangs where gravity pulls, and goes no further. Held from its first point within reach. null: 0.3 with the caller's supports (supportPrimitives, supportHalfSpaces), else no limit. Range 0.02 .. 5. Default null. */
  supportReach: number | null;
  /** The caller's supports, with any supportMode: each the points within radiusM (m) of center ± a share of each half axis (m, plant frame; a box: three half axes and radiusM 0; a capsule: one half axis along it; a ball: none); climbed, held and kept out of, not drawn. No control: given whole. Default []. */
  supportPrimitives: { center: [number, number, number]; halfAxes: [[number, number, number], [number, number, number], [number, number, number]]; radiusM: number }[];
  /** The caller's supports as half-spaces: the points p with (p - point) · normal <= 0 (m, plant frame); the plant grows on the normal's side. No control: given whole. Default []. */
  supportHalfSpaces: { point: [number, number, number]; normal: [number, number, number] }[];
  /** Ontogenetic Age. Range 0.08 .. 1. Default 1. */
  ontogenyAge: number;
  /** Years To Maturity. Range 1 .. 200. Default 1. */
  yearsToMaturity: number;
  /** Leaf Longevity (Years on the Shoot). Range 0.5 .. 40. Default 3. */
  foliageSeasons: number;
  /** Twig Extension (Years): how many years a fine lateral twig goes on lengthening from its terminal bud, so lit twigs keep making leafy shoot after the crown's growth front slows (shaded ones still die at the shade checks); 1 grown in its first year. Range 1 .. 20. Default 1. */
  twigExtensionYears: number;
  /** Foliage Renewal (Years): how many years past foliageSeasons a lateral axis (a limb, spray or twig; not the main stem) keeps foliage at its nodes, renewed from its buds as its needles fall, so it stays leafy, and a twig alive, that much longer (shaded ones still die at the shade checks); 0 none, bare once its needles fall. Range 0 .. 200. Default 0. */
  foliageRenewalYears: number;
  /** Leaf Litter (Years on the Ground): how long a fallen leaf lies under the plant before it has rotted; 0 none. Range 0 .. 10. Default 0. */
  leafLitterYears: number;
  /** Water Surface Y (m). Range 0 .. 8. Default 0. */
  waterLevel: number;
  /** Aquatic Buoyancy at 1 g. Range -1 .. 1. Default 0. */
  buoyancy: number;
  /** Fluid Current. Range 0 .. 1. Default 0. */
  fluidCurrent: number;
  /** Epiphyte Substrate Tilt. Range 0 .. 90. Default 0. */
  substrateTilt: number;
  /** Ground Slope (deg), the roots' soil. Range 0 .. 60. Default 0. */
  groundSlope: number;
  /** Ground Aspect (deg), the slope's downhill bearing. Range 0 .. 360. Default 0. */
  groundAspect: number;
  /** Root Medium: what the roots grow in. Default "soil". */
  rootMedium: RootMedium;
  /** Medium Surface: the growing medium drawn under the plant for its roots to end in (PlantOutput.medium); "surface" its top at the soil line, a disc; "block" a cylinder down from it (a plug, a root ball, a pot's fill). Changes nothing of the plant. Default "none". */
  mediumShape: MediumShape;
  /** Medium Substrate: its measured colour, wetting, grain and roughness. Default "loam". */
  mediumSubstrate: Substrate;
  /** Medium Radius (m; null = in soil the roots' spread, out of soil a plug's round the stems' bases). Range 0.005 .. 40. Default null. */
  mediumRadius: number | null;
  /** Medium Depth (m), a block's (null = in soil the roots' depth, out of soil 1.5 × the radius). Range 0.005 .. 10. Default null. */
  mediumDepth: number | null;
  /** Medium Albedo, dry (null = the substrate's measured). Dark peat and bark about 0.03 .. 0.12, mineral soils 0.08 .. 0.5, stone wool and perlite up to 0.85. Range 0.02 .. 0.85 each channel. Default null. */
  mediumAlbedo: HexColor | null;
  /** Medium Moisture, 0 dry .. 1 saturated: the surface darkens as it wets (null = the site's soil moisture in soil, else by the root medium). Range 0 .. 1. Default null. */
  mediumMoisture: number | null;
  /** Site: Warmest Month's Mean Temperature (°C; null = not given). Default null. */
  warmestMonthC: number | null;
  /** Site: Coldest Month's Mean Temperature (°C; null = not given). Default null. */
  coldestMonthC: number | null;
  /** Site: Soil Moisture (0 dry .. 1 waterlogged; null = not given). Range 0 .. 1. Default null. */
  soilMoisture: number | null;
  /** Site: Soil Depth (m; null = not given). Default null. */
  soilDepth: number | null;
  /** Site: Soil Fertility (0 barren .. 1 rich; null = not given). Range 0 .. 1. Default null. */
  soilFertility: number | null;
  /** Site: Soil pH (null = not given). Range 3 .. 9. Default null. */
  soilPH: number | null;
  /** Dead For (years): grown, as if alive, to its age and season, then dead this long and drying where it stands: leaves brown, shrink across, fold, curl and in time break off (litter with leafLitterYears; left out at 0 g); green stems take the dead bark's albedo and thin; petals fall; fruit falls or shrinks to its dry mass. 0 = alive. Range 0 .. 100. Default 0. */
  deadYears: number;
  /** Dryness of a dead plant's tissue, 0 fresh .. 1 air-dry (null = from the time dead: leaves in about a week, green stems in about three weeks, fleshy fruit in about two months). Range 0 .. 1. Default null. */
  dryness: number | null;
  /** Growth Form. Default "branching_axes". */
  meristemLayout: MeristemLayout;
  /** Branching Pattern. Default "sympodial". */
  habit: Habit;
  /** Phyllotaxis. Default "spiral". */
  phyllo: Phyllo;
  /** Divergence Angle: the turn between successive leaves or buds of a spiral, and the spread of a bud's leaves. Whorls turn by whorlTwist, pairs by pairTwist. Range 30 .. 180. Default 137.5. */
  divAngle: number;
  /** Apical Dominance. Range 0 .. 1. Default 0.35. */
  apical: number;
  /** Branch Orders. Range 1 .. 8. Default 3. */
  orders: number;
  /** Basal Stems. Range 1 .. 60. Default 1. */
  stemCount: number;
  /** Radius (m) of the ring the basal stems rise from. Default 0.16. */
  crownRadius: number;
  /** Basal stems along a planted row this long (m); 0 = the ring. Default 0. */
  stemRowLength: number;
  /**
   * Clonal Stand: the basal stems rise over a patch this radius (m), off creeping rhizomes or
   * rooting stems, instead of from the ring; the farther out a stem stands, the later it emerged
   * (clonalEdgeEmergence01), so the stand is youngest and lowest at its edge. 0 = the ring. Range 0 .. 15. Default 0.
   */
  clonalSpread: number;
  /**
   * When a clonal stand's outermost stems emerged, as a fraction of the time to maturity; nearer
   * ones emerged in proportion to their distance from the centre. Range 0 .. 0.9. Default 0.6.
   */
  clonalEdgeEmergence: number;
  /** Basal Spread. Range 0 .. 78. Default 2. */
  basalSpread: number;
  /** Basitony ↔ Acrotony (Shrub ↔ Tree): lateral length from lateralLengthTaper's taper (0) to longest at mid-axis (1); sets the auto spawnStart and bearsLeaves. Range 0 .. 1. Default 0.82. */
  acrotony: number;
  /** Pipe Model Exponent. Range 1.8 .. 3.0. Default 2.25. */
  pipeExp: number;
  /** Shade Tolerance. Range 0 .. 1. Default 0.3. */
  shadeTol: number;
  /** Space Competition. Range 0 .. 1.5. Default 0.75. */
  spaceComp: number;
  /** Cross-Section. Read for the whole plant (order 0's). Default "circular". */
  crossSectionMode: CrossSectionMode;
  /** Rib Count. Range 4 .. 18. Default 10. */
  ribCount: number;
  /** Rib Depth. Range 0 .. 0.4. Default 0. */
  ribDepth: number;
  /** Photosynthetic (Green) Stem. Range 0 .. 1. Default 0. */
  stemChlorophyll: number;
  /** Caudex Swelling (Pachycaul). Range 0 .. 1.4. Default 0. */
  caudexSwelling: number;
  /** Stem Water Storage (Succulence). Range 0 .. 1. Default 0. */
  stemWaterStorage: number;
  /** Caudex Peak Height. Range 0.15 .. 0.85. Default 0.45. */
  caudexPeak: number;
  /** Plank Buttress Flanges. Range 0 .. 10. Default 0. */
  buttressCount: number;
  /** Buttress Reach. Range 0 .. 1.4. Default 0. */
  buttressReach: number;
  /** Stem Corners: stems angled in section, a rounded regular polygon of this many corners (under 3: round). Range 0 .. 8. Default 0. */
  stemCorners: number;
  /** Stem Corner Rounding: each corner's radius x the stem's radius, 0 sharp, 1 round. Range 0 .. 1. Default 0.3. */
  stemCornerRounding: number;
  /** Stem Corners Round Off (m of radius): a lignifying stem's corners round from half this radius to round at it (lavender, rosemary, sage 0.002 .. 0.004). 0: never (mint, basil, nettle, sedges). Range 0 .. 0.05. Default 0. */
  stemCornerRoundRadius: number;
  /** Flutes: ridges and grooves up an old stem, this many round it (under 2: none). Range 0 .. 16. Default 0. */
  fluteCount: number;
  /** Flute Depth: half the ridge-to-groove depth, x radius. Range 0 .. 0.35. Default 0. */
  fluteDepth: number;
  /** Flute Twist: the flutes' lean from the axis at the trunk's surface, degrees (the spiral grain). Range -45 .. 45. Default 0. */
  fluteTwist: number;
  /** Lumps: an old stem's broad irregularity, x radius. Range 0 .. 0.3. Default 0. */
  lumpDepth: number;
  /** Lump Length: how far along the stem the lumps change, x the trunk's radius at breast height. Range 0.3 .. 10. Default 1.5. */
  lumpLength: number;
  /** Limb Lobes: the stem swollen under each large limb, x the limb's radius. Range 0 .. 1. Default 0. */
  limbLobe: number;
  /** Limb Lobe Length: how far down the stem a lobe fades, x the stem's diameter. Range 0.5 .. 10. Default 2.5. */
  limbLobeLength: number;
  /** Old Wood Onset (m): the stem radius the flutes, lumps and lobes begin at. Range 0.002 .. 1. Default 0.04. */
  oldWoodOnsetRadius: number;
  /** Old Wood Full (m): the stem radius they are full from. Range 0.005 .. 3. Default 0.25. */
  oldWoodFullRadius: number;
  /** Internode Constriction: a waist midway between two nodes, the stem narrowed there by this fraction of its radius; a stem may have a nodal ring too. Range 0 .. 0.85. Default 0. */
  internodeConstriction: number;
  /** Nodal Ring Bulge (Culm): a ring at each node, the stem swollen there by this x radius. Range 0 .. 0.5. Default 0. */
  nodalRingBulge: number;
  /** Aerial Root Density. Range 0 .. 3.5. Default 0. */
  aerialRootDensity: number;
  /** Lateral roots from each stem's base (0 = none, negative = auto by habit). Range -1 .. 24. Default -1. */
  lateralRootCount: number;
  /** A lateral root's reach at maturity (m, at least 0.02; negative = auto). Range -1 .. 20. Default -1. */
  lateralRootLength: number;
  /** Lateral roots' dip below the soil surface (degrees; negative = auto). Range -1 .. 80. Default -1. */
  lateralRootDipDeg: number;
  /** Vigor in Soil (0 = cannot live in it, 1 = thrives). Range 0 .. 1. Default 1. */
  vigorInSoil: number;
  /** Vigor in Water Culture, the roots in aerated nutrient solution. Range 0 .. 1. Default 0.8. */
  vigorInWaterCulture: number;
  /** Vigor in Mist, the roots hanging in misted air. Range 0 .. 1. Default 0.8. */
  vigorInMist: number;
  /** Vigor Bare-Rooted, with no medium and no water. Range 0 .. 1. Default 0. */
  vigorBareRooted: number;
  /** Roots Output Below the Soil. Default true. */
  rootsBelowGround: boolean;
  /** Tolerance: coolest warmest month it lives in (°C). Default 10. */
  warmestMonthMin: number | null;
  /** Tolerance: hottest warmest month it lives in (°C). Default 30. */
  warmestMonthMax: number | null;
  /** Tolerance: coldest coldest month it lives in (°C). Default -20. */
  coldestMonthMin: number | null;
  /** Tolerance: mildest coldest month it lives in (°C; null = any). Default null. */
  coldestMonthMax: number | null;
  /** Tolerance: driest soil it lives in. Range 0 .. 1. Default 0.25. */
  soilMoistureMin: number | null;
  /** Tolerance: wettest soil it lives in. Range 0 .. 1. Default 0.8. */
  soilMoistureMax: number | null;
  /** Tolerance: the soil depth it needs for its full size (m). Default 0.5. */
  soilDepthNeeded: number;
  /** Tolerance: the soil fertility it needs for its full size. Range 0 .. 1. Default 0.4. */
  soilFertilityNeeded: number;
  /** Tolerance: most acid soil it lives in (pH). Default 5. */
  soilPHMin: number | null;
  /** Tolerance: most alkaline soil it lives in (pH). Default 7.5. */
  soilPHMax: number | null;
  /** Wind Flagging (Krummholz). Range 0 .. 1. Default 0. */
  windFlagging: number;
  /** Crown Dieback. Range 0 .. 1. Default 0. */
  dieback: number;
  /** Gravitropism at 1 g (-Up/+Down), not clamped: -1 .. 1 the ordinary span. An order above 0 that leaves it unset takes this × 0.95 if below -0.5, else × 0.45. Range -4 .. 10. Default -0.3. */
  gravTrop: number;
  /** Self-Weight Sag at 1 g: an axis's bend under its own weight; its leaves' too while laminaSag is null. Range 0 .. 2. Default 0.25. */
  sag: number;
  /** Phototropism. Range -0.5 .. 1.5. Default 0.45. */
  photo: number;
  /** Setting Out Toward the Light: below 0.3 g, how far a main stem's first direction turns from the vertical toward the light (1 along it at 0 g, none from 0.3 g up; 0 upright). Order 0's only. Range 0 .. 1. Default 0. */
  setOutTowardLight: number;
  /** Autotropism. Range 0 .. 1. Default 0.3. */
  auto: number;
  /** Axis Torsion (Twist, °/m). Range -40 .. 40. Default 4. */
  torsion: number;
  /** Climbing Mechanism. Default "none". */
  climbingMode: ClimbingMode;
  /** Thigmotropism Weight. Range 0 .. 4. Default 0. */
  thigmoWeight: number;
  /** How close (m) a climber hugs its support. Default 0.06. */
  climbContactGap: number;
  /** Circumnutation Sweep Radius (m, 0 = reach 1.8 m). Range 0 .. 1. Default 0. */
  circumnutationRadius: number;
  /** Self-Support Length (m beyond a support, 0 = any). Range 0 .. 3. Default 0. */
  selfSupportLength: number;
  /** Prostrate (Procumbent) Habit at 1 g. Range 0 .. 1. Default 0. */
  prostrate: number;
  /** Leaf Type. Default "simple". */
  leafComplexity: LeafComplexity;
  /** Degree of Division (1 Pinnate, 2 Bipinnate). Range 1 .. 2. Default 1. */
  compoundOrder: number;
  /** Lamina Aspect (W/L) of a simple blade, a pinna or a leaflet (a palmate lobe 0.84 as wide); a needle's at least 0.02. Range 0.01 .. 1.6. Default 0.62. */
  laminaAspect: number;
  /** Widest Point along Lamina (Ovate ↔ Obovate). Range 0.15 .. 0.85. Default 0.45. */
  laminaPeak: number;
  /** Petiole Ratio (of leaf length); a peltate leaf's petiole is 1.4 x this of the leaf's size, 0.3 of it at least; in water it runs to a floating pad at the surface, or holds an emergent one 0.05 .. 0.55 of the leaf's size above it at least. Range 0 .. 0.8. Default 0.08. */
  petioleRatio: number;
  /** Petiole Thickness: a round stalk's diameter, of leaf size; 0: a flat stalk (a peltate leaf's 0.048 of its size, 22 mm at most). Range 0 .. 0.06. Default 0. */
  petioleThickness: number;
  /** Petiole Insertion: up to 0.32 at the blade's base; above it a simple leaf is peltate, a round pad on the petiole's top. Range 0 .. 0.5. Default 0. */
  petioleInsertion: number;
  /** Lamina Thickness (Succulence). Range 0 .. 0.08. Default 0. */
  laminaThickness: number;
  /** Lamina Closure (Flat ↔ Tubular / Ascidiate). Range 0 .. 1. Default 0. */
  laminaClosure: number;
  /** Serration Depth. Range 0 .. 0.5. Default 0. */
  marginSerration: number;
  /** Margin Variegation. Range 0 .. 1. Default 0. */
  variegation: number;
  /** Albedo: abaxial. Measured, a leaf's underside: as its upper side or paler, up to 0.5 where hairs or wax whiten it (whitebeam, olive). Range 0.01 .. 0.5 each channel. Default [0.065, 0.144, 0.061], "#486a46". */
  abaxialAlbedo: HexColor;
  /** Pinna Pairs (pinnate) / Lobes (palmate, at least 3). Range 1 .. 60. Default 8. */
  pinnaePairs: number;
  /** Lamina Arch. Range -2.2 .. 1.8. Default 0.22. */
  bladeArch: number;
  /** Lamina Fold (Conduplicate). Range 0 .. 65. Default 14. */
  bladeVFold: number;
  /** Lamina Camber (U-Cup). Range -0.8 .. 1.2. Default 0. */
  laminaCamber: number;
  /** Margin Undulation. Range 0 .. 1. Default 0. */
  marginRuffle: number;
  /** Rosette Heading (Bulb). Range 0 .. 1. Default 0. */
  rosetteHeading: number;
  /** Rosette Turn To The Light: how far a basal rosette turns its axis, and its leaves, toward the light (1: along it). Range 0 .. 1. Default 0. */
  rosetteLightTurn: number;
  /**
   * Leaf Density: sets the leaves per bud when leavesPerCluster is null (auto: 2 × this per
   * bud, 3 × on a ribbed stem), and the number of leaves in a basal rosette or tussock (26 ×,
   * 44 ×) and an apical crown (14 ×). An axis whose leavesPerCluster is given takes that count
   * as it is, and ignores this. Range 0 .. 8. Default 1.
   */
  leafDensity: number;
  /** Deciduousness (Share of Leaves Shed Each Year). Range 0 .. 1. Default 1. */
  abscission: number;
  /**
   * Dead Leaves Kept: the share of the bare nodes below foliageStart01 that keep their dead
   * leaf, dry and hanging down the axis (a sugarcane's trash, a ripening cereal's lower
   * leaves), coloured rosette.deadLeafAlbedo. Simple leaves only. 0 = all shed. Range 0 .. 1. Default 0.
   */
  deadLeavesKept: number;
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
  /** Probability an apex forks at a node, tried at each node past 0.55 of its axis (sympodial and dichotomous habits); 1 forks at the first. Range 0 .. 1. Default 0.1596. */
  forkProb: number;
  /** Leaf length (m). Default 0.45. */
  leafSize: number;
  /** Inflorescence Type. Default "none". */
  inflorescenceType: InflorescenceType;
  /** Inflorescence Position. Default "terminal". */
  inflPos: InflPos;
  /** Cauliflorous: the highest branch order that bears flowers along its old wood (0 the trunk alone; more, ramiflory). Range 0 .. 8. Default 0. */
  cauliflorousMaxOrder: number;
  /** Cauliflorous: flowers at each place on the old wood, side by side round the stem (a fascicle). Range 1 .. 12. Default 1. */
  cauliflorousCluster: number;
  /** Cauliflorous: the share of the old wood's nodes that flower; null = every other node at about a half. Range 0 .. 1. Default null. */
  cauliflorousNodeShare: number | null;
  /** Axillary: flowers in every leaf axil, whether or not a branch grew there; false = only at the nodes that bore a branch. Default false. */
  axillaryLeafNodes: boolean;
  /** Terminal Organ. Default "none". */
  terminalOrgan: TerminalOrgan;
  /** Growth dates (the plant's year, see PlantParams.d.ts VerdantGrowth). */
  bloomTime: number;
  floweringTime: number;
  ripeTime: number;
  fruitFallTime: number | null;
  leafOutTime: number;
  leafAutumnTime: number;
  leafFallTime: number;
  /** Shoots Die Down (Time of Year); null = never. Range 0 .. 1. Default null. */
  shootDieDownTime: number | null;
  /** Petal / Tepal Count. Range 3 .. 40. Default 5. */
  petalCount: number;
  /** Petal Length (m). Range 0.003 .. 0.35. Default 0.074. */
  petalLength: number;
  flowerVariants: number;
  petalJitter: number;
  /** Corolla Whorls (Double). Range 1 .. 4. Default 1. */
  corollaWhorls: number;
  /** Outer Whorl Angle off the flower's axis (0 upright, 90 flat, past 90 hanging: an iris's falls); null = from corollaCup. Range 0 .. 170. Default null. */
  outerWhorlAngleDeg: number | null;
  /** Inner Whorl Angle off the flower's axis (an iris's standards about 15); null = from corollaCup. Range 0 .. 170. Default null. */
  innerWhorlAngleDeg: number | null;
  /** Inner Whorl Length (× the outer's). Range 0.1 .. 2. Default 0.68. */
  innerWhorlLength: number;
  /** Inner Whorl Width (× the outer's). Range 0.2 .. 3. Default 1. */
  innerWhorlWidth: number;
  /** Inner Whorl Apex (Pointed↔Rounded); null = the petal apex. Range 0 .. 1. Default null. */
  innerWhorlApexShape: number | null;
  /** Albedo of the innermost whorl's tepals; null = the petal albedo. Range 0.01 .. 0.85 each channel. Default null. */
  innerWhorlAlbedo: HexColor | null;
  /** Corolla Fusion (Free ↔ Sympetalous). Range 0 .. 1. Default 0. */
  corollaFusion: number;
  /** Floral Symmetry. Default "actinomorphic". */
  floralSymmetry: FloralSymmetry;
  /** Spathe Wrap: the spathe's length as a share of spatheLength; above 0.08 a spathe (a large bract) stands at the stalk's top, below the flowers. Range 0 .. 1. Default 0. */
  spatheWrap: number;
  /** Spathes: bracts like it evenly round the stalk's top (a bougainvillea's 3). Range 1 .. 12. Default 1. */
  spatheCount: number;
  /** A spathe's length (m) at a spatheWrap of 1; null = 1.94 × the petal length, at least 8 cm. Range 0.005 .. 0.6. Default null. */
  spatheLength: number | null;
  /** A spathe's width over its length. Range 0.1 .. 1.5. Default 0.96. */
  spatheWidth: number;
  /** The angle (degrees) a spathe leans from the stalk's line; null = about 16. Range 0 .. 120. Default null. */
  spatheSpread: number | null;
  /** Albedo of the spathe, from its base; null = the petal albedo. Range 0.01 .. 0.85 each channel. Default null. */
  spatheAlbedo: HexColor | null;
  /** Albedo of the spathe's tip; null = the spathe albedo (white, when that is null too). Range 0.01 .. 0.85 each channel. Default null. */
  spatheTipAlbedo: HexColor | null;
  /** Albedo: petal. Measured, petals and other floral parts: white petals about 0.6 .. 0.85; a pigmented petal reflects its own colour up to that and absorbs the rest down to about 0.02. Range 0.01 .. 0.85 each channel. Default [0.85, 0.717, 0.76], "#eddce2". */
  petalAlbedo: HexColor;
  /** Albedo of the petal tips, the petal's colour running to it from the base; null = the petal albedo, a little paler at the tip. Measured, petals and other floral parts: white petals about 0.6 .. 0.85; a pigmented petal reflects its own colour up to that and absorbs the rest down to about 0.02. Range 0.01 .. 0.85 each channel. Default null. */
  petalTipAlbedo: HexColor | null;
  /** Peduncle length (m): a solitary flower's stalk is 0.55 of it; a strobilus ignores it; a capitulum's neck; an umbel's peduncle (rays 0.45 of it, at least 0.06 m); a raceme's, panicle's or tiered whorl's whole rachis. Default 0.16. */
  peduncleLen: number;
  /** A ground rosette's scape height (x leaf size); a water rosette's above the water (0: the flower floats on it); null = auto. Range 0 .. 5. Default null. */
  scapeHeightRatio: number | null;
  /** Scapes (flowering stems) of a ground rosette or tussock. Range 1 .. 80. null = auto. Default null. */
  scapeCount: number | null;
  /** A ground rosette's scape base radius (m). Range 0.0005 .. 0.08. Default 0.012. */
  scapeRadius: number;
  /**
   * Culm Leaves: stem leaves on each scape (a grass's culm), at nodes over its lower two thirds,
   * alternate, each a sheath round the culm most of the way to the next node and a blade arching
   * out from its top, in the leaves' summer albedo. 0 = a bare scape. Range 0 .. 6. Default 0.
   */
  culmLeaves: number;
  /**
   * A culm leaf's blade length, × the plant's leaf size; each higher one shorter, the top one (the
   * flag leaf) 0.6 of the lowest. Its width is leaf.laminaAspect × its length. Range 0.05 .. 1.5. Default 0.4.
   */
  culmLeafLength: number;
  /** Peduncle Gravitropism at 1 g. Range -1 .. 1. Default 0.45. */
  peduncleGrav: number;
  /** Peduncle Bend: how far (degrees) a lone flower's, capitulum's or umbel's peduncle turns its head off the stalk's line, down toward gravity (90 level); null = none. Range 0 .. 180. Default null. */
  peduncleBend: number | null;
  /** Tiers along the Rachis. Range 1 .. 48. A tiered whorl's and a panicle's tiers along the rachis; a raceme has 2 x this many florets, at least 4; the other layouts do not read it. Default 4. */
  whorlTiers: number;
  /** The rachis's radius at its base (m), tapering to 0.45 of it at the tip; null = from the layout (a tiered whorl's 2.8 cm). Range 0.0003 .. 0.05. Default null. */
  rachisRadius: number | null;
  /** A raceme's flowers at each node: 1 alternate, on the golden angle; more, in whorls of this many (an arrowhead's 3). Range 1 .. 24. Default 1. */
  flowersPerWhorl: number;
  /** How long (years) a raceme's, a flowering spike's or a cyme's flowering runs, base to tip (a cyme's first flower to its youngest): each flower opens and fruits later by its place times this; 0 = together. Range 0 .. 0.4. Default 0. */
  acropetalYears: number;
  /** A cyme's branching: dichasial, two laterals under each flower; scorpioid, one on alternate sides, coiled at its tip. Default 'dichasial'. */
  cymeForm: CymeForm;
  /** A cyme's flowers; a dichasium's are 1, 3, 7, 15, 31 or 63 (the nearest is drawn). Range 1 .. 63. Default 7. */
  cymeFlowers: number;
  /** Flowers / Branches / Rays per Tier. Range 1 .. 200. A tiered whorl's units in each whorl; a panicle's side branches in a tier, fewer toward the tip (to a quarter), at least 2; an umbel's rays; a raceme does not read it. Default 6. */
  unitsPerTier: number;
  /** Flowers in the cluster at each side branch's tip (panicle) or spoke's tip (umbel). Range 1 .. 60. Default 1. */
  panicleClusterSize: number;
  /** An umbel's ray length (m); null = 0.45 × peduncleLen, at least 0.06. Range 0.003 .. 0.5. Default null. */
  umbelRayLength: number | null;
  /** The angle (degrees) an umbel's outermost rays stand from its peduncle, the rays spread evenly within it, each umbellet facing along its ray; null = every ray at about 57 degrees, in a ring. Range 5 .. 175. Default null. */
  umbelRaySpread: number | null;
  /** A compound umbel's secondary rays (m), drawn as stalks; null = 1.5 × petal length, at least 6 mm, not drawn. Range 0.001 .. 0.2. Default null. */
  umbelletRayLength: number | null;
  /** A spike's length (m): the part of its axis that bears florets. Range 0.005 .. 0.6. Default 0.08. */
  spikeLength: number;
  /** A spike's radius at its widest, florets included (m). Range 0.001 .. 0.06. Default 0.008. */
  spikeRadius: number;
  /** A spike's florets per metre of its length (4 to 600 are drawn). Range 20 .. 3000. Default 400. */
  spikeFloretsPerM: number;
  /** A flowering spike's flowers, each opening in its place, spread over its florets (no more than them); null = its florets, at most 60. Range 1 .. 600. Default null. */
  spikeFlowerCount: number | null;
  /** How far a spike narrows toward its tip (0 a cylinder, 1 to a point). Range 0 .. 1. Default 0.3. */
  spikeTaper: number;
  /** What a spike's florets are. scale, spikelet, flower. Default "spikelet". */
  spikeFloret: SpikeFloret;
  /** Ranks the florets of a spike stand in (2 a wheat ear's, 6 a six-row barley's). Range 1 .. 12. null = a spiral. Default null. */
  spikeRows: number | null;
  /** The awn (bristle) at each floret's tip (m); 0 = awnless. Range 0 .. 0.25. Default 0. */
  spikeAwnLength: number;
  /** Fruit Structure. Default "simple". */
  fruitAggregation: FruitAggregation;
  /** Fruit Radius (m). Range 0.0003 .. 0.32. Default 0.045. */
  fruitScale: number;
  /** Fruit Elongation (L/W). Range 0.45 .. 16. Default 1.1. */
  fruitElongation: number;
  fruitDensity: number;
  fruitSet: number;
  /** Pedicel Abscission Zone: where along its stalk (pedicel) a flower that sets no fruit falls, as a share of the stalk's length from its base; the stalk past it falls with the flower, the stub before it stays, closed. 0: the whole stalk falls with the flower (apple, citrus); a jointed pedicel (tomato and other Solanaceae) about 0.5; 1: the whole stalk stays, closed. Range 0 .. 1. Default 0. */
  pedicelAbscission: number;
  fruitVariants: number;
  fruitAsymmetry: number;
  woodRoughness: number;
  leafRoughness: number;
  /** Leaf Transmittance, as a multiple of the leaf's albedo at the season: in the visible a leaf passes light of much the same colour as it reflects. Measured: thin mesophytic leaves about 0.5 .. 0.9, leathery or succulent 0.1 .. 0.3, needles 0. Range 0 .. 1. Default 0.6. */
  leafTransmittanceRatio: number;
  leafTwoSided: boolean;
  /** Leaf Transmittance, given: the share of light through a leaf in each primary; null = the leaf's albedo at the season times leafTransmittanceRatio. Measured: a green leaf passes about 0.05 .. 0.15 of green light and under 0.05 of red and blue. Range 0 .. 0.5 each channel. Default null (the core's own). */
  leafTransmittance: HexColor | null;
  reproRoughness: number;
  /** Flower & Fruit Transmittance: the share of light through petals and thin fruit skin in each primary. Measured: white petals about 0.2 .. 0.4, pigmented ones their own colour at up to that; cones and thick fruit 0. Range 0 .. 0.6 each channel. Default [0.26, 0.206, 0.144], "#8b7d6a". */
  reproTransmittance: HexColor;
  leafPubescence: number;
  /** Leaf hair length (m) drawn close up, leafPubescence their cover (0: the sheen alone). Range 0 .. 0.006. Default 0. */
  leafHairLength: number;
  leafGlaucousness: number;
  leafCuticleGloss: number;
  /** Leaf Venation: the veins drawn into the leaves material's texture, in a blade's uv. none: no texture; pinnate: a midrib and leafVeinPairs secondaries a side (most broadleaves; a palmately lobed leaf's lobes each have their own); parallel: leafVeinPairs veins a side along the blade (grasses, most monocots); dichotomous: no midrib, veins forking in two from the base, leafVeinPairs a side by the end (ginkgo). Default none. */
  leafVenation: LeafVenation;
  /** Leaf Vein Pairs: secondary veins a side (pinnate), or parallel veins a side. Measured: apple and cherry about 8 .. 12, beech 7 .. 10, hornbeam 10 .. 15, banana 60 .. 100; grass blades 5 .. 15 a side. Range 1 .. 100. Default 8. */
  leafVeinPairs: number;
  /** Leaf Vein Angle (deg): a secondary's angle from the midrib where it leaves it, on a blade leafAspect wide. Measured: about 35 .. 60; banana 80. Range 10 .. 89. Default 45. */
  leafVeinAngle: number;
  /** Leaf Vein Relief: how deep the veins lie in grooves on the upper face (ridges beneath): 0 flat, 1 a wall sloping at about 40 deg. Range 0 .. 1. Default 0.5. */
  leafVeinRelief: number;
  /** Leaf Vein Shade: the share of the light through the lamina a vein holds back (the midrib all of it, secondaries 0.75, the net 0.45). Range 0 .. 1. Default 0.5. */
  leafVeinShade: number;
  /** Leaf Vein Net: how strongly the fine net of veins between the secondaries shows, 0 none. Range 0 .. 1. Default 0.5. */
  leafVeinNet: number;
  /** Leaf Sori: a fern's spore clusters beneath, drawn into the veins' texture (with leafVenation pinnate) on each secondary: raised in its relief, holding back the light through the lamina. none; dots: one round sorus a secondary (Dryopteris, Polypodium); lines: along each secondary (Asplenium, hart's-tongue). Default "none". */
  leafSori: LeafSori;
  /** Leaf Sorus Size: a dot's radius or a line's half-width (x the lamina's length). Measured: Dryopteris about 0.03 on a pinnule; hart's-tongue about 0.002. Range 0.001 .. 0.1. Default 0.03. */
  leafSoriSize: number;
  /** Leaf Sori From: where across the blade (0 midrib .. 1 margin) a dot sits or a line starts, on its secondary. Range 0 .. 1. Default 0.3. */
  leafSoriFrom: number;
  /** Leaf Sori To: where across the blade a line ends (lines). Measured: hart's-tongue 0.6 .. 0.8. Range 0 .. 1. Default 0.7. */
  leafSoriTo: number;
  /** Albedo: the sori on the frond's underside. Range 0.01 .. 0.4 each channel. Default [0.10, 0.05, 0.02], "#593f27". */
  leafSoriAlbedo: HexColor;
  /** Leaf Pigment Spread: how far one leaf's chlorophyll differs from the plant's mean (1 about the spread within one crown). Range 0 .. 1. Default 0. */
  leafPigmentSpread: number;
  /** Leaf Albedo Spread: how far one leaf's brightness differs from the mean (its albedo times 1 ± half this). Range 0 .. 0.5. Default 0. */
  leafAlbedoSpread: number;
  /** Leaf Shade Pigment: the share of a leaf's pigment set by its light rather than by chance. Range 0 .. 1. Default 0. */
  leafShadePigment: number;
  reproBloom: number;
  /** Fruit and flower pubescence: hairs' cover, a sheen in their colour. Range 0 .. 1. Default 0. */
  reproPubescence: number;
  /** Fruit and flower hair length (m) drawn close up (0: the sheen alone). Range 0 .. 0.006. Default 0. */
  reproHairLength: number;
  /** Fruit and flower hair albedo (sRGB hex of the linear albedo); null: silvery. */
  reproHairAlbedo: string | null;
  reproCuticleGloss: number;
  /** Widest Point (Ovoid ↔ Obovoid). Range 0.18 .. 0.82. Default 0.5. */
  fruitPeak: number;
  /** Fruit Distal Taper. Range 0 .. 0.95. Default 0.1. */
  fruitTaper: number;
  /** Polar Cavities (Stalk Cavity & Apical Basin). Range 0 .. 0.45. Default 0. */
  fruitPolarIndent: number;
  /** Fruit Rib Count. Range 0 .. 16. Default 0. */
  fruitRibCount: number;
  /** Fruit Rib Depth. Range 0 .. 0.45. Default 0. */
  fruitRibDepth: number;
  /** Fruit Flatness. Range 0 .. 0.8. Default 0. */
  fruitFlatness: number;
  /** Torulose Bulges (Seed Locules, Loment). Range 0 .. 0.35. Default 0. */
  fruitLoment: number;
  /** Fruit Carriage at 1 g (− Erect / + Pendent). Range -1 .. 1. Default 0.5. */
  fruitGrav: number;
  /** Fruit Curvature. Range 0 .. 1. Default 0. */
  fruitCurve: number;
  /** Wings per Fruit (a Samara's: 1 an ash's, 2 a maple's pair, 3 a birch-like ring). Range 0 .. 5. Default 0. */
  fruitWingCount: number;
  /** Wing Length (in fruit lengths, from the fruit's base). Range 0.3 .. 6. Default 1.5. */
  fruitWingLength: number;
  /** Wing Width (in wing lengths). Range 0.05 .. 1.2. Default 0.3. */
  fruitWingWidth: number;
  /** Wing Lean off the Fruit's Axis. Range 0 .. 90. Default 0. */
  fruitWingSpreadDeg: number;
  /** Short wings beside the long, all evenly round the fruit, at most 5 in all (a dipterocarp's 2). Range 0 .. 4. Default 0. */
  fruitShortWings: number;
  /** A short wing's length over a long one's. Range 0.05 .. 1. Default 0.25. */
  fruitShortWingRatio: number;
  /** Cupule (the share of the fruit a cup covers from its base: an acorn's cup, a husk, a burr). Range 0 .. 1. Default 0. */
  fruitCupuleCover: number;
  /** Cupule Spines (0 a smooth cup .. 1 a chestnut's burr). Range 0 .. 1. Default 0. */
  fruitCupuleSpines: number;
  /** The calyx stays under the fruit as it ripens (a rose hip's, a tomato's); false: it falls with the petals (a lotus's sepals). Default true. */
  fruitCalyxPersists: boolean;
  /** Calyx Sepals: the persistent calyx as a star of this many sepals laid over the fruit's shoulder (a tomato's 5 or 6, a persimmon's 4, a strawberry's 5 with as many epicalyx lobes between); 0 = a lens. Range 0 .. 12. Default 0. */
  fruitCalyxSepals: number;
  /** A calyx sepal's length over the fruit's radius. Range 0.1 .. 0.95. Default 0.6. */
  fruitCalyxSepalLength: number;
  /** A calyx sepal's width over its length (a tomato's narrow 0.2 .. a persimmon's 0.8). Range 0.05 .. 1. Default 0.3. */
  fruitCalyxSepalWidth: number;
  /** Distal truncation: the share of the outline cut from the fruit's far end, leaving a flat face (0 closed to a point; a lotus's obconic receptacle about 0.2). Range 0 .. 0.6. Default 0. */
  fruitTruncation: number;
  /** Ripe Nod: how far the fruit tilts off its stalk's line as it ripens, from none when its colour breaks to this when ripe (a lotus's drying receptacle bends over; 0 stays upright). Range 0 .. 150. Default 0. */
  fruitRipeNodDeg: number;
  /** Size at Set: the fruit's size as it sets, a share of its full size (0 grows from nothing; a lotus's receptacle is already about a third of its width in the open flower). Range 0 .. 0.9. Default 0. */
  fruitSizeAtSet: number;
  /** Fallen Fruit (Years on the Ground): how long a fallen fruit lies under the plant before it has rotted, been eaten or sprouted; 0 none. Range 0 .. 10. Default 0. */
  fruitGroundYears: number;
  /** Fruit Water Content: water as a share of a ripe fruit's fresh mass; a dead plant's fruit dries to the rest, shrinking with it (tomato 0.945, apple 0.86, a pod or nut 0.05 .. 0.15). Range 0 .. 0.98. Default 0.85. */
  fruitWaterContent: number;
  /** Seeds set in the flat face a distal truncation leaves, on the golden angle (a lotus's receptacle holds about 10 .. 30); 0 = none. Range 0 .. 60. Default 0. */
  fruitFaceSeeds: number;
  /** A face seed's radius across (m) on a full-size fruit; it is a little longer along the axis. Range 0.001 .. 0.05. Default 0.005. */
  fruitFaceSeedRadius: number;
  /** How deep the face seeds sit in their pits: 0 standing on the face, 1 sunk level with it. Range 0 .. 1. Default 0.6. */
  fruitFaceSeedSink: number;
  /** Blush: a second colour on the fruit's sunny side, coming as it ripens: the share of a fully lit fruit's skin it covers. Range 0 .. 1. Default 0. */
  fruitBlush: number;
  /** Albedo: the blush. Range 0.01 .. 0.8 each channel. Default [0.3, 0.02, 0.025], "#95272c". */
  fruitBlushAlbedo: HexColor;
  /** Blush Streaks: how much the blush is broken into streaks along the stripes. Range 0 .. 1. Default 0. */
  fruitBlushStreaks: number;
  /** Stripes: bands or streaks from stalk to tip, round the fruit; 0 = none. Range 0 .. 60. Default 0. */
  fruitStripeCount: number;
  /** How much darker the stripes are than the skin's own colour. Range 0 .. 1. Default 0. */
  fruitStripeContrast: number;
  /** Lenticels (or speckles): mean distance between the dots (m); 0 = none. Range 0 .. 0.02. Default 0. */
  fruitLenticelSpacing: number;
  /** A lenticel's radius over that spacing. Range 0.03 .. 0.45. Default 0.12. */
  fruitLenticelRadius: number;
  /** Albedo: the lenticels. Range 0.01 .. 0.8 each channel. Default [0.5, 0.42, 0.24], "#bcad86". */
  fruitLenticelAlbedo: HexColor;
  /** Oil Glands: mean distance between the oil glands pitting a citrus peel (m); 0 = none. Range 0 .. 0.005. Default 0. */
  fruitOilGlandSpacing: number;
  /** Russet: the share of the skin covered by brown cork, from the stalk end out. Range 0 .. 1. Default 0. */
  fruitRusset: number;
  /** Albedo: the russet. Range 0.01 .. 0.8 each channel. Default [0.24, 0.13, 0.05], "#86653f". */
  fruitRussetAlbedo: HexColor;
  /** Netting: mean size of the cells of a muskmelon's raised net (m); 0 = none. Range 0 .. 0.03. Default 0. */
  fruitNettingSpacing: number;
  /** Albedo: the netting. Range 0.01 .. 0.8 each channel. Default [0.42, 0.37, 0.25], "#ada489". */
  fruitNettingAlbedo: HexColor;
  /** Petal Veins: coloured veins (nectar guides) fanning from the base across a petal; 0 = none. Range 0 .. 30. Default 0. */
  petalVeins: number;
  /** How far along the petal the veins run. Range 0.05 .. 1. Default 0.6. */
  petalVeinReach: number;
  /** Albedo: the veins. Range 0.01 .. 0.85 each channel. Default [0.3, 0.05, 0.2], "#953f7c". */
  petalVeinAlbedo: HexColor;
  /** Petal Eye: the throat colour toward a petal's base, as far as this share of its length; 0 = none. Range 0 .. 0.9. Default 0. */
  petalEyeReach: number;
  /** Albedo: the eye. Range 0.01 .. 0.85 each channel. Default [0.85, 0.6, 0.03], "#edcb30". */
  petalEyeAlbedo: HexColor;
  /** Petal Spots: dots over a petal's lower part; 0 = none. Range 0 .. 80. Default 0. */
  petalSpots: number;
  /** How far along the petal the spots reach. Range 0.05 .. 1. Default 0.5. */
  petalSpotReach: number;
  /** Albedo: the spots. Range 0.01 .. 0.85 each channel. Default [0.12, 0.02, 0.04], "#612738". */
  petalSpotAlbedo: HexColor;
  /** Petal Edge Translucency: how much more light a petal's margin and tip pass than its middle. Range 0 .. 1. Default 0. */
  petalEdgeTranslucency: number;
  /** Beak: a slender stalk from the fruit's tip to its pappus (m, on a full-size fruit; 0 none). Range 0 .. 0.1. Default 0. */
  fruitBeakLength: number;
  /** Pappus: a parasol of bristles at the fruit's tip, each this long (m; 0 none). Range 0 .. 0.1. Default 0. */
  fruitPappusLength: number;
  /** How far (degrees) the pappus bristles spread from the fruit's axis. Range 5 .. 120. Default 75. */
  fruitPappusSpreadDeg: number;
  /** Albedo: pappus. Range 0.02 .. 0.85 each channel. Default [0.8, 0.8, 0.78], "#e7e7e5". */
  fruitPappusAlbedo: HexColor;
  /** Valves: a dehiscent fruit splits into this many when ripe and stays open till it falls; 0 (or 1) stays closed. Range 0 .. 6. Default 0. */
  fruitValves: number;
  /** How far (degrees) an open fruit's valves turn back from its axis. Range 5 .. 170. Default 60. */
  fruitValveOpenDeg: number;
  /** Seeds an open fruit bares (a pod's in a row, a capsule's round its axis). Range 0 .. 40. Default 0. */
  fruitSeedCount: number;
  /** A bared seed's radius (m, in a full-size fruit). Range 0.0003 .. 0.05. Default 0.004. */
  fruitSeedRadius: number;
  /** Albedo: seed (the bared seeds, or a cotton boll's lint). Range 0.02 .. 0.85 each channel. Default [0.2, 0.1, 0.04], "#7c5938". */
  fruitSeedAlbedo: HexColor;
  /** Albedo: fruit immature. Measured, green tissue (leaf spectra over the sRGB primaries; the ColorChecker foliage patch is [0.095, 0.15, 0.056]): green about 0.05 .. 0.15, pale young growth up to 0.2; chlorophyll absorbs much of the red and blue, not all. When green is its largest channel: red 0.45 .. 0.9 and blue 0.2 .. 0.8 of the green. Range 0.01 .. 0.2 each channel. Default [0.09, 0.2, 0.04], "#557c38". */
  fruitImmatureAlbedo: HexColor;
  /** Albedo: fruit mature. Measured, ripe fruit skin: about 0.02 .. 0.7 by pigment (a red apple about 0.3 of red light, a lemon about 0.7 of red and green). Range 0.01 .. 0.8 each channel. Default [0.716, 0.019, 0.019], "#dc2626". */
  fruitMatureAlbedo: HexColor;
  /** Albedo: bract. Measured, petals and other floral parts: white petals about 0.6 .. 0.85; a pigmented petal reflects its own colour up to that and absorbs the rest down to about 0.02. Range 0.01 .. 0.85 each channel. Default [0.107, 0.01, 0.027], "#5c192e". */
  bractAlbedo: HexColor;
  /** Underground Storage Organ: a taproot, or stolons each ending in a tuber. Default "none". */
  subterranean: Subterranean;
  /**
   * Taproot Shoulder: the share of a Taproot's length standing above the soil, the rosette's
   * leaves rising from its top (a beetroot's or a globe radish's shoulder, a bulbing onion's
   * upper half). 0 = all of it below. Range 0 .. 0.8. Default 0.
   */
  taprootExposed: number;
  /** Stolons bearing a tuber, on the whole plant, shared round its stems. Range 1 .. 40. Default 8. */
  /** Pollen Structures: none or catkins (a pollen cone is a short stiff one). Default "none". */
  staminateLayout: StaminateLayout;
  /** Catkins at the Shoot's Tip, or One a Node. Default "terminal". */
  staminatePosition: StaminatePosition;
  /** Catkins a Shoot. Range 1 .. 24. Default 2. */
  staminateCount: number;
  /** Shoots Bearing Catkins. Range 0 .. 1. Default 0.6. */
  staminateShootShare: number;
  /** Catkin Length (m); a cycad's cone 0.3 .. 0.6. Range 0.004 .. 0.8. Default 0.05. */
  staminateLength: number;
  /** Catkin Radius (m). Range 0.0008 .. 0.2. Default 0.004. */
  staminateRadius: number;
  /** A bare stalk under each catkin or pollen cone (m); 0 = stalkless. Range 0 .. 0.3. Default 0. */
  staminateStalkLength: number;
  /** Catkin Hang (0 stands, 1 plumb). Range 0 .. 1. Default 1. */
  staminatePendulous: number;
  /** How far a terminal catkin's bud points off its shoot's line (degrees), the catkin standing that far out from the tip; null = 34. Range 0 .. 90. Default null. */
  staminateTipLean: number | null;
  /** Its albedo in flower. Measured, petals and other floral parts: white petals about 0.6 .. 0.85; a pigmented petal reflects its own colour up to that and absorbs the rest down to about 0.02. Range 0.01 .. 0.85 each channel. Default [0.584, 0.456, 0.098], "#c9b458". */
  staminateAlbedo: HexColor;
  /** Catkins Out (Year). Range 0 .. 1. Default 0.12. */
  staminateBloomTime: number;
  /** Catkins Shed (Year). Range 0 .. 1.5. Default 0.24. */
  staminateShedTime: number;
  tuberCount: number;
  /** A tuber stolon's run from its stem's base (m). Range 0.02 .. 0.6. Default 0.12. */
  tuberStolonLength: number;
  /** The depth a tuber stolon levels off at (m) at 1 g. Range 0.02 .. 0.4. Default 0.08. */
  tuberDepth: number;
  /** The largest tuber's length at maturity (m). Range 0.01 .. 0.3. Default 0.08. */
  tuberLength: number;
  /** A tuber's length / width. Range 0.6 .. 4. Default 1.3. */
  tuberElongation: number;
  /** When tubers start to swell (fraction of the time to maturity). Range 0 .. 0.95. Default 0.4. */
  tuberInitiation: number;
  /** Albedo: the tuber's skin (periderm). The stolons take roots.velamenAlbedo. Measured, roots, tubers and runners: about 0.1 .. 0.6 (velamen whitish when dry). Range 0.02 .. 0.7 each channel. Default [0.578, 0.392, 0.138], "#c8a868". */
  tuberAlbedo: HexColor;
  /** Entry k overrides any key for order k and above, e.g. [null, {"phyllo": "distichous", "gravTrop": 0}]. Default []. */
  perOrder: (OrderOverride | null)[];
  /** Max Axes (Safety Cap): rounded, at least 1, no upper limit in the core. Range 20 .. 400000. Default 240. */
  maxBranches: number;
  /** Axes Thinned Evenly at the Cap: the axes grow an order at a time; true: the first order that would pass maxBranches is thinned at random, evenly over the whole plant, to what fits; false: its axes grow in the order their parents grew until the cap (a tree's lowest limbs' shoots first, the upper crown's none). Default false. */
  axesThinnedEvenly: boolean;
  /** Shared Templates Across Seeds: instanced shapes from the settings, not the seed. Default false. */
  /** Twig Clusters: Max Size (of the main axis; 0 = off). Default 0. */
  clusterSizeRatio: number;
  /** Twig Clusters: Templates. Default 32. */
  clusterTemplates: number;
  /** Twig Clusters: Age Step. Default 0.1. */
  clusterAgeStep: number;
  /** Flowers and fruit as instances with timelines. Default true. */
  /** Whorl Count (Whorled): buds a node. Measured: Galium 4 .. 9; Hippuris 6 .. 12; horsetail 10 .. 20 (to 40); Casuarina 6 .. 20. Range 2 .. 40. Default 4. */
  whorlCount: number;
  /** Whorl Twist (Whorled): the turn (degrees) between successive whorls. null: 180 / whorlCount, each member over a gap of the whorl below. Range 0 .. 180. null: derived (auto). Default null. */
  whorlTwist: number | null;
  /** Pair Twist (Decussate). Range 0 .. 180. Default 90. */
  pairTwist: number;
  /** Juvenile Nodes (heteroblasty): an axis's first this many nodes are juvenile, set by juvenilePhyllo and bearing the juvenile leaf (juvenileSizeRatio, juvenileLaminaAspect, juvenilePetioleRatio, juvenileLaminaBaseShape, juvenileAlbedo); above them phyllo and the adult leaf. 0 none. Measured: sunflower 2 .. 5 opposite pairs below the spiral; hemp 3 .. 8 decussate pairs below alternate; Eucalyptus globulus 20 .. 60 juvenile nodes. Range 0 .. 200. Default 0. */
  juvenileNodeCount: number;
  /** Juvenile Phyllotaxis: the juvenile nodes' (juvenileNodeCount). Default "decussate". */
  juvenilePhyllo: Phyllo;
  /** Stem Corners (this order's): as stemCorners, for this order's stems (a horsetail's 4-angled branches on its ribbed stem). Under 3: round. Range 0 .. 8. null: stemCorners. Default null. */
  orderStemCorners: number | null;
  /** Random spread (degrees) of each rank's azimuth: a distichous leaf's, a decussate pair's (its two buds stay opposite). Default 11.459155902616464. */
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
  /** Nutation Imprint (°/m, negative = auto). Range -1 .. 120. Default -1. */
  nutationDegPerM: number;
  /** Flexuous Axis (Zig-Zag at Nodes). Range 0 .. 40. Default 0. */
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
  /** Lamina Sag at 1 g: a blade's or rachis's bend toward gravity per metre of its length, whatever the stem's stiffness. null: the bearing order's sag. Range 0 .. 2. null: derived (auto). Default null. */
  laminaSag: number | null;
  /** Leaf Droop at 1 g: an axis's leaves (a node's, a spur's, a young shoot's stand-ins) turned toward gravity by up to this, not past plumb; not on ribbed stems, nor a rosette's (rosetteOuterDeg, crownDroopDeg). Range 0 .. 120. Default 0. */
  leafDroopDeg: number;
  /** Leaf Angle Jitter: each of an axis's leaves pitched up or down at random by up to this; not a rosette's. Range 0 .. 45. Default 0. */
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
  /**
   * Stem Radius Floor (pachycaul): no node of this order is thinner than this fraction of
   * orders[0].radiusScaleM, from the shoot's first year on, so forks barely taper; the tip node
   * still tapers (tipTaper01), so a stout stem ends abruptly. Under leaf-area pipes the wood below
   * keeps the radius its leaves give it. 0: off (the pipe model alone). Range 0 .. 0.6. Default 0.
   */
  minRadiusFraction: number;
  /** Junction Weld (Shading Blend). Range 0 .. 3. Default 1. */
  junctionBlend: number;
  /** Branch Collar Swelling. Range 0 .. 1. Default 0. */
  branchCollar: number;
  /** Knots where branches were shed (x the shed branch's base radius; 0 = none). Default 0. */
  knotSize: number;
  /** Years a shaded-out branch stands as dead wood per cm of its base diameter (0 = falls at death). Default 0. */
  deadBranchYears: number;
  /** Branch Bark Ridge: the raised, darker ridge of bark in a branch's crotch, round its upper side and down its flanks; its height, 1 an eighth of the branch's base radius. 0 = none. Range 0 .. 1. Default 0. */
  branchBarkRidge: number;
  /** Collar Wrinkles: the bark of a branch's collar folded in rings round its base; their depth, 1 a fortieth of the branch's base radius. 0 = none. Range 0 .. 1. Default 0. */
  collarWrinkles: number;
  /** Winter bud length at a shoot tip, m (an axil's 0.75 of it; 0 = none). Default 0. */
  budLength: number;
  /** Bud width x its length. Range 0.1 .. 1.2. Default 0.5. */
  budWidth: number;
  /** Bud angle to the stem, degrees. Range 0 .. 80. Default 35. */
  budAngle: number;
  /** Bud scale albedo (sRGB hex of the linear albedo). */
  budAlbedo: string;
  /** Leaf scar width x the stem's diameter (0 = none). Range 0 .. 1. Default 0. */
  leafScar: number;
  /** Leaf scar albedo (sRGB hex of the linear albedo). */
  leafScarAlbedo: string;
  /** Burls per metre of trunk and main limbs. Default 0. */
  burlDensity: number;
  /** Burl size (x the stem's radius). Default 0.45. */
  burlSize: number;
  /** Branch scars where branches were shed: the eye's half height (x the shed branch's base radius; 0 = none). Range 0 .. 2. Default 0. */
  branchScarSize: number;
  /** Branch scar width: the eye's width over its height. Range 0.5 .. 4. Default 1.5. */
  branchScarWidth: number;
  /** Branch scar chevron: each arm's reach round the stem (x the eye's half width; 0 = none). Range 0 .. 4. Default 0. */
  branchScarChevron: number;
  /** Branch scar chevron droop: the arms' fall below the horizontal (degrees). Range 0 .. 70. Default 30. */
  branchScarChevronDroop: number;
  /** Albedo: branch scars (the eye and its chevron, at their darkest). Measured, dark bark and scar tissue: about 0.02 .. 0.1. Range 0.01 .. 0.3 each channel. Default [0.035, 0.032, 0.03], "#353230". */
  branchScarAlbedo: HexColor;
  /** Constriction at Articulations (Ribbed / Cladode). Range 0 .. 0.8. Default 0.42. */
  jointConstriction: number;
  /** Radius Smoothing at Junctions. Range 0 .. 4. Default 1. */
  radiusSmoothing: number;
  /** Stem Stiffness E (Wind Sway). Range 0.2 .. 20. Default 8. */
  stemModulusGPa: number;
  /** Wind Speed at Wind 1. Range 1 .. 20. Default 6. */
  windRefSpeed: number;
  /** Tip radius as a fraction of trunkRadius. null: derived (auto). Default null. */
  tipRadiusFraction: number | null;
  /** Gravitropism Onset (Elbow): the arc length (m) from the axis's base over which gravitropism eases in; 0 = in full from the base. Range 0 .. 2. Default 0. */
  gravTropOnset: number;
  /** Pinna Length (of Frond; left = auto). Range 0 .. 0.5. null: derived (auto). Default null. */
  pinnaLengthFrac: number | null;
  /**
   * Where along the blade (0 base .. 1 tip) a frond's longest pinnae stand: its outline
   * sin(π u^e) with u^e = 0.5 here, shorter pinnae below and above (0.45: a lanceolate fern
   * frond's). null = about 0.34 (e = 0.65). Range 0.15 .. 0.8. Default null.
   */
  pinnaPeak: number | null;
  /** Terminal Leaflet (Imparipinnate). Default false. */
  pinnaTerminal: boolean;
  /** Pinna Angle to Rachis. Range 10 .. 90. Default 59.8. */
  pinnaAngleDeg: number;
  /** Pinna Sweep toward Apex. Range 0 .. 60. Default 0. */
  pinnaApexSweepDeg: number;
  /** Pinna Droop below Frond. Range -40 .. 70. Default 0. */
  pinnaDroopDeg: number;
  /** Interjected Leaflets (of the Envelope; 0 = none). Range 0 .. 0.6. Default 0. */
  interjectedLeafletRatio: number;
  /** Circinate Vernation (Crozier Coil, Young Fronds). Range 0 .. 14. Default 0. */
  circinateCoil: number;
  /** Rachis / Stipe Radius (of Frond). Range 0.001 .. 0.02. Default 0.008. */
  rachisRadiusFrac: number;
  /** Rachis Tip: the rachis's radius at the frond's tip, of its radius where the blade begins (it tapers between); 0 closes it to a point. A fern's rachis thins to the last pinna's midrib, a fraction of a millimetre. Range 0 .. 1. Default 0.35. */
  rachisTipRatio: number;
  /** Rachilla Radius (of Frond): a twice-pinnate leaf's secondary stalks, each pinna's own rachis carrying its pinnules, tapering to half at its last pinnules. 0: none drawn. Measured: jacaranda about 0.0012, tree fern 0.0008, carrot 0.002, acacia 0.003. Range 0 .. 0.01. Default 0. */
  rachillaRadiusFrac: number;
  /** Rosette: Emerging Leaves (Inner). Range 0 .. 0.6. Default 0. */
  rosetteYoungFraction: number;
  /** Rosette: Marcescent (Dead, Retained) Leaves. Range 0 .. 0.6. Default 0. */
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
  /** Stolons (runners) from a basal rosette, each rooting a daughter rosette (0..12). Default 0. */
  stolonCount: number;
  /** A stolon's run to its daughter rosette (m). Default 0.5. */
  stolonLength: number;
  /** The first stolon's emergence (fraction of the time to maturity). Default 0.3. */
  stolonEmergence: number;
  /** Between successive stolons (fraction of the time to maturity). Default 0.1. */
  stolonInterval: number;
  /** A stolon's radius (m). Default 0.002. */
  stolonRadius: number;
  /** A stolon's albedo. Measured, roots, tubers and runners: about 0.1 .. 0.6 (velamen whitish when dry). Range 0.02 .. 0.7 each channel. Default [0.323, 0.102, 0.058], "#9a5a44". */
  stolonAlbedo: HexColor;
  /** Rhizome Length (m, at maturity): a basal rosette's short stem, the stock or rhizome its leaves rise from (a fern's, an iris's, a primrose's), a tube in the bark's colour from just under the soil line, its leaf bases set into its round tip and rhizomeLeafSpan of its length back from there, the youngest at its apex. 0: none, the leaves on the ground round the plant's base. Range 0 .. 1. Default 0. */
  rhizomeLength: number;
  /** Rhizome Radius (m, at maturity), its old leaf bases included. Range 0.002 .. 0.2. Default 0.015. */
  rhizomeRadius: number;
  /** Rhizome Lean (degrees from upright): 0 an erect stock, 90 a rhizome creeping along the ground, half sunk in it. Range 0 .. 90. Default 0. */
  rhizomeLeanDeg: number;
  /** Rhizome Leaf Span: the share of the rhizome's length, back from its tip, its leaf bases are spread over. Range 0 .. 1. Default 0.3. */
  rhizomeLeafSpan: number;
  /** Albedo: senescent. Measured, dead and dry tissue (straw, dead leaves, old wood): about 0.1 .. 0.5, palest in straw. Range 0.02 .. 0.6 each channel. Default [0.254, 0.147, 0.047], "#8a6b3d". */
  senescentAlbedo: HexColor;
  /** Albedo: stipe. Measured, dead and dry tissue (straw, dead leaves, old wood): about 0.1 .. 0.5, palest in straw. Range 0.02 .. 0.6 each channel. Default [0.147, 0.102, 0.042], "#6b5a3a". */
  stipeAlbedo: HexColor;
  /** Shoots per Breaking Bud (Complement). Range 1 .. 9. Default 1. */
  branchComplement: number;
  /** Complement Spread. Range 0 .. 180. Default 60. */
  complementSpreadDeg: number;
  /** Distichous Ranks Plane. Default "random". */
  distichousPlane: DistichousPlane;
  /** Lateral Length Taper to Tip: in full at acrotony 0 (1 = conical), about a fifth at 0.82, none at 1. Range 0 .. 1.05. Default 0.6. */
  lateralLengthTaper: number;
  /** Ruffle Waves Along the Blade. Range 1 .. 40. null: 3.5 (a peltate pad: 9 round its rim). A blade has 8 rows a wave and at most 192: past 24 waves the ruffle is drawn coarser. Default null. */
  marginRuffleCycles: number | null;
  /** Blistered (bullate, savoyed) lamina: domes raised between the veins, each up to 0.12 x the blade's half-width high at 1 (0: flat; a savoy cabbage's, a spinach's, a chard's). Range 0 .. 1. Default 0. */
  bladeBullate: number;
  /** Blisters Along the Blade: rows of domes from its base to its tip. Range 2 .. 30. Default 8. */
  bullaeAlong: number;
  /** Blisters Across: domes between the midrib and each margin. Range 1 .. 5. Default 2. */
  bullaeAcross: number;
  /** Margin Teeth Count (null = 10). Range 2 .. 60. null: derived (auto). Default null. */
  marginTeeth: number | null;
  /** Lamina Apex (0 Acute .. 1 Blunt). Range 0 .. 1. Default 0. */
  laminaApexShape: number;
  /** Lamina Base (0 Tapered .. 1 Rounded). Range 0 .. 1. Default 0. */
  laminaBaseShape: number;
  /** Falcate (sickle) lamina: the blade's rows moved sideways by this × its length × u². Range 0 .. 0.4. Default 0. */
  laminaFalcate: number;
  /** Apex Notch: the tip notched this share of the blade's length (emarginate 0.03 .. 0.08, obcordate 0.15 .. 0.3: wood sorrel). Range 0 .. 0.4. Default 0. */
  laminaApexNotch01: number;
  /** Oblique Base: one half of the blade setting off this share of its length higher (elm, lime 0.04 .. 0.1; begonia 0.15 .. 0.3). Range 0 .. 0.6. Default 0. */
  laminaBaseOblique01: number;
  /** Lamina Keel: a thick lamina's underside from a lens (0) to a keel (1): three-angled (ice plant). Range 0 .. 1. Default 0. */
  laminaKeel01: number;
  /** Tears Along Veins (per Side). Range 0 .. 16. Default 0. */
  laminaTears: number;
  /** Cladode Width (x Radius). Range 0.5 .. 8. Default 1.45. */
  cladodeWidth: number;
  /** Cladode Thickness (x Radius). Range 0.1 .. 1.5. Default 0.42. */
  cladodeThickness: number;
  /** Cladode Pad Profile (0 = Even, 1 = Oval Pads). Range 0 .. 1. Default 0. */
  cladodeProfile: number;
  /** Fenestrations (per Side). Range 0 .. 8. Default 0. */
  laminaHoles: number;
  /** Fenestration Size. Range 0.05 .. 0.95. Default 0.5. */
  laminaHoleSize: number;
  /** Fenestration Position (Midrib to Margin). Range 0.1 .. 0.9. Default 0.5. */
  laminaHolePosition: number;
  /** Tear Depth (Fraction to Midrib). Range 0.05 .. 1. Default 0.85. */
  laminaTearDepth: number;
  /** Torn Strip Droop. Range 0 .. 1. Default 0.3. */
  laminaTearDroop: number;
  /** Tear Gap. Range 0 .. 0.9. Default 0. */
  laminaTearGap: number;
  /** Lamina Bend at Petiole. Range 0 .. 120. Default 0. */
  laminaBendDeg: number;
  /** Borne Low .. High in Crown (null = First Found). Range -1 .. 1. null: derived (auto). Default null. */
  inflHeightBias: number | null;
  /** Sky Light Share (vs Sun Only). Range 0 .. 1. Default 0. */
  skyLightFraction: number;
  /** Margin Lobes (per Side). N a side draw 2N - 1 lobes in all: the last pair is the end lobe. Range 0 .. 12. Default 0. */
  marginLobes: number;
  /** Lobe Sinus Depth (to Midrib). Range 0 .. 0.95. Default 0.5. */
  marginLobeDepth: number;
  /** Lobe Sweep: a simple blade's pinnate lobes leaning toward the apex (positive) or the base (negative: runcinate, a dandelion's about -45). Range -60 .. 60. Default 0. */
  marginLobeSweepDeg: number;
  /** Basal Lobes: two lobes either side of the petiole's top, each this share of the blade's length past it (0 none; cordate 0.15 .. 0.3, sagittate 0.5 .. 1, hastate 0.2 .. 0.5). Range 0 .. 1.2. Default 0. */
  basalLobeLengthRatio: number;
  /** Basal Lobe Angle off straight back (0 .. 35 sagittate, 70 .. 110 hastate). Range 0 .. 120. Default 25. */
  basalLobeAngleDeg: number;
  /** Basal Lobe Width: a basal lobe's width over its length, × the blade's. Range 0.1 .. 2. Default 1. */
  basalLobeWidthRatio: number;
  /** Lamina Roll: the blade's faces turned about its midrib (90: edge-on, equitant: iris). Range 0 .. 90. Default 0. */
  laminaRollDeg: number;
  /** Capillary Forks: a simple blade forked this many times over into thread-like segments (each into two, each fork a quarter turn round from the last), the threads laminaAspect × the leaf's length across. 0: an ordinary blade. Measured: water crowfoot 3 .. 4, hornwort 1 .. 2. Range 0 .. 6. Default 0. */
  capillaryForks: number;
  /** Capillary Fork Angle between the two arms of each fork. About 50 (water crowfoot), 30 .. 40 (hornwort). Range 5 .. 120. Default 45. */
  capillaryForkAngleDeg: number;
  /** Lobing: pinnate (along the midrib) or palmate (2N + 1 lobes from the petiole's top). Default "pinnate". */
  lobing: Lobing;
  /** Palmate Lobing: Outer Lobes Shorter by. Range 0 .. 0.9. Default 0.35. */
  lobeTaper: number;
  /** Fan Leaf: the share of a palmate compound leaf's segments joined to their neighbours from the base (0 free leaflets .. 1 one blade: a fan palm's). Range 0 .. 1. Default 0. */
  palmateFusion: number;
  /** Fan Leaf Notch: of an even fan, the share of the joined length cut back between its middle two segments, so it is two-lobed (ginkgo about 0.3 .. 0.6). Range 0 .. 1. Default 0. */
  fanNotch01: number;
  /** Fan Leaf Pleating: how steeply the joined blade folds between its segments. Range 0 .. 60. Default 25. */
  plicationDeg: number;
  leafVariants: number;
  leafOutlineJitter: number;
  /** Sinus angle (degrees) at a peltate pad's notch (0 = entire). null: derived (auto). Default null. */
  padSinusDeg: number | null;
  /** Primary veins radiating from a peltate pad's centre, drawn paler, meeting in a pale navel over the petiole; 0 = none. Range 0 .. 40. Default 0. */
  padVeins: number;
  /** Corolla Cupping: 0 an open corolla, 1 a cup; above 1 the petals stand closed (a tulip's goblet). Range 0 .. 1.5. Default 0. */
  corollaCup: number;
  /** Petal Apex (Pointed↔Rounded). Range 0 .. 1. Default 0. */
  petalApexShape: number;
  /** Teeth across each petal's or ray's tip: 2 a notched tip, more a toothed or fringed one; 0 entire. Range 0 .. 24. Default 0. */
  petalTeeth: number;
  /** How deep the tip's teeth cut, a share of the petal's length. Range 0.02 .. 0.6. Default 0.15. */
  petalToothDepth: number;
  /** A hooded bract over each flower, cupped and arching over its upper side, in the bract colour: its length over the petal's; 0 none. Range 0 .. 3. Default 0. */
  hoodBractRatio: number;
  /** Share (0..1) of leaves that float on the water surface. Default 0. */
  floatingLeafFraction: number;
  /** Pitch (degrees from vertical) of a rosette's inner leaves. null: derived (auto). Default null. */
  rosetteInnerDeg: number | null;
  /** Pitch (degrees from vertical) of a rosette's outer leaves. null: derived (auto). Default null. */
  rosetteOuterDeg: number | null;
  /** Rosette Start Angle: the azimuth (degrees about the plant's axis, from its x axis toward its z axis; an apical rosette's from its stem tip's normal) of a rosette's first leaf, the rest following on the divergence angle; basal and apical rosettes and tussocks. null: from the seed while rosetteIndividuality is above 0, else 0. Range 0 .. 360. Default null. */
  rosetteStartDeg: number | null;
  /** Rosette Individuality: how far the seed moves a rosette's leaf count (up to ±30 % at 1), leaf size (±20 %) and pitch (±0.12 of it) plant to plant, and each leaf's pitch (±7°) and size (±10 %); above 0 the first leaf's azimuth comes from the seed too. 0: every seed's rosette the same. Suggested about 0.5 for a uniform cultivar, 0.8 .. 1 for a wild rosette. Range 0 .. 1. Default 0. */
  rosetteIndividuality: number;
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
  /** Trained along wires: shoots drawn to the nearest wire or beam and run along it, turning up to the next at its end; 0 = to posts as before. Range 0 .. 1. Default 0. */
  climbAlongWires: number;
  /** Leaf Sheath at Nodes (Culm Sheath, x Internode). Range 0 .. 1.5. Default 0. */
  nodeSheathLength: number;
  /** Node Sheaths up to (Fraction of Axis). Range 0 .. 1. Default 1. */
  nodeSheathExtent: number;
  /** Leaf Sheath (Pseudostem, x Leaf Size). Range 0 .. 1.5. Default 0. */
  leafSheathLength: number;
  /**
   * Crown Leaf Stagger: an apical rosette's leaves leave the stem one above another, the
   * outermost this share of its own length below the tip, the younger ones in proportion
   * higher (a leek's fan, each blade from its own sheath). 0 = all from the tip. Range 0 .. 0.6. Default 0.
   */
  crownLeafStagger: number;
  /** Albedo: sheath. Measured, dead and dry tissue (straw, dead leaves, old wood): about 0.1 .. 0.5, palest in straw. Range 0.02 .. 0.6 each channel. Default [0.479, 0.371, 0.144], "#b8a46a". */
  sheathAlbedo: HexColor;
  /** Pitcher Hood (x Mouth Width). Range 0 .. 2. Default 0. */
  pitcherHood: number;
  /** Pitcher Wing (x Tube Radius). Range 0 .. 2. Default 0. */
  pitcherWing: number;
  /** Pitcher Lip Roll (x Mouth Radius). Range 0 .. 0.4. Default 0. */
  pitcherLip: number;
  /** Aerial Roots Far Out on Limbs (null = First Found). Range 0 .. 1. null: derived (auto). Default null. */
  aerialRootSpread: number | null;
  /** Labellum (Lip) Size (x Petal). Range 0.3 .. 2. null: derived (auto). Default null. */
  labellumScale: number | null;
  /** Albedo of the lip (zygomorphic flowers); null = the petal albedo. Measured, petals and other floral parts: white petals about 0.6 .. 0.85; a pigmented petal reflects its own colour up to that and absorbs the rest down to about 0.02. Range 0.01 .. 0.85 each channel. Default null (the core's own). */
  labellumAlbedo: HexColor | null;
  midribRadius: number;
  /** Albedo: midrib; null = the leaf's, paler. Measured, green tissue: as the leaf's (red about 0.45 .. 0.9 and blue 0.2 .. 0.8 of the green), a pale midrib or vein up to 0.4. Range 0.01 .. 0.4 each channel. Default null (the core's own). */
  midribAlbedo: HexColor | null;
  /** Albedo: petiole; null = the leaf's, a little darker. The leaf stalk's own colour, in every season (a rhubarb's or chard's red stalks, a celery's pale ones). Measured: green stalks as the leaf's; red stalks (anthocyanin) about 0.05 .. 0.4 red over 0.01 .. 0.1 green; pale blanched stalks up to 0.5. Range 0.01 .. 0.6 each channel. Default null (the core's own). */
  petioleAlbedo: HexColor | null;
  /** Corolla Tube Width. Range 0.2 .. 2. Default 1. */
  corollaTubeWidth: number;
  /** Fruit End Bluntness. Range 0 .. 1. null: derived (auto). Default null. */
  fruitBluntness: number | null;
  /** Petal Curl (Across). Range 0 .. 1. Default 0. */
  petalCurl: number;
  /** Stamens: how many stand round the flower's centre, in place of a plain centre (0); a lotus's a few hundred round its young receptacle. Range 0 .. 400. Default 0. */
  stamenCount: number;
  /** Stamen length (× petal length). Range 0.05 .. 1.2. Default 0.25. */
  stamenLength: number;
  /** The stamens' anthers' albedo; null: the floral centre's. */
  antherAlbedo: HexColor | null;
  /** The stamens' filaments' albedo; null: the floral centre's, paled. */
  filamentAlbedo: HexColor | null;
  /** Pitcher Mouth Slope (x Mouth Width). Range 0 .. 1.5. Default 0. */
  pitcherMouthSlope: number;
  /** Leaf Size at Axis Tip (x Base). Range 0.1 .. 2. Default 1. */
  leafSizeApical: number;
  /** Juvenile Leaf Size (x leafSize): a juvenile node's leaves (juvenileNodeCount). Measured: Eucalyptus globulus about 0.5. Range 0.1 .. 3. Default 1. */
  juvenileSizeRatio: number;
  /** Juvenile Lamina Aspect (width / length) of a juvenile node's leaves. null: leafAspect. Measured: Eucalyptus globulus juvenile 0.4 .. 0.8, adult 0.1 .. 0.2. Range 0.01 .. 1.6. Default null. */
  juvenileLaminaAspect: number | null;
  /** Juvenile Petiole Ratio (of leaf length) of a juvenile node's leaves. null: petioleRatio. Sessile 0. Range 0 .. 0.8. Default null. */
  juvenilePetioleRatio: number | null;
  /** Juvenile Lamina Base (0 tapered .. 1 rounded) of a juvenile node's leaves. null: laminaBaseShape. Range 0 .. 1. Default null. */
  juvenileLaminaBaseShape: number | null;
  /** Juvenile Leaf Albedo: a juvenile node's leaves' spring and summer colour. null: the adult's. Measured: glaucous juvenile eucalypt leaves about [0.12, 0.16, 0.13]. Range 0.01 .. 0.4 each channel. Default null (the core's own). */
  juvenileAlbedo: HexColor | null;
  /** Submerged Leaves (heterophylly): of the leaves formed under water, this share in the submerged form (a rosette's outermost; on an axis, the nodes in this lower share of the water's depth). 0 none. Measured: arrowhead about 0.3; water crowfoot 1. Range 0 .. 1. Default 0. */
  submergedLeafShare01: number;
  /** Submerged Leaf Size (× leafSize). Measured: arrowhead's ribbons about 1.3. Range 0.1 .. 4. Default 1. */
  submergedSizeRatio: number;
  /** Submerged Lamina Aspect (width / length) of a ribbon or of each thread-like segment. Measured: arrowhead's ribbons 0.02 .. 0.03. Range 0.005 .. 1. Default 0.03. */
  submergedLaminaAspect: number;
  /** Submerged Segments: 0 a ribbon; above 0, a submerged leaf cut pinnately into this many pairs of thread-like segments (capillary: water crowfoot about 10, water milfoil 13 .. 18). Range 0 .. 30. Default 0. */
  submergedSegmentPairs: number;
  /** Submerged Buoyancy: a submerged leaf's lift in water (above 0.2 it lies along the surface where it reaches it). Ribbons about 0.5; capillary leaves about 0.1. Range 0 .. 1. Default 0.5. */
  submergedBuoyancy: number;
  /** Submerged Leaf Albedo: a submerged leaf's colour. null: the aerial leaf's. Measured: about [0.08, 0.17, 0.04]. Range 0.01 .. 0.4 each channel. Default null (the core's own). */
  submergedAlbedo: HexColor | null;
  /** Submerged Forks: the submerged form's capillary forks (its threads submergedLaminaAspect × its length across); above 0 in place of submergedSegmentPairs. Measured: water crowfoot 3 .. 4. Range 0 .. 6. Default 0. */
  submergedForkCount: number;
  /** Floating Leaves (heterophylly): of a rosette in water, this share of its leaves, next inside the submerged ones, lie flat on the surface as plain blades on petioles run up to it. 0 none. Arrowhead about 0.2. Range 0 .. 1. Default 0. */
  floatingFormShare01: number;
  /** Floating Blade Length (× the aerial blade's). Arrowhead about 0.5. Range 0.05 .. 4. Default 1. */
  floatingFormSizeRatio: number;
  /** Floating Blade Aspect (width / length). null: laminaAspect. Elliptic about 0.35 .. 0.5. Range 0.02 .. 1.5. Default null (the core's own). */
  floatingFormLaminaAspect: number | null;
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
  /** Wood Area per Leaf Area. Range 0.00002 .. 0.004. Default 0.0002. */
  woodAreaPerLeafArea: number;
  /** Disused Pipes per Year of Wood Age. Range 0 .. 2. Default 0.13. */
  disusedPipesPerYear: number;
  /** Stem Form: the disused pipes' growth with the wood's age, 1 linear; past 1 they gather in the old wood low on a stem, so the bole tapers more toward its top (Scots pine and silver birch 3, fitted to Laasasenaho's stem volume equations). Range 1 .. 4. Default 1. */
  disusedPipesAgeExponent: number;
  /** Needles per Metre of Shoot. Range 50 .. 3000. Default 600. */
  needlesPerM: number;
  /** Needle Angle to Shoot. Range 10 .. 90. Default 55. */
  needleAngleDeg: number;
  /** Needles per Fascicle: a bundle from one point on the shoot (a pine's 2, 3 or 5). Range 1 .. 5. Default 1. */
  fascicleSize: number;
  /** Needled Segment (Instance) Length. Range 0.01 .. 0.2. Default 0.05. */
  needleSegmentLength: number;
  /** Scale Leaves: the width of a shoot clothed in pressed scale leaves, drawn as one scaly cord in place of needles (0: needles; a cypress's, a juniper's, a thuja's). Range 0 .. 0.02. Default 0. */
  scaleShootWidth: number;
  /** Scale-leaf Spray Flatness (0 a round cord, turned any way .. 1 a flat one, lying level: a thuja's). Range 0 .. 1. Default 0. */
  sprayFlatness: number;
  /** Needles on Short Shoots: with shortShootFraction, a spur bears a tuft of shortShootLeaves needles from its tip, splayed up to shortShootLeafAngleDeg, on old wood too. Measured: larch 20 .. 40 a spur; cedar 15 .. 45. Default false. */
  needlesOnShortShoots: boolean;
  /** Scale-leaf Branchlets: ultimate branchlets per metre of a scale-leaved shoot (scaleShootWidth), alternately either side, drawn in the shoot's instances. 0 none. Measured: Thuja 200 .. 600; Cupressus, Juniperus 100 .. 300; heather's short shoots 200 .. 400. Range 0 .. 600. Default 0. */
  scaleBranchletDensity: number;
  /** Scale-leaf Branchlet Length (m). Measured: 5 .. 20 mm. Range 0.002 .. 0.08. Default 0.01. */
  scaleBranchletLength: number;
  /** Scale-leaf Branchlet Angle to the shoot (degrees). Range 10 .. 90. Default 45. */
  scaleBranchletAngle: number;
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
  /** Radial Spines per Areole. Range 1 .. 24. Default 5. */
  spineCount: number;
  /** Radial Spine Spread. Range 0 .. 90. Default 49.46. */
  spineSpreadDeg: number;
  /** Central Spines. Range 0 .. 8. Default 0. */
  centralSpineCount: number;
  /** Central Spine Spread. Range 0 .. 60. Default 20. */
  centralSpineSpreadDeg: number;
  /** Central Spine Length (x Radial). Range 0.5 .. 4. Default 1.6. */
  centralSpineLength: number;
  /** Spine Length Variation. Range 0 .. 1. Default 0. */
  spineLengthJitter: number;
  /** Spine Base Width (of length). Range 0.01 .. 0.2. Default 0.067. */
  spineWidth: number;
  /** Areole Felt Pad (of spine length). Range 0 .. 0.5. Default 0. */
  areoleSize: number;
  /** Stipular spines: a pair at each node, either side of the leaf (0: none). Range 0 .. 0.12. Default 0. */
  stipularSpineLength: number;
  /** Stipular Spine Angle to the Stem. Range 10 .. 90. Default 60. */
  stipularSpineAngleDeg: number;
  /** Stipular Spine Hook: how far a spine curves from base to tip, back toward the stem's base (jujube's short spine about 90 .. 140; 0 straight). Range 0 .. 180. Default 0. */
  stipularSpineHookDeg: number;
  /** Second Spine Length: the pair's second spine as a share of the first's length; 0: one spine a node (argan). Jujube's hooked spine about 0.2 .. 0.5. Range 0 .. 2. Default 1. */
  secondSpineLength: number;
  /** Second Spine Hook: the second spine's curve; null: the first's. Range 0 .. 180. Default null. */
  secondSpineHookDeg: number | null;
  /** Prickles (outgrowths of the bark) per metre of stem (0: none). Range 0 .. 200. Default 0. */
  prickleDensity: number;
  /** Prickle Length. Range 0.001 .. 0.03. Default 0.006. */
  prickleLength: number;
  /** Prickle Angle to the Stem's Tip (over 90: hooked back). Range 30 .. 160. Default 110. */
  prickleAngleDeg: number;
  /** Flowering Asynchrony (Phenology Spread). Range 0 .. 0.5. Default 0. */
  phenologySpread: number;
  /** Pinnule Pairs (Bipinnate). Range 1 .. 12. Default 5. */
  subPinnaePairs: number;
  /** Drupelets (Fruitlets). Range 4 .. 200. Default 22. */
  subunitCount: number;
  /** Capitulum Ray Florets. Range 3 .. 60. Default 12. */
  rayCount: number;
  /** Ray floret series (1 single .. many: a double head). Default 1. */
  rayWhorls: number;
  /** Ray floret width (x the rim-filling width). Default 1. */
  rayWidthRatio: number;
  /** The innermost ray series' cup over the disc (degrees). Default 72. */
  rayInnerCupDeg: number;
  /** Capitulum Receptacle (Disc) Radius (m, null = from Leaves). Range 0.005 .. 0.25. null: derived (auto). Default null. */
  capitulumRadius: number | null;
  /** Disc floret spacing (m): the disc florets, achenes as the head ripens, set this far apart in a golden-angle spiral over the receptacle (a sunflower's about 0.005); null = a smooth disc. Range 0.001 .. 0.02. Default null. */
  discPitch: number | null;
  /** Capitulum fruit: the achenes a head ripens, on its receptacle; 0 = none. Range 0 .. 2000. Default 0. */
  capitulumFruits: number;
  /** The angle (degrees) a capitulum's outermost fruit point from its axis (a seed clock's 160 .. 170). Range 0 .. 180. Default 90. */
  capitulumFruitSpread: number;
  /** How deep a capitulum's fruit stand in the head, a share of their length. Range 0 .. 1. Default 0. */
  capitulumFruitSink: number;
  /** Open disc florets: the outer share of the disc's radius whose florets are open (anthesis runs from the rim in), drawn in openFloretAlbedo; null = the disc albedo throughout. Range 0 .. 1. Default 0.3. */
  openFloretShare: number;
  /** Albedo: open disc florets (their corollas and pollen); null = none drawn apart. Measured, petals and other floral parts: white petals about 0.6 .. 0.85; a pigmented petal reflects its own colour up to that and absorbs the rest down to about 0.02. Range 0.01 .. 0.85 each channel. Default null. */
  openFloretAlbedo: HexColor | null;
  /** Involucre: the bracts (phyllaries) that cup a capitulum's back, in overlapping series round its rim, in the calyx's albedo; 0 = none. Range 0 .. 120. Default 0. */
  involucreBracts: number;
  /** Involucral bract length (× disc radius). Range 0.05 .. 1.5. Default 0.35. */
  involucreBractLength: number;
  /** Ray Length (x Disc Radius). Range 0.2 .. 4. Default 2.2. */
  rayLengthRatio: number;
  /** Palmate Fan Half-Spread (leaflets, or a palmately lobed blade's lobes). Range 15 .. 175. Default 65.89. */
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
  /** Flowering Spurs: the share of short shoots that bear a cluster of flowers, then fruit, at their tip on wood a year old or more (Terminal). 0 none. Range 0 .. 1. Default 0. */
  spurFlowerShare: number;
  /** Albedo: bark. Measured, bark: about 0.05 .. 0.3 for most species, white birch bark up to about 0.7. Range 0.02 .. 0.75 each channel. Default [0.095, 0.047, 0.024], "#573d2b". */
  barkAlbedo: HexColor;
  /** Albedo: dead bark. Measured, dead and dry tissue (straw, dead leaves, old wood): about 0.1 .. 0.5, palest in straw. Range 0.02 .. 0.6 each channel. Default [0.178, 0.162, 0.133], "#757066". */
  deadBarkAlbedo: HexColor;
  /** Bark Pattern (the wood material's extras.bark, for the shader). Default "smooth". */
  barkPattern: BarkPattern;
  /** Bark Pattern Size (m): a plate, a furrow's spacing, a ring's. Range 0.002 .. 0.5. Default 0.03. */
  barkPatternScale: number;
  /** Bark Relief. Range 0 .. 1. Default 0.5. */
  barkRelief: number;
  /** Albedo: the bark pattern's second albedo: furrows and fissures, the fresh bark under shed patches, lenticels, scars. Measured, bark: about 0.05 .. 0.3 for most species, white birch bark up to about 0.7. Range 0.02 .. 0.75 each channel. Default [0.069, 0.051, 0.051], "#4a4040". */
  barkSecondaryAlbedo: HexColor;
  /** Albedo: the outer bark where the pattern shows (ridge and plate tops, old bark left between shed patches, a eucalypt's hanging strips), on stems wide enough for the pattern, thinner ones keeping barkAlbedo; null = barkAlbedo. Measured, bark: about 0.05 .. 0.3 for most species, white birch bark up to about 0.7. Range 0.02 .. 0.75 each channel. Default null. */
  barkOuterAlbedo: HexColor | null;
  /** Bark Furrow Twist (degrees): the furrows', plates' and fibres' lean round the stem as they rise. Range -45 .. 45. Default 0. */
  barkTwist: number;
  /** Bark Ridge Interlace: 0 ridges side by side, 1 a net round lens-shaped furrows (ash); braided strips on Fibrous. Range 0 .. 1. Default 0. */
  barkInterlace: number;
  /** Bark Ridge Breaks: cracks across the ridges, 0 unbroken, 1 short blocks (oak). Range 0 .. 1. Default 0.5. */
  barkRidgeBreak: number;
  /** Bark Crack Spacing: the cross-cracks' spacing along a ridge, × the pattern size (a ridge about 0.87 of it across); 0 the pattern's own net of cracks. Furrowed. Range 0 .. 8. Default 0. */
  barkCrackSpacing: number;
  /** Bark Furrow Width: a furrow's (or fissure's) width over a ridge's (or plate's). Range 0.05 .. 3. Default 0.3. */
  barkFurrowWidth: number;
  /** Bark Ridge Flatness: 0 rounded ridges and layered plates, 1 flat-topped. Range 0 .. 1. Default 0. */
  barkRidgeFlat: number;
  /** Bark Plate Aspect: a plate's, flake's or shed patch's length over its width; 0 the pattern's own. Range 0 .. 6. Default 0. */
  barkPlateAspect: number;
  /** Bark Crack Depth: how deep the cracks between plates go, 1 to the furrow's floor. Range 0 .. 1. Default 1. */
  barkCrackDepth: number;
  /** Bark Lenticel Length: a lenticel's length round the stem, × the pattern size. Range 0.1 .. 4. Default 1. */
  barkLenticelLength: number;
  /** Bark Lenticel Spacing: the rows' spacing along the stem, × the pattern size; 0 the pattern's own. Range 0 .. 4. Default 0. */
  barkLenticelSpacing: number;
  /** Bark Peel Curl: how far peeling edges curl back. Range 0 .. 1. Default 0. */
  barkPeelCurl: number;
  /** Bark Peel Share: the share of the bark peeling; 0 the pattern's own. Range 0 .. 1. Default 0. */
  barkPeelShare: number;
  /** Bark Irregularity: how much the pattern's scale wanders. Range 0 .. 1. Default 0.5. */
  barkIrregularity: number;
  /** Bark Seed: where the pattern's ridges, plates and lenticels fall; 0 the pattern's own layout, the same on every plant with the same bark, any other whole number each plant its own. Range 0 .. 4294967295. Default 0. */
  barkSeed: number;
  /** Old Bark: the stem radius past which the bark is the old bark, its own pattern and colour (0: one bark all over; a birch's black fissured base, a pine's grey plates under its orange upper trunk). Range 0 .. 1. Default 0. */
  oldBarkFromRadius: number;
  /** Old Bark Pattern. Default "furrowed". */
  oldBarkPattern: BarkPattern;
  /** Albedo: old bark. Measured, bark: about 0.05 .. 0.3 for most species, white birch bark up to about 0.7. Range 0.02 .. 0.75 each channel. Default [0.042, 0.032, 0.024], "#3a322b". */
  oldBarkAlbedo: HexColor;
  /** Old Bark Furrow Twist (degrees): as the bark's, for the old bark; null = the bark's. Range -45 .. 45. Default null. */
  oldBarkTwist: number | null;
  /** Old Bark Ridge Interlace: as the bark's, for the old bark; null = the bark's. Range 0 .. 1. Default null. */
  oldBarkInterlace: number | null;
  /** Old Bark Ridge Breaks: as the bark's, for the old bark; null = the bark's. Range 0 .. 1. Default null. */
  oldBarkRidgeBreak: number | null;
  /** Old Bark Crack Spacing: as the bark's, for the old bark; null = the bark's. Range 0 .. 8. Default null. */
  oldBarkCrackSpacing: number | null;
  /** Old Bark Furrow Width: as the bark's, for the old bark; null = the bark's. Range 0.05 .. 3. Default null. */
  oldBarkFurrowWidth: number | null;
  /** Old Bark Ridge Flatness: as the bark's, for the old bark; null = the bark's. Range 0 .. 1. Default null. */
  oldBarkRidgeFlat: number | null;
  /** Old Bark Plate Aspect: as the bark's, for the old bark; null = the bark's. Range 0 .. 6. Default null. */
  oldBarkPlateAspect: number | null;
  /** Old Bark Crack Depth: as the bark's, for the old bark; null = the bark's. Range 0 .. 1. Default null. */
  oldBarkCrackDepth: number | null;
  /** Old Bark Lenticel Length: as the bark's, for the old bark; null = the bark's. Range 0.1 .. 4. Default null. */
  oldBarkLenticelLength: number | null;
  /** Old Bark Lenticel Spacing: as the bark's, for the old bark; null = the bark's. Range 0 .. 4. Default null. */
  oldBarkLenticelSpacing: number | null;
  /** Old Bark Peel Curl: as the bark's, for the old bark; null = the bark's. Range 0 .. 1. Default null. */
  oldBarkPeelCurl: number | null;
  /** Old Bark Peel Share: as the bark's, for the old bark; null = the bark's. Range 0 .. 1. Default null. */
  oldBarkPeelShare: number | null;
  /** Old Bark Irregularity: as the bark's, for the old bark; null = the bark's. Range 0 .. 1. Default null. */
  oldBarkIrregularity: number | null;
  /** Young Bark: the stem radius below which the bark is the young shoots' own colour (0: none; a birch's or an aspen's red-brown twigs under its white limbs, a dogwood's red shoots). Range 0 .. 0.2. Default 0. */
  youngBarkToRadius: number;
  /** Albedo: young bark. Measured, bark: about 0.05 .. 0.3 for most species, white birch bark up to about 0.7. Range 0.02 .. 0.75 each channel. Default [0.09, 0.04, 0.025], "#55382c". */
  youngBarkAlbedo: HexColor;
  /** Moss over the bark where it grows best (0..1; 0 none). Default 0. */
  mossCover: number;
  /** Moss albedo. */
  mossAlbedo: HexColor;
  /** How strongly moss keeps to the bark's upper side (0..1). Default 0.7. */
  mossUpward: number;
  /** How strongly moss keeps to the shade (0..1). Default 0.7. */
  mossShade: number;
  /** Moss's density in a furrow of full depth over that on the ridges (0..6; 1 alike). Default 2.5. */
  mossFurrowToRidge: number;
  /** The height up the stem (m) over which moss's density halves (0..30; 0 the same at every height). Default 0. */
  mossHalfHeight: number;
  /** Moss in separate patches (1) or one film whose density shows (0). Default 1. */
  mossPatchiness: number;
  /** Lichen over the bark where it grows best (0..1; 0 none). Default 0. */
  lichenCover: number;
  /** Lichen albedo. */
  lichenAlbedo: HexColor;
  /** How strongly lichen keeps to the bark's upper side (0..1). Default 0.2. */
  lichenUpward: number;
  /** How strongly lichen keeps to the shade (0..1). Default 0. */
  lichenShade: number;
  /** Lichen's density in a furrow of full depth over that on the ridges (0..6; 0 the ridges alone). Default 0.4. */
  lichenFurrowToRidge: number;
  /** The height up the stem (m) over which lichen's density halves (0..30; 0 the same at every height). Default 0. */
  lichenHalfHeight: number;
  /** Lichen in separate patches (1) or one crust whose density shows (0). Default 1. */
  lichenPatchiness: number;
  /** Albedo: stem green. Measured, green tissue (leaf spectra over the sRGB primaries; the ColorChecker foliage patch is [0.095, 0.15, 0.056]): green about 0.05 .. 0.15, pale young growth up to 0.2; chlorophyll absorbs much of the red and blue, not all. When green is its largest channel: red 0.45 .. 0.9 and blue 0.2 .. 0.8 of the green. Range 0.01 .. 0.2 each channel. Default [0.083, 0.183, 0.037], "#517736". */
  stemGreenAlbedo: HexColor;
  /** Albedo: velamen (an epiphyte's aerial roots), and a tuber plant's stolons. Measured, roots, tubers and runners: about 0.1 .. 0.6 (velamen whitish when dry). Range 0.02 .. 0.7 each channel. Default [0.342, 0.418, 0.275], "#9ead8f". */
  velamenAlbedo: HexColor;
  /** Albedo: leaf spring. Measured, green tissue (leaf spectra over the sRGB primaries; the ColorChecker foliage patch is [0.095, 0.15, 0.056]): green about 0.05 .. 0.15, pale young growth up to 0.2; chlorophyll absorbs much of the red and blue, not all. When green is its largest channel: red 0.45 .. 0.9 and blue 0.2 .. 0.8 of the green. Range 0.01 .. 0.2 each channel. Default [0.09, 0.2, 0.04], "#557c38". */
  leafSpringAlbedo: HexColor;
  /** Albedo: leaf summer. Measured, green tissue (leaf spectra over the sRGB primaries; the ColorChecker foliage patch is [0.095, 0.15, 0.056]): green about 0.05 .. 0.15, pale young growth up to 0.2; chlorophyll absorbs much of the red and blue, not all. When green is its largest channel: red 0.45 .. 0.9 and blue 0.2 .. 0.8 of the green. Range 0.01 .. 0.2 each channel. Default [0.067, 0.148, 0.03], "#496b30". */
  leafSummerAlbedo: HexColor;
  /** Albedo: leaf autumn. Measured, autumn leaves: carotenoid yellows about 0.3 .. 0.6 of red and green light, anthocyanin reds about 0.2 .. 0.5 of red light; blue 0.01 .. 0.08. Range 0.01 .. 0.65 each channel. Default [0.638, 0.12, 0.012], "#d1611d". */
  leafAutumnAlbedo: HexColor;
  /** Albedo: variegation. Measured, tissue without chlorophyll (white or cream variegation): about 0.5 .. 0.8. Range 0.02 .. 0.8 each channel. Default [0.708, 0.791, 0.366], "#dbe6a3". */
  variegationAlbedo: HexColor;
  /** Albedo: spine. Measured, spines and hairs: dark brown about 0.05, white up to about 0.7. Range 0.02 .. 0.8 each channel. Default [0.672, 0.604, 0.392], "#d6cca8". */
  spineAlbedo: HexColor;
  /** Albedo: central spine. Measured, spines and hairs: dark brown about 0.05, white up to about 0.7. Range 0.02 .. 0.8 each channel. Default [0.147, 0.093, 0.058], "#6b5644". */
  centralSpineAlbedo: HexColor;
  /** Albedo: areole. Measured, spines and hairs: dark brown about 0.05, white up to about 0.7. Range 0.02 .. 0.8 each channel. Default [0.323, 0.283, 0.212], "#9a917f". */
  areoleAlbedo: HexColor;
  /** Albedo: spines and prickles on the stem. Measured, spines and hairs: dark brown about 0.05, white up to about 0.7. Range 0.02 .. 0.8 each channel. Default [0.479, 0.397, 0.254], "#b8a98a". */
  armatureAlbedo: HexColor;
  /** Albedo: calyx. Measured, green tissue (leaf spectra over the sRGB primaries; the ColorChecker foliage patch is [0.095, 0.15, 0.056]): green about 0.05 .. 0.15, pale young growth up to 0.2; chlorophyll absorbs much of the red and blue, not all. A coloured calyx is a petal's (fuchsia's red sepals): up to about 0.85, down to 0.02. Range 0.01 .. 0.85 each channel. Default [0.075, 0.166, 0.034], "#4d7134". */
  calyxAlbedo: HexColor;
  /** Albedo: stalk. Measured, green tissue (leaf spectra over the sRGB primaries; the ColorChecker foliage patch is [0.095, 0.15, 0.056]): green about 0.05 .. 0.15, pale young growth up to 0.2; chlorophyll absorbs much of the red and blue, not all. When green is its largest channel: red 0.45 .. 0.9 and blue 0.2 .. 0.8 of the green. Range 0.01 .. 0.2 each channel. Default [0.085, 0.188, 0.038], "#527837". */
  stalkAlbedo: HexColor;
  /** Albedo: floral center. Measured, petals and other floral parts: white petals about 0.6 .. 0.85; a pigmented petal reflects its own colour up to that and absorbs the rest down to about 0.02. Range 0.01 .. 0.85 each channel. Default [0.85, 0.547, 0.026], "#edc32d". */
  floralCenterAlbedo: HexColor;
  /** Albedo: disc. Measured, petals and other floral parts: white petals about 0.6 .. 0.85; a pigmented petal reflects its own colour up to that and absorbs the rest down to about 0.02. Range 0.01 .. 0.85 each channel. Default [0.262, 0.084, 0.01], "#8c5219". */
  discAlbedo: HexColor;
  /** Albedo: ray. Measured, petals and other floral parts: white petals about 0.6 .. 0.85; a pigmented petal reflects its own colour up to that and absorbs the rest down to about 0.02. Range 0.01 .. 0.85 each channel. Default [0.85, 0.389, 0.013], "#eda81e". */
  rayAlbedo: HexColor;
  /** Albedo: spikelet. Measured, dead and dry tissue (straw, dead leaves, old wood): about 0.1 .. 0.5, palest in straw. Range 0.02 .. 0.6 each channel. Default [0.571, 0.539, 0.275], "#c7c28f". */
  spikeletAlbedo: HexColor;
  /** Albedo: spikelet ripe. Measured, dead and dry tissue (straw, dead leaves, old wood): about 0.1 .. 0.5, palest in straw. Range 0.02 .. 0.6 each channel. Default [0.6, 0.414, 0.14], "#cbac69". */
  spikeletRipeAlbedo: HexColor;
}

/** FlatParams.perOrder[k]: values for order k and above; any key but seed and orders. */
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
