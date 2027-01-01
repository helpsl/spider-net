import { orderSettings, type LeafComplexity, type OrderOverride } from './host/params';
import type { ViewerState } from './Scene';
import { Playable } from './Time';

/**
 * When a control applies to the plant (Applies[key]: [test, why not]); one that doesn't
 * is greyed out and disabled, its reason on hover.
 */

/** A rule's test of the values shown: whether the control does anything for them. */
export type Test = (s: ViewerState) => boolean;
/** A control's rule: its test, and why the control does nothing when the test fails. */
export type AppliesRule = [test: Test, why: string];
/** The per-order parameters that are numbers. */
export type NumberOrderKey = { [K in keyof OrderOverride]-?: number extends ViewerState[K] ? K : never }[keyof OrderOverride];

/** Some order's value of `key` (the preset's, or a perOrder override from some order on) passes f. */
export const AnyOrder = <K extends keyof OrderOverride>(s: ViewerState, key: K, f: (x: ViewerState[K]) => boolean): boolean =>
  f(s[key]) || (s.perOrder || []).some(o => o && o[key] !== undefined && f(o[key] as ViewerState[K]));
/** Some order's leaves are of one of these kinds. */
export const LcIs = (...v: LeafComplexity[]): Test => (s) => AnyOrder(s, 'leafComplexity', x => v.includes(x));
/** Some order's value of `key` is over t. (A null value compares as the page's did: as 0.) */
export const Pos = (key: NumberOrderKey, t = 0): Test => (s) => AnyOrder(s, key, x => (x as number) > t);
/** The value of `key` is one of these. */
export const IsSet = <K extends keyof ViewerState>(key: K, ...v: ViewerState[K][]): Test => (s) => v.includes(s[key]);
/** Both tests pass. */
export const Both = (a: Test, b: Test): Test => (s) => a(s) && b(s);
/** The plant flowers. */
export const Flowers: Test = (s) => s.inflorescenceType !== 'none';
/** Some order bears leaf blades (not needles or spines alone). */
export const Blades = LcIs('simple', 'pinnate', 'palmate');
/**
 * The plant's foliage is all instances (flat simple or compound leaves, needles, spines).
 * (here, among the rules, which use it: tools/AppliesCheck.js runs this part alone)
 */
