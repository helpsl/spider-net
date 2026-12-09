import { Clamp } from './Math';
import { cam, scene, state, type ViewerState } from './Scene';
import { FoliageInstanced } from './Applies';

/**
 * The viewer's time: years since germination. It sets Age (of the years
 * to maturity) and Season (the time of year), and Play runs it.
 *
 * Growth playback: the plant is built once at full age and drawn at the
 * growth time scene.growYears (the Time slider's, or the Age slider's), so
 * moving either rebuilds nothing: the wood shows what had grown by then
 * (its tubes), each leaf, needle shoot, twig cluster, flower and fruit only
 * in its own years (InstanceSet.life), leaves at the size they had. For
 * branching plants whose foliage is all instances; mesh foliage (peltate,
 * tubular, thick leaves; rosettes) has no years yet: those rebuild.
 */
export const CamTarget = () => [cam.panX, cam.targetY, cam.panZ];

export const TimeMax = () => Math.max(1, state.yearsToMaturity) + 1;

export function SetTime(t: number) {
  scene.timeYears = Clamp(t, 0, TimeMax());
  const Y = Math.max(0.05, state.yearsToMaturity);
  scene.growYears = Math.min(scene.timeYears, Y);
  state.ontogenyAge = Clamp(scene.timeYears / Y, 0.08, 1);
  state.season = Math.min(scene.timeYears - Math.floor(scene.timeYears), 0.999);
}

/** The Time that Age and Season give: Season within the year that age is in. */
export function TimeFromState() {
  const Y = Math.max(0.05, state.yearsToMaturity), yr = Math.max(0, Math.ceil(state.ontogenyAge * Y - 1e-6) - 1);
  scene.timeYears = Math.min(TimeMax(), yr + state.season);
  scene.growYears = Clamp(state.ontogenyAge, 0, 1) * Y;
}

/** Branching plants with instanced foliage; apical rosettes, whose organ leaves ride the trunk tip. */
export const Playable = (s: ViewerState) => (s.meristemLayout === 'apical_rosette' || (s.meristemLayout === 'branching_axes' && FoliageInstanced(s)));
export const PlaybackOn = () => state.playbackGrowth === true && Playable(state);
/** The growth time drawn (years): the plant's age unless it is played back. */
export const GrowNow = () => (scene.curPlayback ? Clamp(scene.growYears, 0, scene.curTop) : scene.curTop);
export const LeafMul = (t: number) => 0.38 + 0.62 * Clamp(t / Math.max(0.05, scene.curYears), 0.08, 1);