export function FoliageInstanced(s: ViewerState): boolean {
  const n = Math.max(1, Math.round(s.orders));
  for (let k = 0; k <= n; k++) {
    const c = orderSettings(s, k);
    if (c.bearsLeaves === false || c.leafComplexity === 'needle') continue;
    // (as the core's canInstanceLeaf: simple flat leaves, and compound ones, pinnate or palmate)
    const lc = c.leafComplexity;
    if (lc === 'spine_cluster') continue;
    if (!(lc === 'simple' ? c.petioleInsertion <= 0.32 : lc === 'pinnate' || lc === 'palmate') || (c.laminaClosure || 0) > 0.12 || (c.laminaThickness || 0) > 0.002) return false;
  }
  return true;
}
/** The rules by control key (a later rule for a key replaces an earlier one). */
export const Applies: Partial<Record<string, AppliesRule>> = {};
const rule = (keys: string, test: Test, why: string) => { for (const k of keys.split(' ')) Applies[k] = [test, why]; };
rule('buoyancy fluidCurrent', (s) => s.waterLevel > 0.02, 'No water (Water Surface Y is 0)');
rule('supportHeight supportOffset supportSpan supportWireSpacing supportWireStart supportRadius', (s) => s.supportMode !== 'none', 'No support');
rule('supportWireSpacing', IsSet('supportMode', 'trellis', 'mesh', 'pergola'), 'Only for a trellis, mesh fence or pergola');
rule('supportWireStart', IsSet('supportMode', 'trellis', 'mesh'), 'Only for a trellis or mesh fence');
rule('forkCount forkContinuesAxis', (s) => AnyOrder(s, 'habit', x => x !== 'monopodial'), 'Monopodial axes do not fork');
rule('distichousPlane', (s) => AnyOrder(s, 'phyllo', x => x === 'distichous'), 'Only for distichous phyllotaxis');
rule('whorlCount whorlTwist', (s) => AnyOrder(s, 'phyllo', x => x === 'whorled'), 'Only for whorled phyllotaxis');
rule('cladodeWidth cladodeThickness cladodeProfile', IsSet('crossSectionMode', 'cladode_flat'), 'Only for flat (cladode) stems');
rule('ribCount ribDepth', IsSet('crossSectionMode', 'ribbed'), 'Only for ribbed stems');
rule('caudexPeak', Pos('caudexSwelling', 0.01), 'No caudex swelling');
rule('buttressReach', Pos('buttressCount'), 'No buttresses');
rule('burlSize', Pos('burlDensity'), 'No burls');
/** The roots are in soil. */
export const InSoil = IsSet('rootMedium', 'soil');
rule('groundSlope groundAspect', InSoil, 'The roots are not in soil (Root Medium)');
rule('vigorInSoil', InSoil, 'The roots are not in soil (Root Medium)');
rule('soilMoisture soilDepth soilFertility soilPH', InSoil, 'The roots are not in soil (Root Medium)');
rule('vigorInWaterCulture', IsSet('rootMedium', 'water_culture'), 'The roots are not in water culture (Root Medium)');
rule('vigorInMist', IsSet('rootMedium', 'mist'), 'The roots are not in mist (Root Medium)');
rule('dryness fruitWaterContent', (s) => s.deadYears > 0, 'The plant is alive (Dead For is 0)');
rule('vigorBareRooted', IsSet('rootMedium', 'none'), 'The roots have a medium (Root Medium)');
rule('lateralRootLength', (s) => s.lateralRootCount !== 0, 'No lateral roots');
rule('lateralRootDipDeg', (s) => s.lateralRootCount !== 0 && InSoil(s), 'No lateral roots in soil: out of it they hang');
rule('tuberCount tuberStolonLength tuberLength tuberElongation tuberInitiation', (s) => s.subterranean === 'stolon_tubers' && s.meristemLayout === 'branching_axes',
  'Only for stolons with tubers (Storage Organ) on a plant of branching axes');
rule('tuberDepth', (s) => s.subterranean === 'stolon_tubers' && s.meristemLayout === 'branching_axes' && InSoil(s),
  'Only for stolons with tubers (Storage Organ) on a plant of branching axes, in soil');
rule('aerialRootSpread', Pos('aerialRootDensity', 0.02), 'No aerial roots');
rule('needlesPerM needleAngleDeg fascicleSize needleSegmentLength scaleShootWidth', LcIs('needle'), 'Only for needle foliage');
rule('sprayFlatness', Both(LcIs('needle'), Pos('scaleShootWidth')), 'Only for scale leaves (Shoot Width above 0)');
rule('pinnaePairs', LcIs('pinnate', 'palmate'), 'Only for compound (pinnate or palmate) leaves');
rule('compoundOrder pinnaTerminal pinnaLengthFrac pinnaAngleDeg pinnaApexSweepDeg pinnaDroopDeg rachisRadiusFrac rachisTipRatio subPinnaePairs', LcIs('pinnate'), 'Only for pinnate leaves');
rule('interjectedLeafletRatio', (s) => LcIs('pinnate')(s) && s.meristemLayout === 'branching_axes' && AnyOrder(s, 'compoundOrder', x => Math.round(x || 1) < 2),
  'Only for once-pinnate leaves on branching axes');
rule('palmateSpreadDeg', (s) => LcIs('palmate')(s) || IsSet('lobing', 'palmate')(s), 'Only for palmate leaves or palmate lobing');
rule('palmateFusion', LcIs('palmate'), 'Only for palmate compound leaves');
rule('plicationDeg', Both(LcIs('palmate'), Pos('palmateFusion')), 'Only for a fan leaf (Segments Joined above 0)');
rule('lobing', Both(Blades, Pos('marginLobes')), 'No margin lobes');
rule('lobeTaper', Both(Blades, Both(Pos('marginLobes'), IsSet('lobing', 'palmate'))), 'Only for palmate lobing');
rule('spineCount spineSpreadDeg centralSpineCount centralSpineSpreadDeg centralSpineLength spineLengthJitter spineWidth areoleSize', LcIs('spine_cluster'), 'Only for spine clusters');
rule('stipularSpineAngleDeg', (s) => s.stipularSpineLength > 0, 'No stipular spines');
rule('prickleLength prickleAngleDeg', (s) => s.prickleDensity > 0, 'No prickles');
rule('laminaAspect laminaPeak laminaThickness laminaClosure petioleRatio petioleThickness petioleInsertion marginSerration laminaHoles marginLobes'
  + ' bladeArch bladeVFold laminaCamber marginRuffle laminaApexShape laminaBaseShape laminaTears laminaBendDeg', Blades, 'No leaf blades (needles or spines)');
rule('laminaAspect', (s) => Blades(s) || LcIs('needle')(s), 'No leaf blades or needles (spines)');   // (a needle's width)
rule('laminaHolePosition laminaHoleSize', Both(Blades, Pos('laminaHoles')), 'No fenestrations');
rule('marginLobeDepth', Both(Blades, Pos('marginLobes')), 'No margin lobes');
rule('marginRuffleCycles', Both(Blades, Pos('marginRuffle')), 'No margin undulation');
rule('marginTeeth', Both(Blades, Pos('marginSerration', 0.01)), 'No serration');
rule('laminaTearDepth laminaTearDroop laminaTearGap', Both(Blades, Pos('laminaTears')), 'No leaf tears');
rule('midribRadius', Blades, 'No leaf blades (needles or spines)');
rule('stolonLength stolonEmergence stolonInterval stolonRadius', (s) => s.stolonCount > 0, 'No stolons');
rule('stolonCount', (s) => s.meristemLayout === 'basal_rosette', 'Only for a basal rosette');
rule('rhizomeLength', (s) => s.meristemLayout === 'basal_rosette', 'Only for a basal rosette');
rule('rhizomeRadius rhizomeLeanDeg rhizomeLeafSpan', (s) => s.meristemLayout === 'basal_rosette' && s.rhizomeLength > 0, 'No rhizome (Rhizome Length 0)');
rule('pedicelAbscission', (s) => Flowers(s) && s.fruitSet < 1, 'Every flower sets fruit (Fruit Set 1)');
rule('scapeHeightRatio scapeRadius scapeCount', (s) => s.meristemLayout === 'basal_rosette' || s.meristemLayout === 'caespitose_tussock', 'Only for a ground rosette');
rule('rosetteLightTurn', (s) => s.meristemLayout === 'basal_rosette' || s.meristemLayout === 'caespitose_tussock', 'Only for a ground rosette (and a tussock)');
rule('furledLeaves deadLeafCollapse suckerCount suckerEmergence suckerInterval suckerSpacing suckerLeanDeg', (s) => s.meristemLayout === 'apical_rosette', 'Only for an apical rosette (a crown on a trunk)');
rule('tendrilLength tendrilCoils', Pos('tendrilProb'), 'No tendrils');
rule('pitcherHood pitcherWing pitcherLip pitcherMouthSlope', Both(Blades, Pos('laminaClosure', 0.12)), 'Only for closed (pitcher) leaves');
rule('headElongation headWrapDeg headPeel headBlanch', Pos('headLeaves'), 'No head (Head Leaves is 0)');
rule('complementSpreadDeg', (s) => AnyOrder(s, 'branchComplement', x => Math.round(x) > 1), 'One shoot per breaking bud');
rule('stemCount', (s) => s.meristemLayout === 'branching_axes', 'Only for branching axes: a rosette or tussock is one crown');
rule('stemRowLength', (s) => s.meristemLayout === 'branching_axes' && Math.round(s.stemCount) > 1, 'One stem');
rule('shortShootLeaves shortShootLengthFrac shortShootAngleDeg shortShootLeafAngleDeg', Pos('shortShootFraction'), 'No short shoots');
rule('inflHeightBias inflHeightMin floralSymmetry corollaTubeWidth labellumScale petalCount petalLength corollaWhorls petalApexShape petalCurl corollaFusion corollaCup spatheWrap'
  + ' terminalOrgan peduncleGrav whorlTiers unitsPerTier panicleClusterSize phenologySpread bloomTime floweringTime ripeTime fruitFallTime flowersPerApex apexFlowerTiltDeg apexFlowerAngleDeg apexFlowerProb rayCount rayWhorls rayWidthRatio rayInnerCupDeg capitulumRadius discPitch openFloretShare involucreBracts involucreBractLength stamenCount stamenLength rayLengthRatio'
  + ' subunitCount fruitAggregation fruitScale fruitElongation fruitDensity fruitSet fruitPeak fruitTaper fruitBluntness fruitPolarIndent fruitRibCount fruitRibDepth fruitFlatness fruitLoment fruitGrav fruitCurve fruitWingCount fruitCupuleCover fruitCalyxPersists fruitTruncation fruitRipeNodDeg fruitSizeAtSet reproRoughness',
  Flowers, 'No flowers (Inflorescence Type is None)');
rule('rayCount rayWhorls rayWidthRatio rayInnerCupDeg capitulumRadius discPitch involucreBracts involucreBractLength rayLengthRatio', Both(Flowers, IsSet('inflorescenceType', 'capitulum')), 'Only for a capitulum (flower head)');
rule('spikeLength spikeRadius spikeFloretsPerM spikeTaper spikeFloret spikeRows', Both(Flowers, IsSet('inflorescenceType', 'spike')), 'Only for a spike');
rule('barkPatternScale barkRelief barkSecondaryAlbedo barkOuterAlbedo barkTwist barkInterlace barkRidgeBreak barkCrackSpacing barkFurrowWidth barkRidgeFlat barkPlateAspect barkCrackDepth barkLenticelLength barkLenticelSpacing barkPeelCurl barkPeelShare barkIrregularity barkSeed', (s) => s.barkPattern !== 'smooth' || (s.oldBarkFromRadius > 0 && s.oldBarkPattern !== 'smooth'), 'Only with a bark pattern');
rule('oldBarkPattern oldBarkAlbedo', (s) => s.oldBarkFromRadius > 0, 'No old bark (its radius is 0)');
rule('oldBarkTwist oldBarkInterlace oldBarkRidgeBreak oldBarkCrackSpacing oldBarkFurrowWidth oldBarkRidgeFlat oldBarkPlateAspect oldBarkCrackDepth oldBarkLenticelLength oldBarkLenticelSpacing oldBarkPeelCurl oldBarkPeelShare oldBarkIrregularity', (s) => s.oldBarkFromRadius > 0 && s.oldBarkPattern !== 'smooth', 'Only with a patterned old bark');
rule('bullaeAlong bullaeAcross', (s) => s.bladeBullate > 0, 'No blisters (Blistered Lamina is 0)');
rule('youngBarkAlbedo', (s) => s.youngBarkToRadius > 0, 'No young bark (its radius is 0)');
rule('fruitWingLength fruitWingWidth fruitWingSpreadDeg', Both(Flowers, Pos('fruitWingCount')), 'No wings');
rule('fruitCupuleSpines', Both(Flowers, Pos('fruitCupuleCover')), 'No cupule');
rule('fruitCalyxSepals', (s) => Flowers(s) && s.fruitSet > 0 && s.fruitCalyxPersists === true, 'No calyx under the fruit (Calyx Persists off, or no fruit)');
rule('fruitCalyxSepalLength fruitCalyxSepalWidth', (s) => Flowers(s) && s.fruitSet > 0 && s.fruitCalyxPersists === true && s.fruitCalyxSepals >= 1, 'No calyx sepals (Calyx Sepals 0, Calyx Persists off, or no fruit)');
rule('fruitFaceSeeds', Both(Flowers, Pos('fruitTruncation')), 'No flat face (Distal Truncation 0)');
rule('openFloretShare', Both(Flowers, Both(IsSet('inflorescenceType', 'capitulum'), Pos('discPitch'))), 'Only for a disc of florets (Disc Floret Spacing)');
rule('stamenLength', Both(Flowers, Pos('stamenCount')), 'No stamens');
rule('padVeins', Pos('petioleInsertion', 0.32), 'Not a peltate pad (Petiole Insertion)');
rule('fruitFaceSeedRadius fruitFaceSeedSink', Both(Flowers, Both(Pos('fruitTruncation'), Pos('fruitFaceSeeds'))), 'No seeds in the face');
rule('staminatePosition staminateCount staminateShootShare staminateLength staminateRadius staminatePendulous staminateBloomTime staminateShedTime staminateAlbedo', IsSet('staminateLayout', 'catkin'), 'No catkins (Staminate Structure is None)');
rule('spikeAwnLength', Both(Flowers, Both(IsSet('inflorescenceType', 'spike'), IsSet('spikeFloret', 'spikelet'))), 'Only for a spike of spikelets');
rule('panicleClusterSize', Both(Flowers, IsSet('inflorescenceType', 'panicle', 'umbel')), 'Only for a panicle or umbel');
rule('whorlTiers', Both(Flowers, IsSet('inflorescenceType', 'tiered_whorl', 'panicle', 'raceme')), 'Only for a tiered whorl, panicle or raceme');
rule('unitsPerTier', Both(Flowers, IsSet('inflorescenceType', 'tiered_whorl', 'panicle', 'umbel')), 'Only for a tiered whorl, panicle or umbel');
rule('flowersPerApex apexFlowerProb', Both(Flowers, IsSet('inflPos', 'terminal')), 'Only for terminal flowers');
rule('apexFlowerTiltDeg', Both(Flowers, (s) => s.inflPos === 'terminal' && Math.round(s.flowersPerApex) <= 1), 'Only for one terminal flower per apex');
rule('apexFlowerAngleDeg', Both(Flowers, (s) => s.inflPos === 'terminal' && Math.round(s.flowersPerApex) > 1), 'Only for several flowers per apex');
rule('labellumScale', Both(Flowers, IsSet('floralSymmetry', 'zygomorphic')), 'Only for zygomorphic flowers');
rule('fruitRibDepth', Both(Flowers, Pos('fruitRibCount')), 'No fruit ribs');
// organ variants are templates of instances
export const ReproInst = Flowers;
rule('flowerVariants fruitVariants', ReproInst, 'No flowers (Inflorescence Type is None)');
rule('petalJitter', Both(ReproInst, (s) => Math.round(s.flowerVariants) > 1), 'Only with more than one flower variant');
rule('fruitAsymmetry', Both(ReproInst, (s) => Math.round(s.fruitVariants) > 1), 'Only with more than one fruit variant');
rule('leafVariants', (s) => Blades(s) || LcIs('spine_cluster')(s), 'No leaf templates (needles)');
rule('leafOutlineJitter', Both(Blades, Pos('leafVariants', 1)), 'Only with more than one leaf variant');
/** There is gravity. */
export const Grav: Test = (s) => s.gravity > 0;
rule('gravTrop gravTropOnset sag laminaSag leafDroopDeg', Grav, 'No gravity (0 g): phototropism and autotropism steer growth');
rule('gravSenseHalfG', Grav, 'No gravity (0 g)');
rule('setOutTowardLight', (s) => s.gravity < 0.3 * 9.81 && (s.meristemLayout === 'branching_axes' || s.meristemLayout === 'apical_rosette'), 'Only below 0.3 g, for a stem (branching axes or an apical rosette)');
rule('gravimorphFloorG', Pos('gravimorphism'), 'Gravimorphism is off');
rule('clusterSizeRatio clusterTemplates clusterAgeStep', (s) => !(s.playbackGrowth === true && s.meristemLayout === 'branching_axes' && FoliageInstanced(s)), 'Off while Time plays one plant back (the checkbox under Ontogenetic Age): every twig plays back on its own');
rule('playbackGrowth', (s) => Playable(s), 'Only for rosettes and for branching plants whose foliage is all instances (flat simple or compound leaves, needles, spines): the others rebuild at each age');
rule('peduncleGrav fruitGrav', Both(Flowers, Grav), 'No gravity (0 g), or no flowers');
